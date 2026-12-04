import { Job, JobMatch, Resume } from "../../models.js";
import { generateEmbeddings, getAIProvider } from "../ai.js";

const stopWords = new Set([
  "about", "after", "also", "and", "are", "for", "from", "have", "into", "its", "our",
  "over", "that", "the", "their", "this", "those", "with", "will", "you", "your", "years"
]);

const aliases = new Map([
  ["js", "javascript"], ["node", "nodejs"], ["node.js", "nodejs"], ["react.js", "react"],
  ["ts", "typescript"], ["postgres", "postgresql"], ["k8s", "kubernetes"], ["ml", "machinelearning"]
]);

function normalize(value = "") {
  return value.toLowerCase().replace(/node\.js/g, "nodejs").replace(/react\.js/g, "react")
    .replace(/[^a-z0-9+#.]+/g, " ").trim();
}

function tokens(value = "") {
  return normalize(value).split(/\s+/).filter((word) => word.length > 2 && !stopWords.has(word))
    .map((word) => aliases.get(word) || word);
}

function overlapScore(left, right) {
  const a = new Set(left);
  const b = new Set(right);
  if (!a.size || !b.size) return 0;
  const common = [...a].filter((word) => b.has(word)).length;
  return Math.round((2 * common / (a.size + b.size)) * 100);
}

function yearRange(value = "") {
  const matches = [...value.matchAll(/(\d+)\s*\+?\s*(?:-|to)\s*(\d+)\s*years?/gi)];
  if (matches.length) return { min: Number(matches[0][1]), max: Number(matches[0][2]) };
  const single = value.match(/(\d+)\s*\+?\s*years?/i);
  return single ? { min: Number(single[1]), max: Number(single[1]) + 3 } : null;
}

function experienceResult(resumeText, requirement) {
  const expected = yearRange(requirement);
  const candidateYears = [...resumeText.matchAll(/(\d+)\s*\+?\s*years?/gi)].map((item) => Number(item[1]));
  if (!expected || !candidateYears.length) return { compatibility: "not_stated", score: 50 };
  const maximum = Math.max(...candidateYears);
  if (maximum >= expected.min && maximum <= expected.max + 2) return { compatibility: "compatible", score: 100 };
  if (maximum > expected.max + 2) return { compatibility: "higher_than_listed", score: 65 };
  return { compatibility: "below_listed", score: 20 };
}

function locationResult(job, profile) {
  const desired = profile?.preferredLocations || [];
  const modes = profile?.workModes || [];
  if (job.workMode === "remote" && modes.includes("remote")) return { compatibility: "compatible", score: 100 };
  if (!desired.length && !modes.length) return { compatibility: "not_specified", score: 50 };
  const matchesLocation = desired.some((location) => job.location?.toLowerCase().includes(location.toLowerCase()));
  const matchesMode = modes.includes(job.workMode);
  if (matchesLocation || matchesMode) return { compatibility: "compatible", score: 100 };
  return { compatibility: "not_matching_preferences", score: 0 };
}

export function calculateMatch(resume, profile, job, embeddingSimilarity) {
  if (!resume) return null;
  const profileSkills = [...new Set([
    ...(resume.analysis?.skills || []),
    ...(resume.analysis?.technicalSkills || []),
    ...(resume.analysis?.languages || []),
    ...(resume.analysis?.frameworks || [])
  ])];
  const requiredSkills = job.skills || [];
  const skills = new Set(profileSkills.map((skill) => normalize(skill)).map((skill) => aliases.get(skill) || skill));
  const matchedSkills = requiredSkills.filter((skill) => {
    const candidate = normalize(skill);
    return skills.has(aliases.get(candidate) || candidate);
  });
  const missingSkills = requiredSkills.filter((skill) => !matchedSkills.includes(skill));
  const skillScore = requiredSkills.length ? matchedSkills.length / requiredSkills.length * 100 : 50;

  const experience = experienceResult(resume.extractedText || "", job.experience || "");
  const location = locationResult(job, profile);
  const resumeSemanticText = [
    ...(profile?.preferredRoles || []),
    ...(resume.analysis?.preferredRoles || []),
    ...(resume.analysis?.projects || []),
    ...(resume.analysis?.experience || []),
    ...(resume.analysis?.skills || [])
  ].join(" ") || (resume.extractedText || "").slice(0, 5000);
  const jobSemanticText = `${job.title} ${job.description || ""} ${(job.skills || []).join(" ")}`;
  const semanticSimilarity = Number.isFinite(embeddingSimilarity)
    ? embeddingSimilarity
    : overlapScore(tokens(resumeSemanticText), tokens(jobSemanticText));
  const score = Math.round(skillScore * 0.5 + experience.score * 0.2 + semanticSimilarity * 0.2 + location.score * 0.1);
  const details = [];
  if (matchedSkills.length) details.push(`Your resume lists ${matchedSkills.slice(0, 4).join(", ")}.`);
  if (semanticSimilarity >= 20) details.push("Role keywords overlap with your resume experience.");
  if (location.compatibility === "compatible") details.push("The location or work mode matches your preferences.");
  if (missingSkills.length) details.push(`The listing also asks for ${missingSkills.slice(0, 3).join(", ")}.`);

  return {
    matchScore: score,
    matchedSkills,
    missingSkills,
    experienceCompatibility: experience.compatibility,
    locationCompatibility: location.compatibility,
    semanticSimilarity,
    explanation: details.join(" ") || "This listing has limited overlap with the available resume profile.",
    scoring: {
      formula: `Skills 50% + experience 20% + ${Number.isFinite(embeddingSimilarity) ? "AI embedding similarity" : "resume/job text similarity"} 20% + location/work mode 10%`,
      components: {
        skills: Math.round(skillScore),
        experience: experience.score,
        semanticSimilarity,
        location: location.score
      }
    }
  };
}

function cosinePercent(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length || !left.length) return undefined;
  let dot = 0;
  let leftLength = 0;
  let rightLength = 0;
  for (let index = 0; index < left.length; index += 1) {
    dot += left[index] * right[index];
    leftLength += left[index] ** 2;
    rightLength += right[index] ** 2;
  }
  if (!leftLength || !rightLength) return undefined;
  return Math.round(Math.max(0, Math.min(1, dot / (Math.sqrt(leftLength) * Math.sqrt(rightLength)))) * 100);
}

function resumeEmbeddingText(resume) {
  return [
    ...(resume.analysis?.preferredRoles || []),
    ...(resume.analysis?.skills || []),
    ...(resume.analysis?.projects || []),
    ...(resume.analysis?.experience || []),
    (resume.extractedText || "").slice(0, 6000)
  ].join("\n");
}

function jobEmbeddingText(job) {
  return `${job.title}\n${job.company}\n${(job.skills || []).join(", ")}\n${job.description || ""}`.slice(0, 6000);
}

const isFresh = (match, profileUpdatedAt) =>
  match && match.computedAt > new Date(Date.now() - 24 * 60 * 60 * 1000) &&
  match.profileUpdatedAt?.getTime() === profileUpdatedAt?.getTime();

export async function saveMatches(userId, jobs, resume, profile) {
  if (!resume || !jobs.length) return jobs.map(() => null);
  const profileTimestamps = [resume.updatedAt, profile?.updatedAt, resume.createdAt].filter(Boolean).map((value) => new Date(value).getTime());
  const profileUpdatedAt = new Date(Math.max(...profileTimestamps));
  const ids = jobs.map((job) => job._id);
  const current = await JobMatch.find({ user: userId, job: { $in: ids } }).lean();
  const existingByJob = new Map(current.map((match) => [String(match.job), match]));
  const staleJobs = jobs.filter((job) => !isFresh(existingByJob.get(String(job._id)), profileUpdatedAt));
  if (!staleJobs.length) return jobs.map((job) => existingByJob.get(String(job._id)));

  let currentResume = resume;
  let currentJobs = staleJobs;
  let semanticByJob = new Map();
  const embeddingProvider = getAIProvider();
  if (embeddingProvider) {
    if (!currentResume.embedding || currentResume.embeddingProvider !== embeddingProvider) {
      currentResume = await Resume.findById(resume._id).select("+extractedText +embedding +embeddingProvider").lean();
    }
    if (!currentResume.embedding || currentResume.embeddingProvider !== embeddingProvider) {
      const [embedding] = await generateEmbeddings([resumeEmbeddingText(currentResume)]);
      currentResume.embedding = embedding;
      currentResume.embeddingProvider = embeddingProvider;
      await Resume.updateOne({ _id: currentResume._id }, { $set: { embedding, embeddingProvider } });
    }
    currentJobs = await Job.find({ _id: { $in: staleJobs.map((job) => job._id) } }).select("+embedding +embeddingProvider").lean();
    const jobsWithoutEmbedding = currentJobs.filter((job) => !job.embedding || job.embeddingProvider !== embeddingProvider);
    for (let start = 0; start < jobsWithoutEmbedding.length; start += 64) {
      const batch = jobsWithoutEmbedding.slice(start, start + 64);
      const embeddings = await generateEmbeddings(batch.map(jobEmbeddingText));
      for (let index = 0; index < batch.length; index += 1) {
        batch[index].embedding = embeddings[index];
        batch[index].embeddingProvider = embeddingProvider;
        semanticByJob.set(String(batch[index]._id), cosinePercent(currentResume.embedding, embeddings[index]));
      }
      await Job.bulkWrite(batch.map((job) => ({
        updateOne: { filter: { _id: job._id }, update: { $set: { embedding: job.embedding, embeddingProvider } } }
      })));
    }
    for (const job of currentJobs) {
      if (job.embedding) semanticByJob.set(String(job._id), cosinePercent(currentResume.embedding, job.embedding));
    }
  }

  const jobMap = new Map(currentJobs.map((job) => [String(job._id), job]));
  await JobMatch.bulkWrite(staleJobs.map((job) => {
    const result = calculateMatch(resume, profile, jobMap.get(String(job._id)) || job, semanticByJob.get(String(job._id)));
    return {
      updateOne: {
        filter: { user: userId, job: job._id },
        update: { $set: { ...result, user: userId, job: job._id, profileUpdatedAt, computedAt: new Date() } },
        upsert: true
      }
    };
  }));
  const saved = await JobMatch.find({ user: userId, job: { $in: ids } }).lean();
  const savedByJob = new Map(saved.map((match) => [String(match.job), match]));
  return jobs.map((job) => savedByJob.get(String(job._id)) || null);
}

export async function saveMatch(userId, job, resume, profile) {
  const [match] = await saveMatches(userId, [job], resume, profile);
  return match;
}

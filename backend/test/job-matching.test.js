import test from "node:test";
import assert from "node:assert/strict";
import { calculateMatch } from "../services/jobs/matcher.js";
import { extractSkills, matchesFilters, normalizeJob } from "../services/jobs/text.js";
import { applyFilters } from "../routes/jobs.js";

test("normalizes Greenhouse-style data into a common, source-linked job", () => {
  const job = normalizeJob({ id: 21 }, {
    provider: "greenhouse",
    boardId: "acme",
    company: "Acme",
    sourceJobId: 21,
    title: "Frontend Engineer",
    description: "<p>Use React, TypeScript and AWS.</p>",
    location: "Remote",
    url: "https://boards.greenhouse.io/acme/jobs/21",
    postedAt: "2026-10-01T10:00:00Z"
  });
  assert.equal(job.source, "greenhouse");
  assert.equal(job.sourceJobId, "21");
  assert.deepEqual(job.skills, ["typescript", "react", "aws"]);
  assert.equal(job.workMode, "remote");
  assert.equal(job.canonicalUrl, "https://boards.greenhouse.io/acme/jobs/21");
});

test("provider query filters are applied to normalized listing fields", () => {
  const job = {
    title: "Backend Engineer",
    company: "Example",
    description: "Build APIs with Node.js",
    skills: ["node.js"],
    location: "Remote",
    workMode: "remote",
    employmentType: "Full-time",
    experience: "3+ years"
  };
  assert.equal(matchesFilters(job, "backend", { workMode: "remote", skills: "node" }), true);
  assert.equal(matchesFilters(job, "designer", {}), false);
  assert.equal(matchesFilters(job, "", { workMode: "onsite" }), false);
});

test("job discovery is limited to SmartRecruiters, with optional demo listings", () => {
  const liveOnly = applyFilters("", {});
  const withDemo = applyFilters("", {}, true);

  assert.deepEqual(liveOnly.$and[1], { source: { $in: ["smartrecruiters"] } });
  assert.deepEqual(withDemo.$and[1], { source: { $in: ["smartrecruiters", "demo"] } });
});

test("resume/job matching uses explicit skills and a bounded weighted score", () => {
  const resume = {
    extractedText: "4 years of engineering experience building React products.",
    analysis: {
      skills: ["React"],
      projects: ["Frontend product delivery"],
      preferredRoles: ["Frontend Engineer"]
    }
  };
  const profile = { preferredRoles: ["Frontend Engineer"], workModes: ["remote"], preferredLocations: [] };
  const job = {
    title: "Frontend Engineer",
    description: "Build React applications",
    skills: ["React", "Python"],
    experience: "2-4 years",
    workMode: "remote"
  };
  const match = calculateMatch(resume, profile, job, 88);
  assert.deepEqual(match.matchedSkills, ["React"]);
  assert.deepEqual(match.missingSkills, ["Python"]);
  assert.equal(match.experienceCompatibility, "compatible");
  assert.equal(match.locationCompatibility, "compatible");
  assert.equal(match.semanticSimilarity, 88);
  assert.ok(match.matchScore >= 0 && match.matchScore <= 100);
});

test("text skill extraction reports known skills without inventing fields", () => {
  assert.deepEqual(extractSkills("React.js, SQL and Python experience"), ["react", "python", "sql"]);
  assert.equal(calculateMatch(null, {}, {}), null);
});

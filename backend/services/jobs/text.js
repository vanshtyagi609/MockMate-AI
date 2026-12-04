export function cleanText(value = "") {
  return String(value)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

const skillVocabulary = [
  "javascript", "typescript", "react", "node.js", "mongodb", "python", "sql", "java",
  "c++", "c#", "go", "golang", "ruby", "php", "aws", "azure", "gcp", "docker", "kubernetes",
  "express", "next.js", "vue", "angular", "html", "css", "tailwind", "postgresql", "redis",
  "graphql", "rest", "machine learning", "data analysis", "figma", "salesforce", "excel"
];

export function extractSkills(text = "") {
  const normalized = text.toLowerCase();
  return skillVocabulary.filter((skill) => {
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i").test(normalized);
  });
}

export function normalizeJob(raw, { provider, boardId, company, sourceJobId, title, description, location, url, applicationUrl, canonicalUrl, dedupeUrl = true, postedAt, expiresAt, workMode, employmentType, salary, experience, department }) {
  const cleanDescription = cleanText(description || "");
  const normalizedTitle = cleanText(title || "");
  const normalizedLocation = cleanText(location || "");
  if (!sourceJobId || !normalizedTitle || !url) return null;

  return {
    title: normalizedTitle,
    company: cleanText(company || boardId || "Company"),
    location: normalizedLocation,
    workMode: workMode || (/remote|anywhere/i.test(normalizedLocation) ? "remote" : undefined),
    employmentType: cleanText(employmentType || ""),
    experience: cleanText(experience || ""),
    salary: cleanText(salary || ""),
    department: cleanText(department || ""),
    skills: extractSkills(`${normalizedTitle} ${cleanDescription}`),
    description: cleanDescription.slice(0, 12000),
    url,
    applicationUrl: applicationUrl || undefined,
    canonicalUrl: dedupeUrl ? (canonicalUrl || url.split("?")[0].replace(/\/+$/, "")) : undefined,
    source: provider,
    sourceName: provider === "smartrecruiters" ? "SmartRecruiters" : provider[0].toUpperCase() + provider.slice(1),
    sourceJobId: String(sourceJobId),
    sourceBoard: boardId,
    postedAt: postedAt ? new Date(postedAt) : undefined,
    expiresAt: expiresAt ? new Date(expiresAt) : undefined
  };
}

export function parseBoardConfig(value = "") {
  return value.split(",").map((entry) => entry.trim()).filter(Boolean).map((entry) => {
    const [id, ...label] = entry.split(":");
    return { id: id.trim(), company: label.join(":").trim() || id.trim() };
  });
}

export function matchesFilters(job, query = "", filters = {}) {
  const haystack = `${job.title} ${job.company} ${job.description} ${(job.skills || []).join(" ")}`.toLowerCase();
  if (query && !haystack.includes(query.toLowerCase())) return false;
  if (filters.location && !job.location?.toLowerCase().includes(filters.location.toLowerCase())) return false;
  if (filters.workMode && job.workMode !== filters.workMode) return false;
  if (filters.employmentType && !job.employmentType?.toLowerCase().includes(filters.employmentType.toLowerCase())) return false;
  if (filters.experience && !job.experience?.toLowerCase().includes(filters.experience.toLowerCase())) return false;
  if (filters.department && !job.department?.toLowerCase().includes(filters.department.toLowerCase())) return false;
  if (filters.skills && !job.skills.some((skill) => skill.toLowerCase().includes(filters.skills.toLowerCase()))) return false;
  return true;
}

export async function mapWithConcurrency(items, limit, mapper) {
  const results = new Array(items.length);
  let next = 0;
  const workerCount = Math.min(Math.max(1, limit), items.length);
  await Promise.all(Array.from({ length: workerCount }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await mapper(items[index], index);
    }
  }));
  return results;
}

export async function fetchJson(url, headers = {}) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { Accept: "application/json", "User-Agent": "MockMateJobSearch/1.0", ...headers },
        signal: AbortSignal.timeout(12000)
      });
      if (response.status === 429 || response.status >= 500) {
        lastError = new Error(`Provider returned HTTP ${response.status}`);
        lastError.status = response.status;
        if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 300 * (2 ** attempt)));
        continue;
      }
      if (!response.ok) {
        const error = new Error(`Provider returned HTTP ${response.status}`);
        error.status = response.status;
        throw error;
      }
      return await response.json();
    } catch (error) {
      lastError = error;
      if (error.status && error.status < 500 && error.status !== 429) throw error;
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 300 * (2 ** attempt)));
      }
    }
  }
  throw lastError || new Error("Provider request failed");
}

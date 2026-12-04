import { fetchJson, mapWithConcurrency, matchesFilters, normalizeJob } from "../text.js";
import { CompanySource, SmartRecruitersCompany } from "../../../models.js";

const identifierPattern = /^[a-zA-Z0-9._-]{1,100}$/;
const isValidIdentifier = (value) => typeof value === "string" && identifierPattern.test(value) && value !== "." && value !== "..";
const configuredPageLimit = Math.max(1, Math.min(100, Number(process.env.SMARTRECRUITERS_PAGE_LIMIT) || 100));
const configuredMaxPages = Math.max(1, Number(process.env.SMARTRECRUITERS_MAX_PAGES) || 100);

export function extractSmartRecruitersIdentifier(input = "") {
  const value = String(input).trim();
  if (!value) return "";
  if (isValidIdentifier(value)) return value;
  let url;
  try {
    url = new URL(value);
  } catch {
    return "";
  }
  if (url.protocol !== "https:" || url.hostname.toLowerCase() !== "careers.smartrecruiters.com"
      || url.username || url.password || url.port) return "";
  let identifier;
  try {
    identifier = decodeURIComponent(url.pathname.split("/").filter(Boolean)[0] || "");
  } catch {
    return "";
  }
  return isValidIdentifier(identifier) ? identifier : "";
}

export function parseSmartRecruitersCompanies(value = "") {
  return value.split(",").map((entry) => entry.trim()).filter(Boolean).map((entry) => {
    const [identifierValue, ...nameParts] = entry.split(":");
    const identifier = identifierValue.trim();
    const name = nameParts.join(":").trim() || identifier;
    return {
      id: identifier,
      identifier,
      company: name,
      name,
      careerPageUrl: isValidIdentifier(identifier)
        ? `https://careers.smartrecruiters.com/${encodeURIComponent(identifier)}`
        : "",
      active: isValidIdentifier(identifier),
      ...(isValidIdentifier(identifier) ? {} : { invalidReason: "Company identifier contains unsupported characters" })
    };
  });
}

function locationParams(filters = {}) {
  const params = {};
  if (filters.location) params.city = filters.location;
  for (const key of ["city", "region", "country", "department"]) {
    if (filters[key]) params[key] = filters[key];
  }
  return params;
}

function descriptionFromDetails(posting) {
  const sections = posting.jobAd?.sections || {};
  const jobDescription = sections.jobDescription?.text || sections.jobDescription?.content || "";
  const qualifications = sections.qualifications?.text || "";
  return [jobDescription, qualifications].filter(Boolean).join("\n\n");
}

export class SmartRecruitersProvider {
  id = "smartrecruiters";
  incompleteCompanies = new Set();
  companies = parseSmartRecruitersCompanies(process.env.SMARTRECRUITERS_COMPANIES);
  pageLimit = configuredPageLimit;
  maxPages = configuredMaxPages;
  boards = this.companies.map((company) => ({
    id: company.identifier,
    company: company.name,
    careerPageUrl: company.careerPageUrl,
    active: company.active
  }));
  isConfigured = this.companies.some((company) => company.active);
  note = this.companies.find((company) => company.invalidReason)?.invalidReason;
  request = fetchJson;
  usesDatabaseDirectory = true;
  loadManagedSources = () => CompanySource.find({ provider: "smartrecruiters" }).lean();
  loadLegacySources = () => SmartRecruitersCompany.find({ active: true }).lean();

  constructor({ companies, request, loadManagedSources, loadLegacySources, pageLimit, maxPages } = {}) {
    if (Number.isInteger(pageLimit) && pageLimit > 0) this.pageLimit = Math.min(100, pageLimit);
    if (Number.isInteger(maxPages) && maxPages > 0) this.maxPages = maxPages;
    if (companies) {
      this.companies = companies.map((company) => ({
        ...company,
        id: company.identifier || company.id,
        identifier: company.identifier || company.id,
        name: company.name || company.company || company.identifier || company.id,
        company: company.name || company.company || company.identifier || company.id,
        careerPageUrl: company.careerPageUrl || (isValidIdentifier(company.identifier || company.id)
          ? `https://careers.smartrecruiters.com/${encodeURIComponent(company.identifier || company.id)}`
          : ""),
        active: company.active !== false && isValidIdentifier(company.identifier || company.id)
      }));
      this.boards = this.companies.map((company) => ({
        id: company.identifier, company: company.name,
        careerPageUrl: company.careerPageUrl, active: company.active
      }));
      this.isConfigured = this.companies.some((company) => company.active);
      this.note = this.companies.find((company) => !company.active)?.invalidReason;
      this.usesDatabaseDirectory = false;
    }
    if (loadManagedSources || loadLegacySources) {
      this.usesDatabaseDirectory = true;
      if (loadManagedSources) this.loadManagedSources = loadManagedSources;
      if (loadLegacySources) this.loadLegacySources = loadLegacySources;
    }
    if (request) this.request = request;
  }

  async loadCompanies() {
    if (!this.usesDatabaseDirectory) return this.companies;
    const [managedSources, legacySources] = await Promise.all([
      this.loadManagedSources(),
      this.loadLegacySources()
    ]);
    const companiesById = new Map();
    for (const source of managedSources) {
      companiesById.set(source.companyIdentifier, {
        id: source.companyIdentifier,
        identifier: source.companyIdentifier,
        name: source.companyName,
        company: source.companyName,
        careerPageUrl: source.careerPageUrl,
        active: source.isActive !== false
      });
      for (const identifier of source.legacyIdentifiers || []) {
        if (companiesById.has(identifier)) continue;
        companiesById.set(identifier, {
          id: identifier,
          identifier,
          name: source.companyName,
          company: source.companyName,
          careerPageUrl: `https://careers.smartrecruiters.com/${encodeURIComponent(identifier)}`,
          active: false
        });
      }
    }
    for (const source of legacySources) {
      if (companiesById.has(source.identifier)) continue;
      companiesById.set(source.identifier, {
        id: source.identifier,
        identifier: source.identifier,
        name: source.name,
        company: source.name,
        careerPageUrl: source.careerPageUrl,
        active: source.active !== false
      });
    }
    for (const company of parseSmartRecruitersCompanies(process.env.SMARTRECRUITERS_COMPANIES)) {
      if (!companiesById.has(company.identifier)) companiesById.set(company.identifier, company);
    }
    this.companies = [...companiesById.values()].filter((company) => company.active);
    this.boards = this.companies.map((company) => ({
      id: company.identifier,
      company: company.name,
      careerPageUrl: company.careerPageUrl,
      active: company.active
    }));
    this.isConfigured = this.companies.length > 0;
    this.note = undefined;
    return this.companies;
  }

  async requestJson(url) {
    const headers = process.env.SMARTRECRUITERS_API_KEY
      ? { "X-SmartToken": process.env.SMARTRECRUITERS_API_KEY }
      : {};
    return this.request(url, headers);
  }

  normalizeJob(posting, company, details = {}) {
    const item = { ...posting, ...details };
    const location = item.location || {};
    const applicationUrl = item.applyUrl || item.jobAd?.applyUrl;
    const postingUrl = item.postingUrl || item.referralUrl || applicationUrl;
    const sourceUrl = postingUrl || company.careerPageUrl;
    const place = [location.city, location.region, location.country].filter(Boolean).join(", ");
    const salary = item.compensation?.salary;
    const compensation = salary?.label
      || (salary?.minValue != null && salary?.maxValue != null
        ? `${salary.minValue} - ${salary.maxValue} ${salary.currency || ""}`.trim()
        : "");

    return normalizeJob(item, {
      provider: this.id,
      boardId: company.identifier,
      company: item.company?.name || company.name,
      sourceJobId: item.id || item.uuid,
      title: item.name,
      description: descriptionFromDetails(item),
      location: place,
      url: sourceUrl,
      applicationUrl,
      dedupeUrl: Boolean(postingUrl),
      postedAt: item.releasedDate,
      expiresAt: item.unpublishOn,
      workMode: location.remote === true ? "remote" : undefined,
      employmentType: item.typeOfEmployment?.label,
      experience: item.experienceLevel?.label,
      salary: compensation,
      department: item.department?.label
    });
  }

  async fetchPostingDetails(company, postingId) {
    const url = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(company.identifier)}/postings/${encodeURIComponent(postingId)}`;
    return this.requestJson(url);
  }

  async validateCompany(identifier) {
    if (!isValidIdentifier(identifier)) {
      return { isValid: false, totalJobsFetched: 0, message: "Invalid SmartRecruiters company identifier" };
    }
    const params = new URLSearchParams({ offset: "0", limit: "1" });
    try {
      const result = await this.requestJson(
        `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(identifier)}/postings?${params}`
      );
      if (!Array.isArray(result.content) || !Number.isFinite(Number(result.totalFound))) {
        return { isValid: false, totalJobsFetched: 0, message: "SmartRecruiters returned an unexpected postings response" };
      }
      return {
        isValid: true,
        totalJobsFetched: Number(result.totalFound),
        companyName: result.content.find((posting) => posting.company?.name)?.company?.name || null
      };
    } catch (error) {
      if (error.status === 404) {
        return { isValid: false, totalJobsFetched: 0, message: "SmartRecruiters company identifier was not found" };
      }
      throw error;
    }
  }

  async fetchPage(company, query, filters, offset, limit) {
    const params = new URLSearchParams({
      offset: String(offset),
      limit: String(limit),
      ...locationParams(filters)
    });
    if (query) params.set("q", query);
    const url = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(company.identifier)}/postings?${params}`;
    return this.requestJson(url);
  }

  async searchCompany(company, query = "", filters = {}) {
    this.incompleteCompanies.delete(company.identifier);
    let offset = Number.isInteger(Number(filters.offset)) && Number(filters.offset) >= 0 ? Number(filters.offset) : 0;
    const limit = Math.max(1, Math.min(this.pageLimit, Number(filters.limit) || this.pageLimit));
    const explicitPage = filters.offset !== undefined || filters.limit !== undefined;
    const postings = [];
    let expectedTotal = null;
    let complete = false;

    for (let page = 0; page < this.maxPages && (expectedTotal === null || offset < expectedTotal); page += 1) {
      const result = await this.fetchPage(company, query, filters, offset, limit);
      const content = Array.isArray(result.content) ? result.content : [];
      const reportedTotal = Number(result.totalFound);
      if (Number.isFinite(reportedTotal)) expectedTotal = reportedTotal;
      postings.push(...content);
      if (explicitPage) {
        complete = true;
        break;
      }
      if (!content.length) {
        complete = true;
        break;
      }
      offset += content.length;
      if (expectedTotal !== null && offset >= expectedTotal) {
        complete = true;
        break;
      }
      if (expectedTotal === null && content.length < limit) {
        complete = true;
        break;
      }
    }
    if (!complete) this.incompleteCompanies.add(company.identifier);

    return mapWithConcurrency(postings, 4, async (posting) => {
      let details = {};
      if (posting.id && (!posting.applyUrl || !posting.jobAd?.sections?.jobDescription?.text)) {
        try {
          details = await this.fetchPostingDetails(company, posting.id);
        } catch (error) {
          if (error.status !== 404) console.warn(`SmartRecruiters detail lookup failed for ${company.identifier}/${posting.id}: ${error.message}`);
        }
      }
      return this.normalizeJob(posting, company, details);
    }).then((jobs) => jobs.filter((job) => job && (!job.expiresAt || job.expiresAt > new Date()) && matchesFilters(job, query, filters)));
  }

  async searchJobs(query = "", filters = {}) {
    await this.loadCompanies();
    const companies = this.companies.filter((company) => company.active);
    this.incompleteCompanies.clear();
    const companyResults = await mapWithConcurrency(companies, 3, async (company) => {
      try {
        return { company, jobs: await this.searchCompany(company, query, filters) };
      } catch (error) {
        return { company, error };
      }
    });
    this.companySyncErrors = new Map(companyResults.filter((item) => item.error).map((item) => [item.company.identifier, item.error]));
    return companyResults.flatMap((item) => item.jobs || []);
  }

  async getJobDetails(jobId, companyIdentifier) {
    const company = this.companies.find((item) => item.identifier === companyIdentifier && item.active);
    if (!company) return null;
    const posting = await this.fetchPostingDetails(company, jobId);
    return this.normalizeJob(posting, company, posting);
  }
}

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { SmartRecruitersProvider, extractSmartRecruitersIdentifier, parseSmartRecruitersCompanies } from "../services/jobs/providers/smartrecruiters.js";
import { providers } from "../services/jobs/providers/index.js";
import { fetchJson } from "../services/jobs/text.js";

const listFixture = JSON.parse(await readFile(new URL("./fixtures/smartrecruiters-postings.json", import.meta.url), "utf8"));
const detailFixture = JSON.parse(await readFile(new URL("./fixtures/smartrecruiters-posting-detail.json", import.meta.url), "utf8"));

const company = {
  id: "exampleco",
  identifier: "exampleco",
  name: "Example Co",
  company: "Example Co",
  careerPageUrl: "https://careers.smartrecruiters.com/exampleco",
  active: true
};

test("SmartRecruiters is the only registered job provider", () => {
  assert.deepEqual(providers.map((provider) => provider.id), ["smartrecruiters"]);
});

test("SmartRecruiters normalizes public posting detail without inventing fields", () => {
  const provider = new SmartRecruitersProvider({ companies: [company], request: async () => ({}) });
  const job = provider.normalizeJob(detailFixture, company, detailFixture);

  assert.equal(job.source, "smartrecruiters");
  assert.equal(job.sourceBoard, "exampleco");
  assert.equal(job.sourceJobId, "74983486");
  assert.equal(job.company, "Example Co");
  assert.equal(job.department, "Engineering");
  assert.equal(job.experience, "Mid-Senior Level");
  assert.equal(job.employmentType, "Full-time");
  assert.equal(job.location, "San Francisco, CA, US");
  assert.equal(job.url, "https://careers.smartrecruiters.com/exampleco/software-engineer");
  assert.equal(job.applicationUrl, "https://www.smartrecruiters.com/exampleco/74983486-software-engineer");
  assert.match(job.description, /JavaScript, React, and Node\.js/);
  assert.equal(job.salary, "");
});

test("company career-page fallback does not become a duplicate key for every posting", () => {
  const provider = new SmartRecruitersProvider({ companies: [company] });
  const job = provider.normalizeJob({
    id: "posting-without-url",
    name: "Support Engineer"
  }, company);

  assert.equal(job.url, company.careerPageUrl);
  assert.equal(job.canonicalUrl, undefined);
});

test("searchJobs supports offset pagination and supported filters", async () => {
  const calls = [];
  const provider = new SmartRecruitersProvider({
    companies: [company],
    request: async (url, headers) => {
      calls.push({ url: new URL(url), headers });
      if (url.includes("/postings/")) return detailFixture;
      const requestUrl = new URL(url);
      const offset = Number(requestUrl.searchParams.get("offset"));
      return offset === 0
        ? listFixture
        : { ...listFixture, offset: 1, content: [{ ...listFixture.content[0], id: "74983487", name: "Frontend Engineer" }] };
    }
  });

  const firstPage = await provider.searchJobs("engineer", {
    limit: 1,
    offset: 0,
    city: "San Francisco",
    department: "Engineering"
  });
  const secondPage = await provider.searchJobs("engineer", {
    limit: 1,
    offset: 1,
    city: "San Francisco",
    department: "Engineering"
  });

  assert.equal(firstPage.length, 1);
  assert.equal(secondPage.length, 1);
  assert.equal(calls.filter(({ url }) => url.pathname.endsWith("/postings")).length, 2);
  assert.deepEqual(
    calls.filter(({ url }) => url.pathname.endsWith("/postings")).map(({ url }) => url.searchParams.get("offset")),
    ["0", "1"]
  );
  const firstSearch = calls.find(({ url }) => url.pathname.endsWith("/postings"));
  assert.equal(firstSearch.url.searchParams.get("limit"), "1");
  assert.equal(firstSearch.url.searchParams.get("q"), "engineer");
  assert.equal(firstSearch.url.searchParams.get("city"), "San Francisco");
  assert.equal(firstSearch.url.searchParams.get("department"), "Engineering");
});

test("limited synchronization returns the first page without claiming the board is complete", async () => {
  const provider = new SmartRecruitersProvider({
    companies: [company],
    pageLimit: 1,
    maxPages: 1,
    request: async (url) => {
      if (url.includes("/postings/")) return detailFixture;
      return { ...listFixture, totalFound: 2, content: [listFixture.content[0]] };
    }
  });

  const jobs = await provider.searchJobs();

  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].sourceJobId, "74983486");
  assert.equal(provider.incompleteCompanies.has(company.identifier), true);
  assert.equal(provider.companySyncErrors.has(company.identifier), false);
});

test("posting details endpoint uses company identifier and posting id", async () => {
  let calledUrl;
  const provider = new SmartRecruitersProvider({
    companies: [company],
    request: async (url) => {
      calledUrl = url;
      return detailFixture;
    }
  });

  const job = await provider.getJobDetails("74983486", "exampleco");
  assert.equal(calledUrl, "https://api.smartrecruiters.com/v1/companies/exampleco/postings/74983486");
  assert.equal(job.applicationUrl, detailFixture.applyUrl);
});

test("SmartRecruiters API key is sent only in the backend request header", async () => {
  const previous = process.env.SMARTRECRUITERS_API_KEY;
  process.env.SMARTRECRUITERS_API_KEY = "test-key-not-a-real-credential";
  try {
    let receivedHeaders;
    const provider = new SmartRecruitersProvider({
      companies: [company],
      request: async (_url, headers) => {
        receivedHeaders = headers;
        return detailFixture;
      }
    });
    await provider.fetchPostingDetails(company, "74983486");
    assert.equal(receivedHeaders["X-SmartToken"], "test-key-not-a-real-credential");
  } finally {
    if (previous === undefined) delete process.env.SMARTRECRUITERS_API_KEY;
    else process.env.SMARTRECRUITERS_API_KEY = previous;
  }
});

test("invalid company identifiers are marked inactive rather than crashing configuration", () => {
  const [valid, invalid] = parseSmartRecruitersCompanies("exampleco:Example Co,bad/path:Invalid Co");
  assert.equal(valid.active, true);
  assert.equal(invalid.active, false);
  assert.equal(invalid.careerPageUrl, "");
});

test("career-page identifier extraction accepts only supported SmartRecruiters URLs", () => {
  assert.equal(extractSmartRecruitersIdentifier("exampleco"), "exampleco");
  assert.equal(extractSmartRecruitersIdentifier("https://careers.smartrecruiters.com/exampleco/jobs/123"), "exampleco");
  assert.equal(extractSmartRecruitersIdentifier("https://careers.smartrecruiters.com/bad%2Fidentifier"), "");
  assert.equal(extractSmartRecruitersIdentifier("https://not-smartrecruiters.example/exampleco"), "");
  assert.equal(extractSmartRecruitersIdentifier("http://careers.smartrecruiters.com/exampleco"), "");
});

test("provider loads active companies from the database directory before legacy sources", async () => {
  const provider = new SmartRecruitersProvider({
    loadManagedSources: async () => [
      {
        companyName: "Managed Co",
        companyIdentifier: "managedco",
        careerPageUrl: "https://careers.smartrecruiters.com/managedco",
        isActive: true
      },
      {
        companyName: "Disabled Co",
        companyIdentifier: "disabledco",
        careerPageUrl: "https://careers.smartrecruiters.com/disabledco",
        isActive: false
      }
    ],
    loadLegacySources: async () => [
      { identifier: "managedco", name: "Old Managed Name", careerPageUrl: "https://careers.smartrecruiters.com/managedco", active: true },
      { identifier: "disabledco", name: "Old Disabled Name", careerPageUrl: "https://careers.smartrecruiters.com/disabledco", active: true },
      { identifier: "legacyco", name: "Legacy Co", careerPageUrl: "https://careers.smartrecruiters.com/legacyco", active: true }
    ]
  });
  const companies = await provider.loadCompanies();
  assert.equal(companies.find((item) => item.identifier === "managedco").name, "Managed Co");
  assert.equal(companies.some((item) => item.identifier === "disabledco"), false);
  assert.equal(companies.some((item) => item.identifier === "legacyco"), true);
});

test("company validation probes the public postings endpoint and reports its active count", async () => {
  let calledUrl;
  const provider = new SmartRecruitersProvider({
    companies: [company],
    request: async (url) => {
      calledUrl = new URL(url);
      return { totalFound: 12, content: [{ company: { name: "Example Co" } }] };
    }
  });
  const result = await provider.validateCompany("exampleco");
  assert.equal(calledUrl.pathname, "/v1/companies/exampleco/postings");
  assert.equal(calledUrl.searchParams.get("limit"), "1");
  assert.equal(result.isValid, true);
  assert.equal(result.totalJobsFetched, 12);
  assert.equal(result.companyName, "Example Co");
});

test("SmartRecruiters rejects an invalid company identifier response without losing configured status", async () => {
  const provider = new SmartRecruitersProvider({
    companies: [company],
    request: async () => {
      const error = new Error("Provider returned HTTP 404");
      error.status = 404;
      throw error;
    }
  });
  const jobs = await provider.searchJobs();
  assert.deepEqual(jobs, []);
  assert.equal(provider.companySyncErrors.get("exampleco").status, 404);
});

test("SmartRecruiters provider retries rate-limited public API requests", async () => {
  const originalFetch = globalThis.fetch;
  let attempts = 0;
  globalThis.fetch = async () => {
    attempts += 1;
    if (attempts < 3) return new Response("", { status: 429 });
    return new Response(JSON.stringify({ offset: 0, limit: 1, totalFound: 0, content: [] }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  };
  try {
    const response = await fetchJson("https://api.smartrecruiters.com/test");
    assert.equal(response.totalFound, 0);
    assert.equal(attempts, 3);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

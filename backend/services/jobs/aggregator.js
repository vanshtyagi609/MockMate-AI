import { CompanySource, Job, JobSource, Notification, Resume, SmartRecruitersCompany, User, UserProfile } from "../../models.js";
import { providerById, providerStatuses, providers } from "./providers/index.js";
import { calculateMatch } from "./matcher.js";

const syncCooldownMs = 10 * 60 * 1000;
const highMatchThreshold = 80;
let refreshInProgress = null;
let lastRefreshAt = 0;
let lastRefreshResult = null;

const boardKey = (job) => `${job.source}:${job.sourceBoard}:${job.sourceJobId}`;
const normalized = (value = "") => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function isSimilar(left, right) {
  const sameTitle = normalized(left.title) === normalized(right.title);
  const sameCompany = normalized(left.company) === normalized(right.company);
  const sameLocation = !left.location || !right.location || normalized(left.location) === normalized(right.location);
  return sameTitle && sameCompany && sameLocation;
}

function dedupe(jobs) {
  const bySourceId = new Set();
  const result = [];
  for (const job of jobs) {
    const key = boardKey(job);
    if (bySourceId.has(key)) continue;
    bySourceId.add(key);
    const duplicate = result.find((candidate) =>
      candidate.canonicalUrl === job.canonicalUrl || isSimilar(candidate, job)
    );
    if (duplicate) {
      duplicate.sourceReferences.push({
        provider: job.source, sourceJobId: job.sourceJobId, sourceBoard: job.sourceBoard, url: job.url
      });
    } else {
      result.push({ ...job, sourceReferences: [] });
    }
  }
  return result;
}

async function notifyForNewJob(job) {
  const users = await User.find().select("_id").lean();
  for (const user of users) {
    const resume = await Resume.findOne({ user: user._id }).select("+extractedText").sort("-createdAt").lean();
    if (!resume) continue;
    const profile = await UserProfile.findOne({ user: user._id }).lean();
    const match = calculateMatch(resume, profile, job);
    if (!match || match.matchScore < highMatchThreshold) continue;
    try {
      await Notification.create({
        user: user._id, type: "high_match_job", job: job._id, matchScore: match.matchScore
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }
}

async function persistJobs(jobs) {
  const fresh = [];
  for (const data of dedupe(jobs)) {
    const now = new Date();
    let existing = await Job.findOne({
      source: data.source, sourceBoard: data.sourceBoard, sourceJobId: data.sourceJobId
    });
    if (!existing && data.canonicalUrl) {
      existing = await Job.findOne({ canonicalUrl: data.canonicalUrl });
    }
    if (!existing) {
      existing = await Job.findOne({
        title: data.title, company: data.company, location: data.location || ""
      });
    }
    if (existing) {
      const newSource = {
        provider: data.source, sourceJobId: data.sourceJobId, sourceBoard: data.sourceBoard, url: data.url
      };
      await Job.updateOne(
        { _id: existing._id },
        {
          $set: { lastSeenAt: now, isActive: true },
          ...(!existing.sourceReferences.some((item) => item.provider === newSource.provider && item.sourceJobId === newSource.sourceJobId)
            ? { $addToSet: { sourceReferences: newSource } }
            : {})
        }
      );
      continue;
    }
    try {
      const job = await Job.create({ ...data, lastSeenAt: now, isActive: true });
      fresh.push(job);
    } catch (error) {
      if (error.code !== 11000) throw error;
      const duplicate = await Job.findOne({
        $or: [
          { source: data.source, sourceBoard: data.sourceBoard, sourceJobId: data.sourceJobId },
          { canonicalUrl: data.canonicalUrl }
        ]
      });
      if (duplicate) {
        await Job.updateOne({ _id: duplicate._id }, {
          $set: { lastSeenAt: now, isActive: true },
          $addToSet: { sourceReferences: { provider: data.source, sourceJobId: data.sourceJobId, sourceBoard: data.sourceBoard, url: data.url } }
        });
      }
    }
  }
  await Promise.all(fresh.map((job) => notifyForNewJob(job)));
  return fresh.length;
}

async function updateSourceStatus(provider, status, extra = {}) {
  await Promise.all(provider.boards.filter((board) => board.active !== false).map(({ id }) => JobSource.findOneAndUpdate(
    { provider: provider.id, boardId: id },
    {
      $set: {
        status,
        lastAttemptAt: new Date(),
        ...(status === "available" ? { lastSuccessfulSyncAt: new Date(), lastError: "" } : {}),
        ...extra
      }
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  )));
}

export async function syncProvider(provider, { force = false } = {}) {
  if (provider.id === "smartrecruiters") await provider.loadCompanies();
  if (!provider.isConfigured) return { provider: provider.id, status: "unavailable", added: 0 };
  if (provider.id === "smartrecruiters") {
    const activeCompanies = provider.companies.filter((company) => company.active);
    await Promise.all(activeCompanies.map((company) => SmartRecruitersCompany.findOneAndUpdate(
      { identifier: company.identifier },
      {
        $set: {
          name: company.name,
          careerPageUrl: company.careerPageUrl,
          active: company.active !== false
        }
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    )));
    await SmartRecruitersCompany.updateMany(
      { identifier: { $nin: activeCompanies.map((company) => company.identifier) } },
      { $set: { active: false } }
    );
  }
  if (!force) {
    const sources = await JobSource.find({ provider: provider.id }).lean();
    const lastSuccess = Math.max(0, ...sources.map((item) => item.lastSuccessfulSyncAt?.getTime() || 0));
    if (Date.now() - lastSuccess < syncCooldownMs) {
      return { provider: provider.id, status: "cached", added: 0, lastSuccessfulSyncAt: new Date(lastSuccess) };
    }
  }

  await updateSourceStatus(provider, "syncing");
  try {
    const jobs = await provider.searchJobs("", {});
    const added = await persistJobs(jobs);
    const activeBoards = provider.boards.filter((board) => board.active !== false);
    const counts = new Map(activeBoards.map(({ id }) => [id, 0]));
    for (const job of jobs) counts.set(job.sourceBoard, (counts.get(job.sourceBoard) || 0) + 1);
    const failedBoards = provider.companySyncErrors || new Map();
    const incompleteBoards = provider.incompleteCompanies || new Set();
    for (const [boardId, count] of counts) {
      if (failedBoards.has(boardId)) {
        await JobSource.findOneAndUpdate(
          { provider: provider.id, boardId },
          { $set: { status: "error", lastAttemptAt: new Date(), lastError: failedBoards.get(boardId).message.slice(0, 300) } },
          { upsert: true, new: true }
        );
        if (provider.id === "smartrecruiters") {
          await CompanySource.findOneAndUpdate(
            { provider: "smartrecruiters", companyIdentifier: boardId },
            { $set: { lastSyncStatus: "error" } }
          );
        }
        continue;
      }
      const isPartial = incompleteBoards.has(boardId);
      await JobSource.findOneAndUpdate(
        { provider: provider.id, boardId },
        { $set: {
          status: "available",
          lastAttemptAt: new Date(),
          lastSuccessfulSyncAt: new Date(),
          lastError: isPartial ? `Partial sync: first ${count} postings fetched` : "",
          jobCount: count
        } },
        { upsert: true, new: true }
      );
      if (provider.id === "smartrecruiters") {
        await SmartRecruitersCompany.findOneAndUpdate(
          { identifier: boardId },
          { $set: { lastSynchronizedAt: new Date() } }
        );
        await CompanySource.findOneAndUpdate(
          { provider: "smartrecruiters", companyIdentifier: boardId },
          {
            $set: {
              lastSyncedAt: new Date(),
              lastSyncStatus: isPartial ? "partial" : "success",
              totalJobsFetched: count
            }
          }
        );
      }
      if (isPartial) continue;
      const ids = jobs.filter((job) => job.sourceBoard === boardId).map((job) => job.sourceJobId);
      await Job.updateMany(
        { source: provider.id, sourceBoard: boardId, sourceJobId: { $nin: ids } },
        { $set: { isActive: false } }
      );
    }
    const errors = [...failedBoards].map(([company, error]) => ({ company, message: error.message }));
    const partialBoardsList = [...incompleteBoards];
    return {
      provider: provider.id,
      status: errors.length || partialBoardsList.length ? (jobs.length ? "partial" : "error") : "available",
      total: jobs.length,
      added,
      ...(errors.length && { errors }),
      ...(partialBoardsList.length && { partialBoards: partialBoardsList })
    };
  } catch (error) {
    await updateSourceStatus(provider, "error", { lastError: error.message.slice(0, 300) });
    if (provider.id === "smartrecruiters") {
      await CompanySource.updateMany(
        { provider: "smartrecruiters", isActive: true },
        { $set: { lastSyncStatus: "error" } }
      );
    }
    return { provider: provider.id, status: "error", added: 0, error: error.message };
  }
}

export async function syncSmartRecruitersCompany(companySourceId) {
  const source = await CompanySource.findOne({
    _id: companySourceId,
    provider: "smartrecruiters",
    isActive: true
  });
  if (!source) return { status: "not_found", added: 0 };

  const provider = providerById("smartrecruiters");
  await provider.loadCompanies();
  const company = provider.companies.find((item) => item.identifier === source.companyIdentifier);
  if (!company) return { status: "unavailable", added: 0 };
  source.lastSyncStatus = "syncing";
  await source.save();

  try {
    const jobs = await provider.searchCompany(company, "", {});
    const added = await persistJobs(jobs);
    const now = new Date();
    const isPartial = provider.incompleteCompanies.has(company.identifier);
    if (!isPartial) {
      const ids = jobs.map((job) => job.sourceJobId);
      await Job.updateMany(
        { source: "smartrecruiters", sourceBoard: company.identifier, sourceJobId: { $nin: ids } },
        { $set: { isActive: false } }
      );
    }
    await Promise.all([
      CompanySource.updateOne(
        { _id: source._id },
        { $set: { lastSyncedAt: now, lastSyncStatus: isPartial ? "partial" : "success", totalJobsFetched: jobs.length } }
      ),
      JobSource.findOneAndUpdate(
        { provider: "smartrecruiters", boardId: company.identifier },
        { $set: {
          status: "available",
          lastAttemptAt: now,
          lastSuccessfulSyncAt: now,
          lastError: isPartial ? `Partial sync: first ${jobs.length} postings fetched` : "",
          jobCount: jobs.length
        } },
        { upsert: true, new: true }
      )
    ]);
    return { status: isPartial ? "partial" : "success", totalJobsFetched: jobs.length, added, lastSyncedAt: now };
  } catch (error) {
    await Promise.all([
      CompanySource.updateOne({ _id: source._id }, { $set: { lastSyncStatus: "error" } }),
      JobSource.findOneAndUpdate(
        { provider: "smartrecruiters", boardId: company.identifier },
        { $set: { status: "error", lastAttemptAt: new Date(), lastError: error.message.slice(0, 300) } },
        { upsert: true, new: true }
      )
    ]);
    return { status: "error", error: error.message };
  }
}

export async function refreshJobs({ force = false } = {}) {
  if (refreshInProgress) return refreshInProgress;
  if (!force && lastRefreshResult && Date.now() - lastRefreshAt < syncCooldownMs) return lastRefreshResult;
  refreshInProgress = Promise.all(providers.map((provider) => syncProvider(provider, { force })))
    .then((results) => {
      lastRefreshAt = Date.now();
      const lastSuccess = Math.max(0, ...results.map((result) =>
        result.status === "available" || result.status === "partial"
          ? lastRefreshAt
          : result.lastSuccessfulSyncAt ? new Date(result.lastSuccessfulSyncAt).getTime() : 0
      ));
      lastRefreshResult = {
        lastAttemptAt: new Date(lastRefreshAt).toISOString(),
        lastSuccessfulSyncAt: lastSuccess ? new Date(lastSuccess).toISOString() : null,
        results,
        providers: providerStatuses()
      };
      return lastRefreshResult;
    })
    .finally(() => { refreshInProgress = null; });
  return refreshInProgress;
}

export async function getSourceStatuses() {
  const smartRecruiters = providerById("smartrecruiters");
  await smartRecruiters.loadCompanies();
  const stored = await JobSource.find().lean();
  const byBoard = new Map(stored.map((item) => [`${item.provider}:${item.boardId}`, item]));
  return providerStatuses().map((provider) => ({
    ...provider,
    boards: provider.configuredBoards.map(({ id, company }) => {
      const state = byBoard.get(`${provider.provider}:${id}`);
      return {
        id, company,
        status: state?.status || "idle",
        lastSuccessfulSyncAt: state?.lastSuccessfulSyncAt || null,
        jobCount: state?.jobCount || 0,
        error: state?.lastError || null
      };
    })
  }));
}

export async function getJobSourceDetail(job) {
  const provider = providerById(job.source);
  if (provider?.id === "smartrecruiters") await provider.loadCompanies();
  if (!provider?.isConfigured) return null;
  return provider.getJobDetails(job.sourceJobId, job.sourceBoard);
}

export function startJobSyncScheduler() {
  const minutes = Math.max(5, Number(process.env.JOB_SYNC_INTERVAL_MINUTES) || 30);
  const run = () => refreshJobs().catch((error) => console.error("Scheduled job sync failed:", error.message));
  run();
  const timer = setInterval(run, minutes * 60 * 1000);
  timer.unref();
}

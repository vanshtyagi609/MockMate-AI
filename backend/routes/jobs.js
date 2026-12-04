import express from "express";
import { auth } from "../middleware/auth.js";
import { Application, Job, JobMatch, Resume, SavedJob, UserProfile } from "../models.js";
import { calculateMatch, saveMatches, saveMatch } from "../services/jobs/matcher.js";
import { getJobSourceDetail, getSourceStatuses, refreshJobs } from "../services/jobs/aggregator.js";
import { SmartRecruitersCompany } from "../models.js";

const router = express.Router();
router.use(auth);
const asyncHandler = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

const demoJobs = [
  { title:"Frontend Engineer", company:"Northstar Labs", location:"Bangalore, India", workMode:"hybrid", employmentType:"Full-time", experience:"1-3 years", salary:"₹12–18 LPA", skills:["React","JavaScript","Tailwind"], description:"Build polished, accessible product experiences for an analytics platform.", url:"https://example.invalid/demo/frontend", source:"demo", sourceName:"Demo listing", sourceJobId:"demo-frontend", sourceBoard:"demo" },
  { title:"Product Analyst", company:"Canopy Systems", location:"Remote", workMode:"remote", employmentType:"Full-time", experience:"2-4 years", salary:"₹10–16 LPA", skills:["SQL","Analytics","Python"], description:"Turn product data into clear decisions and partner with design and engineering teams.", url:"https://example.invalid/demo/analyst", source:"demo", sourceName:"Demo listing", sourceJobId:"demo-analyst", sourceBoard:"demo" },
  { title:"Backend Developer", company:"OrbitWorks", location:"Hyderabad, India", workMode:"onsite", employmentType:"Full-time", experience:"2-5 years", salary:"₹14–22 LPA", skills:["Node.js","MongoDB","Express"], description:"Design reliable APIs and data workflows for collaborative business applications.", url:"https://example.invalid/demo/backend", source:"demo", sourceName:"Demo listing", sourceJobId:"demo-backend", sourceBoard:"demo" }
];

function parseSalary(value = "") {
  const amount = String(value).match(/(\d+(?:\.\d+)?)/);
  if (!amount) return null;
  const number = Number(amount[1]);
  if (/lpa|lakh/i.test(value)) return number * 100000;
  if (/\bk\b/i.test(value)) return number * 1000;
  return number;
}

export function applyFilters(query, filters, includeDemo = false) {
  const clauses = [
    { isActive: true },
    { source: { $in: includeDemo ? ["smartrecruiters", "demo"] : ["smartrecruiters"] } }
  ];
  const match = (key, value) => {
    if (value) clauses.push({ [key]: { $regex: String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } });
  };
  clauses.push({ $or: [{ expiresAt: { $exists: false } }, { expiresAt: null }, { expiresAt: { $gt: new Date() } }] });
  match("source", filters.source);
  match("title", filters.role);
  match("location", filters.location);
  match("experience", filters.experience);
  match("workMode", filters.workMode);
  if (query) {
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    clauses.push({ $or: ["title", "company", "description", "skills"].map((key) => ({ [key]: { $regex: escaped, $options: "i" } })) });
  }
  if (filters.minSalary) {
    clauses.push({ salary: { $exists: true, $ne: "" } });
  }
  return clauses.length === 1 ? clauses[0] : { $and: clauses };
}

router.get("/sources", asyncHandler(async (_req, res) => {
  const [statuses, companies] = await Promise.all([
    getSourceStatuses(),
    SmartRecruitersCompany.find().sort("name").lean()
  ]);
  res.json({ providers: statuses, smartRecruitersCompanies: companies });
}));

router.get("/smartrecruiters/companies", asyncHandler(async (_req, res) => {
  res.json(await SmartRecruitersCompany.find().sort("name").lean());
}));

router.post("/refresh", asyncHandler(async (req, res) => {
  const force = req.body.force === true;
  const result = await refreshJobs({ force });
  res.json(result);
}));

router.get("/matches", asyncHandler(async (req, res) => {
  return listJobs(req, res, "best");
}));

async function listJobs(req, res, forcedTab) {
  const {
    q = "", search = "", tab = "all", source, role, location, experience,
    minSalary, minMatch, workMode, employmentType, department, page = "1", limit = "30"
  } = req.query;
  const activeTab = forcedTab || tab;
  const query = String(q || search).trim().slice(0, 100);
  const pageNumber = Math.max(1, Math.min(10000, Number.parseInt(page, 10) || 1));
  const pageSize = Math.max(1, Math.min(100, Number.parseInt(limit, 10) || 30));
  const filters = { source, role, location, experience, minSalary, workMode, employmentType, department };
  const includeDemo = process.env.NODE_ENV !== "production" && process.env.JOBS_DEMO_MODE === "true";
  const criteria = applyFilters(query, filters, includeDemo);

  if (activeTab === "remote") criteria.$and ? criteria.$and.push({ workMode: "remote" }) : criteria.workMode = "remote";
  if (activeTab === "saved") {
    const savedIds = await SavedJob.find({ user: req.user._id }).distinct("job");
    criteria.$and ? criteria.$and.push({ _id: { $in: savedIds } }) : criteria._id = { $in: savedIds };
  }

  if (includeDemo && activeTab !== "saved") {
    const demoCount = await Job.countDocuments({ source: "demo" });
    if (!demoCount) await Job.insertMany(demoJobs, { ordered: false });
  }

  if (employmentType || department) {
    const clause = {};
    if (employmentType) clause.employmentType = { $regex: String(employmentType).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    if (department) clause.department = { $regex: String(department).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    criteria.$and ? criteria.$and.push(clause) : criteria.$and = [criteria, clause];
  }

  const sort = { postedAt: -1, createdAt: -1 };
  const [total, fetchedJobs, resume, profile] = await Promise.all([
    Job.countDocuments(criteria),
    Job.find(criteria).sort(sort).skip(activeTab === "best" ? 0 : (pageNumber - 1) * pageSize)
      .limit(activeTab === "best" ? 1000 : pageSize).lean(),
    Resume.findOne({ user: req.user._id }).select("+extractedText").sort("-createdAt").lean(),
    UserProfile.findOne({ user: req.user._id }).lean()
  ]);
  let ranked = fetchedJobs.map((job) => ({ ...job, match: resume ? calculateMatch(resume, profile, job) : null }));
  const minimumMatch = Number(minMatch);
  if (Number.isFinite(minimumMatch) && minimumMatch > 0) ranked = ranked.filter((job) => (job.match?.matchScore || 0) >= minimumMatch);
  if (minSalary) ranked = ranked.filter((job) => (parseSalary(job.salary) || 0) >= Number(minSalary));
  if (activeTab === "best") ranked.sort((a, b) => (b.match?.matchScore || 0) - (a.match?.matchScore || 0));
  const resultsCount = activeTab === "best" || minSalary || minMatch ? ranked.length : total;
  const pageJobs = activeTab === "best" ? ranked.slice((pageNumber - 1) * pageSize, pageNumber * pageSize) : ranked;
  if (resume) {
    const savedMatches = await saveMatches(req.user._id, pageJobs, resume, profile);
    pageJobs.forEach((job, index) => { job.match = savedMatches[index]; });
    if (activeTab === "best") pageJobs.sort((a, b) => (b.match?.matchScore || 0) - (a.match?.matchScore || 0));
  }
  res.json({
    jobs: pageJobs,
    total: resultsCount,
    page: pageNumber,
    pages: Math.ceil(resultsCount / pageSize),
    resumeAvailable: Boolean(resume)
  });
}

router.get("/", asyncHandler(listJobs));

router.get("/saved", asyncHandler(async (req, res) => {
  const [saved, resume, profile] = await Promise.all([
    SavedJob.find({ user: req.user._id })
      .populate({ path: "job", match: { source: "smartrecruiters" } })
      .sort("-createdAt").lean(),
    Resume.findOne({ user: req.user._id }).select("+extractedText").sort("-createdAt").lean(),
    UserProfile.findOne({ user: req.user._id }).lean()
  ]);
  const savedJobs = saved.filter((item) => item.job).map((item) => item.job);
  const matches = resume ? await saveMatches(req.user._id, savedJobs, resume, profile) : savedJobs.map(() => null);
  const jobs = savedJobs.map((job, index) => ({ ...job, match: matches[index] }));
  res.json(jobs);
}));

router.get("/:id/details", asyncHandler(async (req, res) => {
  const job = await Job.findOne({ _id: req.params.id, isActive: true });
  if (!job) return res.status(404).json({ message: "Job listing is no longer available" });
  const sourceDetails = await getJobSourceDetail(job);
  res.json(sourceDetails || job);
}));

router.post("/:id/save", asyncHandler(async (req, res) => {
  const job = await Job.findById(req.params.id);
  if (!job) return res.status(404).json({ message: "Job not found" });
  try {
    await SavedJob.create({ user: req.user._id, job: job._id });
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
  res.status(201).json({ saved: true });
}));

router.delete("/:id/save", asyncHandler(async (req, res) => {
  await SavedJob.findOneAndDelete({ user: req.user._id, job: req.params.id });
  res.json({ saved: false });
}));

router.post("/:id/track", asyncHandler(async (req, res) => {
  const job = await Job.findById(req.params.id);
  if (!job) return res.status(404).json({ message: "Job not found" });
  const application = await Application.create({
    user: req.user._id, job: job._id, company: job.company, title: job.title,
    location: job.location, jobUrl: job.applicationUrl || job.url, status: "Interested",
    history: [{ status: "Interested" }]
  });
  res.status(201).json(application);
}));

router.post("/:id/match", asyncHandler(async (req, res) => {
  const [job, resume, profile] = await Promise.all([
    Job.findById(req.params.id).lean(),
    Resume.findOne({ user: req.user._id }).select("+extractedText").sort("-createdAt").lean(),
    UserProfile.findOne({ user: req.user._id }).lean()
  ]);
  if (!job) return res.status(404).json({ message: "Job not found" });
  if (!resume) return res.status(400).json({ message: "Upload a resume before matching jobs" });
  const match = await saveMatch(req.user._id, job, resume, profile);
  res.json({ ...match.toObject(), demo: resume.analysis?.mode === "demo" });
}));

router.get("/:id/match", asyncHandler(async (req, res) => {
  const match = await JobMatch.findOne({ user: req.user._id, job: req.params.id }).lean();
  if (!match) return res.status(404).json({ message: "Match not found; refresh your job results" });
  res.json(match);
}));

export default router;

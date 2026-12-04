import mongoose from "mongoose";

const baseOptions = { timestamps: true };

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true, select: false },
  role: { type: String, enum: ["user", "admin"], default: "user" }
}, baseOptions);

const userProfileSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
  preferredRoles: { type: [String], default: [] },
  preferredLocations: { type: [String], default: [] },
  workModes: { type: [String], enum: ["remote", "hybrid", "onsite"], default: [] },
  experienceLevel: String,
  minSalary: Number,
  employmentTypes: { type: [String], default: [] }
}, baseOptions);

const resumeSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  originalName: String,
  filePath: { type: String, select: false },
  extractedText: { type: String, select: false },
  embedding: { type: [Number], select: false },
  embeddingProvider: String,
  analysis: mongoose.Schema.Types.Mixed
}, baseOptions);

const jobSchema = new mongoose.Schema({
  title: { type: String, required: true, index: true },
  company: { type: String, required: true, index: true },
  location: String,
  workMode: { type: String, enum: ["remote", "hybrid", "onsite"] },
  employmentType: String,
  experience: String,
  salary: String,
  department: String,
  skills: [String],
  description: String,
  embedding: { type: [Number], select: false },
  embeddingProvider: String,
  url: String,
  applicationUrl: String,
  source: { type: String, enum: ["demo", "naukri", "wellfound", "greenhouse", "lever", "ashby", "smartrecruiters", "external"], default: "external", index: true },
  sourceName: String,
  sourceJobId: String,
  sourceBoard: String,
  canonicalUrl: String,
  sourceReferences: [{
    _id: false,
    provider: String,
    sourceJobId: String,
    sourceBoard: String,
    url: String
  }],
  postedAt: Date,
  expiresAt: Date,
  lastSeenAt: Date,
  isActive: { type: Boolean, default: true, index: true }
}, baseOptions);
jobSchema.index({ source: 1, sourceBoard: 1, sourceJobId: 1 }, { unique: true, partialFilterExpression: { sourceJobId: { $type: "string" } } });
jobSchema.index({ canonicalUrl: 1 }, { unique: true, sparse: true });
jobSchema.index({ isActive: 1, postedAt: -1 });
jobSchema.index({ title: "text", company: "text", description: "text", skills: "text" });

const jobMatchSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  job: { type: mongoose.Schema.Types.ObjectId, ref: "Job", required: true, index: true },
  matchScore: { type: Number, min: 0, max: 100, required: true },
  matchedSkills: [String],
  missingSkills: [String],
  experienceCompatibility: String,
  locationCompatibility: String,
  semanticSimilarity: { type: Number, min: 0, max: 100, required: true },
  explanation: String,
  scoring: mongoose.Schema.Types.Mixed,
  profileUpdatedAt: Date,
  computedAt: { type: Date, default: Date.now }
}, baseOptions);
jobMatchSchema.index({ user: 1, job: 1 }, { unique: true });

const jobSourceSchema = new mongoose.Schema({
  provider: { type: String, required: true, enum: ["naukri", "wellfound", "greenhouse", "lever", "ashby", "smartrecruiters"] },
  boardId: { type: String, required: true },
  status: { type: String, enum: ["idle", "syncing", "available", "error", "unavailable"], default: "idle" },
  lastAttemptAt: Date,
  lastSuccessfulSyncAt: Date,
  lastError: String,
  jobCount: { type: Number, default: 0 }
}, baseOptions);
jobSourceSchema.index({ provider: 1, boardId: 1 }, { unique: true });

const smartRecruitersCompanySchema = new mongoose.Schema({
  name: { type: String, required: true },
  identifier: { type: String, required: true, unique: true, index: true },
  careerPageUrl: { type: String, required: true },
  active: { type: Boolean, default: true, index: true },
  lastSynchronizedAt: Date
}, baseOptions);

const companySourceSchema = new mongoose.Schema({
  companyName: { type: String, required: true, trim: true, maxlength: 120 },
  companyIdentifier: { type: String, required: true, trim: true, maxlength: 100 },
  provider: { type: String, required: true, enum: ["smartrecruiters"], default: "smartrecruiters" },
  careerPageUrl: { type: String, required: true },
  legacyIdentifiers: { type: [String], default: [] },
  isActive: { type: Boolean, default: true, index: true },
  lastSyncedAt: Date,
  lastSyncStatus: { type: String, enum: ["never", "syncing", "success", "partial", "error"], default: "never" },
  totalJobsFetched: { type: Number, min: 0, default: 0 }
}, baseOptions);
companySourceSchema.index({ provider: 1, companyIdentifier: 1 }, { unique: true });

const notificationSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  type: { type: String, enum: ["high_match_job"], required: true },
  job: { type: mongoose.Schema.Types.ObjectId, ref: "Job", required: true },
  matchScore: { type: Number, required: true },
  readAt: Date
}, baseOptions);
notificationSchema.index({ user: 1, job: 1, type: 1 }, { unique: true });

const savedJobSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  job: { type: mongoose.Schema.Types.ObjectId, ref: "Job", required: true }
}, baseOptions);
savedJobSchema.index({ user: 1, job: 1 }, { unique: true });

const applicationSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  job: { type: mongoose.Schema.Types.ObjectId, ref: "Job" },
  company: { type: String, required: true },
  title: { type: String, required: true },
  location: String,
  jobUrl: String,
  status: { type: String, enum: ["Interested", "Applied", "Assessment", "Interview", "Offer", "Rejected", "Withdrawn"], default: "Interested" },
  applicationDate: Date,
  followUpDate: Date,
  interviewDate: Date,
  notes: String,
  history: [{ status: String, changedAt: { type: Date, default: Date.now } }]
}, baseOptions);

const conversationSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  title: String,
  messages: [{ role: { type: String, enum: ["user", "assistant"] }, content: String }]
}, baseOptions);

export const User = mongoose.model("User", userSchema);
export const UserProfile = mongoose.model("UserProfile", userProfileSchema);
export const Resume = mongoose.model("Resume", resumeSchema);
export const Job = mongoose.model("Job", jobSchema);
export const JobMatch = mongoose.model("JobMatch", jobMatchSchema);
export const JobSource = mongoose.model("JobSource", jobSourceSchema);
export const SmartRecruitersCompany = mongoose.model("SmartRecruitersCompany", smartRecruitersCompanySchema);
export const CompanySource = mongoose.model("CompanySource", companySourceSchema);
export const Notification = mongoose.model("Notification", notificationSchema);
export const SavedJob = mongoose.model("SavedJob", savedJobSchema);
export const Application = mongoose.model("Application", applicationSchema);
export const AIConversation = mongoose.model("AIConversation", conversationSchema);

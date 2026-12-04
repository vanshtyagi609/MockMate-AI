import express from "express";
import { CompanySource, Job } from "../models.js";
import { auth, requireAdmin } from "../middleware/auth.js";
import { providerById } from "../services/jobs/providers/index.js";
import { extractSmartRecruitersIdentifier } from "../services/jobs/providers/smartrecruiters.js";
import { mapWithConcurrency } from "../services/jobs/text.js";
import { syncSmartRecruitersCompany } from "../services/jobs/aggregator.js";

const router = express.Router();
const provider = providerById("smartrecruiters");
const canonicalCareerUrl = (identifier) => `https://careers.smartrecruiters.com/${encodeURIComponent(identifier)}`;

router.use(auth, requireAdmin);
router.use((req, res, next) => {
  if (["POST", "PATCH"].includes(req.method) && req.body != null
      && (typeof req.body !== "object" || Array.isArray(req.body))) {
    return res.status(400).json({ message: "Request body must be a JSON object" });
  }
  next();
});
router.param("id", (req, res, next, id) => {
  if (!/^[a-f0-9]{24}$/i.test(id)) return res.status(400).json({ message: "Invalid company source identifier" });
  next();
});

async function validateIdentifier(identifier) {
  if (!identifier) return { status: 400, body: { message: "Enter a valid SmartRecruiters company identifier or career-page URL" } };
  try {
    const result = await provider.validateCompany(identifier);
    if (!result.isValid) return { status: 422, body: { ...result, companyIdentifier: identifier } };
    return { status: 200, body: { ...result, companyIdentifier: identifier, careerPageUrl: canonicalCareerUrl(identifier) } };
  } catch (error) {
    return {
      status: 502,
      body: { message: "Could not validate this company with the SmartRecruiters Posting API", detail: error.message }
    };
  }
}

router.get("/company-sources", async (_req, res, next) => {
  try {
    const sources = await CompanySource.find({ provider: "smartrecruiters" }).sort({ companyName: 1 }).lean();
    res.json(sources);
  } catch (error) {
    next(error);
  }
});

router.post("/company-sources/validate", async (req, res) => {
  const identifier = extractSmartRecruitersIdentifier(req.body.careerPageUrl || req.body.companyIdentifier || req.body.identifier);
  const result = await validateIdentifier(identifier);
  res.status(result.status).json(result.body);
});

router.post("/company-sources/discover", async (req, res, next) => {
  try {
    const candidates = Array.isArray(req.body.candidates) ? req.body.candidates : [];
    if (!candidates.length || candidates.length > 20) {
      return res.status(400).json({ message: "Provide between 1 and 20 SmartRecruiters career-page URLs" });
    }
    const results = await mapWithConcurrency(candidates, 3, async (candidate) => {
      const url = typeof candidate === "string" ? candidate : candidate?.careerPageUrl;
      const companyName = typeof candidate === "object" && typeof candidate.companyName === "string"
        ? candidate.companyName.trim().slice(0, 120)
        : "";
      const identifier = extractSmartRecruitersIdentifier(url);
      if (!identifier) {
        return { careerPageUrl: String(url || ""), isValid: false, message: "Not a supported SmartRecruiters career-page URL" };
      }
      const [existing, result] = await Promise.all([
        CompanySource.findOne({ provider: "smartrecruiters", companyIdentifier: identifier }).lean(),
        validateIdentifier(identifier)
      ]);
      return {
        ...result.body,
        careerPageUrl: canonicalCareerUrl(identifier),
        companyName: companyName || result.body.companyName || "",
        alreadyRegistered: Boolean(existing),
        isValid: result.status === 200
      };
    });
    res.json({ candidates: results });
  } catch (error) {
    next(error);
  }
});

router.post("/company-sources", async (req, res, next) => {
  try {
    const companyName = typeof req.body.companyName === "string" ? req.body.companyName.trim() : "";
    if (!companyName || companyName.length > 120) {
      return res.status(400).json({ message: "Company name is required and must be 120 characters or fewer" });
    }
    const identifier = extractSmartRecruitersIdentifier(req.body.careerPageUrl || req.body.companyIdentifier || req.body.identifier);
    const validation = await validateIdentifier(identifier);
    if (validation.status !== 200) return res.status(validation.status).json(validation.body);
    const source = await CompanySource.create({
      companyName,
      companyIdentifier: identifier,
      provider: "smartrecruiters",
      careerPageUrl: canonicalCareerUrl(identifier),
      isActive: true,
      lastSyncStatus: "never",
      totalJobsFetched: 0
    });
    res.status(201).json({ source, validatedPostingCount: validation.body.totalJobsFetched });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: "This SmartRecruiters company is already registered" });
    next(error);
  }
});

router.patch("/company-sources/:id", async (req, res, next) => {
  try {
    const source = await CompanySource.findOne({ _id: req.params.id, provider: "smartrecruiters" });
    if (!source) return res.status(404).json({ message: "Company source not found" });
    const updates = {};
    if (req.body.companyName !== undefined) {
      if (typeof req.body.companyName !== "string" || !req.body.companyName.trim() || req.body.companyName.trim().length > 120) {
        return res.status(400).json({ message: "Company name must be between 1 and 120 characters" });
      }
      updates.companyName = req.body.companyName.trim();
    }
    if (req.body.careerPageUrl !== undefined || req.body.companyIdentifier !== undefined || req.body.identifier !== undefined) {
      const identifier = extractSmartRecruitersIdentifier(req.body.careerPageUrl || req.body.companyIdentifier || req.body.identifier);
      const validation = await validateIdentifier(identifier);
      if (validation.status !== 200) return res.status(validation.status).json(validation.body);
      const duplicate = await CompanySource.findOne({
        provider: "smartrecruiters",
        companyIdentifier: identifier,
        _id: { $ne: source._id }
      }).lean();
      if (duplicate) return res.status(409).json({ message: "This SmartRecruiters company is already registered" });
      updates.companyIdentifier = identifier;
      updates.careerPageUrl = canonicalCareerUrl(identifier);
      if (identifier !== source.companyIdentifier) {
        updates.legacyIdentifiers = [...new Set([...(source.legacyIdentifiers || []), source.companyIdentifier])];
        updates.lastSyncedAt = null;
        updates.lastSyncStatus = "never";
        updates.totalJobsFetched = 0;
      }
    }
    if (req.body.isActive !== undefined) {
      if (typeof req.body.isActive !== "boolean") return res.status(400).json({ message: "isActive must be a boolean" });
      if (req.body.isActive && source.isActive !== true && !updates.companyIdentifier) {
        const validation = await validateIdentifier(source.companyIdentifier);
        if (validation.status !== 200) return res.status(validation.status).json(validation.body);
      }
      updates.isActive = req.body.isActive;
    }
    const previousIdentifier = source.companyIdentifier;
    Object.assign(source, updates);
    await source.save();
    if (updates.isActive === false || (updates.companyIdentifier && updates.companyIdentifier !== previousIdentifier)) {
      await Job.updateMany(
        { source: "smartrecruiters", sourceBoard: previousIdentifier },
        { $set: { isActive: false } }
      );
    }
    res.json(source);
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: "This SmartRecruiters company is already registered" });
    next(error);
  }
});

router.delete("/company-sources/:id", async (req, res, next) => {
  try {
    const source = await CompanySource.findOneAndUpdate(
      { _id: req.params.id, provider: "smartrecruiters" },
      { $set: { isActive: false } },
      { new: true }
    );
    if (!source) return res.status(404).json({ message: "Company source not found" });
    await Job.updateMany(
      { source: "smartrecruiters", sourceBoard: source.companyIdentifier },
      { $set: { isActive: false } }
    );
    res.json({ source, deactivated: true });
  } catch (error) {
    next(error);
  }
});

router.post("/company-sources/:id/sync", async (req, res, next) => {
  try {
    const result = await syncSmartRecruitersCompany(req.params.id);
    if (result.status === "not_found") return res.status(404).json({ message: "Active company source not found" });
    if (result.status === "error") return res.status(502).json({ message: "Company synchronization failed", detail: result.error });
    if (!["success", "partial"].includes(result.status)) {
      return res.status(409).json({ message: "Company source is inactive or unavailable for synchronization" });
    }
    res.json(result);
  } catch (error) {
    next(error);
  }
});

export default router;

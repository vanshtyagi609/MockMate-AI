import express from "express";
import { auth } from "../middleware/auth.js";
import { UserProfile } from "../models.js";

const router = express.Router();
router.use(auth);

router.get("/", async (req, res, next) => {
  try {
    const profile = await UserProfile.findOne({ user: req.user._id }).lean();
    res.json(profile || {
      preferredRoles: [], preferredLocations: [], workModes: [], employmentTypes: []
    });
  } catch (error) { next(error); }
});

router.put("/", async (req, res, next) => {
  try {
    const list = (value, label) => {
      if (value === undefined) return undefined;
      if (!Array.isArray(value) || value.length > 20 || value.some((item) => typeof item !== "string" || item.trim().length > 100)) {
        const error = new Error(`${label} must be a list of up to 20 short text values`);
        error.status = 400;
        throw error;
      }
      return [...new Set(value.map((item) => item.trim()).filter(Boolean))];
    };
    const workModes = list(req.body.workModes, "workModes");
    if (workModes?.some((mode) => !["remote", "hybrid", "onsite"].includes(mode))) {
      return res.status(400).json({ message: "workModes may contain remote, hybrid, or onsite" });
    }
    const minSalary = req.body.minSalary === undefined ? undefined : req.body.minSalary === null ? null : Number(req.body.minSalary);
    if (minSalary !== undefined && minSalary !== null && (!Number.isFinite(minSalary) || minSalary < 0 || minSalary > 1000000000)) {
      return res.status(400).json({ message: "minSalary must be a non-negative number" });
    }
    const changes = {
      preferredRoles: list(req.body.preferredRoles, "preferredRoles"),
      preferredLocations: list(req.body.preferredLocations, "preferredLocations"),
      workModes,
      employmentTypes: list(req.body.employmentTypes, "employmentTypes"),
      ...(minSalary !== undefined && { minSalary }),
      ...(typeof req.body.experienceLevel === "string" && { experienceLevel: req.body.experienceLevel.slice(0, 100) })
    };
    for (const key of Object.keys(changes)) if (changes[key] === undefined) delete changes[key];
    const profile = await UserProfile.findOneAndUpdate(
      { user: req.user._id },
      { $set: changes, $setOnInsert: { user: req.user._id } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    res.json(profile);
  } catch (error) { next(error); }
});

export default router;

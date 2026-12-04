import express from "express";
import { auth } from "../middleware/auth.js";
import { Application } from "../models.js";

const router = express.Router();
router.use(auth);

router.get("/", async (req, res) => {
  const applications = await Application.find({ user:req.user._id }).sort("-createdAt");
  res.json(applications);
});

router.post("/", async (req, res, next) => {
  try {
    const application = await Application.create({
      ...req.body, user:req.user._id,
      history:[{ status:req.body.status || "Interested" }]
    });
    res.status(201).json(application);
  } catch (error) { next(error); }
});

router.patch("/:id", async (req, res, next) => {
  try {
    const current = await Application.findOne({ _id:req.params.id, user:req.user._id });
    if (!current) return res.status(404).json({ message:"Application not found" });
    if (req.body.status && req.body.status !== current.status) {
      current.history.push({ status:req.body.status });
    }
    Object.assign(current, req.body);
    await current.save();
    res.json(current);
  } catch (error) { next(error); }
});

router.delete("/:id", async (req, res) => {
  const deleted = await Application.findOneAndDelete({ _id:req.params.id, user:req.user._id });
  if (!deleted) return res.status(404).json({ message:"Application not found" });
  res.json({ deleted:true });
});

router.get("/analytics/summary", async (req, res) => {
  const applications = await Application.find({ user:req.user._id });
  const byStatus = applications.reduce((acc,item) => ({ ...acc, [item.status]: (acc[item.status] || 0)+1 }), {});
  res.json({ total:applications.length, byStatus });
});
export default router;

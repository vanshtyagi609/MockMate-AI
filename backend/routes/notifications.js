import express from "express";
import { auth } from "../middleware/auth.js";
import { Notification } from "../models.js";

const router = express.Router();
router.use(auth);

router.get("/", async (req, res) => {
  const notifications = await Notification.find({ user: req.user._id })
    .populate("job")
    .sort("-createdAt")
    .limit(30)
    .lean();
  res.json(notifications);
});

router.patch("/:id/read", async (req, res) => {
  const updated = await Notification.findOneAndUpdate(
    { _id: req.params.id, user: req.user._id },
    { $set: { readAt: new Date() } },
    { new: true }
  );
  if (!updated) return res.status(404).json({ message: "Notification not found" });
  res.json({ read: true });
});

export default router;

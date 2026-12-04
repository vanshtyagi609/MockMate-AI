import express from "express";
import multer from "multer";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import pdfParse from "pdf-parse";
import { auth } from "../middleware/auth.js";
import { Resume } from "../models.js";
import { clampScore, generateAIResponse, getAIProvider } from "../services/ai.js";

const router = express.Router();
router.use(auth);
const uploadDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../uploads");
fs.mkdirSync(uploadDirectory, { recursive: true });
const upload = multer({
  dest: uploadDirectory,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_, file, cb) => cb(null, file.mimetype === "application/pdf")
});

router.get("/", async (req, res) => {
  const resumes = await Resume.find({ user: req.user._id }).sort("-createdAt");
  res.json(resumes);
});

router.post("/", upload.single("resume"), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ message: "A PDF resume smaller than 5 MB is required" });
    const parsed = await pdfParse(fs.readFileSync(req.file.path));
    const text = parsed.text.trim();
    if (!text) {
      await fs.promises.rm(req.file.path, { force: true });
      return res.status(400).json({ message: "No readable text was found in the PDF" });
    }
    const words = text.toLowerCase().match(/[a-z][a-z0-9+#.-]{1,}/g) || [];
    const vocabulary = [...new Set(words)];
    const knownSkills = ["javascript","typescript","react","node","mongodb","python","sql","git","aws","docker","express","css","html","tailwind"];
    let analysis;
    const provider = getAIProvider();
    if (provider) {
      const result = await generateAIResponse({
        system: `Analyze the supplied resume as a career coach. Return JSON with keys: technicalSkills (string array), languages (string array), frameworks (string array), education (string array), projects (string array), certifications (string array), experience (string array), preferredRoles (string array; include only roles explicitly indicated by the candidate), professionalSummary (string), strengths (string array), improvements (string array), bulletSuggestions (string array), and scores (object with clarity, impact, structure, relevance integer scores from 0 to 100). Base all observations on resume evidence; do not infer missing qualifications. Score each dimension against its named criterion, not employment likelihood. Keep arrays concise.`,
        json: true,
        messages: [{ role: "user", content: `Resume text:\n${text.slice(0, 14000)}` }]
      });
      const asList = (value) => Array.isArray(value) ? value.filter((item) => typeof item === "string").slice(0, 12) : [];
      const scores = {
        clarity: clampScore(result.scores?.clarity),
        impact: clampScore(result.scores?.impact),
        structure: clampScore(result.scores?.structure),
        relevance: clampScore(result.scores?.relevance)
      };
      const skills = [...new Set([...asList(result.technicalSkills), ...asList(result.languages), ...asList(result.frameworks)])].slice(0, 30);
      analysis = {
        mode: provider,
        score: Math.round(Object.values(scores).reduce((sum, score) => sum + score, 0) / 4),
        scores,
        skills,
        technicalSkills: asList(result.technicalSkills),
        languages: asList(result.languages),
        frameworks: asList(result.frameworks),
        education: asList(result.education),
        projects: asList(result.projects),
        certifications: asList(result.certifications),
        experience: asList(result.experience),
        preferredRoles: asList(result.preferredRoles),
        summary: typeof result.professionalSummary === "string" ? result.professionalSummary.slice(0, 1200) : "",
        strengths: asList(result.strengths),
        improvements: asList(result.improvements),
        bulletSuggestions: asList(result.bulletSuggestions)
      };
    } else {
      const skills = knownSkills.filter((skill) => vocabulary.includes(skill));
      const score = Math.min(96, 45 + skills.length * 5 + Math.min(20, Math.floor(text.length / 300)));
      analysis = {
        mode: "demo",
        score,
        scores: { clarity: score, impact: score, structure: score, relevance: score },
        skills,
        technicalSkills: skills,
        languages: [],
        frameworks: [],
        education: [],
        projects: [],
        certifications: [],
        experience: [],
        preferredRoles: [],
        summary: text.slice(0, 220).replace(/\s+/g, " "),
        strengths: [],
        improvements: ["Quantify achievements", "Add measurable project outcomes"],
        bulletSuggestions: []
      };
    }
    const resume = await Resume.create({
      user: req.user._id, originalName: req.file.originalname, filePath: req.file.path,
      extractedText: text,
      analysis
    });
    res.status(201).json({ id: resume._id, originalName: resume.originalName, analysis: resume.analysis });
  } catch (error) {
    if (req.file?.path) {
      try {
        await fs.promises.rm(req.file.path, { force: true });
      } catch (cleanupError) {
        console.error("Could not remove failed resume upload:", cleanupError.message);
      }
    }
    next(error);
  }
});
export default router;

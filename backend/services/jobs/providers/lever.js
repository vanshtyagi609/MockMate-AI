import { fetchJson, mapWithConcurrency, matchesFilters, normalizeJob, parseBoardConfig } from "../text.js";

export class LeverProvider {
  id = "lever";
  boards = parseBoardConfig(process.env.LEVER_BOARDS);
  isConfigured = this.boards.length > 0;

  async fetchBoard(boardId) {
    const postings = await fetchJson(`https://api.lever.co/v0/postings/${encodeURIComponent(boardId)}?mode=json`);
    return Array.isArray(postings) ? postings : [];
  }

  normalizeJob(job, board) {
    const categories = job.categories || {};
    return normalizeJob(job, {
      provider: this.id, boardId: board.id, company: board.company,
      sourceJobId: job.id, title: job.text,
      description: [job.descriptionPlain, job.additionalPlain, ...(job.lists || []).map((item) => item.text)].filter(Boolean).join(" "),
      location: categories.location || (categories.allLocations || []).join(", "),
      url: job.hostedUrl || job.applyUrl,
      postedAt: job.createdAt ? new Date(job.createdAt) : undefined,
      workMode: /remote/i.test(categories.commitment || "") ? "remote" : undefined,
      employmentType: categories.commitment || "",
      experience: categories.team || ""
    });
  }

  async searchJobs(query, filters) {
    const results = await mapWithConcurrency(this.boards, 5, async (board) =>
      (await this.fetchBoard(board.id)).map((job) => this.normalizeJob(job, board)).filter(Boolean)
    );
    return results.flat().filter((job) => matchesFilters(job, query, filters));
  }

  async getJobDetails(jobId, boardId) {
    const board = this.boards.find((item) => item.id === boardId);
    if (!board) return null;
    const job = (await this.fetchBoard(board.id)).find((item) => String(item.id) === String(jobId));
    return job ? this.normalizeJob(job, board) : null;
  }
}

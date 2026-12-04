import { fetchJson, mapWithConcurrency, matchesFilters, normalizeJob, parseBoardConfig } from "../text.js";

export class AshbyProvider {
  id = "ashby";
  boards = parseBoardConfig(process.env.ASHBY_BOARDS);
  isConfigured = this.boards.length > 0;

  async fetchBoard(boardId) {
    const response = await fetchJson(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(boardId)}?includeCompensation=true`);
    return Array.isArray(response.jobs) ? response.jobs : [];
  }

  normalizeJob(job, board) {
    return normalizeJob(job, {
      provider: this.id, boardId: board.id, company: board.company,
      sourceJobId: job.jobUrl || job.applyUrl,
      title: job.title,
      description: job.descriptionPlain || job.descriptionHtml,
      location: [job.location, ...(job.secondaryLocations || []).map((item) => item.location)].filter(Boolean).join(", "),
      url: job.jobUrl || job.applyUrl,
      postedAt: job.publishedAt,
      workMode: job.isRemote || /remote/i.test(job.workplaceType || "") ? "remote" : undefined,
      employmentType: job.employmentType,
      salary: job.compensation?.scrapeableCompensationSalarySummary || job.compensation?.compensationTierSummary || ""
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
    const job = (await this.fetchBoard(board.id)).find((item) => String(item.jobUrl || item.applyUrl) === String(jobId));
    return job ? this.normalizeJob(job, board) : null;
  }
}

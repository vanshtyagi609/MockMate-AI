import { fetchJson, mapWithConcurrency, matchesFilters, normalizeJob, parseBoardConfig } from "../text.js";

export class GreenhouseProvider {
  id = "greenhouse";
  boards = parseBoardConfig(process.env.GREENHOUSE_BOARDS);
  isConfigured = this.boards.length > 0;

  async fetchBoard(boardId) {
    const response = await fetchJson(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(boardId)}/jobs?content=true`);
    return Array.isArray(response.jobs) ? response.jobs : [];
  }

  normalizeJob(job, board) {
    return normalizeJob(job, {
      provider: this.id, boardId: board.id, company: board.company,
      sourceJobId: job.id, title: job.title, description: job.content,
      location: job.location?.name,
      url: job.absolute_url,
      postedAt: job.created_at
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

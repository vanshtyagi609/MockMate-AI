export class UnavailableProvider {
  constructor(id, note) {
    this.id = id;
    this.note = note;
    this.isConfigured = false;
    this.boards = [];
  }

  async searchJobs() {
    return [];
  }

  async getJobDetails() {
    return null;
  }

  normalizeJob() {
    return null;
  }
}

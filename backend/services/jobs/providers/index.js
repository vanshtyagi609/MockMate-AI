import { SmartRecruitersProvider } from "./smartrecruiters.js";

export const providers = [new SmartRecruitersProvider()];

export const providerById = (id) => providers.find((provider) => provider.id === id);

export function providerStatuses() {
  return providers.map((provider) => ({
    provider: provider.id,
    status: provider.isConfigured ? "configured" : "unavailable",
    configuredBoards: provider.boards.map(({ id, company, careerPageUrl, active }) => ({ id, company, careerPageUrl, active })),
    message: provider.isConfigured ? provider.note : provider.note || (provider.id === "smartrecruiters"
      ? "Add an authorized company from the admin dashboard."
      : `Set ${provider.id.toUpperCase()}_BOARDS in backend/.env`)
  }));
}

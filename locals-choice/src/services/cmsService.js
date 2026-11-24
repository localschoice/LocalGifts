import { apiFetch } from "../lib/api";

export const cmsService = {
  getByPrefix: (prefix, locale) =>
    apiFetch(`/api/cms?locale=${encodeURIComponent(locale)}&prefix=${encodeURIComponent(prefix)}`),
};

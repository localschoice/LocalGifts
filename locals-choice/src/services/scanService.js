import { apiFetch } from '../lib/api';

export const scanService = {
  getLocation: (scan_token) =>
    apiFetch(`/api/scan/location/${scan_token}`),

  validatePass: (pass_id, scan_token) =>
    apiFetch(`/api/validate/${pass_id}?loc=${encodeURIComponent(scan_token)}`),

  recordBenefitUsage: (body) =>
    apiFetch('/api/scan/use-benefit', { method: 'POST', body: JSON.stringify(body) }),
};

/**
 * Invite V2 (1 Dec 2026): the invitation endpoints (BACKEND routes/lg.customer.js /me/invites..., routes/lg.js /invite/...). Uses the shared
 * customer client, so a signed-in organiser's token is attached and guests simply call without one.
 */
import { customerApiClient } from '@/services/customerApi';

const enc = encodeURIComponent;
const tokenHeader = (editToken) => ({ headers: { 'X-Invite-Response-Token': editToken } });

export const inviteApi = {
  formats: () => customerApiClient.get('/api/lg/invite-formats'),
  // organiser
  mine: () => customerApiClient.get('/api/lg/me/invites'),
  get: (id) => customerApiClient.get(`/api/lg/me/invites/${enc(id)}`),
  create: (body) => customerApiClient.post('/api/lg/me/invites', body),
  update: (id, body) => customerApiClient.patch(`/api/lg/me/invites/${enc(id)}`, body),
  cancel: (id) => customerApiClient.post(`/api/lg/me/invites/${enc(id)}/cancel`),
  correctResponse: (id, responseId, body) => customerApiClient.patch(`/api/lg/me/invites/${enc(id)}/responses/${enc(responseId)}`, body),
  deleteResponse: (id, responseId) => customerApiClient.delete(`/api/lg/me/invites/${enc(id)}/responses/${enc(responseId)}`),
  uploadPhoto: (file) => {
    const form = new FormData();
    form.append('image', file);
    return customerApiClient.post('/api/lg/me/invites/photo', form, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
  // guest
  public: (token) => customerApiClient.get(`/api/lg/invite/${enc(token)}`),
  ownResponse: (token, editToken) => customerApiClient.get(`/api/lg/invite/${enc(token)}/response`, tokenHeader(editToken)),
  respond: (token, body) => customerApiClient.post(`/api/lg/invite/${enc(token)}/responses`, body),
  updateResponse: (token, editToken, body) => customerApiClient.put(`/api/lg/invite/${enc(token)}/response`, body, tokenHeader(editToken)),
};

/**
 * LocalGifts for Kids phase 2: API calls for child mode (X-LG-Child-Session, added by the customerApi interceptor) and for the adult's
 * My family screens (adult bearer). Contract: the backend's routes/lg.kidsChild.js and the /me/family routes in routes/lg.customer.js.
 */
import { customerApiClient } from '@/services/customerApi';

const enc = encodeURIComponent;

export const kidsChildApi = {
  // child mode
  me: () => customerApiClient.get('/api/lg/kids/child/me'),
  endSession: () => customerApiClient.delete('/api/lg/kids/child/session'),
  wishes: () => customerApiClient.get('/api/lg/kids/child/wishes'),
  addWish: (giftId) => customerApiClient.post('/api/lg/kids/child/wishes', { gift_id: giftId }),
  removeWish: (giftId) => customerApiClient.delete(`/api/lg/kids/child/wishes/${enc(giftId)}`),
  places: () => customerApiClient.get('/api/lg/kids/child/places'),
  addPlace: (locationId) => customerApiClient.post('/api/lg/kids/child/places', { location_id: locationId }),
  removePlace: (locationId) => customerApiClient.delete(`/api/lg/kids/child/places/${enc(locationId)}`),
  drafts: () => customerApiClient.get('/api/lg/kids/child/drafts'),
  createDraft: (body) => customerApiClient.post('/api/lg/kids/child/drafts', body),
  updateDraft: (id, body) => customerApiClient.patch(`/api/lg/kids/child/drafts/${enc(id)}`, body),
  deleteDraft: (id) => customerApiClient.delete(`/api/lg/kids/child/drafts/${enc(id)}`),
  gifts: () => customerApiClient.get('/api/lg/kids/child/gifts'),
  gift: (instanceId) => customerApiClient.get(`/api/lg/kids/child/gifts/${enc(instanceId)}`),
  createIntent: (action, objectId) =>
    customerApiClient.post('/api/lg/kids/child/intents', { action, ...(objectId ? { object_id: objectId } : {}) }),

  // adult: My family
  children: () => customerApiClient.get('/api/lg/me/family/children'),
  createChild: (body) => customerApiClient.post('/api/lg/me/family/children', body),
  child: (id, params) => customerApiClient.get(`/api/lg/me/family/children/${enc(id)}`, params ? { params } : undefined),
  updateChild: (id, body) => customerApiClient.patch(`/api/lg/me/family/children/${enc(id)}`, body),
  deleteChild: (id) => customerApiClient.delete(`/api/lg/me/family/children/${enc(id)}`),
  startChildSession: (id) => customerApiClient.post(`/api/lg/me/family/children/${enc(id)}/child-session`),
  assignGift: (id, instanceId) =>
    customerApiClient.post(`/api/lg/me/family/children/${enc(id)}/assignments`, { instance_id: instanceId }),
  unassignGift: (id, instanceId) =>
    customerApiClient.delete(`/api/lg/me/family/children/${enc(id)}/assignments/${enc(instanceId)}`),
  removeChildWish: (id, giftId) => customerApiClient.delete(`/api/lg/me/family/children/${enc(id)}/wishes/${enc(giftId)}`),
  removeChildDraft: (id, draftId) => customerApiClient.delete(`/api/lg/me/family/children/${enc(id)}/drafts/${enc(draftId)}`),
  resolveIntent: (intentId) => customerApiClient.post(`/api/lg/me/family/intents/${enc(intentId)}/resolve`),
};

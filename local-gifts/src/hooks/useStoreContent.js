'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { storeContentApi } from '@/services/api';
import { changeRequestKey } from '@/hooks/useProfile';

/** A4 merchant data: one query per screen, each mutation refreshes that screen's query. */
const keys = {
  hours: (id) => ['business', 'hours', id],
  exceptions: (id) => ['business', 'hour-exceptions', id],
  gallery: (id) => ['business', 'gallery', id],
  menuPhotos: (id) => ['business', 'menu-photos', id],
  menu: (id) => ['business', 'structured-menu', id],
};

const useKeyed = (key, fn, locationId) => useQuery({ queryKey: key, queryFn: () => fn().then((r) => r.data), enabled: !!locationId });

function useRefreshing(key, mutationFn) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn, onSuccess: () => queryClient.invalidateQueries({ queryKey: key }) });
}

/** Hours and gallery of a live business go to Admin, so the banner has to follow what was just saved. */
function useReviewedRefreshing(key, locationId, mutationFn) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: key });
      queryClient.invalidateQueries({ queryKey: changeRequestKey(locationId) });
    },
  });
}

export const useHours = (id) => useKeyed(keys.hours(id), () => storeContentApi.getHours(id), id);
export const useSaveHours = (id) => useReviewedRefreshing(keys.hours(id), id, (payload) => storeContentApi.saveHours(id, payload));

export const useExceptions = (id) => useKeyed(keys.exceptions(id), () => storeContentApi.listExceptions(id), id);
export const useSaveException = (id) => useRefreshing(keys.exceptions(id), ({ exceptionId, payload }) => (
  exceptionId ? storeContentApi.updateException(id, exceptionId, payload) : storeContentApi.createException(id, payload)
));
export const useDeleteException = (id) => useRefreshing(keys.exceptions(id), (exceptionId) => storeContentApi.deleteException(id, exceptionId));

export function useGalleryActions(id) {
  const key = keys.gallery(id);
  return {
    query: useKeyed(key, () => storeContentApi.getGallery(id), id),
    upload: useReviewedRefreshing(key, id, ({ file, fields }) => storeContentApi.uploadGalleryPhoto(id, file, fields)),
    update: useReviewedRefreshing(key, id, (payload) => storeContentApi.updateGalleryPhoto(id, payload)),
    reorder: useReviewedRefreshing(key, id, (urls) => storeContentApi.reorderGallery(id, urls)),
    replace: useReviewedRefreshing(key, id, ({ url, file }) => storeContentApi.replaceGalleryPhoto(id, url, file)),
    remove: useReviewedRefreshing(key, id, (url) => storeContentApi.deleteGalleryPhoto(id, url)),
  };
}

export function useMenuPhotoActions(id) {
  const key = keys.menuPhotos(id);
  return {
    query: useKeyed(key, () => storeContentApi.getMenuPhotos(id), id),
    upload: useRefreshing(key, ({ file, fields }) => storeContentApi.uploadMenuPhoto(id, file, fields)),
    update: useRefreshing(key, ({ photoId, ...payload }) => storeContentApi.updateMenuPhoto(id, photoId, payload)),
    reorder: useRefreshing(key, (ids) => storeContentApi.reorderMenuPhotos(id, ids)),
    replace: useRefreshing(key, ({ photoId, file }) => storeContentApi.replaceMenuPhoto(id, photoId, file)),
    remove: useRefreshing(key, (photoId) => storeContentApi.deleteMenuPhoto(id, photoId)),
  };
}

export function useStructuredMenu(id) {
  const key = keys.menu(id);
  return {
    query: useKeyed(key, () => storeContentApi.getStructuredMenu(id), id),
    createDraft: useRefreshing(key, () => storeContentApi.createMenuDraft(id).then((r) => r.data)),
    saveDraft: useRefreshing(key, ({ revisionId, ...payload }) => storeContentApi.saveMenuDraft(id, revisionId, payload).then((r) => r.data)),
    submit: useRefreshing(key, (revisionId) => storeContentApi.submitMenuDraft(id, revisionId).then((r) => r.data)),
    setVisibility: useRefreshing(key, (visibility) => storeContentApi.setMenuVisibility(id, visibility).then((r) => r.data)),
  };
}

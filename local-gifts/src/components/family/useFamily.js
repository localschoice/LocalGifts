'use client';

/**
 * Kids phase 2, My family (adult): react-query hooks over the /api/lg/me/family endpoints (services/kidsChildApi.js).
 * Every mutation invalidates the overview list and the child's detail, so counts and lists never show stale data.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { kidsChildApi } from '@/services/kidsChildApi';
import { useKidsStatus } from '@/hooks/useKids';

export const FAMILY_KEY = ['family-children'];
export const familyChildKey = (id) => ['family-child', id];

/** child_profiles: true only when Kids is on AND the backend's child-profile switch is on. */
export function useChildProfilesEnabled({ enabled = true } = {}) {
  const status = useKidsStatus({ enabled });
  return { enabled: status.data?.child_profiles === true, loading: status.isLoading };
}

export function useFamilyChildren({ enabled = true } = {}) {
  return useQuery({
    queryKey: FAMILY_KEY,
    queryFn: () => kidsChildApi.children().then((r) => r.data),
    enabled,
    retry: false,
  });
}

/** lang: the server returns Gift titles in this language (?lang=en). */
export function useFamilyChild(id, { enabled = true, lang } = {}) {
  return useQuery({
    queryKey: [...familyChildKey(id), lang ?? null],
    queryFn: () => kidsChildApi.child(id, lang ? { lang } : undefined).then((r) => r.data),
    enabled: enabled && !!id,
    retry: false,
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  return (id) => Promise.all([
    qc.invalidateQueries({ queryKey: FAMILY_KEY }),
    id ? qc.invalidateQueries({ queryKey: familyChildKey(id) }) : null,
  ]);
}

export function useCreateChild() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body) => kidsChildApi.createChild(body).then((r) => r.data),
    onSuccess: () => invalidate(),
  });
}

export function useUpdateChild(id) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body) => kidsChildApi.updateChild(id, body).then((r) => r.data),
    onSuccess: () => invalidate(id),
  });
}

export function useDeleteChild(id) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => kidsChildApi.deleteChild(id).then((r) => r.data),
    onSuccess: () => {
      qc.removeQueries({ queryKey: familyChildKey(id) });
      return qc.invalidateQueries({ queryKey: FAMILY_KEY });
    },
  });
}

/** 404 not_found on assign = the adult does not own that Gift instance. */
export function assignErrorMessage(err, t) {
  if (err?.response?.status === 404) return t('kf.assign.not_owned', 'This Gift is not in your own My Gifts.');
  return familyErrorMessage(err, t);
}

export function useAssignGift(id) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (instanceId) => kidsChildApi.assignGift(id, instanceId).then((r) => r.data),
    onSuccess: () => invalidate(id),
  });
}

export function useUnassignGift(id) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (instanceId) => kidsChildApi.unassignGift(id, instanceId).then((r) => r.data),
    onSuccess: () => invalidate(id),
  });
}

export function useRemoveChildWish(id) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (giftId) => kidsChildApi.removeChildWish(id, giftId).then((r) => r.data),
    onSuccess: () => invalidate(id),
  });
}

export function useRemoveChildDraft(id) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (draftId) => kidsChildApi.removeChildDraft(id, draftId).then((r) => r.data),
    onSuccess: () => invalidate(id),
  });
}

/** Fills {name} placeholders in a translated string. */
export function fill(str, vars) {
  return Object.entries(vars).reduce((s, [k, v]) => s.split(`{${k}}`).join(String(v ?? '')), str);
}

export const AGE_BANDS = ['0-3', '4-6', '7-9', '10-12', '13-17'];
export const ageKey = (band) => `kids.age.${String(band).replace('-', '_')}`;
export const AGE_FALLBACK = { '0-3': 'Ages 0–3', '4-6': 'Ages 4–6', '7-9': 'Ages 7–9', '10-12': 'Ages 10–12', '13-17': 'Ages 13–17' };

/** Days per month; February allows 29 (a 29 Feb birthday is shown on 28 Feb in non-leap years, client decision 10 Dec). */
export const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** A readable message for a failed family request. */
export function familyErrorMessage(err, t) {
  const code = err?.response?.data?.error;
  if (code === 'limit_reached') return t('kf.limit', 'You can add up to 8 child profiles.');
  if (code === 'already_assigned') return t('kf.assign.already', 'This Gift is linked to another child. Unlink it there first.');
  if (code === 'invalid_nickname') return t('kf.form.err_nickname', 'Enter a nickname (1 to 24 characters).');
  if (code === 'invalid_avatar') return t('kf.form.err_avatar', 'Choose an avatar.');
  if (code === 'invalid_age_band') return t('kf.form.err_age', 'Choose an age group.');
  if (code === 'invalid_birthday') return t('kf.form.err_birthday', 'Choose both a day and a month, or neither.');
  if (code === 'child_profiles_off') return t('kf.off', 'Child profiles are not available yet.');
  if (code === 'rate_limited' || err?.response?.status === 429) return t('kids.parent.locked', 'Too many attempts. Try again later or use account recovery.');
  return t('kf.error', 'Something went wrong. Please try again.');
}

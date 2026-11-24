import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { keys } from "../lib/query/keys";
import { authService } from "../services/authService";
import { addressService } from "../services/addressService";
import { setAccessToken } from "../lib/api";
import { safeSet, safeRemove } from "../lib/safeStorage";

const PASS_TOKEN_KEY = "lc_pass_token";

export function useMe() {
  return useQuery({
    queryKey: keys.auth.me(),
    queryFn: () => authService.me(),
    retry: false,
  });
}

export function useCustomerPass({ enabled = true } = {}) {
  return useQuery({
    queryKey: keys.auth.pass(),
    queryFn: async () => {
      const data = await authService.customerPass();
      if (data?.secure_token) {
        safeSet(PASS_TOKEN_KEY, data.secure_token);
      }
      return data;
    },
    retry: false,
    enabled,
  });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => authService.login(data),
    onSuccess: (data) => {
      if (data?.access_token) setAccessToken(data.access_token);
      qc.invalidateQueries({ queryKey: keys.auth.me() });
      qc.invalidateQueries({ queryKey: keys.auth.pass() });
    },
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    // Also clears the cross-device active-address pointer (server-side privacy
    // rule — session-only active-address data should not survive sign-out).
    // Runs alongside logout, while the token is still valid; a failure here
    // never blocks sign-out itself.
    mutationFn: () =>
      Promise.all([
        authService.logout(),
        addressService.clearActive().catch(() => null),
      ]),
    // onSettled (not onSuccess) so local state is wiped even if the API call fails
    onSettled: () => {
      setAccessToken(null);
      safeRemove(PASS_TOKEN_KEY);
      // Remove every cached query EXCEPT auth.me/auth.pass — qc.clear() would remove
      // those too, and removing a query out from under its still-mounted useQuery
      // observer (e.g. useMe() in App.js) disconnects that observer from the cache
      // entry: the setQueryData calls below would then write into a fresh entry the
      // observer never re-subscribes to, so components relying on it stay stuck
      // showing the last (logged-in) value until something remounts them.
      qc.removeQueries({
        predicate: (query) => query.queryKey[0] !== "auth",
      });
      // We already know the answer ("logged out") without asking the server again, so
      // set it directly — setQueryData notifies every subscribed component synchronously,
      // in this same tick, with no network dependency at all.
      qc.setQueryData(keys.auth.me(), null);
      qc.setQueryData(keys.auth.pass(), null);
    },
  });
}

export function useRegister() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => authService.register(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.auth.me() });
    },
  });
}

export function useForgotPassword() {
  return useMutation({ mutationFn: (data) => authService.forgotPassword(data) });
}

export function useResetPassword() {
  return useMutation({ mutationFn: (data) => authService.resetPassword(data) });
}

export function useDeleteAccount() {
  return useMutation({ mutationFn: (data) => authService.deleteAccount(data) });
}

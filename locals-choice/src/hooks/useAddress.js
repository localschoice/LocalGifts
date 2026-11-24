import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { keys } from "../lib/query/keys";
import { addressService } from "../services/addressService";
import { useMe } from "./useAuth";

// GET /api/customer/me already carries `activeAddress` (see BACKEND/API_DOCS.md
// §36) — reading it off useMe() avoids a second round trip on every page that
// needs it. Only useRefreshActiveAddress() below hits the endpoint directly,
// for the rare case of refreshing mid-session without a full /me refetch.
export function useActiveAddress() {
  const { data: me, isLoading } = useMe();
  return { activeAddress: me?.activeAddress ?? null, isLoading };
}

export function useRefreshActiveAddress() {
  const qc = useQueryClient();
  return useQuery({
    queryKey: keys.address.active(),
    queryFn: () => addressService.getActive(),
    enabled: false,
    onSuccess: (data) => {
      qc.setQueryData(keys.auth.me(), (old) =>
        old ? { ...old, activeAddress: data?.activeAddress ?? null } : old
      );
    },
  });
}

// Call once the user has genuinely confirmed a detected/manual/saved address —
// never for one still being previewed/edited. `address` must already have
// confirmed: true and confirmedAt set (the endpoint 400s otherwise).
export function useSetActiveAddress() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (address) => addressService.setActive(address),
    onSuccess: (data) => {
      const activeAddress = data?.activeAddress ?? null;
      qc.setQueryData(keys.auth.me(), (old) =>
        old ? { ...old, activeAddress } : old
      );
      qc.setQueryData(keys.address.active(), activeAddress);
    },
  });
}

// Picking a saved address to become the active one is still a PUT to
// /active-address (source: "saved") — saved addresses and the active pointer
// are separate resources, there's no dedicated "activate" endpoint.
export function useSetActiveFromSaved() {
  const setActive = useSetActiveAddress();
  return {
    ...setActive,
    activate: (savedAddress) => {
      // Strip savedAddress-only fields (id/labelType/customLabel/isDefault/
      // createdAt/updatedAt) — /active-address only accepts the base Address
      // shape.
      const {
        id, labelType, customLabel, isDefault, createdAt, updatedAt, // eslint-disable-line no-unused-vars
        ...addressFields
      } = savedAddress;
      return setActive.mutate({ ...addressFields, source: "saved" });
    },
  };
}

export function useClearActiveAddress() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => addressService.clearActive(),
    onSuccess: () => {
      qc.setQueryData(keys.auth.me(), (old) =>
        old ? { ...old, activeAddress: null } : old
      );
      qc.setQueryData(keys.address.active(), null);
    },
  });
}

export function useSavedAddresses() {
  return useQuery({
    queryKey: keys.address.list(),
    queryFn: () => addressService.list(),
  });
}

export function useCreateAddress() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload) => addressService.create(payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.address.list() }),
  });
}

export function useUpdateAddress() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }) => addressService.update(id, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.address.list() }),
  });
}

export function useDeleteAddress() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => addressService.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.address.list() }),
  });
}

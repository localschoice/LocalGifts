import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { deliveryAreaService } from "@/services/deliveryAreaService";

export function useDeliveryAreas() {
  return useQuery({
    queryKey: keys.deliveryAreas.list(),
    queryFn: () => deliveryAreaService.list(),
  });
}

export function useDeliveryArea(id) {
  return useQuery({
    queryKey: keys.deliveryAreas.detail(id),
    queryFn: () => deliveryAreaService.get(id),
    enabled: !!id,
  });
}

export function useCreateDeliveryArea() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => deliveryAreaService.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.deliveryAreas.all() });
    },
  });
}

export function useUpdateDeliveryArea() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }) => deliveryAreaService.update(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.deliveryAreas.all() });
    },
  });
}

export function useToggleDeliveryArea() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => deliveryAreaService.toggle(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.deliveryAreas.all() });
    },
  });
}

export function useDeleteDeliveryArea() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, force }) => deliveryAreaService.remove(id, { force }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.deliveryAreas.all() });
    },
  });
}

export function useEligibleLocations(areaId) {
  return useQuery({
    queryKey: keys.deliveryAreas.eligible(areaId),
    queryFn: () => deliveryAreaService.eligibleLocations(areaId),
    enabled: !!areaId,
  });
}

export function useAssignedLocations(areaId) {
  return useQuery({
    queryKey: keys.deliveryAreas.assigned(areaId),
    queryFn: () => deliveryAreaService.assignedLocations(areaId),
    enabled: !!areaId,
  });
}

function invalidateArea(qc, areaId) {
  qc.invalidateQueries({ queryKey: keys.deliveryAreas.eligible(areaId) });
  qc.invalidateQueries({ queryKey: keys.deliveryAreas.assigned(areaId) });
  qc.invalidateQueries({ queryKey: keys.deliveryAreas.list() });
}

export function useAssignLocations() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ areaId, locationIds, defaults }) => deliveryAreaService.assignLocations(areaId, locationIds, defaults),
    onSuccess: (_data, { areaId }) => invalidateArea(qc, areaId),
  });
}

export function useUpdateAssignment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ areaId, locationId, data }) => deliveryAreaService.updateAssignment(areaId, locationId, data),
    onSuccess: (_data, { areaId }) => invalidateArea(qc, areaId),
  });
}

export function useRemoveAssignment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ areaId, locationId }) => deliveryAreaService.removeAssignment(areaId, locationId),
    onSuccess: (_data, { areaId }) => invalidateArea(qc, areaId),
  });
}

export function useBulkRemoveAssignments() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ areaId, locationIds }) => deliveryAreaService.bulkRemoveAssignments(areaId, locationIds),
    onSuccess: (_data, { areaId }) => invalidateArea(qc, areaId),
  });
}

export function useLocationDeliveryAreas(locationId) {
  return useQuery({
    queryKey: keys.deliveryAreas.forLocation(locationId),
    queryFn: () => deliveryAreaService.locationDeliveryAreas(locationId),
    enabled: !!locationId,
  });
}

export function useReorderLocationPriority() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, orderedAreaIds }) => deliveryAreaService.reorderLocationPriority(locationId, orderedAreaIds),
    onSuccess: (_data, { locationId }) => {
      // Reordering touches every area this location is assigned to (their
      // "assigned locations" lists show this location's priority too), so
      // invalidate broadly rather than just this location's own view.
      qc.invalidateQueries({ queryKey: keys.deliveryAreas.forLocation(locationId) });
      qc.invalidateQueries({ queryKey: keys.deliveryAreas.all() });
    },
  });
}

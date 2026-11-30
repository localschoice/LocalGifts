import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { giftCalendarHolidaysService } from "@/services/giftCalendarHolidaysService";

/** Review-doc item 7 ("Gift Calendar") — mirrors useGiveTaxonomy.js's own shape. */
export function useGiftCalendarHolidays() {
  return useQuery({
    queryKey: keys.giftCalendarHolidays.list(),
    queryFn: () => giftCalendarHolidaysService.list().then((res) => res.holidays),
  });
}

export function useCreateGiftCalendarHoliday() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => giftCalendarHolidaysService.create(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.giftCalendarHolidays.all() }),
  });
}

export function useUpdateGiftCalendarHoliday() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }) => giftCalendarHolidaysService.update(id, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.giftCalendarHolidays.all() }),
  });
}

export function useRemoveGiftCalendarHoliday() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => giftCalendarHolidaysService.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.giftCalendarHolidays.all() }),
  });
}

/** LG.pdf point 4 (30 Nov 2026): occasions whose yearly date is missing. Lives under the holidays key, so saving a holiday refreshes it. */
export function useCalendarDateGaps() {
  return useQuery({
    queryKey: keys.giftCalendarHolidays.dateGaps(),
    queryFn: () => giftCalendarHolidaysService.dateGaps(),
    staleTime: 5 * 60 * 1000,
  });
}

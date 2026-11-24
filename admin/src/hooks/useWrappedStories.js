import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { wrappedStoryService } from "@/services/wrappedStoryService";

export function useWrappedVibes() {
  return useQuery({
    queryKey: keys.wrappedStories.vibes(),
    queryFn: () => wrappedStoryService.vibes(),
    staleTime: 5 * 60 * 1000,
  });
}

export function useWrappedStories(params) {
  return useQuery({
    queryKey: keys.wrappedStories.list(params),
    queryFn: () => wrappedStoryService.list(params),
    placeholderData: (prev) => prev,
  });
}

export function useWrappedStory(id) {
  return useQuery({
    queryKey: keys.wrappedStories.detail(id),
    queryFn: () => wrappedStoryService.get(id),
    enabled: !!id,
  });
}

function useInvalidating(mutationFn) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.wrappedStories.all() }),
  });
}

export const useCreateWrappedStory = () => useInvalidating((data) => wrappedStoryService.create(data));
export const useUpdateWrappedStory = () => useInvalidating(({ id, data }) => wrappedStoryService.update(id, data));
export const useSaveWrappedContent = () =>
  useInvalidating(({ id, locale, data }) => wrappedStoryService.saveContent(id, locale, data));
export const useWrappedTransition = () =>
  useInvalidating(({ id, locale, action }) => wrappedStoryService.transition(id, locale, action));
export const useImportWrappedStories = () =>
  useInvalidating(({ rows, apply }) => wrappedStoryService.importRows(rows, apply));

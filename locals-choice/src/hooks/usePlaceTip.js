import { useMutation } from "@tanstack/react-query";
import { placeTipService } from "../services/placeTipService";

export function usePlaceTip() {
  return useMutation({
    mutationFn: (data) => placeTipService.send(data),
  });
}

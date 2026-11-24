import { useMutation } from "@tanstack/react-query";
import { initiativeTipService } from "../services/initiativeTipService";

export function useInitiativeTip() {
  return useMutation({
    mutationFn: (data) => initiativeTipService.send(data),
  });
}

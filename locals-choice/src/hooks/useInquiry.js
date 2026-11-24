import { useMutation } from "@tanstack/react-query";
import { inquiryService } from "../services/inquiryService";

export function useInquiry() {
  return useMutation({
    mutationFn: (data) => inquiryService.send(data),
  });
}

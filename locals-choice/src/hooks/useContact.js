import { useMutation } from "@tanstack/react-query";
import { contactService } from "../services/contactService";

export function useContact() {
  return useMutation({
    mutationFn: (data) => contactService.send(data),
  });
}

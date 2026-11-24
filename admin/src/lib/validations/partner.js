import { z } from "zod";

export const createPartnerSchema = z.object({
  name:  z.string().min(1, "Name is required"),
  email: z.string().min(1, "Email is required").email("Enter a valid email"),
});

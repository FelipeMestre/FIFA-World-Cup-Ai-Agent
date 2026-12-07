import { z } from "zod";

export const currentUserSchema = z.object({
  id: z.number().int(),
  email: z.string().email(),
  name: z.string().min(1).max(128),
  is_admin: z.boolean(),
  // Defaults to a registered session so the shell keeps working against a
  // backend that does not send the flag yet (the two deploy separately).
  is_guest: z.boolean().default(false),
});

export type CurrentUser = z.infer<typeof currentUserSchema>;

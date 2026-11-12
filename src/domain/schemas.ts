import z from "zod";

export const logInSchema = z.object({
  email: z.email().trim().toLowerCase(),
  password: z.string().min(1).max(200)
});

export type LogInBody = z.infer<typeof logInSchema>;

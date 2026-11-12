import z from "zod";

export const logInSchema = z.object({
  email: z.email().trim().toLowerCase(),
  password: z.string().min(1).max(200)
});
export type LogInBody = z.infer<typeof logInSchema>;

export const ticketSchema = z.object({
  subject: z.string().trim().min(1).max(200),
  body: z.string().min(1).max(5000)
});
export type CreateTicketBody = z.infer<typeof ticketSchema>;

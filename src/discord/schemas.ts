import z from "zod";

const discordUserSchema = z.object({ id: z.string().min(1) });

export const interactionSchema = z.object({
  id: z.string().min(1),
  type: z.number().int(),
  token: z.string().min(1).optional(),
  member: z.object({ user: discordUserSchema }).optional(),
  user: discordUserSchema.optional(),
  data: z
    .object({
      name: z.string(),
      options: z
        .array(z.object({ name: z.string(), value: z.unknown() }))
        .optional()
    })
    .optional()
});
export type Interaction = z.infer<typeof interactionSchema>;

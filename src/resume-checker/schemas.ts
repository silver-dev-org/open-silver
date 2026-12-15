import { z } from "zod";

const flagsSchema = z
  .string()
  .optional()
  .transform((value, ctx) => {
    if (!value) return [];
    try {
      return JSON.parse(value) as unknown;
    } catch {
      ctx.addIssue({ code: "custom", message: "Invalid JSON" });
      return z.NEVER;
    }
  })
  .pipe(z.array(z.string().max(500)).max(50));

export const feedbackFieldsSchema = z.object({
  description: z.string().trim().min(1).max(5000),
  grade: z.string().max(20).default(""),
  red_flags: flagsSchema,
  yellow_flags: flagsSchema,
});

import { z } from "zod";

export const feedbackRequestSchema = z.object({
  description: z.string().trim().min(1).max(5000),
  takeHome: z.object({
    docs: z.string().optional(),
    code: z.array(z.object({ path: z.string(), content: z.string() })).optional(),
  }),
  analysis: z.record(z.string(), z.unknown()),
});

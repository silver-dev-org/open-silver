import { z } from "zod";
import { MAX_FEEDBACK_DESCRIPTION_LENGTH } from "@/lib/constants";

export const feedbackRequestSchema = z.object({
  description: z.string().trim().min(1).max(MAX_FEEDBACK_DESCRIPTION_LENGTH),
  takeHome: z.object({
    docs: z.string().optional(),
    code: z.array(z.object({ path: z.string(), content: z.string() })).optional(),
  }),
  analysis: z.record(z.string(), z.unknown()),
});

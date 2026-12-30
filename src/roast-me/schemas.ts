import { z } from "zod";
import { MAX_FEEDBACK_DESCRIPTION_LENGTH } from "@/lib/constants";
import {
  MAX_LIST_ENTRIES,
  MAX_LIST_ENTRY_LENGTH,
  MAX_SNAPSHOT_LENGTH,
} from "./constants";

export const setupAnalysisSchema = z.object({
  score: z.enum(["pass", "fail"]),
  flags: z.object({
    green: z.array(z.string()),
    yellow: z.array(z.string()),
    red: z.array(z.string()),
  }),
  actionPlanSteps: z.array(z.string()),
});

const boundedList = z
  .array(z.string().max(MAX_LIST_ENTRY_LENGTH))
  .max(MAX_LIST_ENTRIES);

const receivedAnalysisSchema = setupAnalysisSchema.extend({
  flags: z.object({
    green: boundedList,
    yellow: boundedList,
    red: boundedList,
  }),
  actionPlanSteps: boundedList,
});

export const snapshotSchema = z
  .string()
  .max(MAX_SNAPSHOT_LENGTH)
  .regex(/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/);

export const analyzeRequestSchema = z.object({
  snapshot: snapshotSchema,
  isUnhinged: z.boolean().optional(),
});

export const shareRequestSchema = z.object({
  snapshot: snapshotSchema,
  analysis: receivedAnalysisSchema,
  isUnhinged: z.boolean(),
});

export const roastIdSchema = z.uuid();

export const feedbackRequestSchema = z.object({
  snapshot: snapshotSchema.nullish(),
  analysis: receivedAnalysisSchema,
  isUnhinged: z.boolean(),
  description: z.string().trim().min(1).max(MAX_FEEDBACK_DESCRIPTION_LENGTH),
});

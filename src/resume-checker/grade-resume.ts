import {
  GRADING_MAX_OUTPUT_TOKENS,
  GRADING_MODEL,
  GRADING_THINKING_BUDGET,
} from "@/resume-checker/constants";
import {
  getSysPrompt,
  messages,
  ResponseSchema,
  sanitizeCompletion,
} from "@/resume-checker/prompts/grade";
import { generateText, type LanguageModel, Output } from "ai";

export type GradeResumeInput = {
  pdfBuffer: Buffer;
  author?: string;
  numPages?: number;
  today?: Date;
  model?: LanguageModel;
  abortSignal?: AbortSignal;
};

export async function gradeResume({
  pdfBuffer,
  author,
  numPages,
  today = new Date(),
  model = GRADING_MODEL,
  abortSignal,
}: GradeResumeInput) {
  const instructions = getSysPrompt(author, today);
  const result = await generateText({
    model,
    temperature: 0,
    instructions,
    messages: messages(pdfBuffer),
    output: Output.object({ schema: ResponseSchema }),
    abortSignal,
    // A degenerate generation used to run until the 60s deadline; capping
    // tokens makes it fail fast instead of holding the request.
    maxOutputTokens: GRADING_MAX_OUTPUT_TOKENS,
    providerOptions: {
      google: { thinkingConfig: { thinkingBudget: GRADING_THINKING_BUDGET } },
    },
  });

  return {
    instructions,
    raw: result.output,
    graded: sanitizeCompletion(result.output, { today, numPages }),
    finishReason: result.finishReason,
    usage: result.usage,
    providerMetadata: result.finalStep.providerMetadata,
  };
}

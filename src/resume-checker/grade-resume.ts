import {
  GRADING_MAX_OUTPUT_TOKENS,
  GRADING_MODEL,
  GRADING_THINKING_BUDGET,
} from "@/resume-checker/constants";
import { describeError } from "@/lib/route-log";
import {
  dropInventedTypoFlags,
  isQuotedTypoFlag,
} from "@/resume-checker/flag-guards";
import { extractResumeText } from "@/resume-checker/parse-resume";
import {
  getSysPrompt,
  messages,
  type ResponseData,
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

async function checkTypoFlags(data: ResponseData, pdfBuffer: Buffer) {
  const flags = [...data.red_flags, ...data.yellow_flags];
  if (!flags.some(isQuotedTypoFlag)) return data;

  try {
    return dropInventedTypoFlags(data, await extractResumeText(pdfBuffer));
  } catch (e) {
    console.info("resume_text_unreadable", describeError(e));
    return data;
  }
}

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
    graded: await checkTypoFlags(
      sanitizeCompletion(result.output, { today, numPages }),
      pdfBuffer,
    ),
    finishReason: result.finishReason,
    usage: result.usage,
    providerMetadata: result.finalStep.providerMetadata,
  };
}

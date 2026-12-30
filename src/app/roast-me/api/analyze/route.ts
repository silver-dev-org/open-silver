import { SYSTEM_PROMPT, SYSTEM_PROMPT_UNHINGED } from "@/roast-me/constants";
import { analyzeRequestSchema, setupAnalysisSchema } from "@/roast-me/schemas";
import { createTextStreamResponse, Output, streamText, toTextStream } from "ai";
import { NextRequest, NextResponse } from "next/server";
import { getPostHogClient } from "@/lib/posthog-server";
import { createRouteLog } from "@/lib/route-log";
import { refuseBot } from "@/lib/bot-check";

export const maxDuration = 30;

export async function POST(req: NextRequest) {
  const log = createRouteLog("/roast-me/api/analyze");
  const refusal = await refuseBot(log);
  if (refusal) return refusal;
  const parsed = analyzeRequestSchema.safeParse(
    await req.json().catch(() => null),
  );
  if (!parsed.success) {
    log.warn("invalid_request");
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const { snapshot, isUnhinged } = parsed.data;

  log.set({ mode: isUnhinged ? "unhinged" : "standard" });
  const posthog = getPostHogClient();
  posthog.capture({
    distinctId: "anonymous",
    event: "roast_me_api_analysis_requested",
    properties: {
      mode: isUnhinged ? "unhinged" : "standard",
    },
  });

  const result = streamText({
    model: "openai/gpt-5.4-nano",
    output: Output.object({ schema: setupAnalysisSchema }),
    providerOptions: {
      openai: {
        reasoningEffort: "low",
        structuredOutputs: true,
        strictJsonSchema: true,
      },
    },
    instructions: isUnhinged ? SYSTEM_PROMPT_UNHINGED : SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: [{ type: "file", mediaType: "image", data: snapshot }],
      },
    ],
    onEnd: ({ usage, output }) =>
      output
        ? log.info("analyzed", { usage })
        : log.error("invalid_object", { usage }),
    onError: ({ error }) => {
      if (!log.gatewayUnavailable(error)) log.unexpected(error);
    },
  });

  return createTextStreamResponse({
    stream: toTextStream({ stream: result.stream }),
  });
}

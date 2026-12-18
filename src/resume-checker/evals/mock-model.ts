import type { ResponseData } from "@/resume-checker/prompts/grade";
import { MockLanguageModelV4 } from "ai/test";

export function replayModel(replies: ResponseData[]) {
  let call = 0;
  return new MockLanguageModelV4({
    provider: "eval-replay",
    modelId: "reported-failures",
    doGenerate: async () => ({
      content: [
        {
          type: "text",
          text: JSON.stringify(replies[call++ % replies.length]),
        },
      ],
      finishReason: { unified: "stop", raw: "stop" },
      usage: {
        inputTokens: {
          total: 0,
          noCache: 0,
          cacheRead: 0,
          cacheWrite: 0,
        },
        outputTokens: { total: 0, text: 0, reasoning: 0 },
      },
      warnings: [],
    }),
  });
}

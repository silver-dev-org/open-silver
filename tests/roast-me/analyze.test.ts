import { POST } from "@/app/roast-me/api/analyze/route";
import { GatewayInternalServerError } from "@ai-sdk/gateway";
import { streamText } from "ai";
import { convertArrayToReadableStream, MockLanguageModelV4 } from "ai/test";
import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("botid/server", () => ({ checkBotId: async () => ({ isBot: false }) }));
vi.mock("@/lib/posthog-server", () => ({
  getPostHogClient: () => ({ capture: vi.fn() }),
}));
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  streamText: vi.fn(),
}));

async function streamFailsWith(error: unknown) {
  vi.mocked(streamText).mockReturnValueOnce({
    stream: new ReadableStream(),
  } as never);
  await POST({
    json: async () => ({ snapshot: "data:image/jpeg;base64,aW1n", isUnhinged: false }),
  } as NextRequest);
  const { onError } = vi.mocked(streamText).mock.calls[0][0];
  onError?.({ error });
}

const analysis = {
  score: "pass",
  flags: { green: ["dual monitors"], yellow: [], red: [] },
  actionPlanSteps: ["raise the camera"],
};

async function analyzeWith(text: string) {
  const { streamText: realStreamText } =
    await vi.importActual<typeof import("ai")>("ai");
  const model = new MockLanguageModelV4({
    doStream: {
      stream: convertArrayToReadableStream([
        { type: "text-start", id: "0" },
        { type: "text-delta", id: "0", delta: text.slice(0, 20) },
        { type: "text-delta", id: "0", delta: text.slice(20) },
        { type: "text-end", id: "0" },
        {
          type: "finish",
          finishReason: { unified: "stop", raw: "stop" },
          usage: {
            inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
            outputTokens: { total: 1, text: 1, reasoning: 0 },
          },
        },
      ]),
    },
  });
  vi.mocked(streamText).mockImplementationOnce((options) =>
    realStreamText({ ...options, model } as never),
  );
  const res = await POST({
    json: async () => ({ snapshot: "data:image/jpeg;base64,aW1n", isUnhinged: false }),
  } as NextRequest);
  return { model, body: await res.text() };
}

describe("/roast-me/api/analyze", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
  });

  it("streams the analysis JSON as text for useObject", async () => {
    const { model, body } = await analyzeWith(JSON.stringify(analysis));

    expect(JSON.parse(body)).toEqual(analysis);
    const [system, user] = model.doStreamCalls[0].prompt;
    expect(system.role).toBe("system");
    expect(user).toMatchObject({
      role: "user",
      content: [{ type: "file", mediaType: "image/jpeg" }],
    });
    expect(console.info).toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  });

  it("logs an analysis that does not match the schema as an error", async () => {
    await analyzeWith(JSON.stringify({ score: "maybe" }));

    expect(console.error).toHaveBeenCalled();
  });

  it("logs a spent AI Gateway budget as a warning", async () => {
    await streamFailsWith(
      new GatewayInternalServerError({
        message: "Team budget exceeded. Current spend: $100.62, limit: $100.00.",
        statusCode: 402,
      }),
    );

    expect(console.warn).toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  });

  it("logs any other stream failure as an error", async () => {
    await streamFailsWith(new GatewayInternalServerError({ statusCode: 503 }));

    expect(console.error).toHaveBeenCalled();
    expect(console.warn).not.toHaveBeenCalled();
  });

  it.each([
    ["a remote snapshot URL", { snapshot: "https://example.com/a.jpg" }],
    ["a non-image data URL", { snapshot: "data:text/plain;base64,aW1n" }],
    ["a missing snapshot", {}],
  ])("rejects %s with 400 without calling the model", async (_, body) => {
    const res = await POST({ json: async () => body } as NextRequest);

    expect(res.status).toBe(400);
    expect(streamText).not.toHaveBeenCalled();
  });

  it("rejects a body that is not JSON with 400", async () => {
    const res = await POST({
      json: async () => {
        throw new SyntaxError("Unexpected token");
      },
    } as unknown as NextRequest);

    expect(res.status).toBe(400);
    expect(streamText).not.toHaveBeenCalled();
  });
});

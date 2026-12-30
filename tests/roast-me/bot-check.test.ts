import { POST as analyze } from "@/app/roast-me/api/analyze/route";
import { POST as realtimeToken } from "@/app/roast-me/api/realtime-token/route";
import { POST as share } from "@/app/roast-me/api/share/route";
import { gateway } from "@ai-sdk/gateway";
import { put } from "@vercel/blob";
import { streamText } from "ai";
import { initBotId } from "botid/client/core";
import { checkBotId } from "botid/server";
import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("botid/server", () => ({ checkBotId: vi.fn() }));
vi.mock("botid/client/core", () => ({ initBotId: vi.fn() }));
vi.mock("posthog-js", () => ({ default: { init: vi.fn() } }));
vi.mock("@/lib/posthog-server", () => ({
  getPostHogClient: () => ({ capture: vi.fn() }),
}));
vi.mock("@vercel/blob", () => ({
  put: vi.fn(async (path: string) => ({ url: `https://blob.test/${path}` })),
}));
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  streamText: vi.fn(() => ({ stream: new ReadableStream() })),
}));

const getToken = vi.spyOn(gateway.experimental_transcription, "getToken");
const json = vi.fn();
const request = { json } as unknown as NextRequest;

const body = {
  snapshot: "data:image/jpeg;base64,aW1n",
  isUnhinged: false,
  analysis: {
    score: "pass",
    flags: { green: [], yellow: [], red: [] },
    actionPlanSteps: [],
  },
};

const routes = [
  ["realtime-token", () => realtimeToken(), getToken],
  ["analyze", () => analyze(request), streamText],
  ["share", () => share(request), put],
] as const;

function verdict(isBot: boolean) {
  vi.mocked(checkBotId).mockResolvedValue({ isBot } as Awaited<
    ReturnType<typeof checkBotId>
  >);
}

describe("roast me page check", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
    json.mockResolvedValue(body);
    getToken.mockResolvedValue({ token: "vcst_abc", url: "wss://token.test" });
  });

  it.each(routes)("%s refuses a bot before any work", async (_, call, work) => {
    verdict(true);

    const res = await call();

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Request not allowed" });
    expect(json).not.toHaveBeenCalled();
    expect(work).not.toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining('"outcome":"not_a_browser"'),
    );
    expect(console.error).not.toHaveBeenCalled();
  });

  it.each(routes)("%s answers a browser", async (_, call, work) => {
    verdict(false);

    const res = await call();

    expect(res.status).toBe(200);
    expect(work).toHaveBeenCalled();
  });

  it.each(routes)(
    "%s lets the request through when the check fails",
    async (_, call, work) => {
      vi.mocked(checkBotId).mockRejectedValue(new Error("no token"));

      const res = await call();

      expect(res.status).toBe(200);
      expect(work).toHaveBeenCalled();
      expect(console.warn).toHaveBeenCalledWith(
        expect.stringContaining('"outcome":"bot_check_failed"'),
      );
      expect(console.error).not.toHaveBeenCalled();
    },
  );

  it("asks the browser to check exactly the three routes", async () => {
    await import("../../instrumentation-client");

    expect(initBotId).toHaveBeenCalledWith({
      protect: [
        { path: "/roast-me/api/realtime-token", method: "POST" },
        { path: "/roast-me/api/analyze", method: "POST" },
        { path: "/roast-me/api/share", method: "POST" },
      ],
    });
  });
});

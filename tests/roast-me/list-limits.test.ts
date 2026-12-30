import { POST as feedback } from "@/app/roast-me/api/feedback/route";
import { POST as share } from "@/app/roast-me/api/share/route";
import { getResend } from "@/lib/resend";
import { put } from "@vercel/blob";
import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("botid/server", () => ({ checkBotId: async () => ({ isBot: false }) }));
vi.mock("@/lib/resend", () => ({ getResend: vi.fn() }));
vi.mock("@/lib/posthog-server", () => ({
  getPostHogClient: () => ({ capture: vi.fn() }),
}));
vi.mock("@vercel/blob", () => ({
  put: vi.fn(async (path: string) => ({ url: `https://blob.test/${path}` })),
}));

const send = vi.fn();
const full = Array(50).fill("a".repeat(2_000));
type Lists = Record<"green" | "yellow" | "red", string[]>;

const lists: Lists = { green: [], yellow: [], red: [] };

function body(flags = lists, actionPlanSteps: string[] = []) {
  return {
    snapshot: "data:image/jpeg;base64,aW1n",
    isUnhinged: false,
    description: "ok",
    analysis: { score: "pass", flags, actionPlanSteps },
  };
}

const tooLong = [
  ["51 green flags", body({ ...lists, green: Array(51).fill("a") })],
  ["a long yellow flag", body({ ...lists, yellow: ["a".repeat(2_001)] })],
  ["51 red flags", body({ ...lists, red: Array(51).fill("a") })],
  ["51 steps", body(lists, Array(51).fill("a"))],
] as const;

const request = (value: unknown) =>
  ({ json: async () => value }) as NextRequest;

describe("roast me list limits", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(getResend).mockReturnValue({ emails: { send } } as never);
    send.mockResolvedValue({ error: null });
  });

  it("shares and sends lists of exactly the maximum", async () => {
    const value = body({ green: full, yellow: full, red: full }, full);

    expect((await share(request(value))).status).toBe(200);
    expect((await feedback(request(value))).status).toBe(200);
  });

  it.each(tooLong)("does not share %s", async (_, value) => {
    expect((await share(request(value))).status).toBe(400);
    expect(put).not.toHaveBeenCalled();
  });

  it.each(tooLong)("does not send %s", async (_, value) => {
    expect((await feedback(request(value))).status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });
});

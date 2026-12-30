import { POST } from "@/app/roast-me/api/share/route";
import { put } from "@vercel/blob";
import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("botid/server", () => ({ checkBotId: async () => ({ isBot: false }) }));
vi.mock("@/lib/posthog-server", () => ({
  getPostHogClient: () => ({ capture: vi.fn() }),
}));
vi.mock("@vercel/blob", () => ({
  put: vi.fn(async (path: string) => ({ url: `https://blob.test/${path}` })),
}));

const analysis = {
  score: "fail",
  flags: { green: [], yellow: ["lighting"], red: ["messy desk"] },
  actionPlanSteps: ["tidy up"],
};
const snapshot = "data:image/jpeg;base64,aW1n";

function share(body: unknown) {
  return POST({
    json: async () => body,
  } as NextRequest);
}

describe("/roast-me/api/share", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
  });

  it("stores a valid roast and returns its id", async () => {
    const res = await share({ snapshot, analysis, isUnhinged: false });

    expect(res.status).toBe(200);
    const { id } = await res.json();
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(put).toHaveBeenCalledTimes(2);
  });

  it("stores only the analysis fields of the schema", async () => {
    await share({ snapshot, analysis: { ...analysis, note: "hi" }, isUnhinged: false });

    const metadata = JSON.parse(vi.mocked(put).mock.calls[1][1] as string);
    expect(metadata.analysis).toEqual(analysis);
  });

  it.each([
    ["an analysis that does not match the schema", { snapshot, analysis: { score: "maybe" }, isUnhinged: false }],
    ["a remote snapshot URL", { snapshot: "https://example.com/a.jpg", analysis, isUnhinged: false }],
    ["a non-image data URL", { snapshot: "data:text/html;base64,aW1n", analysis, isUnhinged: false }],
    ["an oversized snapshot", { snapshot: `data:image/png;base64,${"A".repeat(5_000_000)}`, analysis, isUnhinged: false }],
    ["a missing body", null],
  ])("rejects %s with 400 and stores nothing", async (_, body) => {
    const res = await share(body);

    expect(res.status).toBe(400);
    expect(put).not.toHaveBeenCalled();
  });

  it("rejects a body that is not JSON with 400", async () => {
    const res = await POST({
      json: async () => {
        throw new SyntaxError("Unexpected token");
      },
    } as unknown as NextRequest);

    expect(res.status).toBe(400);
    expect(put).not.toHaveBeenCalled();
  });
});

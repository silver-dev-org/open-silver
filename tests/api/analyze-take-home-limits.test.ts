import handler from "@/pages/api/analyze-take-home";
import { analyzeTakeHome } from "@/takehome-checker";
import AdmZip from "adm-zip";
import type { NextApiRequest, NextApiResponse } from "next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { multipartRequest, rawRequest } from "./multipart";

vi.mock("@/takehome-checker", () => ({ analyzeTakeHome: vi.fn() }));

const readme = `# Store\n\n${"A small store with a cart and checkout. ".repeat(6)}`;

function zip(extra: number = 0) {
  const archive = new AdmZip();
  archive.addFile("README.md", Buffer.from(readme));
  archive.addFile("src/index.ts", Buffer.from("export const a = 1;"));
  const filler = Buffer.alloc(499_999);
  for (let i = 0; i < extra; i++) archive.addFile(`data/${i}.txt`, filler);
  return archive.toBuffer();
}

function form(file: Buffer, manifest?: string) {
  const data = new FormData();
  data.append("file", new Blob([new Uint8Array(file)]), "take-home.zip");
  if (manifest !== undefined) data.append("manifest", manifest);
  return data;
}

async function send(req: NextApiRequest) {
  const spy = { status: 200 };
  const res = {
    status(code: number) {
      spy.status = code;
      return res;
    },
    send: () => res,
    json: () => res,
  };
  await handler(req, res as unknown as NextApiResponse);
  return spy.status;
}

describe("/api/analyze-take-home input", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("AI_GATEWAY_API_KEY", "vck_test");
    vi.mocked(analyzeTakeHome).mockResolvedValue({
      rubric: "fullstack",
      findings: [],
      passed: [],
    } as unknown as Awaited<ReturnType<typeof analyzeTakeHome>>);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("answers 200 to a zip", async () => {
    expect(await send(await multipartRequest(form(zip())))).toBe(200);
    expect(analyzeTakeHome).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a GET", 405, async () => Object.assign(rawRequest(Buffer.alloc(0), "text/plain"), { method: "GET" })],
    ["a cut multipart body", 400, async () => multipartRequest(form(zip()), 80)],
    ["a body with no known type", 415, async () => rawRequest(Buffer.from("x"), "text/plain")],
    ["a file over the cap", 413, async () => multipartRequest(form(Buffer.alloc(4_500_001)))],
    ["a manifest that is not JSON", 400, async () => multipartRequest(form(zip(), "{"))],
    ["a file that is not a zip", 400, async () => multipartRequest(form(Buffer.from("hello")))],
    ["a zip that unpacks over 100 MB", 413, async () => multipartRequest(form(zip(201)))],
  ])("refuses %s with %i", async (_, status, request) => {
    expect(await send(await request())).toBe(status);
    expect(analyzeTakeHome).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  });
});

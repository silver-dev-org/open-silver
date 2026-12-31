import handler from "@/pages/api/analyze-take-home";
import { analyzeTakeHome } from "@/takehome-checker";
import AdmZip from "adm-zip";
import { strToU8, zipSync } from "fflate";
import type { NextApiRequest, NextApiResponse } from "next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crc32 } from "node:zlib";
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

function sharedBlockZip(copies: number) {
  const block = Buffer.alloc(400_000, readme);
  const name = Buffer.from("README.md");
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt32LE(crc32(block), 14);
  local.writeUInt32LE(block.length, 18);
  local.writeUInt32LE(block.length, 22);
  local.writeUInt16LE(name.length, 26);
  const directory = Buffer.concat(
    Array.from({ length: copies }, (_, i) => {
      const entryName = i ? Buffer.from(`data/${i}.txt`) : name;
      const header = Buffer.alloc(46);
      header.writeUInt32LE(0x02014b50, 0);
      header.writeUInt32LE(crc32(block), 16);
      header.writeUInt32LE(block.length, 20);
      header.writeUInt16LE(entryName.length, 28);
      return Buffer.concat([header, entryName]);
    }),
  );
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(copies, 8);
  end.writeUInt16LE(copies, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(local.length + name.length + block.length, 16);
  return Buffer.concat([local, name, block, directory, end]);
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

  it("answers 200 to a zip with stored entries", async () => {
    const archive = zipSync(
      {
        "README.md": strToU8(readme),
        "src/index.ts": strToU8("export const a = 1;"),
      },
      { level: 0 },
    );
    expect(await send(await multipartRequest(form(Buffer.from(archive))))).toBe(200);
    expect(analyzeTakeHome).toHaveBeenCalledTimes(1);
  });

  it("counts the stored bytes of each entry", async () => {
    const request = await multipartRequest(form(sharedBlockZip(251)));
    expect(await send(request)).toBe(413);
    expect(analyzeTakeHome).not.toHaveBeenCalled();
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

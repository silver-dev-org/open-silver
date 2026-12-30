import {
  addFeedbackToNotion,
  getPromptExamples,
  NotionOperationError,
} from "@/behavioral-checker/notion/database";
import handler from "@/pages/api/analysis";
import {
  GatewayInternalServerError,
  GatewayInvalidRequestError,
  GatewayRateLimitError,
} from "@ai-sdk/gateway";
import { generateText, transcribe } from "ai";
import type { NextApiRequest, NextApiResponse } from "next";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { multipartRequest, rawRequest } from "./multipart";

const uploads = vi.hoisted(() => {
  const directory = `${process.env.TMPDIR ?? "/tmp"}/analysis-test-${process.pid}`;
  process.env.TMPDIR = directory;
  return directory;
});

vi.mock("@/behavioral-checker/notion/database", () => ({
  addFeedbackToNotion: vi.fn(),
  getPromptExamples: vi.fn(),
  NotionOperationError: class extends Error {},
}));
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  transcribe: vi.fn(),
  generateText: vi.fn(),
}));

const question = "Tell me a bit about yourself.";

function form({
  id = "about-yourself",
  text = question,
  bytes = 10,
  files = 1,
} = {}) {
  const data = new FormData();
  for (let i = 0; i < files; i++) {
    data.append("audio", new Blob([new Uint8Array(bytes)]), "audio.wav");
  }
  data.append("id", id);
  data.append("question", text);
  data.append("consent", "true");
  return data;
}

async function send(req: NextApiRequest) {
  const spy = { status: 200, body: undefined as unknown };
  await new Promise<void>((resolve) => {
    const res = {
      status(code: number) {
        spy.status = code;
        return res;
      },
      json(payload: unknown) {
        spy.body = payload;
        resolve();
        return res;
      },
    };
    handler(req, res as unknown as NextApiResponse);
  });
  await vi.waitFor(() => expect(readdirSync(uploads)).toEqual([]));
  return spy;
}

const call = async (data = form()) => send(await multipartRequest(data));

describe("/api/analysis", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mkdirSync(uploads, { recursive: true });
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(getPromptExamples).mockResolvedValue([]);
    vi.mocked(transcribe).mockResolvedValue({ text: "I build apps." } as never);
    vi.mocked(generateText).mockResolvedValue({
      output: { result: "Yes", greenFlags: [], redFlags: [] },
    } as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(() => {
    rmSync(uploads, { recursive: true, force: true });
  });

  const answer = {
    result: "Yes",
    greenFlags: [],
    redFlags: [],
    question,
    questionId: "about-yourself",
    response: "I build apps.",
  };

  it("answers 200 with the analysis", async () => {
    expect(await call()).toEqual({ status: 200, body: answer });
  });

  it("accepts audio of exactly the cap", async () => {
    expect((await call(form({ bytes: 4_500_000 }))).status).toBe(200);
  });

  it("answers 202 when Notion does not save it", async () => {
    vi.mocked(addFeedbackToNotion).mockRejectedValue(
      new NotionOperationError("down", "add", false),
    );

    expect(await call()).toEqual({
      status: 202,
      body: { ...answer, notionPersisted: false },
    });
  });

  it.each([
    ["an unknown id", 400, { id: "unknown" }],
    ["an empty question", 400, { text: "" }],
    ["a long question", 400, { text: "a".repeat(501) }],
    ["audio over the cap", 413, { bytes: 4_500_001 }],
    ["a second file", 400, { files: 2 }],
  ])("refuses %s with %i", async (_, status, input) => {
    const res = await call(form(input));

    expect(res.status).toBe(status);
    expect(transcribe).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  });

  it.each([
    ["a cut multipart body", async () => multipartRequest(form(), 80)],
    ["no boundary", async () => rawRequest(Buffer.from("x"), "multipart/form-data")],
    ["a body that is not multipart", async () => rawRequest(Buffer.from("{"), "application/json")],
  ])("answers 400 to %s", async (_, request) => {
    const res = await send(await request());

    expect(res.status).toBe(400);
    expect(transcribe).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  });

  it("answers 500 when the disk fails", async () => {
    rmSync(uploads, { recursive: true, force: true });
    const req = await multipartRequest(form());
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };

    handler(req, res as unknown as NextApiResponse);
    await vi.waitFor(() => expect(res.json).toHaveBeenCalled());

    expect(res.status).toHaveBeenCalledWith(500);
  });

  it("answers 400 to audio the gateway refuses", async () => {
    vi.mocked(transcribe).mockRejectedValue(
      new GatewayInvalidRequestError({ message: "Invalid file format" }),
    );

    expect(await call()).toEqual({
      status: 400,
      body: { error: "unreadable_audio" },
    });
    expect(console.error).not.toHaveBeenCalled();
  });

  it("keeps a gateway 400 from the model as a 500", async () => {
    vi.mocked(generateText).mockRejectedValue(
      new GatewayInvalidRequestError({ message: "Invalid schema" }),
    );

    expect((await call()).status).toBe(500);
  });

  it.each([
    ["is rate limited", new GatewayRateLimitError()],
    ["has no budget", new GatewayInternalServerError({ statusCode: 402 })],
    ["is down", new GatewayInternalServerError({ statusCode: 503 })],
  ])("answers 503 when the gateway %s", async (_, error) => {
    vi.mocked(transcribe).mockRejectedValue(error);

    expect((await call()).status).toBe(503);
  });
});

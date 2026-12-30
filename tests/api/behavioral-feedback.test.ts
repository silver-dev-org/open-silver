import handler from "@/pages/api/behavioral-feedback";
import { APIErrorCode, APIResponseError } from "@notionhq/client";
import type { NextApiRequest, NextApiResponse } from "next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const pages = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn() }));

vi.mock("@notionhq/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@notionhq/client")>()),
  Client: class {
    pages = pages;
    databases = {
      retrieve: async () => ({
        object: "database",
        url: "https://notion.test",
        title: [],
        data_sources: [{ id: "source" }],
      }),
    };
  },
}));

const pageId = "2f0c1a3b-9d4e-4f5a-8b6c-1d2e3f4a5b6c";
const valid = {
  pageId: null as string | null,
  questionId: "about-yourself",
  question: "Tell me a bit about yourself.",
  response: "a".repeat(2_000),
  result: "Yes",
  greenFlags: ["clear"],
  redFlags: [],
  feedbackScore: "No",
  feedbackText: "",
};

async function call(body: unknown) {
  const spy = { status: 200, body: undefined as unknown };
  const res = {
    status(code: number) {
      spy.status = code;
      return res;
    },
    json(payload: unknown) {
      spy.body = payload;
      return res;
    },
  };
  await handler(
    { method: "POST", body } as NextApiRequest,
    res as unknown as NextApiResponse,
  );
  return spy;
}

describe("/api/behavioral-feedback", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    pages.create.mockResolvedValue({ id: pageId });
    pages.update.mockResolvedValue({});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("creates a record", async () => {
    expect(await call(valid)).toEqual({
      status: 200,
      body: { success: true, pageId },
    });
    expect(pages.create).toHaveBeenCalledTimes(1);
  });

  it.each([pageId, pageId.replaceAll("-", "")])("updates page %s", async (id) => {
    const res = await call({ ...valid, pageId: id, response: "a".repeat(6_000) });

    expect(res).toEqual({ status: 200, body: { success: true, pageId: id } });
    expect(pages.update).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a missing body", undefined],
    ["an unknown score", { ...valid, feedbackScore: "Maybe" }],
    ["an unknown result", { ...valid, result: "Maybe" }],
    ["an unknown question id", { ...valid, questionId: "unknown" }],
    ["a page id that is not a uuid", { ...valid, pageId: "page" }],
    ["a long question", { ...valid, question: "a".repeat(2_001) }],
    ["a long response", { ...valid, response: "a".repeat(20_001) }],
    ["a long feedback text", { ...valid, feedbackText: "a".repeat(2_001) }],
    ["too many flags", { ...valid, greenFlags: Array(51).fill("a") }],
    ["a long flag", { ...valid, redFlags: ["a".repeat(2_001)] }],
    ["flags that are not a list", { ...valid, redFlags: "a" }],
  ])("answers 400 to %s", async (_, body) => {
    const res = await call(body);

    expect(res.status).toBe(400);
    expect(pages.create).not.toHaveBeenCalled();
    expect(pages.update).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  });

  it("answers 404 when Notion does not find the page", async () => {
    pages.update.mockRejectedValue(
      new APIResponseError({
        code: APIErrorCode.ObjectNotFound,
        status: 404,
        message: `Could not find page with ID: ${pageId}.`,
        headers: new Headers(),
        rawBodyText: "",
        additional_data: undefined,
        request_id: undefined,
      }),
    );

    const res = await call({ ...valid, pageId });

    expect(res.status).toBe(404);
    expect(console.error).not.toHaveBeenCalled();
    expect(JSON.stringify(vi.mocked(console.info).mock.calls)).not.toContain(pageId);
  });

  it("answers 500 when Notion fails", async () => {
    pages.update.mockRejectedValue(new Error("Notion is down"));

    expect((await call({ ...valid, pageId })).status).toBe(500);
  });
});

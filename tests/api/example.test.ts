import { getLastFeedback } from "@/behavioral-checker/notion/database";
import handler from "@/pages/api/example";
import type { NextApiRequest, NextApiResponse } from "next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/behavioral-checker/notion/database", () => ({
  getLastFeedback: vi.fn(),
}));

const known = { id: "about-yourself", result: "Strong yes" };

async function call(body: unknown) {
  const spy = { status: 200, body: undefined as unknown };
  const send = (payload?: unknown) => {
    spy.body = payload;
    return res;
  };
  const res = {
    status(code: number) {
      spy.status = code;
      return res;
    },
    json: send,
    end: send,
  };
  await handler(
    { method: "POST", body } as NextApiRequest,
    res as unknown as NextApiResponse,
  );
  return spy;
}

describe("/api/example", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ["an unknown id", { ...known, id: "unknown" }],
    ["an unknown result", { ...known, result: "Maybe" }],
    ["a missing body", undefined],
    ["a text body", "about-yourself"],
    ["a number as id", { ...known, id: 1 }],
    ["an array as result", { ...known, result: ["Yes"] }],
    ["an object as id", { ...known, id: {} }],
  ])("answers 400 to %s", async (_, body) => {
    const res = await call(body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Faltan parámetros requeridos" });
    expect(getLastFeedback).not.toHaveBeenCalled();
  });

  it("answers 200 with the row of a known pair", async () => {
    const row = { questionId: known.id, response: "An answer" };
    vi.mocked(getLastFeedback).mockResolvedValue(
      row as Awaited<ReturnType<typeof getLastFeedback>>,
    );

    const res = await call(known);

    expect(res).toEqual({ status: 200, body: row });
    expect(getLastFeedback).toHaveBeenCalledWith(known.id, known.result);
  });

  it("answers 204 when there is no row", async () => {
    vi.mocked(getLastFeedback).mockResolvedValue(null);

    const res = await call(known);

    expect(res.status).toBe(204);
  });

  it("answers 500 when Notion fails", async () => {
    vi.mocked(getLastFeedback).mockRejectedValue(new Error("Notion is down"));

    const res = await call(known);

    expect(res.status).toBe(500);
  });
});

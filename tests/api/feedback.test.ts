import { getResend } from "@/lib/resend";
import handler from "@/pages/api/feedback";
import type { NextApiRequest, NextApiResponse } from "next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { multipartRequest, rawRequest } from "./multipart";

vi.mock("@/lib/resend", () => ({ getResend: vi.fn() }));
vi.mock("@/resume-checker/components/feedback-email", () => ({
  FeedbackEmail: vi.fn(),
}));

const send = vi.fn();

function form(bytes: number) {
  const data = new FormData();
  data.append("description", "Muy bueno");
  data.append("resume", new Blob([new Uint8Array(bytes)]), "resume.pdf");
  return data;
}

async function call(req: NextApiRequest) {
  const res = { status: vi.fn().mockReturnThis(), send: vi.fn() };
  await handler(req, res as unknown as NextApiResponse);
  return res.status.mock.calls[0][0];
}

describe("/api/feedback upload", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(getResend).mockReturnValue({ emails: { send } } as never);
    send.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sends a resume of exactly the cap", async () => {
    expect(await call(await multipartRequest(form(4_500_000)))).toBe(200);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a resume over the cap", 413, async () => multipartRequest(form(4_500_001))],
    ["a cut multipart body", 400, async () => multipartRequest(form(10), 80)],
    ["a body with no known type", 415, async () => rawRequest(Buffer.from("x"), "text/plain")],
  ])("refuses %s with %i", async (_, status, request) => {
    expect(await call(await request())).toBe(status);
    expect(send).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  });
});

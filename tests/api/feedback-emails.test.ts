import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextApiRequest, NextApiResponse } from "next";
import { NextRequest } from "next/server";
import formidable from "formidable";
import { getResend } from "@/lib/resend";
import { escapeHtml } from "@/lib/utils";
import { getPostHogClient } from "@/lib/posthog-server";
import { fetchRemoteResume } from "@/resume-checker/fetch-resume";
import { FeedbackEmail } from "@/resume-checker/components/feedback-email";
import resumeFeedback from "@/pages/api/feedback";
import takeHomeFeedback from "@/pages/api/feedback-take-home-checker";
import { POST as roastMeFeedback } from "@/app/roast-me/api/feedback/route";

vi.mock("formidable", () => ({ default: vi.fn() }));
vi.mock("@/resume-checker/components/feedback-email", () => ({
  FeedbackEmail: vi.fn(),
}));
vi.mock("@/resume-checker/fetch-resume", () => ({
  fetchRemoteResume: vi.fn(),
}));
vi.mock("@/lib/resend", () => ({ getResend: vi.fn() }));
vi.mock("@/lib/posthog-server", () => ({ getPostHogClient: vi.fn() }));
vi.mock("@/lib/route-log", () => ({
  createRouteLog: () => ({
    info: vi.fn(),
    misconfigured: vi.fn(),
    unexpected: vi.fn(),
  }),
}));

const send = vi.fn();
const parse = vi.fn();
const capture = vi.fn();
const markup = `<img src=x onerror="alert(1)">`;
const escaped = "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;";

function apiResponse() {
  return { status: vi.fn().mockReturnThis(), send: vi.fn() };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(formidable).mockReturnValue({ parse } as never);
  vi.mocked(getResend).mockReturnValue({ emails: { send } } as never);
  vi.mocked(getPostHogClient).mockReturnValue({ capture } as never);
  send.mockResolvedValue({ error: null });
});

describe("resume checker feedback", () => {
  async function submit(fields: Record<string, string[]>, method = "POST") {
    parse.mockResolvedValue([fields, {}]);
    const res = apiResponse();
    await resumeFeedback(
      { method } as NextApiRequest,
      res as unknown as NextApiResponse,
    );
    return res;
  }

  const url = "https://example.com/resume.pdf";

  it("attaches the resume fetched from its URL", async () => {
    vi.mocked(fetchRemoteResume).mockResolvedValue(Buffer.from("resume"));
    const res = await submit({ description: ["Muy bueno"], url: [url] });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(fetchRemoteResume).toHaveBeenCalledWith(url);
    expect(send.mock.calls[0][0].attachments).toEqual([
      { content: Buffer.from("resume"), filename: "resume.pdf" },
    ]);
  });

  it("sends without the resume and a note when the fetch fails", async () => {
    vi.mocked(fetchRemoteResume).mockRejectedValue(new Error("timeout"));
    const res = await submit({ description: ["Muy bueno"], url: [url] });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(send.mock.calls[0][0].attachments).toBeUndefined();
    expect(vi.mocked(FeedbackEmail).mock.calls[0][0]).toMatchObject({
      note: expect.stringContaining(url),
    });
  });

  it("never passes a remote path to the email service", async () => {
    vi.mocked(fetchRemoteResume).mockResolvedValue(Buffer.from("resume"));
    await submit({ description: ["Muy bueno"], url: [url] });
    for (const attachment of send.mock.calls[0][0].attachments ?? []) {
      expect(attachment).not.toHaveProperty("path");
    }
  });

  it("rejects flags that are not a list of strings", async () => {
    const res = await submit({
      description: ["Muy bueno"],
      red_flags: ['{"a":1}'],
    });
    expect(res.status).toHaveBeenCalledWith(400);
    expect(send).not.toHaveBeenCalled();
  });

  it("accepts feedback without a description", async () => {
    const res = await submit({ grade: ["S"] });
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("rejects other methods with 405", async () => {
    const res = await submit({}, "GET");
    expect(res.status).toHaveBeenCalledWith(405);
  });
});

describe("take-home checker feedback", () => {
  async function submit(body: unknown, method = "POST") {
    const res = apiResponse();
    await takeHomeFeedback(
      { method, body } as NextApiRequest,
      res as unknown as NextApiResponse,
    );
    return res;
  }

  const valid = {
    description: markup,
    takeHome: { docs: markup, code: [{ path: "a.ts", content: markup }] },
    analysis: { rubric: "frontend", findings: [], passed: [markup] },
  };

  it("escapes every value in the email", async () => {
    const res = await submit(valid);
    expect(res.status).toHaveBeenCalledWith(200);
    const { html } = send.mock.calls[0][0];
    expect(html).not.toContain("<img");
    expect(html).toContain(escaped);
  });

  it("rejects a body without a description", async () => {
    const res = await submit({ ...valid, description: undefined });
    expect(res.status).toHaveBeenCalledWith(400);
    expect(send).not.toHaveBeenCalled();
  });

  it("rejects other methods with 405", async () => {
    const res = await submit(valid, "GET");
    expect(res.status).toHaveBeenCalledWith(405);
  });
});

describe("roast me feedback", () => {
  function submit(body: unknown) {
    return roastMeFeedback(
      new NextRequest("http://localhost/roast-me/api/feedback", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    );
  }

  const valid = {
    snapshot: "data:image/png;base64,AAAA",
    isUnhinged: false,
    description: markup,
    analysis: {
      score: "pass",
      flags: { green: [markup], yellow: [], red: [] },
      actionPlanSteps: [],
    },
  };

  it("escapes every value in the email", async () => {
    const res = await submit(valid);
    expect(res.status).toBe(200);
    const { html } = send.mock.calls[0][0];
    expect(html).not.toContain("<img");
    expect(html).toContain(escaped);
  });

  it("rejects an analysis without flags before sending", async () => {
    const res = await submit({ ...valid, analysis: { score: "pass" } });
    expect(res.status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });
});

describe("escapeHtml", () => {
  it("escapes the HTML special characters", () => {
    expect(escapeHtml(`<a href="x" title='y'>&</a>`)).toBe(
      "&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;",
    );
  });

  it("leaves plain text unchanged", () => {
    expect(escapeHtml("hola, qué tal")).toBe("hola, qué tal");
  });
});

describe("roast me feedback snapshot", () => {
  it("rejects a snapshot over the size cap", async () => {
    const res = await roastMeFeedback(
      new NextRequest("http://localhost/roast-me/api/feedback", {
        method: "POST",
        body: JSON.stringify({
          snapshot: `data:image/png;base64,${"A".repeat(4_000_000)}`,
          isUnhinged: false,
          description: "ok",
          analysis: {
            score: "pass",
            flags: { green: [], yellow: [], red: [] },
            actionPlanSteps: [],
          },
        }),
      }),
    );
    expect(res.status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });
});

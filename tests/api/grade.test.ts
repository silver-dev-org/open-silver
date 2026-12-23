import handler from "@/pages/api/grade";
import {
  GatewayInternalServerError,
  GatewayInvalidRequestError,
  GatewayRateLimitError,
} from "@ai-sdk/gateway";
import { exampleResponses, getSysPrompt } from "@/resume-checker/prompts/grade";
import { generateText, NoObjectGeneratedError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import type { NextApiRequest, NextApiResponse } from "next";
import type { IncomingHttpHeaders } from "node:http";
import { Readable } from "node:stream";
import pdf from "pdf-parse";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("pdf-parse", () => ({ default: vi.fn() }));
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  generateText: vi.fn(),
}));

const MULTIPART = { "content-type": "multipart/form-data; boundary=abc" };

function request({
  method = "GET",
  headers = {},
  query = {},
  body = "",
}: {
  method?: string;
  headers?: IncomingHttpHeaders;
  query?: NextApiRequest["query"];
  body?: string;
} = {}) {
  return Object.assign(Readable.from([Buffer.from(body)]), {
    method,
    headers,
    query,
  }) as unknown as NextApiRequest;
}

function response() {
  const spy = {
    status: 200,
    body: undefined as unknown,
    json(payload: unknown) {
      spy.body = payload;
      return spy;
    },
  };

  return Object.assign(spy, {
    status(code: number) {
      spy.status = code;
      return spy;
    },
  }) as unknown as NextApiResponse & { status: number; body: unknown };
}

async function call(req: NextApiRequest) {
  const res = response();
  await handler(req, res);
  return res as unknown as { status: number; body: unknown };
}

function resumeWithText(text: string) {
  vi.mocked(pdf).mockImplementationOnce(async (_buffer, options) => {
    await options?.pagerender?.({
      getTextContent: async () => ({ items: [] }),
    });
    return { numpages: 1, text } as never;
  });
}

async function gradeWithModelText(text: string, readText?: () => void) {
  vi.mocked(pdf).mockResolvedValueOnce({ text: "cv" } as never);
  readText?.();
  const { generateText: realGenerateText } =
    await vi.importActual<typeof import("ai")>("ai");
  const model = new MockLanguageModelV4({
    doGenerate: {
      content: [{ type: "text", text }],
      finishReason: { unified: "stop", raw: "stop" },
      usage: {
        inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 1, text: 1, reasoning: 0 },
      },
      warnings: [],
    },
  });
  vi.mocked(generateText).mockImplementationOnce((options) =>
    realGenerateText({ ...options, model } as never),
  );
  const res = await call(
    request({ method: "POST", headers: MULTIPART, body: "pdf-bytes" }),
  );
  return { model, res };
}

describe("/api/grade", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("serves the canned grade for example resumes without calling the model", async () => {
    const res = await call(request({ query: { url: "public/a_resume.pdf" } }));

    expect(res.status).toBe(200);
    expect(res.body).toEqual(exampleResponses.get("public/a_resume.pdf"));
    expect(pdf).not.toHaveBeenCalled();
    expect(generateText).not.toHaveBeenCalled();
  });

  it("grades an uploaded resume", async () => {
    vi.mocked(pdf).mockResolvedValueOnce({ text: "cv" } as never);
    vi.mocked(generateText).mockResolvedValueOnce({
      output: { grade: "B", red_flags: ["flag"], yellow_flags: [] },
      finalStep: {},
    } as never);

    const res = await call(
      request({ method: "POST", headers: MULTIPART, body: "pdf-bytes" }),
    );

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      grade: "B",
      red_flags: ["flag"],
      yellow_flags: [],
    });
    expect(vi.mocked(pdf).mock.calls[0][0]).toEqual(Buffer.from("pdf-bytes"));
  });

  it("parses the grade from a real AI SDK call with the PDF attached", async () => {
    const { model, res } = await gradeWithModelText(
      '{"grade":"A","red_flags":[],"yellow_flags":["flag"]}',
    );

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      grade: "A",
      red_flags: [],
      yellow_flags: ["flag"],
    });
    const { prompt, responseFormat } = model.doGenerateCalls[0];
    expect(prompt[0].role).toBe("system");
    expect(JSON.stringify(prompt.at(-1))).toContain("application/pdf");
    expect(responseFormat).toMatchObject({ type: "json" });
  });

  const typoReply = JSON.stringify({
    grade: "A",
    red_flags: ["Error tipográfico en 'NetWeave™™'."],
    yellow_flags: ["Typo: 'Desinged'."],
  });

  it("drops a typo flag that quotes text the resume does not have", async () => {
    const { res } = await gradeWithModelText(typoReply, () =>
      resumeWithText("Desinged NetWeave™ APIs."),
    );

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      grade: "A",
      red_flags: [],
      yellow_flags: ["Typo: 'Desinged'."],
    });
  });

  it("keeps the typo flags when the resume text cannot be read", async () => {
    const { res } = await gradeWithModelText(typoReply, () =>
      vi.mocked(pdf).mockRejectedValueOnce(new Error("Invalid PDF structure")),
    );

    expect(res.status).toBe(200);
    expect(res.body).toEqual(JSON.parse(typoReply));
  });

  it("does not read the resume text without a quoted typo flag", async () => {
    await gradeWithModelText(
      '{"grade":"A","red_flags":[],"yellow_flags":["flag"]}',
    );

    expect(pdf).toHaveBeenCalledTimes(1);
  });

  it("answers 500 when a real AI SDK call returns a grade off the schema", async () => {
    const { res } = await gradeWithModelText('{"grade":"Z"}');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "GradingError" });
    const [line] = vi.mocked(console.error).mock.calls[0];
    expect(JSON.parse(line)).toMatchObject({ outcome: "no_object_generated" });
  });

  it("logs where the time went and how the gateway routed a graded request", async () => {
    vi.mocked(pdf).mockResolvedValueOnce({ text: "cv" } as never);
    vi.mocked(generateText).mockResolvedValueOnce({
      output: { grade: "B", red_flags: [], yellow_flags: [] },
      finishReason: "stop",
      finalStep: { providerMetadata: { gateway: { generationId: "gen_1" } } },
    } as never);

    await call(
      request({ method: "POST", headers: MULTIPART, body: "pdf-bytes" }),
    );

    const [line] = vi.mocked(console.info).mock.calls[0];
    expect(JSON.parse(line)).toMatchObject({
      outcome: "graded",
      source: "upload",
      pdfBytes: 9,
      phase: "model",
      durationsMs: {
        upload: expect.any(Number),
        parse: expect.any(Number),
        model: expect.any(Number),
      },
      totalMs: expect.any(Number),
      gateway: { generationId: "gen_1" },
    });
  });

  /* An unbounded generation used to hold the request until the 60s deadline. */
  it("bounds the model's output and thinking tokens", async () => {
    vi.mocked(pdf).mockResolvedValueOnce({ text: "cv" } as never);
    vi.mocked(generateText).mockResolvedValueOnce({
      output: { grade: "B", red_flags: [], yellow_flags: [] },
      finalStep: {},
    } as never);

    await call(
      request({ method: "POST", headers: MULTIPART, body: "pdf-bytes" }),
    );

    const [options] = vi.mocked(generateText).mock.calls[0];
    expect(options.maxOutputTokens).toBe(8_192);
    expect(options.providerOptions).toEqual({
      google: { thinkingConfig: { thinkingBudget: 4_096 } },
    });
  });

  it("answers 500 and logs usage when the model returns no object", async () => {
    vi.mocked(pdf).mockResolvedValueOnce({ text: "cv" } as never);
    vi.mocked(generateText).mockRejectedValueOnce(
      new NoObjectGeneratedError({
        response: {} as never,
        usage: {
          inputTokens: 1,
          inputTokenDetails: {
            noCacheTokens: 1,
            cacheReadTokens: undefined,
            cacheWriteTokens: undefined,
          },
          outputTokens: 8_192,
          outputTokenDetails: {
            textTokens: 8_192,
            reasoningTokens: undefined,
          },
          totalTokens: 8_193,
        },
        finishReason: "length",
      }),
    );

    const res = await call(
      request({ method: "POST", headers: MULTIPART, body: "pdf-bytes" }),
    );

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "GradingError" });
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining('"finishReason":"length"'),
    );
  });

  /* Crawlers submit the resume-checker form as a GET, so these must not be 500s. */
  it.each([
    ["no url", {}],
    ["a blank url", { url: "   " }],
    ["only the honeypot field", { name: "2026" }],
    ["a repeated url", { url: ["a", "b"] }],
  ])("answers 400 to a GET with %s", async (_label, query) => {
    const res = await call(request({ query }));

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "MissingURL" });
  });

  /* The URL is caller-supplied, so the route must not be a proxy into the VPC. */
  it.each([
    ["loopback", "https://127.0.0.1/cv.pdf"],
    ["cloud metadata", "https://169.254.169.254/latest/meta-data/"],
    ["decimal-encoded loopback", "https://2130706433/cv.pdf"],
  ])("answers 400 to a GET for %s", async (_label, url) => {
    const res = await call(request({ query: { url } }));

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "BlockedResumeURL" });
    expect(pdf).not.toHaveBeenCalled();
  });

  it("answers 400 to a GET for a non-https url", async () => {
    const res = await call(request({ query: { url: "file:///etc/passwd" } }));

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "InvalidResumeURL" });
  });

  /* bodyParser is off, so nothing else bounds the upload stream. */
  it("answers 413 to an upload over the size cap", async () => {
    const res = await call(
      request({
        method: "POST",
        headers: MULTIPART,
        body: "x".repeat(10 * 1024 * 1024 + 1),
      }),
    );

    expect(res.status).toBe(413);
    expect(res.body).toEqual({ error: "ResumeTooLarge" });
    expect(pdf).not.toHaveBeenCalled();
  });

  it("answers 405 to unsupported methods", async () => {
    const res = await call(request({ method: "PUT" }));

    expect(res.status).toBe(405);
    expect(res.body).toEqual({ error: "MethodNotAllowed" });
  });

  it("answers 400 to a POST that is not a file upload", async () => {
    const res = await call(
      request({
        method: "POST",
        headers: { "content-type": "application/json" },
      }),
    );

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "InvalidUploadRequest" });
    expect(pdf).not.toHaveBeenCalled();
  });

  /* pdf.js only supplies the author; Gemini reads the raw bytes on its own. */
  it("grades a PDF that pdf.js cannot parse", async () => {
    vi.mocked(pdf).mockRejectedValueOnce(
      Object.assign(new Error("Command token too long: 128"), {
        name: "UnknownErrorException",
        details: "FormatError: Command token too long: 128",
      }),
    );
    vi.mocked(generateText).mockResolvedValueOnce({
      output: { grade: "B", red_flags: [], yellow_flags: [] },
      finalStep: {},
    } as never);

    const res = await call(
      request({ method: "POST", headers: MULTIPART, body: "garbled-pdf" }),
    );

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ grade: "B", red_flags: [], yellow_flags: [] });
    expect(vi.mocked(generateText).mock.calls[0][0].instructions).toBe(
      getSysPrompt(undefined),
    );
  });

  /* The candidate-portal cron stores a placeholder grade on this exact code. */
  it("answers 400 when the model also rejects a PDF pdf.js cannot parse", async () => {
    vi.mocked(pdf).mockRejectedValueOnce(new Error("Invalid PDF structure"));
    vi.mocked(generateText).mockRejectedValueOnce(
      new GatewayInvalidRequestError({
        message: "The document has no pages.",
      }),
    );

    const res = await call(
      request({ method: "POST", headers: MULTIPART, body: "not-a-pdf" }),
    );

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "InvalidPDFException" });
  });

  it("keeps a gateway 400 on a PDF that parsed as a grading error", async () => {
    vi.mocked(pdf).mockResolvedValueOnce({ text: "cv" } as never);
    vi.mocked(generateText).mockRejectedValueOnce(
      new GatewayInvalidRequestError({ message: "Invalid schema" }),
    );

    const res = await call(
      request({ method: "POST", headers: MULTIPART, body: "pdf-bytes" }),
    );

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "GradingError" });
  });

  /* The client renders this straight into a badge, so it must stay a code. */
  it("hides the underlying message when grading fails", async () => {
    vi.mocked(pdf).mockResolvedValueOnce({ text: "cv" } as never);
    vi.mocked(generateText).mockRejectedValueOnce(
      new Error("A positive credit balance is required"),
    );

    const res = await call(
      request({ method: "POST", headers: MULTIPART, body: "pdf-bytes" }),
    );

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "GradingError" });
  });

  /* The SDK does not retry gateway 5xx, so an outage reaches the route as-is. */
  it("answers 503 when the AI gateway is down", async () => {
    vi.mocked(pdf).mockResolvedValueOnce({ text: "cv" } as never);
    vi.mocked(generateText).mockRejectedValueOnce(
      new GatewayInternalServerError({ statusCode: 503 }),
    );

    const res = await call(
      request({ method: "POST", headers: MULTIPART, body: "pdf-bytes" }),
    );

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: "GradingUnavailable" });
  });

  /* Vercel answers 402 once the team's AI Gateway budget is spent. */
  it("answers 503 and logs a warning when the AI gateway budget is exceeded", async () => {
    vi.mocked(pdf).mockResolvedValueOnce({ text: "cv" } as never);
    vi.mocked(generateText).mockRejectedValueOnce(
      new GatewayInternalServerError({
        message:
          "Team budget exceeded. Current spend: $100.62, limit: $100.00.",
        statusCode: 402,
      }),
    );

    const res = await call(
      request({ method: "POST", headers: MULTIPART, body: "pdf-bytes" }),
    );

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: "GradingUnavailable" });
    expect(console.warn).toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  });

  it("answers 503 when the AI gateway rate limits us", async () => {
    vi.mocked(pdf).mockResolvedValueOnce({ text: "cv" } as never);
    vi.mocked(generateText).mockRejectedValueOnce(new GatewayRateLimitError());

    const res = await call(
      request({ method: "POST", headers: MULTIPART, body: "pdf-bytes" }),
    );

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: "GradingUnavailable" });
  });

  it("keeps any other gateway 4xx as a grading error", async () => {
    vi.mocked(pdf).mockResolvedValueOnce({ text: "cv" } as never);
    vi.mocked(generateText).mockRejectedValueOnce(
      new GatewayInternalServerError({ statusCode: 400 }),
    );

    const res = await call(
      request({ method: "POST", headers: MULTIPART, body: "pdf-bytes" }),
    );

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "GradingError" });
  });

  it("answers 504 and logs a warning when grading outlives its deadline", async () => {
    vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(AbortSignal.abort());
    vi.mocked(pdf).mockResolvedValueOnce({ text: "cv" } as never);
    vi.mocked(generateText).mockRejectedValueOnce(
      new DOMException("The operation was aborted", "TimeoutError"),
    );

    const res = await call(
      request({ method: "POST", headers: MULTIPART, body: "pdf-bytes" }),
    );

    expect(res.status).toBe(504);
    expect(res.body).toEqual({ error: "GradingTimeout" });
    expect(console.error).not.toHaveBeenCalled();
    expect(JSON.parse(vi.mocked(console.warn).mock.calls[0][0])).toMatchObject({
      outcome: "timeout",
      phase: "model",
      error: { name: "TimeoutError" },
    });
    expect(vi.mocked(generateText).mock.calls[0][0].abortSignal?.aborted).toBe(
      true,
    );
  });

  it("answers 500 to a thrown non-Error", async () => {
    vi.mocked(pdf).mockResolvedValueOnce({ text: "cv" } as never);
    vi.mocked(generateText).mockRejectedValueOnce("boom");

    const res = await call(
      request({ method: "POST", headers: MULTIPART, body: "pdf-bytes" }),
    );

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "UnknownError" });
  });
});

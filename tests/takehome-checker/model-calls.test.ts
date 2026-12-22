import {
  docsPrompt,
  reviewModel,
  rubricPrompt,
  verifyModel,
} from "@/takehome-checker/constants";
import { analyzeTakeHome, classifyRubric, reviewDocs } from "@/takehome-checker";
import { generateText } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  generateText: vi.fn(),
}));

afterEach(() => vi.resetAllMocks());

async function answerWith(
  text: string,
  finishReason: "stop" | "content-filter" = "stop",
) {
  const { generateText: realGenerateText } =
    await vi.importActual<typeof import("ai")>("ai");
  const model = new MockLanguageModelV4({
    doGenerate: {
      content: [{ type: "text", text }],
      finishReason: { unified: finishReason, raw: finishReason },
      usage: {
        inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 1, text: 1, reasoning: 0 },
      },
      warnings: [],
    },
  });
  vi.mocked(generateText).mockImplementation((options) =>
    realGenerateText({ ...options, model } as never),
  );
  return model;
}

describe("take-home checker model calls", () => {
  it("classifies the rubric with the review model at low effort", async () => {
    const model = await answerWith('{"rubric":"frontend"}');

    await expect(
      classifyRubric("Build a todo app", "# Todo", ["src/app.tsx"]),
    ).resolves.toBe("frontend");

    const [options] = vi.mocked(generateText).mock.calls[0];
    expect(options.model).toBe(reviewModel);
    expect(options.providerOptions).toEqual({ anthropic: { effort: "low" } });
    const call = model.doGenerateCalls[0];
    expect(call.maxOutputTokens).toBe(4000);
    expect(call.prompt[0]).toEqual({ role: "system", content: rubricPrompt });
    expect(call.prompt[1]).toMatchObject({ role: "user" });
    expect(JSON.stringify(call.prompt[1])).toContain("src/app.tsx");
    expect(call.responseFormat).toEqual({
      type: "json",
      schema: {
        type: "object",
        properties: {
          rubric: {
            type: "string",
            enum: ["frontend", "backend", "cli", "fullstack", "ml", "written"],
          },
        },
        required: ["rubric"],
        additionalProperties: false,
      },
    });
  });

  it("falls back to full stack when the model refuses", async () => {
    await answerWith("I can't help with that.", "content-filter");

    await expect(classifyRubric(undefined, "# Todo", [])).resolves.toBe(
      "fullstack",
    );
  });

  it("reviews docs with the verify model at medium effort", async () => {
    const model = await answerWith(
      JSON.stringify({
        description: "",
        setup: "",
        decisions: "",
        results: "",
        demo_url: "",
        own_words: "",
        template: "",
      }),
    );

    await expect(
      reviewDocs("# Todo", "# Todo", () => true, false),
    ).resolves.toBeInstanceOf(Array);

    const [options] = vi.mocked(generateText).mock.calls[0];
    expect(options.model).toBe(verifyModel);
    expect(options.providerOptions).toEqual({
      anthropic: { effort: "medium" },
    });
    expect(model.doGenerateCalls[0].prompt[0]).toEqual({
      role: "system",
      content: docsPrompt,
    });
  });

  it("still throws on a reply that is not JSON", async () => {
    await answerWith("not json");

    await expect(classifyRubric(undefined, "# Todo", [])).rejects.toThrow(
      "could not parse",
    );
  });

  it("passes one deadline to every model call of an analysis", async () => {
    vi.mocked(generateText).mockResolvedValue({ output: undefined } as never);
    const abortSignal = new AbortController().signal;
    const code = `export function checkout(cart) {\n${"  cart.total += 1;\n".repeat(30)}}`;

    await analyzeTakeHome({
      takeHome: { docs: "# Store", code: [{ path: "src/cart.ts", content: code }] },
      files: [
        { path: "README.md", size: 7 },
        { path: "src/cart.ts", size: code.length },
      ],
      readText: () => undefined,
      assignment: "Build a store",
      abortSignal,
    });

    const calls = vi.mocked(generateText).mock.calls;
    expect(calls.length).toBeGreaterThan(1);
    for (const [options] of calls) expect(options.abortSignal).toBe(abortSignal);
  });
});

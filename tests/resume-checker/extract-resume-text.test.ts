import { extractResumeText } from "@/resume-checker/parse-resume";
import fs from "node:fs";
import { describe, expect, it } from "vitest";

const file = fs.readFileSync("src/resume-checker/evals/pdfs/invented-typo.pdf");

describe("extractResumeText on a real PDF", () => {
  it("reads a buffer that sits inside a larger allocation", async () => {
    const pooled = Buffer.alloc(file.length + 64).subarray(64);
    file.copy(pooled);

    expect(await extractResumeText(pooled)).toContain("NetWeave™");
  });
});

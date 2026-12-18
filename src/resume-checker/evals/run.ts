import { cases } from "@/resume-checker/evals/cases";
import { replayModel } from "@/resume-checker/evals/mock-model";
import { pdfPath, RESULTS_DIR } from "@/resume-checker/evals/paths";
import type {
  Assertion,
  AssertionResult,
  CaseResult,
  EvalCase,
  EvalReport,
  RunResult,
} from "@/resume-checker/evals/types";
import { GRADING_MODEL } from "@/resume-checker/constants";
import { gradeResume } from "@/resume-checker/grade-resume";
import { parseResume } from "@/resume-checker/parse-resume";
import type { ResponseData } from "@/resume-checker/prompts/grade";
import fs from "node:fs";
import path from "node:path";

const live = process.argv.includes("--live");
const only = process.argv.find((arg) => arg.startsWith("--case="))?.slice(7);
const liveModel = process.env.EVAL_MODEL ?? GRADING_MODEL;

function allFlags(data: ResponseData) {
  return [...data.red_flags, ...data.yellow_flags];
}

function describe(assertion: Assertion) {
  switch (assertion.kind) {
    case "grade-in":
      return `grade in ${assertion.grades.join("/")}`;
    case "flag-present":
      return `flag matching ${assertion.pattern} present (${assertion.why})`;
    case "flag-absent":
      return `no flag matching ${assertion.pattern} (${assertion.why})`;
    case "min-flags":
      return `at least ${assertion.count} flags`;
    case "same-grade":
      return "same grade on every run";
    case "prompt-includes":
      return `prompt includes "${assertion.text}" (${assertion.why})`;
  }
}

function check(
  assertion: Assertion,
  runs: RunResult[],
  prompts: string[],
): Omit<AssertionResult, "assertion" | "verifies"> {
  const failing = (predicate: (run: RunResult) => boolean) => {
    const bad = runs.filter((run) => !predicate(run));
    return {
      pass: bad.length === 0,
      detail: bad.length
        ? bad
            .map(
              (run) =>
                `today=${run.today} run=${run.run}: ${JSON.stringify(run.graded)}`,
            )
            .join("\n")
        : undefined,
    };
  };

  switch (assertion.kind) {
    case "grade-in":
      return failing((run) => assertion.grades.includes(run.graded.grade));
    case "flag-present":
      return failing((run) =>
        allFlags(run.graded).some((f) => assertion.pattern.test(f)),
      );
    case "flag-absent":
      return failing(
        (run) => !allFlags(run.graded).some((f) => assertion.pattern.test(f)),
      );
    case "min-flags":
      return failing((run) => allFlags(run.graded).length >= assertion.count);
    case "same-grade": {
      const grades = [...new Set(runs.map((run) => run.graded.grade))];
      return {
        pass: grades.length === 1,
        detail: grades.length > 1 ? `grades: ${grades.join(", ")}` : undefined,
      };
    }
    case "prompt-includes": {
      const missing = prompts.filter((p) => !p.includes(assertion.text));
      return {
        pass: missing.length === 0,
        detail: missing.length
          ? "text missing from the system prompt"
          : undefined,
      };
    }
  }
}

async function runCase(evalCase: EvalCase): Promise<CaseResult> {
  const file = pdfPath(evalCase.id);
  const pdfBuffer = fs.readFileSync(file);
  const parsed = await parseResume(pdfBuffer);
  const author = parsed?.info?.Author;
  const numPages = parsed?.numpages;
  const model = live ? liveModel : replayModel(evalCase.mockReplies);

  const runs: RunResult[] = [];
  const prompts: string[] = [];
  for (const today of evalCase.todays) {
    for (let run = 1; run <= (evalCase.runs ?? 1); run++) {
      const result = await gradeResume({
        pdfBuffer,
        author,
        numPages,
        today: new Date(`${today}T12:00:00Z`),
        model,
      });
      prompts.push(result.instructions);
      runs.push({ today, run, raw: result.raw, graded: result.graded });
    }
  }

  const assertions: AssertionResult[] = evalCase.assertions.map(
    (assertion) =>
      live && assertion.liveSkip
        ? {
            assertion: describe(assertion),
            verifies: assertion.verifies,
            pass: true,
            skipped: assertion.liveSkip,
          }
        : {
            assertion: describe(assertion),
            verifies: assertion.verifies,
            ...check(assertion, runs, prompts),
          },
  );

  return {
    id: evalCase.id,
    complaint: evalCase.complaint,
    pdf: path.relative(process.cwd(), file),
    numPages,
    author,
    runs,
    assertions,
    pass: assertions.every((a) => a.pass),
  };
}

function toMarkdown(report: EvalReport) {
  const lines = [
    `# Resume checker evals: ${report.mode}`,
    "",
    `Model: \`${report.model}\``,
    "",
    "| Case | Grades | Code checks | Model checks | Result |",
    "| --- | --- | --- | --- | --- |",
  ];
  for (const c of report.cases) {
    const tally = (verifies: "code" | "model") => {
      const scoped = c.assertions.filter(
        (a) => a.verifies === verifies && !a.skipped,
      );
      return scoped.length
        ? `${scoped.filter((a) => a.pass).length}/${scoped.length}`
        : "-";
    };
    const grades = c.runs.map((r) => r.graded.grade).join(" ");
    lines.push(
      `| ${c.id} | ${grades} | ${tally("code")} | ${tally("model")} | ${c.pass ? "pass" : "FAIL"} |`,
    );
  }
  lines.push("", "## Assertions", "");
  for (const c of report.cases) {
    lines.push(`### ${c.id}`, "", c.complaint, "");
    for (const a of c.assertions) {
      const mark = a.skipped ? `n/a (${a.skipped})` : `[${a.pass ? "x" : " "}]`;
      lines.push(`- ${mark} (${a.verifies}) ${a.assertion}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

const selected = cases.filter((c) => !only || c.id === only);
const results: CaseResult[] = [];
for (const evalCase of selected) {
  const result = await runCase(evalCase);
  results.push(result);
  console.log(`${result.pass ? "pass" : "FAIL"} ${result.id}`);
}

const report: EvalReport = {
  mode: live ? "live" : "mock",
  model: live ? liveModel : "replay of reported failures",
  generatedAt: new Date().toISOString(),
  cases: results,
};

fs.mkdirSync(RESULTS_DIR, { recursive: true });
const stem = path.join(RESULTS_DIR, report.mode);
fs.writeFileSync(`${stem}.json`, `${JSON.stringify(report, null, 2)}\n`);
fs.writeFileSync(`${stem}.md`, `${toMarkdown(report)}\n`);
console.log(`wrote ${path.relative(process.cwd(), stem)}.{json,md}`);

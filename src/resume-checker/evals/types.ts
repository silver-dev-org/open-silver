import type { ResponseData } from "@/resume-checker/prompts/grade";

export type Grade = ResponseData["grade"];

export type ResumeStyle = "silver" | "latex" | "word";

export type Experience = {
  company: string;
  role: string;
  start: string;
  end: string;
  bullets: string[];
};

export type Education = {
  school: string;
  degree: string;
  period: string;
};

export type ResumeContent = {
  style: ResumeStyle;
  author?: string;
  producer?: string;
  name: string;
  title: string;
  email: string;
  location: string;
  about?: string;
  experience: Experience[];
  education: Education[];
  skills: string[];
  skillLevels?: { name: string; percent: number }[];
  photo?: boolean;
  birthDate?: string;
  footer?: string;
  forceSecondPage?: boolean;
};

export type Verifies = "code" | "model";

export type Assertion = AssertionCheck & { liveSkip?: string };

type AssertionCheck =
  | { kind: "grade-in"; grades: Grade[]; verifies: Verifies }
  | { kind: "flag-present"; pattern: RegExp; verifies: Verifies; why: string }
  | { kind: "flag-absent"; pattern: RegExp; verifies: Verifies; why: string }
  | { kind: "min-flags"; count: number; verifies: Verifies }
  | { kind: "same-grade"; verifies: Verifies }
  | { kind: "prompt-includes"; text: string; verifies: Verifies; why: string };

export type EvalCase = {
  id: string;
  complaint: string;
  resume: ResumeContent;
  todays: string[];
  runs?: number;
  assertions: Assertion[];
  mockReplies: ResponseData[];
};

export type AssertionResult = {
  assertion: string;
  verifies: Verifies;
  pass: boolean;
  skipped?: string;
  detail?: string;
};

export type RunResult = {
  today: string;
  run: number;
  raw: ResponseData;
  graded: ResponseData;
};

export type CaseResult = {
  id: string;
  complaint: string;
  pdf: string;
  numPages?: number;
  author?: string;
  runs: RunResult[];
  assertions: AssertionResult[];
  pass: boolean;
};

export type EvalReport = {
  mode: "mock" | "live";
  model: string;
  generatedAt: string;
  cases: CaseResult[];
};

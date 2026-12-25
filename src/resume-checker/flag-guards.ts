import type { ResponseData } from "@/resume-checker/prompts/grade";

export type GradingFacts = {
  today: Date;
  numPages?: number;
};

const FUTURE_CLAIM =
  /futur[oa]s?|future|todav[ií]a no (ocurri|lleg)|a[uú]n no (ocurri|lleg)/i;

const MULTI_PAGE_CLAIM =
  /(m[aá]s de una|dos|2) p[aá]ginas?|more than one page|two pages|2 pages|exceed(s|e)? (one|a single) page/i;

const TYPO_CLAIM =
  /ortogr|(error(es)?|errata) (\S+ )?tipogr[aá]fic|typographic(al)? (error|mistake)|\btypos?\b|misspel|spelling|tipeo|errores?( menores)? (de|en) (el )?ingl[eé]s/i;

const QUOTED_TEXT = [
  /(?<![\p{L}\p{N}])'((?:[^'\n]|(?<=[\p{L}\p{N}])'(?=[\p{L}\p{N}]))+)'(?![\p{L}\p{N}])/gu,
  /"([^"\n]+)"/g,
  /`([^`\n]+)`/g,
];

const CORRECTION_CUE =
  /(deber[ií]an? (ser|decir|escribirse)|should (be|read)|se escribe|->|→):?\s*$/i;

const MONTHS: Record<string, number> = {
  jan: 0,
  ene: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  abr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  ago: 7,
  sep: 8,
  set: 8,
  oct: 9,
  nov: 10,
  dec: 11,
  dic: 11,
};

const MONTH_YEAR = /\b([a-záéíóú]{3,10})\.?\s+(?:de\s+)?((?:19|20)\d{2})\b/gi;
const NUMERIC_MONTH_YEAR = /\b(0?[1-9]|1[0-2])[/.-]((?:19|20)\d{2})\b/g;
const BARE_YEAR = /\b((?:19|20)\d{2})\b/g;
const PRESENT =
  /\b(present|presente|actualidad|actualmente|hoy|today|current)\b/i;

function periodStarts(text: string): Date[] {
  const starts: Date[] = [];
  let rest = text;

  for (const match of text.matchAll(MONTH_YEAR)) {
    const month = MONTHS[match[1].slice(0, 3).toLowerCase()];
    if (month === undefined) continue;
    starts.push(new Date(Date.UTC(Number(match[2]), month, 1)));
    rest = rest.replace(match[0], " ");
  }

  for (const match of rest.matchAll(NUMERIC_MONTH_YEAR)) {
    starts.push(new Date(Date.UTC(Number(match[2]), Number(match[1]) - 1, 1)));
    rest = rest.replace(match[0], " ");
  }

  for (const match of rest.matchAll(BARE_YEAR)) {
    starts.push(new Date(Date.UTC(Number(match[1]), 0, 1)));
  }

  return starts;
}

export function isFalseFutureDateFlag(flag: string, today: Date) {
  if (!FUTURE_CLAIM.test(flag)) return false;
  const starts = periodStarts(flag);
  if (starts.length === 0 && !PRESENT.test(flag)) return false;
  return !starts.some((start) => start > today);
}

export function isFalseMultiPageFlag(flag: string, numPages?: number) {
  return numPages === 1 && MULTI_PAGE_CLAIM.test(flag);
}

function straightenQuotes(text: string) {
  return text.replace(/[‘’]/g, "'").replace(/[“”«»]/g, '"');
}

function comparable(text: string) {
  return straightenQuotes(text.normalize("NFKC")).replace(/[\s\u00ad]/g, "");
}

function reportedQuotes(flag: string) {
  const text = straightenQuotes(flag);
  return QUOTED_TEXT.flatMap((pattern) => [...text.matchAll(pattern)])
    .filter((match) => !CORRECTION_CUE.test(text.slice(0, match.index)))
    .map((match) => comparable(match[1]).replace(/^\.+|[.,;:]+$/g, ""))
    .filter(Boolean);
}

export function isQuotedTypoFlag(flag: string) {
  return TYPO_CLAIM.test(flag) && reportedQuotes(flag).length > 0;
}

export function isInventedTypoFlag(flag: string, resumeText: string) {
  const resume = comparable(resumeText);
  return (
    resume !== "" &&
    isQuotedTypoFlag(flag) &&
    !reportedQuotes(flag).some((quote) => resume.includes(quote))
  );
}

export function dropInventedTypoFlags(
  data: ResponseData,
  resumeText: string,
): ResponseData {
  return {
    ...data,
    red_flags: data.red_flags.filter((f) => !isInventedTypoFlag(f, resumeText)),
    yellow_flags: data.yellow_flags.filter(
      (f) => !isInventedTypoFlag(f, resumeText),
    ),
  };
}

function isFalseFlag(flag: string, facts: GradingFacts) {
  return (
    isFalseFutureDateFlag(flag, facts.today) ||
    isFalseMultiPageFlag(flag, facts.numPages)
  );
}

export function dropFalseFlags(
  data: ResponseData,
  facts: GradingFacts,
): ResponseData {
  return {
    ...data,
    red_flags: data.red_flags.filter((f) => !isFalseFlag(f, facts)),
    yellow_flags: data.yellow_flags.filter((f) => !isFalseFlag(f, facts)),
  };
}

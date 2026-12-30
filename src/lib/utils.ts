import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { ORDINAL_SUFFIXES } from "./constants";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function extractJsonFromString(input: string) {
  const match = input.match(/```json\n([\s\S]*?)\n```/);
  if (!match) {
    const fallbackMatch = input.match(/{[\s\S]*}/);
    if (fallbackMatch) {
      return JSON.parse(fallbackMatch[0]);
    }
    throw new Error("No valid JSON found in the string.");
  }
  return JSON.parse(match[1]) as Record<string, unknown> | unknown[];
}

export function getOrdinal(
  value: number,
  locale: Intl.LocalesArgument = "en-US",
): string {
  const pluralRules = new Intl.PluralRules(locale, { type: "ordinal" });
  const rule = pluralRules.select(value);
  const suffix = ORDINAL_SUFFIXES[rule];
  return `${value}${suffix}`;
}

export class PreppingData {
  static readonly cookieName = "prepping-data";
  static readonly tools = {
    "behavioral-checker": "b",
    "take-home-checker": "t",
    "resume-checker": "r",
    "roast-me": "rm",
  };

  static getCookieData() {
    return JSON.parse(
      decodeURIComponent(
        document.cookie
          .split("; ")
          .find((row) => row.startsWith(this.cookieName))
          ?.split("=")[1] || "{}",
      ),
    );
  }

  static getToolData(tool: keyof typeof this.tools) {
    return this.getCookieData()[this.tools[tool]] || {};
  }

  static setToolData(tool: keyof typeof this.tools, value: Object | string) {
    const domain =
      typeof window !== "undefined"
        ? window.location.hostname.replace("open.", "")
        : "localhost";
    const data = this.getCookieData();
    data[this.tools[tool]] = value;
    document.cookie = `${this.cookieName}=${encodeURIComponent(JSON.stringify(data))}; domain=${domain}; path=/; max-age=31536000; samesite=none; secure`;
  }
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

export function first<T>(value?: T | T[]) {
  return Array.isArray(value) ? value[0] : value;
}

export async function mapWithLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
) {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

export function formErrorStatus(error: unknown) {
  const status = (error as { httpCode?: unknown } | null)?.httpCode;
  return typeof status === "number" && status >= 400 && status < 500
    ? status
    : undefined;
}

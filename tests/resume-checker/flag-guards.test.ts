import {
  isFalseFutureDateFlag,
  isFalseMultiPageFlag,
} from "@/resume-checker/flag-guards";
import { sanitizeCompletion } from "@/resume-checker/prompts/grade";
import { describe, expect, it } from "vitest";

const today = new Date("2026-12-11T12:00:00Z");

describe("isFalseFutureDateFlag", () => {
  it("drops future claims about past or current dates", () => {
    expect(
      isFalseFutureDateFlag(
        "La fecha 'Jan 2026 - Present' está en el futuro.",
        today,
      ),
    ).toBe(true);
    expect(
      isFalseFutureDateFlag("Dates in 2025 are in the future", today),
    ).toBe(true);
    expect(
      isFalseFutureDateFlag("Usás 'Actualidad', una fecha futura.", today),
    ).toBe(true);
    expect(
      isFalseFutureDateFlag("Empezaste en 12/2026, fecha futura.", today),
    ).toBe(true);
  });

  it("keeps future claims about dates after today", () => {
    expect(isFalseFutureDateFlag("'Jun 2029' está en el futuro.", today)).toBe(
      false,
    );
    expect(
      isFalseFutureDateFlag("La fecha enero de 2027 es futura.", today),
    ).toBe(false);
    expect(isFalseFutureDateFlag("2030 is a future date", today)).toBe(false);
  });

  it("depends on the injected today", () => {
    const flag = "'Sep 2025' está en el futuro.";
    expect(isFalseFutureDateFlag(flag, new Date("2025-08-01T00:00:00Z"))).toBe(
      false,
    );
    expect(isFalseFutureDateFlag(flag, new Date("2025-10-01T00:00:00Z"))).toBe(
      true,
    );
  });

  it("ignores flags that do not claim a future date", () => {
    expect(isFalseFutureDateFlag("Faltan métricas en 2024.", today)).toBe(
      false,
    );
  });
});

describe("isFalseFutureDateFlag without a date", () => {
  it("keeps future claims that name no date", () => {
    expect(
      isFalseFutureDateFlag("Agregá un objetivo para tu futuro rol", today),
    ).toBe(false);
    expect(isFalseFutureDateFlag("Tenés fechas en el futuro", today)).toBe(
      false,
    );
  });
});

describe("isFalseMultiPageFlag", () => {
  it("drops multi-page claims only for one-page PDFs", () => {
    const flag = "El CV tiene más de una página.";
    expect(isFalseMultiPageFlag(flag, 1)).toBe(true);
    expect(isFalseMultiPageFlag(flag, 2)).toBe(false);
    expect(isFalseMultiPageFlag(flag, undefined)).toBe(false);
  });
});

describe("sanitizeCompletion", () => {
  it("removes every Gmail-only flag and keeps the rest", () => {
    const result = sanitizeCompletion(
      {
        grade: "B",
        red_flags: ["Sin métricas.", "Usás Gmail.", "Skills genéricas."],
        yellow_flags: ["Email de gmail.", "Cambiá hotmail por gmail."],
      },
      { today },
    );
    expect(result.red_flags).toEqual(["Sin métricas.", "Skills genéricas."]);
    expect(result.yellow_flags).toEqual(["Cambiá hotmail por gmail."]);
  });

  it("does not mutate the model output", () => {
    const output = {
      grade: "A" as const,
      red_flags: ["Usás Gmail."],
      yellow_flags: [],
    };
    sanitizeCompletion(output, { today });
    expect(output.red_flags).toEqual(["Usás Gmail."]);
  });
});

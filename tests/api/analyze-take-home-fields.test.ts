import handler from "@/pages/api/analyze-take-home";
import { getFileContent, getOctokit, getRepoFilePaths } from "@/lib/github";
import {
  installationsCookieName,
  signInstallations,
} from "@/lib/github-installations";
import { analyzeTakeHome } from "@/takehome-checker";
import type { NextApiRequest, NextApiResponse } from "next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const form = vi.hoisted(() => ({ fields: {} as Record<string, string[]> }));

vi.mock("formidable", () => ({
  default: () => ({ parse: async () => [form.fields, {}] }),
}));
vi.mock("@/lib/github", () => ({
  getOctokit: vi.fn(),
  getRepoFilePaths: vi.fn(),
  getFileContent: vi.fn(),
}));
vi.mock("@/takehome-checker", () => ({ analyzeTakeHome: vi.fn() }));

function response() {
  const res = {
    code: 200,
    status(code: number) {
      res.code = code;
      return res;
    },
    send() {
      return res;
    },
    json() {
      return res;
    },
  };
  return res as unknown as NextApiResponse & { code: number };
}

async function call(fields: Record<string, string[]>, cookie?: string) {
  form.fields = fields;
  const res = response();
  const cookies = cookie ? { [installationsCookieName]: cookie } : {};
  await handler(
    { method: "POST", cookies } as unknown as NextApiRequest,
    res,
  );
  return res;
}

describe("/api/analyze-take-home repo access", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("AI_GATEWAY_API_KEY", "vck_test");
    vi.stubEnv("GITHUB_INSTALLATIONS_COOKIE_SECRET", "test-secret");
    vi.mocked(getOctokit).mockResolvedValue({
      request: async () => ({ data: { private: false } }),
    } as unknown as Awaited<ReturnType<typeof getOctokit>>);
    vi.mocked(getRepoFilePaths).mockResolvedValue([]);
    vi.mocked(getFileContent).mockResolvedValue("");
    vi.mocked(analyzeTakeHome).mockResolvedValue(
      {} as Awaited<ReturnType<typeof analyzeTakeHome>>,
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("uses the first value of each repeated field", async () => {
    await call(
      {
        installationId: ["7", "8"],
        name: ["candidate/store", "other/repo"],
      },
      signInstallations([7]),
    );

    expect(getOctokit).toHaveBeenCalledWith(7);
    expect(vi.mocked(getRepoFilePaths).mock.calls[0]?.[1]).toBe(
      "candidate/store",
    );
  });

  it("refuses a repo without a verified cookie", async () => {
    const res = await call({ installationId: ["1"], name: ["owner/repo"] });

    expect(res.code).toBe(403);
    expect(getOctokit).not.toHaveBeenCalled();
  });

  it("refuses an installation the cookie does not hold", async () => {
    const res = await call(
      { installationId: ["2"], name: ["owner/repo"] },
      signInstallations([1]),
    );

    expect(res.code).toBe(403);
    expect(getOctokit).not.toHaveBeenCalled();
  });

  it("refuses a tampered cookie", async () => {
    const [, signature] = signInstallations([1]).split(".");
    const forged = `${Buffer.from("[2]").toString("base64url")}.${signature}`;
    const res = await call(
      { installationId: ["2"], name: ["owner/repo"] },
      forged,
    );

    expect(res.code).toBe(403);
    expect(getOctokit).not.toHaveBeenCalled();
  });

  it("finds the verified installation that can read the repo", async () => {
    vi.mocked(getOctokit).mockImplementation(
      async (id) =>
        ({
          request: async () => {
            if (id === 1) throw new Error("Not Found");
            return { data: { private: true } };
          },
        }) as unknown as Awaited<ReturnType<typeof getOctokit>>,
    );

    await call({ name: ["owner/repo"] }, signInstallations([1, 2]));

    expect(vi.mocked(getRepoFilePaths).mock.calls[0]?.[2]).toBe(2);
  });
});

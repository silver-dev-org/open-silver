import handler from "@/pages/api/analyze-take-home";
import { getFileContent, getOctokit, getRepoFilePaths } from "@/lib/github";
import { analyzeTakeHome } from "@/takehome-checker";
import type { NextApiRequest, NextApiResponse } from "next";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("formidable", () => ({
  default: () => ({
    parse: async () => [
      {
        installationId: ["7", "8"],
        name: ["candidate/store", "other/repo"],
      },
      {},
    ],
  }),
}));
vi.mock("@/lib/github", () => ({
  getOctokit: vi.fn(),
  getRepoFilePaths: vi.fn(),
  getFileContent: vi.fn(),
}));
vi.mock("@/takehome-checker", () => ({ analyzeTakeHome: vi.fn() }));

function response() {
  const res = {
    status() {
      return res;
    },
    send() {
      return res;
    },
    json() {
      return res;
    },
  };
  return res as unknown as NextApiResponse;
}

describe("/api/analyze-take-home form fields", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("AI_GATEWAY_API_KEY", "vck_test");
    vi.mocked(getOctokit).mockResolvedValue({
      request: async () => ({ data: { private: false } }),
    } as unknown as Awaited<ReturnType<typeof getOctokit>>);
    vi.mocked(getRepoFilePaths).mockResolvedValue([]);
    vi.mocked(getFileContent).mockResolvedValue("");
    vi.mocked(analyzeTakeHome).mockResolvedValue(
      {} as Awaited<ReturnType<typeof analyzeTakeHome>>,
    );
  });

  it("uses the first value of each repeated field", async () => {
    await handler({} as NextApiRequest, response());

    expect(getOctokit).toHaveBeenCalledWith(7);
    expect(vi.mocked(getRepoFilePaths).mock.calls[0]?.[1]).toBe(
      "candidate/store",
    );
  });
});

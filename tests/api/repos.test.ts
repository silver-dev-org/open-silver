import handler from "@/pages/api/repos";
import { getOctokit } from "@/lib/github";
import type { NextApiRequest, NextApiResponse } from "next";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/github", () => ({ getOctokit: vi.fn() }));

function response() {
  const spy = { status: 200, body: undefined as unknown, headers: {} };
  const send = (payload: unknown) => {
    spy.body = payload;
    return res;
  };
  const res = Object.assign(spy, {
    status(code: number) {
      spy.status = code;
      return res;
    },
    setHeader(name: string, value: string) {
      spy.headers = { ...spy.headers, [name]: value };
      return res;
    },
    send,
    json: send,
    end: send,
  });
  return res as unknown as NextApiResponse & {
    status: number;
    body: unknown;
    headers: Record<string, string>;
  };
}

async function call(method: string) {
  const res = response();
  await handler({ method, body: { installationId: 1 } } as NextApiRequest, res);
  return res as unknown as {
    status: number;
    body: unknown;
    headers: Record<string, string>;
  };
}

describe("/api/repos", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(getOctokit).mockResolvedValue({
      rest: {
        apps: {
          listReposAccessibleToInstallation: async () => ({
            data: { repositories: [{ full_name: "owner/repo" }] },
          }),
        },
      },
    } as unknown as Awaited<ReturnType<typeof getOctokit>>);
  });

  it("lists repositories on POST", async () => {
    const res = await call("POST");

    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ full_name: "owner/repo" }]);
  });

  it("answers 405 to other methods", async () => {
    const res = await call("GET");

    expect(res.status).toBe(405);
    expect(res.headers.Allow).toBe("POST");
    expect(getOctokit).not.toHaveBeenCalled();
  });
});

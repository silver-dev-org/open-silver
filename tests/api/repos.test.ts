import { GET } from "@/app/take-home-checker/github/callback/route";
import handler from "@/pages/api/repos";
import { getOctokit } from "@/lib/github";
import {
  installationsCookieName,
  signInstallations,
  verifiedInstallations,
} from "@/lib/github-installations";
import type { NextApiRequest, NextApiResponse } from "next";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
  });
  return res as unknown as NextApiResponse & {
    status: number;
    body: unknown;
    headers: Record<string, string>;
  };
}

async function call(method: string, cookie?: string) {
  const res = response();
  const cookies = cookie ? { [installationsCookieName]: cookie } : {};
  await handler(
    { method, body: { installationId: 1 }, cookies } as NextApiRequest,
    res,
  );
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
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("GITHUB_INSTALLATIONS_COOKIE_SECRET", "test-secret");
    vi.mocked(getOctokit).mockImplementation(
      async (id) =>
        ({
          rest: {
            apps: {
              listReposAccessibleToInstallation: async () => ({
                data: { repositories: [{ full_name: `owner/repo-${id}` }] },
              }),
            },
          },
        }) as unknown as Awaited<ReturnType<typeof getOctokit>>,
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("lists the repos of every verified installation", async () => {
    const res = await call("POST", signInstallations([1, 2]));

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { full_name: "owner/repo-1" },
      { full_name: "owner/repo-2" },
    ]);
  });

  it("answers 405 to other methods", async () => {
    const res = await call("GET");

    expect(res.status).toBe(405);
    expect(res.headers.Allow).toBe("POST");
    expect(getOctokit).not.toHaveBeenCalled();
  });

  it("passes the verified installation id to getOctokit", async () => {
    await call("POST", signInstallations([42]));

    expect(getOctokit).toHaveBeenCalledWith(42);
  });

  it("refuses a request without a verified cookie", async () => {
    const res = await call("POST");

    expect(res.status).toBe(403);
    expect(getOctokit).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  });

  it("refuses a tampered cookie", async () => {
    const [, signature] = signInstallations([1]).split(".");
    const forged = `${Buffer.from("[2]").toString("base64url")}.${signature}`;

    const res = await call("POST", forged);

    expect(res.status).toBe(403);
    expect(getOctokit).not.toHaveBeenCalled();
  });

  it("refuses a cookie signed with another secret", async () => {
    const cookie = signInstallations([1]);
    vi.stubEnv("GITHUB_INSTALLATIONS_COOKIE_SECRET", "other-secret");

    const res = await call("POST", cookie);

    expect(res.status).toBe(403);
  });
});

describe("GitHub callback", () => {
  beforeEach(() => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("GITHUB_INSTALLATIONS_COOKIE_SECRET", "test-secret");
    vi.stubEnv("GITHUB_APP_ID", "42");
    vi.stubEnv("GITHUB_APP_CLIENT_ID", "client");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        Response.json(
          url.includes("access_token")
            ? { access_token: "token" }
            : {
                installations: [
                  { id: 1, app_id: 42 },
                  { id: 2, app_id: 7 },
                ],
              },
        ),
      ),
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("stores only this app's installations of the user in a signed cookie", async () => {
    const response = await GET(
      new NextRequest(
        "https://example.com/take-home-checker/github/callback?code=abc&installation_id=999",
      ),
    );

    const cookie = response.cookies.get(installationsCookieName);
    expect(response.headers.get("location")).toBe(
      "https://example.com/take-home-checker",
    );
    expect(cookie).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
    });
    expect(verifiedInstallations(cookie?.value)).toEqual([1]);
  });

  it("sends the user to authorize when there is no code", async () => {
    const response = await GET(
      new NextRequest("https://example.com/take-home-checker/github/callback"),
    );

    expect(response.headers.get("location")).toBe(
      "https://github.com/login/oauth/authorize?client_id=client",
    );
  });
});

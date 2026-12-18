import { createHmac, timingSafeEqual } from "node:crypto";

export const installationsCookieName = "takeHomeCheckerInstallations";
export const installationsCookieMaxAge = 60 * 60 * 24 * 30;

function signature(payload: string) {
  return createHmac("sha256", process.env.GITHUB_INSTALLATIONS_COOKIE_SECRET!)
    .update(payload)
    .digest("base64url");
}

export function signInstallations(ids: number[]) {
  const payload = Buffer.from(JSON.stringify(ids)).toString("base64url");
  return `${payload}.${signature(payload)}`;
}

export function verifiedInstallations(cookie?: string): number[] {
  if (!cookie || !process.env.GITHUB_INSTALLATIONS_COOKIE_SECRET) return [];
  const [payload, given] = cookie.split(".");
  if (!payload || !given) return [];
  const expected = Buffer.from(signature(payload));
  const actual = Buffer.from(given);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    return [];
  try {
    const ids = JSON.parse(Buffer.from(payload, "base64url").toString());
    return Array.isArray(ids) ? ids.filter(Number.isInteger) : [];
  } catch {
    return [];
  }
}

export async function fetchUserInstallations(code: string) {
  const tokenResponse = await fetch(
    "https://github.com/login/oauth/access_token",
    {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: process.env.GITHUB_APP_CLIENT_ID,
        client_secret: process.env.GITHUB_APP_CLIENT_SECRET,
        code,
      }),
    },
  );
  const { access_token } = (await tokenResponse.json()) as {
    access_token?: string;
  };
  if (!access_token) return [];
  const installationsResponse = await fetch(
    "https://api.github.com/user/installations?per_page=100",
    {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${access_token}`,
      },
    },
  );
  if (!installationsResponse.ok) return [];
  const { installations } = (await installationsResponse.json()) as {
    installations: { id: number; app_id: number }[];
  };
  return installations
    .filter(({ app_id }) => String(app_id) === process.env.GITHUB_APP_ID)
    .map(({ id }) => id);
}

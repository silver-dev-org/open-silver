import {
  fetchUserInstallations,
  installationsCookieMaxAge,
  installationsCookieName,
  signInstallations,
} from "@/lib/github-installations";
import { createRouteLog } from "@/lib/route-log";
import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const log = createRouteLog("/take-home-checker/github/callback");
  const code = request.nextUrl.searchParams.get("code");
  if (!code) {
    const authorize = new URL("https://github.com/login/oauth/authorize");
    authorize.searchParams.set("client_id", process.env.GITHUB_APP_CLIENT_ID!);
    return NextResponse.redirect(authorize);
  }
  const response = NextResponse.redirect(
    new URL("/take-home-checker", request.nextUrl),
  );
  try {
    const ids = await fetchUserInstallations(code);
    log.info("verified", { installationCount: ids.length });
    response.cookies.set(installationsCookieName, signInstallations(ids), {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: installationsCookieMaxAge,
    });
  } catch (error) {
    log.unexpected(error);
  }
  return response;
}

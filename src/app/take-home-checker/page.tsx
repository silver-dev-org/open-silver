import { pageMetadata } from "@/lib/seo";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import TakeHomeCheckerClient from "./client";
import {
  installationsCookieName,
  verifiedInstallations,
} from "@/lib/github-installations";

export const metadata: Metadata = pageMetadata({
  title: "Take-home Checker: Instant Project Feedback",
  description:
    "Upload your take-home project and get instant, detailed feedback on code quality and structure to improve your technical interview performance.",
  path: "/take-home-checker",
  ogTitle: "Take-home Checker • Open Silver",
  ogDescription:
    "Upload your take-home project and get instant feedback to improve your technical interview performance.",
});

export default async function Page() {
  const cookieStore = await cookies();
  const installationIds = verifiedInstallations(
    cookieStore.get(installationsCookieName)?.value,
  );
  return <TakeHomeCheckerClient isConnected={installationIds.length > 0} />;
}

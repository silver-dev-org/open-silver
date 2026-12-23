import { GithubRepo } from "@/takehome-checker/types";
import { getOctokit } from "@/lib/github";
import {
  installationsCookieName,
  verifiedInstallations,
} from "@/lib/github-installations";
import { NextApiRequest, NextApiResponse } from "next";
import { createRouteLog } from "@/lib/route-log";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).send("Method not allowed.");
  }
  const log = createRouteLog("/api/repos");
  const installationIds = verifiedInstallations(
    req.cookies[installationsCookieName],
  );
  if (!installationIds.length) {
    log.warn("unverified_installation");
    return res.status(403).send("Connect your GitHub account first.");
  }
  try {
    const repos = (await Promise.all(installationIds.map(getRepos))).flat();
    log.info("listed", { repoCount: repos.length });
    res.status(200).json(repos);
  } catch (error) {
    log.unexpected(error);
    res.status(500).send("Could not list your repositories.");
  }
}

async function getRepos(installationId: number) {
  const octokit = await getOctokit(installationId);
  const repos = await octokit.paginate(
    octokit.rest.apps.listReposAccessibleToInstallation,
    { per_page: 100 },
  );
  return repos.map(
    ({
      id,
      name,
      full_name,
      description,
      private: isPrivate,
      pushed_at,
    }): GithubRepo => ({
      id,
      name,
      full_name,
      description,
      private: isPrivate,
      pushed_at,
    }),
  );
}

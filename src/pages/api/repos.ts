import { GithubRepo } from "@/takehome-checker/types";
import { getOctokit } from "@/lib/github";
import { NextApiRequest, NextApiResponse } from "next";
import { createRouteLog } from "@/lib/route-log";
import { z } from "zod";

const installationIdSchema = z.number().int().positive().safe();

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).send("Method not allowed.");
  }
  const log = createRouteLog("/api/repos");
  const installationId = installationIdSchema.safeParse(
    req.body?.installationId,
  );
  if (!installationId.success) {
    log.warn("invalid_installation_id");
    return res.status(400).send("Missing or invalid installation id.");
  }
  try {
    const repos = await getRepos(installationId.data);
    log.info("listed", { repoCount: repos.length });
    res.status(200).json(repos);
  } catch (error) {
    log.unexpected(error);
    res.status(500).send("Could not list your repositories.");
  }
}

async function getRepos(installationId: number) {
  const octokit = await getOctokit(installationId);
  const { data } = await octokit.rest.apps.listReposAccessibleToInstallation({
    per_page: 100,
  });
  return data.repositories as GithubRepo[];
}

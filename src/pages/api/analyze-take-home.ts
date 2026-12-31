import {
  analysisTimeoutMs,
  repoFetchTimeoutMs,
  assignmentCharacterLimit,
  processableFileExtensions,
  repoFetchConcurrency,
  repoFileLimit,
  repoTextFilePattern,
  textFileBytes,
  maxReadEntryBytes,
  maxUnpackedBytes,
} from "@/takehome-checker/constants";
import { analyzeTakeHome } from "@/takehome-checker";
import {
  SubmissionFile,
  TakeHome,
  TakeHomeCheckerData,
} from "@/takehome-checker/types";
import {
  commonRoot,
  contentProblems,
  findReadme,
  isJunk,
} from "@/takehome-checker/utils";
import { getFileContent, getOctokit, getRepoFilePaths } from "@/lib/github";
import {
  installationsCookieName,
  verifiedInstallations,
} from "@/lib/github-installations";
import { createRouteLog, describeError, type RouteLog } from "@/lib/route-log";
import { MAX_UPLOAD_BYTES } from "@/lib/constants";
import { first, formErrorStatus, mapWithLimit } from "@/lib/utils";
import AdmZip from "adm-zip";
import formidable from "formidable";
import { NextApiRequest, NextApiResponse } from "next";

export const config = {
  api: {
    bodyParser: false,
  },
  maxDuration: 120,
};

const failureMessage =
  "Something went wrong on our end while analyzing your take-home. Please try again in a few minutes.";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const log = createRouteLog<"parse" | "fetch" | "unzip" | "model">(
    "/api/analyze-take-home",
  );
  let deadline: AbortSignal | undefined;
  let isPrivate: boolean | undefined;
  log.set({ source: undefined, fileCount: undefined, isPrivate });

  if (req.method !== "POST") {
    log.info("method_not_allowed");
    return res.status(405).send("Method not allowed");
  }

  try {
    log.phase("parse");
    const form = formidable({ maxFileSize: MAX_UPLOAD_BYTES });
    const [fields, files] = await form.parse(req);

    const installationId = first(fields.installationId);
    const repoFullName = first(fields.name);
    const file = files.file as formidable.File | undefined;
    const assignment = fields.assignment?.[0]
      ?.trim()
      .slice(0, assignmentCharacterLimit);

    let takeHome: TakeHome;
    let submissionFiles: SubmissionFile[];
    let texts: Map<string, string>;
    let encrypted: string[] = [];

    if (repoFullName) {
      log.set({ source: "repo" });
      log.phase("fetch");
      deadline = AbortSignal.timeout(repoFetchTimeoutMs);
      const verified = verifiedInstallations(
        req.cookies[installationsCookieName],
      );
      const requested = installationId ? parseInt(installationId) : undefined;
      const access = await findInstallation(
        requested === undefined
          ? verified
          : verified.filter((id) => id === requested),
        repoFullName,
        deadline,
      );
      if (!access) {
        log.warn("unverified_installation");
        return res.status(403).send("Connect your GitHub account first.");
      }
      const { installation, octokit, repo } = access;
      isPrivate = repo.data.private;
      const repoFiles = await getRepoFilePaths(
        octokit,
        repoFullName,
        installation,
        deadline,
      );
      log.set({ isPrivate });
      submissionFiles = repoFiles;
      const fetched = await mapWithLimit(
        repoFiles
          .filter(
            ({ path, size }) =>
              !isJunk(path) &&
              size < textFileBytes &&
              (isProcessableFile(path) || repoTextFilePattern.test(path)),
          )
          .slice(0, repoFileLimit),
        repoFetchConcurrency,
        async ({ path }) => ({
          path,
          content: await getFileContent(
            octokit,
            repoFullName,
            path,
            installation,
            deadline,
          ),
        }),
      );
      texts = new Map(fetched.map(({ path, content }) => [path, content]));
      const readmePath = findReadme(
        submissionFiles.filter(({ path }) => !isJunk(path)),
      )?.path;
      takeHome = {
        docs: readmePath && texts.get(readmePath),
        code: fetched.filter(({ path }) => isProcessableFile(path)),
      };
    } else if (file) {
      log.set({ source: "upload" });
      log.phase("unzip");
      const manifest = parseManifest(fields.manifest?.[0]);
      if (manifest === null) {
        log.info("invalid_manifest");
        return res.status(400).send("The file list is not valid.");
      }
      const entries = readZipEntries(files.file?.at(0)?.filepath);
      if (!entries) return refuseZip(res, log);
      const readable = entries.filter(
        (entry) =>
          unpackedSize(entry) < maxReadEntryBytes && !entry.header.encrypted,
      );
      const unpackedBytes = readable.reduce(
        (total, entry) => total + unpackedSize(entry),
        0,
      );
      if (unpackedBytes > maxUnpackedBytes) {
        log.info("too_large", { unpackedBytes });
        return res.status(413).send("The zip file is too large.");
      }
      const allFiles =
        manifest ??
        entries.map((entry) => ({
          path: entry.entryName,
          size: entry.header.size,
        }));
      const root = commonRoot(
        allFiles
          .map(({ path }) => path)
          .filter((name) => !name.startsWith("__MACOSX/")),
      );
      const relative = (name: string) =>
        name.startsWith(root) ? name.slice(root.length) : name;
      encrypted = entries
        .filter((entry) => entry.header.encrypted)
        .map(({ entryName }) => relative(entryName));
      const contents = readContents(readable);
      if (!contents) return refuseZip(res, log);
      texts = new Map(
        contents.map(([name, content]) => [relative(name), content]),
      );
      submissionFiles = allFiles.map(({ path, size }) => ({
        path: relative(path),
        size,
      }));
      const readmePath = findReadme(submissionFiles)?.path;
      takeHome = {
        docs: readmePath && texts.get(readmePath),
        code: submissionFiles
          .map(({ path }) => path)
          .filter(isProcessableFile)
          .map((path) => ({ path, content: texts.get(path) ?? "" })),
      };
    } else {
      log.warn("missing_submission");
      return res.status(400).send("Either GitHub repo or zip file is required");
    }

    log.set({ fileCount: submissionFiles.length });
    if (!submissionFiles.length) {
      log.info("empty");
      return res.status(400).send("Repo is empty.");
    }
    const problems = contentProblems(
      submissionFiles,
      findReadme(submissionFiles.filter(({ path }) => !isJunk(path)))?.path,
      takeHome.docs,
    );
    if (problems.length) {
      log.info("rejected", {
        problems: problems.map(({ reason }) => reason),
      });
      return res.status(422).json({ problems });
    }

    log.phase("model");
    if (!process.env.AI_GATEWAY_API_KEY) {
      log.misconfigured("AI_GATEWAY_API_KEY");
      return res.status(503).send(failureMessage);
    }

    deadline = AbortSignal.timeout(analysisTimeoutMs);
    const analysis = await analyzeTakeHome({
      takeHome,
      files: submissionFiles,
      readText: (path) => texts.get(path),
      assignment,
      isPrivate,
      encrypted,
      abortSignal: deadline,
    });

    const data = {
      analysis,
      takeHome,
    } as TakeHomeCheckerData;

    log.info("analyzed", {
      rubric: analysis.rubric,
      findings: analysis.findings.length,
    });
    res.status(200).json(data);
  } catch (e) {
    const formStatus = formErrorStatus(e);
    if (formStatus) {
      log.info("invalid_upload", { status: formStatus });
      return res.status(formStatus).send("The upload could not be read.");
    }
    if (deadline?.aborted) {
      log.warn("timeout", { error: describeError(e) });
      return res.status(504).send(failureMessage);
    }
    if (log.gatewayUnavailable(e)) return res.status(503).send(failureMessage);
    log.unexpected(e);
    res.status(500).send(failureMessage);
  }
}

async function findInstallation(
  ids: number[],
  repoFullName: string,
  signal: AbortSignal,
) {
  for (const installation of ids) {
    const octokit = await getOctokit(installation);
    try {
      const repo = await octokit.request(`GET /repos/${repoFullName}`, {
        request: { signal },
      });
      return { installation, octokit, repo };
    } catch (e) {
      if (signal.aborted) throw e;
    }
  }
}

function parseManifest(value?: string) {
  if (!value) return undefined;
  let manifest: unknown;
  try {
    manifest = JSON.parse(value);
  } catch {
    return null;
  }
  if (!Array.isArray(manifest)) return undefined;
  return manifest
    .filter(
      (file): file is SubmissionFile =>
        typeof file?.path === "string" && typeof file?.size === "number",
    )
    .slice(0, 50_000);
}

function readZipEntries(filepath?: string) {
  try {
    return new AdmZip(filepath)
      .getEntries()
      .filter((entry) => !entry.isDirectory);
  } catch {
    return undefined;
  }
}

function unpackedSize({ header }: AdmZip.IZipEntry) {
  return Math.max(header.size, header.compressedSize);
}

function readContents(entries: AdmZip.IZipEntry[]) {
  try {
    return entries.map(
      (entry) =>
        [entry.entryName, entry.getData().toString("utf-8")] as const,
    );
  } catch {
    return undefined;
  }
}

function refuseZip(res: NextApiResponse, log: RouteLog) {
  log.info("invalid_zip");
  return res.status(400).send("The file is not a readable zip.");
}

function isProcessableFile(fileName: string) {
  return processableFileExtensions.some(
    (extension) => fileName.endsWith(`.${extension}`) || fileName === extension,
  );
}


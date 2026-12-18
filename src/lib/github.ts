import { App, Octokit, RequestError } from "octokit";

const fileCacheDuration = 1000 * 60 * 2;
const treeCacheEntryLimit = 1000;
const fileCacheByteLimit = 50 * 1024 * 1024;

function createCache<Value>(limit: number, weigh: (value: Value) => number) {
  const entries = new Map<
    string,
    { value: Value; weight: number; timestamp: number }
  >();
  let total = 0;
  const remove = (key: string) => {
    total -= entries.get(key)?.weight ?? 0;
    entries.delete(key);
  };
  return {
    get(key: string) {
      const entry = entries.get(key);
      if (!entry) return undefined;
      if (Date.now() - entry.timestamp >= fileCacheDuration) {
        remove(key);
        return undefined;
      }
      return entry.value;
    },
    set(key: string, value: Value) {
      remove(key);
      const weight = weigh(value);
      if (weight > limit) return;
      entries.set(key, { value, weight, timestamp: Date.now() });
      total += weight;
      while (total > limit) remove(entries.keys().next().value!);
    },
  };
}

const repoFilesCache = createCache<{ path: string; size: number }[]>(
  treeCacheEntryLimit,
  () => 1,
);
const fileContentCache = createCache<string>(fileCacheByteLimit, (content) =>
  Buffer.byteLength(content),
);
const fileDownloadTimeoutMs = 15_000;

export async function getOctokit(installationId: number) {
  const app = new App({
    appId: process.env.GITHUB_APP_ID!,
    privateKey: process.env.GITHUB_APP_PRIVATE_KEY!,
    oauth: {
      allowSignup: true,
      clientId: process.env.GITHUB_APP_CLIENT_ID!,
      clientSecret: process.env.GITHUB_APP_CLIENT_SECRET!,
    },
  });
  const octokit = await app.getInstallationOctokit(installationId);
  return octokit;
}

export async function getRepoFilePaths(
  octokit: Octokit,
  repoFullName: string,
  installationId: number,
  signal?: AbortSignal,
) {
  const cacheKey = `${installationId}:${repoFullName}`;
  const cached = repoFilesCache.get(cacheKey);
  if (cached) return cached;

  const response = await octokit.request(
    `GET /repos/${repoFullName}/git/trees/HEAD?recursive=1`,
    { request: { signal } },
  );
  const files = (
    response.data.tree as { path: string; type: string; size?: number }[]
  )
    .filter(({ type }) => type === "blob")
    .map(({ path, size }) => ({ path, size: size ?? 0 }));
  repoFilesCache.set(cacheKey, files);
  return files;
}

export async function getFileContent(
  octokit: Octokit,
  repoFullName: string,
  filePath: string,
  installationId: number,
  signal?: AbortSignal,
) {
  const cacheKey = `${installationId}:${repoFullName}/${filePath}`;
  const cached = fileContentCache.get(cacheKey);
  if (cached !== undefined) return cached;

  try {
    const response = await octokit.request(
      `GET /repos/${repoFullName}/contents/${filePath}`,
      { request: { signal } },
    );

    let content = "";

    if (Array.isArray(response.data)) {
      const firstFile = response.data.find((entry) => entry.type === "file");

      if (!firstFile || !firstFile.download_url) {
        throw new Error(`No file found in directory: ${filePath}`);
      }

      const fileResponse = await fetch(firstFile.download_url, {
        signal: AbortSignal.any([
          AbortSignal.timeout(fileDownloadTimeoutMs),
          ...(signal ? [signal] : []),
        ]),
      });
      content = await fileResponse.text();
    } else {
      content = Buffer.from(
        (response.data as { content: string }).content,
        "base64",
      ).toString("utf-8");
    }

    fileContentCache.set(cacheKey, content);

    return content;
  } catch (error) {
    console.error(`Error fetching file ${filePath}:`, error);
    throw error;
  }
}

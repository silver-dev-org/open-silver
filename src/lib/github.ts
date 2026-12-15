import { App, Octokit, RequestError } from "octokit";

const fileCacheDuration = 1000 * 60 * 2;
const cacheEntryLimit = 1000;

function createCache<Value>() {
  const entries = new Map<string, { value: Value; timestamp: number }>();
  return {
    get(key: string) {
      const entry = entries.get(key);
      if (!entry) return undefined;
      if (Date.now() - entry.timestamp >= fileCacheDuration) {
        entries.delete(key);
        return undefined;
      }
      return entry.value;
    },
    set(key: string, value: Value) {
      entries.delete(key);
      entries.set(key, { value, timestamp: Date.now() });
      while (entries.size > cacheEntryLimit) {
        entries.delete(entries.keys().next().value!);
      }
    },
  };
}

const repoFilesCache = createCache<{ path: string; size: number }[]>();
const fileContentCache = createCache<string>();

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
) {
  const cacheKey = `${installationId}:${repoFullName}`;
  const cached = repoFilesCache.get(cacheKey);
  if (cached) return cached;

  const response = await octokit.request(
    `GET /repos/${repoFullName}/git/trees/HEAD?recursive=1`,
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
) {
  const cacheKey = `${installationId}:${repoFullName}/${filePath}`;
  const cached = fileContentCache.get(cacheKey);
  if (cached !== undefined) return cached;

  try {
    const response = await octokit.request(
      `GET /repos/${repoFullName}/contents/${filePath}`,
    );

    let content = "";

    if (Array.isArray(response.data)) {
      const firstFile = response.data.find((entry) => entry.type === "file");

      if (!firstFile || !firstFile.download_url) {
        throw new Error(`No file found in directory: ${filePath}`);
      }

      const fileResponse = await fetch(firstFile.download_url);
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

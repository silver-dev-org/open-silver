import { getFileContent, getRepoFilePaths } from "@/lib/github";
import type { Octokit } from "octokit";
import { afterEach, describe, expect, it, vi } from "vitest";

function treeOctokit(path: string) {
  return {
    request: vi.fn(async () => ({
      data: { tree: [{ path, type: "blob", size: 1 }] },
    })),
  } as unknown as Octokit & { request: ReturnType<typeof vi.fn> };
}

function contentOctokit(text: string) {
  return {
    request: vi.fn(async () => ({
      data: { content: Buffer.from(text).toString("base64") },
    })),
  } as unknown as Octokit & { request: ReturnType<typeof vi.fn> };
}

describe("github caches", () => {
  it("keeps repo trees apart per installation", async () => {
    const first = treeOctokit("first.ts");
    const second = treeOctokit("second.ts");

    await getRepoFilePaths(first, "owner/tree-repo", 1);
    const files = await getRepoFilePaths(second, "owner/tree-repo", 2);

    expect(files).toEqual([{ path: "second.ts", size: 1 }]);
    expect(second.request).toHaveBeenCalledTimes(1);
  });

  it("keeps file contents apart per installation", async () => {
    const first = contentOctokit("first");
    const second = contentOctokit("second");

    await getFileContent(first, "owner/content-repo", "a.ts", 1);
    const content = await getFileContent(
      second,
      "owner/content-repo",
      "a.ts",
      2,
    );

    expect(content).toBe("second");
  });

  it("reuses a cached tree for the same installation", async () => {
    const octokit = treeOctokit("a.ts");

    await getRepoFilePaths(octokit, "owner/same-repo", 3);
    await getRepoFilePaths(octokit, "owner/same-repo", 3);

    expect(octokit.request).toHaveBeenCalledTimes(1);
  });

  it("keeps many small file contents", async () => {
    const octokit = contentOctokit("x");

    await getFileContent(octokit, "owner/full-repo", "0.ts", 4);
    for (let index = 1; index <= 1000; index++) {
      await getFileContent(octokit, "owner/full-repo", `${index}.ts`, 4);
    }
    octokit.request.mockClear();
    await getFileContent(octokit, "owner/full-repo", "0.ts", 4);

    expect(octokit.request).toHaveBeenCalledTimes(0);
  });

  it("evicts the oldest file contents once they pass the byte limit", async () => {
    const big = "x".repeat(30 * 1024 * 1024);
    const octokit = contentOctokit(big);

    await getFileContent(octokit, "owner/big-repo", "0.ts", 5);
    await getFileContent(octokit, "owner/big-repo", "1.ts", 5);
    octokit.request.mockClear();
    await getFileContent(octokit, "owner/big-repo", "1.ts", 5);
    await getFileContent(octokit, "owner/big-repo", "0.ts", 5);

    expect(octokit.request).toHaveBeenCalledTimes(1);
  });

  it("evicts the oldest trees once the cache is full", async () => {
    const octokit = treeOctokit("a.ts");

    await getRepoFilePaths(octokit, "owner/tree-0", 6);
    for (let index = 1; index <= 1000; index++) {
      await getRepoFilePaths(octokit, `owner/tree-${index}`, 6);
    }
    octokit.request.mockClear();
    await getRepoFilePaths(octokit, "owner/tree-0", 6);

    expect(octokit.request).toHaveBeenCalledTimes(1);
  });
});

afterEach(() => vi.restoreAllMocks());

describe("getFileContent", () => {
  it("downloads a directory's first file with a timeout", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response("hello"));
    const octokit = {
      request: async () => ({
        data: [{ type: "file", download_url: "https://raw.test/a.txt" }],
      }),
    } as unknown as Octokit;

    await expect(getFileContent(octokit, "o/r", "dir", 1)).resolves.toBe("hello");

    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe("https://raw.test/a.txt");
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    ["the file tree", (octokit: Octokit, signal: AbortSignal) => getRepoFilePaths(octokit, "o/slow-tree", 1, signal)],
    ["a file", (octokit: Octokit, signal: AbortSignal) => getFileContent(octokit, "o/slow-file", "a.ts", 1, signal)],
  ])("stops waiting for a slow GitHub call for %s at the deadline", async (_, load) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const octokit = {
      request: (_route: string, options?: { request?: { signal?: AbortSignal } }) =>
        new Promise((_, reject) => {
          options?.request?.signal?.addEventListener("abort", () =>
            reject(options.request!.signal!.reason),
          );
        }),
    } as unknown as Octokit;

    await expect(load(octokit, AbortSignal.timeout(20))).rejects.toMatchObject({
      name: "TimeoutError",
    });
  });
});

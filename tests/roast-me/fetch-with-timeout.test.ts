import { RESPONSE_TIMEOUT_MS } from "@/roast-me/constants";
import { fetchWithTimeout } from "@/roast-me/utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

const neverSettles = () => new Promise<Response>(() => {});

function outcome(promise: Promise<unknown>) {
  const settled = vi.fn();
  promise.then(settled, settled);
  return settled;
}

describe("fetchWithTimeout", () => {
  it("rejects with an Error when no response starts in time", async () => {
    fetchMock.mockImplementation(neverSettles);
    const settled = outcome(fetchWithTimeout("/call"));

    await vi.advanceTimersByTimeAsync(RESPONSE_TIMEOUT_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(RESPONSE_TIMEOUT_MS).toBe(20_000);
    expect(settled).toHaveBeenCalledWith(expect.any(Error));
    expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });

  it("turns an Event rejection into an Error", async () => {
    fetchMock.mockRejectedValue(new Event("error"));

    await expect(fetchWithTimeout("/call")).rejects.toBeInstanceOf(Error);
  });

  it("does not cut a slow stream after the response starts", async () => {
    fetchMock.mockImplementation(async (_input, init) => {
      const stream = new ReadableStream({
        start(controller) {
          setTimeout(() => {
            if (init?.signal?.aborted)
              return controller.error(new Error("cut"));
            controller.enqueue(new TextEncoder().encode("done"));
            controller.close();
          }, RESPONSE_TIMEOUT_MS * 3);
        },
      });
      return new Response(stream);
    });

    const response = await fetchWithTimeout("/call", { method: "POST" });
    const text = response.text();
    await vi.advanceTimersByTimeAsync(RESPONSE_TIMEOUT_MS * 3);

    await expect(text).resolves.toBe("done");
    expect(fetchMock.mock.calls[0][1]?.method).toBe("POST");
  });

  it("ends when the caller aborts", async () => {
    fetchMock.mockImplementation(neverSettles);
    const caller = new AbortController();
    const settled = outcome(
      fetchWithTimeout("/call", { signal: caller.signal }),
    );

    caller.abort();
    await vi.advanceTimersByTimeAsync(0);

    expect(settled).toHaveBeenCalledWith(
      expect.objectContaining({ name: "AbortError" }),
    );
    expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });
});

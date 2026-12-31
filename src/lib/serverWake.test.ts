import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ServerWakeError, waitForServer } from "@/lib/serverWake";

describe("waitForServer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("resolves when health returns ok", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 200 })),
    );

    await expect(waitForServer()).resolves.toBeUndefined();
  });

  it("retries retryable gateway statuses and then succeeds", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 503 }))
      .mockResolvedValueOnce(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const pending = waitForServer();
    await vi.advanceTimersByTimeAsync(1000);
    await expect(pending).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("fails immediately on a non-retryable health status", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 500 })),
    );

    await expect(waitForServer()).rejects.toEqual(
      expect.objectContaining({ reason: "unreachable" }),
    );
    await expect(waitForServer()).rejects.toBeInstanceOf(ServerWakeError);
  });

  it("times out when the deadline is already aborted", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 503 })),
    );

    await expect(waitForServer(AbortSignal.abort())).rejects.toMatchObject({
      reason: "timeout",
    });
  });
});

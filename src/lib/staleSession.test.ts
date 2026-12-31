import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  computeAbandonedPausedSeconds,
  finalizeStaleSessionIfNeeded,
  getStaleThresholdMs,
  isSessionStale,
} from "@/lib/staleSession";
import { useSessionHistoryStore } from "@/store/sessionHistoryStore";
import { useTimerStore } from "@/store/timerStore";
import { resetStores } from "@/test/resetStores";

describe("stale session helpers", () => {
  beforeEach(() => {
    resetStores();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("uses a 30 minute floor and 12 hour ceiling", () => {
    expect(getStaleThresholdMs(25 * 60)).toBe(30 * 60 * 1000);
    expect(getStaleThresholdMs(52 * 60)).toBe(52 * 60 * 1000);
    expect(getStaleThresholdMs(24 * 3600)).toBe(12 * 3600 * 1000);
  });

  it("treats a missing lastActiveAt as not stale", () => {
    expect(
      isSessionStale({ lastActiveAt: null, plannedSeconds: 1500, now: 10_000 }),
    ).toBe(false);
  });

  it("computes mid-session pause time without the abandon gap", () => {
    expect(
      computeAbandonedPausedSeconds({
        startedAt: 1_000,
        lastActiveAt: 11_000,
        durationSeconds: 6,
      }),
    ).toBe(4);
    expect(
      computeAbandonedPausedSeconds({
        startedAt: null,
        lastActiveAt: 11_000,
        durationSeconds: 6,
      }),
    ).toBe(0);
  });

  it("logs a stopped session and resets the timer when stale", () => {
    const now = 1_000_000;
    useTimerStore.setState({
      elapsedSeconds: 90,
      plannedSeconds: 1500,
      lastActiveAt: now - 31 * 60 * 1000,
      startedAt: now - 40 * 60 * 1000,
      pauseCount: 1,
      mode: "focus",
      count: 1,
    });

    expect(finalizeStaleSessionIfNeeded(now)).toBe(true);
    expect(useSessionHistoryStore.getState().sessions).toHaveLength(1);
    expect(useSessionHistoryStore.getState().sessions[0]).toMatchObject({
      outcome: "stopped",
      durationSeconds: 90,
      pauseCount: 1,
    });
    expect(useTimerStore.getState().elapsedSeconds).toBe(0);
    expect(useTimerStore.getState().isPaused).toBe(true);
    expect(useTimerStore.getState().mode).toBe("focus");
  });

  it("leaves an active in-progress session alone", () => {
    const now = 1_000_000;
    useTimerStore.setState({
      elapsedSeconds: 90,
      plannedSeconds: 1500,
      lastActiveAt: now - 5_000,
    });

    expect(finalizeStaleSessionIfNeeded(now)).toBe(false);
    expect(useSessionHistoryStore.getState().sessions).toHaveLength(0);
    expect(useTimerStore.getState().elapsedSeconds).toBe(90);
  });
});

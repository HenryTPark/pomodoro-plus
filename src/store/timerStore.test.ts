import { beforeEach, describe, expect, it } from "vitest";
import { STORAGE_KEYS } from "@/lib/storage";
import {
  getSecondsForMode,
  useTimerStore,
} from "@/store/timerStore";
import { resetStores } from "@/test/resetStores";

describe("timer store", () => {
  beforeEach(() => {
    resetStores();
  });

  it("starts paused in a 25 minute focus segment", () => {
    const state = useTimerStore.getState();
    expect(state.isPaused).toBe(true);
    expect(state.mode).toBe("focus");
    expect(state.secondsLeft).toBe(1500);
    expect(state.count).toBe(1);
  });

  it("records ticks and never goes below zero", () => {
    useTimerStore.setState({ secondsLeft: 1, elapsedSeconds: 0 });
    useTimerStore.getState().recordTick();
    useTimerStore.getState().recordTick();

    const state = useTimerStore.getState();
    expect(state.secondsLeft).toBe(0);
    expect(state.elapsedSeconds).toBe(2);
    expect(state.lastActiveAt).toEqual(expect.any(Number));
  });

  it("resets tracking for a new segment without changing pause or count", () => {
    useTimerStore.setState({
      isPaused: false,
      count: 3,
      elapsedSeconds: 40,
      pauseCount: 2,
      extensionCount: 1,
      minutesExtended: 5,
    });

    useTimerStore.getState().resetSegmentTracking(300);

    const state = useTimerStore.getState();
    expect(state.elapsedSeconds).toBe(0);
    expect(state.pauseCount).toBe(0);
    expect(state.extensionCount).toBe(0);
    expect(state.plannedSeconds).toBe(300);
    expect(state.isPaused).toBe(false);
    expect(state.count).toBe(3);
  });

  it("resetTimer returns to a paused focus session", () => {
    useTimerStore.setState({
      isPaused: false,
      mode: "break",
      count: 4,
      elapsedSeconds: 12,
    });

    useTimerStore.getState().resetTimer(1500, "focus");

    expect(useTimerStore.getState()).toMatchObject({
      isPaused: true,
      mode: "focus",
      secondsLeft: 1500,
      count: 1,
      elapsedSeconds: 0,
      plannedSeconds: 1500,
    });
  });

  it("maps modes to configured durations", () => {
    const durations = {
      focusMinutes: 25,
      breakMinutes: 5,
      longBreakMinutes: 15,
    };
    expect(getSecondsForMode("focus", durations)).toBe(1500);
    expect(getSecondsForMode("break", durations)).toBe(300);
    expect(getSecondsForMode("longBreak", durations)).toBe(900);
  });

  it("persists timer fields to localStorage", () => {
    useTimerStore.getState().setSecondsLeft(42);
    useTimerStore.getState().setIsPaused(false);

    const raw = localStorage.getItem(STORAGE_KEYS.session);
    expect(raw).toBeTruthy();
    expect(raw).toContain("42");
  });

  it("migrates v0 persisted state and stamps activity", async () => {
    localStorage.setItem(
      STORAGE_KEYS.session,
      JSON.stringify({
        state: {
          isPaused: false,
          mode: "focus",
          secondsLeft: 100,
          count: 2,
          elapsedSeconds: 50,
        },
        version: 0,
      }),
    );

    await useTimerStore.persist.rehydrate();

    const state = useTimerStore.getState();
    expect(state.secondsLeft).toBe(100);
    expect(state.elapsedSeconds).toBe(50);
    expect(state.plannedSeconds).toBe(150);
    expect(state.count).toBe(2);
    expect(state.startedAt).toEqual(expect.any(Number));
    expect(state.lastActiveAt).toEqual(expect.any(Number));
  });
});

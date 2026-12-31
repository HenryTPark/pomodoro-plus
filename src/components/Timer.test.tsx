import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Timer from "@/components/Timer";
import { useSessionHistoryStore } from "@/store/sessionHistoryStore";
import { useSettingsStore } from "@/store/settingsStore";
import { useTimerStore } from "@/store/timerStore";
import { resetStores } from "@/test/resetStores";

vi.mock("@/lib/sessionSound", () => ({
  playSessionEndSound: vi.fn(async () => undefined),
  unlockSessionSound: vi.fn(),
}));

describe("Timer", () => {
  beforeEach(() => {
    resetStores();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("starts, counts down, and pauses", async () => {
    render(<Timer />);

    expect(screen.getByText("25:00")).toBeInTheDocument();
    fireEvent.click(screen.getByTitle("Start timer"));
    expect(useTimerStore.getState().isPaused).toBe(false);

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByText("24:59")).toBeInTheDocument();

    fireEvent.click(screen.getByTitle("Pause timer"));
    expect(useTimerStore.getState().isPaused).toBe(true);
    expect(useTimerStore.getState().pauseCount).toBe(1);

    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByText("24:59")).toBeInTheDocument();
  });

  it("resets to a paused focus session when stopped after progress", async () => {
    render(<Timer />);
    fireEvent.click(screen.getByTitle("Start timer"));
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });

    fireEvent.click(screen.getByTitle("Stop timer"));

    expect(useTimerStore.getState()).toMatchObject({
      isPaused: true,
      mode: "focus",
      secondsLeft: 1500,
      elapsedSeconds: 0,
    });
    expect(useSessionHistoryStore.getState().sessions[0]).toMatchObject({
      outcome: "stopped",
      durationSeconds: 2,
    });
  });

  it("completes a focus segment and moves to a short break", async () => {
    useTimerStore.setState({
      isPaused: false,
      secondsLeft: 0,
      elapsedSeconds: 1500,
      startedAt: Date.now() - 1500_000,
    });

    render(<Timer />);
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });

    expect(useTimerStore.getState().mode).toBe("break");
    expect(useTimerStore.getState().secondsLeft).toBe(300);
    expect(useTimerStore.getState().isPaused).toBe(true);
    expect(useSessionHistoryStore.getState().sessions[0].outcome).toBe(
      "completed",
    );
    expect(screen.getByText(/Break • Session 1 of 4/)).toBeInTheDocument();
  });

  it("uses a long break after the last focus in the cycle", async () => {
    useTimerStore.setState({
      isPaused: false,
      mode: "focus",
      count: 4,
      secondsLeft: 0,
      elapsedSeconds: 1500,
      startedAt: Date.now() - 1500_000,
    });

    render(<Timer />);
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });

    expect(useTimerStore.getState().mode).toBe("longBreak");
    expect(useTimerStore.getState().secondsLeft).toBe(900);
    expect(screen.getByText(/Long Break • Session 4 of 4/)).toBeInTheDocument();
  });

  it("skips to the next session and starts it", async () => {
    render(<Timer />);
    fireEvent.click(screen.getByTitle("Skip to next session"));

    expect(useTimerStore.getState().mode).toBe("break");
    expect(useTimerStore.getState().isPaused).toBe(false);
    expect(useSessionHistoryStore.getState().sessions).toHaveLength(0);
  });

  it("adds extension minutes", () => {
    render(<Timer />);
    fireEvent.click(screen.getByTitle("Add 1 minute"));
    fireEvent.click(screen.getByTitle("Add 5 minutes"));

    expect(useTimerStore.getState().secondsLeft).toBe(1500 + 6 * 60);
    expect(useTimerStore.getState().extensionCount).toBe(2);
    expect(useTimerStore.getState().minutesExtended).toBe(6);
    expect(screen.getByText("31:00")).toBeInTheDocument();
  });

  it("preserves a running timer when settings durations change", async () => {
    render(<Timer />);
    fireEvent.click(screen.getByTitle("Start timer"));
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });

    act(() => {
      useSettingsStore.getState().setFocusMinutes(40);
    });

    expect(useTimerStore.getState()).toMatchObject({
      isPaused: false,
      mode: "focus",
      secondsLeft: 1497,
      elapsedSeconds: 3,
      plannedSeconds: 1500,
    });
    expect(screen.getByText("24:57")).toBeInTheDocument();
  });

  it("preserves a paused in-progress timer when settings durations change", async () => {
    render(<Timer />);
    fireEvent.click(screen.getByTitle("Start timer"));
    await act(async () => {
      vi.advanceTimersByTime(4000);
    });
    fireEvent.click(screen.getByTitle("Pause timer"));

    act(() => {
      useSettingsStore.getState().setFocusMinutes(40);
    });

    expect(useTimerStore.getState()).toMatchObject({
      isPaused: true,
      mode: "focus",
      secondsLeft: 1496,
      elapsedSeconds: 4,
      plannedSeconds: 1500,
    });
    expect(screen.getByText("24:56")).toBeInTheDocument();
  });

  it("updates the displayed duration when settings change while idle", () => {
    render(<Timer />);
    expect(screen.getByText("25:00")).toBeInTheDocument();

    act(() => {
      useSettingsStore.getState().setFocusMinutes(40);
    });

    expect(useTimerStore.getState()).toMatchObject({
      isPaused: true,
      mode: "focus",
      secondsLeft: 40 * 60,
      elapsedSeconds: 0,
      plannedSeconds: 40 * 60,
    });
    expect(screen.getByText("40:00")).toBeInTheDocument();
  });
});

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import History from "@/components/History";
import { useSessionHistoryStore } from "@/store/sessionHistoryStore";
import { resetStores } from "@/test/resetStores";

describe("History", () => {
  beforeEach(() => {
    resetStores();
  });

  it("shows an empty state when there are no sessions", () => {
    render(<History />);
    expect(
      screen.getByText("No sessions yet. Start a timer to build your history."),
    ).toBeInTheDocument();
  });

  it("lists sessions and filters by search", async () => {
    const user = userEvent.setup();
    useSessionHistoryStore.getState().logSession({
      mode: "focus",
      templateLabel: "Classic",
      tag: "Writing",
      sessionCount: 1,
      outcome: "completed",
      durationSeconds: 1500,
      plannedSeconds: 1500,
      extensionCount: 0,
      minutesExtended: 0,
      pauseCount: 0,
      pausedSeconds: 0,
      startedAt: Date.now(),
      templateSnapshot: null,
    });
    useSessionHistoryStore.getState().logSession({
      mode: "break",
      templateLabel: "Deep Work",
      tag: null,
      sessionCount: 1,
      outcome: "skipped",
      durationSeconds: 40,
      plannedSeconds: 300,
      extensionCount: 0,
      minutesExtended: 0,
      pauseCount: 0,
      pausedSeconds: 0,
      startedAt: Date.now(),
      templateSnapshot: null,
    });

    render(<History />);
    expect(screen.getByText("2 sessions")).toBeInTheDocument();
    expect(screen.getByText(/Focus · 25m of 25m/)).toBeInTheDocument();

    await user.type(screen.getByLabelText("Search sessions"), "Deep Work");
    expect(screen.getByText("1 session")).toBeInTheDocument();
    expect(screen.queryByText(/Focus · 25m of 25m/)).not.toBeInTheDocument();
    expect(screen.getByText(/Break · 40s of 5m/)).toBeInTheDocument();
  });
});

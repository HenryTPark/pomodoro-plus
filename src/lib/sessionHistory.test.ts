import { describe, expect, it } from "vitest";
import {
  aggregateLegacyEvents,
  formatDuration,
} from "@/lib/sessionHistory";

describe("formatDuration", () => {
  it("formats seconds, minutes, and hours", () => {
    expect(formatDuration(0)).toBe("0s");
    expect(formatDuration(45)).toBe("45s");
    expect(formatDuration(60)).toBe("1m");
    expect(formatDuration(23 * 60)).toBe("23m");
    expect(formatDuration(3600)).toBe("1h");
    expect(formatDuration(3600 + 5 * 60)).toBe("1h 5m");
  });

  it("clamps negative values to zero", () => {
    expect(formatDuration(-12)).toBe("0s");
  });
});

describe("aggregateLegacyEvents", () => {
  it("folds extensions onto the next matching terminal event", () => {
    const sessions = aggregateLegacyEvents({
      completed: [
        {
          id: "c1",
          mode: "focus",
          templateLabel: "Classic",
          sessionCount: 1,
          durationSeconds: 1500,
          timestamp: 300,
        },
      ],
      skipped: [],
      extended: [
        {
          id: "e1",
          mode: "focus",
          templateLabel: "Classic",
          sessionCount: 1,
          minutesAdded: 5,
          timestamp: 100,
        },
        {
          id: "e2",
          mode: "focus",
          templateLabel: "Classic",
          sessionCount: 1,
          minutesAdded: 1,
          timestamp: 200,
        },
      ],
    });

    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      id: "c1",
      outcome: "completed",
      tag: null,
      plannedSeconds: 0,
      extensionCount: 2,
      minutesExtended: 6,
      pauseCount: 0,
      templateSnapshot: null,
    });
  });

  it("keeps unmatched extensions from leaking onto a different bucket", () => {
    const sessions = aggregateLegacyEvents({
      completed: [
        {
          id: "c1",
          mode: "break",
          templateLabel: "Classic",
          sessionCount: 1,
          durationSeconds: 300,
          timestamp: 200,
        },
      ],
      skipped: [
        {
          id: "s1",
          mode: "focus",
          templateLabel: "Classic",
          sessionCount: 1,
          durationSeconds: 40,
          timestamp: 300,
        },
      ],
      extended: [
        {
          id: "e1",
          mode: "focus",
          templateLabel: "Classic",
          sessionCount: 1,
          minutesAdded: 5,
          timestamp: 100,
        },
      ],
    });

    const skipped = sessions.find((session) => session.id === "s1");
    const completed = sessions.find((session) => session.id === "c1");
    expect(skipped?.extensionCount).toBe(1);
    expect(skipped?.minutesExtended).toBe(5);
    expect(completed?.extensionCount).toBe(0);
  });
});

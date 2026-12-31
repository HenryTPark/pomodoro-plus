import { beforeEach, describe, expect, it } from "vitest";
import { STORAGE_KEYS } from "@/lib/storage";
import { useSessionHistoryStore } from "@/store/sessionHistoryStore";
import { resetStores } from "@/test/resetStores";

const sample = {
  mode: "focus" as const,
  templateLabel: "Classic",
  tag: "Deep Work",
  sessionCount: 1,
  outcome: "completed" as const,
  durationSeconds: 1500,
  plannedSeconds: 1500,
  extensionCount: 0,
  minutesExtended: 0,
  pauseCount: 0,
  pausedSeconds: 0,
  startedAt: 1,
  templateSnapshot: {
    focusMinutes: 25,
    breakMinutes: 5,
    longBreakMinutes: 15,
    cycle: 4,
  },
};

describe("session history store", () => {
  beforeEach(() => {
    resetStores();
  });

  it("prepends logged sessions with an id and timestamp", () => {
    useSessionHistoryStore.getState().logSession(sample);
    useSessionHistoryStore.getState().logSession({
      ...sample,
      outcome: "skipped",
    });

    const sessions = useSessionHistoryStore.getState().sessions;
    expect(sessions).toHaveLength(2);
    expect(sessions[0].outcome).toBe("skipped");
    expect(sessions[0].id).toEqual(expect.any(String));
    expect(sessions[0].timestamp).toEqual(expect.any(Number));
  });

  it("caps history at 500 rows", () => {
    for (let index = 0; index < 505; index += 1) {
      useSessionHistoryStore.getState().logSession({
        ...sample,
        sessionCount: index,
      });
    }

    expect(useSessionHistoryStore.getState().sessions).toHaveLength(500);
  });

  it("migrates legacy completed/skipped/extended arrays", async () => {
    localStorage.setItem(
      STORAGE_KEYS.history,
      JSON.stringify({
        state: {
          completedSessions: [
            {
              id: "c1",
              mode: "focus",
              templateLabel: "Classic",
              sessionCount: 1,
              durationSeconds: 1500,
              timestamp: 200,
            },
          ],
          skippedSessions: [],
          extendedSessions: [
            {
              id: "e1",
              mode: "focus",
              templateLabel: "Classic",
              sessionCount: 1,
              minutesAdded: 5,
              timestamp: 100,
            },
          ],
        },
        version: 0,
      }),
    );

    await useSessionHistoryStore.persist.rehydrate();

    const sessions = useSessionHistoryStore.getState().sessions;
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      id: "c1",
      tag: null,
      extensionCount: 1,
      minutesExtended: 5,
    });
  });

  it("rehydrates v1 session rows from localStorage", async () => {
    localStorage.setItem(
      STORAGE_KEYS.history,
      JSON.stringify({
        state: {
          sessions: [
            {
              ...sample,
              id: "saved-1",
              timestamp: 10,
            },
          ],
        },
        version: 1,
      }),
    );

    await useSessionHistoryStore.persist.rehydrate();
    expect(useSessionHistoryStore.getState().sessions[0]).toMatchObject({
      id: "saved-1",
      tag: "Deep Work",
      outcome: "completed",
    });
  });
});

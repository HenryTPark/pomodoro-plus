import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SyncOutput } from "@/lib/api";
import { usePreferencesStore } from "@/store/preferencesStore";
import { useSessionHistoryStore } from "@/store/sessionHistoryStore";
import { useSettingsStore } from "@/store/settingsStore";
import { resetStores } from "@/test/resetStores";

const syncPush = vi.fn();
const profileUpdate = vi.fn();
const templatesCreate = vi.fn();
const templatesUpdate = vi.fn();
const templatesDelete = vi.fn();
const sessionsCreate = vi.fn();

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    syncApi: { push: (...args: unknown[]) => syncPush(...args) },
    profileApi: { update: (...args: unknown[]) => profileUpdate(...args) },
    templatesApi: {
      create: (...args: unknown[]) => templatesCreate(...args),
      update: (...args: unknown[]) => templatesUpdate(...args),
      delete: (...args: unknown[]) => templatesDelete(...args),
    },
    sessionsApi: { create: (...args: unknown[]) => sessionsCreate(...args) },
  };
});

function syncOutput(overrides: Partial<SyncOutput> = {}): SyncOutput {
  return {
    profile: {
      focus_minutes: 30,
      break_minutes: 6,
      long_break_minutes: 18,
      cycle: 3,
      active_template_label: "Classic",
      active_tag: "Deep Work",
      theme: "light",
      sound_enabled: false,
      timezone: "UTC",
    },
    templates: [
      {
        id: 1,
        label: "Classic",
        focus: 25,
        short_break: 5,
        long_break: 15,
        cycle: 4,
        is_builtin: true,
      },
      {
        id: 9,
        label: "Side Project",
        focus: 20,
        short_break: 4,
        long_break: 12,
        cycle: 3,
        is_builtin: false,
      },
    ],
    sessions: [
      {
        id: 11,
        event_type: "completed",
        mode: "focus",
        template_label: "Classic",
        tag: "Deep Work",
        session_count: 1,
        duration_seconds: 1500,
        minutes_added: null,
        extension_count: 0,
        minutes_extended: 0,
        planned_seconds: 1500,
        pause_count: 0,
        paused_seconds: 0,
        started_at: "2026-06-22T09:35:00Z",
        template_snapshot: {
          focus_minutes: 25,
          break_minutes: 5,
          long_break_minutes: 15,
          cycle: 4,
        },
        client_id: "remote-1",
        occurred_at: "2026-06-22T10:00:00Z",
      },
    ],
    ...overrides,
  };
}

describe("sync client", () => {
  beforeEach(() => {
    resetStores();
    syncPush.mockReset();
    profileUpdate.mockReset();
    templatesCreate.mockReset();
    templatesUpdate.mockReset();
    templatesDelete.mockReset();
    sessionsCreate.mockReset();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("pushes the local snapshot and hydrates stores from the merge", async () => {
    const { performInitialSync, teardownSync } = await import("@/lib/sync");
    teardownSync();
    syncPush.mockResolvedValue(syncOutput());

    useSettingsStore.getState().setFocusMinutes(25);
    await performInitialSync();

    expect(syncPush).toHaveBeenCalledTimes(1);
    const snapshot = syncPush.mock.calls[0][0];
    expect(snapshot.profile.focus_minutes).toBe(25);
    expect(snapshot.templates.Classic).toMatchObject({
      focus: 25,
      short_break: 5,
    });

    expect(useSettingsStore.getState().focusMinutes).toBe(30);
    expect(useSettingsStore.getState().activeTag).toBe("Deep Work");
    expect(useSettingsStore.getState().templates["Side Project"].focus).toBe(20);
    expect(usePreferencesStore.getState().theme).toBe("light");
    expect(usePreferencesStore.getState().soundEnabled).toBe(false);
    expect(useSessionHistoryStore.getState().sessions[0]).toMatchObject({
      id: "remote-1",
      tag: "Deep Work",
      outcome: "completed",
    });
  });

  it("write-through posts new sessions and debounces profile updates", async () => {
    const { setupWriteThrough, teardownSync } = await import("@/lib/sync");
    teardownSync();
    sessionsCreate.mockResolvedValue({});
    profileUpdate.mockResolvedValue({});

    const stop = setupWriteThrough();

    useSessionHistoryStore.getState().logSession({
      mode: "focus",
      templateLabel: "Classic",
      tag: null,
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

    expect(sessionsCreate).toHaveBeenCalledTimes(1);
    expect(sessionsCreate.mock.calls[0][0].event_type).toBe("completed");

    useSettingsStore.getState().setFocusMinutes(40);
    expect(profileUpdate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(300);
    expect(profileUpdate).toHaveBeenCalledTimes(1);
    expect(profileUpdate.mock.calls[0][0].focus_minutes).toBe(40);

    stop();
  });

  it("creates, updates, and deletes templates through the API", async () => {
    const { performInitialSync, setupWriteThrough, teardownSync } =
      await import("@/lib/sync");
    teardownSync();
    syncPush.mockResolvedValue(syncOutput({ sessions: [] }));
    templatesCreate.mockResolvedValue({
      id: 22,
      label: "Custom",
      focus: 18,
      short_break: 3,
      long_break: 9,
      cycle: 2,
      is_builtin: false,
    });
    templatesUpdate.mockResolvedValue({});
    templatesDelete.mockResolvedValue(undefined);

    await performInitialSync();
    const stop = setupWriteThrough();

    useSettingsStore.getState().addTemplate("Custom", {
      focus: 18,
      shortBreak: 3,
      longBreak: 9,
      cycle: 2,
    });
    await vi.waitFor(() => {
      expect(templatesCreate).toHaveBeenCalledWith({
        label: "Custom",
        focus: 18,
        short_break: 3,
        long_break: 9,
        cycle: 2,
      });
    });

    useSettingsStore.getState().updateTemplate("Classic", {
      focus: 26,
      shortBreak: 5,
      longBreak: 15,
      cycle: 4,
    });
    await vi.waitFor(() => {
      expect(templatesUpdate).toHaveBeenCalledWith(1, {
        label: "Classic",
        focus: 26,
        short_break: 5,
        long_break: 15,
        cycle: 4,
      });
    });

    useSettingsStore.getState().deleteTemplate("Side Project");
    await vi.waitFor(() => {
      expect(templatesDelete).toHaveBeenCalledWith(9);
    });

    stop();
  });
});

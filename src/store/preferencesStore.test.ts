import { beforeEach, describe, expect, it } from "vitest";
import { STORAGE_KEYS } from "@/lib/storage";
import { usePreferencesStore } from "@/store/preferencesStore";
import { resetStores } from "@/test/resetStores";

describe("preferences store", () => {
  beforeEach(() => {
    resetStores();
  });

  it("toggles sound and updates theme", () => {
    expect(usePreferencesStore.getState().soundEnabled).toBe(true);
    usePreferencesStore.getState().toggleSoundEnabled();
    expect(usePreferencesStore.getState().soundEnabled).toBe(false);

    usePreferencesStore.getState().setTheme("light");
    expect(usePreferencesStore.getState().theme).toBe("light");
  });

  it("persists preferences", () => {
    usePreferencesStore.getState().setTheme("system");
    usePreferencesStore.getState().setSoundEnabled(false);

    const raw = localStorage.getItem(STORAGE_KEYS.preferences);
    expect(raw).toContain("system");
    expect(raw).toContain("false");
  });
});

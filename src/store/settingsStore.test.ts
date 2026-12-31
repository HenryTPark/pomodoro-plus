import { beforeEach, describe, expect, it } from "vitest";
import { STORAGE_KEYS } from "@/lib/storage";
import {
  defaultTemplates,
  MAX_TAG_LENGTH,
  normalizeTag,
  useSettingsStore,
} from "@/store/settingsStore";
import { resetStores } from "@/test/resetStores";

describe("normalizeTag", () => {
  it("trims, caps length, and converts blanks to null", () => {
    expect(normalizeTag(null)).toBeNull();
    expect(normalizeTag("   ")).toBeNull();
    expect(normalizeTag("  Deep Work  ")).toBe("Deep Work");
    expect(normalizeTag("x".repeat(MAX_TAG_LENGTH + 8))).toHaveLength(
      MAX_TAG_LENGTH,
    );
  });
});

describe("settings store", () => {
  beforeEach(() => {
    resetStores();
  });

  it("adds, updates, and deletes custom templates", () => {
    useSettingsStore.getState().addTemplate("Side Project", {
      focus: 20,
      shortBreak: 4,
      longBreak: 12,
      cycle: 3,
    });
    expect(useSettingsStore.getState().templates["Side Project"].focus).toBe(20);

    useSettingsStore.getState().updateTemplate("Side Project", {
      focus: 22,
      shortBreak: 4,
      longBreak: 12,
      cycle: 3,
    });
    expect(useSettingsStore.getState().templates["Side Project"].focus).toBe(22);

    useSettingsStore.getState().deleteTemplate("Side Project");
    expect(useSettingsStore.getState().templates["Side Project"]).toBeUndefined();
    expect(useSettingsStore.getState().templates.Classic).toEqual(
      defaultTemplates.Classic,
    );
  });

  it("applies a template's durations", () => {
    useSettingsStore.getState().changeTemplate(defaultTemplates["Deep Work"]);
    expect(useSettingsStore.getState()).toMatchObject({
      focusMinutes: 52,
      breakMinutes: 17,
      longBreakMinutes: 30,
      cycle: 2,
    });
  });

  it("normalizes the active tag", () => {
    useSettingsStore.getState().setActiveTag("  Writing  ");
    expect(useSettingsStore.getState().activeTag).toBe("Writing");
    useSettingsStore.getState().setActiveTag("   ");
    expect(useSettingsStore.getState().activeTag).toBeNull();
  });

  it("persists settings and restores builtin templates on rehydrate", async () => {
    useSettingsStore.getState().setFocusMinutes(33);
    expect(localStorage.getItem(STORAGE_KEYS.settings)).toContain("33");

    localStorage.setItem(
      STORAGE_KEYS.settings,
      JSON.stringify({
        state: {
          focusMinutes: 18,
          templateLabel: "Missing",
          templates: {
            Custom: { focus: 18, shortBreak: 3, longBreak: 9, cycle: 2 },
          },
          activeTag: "  notes ",
        },
        version: 0,
      }),
    );

    await useSettingsStore.persist.rehydrate();

    const state = useSettingsStore.getState();
    expect(state.templates.Classic).toEqual(defaultTemplates.Classic);
    expect(state.templates.Custom.focus).toBe(18);
    expect(state.templateLabel).toBe("Classic");
    expect(state.activeTag).toBe("notes");
    expect(state.focusMinutes).toBe(18);
  });
});

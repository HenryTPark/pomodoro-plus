import { beforeEach, describe, expect, it } from "vitest";
import { useUIStore } from "@/store/uiStore";
import { resetStores } from "@/test/resetStores";

describe("ui store", () => {
  beforeEach(() => {
    resetStores();
  });

  it("switches between timer, settings, and history", () => {
    expect(useUIStore.getState().view).toBe("timer");
    useUIStore.getState().setView("settings");
    expect(useUIStore.getState().view).toBe("settings");
    useUIStore.getState().setView("history");
    expect(useUIStore.getState().view).toBe("history");
  });
});

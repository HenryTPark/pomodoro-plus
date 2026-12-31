import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import Settings from "@/components/Settings";
import { useAuthStore } from "@/store/authStore";
import { usePreferencesStore } from "@/store/preferencesStore";
import { useSettingsStore } from "@/store/settingsStore";
import { resetStores } from "@/test/resetStores";

describe("Settings", () => {
  beforeEach(() => {
    resetStores();
    useAuthStore.setState({ status: "unauthenticated" });
  });

  it("toggles session sound", async () => {
    const user = userEvent.setup();
    render(<Settings />);

    expect(screen.getByRole("button", { name: "Sound on" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Sound on" }));
    expect(usePreferencesStore.getState().soundEnabled).toBe(false);
    expect(screen.getByRole("button", { name: "Sound off" })).toBeInTheDocument();
  });

  it("adds a custom template from the dialog", async () => {
    const user = userEvent.setup();
    render(<Settings />);

    await user.click(screen.getByTitle("Add new template"));
    await user.type(screen.getByLabelText("Template Name"), "Side Project");
    await user.click(screen.getByRole("button", { name: "Save Template" }));

    expect(useSettingsStore.getState().templates["Side Project"]).toBeTruthy();
    expect(useSettingsStore.getState().templateLabel).toBe("Side Project");
  });
});

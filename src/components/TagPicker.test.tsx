import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import TagPicker from "@/components/TagPicker";
import { useSettingsStore } from "@/store/settingsStore";
import { resetStores } from "@/test/resetStores";

describe("TagPicker", () => {
  beforeEach(() => {
    resetStores();
  });

  it("sets and clears the sticky session tag", async () => {
    const user = userEvent.setup();
    render(<TagPicker />);

    const input = screen.getByLabelText("Session tag");
    await user.click(input);
    await user.type(input, "Writing");
    await user.click(screen.getByRole("option", { name: "Create “Writing”" }));

    expect(useSettingsStore.getState().activeTag).toBe("Writing");

    await user.click(screen.getByLabelText("Clear tag"));
    expect(useSettingsStore.getState().activeTag).toBeNull();
  });
});

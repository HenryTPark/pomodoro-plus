import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import TemplateLabels from "@/components/TemplateLabels";
import { useSessionHistoryStore } from "@/store/sessionHistoryStore";
import { useSettingsStore } from "@/store/settingsStore";
import { useTimerStore } from "@/store/timerStore";
import { resetStores } from "@/test/resetStores";

async function switchTemplate(
  user: ReturnType<typeof userEvent.setup>,
  templateName: string,
) {
  await user.click(screen.getByRole("combobox", { name: "Template" }));
  await user.click(screen.getByRole("option", { name: templateName }));
}

describe("TemplateLabels", () => {
  beforeEach(() => {
    resetStores();
  });

  it("logs a stopped session when switching templates after focus progress", async () => {
    const user = userEvent.setup();
    useTimerStore.setState({
      isPaused: false,
      elapsedSeconds: 12,
      secondsLeft: 1488,
      plannedSeconds: 1500,
      startedAt: Date.now() - 12_000,
    });

    render(<TemplateLabels />);
    await switchTemplate(user, "Deep Work");

    expect(useSessionHistoryStore.getState().sessions).toHaveLength(1);
    expect(useSessionHistoryStore.getState().sessions[0]).toMatchObject({
      outcome: "stopped",
      durationSeconds: 12,
      plannedSeconds: 1500,
      templateLabel: "Classic",
      mode: "focus",
    });
    expect(useSettingsStore.getState().templateLabel).toBe("Deep Work");
    expect(useTimerStore.getState()).toMatchObject({
      isPaused: true,
      mode: "focus",
      secondsLeft: 52 * 60,
      elapsedSeconds: 0,
    });
  });

  it("does not log a stopped session when switching templates while idle", async () => {
    const user = userEvent.setup();

    render(<TemplateLabels />);
    await switchTemplate(user, "Deep Work");

    expect(useSessionHistoryStore.getState().sessions).toHaveLength(0);
    expect(useSettingsStore.getState().templateLabel).toBe("Deep Work");
    expect(useTimerStore.getState()).toMatchObject({
      isPaused: true,
      mode: "focus",
      secondsLeft: 52 * 60,
      elapsedSeconds: 0,
    });
  });
});

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import NavBar from "@/components/NavBar";
import { useAuthStore } from "@/store/authStore";
import { useUIStore } from "@/store/uiStore";
import { resetStores } from "@/test/resetStores";

describe("NavBar", () => {
  beforeEach(() => {
    resetStores();
    useAuthStore.setState({ status: "unauthenticated" });
  });

  it("switches views from the navigation buttons", async () => {
    const user = userEvent.setup();
    render(<NavBar />);

    await user.click(screen.getByTitle("History"));
    expect(useUIStore.getState().view).toBe("history");

    await user.click(screen.getByTitle("Settings"));
    expect(useUIStore.getState().view).toBe("settings");

    await user.click(screen.getByTitle("Timer"));
    expect(useUIStore.getState().view).toBe("timer");
  });
});

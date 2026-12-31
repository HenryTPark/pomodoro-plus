import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Home from "@/app/page";
import { useUIStore } from "@/store/uiStore";
import { resetStores } from "@/test/resetStores";

vi.mock("@/lib/sessionSound", () => ({
  playSessionEndSound: vi.fn(async () => undefined),
  unlockSessionSound: vi.fn(),
}));

describe("Home", () => {
  beforeEach(() => {
    resetStores();
  });

  it("renders the timer by default", () => {
    render(<Home />);
    expect(screen.getByTitle("Start timer")).toBeInTheDocument();
  });

  it("renders settings and history views", () => {
    useUIStore.getState().setView("settings");
    const { rerender } = render(<Home />);
    expect(screen.getByText("Templates")).toBeInTheDocument();

    useUIStore.getState().setView("history");
    rerender(<Home />);
    expect(screen.getByText("Session History")).toBeInTheDocument();
  });
});

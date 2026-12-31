import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AuthControls from "@/components/AuthControls";
import { useAuthStore } from "@/store/authStore";
import { resetStores } from "@/test/resetStores";

describe("AuthControls", () => {
  beforeEach(() => {
    resetStores();
    useAuthStore.setState({ status: "unauthenticated", signInStatus: "idle" });
  });

  it("shows the waking state while sign-in waits for the API", () => {
    useAuthStore.setState({ signInStatus: "waking" });
    render(<AuthControls compact />);

    expect(screen.getByRole("status")).toHaveTextContent(
      "Waking up the server…",
    );
    expect(screen.getByLabelText("Sign in with Google")).toBeDisabled();
  });

  it("shows a retry action after the server is unreachable", async () => {
    const user = userEvent.setup();
    const loginWithGoogle = vi.fn(async () => undefined);
    useAuthStore.setState({
      signInStatus: "unreachable",
      loginWithGoogle,
    });

    render(<AuthControls compact />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "The server can’t be reached.",
    );

    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(loginWithGoogle).toHaveBeenCalledTimes(1);
  });

  it("shows timeout and failed copy", () => {
    useAuthStore.setState({ signInStatus: "timeout" });
    const { rerender } = render(<AuthControls compact />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "The server took too long to wake up.",
    );

    useAuthStore.setState({ signInStatus: "failed" });
    rerender(<AuthControls compact />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Couldn’t start Google sign-in.",
    );
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ServerWakeError } from "@/lib/serverWake";
import { useAuthStore } from "@/store/authStore";
import { resetStores } from "@/test/resetStores";

vi.mock("@/lib/serverWake", async () => {
  const actual = await vi.importActual<typeof import("@/lib/serverWake")>(
    "@/lib/serverWake",
  );
  return {
    ...actual,
    waitForServer: vi.fn(),
  };
});

const user = {
  pk: 1,
  email: "alice@example.com",
  first_name: "Alice",
  last_name: "Example",
};

describe("auth store", () => {
  beforeEach(() => {
    resetStores();
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_CLIENT_ID", "test-client");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("marks the user authenticated when /api/auth/user succeeds", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(user), { status: 200 })),
    );

    const shouldRetry = await useAuthStore.getState().initialize();
    expect(shouldRetry).toBe(false);
    expect(useAuthStore.getState().status).toBe("authenticated");
    expect(useAuthStore.getState().user?.email).toBe("alice@example.com");
  });

  it("treats 403 as signed out without requesting a retry", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ detail: "auth" }), { status: 403 }),
      ),
    );

    const shouldRetry = await useAuthStore.getState().initialize();
    expect(shouldRetry).toBe(false);
    expect(useAuthStore.getState().status).toBe("unauthenticated");
    expect(useAuthStore.getState().user).toBeNull();
  });

  it("asks for a retry when the API is unreachable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );

    const shouldRetry = await useAuthStore.getState().initialize();
    expect(shouldRetry).toBe(true);
    expect(useAuthStore.getState().status).toBe("unauthenticated");
  });

  it("sets failed when Google client id is missing", async () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_CLIENT_ID", "");
    await useAuthStore.getState().loginWithGoogle();
    expect(useAuthStore.getState().signInStatus).toBe("failed");
  });

  it("sets unreachable when the server never answers", async () => {
    const { waitForServer } = await import("@/lib/serverWake");
    vi.mocked(waitForServer).mockRejectedValue(new ServerWakeError("unreachable"));

    await useAuthStore.getState().loginWithGoogle();
    expect(useAuthStore.getState().signInStatus).toBe("unreachable");
  });

  it("rejects a mismatched OAuth state", async () => {
    sessionStorage.setItem("pomodoro-plus:google-oauth-state", "expected");

    await expect(
      useAuthStore.getState().completeGoogleLogin("code", "other"),
    ).rejects.toThrow("Google OAuth state mismatch");
    expect(useAuthStore.getState().status).toBe("unauthenticated");
  });

  it("clears local auth even if logout fails", async () => {
    useAuthStore.setState({ user, status: "authenticated" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );

    await useAuthStore.getState().logout();
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().status).toBe("unauthenticated");
  });
});

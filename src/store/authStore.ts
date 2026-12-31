import { create } from "zustand";
import {
  ApiError,
  authApi,
  buildGoogleAuthUrl,
  clearCsrfToken,
  type AuthUser,
} from "@/lib/api";

import { SERVER_WAKE_TIMEOUT_MS, ServerWakeError, waitForServer } from "@/lib/serverWake";

export type SignInStatus = "idle" | "waking" | "unreachable" | "timeout" | "failed";

export type AuthStatus =
  | "idle"
  | "loading"
  | "authenticated"
  | "unauthenticated";

const GOOGLE_OAUTH_STATE_KEY = "pomodoro-plus:google-oauth-state";

interface AuthState {
  user: AuthUser | null;
  status: AuthStatus;
  signInStatus: SignInStatus;
  initialize: (retry?: boolean) => Promise<boolean>;
  loginWithGoogle: () => Promise<void>;
  completeGoogleLogin: (code: string, state: string | null) => Promise<void>;
  logout: () => Promise<void>;
}

function getDisplayName(user: AuthUser): string {
  const fullName = [user.first_name, user.last_name]
    .filter(Boolean)
    .join(" ")
    .trim();

  return fullName || user.email;
}

function setAuthenticated(set: (partial: Partial<AuthState>) => void, user: AuthUser) {
  set({
    user,
    status: "authenticated",
  });
}

export function getAuthDisplayName(user: AuthUser | null): string | null {
  if (!user) {
    return null;
  }

  return getDisplayName(user);
}

function logAuthError(context: string, error: unknown): void {
  console.error(`[auth] ${context}`, error);
}

export const useAuthStore = create<AuthState>()((set, get) => ({
  user: null,
  status: "idle",

  signInStatus: "idle",

  initialize: async (retry = false) => {
    const expectedStatus = retry ? "unauthenticated" : "loading";
    if (retry) {
      if (get().status !== expectedStatus || get().signInStatus !== "idle") return false;
    } else {
      if (get().status !== "idle") return false;
      set({ status: expectedStatus });
    }

    try {
      const user = await authApi.getCurrentUser(AbortSignal.timeout(8_000));
      if (get().status === expectedStatus && get().signInStatus === "idle") {
        setAuthenticated(set, user);
      }
      return false;
    } catch (error) {
      if (get().status === expectedStatus && !retry) {
        set({ user: null, status: "unauthenticated" });
      }

      if (error instanceof ApiError && [401, 403].includes(error.status)) {
        return false;
      }
      return true;
    }
  },

  loginWithGoogle: async () => {
    if (get().signInStatus === "waking") return;
    set({ signInStatus: "waking" });

    const state = crypto.randomUUID?.() ??
      Array.from(crypto.getRandomValues(new Uint32Array(4)), (value) =>
        value.toString(16).padStart(8, "0"),
      ).join("");

    try {
      const url = buildGoogleAuthUrl(state);
      await waitForServer();
      sessionStorage.setItem(GOOGLE_OAUTH_STATE_KEY, state);
      window.location.assign(url);
    } catch (error) {
      if (error instanceof ServerWakeError) {
        set({ signInStatus: error.reason });
      } else {
        logAuthError("loginWithGoogle failed", error);
        set({ signInStatus: "failed" });
      }
    }
  },

  completeGoogleLogin: async (code, state) => {
    const expectedState = sessionStorage.getItem(GOOGLE_OAUTH_STATE_KEY);
    sessionStorage.removeItem(GOOGLE_OAUTH_STATE_KEY);

    if (!state || !expectedState || state !== expectedState) {
      set({ user: null, status: "unauthenticated" });
      throw new Error("Google OAuth state mismatch");
    }

    set({ status: "loading" });

    try {
      const deadline = AbortSignal.timeout(SERVER_WAKE_TIMEOUT_MS);
      await waitForServer(deadline);
      const user = await authApi.loginWithGoogleCode(code, deadline);
      // Django rotates the CSRF secret on login; drop any pre-login token.
      clearCsrfToken();
      setAuthenticated(set, user);
    } catch (error) {
      logAuthError("completeGoogleLogin failed", error);
      set({ user: null, status: "unauthenticated" });
      throw error;
    }
  },

  logout: async () => {
    set({ status: "loading" });

    try {
      await authApi.logout();
    } catch (error) {
      logAuthError("logout failed", error);
      // Clear local auth either way so the UI reflects logged-out state.
    } finally {
      clearCsrfToken();
      set({ user: null, status: "unauthenticated" });
    }
  },
}));

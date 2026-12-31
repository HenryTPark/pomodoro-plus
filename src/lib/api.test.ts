import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("api client", () => {
  beforeEach(() => {
    vi.resetModules();
    document.cookie = "csrftoken=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("builds a Google auth URL when a client id is configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_CLIENT_ID", "test-client");
    const { buildGoogleAuthUrl } = await import("@/lib/api");

    const url = new URL(buildGoogleAuthUrl("state-123"));
    expect(url.origin + url.pathname).toBe(
      "https://accounts.google.com/o/oauth2/v2/auth",
    );
    expect(url.searchParams.get("client_id")).toBe("test-client");
    expect(url.searchParams.get("state")).toBe("state-123");
    expect(url.searchParams.get("response_type")).toBe("code");
  });

  it("throws when Google client id is missing", async () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_CLIENT_ID", "");
    const { buildGoogleAuthUrl } = await import("@/lib/api");
    expect(() => buildGoogleAuthUrl("state")).toThrow(
      "NEXT_PUBLIC_GOOGLE_CLIENT_ID is not configured.",
    );
  });

  it("bootstraps CSRF from health before mutating requests", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/health/")) {
        return new Response(
          JSON.stringify({ status: "ok", csrfToken: "health-body-token" }),
          { status: 200 },
        );
      }

      const headers = new Headers(init?.headers);
      expect(headers.get("X-CSRFToken")).toBe("health-body-token");
      expect(init?.credentials).toBe("include");
      return new Response(JSON.stringify({ detail: "ok" }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const { authApi } = await import("@/lib/api");
    await authApi.logout();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/api/health/");
    expect(String(fetchMock.mock.calls[1][0])).toContain("/api/auth/logout/");
  });

  it("throws ApiError with status and body on failed responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ detail: "nope" }), { status: 403 }),
      ),
    );

    const { apiRequest, ApiError } = await import("@/lib/api");
    await expect(apiRequest("/api/profile/")).rejects.toMatchObject({
      name: "ApiError",
      status: 403,
      body: { detail: "nope" },
    });
    await expect(apiRequest("/api/profile/")).rejects.toBeInstanceOf(ApiError);
  });
});

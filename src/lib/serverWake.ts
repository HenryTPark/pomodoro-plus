import { getApiBaseUrl } from "@/lib/api";

export const SERVER_WAKE_TIMEOUT_MS = 75_000;

const HEALTH_ATTEMPT_TIMEOUT_MS = 10_000;
const HEALTH_RETRY_INTERVAL_MS = 1_000;
const RETRYABLE_HEALTH_STATUSES = [502, 503, 504];

export class ServerWakeError extends Error {
  constructor(public readonly reason: "unreachable" | "timeout") {
    super(reason === "timeout" ? "Server wake timed out" : "Server is unreachable");
  }
}

export async function waitForServer(
  deadline = AbortSignal.timeout(SERVER_WAKE_TIMEOUT_MS),
): Promise<void> {
  const url = `${getApiBaseUrl()}/api/health/`;

  while (!deadline.aborted) {
    const signal = AbortSignal.any([
      deadline,
      AbortSignal.timeout(HEALTH_ATTEMPT_TIMEOUT_MS),
    ]);

    try {
      const response = await fetch(url, { credentials: "include", cache: "no-store", signal });
      if (response.ok) return;
      if (!RETRYABLE_HEALTH_STATUSES.includes(response.status)) {
        throw new ServerWakeError("unreachable");
      }
    } catch (error) {
      if (!signal.aborted) {
        if (!(error instanceof TypeError) || !(await hostResponded(url, signal))) {
          throw new ServerWakeError("unreachable");
        }
      }
    }

    if (!deadline.aborted) {
      await new Promise<void>((resolve) => setTimeout(resolve, HEALTH_RETRY_INTERVAL_MS));
    }
  }

  throw new ServerWakeError("timeout");
}

async function hostResponded(url: string, signal: AbortSignal): Promise<boolean> {
  // Render's startup responses may lack CORS headers. An opaque response
  // confirms the host answered, but only the credentialed check can pass.
  try {
    await fetch(url, { mode: "no-cors", cache: "no-store", signal });
    return true;
  } catch {
    return signal.aborted;
  }
}

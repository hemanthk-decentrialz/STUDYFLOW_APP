import { ApiResponse } from "@/types/api";

let sessionGeneration = 0;

export function invalidateApiRequests(): void {
  sessionGeneration++;
}

export const SERVICE_UNAVAILABLE = "Service is temporarily unavailable. Please try again shortly.";

function failureMessage(status: number): string {
  if (status === 503 || status === 502 || status === 504) return SERVICE_UNAVAILABLE;
  if (status >= 500) return "Something went wrong. Please try again shortly.";
  if (status === 401) return "Please log in to continue.";
  if (status === 403) return "You do not have permission to do that.";
  if (status === 404) return "The item you are looking for could not be found.";
  if (status === 413) return "Your entry is too large. Please shorten it and try again.";
  if (status === 429) return "Too many attempts. Please wait a moment and try again.";
  return "We could not complete this action. Please check your information and try again.";
}

interface ApiRequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
  responseType?: "blob";
}

export class ApiRequestError extends Error {
  status: number;
  details: string[];

  constructor(message: string, status: number, details: string[] = []) {
    super(details.length ? `${message} ${details.join(" ")}` : message);
    this.name = "ApiRequestError";
    this.status = status;
    this.details = details;
  }
}

export async function apiRequest<T>(
  endpoint: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const requestGeneration = sessionGeneration;
  const headers: HeadersInit = {
    "Content-Type": "application/json",
  };

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: options.method ?? "GET",
      headers,
      credentials: "include",
      cache: "no-store",
      signal: options.signal,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiRequestError(
      options.signal?.aborted
        ? "This action was cancelled. Please try again."
        : "Unable to connect. Check your connection and try again.",
      0
    );
  }

  if (response.status === 204 && response.ok) return undefined as T;
  if (response.ok && options.responseType === "blob") {
    try { return await response.blob() as T; }
    catch { throw new ApiRequestError("The download was interrupted. Please try again.", response.status); }
  }

  const payload = await response.json().catch(() => null) as ApiResponse<T> | null;

  if (!response.ok || !payload || typeof payload !== "object" || payload.ok !== true || !("data" in payload)) {
    if (response.status === 401 && requestGeneration === sessionGeneration &&
      !endpoint.startsWith("/api/v1/sessions") && endpoint !== "/api/v1/users/me" && typeof window !== "undefined") {
      window.dispatchEvent(new Event("studyflow-session-expired"));
    }
    const failure = payload && typeof payload === "object" && payload.ok === false ? payload : null;
    const message = response.status < 500 && typeof failure?.error === "string" && failure.error.trim()
      ? failure.error : failureMessage(response.status);
    const details = response.status < 500 && Array.isArray(failure?.details)
      ? failure.details.filter((detail): detail is string => typeof detail === "string") : undefined;
    throw new ApiRequestError(message, response.status, details);
  }

  return payload.data;
}

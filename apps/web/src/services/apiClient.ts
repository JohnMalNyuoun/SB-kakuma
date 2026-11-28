import type {
  ApiResponse,
  ApiErrorCode
} from "@skillbridge/shared";

const configuredApiBaseUrl = import.meta.env.VITE_API_BASE_URL;
const isLocalApiBaseUrl =
  configuredApiBaseUrl !== undefined &&
  /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i.test(
    configuredApiBaseUrl
  );
const API_BASE_URL =
  import.meta.env.MODE === "production" &&
  (!configuredApiBaseUrl || isLocalApiBaseUrl)
    ? "/api/v1"
    : configuredApiBaseUrl ?? "http://localhost:3000/api/v1";
const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === "true";

let demoApiCheck: Promise<void> | undefined;

export class ApiClientError extends Error {
  readonly code: ApiErrorCode;

  constructor(code: ApiErrorCode, message: string) {
    super(message);
    this.name = "ApiClientError";
    this.code = code;
  }
}

async function ensureDemoApi(): Promise<void> {
  if (!DEMO_MODE) {
    return;
  }

  demoApiCheck ??= (async () => {
    const response = await fetch(`${API_BASE_URL}/health/ready`);
    if (!response.ok) {
      throw new ApiClientError(
        "SERVICE_UNAVAILABLE",
        "The demo API is not ready."
      );
    }

    const body = (await response.json()) as ApiResponse<{
      dependencies: { demoMode: boolean };
    }>;
    if (!body.success || body.data.dependencies.demoMode !== true) {
      throw new ApiClientError(
        "SERVICE_UNAVAILABLE",
        "The demo frontend is not connected to the isolated demo API."
      );
    }
  })().catch((error: unknown) => {
    demoApiCheck = undefined;
    throw error;
  });

  await demoApiCheck;
}

export interface ApiRequestOptions extends RequestInit {
  accessToken?: string;
  onUnauthorized?: () => void;
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  await ensureDemoApi();
  const { accessToken, onUnauthorized, ...requestOptions } = options;
  const headers = new Headers(requestOptions.headers);
  headers.set("Content-Type", "application/json");
  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...requestOptions,
    headers
  });

  if (response.status === 401 && accessToken) {
    onUnauthorized?.();
  }

  const body = (await response.json()) as ApiResponse<T>;

  if (!response.ok || !body.success) {
    if (!body.success) {
      throw new ApiClientError(body.error.code, body.error.message);
    }
    throw new ApiClientError("INTERNAL_ERROR", "The request could not be completed.");
  }

  return body.data;
}

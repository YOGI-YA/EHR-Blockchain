import type { IntegrityStatus } from "@/types/ehr";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:5000/api";

let inMemoryCsrfToken: string | null = null;

export function setCsrfToken(token: string | null): void {
  inMemoryCsrfToken = token;
}

function readCsrfCookie(): string | null {
  if (typeof document === "undefined") return null;
  const prefix = "ehr_csrf=";
  const parts = document.cookie.split(";").map((c) => c.trim());
  const match = parts.find((c) => c.startsWith(prefix));
  return match ? decodeURIComponent(match.slice(prefix.length)) : null;
}

function getCsrfToken(): string | null {
  return inMemoryCsrfToken ?? readCsrfCookie();
}

export class ApiClientError extends Error {
  status: number;
  errorCode: string;
  details?: Array<{ field?: string; message: string }>;

  constructor(
    status: number,
    message: string,
    errorCode = "API_ERROR",
    details?: Array<{ field?: string; message: string }>,
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.errorCode = errorCode;
    this.details = details;
  }
}

interface ApiEnvelope<T> {
  success: boolean;
  statusCode: number;
  message: string;
  data: T;
  errorCode?: string;
  details?: Array<{ field?: string; message: string }>;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const method = (options.method ?? "GET").toUpperCase();
  const headers = new Headers(options.headers);

  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }

  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    const csrf = getCsrfToken();
    if (csrf) {
      headers.set("x-csrf-token", csrf);
    }
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
    credentials: "include",
  });

  const payload = (await response.json().catch(() => null)) as ApiEnvelope<T> | null;

  if (!response.ok || !payload?.success) {
    throw new ApiClientError(
      response.status,
      payload?.message ?? `Request failed (${response.status})`,
      payload?.errorCode ?? "API_ERROR",
      payload?.details,
    );
  }

  return payload.data;
}

export function apiGet<T>(path: string): Promise<T> {
  return request<T>(path, { method: "GET" });
}

export function apiPost<T>(path: string, body?: unknown): Promise<T> {
  return request<T>(path, {
    method: "POST",
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export function apiPatch<T>(path: string, body?: unknown): Promise<T> {
  return request<T>(path, {
    method: "PATCH",
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export function apiDelete<T>(path: string): Promise<T> {
  return request<T>(path, { method: "DELETE" });
}

export function apiUpload<T>(path: string, formData: FormData): Promise<T> {
  return request<T>(path, {
    method: "POST",
    body: formData,
  });
}

export async function apiDownloadRecord(
  recordId: string,
  fallbackFileName: string,
): Promise<{ integrityStatus: IntegrityStatus | null; sha256: string | null }> {
  const response = await fetch(`${API_BASE_URL}/records/${recordId}/download`, {
    method: "GET",
    credentials: "include",
  });

  if (!response.ok) {
    const errPayload = (await response.json().catch(() => null)) as ApiEnvelope<null> | null;
    throw new ApiClientError(
      response.status,
      errPayload?.message ?? "Failed to download medical record",
      errPayload?.errorCode ?? "DOWNLOAD_FAILED",
    );
  }

  const blob = await response.blob();
  const integrityStatus = response.headers.get(
    "X-Integrity-Status",
  ) as IntegrityStatus | null;
  const sha256 = response.headers.get("X-Content-SHA256");

  const disposition = response.headers.get("Content-Disposition") ?? "";
  const match = disposition.match(/filename="([^"]+)"/);
  const fileName = match?.[1] ?? fallbackFileName;

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);

  return { integrityStatus, sha256 };
}

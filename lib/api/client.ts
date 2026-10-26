import { Platform } from "react-native";
import { newIdempotencyKey } from "@/lib/auth/uuid";

export type ProblemError = {
  status: number;
  code: string;
  userMessage: string;
  traceId?: string;
  lockedUntil?: string;
  raw: Record<string, unknown>;
};

export class ApiError extends Error {
  readonly problem: ProblemError;

  constructor(problem: ProblemError) {
    super(problem.userMessage);
    this.name = "ApiError";
    this.problem = problem;
  }
}

type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  /** Send Idempotency-Key. Pass the same key on network retries of the same user action. */
  idempotencyKey?: string | true;
  accessToken?: string | null;
  signal?: AbortSignal;
  /** Extra headers (e.g. If-Match for order version). */
  headers?: Record<string, string>;
  /** Default 1 (`/v1/...`). Use 2 for `/v2/pings`. */
  apiVersion?: 1 | 2;
};

type UploadOptions = {
  fileUri: string;
  mimeType: string;
  fileName?: string;
  idempotencyKey?: string | true;
  accessToken?: string | null;
  signal?: AbortSignal;
};

type AuthHooks = {
  getAccessToken: () => Promise<string | null>;
  /** Refresh session and return a fresh access token, or null. */
  refreshAccessToken: () => Promise<string | null>;
};

let authHooks: AuthHooks | null = null;

/** Wire AuthContext token helpers so authed* methods can refresh on 401. */
export function configureApiAuth(hooks: AuthHooks) {
  authHooks = hooks;
}

export function apiBaseUrl(): string {
  // CORS proxy is browser-only. `window` exists in React Native too — never
  // send Expo Go / iOS / Android to 127.0.0.1:8787.
  if (__DEV__ && Platform.OS === "web") {
    return "http://127.0.0.1:8787/v1";
  }
  const base = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
  if (!base) {
    throw new ApiError({
      status: 0,
      code: "config_missing",
      userMessage:
        "URL API manquante. Définis EXPO_PUBLIC_API_BASE_URL dans ton fichier .env.",
      raw: {},
    });
  }
  return base.replace(/\/$/, "");
}

function versionedBase(apiVersion: 1 | 2 = 1): string {
  const base = apiBaseUrl();
  if (apiVersion === 1) return base;
  if (/\/v1$/i.test(base)) return base.replace(/\/v1$/i, "/v2");
  return `${base}/v2`;
}

function parseProblem(
  status: number,
  data: Record<string, unknown> | null
): ProblemError {
  if (status === 401) {
    const apiMessage =
      (typeof data?.user_message === "string" && data.user_message) ||
      (typeof data?.message === "string" && data.message) ||
      null;
    return {
      status: 401,
      code: (typeof data?.code === "string" && data.code) || "unauthorized",
      userMessage: apiMessage || "Session expirée. Reconnecte-toi.",
      traceId: typeof data?.trace_id === "string" ? data.trace_id : undefined,
      raw: data ?? {},
    };
  }

  const code =
    (typeof data?.code === "string" && data.code) || "internal_error";
  const userMessage =
    (typeof data?.user_message === "string" && data.user_message) ||
    (typeof data?.message === "string" && data.message) ||
    "Une erreur est survenue. Réessaie plus tard.";

  const lockedUntil =
    (typeof data?.locked_until === "string" && data.locked_until) ||
    (typeof data?.retry_after === "string" && data.retry_after) ||
    undefined;

  return {
    status,
    code,
    userMessage,
    traceId: typeof data?.trace_id === "string" ? data.trace_id : undefined,
    lockedUntil,
    raw: data ?? {},
  };
}

/** Seconds remaining until an ISO timestamp (min 0). */
export function secondsUntil(
  isoOrDate: string | Date | undefined | null
): number {
  if (!isoOrDate) return 0;
  const t =
    typeof isoOrDate === "string" ? Date.parse(isoOrDate) : isoOrDate.getTime();
  if (Number.isNaN(t)) return 0;
  return Math.max(0, Math.ceil((t - Date.now()) / 1000));
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const {
    method = "GET",
    body,
    idempotencyKey,
    accessToken,
    signal,
    apiVersion = 1,
    headers: extraHeaders,
  } = options;

  const headers: Record<string, string> = {
    Accept: "application/json",
    ...extraHeaders,
  };

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  if (idempotencyKey) {
    headers["Idempotency-Key"] =
      idempotencyKey === true ? newIdempotencyKey() : idempotencyKey;
  }

  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const url = `${versionedBase(apiVersion)}${path.startsWith("/") ? path : `/${path}`}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (err) {
    throw new ApiError({
      status: 0,
      code: "network_error",
      userMessage:
        Platform.OS === "web"
          ? "L’API est bloquée par le navigateur (CORS). Relance avec npm run web pour passer par le proxy local."
          : "Connexion impossible. Vérifie ton réseau et réessaie.",
      raw: { error: String(err) },
    });
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  let data: Record<string, unknown> | null = null;
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      // text/plain 401 bodies must not be treated as JSON
      data = null;
    }
  }

  if (!response.ok) {
    const problem = parseProblem(response.status, data);
    if (problem.traceId) {
      console.warn(
        `[api] ${method} ${path} → ${problem.code} trace=${problem.traceId}`
      );
    }
    throw new ApiError(problem);
  }

  return data as T;
}

async function withAuthRetry<T>(
  exec: (accessToken: string | null) => Promise<T>
): Promise<T> {
  if (!authHooks) {
    throw new ApiError({
      status: 0,
      code: "auth_not_configured",
      userMessage: "Session non initialisée. Relance l’app.",
      raw: {},
    });
  }

  const token = await authHooks.getAccessToken();
  try {
    return await exec(token);
  } catch (err) {
    if (!(err instanceof ApiError) || err.problem.status !== 401) {
      throw err;
    }
    const refreshed = await authHooks.refreshAccessToken();
    if (!refreshed) throw err;
    return exec(refreshed);
  }
}

/** Authenticated JSON request with one refresh+retry on 401. */
export async function authedRequest<T>(
  path: string,
  options: Omit<RequestOptions, "accessToken"> = {}
): Promise<T> {
  return withAuthRetry((accessToken) =>
    apiRequest<T>(path, { ...options, accessToken })
  );
}

export async function apiUpload<T>(
  path: string,
  options: UploadOptions
): Promise<T> {
  const {
    fileUri,
    mimeType,
    fileName,
    idempotencyKey,
    accessToken,
    signal,
  } = options;

  const headers: Record<string, string> = {
    Accept: "application/json",
  };

  if (idempotencyKey) {
    headers["Idempotency-Key"] =
      idempotencyKey === true ? newIdempotencyKey() : idempotencyKey;
  }

  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const name =
    fileName ||
    fileUri.split("/").pop() ||
    (mimeType.includes("pdf") ? "document.pdf" : "upload.jpg");

  const form = new FormData();
  if (
    Platform.OS === "web" ||
    fileUri.startsWith("blob:") ||
    fileUri.startsWith("data:")
  ) {
    const blobRes = await fetch(fileUri);
    const blob = await blobRes.blob();
    form.append(
      "file",
      new File([blob], name, { type: mimeType || blob.type || "image/jpeg" })
    );
  } else {
    form.append(
      "file",
      {
        uri: fileUri,
        name,
        type: mimeType,
      } as unknown as Blob
    );
  }

  const url = `${apiBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers,
      body: form,
      signal,
    });
  } catch (err) {
    throw new ApiError({
      status: 0,
      code: "network_error",
      userMessage: "Connexion impossible. Vérifie ton réseau et réessaie.",
      raw: { error: String(err) },
    });
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  let data: Record<string, unknown> | null = null;
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    throw new ApiError(parseProblem(response.status, data));
  }

  return data as T;
}

/** Authenticated multipart upload (field `file` only) with 401 retry. */
export async function authedUpload<T>(
  path: string,
  options: Omit<UploadOptions, "accessToken">
): Promise<T> {
  return withAuthRetry((accessToken) =>
    apiUpload<T>(path, { ...options, accessToken })
  );
}

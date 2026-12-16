import { Platform } from "react-native";
import { newIdempotencyKey } from "@/lib/auth/uuid";
import { logDev } from "@/lib/logDev";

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
  /** Whole-request budget, response body included. Default 20 s. */
  timeoutMs?: number;
};

type UploadOptions = {
  fileUri: string;
  mimeType: string;
  fileName?: string;
  idempotencyKey?: string | true;
  accessToken?: string | null;
  signal?: AbortSignal;
  /** Whole-upload budget, response body included. Default 60 s. */
  timeoutMs?: number;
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
        "URL API manquante. Définissez EXPO_PUBLIC_API_BASE_URL dans votre fichier .env.",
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
      userMessage: apiMessage || "Session expirée. Reconnectez-vous.",
      traceId: typeof data?.trace_id === "string" ? data.trace_id : undefined,
      raw: data ?? {},
    };
  }

  const code =
    (typeof data?.code === "string" && data.code) || "internal_error";
  const userMessage =
    (typeof data?.user_message === "string" && data.user_message) ||
    (typeof data?.message === "string" && data.message) ||
    "Une erreur est survenue. Réessayez plus tard.";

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

const DEFAULT_TIMEOUT_MS = 20_000;
export const UPLOAD_TIMEOUT_MS = 60_000;
const RETRY_DELAY_MS = 600;
const TRANSIENT_STATUSES = new Set([502, 503, 504]);

type RawResponse = { response: Response; text: string };

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function isTransientFailure(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    (err.problem.code === "network_error" || err.problem.code === "timeout")
  );
}

/**
 * One HTTP exchange bounded by `timeoutMs`, covering the body read as well:
 * a connection that stalls mid-response must not leave a spinner forever.
 * The caller's own signal still cancels it.
 */
async function sendOnce(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  callerSignal?: AbortSignal
): Promise<RawResponse> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onCallerAbort = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) controller.abort();
    else callerSignal.addEventListener("abort", onCallerAbort);
  }
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const text = response.status === 204 ? "" : await response.text();
    return { response, text };
  } catch (err) {
    if (timedOut) {
      throw new ApiError({
        status: 0,
        code: "timeout",
        userMessage: "Le serveur met trop de temps à répondre. Réessayez.",
        raw: { error: "timeout", timeout_ms: timeoutMs },
      });
    }
    throw new ApiError({
      status: 0,
      code: "network_error",
      userMessage:
        Platform.OS === "web"
          ? "L’API est bloquée par le navigateur (CORS). Relancez avec npm run web pour passer par le proxy local."
          : "Connexion impossible. Vérifiez votre réseau et réessayez.",
      raw: { error: String(err) },
    });
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener("abort", onCallerAbort);
  }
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
    timeoutMs = DEFAULT_TIMEOUT_MS,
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
  const init: RequestInit = {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  };

  // Only reads are replayed automatically. A write that may have reached the
  // server is retried by the user with the same Idempotency-Key, never here.
  const mayRetry = method === "GET";
  let raw: RawResponse | undefined;
  for (let attempt = 0; ; attempt++) {
    const canRetry = mayRetry && attempt === 0 && !signal?.aborted;
    try {
      raw = await sendOnce(url, init, timeoutMs, signal);
    } catch (err) {
      if (canRetry && isTransientFailure(err)) {
        await pause(RETRY_DELAY_MS);
        continue;
      }
      throw err;
    }
    if (canRetry && TRANSIENT_STATUSES.has(raw.response.status)) {
      await pause(RETRY_DELAY_MS);
      continue;
    }
    break;
  }

  const { response, text } = raw;
  if (response.status === 204) {
    return undefined as T;
  }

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
    // The backend contract asks for X-Request-ID when reporting an anomaly.
    if (!problem.traceId) {
      const rid = response.headers.get("X-Request-ID");
      if (rid) problem.traceId = rid;
    }
    if (problem.traceId) {
      logDev("api", `${method} ${path} → ${problem.code} trace=${problem.traceId}`);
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
      userMessage: "Session non initialisée. Relancez l’app.",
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
    timeoutMs = UPLOAD_TIMEOUT_MS,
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

  // Same bounded exchange as JSON requests: a stalled upload must end in a
  // typed timeout instead of an eternal spinner.
  const { response, text } = await sendOnce(
    url,
    { method: "POST", headers, body: form },
    timeoutMs,
    signal
  );

  if (response.status === 204) {
    return undefined as T;
  }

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

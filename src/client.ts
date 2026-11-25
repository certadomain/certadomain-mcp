// HTTP access to the certadomain.com public API (v1): headers, timeouts and error mapping.
// The API's own rate-limit values are never hard-coded here; they are read from response headers.

export const DEFAULT_BASE_URL = "https://certadomain.com/api/v1";
export const PRICING_URL = "https://certadomain.com/en/pricing.html";

// The paid plans' key header is not final yet. Keep its name and format in this one place.
export const API_KEY_HEADER = "Authorization";
export const apiKeyHeaderValue = (key: string): string => `Bearer ${key}`;

// The API's Lambda stops at 30 s, so waiting much longer only delays the error.
export const DEFAULT_TIMEOUT_MS = 35_000;

export interface RateInfo {
  limit?: number;
  remaining?: number;
  reset?: number;
}

export type ApiErrorKind =
  | "rate_limited" // 429 on an analysis call
  | "report_limit" // 429 on report creation
  | "not_found" // 404 (the CDN replaces the body with HTML, so it is never read)
  | "problem" // any other 4xx with a problem+json body
  | "timeout"
  | "unavailable"; // network error or 5xx

export class ApiError extends Error {
  constructor(
    readonly kind: ApiErrorKind,
    message: string,
    readonly status?: number,
    readonly code?: string,
    readonly detail?: string,
    readonly retryAfterSeconds?: number,
    readonly see?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface ApiResponse<T = unknown> {
  status: number;
  data: T;
  rate: RateInfo;
}

export interface ClientOptions {
  baseUrl?: string;
  apiKey?: string;
  version: string;
  fetch?: typeof fetch;
}

export interface RequestOptions {
  query?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
}

/** Reads CERTADOMAIN_BASE_URL; anything but https (or http on a loopback host) is refused so a key cannot leak. */
export function resolveBaseUrl(raw: string | undefined): string {
  const value = (raw ?? "").trim();
  if (!value) return DEFAULT_BASE_URL;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`CERTADOMAIN_BASE_URL is not a valid URL: ${value}`);
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) {
    throw new Error("CERTADOMAIN_BASE_URL must use https:// (http:// is allowed only for localhost)");
  }
  return url.toString().replace(/\/+$/, "");
}

function intHeader(headers: Headers, name: string): number | undefined {
  const v = headers.get(name);
  if (v === null) return undefined;
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

function rateInfo(headers: Headers): RateInfo {
  return {
    limit: intHeader(headers, "RateLimit-Limit"),
    remaining: intHeader(headers, "RateLimit-Remaining"),
    reset: intHeader(headers, "RateLimit-Reset"),
  };
}

interface Problem {
  error?: string;
  detail?: string;
  title?: string;
  see?: string;
}

async function readProblem(res: Response): Promise<Problem> {
  const type = res.headers.get("content-type") ?? "";
  if (!type.includes("json")) return {};
  try {
    const body = (await res.json()) as unknown;
    return body && typeof body === "object" ? (body as Problem) : {};
  } catch {
    return {};
  }
}

export class CertadomainClient {
  readonly baseUrl: string;
  readonly hasApiKey: boolean;
  private readonly apiKey?: string;
  private readonly userAgent: string;
  private readonly fetchImpl: typeof fetch;

  constructor(opts: ClientOptions) {
    this.baseUrl = (opts.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.apiKey = opts.apiKey?.trim() || undefined;
    this.hasApiKey = this.apiKey !== undefined;
    this.userAgent = `certadomain-mcp/${opts.version}`;
    this.fetchImpl = opts.fetch ?? fetch;
  }

  headers(withBody: boolean): Record<string, string> {
    const h: Record<string, string> = {
      Accept: "application/json, application/problem+json",
      "User-Agent": this.userAgent,
    };
    if (withBody) h["Content-Type"] = "application/json";
    if (this.apiKey) h[API_KEY_HEADER] = apiKeyHeaderValue(this.apiKey);
    return h;
  }

  async request<T = unknown>(method: "GET" | "POST", path: string, opts: RequestOptions = {}): Promise<ApiResponse<T>> {
    const url = new URL(this.baseUrl + path);
    for (const [k, v] of Object.entries(opts.query ?? {})) url.searchParams.set(k, v);
    const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;

    let res: Response;
    try {
      res = await this.fetchImpl(url, {
        method,
        headers: this.headers(opts.body !== undefined),
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      const name = (e as { name?: string })?.name;
      if (name === "TimeoutError" || name === "AbortError") {
        throw new ApiError("timeout", `The request timed out after ${Math.round(timeoutMs / 1000)} seconds. Please try again later.`);
      }
      throw new ApiError("unavailable", "The service is temporarily unavailable. Please try again later.");
    }

    const rate = rateInfo(res.headers);

    if (res.ok) {
      try {
        return { status: res.status, data: (await res.json()) as T, rate };
      } catch {
        throw new ApiError("unavailable", "The service returned an unreadable response. Please try again later.", res.status);
      }
    }

    // Decide by status code alone: a 404 body is an HTML page from the CDN.
    if (res.status === 404) {
      throw new ApiError("not_found", "Not found.", 404);
    }
    if (res.status >= 500) {
      throw new ApiError("unavailable", "The service is temporarily unavailable. Please try again later.", res.status);
    }

    const problem = await readProblem(res);
    if (res.status === 429) {
      const wait = intHeader(res.headers, "Retry-After") ?? rate.reset;
      const kind: ApiErrorKind = problem.error === "report_limit" ? "report_limit" : "rate_limited";
      throw new ApiError(kind, "Rate limit reached.", 429, problem.error ?? "rate_limited", problem.detail, wait, problem.see);
    }

    const code = problem.error ?? `http_${res.status}`;
    const detail = problem.detail ?? problem.title;
    throw new ApiError("problem", detail ? `${code}: ${detail}` : code, res.status, code, detail);
  }
}

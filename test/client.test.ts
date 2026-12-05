import { describe, expect, it } from "vitest";
import { API_KEY_HEADER, ApiError, CertadomainClient, resolveBaseUrl } from "../src/client.js";
import { json, mockFetch } from "./helpers.js";

const ok = () => json(200, { domain: "example.com" }, { "RateLimit-Remaining": "59", "RateLimit-Limit": "60", "RateLimit-Reset": "300" });

describe("headers", () => {
  it("sends the User-Agent and no key header without a key", async () => {
    const m = mockFetch(ok);
    const c = new CertadomainClient({ version: "1.2.3", fetch: m.fetch });
    const res = await c.request("GET", "/overview", { query: { domain: "example.com" } });
    expect(res.rate).toEqual({ limit: 60, remaining: 59, reset: 300 });
    expect(m.calls[0]!.headers["User-Agent"]).toBe("certadomain-mcp/1.2.3");
    expect(m.calls[0]!.headers[API_KEY_HEADER]).toBeUndefined();
    expect(m.calls[0]!.url.toString()).toBe("https://certadomain.com/api/v1/overview?domain=example.com");
  });

  it("adds the key header when a key is set", async () => {
    const m = mockFetch(ok);
    const c = new CertadomainClient({ version: "1", apiKey: "secret", fetch: m.fetch });
    await c.request("GET", "/overview");
    expect(m.calls[0]!.headers[API_KEY_HEADER]).toBe("Bearer secret");
    expect(c.hasApiKey).toBe(true);
  });

  it("treats a blank key as no key", () => {
    expect(new CertadomainClient({ version: "1", apiKey: "  " }).hasApiKey).toBe(false);
  });
});

describe("errors", () => {
  const run = async (res: () => Response | Promise<Response>, timeoutMs?: number) => {
    const c = new CertadomainClient({ version: "1", fetch: mockFetch(res).fetch });
    try {
      await c.request("GET", "/overview", { timeoutMs });
    } catch (e) {
      return e as ApiError;
    }
    throw new Error("expected an error");
  };

  it("429 takes the wait from Retry-After", async () => {
    const e = await run(() => json(429, { error: "rate_limited", see: "https://certadomain.com/en/api-docs.html#ratelimit" }, { "Retry-After": "42", "RateLimit-Reset": "99" }));
    expect(e.kind).toBe("rate_limited");
    expect(e.retryAfterSeconds).toBe(42);
    expect(e.see).toBe("https://certadomain.com/en/api-docs.html#ratelimit");
  });

  it("429 falls back to RateLimit-Reset", async () => {
    const e = await run(() => json(429, { error: "rate_limited" }, { "RateLimit-Reset": "99" }));
    expect(e.retryAfterSeconds).toBe(99);
  });

  it("429 without any header has no wait", async () => {
    const e = await run(() => new Response("", { status: 429 }));
    expect(e.kind).toBe("rate_limited");
    expect(e.retryAfterSeconds).toBeUndefined();
  });

  it("429 report_limit is told apart", async () => {
    const e = await run(() => json(429, { error: "report_limit" }, { "Retry-After": "10" }));
    expect(e.kind).toBe("report_limit");
  });

  it("problem+json gives code and detail", async () => {
    const e = await run(() => json(400, { type: "urn:certadomain:problem:invalid_domain", title: "Bad Request", status: 400, error: "invalid_domain", detail: "Not a domain." }));
    expect(e.kind).toBe("problem");
    expect(e.code).toBe("invalid_domain");
    expect(e.message).toBe("invalid_domain: Not a domain.");
  });

  it("404 with an HTML body is decided by status only", async () => {
    const e = await run(() => new Response("<!doctype html><title>404</title>", { status: 404, headers: { "content-type": "text/html" } }));
    expect(e.kind).toBe("not_found");
  });

  it("5xx is reported as temporarily unavailable", async () => {
    const e = await run(() => new Response("<html>bad gateway</html>", { status: 502 }));
    expect(e.kind).toBe("unavailable");
  });

  it("network errors are reported as temporarily unavailable", async () => {
    const e = await run(() => Promise.reject(new TypeError("fetch failed")));
    expect(e.kind).toBe("unavailable");
  });

  it("times out", async () => {
    const e = await run(() => new Promise<Response>(() => {}), 50);
    expect(e.kind).toBe("timeout");
  });
});

describe("resolveBaseUrl", () => {
  it("defaults to production", () => {
    expect(resolveBaseUrl(undefined)).toBe("https://certadomain.com/api/v1");
  });
  it("accepts https and loopback http", () => {
    expect(resolveBaseUrl("https://staging.example.com/api/v1/")).toBe("https://staging.example.com/api/v1");
    expect(resolveBaseUrl("http://localhost:3000/api/v1")).toBe("http://localhost:3000/api/v1");
  });
  it("refuses plain http elsewhere", () => {
    expect(() => resolveBaseUrl("http://example.com/api/v1")).toThrow(/https/);
  });
});

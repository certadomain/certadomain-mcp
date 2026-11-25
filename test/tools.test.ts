import { describe, expect, it } from "vitest";
import { connect, fixture, json, text } from "./helpers.js";

const RATE = { "RateLimit-Limit": "60", "RateLimit-Remaining": "57", "RateLimit-Reset": "120" };
const CREATED = { id: "AbCdEf123456", tool: "overview", domain: "certadomain.com", created_at: 1, expires_at: 2, url: "https://certadomain.com/r/AbCdEf123456", url_en: "https://certadomain.com/en/r/AbCdEf123456" };

describe("tool list", () => {
  it("registers nine tools with cost and terms in every description", async () => {
    const { client } = await connect(() => json(200, {}));
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      "assess_phishing_risk",
      "check_dns_health",
      "check_domain_overview",
      "check_email_auth",
      "check_subdomain_takeover",
      "check_tls_certificate",
      "find_lookalike_domains",
      "find_subdomains",
      "get_report",
    ]);
    for (const t of tools) {
      expect(t.description).toMatch(/Costs \d+ point/);
      if (t.name !== "get_report") expect(t.description).toContain("terms.html");
    }
    const heavy = tools.filter((t) => /Costs 5 points/.test(t.description ?? "")).map((t) => t.name);
    expect(heavy.sort()).toEqual(["check_subdomain_takeover", "find_lookalike_domains"]);
  });
});

describe("check_domain_overview", () => {
  it("summarizes, returns structuredContent and the remaining points", async () => {
    const { call, calls } = await connect(() => json(200, fixture("overview"), RATE));
    const r = await call("check_domain_overview", { domain: "https://CertaDomain.com/" });
    expect(r.isError).toBeFalsy();
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url.searchParams.get("domain")).toBe("certadomain.com");
    const t = text(r);
    expect(t).toContain("Score: 96/100 (grade A)");
    expect(t).toMatch(/Findings: critical \d+ \/ warning \d+ \/ info \d+ \/ ok \d+/);
    expect(t).toContain("DMARC_NO_RUA");
    expect(t).toContain("57 points left");
    expect(t).not.toContain("Share link");
    expect(r.structuredContent).toMatchObject({ domain: "certadomain.com", score: 96 });
    expect(text(r, 1)).toMatch(/^Raw JSON/);
  });

  it("with share creates a report and prints the URL from the API", async () => {
    const { call, calls } = await connect((c) => (c.method === "POST" ? json(201, CREATED, { ...RATE, "RateLimit-Remaining": "56" }) : json(200, fixture("overview"), RATE)));
    const r = await call("check_domain_overview", { domain: "certadomain.com", share: true });
    expect(calls[1]!.url.pathname).toBe("/api/v1/reports");
    expect(calls[1]!.body).toEqual({ tool: "overview", domain: "certadomain.com" });
    expect(text(r)).toContain("Share link (valid 30 days): https://certadomain.com/en/r/AbCdEf123456");
    expect(text(r)).toContain("56 points left");
  });

  it("uses the Japanese page when CERTADOMAIN_LANG=ja", async () => {
    const { call } = await connect((c) => (c.method === "POST" ? json(201, CREATED) : json(200, fixture("overview"))), { CERTADOMAIN_LANG: "ja" });
    const r = await call("check_domain_overview", { domain: "certadomain.com", share: true });
    expect(text(r)).toContain("https://certadomain.com/r/AbCdEf123456");
  });

  it("never builds a URL itself when the API returns none", async () => {
    const { call } = await connect((c) => (c.method === "POST" ? json(201, { id: "AbCdEf123456" }) : json(200, fixture("overview"))));
    const r = await call("check_domain_overview", { domain: "certadomain.com", share: true });
    expect(text(r)).toContain("did not return its URL");
    expect(text(r)).not.toContain("/r/AbCdEf123456");
  });

  it("keeps the diagnosis when report creation fails", async () => {
    const { call } = await connect((c) => (c.method === "POST" ? json(429, { error: "report_limit" }, { "Retry-After": "30" }) : json(200, fixture("overview"))));
    const r = await call("check_domain_overview", { domain: "certadomain.com", share: true });
    expect(r.isError).toBeFalsy();
    expect(text(r)).toContain("Score: 96/100");
    expect(text(r)).toContain("Share link not created: The share-report limit has been reached. You can retry in about 30 seconds.");
  });

  it("rejects an invalid domain without calling the API", async () => {
    const { call, calls } = await connect(() => json(200, {}));
    const r = await call("check_domain_overview", { domain: "not a domain" });
    expect(r.isError).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it("ignores unknown fields", async () => {
    const { call } = await connect(() => json(200, { ...(fixture("overview") as object), brand_new_field: { x: 1 } }));
    const r = await call("check_domain_overview", { domain: "certadomain.com" });
    expect(r.isError).toBeFalsy();
  });
});

describe("rate limit messages", () => {
  const limited = () => json(429, { error: "rate_limited", see: "https://certadomain.com/pricing.html" }, { "Retry-After": "42" });

  it("mentions the paid plans without a key", async () => {
    const { call, calls } = await connect(limited);
    const r = await call("check_dns_health", { domain: "example.com" });
    expect(r.isError).toBe(true);
    expect(text(r)).toBe(
      "The free-tier limit (per 5 minutes) has been reached. You can retry in about 42 seconds. For higher limits, see the paid plans at https://certadomain.com/pricing.html.",
    );
    expect(calls).toHaveLength(1); // no automatic retry
  });

  it("only gives the wait with a key", async () => {
    const { call } = await connect(limited, { CERTADOMAIN_API_KEY: "k" });
    const r = await call("check_dns_health", { domain: "example.com" });
    expect(text(r)).toBe("The rate limit has been reached. You can retry in about 42 seconds.");
  });
});

describe("lists", () => {
  it("find_subdomains shows M of N", async () => {
    const subs = Array.from({ length: 80 }, (_, i) => `h${i}.example.com`);
    const { call } = await connect(() => json(200, { domain: "example.com", subdomains: subs, count: 80, sources: ["crt.sh"] }));
    const t = text(await call("find_subdomains", { domain: "example.com" }));
    expect(t).toContain("Showing 50 of 80 names.");
    const t2 = text(await call("find_subdomains", { domain: "example.com", limit: 5 }));
    expect(t2).toContain("Showing 5 of 80 names.");
  });

  it("find_lookalike_domains lists items", async () => {
    const { call } = await connect(() => json(200, fixture("lookalike")));
    const t = text(await call("find_lookalike_domains", { domain: "certadomain.com" }));
    expect(t).toContain("certdomain.com — risk medium");
  });
});

describe("get_report", () => {
  const stored = { tool: "overview", domain: "certadomain.com", created_at: 1795600000, expires_at: 1798192000, result: fixture("overview") };

  it("accepts a share URL", async () => {
    const { call, calls } = await connect(() => json(200, stored));
    const r = await call("get_report", { id: "https://certadomain.com/en/r/AbCdEf123456" });
    expect(calls[0]!.url.pathname).toBe("/api/v1/reports/AbCdEf123456");
    expect(text(r)).toContain("Score: 96/100");
  });

  it("404 (HTML body) is not found", async () => {
    const { call } = await connect(() => new Response("<html>", { status: 404, headers: { "content-type": "text/html" } }));
    const r = await call("get_report", { id: "AbCdEf123456" });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/not found/i);
  });

  it("410 is expired", async () => {
    const { call } = await connect(() => json(410, { error: "report_expired" }));
    const r = await call("get_report", { id: "AbCdEf123456" });
    expect(text(r)).toMatch(/expired/);
  });
});

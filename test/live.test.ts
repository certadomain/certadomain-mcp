// Calls the real API. Runs only with CERTADOMAIN_LIVE=1 and only against the operator's own domain.
// One run uses about 17 points (each 5-point tool once), well under the 60-point window.
import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { createServer } from "../src/server.js";

const LIVE = process.env.CERTADOMAIN_LIVE === "1";
const DOMAIN = "certadomain.com";

describe.runIf(LIVE)("live API", () => {
  const ready = (async () => {
    const server = createServer();
    const client = new Client({ name: "live-test", version: "0.0.0" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    return client;
  })();
  const call = async (name: string, args: Record<string, unknown>) =>
    (await (await ready).callTool({ name, arguments: args })) as CallToolResult;
  const textOf = (r: CallToolResult) => (r.content[0]?.type === "text" ? r.content[0].text : "");

  let reportUrl: string | undefined;

  it.each([
    ["check_dns_health", "DNS health"],
    ["check_email_auth", "Email authentication"],
    ["assess_phishing_risk", "Phishing risk"],
    ["find_subdomains", "Subdomains"],
    ["check_subdomain_takeover", "Subdomain takeover"],
    ["find_lookalike_domains", "Lookalike"],
    ["check_tls_certificate", "SSL/TLS"],
  ])("%s", { timeout: 60_000 }, async (name, heading) => {
    const r = await call(name, { domain: DOMAIN });
    expect(r.isError, textOf(r)).toBeFalsy();
    expect(textOf(r)).toContain(heading);
  });

  it("check_domain_overview with share", { timeout: 60_000 }, async () => {
    const r = await call("check_domain_overview", { domain: DOMAIN, share: true });
    expect(r.isError, textOf(r)).toBeFalsy();
    const m = /Share link \(valid 30 days\): (\S+)/.exec(textOf(r));
    expect(m, textOf(r)).not.toBeNull();
    reportUrl = m![1];
  });

  it("get_report", { timeout: 60_000 }, async () => {
    expect(reportUrl).toBeDefined();
    const r = await call("get_report", { id: reportUrl! });
    expect(r.isError, textOf(r)).toBeFalsy();
    expect(textOf(r)).toContain("Domain overview");
  });
});

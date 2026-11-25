import { createRequire } from "node:module";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { CertadomainClient, resolveBaseUrl } from "./client.js";
import type { Context } from "./tools/common.js";
import * as overview from "./tools/overview.js";
import * as dnshealth from "./tools/dnshealth.js";
import * as emailAuth from "./tools/email_auth.js";
import * as phishing from "./tools/phishing.js";
import * as subdomains from "./tools/subdomains.js";
import * as takeover from "./tools/takeover.js";
import * as lookalike from "./tools/lookalike.js";
import * as tls from "./tools/tls.js";
import * as report from "./tools/report.js";

export const VERSION: string = (createRequire(import.meta.url)("../package.json") as { version: string }).version;

const TOOLS = [overview, dnshealth, emailAuth, phishing, subdomains, takeover, lookalike, tls, report];

export interface ServerOptions {
  env?: Record<string, string | undefined>;
  fetch?: typeof fetch;
}

export function createServer(opts: ServerOptions = {}): McpServer {
  const env = opts.env ?? process.env;
  const client = new CertadomainClient({
    baseUrl: resolveBaseUrl(env.CERTADOMAIN_BASE_URL),
    apiKey: env.CERTADOMAIN_API_KEY,
    version: VERSION,
    fetch: opts.fetch,
  });
  const ctx: Context = { client, shareLang: env.CERTADOMAIN_LANG?.trim().toLowerCase() === "ja" ? "ja" : "en" };

  const server = new McpServer(
    { name: "certadomain", title: "certadomain", version: VERSION },
    {
      instructions:
        "Domain security checks from certadomain.com (email authentication, DNS, phishing risk, subdomains, lookalikes, TLS). " +
        "Start with check_domain_overview. Calls share a rate limit of points per IP; avoid repeating heavy tools (takeover, lookalike). " +
        "Only check domains the user owns or is authorized to assess.",
    },
  );
  for (const t of TOOLS) t.register(server, ctx);
  return server;
}

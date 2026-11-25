import { formatByTool } from "../format.js";
import { costText, domainArg, runDiagnostic, TERMS_SENTENCE, type Register } from "./common.js";

export const register: Register = (server, ctx) => {
  server.registerTool(
    "check_tls_certificate",
    {
      title: "SSL/TLS certificate",
      description: [
        "Checks a domain's HTTPS certificates (expiry, name match, chain, key, signature), TLS 1.3 and legacy TLS 1.0/1.1 support, HSTS and the MTA-STS policy on the domain, www and mta-sts hosts. Makes ordinary HTTPS handshakes to port 443 only.",
        costText(2) + " " + TERMS_SENTENCE,
      ].join(" "),
      inputSchema: {
        domain: domainArg,
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    (args) =>
      runDiagnostic(ctx, { path: "/tls", format: (d) => formatByTool("tls", d, 0) }, args),
  );
};

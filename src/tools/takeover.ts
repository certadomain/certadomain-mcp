import { formatByTool } from "../format.js";
import { costText, domainArg, runDiagnostic, shareArg, TERMS_SENTENCE, limitArg, type Register } from "./common.js";

export const register: Register = (server, ctx) => {
  server.registerTool(
    "check_subdomain_takeover",
    {
      title: "Subdomain takeover scan",
      description: [
        "Detects dangling CNAMEs that could allow a subdomain takeover, scanning up to 100 subdomains from Certificate Transparency with DNS lookups only. Can take 10+ seconds.",
        costText(5) + " " + TERMS_SENTENCE,
      ].join(" "),
      inputSchema: {
        domain: domainArg,
        share: shareArg(false),
        limit: limitArg(20, 100, "findings"),
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    (args) =>
      runDiagnostic(ctx, { path: "/takeover", reportTool: "takeover", format: (d) => formatByTool("takeover", d, args.limit) }, args),
  );
};

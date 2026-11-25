import { formatByTool } from "../format.js";
import { costText, domainArg, runDiagnostic, shareArg, TERMS_SENTENCE, limitArg, type Register } from "./common.js";

export const register: Register = (server, ctx) => {
  server.registerTool(
    "find_subdomains",
    {
      title: "Subdomains (Certificate Transparency)",
      description: [
        "Lists a domain's subdomains found in Certificate Transparency logs (crt.sh, certspotter). Only names that ever had a TLS certificate appear, and some may be stale. Lists the first 50 by default and always gives the total.",
        costText(1) + " " + TERMS_SENTENCE,
      ].join(" "),
      inputSchema: {
        domain: domainArg,
        share: shareArg(false),
        limit: limitArg(50, 1000, "subdomains"),
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    (args) =>
      runDiagnostic(ctx, { path: "/subdomains", reportTool: "subdomains", format: (d) => formatByTool("subdomains", d, args.limit) }, args),
  );
};

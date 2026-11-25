import { formatByTool } from "../format.js";
import { costText, domainArg, runDiagnostic, shareArg, TERMS_SENTENCE, type Register } from "./common.js";

export const register: Register = (server, ctx) => {
  server.registerTool(
    "check_domain_overview",
    {
      title: "Domain security overview",
      description: [
        "Gives a domain's overall security score (0-100) and grade (A-E) with its most important fixes, combining email authentication (SPF/DKIM/DMARC), DNS health and registration data. Use this tool first; use the other tools to dig into one area.",
        costText(1) + " " + TERMS_SENTENCE,
      ].join(" "),
      inputSchema: {
        domain: domainArg,
        share: shareArg(false),
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    (args) =>
      runDiagnostic(ctx, { path: "/overview", reportTool: "overview", format: (d) => formatByTool("overview", d, 0) }, args),
  );
};

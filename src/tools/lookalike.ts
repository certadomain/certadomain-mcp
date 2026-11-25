import { formatByTool } from "../format.js";
import { costText, domainArg, runDiagnostic, shareArg, TERMS_SENTENCE, limitArg, type Register } from "./common.js";

export const register: Register = (server, ctx) => {
  server.registerTool(
    "find_lookalike_domains",
    {
      title: "Lookalike domains",
      description: [
        "Finds registered typosquatting and homograph lookalikes of a domain (up to 220 candidates checked), ranked by abuse risk. Lists the top 20 by default and always gives the total.",
        costText(5) + " " + TERMS_SENTENCE,
      ].join(" "),
      inputSchema: {
        domain: domainArg,
        share: shareArg(false),
        limit: limitArg(20, 220, "lookalike domains"),
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    (args) =>
      runDiagnostic(ctx, { path: "/lookalike", reportTool: "lookalike", format: (d) => formatByTool("lookalike", d, args.limit) }, args),
  );
};

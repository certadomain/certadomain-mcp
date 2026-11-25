import { formatByTool } from "../format.js";
import { costText, domainArg, runDiagnostic, shareArg, TERMS_SENTENCE, type Register } from "./common.js";

export const register: Register = (server, ctx) => {
  server.registerTool(
    "assess_phishing_risk",
    {
      title: "Phishing risk",
      description: [
        "Estimates how likely a domain is to be used for phishing, from its name patterns, DNS setup and registration age (RDAP). It does not fetch web pages.",
        costText(1) + " " + TERMS_SENTENCE,
      ].join(" "),
      inputSchema: {
        domain: domainArg,
        share: shareArg(false),
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    (args) =>
      runDiagnostic(ctx, { path: "/phishing", reportTool: "phishing", format: (d) => formatByTool("phishing", d, 0) }, args),
  );
};

import { formatByTool } from "../format.js";
import { costText, domainArg, runDiagnostic, shareArg, TERMS_SENTENCE, type Register } from "./common.js";

export const register: Register = (server, ctx) => {
  server.registerTool(
    "check_dns_health",
    {
      title: "DNS health",
      description: [
        "Shows how healthy a domain's DNS setup is: name server count and network diversity, SOA/delegation consistency, DNSSEC, CAA and MX, with a score and grade.",
        costText(1) + " " + TERMS_SENTENCE,
      ].join(" "),
      inputSchema: {
        domain: domainArg,
        share: shareArg(false),
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    (args) =>
      runDiagnostic(ctx, { path: "/dnshealth", reportTool: "dnshealth", format: (d) => formatByTool("dnshealth", d, 0) }, args),
  );
};

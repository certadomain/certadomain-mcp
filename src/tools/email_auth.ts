import { formatByTool } from "../format.js";
import { costText, domainArg, runDiagnostic, shareArg, TERMS_SENTENCE, type Register } from "./common.js";

export const register: Register = (server, ctx) => {
  server.registerTool(
    "check_email_auth",
    {
      title: "Email authentication (SPF/DKIM/DMARC)",
      description: [
        "Shows whether a domain is protected against email spoofing: its DMARC policy, SPF record and DNS-lookup count, DKIM keys found under common selectors, and MX records, with concrete issues to fix.",
        costText(1) + " " + TERMS_SENTENCE,
      ].join(" "),
      inputSchema: {
        domain: domainArg,
        share: shareArg(false),
      },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    (args) =>
      runDiagnostic(ctx, { path: "/dmarc", reportTool: "dmarc", format: (d) => formatByTool("dmarc", d, 0) }, args),
  );
};

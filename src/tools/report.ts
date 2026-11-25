import { z } from "zod";
import { ApiError } from "../client.js";
import { errorMessage } from "../errors.js";
import { formatByTool, rawJsonText } from "../format.js";
import { costText, errorResult, limitArg, type Register } from "./common.js";

const ID = /^[A-Za-z0-9_-]{10,16}$/;

/** Accepts a bare id or a share URL such as https://certadomain.com/en/r/<id>. */
export function reportIdOf(input: string): string | null {
  const s = input.trim();
  if (ID.test(s)) return s;
  const m = /\/r\/([A-Za-z0-9_-]{10,16})\/?(?:[?#].*)?$/.exec(s);
  return m ? m[1]! : null;
}

function dateOf(unix: unknown): string {
  return typeof unix === "number" ? new Date(unix * 1000).toISOString().slice(0, 10) : "?";
}

export const register: Register = (server, ctx) => {
  server.registerTool(
    "get_report",
    {
      title: "Saved report",
      description: [
        "Reads a saved certadomain.com report (a result someone shared) by its id or share URL, and summarizes it.",
        costText(1),
        "Reports expire 30 days after they are created.",
      ].join(" "),
      inputSchema: {
        id: z.string().min(1).max(512).describe("Report id, or a share URL such as https://certadomain.com/r/<id>."),
        limit: limitArg(20, 1000, "list entries (subdomains, lookalikes, findings)"),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) => {
      const id = reportIdOf(args.id);
      if (!id) return errorResult(`"${args.id}" is not a report id or share URL.`);
      let res;
      try {
        res = await ctx.client.request<Record<string, unknown>>("GET", `/reports/${id}`);
      } catch (e) {
        if (e instanceof ApiError && e.kind === "not_found") return errorResult("Report not found. Check the id; expired reports are eventually removed.");
        if (e instanceof ApiError && e.status === 410) return errorResult("This report has expired (reports are kept for 30 days).");
        return errorResult(errorMessage(e, ctx.client.hasApiKey));
      }
      const doc = res.data && typeof res.data === "object" ? res.data : {};
      const tool = typeof doc.tool === "string" ? doc.tool : "unknown";
      const lines = [
        `Saved report ${id} (tool: ${tool}, created ${dateOf(doc.created_at)}, expires ${dateOf(doc.expires_at)})`,
        "",
        formatByTool(tool, doc.result ?? {}, args.limit),
      ];
      if (res.rate.remaining !== undefined) lines.push("", `(${res.rate.remaining} points left in the current rate-limit window)`);
      return {
        content: [
          { type: "text", text: lines.join("\n") },
          { type: "text", text: rawJsonText(doc) },
        ],
        structuredContent: doc,
      };
    },
  );
};

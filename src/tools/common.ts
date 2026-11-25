import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { ApiError, type CertadomainClient, type RateInfo } from "../client.js";
import { normalizeDomain } from "../domain.js";
import { errorMessage } from "../errors.js";
import { rawJsonText, type ReportTool } from "../format.js";

export const TERMS_SENTENCE =
  "Only use it on domains you own or are authorized to assess (terms of use: https://certadomain.com/en/terms.html).";

export interface Context {
  client: CertadomainClient;
  /** "en" links to https://certadomain.com/en/r/<id>, "ja" to /r/<id>. */
  shareLang: "en" | "ja";
}

export function costText(cost: number): string {
  return cost >= 5
    ? `Costs ${cost} points of the rate limit — use only when needed.`
    : `Costs ${cost} point${cost === 1 ? "" : "s"} of the rate limit.`;
}

export const domainArg = z
  .string()
  .min(1)
  .max(2048)
  .describe("Domain name to check, e.g. example.com. A URL or email address is reduced to its domain; IDNs are accepted.");

export function shareArg(def: boolean) {
  return z
    .boolean()
    .default(def)
    .describe("Also save the result as a shareable certadomain.com report page (valid 30 days) and return its URL. Costs 1 extra point.");
}

export function limitArg(def: number, max: number, noun: string) {
  return z.number().int().min(1).max(max).default(def).describe(`Maximum number of ${noun} to list in the text summary (default ${def}).`);
}

export function errorResult(text: string): CallToolResult {
  return { content: [{ type: "text", text }], isError: true };
}

export function invalidDomain(input: string): CallToolResult {
  return errorResult(`"${input}" is not a valid domain name. Pass a registered domain such as example.com.`);
}

function rateLine(rate: RateInfo): string | undefined {
  return rate.remaining !== undefined ? `(${rate.remaining} points left in the current rate-limit window)` : undefined;
}

interface ReportCreated {
  id?: string;
  url?: string;
  url_en?: string;
}

/** Saves a report. Any failure becomes a note; the diagnosis itself still succeeds. */
async function createShare(ctx: Context, tool: ReportTool, domain: string): Promise<{ line: string; rate?: RateInfo }> {
  try {
    const res = await ctx.client.request<ReportCreated>("POST", "/reports", { body: { tool, domain } });
    const url = ctx.shareLang === "en" ? (res.data?.url_en ?? res.data?.url) : (res.data?.url ?? res.data?.url_en);
    if (typeof url !== "string" || !url) {
      return { line: "Share link: the report was saved, but the API did not return its URL.", rate: res.rate };
    }
    return { line: `Share link (valid 30 days): ${url}`, rate: res.rate };
  } catch (e) {
    const why = e instanceof ApiError ? errorMessage(e, ctx.client.hasApiKey) : "unexpected error";
    return { line: `Share link not created: ${why}` };
  }
}

export interface DiagnosticSpec<A extends { domain: string; share?: boolean; limit?: number }> {
  path: string;
  reportTool?: ReportTool;
  timeoutMs?: number;
  format: (data: unknown, args: A) => string;
}

/** Runs one GET analysis call and builds the tool result (summary text, share link, raw JSON). */
export async function runDiagnostic<A extends { domain: string; share?: boolean; limit?: number }>(
  ctx: Context,
  spec: DiagnosticSpec<A>,
  args: A,
): Promise<CallToolResult> {
  const domain = normalizeDomain(args.domain);
  if (!domain) return invalidDomain(args.domain);

  let res;
  try {
    res = await ctx.client.request<Record<string, unknown>>("GET", spec.path, { query: { domain }, timeoutMs: spec.timeoutMs });
  } catch (e) {
    return errorResult(errorMessage(e, ctx.client.hasApiKey));
  }

  const data = res.data && typeof res.data === "object" ? res.data : {};
  const lines = [spec.format(data, args)];
  let rate = res.rate;
  if (args.share && spec.reportTool) {
    const share = await createShare(ctx, spec.reportTool, typeof data.domain === "string" ? data.domain : domain);
    lines.push("", share.line);
    if (share.rate) rate = share.rate;
  }
  const r = rateLine(rate);
  if (r) lines.push("", r);

  return {
    content: [
      { type: "text", text: lines.join("\n") },
      { type: "text", text: rawJsonText(data) },
    ],
    structuredContent: data,
  };
}

export type Register = (server: McpServer, ctx: Context) => void;

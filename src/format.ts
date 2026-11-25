// Turns API responses into short text for people and models. Every field is read defensively:
// v1 only adds fields, and anything unexpected is skipped rather than treated as an error.

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any;

export interface Finding {
  category?: string;
  code: string;
  severity: string;
  params?: Record<string, unknown>;
}

const SEVERITY_ORDER = ["critical", "warning", "info", "ok"] as const;
const rank = (s: string): number => {
  const i = (SEVERITY_ORDER as readonly string[]).indexOf(s);
  return i === -1 ? SEVERITY_ORDER.length : i;
};

export const TOP_ISSUES = 5;

function findingsOf(value: unknown): Finding[] {
  if (!Array.isArray(value)) return [];
  return value.filter((f): f is Finding => !!f && typeof f === "object" && typeof f.code === "string" && typeof f.severity === "string");
}

function fmtParams(params: Record<string, unknown> | undefined): string {
  if (!params || typeof params !== "object") return "";
  const parts = Object.entries(params)
    .filter(([, v]) => v !== null && v !== undefined && v !== "")
    .map(([k, v]) => `${k}=${Array.isArray(v) ? v.join(",") : typeof v === "object" ? JSON.stringify(v) : String(v)}`);
  return parts.length ? ` (${parts.join(", ")})` : "";
}

export function fmtFinding(f: Finding): string {
  const cat = f.category ? `${f.category}: ` : "";
  return `[${f.severity}] ${cat}${f.code}${fmtParams(f.params)}`;
}

export function severityCounts(findings: Finding[]): string {
  const counts: Record<string, number> = { critical: 0, warning: 0, info: 0, ok: 0 };
  for (const f of findings) counts[f.severity] = (counts[f.severity] ?? 0) + 1;
  return Object.entries(counts)
    .map(([k, v]) => `${k} ${v}`)
    .join(" / ");
}

/** The most severe non-ok findings first; the API's own order breaks ties. */
export function topIssues(findings: Finding[], max = TOP_ISSUES): Finding[] {
  return findings
    .map((f, i) => ({ f, i }))
    .filter(({ f }) => f.severity !== "ok")
    .sort((a, b) => rank(a.f.severity) - rank(b.f.severity) || a.i - b.i)
    .slice(0, max)
    .map(({ f }) => f);
}

function issuesBlock(findings: Finding[], preferred?: Finding[]): string[] {
  const lines = [`Findings: ${severityCounts(findings)}`];
  const top = preferred && preferred.length ? preferred.slice(0, TOP_ISSUES) : topIssues(findings);
  if (top.length) {
    lines.push(preferred && preferred.length ? "Top actions:" : "Top issues:");
    for (const f of top) lines.push(`- ${fmtFinding(f)}`);
  } else {
    lines.push("No issues found.");
  }
  return lines;
}

function dateOf(unix: unknown): string | undefined {
  return typeof unix === "number" && unix > 0 ? new Date(unix * 1000).toISOString().replace(/\.\d{3}Z$/, "Z") : undefined;
}

function header(title: string, d: Json): string[] {
  const lines = [`${title}: ${d?.domain ?? "(unknown domain)"}`];
  const at = dateOf(d?.analyzed_at);
  if (d?.cached === true && at) lines.push(`(cached result from ${at})`);
  return lines;
}

export function shownOf(shown: number, total: number, noun: string): string {
  return shown < total ? `Showing ${shown} of ${total} ${noun}.` : `${total} ${noun}.`;
}

function list(value: unknown): Json[] {
  return Array.isArray(value) ? value : [];
}

// ---- per-tool summaries ----

export function formatOverview(d: Json): string {
  const lines = header("Domain overview", d);
  lines.push(`Score: ${d?.score ?? "?"}/100 (grade ${d?.grade ?? "?"})`);
  const parts: string[] = [];
  if (d?.email) parts.push(`Email ${d.email.score ?? "?"} (${d.email.grade ?? "?"})`);
  if (d?.dns) parts.push(`DNS ${d.dns.score ?? "?"}`);
  if (d?.registration) parts.push(`Registration ${d.registration.score ?? "n/a"}`);
  if (parts.length) lines.push(parts.join(" · "));
  const all = [...findingsOf(d?.email?.findings), ...findingsOf(d?.dns?.findings), ...findingsOf(d?.registration?.findings)];
  lines.push(...issuesBlock(all, findingsOf(d?.actions)));
  return lines.join("\n");
}

export function formatDnsHealth(d: Json): string {
  const lines = header("DNS health", d);
  lines.push(`Score: ${d?.score ?? "?"}/100 (grade ${d?.grade ?? "?"})`);
  const ns = list(d?.nameservers);
  if (ns.length) lines.push(`Name servers (${ns.length}): ${ns.map((n) => n?.host).filter(Boolean).join(", ")}`);
  const mx = list(d?.mail_servers);
  if (mx.length) lines.push(`Mail servers: ${mx.map((m) => m?.host).filter(Boolean).join(", ")}`);
  if (d?.dnssec) lines.push(`DNSSEC: ${d.dnssec}`);
  if (Array.isArray(d?.caa_issuers)) lines.push(`CAA issuers: ${d.caa_issuers.length ? d.caa_issuers.join(", ") : "none"}`);
  lines.push(...issuesBlock(findingsOf(d?.findings)));
  return lines.join("\n");
}

export function formatEmailAuth(d: Json): string {
  const lines = header("Email authentication", d);
  lines.push(`Grade: ${d?.summary?.grade ?? "?"}`);
  const r = d?.records ?? {};
  lines.push(`DMARC: ${r.dmarc || "(none)"}`);
  lines.push(`SPF: ${r.spf || "(none)"}`);
  if (d?.spf_lookups) lines.push(`SPF DNS lookups: ${d.spf_lookups.count ?? "?"}/${d.spf_lookups.limit ?? 10}`);
  const dkim = r.dkim && typeof r.dkim === "object" ? Object.keys(r.dkim) : [];
  lines.push(`DKIM selectors found: ${dkim.length ? dkim.join(", ") : "none among common selectors"}`);
  const mx = list(r.mx);
  if (mx.length) lines.push(`MX: ${mx.map((m) => `${m?.host} (${m?.pref})`).join(", ")}`);
  lines.push(...issuesBlock(findingsOf(d?.findings)));
  return lines.join("\n");
}

export function formatPhishing(d: Json): string {
  const lines = header("Phishing risk", d);
  lines.push(`Verdict: ${d?.verdict ?? "?"} (risk score ${d?.score ?? "?"})`);
  const reg = d?.registration;
  if (reg && typeof reg === "object") {
    const bits = [
      reg.registered && `registered ${reg.registered}`,
      typeof reg.age_days === "number" && `${reg.age_days} days old`,
      reg.registrar && `registrar ${reg.registrar}`,
      reg.expires && `expires ${reg.expires}`,
    ].filter(Boolean);
    if (bits.length) lines.push(`Registration: ${bits.join(", ")}`);
  }
  lines.push(...issuesBlock(findingsOf(d?.findings)));
  return lines.join("\n");
}

export function formatSubdomains(d: Json, limit: number): string {
  const lines = header("Subdomains from Certificate Transparency", d);
  const subs = list(d?.subdomains).filter((s): s is string => typeof s === "string");
  const total = typeof d?.count === "number" ? Math.max(d.count, subs.length) : subs.length;
  const sources = list(d?.sources);
  lines.push(`Found ${total} names${sources.length ? ` (sources: ${sources.join(", ")})` : ""}.`);
  const shown = subs.slice(0, limit);
  for (const s of shown) lines.push(`- ${s}`);
  if (total) lines.push(shownOf(shown.length, total, "names"));
  return lines.join("\n");
}

export function formatTakeover(d: Json, limit: number): string {
  const lines = header("Subdomain takeover scan", d);
  lines.push(
    `Scanned ${d?.scanned ?? "?"} of ${d?.total ?? "?"} subdomains${d?.truncated ? " (list truncated at the scan limit)" : ""}${
      d?.failed ? `, ${d.failed} failed` : ""
    }.`,
  );
  const s = d?.summary;
  if (s) lines.push(`Summary: critical ${s.critical ?? 0} / warning ${s.warning ?? 0} / info ${s.info ?? 0}`);
  const findings = findingsOf(d?.findings);
  const sorted = topIssues(findings, Number.MAX_SAFE_INTEGER);
  const shown = sorted.slice(0, limit);
  if (shown.length) {
    lines.push("Findings:");
    for (const f of shown) lines.push(`- ${fmtFinding(f)}`);
    lines.push(shownOf(shown.length, sorted.length, "findings"));
  } else {
    lines.push("No dangling CNAMEs found.");
  }
  return lines.join("\n");
}

export function formatLookalike(d: Json, limit: number): string {
  const lines = header("Lookalike domains", d);
  lines.push(
    `Checked ${d?.scanned ?? "?"} of ${d?.generated ?? "?"} generated candidates${d?.truncated ? " (truncated)" : ""}; ${
      d?.registered ?? "?"
    } are registered.`,
  );
  const s = d?.summary;
  if (s) lines.push(`Risk: high ${s.high ?? 0} / medium ${s.medium ?? 0} / low ${s.low ?? 0}`);
  const items = list(d?.items);
  const shown = items.slice(0, limit);
  for (const it of shown) {
    const bits = [
      it?.risk && `risk ${it.risk}`,
      it?.type,
      it?.registered && `registered ${it.registered}`,
      Array.isArray(it?.signals) && it.signals.length && `signals ${it.signals.join(",")}`,
    ].filter(Boolean);
    const name = it?.display && it.display !== it.domain ? `${it.display} (${it.domain})` : it?.domain;
    lines.push(`- ${name}${bits.length ? ` — ${bits.join(", ")}` : ""}`);
  }
  if (items.length) lines.push(shownOf(shown.length, items.length, "registered lookalikes (ranked by risk)"));
  return lines.join("\n");
}

export function formatTls(d: Json): string {
  const lines = header("SSL/TLS certificate", d);
  for (const h of list(d?.hosts)) {
    if (!h?.reachable) {
      lines.push(`- ${h?.host}: not reachable from the checker`);
      continue;
    }
    const c = h.certificate ?? {};
    const bits = [
      h.verified === false ? "NOT verified" : "verified",
      h.tls_version,
      c.issuer_org || c.issuer,
      typeof c.days_left === "number" && `${c.days_left} days left`,
      c.key,
      h.hsts?.present ? "HSTS" : "no HSTS",
    ].filter(Boolean);
    lines.push(`- ${h.host}: ${bits.join(", ")}`);
  }
  if (d?.mta_sts && typeof d.mta_sts === "object") lines.push(`MTA-STS: ${d.mta_sts.mode ?? "published"}`);
  lines.push(...issuesBlock(findingsOf(d?.findings)));
  return lines.join("\n");
}

export type ReportTool = "overview" | "dmarc" | "phishing" | "subdomains" | "takeover" | "lookalike" | "dnshealth" | "tls";

export function formatByTool(tool: string, d: Json, limit: number): string {
  switch (tool) {
    case "overview":
      return formatOverview(d);
    case "dnshealth":
      return formatDnsHealth(d);
    case "dmarc":
      return formatEmailAuth(d);
    case "phishing":
      return formatPhishing(d);
    case "subdomains":
      return formatSubdomains(d, limit);
    case "takeover":
      return formatTakeover(d, limit);
    case "lookalike":
      return formatLookalike(d, limit);
    case "tls":
      return formatTls(d);
    default:
      return `Result for ${d?.domain ?? "(unknown domain)"} (tool "${tool}").`;
  }
}

/** Compact JSON for clients that ignore structuredContent, cut to a size a model can take in. */
export const RAW_JSON_MAX_CHARS = 6000;
export function rawJsonText(data: unknown, max = RAW_JSON_MAX_CHARS): string {
  const s = JSON.stringify(data);
  return s.length <= max
    ? `Raw JSON:\n${s}`
    : `Raw JSON (first ${max} of ${s.length} characters; the full result is in structuredContent):\n${s.slice(0, max)}…`;
}

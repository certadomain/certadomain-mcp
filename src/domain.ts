import { domainToASCII } from "node:url";

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/**
 * Reduces user input to a bare, lower-case, punycode domain name, or returns null.
 * Accepts "Example.COM.", "https://www.example.com:8443/path?q", "user@例え.jp" and the like.
 */
export function normalizeDomain(input: string): string | null {
  let s = input.trim().toLowerCase();
  if (!s) return null;

  if (/^[a-z][a-z0-9+.-]*:\/\//.test(s)) {
    try {
      s = new URL(s).hostname;
    } catch {
      return null;
    }
  } else {
    s = s.split(/[/?#]/, 1)[0] ?? "";
    s = s.slice(s.lastIndexOf("@") + 1); // drop "user@" (e.g. an email address)
    s = s.replace(/:\d*$/, ""); // drop a port
  }

  s = s.replace(/\.+$/, "");
  if (!s || s.includes(":") || s.startsWith("[")) return null; // IPv6 literal
  if (IPV4.test(s)) return null;

  const ascii = domainToASCII(s);
  if (!ascii || ascii.length > 253) return null;
  const labels = ascii.split(".");
  if (labels.length < 2 || !labels.every((l) => LABEL.test(l))) return null;
  if (/^\d+$/.test(labels[labels.length - 1]!)) return null;
  return ascii;
}

import { ApiError, PRICING_URL } from "./client.js";

/** The message a tool returns (with isError) when a call fails. */
export function errorMessage(e: unknown, hasApiKey: boolean): string {
  if (!(e instanceof ApiError)) {
    return "The service is temporarily unavailable. Please try again later.";
  }
  switch (e.kind) {
    case "rate_limited":
    case "report_limit": {
      const wait = e.retryAfterSeconds !== undefined ? `You can retry in about ${e.retryAfterSeconds} seconds.` : "Please retry later.";
      if (e.kind === "report_limit") return `The share-report limit has been reached. ${wait}`;
      if (hasApiKey) return `The rate limit has been reached. ${wait}`;
      return `The free-tier limit (per 5 minutes) has been reached. ${wait} For higher limits, see the paid plans at ${e.see || PRICING_URL}.`;
    }
    case "not_found":
      return "Not found.";
    case "problem":
      return `Request failed (${e.status}) — ${e.message}`;
    case "timeout":
    case "unavailable":
      return e.message;
  }
}

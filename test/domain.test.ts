import { describe, expect, it } from "vitest";
import { normalizeDomain } from "../src/domain.js";

describe("normalizeDomain", () => {
  it.each([
    ["example.com", "example.com"],
    ["  Example.COM.  ", "example.com"],
    ["https://www.Example.com:8443/path?q=1#x", "www.example.com"],
    ["http://example.com", "example.com"],
    ["example.com/path", "example.com"],
    ["example.com:443", "example.com"],
    ["user@example.co.jp", "example.co.jp"],
    ["例え.jp", "xn--r8jz45g.jp"],
    ["https://日本語.jp/", "xn--wgv71a119e.jp"],
    ["xn--r8jz45g.jp", "xn--r8jz45g.jp"],
  ])("%s -> %s", (input, out) => {
    expect(normalizeDomain(input)).toBe(out);
  });

  it.each(["", "   ", "localhost", "192.168.0.1", "[::1]", "2001:db8::1", "exa mple.com", "-bad.com", "bad-.com", "a..com", "example.123", `${"a".repeat(64)}.com`, "https://"])(
    "rejects %j",
    (input) => {
      expect(normalizeDomain(input)).toBeNull();
    },
  );
});

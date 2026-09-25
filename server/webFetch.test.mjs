import { describe, expect, it } from "vitest";
import { validateWebUrl } from "./webFetch.mjs";

describe("web fetch URL validation", () => {
  it("accepts ordinary public HTTP(S) URLs", () => {
    expect(validateWebUrl("https://example.com/article").href).toBe("https://example.com/article");
    expect(validateWebUrl("http://example.com/").protocol).toBe("http:");
  });

  it.each([
    "http://localhost/admin",
    "http://app.localhost/admin",
    "http://127.0.0.1/admin",
    "http://10.0.0.1/admin",
    "http://169.254.169.254/latest/meta-data/",
    "http://192.168.1.1/admin",
    "http://[::1]/admin",
    "file:///etc/passwd",
    "https://user:password@example.com/",
  ])("rejects non-public target %s", (url) => {
    expect(() => validateWebUrl(url)).toThrow();
  });
});

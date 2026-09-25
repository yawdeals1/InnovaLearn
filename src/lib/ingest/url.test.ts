// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { ingestUrl } from "./url";

afterEach(() => vi.unstubAllGlobals());

describe("ingestUrl", () => {
  it("uses the same-origin helper and extracts readable page text", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      html: "<html><head><title>Useful article</title></head><body><nav>Menu</nav><h1>Heading</h1><p>Article body.</p><script>noise()</script></body></html>",
      finalUrl: "https://example.com/final",
    }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await ingestUrl("https://example.com/start");

    expect(fetchMock).toHaveBeenCalledWith("/api/web-fetch?url=https%3A%2F%2Fexample.com%2Fstart");
    expect(result.title).toBe("Useful article");
    expect(result.text).toContain("Heading");
    expect(result.text).toContain("Article body.");
    expect(result.text).not.toContain("Menu");
    expect(result.text).not.toContain("noise");
    expect(result.meta?.url).toBe("https://example.com/final");
  });

  it("surfaces a helper error instead of retrying the blocked browser request", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ error: "the website responded with 403" }),
      { status: 502, headers: { "content-type": "application/json" } },
    ));
    vi.stubGlobal("fetch", fetchMock);

    await expect(ingestUrl("https://example.com/private")).rejects.toThrow("website responded with 403");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

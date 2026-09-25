import type { IngestResult } from "./index";

/* Element/tag noise that shouldn't leak into extracted body text. */
const STRIP_SELECTOR = "script, style, nav, noscript, iframe, svg, header, footer";

interface WebFetchResult {
  html?: string;
  finalUrl?: string;
  error?: string;
}

function inTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function fetchViaLocalServer(url: string): Promise<WebFetchResult | null> {
  let res: Response;
  try {
    res = await fetch(`/api/web-fetch?url=${encodeURIComponent(url)}`);
  } catch {
    return null;
  }
  if (!(res.headers.get("content-type") ?? "").includes("application/json")) return null;
  const body = (await res.json()) as WebFetchResult;
  if (!res.ok) throw new Error(body.error || `the local fetch helper responded with ${res.status}`);
  return body;
}

async function fetchHtml(url: string): Promise<WebFetchResult> {
  if (inTauri()) {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<WebFetchResult>("fetch_web_page", { url });
  }

  const local = await fetchViaLocalServer(url);
  if (local) return local;

  // Static deployments have no local helper. Keep the direct path for sites
  // that explicitly allow cross-origin browser reads.
  const res = await fetch(url);
  if (!res.ok) throw new Error(`the website responded with ${res.status}`);
  return { html: await res.text(), finalUrl: res.url || url };
}

export async function ingestUrl(url: string): Promise<IngestResult> {
  if (typeof DOMParser === "undefined") {
    throw new Error("Fetching web pages is only supported in the browser.");
  }
  if (typeof fetch === "undefined") {
    throw new Error("Network access is unavailable in this environment.");
  }

  let page: WebFetchResult;
  try {
    page = await fetchHtml(url);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`Couldn't fetch "${url}" (${reason}). Check the URL and try again.`);
  }

  const html = page.html ?? "";

  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll(STRIP_SELECTOR).forEach((el) => el.remove());

  const title =
    doc.querySelector("title")?.textContent?.trim() ||
    doc.querySelector("h1")?.textContent?.trim() ||
    undefined;

  const text = (doc.body?.textContent ?? "")
    .replace(/[ \t]+/g, " ")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n")
    .trim();

  if (!text) {
    throw new Error(`Couldn't find readable text on "${url}".`);
  }

  return { text, title, meta: { url: page.finalUrl || url } };
}

/* Fetch ordinary web pages for the renderer, which cannot reliably do this
 * itself because most sites do not opt into browser CORS. This helper is
 * deliberately narrow: public HTTP(S) pages only, bounded redirects/body size,
 * and no access to loopback/private/link-local networks. */

import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import zlib from "node:zlib";

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 15_000;

const blocked = new net.BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10],
  ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24],
  ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
]) blocked.addSubnet(network, prefix, "ipv4");
for (const [network, prefix] of [
  ["::", 128], ["::1", 128], ["fc00::", 7], ["fe80::", 10],
  ["ff00::", 8], ["2001:db8::", 32],
]) blocked.addSubnet(network, prefix, "ipv6");

function isBlockedAddress(address, family) {
  const mapped = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return blocked.check(mapped[1], "ipv4");
  return blocked.check(address, family === 6 ? "ipv6" : "ipv4");
}

export function validateWebUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Enter a valid web address.");
  }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) {
    throw new Error("Only public HTTP and HTTPS pages can be imported.");
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!hostname || hostname === "localhost" || hostname.endsWith(".localhost")) {
    throw new Error("Local and private network addresses cannot be imported.");
  }
  const family = net.isIP(hostname);
  if (family && isBlockedAddress(hostname, family)) {
    throw new Error("Local and private network addresses cannot be imported.");
  }
  return url;
}

function safeLookup(hostname, options, callback) {
  dns.lookup(hostname, { all: true, verbatim: true }, (err, addresses) => {
    if (err) return callback(err);
    const safe = addresses.filter(({ address, family }) => !isBlockedAddress(address, family));
    if (!safe.length || safe.length !== addresses.length) {
      return callback(new Error("Local and private network addresses cannot be imported."));
    }
    if (options?.all) return callback(null, safe);
    callback(null, safe[0].address, safe[0].family);
  });
}

function decodedStream(res) {
  const encoding = String(res.headers["content-encoding"] ?? "").toLowerCase();
  if (encoding === "gzip") return res.pipe(zlib.createGunzip());
  if (encoding === "deflate") return res.pipe(zlib.createInflate());
  if (encoding === "br") return res.pipe(zlib.createBrotliDecompress());
  return res;
}

function requestPage(url) {
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const req = client.get(url, {
      lookup: safeLookup,
      headers: {
        accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1",
        "accept-encoding": "gzip, deflate, br",
        "user-agent": "Mozilla/5.0 (compatible; InnovaLearn/1.0; +https://github.com/)",
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume();
        resolve({ redirect: new URL(res.headers.location, url) });
        return;
      }
      if (status < 200 || status >= 300) {
        res.resume();
        reject(new Error(`the website responded with ${status}`));
        return;
      }
      const contentType = String(res.headers["content-type"] ?? "").toLowerCase();
      if (contentType && !contentType.includes("text/html") &&
          !contentType.includes("application/xhtml+xml") && !contentType.includes("text/plain")) {
        res.resume();
        reject(new Error(`the address returned ${contentType.split(";")[0]}, not a web page`));
        return;
      }
      const chunks = [];
      let bytes = 0;
      const stream = decodedStream(res);
      stream.on("data", (chunk) => {
        bytes += chunk.length;
        if (bytes > MAX_BYTES) {
          stream.destroy(new Error("the web page is larger than 5 MB"));
          return;
        }
        chunks.push(chunk);
      });
      stream.on("end", () => resolve({ html: Buffer.concat(chunks).toString("utf8") }));
      stream.on("error", reject);
    });
    req.on("error", (err) => {
      reject(err?.name === "TimeoutError" || err?.code === "ABORT_ERR"
        ? new Error("the website took too long to respond")
        : err);
    });
  });
}

export async function fetchWebPage(value) {
  let url = validateWebUrl(value);
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
    const result = await requestPage(url);
    if (result.html !== undefined) return { html: result.html, finalUrl: url.href };
    if (redirects === MAX_REDIRECTS) throw new Error("the website redirected too many times");
    url = validateWebUrl(result.redirect.href);
  }
  throw new Error("the website redirected too many times");
}

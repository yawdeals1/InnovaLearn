/* Same-origin web-page fetch helper for Vite development/preview. Browsers
 * cannot import most arbitrary pages directly because of CORS. */

import type { Connect, Plugin } from "vite";
import type { ServerResponse } from "node:http";
// @ts-expect-error -- plain-JS Node module, no type declarations
import { fetchWebPage } from "./server/webFetch.mjs";

function middleware(): Connect.NextHandleFunction {
  return (req, res: ServerResponse, next) => {
    const reqUrl = new URL(req.url ?? "/", "http://localhost");
    if (reqUrl.pathname !== "/api/web-fetch") return next();
    const target = reqUrl.searchParams.get("url");
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.setHeader("cache-control", "no-store");
    if (!target) {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: "missing url parameter" }));
      return;
    }
    fetchWebPage(target)
      .then((result: unknown) => {
        res.statusCode = 200;
        res.end(JSON.stringify(result));
      })
      .catch((err: unknown) => {
        res.statusCode = 502;
        res.end(JSON.stringify({ error: err instanceof Error ? err.message : "website fetch failed" }));
      });
  };
}

export function webFetchPlugin(): Plugin {
  return {
    name: "innovalearn-web-fetch",
    configureServer(server) {
      server.middlewares.use(middleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware());
    },
  };
}

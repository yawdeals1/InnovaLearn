/* InnovaLearn desktop shell.
 *
 * The app is a local web app. This shell:
 *   1. starts the local server (serves the built UI + native helpers) on launch
 *   2. opens a window pointed at it
 *   3. keeps the server alive — if it ever stops answering, it's restarted so
 *      the window is never left showing a dead page
 *   4. shuts the server (and any Ollama it started) down on quit
 *
 * Everything the browser can't do — yt-dlp extraction, Ollama provisioning —
 * lives behind that local server (see ../server/). Non-technical users install
 * nothing; developers can run the exact same server with `npm run serve`.
 */

import { app, BrowserWindow, dialog, shell } from "electron";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { STABLE_PORTS, startServer } from "../server/httpServer.mjs";
import {
  ensureServingIfProvisioned,
  shutdown as shutdownOllama,
} from "../server/ollama.mjs";
import { appToken } from "../server/publik.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
// Inside app.asar this carries electron-builder's extraMetadata — including
// `publik.appToken`, the build-time token that lets a fresh install mint its
// own publik API key. Null in forks and local builds (see electron-builder.cjs).
const pkg = require("../package.json");

// Development launches and installed builds must use the same Windows profile.
// This directory already contains existing users' IndexedDB data.
if (process.platform === "win32") {
  try {
    const userData = path.join(app.getPath("appData"), "innovalearn");
    fs.mkdirSync(userData, { recursive: true });
    app.setPath("userData", userData);
  } catch (error) {
    // Non-fatal: fall back to Electron's default userData dir (a fresh profile)
    // rather than crashing at import time with a raw stack trace.
    console.warn("InnovaLearn: could not set the Windows userData dir:", error);
  }
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) app.quit();

let mainWindow = null;
let serverInfo = null; // { server, port, url }
let healthTimer = null;
let restartInFlight = null; // serializes overlapping restart attempts

function binDir() {
  return path.join(app.getPath("userData"), "bin");
}

async function ensureServer() {
  if (serverInfo) {
    try {
      const res = await fetch(`${serverInfo.url}/api/health`, { signal: AbortSignal.timeout(2000) });
      if (res.ok) return serverInfo;
    } catch {
      /* server died — fall through and restart */
    }
  }
  return restartServer();
}

/* Serialized restart. The 5s health timer can re-fire while a restart is still
   closing the old server; without a lock two calls would both bind the port and
   the loser would wrongly surface as EADDRINUSE (the "port in use" error box +
   app.quit). server.close() also waits on open connections, so force-close them
   first or the promise can hang on an SSE stream / keep-alive. */
function restartServer() {
  if (!restartInFlight) {
    restartInFlight = (async () => {
      const old = serverInfo;
      serverInfo = null;
      if (old) {
        await new Promise((resolve) => {
          try {
            old.server.closeAllConnections?.();
            old.server.close(resolve);
          } catch {
            resolve();
          }
        });
      }
      serverInfo = await startServer({
        distDir: path.join(__dirname, "..", "dist"),
        binDir: binDir(),
        host: "127.0.0.1",
        // Never change the renderer's origin: Chromium keys localStorage and
        // IndexedDB by host and port. A different port would hide saved notes.
        ports: [STABLE_PORTS[0]],
        // The token stays in this process and the local server; the renderer
        // never sees it (nor the minted key — it talks through /api/publik/).
        publik: { token: appToken({ packageJson: pkg }), appVersion: app.getVersion() },
      });
      return serverInfo;
    })().finally(() => {
      restartInFlight = null;
    });
  }
  return restartInFlight;
}

/* Poll health; if the server is gone, restart it and reload the window so the
   user never sees a blank/broken page. */
function startHealthWatch() {
  clearInterval(healthTimer);
  healthTimer = setInterval(async () => {
    if (!mainWindow) return;
    const before = serverInfo?.url;
    try {
      const info = await ensureServer();
      if (info.url !== before) {
        await mainWindow.loadURL(info.url);
      }
    } catch (error) {
      clearInterval(healthTimer);
      showStartupError(error);
      app.quit();
    }
  }, 5000);
}

function showStartupError(error) {
  const message = error?.code === "EADDRINUSE"
    ? `Port ${STABLE_PORTS[0]} is in use. Close the other InnovaLearn window or the app using that port, then reopen InnovaLearn. Your saved notes are untouched.`
    : `InnovaLearn could not start its local server. Your saved notes are untouched.\n\n${error instanceof Error ? error.message : String(error)}`;
  dialog.showErrorBox("InnovaLearn could not open", message);
}

async function createWindow() {
  const info = await ensureServer();
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 880,
    minHeight: 620,
    backgroundColor: "#faf7f5",
    title: "InnovaLearn",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Open target=_blank / external links in the system browser, not a new window.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url) && !url.startsWith(info.url)) {
      shell.openExternal(url);
      return { action: "deny" };
    }
    return { action: "allow" };
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(info.url);
  startHealthWatch();

  // If this machine was set up for local AI in a past session, restart Ollama
  // now (we kill it on quit). No-op for cloud users. Non-blocking.
  void ensureServingIfProvisioned(binDir(), info.url);
}

app.on("second-instance", () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
});

if (hasSingleInstanceLock) {
  app.whenReady().then(createWindow).catch((error) => {
    showStartupError(error);
    app.quit();
  });
}

app.on("activate", () => {
  if (hasSingleInstanceLock && BrowserWindow.getAllWindows().length === 0) {
    createWindow().catch(showStartupError);
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

/* Tear the local server and any Ollama we spawned down when the app exits. */
app.on("will-quit", () => {
  clearInterval(healthTimer);
  shutdownOllama();
  if (serverInfo) {
    try {
      serverInfo.server.close();
    } catch {
      /* already closed */
    }
    serverInfo = null;
  }
});

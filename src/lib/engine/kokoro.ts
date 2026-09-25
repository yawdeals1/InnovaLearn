import { EngineError, type TtsOptions } from "./types";

type WorkerResponse =
  | { id: number; ok: true; audio: ArrayBuffer; type: string }
  | { id: number; ok: false; message: string; kind: EngineError["kind"] };

interface PendingSpeech {
  resolve: (audio: Blob) => void;
  reject: (error: unknown) => void;
  signal?: AbortSignal;
  onAbort?: () => void;
}

let speechWorker: Worker | null = null;
let nextRequestId = 0;
const pending = new Map<number, PendingSpeech>();

function stopWorker(error: unknown): void {
  speechWorker?.terminate();
  speechWorker = null;
  for (const request of pending.values()) {
    if (request.signal && request.onAbort) request.signal.removeEventListener("abort", request.onAbort);
    request.reject(error);
  }
  pending.clear();
}

function worker(): Worker {
  if (speechWorker) return speechWorker;
  const created = new Worker(new URL("./kokoro.worker.ts", import.meta.url), {
    type: "module",
    name: "innovalearn-podcast-voices",
  });
  created.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
    const request = pending.get(data.id);
    if (!request) return;
    pending.delete(data.id);
    if (request.signal && request.onAbort) request.signal.removeEventListener("abort", request.onAbort);
    if (data.ok) request.resolve(new Blob([data.audio], { type: data.type || "audio/wav" }));
    else request.reject(new EngineError(data.message, data.kind));
  };
  created.onerror = (event) => {
    stopWorker(new EngineError(
      `Kokoro voice worker stopped unexpectedly.${event.message ? ` ${event.message}` : ""}`,
      "unknown",
    ));
  };
  created.onmessageerror = () => {
    stopWorker(new EngineError("Kokoro returned unreadable audio data.", "unknown"));
  };
  speechWorker = created;
  return created;
}

async function speechInWorker(text: string, opts: TtsOptions): Promise<Blob> {
  if (opts.signal?.aborted) throw new DOMException("Cancelled", "AbortError");
  const id = ++nextRequestId;
  return new Promise<Blob>((resolve, reject) => {
    const request: PendingSpeech = { resolve, reject, signal: opts.signal };
    if (opts.signal) {
      request.onAbort = () => stopWorker(new DOMException("Cancelled", "AbortError"));
      opts.signal.addEventListener("abort", request.onAbort, { once: true });
    }
    pending.set(id, request);
    try {
      worker().postMessage({ id, text, voice: opts.voice });
    } catch (error) {
      pending.delete(id);
      if (opts.signal && request.onAbort) opts.signal.removeEventListener("abort", request.onAbort);
      reject(error);
    }
  });
}

export async function kokoroSpeech(text: string, opts: TtsOptions): Promise<Blob> {
  /* Browser/Electron production always uses a dedicated thread. Vitest has no
     Worker global, so retain a test-only direct path without duplicating the
     2 MB model runtime in production's main bundle. */
  if (typeof Worker !== "undefined") return speechInWorker(text, opts);
  if (import.meta.env.MODE === "test") {
    const { kokoroSpeechOnCurrentThread } = await import("./kokoro-core");
    return kokoroSpeechOnCurrentThread(text, opts);
  }
  throw new EngineError("This browser cannot run local podcast voices because Web Workers are unavailable.", "unsupported");
}

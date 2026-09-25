import { kokoroSpeechOnCurrentThread } from "./kokoro-core";
import type { EngineError } from "./types";

interface SpeechRequest {
  id: number;
  text: string;
  voice: string;
}

type WorkerMessage =
  | { id: number; ok: true; audio: ArrayBuffer; type: string }
  | { id: number; ok: false; message: string; kind: EngineError["kind"] };

interface WorkerScope {
  onmessage: ((event: MessageEvent<SpeechRequest>) => void) | null;
  postMessage(message: WorkerMessage, transfer?: Transferable[]): void;
}

const scope = globalThis as unknown as WorkerScope;

async function generate(request: SpeechRequest): Promise<void> {
  try {
    const blob = await kokoroSpeechOnCurrentThread(request.text, {
      voice: request.voice,
      format: "wav",
    });
    const audio = await blob.arrayBuffer();
    scope.postMessage({ id: request.id, ok: true, audio, type: blob.type || "audio/wav" }, [audio]);
  } catch (error) {
    const candidate = error as Partial<EngineError>;
    scope.postMessage({
      id: request.id,
      ok: false,
      message: error instanceof Error ? error.message : String(error),
      kind: candidate.kind ?? "unknown",
    });
  }
}

/* A single model/session is shared by every podcast line. Keep requests
   serialized because ONNX sessions are not guaranteed to be re-entrant. */
let queue = Promise.resolve();
scope.onmessage = ({ data }) => {
  queue = queue.then(() => generate(data), () => generate(data));
};

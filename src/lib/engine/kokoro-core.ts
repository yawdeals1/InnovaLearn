import { EngineError, type TtsOptions } from "./types";

const MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";
const VOICES: Record<string, string> = {
  alloy: "am_michael",
  nova: "af_heart",
};

type KokoroModel = Awaited<ReturnType<typeof import("kokoro-js")["KokoroTTS"]["from_pretrained"]>>;
let modelPromise: Promise<KokoroModel> | null = null;

function loadModel(): Promise<KokoroModel> {
  if (!modelPromise) {
    modelPromise = import("kokoro-js")
      .then(({ KokoroTTS }) => KokoroTTS.from_pretrained(MODEL, { dtype: "q8", device: "wasm" }))
      .catch((error: unknown) => {
        modelPromise = null;
        const detail = error instanceof Error ? ` ${error.message}` : "";
        throw new EngineError(
          `Kokoro couldn't load. Connect to the internet for the first model download, then try again.${detail}`,
          "model_missing",
        );
      });
  }
  return modelPromise;
}

/* This function is deliberately isolated in its own module. Production calls
   it from kokoro.worker.ts so model inference never blocks React's renderer;
   the lazy main-thread fallback is only for runtimes without Web Workers. */
export async function kokoroSpeechOnCurrentThread(text: string, opts: TtsOptions): Promise<Blob> {
  if (opts.signal?.aborted) throw new DOMException("Cancelled", "AbortError");
  const model = await loadModel();
  if (opts.signal?.aborted) throw new DOMException("Cancelled", "AbortError");
  const voice = VOICES[opts.voice] ?? opts.voice;
  try {
    const audio = await model.generate(text, { voice: voice as keyof KokoroModel["voices"] });
    if (opts.signal?.aborted) throw new DOMException("Cancelled", "AbortError");
    return audio.toBlob();
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw new EngineError(
      `Kokoro couldn't generate speech: ${error instanceof Error ? error.message : String(error)}`,
      "unknown",
    );
  }
}

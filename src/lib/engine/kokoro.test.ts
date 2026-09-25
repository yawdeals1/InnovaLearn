import { afterEach, describe, expect, it, vi } from "vitest";
import { encodeWav } from "../audio/chunk";
import { LocalEngine } from "./local";

const { load, generate } = vi.hoisted(() => ({
  load: vi.fn(),
  generate: vi.fn(),
}));

vi.mock("kokoro-js", () => ({
  KokoroTTS: { from_pretrained: load },
}));

describe("local Kokoro voices", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("loads once, maps the two podcast speakers, and returns WAV audio", async () => {
    generate.mockImplementation(async () => ({
      toBlob: () => encodeWav(new Float32Array([0, 0.5]), 24_000),
    }));
    load.mockResolvedValue({ generate });
    const engine = new LocalEngine();
    const host = await engine.tts("Welcome", { voice: "alloy", format: "wav" });
    const guest = await engine.tts("Tell me more", { voice: "nova", format: "wav" });
    expect(load).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledWith("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "q8", device: "wasm" });
    expect(generate).toHaveBeenNthCalledWith(1, "Welcome", { voice: "am_michael" });
    expect(generate).toHaveBeenNthCalledWith(2, "Tell me more", { voice: "af_heart" });
    expect(host.type).toBe("audio/wav");
    expect(guest.type).toBe("audio/wav");
  });

  it("runs browser speech generation in a worker so the UI thread stays responsive", async () => {
    const posted: Array<{ id: number; text: string; voice: string }> = [];
    class FakeWorker {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: ErrorEvent) => void) | null = null;
      onmessageerror: ((event: MessageEvent) => void) | null = null;
      terminate = vi.fn();
      postMessage(message: { id: number; text: string; voice: string }) {
        posted.push(message);
        const wav = encodeWav(new Float32Array([0, 0.5]), 24_000);
        void wav.arrayBuffer().then((audio) => {
          this.onmessage?.({ data: { id: message.id, ok: true, audio, type: "audio/wav" } } as MessageEvent);
        });
      }
    }
    vi.stubGlobal("Worker", FakeWorker);

    const engine = new LocalEngine();
    const audio = await engine.tts("Keep the interface moving", { voice: "alloy", format: "wav" });

    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ text: "Keep the interface moving", voice: "alloy" });
    expect(audio.type).toBe("audio/wav");
    expect(load).toHaveBeenCalledTimes(1);
  });
});

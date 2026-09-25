import { describe, expect, it } from "vitest";
import { encodeWav } from "./chunk";
import { joinWav } from "./joinWav";
import { synthesizePodcastAudio } from "../generation";
import type { Engine } from "../engine/types";
import type { Podcast } from "../types";

describe("joinWav", () => {
  it("combines speaker clips under one WAV header", async () => {
    const first = encodeWav(new Float32Array([0, 0.5]), 24_000);
    const second = encodeWav(new Float32Array([-0.5, 0]), 24_000);
    const joined = await joinWav([first, second]);
    const bytes = new DataView(await joined.arrayBuffer());
    expect(joined.type).toBe("audio/wav");
    expect(bytes.getUint32(4, true)).toBe(44);
    expect(bytes.getUint32(40, true)).toBe(8);
    expect(bytes.getInt16(44, true)).toBe(0);
    expect(bytes.getInt16(46, true)).toBeGreaterThan(0);
    expect(bytes.getInt16(48, true)).toBeLessThan(0);
    expect(bytes.getInt16(50, true)).toBe(0);
  });

  it("renders a local two-speaker podcast as one WAV", async () => {
    const calls: Array<{ voice: string; format: string | undefined }> = [];
    const engine = {
      mode: "local",
      tts: async (_text: string, opts: { voice: string; format?: string }) => {
        calls.push({ voice: opts.voice, format: opts.format });
        return encodeWav(new Float32Array([0, 0.25]), 24_000);
      },
    } as Engine;
    const podcast = {
      id: "podcast", noteId: "note", length: "short", createdAt: 1,
      script: [
        { speaker: "host", text: "Welcome", spoken: "Welcome" },
        { speaker: "guest", text: "Hello", spoken: "Hello" },
      ],
    } satisfies Podcast;
    const progress: Array<[number, number]> = [];
    const result = await synthesizePodcastAudio(engine, podcast, undefined, undefined, (completed, total) => {
      progress.push([completed, total]);
    });
    expect(result.type).toBe("audio/wav");
    expect(new DataView(await result.arrayBuffer()).getUint32(40, true)).toBe(8);
    expect(calls).toEqual([
      { voice: "alloy", format: "wav" },
      { voice: "nova", format: "wav" },
    ]);
    expect(progress).toEqual([[1, 2], [2, 2]]);
  });
});

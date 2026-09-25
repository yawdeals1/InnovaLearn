import { describe, expect, it, vi } from "vitest";
import type {
  Engine,
  EngineCapabilities,
  CompletionOptions,
  StructuredOptions,
  TokenHandler,
  TranscriptResult,
} from "../engine/types";
import { Repo } from "../db";
import { memoryStore } from "../db/memory";
import type { Note } from "../types";
import { uuid, now } from "../ids";
import {
  generateFlashcards,
  generateQuiz,
  generateNoteBody,
  generatePodcastScript,
  splitForSpeech,
  chatAnswer,
  generateTitle,
} from "./index";
import { createNoteFromSources } from "./pipeline";

/* A deterministic in-memory engine: no network. Returns canned output keyed by
   the structured schemaName, and a fixed markdown doc for completions. */
class FakeEngine implements Engine {
  readonly mode = "cloud" as const;
  calls: string[] = [];
  completeCalls = 0;
  capabilities(): EngineCapabilities {
    return { chat: true, transcription: true, tts: true, embeddings: true };
  }
  async complete(opts: CompletionOptions, onToken?: TokenHandler): Promise<string> {
    this.completeCalls++;
    // A tiny title vs note heuristic: short maxTokens => title.
    if ((opts.maxTokens ?? 999) <= 40) {
      onToken?.("Photosynthesis Basics");
      return "Photosynthesis Basics";
    }
    const md = "# Overview\n\nPlants make food.\n\n## Key Takeaways\n\n- Light matters";
    for (const ch of md) onToken?.(ch);
    return md;
  }
  async structured<T>(opts: StructuredOptions<T>): Promise<T> {
    this.calls.push(opts.schemaName);
    const byName: Record<string, unknown> = {
      topics: { topics: ["Light", "Water"] },
      flashcards: {
        cards: [
          { front: "What drives photosynthesis?", back: "Light", topic: "Light" },
          { front: "What is a reactant?", back: "Water", topic: "Water" },
        ],
      },
      quiz: {
        questions: [
          {
            type: "mcq",
            topic: "Light",
            difficulty: "basic",
            question: "Main energy source?",
            options: ["Light", "Sound", "Heat", "Cold"],
            correctIndex: 0,
            explanation: "Light powers it.",
          },
        ],
      },
      podcast_outline: {
        segments: [
          { title: "Why light matters", points: ["Light drives photosynthesis"] },
          { title: "Water's role", points: ["Water is a reactant"] },
        ],
      },
      podcast: {
        lines: [
          { speaker: "host", text: "Hi!", spoken: "Hi!" },
          { speaker: "guest", text: "Tell me about H2O", spoken: "Tell me about water" },
        ],
      },
    };
    return byName[opts.schemaName] as T;
  }
  async transcribe(): Promise<TranscriptResult> {
    return { text: "spoken lecture transcript", segments: [] };
  }
  async tts(): Promise<Blob> {
    return new Blob(["audio"], { type: "audio/mpeg" });
  }
  async embed(texts: string[]): Promise<number[][]> {
    return texts.map(() => [0.1, 0.2, 0.3]);
  }
  async validate(): Promise<void> {}
}

function makeNote(over: Partial<Note> = {}): Note {
  return {
    id: uuid(),
    title: "T",
    sourceKind: "text",
    sourceText: "Plants convert light and water into energy.",
    blocks: [],
    createdAt: now(),
    updatedAt: now(),
    lastOpenedAt: now(),
    ...over,
  };
}

describe("generation tasks", () => {
  it("generateNoteBody parses streamed markdown into blocks", async () => {
    const engine = new FakeEngine();
    let streamed = "";
    const blocks = await generateNoteBody(engine, "src", "English", (d) => (streamed += d));
    expect(streamed.length).toBeGreaterThan(0);
    expect(blocks[0].type).toBe("heading1");
    expect(blocks.some((b) => b.type === "bullet")).toBe(true);
  });

  it("map-reduces a large document with multiple model calls", async () => {
    const engine = new FakeEngine();
    // ~62k chars ≈ 15k tokens, well over the 6k-token chunk budget.
    const big = "Photosynthesis is the core process of plants. ".repeat(1400);
    const blocks = await generateNoteBody(engine, big, "English");
    expect(engine.completeCalls).toBeGreaterThan(1); // section maps (+ reduce)
    expect(blocks.length).toBeGreaterThan(0);
  });

  it("generateTitle trims to a clean title", async () => {
    const engine = new FakeEngine();
    expect(await generateTitle(engine, "text")).toBe("Photosynthesis Basics");
  });

  it("generateFlashcards runs two phases and seeds FSRS state", async () => {
    const engine = new FakeEngine();
    const cards = await generateFlashcards(engine, makeNote());
    expect(engine.calls).toEqual(["topics", "flashcards"]);
    expect(cards).toHaveLength(2);
    expect(cards[0].state).toBe("new");
    expect(cards[0].noteId).toBeTruthy();
  });

  it("generateQuiz attaches ids and noteId", async () => {
    const engine = new FakeEngine();
    const note = makeNote();
    const qs = await generateQuiz(engine, note, { count: 1 });
    expect(qs[0].noteId).toBe(note.id);
    expect(qs[0].correctIndex).toBe(0);
  });

it("retains referenced document context in a chat follow-up", async () => {
    const engine = new FakeEngine();
    const complete = vi.spyOn(engine, "complete").mockResolvedValue("answer");
    await chatAnswer(engine, makeNote(), [{
      id: uuid(), noteId: "note-1", role: "user", content: "What is this? @Reference",
      modelContent: "Reference content: Photosynthesis is energy conversion.", at: now(),
    }], "Explain further");
    expect(complete.mock.calls[0][0].messages[0].content).toContain("Photosynthesis is energy conversion");
  });

  it("drops over-budget reference context from older turns but keeps the recent one", async () => {
    const engine = new FakeEngine();
    const complete = vi.spyOn(engine, "complete").mockResolvedValue("answer");
    const big = "x".repeat(60_000);
    await chatAnswer(engine, makeNote(), [
      { id: uuid(), noteId: "note-1", role: "user", content: "old @A", modelContent: `A: ${big}`, at: now() },
      { id: uuid(), noteId: "note-1", role: "user", content: "recent @B", modelContent: "B: recent context", at: now() + 1 },
    ], "Next question");
    const messages = complete.mock.calls[0][0].messages;
    // The recent turn keeps its context; the over-budget old one falls back to display content.
    expect(messages[0].content).toBe("old @A");
    expect(messages[1].content).toBe("B: recent context");
  });

  it("rejects empty flashcard and quiz responses", async () => {
    const engine = new FakeEngine();
    engine.structured = async <T>(opts: StructuredOptions<T>) =>
      (opts.schemaName === "topics" ? { topics: [] } : opts.schemaName === "flashcards" ? { cards: [] } : { questions: [] }) as T;
    await expect(generateFlashcards(engine, makeNote())).rejects.toMatchObject({ message: expect.stringContaining("no usable flashcards") });
    await expect(generateQuiz(engine, makeNote())).rejects.toMatchObject({ message: expect.stringContaining("no usable quiz") });
  });

  it("generatePodcastScript returns usable dialogue", async () => {
    const engine = new FakeEngine();
    const note = makeNote();
    const progress: number[] = [];
    const podcast = await generatePodcastScript(engine, note, "short", (done) => progress.push(done));
    // Outline first, then one request per segment, so long episodes aren't capped.
    expect(engine.calls).toEqual(["podcast_outline", "podcast", "podcast"]);
    expect(progress).toEqual([0, 1, 2]);
    expect(podcast.noteId).toBe(note.id);
    expect(podcast.script).toHaveLength(4);
  });

  it("writes more segments for longer episodes, even without a usable outline", async () => {
    const engine = new FakeEngine();
    const base = engine.structured.bind(engine);
    const systems: string[] = [];
    engine.structured = async <T>(opts: StructuredOptions<T>) => {
      systems.push(opts.system ?? "");
      return opts.schemaName === "podcast_outline" ? ({ segments: [] } as T) : base(opts);
    };
    const podcast = await generatePodcastScript(engine, makeNote(), "long");
    expect(podcast.script).toHaveLength(16);
    expect(systems[1]).toMatch(/OPENING segment/);
    expect(systems[2]).toMatch(/do NOT greet/);
    expect(systems.at(-1)).toMatch(/FINAL segment/);
    expect(systems[1]).toMatch(/NOT an interview/);
  });

  it("splits long turns into sentence-sized pieces for local voices", () => {
    const text = "One two three. ".repeat(40).trim();
    const pieces = splitForSpeech(text, 100);
    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces.every((p) => p.length <= 100)).toBe(true);
    expect(pieces.join(" ")).toBe(text);
  });

  it("rejects an incomplete podcast response before saving it", async () => {
    const engine = new FakeEngine();
    engine.structured = async <T>() => ({ lines: [] }) as T;
    await expect(generatePodcastScript(engine, makeNote())).rejects.toMatchObject({
      message: expect.stringContaining("incomplete podcast script"),
    });
  });
});

describe("createNoteFromSources pipeline", () => {
  it("creates a note with blocks + title from a text source", async () => {
    const repo = new Repo(memoryStore());
    const engine = new FakeEngine();
    const id = await createNoteFromSources({
      repo,
      engine,
      inputs: [{ kind: "text", text: "some lecture text" }],
    });
    const note = await repo.getNote(id);
    expect(note).toBeTruthy();
    expect(note!.title).toBe("Photosynthesis Basics");
    expect(note!.blocks.length).toBeGreaterThan(0);
  });

  it("transcribes an audio source before writing notes", async () => {
    const repo = new Repo(memoryStore());
    const engine = new FakeEngine();
    const id = await createNoteFromSources({
      repo,
      engine,
      inputs: [{ kind: "audio", file: new Blob(["x"]), filename: "lecture.mp3" }],
    });
    const note = await repo.getNote(id);
    expect(note!.sourceText).toContain("transcript");
  });

  it("records per-file status and still succeeds when one source fails", async () => {
    const repo = new Repo(memoryStore());
    const engine = new FakeEngine();
    const jobs: string[][] = [];
    // A "url" source fails in Node (no DOMParser); the text source succeeds.
    const id = await createNoteFromSources({
      repo,
      engine,
      inputs: [
        { kind: "text", text: "good source" },
        { kind: "url", url: "https://example.com" },
      ],
      onProgress: (j) => jobs.push((j.files ?? []).map((f) => f.status)),
    });
    const note = await repo.getNote(id);
    expect(note).toBeTruthy();
    const finalStatuses = jobs.at(-1)!;
    expect(finalStatuses).toContain("done");
    expect(finalStatuses).toContain("error");
  });

  it("blank source produces an empty untitled note", async () => {
    const repo = new Repo(memoryStore());
    const engine = new FakeEngine();
    const id = await createNoteFromSources({
      repo,
      engine,
      inputs: [{ kind: "blank" }],
    });
    const note = await repo.getNote(id);
    expect(note!.title).toBe("Untitled Document");
    expect(note!.blocks).toHaveLength(0);
  });
});

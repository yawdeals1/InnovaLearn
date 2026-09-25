/* Generation tasks. Each takes an Engine (cloud or local — identical interface)
   and returns domain objects. Persistence is the caller's job. */

import type { Engine, ChatMessage, TokenHandler } from "../engine/types";
import { EngineError } from "../engine/types";
import type {
  Block,
  ChatTurn,
  Flashcard,
  Note,
  Podcast,
  QuizQuestion,
  QuizType,
} from "../types";
import { uuid, now } from "../ids";
import { markdownToBlocks, plainText, stripFence } from "../markdown";
import { newCardState } from "../study/fsrs";
import { joinWav } from "../audio/joinWav";
import { capTokens, chunkByTokens, estimateTokens } from "./chunk";
import {
  chatSystem,
  flashcardsSchema,
  flashcardsSystem,
  noteReduceSystem,
  noteSectionSystem,
  noteSystem,
  noteUser,
  PODCAST_PLAN,
  podcastOutlineSchema,
  podcastOutlineSystem,
  podcastSchema,
  podcastSystem,
  quizSchema,
  quizSystem,
  titleSystem,
  titleUser,
  topicsSchema,
  topicsSystem,
} from "../prompts";

/* Token budgets. Sized so a single request stays well under a low 30k-TPM
   free-tier key even after the model's own output. The engine layer adds 429
   backoff on top, so bigger docs just take longer — they never hard-fail. */
const NOTE_CHUNK_TOKENS = 6000; // input per map request
const STUDY_TOKENS = 8000; // grounding cap for cards/quiz/chat/podcast

/* Study tools are generated from the *notes* (like Turbo), which are far smaller
   than a raw transcript; fall back to raw source only for a note with no body. */
export function studyContent(note: Note): string {
  const body = plainText(note.blocks);
  const base = body.trim() ? body : note.sourceText;
  return capTokens(base, STUDY_TOKENS);
}

/* The text used to ground generation: prefer the raw source; fall back to the
   note body (e.g. a blank note the user wrote by hand). */
export function contentFor(note: Note): string {
  return note.sourceText?.trim() ? note.sourceText : plainText(note.blocks);
}

function cleanTitle(raw: string): string {
  const line = raw.replace(/["""]/g, "").split("\n")[0].trim();
  const words = line.split(/\s+/).slice(0, 8).join(" ");
  return words.replace(/[.,:;]+$/, "") || "Untitled Document";
}

/* ---- Notes -------------------------------------------------------------- */

export async function generateNoteBody(
  engine: Engine,
  sourceText: string,
  language = "English",
  onToken?: TokenHandler,
): Promise<Block[]> {
  const chunks = chunkByTokens(sourceText, NOTE_CHUNK_TOKENS, 150);

  // Small document: one streaming pass (unchanged behavior).
  if (chunks.length <= 1) {
    const md = await engine.complete(
      {
        system: noteSystem(language),
        messages: [{ role: "user", content: noteUser(sourceText) }],
        tier: "strong",
        temperature: 0.4,
        maxTokens: 8000,
      },
      onToken,
    );
    return markdownToBlocks(stripFence(md));
  }

  // Large document: MAP — notes per section (sequential to respect TPM limits).
  const parts: string[] = [];
  for (let i = 0; i < chunks.length; i++) {
    const md = await engine.complete({
      system: noteSectionSystem(language, i + 1, chunks.length),
      messages: [{ role: "user", content: noteUser(chunks[i]) }],
      tier: "strong",
      temperature: 0.4,
      maxTokens: 4000,
    });
    parts.push(stripFence(md).trim());
    onToken?.(md);
  }

  // REDUCE — merge into one coherent note if the combined notes fit a request;
  // otherwise keep the concatenated section notes (still complete, just longer).
  let combined = parts.join("\n\n");
  if (estimateTokens(combined) <= NOTE_CHUNK_TOKENS) {
    try {
      combined = stripFence(
        await engine.complete({
          system: noteReduceSystem(language),
          messages: [{ role: "user", content: combined }],
          tier: "strong",
          temperature: 0.3,
          maxTokens: 6000,
        }),
      );
    } catch {
      /* keep the mapped section notes as-is */
    }
  }
  return markdownToBlocks(combined);
}

export async function generateTitle(
  engine: Engine,
  text: string,
): Promise<string> {
  const t = await engine.complete({
    system: titleSystem,
    messages: [{ role: "user", content: titleUser(text) }],
    tier: "fast",
    temperature: 0.3,
    maxTokens: 30,
  });
  return cleanTitle(t);
}

/* ---- Flashcards (two-phase: topics, then cards) ------------------------- */

export async function generateFlashcards(
  engine: Engine,
  note: Note,
): Promise<Flashcard[]> {
  const content = studyContent(note);
  const topicsResult = await engine.structured<{ topics: string[] }>({
    system: topicsSystem,
    messages: [{ role: "user", content }],
    schema: topicsSchema as unknown as Record<string, unknown>,
    schemaName: "topics",
    tier: "fast",
  });
  const topics = Array.isArray(topicsResult?.topics)
    ? topicsResult.topics.filter((topic) => typeof topic === "string" && topic.trim())
    : [];
  const cardsResult = await engine.structured<{
    cards: { front: string; back: string; topic: string }[];
  }>({
    system: flashcardsSystem(topics.length ? topics : ["General"]),
    messages: [{ role: "user", content }],
    schema: flashcardsSchema as unknown as Record<string, unknown>,
    schemaName: "flashcards",
    tier: "strong",
  });
  const cards = Array.isArray(cardsResult?.cards)
    ? cardsResult.cards.filter(
        (card) => card && typeof card.front === "string" && card.front.trim() &&
          typeof card.back === "string" && card.back.trim(),
      )
    : [];
  if (cards.length === 0) {
    throw new EngineError("The AI returned no usable flashcards. Please try again.", "unknown");
  }
  return cards.map((c) => ({
    id: uuid(),
    noteId: note.id,
    front: c.front,
    back: c.back,
    topic: typeof c.topic === "string" && c.topic.trim() ? c.topic : "General",
    ...newCardState(),
  }));
}

/* ---- Quiz --------------------------------------------------------------- */

export interface QuizOptions {
  count?: number;
  difficulty?: "basic" | "intermediate" | "exam";
  types?: QuizType[];
}

export async function generateQuiz(
  engine: Engine,
  note: Note,
  opts: QuizOptions = {},
): Promise<QuizQuestion[]> {
  const count = opts.count ?? 8;
  const difficulty = opts.difficulty ?? "intermediate";
  const types = opts.types ?? ["mcq", "true_false", "fill_blank"];
  const content = studyContent(note);
  const result = await engine.structured<{
    questions: Omit<QuizQuestion, "id" | "noteId">[];
  }>({
    system: quizSystem({ count, difficulty, types }),
    messages: [{ role: "user", content }],
    schema: quizSchema as unknown as Record<string, unknown>,
    schemaName: "quiz",
    tier: "strong",
  });
  const questions = Array.isArray(result?.questions)
    ? result.questions.filter(
        (q) => q && ["mcq", "true_false", "fill_blank"].includes(q.type) &&
          typeof q.question === "string" && q.question.trim() &&
          Array.isArray(q.options) &&
(q.type === "mcq" ? q.options.length >= 2 : q.type === "true_false" ? q.options.length === 2 : q.options.length === 1) &&
          q.options.every((option) => typeof option === "string" && option.trim().length > 0) &&
          Number.isInteger(q.correctIndex) && q.correctIndex >= 0 &&
          q.correctIndex < q.options.length &&
          typeof q.explanation === "string" && q.explanation.trim().length > 0,
      )
    : [];
  if (questions.length === 0) {
    throw new EngineError("The AI returned no usable quiz questions. Please try again.", "unknown");
  }
  return questions.map((q) => ({
    ...q,
    topic: typeof q.topic === "string" && q.topic.trim() ? q.topic : "General",
    difficulty: ["basic", "intermediate", "exam"].includes(q.difficulty) ? q.difficulty : difficulty,
    id: uuid(),
    noteId: note.id,
  }));
}

/* ---- Chat --------------------------------------------------------------- */

export async function chatAnswer(
  engine: Engine,
  note: Note,
  history: ChatTurn[],
  question: string,
  onToken?: TokenHandler,
): Promise<string> {
  const messages: ChatMessage[] = [
    ...historyMessages(history),
    { role: "user" as const, content: question },
  ];
  return engine.complete(
    {
      system: chatSystem(note.title, studyContent(note)),
      messages,
      tier: "strong",
      temperature: 0.3,
    },
    onToken,
  );
}

/* A referenced-document turn persists a context block of up to ~24k chars in
   modelContent. Replaying every one verbatim on each follow-up would grow the
   request unboundedly with stale document context. Replay modelContent only
   while the running total stays under a budget; older turns fall back to their
   display content (the current question still carries its own full context). */
const MAX_HISTORY_CONTEXT_CHARS = 48_000;

function historyMessages(history: ChatTurn[]): ChatMessage[] {
  let used = 0;
  const out: ChatMessage[] = [];
  for (const h of history) {
    const withContext = h.modelContent ?? h.content;
    if (h.modelContent && used + withContext.length > MAX_HISTORY_CONTEXT_CHARS) {
      out.push({ role: h.role, content: h.content });
    } else {
      if (h.modelContent) used += withContext.length;
      out.push({ role: h.role, content: withContext });
    }
  }
  return out;
}

/* ---- Podcast ------------------------------------------------------------ */

type RawLine = { speaker: "host" | "guest"; text: string; spoken: string };

function isUsableLine(line: RawLine | null | undefined): line is RawLine {
  return (
    !!line &&
    (line.speaker === "host" || line.speaker === "guest") &&
    typeof line.text === "string" &&
    !!line.text.trim() &&
    typeof line.spoken === "string" &&
    !!line.spoken.trim()
  );
}

/* Episodes are written outline-first, then one segment per request, so the
   requested length is actually reached instead of being truncated by a single
   reply's output-token cap. Each segment sees the tail of the previous one to
   keep the conversation flowing. */
export async function generatePodcastScript(
  engine: Engine,
  note: Note,
  length: "short" | "medium" | "long" = "short",
  onProgress?: (completed: number, total: number) => void,
  signal?: AbortSignal,
): Promise<Podcast> {
  const content = studyContent(note);
  const plan = PODCAST_PLAN[length];

  let segments: { title: string; points: string[] }[] = [];
  try {
    const outline = await engine.structured<{ segments: { title: string; points: string[] }[] }>({
      system: podcastOutlineSystem(length),
      messages: [{ role: "user", content }],
      schema: podcastOutlineSchema as unknown as Record<string, unknown>,
      schemaName: "podcast_outline",
      tier: "strong",
      signal,
    });
    segments = (Array.isArray(outline?.segments) ? outline.segments : [])
      .filter((seg) => seg && typeof seg.title === "string" && seg.title.trim())
      .map((seg) => ({
        title: seg.title.trim(),
        points: Array.isArray(seg.points) ? seg.points.filter((p) => typeof p === "string" && p.trim()) : [],
      }))
      .slice(0, plan.segments);
  } catch (e) {
    if (signal?.aborted) throw e;
    if (e instanceof EngineError && e.kind !== "unknown") throw e;
    /* An unusable outline just means segments without a plan (below). */
  }
  if (segments.length === 0) {
    segments = Array.from({ length: plan.segments }, (_, i) => ({
      title: `Part ${i + 1} of ${plan.segments}`,
      points: [],
    }));
  }

  const outlineTitles = segments.map((seg) => seg.title);
  const script: RawLine[] = [];
  onProgress?.(0, segments.length);
  for (let i = 0; i < segments.length; i++) {
    const previous = script
      .slice(-8)
      .map((line) => `${line.speaker}: ${line.text}`)
      .join("\n");
    const user = previous
      ? `${content}\n\n--- THE CONVERSATION SO FAR ENDED WITH ---\n${previous}\n--- CONTINUE FROM HERE ---`
      : content;
    const { lines } = await engine.structured<{ lines: RawLine[] }>({
      system: podcastSystem(length, {
        index: i,
        total: segments.length,
        title: segments.length > 1 ? segments[i].title : "",
        points: segments[i].points,
        outline: outlineTitles,
      }),
      messages: [{ role: "user", content: user }],
      schema: podcastSchema as unknown as Record<string, unknown>,
      schemaName: "podcast",
      tier: "strong",
      temperature: 0.8,
      maxTokens: 8000,
      signal,
    });
    if (Array.isArray(lines)) script.push(...lines.filter(isUsableLine));
    onProgress?.(i + 1, segments.length);
  }

  if (script.length === 0) {
    throw new EngineError("The AI returned an incomplete podcast script. Please try again.", "unknown");
  }
  return { id: uuid(), noteId: note.id, length, script, createdAt: now() };
}

/* Local Kokoro silently truncates long inputs, so long turns are voiced in
   sentence-sized pieces and stitched back together. */
const LOCAL_TTS_CHARS = 300;

export function splitForSpeech(text: string, max = LOCAL_TTS_CHARS): string[] {
  const sentences = text.match(/[^.!?]+(?:[.!?]+["')\]]*|$)\s*/g) ?? [text];
  const pieces: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if (current && (current + sentence).length > max) {
      pieces.push(current.trim());
      current = "";
    }
    if (sentence.length > max) {
      // A single run-on sentence: break at commas / spaces.
      const words = sentence.split(/(?<=[,;:])\s+|\s+/);
      for (const word of words) {
        if (current && (current + " " + word).length > max) {
          pieces.push(current.trim());
          current = "";
        }
        current += (current ? " " : "") + word;
      }
    } else {
      current += sentence;
    }
  }
  if (current.trim()) pieces.push(current.trim());
  return pieces.length ? pieces : [text];
}

export const DEFAULT_VOICES = { host: "alloy", guest: "nova" } as const;

/* Synthesize each line with its speaker's voice and concatenate to one clip.
   Throws EngineError (kind "unsupported"/"model_missing") if the active engine
   has no TTS — the UI surfaces that cleanly. */
export async function synthesizePodcastAudio(
  engine: Engine,
  podcast: Podcast,
  voices: { host: string; guest: string } = DEFAULT_VOICES,
  signal?: AbortSignal,
  onProgress?: (completed: number, total: number) => void,
): Promise<Blob> {
  const local = engine.mode === "local";
  const parts: Blob[] = [];
  let done = 0;
  for (const line of podcast.script) {
    const text = line.spoken || line.text;
    for (const piece of local ? splitForSpeech(text) : [text]) {
      parts.push(
        await engine.tts(piece, {
          voice: voices[line.speaker],
          format: local ? "wav" : "mp3",
          signal,
        }),
      );
    }
    onProgress?.(++done, podcast.script.length);
  }
  if (local) return joinWav(parts);
  return new Blob(parts, { type: "audio/mpeg" });
}

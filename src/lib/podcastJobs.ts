/* Podcast generation runs here, outside any component, so it keeps going when
   the user switches tabs or leaves the note. The panel just subscribes to the
   job for its note and re-attaches (progress, result, error) when it remounts. */

import { useSyncExternalStore } from "react";
import type { Engine } from "./engine/types";
import type { Repo } from "./db";
import type { Note, Podcast } from "./types";
import { generatePodcastScript, synthesizePodcastAudio } from "./generation";

export interface PodcastJob {
  noteId: string;
  status: "script" | "audio" | "done" | "error";
  /* Script segments written, or voice lines recorded, depending on status. */
  progress: { completed: number; total: number } | null;
  /* The newest podcast this job produced (script first, then with audio). */
  podcast: Podcast | null;
  error: { phase: "script" | "audio"; cause: unknown } | null;
}

const jobs = new Map<string, PodcastJob>();
const listeners = new Set<() => void>();

function set(noteId: string, patch: Partial<PodcastJob>): void {
  const prev = jobs.get(noteId) ?? { noteId, status: "done", progress: null, podcast: null, error: null };
  jobs.set(noteId, { ...prev, ...patch });
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getPodcastJob(noteId: string): PodcastJob | undefined {
  return jobs.get(noteId);
}

export function isPodcastJobRunning(noteId: string): boolean {
  const s = jobs.get(noteId)?.status;
  return s === "script" || s === "audio";
}

export function usePodcastJob(noteId: string | undefined): PodcastJob | undefined {
  return useSyncExternalStore(subscribe, () => (noteId ? jobs.get(noteId) : undefined));
}

async function recordAudio(engine: Engine, repo: Repo | null, source: Podcast): Promise<void> {
  set(source.noteId, { status: "audio", progress: { completed: 0, total: source.script.length }, error: null });
  try {
    const audio = await synthesizePodcastAudio(engine, source, undefined, undefined, (completed, total) =>
      set(source.noteId, { progress: { completed, total } }),
    );
    const updated: Podcast = { ...source, audio, audioUrl: undefined };
    if (repo) await repo.putPodcast(updated);
    set(source.noteId, { status: "done", progress: null, podcast: updated });
  } catch (cause) {
    set(source.noteId, { status: "error", progress: null, error: { phase: "audio", cause } });
  }
}

/* Write a new script (and record it when the engine has voices). */
export function startPodcast(opts: {
  engine: Engine;
  repo: Repo | null;
  note: Note;
  length: Podcast["length"];
}): void {
  const { engine, repo, note, length } = opts;
  if (isPodcastJobRunning(note.id)) return;
  set(note.id, { status: "script", progress: null, error: null });
  void (async () => {
    let script: Podcast;
    try {
      script = await generatePodcastScript(engine, note, length, (completed, total) =>
        set(note.id, { progress: { completed, total } }),
      );
      if (repo) await repo.putPodcast(script);
      set(note.id, { podcast: script });
    } catch (cause) {
      set(note.id, { status: "error", progress: null, error: { phase: "script", cause } });
      return;
    }
    if (engine.capabilities().tts) await recordAudio(engine, repo, script);
    else set(note.id, { status: "done", progress: null });
  })();
}

/* (Re)record audio for an existing script. */
export function startPodcastAudio(opts: { engine: Engine; repo: Repo | null; podcast: Podcast }): void {
  if (isPodcastJobRunning(opts.podcast.noteId)) return;
  set(opts.podcast.noteId, { podcast: opts.podcast });
  void recordAudio(opts.engine, opts.repo, opts.podcast);
}

/* Test hook. */
export function resetPodcastJobs(): void {
  jobs.clear();
  listeners.forEach((l) => l());
}

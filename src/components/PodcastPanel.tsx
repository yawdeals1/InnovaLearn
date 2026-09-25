import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  Download,
  Loader2,
  Mic,
  Play,
  Sparkles,
} from "lucide-react";
import { useApp } from "../lib/app";
import { describeError, type ShownError } from "../lib/publik";
import { ErrorNotice } from "./PublikNotice";
import { contentFor } from "../lib/generation";
import { getPodcastJob, startPodcast, startPodcastAudio, usePodcastJob } from "../lib/podcastJobs";
import type { Note, Podcast } from "../lib/types";

type Length = Podcast["length"];

const LENGTHS: { key: Length; label: string }[] = [
  { key: "short", label: "Short · ~6 min" },
  { key: "medium", label: "Medium · ~15 min" },
  { key: "long", label: "Long · ~25 min" },
];

export default function PodcastPanel({ note }: { note: Note }) {
  const { repo, engine } = useApp();
  const job = usePodcastJob(note.id);

  const [loaded, setLoaded] = useState(false);
  const [stored, setStored] = useState<Podcast | null>(null);
  const [length, setLength] = useState<Length>("short");
  const [audioUrl, setAudioUrl] = useState<string | null>(null);

  // A running (or just-finished) background job is newer than what's stored.
  const podcast = job?.podcast ?? stored;
  const generating = job?.status === "script";
  const audioGenerating = job?.status === "audio";
  const scriptError =
    job?.status === "error" && job.error?.phase === "script"
      ? describeError(job.error.cause, "Something went wrong writing the script. Please try again.")
      : null;
  const audioError: ShownError | null =
    job?.status === "error" && job.error?.phase === "audio"
      ? describeError(job.error.cause, "Something went wrong recording the audio. Please try again.")
      : null;
  const audioProgress = audioGenerating ? job?.progress ?? null : null;
  const scriptProgress = generating ? job?.progress ?? null : null;

  useEffect(() => {
    if (!podcast?.audio) {
      setAudioUrl(null);
      return;
    }
    const url = URL.createObjectURL(podcast.audio);
    setAudioUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [podcast?.audio]);

  // Load the most recent podcast for this note whenever the note changes.
  useEffect(() => {
    setLoaded(false);
    setStored(null);
    if (!repo) return;
    let alive = true;
    (async () => {
      const list = await repo.podcastsFor(note.id);
      if (!alive) return;
      const latest = list.length
        ? [...list].sort((a, b) => b.createdAt - a.createdAt)[0]
        : null;
      setStored(latest);
      const current = getPodcastJob(note.id)?.podcast ?? latest;
      if (current) setLength(current.length);
      setLoaded(true);
    })();
    return () => {
      alive = false;
    };
  }, [repo, note.id]);

  const content = contentFor(note);
  const isEmpty = !content.trim();
  const ttsAvailable = engine?.capabilities().tts ?? false;
  const audioFormat = podcast?.audio?.type === "audio/wav" ? "WAV" : "MP3";
  const recordingLabel = audioProgress?.completed
    ? `Recording voices ${audioProgress.completed}/${audioProgress.total}…`
    : "Recording first voice…";
  const writingLabel = scriptProgress?.total
    ? `Writing the script ${scriptProgress.completed}/${scriptProgress.total}…`
    : "Planning the episode…";

  function handleGenerate() {
    if (!engine || generating || audioGenerating) return;
    startPodcast({ engine, repo, note, length });
  }

  function handleGenerateAudio() {
    if (!engine || !podcast || audioGenerating) return;
    startPodcastAudio({ engine, repo, podcast });
  }

  return (
    <div className="px-16 py-12">
      <div className="text-center">
        <h1 className="font-display text-4xl font-bold">
          ✨ Welcome to Podcasts ✨
        </h1>
        <p className="mt-2 text-ink-faint">
          Listen to your notes and bring them to life.
        </p>
      </div>

      {isEmpty ? (
        <div className="mx-auto mt-10 max-w-4xl rounded-card bg-callout-bg p-6">
          <div className="flex items-center gap-3">
            <AlertCircle className="size-5 text-callout-ink" />
            <span className="font-display font-bold">Document is empty!</span>
          </div>
          <p className="mt-3 pl-8 text-ink-dim">
            Add some notes to your document to generate a podcast. Podcasts
            are created based on the notes in your document.
          </p>
        </div>
      ) : !loaded ? (
        <div className="mt-16 flex justify-center text-ink-faint">
          <Loader2 className="size-6 animate-spin" />
        </div>
      ) : (
        <div className="mx-auto mt-10 max-w-3xl">
          <div className="flex flex-col items-center gap-4">
            <div className="flex items-center gap-2">
              {LENGTHS.map((l) => (
                <button
                  key={l.key}
                  onClick={() => setLength(l.key)}
                  disabled={generating || audioGenerating}
                  className={`rounded-full px-4 py-1.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                    length === l.key
                      ? "bg-accent text-white"
                      : "bg-card-hover text-ink-dim hover:text-ink"
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>

            {podcast ? (
              <button
                onClick={handleGenerate}
                disabled={!engine || generating || audioGenerating}
                className="flex items-center gap-2 rounded-xl border border-edge bg-card px-4 py-2 text-sm font-semibold text-ink-dim shadow-soft hover:text-ink disabled:cursor-not-allowed disabled:opacity-60"
              >
                {generating || audioGenerating ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Sparkles className="size-4" />
                )}
                {audioGenerating ? recordingLabel : generating ? writingLabel : ttsAvailable ? "Regenerate podcast" : "Regenerate script"}
              </button>
            ) : (
              <button
                onClick={handleGenerate}
                disabled={!engine || generating || audioGenerating}
                className={`flex items-center gap-2 rounded-xl px-6 py-3 font-display font-bold transition ${
                  engine && !generating && !audioGenerating
                    ? "bg-accent text-white hover:bg-accent-hover"
                    : "cursor-not-allowed bg-accent-softer text-ink-faint"
                }`}
              >
                {generating || audioGenerating ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Sparkles className="size-4" />
                )}
                {audioGenerating ? recordingLabel : generating ? writingLabel : ttsAvailable ? "Generate podcast" : "Generate script"}
              </button>
            )}

            {!engine && (
              <p className="text-sm text-ink-faint">
                <Link
                  to="/settings"
                  className="font-semibold text-accent hover:underline"
                >
                  Set up your engine in Settings
                </Link>{" "}
                first.
              </p>
            )}

            {(generating || audioGenerating) && (
              <p className="text-sm text-ink-faint">
                This keeps running in the background — feel free to switch tabs and come back.
              </p>
            )}

            {scriptError && (
              <div className="w-full">
                <ErrorNotice err={scriptError} />
              </div>
            )}
          </div>

          {podcast && (
            <>
              <div className="mt-10 flex flex-col gap-4">
                {podcast.script.map((line, i) => (
                  <div
                    key={i}
                    className={`flex items-start gap-3 ${
                      line.speaker === "guest" ? "flex-row-reverse" : ""
                    }`}
                  >
                    <div
                      className={`flex size-8 shrink-0 items-center justify-center rounded-full font-display text-xs font-bold ${
                        line.speaker === "host"
                          ? "bg-accent-soft text-accent"
                          : "bg-card-hover text-ink-dim"
                      }`}
                    >
                      {line.speaker === "host" ? "H" : "G"}
                    </div>
                    <div
                      className={`selectable max-w-[75%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-soft ${
                        line.speaker === "host"
                          ? "bg-accent-softer text-ink"
                          : "border border-edge bg-card text-ink"
                      }`}
                    >
                      {line.text}
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-8 rounded-card border border-edge bg-card p-5 shadow-soft">
                <div className="flex items-center gap-2">
                  <Play className="size-4.5 text-accent" />
                  <h3 className="font-display font-bold">Audio</h3>
                </div>

                {ttsAvailable || audioUrl ? (
                  <div className="mt-4 flex flex-col gap-3">
                    {!audioUrl && ttsAvailable && (
                      <button
                        onClick={handleGenerateAudio}
                        disabled={audioGenerating}
                        className={`flex w-fit items-center gap-2 rounded-xl px-5 py-2.5 font-display font-bold transition ${
                          !audioGenerating
                            ? "bg-accent text-white hover:bg-accent-hover"
                            : "cursor-not-allowed bg-accent-softer text-ink-faint"
                        }`}
                      >
                        {audioGenerating ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <Mic className="size-4" />
                        )}
                        {audioGenerating ? recordingLabel : "Generate audio"}
                      </button>
                    )}

                    <ErrorNotice err={audioError} />

                    {audioUrl && (
                      <div className="flex flex-col gap-3">
                        <audio
                          controls
                          src={audioUrl}
                          className="w-full"
                        />
                        <div className="flex items-center gap-2">
                          <a
                            href={audioUrl}
                            download={`${note.title || "podcast"}.${audioFormat.toLowerCase()}`}
                            className="flex w-fit items-center gap-2 rounded-xl border border-edge bg-card px-4 py-2 text-sm font-semibold text-ink-dim shadow-soft hover:text-ink"
                          >
                            <Download className="size-4" />
                            Download {audioFormat}
                          </a>
                          {ttsAvailable && (
                            <button
                              onClick={handleGenerateAudio}
                              disabled={audioGenerating}
                              className="flex items-center gap-2 rounded-xl border border-edge bg-card px-4 py-2 text-sm font-semibold text-ink-dim shadow-soft hover:text-ink disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {audioGenerating ? (
                                <Loader2 className="size-4 animate-spin" />
                              ) : (
                                <Mic className="size-4" />
                              )}
                              {audioGenerating ? recordingLabel : "Regenerate audio"}
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-ink-faint">
                    This engine cannot generate podcast audio. Add an OpenAI key in
                    Settings to create a playable podcast. The script is ready above.
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

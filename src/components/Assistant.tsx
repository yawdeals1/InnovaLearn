import { useEffect, useRef, useState } from "react";
import { ArrowUp, Paperclip, X } from "lucide-react";
import { useApp } from "../lib/app";
import { describeError, type ShownError } from "../lib/publik";
import { ErrorNotice } from "./PublikNotice";
import { chatAnswer, studyContent } from "../lib/generation";
import { ingest } from "../lib/ingest";
import { renderMarkdown } from "../lib/markdown";
import { uuid, now } from "../lib/ids";
import type { ChatTurn, Note } from "../lib/types";

interface Attachment {
  name: string;
  text: string;
}

function questionWithContext(
  question: string,
  attachments: Attachment[],
  references: Note[],
  currentNoteId: string,
): string {
  const sources = [
    ...attachments.map((a) => ({ name: a.name, text: a.text })),
    ...references
      .filter((n) => n.id !== currentNoteId)
      .map((n) => ({ name: n.title, text: studyContent(n) })),
  ];
  if (sources.length === 0) return question.trim();
  const perSourceChars = Math.floor(24_000 / sources.length);
  const context = sources
    .map((source) => `--- ${source.name} ---\n${source.text.slice(0, perSourceChars)}`)
    .join("\n\n");
  return `Use these referenced documents as context:\n\n${context}\n\n---\n\nQuestion: ${question.trim()}`;
}

/* Route a picked file to the right ingest extractor. Chat context is
   text-only, so audio/images aren't accepted here. */
async function fileToAttachment(file: File): Promise<Attachment> {
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  if (ext === "pdf") {
    return { name: file.name, text: (await ingest({ kind: "pdf", file, filename: file.name })).text };
  }
  if (ext === "docx") {
    return { name: file.name, text: (await ingest({ kind: "docx", file, filename: file.name })).text };
  }
  if (["txt", "md", "markdown", "text"].includes(ext) || file.type.startsWith("text/")) {
    return { name: file.name, text: await file.text() };
  }
  throw new Error(`Can't read "${file.name}". Attach a PDF, DOCX, TXT, or Markdown file.`);
}

/* Shared chat surface. `hero` = the full-page chat view; `panel` = the editor's
   collapsible side assistant. Streams tokens live and persists both turns. */
export default function Assistant({
  note,
  variant,
}: {
  note: Note;
  variant: "hero" | "panel";
}) {
  const { repo, engine, version } = useApp();
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [documents, setDocuments] = useState<Note[]>([note]);
  const [streaming, setStreaming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ShownError | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    repo?.chatFor(note.id).then(setTurns);
  }, [repo, note.id]);

  useEffect(() => {
    let alive = true;
    setDocuments([note]);
    repo?.listNotes().then((notes) => {
      if (alive) setDocuments(notes.some((n) => n.id === note.id) ? notes : [note, ...notes]);
    });
    return () => { alive = false; };
  }, [repo, note.id, version]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [turns, streaming]);

  async function send(question: string, attachments: Attachment[] = [], references: Note[] = []) {
    if (!question.trim() || busy) return;
    setErr(null);
    if (!engine) {
      setErr({ message: "Set up your engine in Settings first (pick publik API, Local, or add a key).", action: null });
      return;
    }
    /* The turn we store/show is what the user typed plus a chip line naming any
       attachments; the model additionally receives the attached text inline. */
    const labels = [
      ...attachments.map((a) => `📎 ${a.name}`),
      ...references.map((n) => `@${n.title}`),
    ];
    const displayContent = labels.length
      ? `${question.trim()}\n\n${labels.join("  ")}`
      : question.trim();
    const modelQuestion = questionWithContext(question, attachments, references, note.id);
    const userTurn: ChatTurn = {
      id: uuid(),
      noteId: note.id,
      role: "user",
      content: displayContent,
      ...(modelQuestion !== displayContent ? { modelContent: modelQuestion } : {}),
      at: now(),
    };
    const history = [...turns];
    setTurns([...history, userTurn]);
    await repo?.putChat(userTurn);
    setBusy(true);
    setStreaming("");
    try {
      let acc = "";
      const full = await chatAnswer(engine, note, history, modelQuestion, (d) => {
        acc += d;
        setStreaming(acc);
      });
      const asst: ChatTurn = {
        id: uuid(),
        noteId: note.id,
        role: "assistant",
        content: full || acc,
        at: now(),
      };
      await repo?.putChat(asst);
      setTurns((t) => [...t, asst]);
    } catch (e) {
      setErr(describeError(e));
    } finally {
      setStreaming(null);
      setBusy(false);
    }
  }

  const hasConversation = turns.length > 0 || streaming !== null;

  return (
    <div className="flex h-full flex-col">
      {variant === "hero" && !hasConversation ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 px-8">
          <div className="text-center">
            <h1 className="font-display text-5xl font-bold">Ask InnovaLearn</h1>
            <p className="mt-3 text-lg text-ink-dim">
              Ask me anything about the source material.
            </p>
          </div>
          <div className="w-full max-w-2xl">
            <ErrorNotice err={err} compact />
            <ChatInput key={note.id} onSend={send} busy={busy} documents={documents} />
          </div>
        </div>
      ) : variant === "panel" && !hasConversation ? (
        <>
          <div className="flex flex-1 flex-col items-center justify-center gap-2 px-8 text-center">
            <h2 className="font-display text-3xl font-bold">Ask InnovaLearn</h2>
            <p className="text-ink-dim">
              I can work with you on your doc and answer any questions!
            </p>
          </div>
          <div className="p-4">
            <ErrorNotice err={err} compact />
            <ChatInput key={note.id} onSend={send} busy={busy} documents={documents} />
          </div>
        </>
      ) : (
        <>
          <div
            ref={scrollRef}
            className={`flex-1 space-y-4 overflow-y-auto ${
              variant === "hero" ? "px-8 py-6" : "p-4"
            }`}
          >
            <div className={variant === "hero" ? "mx-auto max-w-2xl space-y-4" : "space-y-4"}>
              {turns.map((t) => (
                <Bubble key={t.id} turn={t} />
              ))}
              {streaming !== null && (
                <Bubble
                  turn={{
                    id: "stream",
                    noteId: note.id,
                    role: "assistant",
                    content: streaming || "…",
                    at: 0,
                  }}
                />
              )}
            </div>
          </div>
          <div className={variant === "hero" ? "mx-auto w-full max-w-2xl px-8 pb-6" : "p-4"}>
            <ErrorNotice err={err} compact />
            <ChatInput key={note.id} onSend={send} busy={busy} documents={documents} />
          </div>
        </>
      )}
    </div>
  );
}

function Bubble({ turn }: { turn: ChatTurn }) {
  if (turn.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl bg-accent px-4 py-2.5 text-sm text-white">
          {turn.content}
        </div>
      </div>
    );
  }
  return (
    <div
      className="prose-innova max-w-none text-sm leading-relaxed text-ink"
      dangerouslySetInnerHTML={{ __html: renderMarkdown(turn.content) }}
    />
  );
}

interface Mention {
  start: number;
  end: number;
  query: string;
}

function mentionAt(value: string, cursor: number): Mention | null {
  const match = /(^|\s)@([^\s@]*)$/.exec(value.slice(0, cursor));
  return match
    ? { start: match.index + match[1].length, end: cursor, query: match[2] }
    : null;
}

function ChatInput({
  onSend,
  busy,
  documents,
}: {
  onSend: (q: string, attachments: Attachment[], references: Note[]) => void;
  busy: boolean;
  documents: Note[];
}) {
  const [value, setValue] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [references, setReferences] = useState<Note[]>([]);
  const [mention, setMention] = useState<Mention | null>(null);
  const [activeMention, setActiveMention] = useState(0);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [attaching, setAttaching] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const mentionRef = useRef<Mention | null>(null);
  mentionRef.current = mention;
  const matches = mention
    ? documents.filter((n) =>
        !references.some((selected) => selected.id === n.id) &&
        n.title.toLowerCase().includes(mention.query.toLowerCase()),
      ).slice(0, 6)
    : [];

  function selectReference(selected: Note) {
    if (!mention) return;
    setReferences((current) => [...current, selected]);
    setValue((current) => current.slice(0, mention.start) + current.slice(mention.end));
    setMention(null);
    textareaRef.current?.focus();
  }

  /* The mention is only valid while the caret sits at the end of the @-token.
     Arrow keys / mouse moves change the caret without firing onChange, so
     recompute it on keyup/selection. If the mention moved or vanished, reset
     the keyboard highlight; if it's unchanged (e.g. arrow through the results
     list), leave activeMention alone so ArrowDown/ArrowUp still work. */
  function recomputeMention() {
    const el = textareaRef.current;
    if (!el) return;
    const next = mentionAt(el.value, el.selectionStart);
    const current = mentionRef.current;
    if (current === next) return;
    if (!next || !current || current.start !== next.start || current.end !== next.end) {
      setActiveMention(0);
    }
    setMention(next);
  }

  function submit() {
    if ((!value.trim() && attachments.length === 0) || busy) return;
    if (!value.trim()) return; // need a question alongside any attachments
    onSend(value, attachments, references);
    setValue("");
    setAttachments([]);
    setReferences([]);
    setMention(null);
    setAttachError(null);
  }

  async function onPickFiles(files: FileList | null) {
    if (!files?.length) return;
    setAttachError(null);
    setAttaching(true);
    try {
      const added: Attachment[] = [];
      for (const file of Array.from(files)) {
        try {
          added.push(await fileToAttachment(file));
        } catch (e) {
          setAttachError(e instanceof Error ? e.message : `Couldn't read ${file.name}.`);
        }
      }
      if (added.length) setAttachments((a) => [...a, ...added]);
    } finally {
      setAttaching(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <div className="rounded-2xl border border-edge bg-card p-3 shadow-soft">
      {(attachments.length > 0 || references.length > 0 || attachError) && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {references.map((reference) => (
            <span key={reference.id} className="flex items-center gap-1 rounded-lg bg-accent-softer px-2 py-1 text-xs text-ink-dim">
              <span className="font-bold text-accent">@</span>
              <span className="max-w-[160px] truncate">{reference.title}</span>
              <button
                type="button"
                onClick={() => setReferences((list) => list.filter((n) => n.id !== reference.id))}
                aria-label={`Remove reference ${reference.title}`}
                className="hover:text-ink"
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
          {attachments.map((a, i) => (
            <span
              key={i}
              className="flex items-center gap-1 rounded-lg bg-accent-softer px-2 py-1 text-xs text-ink-dim"
            >
              <Paperclip className="size-3" />
              <span className="max-w-[160px] truncate">{a.name}</span>
              <button
                onClick={() => setAttachments((list) => list.filter((_, j) => j !== i))}
                className="hover:text-ink"
                aria-label={`Remove ${a.name}`}
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
          {attachError && <span className="text-xs text-danger-ink">{attachError}</span>}
        </div>
      )}
      <div className="relative">
        {mention && (
          <div id="document-mentions" role="listbox" aria-label="Reference a document" className="absolute bottom-full left-0 right-0 z-20 mb-2 max-h-56 overflow-y-auto rounded-xl border border-edge bg-card p-1 shadow-modal">
            {matches.length ? matches.map((match, index) => (
              <button
                key={match.id}
                type="button"
                role="option"
                aria-selected={index === activeMention}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => selectReference(match)}
                className={`block w-full truncate rounded-lg px-3 py-2 text-left text-sm ${index === activeMention ? "bg-accent-softer text-ink" : "text-ink-dim hover:bg-card-hover"}`}
              >
                {match.title}
              </button>
            )) : (
              <p className="px-3 py-2 text-sm text-ink-faint">No matching documents</p>
            )}
          </div>
        )}
        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setMention(mentionAt(e.target.value, e.target.selectionStart));
            setActiveMention(0);
          }}
          onKeyDown={(e) => {
            if (mention && e.key === "ArrowDown") {
              e.preventDefault();
              if (matches.length) setActiveMention((index) => Math.min(index + 1, matches.length - 1));
            } else if (mention && e.key === "ArrowUp") {
              e.preventDefault();
              setActiveMention((index) => Math.max(index - 1, 0));
            } else if (mention && e.key === "Escape") {
              e.preventDefault();
              setMention(null);
            } else if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (mention && matches.length) selectReference(matches[activeMention]);
              else submit();
            }
          }}
          onKeyUp={recomputeMention}
          onSelect={recomputeMention}
          aria-expanded={mention !== null}
          aria-controls={mention ? "document-mentions" : undefined}
          placeholder="Type a question here or type '@' to reference documents..."
          className="w-full resize-none bg-transparent px-1 py-1 text-sm outline-none placeholder:text-ink-faint"
        />
      </div>
      <input
        ref={fileRef}
        type="file"
        accept=".pdf,.docx,.txt,.md,.markdown,text/*"
        multiple
        hidden
        onChange={(e) => void onPickFiles(e.target.files)}
      />
      <div className="mt-2 flex items-center justify-between">
        <button
          onClick={() => fileRef.current?.click()}
          disabled={attaching}
          className="p-1.5 text-accent hover:opacity-80 disabled:opacity-50"
          aria-label="Attach a document"
          title="Attach a PDF, DOCX, TXT, or Markdown file"
        >
          <Paperclip className="size-4.5" />
        </button>
        <div className="flex items-center gap-2">
          <button
            onClick={submit}
            disabled={busy}
            className="rounded-xl bg-accent-softer p-2 text-ink-dim hover:text-ink disabled:opacity-50"
            aria-label="Send"
          >
            <ArrowUp className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

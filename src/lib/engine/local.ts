/* Ollama implementation of the Engine interface. Downloaded models run on
   the user's machine; Ollama Cloud model tags send prompts to Ollama.

   Speech-to-text has no local backend yet. Podcast voices use Kokoro in a
   dedicated worker and download the model on first use. */

import type {
  ChatMessage,
  CompletionOptions,
  Engine,
  EngineCapabilities,
  StructuredOptions,
  TokenHandler,
  TranscriptResult,
  TtsOptions,
} from "./types";
import { EngineError } from "./types";
import { kokoroSpeech } from "./kokoro";

const DEFAULT_BASE_URL = "http://localhost:11434";
/* qwen2.5:3b — a ~1.9 GB download that runs on modest laptops and is
   reliably good at JSON structured output. Chosen as the default because it's
   the friendliest first-run experience for a non-technical user who picks the
   local engine; power users can point at a larger model in Settings. */
const DEFAULT_MODEL = "qwen2.5:3b";

export class LocalEngine implements Engine {
  readonly mode = "local" as const;

  private readonly baseUrl: string;
  private readonly model: string;

  constructor(baseUrl?: string, model?: string) {
    this.baseUrl = (baseUrl ?? DEFAULT_BASE_URL).replace(/\/$/, "");
    this.model = model ?? DEFAULT_MODEL;
  }

  capabilities(): EngineCapabilities {
    return { chat: true, transcription: false, tts: true, embeddings: true };
  }

  async complete(opts: CompletionOptions, onToken?: TokenHandler): Promise<string> {
    const res = await this.post("/api/chat", {
      model: this.model,
      messages: buildMessages(opts),
      stream: true,
      options: buildOptions(opts),
    }, opts.signal);

    if (!res.body) throw new EngineError("Ollama returned an empty stream.", "unknown");
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let full = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const json = JSON.parse(trimmed);
          if (json.error) throw new EngineError(String(json.error), "unknown");
          const delta: string | undefined = json.message?.content;
          if (delta) {
            full += delta;
            onToken?.(delta);
          }
        } catch (error) {
          if (error instanceof EngineError) throw error;
          /* malformed line; skip it */
        }
      }
    }
    if (!full.trim()) throw new EngineError("Ollama returned an empty answer. Please try again.", "unknown");
    return full;
  }

  async structured<T>(opts: StructuredOptions<T>): Promise<T> {
    const schemaInstruction =
      `Respond ONLY with a single JSON object that satisfies this JSON Schema ` +
      `(no prose, no markdown fences, no explanation):\n${JSON.stringify(opts.schema)}`;
    const system = opts.system ? `${opts.system}\n\n${schemaInstruction}` : schemaInstruction;

    const messages = [
      { role: "system", content: system },
      ...(opts.messages as ChatMessage[])
        .filter((m) => m.role !== "system")
        .map((m) => ({ role: m.role, content: m.content })),
    ];

    const res = await this.post("/api/chat", {
      model: this.model,
      messages,
      stream: false,
      // Ollama Cloud does not enforce structured output. Ask for JSON in the
      // prompt and parse its common fenced response instead.
      ...(this.model.endsWith("-cloud") ? {} : { format: opts.schema }),
      options: { temperature: 0, ...buildOptions(opts) },
    }, opts.signal);

    const json = await res.json();
    const content: string | undefined = json.message?.content;
    if (!content) {
      throw new EngineError("Ollama returned no content for structured output.", "unknown");
    }
    try {
      return parseStructuredJson(content) as T;
    } catch {
      throw new EngineError(
        "Ollama returned invalid structured output. Try again or choose a different local model in Settings.",
        "unknown",
      );
    }
  }

  async transcribe(_audio: Blob, _signal?: AbortSignal): Promise<TranscriptResult> {
    // whisper.cpp isn't wired up yet, and there's no setting anywhere to
    // point InnovaLearn at a self-hosted Whisper server — don't suggest one.
    throw new EngineError(
      "Local mode can't transcribe audio yet. Add an OpenAI key in Settings — InnovaLearn uses OpenAI's Whisper API automatically, nothing else to connect.",
      "model_missing",
    );
  }

  async tts(text: string, opts: TtsOptions): Promise<Blob> {
    return kokoroSpeech(text, opts);
  }

  async embed(texts: string[], signal?: AbortSignal): Promise<number[][]> {
    const results: number[][] = [];
    for (const text of texts) {
      const res = await this.post("/api/embeddings", { model: "nomic-embed-text", prompt: text }, signal);
      const json = await res.json();
      results.push(json.embedding as number[]);
    }
    return results;
  }

  async validate(): Promise<void> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/api/tags`, { method: "GET" });
    } catch {
      throw unreachable(this.baseUrl);
    }
    if (!res.ok) throw await responseError(res);
  }

  private async post(path: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<Response> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") throw err;
      throw unreachable(this.baseUrl);
    }
    if (!res.ok) throw await responseError(res);
    return res;
  }
}

function buildMessages(opts: CompletionOptions): Array<{ role: string; content: string }> {
  const out: Array<{ role: string; content: string }> = [];
  if (opts.system) out.push({ role: "system", content: opts.system });
  for (const m of opts.messages as ChatMessage[]) {
    out.push({ role: m.role, content: m.content });
  }
  return out;
}

function parseStructuredJson(content: string): unknown {
  const trimmed = content.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    // Some Ollama Cloud models add a sentence around their JSON object.
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start !== -1 && end > start) return JSON.parse(candidate.slice(start, end + 1));
    throw new SyntaxError("No JSON object in Ollama response");
  }
}

function buildOptions(opts: CompletionOptions): Record<string, number> {
  const options: Record<string, number> = {};
  if (opts.temperature !== undefined) options.temperature = opts.temperature;
  if (opts.maxTokens !== undefined) options.num_predict = opts.maxTokens;
  return options;
}

function unreachable(baseUrl: string): EngineError {
  return new EngineError(
    `Ollama not reachable at ${baseUrl}. Start Ollama or switch to a cloud key.`,
    "model_missing",
  );
}

async function responseError(res: Response): Promise<EngineError> {
  let message = `Ollama request failed (HTTP ${res.status}).`;
  try {
    const body = await res.json();
    if (typeof body.error === "string" && body.error.trim()) message = body.error;
  } catch {
    /* keep the status message */
  }
  return new EngineError(message, res.status === 404 ? "model_missing" : "unknown");
}

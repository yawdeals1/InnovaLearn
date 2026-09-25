// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Repo } from "../lib/db";
import { memoryStore } from "../lib/db/memory";
import type { CompletionOptions, Engine } from "../lib/engine/types";
import type { Note } from "../lib/types";

vi.mock("../lib/app", () => ({ useApp: vi.fn() }));

import { useApp } from "../lib/app";
import Assistant from "./Assistant";

function note(id: string, title: string, sourceText: string): Note {
  return { id, title, sourceKind: "text", sourceText, blocks: [], createdAt: 1, updatedAt: 1, lastOpenedAt: 1 };
}

beforeEach(() => {
  Element.prototype.scrollTo = vi.fn();
});

describe("chat document references", () => {
  it("shows matching documents and sends their content with the question", async () => {
    const repo = new Repo(memoryStore());
    const current = note("current", "Current note", "Current note content");
    const reference = note("reference", "Reference guide", "Referenced material about databases");
    await repo.putNote(current);
    await repo.putNote(reference);
    const complete = vi.fn(async (_opts: CompletionOptions) => "Answer");
    const engine = {
      mode: "local", capabilities: () => ({ chat: true, transcription: false, tts: false, embeddings: false }),
      complete,
    } as unknown as Engine;
    vi.mocked(useApp).mockReturnValue({
      repo, engine, prefs: { mode: "local", onboarded: true, language: "English" },
      ready: true, dataError: null, version: 0, bump: vi.fn(), reloadEngine: vi.fn(), savePrefs: vi.fn(),
      continueOffline: vi.fn(),
    });

    render(<Assistant note={current} variant="hero" />);
    const user = userEvent.setup();
    const input = screen.getByPlaceholderText(/reference documents/);
    await user.type(input, "Compare @Ref");
    await user.click(await screen.findByRole("option", { name: "Reference guide" }));
    expect(screen.getByRole("button", { name: "Remove reference Reference guide" })).toBeTruthy();
    await user.type(input, "key ideas");
    await user.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => expect(complete).toHaveBeenCalled());
    const request = complete.mock.calls[0]![0];
    expect(request.messages.at(-1)!.content).toContain("Referenced material about databases");
    expect(request.messages.at(-1)!.content).toContain("Compare key ideas");
    const history = await repo.chatFor(current.id);
    expect(history[0]!.modelContent).toContain("Referenced material about databases");
  });
});

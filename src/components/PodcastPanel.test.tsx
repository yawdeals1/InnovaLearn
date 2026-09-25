// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { Repo } from "../lib/db";
import { memoryStore } from "../lib/db/memory";
import type { Engine } from "../lib/engine/types";
import type { Note } from "../lib/types";

vi.mock("../lib/app", () => ({ useApp: vi.fn() }));
import { useApp } from "../lib/app";
import PodcastPanel from "./PodcastPanel";
import { resetPodcastJobs } from "../lib/podcastJobs";

const note: Note = {
  id: "note-1", title: "Biology", sourceKind: "text", sourceText: "Photosynthesis converts light into energy.",
  blocks: [], createdAt: 1, updatedAt: 1, lastOpenedAt: 1,
};

function setup(ttsAvailable: boolean, tts = vi.fn(async () => new Blob(["mp3 bytes"], { type: "audio/mpeg" }))) {
  const repo = new Repo(memoryStore());
  const engine = {
    mode: "cloud",
    capabilities: () => ({ chat: true, transcription: true, tts: ttsAvailable, embeddings: true }),
    structured: vi.fn(async ({ schemaName }: { schemaName: string }) =>
      schemaName === "podcast_outline"
        ? { segments: [{ title: "Intro", points: ["Light"] }] }
        : { lines: [{ speaker: "host", text: "Hello", spoken: "Hello" }] }),
    tts,
  } as unknown as Engine;
  vi.mocked(useApp).mockReturnValue({
    repo, engine, prefs: { mode: "cloud", onboarded: true, language: "English" },
    ready: true, dataError: null, version: 0, bump: vi.fn(), reloadEngine: vi.fn(), savePrefs: vi.fn(),
    continueOffline: vi.fn(),
  });
  return { repo, tts };
}

beforeEach(() => {
  // Node cannot structuredClone jsdom's Blob, unlike browser IndexedDB.
  vi.stubGlobal("structuredClone", (value: unknown) => value);
  URL.createObjectURL = vi.fn(() => "blob:podcast-test");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => { resetPodcastJobs(); cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("podcast generation", () => {
  it("generates and stores playable audio in one click, then restores it on remount", async () => {
    const { repo, tts } = setup(true);
    const user = userEvent.setup();
    const view = render(<MemoryRouter><PodcastPanel note={note} /></MemoryRouter>);
    await user.click(await screen.findByRole("button", { name: "Generate podcast" }));
    await waitFor(() => expect(tts).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(document.querySelector("audio")?.getAttribute("src")).toBe("blob:podcast-test"));
    const saved = await repo.podcastsFor(note.id);
    expect(saved[0]?.audio).toBeInstanceOf(Blob);
    expect(saved[0]?.audioUrl).toBeUndefined();
    view.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:podcast-test");
    render(<MemoryRouter><PodcastPanel note={note} /></MemoryRouter>);
    await waitFor(() => expect(document.querySelector("audio")?.getAttribute("src")).toBe("blob:podcast-test"));
  });

  it("calls the action a script when the engine has no voices", async () => {
    const { tts } = setup(false);
    render(<MemoryRouter><PodcastPanel note={note} /></MemoryRouter>);
    await userEvent.setup().click(await screen.findByRole("button", { name: "Generate script" }));
    expect(await screen.findByText("Hello")).toBeTruthy();
    expect(tts).not.toHaveBeenCalled();
    expect(screen.getByText(/cannot generate podcast audio/)).toBeTruthy();
  });

  it("keeps recording after the panel unmounts and shows the result on return", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const tts = vi.fn(async () => {
      await gate;
      return new Blob(["mp3 bytes"], { type: "audio/mpeg" });
    });
    const { repo } = setup(true, tts);
    const user = userEvent.setup();
    const view = render(<MemoryRouter><PodcastPanel note={note} /></MemoryRouter>);
    await user.click(await screen.findByRole("button", { name: "Generate podcast" }));
    await waitFor(() => expect(tts).toHaveBeenCalledTimes(1));
    view.unmount(); // user switches tabs mid-recording

    render(<MemoryRouter><PodcastPanel note={note} /></MemoryRouter>);
    expect((await screen.findAllByText(/Recording/)).length).toBeGreaterThan(0);
    release();
    await waitFor(() => expect(document.querySelector("audio")?.getAttribute("src")).toBe("blob:podcast-test"));
    expect((await repo.podcastsFor(note.id))[0]?.audio).toBeInstanceOf(Blob);
    expect(tts).toHaveBeenCalledTimes(1);
  });
});

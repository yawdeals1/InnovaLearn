# InnovaLearn

Study. Understand. Remember.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="src/assets/branding/innovalearn-logo-dark.svg" />
  <img alt="InnovaLearn logo and tagline" src="src/assets/branding/innovalearn-logo.svg" width="600" />
</picture>

## Overview

InnovaLearn is a local-first AI study application that turns learning material into notes, flashcards, quizzes, and study chat. The Electron desktop app is the primary packaged experience. It runs a small Node server on your computer for local file processing, YouTube extraction, Ollama management, and provider proxying. Study data stays in a local IndexedDB database.

InnovaLearn is a fork of [NitroAI](https://github.com/Blueturboguy07/NitroAI). The upstream project's source and Git history remain credited; this fork changes the application branding and keeps its architecture and study features.

## Features

- Ingest documents, web pages, videos, recordings, and plain text.
- Generate study notes, spaced repetition flashcards, and quizzes.
- Ask questions in study chat using your material as context.
- Create podcast content where supported by the selected AI provider.
- Keep study history and preferences locally; export notes from Settings.
- Choose local Ollama, your own OpenAI or Anthropic key, or the optional publik API integration when a build has an app token.

## Supported content types

PDF, DOCX, TXT, Markdown, website links, YouTube links (with `yt-dlp` through the local server where needed), and audio files with supported transcription providers.

## Notes

The note editor supports structured blocks, Markdown and math rendering, and export. Source material can be turned into notes with the configured AI engine.

## Flashcards

Generate flashcards from notes and review them with the existing spaced repetition workflow.

## Quizzes

Generate and answer quizzes based on your notes and source material.

## Study chat

Ask questions about a note or its source material. Chat uses the selected AI provider and existing local study context.

## AI providers

- **Ollama:** Run supported models locally on your device.
- **OpenAI and Anthropic:** Use your own API key, stored on this computer.
- **publik API:** Available only in builds configured with `PUBLIK_APP_TOKEN`, after the first-run disclosure and consent. It sends prompts through publik's service and may involve charges. A normal fork build without that token offers local AI and your own key.

Provider choice does not create an InnovaLearn account or move the study database to a remote service.

## Local AI with Ollama

Choose **Fully local** during setup or in Settings. On Windows, install [Ollama](https://ollama.com/download) first; the upstream automatic Ollama setup is currently aimed at macOS. Podcasts use Kokoro voices on the computer. The first recording downloads the Kokoro model, and later recordings can use the cached model. Local audio transcription still requires an external provider.

## Installation

Use Node.js 20.19 or later (Node 22 LTS is suitable). From this repository:

```bash
npm ci
npm run app
```

This builds the React app and launches the Electron desktop shell. Windows PowerShell users with script execution disabled can use `npm.cmd` in place of `npm`.

No InnovaLearn installers are published from this fork yet. Build an installer locally using the commands below.

## Development setup

```bash
npm ci
npm run dev        # Vite development UI at http://localhost:1420
npm run build
npm run serve      # Built UI + local Node helpers at http://localhost:4180
npm run typecheck
npm test
```

The Vite UI can run in a browser for development. The Electron app and `npm run serve` run the local Node server used by desktop features. Browser-only behavior can differ for native helpers.

## Desktop application

```bash
npm run app          # Build and launch Electron
npm run app:nobuild  # Launch Electron using an existing dist/ build
```

The Electron process starts the local server, opens InnovaLearn, and stops the server and any Ollama process it started when the app exits. The server binds to localhost. The packaged product name is **InnovaLearn** and its application identifier is `com.innovalearn.app`.

## Project structure

```text
src/                    React, TypeScript, study UI, ingestion, generation, providers, IndexedDB
server/                 Local Node server, Ollama, yt-dlp, and optional publik proxy
electron/               Primary desktop shell
build-resources/        Electron installer icon and signing resources
src/assets/branding/    InnovaLearn SVG branding
src-tauri/              Existing optional Tauri implementation
public/                 Browser favicon
.github/workflows/      Desktop build workflow
```

## Local storage

Notes and other study records use IndexedDB. Existing database and browser localStorage names still contain `nitroai` so prior local data and preferences remain compatible at the same origin. API keys remain in the existing local key storage. This fork does not add a hosted database or synchronization.

The Windows desktop app uses `%APPDATA%\innovalearn` and `http://127.0.0.1:41763` for its browser storage. Close an installed InnovaLearn window before launching `npm run app` from this repository. The desktop app now stops with an error if that port is occupied; it will not open a separate, empty workspace on another port. A browser opened through `npm run dev` has its own browser profile and origin, so its notes are separate from the desktop app.

Changing the Electron product name and app identifier can create a new operating-system application data directory. Existing NitroAI desktop data is not deleted or migrated automatically. Back up or export it before switching installations; a future migration should be tested separately. The optional publik credential keeps its existing `publik/apps/nitroai.json` filename and upstream app slug for provider compatibility.

## Configuration

Open Settings to choose a provider, set your own key, select a local model, change the theme, and export data. Never commit API keys. `PUBLIK_APP_TOKEN` is optional for builds registered with publik. Without it, use local Ollama or your own provider key.

## Building the app

```bash
npm run build       # TypeScript + Vite output
npm run dist:win    # Windows NSIS installer
npm run dist:mac    # macOS DMGs, on macOS
```

Installers are written to `release/` as `InnovaLearn-Setup-Windows.exe` or `InnovaLearn-mac-<arch>.dmg`. Platform signing and notarization require the builder's existing optional certificate environment variables. The GitHub release workflow also needs to run from the InnovaLearn fork to attach fork-built installers.

## License

InnovaLearn remains licensed under [AGPL-3.0-or-later](LICENSE). Preserve the upstream license, copyright notices, attribution, and source availability obligations when distributing modified builds.

## Credits

Original NitroAI project and contributors: [Blueturboguy07/NitroAI](https://github.com/Blueturboguy07/NitroAI). InnovaLearn branding and fork changes build on that work.

## Upstream project

The upstream repository is [NitroAI](https://github.com/Blueturboguy07/NitroAI). This fork retains its Git history. Upstream release downloads, signing status, and publik registration do not automatically apply to InnovaLearn.

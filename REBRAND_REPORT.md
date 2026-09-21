# InnovaLearn rebrand report

## 1. Summary

Cloned the upstream repository with all 40 existing commits, rebranded the local-first React, TypeScript, Vite, Electron, and Node application, and kept its study engine and local data behavior. The original remote is now named upstream. A hosted GitHub fork was not created because the available GitHub CLI login is invalid.

## 2. Files modified

- `.github/workflows/release.yml`
- `README.md`
- `build-resources/icon.png`
- `docs/UI-SPEC.md`
- `electron-builder.cjs`
- `electron/main.mjs`
- `index.html`
- `package-lock.json`
- `package.json`
- `scripts/afterPack.cjs`
- `server/httpServer.mjs`
- `server/ollama.mjs`
- `server/publik.mjs`
- `server/standalone.mjs`
- `server/ytdlp.mjs`
- `src-tauri/icons/128x128.png`
- `src-tauri/icons/128x128@2x.png`
- `src-tauri/icons/32x32.png`
- `src-tauri/icons/Square107x107Logo.png`
- `src-tauri/icons/Square142x142Logo.png`
- `src-tauri/icons/Square150x150Logo.png`
- `src-tauri/icons/Square284x284Logo.png`
- `src-tauri/icons/Square30x30Logo.png`
- `src-tauri/icons/Square310x310Logo.png`
- `src-tauri/icons/Square44x44Logo.png`
- `src-tauri/icons/Square71x71Logo.png`
- `src-tauri/icons/Square89x89Logo.png`
- `src-tauri/icons/StoreLogo.png`
- `src-tauri/icons/icon.icns`
- `src-tauri/icons/icon.ico`
- `src-tauri/icons/icon.png`
- `src-tauri/src/lib.rs`
- `src-tauri/tauri.conf.json`
- `src/App.tsx`
- `src/components/AppShell.tsx`
- `src/components/Assistant.tsx`
- `src/components/BlockEditor.tsx`
- `src/components/CreateNoteModal.test.tsx`
- `src/components/CreateNoteModal.tsx`
- `src/lib/engine/local.ts`
- `src/lib/engine/router.ts`
- `src/lib/ingest/youtube.ts`
- `src/lib/markdown.ts`
- `src/lib/publikCopy.ts`
- `src/lib/types.ts`
- `src/pages/Onboarding.test.tsx`
- `src/pages/Onboarding.tsx`
- `src/pages/Settings.test.tsx`
- `src/pages/Settings.tsx`
- `src/styles/theme.css`
- `vite.config.ts`
- `vite.youtube-plugin.ts`

## 3. Files added

- `public/innovalearn-icon.svg`
- `src/assets/branding/innovalearn-icon.svg`
- `src/assets/branding/innovalearn-logo.svg`
- `src/assets/branding/innovalearn-wordmark.svg`
- `REBRAND_REPORT.md`

## 4. Files removed

- `public/vite.svg`
- `public/tauri.svg`

## 5. Branding changes

Visible app copy, browser metadata, favicon, Electron title, package name and product metadata, installer name, Windows and macOS build artifacts, optional Tauri title, local server health label, documentation, and icons use InnovaLearn. The tagline appears in onboarding and the README. Existing AGPL licensing and upstream attribution remain.

## 6?7. Remaining legacy references and why they remain

Each row is one source match from the final case-insensitive audit. Build output, dependencies, and Git internals are excluded.

| Path | Line | Reason |
| --- | ---: | --- |
| `electron-builder.cjs` | 33 | Required upstream contributor attribution. |
| `vite.youtube-plugin.ts` | 18 | Existing local yt-dlp cache directory reused. |
| `package.json` | 8 | Required upstream contributor attribution. |
| `README.md` | 9 | Fork origin and upstream credit. |
| `README.md` | 102 | Documents existing IndexedDB and browser storage keys retained for data compatibility. |
| `README.md` | 104 | Documents existing desktop data and optional provider credential locations. |
| `README.md` | 126 | Fork origin and upstream credit. |
| `README.md` | 130 | Fork origin and upstream credit. |
| `server/httpServer.test.mjs` | 14 | Provider slug, credential filename, or isolated test directory fixture. |
| `server/httpServer.test.mjs` | 111 | Provider slug, credential filename, or isolated test directory fixture. |
| `server/httpServer.test.mjs` | 114 | Provider slug, credential filename, or isolated test directory fixture. |
| `server/ollama.test.mjs` | 28 | Isolated nonexistent test directory fixture. |
| `src-tauri/Cargo.toml` | 2 | Linked Rust crate and library identifiers retained for optional Tauri build compatibility. |
| `src-tauri/Cargo.toml` | 14 | Linked Rust crate and library identifiers retained for optional Tauri build compatibility. |
| `src-tauri/tauri.conf.json` | 5 | Optional Tauri identifier retained to avoid moving its data directory. |
| `server/publik.test.mjs` | 25 | Provider slug, credential filename, or isolated test directory fixture. |
| `server/publik.test.mjs` | 78 | Provider slug, credential filename, or isolated test directory fixture. |
| `server/publik.test.mjs` | 79 | Provider slug, credential filename, or isolated test directory fixture. |
| `server/publik.test.mjs` | 219 | Provider slug, credential filename, or isolated test directory fixture. |
| `server/publik.test.mjs` | 220 | Provider slug, credential filename, or isolated test directory fixture. |
| `server/publik.test.mjs` | 221 | Provider slug, credential filename, or isolated test directory fixture. |
| `server/publik.test.mjs` | 223 | Provider slug, credential filename, or isolated test directory fixture. |
| `src-tauri/src/main.rs` | 5 | Linked Rust crate and library identifiers retained for optional Tauri build compatibility. |
| `server/publik.mjs` | 27 | Existing provider registration slug and credential filename remain compatible. |
| `server/standalone.mjs` | 15 | Existing local yt-dlp cache directory reused. |
| `src-tauri/src/lib.rs` | 12 | Optional Tauri keychain service retained to read existing API keys. |
| `src/lib/app.test.ts` | 21 | Test fixture checks the existing local storage key. |
| `src/lib/app.test.ts` | 31 | Test fixture checks the existing local storage key. |
| `src/lib/app.test.ts` | 49 | Test fixture checks the existing local storage key. |
| `src/lib/app.test.ts` | 69 | Test fixture checks the existing local storage key. |
| `src/pages/Onboarding.test.tsx` | 87 | Test fixture checks the existing local storage key. |
| `src/pages/Onboarding.test.tsx` | 122 | Test fixture checks the existing local storage key. |
| `src/pages/Onboarding.test.tsx` | 127 | Test fixture checks the existing local storage key. |
| `src/pages/Onboarding.test.tsx` | 141 | Test fixture checks the existing local storage key. |
| `src/pages/Onboarding.test.tsx` | 143 | Test fixture checks the existing local storage key. |
| `src/pages/Onboarding.test.tsx` | 174 | Test fixture checks the existing local storage key. |
| `src/pages/Onboarding.test.tsx` | 178 | Test fixture checks the existing local storage key. |
| `src/pages/Onboarding.test.tsx` | 184 | Test fixture checks the existing local storage key. |
| `src/pages/Onboarding.test.tsx` | 196 | Test fixture checks the existing local storage key. |
| `src/pages/Onboarding.test.tsx` | 197 | Test fixture checks the existing local storage key. |
| `src/pages/Onboarding.test.tsx` | 214 | Test fixture checks the existing local storage key. |
| `src/lib/db/idb.ts` | 10 | Persisted local database or browser storage key retained for existing data. |
| `src/components/PublikBanner.test.tsx` | 77 | Test fixture checks the existing local storage key. |
| `src/components/PublikBanner.test.tsx` | 103 | Test fixture checks the existing local storage key. |
| `src/components/PublikBanner.test.tsx` | 118 | Test fixture checks the existing local storage key. |
| `src/components/PublikBanner.test.tsx` | 119 | Test fixture checks the existing local storage key. |
| `src/lib/prefs.ts` | 7 | Persisted local database or browser storage key retained for existing data. |
| `src/pages/Settings.test.tsx` | 53 | Test fixture checks the existing local storage key. |
| `src/pages/Settings.test.tsx` | 54 | Test fixture checks the existing local storage key. |
| `src/pages/Settings.test.tsx` | 68 | Test fixture checks the existing local storage key. |
| `src/pages/Settings.test.tsx` | 69 | Test fixture checks the existing local storage key. |
| `src/pages/Settings.test.tsx` | 72 | Test fixture checks the existing local storage key. |
| `src/pages/Settings.test.tsx` | 79 | Test fixture checks the existing local storage key. |
| `src/pages/Settings.test.tsx` | 80 | Test fixture checks the existing local storage key. |
| `src/pages/Settings.test.tsx` | 91 | Test fixture checks the existing local storage key. |
| `src/pages/Settings.test.tsx` | 95 | Test fixture checks the existing local storage key. |
| `src/pages/Settings.test.tsx` | 121 | Test fixture checks the existing local storage key. |
| `src/pages/Settings.test.tsx` | 137 | Test fixture checks the existing local storage key. |
| `src/pages/Settings.test.tsx` | 149 | Test fixture checks the existing local storage key. |
| `src/lib/engine/keys.ts` | 19 | Persisted local database or browser storage key retained for existing data. |
| `src/lib/theme.ts` | 3 | Persisted local database or browser storage key retained for existing data. |

Total: 61 source matches.

## 8. Development commands

Install dependencies with `npm ci`. Start the browser development UI with `npm run dev` at http://localhost:1420/. For the built UI with native local helpers, run `npm run build` then `npm run serve` at http://localhost:4180/. On this PowerShell installation use `npm.cmd` in place of `npm`.

## 9. Desktop launch

Use `npm run app` to build and launch Electron, or `npm run app:nobuild` after an existing build.

## 10. Production build

Use `npm run build` for the web assets, `npm run dist:win` for the Windows installer, and `npm run dist:mac` on macOS. On this OneDrive workspace, electron-builder could only complete the Windows installer when using the already installed Electron distribution: `npx electron-builder --win --config.electronDist=node_modules/electron/dist`. The installer is `release/InnovaLearn-Setup-Windows.exe`.

## 11. Test results

- `npm ci`: passed, 482 packages installed.
- `npm run typecheck`: passed.
- `npm run build`: passed.
- `npm test`: 23 files and 218 tests passed.
- `npm run dev`: started; HTTP 200 and InnovaLearn browser title.
- `npm run serve`: started; HTTP 200, icon HTTP 200, health service innovalearn.
- `npm run app:nobuild`: Electron processes started without startup console errors.
- Packaged `release/win-unpacked/InnovaLearn.exe`: started and served the local health endpoint on port 41763.
- Windows installer: built successfully with the local Electron distribution override.
- Lint: no lint script is configured in this repository.

## 12. Errors encountered

- Sandboxed esbuild could not read Vite/Vitest configuration; those checks passed with the approved broader filesystem access.
- One existing provider-path test assumed Unix separators on Windows; the platform path helper now selects separators from its requested platform, and the suite passes.
- The default electron-builder extraction failed to rename a temporary directory under OneDrive. Using the installed Electron distribution completed packaging.
- Vite initially watched the generated release directory and hit a locked Electron DLL during packaging; the Vite watcher now ignores release output.
- npm reported 16 dependency audit advisories (5 moderate, 11 high). Dependency versions were left unchanged to keep this phase focused on rebranding.
- GitHub CLI reported an invalid login, so no hosted fork or remote origin was created.

## 13. Features not fully tested

The UI automation surface exposed no browser or desktop app. Visual navigation, browser/Electron DevTools consoles, live AI provider calls, Ollama provisioning, yt-dlp downloads, audio transcription, podcast generation, and data persistence across an actual restart were not exercised end to end. The existing automated tests cover ingestion, generation, study data, settings, engines, and local server behavior. No live API keys were used.

## 14. Recommended follow-up

Create the InnovaLearn GitHub repository under the intended account, add it as origin, and push the preserved history and rebrand commit. Before replacing an existing desktop installation, design and test an opt-in migration or export/import path for its local data directory. Run visual UI and live-provider smoke tests on a machine with available browser and desktop automation. Review the inherited dependency advisories in a separate maintenance pass. Sign public installers with the fork owner's certificates.

## 15. Commit

The final commit hash is reported in the handoff response; this report is part of that commit.

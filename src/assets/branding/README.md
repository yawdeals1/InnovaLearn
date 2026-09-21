# InnovaLearn visual identity

The mark follows the Recall Loop direction developed with the Codex CLI. A single study card represents the material being learned. The open lilac loop represents review and retrieval; the violet dot marks an idea remembered.

## Palette

- Innova violet: `#6923FF`
- Recall lilac: `#C9B2FF`
- Ink: `#17131F`
- White: `#FFFFFF`

## Assets

- `innovalearn-icon.svg`: source vector mark used by the app UI.
- `innovalearn-icon.png`: 1024 px transparent PNG export.
- `innovalearn-wordmark.svg`: outlined Nunito wordmark, with “Learn” in violet.
- `innovalearn-logo.svg`: full mark, wordmark, and tagline for light surfaces.
- `innovalearn-logo-dark.svg`: full lockup for dark surfaces.
- `innovalearn-logo.png`: raster export for documents and previews.

The browser favicon is copied to `public/innovalearn-icon.svg`. Electron packaging uses `build-resources/icon.png`, `icon.ico`, and `icon.icns`. The NSIS installer and uninstaller explicitly use the ICO file; the existing Tauri icon formats in `src-tauri/icons/` are generated from the same mark. Keep the icon's card, dot, and open loop intact when resizing. The dark lockup is intended for dark backgrounds; the violet icon works on both light and dark surfaces.

The outlined wordmark uses Nunito glyphs from the existing @fontsource/nunito dependency. Nunito is credited to the Nunito Project Authors and licensed under SIL Open Font License 1.1 (see the dependency license).

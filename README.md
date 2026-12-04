<p align="center">
  <img src="build/icon.png" alt="AltPresenter" width="84" />
</p>

# AltPresenter

**Church presentation software built for the sole use of Revival Christian Ministry. Built by Jall Fiel.**

Slides, video, images, audio, the Bible, timers, and stage monitoring on secondary screens with a calm two-step workflow: queue and preview your content first, then send it **LIVE**.

> **Offline by design:** Auto-update checks, external update pings, and telemetry are disabled.

---

## Download

Download the latest installers directly from GitHub Releases ([View all releases](https://github.com/funnyoldmonkey/altpresenter/releases/latest)):

- **Windows (10/11, 64-bit):** [Download `AltPresenter-win-x64.exe`](https://github.com/funnyoldmonkey/altpresenter/releases/latest/download/AltPresenter-win-x64.exe)
- **macOS (13+, Apple Silicon M1–M4):** [Download `AltPresenter-mac-arm64.dmg`](https://github.com/funnyoldmonkey/altpresenter/releases/latest/download/AltPresenter-mac-arm64.dmg)

The installers are not code-signed yet:
- **Windows:** When SmartScreen appears on first launch, click **More info** → **Run anyway**.
- **macOS:** Open **System Settings** → **Privacy & Security** → **Open Anyway**.

---

## Features

- **Live Control & Projection (`STOP`, `LOGO`, `BLACK`, `LIVE`):**
  - Launches without automatically taking over the second screen, keeping the projector desktop undisturbed until you choose to project.
  - **`STOP`** closes the projection window immediately at any time, returning the second screen to its own desktop or content.
  - **`BLACK`** and **`LOGO`** pause active media playback and resume right where it left off.
- **Startup Loading Screen:** Displays the AltPresenter emblem, wordmark, and Revival Christian Ministry / Jall Fiel attribution cleanly on launch.
- **Bible:** Full-text accent-insensitive search, bookmarks, recently projected passages, 9 bundled translations, side-by-side bilingual projection, and import support for JSON, Zefania, USFX, OSIS, and MyBible/MySword modules. Includes a **Download sample JSON** button in **Settings › Bible** so you can generate a ready-to-use JSON template verified by the importer.
- **Presentations:** Native rendering of `.ppt`, `.pptx`, `.pps`, `.ppsx`, `.odp`, and `.pdf` files with preserved slide timings and embedded audio.
- **Any Video or Audio:** Built-in libmpv-backed media engine plays AVI, WMV, ProRes, AC3, and more directly without transcoding or modifying source files.
- **Songs:** Automatic Verse/Chorus formatting, draggable arrangement chips, uniform maximum-fit font scaling across slides, named themes, two-language lyrics, stage chord display, CCLI CSV usage export, and imports from EasyWorship, OpenLP, OpenLyrics, SongSelect (`.txt`), and ChordPro.
- **Stage Screen:** Dedicated third-screen output for worship leaders and musicians showing live lyrics/chords, next slide preview, clock, and timers.
- **NDI® Output:** Stream the projector video and audio feed over the local network to OBS, vMix, or other NDI receivers (requires the free NDI runtime from [ndi.video](https://ndi.video/)).
- **Timers, Overlays & Backups:** Countdown/clock/stopwatch timers, customizable lower-third/logo overlays, automatic schedule recovery, daily verified database backups, and light/dark UI themes in English, Spanish, Italian, and Portuguese.

---

## Build From Source

Requires **Node.js 22+** and Git.

```bash
git clone https://github.com/funnyoldmonkey/altpresenter.git
cd altpresenter
npm install          # installs dependencies, Electron, and downloads the media engine binaries
npm run dev          # run in development mode with hot reload
npm run build        # build production main/preload/renderer bundles into out/
npm run package:win  # build unpacked app (release/win-unpacked/) + installer (release/AltPresenter-win-x64.exe)
```

Other platform targets and verification commands:

```bash
npm run typecheck
npm run lint
npm run test
npm run test:e2e     # Playwright E2E tests (set E2E_NO_FIXTURES=1 if ffmpeg is not on PATH)
npm run package:mac
npm run package:linux
```

### Windows Note (Without Visual Studio C++ Build Tools)

If `npm install` fails trying to compile `better-sqlite3` from source because Visual Studio C++ Build Tools are not installed, use the bundled prebuild flow:

```powershell
npm.cmd install --ignore-scripts
npx.cmd install-electron
npx.cmd tsx scripts/fetch-binaries.ts
npm.cmd run build
npx.cmd electron-builder --win
```

Outputs created in `release/` (git-ignored because `.exe` builds exceed GitHub's 100 MB file size limit):
- `release/AltPresenter-win-x64.exe` — Windows NSIS installer
- `release/win-unpacked/AltPresenter.exe` — Portable unpacked executable folder

Stack: Electron, TypeScript, React, Vite, Tailwind CSS, Zustand, and SQLite (`better-sqlite3` + Drizzle).

---

## License & Third-Party Notices

[GPL-3.0-or-later](LICENSE).

- The standalone media engine runs as a separate process with `libmpv` (see [`resources/engine-NOTICE.txt`](resources/engine-NOTICE.txt); native source in [`native/`](native/)).
- Legacy `.ppt` shape definitions are derived from LibreOffice under MPL-2.0 (see [`resources/ooxml/mso-shapes-NOTICE.txt`](resources/ooxml/mso-shapes-NOTICE.txt)).
- NDI® output builds against the NDI SDK headers under the MIT license ([`native/ndi/include/`](native/ndi/include/)). NDI® is a registered trademark of Vizrt NDI AB.
- Bundled Bible texts and their licensing details are documented in [`resources/bibles/NOTICE.txt`](resources/bibles/NOTICE.txt).

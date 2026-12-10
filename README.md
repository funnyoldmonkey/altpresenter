<div align="center">

<img src="build/icon.png" alt="AltPresenter" width="96" />

# AltPresenter

**Open-source church presentation software crafted for Revival Christian Ministry · Built by Jall Fiel**

[![Release](https://img.shields.io/github/v/release/funnyoldmonkey/altpresenter?style=flat-square&color=f59e0b)](https://github.com/funnyoldmonkey/altpresenter/releases/latest)
[![Build Status](https://img.shields.io/github/actions/workflow/status/funnyoldmonkey/altpresenter/checks.yml?style=flat-square&label=checks)](https://github.com/funnyoldmonkey/altpresenter/actions/workflows/checks.yml)
[![Release Pipeline](https://img.shields.io/github/actions/workflow/status/funnyoldmonkey/altpresenter/release.yml?style=flat-square&label=release)](https://github.com/funnyoldmonkey/altpresenter/actions/workflows/release.yml)
[![License: GPL-3.0-or-later](https://img.shields.io/badge/License-GPL--3.0--or--later-blue.svg?style=flat-square)](LICENSE)
[![Platforms](https://img.shields.io/badge/Platforms-Windows%20%7C%20macOS%20%7C%20Linux-1e293b?style=flat-square)](#download)

[Download](#download) · [Key Features](#key-features) · [Updates & Data Safety](#updates--data-safety) · [Architecture](#architecture) · [Build From Source](#build-from-source) · [Release Workflow](#release-workflow) · [License](#license--third-party-notices)

</div>

---

## Overview

**AltPresenter** is a desktop church presentation suite built for dependable live services at **Revival Christian Ministry** and maintained by **Jall Fiel**. Designed around a deliberate two-stage operator workflow — **Preview** first, then **LIVE** — it combines slide rendering, hardware-friendly media playback, Scripture search, stage confidence monitoring, and NDI® broadcast output inside a single self-contained application.

---

## Download

Pre-built installers are published automatically via GitHub Releases from [`funnyoldmonkey/altpresenter`](https://github.com/funnyoldmonkey/altpresenter/releases/latest):

| Platform | Target | Direct Download | Notes |
| --- | --- | --- | --- |
| **Windows 10 / 11 (x64)** | NSIS Installer | [`AltPresenter-win-x64.exe`](https://github.com/funnyoldmonkey/altpresenter/releases/latest/download/AltPresenter-win-x64.exe) | SmartScreen: **More info** → **Run anyway** |
| **macOS 13+ (Apple Silicon)** | Universal DMG | [`AltPresenter-mac-arm64.dmg`](https://github.com/funnyoldmonkey/altpresenter/releases/latest/download/AltPresenter-mac-arm64.dmg) | Gatekeeper: **System Settings** → **Privacy & Security** → **Open Anyway** |
| **All Releases** | Version Archive | [View all releases](https://github.com/funnyoldmonkey/altpresenter/releases) | Includes SHA-512 manifests (`latest.yml`, `latest-mac.yml`) |

> **Upgrading an existing install?** Your songs, schedules, imported Bibles, themes, overlays, backups, and settings live outside the application directory (`%APPDATA%\altpresenter` on Windows, `~/Library/Application Support/altpresenter` on macOS) and are preserved across every update.

---

## Key Features

### Live Projection & Control
- **Two-Step Service Flow:** Queue and inspect items in **Preview** before sending them **LIVE** to the congregation screen.
- **Clean Launch Behavior:** Starts without taking over the projector display until an operator explicitly triggers **LIVE**, **LOGO**, or **BLACK**.
- **`STOP` Control:** Immediately closes the live projection window at any moment, returning the second screen to its own desktop or external content.
- **`LOGO` & `BLACK`:** Pause active media playback cleanly and resume from the exact timestamp when returning **LIVE**.
- **Display Resilience:** Automatically restores projection if a display cable disconnects and reconnects, persists schedules continuously, and guards against accidental window closes.

### Scripture & Bilingual Bible
- **Instant Full-Text Search:** SQLite FTS5-powered, accent-insensitive search alongside favorites and recently projected passages.
- **Bundled & Custom Translations:** Ships with 9 public-domain / open-license Bibles (KJV, ASV, WEB, Reina-Valera 1909, VBL, Riveduta 1927, Diodati 1885, Almeida 1911, Bíblia Livre) and imports **Zefania XML**, **OSIS**, **USFX**, **MyBible/MySword** SQLite modules, and **JSON**.
- **Side-by-Side Bilingual Mode:** Project two Bible translations simultaneously in split columns, each with its own scripture reference.
- **Sample JSON Template:** Built-in **Download sample JSON** export in **Settings › Bible** verified directly against the JSON importer schema.

### Presentations, Media & Worship Songs
- **Native Slide Engine:** Renders `.ppt`, `.pptx`, `.pps`, `.ppsx`, `.odp`, and `.pdf` natively with slide timings and embedded audio — no external office suite required.
- **Standalone Media Engine (`libmpv`):** Plays AVI, WMV, ProRes, AC3, MP4, MP3, and more smoothly in a separate process without transcoding or modifying source files.
- **Smart Lyric Formatting:** Auto-structures verses and choruses, scales typography uniformly across every slide of a song, supports bilingual lyric projections, chorded stage view, named themes, CCLI CSV reporting, and imports from **EasyWorship**, **OpenLP**, **OpenLyrics**, **SongSelect (`.txt`)**, and **ChordPro**.

### Stage Display, Broadcast NDI® & Reliability
- **Musician Stage Screen:** Dedicated third-screen layout displaying current/next lyrics with chords, clock, countdowns, and stage alerts.
- **NDI® Network Output:** Streams projection video and app audio over local gigabit Ethernet or Wi-Fi to OBS, vMix, or studio switchers (requires the free [NDI runtime](https://ndi.video/)).
- **Timers, Overlays & Backups:** Countdown, clock, stopwatch, lower-third speaker plates, daily verified database backups, portable USB backup restore, and automatic file relinking.
- **Multilingual UI:** Light and dark themes with full localization in English, Spanish, Italian, and Portuguese.

---

## Updates & Data Safety

AltPresenter checks **only** [`https://github.com/funnyoldmonkey/altpresenter/releases/latest`](https://github.com/funnyoldmonkey/altpresenter/releases/latest) via Electron Updater metadata (`latest.yml` / `latest-mac.yml`):

1. **Quiet Launch Check:** Checks once 10 seconds after startup (configurable via **Settings › About › Check when the app opens**).
2. **Manual Check Anytime:** Click **Check for updates** in **Settings › About** to query the latest release on demand.
3. **Never Interrupts a Service:** No bytes download in the background until you click **Download**. Every package is verified against its published SHA-512 checksum before installation, and you can choose **Restart and update** or **When the app closes**.

---

## Architecture

| Layer | Technology | Responsibility |
| --- | --- | --- |
| **Main Process** | Electron, Node.js, TypeScript | Window lifecycle, IPC handlers, auto-updater, slide/Bible workers, daily SQLite backups |
| **Control / Projection / Stage UI** | React 19, Vite, Zustand, Tailwind CSS v4 | Multi-window operator console, projector output, stage confidence view, offscreen PDF rasterizer |
| **Database & Search** | `better-sqlite3`, Drizzle ORM, FTS5 | Relational schedules, songbooks, library index, accent-insensitive Bible full-text search |
| **Native Media Engine** | C++ / `libmpv` / NDI SDK headers | Hardware-accelerated video decoding, frame delivery via Electron shared textures, NDI® output |
| **Packaging & CI** | `electron-vite`, `electron-builder`, GitHub Actions | Cross-platform builds (`NSIS`, `DMG`, `AppImage`, `deb`), automated checks, GitHub Release publishing |

---

## Build From Source

### Prerequisites
- **Node.js 22+** (CI runs Node 24)
- **Git**

### Quick Start

```bash
git clone https://github.com/funnyoldmonkey/altpresenter.git
cd altpresenter
npm install          # Installs dependencies, Electron, and pinned media-engine binaries
npm run dev          # Starts Electron + Vite hot-reload development environment
```

### Windows Without Visual Studio C++ Build Tools

If `npm install` attempts to compile `better-sqlite3` from source without Visual Studio Build Tools installed, use the prebuild workflow:

```powershell
npm.cmd install --ignore-scripts
npx.cmd install-electron
npx.cmd tsx scripts/fetch-binaries.ts
npm.cmd run build
```

### Available Scripts

| Command | Purpose |
| --- | --- |
| `npm run typecheck` | Type-check main, preload, renderer, and E2E TypeScript projects |
| `npm run lint` | Run ESLint across the repository |
| `npm test` | Run Vitest unit & integration suites |
| `npm run test:e2e` | Run Playwright end-to-end tests against built Electron app (`E2E_NO_FIXTURES=1` if no `ffmpeg`) |
| `npm run build` | Compile production bundles into `out/` |
| `npm run package:win` | Package Windows unpacked app + NSIS installer (`release/`) |
| `npm run package:mac` | Package macOS Apple Silicon `.dmg` installer (`release/`) |
| `npm run package:linux` | Package Linux `.deb` and `.AppImage` (`release/`) |

---

## Release Workflow

Releases are automated via [`.github/workflows/release.yml`](.github/workflows/release.yml):

1. Update `"version"` in `package.json` and `package-lock.json` (for example, `1.0.1`).
2. Commit and push to `main`, then push a matching tag:
   ```bash
   git tag v1.0.1
   git push origin v1.0.1
   ```
3. GitHub Actions validates that the tag matches `package.json`, builds Windows (`AltPresenter-win-x64.exe` + `latest.yml` + `.blockmap`) and macOS (`AltPresenter-mac-arm64.dmg` + `latest-mac.yml` + `.blockmap`) in parallel, and publishes the GitHub Release marked **Latest** so installed copies receive the in-app update notification.

---

## License & Third-Party Notices

AltPresenter is free and open-source software licensed under the **[GNU General Public License v3.0 or later (GPL-3.0-or-later)](LICENSE)**. Because it extends a GPL-3.0 codebase and ships the GPL `libmpv` media engine, derivative distributions remain under `GPL-3.0-or-later`.

| Component | License | Reference |
| --- | --- | --- |
| Standalone Media Engine & `libmpv` | GPL-2.0+ / LGPL notices | [`resources/engine-NOTICE.txt`](resources/engine-NOTICE.txt) · [`native/`](native/) |
| Legacy `.ppt` Shape Definitions | MPL-2.0 | [`resources/ooxml/mso-shapes-NOTICE.txt`](resources/ooxml/mso-shapes-NOTICE.txt) |
| NDI® SDK Headers | MIT | [`native/ndi/include/`](native/ndi/include/) (runtime from [ndi.video](https://ndi.video/)) |
| Bundled Bible Texts | Public Domain / CC-BY-4.0 / CC-BY-SA-4.0 / GPL | [`resources/bibles/NOTICE.txt`](resources/bibles/NOTICE.txt) |

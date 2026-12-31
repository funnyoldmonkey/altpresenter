<div align="center">

<img src="build/icon.png" alt="AltPresenter" width="96" />

# AltPresenter

**Free, open-source church presentation software for every church · Built by Jall Fiel**

[![Release](https://img.shields.io/github/v/release/funnyoldmonkey/altpresenter?style=flat-square&color=f59e0b)](https://github.com/funnyoldmonkey/altpresenter/releases/latest)
[![Release Pipeline](https://img.shields.io/github/actions/workflow/status/funnyoldmonkey/altpresenter/release.yml?style=flat-square&label=release)](https://github.com/funnyoldmonkey/altpresenter/actions/workflows/release.yml)
[![License: GPL-3.0-or-later](https://img.shields.io/badge/License-GPL--3.0--or--later-blue.svg?style=flat-square)](LICENSE)
[![Platforms](https://img.shields.io/badge/Platforms-Windows%20%7C%20macOS%20%7C%20Linux-1e293b?style=flat-square)](#download)

[Website](https://funnyoldmonkey.github.io/altpresenter/) · [Download](#download) · [Key Features](#key-features) · [Keyboard Shortcuts & Tips](#keyboard-shortcuts--tips) · [Changelog](#changelog) · [Updates & Data Safety](#updates--data-safety) · [Architecture](#architecture) · [Build From Source](#build-from-source) · [Release Workflow](#release-workflow) · [License](#license--third-party-notices)

</div>

---

## Overview

**AltPresenter** is a desktop church presentation suite built for dependable live services in churches of every size — free and open-source — and maintained by **Jall Fiel**. Designed around a deliberate two-stage operator workflow — **Preview** first, then **LIVE** — it combines slide rendering, hardware-friendly media playback, Scripture search, stage confidence monitoring, and NDI® broadcast output inside a single self-contained application.

---

## Download

Pre-built installers are published automatically via GitHub Releases from [`funnyoldmonkey/altpresenter`](https://github.com/funnyoldmonkey/altpresenter/releases/latest):

| Platform | Target | Direct Download | Notes |
| --- | --- | --- | --- |
| **Windows 10 / 11 (x64)** | NSIS Installer | [`AltPresenter-win-x64.exe`](https://github.com/funnyoldmonkey/altpresenter/releases/latest/download/AltPresenter-win-x64.exe) | SmartScreen: **More info** → **Run anyway** |
| **macOS 13+ (Apple Silicon)** | Universal DMG | [`AltPresenter-mac-arm64.dmg`](https://github.com/funnyoldmonkey/altpresenter/releases/latest/download/AltPresenter-mac-arm64.dmg) | Gatekeeper: **System Settings** → **Privacy & Security** → **Open Anyway** |
| **All Releases** | Version Archive | [View all releases](https://github.com/funnyoldmonkey/altpresenter/releases) | Includes SHA-512 manifests (`latest.yml`, `latest-mac.yml`) |

> **Upgrading an existing install (including `v1.0.0` → `v1.0.2` directly)?** You do not need to uninstall first or install intermediate versions. Your songs, schedules, imported Bibles, styles, overlays, backups, and settings live outside the application directory (`%APPDATA%\altpresenter` on Windows, `~/Library/Application Support/altpresenter` on macOS) and are preserved across every update. When upgrading from pre-`BG` builds (`v1.0.0` / `v1.0.1`), a guided migration prompt asks you to confirm your **Backgrounds** folder, safely **copies** existing starter and legacy theme/verse backgrounds into it, and carries your default song typography over into the unified **Song Style**.

---

## Key Features

### Live Projection, Independent Backgrounds (`BG`) & Control
- **Two-Step Service Flow:** Queue and inspect items in **Preview** before sending them **LIVE** to the congregation screen.
- **Persistent Independent Backgrounds (`BG`):** Select any still image (`IMG`) or looping video (`VIDEO`) background—or **None (Black)**—from the top-bar **`BG`** popup. Backgrounds sit on a dedicated stage layer shared seamlessly across **Songs**, **Bible** verses and **Timers** (countdown, countdown to time, clock, stopwatch), so going from a pre-service countdown into worship or Scripture never restarts a background loop or cuts the picture.
- **Dedicated Backgrounds Folder:** Configured during the welcome wizard (or **Settings › System › File folders** with standard **Choose folder…** and **Reset** controls), automatically stocked with starter backgrounds and updated live whenever new images or looping videos are dropped into the folder (plus instant **Refresh** and **Open folder** buttons inside **`BG`**).
- **Clean Launch Behavior:** Displays a branded startup splash screen, opens **maximized** on the operator's screen, and starts without taking over the projector display until an operator explicitly triggers **LIVE**, **LOGO**, or **BLACK**.
- **Integrated Title Bar:** No separate system title bar — the app's own top bar is the window's title bar, with the minimize / maximize / close buttons (Windows, Linux) or traffic lights (macOS) built into it in the app's colors (following the light/dark theme). Drag its empty space to move the window, double-click it to maximize, and snap it as usual; on narrower screens **BG**, **LOGO**, **BLACK**, **LIVE** and **STOP** show just their icons (with tooltips) to make room.
- **`STOP` Control:** Immediately closes the live projection window at any moment, returning the second screen to its own desktop or external content.
- **`LOGO` & `BLACK`:** Pause active media and background video playback cleanly and resume from the exact timestamp when returning **LIVE**.
- **Display Resilience:** Automatically restores projection if a display cable disconnects and reconnects, persists schedules continuously, and guards against accidental window closes.

### Scripture & Bilingual Bible
- **Single & Multi-Verse Passage Projection:** Project one verse or select multiple consecutive verses (`Shift+Click`, `Shift+Double-Click`, double-click a selected range, or type ranges such as `John 3:16-18` or `1-5` inside the current chapter) — directly in the Bible tab as well as in the compact **Preview** and **Live** text lists. Multi-verse projections display compact superscript verse numbers automatically while auto-shrinking to fit the screen.
- **Smooth Verse Stepping & Quick Text Hide (`←` / `→` / `T`):** Stepping forward from a projected range moves cleanly to the next single verse (`end + 1`), stepping back moves to the preceding verse (`start - 1`), and the eye button (`T`) hides/shows scripture text over the active background just like songs.
- **Instant Full-Text Search:** SQLite FTS5-powered, accent-insensitive search alongside favorites and recently projected passages.
- **Bundled & Custom Translations:** Ships with English public-domain Bibles (**KJV**, **ASV**, **WEB**) and imports **Zefania XML**, **OSIS**, **USFX**, **MyBible/MySword** SQLite modules, and **JSON**.
- **Side-by-Side Bilingual Mode:** Project two Bible translations simultaneously in split columns (single verses or ranges), each with its own superscript numbering and scripture reference.
- **Sample JSON Template & Verse Typography:** Built-in **Download sample JSON** export in **Settings › Bible**, plus a dedicated **Verse Style** editor for typography, margins, alignment, reference placement, and auto-fit scaling.

### Presentations, Media & Worship Songs
- **Native Slide Engine, In-App Presentation Editor & Gemini AI Builder (`.pptx` + `.ppt` Convert + Create New + 50 Templates):** Renders `.ppt`, `.pptx`, `.pps`, `.ppsx`, `.odp`, and `.pdf` natively with slide timings and embedded audio — no external office suite required. Inside **Media › Presentations**, click **New presentation** to browse and visually compare **50 built-in 3-slide templates** with live **Intro / Body / Conclusion** previews (or start with a clean blank slide), or select any `.pptx` and click **Edit presentation** to add/duplicate/reorder/delete slides, draw **boxes, rounded boxes, circles, and straight lines**, customize **borders** (solid/dashed/dotted, color, thickness, opacity), **fill opacity**, **corner radius**, and **soft shadows**, format text (fonts including bundled display faces, size, Bold/Italic/Underline, **All Caps**, line height, letter spacing, color, alignment, box fill), insert images from **App Media** (scanning linked **Images** folders, **Backgrounds**, and all nested subfolders), computer files, or canvas **drag-and-drop** (plus one-click **Use as slide background**), apply **solid, gradient, or image + tint overlay** slide backgrounds across individual or all slides, arrange layers (**Bring to Front / Forward / Backward / Send to Back**) with **smart snap alignment guides**, `Ctrl+D` duplication, arrow-key nudging, insert full or single template slides into existing decks, and Undo/Redo (`Ctrl+Z` / `Ctrl+Y`). Also includes the multi-line **AI Builder** drawer powered by **Google AI Studio** (**Gemini 3.5 Flash Lite** default and **Gemini 3.1 Flash Lite** with automatic failover, built-in default credentials or custom API key override in **Settings › AI Settings**) that turns pasted sermon outlines or edit requests directly into styled slides across all 50 templates with automatic anti-cutoff sizing, escaped-newline normalization, smart shape layering behind text, and one-step Undo (`Ctrl+Z`). Surgical XML saving preserves untouched PowerPoint themes, masters, charts, SmartArt, and speaker notes; supports both **Save** (`Ctrl+S`, immediately refreshing Preview, Live, and Phone Remote) and **Save as copy**. Legacy `.ppt` decks prompt to convert into an editable `.pptx` copy (leaving the original `.ppt` untouched); the Edit button stays hidden for `.pdf` and other non-editable formats.
- **Standalone Media Engine (`libmpv`), Built-In YouTube Downloader & Subfolder Drag-and-Drop:** Plays AVI, WMV, ProRes, AC3, MP4, MP3, and more smoothly in a separate process without transcoding or modifying source files. Drag-and-drop copying works across linked folders, empty folders, and nested subfolders at any depth. Includes a dedicated **Settings › YouTube Downloader** panel powered by managed `yt-dlp` and `ffmpeg` (auto-checking tool updates inside Settings) with thumbnail previews, MP4 video resolutions (up to 8K/4K/1080p/720p), MP3 audio bitrates (320/256/192/128 kbps), fast multi-fragment downloads saved directly to your Videos or Audio folders, live percentage/speed readout, background continuation, and a global completion toast.
- **Audio as a Full-Width List:** **Media › Audio** shows audio files as compact full-width rows (like the **Songs** tab) so whole file names are readable, with the red on-air rail on the track playing live, a **Missing** badge for moved files, the full path on hover, and the same click-to-preview, double-click-to-play, drag-to-schedule, search, sort, linked folders and keyboard (`Tab` then `↑` / `↓`) as before. Videos, Images and Presentations stay as thumbnail grids.
- **Phone Remote (Settings › Remote):** Scan a QR code and run the projection from a phone on the church's network — what's live (with an optional projector picture), **Prev / Next / BLACK / LOGO / LIVE / held STOP**, and **Schedule**, **Bible** (typed references and verse ranges), **Songs** (tap the lyrics to jump), **Media** (with video/audio transport) and **Functions** (timers and overlays). Picks wait in a **Ready** card and only a labelled **GO LIVE** sends them, through the PC's own GO LIVE; off by default, paired phones only, settings stay on the PC.
- **Built-In Image Finder (Pixabay):** **Settings › Image & Motion BG Finder** (directly below **Lyrics Finder**) works out of the box with a built-in default Pixabay API key (while still letting operators save their own free key or **Restore default** anytime), shows up to **10 landscape, safe-search matches** per search, and lets you select one or more and download them straight into your **Images** folder (**Media › Images**) or your **Backgrounds** folder (top-bar **`BG`** popup) — you choose which. Images are saved at projector-friendly sizes (up to 1920 px wide), and images you already downloaded are skipped instead of duplicated.
- **Built-In Motion BG Finder (Pixabay):** The same page's **Motion BG Finder** section, under the photos, uses the same built-in or custom Pixabay key to search free **motion graphics** (no filmed footage), up to **10 landscape clips** per search, and downloads one or more straight into your **Backgrounds** folder at about **1080p** (H.264 MP4) with live progress, ready to loop from the top-bar **`BG`** popup.
- **Unified Song Style, Automatic Lyrics Finder & Compact Lyric Lists:** Auto-structures verses and choruses, scales typography uniformly across every slide of a song, includes **Settings › Lyrics Finder** directly above **Image Finder** (searches automatically in the background by **Song title** or **Part of lyrics**, lists up to 10 matches with title/artist for click-to-preview auto-sectioned lyrics and 1-click **New Song** pre-fill, plus an **Open Ultimate Guitar** browser fallback and chord-sheet paste cleaner), displays songs as compact EasyWorship-style text rows in **Preview** and **Live** (`V1`, `C`, etc. shown once per contiguous section with color-coded section bars, no slide-number clutter, and 16:9 visual cards retained inside the Song Editor), lets you customize typography, margins, outline, slide fade, and CCLI footers in one **Song Style** editor (under the Songs palette icon), adds an eye toggle (`T`) to hide/show lyrics over the active background, displays live keyboard shortcut badges (`V1 [V]`, `V2 [V+2]`, `C [C]`, `B [P]`, `PC [R]`, `I [I]`, `E [F]`), supports CCLI CSV reporting, and imports from **EasyWorship**, **OpenLP**, **OpenLyrics**, **SongSelect (`.txt`)**, and **ChordPro**.

### Stage Display, Broadcast NDI® & Reliability
- **Musician Stage Screen:** Dedicated third-screen layout displaying current/next lyrics with chords, clock, countdowns, and stage alerts.
- **NDI® Network Output:** Streams projection video and app audio over local gigabit Ethernet or Wi-Fi to OBS, vMix, or studio switchers (requires the free [NDI runtime](https://ndi.video/)).
- **Timers, Overlays & Backups:** Countdown, countdown to time, clock and stopwatch drawn over the shared **`BG`** layer, lower-third speaker plates, daily verified database backups, portable USB backup restore, and automatic file relinking.
- **English-First Interface & Themes:** Clean English interface with light and dark themes.

---

## Keyboard Shortcuts & Operator Tips

### Projection & Navigation Controls

| Action | Control / Shortcut | Notes |
| --- | --- | --- |
| **Send Preview to Live** | `Enter` / **GO LIVE** | Starts projecting the previewed item |
| **Step Live Slide / Verse** | `↑` / `↓` (Bible & Songs when Live is active), `←` / `→`, or `PageUp` / `PageDown` | For Bible & Songs, `↑` / `↓` steps whichever panel (**Live** or **Preview**) was last interacted with; `←` / `→` and remote keys always step Live. Presentations keep `←` / `→` for Live. From a multi-verse Bible range, stepping forward goes to `end + 1` and back goes to `start - 1`. |
| **Step Preview Selection** | `↑` / `↓` | Moves preview selection without touching the projector whenever Preview has focus (or when Preview is active for Presentations) |
| **Hide / Show Text (`Song` & `Bible`)** | `T` or Eye icon (`LIVE` bar) | Hides lyrics or Scripture while leaving the active `BG` image/video running; advancing reveals the next slide/verse |
| **Toggle `LOGO`** | `L` or **LOGO** button | Pauses active media/background cleanly and displays the church logo |
| **Toggle `BLACK`** | `B` / `.` or **BLACK** button | Fades/cuts projector to black and pauses active media |
| **Stop Projection** | **STOP** button | Closes the projection output window completely without quitting the app |

### Live Song Section Shortcuts

While a song is **LIVE**, press a key to jump directly to a section (shortcut badges also appear right on the live section buttons). A tap of a letter always goes to the first of that kind — **`V`** is Verse 1, **`C`** is Chorus 1, **`P`** is Bridge 1. For a numbered section, **hold the letter and tap the number**: hold **`V`** + tap **`2`** is Verse 2, hold **`C`** + tap **`2`** is Chorus 2 (the buttons show **V+2**, **C+2**). Pressing a section's key again while you're in it goes back to its first line. A number on its own does nothing:

- **`V`**: Verse (`V`)
- **`C`**: Chorus (`C`)
- **`P`**: Bridge (`B`)
- **`R`**: Pre-Chorus (`PC`)
- **`I`**: Intro (`I`)
- **`F`**: Ending (`E`)

### Multi-Verse Scripture & Managing Backgrounds

- **Multi-Verse Selection (Bible Tab, Preview, and Live):** Click a starting verse, then hold **`Shift` + Click** another verse in the same chapter to select the full consecutive range (or **`Shift` + Double-Click** to project it immediately). You can also type ranges directly in the reference box (e.g., `John 3:16-18`, or `1-5` inside the currently open chapter) and double-click inside an already-selected range without collapsing it.
- **Cameras & Capture Devices (Functions › Inputs):** Add a camera or capture card, show it full screen with its sound, put it in the schedule, or use it as a live **BG** behind songs, Scripture and timers.
- **Minimize Any Editor:** Song, Song style, Verse style, Overlays, Timer scenes and Presentation editors fold into the top bar (up to 3) while you run the service, and come back exactly as you left them.
- **Canva Inside AltPresenter (Settings › Canva):** Design in Canva in AltPresenter's own window, stay signed in, drag files from your AltPresenter folders straight into Canva, and have Canva's downloads saved where you choose, a multi-page .zip unpacked for you.
- **Audio Playlists:** Any folder in Media › Audio plays as a playlist, with checkboxes to skip songs, a short crossfade between songs, and the end following **When an audio ends**. It can go in the schedule like anything else.
- **Worship Team Chords:** Songs saved from the Lyrics Finder keep their chord sheet for the musicians. Team phones paired with their own QR code build sets, change the key with **– / +**, and play song to song with the screen kept on.
- **Persistent Backgrounds (`BG`):** Open the **`BG`** popup from the top bar at any time to switch between **None (Black)**, any still image (**`IMG`**), or any looping video (**`VIDEO`**) stored in your **Backgrounds** folder. Click the folder icon in **`BG`** to drop in new files and click **Refresh** to load them right away. **Double-click** a background to show it on the screen by itself — even with nothing live — and songs, verses and timers then draw over it without it restarting.

---

## Changelog

### `v1.0.29`

**Hidden Text Stays Hidden, Copy & Paste in Presentations & AltPresenter's Own Media Engine**

- **T (hide the lyrics or the verse):**
  - *Before:* After **T** hid a song's lyrics or a verse's text, the very next move (→/←, clicking a slide or a verse, a section key, or the phone remote) brought the words back on the screen.
  - *Now:* Hidden stays hidden while you move through the live song or passage: only the background shows, the LIVE column keeps saying **Lyrics hidden** / **Verse hidden**, and the stage screen still shows the musicians the words. Press **T** again to show them. Sending something from PREVIEW with **GO LIVE** (Enter or a double-click) always shows its words, the same song picked again included.
- **Presentation editor › Copy & paste elements:**
  - *Before:* An element could only be duplicated on the same slide, a little offset. Moving a logo or a styled box to another slide meant rebuilding it by hand.
  - *Now:* Select an element and press **Ctrl+C** (or **Copy** in the side panel), go to any slide, even in another presentation, and press **Ctrl+V** (or **Paste copied element**). It lands in exactly the same place, with everything kept: its text, font, size, bold and italic, colours, alignment, spacing, fill, border, corners, shadow and picture. **Ctrl+X** cuts. On a presentation of another size it keeps its place in proportion. **Ctrl+Z** undoes a paste.
- **Presentation editor › Copy style:**
  - *Before:* Making one box look like another meant setting each font, size and colour again.
  - *Now:* **Ctrl+Shift+C** (or **Copy style**) copies only the look of the selected element; **Ctrl+Shift+V** (or **Paste style**) gives it to another element, which keeps its own words, picture, place and size. Between a text box and a shape, the fill, border, corners and shadow carry over.
- **AI Builder › Copy tools:**
  - *Before:* The AI could only restyle boxes one at a time and had no way to repeat an element on other slides.
  - *Now:* The AI Builder has the same two tools: **copy an element** (a logo, a church name, a footer) onto other slides or all of them, in the same place, and **copy a style** from one box onto others. Every tool it has is now described to it the same way: what it's for, when to use it instead of a similar tool, and an example.
- **AI Builder › Verses whole, references kept, and a more faithful default model:**
  - *Before:* A verse's reference with its version after it (**Philippians 2:12 EASY**, **2:6 NLT**) or a part marker (**(1/2)**) was thrown away as if the AI had made it up, so most verses of an outline that named a version came out with no reference. A heading from your outline (**REFLECTION:**, **Application for the new year**) vanished on templates whose slide had no small label line. The AI often cut verses short with **...** or dropped their last sentence, and the check step never put them back.
  - *Now:* References keep their version and part marker. A heading that is really from your outline stays on the slide (on the subtitle line, after the verse's reference, or before the title) even when the template has no label line; labels the AI invents still go. A verse the AI shortened is put back word for word from your outline, by rule, before the check looks at the slides and again at the end (a verse too long for one slide continues on a second slide of the same look); the panel says how many it put back. This works for quoted verses, verses after a reference (**Romans 8:28 And we know...**) and a pastor's shorthand (**ch3:17-18 Although the fig tree...**). **Gemini 3.1 Flash Lite** is now the default model, with **3.5 Flash Lite** as the backup: in testing it kept outline lines and verses far more faithfully and made up fewer lines, at the same speed.
- **AI Builder › Copy tools that can't wreck a deck, and a panel that tells the truth:**
  - *Before:* Asked to put the title on every slide, the AI could copy the wrong box (a big card laid over every slide's text), copy a title into the middle of every slide, or change nothing at all while the panel said it had. An edit request also showed "not on any slide" for the request itself.
  - *Now:* The AI can name a box by its words ("New Mercies") as well as by its id, and can add a new header to every slide in one step. A copied title that would cover a slide's own words goes into one free strip at the top or bottom, the same on every slide, shrunk to fit; a copied card or panel always goes behind the text. A box restyled like a big title shrinks its words to fit. The panel now says what really happened ("copied "New Mercies" to 12 slides…", "gave 8 boxes the look of…"), and when nothing changed it says so. Edit requests no longer show outline notes.
- **AI Builder › Outlines, smarter:** a quote always keeps its author; a point's heading goes with its own verse; a sentence the preacher will say is never "left out on purpose" (only instructions to people are); an outline heading over a title the AI wrote shows alone ("ANNOUNCEMENTS", not "ANNOUNCEMENTS: Ministry Updates") and counts as shown; the same slide added twice in other words is dropped; and on templates whose second card is a side note (Cathedral), every point uses the same type.
- **Media engine name:**
  - *Before:* The first time AltPresenter played a video or sent NDI, Windows asked about a media engine with another app's name, which looked like a different program. Cancelling that prompt blocked the NDI output.
  - *Now:* The engine is named **AltPresenter Media Engine** (and its company and product **AltPresenter**) when it's downloaded for your build. Windows asks once more after updating, with AltPresenter's name.

### `v1.0.28`

**Song Cleanup & a Smarter AI Builder**

- **Song editor › Cleanup:**
  - *Before:* Lyrics from chord sites came in messy: commas, periods and exclamation marks on every line, `'Cause` and `lovin'`, notes like **(x2)**, **Repeat chorus** or a bare **CHORUS**, empty **[Chorus]** headers, and words split by a dash for a chord change (*Je - sus*). Cleaning them meant going line by line.
  - *Now:* A **Cleanup** button next to **Write headers** does it in one click, by rule (no AI). It removes punctuation (**'Cause** → **Cause**, **lovin'** → **lovin**, while **It's** and **Spirit-filled** stay), removes notes (a note on a chord line keeps its chords, and a note at the end of a sung line goes on its own), removes headers with no lines under them, and joins split words when the joined word is in one of your installed Bibles (*Je - [D]sus* → *Je[D]sus*, the chord staying where it was). Repeated sections, capitals, chords and other languages are left as written. A toast says what changed; only the unsaved lyrics change, and one **Ctrl+Z** puts them back.
- **Presentation editor › AI Builder fits the templates to the content:**
  - *Before:* The AI only knew each template's name and colours, not what its slides held, and it filled boxes in the order the designer drew them. So a title could land in a tiny label, a two-column template got all the points in the left column with the right card left empty, three-card templates showed empty cards when the outline had fewer points, a badge stayed without its label, and five points on three cards were crammed into the last one.
  - *Now:* AltPresenter reads every template's boxes (label, title, subtitle, body, cards) and the AI fills them by name. Every template also offers six kinds of slide in its own look: intro, section title, list, cards, scripture (a verse centred with its reference) and conclusion. A template with one big box still gets cards: its box is cut into up to three cards side by side (four points become 2 + 2). Cards fit the points: with fewer points the remaining cards spread over the same space (one point becomes a full-width card); with more, the rest continue on another slide of the same layout (5 points on 3 cards becomes 3 + 2). A box with nothing to say is removed together with its card, panel, badge or divider, and a list too long to read is split onto two slides.
- **Presentation editor › AI Builder checks its slides before they reach your deck:**
  - *Before:* Whatever the AI built went straight into the deck, leftovers and all.
  - *Now:* After building, AltPresenter first removes any sample text from the templates, then shows each new slide large on screen ("Checking slide 2 of 5…") and sends its picture with exact measurements to the AI. The AI answers a checklist for every slide (leftovers, text that's cut off or too small, things in the wrong box, contrast, balance, and whether everything in your outline is there) and fixes what it finds. The panel then says how it went, for example "Checked 5 slides: 4 looked right, fixed 1 thing". If the check can't run (no connection, rate limit), your slides still go in as built and the panel says the check was skipped. One **Ctrl+Z** still undoes the whole thing. The AI is also told never to leave out or shorten anything from your outline (a long verse continues on the next slide), to give a benediction its own closing slide, to never turn notes to the preacher or the team into slides, and to never add lines that aren't in your outline. The small reference line under a verse or a closing statement only ever holds a Bible reference or a name: anything else the AI puts there joins the main text instead. Up to 50 new slides are checked per build. Before the AI looks, AltPresenter also compares your outline with the slides and gives the AI the exact lines that are on no slide, so a dropped section gets added back (reminders to the preacher or the team stay out). A card too full for its size gives some of its points to the next slide instead of shrinking the words, and a scripture slide no longer shows its reference twice. Every card on a slide shares one text size and line spacing, cards cut from a single box keep slim margins, and a long label over the title keeps its first part while the rest moves to the subtitle line. If anything from your outline is still on no slide after the check, the panel names it.
- **Presentation editor › AI Builder keeps the books on your outline:**
  - *Before:* The AI returned slides with no link to the outline, so slides could come out of order, a line could vanish silently, and a slide could repeat or invent things.
  - *Now:* Your outline's lines are numbered before they're sent (L1, L2…). Every slide must say which lines it shows, and every line left out must be listed with a reason (only reminders to you or the team, like "keep short" or "worship team come up"). AltPresenter then puts the slides back in your outline's order, checks that each slide really shows the lines it claims, and gives the check the exact list of lines that are missing, shown twice, or slides that show none. The panel ends with what's still not on any slide (by line number) and what was left out on purpose, and why. If lines are still missing after the check, one more short request asks the AI to add exactly those lines, and its slides go in outline order (a slide that only repeats another is dropped). Cards are never split down to one card per slide: points share out evenly (4 become 2 + 2), and two or three cards too full to read become one list across the slide. The small line under a verse no longer shows made-up labels like "A Christmas Reflection".
- **Presentation editor › AI Builder › Duplicate & edit removed:** the quick button is gone; **Outline (auto template)** and **Outline (current template)** stay.

### `v1.0.27`

**Audio Playlists, Worship Team Chords on Phones & a Phone Remote That Stays Connected**

- **Media › Audio › Playlist:**
  - *Before:* Only one audio file went live at a time. **When an audio ends: Next** could run through audio rows of the schedule, but couldn't loop back to the first, and you couldn't choose which songs played.
  - *Now:* Open a folder in Media › Audio and click **Playlist** (next to **Add to schedule**). The folder's songs go to PREVIEW, only the ones directly inside it (not its subfolders), in the Audio tab's sort order. Untick any you want to skip, then **GO LIVE**. Songs play one after another with a 1.5-second crossfade. In LIVE, the playlist is one row with previous/next and every song with its checkbox. Untick to skip, or double-click a song to play it now. After the last ticked song, **When an audio ends** decides: **Loop** goes back to the first, **Stop** stops, and **Next** plays the next schedule row (or stops when it was played from Media). With **Playlist** selected, **Add to schedule** adds the playlist itself. The folder is read every time it goes live, so songs added during the week are included.
- **Worship Team Chords (Phones):**
  - *Before:* The Lyrics Finder threw chords away, and the musicians had nothing on their phones.
  - *Now:* When a song found by the Lyrics Finder is saved (Ultimate Guitar, **Scan open page**, or the **Paste chords or lyrics** box), AltPresenter quietly keeps a copy of its chord sheet for the Worship Team. The chords never appear in the app, the song editor or the projector. Deleting the song keeps its sheet, and saving the same song again replaces it.
  - **Team QR code:** Settings › Remote has a second QR code, **Worship Team**. A phone that scans it sees only the team's chords and sets, never the remote, so it can't change anything on the projector. Settings shows how many team phones are connected, like the remote's, and each team phone shows **Connected** at the top. **Disconnect all team phones** makes a new code, and the team phones show it straight away.
  - **On the team phone:** a compact layout built for the music stand. **Songs** lists every chord sheet with its key. Tap one to view it, or tap **Select** to make a **New set**, **Add to set** (to a set that already exists), or **Delete** (one, several or all). **Sets** are named, edited (rename, reorder, remove, and add songs with a search) and deleted the same way. A set opens on its list of songs: tap a song to open it, swipe left or right for the next or previous, and **Back** returns to the list. When the text is bigger than the screen, a swipe first scrolls the sheet sideways to the hidden chords; a swipe that starts at the sheet's edge changes song. **A−**/**A+** change the text size one step at a time.
  - **Reading the sheet:** chords sit exactly over their syllables in a fixed-width font. **– / +** changes the key a half step at a time, spelled the way musicians write it (A♭, not G#), and is saved in the set for every phone. **A– / A+** changes the text size on that phone only. Full screen works on Android; on iPhone it hides the bars. The screen stays on while a song is open.
- **Settings › Image & Motion BG Finder:**
  - *Before:* Image Finder and Motion BG Finder were two pages, and the Motion BG Finder used the Pixabay key set on the other page.
  - *Now:* One page, **Image & Motion BG Finder**: the Pixabay key once at the top, then the photo search (**Save photos to**), then the motion background search (**Save motion backgrounds to**).
- **Worship Team › Simplify:**
  - *Now:* A **Simplify** button on a song's bar plays every chord the basic way: Gmaj7 → G, Em7 → Em, Dsus4 → D, Cadd9 → C, D/F# → D (diminished and augmented stay). Each chord stays over its syllable, and it works with a key change. It's for that song on that phone only, so the guitarist can simplify while the keyboardist doesn't. Tap again for the original; a song with nothing to simplify stays as it is.
- **Worship Team › Every chord is a chord:**
  - *Before:* Chords like **G#m7-5**, **F#7#9**, **E7(b9)** or **C6/9** weren't recognized, so their whole line (as in *Tono sa Pagdayeg*) showed as plain text: it didn't change key or simplify.
  - *Now:* Worship Team sheets recognize altered and extended chords (**7#9**, **7b9**, **m7-5**, **9#11**, **13b9**, **7alt**), chords with brackets (**7(b9)**, **m(maj7)**, **(add9)**), **6/9**, **°**, **ø**, **+**, **Δ**, **-** for minor, ♯/♭ signs, and lines starting with a label like **Intro:** or ending in **(x2)**. They change key and simplify like any other (G#m7-5 → G#dim, F#7#9 → F#). Lyric lines still stay lyrics. The Lyrics Finder is unchanged.
- **Phone Remote › Compact & Long-Press Menu:**
  - *Before:* Big buttons and bars took most of a phone's screen, and the long-press menu was four buttons wrapping into uneven rows.
  - *Now:* Every button and row is 44 px (the comfortable tap size), with slimmer bars and tighter spacing, so lists show more. A long press opens a phone-style action sheet from the bottom: the name and size on top, then **Download**, **Select multiple** and **Delete** (red, last) as full-width rows, and **Cancel** apart at the bottom. Deleting asks in the same sheet, saying whether files go to the computer's Recycle Bin or only leave the library.
- **Phone Remote › Stays Connected:**
  - *Before:* After a phone sat idle for a while, a tap could go nowhere until it reconnected, so a slide change took several taps.
  - *Now:* The computer pings phones every 10 seconds, so a phone notices a dead connection within about 25 seconds and reconnects on its own, showing **Reconnecting**. A tap that fails is sent once more automatically, and the computer runs it only once even if both arrive, so a slide never moves twice. Coming back to the page reconnects at once. This covers both the remote and Worship Team phones.

### `v1.0.26`

**Canva Inside AltPresenter**

- **Settings › Canva:**
  - *Before:* Designing a slide or a background in Canva meant a separate browser, downloading the file, finding it in Downloads and copying it into a folder AltPresenter uses.
  - *Now:* **Canva** sits in the Settings list right above **AI Settings**. Clicking it opens Canva maximized in AltPresenter's own window (Settings stays on the page you were on). That window belongs to AltPresenter: it has no taskbar button of its own, it minimizes and comes back with AltPresenter, and it always stays in front of it. A design Canva would open in a new tab opens right in that window instead, and **Back** returns to where you were. The bar has **Back**, **Reload**, **Minimize**, **Maximize/Restore** and **Close**. Minimize folds it into a **Canva** pill next to **GO LIVE**, separate from the 3 editor pills. Click the pill and Canva comes back exactly as you left it. To work in both at once, drag the Canva window to your second screen.
  - **Signing in:** sign in once with the code Canva emails you. Canva keeps its own saved sign-in, separate from the rest of the app, so it stays signed in after restarting AltPresenter and after updates, like a browser. How long a sign-in lasts is Canva's decision, and **Sign out** inside Canva signs out as usual. AltPresenter never sees or stores your sign-in. Google sign-in doesn't work in apps like this one; the emailed code does.
- **Canva › Files Panel:**
  - *Before:* Canva's own **Upload** button opened the Windows file picker wherever it liked.
  - *Now:* A panel on the left lists the folders connected to AltPresenter (Media's Images, Videos, Audio and Presentations folders). **Other folder…** opens any other folder, and you can switch at any time. Open subfolders and go back up, then **drag a file into Canva** to upload it, the same as dragging from File Explorer. The panel button in the bar hides it to give Canva the whole width.
- **Canva › Downloads Saved Where You Choose:**
  - *Before:* Canva's downloads went to the Downloads folder, and a multi-page PNG or JPG came as one .zip.
  - *Now:* A download is caught first, and a .zip is unpacked in the background (files AltPresenter can't use are left out and counted). Then **Save from Canva** says what came in (for example **2 images**, unpacked from **Sunday Slides.zip**) and asks where to put each kind. It offers only folders that suit the files (images to image folders, MP4 to video folders, PPTX/PDF to presentation folders) plus **Other folder…**, with your last choice already selected. **Save** moves the files there and they appear in Media straight away. A name that already exists gets a number rather than replacing anything. **Cancel** keeps nothing.

### `v1.0.25`

**Inputs (Cameras & Capture Devices), Minimize Every Editor, Tidier Presentation Editor, Per-Row Mute & No Song Translations**

- **Functions › Inputs (Cameras & Capture Devices):**
  - *Before:* The Inputs tab only said it was in development.
  - *Now:* Click **+** to add a camera or capture card connected to the computer, name it, and choose **Fill** or **Fit**, the **Quality** (**Best** by default, or **1080p** / **720p** for an older computer), and its **Sound** (the device's own, none, or another sound device). Each input shows its live picture. Click it to put it in PREVIEW, and press **GO LIVE** (or double-click) to show it full screen with its sound through the LIVE output. **BLACK** and **LOGO** only cover it, and its LIVE row has its own mute. **Add to schedule** (or dragging the input onto the schedule) puts it in the order of service, and it also goes live from the Phone Remote. Inputs are deleted like every other list: the trash icon, tick them, **Delete**.
  - **As a background:** with **Use as background** on (the default), the input appears in the **BG** popup right after **None**, with a live picture and an **Input** badge. Songs, Scripture and timers then draw over the camera, which stays silent there. Double-click it to show the camera on its own. Turning the switch off takes it out of the popup.
  - **Unplugged:** the input stays chosen, the projector shows black under the lyrics, and the operator gets a warning. Plugged back in, the picture comes back by itself and the input is listed in the BG popup again.
  - **In use by another app:** like a file Windows won't delete while it's open, a capture device can only be used by one program at a time (all of AltPresenter's windows count as one). If OBS, Zoom or the card's own software has it, the projector shows black while the PREVIEW/LIVE monitors show a red **Camera in use by another app** note, a toast says so once, and the Inputs list marks it **In use by another app**. AltPresenter keeps trying every few seconds, so closing the other app brings the picture back by itself.
- **Minimize Every Editor:**
  - *Before:* Only the Presentation Editor could be minimized, with a **Minimize** button.
  - *Now:* The Song editor (new or edit), Song style, Verse style, Overlays and Timer scenes minimize too, with just a downward chevron. Each minimized editor becomes a pill in the top bar. The first one sits next to **GO LIVE** and later ones go to its left, above the Preview column, with up to **3** at once (the chevron hides when the bar is full). Click a pill to come back exactly where you left off. Opening a different song while one is minimized with unsaved changes asks first.
- **Presentation Editor › Insert Sidebar & Floating AI Builder:**
  - *Before:* The top bar was crowded with Add text, Shape, Add image, Templates and AI Builder, and the sidebar repeated most of them under **Slide actions** (shown only when nothing was selected).
  - *Now:* The top bar keeps only Close, Minimize, the title, Undo/Redo and Save. A new **Insert** section at the top of the right sidebar is always there, even with something selected. It holds text box, box, rounded box, circle, line, **Image from App Media**, **Image from computer** and **Template slides**. Duplicate and delete slide stay in the slide rail. **AI Builder** is a floating button at the bottom centre of the canvas that steps aside while its panel is open.
- **LIVE › Mute Each Row:**
  - *Before:* With the volume strips on, a live video's sound could only be silenced by pausing it.
  - *Now:* Every LIVE row (video, a slide's clip, each audio track, a camera) has its own mute button, so sounds can play together or be silenced one by one.
- **Songs › No Translations:**
  - *Before:* The song editor had a Translation tab, song style had a Translation group, and the LIVE row had an Original/Both/Translation picker.
  - *Now:* All three are gone and songs always show their own lyrics. A translation that an imported song file carried stays stored with the song, so it is never lost, but it is never shown. Bible **Parallel** (two versions side by side) is unchanged.

### `v1.0.24`

**In-App YouTube Search, Background on Its Own, Songs as Written, Hold-Letter Section Shortcuts, Bible Outline, Take Off Air to the Background & Overlays Over Everything**

- **Settings › YouTube Downloader › Search YouTube:**
  - *Before:* You had to find the video in a browser, copy its link and paste it into AltPresenter.
  - *Now:* Search YouTube right inside AltPresenter. Results show their thumbnails, titles, channels, lengths and views in YouTube's own order, and more load as you scroll, like in a browser. Click a result and it appears right under the search with a small loading spinner while its formats are fetched, then pick **MP4** or **MP3**, the quality, and **Download**. The refresh button next to **Search** starts everything over. Already have a link? Paste it into the **Or paste a YouTube link** box right above **Download** (picking a search result never fills that box). (Results match a signed-out YouTube search.)
- **BG › Double-Click to Show a Background on Its Own:**
  - *Before:* A background only appeared behind a song, verse or timer; with nothing live, the projector showed the LOGO.
  - *Now:* **Double-click** a background in the **BG** popup to put it on the screen by itself, even when nothing else is live. Songs, verses and timers sent afterwards draw over that same background without it restarting. Single-click still just chooses the background, and **LOGO** and **BLACK** still cover it. The LIVE header and the Phone Remote show **Background**.
- **Songs › Shown as Written:**
  - *Before:* A song was listed and projected in its sung order, so a chorus sung three times appeared three times, and long songs didn't fit a 13" screen.
  - *Now:* Songs are listed and projected exactly as written in the lyrics, each section once — jump back to the chorus with its shortcut. The editor's **Order** field is hidden (existing orders are kept, just not used).
- **Preview & Live › Compact Song Lists:**
  - *Before:* Each slide was its own padded row with a tag column, and long songs needed a lot of scrolling.
  - *Now:* Each section is one block with its tag (`V1`, `C`, `V2`…) on a small line above its lyrics, and the slide on air (or picked) is highlighted inside it. Click to pick, double-click to send it live, as before.
- **Section Shortcuts › Hold the Letter, Tap the Number:**
  - *Before:* `1`–`9` jumped to a verse, and `C`, `P`, `R`, `I` and `F` jumped to the next chorus, bridge, pre-chorus, intro or ending, so a pressed-twice key could skip ahead.
  - *Now:* Every section works the same way, verses included. A tap of a letter always goes to the first of that kind (**`V`** = Verse 1, **`C`** = Chorus 1, **`P`** = Bridge 1). For a numbered section, **hold the letter and tap the number**: hold **`V`** + tap **`2`** is Verse 2, hold **`C`** + tap **`2`** is Chorus 2 — no waiting and no flash of the first one on the screen. Pressing a section's key again while you're a few lines into it goes back to its first line, and never skips to another section. A number on its own does nothing. The section buttons show **V**, **V+2**, **C**, **C+2** and so on.
- **Bible › Verse Look › Outline:**
  - *Before:* Only song themes could draw an outline around the letters.
  - *Now:* The verse's look (the palette at the foot of the Bible tab) has the same **Outline** switch, with its color and width, so Scripture reads clearly over any photo or video background. It outlines the verse and its reference, and is off until you turn it on.
- **Take Off Air › Back to the Background:**
  - *Before:* Taking something off the air (the LIVE column's buttons, or **Settings › Projection › What is on the projector now**) always went to the LOGO.
  - *Now:* It goes back to the background you chose in **BG**, on the screen by itself; with **None** chosen, or when only the background is up, it goes to the LOGO as before. The automatic end-of-content settings are unchanged.
- **Settings › Opens Where You Left It:**
  - *Before:* Settings always opened on its first page.
  - *Now:* Settings reopens on the last page you used, until you restart AltPresenter (it starts on **Projection** after each launch).
- **Projector › Lines Flow Together:**
  - *Before:* On 2 or more lines per slide, every lyric line started on its own centered row, which looked like a forced line break.
  - *Now:* A slide's lines flow together as one paragraph and wrap naturally across the screen (the translation too). Songs shown with chords keep one line per row so each chord stays over its word.
- **Overlays Over Everything:**
  - *Before:* Overlays (names, banners, bugs) disappeared under **BLACK**, under **LOGO**, and whenever nothing was live.
  - *Now:* An overlay stays up over everything — content, a background on its own, **LOGO** and **BLACK** — until you take it down. Its auto-hide timer keeps counting under BLACK too.

### `v1.0.23`

**Google AI Studio (Gemini 3.5 & 3.1 Flash Lite), Rotation & Retry, Design-Matched AI Edits & Minimize Presentation Editor**

- **Settings › AI Settings › Google AI Studio (`Gemini 3.5 Flash Lite` + `Gemini 3.1 Flash Lite`):**
  - Switched **AI Settings** and the in-editor **AI Presentation Builder** to **Google AI Studio (Gemini)** using **Gemini 3.5 Flash Lite** (default) and **Gemini 3.1 Flash Lite** (`15 RPM · 250K TPM · 500 RPD`), with a built-in default API key, silent secondary key rotation, smart same-key retry before automatic failover across a 2-minute timeout budget, and a live **Cancel** button inside the AI Builder.
- **Presentation Editor › Minimize & Resume Mid-Service:**
  - Added a **Minimize** button to the Presentation Editor header that tucks unsaved or in-progress presentations into a compact **Resume pill** in the Top Bar—unlocking Bible, Songs, Schedule, **GO LIVE**, and all keyboard shortcuts while keeping every slide and undo state intact.
- **AI Builder Overlap & Design-Language Guardrails:**
  - Upgraded slide duplication (`duplicate_slide`) with atomic text replacement and automatic cleanup so duplicating a slide never stacks new lyrics or points over old text, sent full slide background/color/font context (`DECK STYLE`) to Gemini, added automatic white-on-white / low-contrast text protection, and normalized escaped line breaks (`\n`).

### `v1.0.22`

**50 Presentation Templates, Endless-Scroll Gallery & AI Template Catalog Upgrade**

- **Media › Presentations › 50 Built-In 3-Slide Templates (+30 New Unique Designs):**
  - Expanded the Template Gallery from 20 to **50 curated single-word templates** across Dark, Light, Warm, and Vibrant categories (*Nocturne, Basalt, Ebony, Eclipse, Velvet, Abyss, Iron, Shadow, Alabaster, Cloud, Ivory, Pearl, Chalk, Porcelain, Quartz, Silver, Amber, Sienna, Ochre, Nativity, Cinnamon, Saffron, Bronze, Horizon, Pulse, Flame, Prism, Coral, Cobalt, Triumph*), each with distinct **Intro**, **Body**, and **Conclusion** layouts and themes spanning Advent/Christmas, Easter, Youth, Prayer, Worship, Bible Study, Missions, and Church Announcements.
- **Endless-Scroll Gallery & Full AI Template Matching:**
  - Removed the template search bar in favor of clean endless scrolling so you can visually compare all 50 templates in one view (with category tabs **All (50)**, **Dark**, **Light**, **Warm**, and **Vibrant**).
  - Updated the OpenRouter **AI Builder** system prompt dynamically with all 50 templates and church-occasion cues so **Outline (auto template)** automatically selects the best match from all 50 designs.

### `v1.0.21`

**Pro Presentation Design Tools, Smart Guides, 20 Live-Preview 3-Slide Templates & OpenRouter AI Builder**

- **Settings › AI Settings & In-Editor Multi-Line AI Presentation Builder:**
  - Added **Settings › AI Settings** directly below **YouTube Downloader** using **OpenRouter** with **Meta: Muse Ember 1.1 (Free)** as the fast default model and **OpenRouter Free** (`openrouter/free`) as the secondary option with seamless automatic failover whenever the active model is rate-limited or unavailable. Ships ready to use out of the box with a built-in default OpenRouter key while letting operators test connections, save their own custom API key, or **Restore default** anytime.
  - Added a resizable multi-line **AI Builder** drawer inside the Presentation Editor (`Create New` & `Edit`), strictly scoped to building and editing presentations, equipped with all 20 templates, slide/duplication/reorder/delete actions, shapes/lines/borders, text formatting, gradient/solid backgrounds, layering, alignment, automatic anti-cutoff text sizing, and quick prompt buttons (**Outline (auto template)**, **Outline (current template)**, **Duplicate & edit**) — with one-step Undo (`Ctrl+Z`).
- **Settings › Image Finder & Motion BG Finder Built-In Default Key:**
  - **Image Finder** and **Motion BG Finder** now ship with a built-in default Pixabay API key so searches work immediately out of the box, while keeping optional custom API key override and **Restore default** in **Settings › Image Finder**.
- **Media › Presentations › 20 Built-In 3-Slide Templates (`Intro` / `Body` / `Conclusion`):**
  - Clicking **New presentation** now opens a **Template Gallery** with **Start Blank** plus **20 curated one-word templates** (*Obsidian, Cathedral, Parchment, Aurora, Covenant, Sanctuary, Dawn, Marble, Ember, Harvest, Solstice, Vesper, Cedar, Glacier, Crimson, Olive, Beacon, Linen, Nebula, Monolith*), each with live **Intro**, **Body**, and **Conclusion** slide previews and category filtering (**All**, **Dark**, **Light**, **Warm**, **Vibrant**).
  - Existing presentations include a **Templates** toolbar button to insert either **all 3 slides** or any individual **Intro**, **Body**, or **Conclusion** slide straight into the open deck.
- **Shapes, Straight Lines, Borders, Opacity & Layering:**
  - Added **Box**, **Rounded Box**, **Circle**, and **Line** tools in the editor toolbar, with customizable fill color & opacity, **Border / Line style** (Solid, Dashed, Dotted, thickness in pt, color, opacity), **Corner Radius**, and **Soft Shadow**.
  - Added full element layering (**Bring to Front**, **Bring Forward**, **Send Backward**, **Send to Back** or `Ctrl+]` / `Ctrl+[` / `Ctrl+Shift+]` / `Ctrl+Shift+[`), slide alignment buttons (Left/Center/Right/Top/Middle/Bottom), and rotation reset (`0°`) without inspector clipping.
- **Gradient & Tinted Backgrounds, Subfolder App Media Picker & Faster Editing UX:**
  - Slide backgrounds now support **Gradient** (2 colors, angle slider, curated presets), **Image + Overlay Tint** (darken/tint over background photos for instant text legibility), and **Apply background to all slides**.
  - Added an **App Media** image picker (pulling recursively from **Media › Images**, **Backgrounds**, and all nested subfolders with folder badges), external **image drag-and-drop** onto the slide canvas, **Use as slide background** on images, **Smart Snap Alignment Guides** while dragging (`Alt` to disable), **All Caps**, **Line Height**, **Letter Spacing**, bundled display fonts (`Montserrat`, `Source Sans 3`, `Open Sans`, `Caladea`), `Ctrl+D` duplicate, and Arrow/`Shift+Arrow` nudging.

### `v1.0.20`

**Empty Folder Drag-and-Drop Fix, Cleaner Search Folder Labels & AI Removal**

- **Media › Empty Folder & Empty Subfolder Drag-and-Drop Fix:** Fixed OS file drag-and-drop inside empty linked folders and empty nested subfolders (such as `Videos / 1 / 2 / 3`) by using direct native drop-zone listeners, ignoring drag pointer transitions across empty-state labels/icons, and preventing window-focus refreshes from unmounting the empty drop target mid-drag.
- **Media › Immediate Folder Labels on Search (Desktop & Phone Remote):** Recursive search results now show only the immediate folder name containing each item (with ellipsis truncation for long folder names) instead of full nested path chains, keeping thumbnails and rows clean and readable.
- **Settings & Presentation Editor › Removed LLM API & AI Slide Builder:** Removed **Settings › LLM API** and the in-editor **AI Slide Builder** panel for now.

### `v1.0.19`

**In-App Presentation Editor, AI Slide Builder, Media Improvements & In-App Changelogs**

- **Settings › LLM API & AI Slide Builder (Presentation Editor):**
  - Added **Settings › LLM API** directly below **YouTube Downloader** with a **Default LLM** selector and local API key configuration for both **Google AI Studio (Gemini)** (**Gemini 4 Hydrogen** default, **Gemini 3.8 Flash**, **Gemini 3.5 Flash Lite**, **Gemini 3.1 Flash Lite**) and **OpenRouter** (**OpenRouter Free** / `openrouter/free`), with seamless automatic failover between the two providers whenever the primary hits a rate limit or error.
  - Added an **AI Slide Builder** prompt bar with live thinking indicator and one-click Undo inside **Media › Presentations › New presentation / Edit presentation**, equipped with slide/text/background/layout tools and a strict guardrail that declines unrelated non-presentation requests.
- **Media › Deep Subfolder Drag-and-Drop Fix:** Fixed dragging and dropping files into deeply nested linked subfolders (such as 5+ levels deep) and eliminated stuck drag-over overlays across empty subfolder states, navigation bars, cancelled drags (`Escape`/window leave), and folder switches.
- **Media › Presentations › In-App Presentation Editor:**
  - **Edit `.pptx` In Place or Save as Copy:** Select any `.pptx` presentation and click **Edit presentation** (pencil icon) to add, duplicate, reorder (drag-and-drop or Up/Down), or delete slides; edit existing text or add new text boxes (with font family, size, Bold/Italic/Underline, text color, horizontal/vertical alignment, and box fill); add, move, resize, or delete images; change slide backgrounds (keep original, solid color, or image); and Undo/Redo (`Ctrl+Z` / `Ctrl+Y`). Surgical XML patching preserves untouched PowerPoint themes, masters, charts, SmartArt, and speaker notes, while **Save** (`Ctrl+S`) updates Preview, Live, and Phone Remote immediately and **Save as copy** saves a separate copy (`(copy).pptx`).
  - **Create New `.pptx` Decks & Convert Legacy `.ppt` Files:** Click **New presentation** in **Media › Presentations** to create a fresh 16:9 `.pptx` deck inside the current folder and edit it immediately. Selecting a legacy `.ppt` deck prompts to convert it to an editable `.pptx` copy (leaving the original `.ppt` untouched), while non-editable formats (such as `.pdf` or `.odp`) hide the Edit button cleanly.
- **Media › Search Result Folder Locations (Desktop & Phone Remote):** Recursive search results across **Videos**, **Images**, **Presentations**, **Audio**, and **Phone Remote** now display each match's folder location (the current folder's name for root-level hits or the full relative subfolder path such as `2026 / December / Week 2` for nested hits), making it easy to distinguish duplicate or identically named files across folders.
- **Settings › About › Changelogs:** Added a **Changelogs** button right in the **Updates** row that expands an inline, closable history card listing release notes from `v1.0.0` to the latest published `README.md` release, with a **New** badge highlighting versions newer than the running app.

### `v1.0.18`

**Reliable Delta Updates & Clear Update Highlight in About**

- **Updates › Reliable Differential Downloads (~6 MB):** Automatically prunes stale cached `current.blockmap` files in the Windows updater cache whenever a cached blockmap is orphaned, corrupt, or out of sync with the cached `installer.exe`, preventing checksum mismatches that previously forced a full ~186 MB fallback download. Also disables web-installer fallback checks cleanly.
- **Settings › About › Highlighted Update Notice & Streamlined Row:** When a new update is found—especially when AltPresenter auto-redirects to **Settings › About**—a prominent highlighted banner and accented Updates row make it immediately obvious why the screen opened. Removed the extra **What's new** button from the Updates row.

### `v1.0.17`

**Ultimate Guitar Lyrics Finder, Bible Text Search Multi-Verse & Multi-Select Trash Deletion**

- **Desktop Multi-Select Deletion (`Media`, `Songs`, `Timers`, `Overlays`):** Added a Trash button in each panel footer to toggle multi-select deletion across **Media** (both Library and Linked Folders, supporting files, nested subfolders, and recursive search results), **Songs** (both Library and Linked Song Folders), **Functions › Timers**, and **Functions › Overlays**. Any currently selected item starts checked automatically, confirms with a simple Yes/No prompt, and moves disk files and subfolders from linked folders to the OS **Recycle Bin** (Windows) or **Trash** (macOS).
- **Phone Remote › Media Actions & Multi-Select Delete:** Long-pressing a file in **Media** now offers **Download**, **Delete**, and **Select multiple**; long-pressing a folder offers **Delete** and **Select multiple** (without Download). Supports single and batch deletion across both nested folder views and recursive search results, syncing deletions immediately to the Recycle Bin / Trash and desktop view.
- **Bible › Text Search Multi-Verse Selection:** Full-text Bible search hits now support **Shift+Click** and **Shift+Double-Click** to select and project consecutive verse ranges within the same chapter cleanly.
- **Media › Recursive Subfolder Search (Desktop & Phone Remote):** Searching inside any linked Media folder now searches recursively across all nested subfolders (matching both folders and media files) and displays nested folder locations so you can find items buried several levels deep in one step.
- **Media › Compact Item Count:** Added a compact folder and item counter in the Media panel footer (e.g., `2 folders · 14 items`).
- **Settings › Lyrics Finder (Ultimate Guitar Scraper & Browser Fallback):** Title search queries **Ultimate Guitar** directly in the background, keeps the highest-voted chart per artist, scrapes the selected chord sheet on demand while stripping chords/capo notes/links/instrumentals, and preserves Ultimate Guitar's own `[Verse]`, `[Chorus]`, and `[Bridge]` headers. **Open in Browser** and **Part of lyrics** open the built-in browser with `"Lyrics"` appended so you can pick a chart or copy into **Paste Chords or Lyrics**.

### `v1.0.16`

**Cleaner Startup Splash**

- **Startup Splash:** Removed the capability pill badges (`Live Projection`, `Scripture & Multi-Verse`, `Songs & Media`, `Stage & NDI®`) and moved the ministry attribution card cleanly upward underneath the loading progress bar.

### `v1.0.15`

**Phone Remote Presentation Previews, Media Transfer & Desktop Drop-to-Copy**

- **Phone Remote › Real Presentation Thumbnails:** PowerPoint (`.pptx`, `.ppt`, `.odp`) slides now render their real slide artwork, text, embedded images, and fonts on the Phone Remote using the same renderer as the PC app inside a larger 2-column grid so you can always see what slide comes next.
- **Phone Remote › Media Upload & Long-Press Download:**
  - Added a multi-file **Upload** button right beside Search in the **Media** tab to send one or more files from a phone straight into the open linked folder (or default folder for that tab), saving any format cleanly and auto-renaming duplicates (`(2)`).
  - Long-pressing any media item opens a download confirmation card showing its filename and size to save a copy directly to your phone.
- **Desktop Media › Drag-and-Drop Copy:** Dragging files from Explorer/Finder onto any Media tab blurs the view with a highlighted **Drop files here to copy** zone and copies (never moves) dropped files directly into the open folder, auto-renaming duplicates (`(2)`) and keeping originals untouched.
- **Media Subfolder Browsing (Desktop & Phone Remote):** Linked Media folders (**Videos**, **Images**, **Audio**, and **Presentations**) now display subfolders first with custom folder tiles/rows and a compact **Back** / **Parent** navigation bar inside nested folders. Drag-and-drop on desktop, **Open folder**, and **Upload** on Phone Remote automatically target the currently open subfolder.

### `v1.0.14`

**For Every Church**

- **Free for every church:**
  - *Before:* **Settings › About**, the startup splash, the README and each release's notes said AltPresenter was built for the sole use of one church.
  - *Now:* AltPresenter is presented as free, open-source presentation software for **every church**: the About page and splash say **Free and open-source, for every church.**, and new releases are titled that way too. Nothing else about how the app works changed.
- **A home page:** [funnyoldmonkey.github.io/altpresenter](https://funnyoldmonkey.github.io/altpresenter/) shows what AltPresenter does, with screenshots, and downloads the latest version in one click (Windows, or Mac on a Mac).

### `v1.0.13`

**Open a Linked Folder**

- **Media › Videos, Images, Audio and Presentations:**
  - *Before:* With a linked folder picked in the dropdown, the only folder button was **Unlink this folder**; copying files in or out meant finding that folder yourself in File Explorer (or Finder).
  - *Now:* A new **Open folder** button, right before **Unlink**, opens that exact folder on the computer, ready to copy files into it or out of it. Only folders linked in that tab can be opened, and if the folder was moved, renamed or the drive unplugged, the app says so instead of opening something else.

### `v1.0.12`

**New App Icon, Simpler LIVE Header & Background Safety Net**

- **New icon and logo:**
  - *Before:* A gold sanctuary-arch «A» with a keystone, which turned to a blur at taskbar size.
  - *Now:* A stack of three slides with an «A» on the front one, gold on navy, drawn to stay sharp from the 16 px taskbar to the 1024 px Dock. It is used everywhere AltPresenter's icon shows: the Windows installer, uninstaller and shortcuts, the app window and taskbar, the macOS disk image and Dock, Linux, the title bar, the startup splash, Settings › About and the welcome guide. The **phone remote** now has its own icon too (browser tab and iPhone/Android Home Screen). Windows may keep showing the old icon on shortcuts for a while after updating; signing out and back in refreshes it.
- **Simpler LIVE header:**
  - *Before:* With the projector closed, the LIVE column header showed **Projector off** with an **Open projector** button beside it.
  - *Now:* Only the red **Projector off** warning stays. **GO LIVE**, **LOGO** and **BLACK** already open the projector, and **Settings › Screens** still has **Open/Close projector** for the rare manual case.
- **Background safety net (Windows):**
  - *Before:* If the media engine failed on the shared background video (**BG**), the background went black for the rest of the session, while the words stayed on.
  - *Now:* The background is handed to the built-in player on the spot, as live videos, song backgrounds and slide clips already were: it starts again and keeps playing, with nothing else on the projector moving.

### `v1.0.11`

**Phone Remote**

- **Settings › Remote (new, off by default):**
  - Turn on **Allow phones to control AltPresenter** and scan the **QR code** with a phone's camera (or type the address shown) to open the remote in the phone's browser — nothing to install. Add it to the Home Screen to open it like an app next Sunday.
  - Runs on the church's own Wi-Fi/network on **port 9999** (changeable if another program uses it). Only phones that scanned this computer's QR code can connect; **Disconnect all phones** makes a new code and every phone has to scan again.
  - The top bar shows a 📱 mark next to **GO LIVE** while a phone is connected, so whoever is at the MM table knows.
- **The remote (made for one hand on a phone):**
  - A slim bar always says what is live (red while it is on the projector); the projector's **Picture** (about once a second) is hidden by default to leave room for the controls and opens with one tap (the phone remembers). Always-visible **Prev** / **Next**, **BLACK**, **LOGO**, **LIVE** and **STOP** (STOP must be **held** for a second, so a mis-tap can't turn the projector off).
  - **Foolproof two steps:** tapping a song, verse, schedule row, media file, timer or overlay only puts it in a **Ready** card on the phone — the PC's own PREVIEW is not touched — and a big **GO LIVE** button says exactly what it will send (e.g. *GO LIVE with John 3:16-18 · KJV*). It goes through the PC's own GO LIVE, and double taps are ignored.
  - **Live** tab: controls for whatever is on the projector — a song's full lyrics, slide by slide (tap one to go to it) with **Hide lyrics**, the Bible chapter with **Range** for several verses and **Hide text**, presentation slides as pictures, video play/pause/seek/volume, every live audio track (play/pause, volume, stop), the live timer (start/pause, reset), and overlays that are up (**Take down**).
  - **Schedule** (use only), **Bible** (books → chapters → verses, or type a reference like `John 3:16-18`; **Range** picks several verses without a Shift key), **Songs** (search), **Media** (Videos, Images, Audio, Presentations — library and linked folders) and **Functions** (timers and overlays). Settings and editing stay on the PC.
  - If the phone loses the Wi-Fi it says **Not connected**, disables its buttons and reconnects by itself.

### `v1.0.10`

**Integrated Title Bar & Maximized Start**

- **Integrated Title Bar & Maximized Start:**
  - *Before:* A separate grey system title bar sat above the app's own top bar, and the app opened as a smaller window.
  - *Now:* The top bar **is** the window's title bar: the system's minimize / maximize / close buttons (traffic lights on macOS) sit inside it in the app's own colors and follow the light/dark theme. Drag any empty part of the bar to move the window, double-click to maximize/restore, and use Windows snap as usual. Full-screen screens (**Settings**, song/timer/overlay editors, **Programs**, Welcome and What's New) work the same way, and their headers now match the top bar's height. The app always opens **maximized**. On narrower screens, **BG**, **LOGO**, **BLACK**, **LIVE** and **STOP** collapse to icons (tooltips keep their names) to make room for the window buttons.

### `v1.0.9`

**Image Finder & Motion BG Finder (Pixabay), Audio List View, Timers on `BG` & Cleaner About Page**

- **Settings › Image Finder (Below Lyrics Finder):**
  - Paste your free **Pixabay API key** once (from [pixabay.com/api/docs](https://pixabay.com/api/docs/), with a **Get a key** shortcut in the panel). It is saved locally on this computer only, never inside the app or its repository, and can be removed at any time with **Remove key**.
  - Search by keywords (e.g. *sunset mountains*, *worship lights*, *wooden cross*) to see up to **10 landscape, safe-search photos** with thumbnails, size and photographer, then click to select one or more (or **Select all**) and press **Download**.
  - Choose where the images go — **Images** or **Backgrounds** (one or the other, never both). They appear right away in **Media › Images** or the next time you open the top-bar **`BG`** popup, and **Open folder** jumps straight to them.
  - Saves projector-friendly sizes (up to 1920 px wide; a standard Pixabay key provides 1280 px), skips images already downloaded instead of duplicating them, reports any image that could not be downloaded, and caches repeated searches for 24 hours as Pixabay asks.
- **Settings › Motion BG Finder (Below Image Finder):**
  - Uses the same Pixabay API key saved in **Image Finder** (with an **Open Image Finder** shortcut when no key is saved yet).
  - Searches **motion graphics only** (animated backgrounds, no filmed footage), showing up to **10 landscape, safe-search clips** with thumbnails, duration, resolution and file size. **Hover over a clip to preview it moving** (silent, looping, streamed in a small size without saving anything), then click to select one or more (or **Select all**) and press **Download**.
  - Always saves to your **Backgrounds** folder (shown under **Save to**), so the clips appear in the top-bar **`BG`** popup as looping `VIDEO` backgrounds.
  - Downloads the version closest to **1080p** (never 4K, even when Pixabay offers it) as H.264 MP4, with a live **Downloading 2 of 4…** progress bar; unfinished downloads never appear in **`BG`**, failed ones leave nothing behind, and clips already downloaded are skipped.
- **Media › Audio as a Full-Width List:**
  - *Before:* Audio files showed as small thumbnail tiles with a music-note icon, cutting long file names off at the tile's width.
  - *Now:* Compact full-width rows matching the **Songs** tab, so whole file names (artist, key, version) are readable. The track playing live shows the red on-air rail; moved files show **Missing**; resting the pointer shows the full path. Click to preview, double-click to play live, drag to the schedule, search, sort, linked folders and keyboard walking (`Tab`, then `↑` / `↓` / `Home` / `End`) all work as before. **Videos**, **Images** and **Presentations** keep their thumbnail grids.
- **Timers on the Shared `BG` Layer:**
  - All four timer types (**Countdown**, **Countdown to time**, **Clock**, **Stopwatch**) now draw over the top-bar **`BG`** image or looping video, exactly like Songs and Bible, so a pre-service countdown over a motion background flows into the first song or Scripture without the loop cutting or restarting. **None (Black)** shows the timer on plain black; **BLACK** / **LOGO** pause the background as before.
  - Removed the **Background** section from the Timer editor (its preview shows your current **`BG`** instead). Older timers keep their saved settings untouched; their old background is simply no longer drawn.
- **About:** Removed the **License / Source code** row from **Settings › About**.

### `v1.0.8`

**Automatic In-App Lyrics Finder & Release Pipeline Fix**

- **Automatic Background Search in Settings › Lyrics Finder:**
  - Searching by **Song title** or **Part of lyrics** now runs silently in the background via LRCLIB (no browser popup needed), returning up to **10 matching songs** (Title + Artist/Singer) inside Settings so you can click any entry to preview auto-sectioned lyrics (`[Verse 1]`, `[Chorus]`, `[Bridge]`) before importing into the **New Song** editor.
  - Displays **"No matching songs found"** cleanly when empty and preserves **Open Ultimate Guitar** (browser fallback) plus the **Paste Chords or Lyrics** cleaner underneath.
- **Release Workflow:** Fixed draft release publishing (`--draft=false --prerelease=false --latest`) when retrying a tag in `.github/workflows/release.yml`.

### `v1.0.7`

**Lyrics Finder & Rich Startup Loading Screen**

- **Settings › Lyrics Finder (Above YouTube Downloader):** Added initial Ultimate Guitar browser search (by **Song title** or **Part of lyrics**), chord-sheet cleaner, paste-lyrics importer, and pre-fill handoff to the **New Song** editor, plus allowed full link navigation inside the embedded Lyrics Finder browser window.

### `v1.0.6`

**Rich Startup Loading Screen**

- **Enriched Launch Splash Screen (`StartupSplash`):**
  - Displays the current version pill (`v1.0.6`), app tagline, dual-glow backdrop, thicker progress bar with stepped live startup status messages (*Loading church settings & styles…* → *Preparing Bible & song library…* → *Initializing projection & media engine…* → *Ready for worship*), core capability badges (**Live Projection**, **Scripture & Multi-Verse**, **Songs & Media**, **Stage & NDI®**), and an attribution card featuring Psalm 96:1.

### `v1.0.5`

**YouTube Downloader & Clean Live Highlight / Section Jumps**

- **Built-In YouTube Downloader (`Settings › YouTube Downloader`):**
  - Added a dedicated **YouTube Downloader** section right below **System** managed with local `yt-dlp` and `ffmpeg` binaries (auto-checks for tool updates on open and includes per-tool **Check updates** and **Download / Update** buttons with inline progress).
  - Paste any YouTube link to inspect its thumbnail, title, channel, and duration cleanly (with a **Refresh** clear button to start over), then choose **Video (MP4)** (lists all available resolutions from 8K/4K down cleanly) or **Audio (MP3)** (320 / 256 / 192 / 128 kbps) with exact destination folder paths shown inline.
  - Uses multi-fragment concurrent downloads saved straight to AltPresenter's **Videos** or **Audio** folder, displays accurate live progress percentage/speed/ETA (`--no-quiet --progress`), keeps downloading in the background if you navigate away from Settings, and pops up a completion toast anywhere in the app.
- **Direct Redirect to About on Available Updates:**
  - Removed the separate `UpdateAvailableModal` popup; when a new version is detected, AltPresenter opens **Settings › About** directly so you can review notes and download/install in one place.
- **Cleaner Text List Selection & Section Jump Highlight:**
  - Removed browser white focus rectangle outlines from Song and Bible text rows in **Preview** and **Live** so active red live highlights and selections read unambiguously.
  - Fixed jumping to earlier sections (e.g. pressing `1` or clicking `V1` after `C`) so the red live highlight lands on that exact slide and stepping forward continues naturally through `V1` → `V2` instead of springing back.

### `v1.0.4`

**All Caps Styling & Top-Aligned Section Jumps**

- **All Caps for Both Songs & Bible:**
  - Renamed **"Capitals"** → **"All caps"** inside **Song style › Lyrics** for clarity.
  - Added an **"All caps"** switch under **Verse style › Verse** so Scripture passages can be projected in uppercase without altering the underlying Bible text (with automatic fit re-measurement).
- **Top-Align Song Section Jumps (`Preview` & `Live`):**
  - Clicking `V1`, `V2`, `C`, etc. or pressing live section shortcuts (`1`–`9`, `C`, `P`, `R`, `I`, `F`) now scrolls the compact lyric list so the first slide of the target section sits at the top of the list viewport (naturally stopping when near the bottom of the song).
  - Slide-by-slide `↑` / `↓` stepping keeps smooth `nearest` scrolling.

### `v1.0.3`

**Focus-Aware `↑` / `↓` Navigation & Automatic Update Popup**

- **In-App Update Available Popup Modal:**
  - *Before (`v1.0.2`):* Users only saw updates by opening **Settings › About** (or a subtle one-time toast).
  - *Now (`v1.0.3`):* When an update is detected after launch, AltPresenter automatically opens a dedicated **New version** popup modal offering **Download**, **What's new**, **Later**, live download progress, and **Restart and update** / **When the app closes** (suppressed automatically while onboarding wizards or **Settings › About** are open).
- **EasyWorship-Style Focus-Aware `↑` / `↓` Stepping (Bible & Songs):**
  - *Before (`v1.0.2`):* Stepping **Live** Bible verses or Song slides used `←` / `→` while `↑` / `↓` only stepped **Preview**, even though both Preview and Live now display vertical text lists.
  - *Now (`v1.0.3`):* Clicking inside **Live** or sending a Bible verse or Song **LIVE** gives `↑` / `↓` to **Live**; clicking inside **Preview** or selecting a preview item gives `↑` / `↓` to **Preview** without affecting the projector. `←` / `→` and presentation remotes (`PageUp` / `PageDown`) continue to step **Live**, and **Presentations (PPT/PDF)** keep their existing `←` / `→` (Live) and `↑` / `↓` (Preview) behavior.

### `v1.0.2`

**Independent Persistent Backgrounds, EasyWorship-Style Text Lists & Multi-Verse Bible**

- **Independent `BG` Layer & Top-Bar Picker:**
  - *Before (`v1.0.0`–`v1.0.1`):* Backgrounds were configured separately inside Song themes and Bible Verse Style, causing backgrounds to cut or video loops to restart whenever switching between Songs and Scripture.
  - *Now (`v1.0.2`):* A single shared **Backgrounds (`BG`)** stage layer renders behind both Songs and Bible verses with an opaque top-bar **`BG`** popup listing **None (Black)** plus all images (`IMG`) and looping videos (`VIDEO`) from your configured **Backgrounds** folder, alongside **Refresh** and **Open folder** actions.
- **Dedicated Backgrounds Folder & Guided Upgrade Migration:**
  - *Before:* Starter backgrounds lived inside theme records and had no user-facing Backgrounds folder setting.
  - *Now:* Added a **Backgrounds** folder step in the Welcome wizard and in **Settings › System › File folders** (with **Choose folder…** and **Reset** matching Videos/Images/Audio/Presentations). Existing `v1.0.0`/`v1.0.1` installs show a one-time startup migration modal that copies (never deletes) existing starter, theme, and verse backgrounds into the chosen folder.
- **Unified Single Song Style (Replaced Multi-Themes):**
  - *Before:* Songs relied on managing multiple Song Themes and per-song theme dropdowns.
  - *Now:* Replaced multi-theme management with one clean **Song Style** editor (under the Songs palette icon), automatically migrating your previous default theme typography into `songs.style`.
- **Multi-Verse Bible Projection & `←` / `→` Stepping:**
  - *Before:* Only single verses could be projected at a time.
  - *Now:* Select consecutive verse ranges via `Shift+Click`, `Shift+Double-Click`, double-clicking inside an existing selection, or typing ranges (`John 3:16-18` / `1-5`) in the Bible reference box. Multi-verse projections auto-fit cleanly with compact superscript verse numbers and updated range references (e.g., `Genesis 1:1-3`), and pressing `←` / `→` steps cleanly to the preceding or next single verse.
- **Compact EasyWorship-Style Text Lists in Preview & Live:**
  - *Before:* Songs and Bible chapters in **Preview** and **Live** displayed in square 16:9 / card tiles that clipped longer verses and required lots of vertical scrolling for 1–2 line song slides.
  - *Now:* **Preview** and **Live** display Songs and Bible chapters as clean, divider-separated full-width text rows (`V1`, `C`, etc. labeled once per section with section color bars and no slide-number clutter; Bible rows keep verse numbers, highlight the full active range, and support `Shift+Click` directly in **Preview** and **Live**). The **Song Editor** retains 16:9 visual slide previews while editing.
- **Bible Live Hide Button (`T`) & Live Song Keycap Badges:**
  - Added the **Hide/Show the verse (`T`)** eye toggle button and **Verse hidden** badge to the Bible **LIVE** transport bar, matching the Song **LIVE** panel (`T` hides text over the running background without disturbing video loops).
  - Added compact keyboard shortcut keycap badges directly inside the live Song section buttons (`V1 [1]`, `C [C]`, etc.).
- **English-Only Streamlined Interface & Bundled Bibles:**
  - *Before:* UI included multi-language switchers (Spanish/Italian/Portuguese/English) and 9 non-English/English bundled Bibles.
  - *Now:* Locked the interface cleanly to **English** across Welcome, Settings, and menus, and streamlined the built-in catalog to English public-domain Bibles (**KJV**, **ASV**, **WEB**) while preserving full Zefania XML / OSIS / USFX / MyBible / JSON import support for any translation.

### `v1.0.1`

**GitHub Release Auto-Updater & Documentation**

- **In-App Update Checker Targeted to AltPresenter:** Added automatic startup update checking and manual **Check for updates** in **Settings › About**, pointing exclusively to `https://github.com/funnyoldmonkey/altpresenter/releases/latest` (SHA-512 verified before download/install, never downloading automatically mid-service).
- **Enriched About Page & Documentation:** Expanded **Settings › About** with AltPresenter attribution and capability details and updated repository documentation.

### `v1.0.0`

**Initial AltPresenter Release**

- **Full Rebranding & Attribution:** Rebuilt by **Jall Fiel**, replacing upstream branding, icons, installer Publisher metadata, and **Settings › About** credits.
- **Clean Startup & Explicit Live Projection (`STOP` Control):**
  - *Before (upstream):* Projected `LOGO` or `BLACK` onto the second screen immediately on launch and had no button to stop projecting without closing the app.
  - *Now:* Launches with a 6-second branded startup splash screen without taking over the second display until the operator explicitly clicks **LIVE**, **LOGO**, or **BLACK**, and adds a top-bar **STOP** button to close the projector window cleanly at any time.
- **Sample JSON Bible Export:** Added **Download sample JSON** in **Settings › Bible** generating a multi-book/multi-chapter sample template that validates and imports cleanly.
- **Automated Releases:** Configured GitHub Actions builds for Windows (`AltPresenter-win-x64.exe`) and macOS (`AltPresenter-mac-arm64.dmg`).

---

## Updates & Data Safety

AltPresenter checks **only** [`https://github.com/funnyoldmonkey/altpresenter/releases/latest`](https://github.com/funnyoldmonkey/altpresenter/releases/latest) via Electron Updater metadata (`latest.yml` / `latest-mac.yml`):

1. **Quiet Launch Check & Direct Redirect to About:** Checks once 10 seconds after startup (configurable via **Settings › About › Check when the app opens**). When a newer version is found (and setup wizards are closed), AltPresenter redirects straight to **Settings › About**.
2. **Manual Check Anytime:** Click **Check for updates** in **Settings › About** to query the latest release on demand.
3. **Never Interrupts a Service:** Close **Settings** at any time to dismiss; no bytes download until you click **Download**. Every package is verified against its published SHA-512 checksum before installation, and you can choose **Restart and update** or **When the app closes**.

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

1. Update `"version"` in `package.json` and `package-lock.json` (for example, `1.0.25`).
2. Commit and push to `main`, then push a matching tag:
   ```bash
   git tag v1.0.25
   git push origin v1.0.25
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

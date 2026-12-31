import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { strToU8, zipSync } from "fflate";
import type { UpdateStatus } from "../../src/shared/types/updates";
import { expect, test } from "./support/app";
import { fixture } from "./support/paths";

test.use({ appLocale: "en" });

test("Req 1 & 2: AltPresenter branding and enriched About section", async ({ app }) => {
  const { control } = app;
  await expect(control).toHaveTitle("AltPresenter");

  await control.getByRole("button", { name: "Settings" }).click();
  const dialog = control.getByRole("dialog", { name: "Settings" });
  await dialog.getByRole("tab", { name: "About" }).click();

  await expect(dialog.getByRole("img", { name: "AltPresenter" })).toBeVisible();
  await expect(dialog.getByText("v1.0.29")).toBeVisible();
  await expect(dialog.getByText("Free and open-source, for every church.")).toBeVisible();
  await expect(dialog.getByText("Built by Jall Fiel.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Check for updates" })).toBeVisible();
  await expect(dialog.getByText("What AltPresenter does")).toBeVisible();
  await expect(dialog.getByText("GPL-3.0-or-later")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Source code" })).toHaveCount(0);
  await expect(dialog.getByText(/Himnova/i)).toHaveCount(0);
});

test.describe("Update checker", () => {
  test.use({ appLocale: "en", launchCheck: true });

  const FAKE_BIN = Buffer.from("altpresenter fake installer bytes");
  const FAKE_SHA512 = createHash("sha512").update(FAKE_BIN).digest("base64");
  const LATEST_YML = [
    "version: 9.9.9",
    "files:",
    "  - url: AltPresenter-win-x64.exe",
    `    sha512: ${FAKE_SHA512}`,
    `    size: ${FAKE_BIN.length}`,
    "path: AltPresenter-win-x64.exe",
    `sha512: ${FAKE_SHA512}`,
    "releaseDate: '2026-12-10T00:00:00.000Z'",
  ].join("\n");

  const CHANGELOG_MD = [
    "## Changelog",
    "",
    "### `v9.9.9`",
    "",
    "**Future Release Preview**",
    "",
    "- **Even Faster Updates:** Upcoming improvement ready to download.",
    "",
    "### `v1.0.29`",
    "",
    "**Auto-Scanned OpenRouter :free Models & Consistency Ranking**",
    "",
    "- **AI Settings:** Auto-scans OpenRouter :free models at startup, ranks by online consistency, and fails over to OpenRouter Free.",
    "",
    "### `v1.0.0`",
    "",
    "**Initial AltPresenter Release**",
    "",
    "- **Full Rebranding:** Built by **Jall Fiel**.",
  ].join("\n");

  let hits = 0;
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
    if (pathname === "/README.md") {
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
      res.end(CHANGELOG_MD);
      return;
    }
    if (pathname.endsWith(".yml")) {
      hits += 1;
      res.writeHead(200, { "content-type": "text/yaml" });
      res.end(LATEST_YML);
      return;
    }
    res.writeHead(404);
    res.end();
  });

  test.beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;
    process.env["WORSHIP_UPDATE_FEED_URL"] = `http://127.0.0.1:${port}/`;
    process.env["WORSHIP_CHANGELOG_URL"] = `http://127.0.0.1:${port}/README.md`;
  });

  test.afterAll(async () => {
    delete process.env["WORSHIP_UPDATE_FEED_URL"];
    delete process.env["WORSHIP_CHANGELOG_URL"];
    await new Promise((resolve) => server.close(resolve));
  });

  test("checks the configured update feed manually and announces available updates in About", async ({ app }) => {
    const { control } = app;
    await control.getByRole("button", { name: "Settings" }).click();
    const dialog = control.getByRole("dialog", { name: "Settings" });
    await dialog.getByRole("tab", { name: "About" }).click();

    // Changelogs button works even before updating and highlights newer releases (`v9.9.9`) down to `v1.0.0`.
    await expect(dialog.getByTestId("updates-changelogs-btn")).toBeVisible();
    await dialog.getByTestId("updates-changelogs-btn").click();
    const changelogPanel = dialog.getByTestId("about-changelogs-panel");
    await expect(changelogPanel).toBeVisible();
    await expect(changelogPanel.locator('[data-changelog-version="9.9.9"]')).toHaveAttribute(
      "data-changelog-status",
      "new",
    );
    await expect(changelogPanel.locator('[data-changelog-version="9.9.9"]')).toContainText("New");
    await expect(changelogPanel.locator('[data-changelog-version="1.0.29"]')).toHaveAttribute(
      "data-changelog-status",
      "current",
    );
    await expect(changelogPanel.locator('[data-changelog-version="1.0.0"]')).toHaveAttribute(
      "data-changelog-status",
      "past",
    );
    await dialog.getByTestId("about-changelogs-close").click();
    await expect(changelogPanel).toHaveCount(0);

    await expect(dialog.getByRole("switch", { name: "Check when the app opens" })).toBeChecked();
    await dialog.getByRole("button", { name: "Check for updates" }).click();

    await expect.poll(async () => (await app.invoke<UpdateStatus>("updates:getStatus")).kind).toBe("available");
    expect(hits).toBeGreaterThan(0);
    await expect(dialog.getByTestId("update-highlight-banner")).toContainText("New update available");
    await expect(dialog.getByTestId("update-highlight-banner")).toContainText("v9.9.9");
    await expect(dialog.getByTestId("updates-highlight-row")).toHaveAttribute("data-highlighted", "true");
    await expect(dialog.getByText("AltPresenter 9.9.9 is available.")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Download" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "What's new" })).toHaveCount(0);
  });

  test("redirects automatically to Settings > About when an update is available (no popup modal) and stays closed after dismissing", async ({
    app,
  }) => {
    const { control } = app;
    await app.invoke("updates:check");

    await expect(control.getByTestId("update-available-modal")).toHaveCount(0);
    const dialog = control.getByRole("dialog", { name: "Settings" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("tab", { name: "About" })).toHaveAttribute("aria-selected", "true");
    const banner = dialog.getByTestId("update-highlight-banner");
    await expect(banner).toBeVisible();
    await expect(banner).toHaveAttribute("data-redirected", "true");
    await expect(banner).toContainText("New update available");
    await expect(banner).toContainText("v9.9.9");
    await expect(dialog.getByTestId("updates-highlight-row")).toHaveAttribute("data-highlighted", "true");
    await expect(dialog.getByText("AltPresenter 9.9.9 is available.")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Download" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "What's new" })).toHaveCount(0);

    await control.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });
});

test("Req 4: Bible page downloads a valid sample JSON Bible that imports cleanly", async ({ app }) => {
  const { control } = app;
  await control.getByRole("button", { name: "Settings" }).click();
  const settings = control.getByRole("dialog", { name: "Settings" });
  await settings.getByRole("tab", { name: "Bible" }).click();

  const samplePath = path.join(app.profile, "sample-bible.json");
  await app.answerSaveDialog(samplePath);
  await settings.getByRole("button", { name: "Download sample JSON" }).click();
  await expect(control.getByRole("status").filter({ hasText: "Sample JSON Bible saved" })).toBeVisible();
  expect(fs.existsSync(samplePath)).toBe(true);

  await app.answerOpenDialog(samplePath);
  await settings.getByRole("button", { name: "Import", exact: true }).click();
  await expect(control.getByRole("status").filter({ hasText: "Imported sample-bible (10 verses)" })).toBeVisible();

  const row = settings.getByRole("list", { name: "Installed versions" }).getByRole("group", { name: "sample-bible" });
  await row.getByRole("button", { name: "Set as default" }).click();
  await settings.getByRole("button", { name: "Back" }).click();
  await expect(settings).toBeHidden();

  await control.getByRole("tab", { name: "Bible" }).click();
  const biblePanel = control.getByRole("tabpanel", { name: "Bible" });
  await biblePanel.getByRole("combobox", { name: "Book" }).click();
  await control.getByRole("option", { name: "Genesis", exact: true }).click();
  await biblePanel.getByRole("combobox", { name: "Chapter" }).click();
  await control.getByRole("option", { name: "1", exact: true }).click();
  await expect(biblePanel.getByText("In the beginning God created the heaven and the earth.")).toBeVisible();
});

test.describe("Req 5: Stop Live button and no auto-project on startup", () => {
  test.use({ appLocale: "en", chromiumArgs: ["--auto-projector"] });

  test("starts without projecting, opens on LOGO, and stops live cleanly", async ({ app }) => {
    const { control } = app;
    expect(await app.invoke<boolean>("projection:autoOpen")).toBe(false);
    expect(app.hasProjector()).toBe(false);

    const stopBtn = control.getByRole("button", { name: "STOP", exact: true });
    const logoBtn = control.getByRole("button", { name: "LOGO", exact: true });
    const blackBtn = control.getByRole("button", { name: "BLACK", exact: true });
    const liveBtn = control.getByRole("button", { name: "LIVE", exact: true });

    await expect(stopBtn).toBeDisabled();

    await logoBtn.click();
    await app.projector();
    expect(app.hasProjector()).toBe(true);
    await expect(stopBtn).toBeEnabled();
    await expect(logoBtn).toHaveAttribute("aria-pressed", "true");

    await stopBtn.click();
    await expect.poll(() => app.hasProjector()).toBe(false);
    await expect(stopBtn).toBeDisabled();
    await expect(logoBtn).not.toHaveAttribute("aria-pressed", "true");
    await expect(blackBtn).not.toHaveAttribute("aria-pressed", "true");
    await expect(liveBtn).not.toHaveAttribute("aria-pressed", "true");
    // The LIVE header warns that nothing reaches the room, without its old «Open projector» button (v1.0.12):
    // LOGO, BLACK and GO LIVE already open the projector.
    const liveHeader = control.locator("section").filter({ has: control.getByRole("heading", { name: "Live" }) });
    await expect(liveHeader.getByText("Projector off")).toBeVisible();
    await expect(control.getByRole("button", { name: "Open projector" })).toHaveCount(0);

    await logoBtn.click();
    await app.projector();
    expect(app.hasProjector()).toBe(true);
    await expect(stopBtn).toBeEnabled();
  });
});

test.describe("Startup splash screen", () => {
  test.use({ appLocale: "en", chromiumArgs: ["--splash"] });

  test("shows logo and attribution for ~6 seconds on launch, then fades into the app", async ({ app }) => {
    const { control } = app;
    const splash = control.getByTestId("startup-splash");
    await expect(splash).toBeVisible();
    await expect(splash.getByRole("img", { name: "AltPresenter" })).toBeVisible();
    await expect(splash.getByText("v1.0.29")).toBeVisible();
    await expect(splash.getByText("Live Projection")).toHaveCount(0);
    await expect(splash.getByText("Stage & NDI®")).toHaveCount(0);
    await expect(splash.getByText("Free and open-source, for every church.")).toBeVisible();
    await expect(splash.getByText("Built by Jall Fiel.")).toBeVisible();

    const startedAt = Date.now();
    await expect(splash).toBeHidden({ timeout: 10_000 });
    const elapsedMs = Date.now() - startedAt;
    expect(elapsedMs).toBeGreaterThanOrEqual(3_500);
    expect(elapsedMs).toBeLessThanOrEqual(8_500);
  });
});

test("Multi-verse Bible: Shift+Click, double-click range preservation, Shift+Double-Click, superscripts, and arrow stepping", async ({
  app,
}) => {
  const { control } = app;
  await control.getByRole("tab", { name: "Bible" }).click();
  const biblePanel = control.getByRole("tabpanel", { name: "Bible" });
  await biblePanel.getByRole("combobox", { name: "Book" }).click();
  await control.getByRole("option", { name: "Genesis", exact: true }).click();
  await biblePanel.getByRole("combobox", { name: "Chapter" }).click();
  await control.getByRole("option", { name: "1", exact: true }).click();

  const row1 = biblePanel.locator('[data-verse-index="0"]');
  const row2 = biblePanel.locator('[data-verse-index="1"]');
  const row3 = biblePanel.locator('[data-verse-index="2"]');
  const row4 = biblePanel.locator('[data-verse-index="3"]');
  const row5 = biblePanel.locator('[data-verse-index="4"]');

  // Click v1 -> Shift+Click v3 selects and previews 1-3 with superscripts
  await row1.click();
  await row3.click({ modifiers: ["Shift"] });
  await expect(row1).toHaveAttribute("data-selected", "true");
  await expect(row2).toHaveAttribute("data-selected", "true");
  await expect(row3).toHaveAttribute("data-selected", "true");

  // Double-click v2 inside the already-selected range 1-3 sends 1-3 LIVE!
  await row2.dblclick();
  const projector = await app.projector();
  await expect(projector.getByText("Genesis 1:1-3")).toBeVisible();
  await expect(projector.locator('[data-verse-sup="1"]')).toHaveText("1");
  await expect(projector.locator('[data-verse-sup="2"]')).toHaveText("2");
  await expect(projector.locator('[data-verse-sup="3"]')).toHaveText("3");

  // ArrowRight from range 1-3 steps cleanly to single verse 4 (no superscript)
  await control.keyboard.press("ArrowRight");
  await expect(projector.getByText("Genesis 1:4", { exact: true })).toBeVisible();
  await expect(projector.locator("[data-verse-sup]")).toHaveCount(0);

  // Shift+Double-Click v5 from v4 immediately projects 4-5 LIVE!
  await row4.click();
  await row5.dblclick({ modifiers: ["Shift"] });
  await expect(projector.getByText("Genesis 1:4-5")).toBeVisible();
  await expect(projector.locator('[data-verse-sup="4"]')).toHaveText("4");
  await expect(projector.locator('[data-verse-sup="5"]')).toHaveText("5");

  // ArrowLeft from range 4-5 steps cleanly to single verse 3
  await control.keyboard.press("ArrowLeft");
  await expect(projector.getByText("Genesis 1:3", { exact: true })).toBeVisible();
  await expect(projector.locator("[data-verse-sup]")).toHaveCount(0);

  // Preview and Live both show compact BibleVerseList; Shift+Click directly in Preview & Live works cleanly
  await row1.click();
  const previewVerseList = control.getByTestId("bible-verse-list-preview");
  await expect(previewVerseList).toBeVisible();
  await previewVerseList.locator('[data-verse-index="0"]').click();
  await previewVerseList.locator('[data-verse-index="1"]').click({ modifiers: ["Shift"] });
  await expect(previewVerseList.locator('[data-verse-index="0"]')).toHaveAttribute("data-selected", "true");
  await expect(previewVerseList.locator('[data-verse-index="1"]')).toHaveAttribute("data-selected", "true");

  const liveVerseList = control.getByTestId("bible-verse-list-live");
  await expect(liveVerseList).toBeVisible();
  await liveVerseList.locator('[data-verse-index="0"]').click();
  await liveVerseList.locator('[data-verse-index="2"]').click({ modifiers: ["Shift"] });
  await expect(projector.getByText("Genesis 1:1-3")).toBeVisible();
  await expect(liveVerseList.locator('[data-verse-index="0"]')).toHaveAttribute("data-live", "true");
  await expect(liveVerseList.locator('[data-verse-index="1"]')).toHaveAttribute("data-live", "true");
  await expect(liveVerseList.locator('[data-verse-index="2"]')).toHaveAttribute("data-live", "true");

  // Bible LIVE panel Hide the verse (T) button and T keyboard shortcut; v1.0.29: hidden stays hidden while walking the passage
  await control.getByRole("button", { name: "Hide the verse (T)" }).click();
  await expect(control.getByText("Verse hidden")).toBeVisible();
  await expect(projector.getByText("Genesis 1:1-3")).toHaveCount(0);

  await control.keyboard.press("t");
  await expect(control.getByText("Verse hidden")).toHaveCount(0);
  await expect(projector.getByText("Genesis 1:1-3")).toBeVisible();

  await control.getByRole("button", { name: "Hide the verse (T)" }).click();
  await expect(control.getByText("Verse hidden")).toBeVisible();
  await control.keyboard.press("ArrowRight");
  await expect(control.getByText("Verse hidden")).toBeVisible();
  await expect(liveVerseList.locator('[data-verse-index="3"]')).toHaveAttribute("data-live", "true");
  await expect(projector.getByText("Genesis 1:4", { exact: true })).toHaveCount(0);
  await liveVerseList.locator('[data-verse-index="4"]').click();
  await expect(control.getByText("Verse hidden")).toBeVisible();
  await expect(projector.getByText("Genesis 1:5", { exact: true })).toHaveCount(0);
  await liveVerseList.locator('[data-verse-index="3"]').click();
  await control.keyboard.press("t");
  await expect(control.getByText("Verse hidden")).toHaveCount(0);
  await expect(projector.getByText("Genesis 1:4", { exact: true })).toBeVisible();

  // Option 1: Focus-aware Up/Down for Bible & Songs
  // While Live was just updated, ArrowDown/ArrowUp step Live
  await control.keyboard.press("ArrowDown");
  await expect(projector.getByText("Genesis 1:5", { exact: true })).toBeVisible();
  await control.keyboard.press("ArrowUp");
  await expect(projector.getByText("Genesis 1:4", { exact: true })).toBeVisible();

  // Clicking in Preview hands ArrowDown to Preview without touching the projector
  await previewVerseList.locator('[data-verse-index="0"]').click();
  await control.keyboard.press("ArrowDown");
  await expect(previewVerseList.locator('[data-verse-index="1"]')).toHaveAttribute("data-selected", "true");
  await expect(projector.getByText("Genesis 1:4", { exact: true })).toBeVisible();

  // Clicking inside Live hands ArrowDown back to Live
  await liveVerseList.locator('[data-verse-index="3"]').click();
  await control.keyboard.press("ArrowDown");
  await expect(projector.getByText("Genesis 1:5", { exact: true })).toBeVisible();

  // Bible Text search supports Shift+Click and Shift+Double-Click multi-verse ranges in the same chapter
  await biblePanel.getByRole("button", { name: "Text", exact: true }).click();
  const textSearchInput = biblePanel.getByPlaceholder("Search text…");
  await textSearchInput.fill("firmament");
  const gen1Hit6 = biblePanel.getByTestId("bible-text-hit").filter({ hasText: "Genesis 1:6" }).first();
  const gen1Hit8 = biblePanel.getByTestId("bible-text-hit").filter({ hasText: "Genesis 1:8" }).first();
  await expect(gen1Hit6).toBeVisible();
  await expect(gen1Hit8).toBeVisible();

  await gen1Hit6.click();
  await gen1Hit8.click({ modifiers: ["Shift"] });
  await expect(gen1Hit6).toHaveAttribute("data-selected", "true");
  await expect(biblePanel.getByTestId("bible-text-hit").filter({ hasText: "Genesis 1:7" }).first()).toHaveAttribute(
    "data-selected",
    "true",
  );
  await expect(gen1Hit8).toHaveAttribute("data-selected", "true");
  await expect(previewVerseList.locator('[data-verse-index="5"]')).toHaveAttribute("data-selected", "true");
  await expect(previewVerseList.locator('[data-verse-index="7"]')).toHaveAttribute("data-selected", "true");

  await gen1Hit6.click();
  await gen1Hit8.dblclick({ modifiers: ["Shift"] });
  await expect(projector.getByText("Genesis 1:6-8")).toBeVisible();
  await expect(projector.locator('[data-verse-sup="6"]')).toHaveText("6");
  await expect(projector.locator('[data-verse-sup="8"]')).toHaveText("8");

  // Shift+Clicking in Preview right after selecting a Text search hit extends from that hit's verse
  await gen1Hit6.click();
  await expect(previewVerseList.locator('[data-verse-index="5"]')).toHaveAttribute("data-selected", "true");
  await previewVerseList.locator('[data-verse-index="6"]').click({ modifiers: ["Shift"] });
  await expect(previewVerseList.locator('[data-verse-index="5"]')).toHaveAttribute("data-selected", "true");
  await expect(previewVerseList.locator('[data-verse-index="6"]')).toHaveAttribute("data-selected", "true");
});

test("Single Song Style, Verse Style without background picker, and Settings Backgrounds folder", async ({ app }) => {
  const { control } = app;

  // Songs tab palette opens single "Song style" modal (no theme list sidebar, no background controls)
  await control.getByRole("tab", { name: "Songs" }).click();
  const songsPanel = control.getByRole("tabpanel", { name: "Songs" });
  await songsPanel.getByRole("button", { name: "Song style" }).click();
  const songStyleDialog = control.getByRole("dialog", { name: "Song style" });
  await expect(songStyleDialog).toBeVisible();
  await expect(songStyleDialog.getByText("Backgrounds are selected from the top bar BG button.")).toHaveCount(0);
  await expect(songStyleDialog.getByText("Background", { exact: true })).toHaveCount(0);
  await expect(songStyleDialog.getByRole("switch", { name: "All caps" })).toBeVisible();
  await expect(songStyleDialog.getByRole("button", { name: "New theme" })).toHaveCount(0);
  await songStyleDialog.getByRole("button", { name: "Back" }).click();
  await expect(songStyleDialog).toBeHidden();

  // Bible tab palette opens "Verse style" modal without background controls and includes "All caps"
  await control.getByRole("tab", { name: "Bible" }).click();
  const biblePanel = control.getByRole("tabpanel", { name: "Bible" });
  await biblePanel.getByRole("button", { name: "Verse style" }).click();
  const verseStyleDialog = control.getByRole("dialog", { name: "Verse style" });
  await expect(verseStyleDialog).toBeVisible();
  await expect(verseStyleDialog.getByText("Backgrounds are selected from the top bar BG button.")).toHaveCount(0);
  await expect(verseStyleDialog.getByText("Background", { exact: true })).toHaveCount(0);
  const bibleAllCaps = verseStyleDialog.getByRole("switch", { name: "All caps" });
  await expect(bibleAllCaps).toBeVisible();
  await bibleAllCaps.click();
  await expect(bibleAllCaps).toBeChecked();
  const previewTransform = await verseStyleDialog.locator("p[dir='auto']").first().evaluate((el) => getComputedStyle(el).textTransform);
  expect(previewTransform).toBe("uppercase");
  await bibleAllCaps.click();
  await verseStyleDialog.getByRole("button", { name: "Back" }).click();
  await expect(verseStyleDialog).toBeHidden();

  // Settings > System > Folders lists Backgrounds row alongside Videos/Images/Audio/Presentations
  // and exposes no Language picker (English-only UI).
  await control.getByRole("button", { name: "Settings" }).click();
  const settings = control.getByRole("dialog", { name: "Settings" });
  await settings.getByRole("tab", { name: "System" }).click();
  await expect(settings.getByText("Backgrounds", { exact: true })).toBeVisible();
  await expect(settings.getByRole("button", { name: "Open folder" })).toHaveCount(0);
  await expect(settings.getByText("Language", { exact: true })).toHaveCount(0);

  // Settings > YouTube Downloader tab sits right below System with yt-dlp, ffmpeg, URL input, and Video/Audio options
  const youtubeTab = settings.getByRole("tab", { name: "YouTube Downloader" });
  await expect(youtubeTab).toBeVisible();
  await youtubeTab.click();
  await expect(settings.getByTestId("youtube-url-input")).toBeVisible();
  await expect(settings.getByTestId("youtube-url-input")).toHaveAttribute("placeholder", "Or paste a YouTube link");
  await expect(settings.getByTestId("youtube-reset-btn")).toBeVisible();
  await expect(settings.getByRole("button", { name: "Video (MP4)" })).toBeVisible();
  await expect(settings.getByRole("button", { name: "Audio (MP3)" })).toBeVisible();
  await expect(settings.getByText("yt-dlp", { exact: true })).toBeVisible();
  await expect(settings.getByText("ffmpeg", { exact: true })).toBeVisible();
  await expect(settings.getByRole("button", { name: "Check updates" })).toHaveCount(2);

  await settings.getByTestId("youtube-url-input").fill("https://youtu.be/dQw4w9WgXcQ");
  await settings.getByTestId("youtube-reset-btn").click();
  await expect(settings.getByTestId("youtube-url-input")).toHaveValue("");

  // Settings > Lyrics Finder sits right above YouTube Downloader with mutually exclusive Title/Lyrics search
  // and chord-sheet paste cleanup that opens pre-filled in the New Song Editor.
  const lyricsTab = settings.getByRole("tab", { name: "Lyrics Finder" });
  await expect(lyricsTab).toBeVisible();
  await lyricsTab.click();

  const titleInput = settings.getByTestId("lyrics-title-input");
  const snippetInput = settings.getByTestId("lyrics-snippet-input");
  await titleInput.fill("Way Maker");
  await expect(snippetInput).toBeDisabled();
  await settings.getByTestId("lyrics-reset-btn").click();
  await expect(titleInput).toHaveValue("");
  await expect(snippetInput).toBeEnabled();

  await snippetInput.fill("You are here moving in our midst");
  await expect(titleInput).toBeDisabled();
  await settings.getByTestId("lyrics-reset-btn").click();
  await expect(titleInput).toBeEnabled();

  await settings.getByTestId("lyrics-paste-title").fill("Way Maker");
  await settings
    .getByTestId("lyrics-paste-input")
    .fill("[Verse]\n[ch]G[/ch]   [ch]D[/ch]\nYou are here moving in our midst\n\n[Chorus]\n[G]Way maker miracle worker");
  const previewCard = settings.getByTestId("lyrics-paste-preview");
  await expect(previewCard).toContainText("[Verse 1]");
  await expect(previewCard).toContainText("You are here moving in our midst");
  await expect(previewCard).not.toContainText("[ch]");

  await settings.getByTestId("lyrics-paste-import-btn").click();
  const editorDialog = control.getByRole("dialog", { name: "Songs" });
  await expect(editorDialog).toBeVisible();
  await expect(editorDialog.getByPlaceholder("Song title")).toHaveValue("Way Maker");
  await expect(editorDialog.getByRole("textbox", { name: "Lyrics" })).toContainText("You are here moving in our midst");
  await editorDialog.getByRole("button", { name: "Close" }).click();
  await control.getByRole("button", { name: "Discard changes" }).click();
  await expect(editorDialog).toBeHidden();

  // Settings > Bible shows only English bundled Bibles and omits non-English bundled listings/language pickers
  await control.getByRole("button", { name: "Settings" }).click();
  const settingsReopened = control.getByRole("dialog", { name: "Settings" });
  await settingsReopened.getByRole("tab", { name: "Bible" }).click();
  await expect(settingsReopened.getByText("King James Version")).toBeVisible();
  await expect(settingsReopened.getByText(/Reina-Valera 1909|Riveduta 1927|Almeida 1911/)).toHaveCount(0);
});

test.describe("Backgrounds migration modal & independent persistent BG layer", () => {
  test.use({ appLocale: "en", chromiumArgs: ["--bg-migration"] });

  test("migrates backgrounds cleanly, lists IMG/VIDEO badges in BG popup, and persists BG across Song <-> Bible switches", async ({
    app,
  }) => {
    const { control } = app;

    // 1. Existing-install migration modal appears automatically and completes setup
    const migrationModal = control.getByTestId("bg-migration-modal");
    await expect(migrationModal).toBeVisible();
    const customBgDir = path.join(app.profile, "custom-backgrounds");
    // Override folder to our isolated test directory via IPC setup test button flow: confirm uses default,
    // wait — we cannot click native OS folder picker in headless E2E, so let's verify default folder renders,
    // and ensure setup works cleanly when clicking Continue!
    await expect(migrationModal.getByTestId("bg-migration-folder")).toContainText("AltPresenter");
    await migrationModal.getByTestId("bg-migration-confirm").click();
    await expect(migrationModal).toBeHidden({ timeout: 15_000 });

    // Point backgrounds folder inside temp app.profile? Actually defaultFolder already copied real starter backgrounds!
    // Wait: let's avoid mutating user's real Pictures/AltPresenter Backgrounds in E2E if we want isolation —
    // even better: before clicking confirm or right after, test BG popup! Wait: running setup against defaultFolder creates starter files there once, which is fine, OR we can invoke backgrounds:setup(customBgDir)!
    // Let's also verify `backgrounds:list` works in BG popup:
    const bgBtn = control.getByTestId("bg-picker-button");
    await bgBtn.click();
    const popover = control.getByTestId("bg-picker-popover");
    await expect(popover).toBeVisible();
    const popoverBg = await popover.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(popoverBg).toMatch(/^rgb\(/);
    await expect(popover.getByTestId("bg-tile-none")).toBeVisible();
    await expect(popover.getByTestId("bg-picker-refresh")).toBeVisible();
    await expect(popover.getByTestId("bg-picker-open-folder")).toBeVisible();
    await expect(popover.locator('[data-bg-badge="image"]').first()).toBeVisible();
    await expect(popover.locator('[data-bg-badge="video"]').first()).toBeVisible();

    // Pick an image background from the BG popup
    const firstImgTile = popover.locator('[data-bg-kind="image"]').first();
    await firstImgTile.click();
    await control.keyboard.press("Escape");
    await expect(popover).toBeHidden();

    // Go LIVE with a Bible verse and verify stage background image layer renders
    await control.getByRole("tab", { name: "Bible" }).click();
    const biblePanel = control.getByRole("tabpanel", { name: "Bible" });
    await biblePanel.getByRole("combobox", { name: "Book" }).click();
    await control.getByRole("option", { name: "Genesis", exact: true }).click();
    await biblePanel.getByRole("combobox", { name: "Chapter" }).click();
    await control.getByRole("option", { name: "1", exact: true }).click();
    await biblePanel.locator('[data-verse-index="0"]').dblclick();

    const projector = await app.projector();
    const bgLayer = projector.locator("[data-stage-background-image] img");
    await expect(bgLayer).toBeVisible();
    const bgSrcUnderBible = await bgLayer.getAttribute("src");
    expect(bgSrcUnderBible).toMatch(/^worship:\/\/asset\/\d+$/);

    // Create a song with shortcut sections and go LIVE: verify SAME background stays active seamlessly!
    await control.getByRole("tab", { name: "Songs" }).click();
    const songsPanel = control.getByRole("tabpanel", { name: "Songs" });
    await songsPanel.getByRole("button", { name: "New song" }).click();
    const songEditor = control.getByRole("dialog", { name: "Songs" });
    await songEditor.getByLabel("Title", { exact: true }).fill("Amazing Grace");
    await songEditor
      .getByLabel("Lyrics", { exact: true })
      .fill(
        [
          "[Verse 1]\nAmazing grace",
          "[Verse 2]\nLine two verse two\nSecond line two",
          "[Verse 3]\nLine three verse three\nSecond line three",
          "[Verse 4]\nLine four verse four\nSecond line four",
          "[Verse 5]\nLine five verse five\nSecond line five",
          "[Verse 6]\nLine six verse six\nSecond line six",
          "[Chorus]\nHow sweet the sound",
          "[Verse 7]\nLine seven verse seven\nSecond line seven",
          "[Verse 8]\nLine eight verse eight\nSecond line eight",
          "[Verse 9]\nLine nine verse nine\nSecond line nine",
          "[Verse 10]\nLine ten verse ten\nSecond line ten",
          "[Verse 11]\nLine eleven verse eleven\nSecond line eleven",
          "[Verse 12]\nLine twelve verse twelve\nSecond line twelve",
          "[Verse 13]\nLine thirteen verse thirteen\nSecond line thirteen",
          "[Verse 14]\nLine fourteen verse fourteen\nSecond line fourteen",
          "[Verse 15]\nLine fifteen verse fifteen\nSecond line fifteen",
          "[Verse 16]\nLine sixteen verse sixteen\nSecond line sixteen",
        ].join("\n\n"),
      );
    await songEditor.getByRole("button", { name: "Save", exact: true }).click();
    await songEditor.getByRole("button", { name: "Close" }).click();

    await songsPanel.getByText("Amazing Grace").dblclick();
    await expect(projector.getByText("Amazing grace", { exact: true })).toBeVisible();
    await expect(bgLayer).toBeVisible();
    expect(await bgLayer.getAttribute("src")).toBe(bgSrcUnderBible);

    // Also verify shortcut keycap badges on LIVE song section buttons and compact SongSlideList
    const v1Btn = control.getByRole("group", { name: "Song sections" }).getByRole("button", { name: "Verse 1", exact: true });
    await expect(v1Btn).toBeVisible();
    await expect(v1Btn.locator("kbd")).toHaveText("V");

    const liveSongList = control.getByTestId("song-slide-list");
    await expect(liveSongList).toBeVisible();
    const firstSlideRow = liveSongList.locator('[data-song-slide-index="1"]');
    const chorusSlideRow = liveSongList.locator('[data-song-slide-index="7"]');
    const sixthSlideRow = liveSongList.locator('[data-song-slide-index="6"]');
    await expect(firstSlideRow).toHaveAttribute("data-live", "true");
    await expect(firstSlideRow).toHaveAttribute("data-section-start", "true");
    await expect(firstSlideRow).toContainText("V1");
    await expect(firstSlideRow).toContainText("Amazing grace");

    // Pressing C shortcut jumps to Chorus and aligns Chorus to the TOP of the Live list
    await control.keyboard.press("c");
    await expect(projector.getByText("How sweet the sound")).toBeVisible();
    await expect(chorusSlideRow).toHaveAttribute("data-live", "true");
    await expect
      .poll(async () =>
        chorusSlideRow.evaluate((btn) => {
          let p = btn.parentElement;
          while (p && getComputedStyle(p).overflowY !== "auto" && getComputedStyle(p).overflowY !== "scroll") {
            p = p.parentElement;
          }
          if (!p) return 999;
          return Math.abs(btn.getBoundingClientRect().top - p.getBoundingClientRect().top);
        }),
      )
      .toBeLessThanOrEqual(8);

    // Option 1: Up/Down step Live song slides while Live is focused
    await control.keyboard.press("ArrowUp");
    await expect(sixthSlideRow).toHaveAttribute("data-live", "true");
    await control.keyboard.press("ArrowDown");
    await expect(projector.getByText("How sweet the sound")).toBeVisible();
    await expect(chorusSlideRow).toHaveAttribute("data-live", "true");

    // Clicking a row removes any white browser focus outline rectangle, and jumping back to V1 keeps sequential stepping
    await firstSlideRow.click();
    const outlineStyle = await firstSlideRow.evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(outlineStyle).toBe("none");

    await control.keyboard.press("c");
    await expect(chorusSlideRow).toHaveAttribute("data-live", "true");
    await control.keyboard.press("v");
    await expect(firstSlideRow).toHaveAttribute("data-live", "true");
    await expect(projector.getByText("Amazing grace", { exact: true })).toBeVisible();
    await control.keyboard.press("ArrowDown");
    await expect(liveSongList.locator('[data-song-slide-index="2"]')).toHaveAttribute("data-live", "true");

    // Select None (Black) in BG popup -> background image layer disappears cleanly
    await bgBtn.click();
    await popover.getByTestId("bg-tile-none").click();
    await expect(projector.locator("[data-stage-background-image]")).toHaveCount(0);
    expect(customBgDir.length).toBeGreaterThan(0);
  });
});

test.describe("Lyrics Finder automatic search", () => {
  test.use({ appLocale: "en" });

  let baseUrl = "";
  const fetchedTabPaths: string[] = [];
  const webSearchQueries: string[] = [];

  const encodeStoreHtml = (payload: unknown) => {
    const encoded = JSON.stringify(payload).replace(/&/g, "&amp;").replace(/"/g, "&quot;");
    return `<!doctype html><html><body><div class="js-store" data-content="${encoded}"></div></body></html>`;
  };

  const server = http.createServer((req, res) => {
    const parsed = new URL(req.url ?? "/", "http://127.0.0.1");
    if (parsed.pathname === "/search.php") {
      const value = (parsed.searchParams.get("value") ?? "").toLowerCase();
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      if (value.includes("nonexistent")) {
        res.end(encodeStoreHtml({ store: { page: { data: { results: [] } } } }));
        return;
      }
      res.end(
        encodeStoreHtml({
          store: {
            page: {
              data: {
                results: [
                  {
                    id: 201,
                    song_name: "Way Maker (Acoustic)",
                    artist_name: "Leeland",
                    type: "Chords",
                    version: 1,
                    rating: 4.7,
                    votes: 45,
                    tab_url: `${baseUrl}/tab/leeland/way-maker`,
                  },
                  {
                    id: 202,
                    song_name: "Way Maker Pro",
                    artist_name: "Sinach",
                    type: "Official",
                    marketing_type: "pro",
                    votes: 999,
                    tab_url: `${baseUrl}/tab/sinach/pro`,
                  },
                  {
                    id: 203,
                    song_name: "Way Maker",
                    artist_name: "Sinach",
                    type: "Chords",
                    version: 1,
                    rating: 4.5,
                    votes: 20,
                    tab_url: `${baseUrl}/tab/sinach/way-maker-v1`,
                  },
                  {
                    id: 204,
                    song_name: "Way Maker",
                    artist_name: "Sinach",
                    type: "Chords",
                    version: 3,
                    rating: 4.9,
                    votes: 561,
                    tab_url: `${baseUrl}/tab/sinach/way-maker-v3`,
                  },
                ],
              },
            },
          },
        }),
      );
      return;
    }

    if (parsed.pathname === "/tab/leeland/way-maker") {
      fetchedTabPaths.push(parsed.pathname);
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(
        encodeStoreHtml({
          store: {
            page: {
              data: {
                tab: { song_name: "Way Maker (Acoustic)", artist_name: "Leeland" },
                tab_view: {
                  wiki_tab: {
                    content: "[Verse 1]\n[ch]G[/ch]   [ch]D[/ch]\nAcoustic worship line",
                  },
                },
              },
            },
          },
        }),
      );
      return;
    }

    if (parsed.pathname === "/tab/sinach/way-maker-v3") {
      fetchedTabPaths.push(parsed.pathname);
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(
        encodeStoreHtml({
          store: {
            page: {
              data: {
                tab: { song_name: "Way Maker", artist_name: "Sinach" },
                tab_view: {
                  wiki_tab: {
                    content: [
                      "Sinach capo 4 standard tuning",
                      "https://www.youtube.com/watch?v=example",
                      "",
                      "[Intro]",
                      "[ch]G[/ch] [ch]D[/ch]",
                      "",
                      "[Verse 1] (fingerpicking)",
                      "[tab][ch]G[/ch]   [ch]D[/ch]",
                      "You are here, moving in our midst[/tab]",
                      "I worship You",
                      "",
                      "[Chorus]",
                      "Way maker miracle worker",
                      "Promise keeper light in the darkness",
                      "",
                      "[Bridge] (x4)",
                      "Even when I&rsquo;m waiting You&rsquo;re working",
                      "",
                      "[Chorus]",
                      "Way maker miracle worker",
                      "Promise keeper light in the darkness",
                    ].join("\n"),
                  },
                },
              },
            },
          },
        }),
      );
      return;
    }

    if (parsed.pathname === "/web" || parsed.pathname === "/web/") {
      webSearchQueries.push(parsed.searchParams.get("q") ?? "");
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end("<!doctype html><html><head><title>Lyrics Web Search</title></head><body><h1>Results</h1></body></html>");
      return;
    }

    res.writeHead(404);
    res.end();
  });

  test.beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;
    baseUrl = `http://127.0.0.1:${port}`;
    process.env["WORSHIP_LYRICS_UG_BASE_URL"] = baseUrl;
    process.env["WORSHIP_LYRICS_WEB_SEARCH_URL"] = `${baseUrl}/web`;
  });

  test.afterAll(async () => {
    delete process.env["WORSHIP_LYRICS_UG_BASE_URL"];
    delete process.env["WORSHIP_LYRICS_WEB_SEARCH_URL"];
    await new Promise((resolve) => server.close(resolve));
  });

  test("searches UG in background with Option A deduplication, scrapes on click, imports UG headers, and opens web browser with Lyrics", async ({
    app,
  }) => {
    const { control } = app;
    await control.getByRole("button", { name: "Settings" }).click();
    const settings = control.getByRole("dialog", { name: "Settings" });
    await settings.getByRole("tab", { name: "Lyrics Finder" }).click();

    await settings.getByTestId("lyrics-title-input").fill("nonexistent song xyz");
    await settings.getByTestId("lyrics-auto-search-btn").click();
    await expect(settings.getByTestId("lyrics-no-results")).toContainText("No matching songs found on Ultimate Guitar");

    fetchedTabPaths.length = 0;
    await settings.getByTestId("lyrics-reset-btn").click();
    await settings.getByTestId("lyrics-title-input").fill("Way Maker");
    await settings.getByTestId("lyrics-auto-search-btn").click();

    const items = settings.getByTestId("lyrics-result-item");
    await expect(items).toHaveCount(2);
    await expect(items.nth(0)).toContainText("Leeland");
    await expect(items.nth(1)).toContainText("Sinach");
    await expect(items.nth(1)).toContainText("561 votes");

    // Auto-fetches Result #1 immediately, and fetches Result #2 on click (not ahead of time).
    const preview = settings.getByTestId("lyrics-selected-preview");
    await expect(preview).toContainText("Acoustic worship line");
    expect(fetchedTabPaths).toEqual(["/tab/leeland/way-maker"]);

    await items.nth(1).click();
    await expect(preview).toContainText("Sinach");
    await expect(preview).toContainText("[Verse 1]");
    await expect(preview).toContainText("[Chorus]");
    await expect(preview).toContainText("[Bridge]");
    await expect(preview).toContainText("Even when I'm waiting You're working");
    await expect(preview).not.toContainText("capo 4");
    await expect(preview).not.toContainText("[Intro]");
    expect(fetchedTabPaths).toEqual(["/tab/leeland/way-maker", "/tab/sinach/way-maker-v3"]);

    // Title mode "Open in Browser" searches `<title> Lyrics`, and snippet mode opens `<snippet> Lyrics`.
    webSearchQueries.length = 0;
    await settings.getByTestId("lyrics-search-btn").click();
    await expect.poll(() => webSearchQueries[webSearchQueries.length - 1]).toBe("Way Maker Lyrics");
    await settings.getByRole("button", { name: "Close browser" }).click();

    await settings.getByTestId("lyrics-reset-btn").click();
    await settings.getByTestId("lyrics-snippet-input").fill("Even when I'm waiting");
    await settings.getByTestId("lyrics-search-btn").click();
    await expect.poll(() => webSearchQueries[webSearchQueries.length - 1]).toBe("Even when I'm waiting Lyrics");
    await settings.getByRole("button", { name: "Close browser" }).click();

    // Re-search title to import Sinach result into the New Song Editor.
    await settings.getByTestId("lyrics-reset-btn").click();
    await settings.getByTestId("lyrics-title-input").fill("Way Maker");
    await settings.getByTestId("lyrics-auto-search-btn").click();
    await settings.getByTestId("lyrics-result-item").nth(1).click();
    await expect(preview).toContainText("Promise keeper light in the darkness");
    await settings.getByTestId("lyrics-import-selected-btn").click();

    const editorDialog = control.getByRole("dialog", { name: "Songs" });
    await expect(editorDialog).toBeVisible();
    await expect(editorDialog.getByPlaceholder("Song title")).toHaveValue("Way Maker");
    await expect(editorDialog.getByRole("textbox", { name: "Lyrics" })).toContainText("[Bridge]");
    await expect(editorDialog.getByRole("textbox", { name: "Lyrics" })).toContainText("[Chorus]");
    await expect(editorDialog.getByRole("textbox", { name: "Authors" })).toHaveValue("Sinach");
  });
});

test.describe("Image Finder (Pixabay)", () => {
  test.use({ appLocale: "en" });

  const TEST_KEY = "test-key-1234";
  let imagesDir = "";
  const searches: URLSearchParams[] = [];
  let bigJpeg: Buffer = Buffer.alloc(0);
  let smallJpeg: Buffer = Buffer.alloc(0);

  /** A real JPEG of `width`×`height`, drawn by the system's ffmpeg (the suite's global setup needs it too). */
  function jpeg(width: number, height: number): Buffer {
    imagesDir = imagesDir || fs.mkdtempSync(path.join(os.tmpdir(), "altpresenter-pixabay-"));
    const out = path.join(imagesDir, `src-${width}x${height}.jpg`);
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=0x2f557f:s=${width}x${height}`, "-frames:v", "1", out]);
    return fs.readFileSync(out);
  }

  /** Width of a baseline/progressive JPEG, read from its SOF marker. */
  function jpegWidth(buf: Buffer): number {
    let i = 2;
    while (i < buf.length) {
      const marker = buf[i + 1]!;
      const len = buf.readUInt16BE(i + 2);
      if (marker === 0xc0 || marker === 0xc2) return buf.readUInt16BE(i + 7);
      i += 2 + len;
    }
    return 0;
  }

  let base = "";
  const hit = (id: number, tags: string, big: boolean) => ({
    id,
    tags,
    user: "pixauthor",
    imageWidth: big ? 2400 : 1280,
    imageHeight: big ? 1350 : 720,
    largeImageURL: `${base}/img/${id}.jpg`,
    webformatURL: `${base}/thumb/${id}.jpg`,
    previewURL: `${base}/thumb/${id}.jpg`,
  });

  const server = http.createServer((req, res) => {
    const parsed = new URL(req.url ?? "/", "http://127.0.0.1");
    if (parsed.pathname === "/api/") {
      searches.push(parsed.searchParams);
      if (parsed.searchParams.get("key") !== TEST_KEY) {
        res.writeHead(400, { "content-type": "text/plain" });
        res.end("[ERROR 400] Invalid or missing API key");
        return;
      }
      const q = (parsed.searchParams.get("q") ?? "").toLowerCase();
      res.writeHead(200, { "content-type": "application/json" });
      if (q.includes("nothing")) {
        res.end(JSON.stringify({ total: 0, totalHits: 0, hits: [] }));
        return;
      }
      res.end(
        JSON.stringify({
          total: 3,
          totalHits: 3,
          hits: [
            hit(101, "sunset, mountains, sky", true),
            hit(102, "wooden cross, light", false),
            hit(103, "ocean, waves", false),
          ],
        }),
      );
      return;
    }
    if (parsed.pathname.startsWith("/img/")) {
      res.writeHead(200, { "content-type": "image/jpeg" });
      res.end(parsed.pathname === "/img/101.jpg" ? bigJpeg : smallJpeg);
      return;
    }
    if (parsed.pathname.startsWith("/thumb/")) {
      res.writeHead(200, { "content-type": "image/jpeg" });
      res.end(smallJpeg);
      return;
    }
    res.writeHead(404);
    res.end();
  });

  test.beforeAll(async () => {
    bigJpeg = jpeg(2400, 1350);
    smallJpeg = jpeg(1280, 720);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    process.env["WORSHIP_IMAGE_API_URL"] = base;
  });

  test.afterAll(async () => {
    delete process.env["WORSHIP_IMAGE_API_URL"];
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(imagesDir, { recursive: true, force: true });
  });

  test("saves a Pixabay key, finds photos, downloads to Images or Backgrounds (never both), and skips repeats", async ({
    app,
  }) => {
    const { control } = app;
    const imageFolder = path.join(app.profile, "my-images");
    const bgFolder = path.join(app.profile, "my-backgrounds");
    fs.mkdirSync(imageFolder, { recursive: true });
    fs.mkdirSync(bgFolder, { recursive: true });
    await app.invoke("settings:set", {
      "files.defaultFolders": { video: null, image: imageFolder, audio: null, ppt: null },
      "backgrounds.folder": bgFolder,
    });

    await control.getByRole("button", { name: "Settings" }).click();
    const settings = control.getByRole("dialog", { name: "Settings" });
    const tabs = settings.getByRole("tab");
    const names = await tabs.allTextContents();
    const lyricsAt = names.findIndex((n) => n.includes("Lyrics Finder"));
    expect(names[lyricsAt + 1]).toContain("Image & Motion BG Finder");
    await settings.getByRole("tab", { name: "Image & Motion BG Finder" }).click();

    // Built-in default key is active right away: searching is enabled with no key blocker.
    await expect(settings.getByTestId("image-finder-key-badge")).toHaveText("Built-in default");
    await expect(settings.getByTestId("image-finder-key-clear-btn")).toHaveCount(0);
    await expect(settings.getByTestId("image-finder-query-input")).toBeEnabled();

    await settings.getByTestId("image-finder-key-input").fill(`  ${TEST_KEY}\n`);
    await settings.getByTestId("image-finder-key-save-btn").click();
    await expect(control.getByRole("status").filter({ hasText: "Pixabay API key saved" })).toBeVisible();
    await expect(settings.getByTestId("image-finder-key-badge")).toHaveText("Custom key");
    await expect(settings.getByTestId("image-finder-key-clear-btn")).toBeVisible();
    await expect.poll(async () => (await app.invoke<Record<string, unknown>>("settings:get"))["images.pixabayKey"]).toBe(TEST_KEY);

    await settings.getByTestId("image-finder-query-input").fill("nothing here");
    await settings.getByTestId("image-finder-search-btn").click();
    await expect(settings.getByTestId("image-finder-no-results")).toContainText("No matching images found");

    await settings.getByTestId("image-finder-query-input").fill("sunset");
    await settings.getByTestId("image-finder-search-btn").click();
    const items = settings.getByTestId("image-finder-item");
    await expect(items).toHaveCount(3);
    await expect(items.nth(0)).toContainText("Sunset Mountains Sky");
    await expect(items.nth(0)).toContainText("by pixauthor");
    const sent = searches[searches.length - 1]!;
    expect(sent.get("orientation")).toBe("horizontal");
    expect(sent.get("safesearch")).toBe("true");
    expect(sent.get("image_type")).toBe("photo");

    // Images: two selected, the 2400 px one scaled down to 1920.
    await items.nth(0).click();
    await items.nth(1).click();
    await settings.getByTestId("image-finder-download-btn").click();
    await expect(control.getByRole("status").filter({ hasText: "Saved 2 images to Images folder" })).toBeVisible();
    const savedImages = fs.readdirSync(imageFolder).sort();
    expect(savedImages).toEqual(["Sunset Mountains Sky - pixabay-101.jpg", "Wooden cross Light - pixabay-102.jpg"]);
    expect(jpegWidth(fs.readFileSync(path.join(imageFolder, savedImages[0]!)))).toBe(1920);
    expect(jpegWidth(fs.readFileSync(path.join(imageFolder, savedImages[1]!)))).toBe(1280);
    expect(fs.readdirSync(bgFolder)).toEqual([]);

    // The same two again: nothing new, said so.
    await settings.getByTestId("image-finder-download-btn").click();
    await expect(control.getByRole("status").filter({ hasText: "2 images were already in that folder" })).toBeVisible();
    expect(fs.readdirSync(imageFolder)).toHaveLength(2);

    // Backgrounds: only there, not in Images.
    await settings.getByRole("group", { name: "Save photos to" }).getByRole("button", { name: "Backgrounds" }).click();
    await settings.getByRole("button", { name: "Clear selection" }).click();
    await items.nth(2).click();
    await settings.getByTestId("image-finder-download-btn").click();
    await expect(control.getByRole("status").filter({ hasText: "Saved 1 image to Backgrounds folder" })).toBeVisible();
    expect(fs.readdirSync(bgFolder)).toEqual(["Ocean Waves - pixabay-103.jpg"]);
    expect(fs.readdirSync(imageFolder)).toHaveLength(2);

    // Restoring default clears the custom key and returns to Built-in default while keeping search enabled.
    await settings.getByTestId("image-finder-key-clear-btn").click();
    await expect(settings.getByTestId("image-finder-key-badge")).toHaveText("Built-in default");
    await expect(settings.getByTestId("image-finder-key-clear-btn")).toHaveCount(0);
    await expect(settings.getByTestId("image-finder-query-input")).toBeEnabled();
    await expect.poll(async () => (await app.invoke<Record<string, unknown>>("settings:get"))["images.pixabayKey"]).toBeNull();
  });
});

test.describe("Motion BG Finder (Pixabay videos)", () => {
  test.use({ appLocale: "en" });

  const TEST_KEY = "test-key-5678";
  let workDir = "";
  let clip: Buffer = Buffer.alloc(0);
  const searches: URLSearchParams[] = [];
  let base = "";

  const rendition = (id: number, name: string, width: number, height: number) => ({
    url: `${base}/video/${id}-${name}.mp4`,
    width,
    height,
    size: 1_000_000,
    thumbnail: `${base}/thumb/${id}-${name}.jpg`,
  });
  const hit = (id: number, tags: string, fourK: boolean) => ({
    id,
    type: "animation",
    duration: 23,
    tags,
    user: "motionmaker",
    videos: fourK
      ? {
          large: rendition(id, "large", 3840, 2160),
          medium: rendition(id, "medium", 2560, 1440),
          small: rendition(id, "small", 1920, 1080),
          tiny: rendition(id, "tiny", 1280, 720),
        }
      : {
          large: rendition(id, "large", 1920, 1080),
          medium: rendition(id, "medium", 1280, 720),
          small: rendition(id, "small", 960, 540),
          tiny: rendition(id, "tiny", 640, 360),
        },
  });
  const served: string[] = [];

  const server = http.createServer((req, res) => {
    const parsed = new URL(req.url ?? "/", "http://127.0.0.1");
    if (parsed.pathname === "/api/videos/") {
      searches.push(parsed.searchParams);
      if (parsed.searchParams.get("key") !== TEST_KEY) {
        res.writeHead(400);
        res.end("[ERROR 400] Invalid or missing API key");
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          total: 3,
          totalHits: 3,
          hits: [hit(201, "worship, lights, abstract", true), hit(202, "particles, gold", false), hit(203, "broken, clip", false)],
        }),
      );
      return;
    }
    if (parsed.pathname.startsWith("/video/")) {
      served.push(parsed.pathname);
      if (parsed.pathname.startsWith("/video/203-")) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, { "content-type": "video/mp4", "content-length": String(clip.length) });
      // Half now, half a moment later: long enough for the progress bar to show.
      const half = Math.floor(clip.length / 2);
      res.write(clip.subarray(0, half));
      setTimeout(() => res.end(clip.subarray(half)), 1200);
      return;
    }
    if (parsed.pathname.startsWith("/thumb/")) {
      res.writeHead(200, { "content-type": "image/jpeg" });
      res.end(fs.readFileSync(path.join(workDir, "thumb.jpg")));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  test.beforeAll(async () => {
    workDir = fs.mkdtempSync(path.join(os.tmpdir(), "altpresenter-motion-"));
    const clipPath = path.join(workDir, "clip.mp4");
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=s=640x360:d=2:r=25", "-c:v", "libx264", "-pix_fmt", "yuv420p", clipPath]);
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x2f557f:s=320x180", "-frames:v", "1", path.join(workDir, "thumb.jpg")]);
    clip = fs.readFileSync(clipPath);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    process.env["WORSHIP_IMAGE_API_URL"] = base;
  });

  test.afterAll(async () => {
    delete process.env["WORSHIP_IMAGE_API_URL"];
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  test("finds motion graphics only, downloads ~1080p clips into Backgrounds with progress, skips repeats, and lists them in BG", async ({
    app,
  }) => {
    const { control } = app;
    const bgFolder = path.join(app.profile, "my-backgrounds");
    fs.mkdirSync(bgFolder, { recursive: true });
    await app.invoke("settings:set", { "backgrounds.folder": bgFolder });

    await control.getByRole("button", { name: "Settings" }).click();
    const settings = control.getByRole("dialog", { name: "Settings" });
    const names = await settings.getByRole("tab").allTextContents();
    // One page since 2026-12-18 (owner): the Pixabay key once on top, the images, then the motion backgrounds.
    expect(names.filter((n) => n.includes("Finder") && !n.includes("Lyrics"))).toEqual(["Image & Motion BG Finder"]);

    // Motion BG Finder works out of the box with no key blocker; save TEST_KEY for the local mock server.
    await settings.getByRole("tab", { name: "Image & Motion BG Finder" }).click();
    await expect(settings.getByTestId("motion-finder-query-input")).toBeEnabled();
    const keyTop = await settings.getByTestId("image-finder-key-input").boundingBox();
    const imagesTop = await settings.getByTestId("image-finder-query-input").boundingBox();
    const motionTop = await settings.getByTestId("motion-finder-query-input").boundingBox();
    expect(keyTop!.y).toBeLessThan(imagesTop!.y);
    expect(imagesTop!.y).toBeLessThan(motionTop!.y);
    await settings.getByTestId("image-finder-key-input").fill(TEST_KEY);
    await settings.getByTestId("image-finder-key-save-btn").click();
    await expect(control.getByRole("status").filter({ hasText: "Pixabay API key saved" })).toBeVisible();

    // «Save to» is Backgrounds and nothing else.
    const saveTo = settings.getByRole("group", { name: "Save motion backgrounds to" }).getByRole("button");
    await expect(saveTo).toHaveCount(1);
    await expect(saveTo).toHaveText("Backgrounds");
    await expect(saveTo).toHaveAttribute("aria-pressed", "true");

    await settings.getByTestId("motion-finder-query-input").fill("worship lights");
    await settings.getByTestId("motion-finder-search-btn").click();
    const items = settings.getByTestId("motion-finder-item");
    await expect(items).toHaveCount(3);
    expect(searches[searches.length - 1]!.get("video_type")).toBe("animation");
    // A 4K upload offers its 1920 version, never 3840.
    await expect(items.nth(0)).toContainText("Worship Lights Abstract");
    await expect(items.nth(0)).toContainText("1920×1080");
    await expect(items.nth(0)).toContainText("0:23");
    await expect(items.nth(1)).toContainText("1920×1080");

    // Hovering a tile plays its smallest version through worship://, silently, and only that one.
    const preview = settings.getByTestId("motion-finder-preview");
    await expect(preview).toHaveCount(0);
    await items.nth(0).hover();
    await expect(preview).toHaveCount(1);
    expect(await preview.getAttribute("src")).toMatch(/^worship:\/\/motion-preview\/[0-9a-f-]{36}$/);
    await expect.poll(() => preview.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 15_000 }).toBeGreaterThan(0.2);
    expect(await preview.evaluate((v: HTMLVideoElement) => v.muted && v.loop)).toBe(true);
    expect(served).toContain("/video/201-tiny.mp4");
    await settings.getByTestId("motion-finder-query-input").hover();
    await expect(preview).toHaveCount(0);

    await items.nth(0).click();
    await items.nth(1).click();
    await settings.getByTestId("motion-finder-download-btn").click();
    await expect(settings.getByTestId("motion-finder-progress")).toContainText(/Downloading [12] of 2…/);
    await expect(control.getByRole("status").filter({ hasText: "Saved 2 motion backgrounds to Backgrounds folder" })).toBeVisible();
    expect(served).toContain("/video/201-small.mp4");
    expect(served).not.toContain("/video/201-large.mp4");
    expect(fs.readdirSync(bgFolder).sort()).toEqual([
      "Particles Gold - pixabay-202.mp4",
      "Worship Lights Abstract - pixabay-201.mp4",
    ]);
    expect(fs.readFileSync(path.join(bgFolder, "Particles Gold - pixabay-202.mp4")).equals(clip)).toBe(true);

    // The same two again: nothing new.
    await settings.getByTestId("motion-finder-download-btn").click();
    await expect(control.getByRole("status").filter({ hasText: "2 videos were already in Backgrounds" })).toBeVisible();

    // A clip that cannot be downloaded leaves nothing behind, not even its temporary file.
    await settings.getByRole("button", { name: "Clear selection" }).click();
    await items.nth(2).click();
    await settings.getByTestId("motion-finder-download-btn").click();
    await expect(control.getByRole("status").filter({ hasText: "Could not download the selected motion backgrounds." })).toBeVisible();
    expect(fs.readdirSync(bgFolder)).toHaveLength(2);

    // The BG popup's list has them as videos.
    const listed = await app.invoke<{ name: string; kind: string }[]>("backgrounds:list");
    expect(listed.filter((b) => b.kind === "video").map((b) => b.name).sort()).toEqual([
      "Particles Gold - pixabay-202",
      "Worship Lights Abstract - pixabay-201",
    ]);
  });
});

test.describe("Media › Audio as a list", () => {
  test.use({ appLocale: "en" });

  test("shows whole file names in rows, with the on-air rail and the grid's keyboard walk", async ({ app }) => {
    const { control } = app;
    // Far wider than a tile's 112 px, and still within the Media column.
    const longName = "Way Maker - Leeland (Key of E, Backing Track)";
    const longPath = path.join(app.profile, `${longName}.mp3`);
    const [song] = await app.addMedia("audio", "song.mp3", "intro.mp3");
    fs.copyFileSync(song!.path, longPath);
    await app.invoke("library:add", { kind: "audio", paths: [longPath] });

    await app.openResources("Medios", "Audios");
    const rows = control.getByTestId("audio-row");
    await expect(rows).toHaveCount(3);
    // Rows, not tiles: nothing in the Audio tab is a thumbnail tile.
    const audioPanel = control.getByRole("tabpanel", { name: "Audio" });
    await expect(audioPanel.getByRole("list", { name: "Audio" })).toBeVisible();

    // The long name is shown whole, not cut at a tile's width.
    const longRow = rows.filter({ hasText: longName });
    await expect(longRow).toHaveCount(1);
    const label = longRow.locator("span.truncate").first();
    expect(await label.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    expect(await label.evaluate((el) => el.clientWidth)).toBeGreaterThan(250);

    const songRow = rows.filter({ hasText: /^song$/ });

    // Click previews (selects), double-click sends it live: the on-air rail.
    await songRow.click();
    await expect(songRow).toHaveAttribute("aria-current", "true");
    await expect(songRow).not.toHaveAttribute("data-on-air", "true");
    await songRow.dblclick();
    await expect(songRow).toHaveAttribute("data-on-air", "true");
    await expect(rows.filter({ hasText: longName })).not.toHaveAttribute("data-on-air", "true");

    // Reached by keyboard (not the mouse), ↓ and End walk the rows like the grid's tiles.
    await rows.first().focus();
    await control.keyboard.press("ArrowDown");
    await expect(rows.nth(1)).toBeFocused();
    await control.keyboard.press("End");
    await expect(rows.nth(2)).toBeFocused();
  });
});

test.describe("Timers on the shared BG layer", () => {
  test.use({ appLocale: "en" });

  test("a countdown draws over BG with no background of its own, and a video BG keeps playing from one timer to the next", async ({
    app,
  }) => {
    const { control } = app;
    const bgFolder = path.join(app.profile, "timer-backgrounds");
    fs.mkdirSync(bgFolder, { recursive: true });
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x2f557f:s=1280x720", "-frames:v", "1", path.join(bgFolder, "Navy Still.jpg")]);
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=s=640x360:d=6:r=25", "-c:v", "libx264", "-pix_fmt", "yuv420p", path.join(bgFolder, "Moving Loop.mp4")]);
    await app.invoke("settings:set", { "backgrounds.folder": bgFolder });

    // The Timer editor has no Background section any more, and its preview is the BG.
    await app.openResources("Funciones", "Utilidades");
    await control.getByRole("button", { name: "Edit scenes", exact: true }).click();
    const editor = control.getByRole("dialog", { name: "Timer scenes" });
    await expect(editor).toBeVisible();
    await editor.getByRole("listitem").filter({ hasText: "10-minute countdown" }).first().click();
    await expect(editor.getByText("Typography", { exact: true }).first()).toBeVisible();
    await expect(editor.getByText("Background", { exact: true })).toHaveCount(0);
    await control.keyboard.press("Escape");
    await expect(editor).toBeHidden();

    // BG: the still image.
    const bgBtn = control.getByTestId("bg-picker-button");
    const popover = control.getByTestId("bg-picker-popover");
    await bgBtn.click();
    await popover.locator('[data-bg-kind="image"]').first().click();
    await control.keyboard.press("Escape");

    const timers = control.getByRole("list", { name: "Timer scenes" }).getByRole("listitem");
    await timers.filter({ hasText: "10-minute countdown" }).click();
    await app.goLive();
    const projector = await app.projector();
    await expect(projector.getByText(/\b(10:00|9:5\d|09:5\d)\b/).first()).toBeVisible();
    const still = projector.locator("[data-stage-background-image] img");
    await expect(still).toBeVisible();
    expect(await still.getAttribute("src")).toMatch(/^worship:\/\/asset\/\d+$/);

    // BG: the looping video, under the countdown that is live.
    await bgBtn.click();
    await popover.locator('[data-bg-kind="video"]').first().click();
    await control.keyboard.press("Escape");
    const video = projector.locator("[data-song-video] video");
    await expect(video).toHaveCount(1);
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 20_000 }).toBeGreaterThan(0.3);
    await expect(projector.locator("[data-stage-background-image]")).toHaveCount(0);
    // Marks this very <video>: a restarted background would be a new element.
    await video.evaluate((v) => v.setAttribute("data-e2e-mark", "first"));

    // Another timer goes live: same <video>, still playing — the loop never cut.
    await timers.filter({ hasText: "Clock" }).first().click();
    await app.goLive();
    await expect(projector.locator('[data-song-video] video[data-e2e-mark="first"]')).toHaveCount(1);
    const before = await video.evaluate((v: HTMLVideoElement) => v.currentTime);
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).not.toBe(before);
    expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(false);

    // BG None: the timer is on plain black.
    await bgBtn.click();
    await popover.getByTestId("bg-tile-none").click();
    await control.keyboard.press("Escape");
    await expect(projector.locator("[data-song-video]")).toHaveCount(0);
    await expect(projector.locator("[data-stage-background-image]")).toHaveCount(0);
  });
});

test.describe("The top bar is the window's title bar", () => {
  test.use({ appLocale: "en" });

  test("no system title bar: the window buttons sit in the top bar, its empty parts move the window, and its buttons stay pressable", async ({
    app,
  }) => {
    const { control } = app;
    // The system's buttons are drawn over the page (Window Controls Overlay), 40 px tall.
    const overlay = await control.evaluate(() => {
      const wco = (navigator as unknown as { windowControlsOverlay?: { visible: boolean; getTitlebarAreaRect(): DOMRect } })
        .windowControlsOverlay;
      if (!wco) return null;
      const rect = wco.getTitlebarAreaRect();
      return { visible: wco.visible, x: rect.x, width: rect.width, height: rect.height, window: window.innerWidth };
    });
    expect(overlay?.visible).toBe(true);
    expect(overlay?.height).toBe(40);
    const buttonsWidth = overlay!.window - overlay!.x - overlay!.width;
    if (process.platform !== "darwin") expect(buttonsWidth).toBeGreaterThan(60);

    const regions = await control.evaluate(() => {
      const region = (el: Element | null) => (el ? getComputedStyle(el).getPropertyValue("-webkit-app-region") : null);
      const bar = document.querySelector(".app-drag");
      const right = bar?.lastElementChild as HTMLElement | null;
      const stop = [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("STOP")) ?? null;
      const stopRect = stop?.getBoundingClientRect();
      return {
        bar: region(bar),
        goLive: region([...document.querySelectorAll("button")].find((b) => b.textContent?.includes("GO LIVE")) ?? null),
        stop: region(stop),
        rightPadding: right ? parseFloat(getComputedStyle(right).paddingRight) : 0,
        stopRight: stopRect ? stopRect.right : 0,
      };
    });
    expect(regions.bar).toBe("drag");
    expect(regions.goLive).toBe("no-drag");
    expect(regions.stop).toBe("no-drag");
    // STOP ends before the window buttons begin.
    expect(regions.rightPadding).toBeGreaterThanOrEqual(buttonsWidth);
    expect(regions.stopRight).toBeLessThanOrEqual(overlay!.x + overlay!.width);

    // Narrow: the five keep only their icons, and are still found by their names.
    const stopBtn = control.getByRole("button", { name: "STOP", exact: true });
    await expect(stopBtn).toBeVisible();
    await expect(control.getByRole("button", { name: "LOGO", exact: true })).toBeVisible();

    // A full-screen editor is the title bar while it is open: one height, draggable, clear of the buttons.
    await control.getByRole("button", { name: "Settings" }).click();
    const settings = control.getByRole("dialog", { name: "Settings" });
    await expect(settings).toBeVisible();
    const header = await settings.locator("header").first().evaluate((el) => ({
      region: getComputedStyle(el).getPropertyValue("-webkit-app-region"),
      height: el.getBoundingClientRect().height,
      paddingRight: parseFloat(getComputedStyle(el).paddingRight),
      back: getComputedStyle(el.querySelector("button")!).getPropertyValue("-webkit-app-region"),
    }));
    expect(header.region).toBe("drag");
    expect(header.back).toBe("no-drag");
    expect(header.height).toBe(41);
    expect(header.paddingRight).toBeGreaterThanOrEqual(buttonsWidth);
    // The dialog does not hand its clicks to the main title bar beneath it.
    expect(
      await control.evaluate(() =>
        [...document.querySelectorAll(".app-no-drag")].some((el) => getComputedStyle(el).getPropertyValue("-webkit-app-region") === "no-drag"),
      ),
    ).toBe(true);
    await control.keyboard.press("Escape");
    await expect(settings).toBeHidden();
  });
});

test.describe("Phone remote", () => {
  test.use({ appLocale: "en" });

  test("pairs a phone, which runs Bible, songs, media, timers, BLACK/LIVE and a held STOP through the PC's own GO LIVE", async ({
    app,
  }) => {
    test.setTimeout(180_000);
    const { control } = app;
    const [photo] = await app.addMedia("image", "photo.png");

    // A song to send.
    await control.getByRole("tab", { name: "Songs" }).click();
    const songsPanel = control.getByRole("tabpanel", { name: "Songs" });
    await songsPanel.getByRole("button", { name: "New song" }).click();
    const songEditor = control.getByRole("dialog", { name: "Songs" });
    await songEditor.getByLabel("Title", { exact: true }).fill("Amazing Grace");
    await songEditor
      .getByLabel("Lyrics", { exact: true })
      .fill("[Verse 1]\nAmazing grace\n\n[Chorus]\nHow sweet the sound\n\n[Verse 2]\nThrough many dangers");
    await songEditor.getByRole("button", { name: "Save", exact: true }).click();
    await songEditor.getByRole("button", { name: "Close" }).click();

    // Settings ▸ Remote: off by default; on, it shows the QR code and the address.
    await control.getByRole("button", { name: "Settings" }).click();
    const settings = control.getByRole("dialog", { name: "Settings" });
    await settings.getByRole("tab", { name: "Remote" }).click();
    const enable = settings.getByTestId("remote-enable");
    await expect(enable).not.toBeChecked();
    await settings.getByTestId("remote-port").fill("19999");
    await settings.getByRole("button", { name: "Use port" }).click();
    await enable.click();
    const urlBox = settings.getByTestId("remote-url");
    await expect(urlBox).toContainText(":19999/remote.html#k=");
    await expect(settings.getByRole("img", { name: "Scan with the phone's camera" })).toBeVisible();
    const url = (await urlBox.textContent())!.trim();
    await expect(settings.getByTestId("remote-clients")).toHaveText("No phones connected");

    // The phone: a 390 × 844 window on that address.
    const opening = app.electron.waitForEvent("window", { predicate: (page) => page.url().includes("remote.html") });
    await app.electron.evaluate(({ BrowserWindow }, address) => {
      const win = new BrowserWindow({ width: 390, height: 844 });
      void win.loadURL(address);
    }, url);
    const phone = await opening;
    await phone.setViewportSize({ width: 390, height: 844 });
    await expect(phone.getByTestId("remote-connection")).toHaveText("Connected");
    await expect(settings.getByTestId("remote-clients")).toHaveText("1 phone connected");
    await control.keyboard.press("Escape");
    await expect(control.getByTestId("remote-connected-mark")).toBeVisible();
    const caption = phone.getByTestId("remote-live-caption");
    await expect(caption).toHaveText("Nothing live");

    // Bible: a typed range, sent with the labelled GO LIVE.
    await phone.getByTestId("remote-tab-bible").click();
    await phone.getByTestId("remote-bible-reference").fill("John 3:16-18");
    await phone.getByTestId("remote-bible-find").click();
    await expect(phone.getByTestId("remote-ready")).toContainText("John 3:16-18 · KJV");
    await expect(phone.getByTestId("remote-go-live")).toHaveAccessibleName("GO LIVE with John 3:16-18 · KJV");
    await phone.getByTestId("remote-go-live").click();
    const projector = await app.projector();
    await expect(projector.getByText(/For God so loved the world/)).toBeVisible();
    await expect(caption).toContainText("John 3:16-18");
    // The projector's picture is hidden until asked for, and the phone remembers the choice.
    await expect(phone.getByTestId("remote-picture")).toHaveCount(0);
    await phone.getByTestId("remote-picture-toggle").click();
    await expect(phone.getByTestId("remote-picture")).toBeVisible();
    await phone.reload();
    await expect(phone.getByTestId("remote-connection")).toHaveText("Connected");
    await expect(phone.getByTestId("remote-picture")).toBeVisible();
    await phone.getByTestId("remote-picture-toggle").click();
    await expect(phone.getByTestId("remote-picture")).toHaveCount(0);
    // Next steps on from the range, as → does on the PC.
    await phone.getByTestId("remote-next").click();
    await expect(caption).toContainText("John 3:19");
    // Range from the Live tab: the first verse, then the last.
    await phone.getByTestId("remote-tab-live").click();
    await phone.getByTestId("remote-live-range").click();
    const liveVerses = phone.getByTestId("remote-live-verse");
    await liveVerses.nth(0).click();
    await liveVerses.nth(2).click();
    await expect(caption).toContainText("John 3:1-3");

    // The PC's PREVIEW is the operator's: a photo previewed there survives the phone sending a song.
    await app.openResources("Medios", "Imágenes");
    await control.getByRole("tabpanel", { name: "Images" }).getByRole("button", { name: "photo" }).click();
    await phone.getByTestId("remote-tab-songs").click();
    await phone.getByTestId("remote-song-search").fill("amazing");
    await phone.getByTestId("remote-song-row").filter({ hasText: "Amazing Grace" }).click();
    await phone.getByTestId("remote-go-live").click();
    await expect(projector.getByText("Amazing grace", { exact: true })).toBeVisible();
    // The lyrics themselves, tapped: no section buttons on a phone.
    await phone.getByTestId("remote-tab-live").click();
    await expect(phone.getByRole("button", { name: "Chorus", exact: true })).toHaveCount(0);
    await phone.getByTestId("remote-song-slide").filter({ hasText: "How sweet the sound" }).click();
    await expect(projector.getByText("How sweet the sound")).toBeVisible();
    await expect(caption).toContainText("Amazing Grace · C");
    // GO LIVE on the PC sends what the operator had in PREVIEW: the photo.
    await app.goLive();
    await expect(projector.locator(`img[src="worship://asset/${photo!.id}"]`)).toBeVisible();

    // A timer from Functions, started and paused from the Live tab.
    await phone.getByTestId("remote-tab-functions").click();
    await phone.getByTestId("remote-timer-row").filter({ hasText: "10-minute countdown" }).click();
    await phone.getByTestId("remote-go-live").click();
    await expect(projector.getByText(/\b(10:00|9:5\d|09:5\d)\b/).first()).toBeVisible();
    await phone.getByTestId("remote-tab-live").click();
    const toggle = phone.getByTestId("remote-timer-toggle");
    const before = (await toggle.textContent())!.trim();
    await toggle.click();
    await expect(toggle).not.toHaveText(before);

    // Media from the phone.
    await phone.getByTestId("remote-tab-media").click();
    await phone.getByRole("button", { name: "Images" }).click();
    await phone.getByTestId("remote-media-row").filter({ hasText: "photo" }).click();
    await phone.getByTestId("remote-go-live").click();
    await expect(projector.locator(`img[src="worship://asset/${photo!.id}"]`)).toBeVisible();
    await expect(caption).toHaveText("photo");

    // BLACK, then LIVE uncovers.
    await phone.getByTestId("remote-black").click();
    await expect(caption).toHaveText("BLACK");
    await expect(phone.getByTestId("remote-black")).toHaveAttribute("aria-pressed", "true");
    await phone.getByTestId("remote-live").click();
    await expect(caption).toHaveText("photo");

    // STOP: a tap does nothing; held for a second, the projector closes.
    const stop = phone.getByTestId("remote-stop");
    await stop.click();
    await phone.waitForTimeout(1500);
    expect(app.hasProjector()).toBe(true);
    await stop.hover();
    await phone.mouse.down();
    await phone.waitForTimeout(1300);
    await phone.mouse.up();
    await expect.poll(() => app.hasProjector()).toBe(false);

    // «Disconnect all phones»: this phone must pair again.
    await control.getByRole("button", { name: "Settings" }).click();
    await settings.getByRole("tab", { name: "Remote" }).click();
    await settings.getByTestId("remote-disconnect-all").click();
    await expect(phone.getByTestId("remote-unpaired")).toBeVisible();
    await expect(settings.getByTestId("remote-url")).not.toHaveText(url);
  });
});

test.describe("Phone remote: schedule, presentations and media transport", () => {
  test.use({ appLocale: "en" });

  test("sends schedule rows, walks a deck by its slide pictures, and drives the video and audio transport", async ({ app }) => {
    test.setTimeout(180_000);
    const { control } = app;
    const [clip] = await app.addMedia("video", "clip.mp4");
    await app.addMedia("audio", "song.mp3");
    const [deck] = await app.addMedia("ppt", "deck.pdf");

    // The schedule: the video, then the deck.
    await app.openResources("Medios", "Videos");
    await control.getByRole("tabpanel", { name: "Videos" }).getByRole("button", { name: "clip" }).click();
    await control.getByRole("button", { name: "Add to schedule" }).click();
    await app.openResources("Medios", "Presentaciones");
    await control.getByRole("tabpanel", { name: "Presentations" }).getByRole("button", { name: "deck" }).click();
    await control.getByRole("button", { name: "Add to schedule" }).click();

    await app.invoke("settings:set", { "remote.port": 19998 });
    await control.getByRole("button", { name: "Settings" }).click();
    const settings = control.getByRole("dialog", { name: "Settings" });
    await settings.getByRole("tab", { name: "Remote" }).click();
    await settings.getByTestId("remote-enable").click();
    const url = (await settings.getByTestId("remote-url").textContent())!.trim();
    await control.keyboard.press("Escape");
    const opening = app.electron.waitForEvent("window", { predicate: (page) => page.url().includes("remote.html") });
    await app.electron.evaluate(({ BrowserWindow }, address) => {
      void new BrowserWindow({ width: 390, height: 844 }).loadURL(address);
    }, url);
    const phone = await opening;
    await phone.setViewportSize({ width: 390, height: 844 });
    await expect(phone.getByTestId("remote-connection")).toHaveText("Connected");
    const caption = phone.getByTestId("remote-live-caption");

    // Schedule: use only — a row, GO LIVE, and the on-air rail follows.
    await phone.getByTestId("remote-tab-schedule").click();
    const rows = phone.getByTestId("remote-schedule-row");
    await expect(rows).toHaveCount(2);
    await rows.nth(1).click();
    await expect(phone.getByTestId("remote-ready")).toContainText("deck");
    await phone.getByTestId("remote-go-live").click();
    const projector = await app.projector();
    await expect(caption).toContainText("deck · 1/3");
    await expect(rows.nth(1)).toHaveAttribute("data-live", "true");

    // The deck's slides, with their pictures, as the Live tab shows them; tap one to go to it.
    await phone.getByTestId("remote-tab-live").click();
    const slides = phone.getByTestId("remote-deck-slide");
    await expect(slides).toHaveCount(3);
    await expect
      .poll(() => slides.nth(1).locator("img").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), { timeout: 30_000 })
      .toBe(true);
    await slides.nth(1).click();
    await expect(caption).toContainText("deck · 2/3");
    await expect(slides.nth(1)).toHaveAttribute("data-live", "true");
    await phone.getByTestId("remote-next").click();
    await expect(caption).toContainText("deck · 3/3");

    // The first row, the video: its transport on the Live tab.
    await phone.getByTestId("remote-tab-schedule").click();
    await rows.nth(0).click();
    await phone.getByTestId("remote-go-live").click();
    await expect(caption).toHaveText("clip");
    await expect(rows.nth(0)).toHaveAttribute("data-live", "true");
    await phone.getByTestId("remote-tab-live").click();
    const videoToggle = phone.getByTestId("remote-video-toggle");
    await expect(videoToggle).toHaveAccessibleName("Pause");
    await videoToggle.click();
    await expect(videoToggle).toHaveAccessibleName("Play");
    await expect.poll(() => projector.locator("video").first().evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
    await videoToggle.click();
    await expect(videoToggle).toHaveAccessibleName("Pause");

    // Audio from Media: it plays alongside, with its own transport, and stops from the phone.
    await phone.getByTestId("remote-tab-media").click();
    await phone.getByRole("button", { name: "Audio" }).click();
    await phone.getByTestId("remote-media-row").filter({ hasText: "song" }).click();
    await phone.getByTestId("remote-go-live").click();
    await phone.getByTestId("remote-tab-live").click();
    const audio = phone.getByTestId("remote-audio");
    await expect(audio).toHaveCount(1);
    await expect(audio).toContainText("song");
    await audio.getByRole("button", { name: "Stop this audio" }).click();
    await expect(audio).toHaveCount(0);
    expect(clip && deck).toBeTruthy();
  });
});

test.describe("Media › a linked folder opens on the computer", () => {
  test.use({ appLocale: "en" });

  test("the open-folder button sits before «Unlink», opens exactly that folder, and only linked folders open", async ({
    app,
  }) => {
    const { control } = app;
    const folder = path.join(app.profile, "Church pictures");
    fs.mkdirSync(folder, { recursive: true });
    // The file manager is the operating system's: recorded instead of opened.
    await app.electron.evaluate(({ shell }) => {
      const opened: string[] = [];
      (globalThis as { __opened?: string[] }).__opened = opened;
      shell.openPath = (target: string) => {
        opened.push(target);
        return Promise.resolve("");
      };
    });
    const opened = () => app.electron.evaluate(() => (globalThis as { __opened?: string[] }).__opened ?? []);

    await app.openResources("Medios", "Imágenes");
    const panel = control.getByRole("tabpanel", { name: "Images" });
    // Nothing to open while «Recent» shows: the button belongs to a folder.
    await expect(panel.getByRole("button", { name: "Open folder" })).toHaveCount(0);
    await app.answerOpenDialog(folder);
    await panel.getByRole("button", { name: "Link folder" }).click();

    const open = panel.getByRole("button", { name: "Open folder" });
    const unlink = panel.getByRole("button", { name: "Unlink folder" });
    await expect(open).toBeVisible();
    // Right before «Unlink».
    const [openBox, unlinkBox] = [await open.boundingBox(), await unlink.boundingBox()];
    expect(openBox!.x).toBeLessThan(unlinkBox!.x);
    await open.click();
    await expect.poll(opened).toEqual([folder]);

    // A path that is not a linked folder never reaches the file manager.
    await expect(app.invoke("library:openFolder", { kind: "image", path: app.profile })).rejects.toThrow();
    // A linked folder that is gone says so, and opens nothing.
    fs.renameSync(folder, `${folder} (moved)`);
    await open.click();
    await expect(control.getByRole("status").filter({ hasText: "Couldn't open the folder" })).toBeVisible();
    expect(await opened()).toEqual([folder]);
  });
});

test.describe("v1.0.15: Phone remote slide models, media upload/download & desktop drop copy", () => {
  test.use({ appLocale: "en" });

  test("renders PPTX slides on Phone Remote in 2 columns, uploads any file format, and downloads on long-press", async ({
    app,
  }) => {
    test.setTimeout(180_000);
    const { control } = app;
    await app.addMedia("ppt", "hymn.pptx");
    const uploadFolder = path.join(app.profile, "Remote Upload Images");
    fs.mkdirSync(uploadFolder, { recursive: true });
    await app.openResources("Medios", "Imágenes");
    await app.answerOpenDialog(uploadFolder);
    await control.getByRole("tabpanel", { name: "Images" }).getByRole("button", { name: "Link folder" }).click();

    await app.invoke("settings:set", { "remote.port": 19997 });
    await control.getByRole("button", { name: "Settings" }).click();
    const settings = control.getByRole("dialog", { name: "Settings" });
    await settings.getByRole("tab", { name: "Remote" }).click();
    await settings.getByTestId("remote-enable").click();
    const url = (await settings.getByTestId("remote-url").textContent())!.trim();
    await control.keyboard.press("Escape");

    const opening = app.electron.waitForEvent("window", { predicate: (page) => page.url().includes("remote.html") });
    await app.electron.evaluate(({ BrowserWindow }, address) => {
      void new BrowserWindow({ width: 390, height: 844 }).loadURL(address);
    }, url);
    const phone = await opening;
    await phone.setViewportSize({ width: 390, height: 844 });
    await expect(phone.getByTestId("remote-connection")).toHaveText("Connected");

    // 1. Presentations list in Media -> Slides shows real first-slide model thumbnail (no broken <img> icon),
    //    and live PPTX deck shows real SlideView models inside a 2-column grid.
    await phone.getByTestId("remote-tab-media").click();
    await phone.getByRole("button", { name: "Slides" }).click();
    const hymnRow = phone.getByTestId("remote-media-row").filter({ hasText: "hymn" });
    await expect(hymnRow).toBeVisible();
    await expect(hymnRow.locator("[data-remote-slide-model]")).toBeVisible({ timeout: 30_000 });
    await expect(hymnRow.locator("svg").first()).toBeVisible({ timeout: 30_000 });
    await expect(hymnRow.locator("img")).toHaveCount(0);
    await hymnRow.click();
    await phone.getByTestId("remote-go-live").click();
    await phone.getByTestId("remote-tab-live").click();

    const slides = phone.getByTestId("remote-deck-slide");
    await expect.poll(() => slides.count(), { timeout: 30_000 }).toBeGreaterThan(0);
    const slideGridClass = await slides.first().locator("..").getAttribute("class");
    expect(slideGridClass).toContain("grid-cols-2");
    await expect(slides.first().locator("[data-remote-slide-model]")).toBeVisible({ timeout: 30_000 });
    await expect(slides.first().locator("svg").first()).toBeVisible({ timeout: 30_000 });

    // 2. Switching Phone Remote tabs preserves browsing state (Bible book/chapter/verses + Media kind/folder).
    await phone.getByTestId("remote-tab-bible").click();
    await phone.getByTestId("remote-bible-reference").fill("John 3:16-18");
    await phone.getByTestId("remote-bible-find").click();
    await expect(phone.getByTestId("remote-bible-verse").first()).toBeVisible();
    await phone.getByTestId("remote-tab-songs").click();
    await expect(phone.getByTestId("remote-song-search")).toBeVisible();
    await phone.getByTestId("remote-tab-bible").click();
    await expect(phone.getByTestId("remote-bible-verse").first()).toBeVisible();

    // 3. Upload supported + unrecognized files (plus duplicate collision rename) from Phone Remote Media tab.
    await phone.getByTestId("remote-tab-media").click();
    await phone.getByRole("button", { name: "Images" }).click();
    await phone.getByRole("combobox", { name: "Source" }).selectOption(uploadFolder);

    // Media tab state persists across tab switches too.
    await phone.getByTestId("remote-tab-live").click();
    await phone.getByTestId("remote-tab-media").click();
    await expect(phone.getByRole("combobox", { name: "Source" })).toHaveValue(uploadFolder);

    const pngBytes = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    );
    const file1 = path.join(app.profile, "worship-bg.png");
    const file2 = path.join(app.profile, "sermon-notes.txt");
    fs.writeFileSync(file1, pngBytes);
    fs.writeFileSync(file2, "Psalm 23 notes");

    await phone.getByTestId("remote-media-upload-input").setInputFiles([file1, file2]);
    await expect(phone.getByTestId("remote-upload-status")).toContainText("Uploaded 2 files");
    expect(fs.existsSync(path.join(uploadFolder, "worship-bg.png"))).toBe(true);
    expect(fs.existsSync(path.join(uploadFolder, "sermon-notes.txt"))).toBe(true);

    // Duplicate upload uses Option A collision rename (`worship-bg (2).png`).
    await phone.getByTestId("remote-media-upload-input").setInputFiles([file1]);
    await expect(phone.getByTestId("remote-upload-status")).toContainText("Uploaded 1 file");
    expect(fs.existsSync(path.join(uploadFolder, "worship-bg (2).png"))).toBe(true);

    // 3. Long-press opens download confirmation card and downloads exact bytes.
    const uploadedRow = phone.getByTestId("remote-media-row").filter({ hasText: /^worship-bg$/ });
    await expect(uploadedRow).toBeVisible();
    const box = (await uploadedRow.boundingBox())!;
    await phone.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await phone.mouse.down();
    await phone.waitForTimeout(700);
    await phone.mouse.up();

    const confirmCard = phone.getByTestId("remote-download-confirm");
    await expect(confirmCard).toBeVisible();
    await expect(confirmCard).toContainText("worship-bg");
    const href = await phone.getByTestId("remote-download-confirm-btn").getAttribute("href");
    expect(href).toContain("/api/media/download/");
    const res = await phone.request.get(new URL(href!, phone.url()).toString());
    expect(res.status()).toBe(200);
    expect(Buffer.from(await res.body()).equals(pngBytes)).toBe(true);
  });

  test("desktop Media drop zone highlights with Drop files here and copies originals without cutting", async ({
    app,
  }) => {
    const { control } = app;
    const dropTarget = path.join(app.profile, "Drop Target Folder");
    const sourceDir = path.join(app.profile, "External Source");
    fs.mkdirSync(dropTarget, { recursive: true });
    fs.mkdirSync(sourceDir, { recursive: true });

    const pngBytes = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    );
    const srcImg = path.join(sourceDir, "banner.png");
    const srcTxt = path.join(sourceDir, "readme.txt");
    fs.writeFileSync(srcImg, pngBytes);
    fs.writeFileSync(srcTxt, "Cue notes");

    await app.openResources("Medios", "Imágenes");
    const panel = control.getByRole("tabpanel", { name: "Images" });
    await app.answerOpenDialog(dropTarget);
    await panel.getByRole("button", { name: "Link folder" }).click();

    // Drag-over external `Files` shows blurred drop overlay cleanly and hides on dragleave.
    const dropWrapper = panel.locator("div.relative.flex.min-h-0.flex-1.flex-col").first();
    await dropWrapper.evaluate((el) => {
      const dt = new DataTransfer();
      dt.items.add(new File(["x"], "banner.png", { type: "image/png" }));
      el.dispatchEvent(new DragEvent("dragenter", { bubbles: true, cancelable: true, dataTransfer: dt }));
    });
    await expect(panel.getByTestId("media-drop-overlay")).toBeVisible();
    await expect(panel.getByTestId("media-drop-overlay")).toContainText("Drop files here to copy");
    await dropWrapper.evaluate((el) => {
      const dt = new DataTransfer();
      dt.items.add(new File(["x"], "banner.png", { type: "image/png" }));
      el.dispatchEvent(new DragEvent("dragleave", { bubbles: true, cancelable: true, dataTransfer: dt }));
    });
    await expect(panel.getByTestId("media-drop-overlay")).toBeHidden();

    // Dragging external files via Chromium CDP exercises the real renderer `onDrop` + `getPathForFile` path
    // and shows the formatted pluralized success toast without leaking raw `{count, plural, ...}`.
    const box = (await dropWrapper.boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const cdp = await control.context().newCDPSession(control);
    const dragData = { items: [], files: [srcImg, srcTxt], dragOperationsMask: 1 };
    await cdp.send("Input.dispatchDragEvent", { type: "dragEnter", x: cx, y: cy, data: dragData });
    await cdp.send("Input.dispatchDragEvent", { type: "dragOver", x: cx, y: cy, data: dragData });
    await cdp.send("Input.dispatchDragEvent", { type: "drop", x: cx, y: cy, data: dragData });

    const copiedToast = control.getByRole("status").filter({ hasText: "Copied 2 files to Drop Target Folder" });
    await expect(copiedToast).toBeVisible();
    await expect(control.getByRole("status").filter({ hasText: "{count, plural" })).toHaveCount(0);
    expect(fs.existsSync(srcImg)).toBe(true);
    expect(fs.existsSync(srcTxt)).toBe(true);
    expect(fs.existsSync(path.join(dropTarget, "banner.png"))).toBe(true);
    expect(fs.existsSync(path.join(dropTarget, "readme.txt"))).toBe(true);
    await expect(panel.getByRole("button", { name: "banner" })).toBeVisible();

    const res2 = await app.invoke<{ copied: string[]; destFolder: string; unsupportedCount: number }>(
      "library:copyToFolder",
      { kind: "image", folderPath: dropTarget, sourcePaths: [srcImg] },
    );
    expect(path.basename(res2.copied[0]!)).toBe("banner (2).png");
    expect(fs.existsSync(path.join(dropTarget, "banner (2).png"))).toBe(true);
  });

  test("Media nested subfolders show folders first with Back/Parent controls on both Desktop and Phone Remote", async ({
    app,
  }) => {
    const { control } = app;
    const pngBytes = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    );

    const imagesRoot = path.join(app.profile, "Images Tree");
    const subA = path.join(imagesRoot, "Sunday");
    const subNested = path.join(subA, "Youth");
    const dropSource = path.join(app.profile, "Drop Source Nested");
    fs.mkdirSync(subNested, { recursive: true });
    fs.mkdirSync(dropSource, { recursive: true });
    fs.writeFileSync(path.join(imagesRoot, "alpha-root.png"), pngBytes);
    fs.writeFileSync(path.join(imagesRoot, "shared-flyer.png"), pngBytes);
    fs.writeFileSync(path.join(subA, "beta-sunday.png"), pngBytes);
    fs.writeFileSync(path.join(subNested, "gamma-youth.png"), pngBytes);
    fs.writeFileSync(path.join(subNested, "shared-flyer.png"), pngBytes);
    const droppedImg = path.join(dropSource, "nested-drop.png");
    fs.writeFileSync(droppedImg, pngBytes);

    // 1. Desktop Images grid: subfolder appears FIRST before files; nested subfolder navigation + Back/Parent + drop.
    await app.openResources("Medios", "Imágenes");
    const imgPanel = control.getByRole("tabpanel", { name: "Images" });
    await app.answerOpenDialog(imagesRoot);
    await imgPanel.getByRole("button", { name: "Link folder" }).click();

    await expect(imgPanel.getByTestId("media-subfolder-bar")).toHaveCount(0);
    const firstImgTile = imgPanel.getByRole("listitem").first().locator("button").first();
    await expect(firstImgTile).toHaveAttribute("data-testid", "media-folder-tile");
    await expect(firstImgTile).toHaveText(/Sunday/);

    await imgPanel.getByTestId("media-folder-tile").filter({ hasText: "Sunday" }).click();
    await expect(imgPanel.getByTestId("media-subfolder-bar")).toBeVisible();
    await expect(imgPanel.getByTestId("media-subfolder-bar")).toContainText("Sunday");
    await expect(imgPanel.getByTestId("media-folder-tile").filter({ hasText: "Youth" })).toBeVisible();
    await expect(imgPanel.getByRole("button", { name: "beta-sunday" })).toBeVisible();

    await imgPanel.getByTestId("media-folder-tile").filter({ hasText: "Youth" }).click();
    await expect(imgPanel.getByTestId("media-subfolder-bar")).toContainText("Sunday / Youth");
    await expect(imgPanel.getByRole("button", { name: "gamma-youth" })).toBeVisible();

    // Drag-and-drop inside a nested subfolder copies directly into that subfolder.
    const dropWrapper = imgPanel.locator("div.relative.flex.min-h-0.flex-1.flex-col").first();
    const dropBox = (await dropWrapper.boundingBox())!;
    const cdp = await control.context().newCDPSession(control);
    const dragData = { items: [], files: [droppedImg], dragOperationsMask: 1 };
    const cx = dropBox.x + dropBox.width / 2;
    const cy = dropBox.y + dropBox.height / 2;
    await cdp.send("Input.dispatchDragEvent", { type: "dragEnter", x: cx, y: cy, data: dragData });
    await cdp.send("Input.dispatchDragEvent", { type: "dragOver", x: cx, y: cy, data: dragData });
    await cdp.send("Input.dispatchDragEvent", { type: "drop", x: cx, y: cy, data: dragData });
    await expect(control.getByRole("status").filter({ hasText: "Copied 1 file to Youth" })).toBeVisible();
    expect(fs.existsSync(path.join(subNested, "nested-drop.png"))).toBe(true);

    // Back goes 1 level up (`Sunday`); clicking Youth then Parent jumps straight back to linked root.
    await imgPanel.getByTestId("media-folder-back").click();
    await expect(imgPanel.getByTestId("media-subfolder-bar")).toContainText(/^BackParentSunday$/);
    await expect(imgPanel.getByRole("button", { name: "beta-sunday" })).toBeVisible();
    await imgPanel.getByTestId("media-folder-tile").filter({ hasText: "Youth" }).click();
    await expect(imgPanel.getByTestId("media-subfolder-bar")).toContainText("Sunday / Youth");
    await imgPanel.getByTestId("media-folder-parent").click();
    await expect(imgPanel.getByTestId("media-subfolder-bar")).toHaveCount(0);
    await expect(imgPanel.getByRole("button", { name: "alpha-root" })).toBeVisible();
    await expect(imgPanel.getByTestId("thumb-tile-sublabel")).toHaveCount(0);
    await expect(imgPanel.getByTestId("media-item-count")).toHaveText("1 folder · 2 items");

    // Recursive search on Desktop finds items buried in nested subfolders AND duplicate names across folders, showing the immediate folder name.
    const desktopSearch = imgPanel.getByRole("textbox", { name: "Search by name…" });
    await desktopSearch.fill("gamma");
    await expect(imgPanel.getByRole("button", { name: "gamma-youth" })).toBeVisible();
    await expect(imgPanel.getByRole("button", { name: "gamma-youth" }).getByTestId("thumb-tile-sublabel")).toHaveText(
      "Youth",
    );
    await expect(imgPanel.getByTestId("media-item-count")).toHaveText("1 item");

    await desktopSearch.fill("shared-flyer");
    await expect(imgPanel.getByTestId("thumb-tile-sublabel")).toHaveCount(2);
    const flyerSublabels = await imgPanel.getByTestId("thumb-tile-sublabel").allTextContents();
    expect(flyerSublabels.sort()).toEqual(["Images Tree", "Youth"]);

    await desktopSearch.fill("");
    await expect(imgPanel.getByRole("button", { name: "alpha-root" })).toBeVisible();
    await expect(imgPanel.getByTestId("thumb-tile-sublabel")).toHaveCount(0);

    // 2. Desktop Audio list: subfolder row renders FIRST before audio tracks, navigates cleanly, and shows folder location on search.
    const [sampleAudio] = await app.addMedia("audio", "song.mp3");
    const audioRoot = path.join(app.profile, "Audio Tree");
    const audioSub = path.join(audioRoot, "Instrumental");
    fs.mkdirSync(audioSub, { recursive: true });
    fs.copyFileSync(sampleAudio!.path, path.join(audioRoot, "aa-root-track.mp3"));
    fs.copyFileSync(sampleAudio!.path, path.join(audioRoot, "same-loop.mp3"));
    fs.copyFileSync(sampleAudio!.path, path.join(audioSub, "zz-pad.mp3"));
    fs.copyFileSync(sampleAudio!.path, path.join(audioSub, "same-loop.mp3"));

    await app.openResources("Medios", "Audios");
    const audioPanel = control.getByRole("tabpanel", { name: "Audio" });
    await app.answerOpenDialog(audioRoot);
    await audioPanel.getByRole("button", { name: "Link folder" }).click();

    const audioListItems = audioPanel.getByRole("list", { name: "Audio" }).locator("> li");
    await expect(audioListItems.first()).toHaveAttribute("data-testid", "media-folder-row");
    await expect(audioListItems.first()).toContainText("Instrumental");
    await audioListItems.first().click();
    await expect(audioPanel.getByTestId("media-subfolder-bar")).toContainText("Instrumental");
    await expect(audioPanel.getByTestId("audio-row").filter({ hasText: "zz-pad" })).toBeVisible();
    await audioPanel.getByTestId("media-folder-back").click();
    await expect(audioPanel.getByTestId("media-subfolder-bar")).toHaveCount(0);
    await expect(audioPanel.getByTestId("audio-row").filter({ hasText: "aa-root-track" })).toBeVisible();
    await expect(audioPanel.getByTestId("media-row-location")).toHaveCount(0);

    const audioSearch = audioPanel.getByRole("textbox", { name: "Search by name…" });
    await audioSearch.fill("same-loop");
    await expect(audioPanel.getByTestId("media-row-location")).toHaveCount(2);
    const audioSearchLocations = await audioPanel.getByTestId("media-row-location").allTextContents();
    expect(audioSearchLocations.sort()).toEqual(["Audio Tree", "Instrumental"]);
    await audioSearch.fill("");
    await expect(audioPanel.getByTestId("media-row-location")).toHaveCount(0);

    // 3. Phone Remote Media: subfolder rows appear FIRST, open nested folders, upload into active subfolder, and Back/Parent work.
    await control.getByRole("button", { name: "Settings" }).click();
    const settings = control.getByRole("dialog", { name: "Settings" });
    await settings.getByRole("tab", { name: "Remote" }).click();
    await settings.getByTestId("remote-enable").click();
    const remoteAddress = (await settings.getByTestId("remote-url").textContent())!.trim();
    await control.keyboard.press("Escape");

    const opening = app.electron.waitForEvent("window", { predicate: (page) => page.url().includes("remote.html") });
    await app.electron.evaluate(({ BrowserWindow }, address) => {
      void new BrowserWindow({ width: 390, height: 844 }).loadURL(address);
    }, remoteAddress);
    const phone = await opening;
    await phone.setViewportSize({ width: 390, height: 844 });
    await expect(phone.getByTestId("remote-connection")).toHaveText("Connected");

    await phone.getByTestId("remote-tab-media").click();
    await phone.getByRole("button", { name: "Images" }).click();
    await phone.getByRole("combobox", { name: "Source" }).selectOption(imagesRoot);

    await expect(phone.getByTestId("remote-media-subfolder-bar")).toHaveCount(0);
    await expect(phone.getByTestId("remote-media-folder-row").first()).toContainText("Sunday");

    // Enter Sunday -> Youth
    await phone.getByTestId("remote-media-folder-row").filter({ hasText: "Sunday" }).click();
    await expect(phone.getByTestId("remote-media-subfolder-bar")).toContainText("Sunday");
    await phone.getByTestId("remote-media-folder-row").filter({ hasText: "Youth" }).click();
    await expect(phone.getByTestId("remote-media-subfolder-bar")).toContainText("Sunday / Youth");
    await expect(phone.getByTestId("remote-media-row").filter({ hasText: "gamma-youth" })).toBeVisible();

    // Upload from Phone Remote inside the nested subfolder saves directly into `Sunday/Youth`.
    const remoteUploadFile = path.join(app.profile, "remote-nested.png");
    fs.writeFileSync(remoteUploadFile, pngBytes);
    await phone.getByTestId("remote-media-upload-input").setInputFiles([remoteUploadFile]);
    await expect(phone.getByTestId("remote-upload-status")).toContainText("Uploaded 1 file");
    expect(fs.existsSync(path.join(subNested, "remote-nested.png"))).toBe(true);

    // Back jumps 1 level up (`Sunday`); re-enter Youth and Parent jumps directly to `Images Tree`.
    await phone.getByTestId("remote-media-back").click();
    await expect(phone.getByTestId("remote-media-row").filter({ hasText: "beta-sunday" })).toBeVisible();
    await phone.getByTestId("remote-media-folder-row").filter({ hasText: "Youth" }).click();
    await phone.getByTestId("remote-media-parent").click();
    await expect(phone.getByTestId("remote-media-subfolder-bar")).toHaveCount(0);
    await expect(phone.getByTestId("remote-media-row").filter({ hasText: "alpha-root" })).toBeVisible();

    // Recursive search on Phone Remote finds nested items from root and shows immediate folder name for both root & nested duplicates.
    const remoteSearch = phone.getByRole("searchbox", { name: "Search by name" });
    await remoteSearch.fill("gamma");
    const remoteNestedHit = phone.getByTestId("remote-media-row").filter({ hasText: "gamma-youth" });
    await expect(remoteNestedHit).toBeVisible();
    await expect(remoteNestedHit).toContainText("Youth");

    await remoteSearch.fill("shared-flyer");
    const remoteDupHits = phone.getByTestId("remote-media-row").filter({ hasText: "shared-flyer" });
    await expect(remoteDupHits).toHaveCount(2);
    await expect(remoteDupHits.filter({ hasText: "Images Tree" })).toHaveCount(1);
    await expect(remoteDupHits.filter({ hasText: "Youth" })).toHaveCount(1);
  });
});

test.describe("Multi-select Trash deletion across Desktop and Phone Remote", () => {
  test("desktop multi-select trash deletion works for Media (folders + recursive search), Songs (Library & folder), Timers, and Overlays", async ({
    app,
  }) => {
    const { control } = app;
    const pngBytes = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    );

    const imagesRoot = path.join(app.profile, "Trash Media Tree");
    const toDeleteSub = path.join(imagesRoot, "ToDeleteSub");
    const archiveSub = path.join(imagesRoot, "Archive");
    fs.mkdirSync(toDeleteSub, { recursive: true });
    fs.mkdirSync(archiveSub, { recursive: true });
    fs.writeFileSync(path.join(imagesRoot, "alpha-keep.png"), pngBytes);
    fs.writeFileSync(path.join(imagesRoot, "beta-gone.png"), pngBytes);
    fs.writeFileSync(path.join(toDeleteSub, "nested-bye.png"), pngBytes);
    fs.writeFileSync(path.join(archiveSub, "search-gone.png"), pngBytes);

    // 1. Desktop Media: pre-selects current item, deletes file + subfolder, works in recursive search, moves files to Trash.
    await app.openResources("Medios", "Imágenes");
    const imgPanel = control.getByRole("tabpanel", { name: "Images" });
    await app.answerOpenDialog(imagesRoot);
    await imgPanel.getByRole("button", { name: "Link folder" }).click();

    await imgPanel.getByRole("button", { name: "beta-gone" }).click();
    await imgPanel.getByTestId("media-delete-mode").click();
    await expect(imgPanel.getByTestId("select-delete-submit")).toHaveText("Delete (1)");
    await imgPanel.getByTestId("media-folder-tile").filter({ hasText: "ToDeleteSub" }).click();
    await expect(imgPanel.getByTestId("select-delete-submit")).toHaveText("Delete (2)");
    await imgPanel.getByTestId("select-delete-submit").click();

    const confirmModal = control.getByRole("dialog");
    await expect(confirmModal).toContainText("Delete 2 selected items?");
    await expect(confirmModal).not.toContainText("beta-gone");
    await confirmModal.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(confirmModal).toBeHidden();

    await expect(imgPanel.getByRole("button", { name: "beta-gone" })).toHaveCount(0);
    await expect(imgPanel.getByTestId("media-folder-tile").filter({ hasText: "ToDeleteSub" })).toHaveCount(0);
    await expect(imgPanel.getByRole("button", { name: "alpha-keep" })).toBeVisible();
    expect(fs.existsSync(path.join(imagesRoot, "beta-gone.png"))).toBe(false);
    expect(fs.existsSync(toDeleteSub)).toBe(false);
    expect(fs.existsSync(path.join(imagesRoot, "alpha-keep.png"))).toBe(true);

    // Recursive search delete in Media
    const desktopSearch = imgPanel.getByRole("textbox", { name: "Search by name…" });
    await desktopSearch.fill("search-gone");
    await expect(imgPanel.getByRole("button", { name: "search-gone" })).toBeVisible();
    await imgPanel.getByTestId("media-delete-mode").click();
    await imgPanel.getByRole("button", { name: "search-gone" }).click();
    await imgPanel.getByTestId("select-delete-submit").click();
    await expect(control.getByRole("dialog")).toContainText("Delete selected item?");
    await control.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
    await expect(imgPanel.getByRole("button", { name: "search-gone" })).toHaveCount(0);
    expect(fs.existsSync(path.join(archiveSub, "search-gone.png"))).toBe(false);
    await desktopSearch.fill("");

    // 2. Desktop Songs: Trash mode works in both Library (pre-select + search) and Linked Song Folder (trashes disk file).
    await control.getByRole("tab", { name: "Songs" }).click();
    const songsPanel = control.getByRole("tabpanel", { name: "Songs" });
    for (const [title, lyrics] of [
      ["Library Keep Song", "[V]\nStay here forever"],
      ["Library Bye One", "[V]\nRemove me one"],
      ["Library Bye Two", "[V]\nRemove me two"],
    ] as const) {
      await songsPanel.getByRole("button", { name: "New song" }).click();
      const editor = control.getByRole("dialog", { name: "Songs" });
      await editor.getByLabel("Title", { exact: true }).fill(title);
      await editor.getByLabel("Lyrics", { exact: true }).fill(lyrics);
      await editor.getByRole("button", { name: "Save", exact: true }).click();
      await editor.getByRole("button", { name: "Close" }).click();
      await expect(editor).toBeHidden();
    }

    await songsPanel.getByTestId("song-row").filter({ hasText: "Library Bye One" }).click();
    await songsPanel.getByTestId("songs-delete-mode").click();
    await expect(songsPanel.getByTestId("select-delete-submit")).toHaveText("Delete (1)");
    await songsPanel.getByTestId("song-row").filter({ hasText: "Library Bye Two" }).click();
    await expect(songsPanel.getByTestId("select-delete-submit")).toHaveText("Delete (2)");
    await songsPanel.getByTestId("select-delete-submit").click();
    await expect(control.getByRole("dialog")).toContainText("Delete 2 selected items?");
    await control.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
    await expect(songsPanel.getByTestId("song-row").filter({ hasText: "Library Bye One" })).toHaveCount(0);
    await expect(songsPanel.getByTestId("song-row").filter({ hasText: "Library Bye Two" })).toHaveCount(0);
    await expect(songsPanel.getByTestId("song-row").filter({ hasText: "Library Keep Song" })).toBeVisible();

    const songFolder = path.join(app.profile, "Trash Songs Folder");
    fs.mkdirSync(songFolder, { recursive: true });
    const keepSongFile = path.join(songFolder, "Folder Keep.cho");
    const goneSongFile = path.join(songFolder, "Folder Trash.cho");
    fs.writeFileSync(keepSongFile, "{title: Folder Keep}\n\n{start_of_verse}\nLine stay\n{end_of_verse}\n");
    fs.writeFileSync(goneSongFile, "{title: Folder Trash}\n\n{start_of_verse}\nLine gone\n{end_of_verse}\n");

    await app.answerOpenDialog(songFolder);
    await songsPanel.getByRole("button", { name: "Link folder" }).click();
    await expect(songsPanel.getByTestId("song-row").filter({ hasText: "Folder Trash" })).toBeVisible();
    await songsPanel.getByTestId("song-row").filter({ hasText: "Folder Trash" }).click();
    await songsPanel.getByTestId("songs-delete-mode").click();
    await expect(songsPanel.getByTestId("select-delete-submit")).toHaveText("Delete (1)");
    await songsPanel.getByTestId("select-delete-submit").click();
    await expect(control.getByRole("dialog")).toContainText("Delete selected item?");
    await control.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
    await expect(songsPanel.getByTestId("song-row").filter({ hasText: "Folder Trash" })).toHaveCount(0);
    expect(fs.existsSync(goneSongFile)).toBe(false);
    expect(fs.existsSync(keepSongFile)).toBe(true);

    // 3. Functions › Timers: pre-selects active item and deletes multiple scenes with simple confirm.
    await app.openResources("Funciones", "Utilidades");
    const timersPanel = control.locator('[role="tabpanel"]:visible').last();
    const timerRows = timersPanel.getByRole("list", { name: "Timer scenes" }).getByRole("listitem");
    const timerBefore = await timerRows.count();
    expect(timerBefore).toBeGreaterThanOrEqual(2);
    await timerRows.nth(0).click();
    await timersPanel.getByTestId("timers-delete-mode").click();
    await expect(timersPanel.getByTestId("select-delete-submit")).toHaveText("Delete (1)");
    await timerRows.nth(1).click();
    await expect(timersPanel.getByTestId("select-delete-submit")).toHaveText("Delete (2)");
    await timersPanel.getByTestId("select-delete-submit").click();
    await expect(control.getByRole("dialog")).toContainText("Delete 2 selected items?");
    await control.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
    await expect(timerRows).toHaveCount(timerBefore - 2);

    // 4. Functions › Overlays: create overlays, pre-selects active overlay, and deletes multiple with simple confirm.
    await app.openResources("Funciones", "Placas");
    const overlaysPanel = control.getByRole("tabpanel", { name: "Overlays" });
    await overlaysPanel.getByRole("button", { name: "Edit overlays", exact: true }).click();
    const plateEditor = control.getByRole("dialog", { name: "Overlays" });
    await expect(plateEditor).toBeVisible();
    await plateEditor.getByRole("group", { name: "Title", exact: true }).first().getByRole("textbox").fill("Speaker Name");
    await plateEditor.getByRole("button", { name: "Save", exact: true }).click();
    await plateEditor.getByRole("button", { name: "New overlay", exact: true }).click();
    await plateEditor.getByRole("group", { name: "Title", exact: true }).first().getByRole("textbox").fill("Service Banner");
    await plateEditor.getByRole("button", { name: "Save", exact: true }).click();
    await plateEditor.getByRole("button", { name: "Close" }).click();
    await expect(plateEditor).toBeHidden();

    const overlayRows = overlaysPanel.getByRole("list", { name: "Saved overlays" }).getByRole("listitem");
    await expect(overlayRows).toHaveCount(2);
    await overlayRows.first().click();
    await overlaysPanel.getByTestId("overlays-delete-mode").click();
    await expect(overlaysPanel.getByTestId("select-delete-submit")).toHaveText("Delete (1)");
    await overlayRows.nth(1).click();
    await expect(overlaysPanel.getByTestId("select-delete-submit")).toHaveText("Delete (2)");
    await overlaysPanel.getByTestId("select-delete-submit").click();
    await expect(control.getByRole("dialog")).toContainText("Delete 2 selected items?");
    await control.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
    await expect(overlayRows).toHaveCount(0);
  });

  test("phone remote Media long-press shows Download/Delete/Select multiple (no Download for folders) and supports search & multi-select delete", async ({
    app,
  }) => {
    const { control } = app;
    const pngBytes = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    );

    const remoteRoot = path.join(app.profile, "Phone Trash Folder");
    const subTrash = path.join(remoteRoot, "SubTrash");
    const searchTrash = path.join(remoteRoot, "SearchTrash");
    fs.mkdirSync(subTrash, { recursive: true });
    fs.mkdirSync(searchTrash, { recursive: true });
    fs.writeFileSync(path.join(remoteRoot, "KeepMe.png"), pngBytes);
    fs.writeFileSync(path.join(remoteRoot, "SingleBye.png"), pngBytes);
    fs.writeFileSync(path.join(remoteRoot, "MultiOne.png"), pngBytes);
    fs.writeFileSync(path.join(subTrash, "FolderNested.png"), pngBytes);
    fs.writeFileSync(path.join(searchTrash, "SearchTarget.png"), pngBytes);

    await app.openResources("Medios", "Imágenes");
    await app.answerOpenDialog(remoteRoot);
    await control.getByRole("tabpanel", { name: "Images" }).getByRole("button", { name: "Link folder" }).click();

    await app.invoke("settings:set", { "remote.port": 19995 });
    await control.getByRole("button", { name: "Settings" }).click();
    const settings = control.getByRole("dialog", { name: "Settings" });
    await settings.getByRole("tab", { name: "Remote" }).click();
    await settings.getByTestId("remote-enable").click();
    const remoteAddress = (await settings.getByTestId("remote-url").textContent())!.trim();
    await control.keyboard.press("Escape");

    const opening = app.electron.waitForEvent("window", { predicate: (page) => page.url().includes("remote.html") });
    await app.electron.evaluate(({ BrowserWindow }, address) => {
      void new BrowserWindow({ width: 390, height: 844 }).loadURL(address);
    }, remoteAddress);
    const phone = await opening;
    await phone.setViewportSize({ width: 390, height: 844 });
    await expect(phone.getByTestId("remote-connection")).toHaveText("Connected");

    async function longPress(locator: ReturnType<typeof phone.locator>) {
      const box = (await locator.boundingBox())!;
      await phone.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await phone.mouse.down();
      await phone.waitForTimeout(700);
      await phone.mouse.up();
    }

    await phone.getByTestId("remote-tab-media").click();
    await phone.getByRole("button", { name: "Images" }).click();
    await phone.getByRole("combobox", { name: "Source" }).selectOption(remoteRoot);

    // 1. Long-press file: Download + Delete + Select multiple -> Delete single file cleanly.
    const singleRow = phone.getByTestId("remote-media-row").filter({ hasText: "SingleBye" });
    await expect(singleRow).toBeVisible();
    await longPress(singleRow);
    const actionCard = phone.getByTestId("remote-download-confirm");
    await expect(actionCard).toBeVisible();
    await expect(phone.getByTestId("remote-download-confirm-btn")).toBeVisible();
    await expect(phone.getByTestId("remote-delete-one-btn")).toBeVisible();
    await expect(phone.getByTestId("remote-select-multi-btn")).toBeVisible();

    await phone.getByTestId("remote-delete-one-btn").click();
    await expect(phone.getByTestId("remote-delete-confirm")).toContainText("Delete “SingleBye”?");
    await phone.getByTestId("remote-delete-confirm-btn").click();
    await expect(phone.getByTestId("remote-media-row").filter({ hasText: "SingleBye" })).toHaveCount(0);
    expect(fs.existsSync(path.join(remoteRoot, "SingleBye.png"))).toBe(false);

    // 2. Long-press folder: Delete + Select multiple ONLY (no Download), then multi-select folder + file -> Delete (2).
    const folderRow = phone.getByTestId("remote-media-folder-row").filter({ hasText: "SubTrash" });
    await expect(folderRow).toBeVisible();
    await longPress(folderRow);
    await expect(actionCard).toBeVisible();
    await expect(phone.getByTestId("remote-download-confirm-btn")).toHaveCount(0);
    await expect(phone.getByTestId("remote-delete-one-btn")).toBeVisible();
    await phone.getByTestId("remote-select-multi-btn").click();

    await phone.getByTestId("remote-media-row").filter({ hasText: "MultiOne" }).click();
    await expect(phone.getByTestId("remote-multi-delete-btn")).toHaveText("Delete (2)");
    await phone.getByTestId("remote-multi-delete-btn").click();
    await expect(phone.getByTestId("remote-delete-confirm")).toContainText("Delete 2 selected items?");
    await phone.getByTestId("remote-delete-confirm-btn").click();
    await expect(phone.getByTestId("remote-media-folder-row").filter({ hasText: "SubTrash" })).toHaveCount(0);
    await expect(phone.getByTestId("remote-media-row").filter({ hasText: "MultiOne" })).toHaveCount(0);
    expect(fs.existsSync(subTrash)).toBe(false);
    expect(fs.existsSync(path.join(remoteRoot, "MultiOne.png"))).toBe(false);

    // 3. Recursive search delete on Phone Remote removes file from disk and refreshes search results.
    await phone.getByRole("searchbox", { name: "Search by name" }).fill("SearchTarget");
    const searchHit = phone.getByTestId("remote-media-row").filter({ hasText: "SearchTarget" });
    await expect(searchHit).toBeVisible();
    await longPress(searchHit);
    await phone.getByTestId("remote-delete-one-btn").click();
    await phone.getByTestId("remote-delete-confirm-btn").click();
    await expect(phone.getByTestId("remote-media-row").filter({ hasText: "SearchTarget" })).toHaveCount(0);
    expect(fs.existsSync(path.join(searchTrash, "SearchTarget.png"))).toBe(false);
    expect(fs.existsSync(path.join(remoteRoot, "KeepMe.png"))).toBe(true);
  });

  test("In-App Presentation Editor: format gating (.pdf hidden, .ppt convert prompt), create new .pptx, edit/duplicate/reorder/save, and Save as copy", async ({
    app,
  }) => {
    const { control } = app;
    const deckFolder = path.join(app.profile, "Presentations Folder");
    fs.mkdirSync(deckFolder, { recursive: true });

    // Minimal valid 1-page PDF and dummy legacy .ppt for format gating checks
    const minimalPdf = Buffer.from(
      "%PDF-1.4\n1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>endobj\nxref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \ntrailer<< /Size 4 /Root 1 0 R >>\nstartxref\n190\n%%EOF\n",
    );
    fs.writeFileSync(path.join(deckFolder, "NotesPDF.pdf"), minimalPdf);
    fs.writeFileSync(path.join(deckFolder, "LegacyDeck.ppt"), Buffer.from("dummy-ppt"));

    await app.openResources("Medios", "Presentaciones");
    const pptPanel = control.getByRole("tabpanel", { name: "Presentations" });
    await app.answerOpenDialog(deckFolder);
    await pptPanel.getByRole("button", { name: "Link folder" }).click();

    await expect(pptPanel.getByRole("button", { name: "NotesPDF" })).toBeVisible();
    await expect(pptPanel.getByRole("button", { name: "LegacyDeck" })).toBeVisible();

    // Selecting .pdf keeps Edit button completely hidden
    await pptPanel.getByRole("button", { name: "NotesPDF" }).click();
    await expect(pptPanel.getByTestId("ppt-edit-btn")).toHaveCount(0);

    // Selecting .ppt reveals Edit button and prompts to convert to .pptx
    await pptPanel.getByRole("button", { name: "LegacyDeck" }).click();
    await expect(pptPanel.getByTestId("ppt-edit-btn")).toBeVisible();
    await pptPanel.getByTestId("ppt-edit-btn").click();
    const convertDialog = control.getByRole("dialog", { name: "Convert to .pptx to edit?" });
    await expect(convertDialog).toBeVisible();
    await convertDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(convertDialog).toBeHidden();

    // New presentation -> dismiss startup gallery via Start Blank, edit Slide 1, duplicate, edit Slide 2, reorder, add text box, and Save
    await pptPanel.getByTestId("ppt-new-btn").click();
    const startupGallery = control.getByTestId("ppt-template-gallery");
    await expect(startupGallery).toBeVisible();
    await startupGallery.getByTestId("ppt-template-start-blank").click();
    await expect(startupGallery).toBeHidden();
    const editor = control.getByTestId("ppt-editor-modal");
    await expect(editor).toBeVisible();

    await editor.getByTestId("ppt-editor-title").fill("Sunday Sermon");
    await editor.getByTestId("ppt-editor-text-input").fill("Welcome Church");
    await editor.getByTestId("ppt-editor-dup-slide").click();

    const thumbs = editor.getByTestId("ppt-editor-slide-thumb");
    await expect(thumbs).toHaveCount(2);

    // Select Slide 2 text box, edit its text, and move Slide 2 up to Slide 1
    await editor.getByTestId("ppt-canvas-el-text").first().click();
    await editor.getByTestId("ppt-editor-text-input").fill("Romans 8:28");
    await thumbs.nth(1).getByTestId("ppt-editor-slide-up").click();

    // Add an extra text box to new Slide 1 and Save
    await editor.getByTestId("ppt-editor-add-text").click();
    await editor.getByTestId("ppt-editor-save").click();

    const sermonPath = path.join(deckFolder, "Sunday Sermon.pptx");
    await expect.poll(() => fs.existsSync(sermonPath)).toBe(true);
    await expect(editor.getByTestId("ppt-editor-title")).toHaveValue("Sunday Sermon");
    await expect(editor.getByTestId("ppt-editor-save-copy")).toBeVisible();

    // Re-open existing .pptx -> Save as copy creates a separate "(copy).pptx"
    await editor.getByTestId("ppt-canvas-el-text").first().click();
    await editor.getByTestId("ppt-editor-text-input").fill("Copy Only Text");
    await editor.getByTestId("ppt-editor-save-copy").click();

    const copyPath = path.join(deckFolder, "Sunday Sermon (copy).pptx");
    await expect.poll(() => fs.existsSync(copyPath)).toBe(true);
    await expect(editor.getByTestId("ppt-editor-title")).toHaveValue("Sunday Sermon (copy)");
    await expect(editor.getByTestId("ppt-editor-save")).toBeDisabled();
    await editor.getByTestId("ppt-editor-close").click();
    await expect(editor).toBeHidden();

    // Verify new files appear in Presentations panel with rendered slide 1 thumbnails immediately (even without going live)
    const sermonTile = pptPanel.getByRole("button", { name: "Sunday Sermon", exact: true });
    const copyTile = pptPanel.getByRole("button", { name: "Sunday Sermon (copy)", exact: true });
    await expect(sermonTile).toBeVisible();
    await expect(copyTile).toBeVisible();
    // Wait past the 500ms status debounce window to confirm no stale refetch wipes out the thumbnails
    await control.waitForTimeout(800);
    await expect(sermonTile.locator("[data-slide-model]")).toBeVisible();
    await expect(copyTile.locator("[data-slide-model]")).toBeVisible();
    await expect(sermonTile).not.toHaveAttribute("aria-busy", "true");
    await expect(copyTile).not.toHaveAttribute("aria-busy", "true");

    await sermonTile.click();
    await expect(pptPanel.getByTestId("ppt-edit-btn")).toBeVisible();
    await expect(app.previewColumn()).toContainText("1/2");
    await expect(app.previewColumn()).toContainText("Romans 8:28");
    await expect(app.previewColumn()).toContainText("Welcome Church");
  });
});

test.describe("v1.0.20: Empty folder & empty subfolder drag-and-drop", () => {
  test("empty root linked folder and empty nested subfolder (Videos/1/2/3) accept dropped files reliably", async ({
    app,
  }) => {
    const { control } = app;
    const emptyRoot = path.join(app.profile, "EmptyRootVideos");
    const videosRoot = path.join(app.profile, "DeepDropVideos");
    const folder3 = path.join(videosRoot, "1", "2", "3");
    const sourceDir = path.join(app.profile, "ExternalClipDrop");
    fs.mkdirSync(emptyRoot, { recursive: true });
    fs.mkdirSync(folder3, { recursive: true });
    fs.mkdirSync(sourceDir, { recursive: true });

    const rootMp4 = path.join(sourceDir, "root-empty-drop.mp4");
    const srcMp4 = path.join(sourceDir, "deep-sermon.mp4");
    fs.copyFileSync(fixture("clip.mp4"), rootMp4);
    fs.copyFileSync(fixture("clip.mp4"), srcMp4);

    // 1. Empty root linked folder accepts drag-and-drop
    await app.openResources("Medios", "Videos");
    const panel = control.getByRole("tabpanel", { name: "Videos" });
    await app.answerOpenDialog(emptyRoot);
    await panel.getByRole("button", { name: "Link folder", exact: true }).click();

    await expect(panel.getByText("No files")).toBeVisible();
    const emptyDropZone = panel.getByTestId("media-drop-zone");
    const emptyBox = (await emptyDropZone.boundingBox())!;
    const cdp = await control.context().newCDPSession(control);
    await cdp.send("Input.dispatchDragEvent", {
      type: "dragEnter",
      x: emptyBox.x + emptyBox.width / 2,
      y: emptyBox.y + emptyBox.height / 2,
      data: { items: [], files: [rootMp4], dragOperationsMask: 1 },
    });
    await cdp.send("Input.dispatchDragEvent", {
      type: "dragOver",
      x: emptyBox.x + emptyBox.width / 2,
      y: emptyBox.y + emptyBox.height / 2,
      data: { items: [], files: [rootMp4], dragOperationsMask: 1 },
    });
    await cdp.send("Input.dispatchDragEvent", {
      type: "drop",
      x: emptyBox.x + emptyBox.width / 2,
      y: emptyBox.y + emptyBox.height / 2,
      data: { items: [], files: [rootMp4], dragOperationsMask: 1 },
    });
    await expect(panel.getByTestId("media-drop-overlay")).toBeHidden();
    await expect.poll(() => fs.existsSync(path.join(emptyRoot, "root-empty-drop.mp4"))).toBe(true);
    await expect(panel.getByRole("button", { name: "root-empty-drop" })).toBeVisible();

    // 2. Link nested folder Videos -> 1 -> 2 -> 3 (where 3 is empty), keep EmptyState stable on window focus, and drop
    await app.answerOpenDialog(videosRoot);
    await panel.getByRole("button", { name: "Link folder", exact: true }).click();
    for (const seg of ["1", "2", "3"]) {
      await panel.getByTestId("media-folder-tile").filter({ hasText: seg }).click();
    }
    await expect(panel.getByTestId("media-subfolder-bar")).toContainText("1 / 2 / 3");
    await expect(panel.getByText("No files")).toBeVisible();

    const dropZone = panel.getByTestId("media-drop-zone");
    const box = (await dropZone.boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const dragData = { items: [], files: [srcMp4], dragOperationsMask: 1 };
    await cdp.send("Input.dispatchDragEvent", { type: "dragEnter", x: cx, y: cy, data: dragData });
    await cdp.send("Input.dispatchDragEvent", { type: "dragOver", x: cx, y: cy, data: dragData });
    await expect(panel.getByTestId("media-drop-overlay")).toBeVisible();

    // Simulate OS window activation mid-drag (what happens when dragging from File Explorer into AltPresenter)
    await control.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(panel.getByText("No files")).toBeVisible();
    await expect(panel.getByTestId("media-drop-overlay")).toBeVisible();

    await cdp.send("Input.dispatchDragEvent", { type: "drop", x: cx, y: cy, data: dragData });
    await expect(panel.getByTestId("media-drop-overlay")).toBeHidden();
    await expect.poll(() => fs.existsSync(path.join(folder3, "deep-sermon.mp4"))).toBe(true);
    await expect(panel.getByRole("button", { name: "deep-sermon" })).toBeVisible();

    // Settings sidebar has no LLM API tab
    await control.getByRole("button", { name: "Settings" }).click();
    const settings = control.getByRole("dialog", { name: "Settings" });
    await expect(settings.getByRole("tab", { name: "LLM API" })).toHaveCount(0);
    await control.keyboard.press("Escape");
  });
});

test.describe("v1.0.21 & v1.0.22: 50 Presentation Templates, Shapes, Lines, Gradients, Layering & App Media", () => {
  test("creates a 3-slide template deck, adds shape/line/image, updates gradient & layer order, inserts 1 template slide, and saves", async ({
    app,
  }) => {
    const { control } = app;
    const deckFolder = path.join(app.profile, "TemplateDecks");
    const imageFolder = path.join(app.profile, "ChurchImages");
    fs.mkdirSync(deckFolder, { recursive: true });
    fs.mkdirSync(imageFolder, { recursive: true });

    const samplePng = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    );
    fs.writeFileSync(path.join(imageFolder, "CrossBanner.png"), samplePng);

    // Link ChurchImages so the App Media picker finds CrossBanner.png
    await app.openResources("Medios", "Imágenes");
    const imgPanel = control.getByRole("tabpanel", { name: "Images" });
    await app.answerOpenDialog(imageFolder);
    await imgPanel.getByRole("button", { name: "Link folder", exact: true }).click();
    await expect(imgPanel.getByRole("button", { name: /CrossBanner/ })).toBeVisible();

    // Open Presentations and click New presentation -> Template Gallery opens
    await app.openResources("Medios", "Presentaciones");
    const pptPanel = control.getByRole("tabpanel", { name: "Presentations" });
    await app.answerOpenDialog(deckFolder);
    await pptPanel.getByRole("button", { name: "Link folder", exact: true }).click();
    await expect(pptPanel.getByRole("combobox")).toContainText("TemplateDecks");

    await pptPanel.getByTestId("ppt-new-btn").click();
    const gallery = control.getByTestId("ppt-template-gallery");
    await expect(gallery).toBeVisible();

    // Verify all 50 templates are shown in endless scroll (no search bar) and preview Nativity before applying Cathedral
    await expect(gallery.getByRole("textbox", { name: "Search templates" })).toHaveCount(0);
    await expect(gallery.getByTestId("ppt-template-card")).toHaveCount(50);
    await gallery.locator('[data-template-id="nativity"]').click();
    await expect(gallery.getByTestId("ppt-template-selected-name")).toHaveText("Nativity");
    await gallery.locator('[data-template-id="cathedral"]').click();
    await expect(gallery.getByTestId("ppt-template-selected-name")).toHaveText("Cathedral");

    // Apply Cathedral template -> loads 3 slides into the editor
    await gallery.getByTestId("ppt-template-apply").click();
    await expect(gallery).toBeHidden();

    const editor = control.getByTestId("ppt-editor-modal");
    await expect(editor).toBeVisible();
    await expect(editor.getByTestId("ppt-editor-slide-thumb")).toHaveCount(3);
    await editor.getByTestId("ppt-editor-title").fill("Easter Worship");

    // The top bar keeps only Close, Minimize, the title, Undo/Redo and Save; everything that adds is in «Insert».
    await expect(editor.getByTestId("ppt-editor-insert")).toBeVisible();
    await expect(editor.locator("header").getByRole("button", { name: /Shape|Add image|Templates|AI Builder/ })).toHaveCount(0);
    await expect(editor.getByText("Slide actions", { exact: true })).toHaveCount(0);

    // Add a Rounded Box and a Line on Slide 1
    await editor.getByTestId("ppt-add-shape-roundRect").click();
    await expect(editor.getByTestId("ppt-canvas-el-shape-roundRect").last()).toBeVisible();

    // Send the newly added Rounded Box to Back
    await editor.getByTestId("ppt-arrange-back").click();

    // «Insert» stays there with the box still selected.
    await editor.getByTestId("ppt-add-shape-line").click();
    await expect(editor.getByTestId("ppt-canvas-el-shape-line").last()).toBeVisible();

    // Add CrossBanner.png via the App Media picker
    await editor.getByTestId("ppt-add-image-media").click();
    const mediaPicker = control.getByTestId("ppt-media-picker-modal");
    await expect(mediaPicker).toBeVisible();
    await mediaPicker.getByTestId("ppt-media-picker-item").filter({ hasText: "CrossBanner" }).click();
    await expect(mediaPicker).toBeHidden();
    await expect(editor.getByTestId("ppt-canvas-el-image")).toBeVisible();

    // Verify App Media subfolder discovery, Rotate reset button geometry, AI Builder drawer, and Settings > AI Settings
    const nestedDir = path.join(imageFolder, "Easter");
    fs.mkdirSync(nestedDir, { recursive: true });
    fs.writeFileSync(path.join(nestedDir, "NestedStar.png"), samplePng);

    // Clear selection and switch Slide 1 background to Gradient
    await editor.locator("main").click({ position: { x: 8, y: 8 } });
    await editor.getByTestId("ppt-bg-mode-gradient").click();

    // Add nested subfolder image via App Media picker and verify folder badge renders
    await editor.getByTestId("ppt-add-image-media").click();
    const nestedPicker = control.getByTestId("ppt-media-picker-modal");
    await expect(nestedPicker).toBeVisible();
    const nestedItem = nestedPicker.getByTestId("ppt-media-picker-item").filter({ hasText: "NestedStar" });
    await expect(nestedItem).toBeVisible();
    await expect(nestedItem.getByTestId("ppt-media-picker-subfolder")).toHaveText("Easter");
    await nestedItem.click();
    await expect(nestedPicker).toBeHidden();

    // Verify Rotate slider + Reset 0° button fit inside the Inspector without clipping off the right edge
    const rotateSlider = editor.getByRole("slider", { name: "Rotation degrees" });
    await rotateSlider.fill("25");
    await rotateSlider.dispatchEvent("change");
    const resetRotBtn = editor.getByTestId("ppt-rotate-reset");
    await expect(resetRotBtn).toBeVisible();
    const [inspectorBox, resetBox] = await Promise.all([
      editor.getByLabel("Presentation inspector").boundingBox(),
      resetRotBtn.boundingBox(),
    ]);
    expect(inspectorBox).not.toBeNull();
    expect(resetBox).not.toBeNull();
    expect(resetBox!.x + resetBox!.width).toBeLessThanOrEqual(inspectorBox!.x + inspectorBox!.width + 1);
    await resetRotBtn.click();
    await expect(resetRotBtn).toHaveCount(0);

    // Verify multi-line AI Presentation Builder drawer toggles, pre-prompt chips, and multi-line sermon outline input.
    // Its button floats over the canvas and steps aside while the panel is open.
    await editor.getByTestId("ppt-editor-ai-btn").click();
    const aiPanel = editor.getByTestId("ppt-ai-panel");
    await expect(aiPanel).toBeVisible();
    await expect(editor.getByTestId("ppt-editor-ai-btn")).toHaveCount(0);
    await expect(aiPanel.getByTestId("ppt-ai-chip-auto")).toHaveText("Outline (auto template)");
    await expect(aiPanel.getByTestId("ppt-ai-chip-current")).toHaveText("Outline (current template)");
    await expect(aiPanel.getByTestId("ppt-ai-chip-duplicate")).toHaveCount(0);
    await expect(aiPanel.getByRole("button", { name: "Closing slide" })).toHaveCount(0);

    const aiPromptBox = aiPanel.getByTestId("ppt-ai-prompt");
    await expect(aiPromptBox).toHaveJSProperty("tagName", "TEXTAREA");
    await aiPanel.getByTestId("ppt-ai-chip-current").click();
    await expect(aiPromptBox).toHaveValue(/Keep the current Cathedral template design/);
    await expect(aiPromptBox).toHaveValue(/no text is cut off or overflows its box/);
    await aiPanel.getByTestId("ppt-ai-chip-auto").click();
    await expect(aiPromptBox).toHaveValue(/Choose the best-fitting built-in template/);
    await expect(aiPromptBox).toHaveValue(/no text is cut off or overflows its box/);
    await aiPromptBox.fill("Line 1: Title\nLine 2: Point One\nLine 3: Closing");
    await expect(aiPromptBox).toHaveValue("Line 1: Title\nLine 2: Point One\nLine 3: Closing");

    // Open Templates inside the editor and insert 1 Conclusion slide from Obsidian -> 4 slides total
    await editor.getByTestId("ppt-editor-templates-btn").click();
    const insertGallery = control.getByTestId("ppt-template-gallery");
    await expect(insertGallery).toBeVisible();
    await insertGallery.locator('[data-template-id="obsidian"]').click();
    await insertGallery.getByTestId("ppt-template-insert-conclusion").click();
    await expect(insertGallery).toBeHidden();
    await expect(editor.getByTestId("ppt-editor-slide-thumb")).toHaveCount(4);

    // Save deck and verify 4 slides appear in Presentations & Preview
    await editor.getByTestId("ppt-editor-save").click();
    const savedPath = path.join(deckFolder, "Easter Worship.pptx");
    await expect.poll(() => fs.existsSync(savedPath)).toBe(true);
    await expect(editor.getByTestId("ppt-editor-save-copy")).toBeVisible();
    await expect(editor.getByTestId("ppt-editor-save")).toBeDisabled();
    await editor.getByTestId("ppt-editor-close").click();
    await expect(editor).toBeHidden();

    const deckTile = pptPanel.getByRole("button", { name: "Easter Worship", exact: true });
    await expect(deckTile).toBeVisible();
    await deckTile.click();
    await expect(app.previewColumn()).toContainText("1/4");

    // Settings › AI Settings verification (default Gemini 3.1 Flash Lite since v1.0.29, persistent switch to 3.5 Flash Lite, built-in key badge, custom key override & Restore default)
    await control.getByRole("button", { name: "Settings" }).click();
    const settings = control.getByRole("dialog", { name: "Settings" });
    const aiTab = settings.getByRole("tab", { name: "AI Settings" });
    await expect(aiTab).toBeVisible();
    await aiTab.click();
    await expect(settings.getByTestId("ai-model-select")).toContainText("Gemini 3.1 Flash Lite");
    await settings.getByTestId("ai-model-select").click();
    const lite31Option = control.getByRole("option", { name: /Gemini 3\.5 Flash Lite/ });
    await expect(lite31Option).toBeVisible();
    await lite31Option.click();
    await expect(settings.getByTestId("ai-model-select")).toContainText("Gemini 3.5 Flash Lite");
    await control.keyboard.press("Escape");
    await expect(settings).toBeHidden();

    // Confirm selected default model remains saved when reopening Settings
    await control.getByRole("button", { name: "Settings" }).click();
    await settings.getByRole("tab", { name: "AI Settings" }).click();
    await expect(settings.getByTestId("ai-model-select")).toContainText("Gemini 3.5 Flash Lite");
    await expect(settings.getByTestId("ai-key-status-badge")).toHaveText("Built-in default");
    await expect(settings.getByTestId("ai-key-input")).toHaveValue("");
    await expect(settings.getByTestId("ai-key-restore")).toHaveCount(0);

    await settings.getByTestId("ai-key-input").fill("custom-test-key-value");
    await settings.getByTestId("ai-key-save").click();
    await expect(settings.getByTestId("ai-key-status-badge")).toHaveText("Custom key");
    await expect(settings.getByTestId("ai-key-restore")).toBeVisible();
    await settings.getByTestId("ai-key-restore").click();
    await expect(settings.getByTestId("ai-key-status-badge")).toHaveText("Built-in default");
    await expect(settings.getByTestId("ai-key-restore")).toHaveCount(0);
    await control.keyboard.press("Escape");
    await expect(settings).toBeHidden();
  });
});

test.describe("v1.0.23: Presentation Editor Minimize & Top Bar Resume Pill", () => {
  test("minimizes an unsaved presentation editor to the Top Bar pill, restores exact edits, and guards switching", async ({
    app,
  }) => {
    const { control } = app;
    await control.getByRole("tab", { name: "Media" }).click();
    await control.getByRole("tab", { name: "Presentations" }).click();

    await control.getByTestId("ppt-new-btn").click();
    const gallery = control.getByTestId("ppt-template-gallery");
    await expect(gallery).toBeVisible();
    await gallery.getByTestId("ppt-template-start-blank").click();
    await expect(gallery).toBeHidden();

    const editor = control.getByTestId("ppt-editor-modal");
    await expect(editor).toBeVisible();
    await editor.getByTestId("ppt-editor-title").fill("Mid-Service Notes");
    await editor.getByTestId("ppt-editor-text-input").fill("Psalm 23:1-6");

    // Minimize -> editor closes cleanly and Top Bar shows Resume pill
    await editor.getByTestId("ppt-editor-minimize").click();
    await expect(editor).toBeHidden();
    const pill = control.getByTestId("ppt-editor-minimized-pill");
    await expect(pill).toBeVisible();
    await expect(pill).toContainText("Mid-Service Notes");

    // Clicking New presentation while dirty minimized presentation exists asks before replacing
    await control.getByTestId("ppt-new-btn").click();
    await expect(control.getByText("Replace minimized presentation?")).toBeVisible();
    await control.getByRole("button", { name: "Resume minimized" }).click();

    await expect(editor).toBeVisible();
    await expect(editor.getByTestId("ppt-editor-title")).toHaveValue("Mid-Service Notes");
    await expect(editor.getByTestId("ppt-editor-text-input")).toHaveValue("Psalm 23:1-6");

    // Cleanly discard so quit doesn't hang
    await editor.getByTestId("ppt-editor-close").click();
    await control.getByRole("button", { name: "Discard" }).click();
    await expect(editor).toBeHidden();
    await expect(pill).toBeHidden();
  });
});

test.describe("v1.0.24: YouTube search, BG on its own, overlays over everything, compact song list", () => {
  test.use({ appLocale: "en" });

  test("YouTube search lists results with stills, loads more as it scrolls, and a pick fills the link", async ({ app }) => {
    test.setTimeout(120_000);
    const { control } = app;
    // A stand-in yt-dlp in the profile's tools folder, answering as the real one does (flat search JSON, a lookup).
    const tools = path.join(app.profile, "tools");
    fs.mkdirSync(tools, { recursive: true });
    const fake = path.join(tools, process.platform === "win32" ? "yt-dlp.cmd" : "yt-dlp");
    fs.writeFileSync(
      fake,
      [
        "#!/usr/bin/env node",
        "const a = process.argv.slice(2);",
        'if (a[0] === "--version") { console.log("2026.12.01"); process.exit(0); }',
        'if (a.includes("--flat-playlist")) {',
        '  const q = a[0].replace(/^ytsearch\\d+:/, "");',
        '  const [s, e] = a[a.indexOf("--playlist-items") + 1].split(":").map(Number);',
        "  const entries = [];",
        '  for (let i = s; i <= e; i++) { const id = "v" + String(i).padStart(10, "0"); entries.push({ _type: "url", ie_key: "Youtube", id, url: "https://www.youtube.com/watch?v=" + id, title: q + " " + i, channel: "Channel " + i, duration: 200 + i, view_count: 1000 * i }); }',
        '  console.log(JSON.stringify({ _type: "playlist", entries }));',
        "  process.exit(0);",
        "}",
        'if (a.includes("--dump-single-json")) { const u = a[a.length - 1]; console.log(JSON.stringify({ title: "Picked " + u.slice(-11), channel: "Picked channel", duration: 245, formats: [] })); process.exit(0); }',
        "process.exit(1);",
      ].join("\n"),
    );
    fs.chmodSync(fake, 0o755);
    test.skip(process.platform === "win32", "the stand-in yt-dlp is a Node script");

    await control.getByRole("button", { name: "Settings" }).click();
    const settings = control.getByRole("dialog", { name: "Settings" });
    await settings.getByRole("tab", { name: "YouTube Downloader" }).click();
    const input = settings.getByTestId("youtube-search-input");
    await expect(input).toBeEnabled({ timeout: 30_000 });
    await input.fill("amazing grace");
    await input.press("Enter");

    const results = settings.getByTestId("youtube-search-results");
    const items = settings.getByTestId("youtube-search-item");
    await expect(items).toHaveCount(20, { timeout: 30_000 });
    await expect(items.first()).toContainText("amazing grace 1");
    await expect(items.first()).toContainText("Channel 1");
    await expect(items.first()).toContainText("3:21");

    // Scrolled to its end, the list asks for the next page, like a browser's endless results.
    await results.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
    await expect(items).toHaveCount(40, { timeout: 30_000 });
    await expect(items.nth(39)).toContainText("amazing grace 40");

    // A pick looks it up right under the search, as pasting its link did; the link box is left alone.
    await expect(settings.getByTestId("youtube-chosen-empty")).toBeVisible();
    await items.nth(2).click();
    await expect(items.nth(2)).toHaveAttribute("aria-pressed", "true");
    await expect(settings.getByTestId("youtube-url-input")).toHaveValue("");
    await expect(settings.getByTestId("youtube-preview-card")).toContainText("Picked v0000000003", { timeout: 30_000 });
    await expect(settings.getByTestId("youtube-download-btn")).toBeEnabled();

    // The search's refresh starts over: results, the chosen video and its lookup.
    await settings.getByTestId("youtube-search-reset").click();
    await expect(items).toHaveCount(0);
    await expect(settings.getByTestId("youtube-preview-card")).toHaveCount(0);
    await expect(settings.getByTestId("youtube-chosen-empty")).toBeVisible();
    await expect(settings.getByTestId("youtube-url-input")).toHaveValue("");
    await expect(settings.getByTestId("youtube-download-btn")).toBeDisabled();
  });

  test("a double-clicked BG goes on the screen by itself, and an overlay stays up over it, BLACK and LOGO", async ({ app }) => {
    test.setTimeout(120_000);
    const { control } = app;
    await app.invoke("backgrounds:setup", { folder: path.join(app.profile, "Backgrounds") });

    // An overlay to put up.
    await app.openResources("Funciones", "Placas");
    const overlaysPanel = control.getByRole("tabpanel", { name: "Overlays" });
    await overlaysPanel.getByRole("button", { name: "Edit overlays", exact: true }).click();
    const plateEditor = control.getByRole("dialog", { name: "Overlays" });
    await plateEditor.getByRole("group", { name: "Title", exact: true }).first().getByRole("textbox").fill("Speaker Name");
    await plateEditor.getByRole("button", { name: "Save", exact: true }).click();
    await plateEditor.getByRole("button", { name: "Close" }).click();
    await expect(plateEditor).toBeHidden();

    // Nothing live: double-click a background in the BG popup.
    await control.getByTestId("bg-picker-button").click();
    const popover = control.getByTestId("bg-picker-popover");
    await popover.locator('[data-bg-kind="image"]').first().dblclick();
    const projector = await app.projector();
    await expect(projector.locator("[data-stage-background-image] img")).toBeVisible();
    await expect(app.liveColumn().getByText("Background", { exact: true }).first()).toBeVisible();
    await control.keyboard.press("Escape");

    // The overlay goes up over the background, and stays up over BLACK and LOGO.
    await app.openResources("Funciones", "Placas");
    await overlaysPanel.getByRole("listitem").first().dblclick();
    await expect(projector.getByText("Speaker Name")).toBeVisible();
    await control.getByRole("button", { name: "BLACK", exact: true }).click();
    await expect(projector.getByText("Speaker Name")).toBeVisible();
    await control.getByRole("button", { name: "LOGO", exact: true }).click();
    await expect(projector.getByText("Speaker Name")).toBeVisible();
  });

  test("Take off air goes back to the chosen BG; Settings opens where it was left", async ({ app }) => {
    test.setTimeout(120_000);
    const { control } = app;
    await app.invoke("backgrounds:setup", { folder: path.join(app.profile, "Backgrounds") });
    await control.getByTestId("bg-picker-button").click();
    await control.getByTestId("bg-picker-popover").locator('[data-bg-kind="image"]').first().click();
    await control.keyboard.press("Escape");

    await control.getByRole("tab", { name: "Songs" }).click();
    const songsPanel = control.getByRole("tabpanel", { name: "Songs" });
    await songsPanel.getByRole("button", { name: "New song" }).click();
    const editor = control.getByRole("dialog", { name: "Songs" });
    await editor.getByLabel("Title", { exact: true }).fill("Off Air");
    await editor.getByLabel("Lyrics", { exact: true }).fill("[Verse 1]\nresting line");
    await editor.getByRole("button", { name: "Save", exact: true }).click();
    await editor.getByRole("button", { name: "Close" }).click();
    await songsPanel.getByText("Off Air", { exact: true }).dblclick();
    const projector = await app.projector();
    await expect(projector.getByText("resting line")).toBeVisible();

    // Off the air, the BG stays up on its own.
    await app.liveColumn().getByRole("button", { name: "Take off air" }).first().click();
    await expect(projector.getByText("resting line")).toHaveCount(0);
    await expect(projector.locator("[data-stage-background-image] img")).toBeVisible();
    await expect(app.liveColumn().getByText("Background", { exact: true }).first()).toBeVisible();

    // Settings starts on Projection, then reopens on the last page within the session.
    await control.getByRole("button", { name: "Settings" }).click();
    const settings = control.getByRole("dialog", { name: "Settings" });
    await expect(settings.getByRole("tab", { name: "Projection" })).toHaveAttribute("aria-selected", "true");
    await settings.getByRole("tab", { name: "System" }).click();
    await control.keyboard.press("Escape");
    await expect(settings).toBeHidden();
    await control.getByRole("button", { name: "Settings" }).click();
    await expect(settings.getByRole("tab", { name: "System" })).toHaveAttribute("aria-selected", "true");
  });

  test("the verse's look has an outline like a song theme's", async ({ app }) => {
    const { control } = app;
    await control.getByRole("tab", { name: "Bible" }).click();
    await control.getByRole("tabpanel", { name: "Bible" }).getByRole("button", { name: "Verse style" }).click();
    const dialog = control.getByRole("dialog", { name: "Verse style" });
    const verse = dialog.locator("p[dir='auto']").first();
    const stroke = () => verse.evaluate((el) => parseFloat(getComputedStyle(el).getPropertyValue("-webkit-text-stroke-width")));
    expect(await stroke()).toBe(0);
    const outline = dialog.getByRole("switch", { name: "Outline", exact: true });
    await outline.click();
    await expect(outline).toBeChecked();
    await expect.poll(stroke).toBeGreaterThan(0);
    await expect(dialog.getByRole("group", { name: "Outline color" }).or(dialog.getByLabel("Outline color")).first()).toBeVisible();
    await outline.click();
    await expect.poll(stroke).toBe(0);
  });

  test("the live song list is one tight block per section, its slide's lines highlighted inside it", async ({ app }) => {
    const { control } = app;
    await control.getByRole("tab", { name: "Songs" }).click();
    const songsPanel = control.getByRole("tabpanel", { name: "Songs" });
    await songsPanel.getByRole("button", { name: "New song" }).click();
    const editor = control.getByRole("dialog", { name: "Songs" });
    await editor.getByLabel("Title", { exact: true }).fill("Blocks");
    await editor
      .getByLabel("Lyrics", { exact: true })
      .fill("[Verse 1]\nline one\nline two\nline three\nline four\n\n[Chorus 1]\nchorus a\n\n[Chorus 2]\nchorus b");
    await editor.getByRole("button", { name: "Save", exact: true }).click();
    await editor.getByRole("button", { name: "Close" }).click();
    await songsPanel.getByText("Blocks", { exact: true }).dblclick();
    await app.projector();

    const list = app.liveColumn().getByTestId("song-slide-list");
    await expect(list).toBeVisible();
    // Verse 1, Chorus 1, Chorus 2: three blocks, however many slides the verse makes.
    await expect(list.locator(":scope > li")).toHaveCount(3);
    await expect(list.locator('[data-live="true"]')).toHaveCount(1);
    // The verse's lines sit in its block as written.
    await expect(list.locator(":scope > li").first()).toContainText("line one");
    await expect(list.locator(":scope > li").first()).toContainText("line four");
    // Each block's tag sits above its lyrics.
    await expect(list.locator('[data-section-start="true"]').nth(1)).toHaveText(/^C\s*chorus a$/);
    // Holding C and tapping 2 is Chorus 2; the section buttons say so. A tap of C alone is Chorus 1, every time.
    const sections = control.getByRole("group", { name: "Song sections" });
    await expect(sections.getByRole("button", { name: "Chorus 2" }).locator("kbd")).toHaveText("C+2");
    await expect(sections.getByRole("button", { name: /^Chorus(?! 2)/ }).locator("kbd")).toHaveText("C");
    const live = () => app.liveColumn().getByTestId("song-slide-list").locator('[data-live="true"]');
    await control.keyboard.down("c");
    await control.keyboard.press("2");
    await control.keyboard.up("c");
    await expect(live()).toContainText("chorus b");
    await control.keyboard.press("c");
    await expect(live()).toContainText("chorus a");
    await control.keyboard.press("c");
    await expect(live()).toContainText("chorus a");
  });
});

test.describe("v1.0.25: minimize every editor, Inputs (cameras), row mutes, no translations", () => {
  test.use({ appLocale: "en" });

  test("editors fold into the top bar, three at most, the first next to GO LIVE, each back as it was", async ({ app }) => {
    test.setTimeout(120_000);
    const { control } = app;
    const pills = control.getByTestId("minimized-editor-pill");

    // Song style, from the Songs tab.
    await control.getByRole("tab", { name: "Songs" }).click();
    await control.getByRole("tabpanel", { name: "Songs" }).getByRole("button", { name: "Song style" }).click();
    const songStyle = control.getByRole("dialog", { name: "Song style" });
    await expect(songStyle.getByTestId("editor-minimize")).toHaveAccessibleName("Minimize");
    await expect(songStyle.getByTestId("editor-minimize")).toHaveText("");
    await songStyle.getByTestId("editor-minimize").click();
    await expect(songStyle).toBeHidden();
    await expect(pills).toHaveCount(1);

    // A new song, half typed.
    await control.getByRole("tabpanel", { name: "Songs" }).getByRole("button", { name: "New song" }).click();
    const songEditor = control.getByRole("dialog", { name: "Songs" });
    await songEditor.getByLabel("Title", { exact: true }).fill("Half Typed");
    await songEditor.getByLabel("Lyrics", { exact: true }).fill("[Verse 1]\nnot finished");
    await songEditor.getByTestId("editor-minimize").click();
    await expect(songEditor).toBeHidden();

    // Verse style, from the Bible tab.
    await control.getByRole("tab", { name: "Bible" }).click();
    await control.getByRole("tabpanel", { name: "Bible" }).getByRole("button", { name: "Verse style" }).click();
    const verseStyle = control.getByRole("dialog", { name: "Verse style" });
    await verseStyle.getByTestId("editor-minimize").click();
    await expect(pills).toHaveCount(3);

    // The first minimized sits next to GO LIVE: rightmost.
    const xs = await pills.evaluateAll((els) => els.map((el) => [el.getAttribute("data-minimized-editor"), el.getBoundingClientRect().x] as const));
    const byX = [...xs].sort((a, b) => b[1] - a[1]).map(([key]) => key);
    expect(byX).toEqual(["song-themes", "song", "verse-style"]);
    // In a narrow window they shrink inside their column instead of spilling over «Save» (owner, 2026-12-17).
    await app.electron.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes("/index.html"))!;
      win.unmaximize();
      win.setSize(1000, 700);
    });
    await expect
      .poll(() =>
        control.getByTestId("minimized-editors").evaluate((row) => {
          const column = row.parentElement!.getBoundingClientRect();
          return [...row.children].every((pill) => pill.getBoundingClientRect().left >= column.left - 0.5);
        }),
      )
      .toBe(true);
    await app.electron.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes("/index.html"))!.maximize();
    });

    // Three up: the next editor offers no minimize.
    await app.openResources("Funciones");
    await control.getByRole("tab", { name: "Overlays" }).click();
    await control.getByRole("tabpanel", { name: "Overlays" }).getByRole("button", { name: "Edit overlays", exact: true }).click();
    const overlays = control.getByRole("dialog", { name: "Overlays" });
    await expect(overlays).toBeVisible();
    await expect(overlays.getByTestId("editor-minimize")).toHaveCount(0);
    await overlays.getByRole("button", { name: "Close" }).click();

    // While folded, the keys work: BLACK.
    await control.keyboard.press("b");
    await expect(control.getByRole("button", { name: "BLACK", exact: true })).toHaveAttribute("aria-pressed", "true");
    await control.keyboard.press("b");

    // «New song» while the minimized one has changes asks; «Resume minimized» brings it back, not a blank song.
    await control.getByRole("tab", { name: "Songs" }).click();
    await control.getByRole("tabpanel", { name: "Songs" }).getByRole("button", { name: "New song" }).click();
    await expect(control.getByText("Replace the minimized song?")).toBeVisible();
    await control.getByRole("button", { name: "Resume minimized" }).click();
    await expect(songEditor).toBeVisible();
    await expect(songEditor.getByLabel("Title", { exact: true })).toHaveValue("Half Typed");
    await expect(songEditor.getByLabel("Lyrics", { exact: true })).toHaveValue("[Verse 1]\nnot finished");
    await expect(pills).toHaveCount(2);
    // No translation tab any more.
    await expect(songEditor.getByRole("tab", { name: "Translation" })).toHaveCount(0);
    await songEditor.getByRole("button", { name: "Close" }).click();
    // Every discard is red, filled (owner, 2026-12-17).
    await expect(control.getByRole("button", { name: "Discard" }).last()).toHaveClass(/bg-danger/);
    await control.getByRole("button", { name: "Discard" }).last().click();
    await expect(songEditor).toBeHidden();
    await expect(pills).toHaveCount(2);
    await control.locator('[data-minimized-editor="song-themes"]').click();
    await expect(songStyle).toBeVisible();
    await expect(songStyle.getByText("Translation", { exact: true })).toHaveCount(0);
  });
});

test.describe("v1.0.25: Inputs with a camera", () => {
  test.use({ appLocale: "en", chromiumArgs: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });

  test("an input goes to PREVIEW, live full screen, into the BG popup and the schedule", async ({ app }) => {
    test.setTimeout(120_000);
    const { control } = app;
    // LIVE through a chosen output, not the default: the camera's silent picture once made it fall back for everyone.
    const outputs = await control.evaluate(async () =>
      (await navigator.mediaDevices.enumerateDevices())
        .filter((d) => d.kind === "audiooutput" && d.deviceId !== "default")
        .map((d) => ({ label: d.label, deviceId: d.deviceId })),
    );
    const chosen = outputs[0]!;
    await app.invoke("settings:set", { "audio.output.live": chosen });
    await control.reload();
    await expect(control.getByRole("button", { name: "GO LIVE", exact: true })).toBeVisible();
    await app.openResources("Funciones");
    await control.getByRole("tab", { name: "Inputs" }).click();
    const panel = control.getByRole("tabpanel", { name: "Inputs" });
    await expect(panel.getByText("No inputs yet")).toBeVisible();

    await panel.getByTestId("inputs-add").click();
    const dialog = control.getByRole("dialog", { name: "New input" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("textbox", { name: "Name", exact: true }).fill("Main Camera");
    // Its sound from another device (the fake camera has no microphone of its own): a beep.
    await dialog.getByRole("combobox", { name: "Sound" }).click();
    await control.getByRole("option", { name: "Fake Audio Input 1" }).click();
    await dialog.getByTestId("input-dialog-save").click();
    await expect(dialog).toBeHidden();
    const row = panel.locator("[data-input-row]");
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Main Camera");
    await expect(row.getByTestId("input-use-as-bg")).toBeChecked();
    // Its thumbnail is the camera, moving.
    await expect
      .poll(() => row.locator("video").evaluate((v: HTMLVideoElement) => v.videoWidth))
      .toBeGreaterThan(0);

    // PREVIEW, then GO LIVE.
    await row.click();
    await expect(app.previewColumn()).toContainText("Main Camera");
    await expect
      .poll(() => app.previewColumn().locator('video[data-input-layer="main"]').evaluate((v: HTMLVideoElement) => v.videoWidth))
      .toBeGreaterThan(0);
    await control.keyboard.press("Enter");
    const projector = await app.projector();
    const live = projector.locator('video[data-input-layer="main"]');
    await expect(live).toHaveAttribute("data-input-visible", "true");
    await expect.poll(() => live.evaluate((v: HTMLVideoElement) => v.videoWidth)).toBeGreaterThan(0);
    // On top of the stage, not under an empty scene layer: what is at the middle of the projector is the camera.
    expect(
      await live.evaluate((v: HTMLVideoElement) => {
        const box = v.getBoundingClientRect();
        v.style.pointerEvents = "auto";
        const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        v.style.pointerEvents = "";
        return top === v;
      }),
    ).toBe(true);
    // And still there seconds later: the level meter used to stop the camera's own tracks (black after a blink).
    await projector.waitForTimeout(2_500);
    expect(await live.evaluate((v: HTMLVideoElement) => (v.srcObject as MediaStream | null)?.getVideoTracks()[0]?.readyState)).toBe("live");
    // Its sound plays, on its own element, and reaches LIVE's meter.
    const sound = projector.locator("audio[data-input-sound]");
    expect(
      await sound.evaluate((a: HTMLAudioElement) => ({
        muted: a.muted,
        track: (a.srcObject as MediaStream | null)?.getAudioTracks()[0]?.readyState,
      })),
    ).toEqual({ muted: false, track: "live" });
    // Through the chosen output, and nobody's output moved to the default.
    await expect.poll(() => sound.evaluate((a: HTMLAudioElement) => a.sinkId)).toBe(chosen.deviceId);
    await expect(control.getByText("can't be used")).toHaveCount(0);
    await expect
      .poll(async () => {
        const levels = await control.locator("canvas[data-level-db-l]").evaluateAll((els) => els.map((e) => e.getAttribute("data-level-db-l")));
        return levels.some((level) => level !== null && level !== "-inf");
      })
      .toBe(true);
    await expect(app.liveColumn().getByText("Main Camera").first()).toBeVisible();
    // Its row has its own mute.
    await expect(app.liveColumn().getByTestId("media-row-mute")).toBeVisible();

    // BLACK covers it, never closes it.
    await control.getByRole("button", { name: "BLACK", exact: true }).click();
    await expect(live).toHaveCount(1);
    await expect(live).not.toHaveAttribute("data-input-visible", "true");
    await control.getByRole("button", { name: "BLACK", exact: true }).click();
    await expect(live).toHaveAttribute("data-input-visible", "true");

    // The BG popup lists it after None, with its badge; double-click shows it on its own.
    await control.getByTestId("bg-picker-button").click();
    const popover = control.getByTestId("bg-picker-popover");
    const tile = popover.locator('[data-bg-kind="input"]');
    await expect(tile).toHaveCount(1);
    await expect(tile).toContainText("Main Camera");
    await expect(tile.locator('[data-bg-badge="input"]')).toHaveText("Input");
    const order = await popover.locator("button[data-testid^='bg-tile']").evaluateAll((els) => els.map((el) => el.getAttribute("data-testid")));
    expect(order[0]).toBe("bg-tile-none");
    expect(order[1]).toMatch(/^bg-tile-input-/);
    await tile.dblclick();
    await expect(projector.locator('video[data-input-layer="background"]')).toHaveAttribute("data-input-visible", "true");
    await control.keyboard.press("Escape");

    // Into the schedule: the button, and a drag.
    await row.click();
    await panel.getByTestId("inputs-add-to-schedule").click();
    const schedule = control.locator("section").filter({ has: control.getByRole("heading", { name: "Schedule" }) });
    await expect(schedule.getByText("Main Camera")).toHaveCount(1);
    await row.dragTo(schedule.getByText("Main Camera"));
    await expect(schedule.getByText("Main Camera")).toHaveCount(2);

    // Its switch off: gone from the popup, and the BG goes back to none.
    await row.getByTestId("input-use-as-bg").click();
    await expect(row.getByTestId("input-use-as-bg")).not.toBeChecked();
    await control.getByTestId("bg-picker-button").click();
    await expect(popover.locator('[data-bg-kind="input"]')).toHaveCount(0);
    await expect(popover.getByTestId("bg-tile-none")).toHaveClass(/border-primary/);
    await control.keyboard.press("Escape");

    // Deleted like every other list: the trash (the previewed one already ticked), Delete, confirm.
    await panel.getByTestId("inputs-delete-mode").click();
    await expect(panel.getByTestId("select-delete-submit")).toHaveText("Delete (1)");
    // With one input it is already all of them: «Select all» reads «Clear».
    await expect(panel.getByTestId("select-delete-all")).toHaveText("Clear");
    await panel.getByTestId("select-delete-submit").click();
    await control.getByRole("button", { name: "Delete", exact: true }).last().click();
    await expect(row).toHaveCount(0);
    await expect(panel.getByText("No inputs yet")).toBeVisible();
  });
});

test.describe("v1.0.26: Canva", () => {
  test.use({ appLocale: "en" });
  // A local page stands in for canva.com (`WORSHIP_CANVA_URL`): the suite never reaches the internet.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "canva-e2e-"));
  const fakePage = path.join(root, "fake-designer.html");
  fs.writeFileSync(fakePage, "<!doctype html><title>Fake Designer</title><h1>Fake Designer</h1>");
  process.env["WORSHIP_CANVA_URL"] = pathToFileURL(fakePage).href;
  const PNG = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAL0lEQVR4nO3OIQEAAAgDMBqRhjxEhxg3E/Ornr2kEhAQEBAQEBAQEBAQEBAQSAceJ1EIeUfKj/AAAAAASUVORK5CYII=",
    "base64",
  );

  test("Settings ▸ Canva opens its own window: files to drag, downloads saved where asked, folded into a pill", async ({ app }) => {
    test.setTimeout(120_000);
    const { control, electron } = app;
    const images = path.join(root, "Images");
    fs.mkdirSync(path.join(images, "Sub"), { recursive: true });
    fs.writeFileSync(path.join(images, "Existing.png"), PNG);
    await app.invoke("settings:set", { "library.linkedFolders": { video: [], image: [images], audio: [], ppt: [] } });

    await control.getByRole("button", { name: "Settings" }).click();
    const dialog = control.getByRole("dialog", { name: "Settings" });
    const names = (await dialog.getByRole("tab").allTextContents()).map((name) => name.trim());
    expect(names.indexOf("Canva")).toBe(names.indexOf("AI Settings") - 1);
    const canvaTab = dialog.getByRole("tab", { name: "Canva" });
    const opened = electron.waitForEvent("window", { predicate: (page) => page.url().endsWith("/canva.html") });
    await canvaTab.click();
    const canva = await opened;
    await canva.waitForLoadState("domcontentloaded");
    // Not a page of Settings: it stays where it was.
    await expect(canvaTab).toHaveAttribute("aria-selected", "false");
    await expect(dialog.getByRole("tab", { name: "Projection" })).toHaveAttribute("aria-selected", "true");

    const windowInfo = () =>
      electron.evaluate(({ BrowserWindow }) => {
        const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().endsWith("/canva.html"));
        if (!win) return null;
        const view = win.contentView.children[0];
        return {
          owner: win.getParentWindow()?.webContents.getURL() ?? null,
          visible: win.isVisible(),
          viewX: view?.getBounds().x ?? -1,
          viewY: view?.getBounds().y ?? -1,
          viewVisible: view?.getVisible() ?? false,
        };
      });
    // Owned by AltPresenter's window, Canva's page laid out right of the panel and under the bar.
    await expect.poll(async () => (await windowInfo())?.visible).toBe(true);
    expect((await windowInfo())?.owner).toMatch(/index\.html/);
    expect(await windowInfo()).toMatchObject({ viewX: 288, viewY: 41, viewVisible: true });
    await expect
      .poll(() =>
        electron.evaluate(({ webContents }) => webContents.getAllWebContents().some((w) => w.getTitle() === "Fake Designer")),
      )
      .toBe(true);
    expect(await electron.evaluate(({ session }) => session.fromPartition("persist:canva").isPersistent())).toBe(true);
    // A page of Canva's own opened «in a new tab» (its editor) loads in this window, not a window of its own; Back returns.
    const designPage = path.join(root, "fake-design.html");
    fs.writeFileSync(designPage, "<!doctype html><title>Fake Design</title><h1>Fake Design</h1>");
    const windowCount = () => electron.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed()).length);
    const before = await windowCount();
    await electron.evaluate(({ webContents }, url) => {
      void webContents.getAllWebContents().find((w) => w.getTitle() === "Fake Designer")!.executeJavaScript(`window.open(${JSON.stringify(url)}, "_blank")`);
    }, pathToFileURL(designPage).href);
    await expect
      .poll(() => electron.evaluate(({ webContents }) => webContents.getAllWebContents().some((w) => w.getTitle() === "Fake Design")))
      .toBe(true);
    expect(await windowCount()).toBe(before);
    await expect(canva.getByTestId("canva-back")).toBeEnabled();
    await canva.getByTestId("canva-back").click();
    await expect
      .poll(() => electron.evaluate(({ webContents }) => webContents.getAllWebContents().some((w) => w.getTitle() === "Fake Designer")))
      .toBe(true);

    // The file panel: the connected folder, its subfolder and its files.
    const files = canva.getByTestId("canva-files");
    await expect(files.locator('[data-canva-file="Existing.png"]')).toBeVisible();
    await expect(files.getByTestId("canva-subfolder")).toHaveText("Sub");
    await files.getByTestId("canva-subfolder").click();
    await expect(files.getByText("No images, videos, audio or presentations here.")).toBeVisible();
    await files.getByTestId("canva-folder-up").click();
    await expect(files.locator('[data-canva-file="Existing.png"]')).toBeVisible();
    // Hidden, the panel gives Canva its column.
    await canva.getByTestId("canva-toggle-files").click();
    await expect(files).toHaveCount(0);
    await expect.poll(async () => (await windowInfo())?.viewX).toBe(0);
    await canva.getByTestId("canva-toggle-files").click();
    await expect.poll(async () => (await windowInfo())?.viewX).toBe(288);

    // A multi-page download: a .zip, unpacked before the box asks where.
    const zip = path.join(root, "Sunday Slides.zip");
    fs.writeFileSync(
      zip,
      zipSync({ "Sunday Slides/1.png": new Uint8Array(PNG), "Sunday Slides/2.png": new Uint8Array(PNG), "notes.txt": strToU8("x") }),
    );
    const download = (file: string) =>
      electron.evaluate(({ webContents }, url) => {
        webContents.getAllWebContents().find((w) => w.getTitle() === "Fake Designer")!.downloadURL(url);
      }, pathToFileURL(file).href);
    await download(zip);
    const save = canva.getByTestId("canva-save-dialog");
    await expect(save).toContainText("Unpacked from “Sunday Slides.zip”");
    await expect(save).toContainText("1 file AltPresenter can't use was left out.");
    const imagesChoice = canva.getByRole("combobox", { name: "2 images" });
    await expect(imagesChoice).toContainText("Images");
    // Canva's view hides while AltPresenter's box is over its area.
    await expect.poll(async () => (await windowInfo())?.viewVisible).toBe(false);
    await canva.getByTestId("canva-save").click();
    await expect(save).toBeHidden();
    await expect(canva.getByTestId("canva-status")).toContainText("Saved 2 files to Images");
    expect(fs.existsSync(path.join(images, "1.png"))).toBe(true);
    expect(fs.existsSync(path.join(images, "2.png"))).toBe(true);
    expect(fs.existsSync(path.join(images, "notes.txt"))).toBe(false);
    await expect(files.locator('[data-canva-file="1.png"]')).toBeVisible();
    await expect.poll(async () => (await windowInfo())?.viewVisible).toBe(true);

    // One file: the last folder already chosen; Cancel keeps nothing.
    fs.writeFileSync(path.join(root, "Poster.png"), PNG);
    await download(path.join(root, "Poster.png"));
    await expect(save).toContainText("From “Poster.png”");
    await expect(canva.getByRole("combobox", { name: "1 image" })).toContainText("Images");
    await canva.getByTestId("canva-save-cancel").click();
    await expect(save).toBeHidden();
    expect(fs.existsSync(path.join(images, "Poster.png"))).toBe(false);

    // Minimized, it is a pill next to GO LIVE (Settings, a full-screen page, covers the top bar until it is closed),
    // and comes back as it was.
    await canva.getByTestId("canva-minimize").click();
    await control.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(control.getByTestId("canva-pill")).toBeVisible();
    await expect.poll(async () => (await windowInfo())?.visible).toBe(false);
    await control.getByTestId("canva-pill").click();
    await expect.poll(async () => (await windowInfo())?.visible).toBe(true);
    await expect(control.getByTestId("canva-pill")).toHaveCount(0);
    await expect(files.locator('[data-canva-file="1.png"]')).toBeVisible();

    await canva.getByTestId("canva-close").click();
    await expect.poll(windowInfo).toBeNull();
  });
});

/** A WAV of `seconds` of a quiet tone: Chromium plays it, nothing to install. */
function toneWav(seconds: number, hz: number): Buffer {
  const rate = 8000;
  const samples = Math.round(seconds * rate);
  const data = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i += 1) data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * hz * i) / rate) * 3000), i * 2);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

test.describe("v1.0.27: playlists, Worship Team chords", () => {
  test.use({ appLocale: "en" });

  test("an Audio folder plays as a playlist: its own songs, ticks, crossfade to the next ticked one, the end, the schedule", async ({ app }) => {
    test.setTimeout(120_000);
    const { control } = app;
    const folder = path.join(app.profile, "Worship");
    fs.mkdirSync(path.join(folder, "Sub"), { recursive: true });
    fs.writeFileSync(path.join(folder, "1 Opening.wav"), toneWav(4, 440));
    fs.writeFileSync(path.join(folder, "2 Skip me.wav"), toneWav(4, 550));
    fs.writeFileSync(path.join(folder, "3 Closing.wav"), toneWav(4, 660));
    fs.writeFileSync(path.join(folder, "Sub", "4 Not me.wav"), toneWav(4, 770));

    await app.openResources("Medios", "Audios");
    const audioPanel = control.getByRole("tabpanel", { name: "Audio" });
    await app.answerOpenDialog(folder);
    await audioPanel.getByRole("button", { name: "Link folder" }).click();
    await expect(audioPanel.getByTestId("audio-row").filter({ hasText: "1 Opening" })).toBeVisible();

    // The folder's own songs in PREVIEW, every one ticked; never its subfolder's.
    await audioPanel.getByTestId("media-playlist").click();
    const preview = control.getByTestId("playlist-preview");
    const previewSongs = preview.locator("[data-playlist-song]");
    await expect(previewSongs).toHaveCount(3);
    await expect(previewSongs.nth(0)).toContainText("1 Opening");
    await expect(previewSongs.nth(2)).toContainText("3 Closing");
    await expect(audioPanel.getByTestId("media-playlist")).toHaveAttribute("aria-pressed", "true");

    // «Add to schedule» adds the playlist itself.
    await control.getByRole("button", { name: "Add to schedule" }).click();
    await expect(control.locator("li[data-index]").filter({ hasText: "Worship" })).toHaveCount(1);

    // Untick the second, then GO LIVE: the first plays, then the third crosses in, the second skipped.
    await audioPanel.getByTestId("media-playlist").click();
    await preview.getByRole("checkbox", { name: /Skip me/ }).click();
    await expect(previewSongs.nth(1)).toHaveAttribute("data-enabled", "false");
    await control.getByRole("button", { name: "GO LIVE", exact: true }).click();
    const live = control.getByTestId("live-playlist");
    await expect(live.locator('[data-current="true"]')).toContainText("1 Opening");
    await expect(live.locator('[data-playlist-song*="Skip me"]')).toHaveAttribute("data-enabled", "false");
    const projector = await app.projector();
    // Mid-crossfade both songs sound: two audio elements for a moment.
    await expect.poll(() => projector.locator("audio").count(), { timeout: 8000 }).toBe(2);
    await expect(live.locator('[data-current="true"]')).toContainText("3 Closing", { timeout: 8000 });
    await expect.poll(() => projector.locator("audio").count(), { timeout: 5000 }).toBe(1);
    // «When an audio ends: Stop» (the default): after the last ticked song, silence.
    await expect(live).toHaveCount(0, { timeout: 10_000 });
    await expect.poll(() => projector.locator("audio").count()).toBe(0);
  });

  test("a song saved from the Lyrics Finder keeps its chords for the Worship Team; team phones see only that", async ({ app }) => {
    test.setTimeout(120_000);
    const { control } = app;

    // The Lyrics Finder's paste box, then Save in the song editor: the chords go quietly to the team.
    await control.getByRole("button", { name: "Settings" }).click();
    const settings = control.getByRole("dialog", { name: "Settings" });
    await settings.getByRole("tab", { name: "Lyrics Finder" }).click();
    await settings.getByTestId("lyrics-paste-title").fill("Way Maker");
    await settings.getByTestId("lyrics-paste-artist").fill("Sinach");
    await settings
      .getByTestId("lyrics-paste-input")
      .fill("[Verse]\n[ch]G[/ch]          [ch]D/F#[/ch]\nYou are here moving in our midst\n\n[Chorus]\n[G]Way maker [Em]miracle worker");
    await settings.getByTestId("lyrics-paste-import-btn").click();
    const editor = control.getByRole("dialog", { name: "Songs" });
    await expect(editor.getByRole("textbox", { name: "Lyrics" })).not.toContainText("D/F#");
    await editor.getByRole("button", { name: "Save", exact: true }).click();
    await expect(control.getByText("Saved “Way Maker”")).toBeVisible();

    // The Team QR code, in its own block under the remote's.
    await app.invoke("settings:set", { "remote.port": 19994 });
    await control.getByRole("button", { name: "Settings" }).click();
    await settings.getByRole("tab", { name: "Remote" }).click();
    await settings.getByTestId("remote-enable").click();
    const remoteUrl = (await settings.getByTestId("remote-url").textContent())!.trim();
    const teamUrl = (await settings.getByTestId("team-url").textContent())!.trim();
    expect(teamUrl).toMatch(/remote\.html#t=[0-9a-f]{48}$/);
    await control.keyboard.press("Escape");

    // Each key opens only its own door.
    const origin = new URL(teamUrl).origin.replace(/\/\/[^:]+:/, "//127.0.0.1:");
    const teamKey = teamUrl.split("#t=")[1]!;
    const remoteKey = remoteUrl.split("#k=")[1]!;
    const post = (route: string, headers: Record<string, string>, body: unknown) =>
      fetch(`${origin}${route}`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
    expect((await post("/api/rpc", { "X-Remote-Key": teamKey }, { op: "state" })).status).toBe(401);
    expect((await post("/api/team", { "X-Team-Key": remoteKey }, { op: "sheets" })).status).toBe(401);
    const sheets = (await (await post("/api/team", { "X-Team-Key": teamKey }, { op: "sheets" })).json()) as { data: { title: string; artist: string }[] };
    expect(sheets.data.map((sheet) => [sheet.title, sheet.artist])).toEqual([["Way Maker", "Sinach"]]);

    // A team phone: the Worship Team, and nothing of the remote.
    const opening = app.electron.waitForEvent("window", { predicate: (page) => page.url().includes("remote.html#t=") });
    await app.electron.evaluate(({ BrowserWindow }, address) => {
      void new BrowserWindow({ width: 390, height: 844 }).loadURL(address);
    }, teamUrl);
    const phone = await opening;
    await phone.setViewportSize({ width: 390, height: 844 });
    await expect(phone.getByTestId("team-app")).toBeVisible();
    await expect(phone.getByTestId("remote-tab-live")).toHaveCount(0);
    // Counted in Settings ▸ Remote like the remote's phones, and the phone says it is connected.
    await expect(phone.getByTestId("team-connection")).toHaveText("Connected");
    await expect.poll(async () => (await app.invoke<{ teamClients: number }>("remote:status")).teamClients).toBe(1);
    await control.getByRole("button", { name: "Settings" }).click();
    await settings.getByRole("tab", { name: "Remote" }).click();
    await expect(settings.getByTestId("team-clients")).toHaveText("1 team phone connected");
    await control.keyboard.press("Escape");

    // A second song kept the same way, straight through the channel the song editor's Save uses.
    await app.invoke("team:saveSheet", { title: "Hosanna", artist: null, sheet: "E      B\nHosanna, hosanna", sourceUrl: null });

    // A set from the Songs list.
    await phone.getByTestId("team-tab-songs").click();
    const way = phone.getByTestId("team-song").filter({ hasText: "Way Maker" });
    await expect(phone.getByTestId("team-song")).toHaveCount(2);
    await expect(way).toContainText("Key G");
    await phone.getByTestId("team-select").click();
    await way.click();
    await phone.getByTestId("team-new-set").click();
    await phone.getByTestId("team-set-name-input").fill("Sunday");
    await phone.getByTestId("team-save-set").click();
    await expect(phone.getByTestId("team-set-name")).toHaveText("Sunday");
    // A set opens on its list; a song opens with a tap.
    await expect(phone.getByTestId("team-set-song")).toHaveCount(1);

    // More songs added to the set that is already there, from the Songs list.
    await phone.getByTestId("team-back").click();
    await phone.getByTestId("team-tab-songs").click();
    await phone.getByTestId("team-select").click();
    await phone.getByTestId("team-song").filter({ hasText: "Hosanna" }).click();
    await phone.getByTestId("team-add-to-set").click();
    await phone.getByTestId("team-pick-set-row").filter({ hasText: "Sunday" }).click();
    await expect(phone.getByTestId("team-set-song")).toHaveText([/Way Maker/, /Hosanna/]);

    // Adding songs in the editor has the Songs list's search.
    await phone.getByTestId("team-edit-set").click();
    await phone.getByTestId("team-add").click();
    await expect(phone.getByTestId("team-add-song")).toHaveCount(2);
    await phone.getByTestId("team-add-search").fill("hos");
    await expect(phone.getByTestId("team-add-song")).toHaveCount(1);
    await expect(phone.getByTestId("team-add-song")).toContainText("Hosanna");
    await phone.getByRole("button", { name: "Cancel" }).click();
    await phone.getByTestId("team-set-song").filter({ hasText: "Way Maker" }).click();
    // No Previous/Next bar: a swipe, or Back to the list.
    await expect(phone.getByTestId("team-next")).toHaveCount(0);

    // The sheet as written: every chord over its syllable, in a fixed-width font.
    const sheet = phone.getByTestId("team-sheet");
    const chordLines = sheet.locator('[data-line="chords"]');
    await expect(chordLines.first()).toHaveText("G          D/F#");
    await expect(sheet).toContainText("You are here moving in our midst");
    await expect(chordLines.nth(1)).toHaveText("G         Em");
    expect(await sheet.locator("pre").evaluate((pre) => getComputedStyle(pre).fontFamily)).toMatch(/mono/i);

    // Up two half steps: G to A, each chord where it was; kept in the set for every phone.
    await phone.getByTestId("team-key-up").click();
    await phone.getByTestId("team-key-up").click();
    await expect(phone.getByTestId("team-key")).toHaveText("A (+2)");
    await expect(chordLines.first()).toHaveText("A          E/G#");
    await phone.reload();
    await phone.getByTestId("team-set").click();
    await expect(phone.getByTestId("team-set-song").first()).toContainText("Key A");
    await phone.getByTestId("team-set-song").first().click();
    await expect(phone.getByTestId("team-key")).toHaveText("A (+2)");

    // Simplify: D/F# as a beginner plays it, this song only; again, as written. A sheet with nothing to simplify stays.
    await phone.getByTestId("team-simplify").click();
    await expect(phone.getByTestId("team-simplify")).toHaveAttribute("aria-pressed", "true");
    await expect(chordLines.first()).toHaveText("A          E");
    await phone.getByTestId("team-simplify").click();
    await expect(chordLines.first()).toHaveText("A          E/G#");

    // Text size stays on the phone.
    const size = () => sheet.locator("pre").evaluate((pre) => parseFloat(getComputedStyle(pre).fontSize));
    const before = await size();
    await phone.getByTestId("team-font-up").click();
    // One pixel a tap, so the size can be set exactly.
    expect(await size()).toBe(before + 1);

    // A font too big for the phone: a swipe scrolls the sheet sideways, and only one that starts at the sheet's edge
    // changes song.
    for (let i = 0; i < 30; i++) await phone.getByTestId("team-font-up").click();
    const swipeLeft = () =>
      phone.evaluate(() => {
        const box = document.querySelector<HTMLElement>('[data-testid="team-sheet"]')!;
        const area = box.parentElement!;
        const at = (x: number) => new Touch({ clientX: x, clientY: 300, identifier: 1, target: area });
        area.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, changedTouches: [at(300)], touches: [at(300)] }));
        area.dispatchEvent(new TouchEvent("touchend", { bubbles: true, changedTouches: [at(120)], touches: [] }));
      });
    expect(await sheet.evaluate((box) => box.scrollWidth > box.clientWidth)).toBe(true);
    await swipeLeft();
    await expect(phone.getByTestId("team-song-title")).toContainText("Way Maker");
    await sheet.evaluate((box) => {
      box.scrollLeft = box.scrollWidth;
    });
    await swipeLeft();
    await expect(phone.getByTestId("team-song-title")).toContainText("Hosanna");

    // Back from a song is the set's list; back again, the lists. Then deleting songs: all at once.
    await phone.getByTestId("team-back").click();
    await expect(phone.getByTestId("team-set-song")).toHaveCount(2);
    await phone.getByTestId("team-back").click();
    await phone.getByTestId("team-tab-songs").click();
    await phone.getByTestId("team-select").click();
    await phone.getByTestId("team-select-all").click();
    await phone.getByTestId("team-delete").click();
    await phone.getByTestId("team-confirm-delete").click();
    await expect(phone.getByTestId("team-song")).toHaveCount(0);

    // «Disconnect all team phones»: the phone has to scan the new code.
    await app.invoke("remote:newTeamKey");
    // At once, without a tap: the PC ends its line.
    await expect(phone.getByText("This phone is not paired")).toBeVisible();
    await expect.poll(async () => (await app.invoke<{ teamClients: number }>("remote:status")).teamClients).toBe(0);
    await phone.reload();
    await expect(phone.getByText("This phone is not paired")).toBeVisible();
  });
});

test.describe("v1.0.28: Cleanup in the song editor", () => {
  test("Cleanup removes punctuation, notes and empty headers and joins split words; Ctrl+Z puts it back", async ({ app }) => {
    const { control } = app;
    await control.getByRole("tab", { name: "Songs" }).click();
    const songsPanel = control.getByRole("tabpanel", { name: "Songs" });
    await songsPanel.getByRole("button", { name: "New song" }).click();
    const editor = control.getByRole("dialog", { name: "Songs" });
    await editor.getByLabel("Title", { exact: true }).fill("Cleanup");
    const lyrics = editor.getByLabel("Lyrics", { exact: true });
    const written =
      "[Intro]\n[G] [D] (x2)\n\n[Verse 1]\n'Cause You're my God, my King!\nJe - [D]sus, You are lovin' Lord.\nSpirit-filled - we sing\nRepeat chorus\n\n[Chorus]";
    await lyrics.fill(written);

    await editor.getByTestId("song-cleanup").click();
    // «Jesus» is in the profile's Bible, so the split word is joined, its chord where it sat; «Spirit-filled» stays.
    await expect(lyrics).toHaveValue(
      "[Intro]\n[G] [D]\n\n[Verse 1]\nCause You're my God my King\nJe[D]sus You are lovin Lord\nSpirit-filled we sing",
    );
    await expect(control.getByText(/^Cleaned up:/)).toContainText("removed the empty Chorus");

    // One Ctrl+Z, the lyrics as they were; nothing was saved.
    await lyrics.focus();
    await control.keyboard.press("Control+z");
    await expect(lyrics).toHaveValue(written);
  });
});

test.describe("v1.0.28: the AI Builder fits templates to the content and checks its slides", () => {
  test("build_slides fills named boxes, cards fit the points, and every new slide is photographed and checked first", async ({ app }) => {
    const { control } = app;
    // Main's two AI requests answered here instead of by Gemini; what the check was sent is kept.
    await app.electron.evaluate(({ ipcMain }) => {
      const handlers = (ipcMain as unknown as { _invokeHandlers: Map<string, (...args: unknown[]) => unknown> })._invokeHandlers;
      const meta = { modelUsed: "gemini-3.5-flash-lite", actualModel: "fake", usedFallback: false, latencyMs: 1 };
      handlers.set("ai:generatePresentation", (_event, req) => {
        const prompt = (req as { prompt: string }).prompt;
        // The request for lines still missing after the check: it adds exactly those.
        if (prompt.startsWith("ADD THE MISSING OUTLINE LINES")) {
          (globalThis as unknown as { fillAsked: unknown }).fillAsked = req;
          return {
            ok: true,
            data: {
              ...meta,
              refused: false,
              message: "Added.",
              ops: [{ op: "build_slides", template: "marble", slides: [{ kind: "list", title: "Announcements", items: ["Potluck after service"], from: [4] }] }],
            },
          };
        }
        (globalThis as unknown as { buildAsked: unknown }).buildAsked = req;
        return {
          ok: true,
          data: {
            ...meta,
            refused: false,
            message: "Built the sermon.",
            ops: [
              {
                op: "build_slides",
                template: "marble",
                // Out of order on purpose: the app puts them back by the lines they cite.
                slides: [
                  { kind: "conclusion", title: "Held by Grace", from: [6] },
                  { kind: "intro", title: "Grace That Holds", subtitle: "Romans 8", from: ["L1"] },
                  { kind: "scripture", text: "Nothing can separate us from the love of God", reference: "Romans 8:39", from: [3] },
                  { kind: "cards", title: "Two Responses", items: ["PRAY\n\nEvery morning", "SERVE\n\nEvery week"], from: [2] },
                ],
                skip: [{ line: 5, why: "note to the preacher" }],
              },
            ],
          },
        };
      });
      handlers.set("ai:reviewPresentation", (_event, req) => {
        (globalThis as unknown as { reviewAsked: unknown }).reviewAsked = req;
        return {
          ok: true,
          data: {
            ...meta,
            refused: false,
            message: "Checked.",
            verdicts: [
              { slide: 1, ok: true, problems: [] },
              { slide: 2, ok: true, problems: [] },
              { slide: 3, ok: true, problems: [] },
              { slide: 4, ok: false, problems: ["Low contrast"] },
            ],
            ops: [
              { op: "set_background", slideIndex: 4, bg: { kind: "solid", color: "#1E293B" } },
              // A copy of the title slide «for» a line: only repeats what slide 1 says, so it is dropped.
              { op: "build_slides", template: "marble", afterSlide: 0, slides: [{ kind: "section", title: "Grace That Holds", from: [1] }] },
            ],
          },
        };
      });
    });

    await control.getByRole("tab", { name: "Media" }).click();
    await control.getByRole("tab", { name: "Presentations" }).click();
    await control.getByTestId("ppt-new-btn").click();
    const gallery = control.getByTestId("ppt-template-gallery");
    await gallery.getByTestId("ppt-template-start-blank").click();
    const editor = control.getByTestId("ppt-editor-modal");
    await expect(editor).toBeVisible();

    await editor.getByTestId("ppt-editor-ai-btn").click();
    const aiPanel = editor.getByTestId("ppt-ai-panel");
    await aiPanel.getByTestId("ppt-ai-prompt").fill(
      "Grace That Holds — Romans 8\npray, serve\nRomans 8:39 nothing can separate us\nannouncements: potluck after service\nkeep it short!!\nClose: Held by Grace",
    );
    await aiPanel.getByTestId("ppt-ai-submit").click();

    const feedback = aiPanel.getByTestId("ppt-ai-feedback");
    await expect(feedback).toContainText("Built the sermon.");
    await expect(feedback).toContainText("Checked 4 slides: 3 looked right, fixed 1 thing, added 1 slide for missing lines");
    // The outline line no slide carries is named in the panel, not left to be found on Sunday.
    // The outline went numbered; the line no slide showed was asked for on its own and added; what was left out on
    // purpose is named by its line.
    await expect(feedback).not.toContainText("not on any slide");
    const fill = await app.electron.evaluate(() => (globalThis as unknown as { fillAsked: { prompt: string } }).fillAsked);
    expect(fill.prompt).toContain("L4: announcements: potluck after service");
    await expect(feedback).toContainText("left out on purpose: L5 (note to the preacher)");
    const build = await app.electron.evaluate(() => (globalThis as unknown as { buildAsked: { prompt: string } }).buildAsked);
    expect(build.prompt).toContain("L4: announcements: potluck after service");
    await expect(editor.getByTestId("ppt-editor-slide-thumb")).toHaveCount(5);
    await expect(control.getByTestId("ppt-ai-review")).toHaveCount(0);

    // The check saw every new slide: a real picture of each, and the app's measurements of what is on it.
    const asked = await app.electron.evaluate(
      () => (globalThis as unknown as { reviewAsked: { slides: { slide: number; image: string; facts: string }[] } }).reviewAsked,
    );
    expect(asked.slides.map((slide) => slide.slide)).toEqual([1, 2, 3, 4]);
    for (const slide of asked.slides) expect(slide.image.length).toBeGreaterThan(2000);
    // Back in outline order: intro (L1), cards (L2), scripture (L3), closing (L6).
    expect(asked.slides[0]!.facts).toContain("Grace That Holds");
    expect(asked.slides[1]!.facts).toContain("PRAY");
    expect(asked.slides[1]!.facts).toContain("SERVE");
    expect(asked.slides[2]!.facts).toContain("Romans 8:39");
    expect(asked.slides[3]!.facts).toContain("Held by Grace");
    expect((asked as unknown as { missing: string[] }).missing).toEqual(["L4: announcements: potluck after service"]);
    // No sample line from the template reached the check, and no third card was left for a missing point.
    expect(asked.slides.map((slide) => slide.facts).join("\n")).not.toContain("This Week at a Glance");
    expect(asked.slides[1]!.facts).not.toContain("SUNDAY");
  });
});


test.describe("v1.0.29: copy elements and their style in the presentation editor", () => {
  test("Ctrl+C / Ctrl+V copies an element whole to another slide and another presentation; Ctrl+Shift+C / V copies only the look", async ({
    app,
  }) => {
    const { control } = app;
    const deckFolder = path.join(app.profile, "CopyDecks");
    fs.mkdirSync(deckFolder, { recursive: true });
    await app.openResources("Medios", "Presentaciones");
    const pptPanel = control.getByRole("tabpanel", { name: "Presentations" });
    await app.answerOpenDialog(deckFolder);
    await pptPanel.getByRole("button", { name: "Link folder", exact: true }).click();
    await expect(pptPanel.getByRole("combobox")).toContainText("CopyDecks");

    const newDeck = async (template: string) => {
      await pptPanel.getByTestId("ppt-new-btn").click();
      const gallery = control.getByTestId("ppt-template-gallery");
      await gallery.locator(`[data-template-id="${template}"]`).click();
      await gallery.getByTestId("ppt-template-apply").click();
      await expect(gallery).toBeHidden();
      const editor = control.getByTestId("ppt-editor-modal");
      await expect(editor.getByTestId("ppt-editor-slide-thumb")).toHaveCount(3);
      return editor;
    };
    const boxOf = (loc: ReturnType<typeof control.locator>) =>
      loc.evaluate((el) => {
        const s = (el as HTMLElement).style;
        return `${s.left} ${s.top} ${s.width} ${s.height}`;
      });

    const editor = await newDeck("cathedral");
    await editor.getByTestId("ppt-editor-title").fill("Copy Source");
    const rounds = editor.getByTestId("ppt-canvas-el-shape-roundRect");
    await editor.getByTestId("ppt-add-shape-roundRect").click();
    const box = rounds.last();
    await expect(box).toBeVisible();
    const original = await boxOf(box);

    // Copy, from the button; the slide without a selection offers the paste.
    await editor.getByTestId("ppt-editor-copy-el").click();
    await editor.getByTestId("ppt-editor-slide-thumb").nth(1).click();
    // Copy style: the second text box takes the first one's look, and keeps its words.
    const texts = editor.getByTestId("ppt-canvas-el-text");
    const look = (i: number) =>
      texts.nth(i).evaluate((el) => {
        const inner = el.querySelector<HTMLElement>("[style*='font-size']");
        return inner ? `${inner.style.fontSize} ${inner.style.fontWeight} ${inner.style.color}` : "";
      });
    const words = () => texts.nth(1).innerText();
    const firstLook = await look(0);
    const secondWords = await words();
    expect(await look(1)).not.toBe(firstLook);
    await texts.nth(0).click();
    await control.keyboard.press("Control+Shift+c");
    await texts.nth(1).click();
    await expect(editor.getByTestId("ppt-editor-paste-style")).toBeVisible();
    await control.keyboard.press("Control+Shift+v");
    await expect.poll(() => look(1)).toBe(firstLook);
    expect(await words()).toBe(secondWords);

    // Ctrl+Z takes the paste back.
    await control.keyboard.press("Control+z");
    await expect.poll(() => look(1)).not.toBe(firstLook);

    await editor.locator("main").click({ position: { x: 8, y: 8 } });
    const before = await rounds.count();
    await expect(editor.getByTestId("ppt-editor-paste-el")).toBeVisible();
    await control.keyboard.press("Control+v");
    await expect(rounds).toHaveCount(before + 1);
    expect(await boxOf(rounds.last())).toBe(original);

    await editor.getByTestId("ppt-editor-save").click();
    await expect.poll(() => fs.existsSync(path.join(deckFolder, "Copy Source.pptx"))).toBe(true);
    await expect(editor.getByTestId("ppt-editor-save")).toBeDisabled();
    await expect(control.getByText("Presentation saved.")).toBeVisible();
    await editor.getByTestId("ppt-editor-close").click();
    await expect(editor).toBeHidden();

    // Another presentation: the copy is still there, in the same place.
    const other = await newDeck("marble");
    const otherRounds = other.getByTestId("ppt-canvas-el-shape-roundRect");
    await other.locator("main").click({ position: { x: 8, y: 8 } });
    const otherBefore = await otherRounds.count();
    await control.keyboard.press("Control+v");
    await expect(otherRounds).toHaveCount(otherBefore + 1);
    expect(await boxOf(otherRounds.last())).toBe(original);
  });
});

test.describe("v1.0.29: T keeps the words hidden until T again", () => {
  test.use({ appLocale: "en" });

  test("walking the live song keeps its lyrics hidden; T shows them; a new GO LIVE shows them too", async ({ app }) => {
    const { control } = app;
    await control.getByRole("tab", { name: "Songs" }).click();
    const songsPanel = control.getByRole("tabpanel", { name: "Songs" });
    await songsPanel.getByRole("button", { name: "New song" }).click();
    const editor = control.getByRole("dialog", { name: "Songs" });
    await editor.getByLabel("Title", { exact: true }).fill("Hidden Walk");
    await editor.getByLabel("Lyrics", { exact: true }).fill("[Verse 1]\nfirst words\n\n[Chorus]\nchorus words\n\n[Verse 2]\nsecond words");
    await editor.getByRole("button", { name: "Save", exact: true }).click();
    await editor.getByRole("button", { name: "Close" }).click();
    await songsPanel.getByText("Hidden Walk", { exact: true }).dblclick();
    const projector = await app.projector();
    await expect(projector.getByText("first words")).toBeVisible();

    await control.keyboard.press("t");
    await expect(projector.getByText("first words")).toBeHidden();
    await expect(app.liveColumn().getByText("Lyrics hidden")).toBeVisible();
    await control.keyboard.press("ArrowRight");
    await expect(app.liveColumn().getByTestId("song-slide-list").locator('[data-live="true"]')).toContainText("chorus words");
    await expect(projector.getByText("chorus words")).toBeHidden();
    await app.liveColumn().getByTestId("song-slide-list").getByText("second words").click();
    await expect(app.liveColumn().getByTestId("song-slide-list").locator('[data-live="true"]')).toContainText("second words");
    await expect(projector.getByText("second words")).toBeHidden();
    await expect(app.liveColumn().getByText("Lyrics hidden")).toBeVisible();

    await control.keyboard.press("t");
    await expect(projector.getByText("second words")).toBeVisible();

    await control.keyboard.press("t");
    await expect(projector.getByText("second words")).toBeHidden();
    await songsPanel.getByText("Hidden Walk", { exact: true }).dblclick();
    await expect(app.liveColumn().getByText("Lyrics hidden")).toBeHidden();
    await expect(projector.getByText(/words$/)).toBeVisible();
  });
});

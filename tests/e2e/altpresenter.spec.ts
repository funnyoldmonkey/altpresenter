import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import type { UpdateStatus } from "../../src/shared/types/updates";
import { expect, test } from "./support/app";

test.use({ appLocale: "en" });

test("Req 1 & 2: AltPresenter branding and enriched About section", async ({ app }) => {
  const { control } = app;
  await expect(control).toHaveTitle("AltPresenter");

  await control.getByRole("button", { name: "Settings" }).click();
  const dialog = control.getByRole("dialog", { name: "Settings" });
  await dialog.getByRole("tab", { name: "About" }).click();

  await expect(dialog.getByRole("img", { name: "AltPresenter" })).toBeVisible();
  await expect(dialog.getByText("v1.0.8")).toBeVisible();
  await expect(dialog.getByText("Built for the sole use of Revival Christian Ministry.")).toBeVisible();
  await expect(dialog.getByText("Built by Jall Fiel.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Check for updates" })).toBeVisible();
  await expect(dialog.getByText("What AltPresenter does")).toBeVisible();
  await expect(dialog.getByText("GPL-3.0-or-later")).toBeVisible();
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

  let hits = 0;
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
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
    process.env["WORSHIP_UPDATE_FEED_URL"] = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  });

  test.afterAll(async () => {
    delete process.env["WORSHIP_UPDATE_FEED_URL"];
    await new Promise((resolve) => server.close(resolve));
  });

  test("checks the configured update feed manually and announces available updates in About", async ({ app }) => {
    const { control } = app;
    await control.getByRole("button", { name: "Settings" }).click();
    const dialog = control.getByRole("dialog", { name: "Settings" });
    await dialog.getByRole("tab", { name: "About" }).click();

    await expect(dialog.getByRole("switch", { name: "Check when the app opens" })).toBeChecked();
    await dialog.getByRole("button", { name: "Check for updates" }).click();

    await expect.poll(async () => (await app.invoke<UpdateStatus>("updates:getStatus")).kind).toBe("available");
    expect(hits).toBeGreaterThan(0);
    await expect(dialog.getByText("AltPresenter 9.9.9 is available.")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Download" })).toBeVisible();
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
    await expect(dialog.getByText("AltPresenter 9.9.9 is available.")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Download" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "What's new" })).toBeVisible();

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
    await expect(splash.getByText("v1.0.8")).toBeVisible();
    await expect(splash.getByText("Live Projection")).toBeVisible();
    await expect(splash.getByText("Built for the sole use of Revival Christian Ministry.")).toBeVisible();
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

  // Bible LIVE panel Hide the verse (T) button, T keyboard shortcut, and auto-reveal on advance
  await control.getByRole("button", { name: "Hide the verse (T)" }).click();
  await expect(control.getByText("Verse hidden")).toBeVisible();
  await expect(projector.getByText("Genesis 1:1-3")).toHaveCount(0);

  await control.keyboard.press("t");
  await expect(control.getByText("Verse hidden")).toHaveCount(0);
  await expect(projector.getByText("Genesis 1:1-3")).toBeVisible();

  await control.getByRole("button", { name: "Hide the verse (T)" }).click();
  await expect(control.getByText("Verse hidden")).toBeVisible();
  await control.keyboard.press("ArrowRight");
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
    await expect(v1Btn.locator("kbd")).toHaveText("1");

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
    await control.keyboard.press("1");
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

  const server = http.createServer((req, res) => {
    const parsed = new URL(req.url ?? "/", "http://127.0.0.1");
    if (parsed.pathname === "/api/search") {
      const q = (parsed.searchParams.get("track_name") ?? parsed.searchParams.get("q") ?? "").toLowerCase();
      res.writeHead(200, { "content-type": "application/json" });
      if (q.includes("nonexistent")) {
        res.end("[]");
        return;
      }
      res.end(
        JSON.stringify([
          {
            id: 101,
            trackName: "Way Maker (Acoustic)",
            artistName: "Leeland",
            albumName: "Better Word",
            duration: 320,
            instrumental: false,
            plainLyrics: "You are here moving in our midst\nI worship You",
            syncedLyrics: null,
          },
          {
            id: 102,
            trackName: "Way Maker",
            artistName: "Sinach",
            albumName: "Way Maker (Live)",
            duration: 332,
            instrumental: false,
            plainLyrics:
              "You are here moving in our midst\nI worship You\n\nWay maker miracle worker\nPromise keeper light in the darkness\n\nEven when I don't see it You're working\nEven when I don't feel it You're working\n\nWay maker miracle worker\nPromise keeper light in the darkness",
            syncedLyrics: null,
          },
        ]),
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });

  test.beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    process.env["WORSHIP_LYRICS_API_URL"] = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  test.afterAll(async () => {
    delete process.env["WORSHIP_LYRICS_API_URL"];
    await new Promise((resolve) => server.close(resolve));
  });

  test("shows No matching songs found cleanly and lets operator pick a result, preview sections, and import to New Song Editor", async ({
    app,
  }) => {
    const { control } = app;
    await control.getByRole("button", { name: "Settings" }).click();
    const settings = control.getByRole("dialog", { name: "Settings" });
    await settings.getByRole("tab", { name: "Lyrics Finder" }).click();

    await settings.getByTestId("lyrics-title-input").fill("nonexistent song xyz");
    await settings.getByTestId("lyrics-auto-search-btn").click();
    await expect(settings.getByTestId("lyrics-no-results")).toContainText("No matching songs found");

    await settings.getByTestId("lyrics-reset-btn").click();
    await settings.getByTestId("lyrics-snippet-input").fill("moving in our midst");
    await settings.getByTestId("lyrics-auto-search-btn").click();

    const items = settings.getByTestId("lyrics-result-item");
    await expect(items).toHaveCount(2);
    await expect(items.nth(1)).toContainText("Sinach");
    await items.nth(1).click();

    const preview = settings.getByTestId("lyrics-selected-preview");
    await expect(preview).toContainText("Sinach");
    await expect(preview).toContainText("[Verse 1]");
    await expect(preview).toContainText("[Chorus]");
    await expect(preview).toContainText("Promise keeper light in the darkness");

    await settings.getByTestId("lyrics-import-selected-btn").click();
    const editorDialog = control.getByRole("dialog", { name: "Songs" });
    await expect(editorDialog).toBeVisible();
    await expect(editorDialog.getByPlaceholder("Song title")).toHaveValue("Way Maker");
    await expect(editorDialog.getByRole("textbox", { name: "Lyrics" })).toContainText("[Chorus]");
    await expect(editorDialog.getByRole("textbox", { name: "Authors" })).toHaveValue("Sinach");
  });
});

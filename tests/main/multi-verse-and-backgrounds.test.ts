import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { openDatabase } from "../../src/main/db/client";
import { runMigrations } from "../../src/main/db/migrate";
import { initRepos, getMediaRepo, getSettingsRepo, getSongsRepo, getDbHandle } from "../../src/main/services/repos";
import { BibleRepo } from "../../src/main/db/repositories/bible.repo";
import { DEFAULT_SONG_THEME } from "../../src/shared/types/song";
import { DEFAULT_BIBLE_STYLE } from "../../src/shared/types/bible-style";

vi.mock("electron", () => ({
  app: {
    isPackaged: false,
    getPath: () => os.tmpdir(),
    getAppPath: () => process.cwd(),
  },
  shell: {
    openPath: vi.fn(),
  },
}));

const { runBackgroundsSetupWithDeps, classifyBackgroundExtension } = await import("../../src/main/services/backgrounds");

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("Multi-verse Bible repository passages", () => {
  test("BibleRepo.getPassage returns structured verses array alongside joined text and range reference", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ap-passage-"));
    tempDirs.push(tmp);
    const { db, sqlite } = openDatabase(path.join(tmp, "test.db"));
    runMigrations(db, path.join(process.cwd(), "drizzle"));

    const versionId = sqlite
      .prepare("INSERT INTO bible_versions (code, name, language, is_builtin, verse_count, sort_order, installed_at) VALUES (?, ?, ?, 1, 3, 0, ?)")
      .run("tst", "Test", "en", Date.now()).lastInsertRowid as number;
    const bookId = sqlite
      .prepare("INSERT INTO bible_books (version_id, position, abbrev, name, testament, chapter_count) VALUES (?, 1, 'gn', 'Genesis', 'OT', 1)")
      .run(versionId).lastInsertRowid as number;
    const insertVerse = sqlite.prepare("INSERT INTO bible_verses (version_id, book_id, chapter, verse, text) VALUES (?, ?, 1, ?, ?)");
    insertVerse.run(versionId, bookId, 1, "First verse.");
    insertVerse.run(versionId, bookId, 2, "Second verse.");
    insertVerse.run(versionId, bookId, 3, "Third verse.");

    const repo = new BibleRepo(db, sqlite);
    const passage = repo.getPassage(versionId, "gn", 1, 1, 3);
    expect(passage).toEqual({
      reference: "Genesis 1:1-3",
      text: "First verse. Second verse. Third verse.",
      verses: [
        { verse: 1, text: "First verse." },
        { verse: 2, text: "Second verse." },
        { verse: 3, text: "Third verse." },
      ],
    });
    sqlite.close();
  });
});

describe("Independent Backgrounds setup & Song Style migration", () => {
  test("classifyBackgroundExtension accepts image and video extensions only", () => {
    expect(classifyBackgroundExtension("sunset.webp")).toBe("image");
    expect(classifyBackgroundExtension("loop.mp4")).toBe("video");
    expect(classifyBackgroundExtension("song.mp3")).toBeNull();
    expect(classifyBackgroundExtension("deck.pptx")).toBeNull();
  });

  test("runBackgroundsSetupWithDeps copies backgrounds safely, migrates default theme to songs.style, and clears song_themes", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ap-bg-setup-"));
    tempDirs.push(tmp);
    const legacyDir = path.join(tmp, "legacy-bg");
    const customDir = path.join(tmp, "custom-src");
    const targetDir = path.join(tmp, "target-backgrounds");
    const shippedDir = path.join(process.cwd(), "resources/backgrounds");
    fs.mkdirSync(legacyDir, { recursive: true });
    fs.mkdirSync(customDir, { recursive: true });

    const customImg = path.join(customDir, "church-custom.png");
    const customVid = path.join(customDir, "worship-loop.mp4");
    fs.writeFileSync(customImg, "fake-png-bytes");
    fs.writeFileSync(customVid, "fake-mp4-bytes");

    const { db, sqlite } = openDatabase(path.join(tmp, "app.db"));
    runMigrations(db, path.join(process.cwd(), "drizzle"));
    initRepos(db, sqlite);

    const media = getMediaRepo();
    const songs = getSongsRepo();
    const settings = getSettingsRepo();

    const importedImg = media.upsertBatch([{ path: customImg, stat: fs.statSync(customImg) }], "image", true).assets[0]!;
    const importedVid = media.upsertBatch([{ path: customVid, stat: fs.statSync(customVid) }], "video", true).assets[0]!;

    const defaultTheme = songs.createTheme("Church Default", {
      ...DEFAULT_SONG_THEME,
      uppercase: true,
      lineHeight: 1.5,
      background: { kind: "video", assetId: importedVid.id, fit: "cover" },
    });
    const extraTheme = songs.createTheme("Secondary", {
      ...DEFAULT_SONG_THEME,
      background: { kind: "image", assetId: importedImg.id, fit: "cover" },
    });
    songs.create({
      title: "Grace",
      number: null,
      authors: null,
      copyright: null,
      ccliNumber: null,
      notes: null,
      sections: [{ key: "v1", type: "verse", number: 1, slides: [{ lines: ["Amazing grace"] }] }],
      order: ["v1"],
      themeId: extraTheme.id,
    });
    settings.setMany({
      "songs.defaultThemeId": defaultTheme.id,
      "bible.style": { ...DEFAULT_BIBLE_STYLE, background: { kind: "image", assetId: importedImg.id, fit: "cover" } },
    });

    const result = await runBackgroundsSetupWithDeps(targetDir, {
      sqlite: getDbHandle().sqlite,
      media,
      songs,
      settings,
      shippedBackgroundsDir: shippedDir,
      legacyProfileBackgroundsDir: legacyDir,
    });

    expect(result.migratedSongStyle).toBe(true);
    expect(result.totalCount).toBeGreaterThanOrEqual(12);
    // Original files MUST stay intact (copied, never moved/deleted).
    expect(fs.existsSync(customImg)).toBe(true);
    expect(fs.existsSync(customVid)).toBe(true);
    expect(fs.existsSync(path.join(targetDir, "church-custom.png"))).toBe(true);
    expect(fs.existsSync(path.join(targetDir, "worship-loop.mp4"))).toBe(true);

    // Obsolete song_themes cleared and per-song themeId set to null.
    expect(songs.listThemes()).toEqual([]);
    expect(songs.list()[0]?.themeId).toBeNull();

    // Default theme typography migrated into unified songs.style.
    expect(settings.get("backgrounds.folder")).toBe(path.resolve(targetDir));
    expect(settings.get("backgrounds.migrated")).toBe(true);
    expect(settings.get("songs.defaultThemeId")).toBeNull();
    expect(settings.get("songs.style").uppercase).toBe(true);
    expect(settings.get("songs.style").lineHeight).toBe(1.5);
    expect(settings.get("backgrounds.active").kind).toBe("video");

    sqlite.close();
  });
});

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { openDatabase } from "../../src/main/db/client";
import { runMigrations } from "../../src/main/db/migrate";
import { BibleRepo } from "../../src/main/db/repositories/bible.repo";
import { parseBibleJson } from "../../src/main/db/seed/bible-formats/json";
import { sampleBibleJsonContent } from "../../src/main/db/seed/bible-formats/sample-json";
import { seedBibleFromFile } from "../../src/main/db/seed/seed-bible";
import {
  checkForUpdates,
  downloadUpdate,
  getUpdateStatus,
  initUpdates,
  installUpdate,
  openReleaseNotes,
} from "../../src/main/updates/updater";

let tmpDir: string;

beforeAll(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "altpresenter-req-"));
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("AltPresenter requirements", () => {
  test("sample JSON Bible parses and seeds cleanly with OT/NT books and FTS search", () => {
    const content = sampleBibleJsonContent();
    const parsed = parseBibleJson(JSON.parse(content));
    expect(parsed.books).toHaveLength(3);
    expect(parsed.books.map((b) => [b.abbrev, b.testament])).toEqual([
      ["gn", "OT"],
      ["ps", "OT"],
      ["jo", "NT"],
    ]);

    const jsonFile = path.join(tmpDir, "sample-bible.json");
    fs.writeFileSync(jsonFile, content, "utf-8");

    const { db, sqlite } = openDatabase(path.join(tmpDir, "bible.db"));
    try {
      runMigrations(db, path.join(process.cwd(), "drizzle"));
      const seeded = seedBibleFromFile(db, sqlite, jsonFile, {
        code: "custom-sample",
        fallbackName: "Sample",
      });
      expect(seeded).not.toBeNull();
      expect(seeded!.verseCount).toBe(10);

      const repo = new BibleRepo(db, sqlite);
      const versions = repo.listVersions();
      expect(versions).toHaveLength(1);
      expect(versions[0]?.verseCount).toBe(10);

      const books = repo.listBooks(seeded!.versionId);
      expect(books.map((b) => b.name)).toEqual(["Genesis", "Psalms", "John"]);

      const gen1 = repo.getChapter(books[0]!.id, 1);
      expect(gen1).toHaveLength(3);
      expect(gen1[0]?.text).toContain("In the beginning God created");

      const hits = repo.search(seeded!.versionId, "light");
      expect(hits.length).toBeGreaterThan(0);
      expect(hits[0]?.bookName).toBe("Genesis");
    } finally {
      sqlite.close();
    }
  });

  test("auto-updater is permanently disabled and reports unsupported", async () => {
    initUpdates();
    checkForUpdates(true);
    downloadUpdate();
    installUpdate("now");
    await openReleaseNotes();
    expect(getUpdateStatus()).toEqual({ kind: "unsupported" });
  });

  test("branding and attribution replace all original repo/author mentions", () => {
    const root = process.cwd();
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf-8")) as {
      name: string;
      author: string;
      homepage?: string;
      repository?: unknown;
      bugs?: unknown;
      build: { productName: string; appId: string; copyright?: string; publish?: unknown };
    };
    expect(pkg.name).toBe("altpresenter");
    expect(pkg.author).toBe("Jall Fiel");
    expect(pkg.homepage).toBeUndefined();
    expect(pkg.repository).toBeUndefined();
    expect(pkg.bugs).toBeUndefined();
    expect(pkg.build.productName).toBe("AltPresenter");
    expect(pkg.build.appId).toBe("com.jallfiel.altpresenter");
    expect(pkg.build.copyright).toBe("Built by Jall Fiel");
    expect(pkg.build.publish).toBeNull();

    const files = [
      "package.json",
      "src/renderer/index.html",
      "src/renderer/projection.html",
      "src/renderer/stage.html",
      "src/renderer/rasterizer.html",
      "src/main/i18n/messages/en.ts",
      "src/main/i18n/messages/es.ts",
      "src/main/i18n/messages/it.ts",
      "src/main/i18n/messages/pt.ts",
      "src/renderer/src/lib/i18n/messages/en.ts",
      "src/renderer/src/lib/i18n/messages/es.ts",
      "src/renderer/src/lib/i18n/messages/it.ts",
      "src/renderer/src/lib/i18n/messages/pt.ts",
      "resources/engine-NOTICE.txt",
    ];
    const forbidden = /\bhimnova\b|\blumina\b|\bamorosi\b|github\.com\/nicolasamorosi/i;
    for (const rel of files) {
      const text = fs.readFileSync(path.join(root, rel), "utf-8").replace(/\bnotHimnova:/g, "");
      expect(text, `${rel} must not contain original branding or author`).not.toMatch(forbidden);
    }
  });
});

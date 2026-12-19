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
import { REPO_URL, shouldCheckOnLaunch } from "../../src/main/updates/update-status";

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

      // Cleanup's dictionary (v1.0.28): a word a Bible writes is known, any case; anything else is not.
      expect(repo.knownWords(["God", "LIGHT", "luv", "Dog\"", ""]).sort()).toEqual(["god", "light"]);
    } finally {
      sqlite.close();
    }
  });

  test("updater targets AltPresenter GitHub repository and respects auto-check flags", () => {
    expect(REPO_URL).toBe("https://github.com/funnyoldmonkey/altpresenter");
    expect(shouldCheckOnLaunch(true, ["altpresenter"])).toBe(true);
    expect(shouldCheckOnLaunch(false, ["altpresenter"])).toBe(false);
    expect(shouldCheckOnLaunch(true, ["altpresenter", "--no-update-check"])).toBe(false);
  });

  test("branding, version, publish target, and attribution belong solely to AltPresenter", () => {
    const root = process.cwd();
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf-8")) as {
      name: string;
      version: string;
      author: string;
      license: string;
      homepage?: string;
      repository?: { type: string; url: string };
      bugs?: { url: string };
      build: {
        productName: string;
        appId: string;
        copyright?: string;
        publish?: { provider: string; owner: string; repo: string } | null;
      };
    };
    expect(pkg.name).toBe("altpresenter");
    expect(pkg.version).toBe("1.0.28");
    expect(pkg.author).toBe("Jall Fiel");
    expect(pkg.license).toBe("GPL-3.0-or-later");
    expect(pkg.homepage).toBe("https://github.com/funnyoldmonkey/altpresenter#readme");
    expect(pkg.repository?.url).toBe("git+https://github.com/funnyoldmonkey/altpresenter.git");
    expect(pkg.bugs?.url).toBe("https://github.com/funnyoldmonkey/altpresenter/issues");
    expect(pkg.build.productName).toBe("AltPresenter");
    expect(pkg.build.appId).toBe("com.jallfiel.altpresenter");
    expect(pkg.build.copyright).toBe("Built by Jall Fiel");
    expect(pkg.build.publish).toEqual({
      provider: "github",
      owner: "funnyoldmonkey",
      repo: "altpresenter",
    });

    const files = [
      "package.json",
      "README.md",
      ".github/workflows/release.yml",
      "src/main/updates/updater.ts",
      "src/renderer/src/components/pages/settings/sections/about-section.tsx",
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
    const forbidden = /\bhimnova\b|\blumina\b|\bamorosi\b|cafecito|vercel\.app|github\.com\/nicolasamorosi/i;
    for (const rel of files) {
      const text = fs.readFileSync(path.join(root, rel), "utf-8").replace(/\bnotHimnova:/g, "");
      expect(text, `${rel} must not contain original branding or author`).not.toMatch(forbidden);
    }
  });
});

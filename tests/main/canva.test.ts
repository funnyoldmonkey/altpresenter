/**
 * Canva in its own window (v1.0.26): what decides a downloaded file's kind, how a Canva .zip is unpacked before the
 * save box asks, the remembered folders' setting, and the user agent canva.com sees.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { strToU8, zipSync } from "fflate";
import { afterEach, describe, expect, test } from "vitest";
import { assetKindOfFile, browserUserAgent, isCanvaLastFolders } from "../../src/shared/types/canva";
import { SETTINGS_VALIDATORS, DEFAULT_SETTINGS } from "../../src/shared/types/settings";
import { unpackCanvaZip } from "../../src/main/services/canva-zip";

const dirs: string[] = [];
function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "canva-test-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("assetKindOfFile", () => {
  test("goes by the extension, whatever its case", () => {
    expect(assetKindOfFile("Slide 1.PNG")).toBe("image");
    expect(assetKindOfFile("Intro.mp4")).toBe("video");
    expect(assetKindOfFile("Hymn.mp3")).toBe("audio");
    expect(assetKindOfFile("Deck.pptx")).toBe("ppt");
    expect(assetKindOfFile("Deck.pdf")).toBe("ppt");
    expect(assetKindOfFile(String.raw`C:\Designs\Poster.jpeg`)).toBe("image");
  });
  test("is null for what AltPresenter cannot use, or no extension at all", () => {
    expect(assetKindOfFile("Logo.svg")).toBeNull();
    expect(assetKindOfFile("notes.txt")).toBeNull();
    expect(assetKindOfFile("README")).toBeNull();
    expect(assetKindOfFile(".png")).toBeNull();
    expect(assetKindOfFile("folder.png/file")).toBeNull();
  });
});

describe("unpackCanvaZip", () => {
  test("writes the usable files flat, one name each, and counts the rest", () => {
    const dir = tempDir();
    const zip = path.join(dir, "Sunday Slides.zip");
    const png = new Uint8Array([137, 80, 78, 71]);
    fs.writeFileSync(
      zip,
      zipSync({
        "Sunday Slides/": new Uint8Array(),
        "Sunday Slides/1.png": png,
        "Other/1.png": png,
        "Sunday Slides/Intro.mp4": strToU8("video"),
        "__MACOSX/Sunday Slides/._1.png": png,
        ".DS_Store": strToU8("x"),
        "notes.txt": strToU8("x"),
        "Logo.svg": strToU8("<svg/>"),
      }),
    );
    const out = path.join(dir, "out");
    const { files, skipped } = unpackCanvaZip(zip, out);
    expect(files.map((file) => path.basename(file)).sort()).toEqual(["1 (2).png", "1.png", "Intro.mp4"]);
    expect(skipped).toBe(2);
    expect(fs.readdirSync(out).sort()).toEqual(["1 (2).png", "1.png", "Intro.mp4"]);
    expect(fs.readFileSync(path.join(out, "Intro.mp4"), "utf8")).toBe("video");
  });

  test("a zip with nothing usable writes nothing", () => {
    const dir = tempDir();
    const zip = path.join(dir, "Text.zip");
    fs.writeFileSync(zip, zipSync({ "notes.txt": strToU8("x") }));
    expect(unpackCanvaZip(zip, path.join(dir, "out"))).toEqual({ files: [], skipped: 1 });
  });
});

describe("the Canva settings", () => {
  test("the remembered folders are a map of kind (or «other») to a folder", () => {
    expect(isCanvaLastFolders({})).toBe(true);
    expect(isCanvaLastFolders({ image: "C:/Media/Images", other: "C:/Users/Jall/Downloads" })).toBe(true);
    expect(isCanvaLastFolders({ slides: "C:/x" })).toBe(false);
    expect(isCanvaLastFolders({ image: 3 })).toBe(false);
    expect(isCanvaLastFolders([])).toBe(false);
    expect(SETTINGS_VALIDATORS["canva.lastFolders"](DEFAULT_SETTINGS["canva.lastFolders"])).toBe(true);
  });
  test("the panel's folder and whether it is shown", () => {
    expect(SETTINGS_VALIDATORS["canva.panelFolder"](null)).toBe(true);
    expect(SETTINGS_VALIDATORS["canva.panelFolder"]("D:/Church/Media")).toBe(true);
    expect(SETTINGS_VALIDATORS["canva.panelFolder"](4)).toBe(false);
    expect(SETTINGS_VALIDATORS["canva.panelOpen"](DEFAULT_SETTINGS["canva.panelOpen"])).toBe(true);
    expect(DEFAULT_SETTINGS["canva.panelOpen"]).toBe(true);
  });
});

describe("browserUserAgent", () => {
  test("drops the app's and Electron's tokens and keeps Chrome's", () => {
    const electron =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) worship-app/1.0.26 Chrome/140.0.7339.41 Electron/38.1.0 Safari/537.36";
    expect(browserUserAgent(electron)).toBe(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.7339.41 Safari/537.36",
    );
  });
});

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { pruneStaleCachedBlockMap } from "../../src/main/updates/blockmap-cache";

let tmpDir: string;

function writeBlockMap(dir: string, payload: unknown, mtime?: Date): string {
  const filePath = path.join(dir, "current.blockmap");
  fs.writeFileSync(filePath, zlib.gzipSync(JSON.stringify(payload)));
  if (mtime) fs.utimesSync(filePath, mtime, mtime);
  return filePath;
}

function writeInstaller(dir: string, size: number, mtime?: Date): string {
  const filePath = path.join(dir, "installer.exe");
  fs.writeFileSync(filePath, Buffer.alloc(size));
  if (mtime) fs.utimesSync(filePath, mtime, mtime);
  return filePath;
}

describe("pruneStaleCachedBlockMap", () => {
  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "altpresenter-blockmap-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test("preserves current.blockmap when size and mtime match cached installer.exe", () => {
    const now = new Date();
    writeInstaller(tmpDir, 4096, now);
    const bmPath = writeBlockMap(tmpDir, { version: "2", files: [{ offset: 0, sizes: [2048, 2048] }] }, now);

    expect(pruneStaleCachedBlockMap(tmpDir)).toBe(false);
    expect(fs.existsSync(bmPath)).toBe(true);
  });

  test("removes current.blockmap when installer.exe is missing", () => {
    const bmPath = writeBlockMap(tmpDir, { version: "2", files: [{ offset: 0, sizes: [1024] }] });

    expect(pruneStaleCachedBlockMap(tmpDir)).toBe(true);
    expect(fs.existsSync(bmPath)).toBe(false);
  });

  test("removes current.blockmap when block sizes do not match installer.exe size", () => {
    const now = new Date();
    writeInstaller(tmpDir, 4096, now);
    const bmPath = writeBlockMap(tmpDir, { version: "2", files: [{ offset: 0, sizes: [2048, 1024] }] }, now);

    expect(pruneStaleCachedBlockMap(tmpDir)).toBe(true);
    expect(fs.existsSync(bmPath)).toBe(false);
  });

  test("removes current.blockmap when mtime is stale relative to installer.exe", () => {
    const installerTime = new Date(Date.now());
    const staleTime = new Date(installerTime.getTime() - 2 * 60 * 60 * 1000);
    writeInstaller(tmpDir, 4096, installerTime);
    const bmPath = writeBlockMap(tmpDir, { version: "2", files: [{ offset: 0, sizes: [2048, 2048] }] }, staleTime);

    expect(pruneStaleCachedBlockMap(tmpDir)).toBe(true);
    expect(fs.existsSync(bmPath)).toBe(false);
  });

  test("removes corrupt or unreadable current.blockmap", () => {
    const now = new Date();
    writeInstaller(tmpDir, 4096, now);
    const bmPath = path.join(tmpDir, "current.blockmap");
    fs.writeFileSync(bmPath, Buffer.from("not-valid-gzip"));

    expect(pruneStaleCachedBlockMap(tmpDir)).toBe(true);
    expect(fs.existsSync(bmPath)).toBe(false);
  });
});

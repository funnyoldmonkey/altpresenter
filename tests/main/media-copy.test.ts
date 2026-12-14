import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  isSameDir,
  isSameOrSubfolder,
  normalizeDirPath,
  parentFolderOf,
  relativeSubfolderLabel,
} from "../../src/shared/folder-path";
import { sanitizeUploadedFileName, uniqueCopyPath } from "../../src/shared/media-copy-utils";

let tmpDir: string;

beforeAll(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "altpresenter-media-copy-"));
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("media-copy helpers", () => {
  test("sanitizes uploaded filenames while keeping extension", () => {
    expect(sanitizeUploadedFileName("../sub/sermon:final?.pptx")).toBe("sermon final .pptx");
    expect(sanitizeUploadedFileName("   worship-bg.png  ")).toBe("worship-bg.png");
    expect(sanitizeUploadedFileName("   ")).toMatch(/^upload-\d+$/);
  });

  test("generates Option A sequential collision names without overwriting existing files", () => {
    const first = uniqueCopyPath(tmpDir, "notes.pptx");
    expect(path.basename(first)).toBe("notes.pptx");
    fs.writeFileSync(first, "one");

    const second = uniqueCopyPath(tmpDir, "notes.pptx");
    expect(path.basename(second)).toBe("notes (2).pptx");
    fs.writeFileSync(second, "two");

    const third = uniqueCopyPath(tmpDir, "notes.pptx");
    expect(path.basename(third)).toBe("notes (3).pptx");
  });

  test("folder-path helpers handle nested Windows/POSIX paths, parent traversal, and escape rejection", () => {
    expect(normalizeDirPath("C:\\Media\\Videos\\")).toBe("C:\\Media\\Videos");
    expect(normalizeDirPath("C:\\")).toBe("C:\\");
    expect(normalizeDirPath("/mnt/media/sub/")).toBe("/mnt/media/sub");

    expect(isSameOrSubfolder("C:\\Media\\Videos", "c:\\media\\videos")).toBe(true);
    expect(isSameOrSubfolder("C:\\Media\\Videos", "C:\\Media\\Videos\\Sunday\\Youth")).toBe(true);
    expect(isSameOrSubfolder("C:\\Media\\Videos", "C:\\Media\\Videos2")).toBe(false);
    expect(isSameOrSubfolder("C:\\Media\\Videos", "C:\\Media\\Videos\\..\\Other")).toBe(false);
    expect(isSameOrSubfolder("/mnt/media", "/mnt/media/a/b")).toBe(true);
    expect(isSameOrSubfolder("/mnt/media", "/mnt/media-other")).toBe(false);

    expect(isSameDir("C:\\Media\\Videos\\", "c:/media/videos")).toBe(true);
    expect(parentFolderOf("C:\\Media\\Videos\\Sunday")).toBe("C:\\Media\\Videos");
    expect(parentFolderOf("C:\\")).toBeNull();
    expect(parentFolderOf("/mnt/media/sub")).toBe("/mnt/media");
    expect(parentFolderOf("/")).toBeNull();

    expect(relativeSubfolderLabel("C:\\Media\\Videos", "c:\\media\\videos")).toBe("");
    expect(relativeSubfolderLabel("C:\\Media\\Videos", "C:\\Media\\Videos\\Sunday\\Youth")).toBe("Sunday / Youth");
  });
});

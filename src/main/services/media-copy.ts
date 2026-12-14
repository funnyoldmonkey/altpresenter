import fs from "node:fs";
import path from "node:path";
import { ASSET_EXTENSIONS, type AssetKind } from "@shared/constants";
import { IpcError } from "@shared/ipc/result";
import { isSameOrSubfolder } from "@shared/folder-path";
import { sanitizeUploadedFileName, uniqueCopyPath } from "@shared/media-copy-utils";
import { mt } from "../i18n";
import { notifyMediaChanged } from "../media/engine-assets";
import { systemMediaFolder } from "../paths";
import { broadcast } from "./broadcast";
import { importPaths } from "./library-import";
import { getSettingsRepo } from "./repos";

/** True iff `folderPath` is one of `kind`'s linked root folders or a descendant subfolder inside it. */
export function isLinkedOrSubfolder(kind: AssetKind, folderPath: string): boolean {
  const resolvedCandidate = path.resolve(folderPath);
  const linked = getSettingsRepo().get("library.linkedFolders")[kind] ?? [];
  return linked.some((root) => isSameOrSubfolder(path.resolve(root), resolvedCandidate));
}

/** Resolves the target directory for uploads or drag-and-drop copies (either a linked folder/subfolder or the default kind folder). */
export async function resolveTargetMediaFolder(kind: AssetKind, folderPath: string | null): Promise<string> {
  if (folderPath !== null) {
    if (!isLinkedOrSubfolder(kind, folderPath)) {
      throw new IpcError({ code: "INVALID_ARGUMENT", message: "Not a linked folder." });
    }
    const isDir = await fs.promises
      .stat(folderPath)
      .then((stat) => stat.isDirectory())
      .catch(() => false);
    if (!isDir) {
      throw new IpcError({ code: "FOLDER_MISSING", message: mt("library.folderMissing") });
    }
    return folderPath;
  }

  const override = getSettingsRepo().get("files.defaultFolders")[kind]?.trim();
  const dest = override || systemMediaFolder(kind);
  await fs.promises.mkdir(dest, { recursive: true });
  return dest;
}

/** Imports any supported media files among `savedPaths` into the library/folder and emits live refresh signals. */
export async function registerCopiedMediaFile(
  kind: AssetKind,
  folderPath: string | null,
  savedPaths: readonly string[],
): Promise<{ supportedCount: number; unsupportedCount: number }> {
  const allowed = new Set<string>(ASSET_EXTENSIONS[kind]);
  const supported: string[] = [];
  let unsupportedCount = 0;

  for (const filePath of savedPaths) {
    const ext = path.extname(filePath).slice(1).toLowerCase();
    if (allowed.has(ext)) supported.push(filePath);
    else unsupportedCount += 1;
  }

  if (supported.length > 0) {
    await importPaths(supported, kind, {
      inLibrary: folderPath === null,
      emitChanged: false,
    });
  }

  broadcast("library-changed", { kind });
  if (kind === "video" || kind === "audio") notifyMediaChanged();
  return { supportedCount: supported.length, unsupportedCount };
}

/**
 * Copies external files into the selected Media destination (preserving originals).
 * Files of any extension are copied; supported files of `kind` are also indexed immediately.
 */
export async function copyFilesToMediaFolder(
  kind: AssetKind,
  folderPath: string | null,
  sourcePaths: readonly string[],
): Promise<{ copied: string[]; destFolder: string; unsupportedCount: number }> {
  const destFolder = await resolveTargetMediaFolder(kind, folderPath);
  const resolvedDest = path.resolve(destFolder).toLowerCase();
  const copied: string[] = [];
  const toRegister: string[] = [];

  for (const rawPath of sourcePaths) {
    const src = rawPath.trim();
    if (!src) continue;
    const isFile = await fs.promises
      .stat(src)
      .then((stat) => stat.isFile())
      .catch(() => false);
    if (!isFile) continue;

    // Avoid duplicating a file dropped from the exact same destination folder.
    if (path.resolve(path.dirname(src)).toLowerCase() === resolvedDest) {
      toRegister.push(src);
      continue;
    }

    const outPath = uniqueCopyPath(destFolder, sanitizeUploadedFileName(path.basename(src)));
    await fs.promises.copyFile(src, outPath);
    copied.push(outPath);
    toRegister.push(outPath);
  }

  const { unsupportedCount } =
    toRegister.length > 0
      ? await registerCopiedMediaFile(kind, folderPath, toRegister)
      : { unsupportedCount: 0 };

  return { copied, destFolder, unsupportedCount };
}

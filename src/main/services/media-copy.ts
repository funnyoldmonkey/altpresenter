import fs from "node:fs";
import path from "node:path";
import { shell } from "electron";
import { ASSET_EXTENSIONS, type AssetKind } from "@shared/constants";
import { IpcError } from "@shared/ipc/result";
import { isSameDir, isSameOrSubfolder } from "@shared/folder-path";
import { sanitizeUploadedFileName, uniqueCopyPath } from "@shared/media-copy-utils";
import { mt } from "../i18n";
import { forgetEngineAsset, notifyMediaChanged } from "../media/engine-assets";
import { systemMediaFolder } from "../paths";
import { broadcast } from "./broadcast";
import { importPaths } from "./library-import";
import { removeMediaAsset } from "./removal";
import { getDbHandle, getMediaRepo, getSettingsRepo } from "./repos";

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
): Promise<{
  copied: string[];
  destFolder: string;
  unsupportedCount: number;
  skippedSameFolder: number;
  skippedDirectories: number;
}> {
  const destFolder = await resolveTargetMediaFolder(kind, folderPath);
  const resolvedDest = path.resolve(destFolder).toLowerCase();
  const copied: string[] = [];
  const toRegister: string[] = [];
  let skippedSameFolder = 0;
  let skippedDirectories = 0;

  for (const rawPath of sourcePaths) {
    const src = rawPath.trim();
    if (!src) continue;
    const stat = await fs.promises.stat(src).catch(() => null);
    if (!stat) continue;
    if (stat.isDirectory()) {
      skippedDirectories += 1;
      continue;
    }
    if (!stat.isFile()) continue;

    // Avoid duplicating a file dropped from the exact same destination folder.
    if (path.resolve(path.dirname(src)).toLowerCase() === resolvedDest) {
      skippedSameFolder += 1;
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

  return { copied, destFolder, unsupportedCount, skippedSameFolder, skippedDirectories };
}

/**
 * Deletes selected media assets and/or subfolders. Subfolders and files inside linked
 * folders are moved to the OS Recycle Bin / macOS Trash; Library-only removal leaves disk files untouched.
 */
export async function trashMediaItems(
  kind: AssetKind,
  assetIds: readonly number[],
  folderPaths: readonly string[],
  deleteFiles: boolean,
): Promise<{ deletedAssetIds: number[]; deletedFolderPaths: string[]; failedCount: number }> {
  const linkedRoots = (getSettingsRepo().get("library.linkedFolders")[kind] ?? []).map((r) => path.resolve(r));
  const deletedAssetIds: number[] = [];
  const deletedAssetSet = new Set<number>();
  const deletedFolderPaths: string[] = [];
  let failedCount = 0;

  const sqlite = getDbHandle().sqlite;
  const rowsStmt = sqlite.prepare("SELECT id, path FROM media_assets WHERE kind = ?");

  for (const rawFolder of folderPaths) {
    const resolvedFolder = path.resolve(rawFolder);
    const insideLinked = isLinkedOrSubfolder(kind, resolvedFolder);
    const isRootItself = linkedRoots.some((root) => isSameDir(root, resolvedFolder));
    if (!insideLinked || isRootItself) {
      failedCount += 1;
      continue;
    }

    try {
      if (fs.existsSync(resolvedFolder)) {
        await shell.trashItem(resolvedFolder);
      }
      deletedFolderPaths.push(rawFolder);

      const allKindRows = rowsStmt.all(kind) as { id: number; path: string }[];
      for (const row of allKindRows) {
        if (isSameOrSubfolder(resolvedFolder, path.dirname(path.resolve(row.path)))) {
          try {
            removeMediaAsset(row.id, true);
            forgetEngineAsset(row.id);
            if (!deletedAssetSet.has(row.id)) {
              deletedAssetSet.add(row.id);
              deletedAssetIds.push(row.id);
            }
          } catch {
            // Best-effort cleanup of DB rows inside trashed folder
          }
        }
      }
    } catch {
      failedCount += 1;
    }
  }

  const repo = getMediaRepo();
  for (const id of assetIds) {
    if (deletedAssetSet.has(id)) continue;
    try {
      const asset = repo.getById(id);
      if (deleteFiles && asset) {
        const resolvedPath = path.resolve(asset.path);
        if (isLinkedOrSubfolder(kind, path.dirname(resolvedPath)) && fs.existsSync(resolvedPath)) {
          await shell.trashItem(resolvedPath);
        }
      }
      if (asset) {
        removeMediaAsset(id, true);
        forgetEngineAsset(id);
      }
      deletedAssetSet.add(id);
      deletedAssetIds.push(id);
    } catch {
      failedCount += 1;
    }
  }

  if (deletedAssetIds.length > 0 || deletedFolderPaths.length > 0) {
    broadcast("library-changed", { kind });
    if (kind === "video" || kind === "audio") notifyMediaChanged();
  }

  return { deletedAssetIds, deletedFolderPaths, failedCount };
}

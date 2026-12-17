import fs from "node:fs";
import path from "node:path";
import { nativeImage, type WebContents } from "electron";
import { IpcError } from "@shared/ipc/result";
import { assetKindOfFile as kindOfFile, type CanvaFile, type CanvaFolderListing } from "@shared/types/canva";
import { mt } from "../i18n";

/**
 * The Canva window's file panel (owner, 2026-12-17): any folder, a connected one or another, listed one level at a
 * time, and a file dragged out of it into Canva as a real file drag — the same thing as dragging it from Explorer, so
 * Canva uploads it. Only files a listing handed the panel can be dragged or thumbnailed: the page names files by the
 * paths it was given, never by one it made up.
 */

const MAX_LISTED_FILES = 2000;
const byName = (a: { name: string }, b: { name: string }): number =>
  a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });

const listed = new Set<string>();

export function forgetCanvaListings(): void {
  listed.clear();
  thumbs.clear();
}

export async function listCanvaFolder(folder: string): Promise<CanvaFolderListing> {
  const resolved = path.resolve(folder);
  const entries = await fs.promises.readdir(resolved, { withFileTypes: true }).catch(() => {
    throw new IpcError({ code: "FOLDER_MISSING", message: mt("library.folderMissing") });
  });
  const folders: CanvaFolderListing["folders"] = [];
  const files: CanvaFile[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(resolved, entry.name);
    if (entry.isDirectory()) {
      folders.push({ name: entry.name, path: full });
      continue;
    }
    if (!entry.isFile() || files.length >= MAX_LISTED_FILES) continue;
    const kind = kindOfFile(entry.name);
    if (!kind) continue;
    const stat = await fs.promises.stat(full).catch(() => null);
    if (!stat) continue;
    files.push({ name: entry.name, path: full, kind, sizeBytes: stat.size });
  }
  folders.sort(byName);
  files.sort(byName);
  for (const file of files) listed.add(file.path);
  const parent = path.dirname(resolved);
  return { path: resolved, name: path.basename(resolved) || resolved, parent: parent === resolved ? null : parent, folders, files };
}

const THUMB_SIZE = { width: 240, height: 136 };
const MAX_THUMBS = 400;
const thumbs = new Map<string, string | null>();

/** A small picture of a listed file, as a data URL: the OS's own thumbnail (a video's frame too) on Windows and
 *  macOS, the image itself elsewhere; null when there is none. */
export async function canvaThumbnail(file: string): Promise<string | null> {
  if (!listed.has(file)) return null;
  const stat = await fs.promises.stat(file).catch(() => null);
  if (!stat) return null;
  const key = `${file}\n${stat.mtimeMs}\n${stat.size}`;
  const cached = thumbs.get(key);
  if (cached !== undefined) return cached;
  let url: string | null = null;
  try {
    if (process.platform === "win32" || process.platform === "darwin") {
      const image = await nativeImage.createThumbnailFromPath(file, THUMB_SIZE);
      if (!image.isEmpty()) url = image.toDataURL();
    } else if (kindOfFile(file) === "image") {
      const image = nativeImage.createFromPath(file);
      if (!image.isEmpty()) url = image.resize({ width: THUMB_SIZE.width }).toDataURL();
    }
  } catch {
    url = null;
  }
  if (thumbs.size >= MAX_THUMBS) thumbs.clear();
  thumbs.set(key, url);
  return url;
}

/** AltPresenter's navy, 32 px: what the pointer carries when the file has no picture of its own. */
const DRAG_ICON =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAL0lEQVR4nO3OIQEAAAgDMBqRhjxEhxg3E/Ornr2kEhAQEBAQEBAQEBAQEBAQSAceJ1EIeUfKj/AAAAAASUVORK5CYII=";

/** Starts an OS file drag of listed files out of `sender`: dropped on Canva, Canva uploads them. */
export function startCanvaDrag(sender: WebContents, files: readonly string[]): void {
  const paths = files.filter((file) => listed.has(file) && fs.existsSync(file));
  const first = paths[0];
  if (first === undefined) return;
  let icon = nativeImage.createFromDataURL(DRAG_ICON);
  if (kindOfFile(first) === "image") {
    try {
      const picture = nativeImage.createFromPath(first);
      if (!picture.isEmpty()) icon = picture.resize({ width: 64 });
    } catch {
      // The navy square, then.
    }
  }
  sender.startDrag(paths.length === 1 ? { file: first, icon } : { file: first, files: paths, icon });
}

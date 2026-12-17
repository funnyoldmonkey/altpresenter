import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { app, type DownloadItem } from "electron";
import type { AssetKind } from "@shared/constants";
import { IpcError } from "@shared/ipc/result";
import { isSameDir } from "@shared/folder-path";
import { sanitizeUploadedFileName, uniqueCopyPath } from "@shared/media-copy-utils";
import {
  CANVA_FILE_GROUPS,
  type CanvaDownloadReady,
  type CanvaDownloadStatus,
  type CanvaFileGroup,
  type CanvaFolderChoice,
  type CanvaSaveRequest,
  type CanvaSaveResult,
} from "@shared/types/canva";
import { unpackCanvaZip } from "./canva-zip";
import { systemMediaFolder } from "../paths";
import { getSettingsRepo } from "./repos";
import { isLinkedOrSubfolder, registerCopiedMediaFile } from "./media-copy";
import { assetKindOfFile as kindOfFile } from "@shared/types/canva";

/**
 * What Canva downloads (owner, 2026-12-17): never into Downloads to be hunted for, but into a temporary folder first,
 * a .zip unpacked there in the background (Canva gives a multi-page PNG or JPG as one), and only then the save box in
 * the Canva window, which already knows what is inside: one row per kind, each with the folders that kind may go to and
 * the last one used first. Saved, the files move into those folders and Media lists them at once; cancelled, the
 * temporary folder goes and nothing is kept.
 */

type Pending = { dir: string; name: string; unzipped: boolean; skipped: number; files: { path: string; group: CanvaFileGroup }[] };

const pending = new Map<string, Pending>();

type Sink = { status: (status: CanvaDownloadStatus) => void; ready: (ready: CanvaDownloadReady) => void };
let sink: Sink | null = null;

/** Where the Canva window hears about downloads; null while it is closed (a download finishing then is dropped). */
export function setCanvaDownloadSink(next: Sink | null): void {
  sink = next;
  if (next === null) for (const id of [...pending.keys()]) discardCanvaDownload(id);
}

function tempRoot(): string {
  return path.join(app.getPath("temp"), "altpresenter-canva");
}

/** What an earlier session left half done (a crash, a quit with the save box open). Only with nothing pending. */
export function sweepCanvaTemp(): void {
  if (pending.size > 0) return;
  fs.rmSync(tempRoot(), { recursive: true, force: true });
}

export function handleCanvaDownload(item: DownloadItem): void {
  const id = randomUUID();
  const dir = path.join(tempRoot(), id);
  fs.mkdirSync(dir, { recursive: true });
  const name = sanitizeUploadedFileName(item.getFilename() || "Canva download");
  item.setSavePath(path.join(dir, name));
  sink?.status({ id, name, state: "downloading" });
  item.once("done", (_event, state) => {
    if (state === "completed") {
      void finishDownload(id, dir, name).catch((error: unknown) => {
        console.warn("[canva] download failed", error);
        fs.rmSync(dir, { recursive: true, force: true });
        pending.delete(id);
        sink?.status({ id, name, state: "failed" });
      });
      return;
    }
    fs.rmSync(dir, { recursive: true, force: true });
    if (state === "interrupted") sink?.status({ id, name, state: "failed" });
  });
}

async function finishDownload(id: string, dir: string, name: string): Promise<void> {
  const downloaded = path.join(dir, name);
  let files: Pending["files"] = [];
  let unzipped = false;
  let skipped = 0;
  if (path.extname(name).toLowerCase() === ".zip") {
    sink?.status({ id, name, state: "unpacking" });
    // Yields first, so the bar says «unpacking» before the copy holds main.
    await new Promise((resolve) => setImmediate(resolve));
    const unpacked = unpackCanvaZip(downloaded, path.join(dir, "unzipped"));
    if (unpacked.files.length > 0) {
      fs.rmSync(downloaded, { force: true });
      unzipped = true;
      skipped = unpacked.skipped;
      files = unpacked.files.map((file) => ({ path: file, group: kindOfFile(file) ?? "other" }));
    }
  }
  // Not a zip, or a zip with nothing AltPresenter uses: the file as Canva gave it.
  if (files.length === 0) files = [{ path: downloaded, group: kindOfFile(name) ?? "other" }];
  pending.set(id, { dir, name, unzipped, skipped, files });
  if (!sink) return discardCanvaDownload(id);
  sink.ready({
    id,
    name,
    unzipped,
    skipped,
    groups: CANVA_FILE_GROUPS.flatMap((group) => {
      const count = files.filter((file) => file.group === group).length;
      return count > 0 ? [{ group, count, folders: canvaFolderChoices(group) }] : [];
    }),
  });
}

function isDirectory(folder: string): boolean {
  try {
    return fs.statSync(folder).isDirectory();
  } catch {
    return false;
  }
}

/** Where a kind's files are put when no folder of its own is linked: Media's own default for that kind. */
function defaultFolder(group: CanvaFileGroup): string {
  if (group === "other") return app.getPath("downloads");
  return getSettingsRepo().get("files.defaultFolders")[group]?.trim() || systemMediaFolder(group);
}

/** The folders a kind may be saved to: the last one used, the connected ones, and Media's default when none is. */
export function canvaFolderChoices(group: CanvaFileGroup): CanvaFolderChoice[] {
  const settings = getSettingsRepo();
  const linked = group === "other" ? [] : settings.get("library.linkedFolders")[group];
  const last = settings.get("canva.lastFolders")[group];
  const candidates = [...(last ? [last] : []), ...linked, ...(linked.length === 0 ? [defaultFolder(group)] : [])];
  const choices: CanvaFolderChoice[] = [];
  for (const candidate of candidates) {
    if (!isDirectory(candidate) || choices.some((choice) => isSameDir(choice.path, candidate))) continue;
    choices.push({
      path: candidate,
      label: path.basename(candidate) || candidate,
      linked: group !== "other" && isLinkedOrSubfolder(group, candidate),
    });
  }
  return choices;
}

function moveInto(file: string, folder: string): string {
  const dest = uniqueCopyPath(folder, path.basename(file));
  try {
    fs.renameSync(file, dest);
  } catch {
    // Another drive than the temporary folder's.
    fs.copyFileSync(file, dest, fs.constants.COPYFILE_EXCL);
    fs.rmSync(file, { force: true });
  }
  return dest;
}

export async function saveCanvaDownload({ id, choices }: CanvaSaveRequest): Promise<CanvaSaveResult> {
  const download = pending.get(id);
  if (!download) throw new IpcError({ code: "NOT_FOUND", message: "That download is gone." });
  const groups = [...new Set(download.files.map((file) => file.group))];
  const folderOf = new Map<CanvaFileGroup, string>();
  for (const group of groups) {
    const folder = choices.find((choice) => choice.group === group)?.folder;
    if (!folder) throw new IpcError({ code: "INVALID_ARGUMENT", message: `No folder for ${group}.` });
    if (!isDirectory(folder)) throw new IpcError({ code: "FOLDER_MISSING", message: "That folder can't be found." });
    folderOf.set(group, path.resolve(folder));
  }
  pending.delete(id);
  let saved = 0;
  const lastFolders = { ...getSettingsRepo().get("canva.lastFolders") };
  try {
    for (const group of groups) {
      const folder = folderOf.get(group)!;
      const moved = download.files.filter((file) => file.group === group).map((file) => moveInto(file.path, folder));
      saved += moved.length;
      lastFolders[group] = folder;
      if (group === "other") continue;
      const kind: AssetKind = group;
      // A connected folder (or one inside it) is browsed live; Media's default folder is the library's.
      if (isLinkedOrSubfolder(kind, folder)) await registerCopiedMediaFile(kind, folder, moved);
      else if (isSameDir(folder, defaultFolder(kind))) await registerCopiedMediaFile(kind, null, moved);
    }
  } finally {
    getSettingsRepo().setMany({ "canva.lastFolders": lastFolders });
    fs.rmSync(download.dir, { recursive: true, force: true });
  }
  return { saved, folders: [...new Set(folderOf.values())] };
}

export function discardCanvaDownload(id: string): void {
  const download = pending.get(id);
  pending.delete(id);
  if (download) fs.rmSync(download.dir, { recursive: true, force: true });
}

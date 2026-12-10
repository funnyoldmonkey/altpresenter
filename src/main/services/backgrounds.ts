import fs from "node:fs";
import path from "node:path";
import { app, shell } from "electron";
import { ASSET_EXTENSIONS } from "@shared/constants";
import {
  normalizeActiveBackground,
  type BackgroundItem,
  type BackgroundKind,
  type BackgroundsSetupResult,
} from "@shared/types/backgrounds";
import { normalizeSongTheme } from "@shared/song-validators";
import { DEFAULT_SONG_THEME } from "@shared/types/song";
import type Database from "better-sqlite3";
import { everyMainMessages, mainMessages } from "../i18n";
import { importPaths } from "./library-import";
import { backgroundsDir, profileBackgroundsDir } from "../paths";
import { getDbHandle, getMediaRepo, getSettingsRepo, getSongsRepo } from "./repos";
import { notifyMediaChanged } from "../media/engine-assets";
import type { MediaRepo } from "../db/repositories/media.repo";
import type { SettingsRepo } from "../db/repositories/settings.repo";
import type { SongsRepo } from "../db/repositories/songs.repo";

const IMAGE_EXTENSIONS: ReadonlySet<string> = new Set(ASSET_EXTENSIONS.image);
const VIDEO_EXTENSIONS: ReadonlySet<string> = new Set(ASSET_EXTENSIONS.video);

const STARTER_IDS = ["night", "sunrise", "ocean", "dusk", "forest", "ember", "graphite", "sky"] as const;
const STARTER_STILL_EXT = "webp";
const STARTER_LOOP_IDS = ["night", "sunrise", "ocean", "dusk"] as const;
const STARTER_LOOP_EXT = "mp4";

export function classifyBackgroundExtension(filename: string): BackgroundKind | null {
  const ext = path.extname(filename).slice(1).toLowerCase();
  if (IMAGE_EXTENSIONS.has(ext)) return "image";
  if (VIDEO_EXTENSIONS.has(ext)) return "video";
  return null;
}

export function defaultBackgroundsFolder(): string {
  try {
    return path.join(app.getPath("pictures"), "AltPresenter Backgrounds");
  } catch {
    return path.join(profileBackgroundsDir);
  }
}

export async function listBackgroundsInFolder(folder: string | null): Promise<BackgroundItem[]> {
  if (!folder) return [];
  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(folder, { withFileTypes: true });
  } catch {
    return [];
  }
  const imagePaths: string[] = [];
  const videoPaths: string[] = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (entry.name.startsWith("._") || entry.name.startsWith(".")) continue;
    const kind = classifyBackgroundExtension(entry.name);
    if (kind === "image") imagePaths.push(path.join(folder, entry.name));
    else if (kind === "video") videoPaths.push(path.join(folder, entry.name));
  }
  const [images, videos] = await Promise.all([
    imagePaths.length > 0 ? importPaths(imagePaths, "image", { inLibrary: false, emitChanged: false }) : Promise.resolve([]),
    videoPaths.length > 0 ? importPaths(videoPaths, "video", { inLibrary: false, emitChanged: false }) : Promise.resolve([]),
  ]);
  const items: BackgroundItem[] = [
    ...images.map((asset) => ({
      assetId: asset.id,
      name: asset.name,
      path: asset.path,
      kind: "image" as const,
      mtimeMs: asset.mtimeMs ?? 0,
      sizeBytes: asset.sizeBytes ?? 0,
    })),
    ...videos.map((asset) => ({
      assetId: asset.id,
      name: asset.name,
      path: asset.path,
      kind: "video" as const,
      mtimeMs: asset.mtimeMs ?? 0,
      sizeBytes: asset.sizeBytes ?? 0,
    })),
  ];
  items.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }) || a.kind.localeCompare(b.kind));
  return items;
}

function sameSize(fileA: string, fileB: string): boolean {
  try {
    return fs.statSync(fileA).size === fs.statSync(fileB).size;
  } catch {
    return false;
  }
}

function copyFileIntoFolder(srcPath: string, folder: string, desiredFilename: string): { destPath: string; copied: boolean } | null {
  try {
    if (!fs.existsSync(srcPath) || !fs.statSync(srcPath).isFile()) return null;
  } catch {
    return null;
  }
  const ext = path.extname(desiredFilename);
  const stem = path.basename(desiredFilename, ext);
  let candidate = path.join(folder, desiredFilename);
  let suffix = 2;
  while (fs.existsSync(candidate)) {
    if (sameSize(srcPath, candidate)) {
      return { destPath: candidate, copied: false };
    }
    candidate = path.join(folder, `${stem}-${suffix}${ext}`);
    suffix += 1;
  }
  fs.copyFileSync(srcPath, candidate);
  return { destPath: candidate, copied: true };
}

function allLocalizedStarterBasenames(id: (typeof STARTER_IDS)[number], ext: string): Set<string> {
  const names = new Set<string>([`${id}.${ext}`.toLowerCase()]);
  for (const messages of everyMainMessages()) {
    const localized = messages.look.backgrounds[id];
    if (localized) names.add(`${localized}.${ext}`.toLowerCase());
  }
  return names;
}

export type BackgroundsMigrationDeps = {
  sqlite: Database.Database;
  media: MediaRepo;
  songs: SongsRepo;
  settings: SettingsRepo;
  shippedBackgroundsDir: string;
  legacyProfileBackgroundsDir: string;
  registerAssets?: (folder: string) => Promise<BackgroundItem[]>;
};

function scanFolderSyncForAssets(folder: string, media: MediaRepo): BackgroundItem[] {
  const entries = fs.readdirSync(folder, { withFileTypes: true });
  const imageFiles: { path: string; stat: fs.Stats }[] = [];
  const videoFiles: { path: string; stat: fs.Stats }[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || entry.name.startsWith("._") || entry.name.startsWith(".")) continue;
    const kind = classifyBackgroundExtension(entry.name);
    if (!kind) continue;
    const full = path.join(folder, entry.name);
    const stat = fs.statSync(full);
    if (kind === "image") imageFiles.push({ path: full, stat });
    else videoFiles.push({ path: full, stat });
  }
  const images = imageFiles.length > 0 ? media.upsertBatch(imageFiles, "image", false).assets : [];
  const videos = videoFiles.length > 0 ? media.upsertBatch(videoFiles, "video", false).assets : [];
  return [
    ...images.map((asset) => ({
      assetId: asset.id,
      name: asset.name,
      path: asset.path,
      kind: "image" as const,
      mtimeMs: asset.mtimeMs ?? 0,
      sizeBytes: asset.sizeBytes ?? 0,
    })),
    ...videos.map((asset) => ({
      assetId: asset.id,
      name: asset.name,
      path: asset.path,
      kind: "video" as const,
      mtimeMs: asset.mtimeMs ?? 0,
      sizeBytes: asset.sizeBytes ?? 0,
    })),
  ];
}

export async function runBackgroundsSetupWithDeps(
  targetFolder: string,
  deps: BackgroundsMigrationDeps,
): Promise<BackgroundsSetupResult> {
  const folder = path.resolve(targetFolder);
  fs.mkdirSync(folder, { recursive: true });

  const normalizedSourceSet = new Set<string>();
  const oldAssetToDest = new Map<number, string>();
  let copiedCount = 0;

  const ensureCopied = (srcPath: string, filename = path.basename(srcPath)): string | null => {
    const resolved = path.resolve(srcPath);
    const key = process.platform === "win32" ? resolved.toLowerCase() : resolved;
    if (normalizedSourceSet.has(key)) {
      const existing = path.join(folder, filename);
      return fs.existsSync(existing) ? existing : null;
    }
    const res = copyFileIntoFolder(resolved, folder, filename);
    if (!res) return null;
    normalizedSourceSet.add(key);
    if (res.copied) copiedCount += 1;
    return res.destPath;
  };

  // 1. Copy any existing profile backgrounds directory files (NEVER move/delete originals).
  if (fs.existsSync(deps.legacyProfileBackgroundsDir)) {
    try {
      for (const entry of fs.readdirSync(deps.legacyProfileBackgroundsDir, { withFileTypes: true })) {
        if (!entry.isFile()) continue;
        if (!classifyBackgroundExtension(entry.name)) continue;
        ensureCopied(path.join(deps.legacyProfileBackgroundsDir, entry.name), entry.name);
      }
    } catch (error) {
      console.warn("[backgrounds] failed reading legacy backgrounds dir", error);
    }
  }

  // 2. Copy custom assets currently referenced by Bible Style and legacy Song Themes.
  const copyReferencedAsset = (assetId: number | undefined) => {
    if (!assetId || assetId <= 0) return;
    const src = deps.media.getPathById(deps.media.survivingId(assetId));
    if (!src || !classifyBackgroundExtension(src)) return;
    const dest = ensureCopied(src, path.basename(src));
    if (dest) oldAssetToDest.set(assetId, dest);
  };

  const bibleStyle = deps.settings.get("bible.style");
  if (bibleStyle.background.kind === "image") {
    copyReferencedAsset(bibleStyle.background.assetId);
  }

  const themes = deps.songs.listThemes();
  for (const theme of themes) {
    if (theme.style.background.kind === "image" || theme.style.background.kind === "video") {
      copyReferencedAsset(theme.style.background.assetId);
    }
  }

  // 3. Copy any shipped starter backgrounds that aren't already in `folder` under a localized name.
  if (fs.existsSync(deps.shippedBackgroundsDir)) {
    const presentNames = new Set(
      fs
        .readdirSync(folder, { withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => e.name.toLowerCase()),
    );
    const localizedNames = mainMessages().look.backgrounds;
    const starterPairs: { id: (typeof STARTER_IDS)[number]; ext: string }[] = [
      ...STARTER_IDS.map((id) => ({ id, ext: STARTER_STILL_EXT })),
      ...STARTER_LOOP_IDS.map((id) => ({ id, ext: STARTER_LOOP_EXT })),
    ];
    for (const { id, ext } of starterPairs) {
      const variants = allLocalizedStarterBasenames(id, ext);
      const alreadyPresent = [...variants].some((name) => presentNames.has(name));
      if (alreadyPresent) continue;
      const src = path.join(deps.shippedBackgroundsDir, `${id}.${ext}`);
      const friendly = `${localizedNames[id]}.${ext}`;
      const dest = ensureCopied(src, friendly);
      if (dest) presentNames.add(path.basename(dest).toLowerCase());
    }
  }

  // 4. Register every image & video inside `folder` in `media_assets` (`inLibrary: false`).
  const items = deps.registerAssets
    ? await deps.registerAssets(folder)
    : scanFolderSyncForAssets(folder, deps.media);

  const byPathKey = new Map<string, BackgroundItem>();
  for (const item of items) {
    const key = process.platform === "win32" ? path.resolve(item.path).toLowerCase() : path.resolve(item.path);
    byPathKey.set(key, item);
  }

  const mappedItemForAssetId = (assetId: number | undefined): BackgroundItem | undefined => {
    if (!assetId || assetId <= 0) return undefined;
    const dest = oldAssetToDest.get(assetId);
    if (!dest) return undefined;
    const key = process.platform === "win32" ? path.resolve(dest).toLowerCase() : path.resolve(dest);
    return byPathKey.get(key);
  };

  // 5. Migrate legacy Song Themes -> single `songs.style` and resolve initial active BG.
  const alreadyMigrated = deps.settings.get("backgrounds.migrated");
  const defaultThemeId = deps.settings.get("songs.defaultThemeId");
  const sourceTheme = themes.find((theme) => theme.id === defaultThemeId) ?? themes[0] ?? null;

  let activeBackground = normalizeActiveBackground(deps.settings.get("backgrounds.active"));
  let migratedSongStyle = false;

  if (!alreadyMigrated) {
    const nextSongStyle = sourceTheme
      ? normalizeSongTheme({ ...sourceTheme.style, background: DEFAULT_SONG_THEME.background })
      : deps.settings.get("songs.style");

    if (activeBackground.kind === "none") {
      const fromTheme =
        sourceTheme && (sourceTheme.style.background.kind === "image" || sourceTheme.style.background.kind === "video")
          ? mappedItemForAssetId(sourceTheme.style.background.assetId)
          : undefined;
      const fromBible =
        bibleStyle.background.kind === "image" ? mappedItemForAssetId(bibleStyle.background.assetId) : undefined;
      const nightNames = allLocalizedStarterBasenames("night", STARTER_STILL_EXT);
      const starterNight = items.find((item) => nightNames.has(path.basename(item.path).toLowerCase()));
      const picked = fromTheme ?? fromBible ?? starterNight ?? items[0];
      if (picked) {
        activeBackground = { kind: picked.kind, assetId: picked.assetId };
      }
    }

    deps.songs.clearAllThemes();
    deps.settings.setMany({
      "backgrounds.folder": folder,
      "backgrounds.migrated": true,
      "backgrounds.active": activeBackground,
      "songs.style": nextSongStyle,
      "songs.defaultThemeId": null,
      "songs.seeded": true,
    });
    migratedSongStyle = true;
  } else {
    deps.settings.setMany({ "backgrounds.folder": folder });
  }

  return {
    folder,
    copiedCount,
    totalCount: items.length,
    activeBackground,
    migratedSongStyle,
  };
}

export async function setupBackgroundsFolder(folder: string): Promise<BackgroundsSetupResult> {
  const result = await runBackgroundsSetupWithDeps(folder, {
    sqlite: getDbHandle().sqlite,
    media: getMediaRepo(),
    songs: getSongsRepo(),
    settings: getSettingsRepo(),
    shippedBackgroundsDir: backgroundsDir,
    legacyProfileBackgroundsDir: profileBackgroundsDir,
    registerAssets: listBackgroundsInFolder,
  });
  notifyMediaChanged();
  return result;
}

export async function openBackgroundsFolder(): Promise<void> {
  const folder = getSettingsRepo().get("backgrounds.folder") ?? defaultBackgroundsFolder();
  fs.mkdirSync(folder, { recursive: true });
  const error = await shell.openPath(folder);
  if (error) console.warn("[backgrounds] openPath failed:", error);
}

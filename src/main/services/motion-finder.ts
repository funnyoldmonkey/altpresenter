import fs from "node:fs";
import path from "node:path";
import {
  buildPixabayVideoSearchUrl,
  IMAGE_SEARCH_LIMIT,
  imageFileStem,
  mapPixabayVideoResults,
} from "@shared/image-finder-utils";
import { IpcError } from "@shared/ipc/result";
import type {
  MotionDownloadRequest,
  MotionDownloadResult,
  MotionSearchItem,
  MotionSearchResponse,
} from "@shared/types/motion";
import { mt } from "../i18n";
import { broadcast } from "./broadcast";
import {
  fetchImageDataUrl,
  pixabayBaseUrl,
  resolveImageDestinationFolder,
  savedPixabayKey,
  USER_AGENT,
} from "./image-finder";
import { importPaths } from "./library-import";
import { motionPreviewUrl } from "./motion-preview";
import { notifyMediaChanged } from "../media/engine-assets";

const SEARCH_TIMEOUT_MS = 12_000;
/** A whole clip; ~10–20 MB at 1080p, so this is generous even on a slow church line. */
const DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000;
const MAX_VIDEO_BYTES = 300 * 1024 * 1024;
const PROGRESS_INTERVAL_MS = 250;
/** Pixabay asks API clients to cache every search for 24 hours. */
const SEARCH_CACHE_MS = 24 * 60 * 60 * 1000;
const SEARCH_CACHE_MAX = 50;

const searchCache = new Map<string, { at: number; response: MotionSearchResponse }>();

/** Searches Pixabay for up to 10 landscape motion graphics (no filmed footage) with the saved key. */
export async function searchMotionOnline(rawQuery: string): Promise<MotionSearchResponse> {
  const query = rawQuery.trim();
  if (!query) throw new IpcError({ code: "IMAGES_QUERY_MISSING", message: mt("images.queryMissing") });
  const key = savedPixabayKey();

  const cacheKey = `${key}\n${query.toLowerCase()}`;
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.at < SEARCH_CACHE_MS) return cached.response;

  let res: Response;
  try {
    res = await fetch(buildPixabayVideoSearchUrl(pixabayBaseUrl(), key, query), {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
    });
  } catch {
    throw new IpcError({ code: "IMAGES_OFFLINE", message: mt("images.offline") });
  }
  if (res.status === 400 || res.status === 401 || res.status === 403) {
    throw new IpcError({ code: "IMAGES_KEY_INVALID", message: mt("images.keyInvalid") });
  }
  if (res.status === 429) throw new IpcError({ code: "IMAGES_RATE_LIMITED", message: mt("images.rateLimited") });
  if (!res.ok) {
    throw new IpcError({ code: "IMAGES_SEARCH_FAILED", message: mt("images.searchFailed", { status: res.status }) });
  }

  const mapped = mapPixabayVideoResults(await res.json(), IMAGE_SEARCH_LIMIT);
  const results: MotionSearchItem[] = await Promise.all(
    mapped.map(async ({ previewSourceUrl, ...item }) => ({
      ...item,
      thumbnailDataUrl: await fetchImageDataUrl(item.thumbnailUrl),
      previewUrl: previewSourceUrl ? motionPreviewUrl(previewSourceUrl) : null,
    })),
  );
  const response: MotionSearchResponse = { query, results };

  searchCache.set(cacheKey, { at: Date.now(), response });
  if (searchCache.size > SEARCH_CACHE_MAX) {
    const oldest = searchCache.keys().next().value;
    if (oldest !== undefined) searchCache.delete(oldest);
  }
  return response;
}

/**
 * Streams one clip to `finalPath` through a hidden `.part` file beside it, renamed only once
 * complete: the BG popup skips dot-files, so a half-downloaded video never shows up in it, and a
 * failed one leaves nothing behind. `onBytes` gets the fraction done (0–1) when the size is known.
 */
async function downloadClip(url: string, finalPath: string, onBytes: (fraction: number) => void): Promise<boolean> {
  const partPath = path.join(path.dirname(finalPath), `.${path.basename(finalPath)}.part`);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT },
      redirect: "follow",
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });
    if (!res.ok || !res.body) return false;
    const contentType = res.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
    if (contentType && !contentType.startsWith("video/") && contentType !== "application/octet-stream") return false;
    const total = Number(res.headers.get("content-length")) || 0;
    if (total > MAX_VIDEO_BYTES) return false;

    const out = fs.createWriteStream(partPath);
    let received = 0;
    try {
      const reader = (res.body as ReadableStream<Uint8Array>).getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        if (received > MAX_VIDEO_BYTES) throw new Error("too large");
        if (!out.write(value)) await new Promise<void>((resolve) => out.once("drain", () => resolve()));
        if (total > 0) onBytes(Math.min(1, received / total));
      }
    } finally {
      await new Promise<void>((resolve, reject) => out.end((error?: Error | null) => (error ? reject(error) : resolve())));
    }
    if (received === 0 || (total > 0 && received !== total)) throw new Error("incomplete");
    await fs.promises.rename(partPath, finalPath);
    return true;
  } catch (error) {
    console.warn("[motion] download failed:", url, error);
    await fs.promises.rm(partPath, { force: true }).catch(() => undefined);
    return false;
  }
}

/** The file already saved for this Pixabay id by an earlier download, if any. */
function alreadySaved(names: readonly string[], stem: string): boolean {
  const idPart = stem.slice(stem.lastIndexOf(" - pixabay-"));
  return names.some((name) => !name.startsWith(".") && path.parse(name).name.endsWith(idPart));
}

/** Downloads the selected motion backgrounds into the Backgrounds folder — the only destination there is. */
export async function downloadMotionBackgrounds(req: MotionDownloadRequest): Promise<MotionDownloadResult> {
  if (!Array.isArray(req.items) || req.items.length === 0) {
    throw new IpcError({ code: "IMAGES_NOTHING_SELECTED", message: mt("images.nothingSelected") });
  }
  const destFolder = resolveImageDestinationFolder("backgrounds");
  let names: string[] = [];
  try {
    names = await fs.promises.readdir(destFolder);
  } catch {
    names = [];
  }

  const total = req.items.length;
  const savedPaths: string[] = [];
  let skippedCount = 0;
  let failedCount = 0;
  let lastPush = 0;
  const push = (index: number, fraction: number, force = false) => {
    const now = Date.now();
    if (!force && now - lastPush < PROGRESS_INTERVAL_MS) return;
    lastPush = now;
    broadcast("motion-download-progress", {
      current: Math.min(index + 1, total),
      total,
      percent: Math.round(((index + fraction) / total) * 100),
    });
  };

  for (const [index, item] of req.items.entries()) {
    push(index, 0, true);
    const stem = imageFileStem(item.title, item.id);
    if (alreadySaved(names, stem)) {
      skippedCount += 1;
      continue;
    }
    const finalPath = path.join(destFolder, `${stem}.mp4`);
    let ok = false;
    // The chosen rendition first; a smaller one only if it fails.
    for (const url of item.downloadUrls) {
      ok = await downloadClip(url, finalPath, (fraction) => push(index, fraction));
      if (ok) break;
    }
    if (!ok) {
      failedCount += 1;
      continue;
    }
    savedPaths.push(finalPath);
    names.push(path.basename(finalPath));
  }
  push(total - 1, 1, true);

  if (savedPaths.length === 0 && skippedCount === 0) {
    throw new IpcError({ code: "IMAGES_DOWNLOAD_FAILED", message: mt("motion.downloadFailed") });
  }

  if (savedPaths.length > 0) {
    try {
      // The BG popup lists its folder each time it opens; registering the files now only makes
      // that first listing instant.
      await importPaths(savedPaths, "video", { inLibrary: false, emitChanged: false });
      notifyMediaChanged();
    } catch (error) {
      console.warn("[motion] library refresh after download failed:", error);
    }
  }

  return { destFolder, savedPaths, skippedCount, failedCount };
}

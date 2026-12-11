import fs from "node:fs";
import path from "node:path";
import { nativeImage, shell } from "electron";
import type {
  ImageDestination,
  ImageDownloadRequest,
  ImageDownloadResult,
  ImageSearchItem,
  ImageSearchResponse,
} from "@shared/types/images";
import {
  buildPixabaySearchUrl,
  extensionFromMimeOrUrl,
  IMAGE_MAX_SAVE_WIDTH,
  IMAGE_SEARCH_LIMIT,
  imageFileStem,
  mapPixabayResults,
  normalizePixabayKey,
  PIXABAY_KEY_PAGE,
} from "@shared/image-finder-utils";
import { IpcError } from "@shared/ipc/result";
import { mt } from "../i18n";
import { systemMediaFolder } from "../paths";
import { defaultBackgroundsFolder } from "./backgrounds";
import { broadcast } from "./broadcast";
import { importPaths } from "./library-import";
import { getSettingsRepo } from "./repos";
import { notifyMediaChanged } from "../media/engine-assets";

const SEARCH_TIMEOUT_MS = 12_000;
const THUMB_TIMEOUT_MS = 8_000;
const DOWNLOAD_TIMEOUT_MS = 30_000;
const MAX_THUMB_BYTES = 2 * 1024 * 1024;
const MAX_IMAGE_BYTES = 40 * 1024 * 1024;
const JPEG_QUALITY = 90;
/** Pixabay asks API clients to cache every search for 24 hours. */
const SEARCH_CACHE_MS = 24 * 60 * 60 * 1000;
const SEARCH_CACHE_MAX = 50;
export const USER_AGENT = "AltPresenter/1.0.12 (https://github.com/funnyoldmonkey/altpresenter)";

const searchCache = new Map<string, { at: number; response: ImageSearchResponse }>();

export function pixabayBaseUrl(): string {
  // The E2E suite points this at a local fake of Pixabay.
  return (process.env["WORSHIP_IMAGE_API_URL"] ?? "https://pixabay.com").replace(/\/+$/, "");
}

export function savedPixabayKey(): string {
  const key = normalizePixabayKey(getSettingsRepo().get("images.pixabayKey") ?? "");
  if (!key) throw new IpcError({ code: "IMAGES_KEY_MISSING", message: mt("images.keyMissing") });
  return key;
}

export function resolveImageDestinationFolder(destination: ImageDestination): string {
  const settings = getSettingsRepo();
  const dest =
    destination === "backgrounds"
      ? settings.get("backgrounds.folder")?.trim() || defaultBackgroundsFolder()
      : settings.get("files.defaultFolders").image?.trim() || systemMediaFolder("image");
  fs.mkdirSync(dest, { recursive: true });
  return dest;
}

export async function fetchImageDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT },
      redirect: "follow",
      signal: AbortSignal.timeout(THUMB_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const type = res.headers.get("content-type")?.split(";")[0]?.trim() || "image/jpeg";
    if (!type.startsWith("image/")) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > MAX_THUMB_BYTES) return null;
    return `data:${type};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

/** Searches Pixabay for up to 10 landscape photos with the operator's own key, and inlines their thumbnails. */
export async function searchImagesOnline(rawQuery: string): Promise<ImageSearchResponse> {
  const query = rawQuery.trim();
  if (!query) throw new IpcError({ code: "IMAGES_QUERY_MISSING", message: mt("images.queryMissing") });
  const key = savedPixabayKey();

  const cacheKey = `${key}\n${query.toLowerCase()}`;
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.at < SEARCH_CACHE_MS) return cached.response;

  let res: Response;
  try {
    res = await fetch(buildPixabaySearchUrl(pixabayBaseUrl(), key, query), {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
    });
  } catch {
    throw new IpcError({ code: "IMAGES_OFFLINE", message: mt("images.offline") });
  }
  if (res.status === 400 || res.status === 401 || res.status === 403) {
    throw new IpcError({ code: "IMAGES_KEY_INVALID", message: mt("images.keyInvalid") });
  }
  if (res.status === 429) {
    throw new IpcError({ code: "IMAGES_RATE_LIMITED", message: mt("images.rateLimited") });
  }
  if (!res.ok) {
    throw new IpcError({ code: "IMAGES_SEARCH_FAILED", message: mt("images.searchFailed", { status: res.status }) });
  }

  const mapped = mapPixabayResults(await res.json(), IMAGE_SEARCH_LIMIT);
  const results: ImageSearchItem[] = await Promise.all(
    mapped.map(async (item) => ({ ...item, thumbnailDataUrl: await fetchImageDataUrl(item.thumbnailUrl) })),
  );
  const response: ImageSearchResponse = { query, results };

  searchCache.set(cacheKey, { at: Date.now(), response });
  if (searchCache.size > SEARCH_CACHE_MAX) {
    const oldest = searchCache.keys().next().value;
    if (oldest !== undefined) searchCache.delete(oldest);
  }
  return response;
}

async function fetchImageBinary(url: string): Promise<{ buf: Buffer; contentType: string | null } | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT },
      redirect: "follow",
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type")?.split(";")[0]?.trim() || null;
    if (contentType && !contentType.startsWith("image/") && contentType !== "application/octet-stream") return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > MAX_IMAGE_BYTES) return null;
    return { buf, contentType };
  } catch {
    return null;
  }
}

/** Scales an image wider than a projector down to `IMAGE_MAX_SAVE_WIDTH`, as JPEG. Anything
 *  Electron cannot decode, or that is already small enough, is kept exactly as downloaded. */
function fitForProjector(buf: Buffer, ext: string): { buf: Buffer; ext: string } {
  try {
    const image = nativeImage.createFromBuffer(buf);
    if (image.isEmpty()) return { buf, ext };
    const { width } = image.getSize();
    if (width <= IMAGE_MAX_SAVE_WIDTH) return { buf, ext };
    const resized = image.resize({ width: IMAGE_MAX_SAVE_WIDTH, quality: "best" });
    return { buf: resized.toJPEG(JPEG_QUALITY), ext: "jpg" };
  } catch {
    return { buf, ext };
  }
}

/** The file already saved for this Pixabay id by an earlier download, if any. */
function existingDownload(names: readonly string[], stem: string): string | null {
  const idPart = stem.slice(stem.lastIndexOf(" - pixabay-"));
  return names.find((name) => path.parse(name).name.endsWith(idPart)) ?? null;
}

/** Downloads the selected results into the Images or the Backgrounds folder — one of them, the operator's choice. */
export async function downloadFoundImages(req: ImageDownloadRequest): Promise<ImageDownloadResult> {
  if (!Array.isArray(req.items) || req.items.length === 0) {
    throw new IpcError({ code: "IMAGES_NOTHING_SELECTED", message: mt("images.nothingSelected") });
  }
  const destFolder = resolveImageDestinationFolder(req.destination);
  let names: string[] = [];
  try {
    names = await fs.promises.readdir(destFolder);
  } catch {
    names = [];
  }

  const savedPaths: string[] = [];
  let skippedCount = 0;
  let failedCount = 0;

  for (const item of req.items) {
    const stem = imageFileStem(item.title, item.id);
    if (existingDownload(names, stem)) {
      skippedCount += 1;
      continue;
    }

    // Best file first; a smaller one only stands in for a bigger one that failed, never a thumbnail.
    let fetched: { buf: Buffer; contentType: string | null; url: string } | null = null;
    for (const url of item.downloadUrls) {
      const got = await fetchImageBinary(url);
      if (got) {
        fetched = { ...got, url };
        break;
      }
    }
    if (!fetched) {
      failedCount += 1;
      continue;
    }

    const fitted = fitForProjector(fetched.buf, extensionFromMimeOrUrl(fetched.contentType, fetched.url));
    const outPath = path.join(destFolder, `${stem}.${fitted.ext}`);
    try {
      await fs.promises.writeFile(outPath, fitted.buf);
    } catch (error) {
      console.warn("[images] could not write", outPath, error);
      failedCount += 1;
      continue;
    }
    savedPaths.push(outPath);
    names.push(path.basename(outPath));
  }

  if (savedPaths.length === 0 && skippedCount === 0) {
    throw new IpcError({ code: "IMAGES_DOWNLOAD_FAILED", message: mt("images.downloadFailed") });
  }

  if (savedPaths.length > 0) {
    try {
      if (req.destination === "images") {
        await importPaths(savedPaths, "image");
        broadcast("library-changed", { kind: "image" });
      } else {
        // The BG popup lists its folder each time it opens; registering the files now
        // only makes that first listing instant.
        await importPaths(savedPaths, "image", { inLibrary: false, emitChanged: false });
      }
      notifyMediaChanged();
    } catch (error) {
      console.warn("[images] library refresh after download failed:", error);
    }
  }

  return { destination: req.destination, destFolder, savedPaths, skippedCount, failedCount };
}

export async function openImageDestinationFolder(destination: ImageDestination): Promise<void> {
  const err = await shell.openPath(resolveImageDestinationFolder(destination));
  if (err) console.warn("[images] openPath failed:", err);
}

export async function openPixabayKeyPage(): Promise<void> {
  await shell.openExternal(PIXABAY_KEY_PAGE);
}

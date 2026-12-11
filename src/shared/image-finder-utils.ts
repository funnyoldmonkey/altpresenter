import type { ImageSearchItem } from "./types/images";
import type { MotionSearchItem } from "./types/motion";

/** Results per search: what the Image Finder shows at once. */
export const IMAGE_SEARCH_LIMIT = 10;
/** Nothing narrower is offered: smaller than this looks soft on a 1080p projector. */
export const IMAGE_MIN_WIDTH = 1280;
/** Anything wider is scaled down to this when saved: a projector shows no more. */
export const IMAGE_MAX_SAVE_WIDTH = 1920;
/** Where the operator gets a free Pixabay key. */
export const PIXABAY_KEY_PAGE = "https://pixabay.com/api/docs/";

/** A key as typed or pasted: no surrounding blanks, no line breaks. */
export function normalizePixabayKey(raw: string): string {
  return raw.replace(/\s+/g, "").trim();
}

/** The Pixabay search URL for a query, landscape photos only, safe search on. */
export function buildPixabaySearchUrl(baseUrl: string, key: string, query: string): string {
  const params = new URLSearchParams({
    key,
    q: query.trim().slice(0, 100),
    image_type: "photo",
    orientation: "horizontal",
    safesearch: "true",
    min_width: String(IMAGE_MIN_WIDTH),
    per_page: String(IMAGE_SEARCH_LIMIT),
  });
  return `${baseUrl.replace(/\/+$/, "")}/api/?${params.toString()}`;
}

function httpUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function positiveInt(raw: unknown): number | null {
  return typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? Math.round(raw) : null;
}

/** "sunset, mountains, sky, nature" → "Sunset Mountains Sky". */
export function titleFromTags(raw: unknown): string {
  if (typeof raw !== "string") return "Pixabay image";
  const words = raw
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean)
    .slice(0, 3)
    .map((tag) => tag.charAt(0).toUpperCase() + tag.slice(1));
  return words.join(" ") || "Pixabay image";
}

/** Maps Pixabay's `/api/` JSON into clean, deduplicated items capped at `limit`. */
export function mapPixabayResults(
  raw: unknown,
  limit = IMAGE_SEARCH_LIMIT,
): Omit<ImageSearchItem, "thumbnailDataUrl">[] {
  if (!raw || typeof raw !== "object") return [];
  const hits = (raw as { hits?: unknown }).hits;
  if (!Array.isArray(hits)) return [];

  const results: Omit<ImageSearchItem, "thumbnailDataUrl">[] = [];
  const seen = new Set<string>();

  for (const hit of hits) {
    if (!hit || typeof hit !== "object") continue;
    const rec = hit as Record<string, unknown>;
    const id = typeof rec.id === "number" || typeof rec.id === "string" ? String(rec.id) : null;
    if (!id || seen.has(id)) continue;

    // Best first. `fullHDURL`/`imageURL` only come with Pixabay's full API access;
    // a normal key gets `largeImageURL` (1280 px).
    const downloadUrls = [httpUrl(rec.fullHDURL), httpUrl(rec.largeImageURL)].filter(
      (url): url is string => url !== null,
    );
    const thumbnailUrl = httpUrl(rec.webformatURL) ?? httpUrl(rec.previewURL);
    if (downloadUrls.length === 0 || !thumbnailUrl) continue;

    seen.add(id);
    results.push({
      id,
      title: titleFromTags(rec.tags),
      creator: typeof rec.user === "string" && rec.user.trim() ? rec.user.trim() : null,
      width: positiveInt(rec.imageWidth),
      height: positiveInt(rec.imageHeight),
      downloadUrls,
      thumbnailUrl,
    });
    if (results.length >= limit) break;
  }

  return results;
}

/** Picks a file extension for a downloaded image from its MIME type or URL. */
export function extensionFromMimeOrUrl(contentType: string | null, url: string): "jpg" | "png" | "webp" {
  const mime = (contentType ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  if (mime === "image/jpeg" || mime === "image/jpg") return "jpg";
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    if (pathname.endsWith(".png")) return "png";
    if (pathname.endsWith(".webp")) return "webp";
  } catch {
    // An unparseable URL falls back to JPEG, Pixabay's own format.
  }
  return "jpg";
}

/** Sanitizes an image title into a cross-platform filename stem without extension. */
export function sanitizeImageBaseName(title: string, fallback: string): string {
  const cleaned = title
    .replace(/[<>:"/\\|?*]/g, " ")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 60)
    .trim();
  return cleaned || fallback;
}

/** The file stem an image is saved under. It ends with the Pixabay id, which is how a
 *  second download of the same image is recognised and skipped. */
export function imageFileStem(title: string, id: string): string {
  const safeId = id.replace(/[^0-9A-Za-z]/g, "") || "image";
  return `${sanitizeImageBaseName(title, "Pixabay")} - pixabay-${safeId}`;
}

// ── Motion BG Finder: Pixabay videos ─────────────────────────────────────────

/** The rendition aimed for: a projector shows 1080p, and a 4K file is 3× the download for nothing. */
export const MOTION_TARGET_WIDTH = 1920;

type Rendition = { width: number; height: number; url: string; sizeBytes: number | null; thumbnail: string | null };

/** The Pixabay video search URL: motion graphics only (`animation`), safe search on, at least 1280 px wide. */
export function buildPixabayVideoSearchUrl(baseUrl: string, key: string, query: string): string {
  const params = new URLSearchParams({
    key,
    q: query.trim().slice(0, 100),
    video_type: "animation",
    safesearch: "true",
    min_width: String(IMAGE_MIN_WIDTH),
    per_page: String(IMAGE_SEARCH_LIMIT),
  });
  return `${baseUrl.replace(/\/+$/, "")}/api/videos/?${params.toString()}`;
}

function renditionsOf(raw: unknown): Rendition[] {
  if (!raw || typeof raw !== "object") return [];
  const out: Rendition[] = [];
  for (const name of ["large", "medium", "small", "tiny"]) {
    const rec = (raw as Record<string, unknown>)[name];
    if (!rec || typeof rec !== "object") continue;
    const r = rec as Record<string, unknown>;
    const url = httpUrl(r.url);
    const width = positiveInt(r.width);
    const height = positiveInt(r.height);
    if (!url || !width || !height) continue;
    out.push({ width, height, url, sizeBytes: positiveInt(r.size), thumbnail: httpUrl(r.thumbnail) });
  }
  return out;
}

/** Pixabay's «large/medium/small» are not fixed sizes (a 4K upload's «small» is 1080p), so the
 *  rendition is chosen by width: the widest up to 1920, else the narrowest above it. */
export function pickVideoRendition(renditions: readonly Rendition[]): Rendition[] {
  const byWidth = [...renditions].sort((a, b) => b.width - a.width);
  const fitting = byWidth.filter((r) => r.width <= MOTION_TARGET_WIDTH);
  const chosen = fitting[0] ?? byWidth[byWidth.length - 1];
  if (!chosen) return [];
  const fallback = fitting.find((r) => r.width < chosen.width);
  return fallback ? [chosen, fallback] : [chosen];
}

/** A mapped result before main adds what only it can: the inlined thumbnail and the preview's
 *  `worship://` URL. `previewSourceUrl` (the smallest rendition) never reaches the renderer. */
export type MappedMotionItem = Omit<MotionSearchItem, "thumbnailDataUrl" | "previewUrl"> & { previewSourceUrl: string | null };

/** Maps Pixabay's `/api/videos/` JSON into clean, deduplicated landscape items capped at `limit`. */
export function mapPixabayVideoResults(
  raw: unknown,
  limit = IMAGE_SEARCH_LIMIT,
): MappedMotionItem[] {
  if (!raw || typeof raw !== "object") return [];
  const hits = (raw as { hits?: unknown }).hits;
  if (!Array.isArray(hits)) return [];

  const results: MappedMotionItem[] = [];
  const seen = new Set<string>();
  for (const hit of hits) {
    if (!hit || typeof hit !== "object") continue;
    const rec = hit as Record<string, unknown>;
    const id = typeof rec.id === "number" || typeof rec.id === "string" ? String(rec.id) : null;
    if (!id || seen.has(id)) continue;

    const renditions = renditionsOf(rec.videos);
    const picked = pickVideoRendition(renditions);
    const chosen = picked[0];
    // A background fills a landscape screen; a portrait or square clip is not one.
    if (!chosen || chosen.width <= chosen.height) continue;
    const smallestFirst = [...renditions].sort((a, b) => a.width - b.width);
    const thumbnailUrl = smallestFirst.find((r) => r.thumbnail)?.thumbnail ?? chosen.thumbnail;
    const previewSourceUrl = smallestFirst[0]?.url ?? null;
    if (!thumbnailUrl) continue;

    seen.add(id);
    results.push({
      id,
      title: titleFromTags(rec.tags),
      creator: typeof rec.user === "string" && rec.user.trim() ? rec.user.trim() : null,
      durationSeconds: positiveInt(rec.duration),
      width: chosen.width,
      height: chosen.height,
      sizeBytes: chosen.sizeBytes,
      downloadUrls: picked.map((r) => r.url),
      thumbnailUrl,
      previewSourceUrl,
    });
    if (results.length >= limit) break;
  }
  return results;
}

/** 23 → "0:23", 80 → "1:20". */
export function formatClipDuration(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) return null;
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** 13_040_000 → "13 MB". */
export function formatMegabytes(bytes: number | null): string | null {
  if (bytes === null || bytes <= 0) return null;
  const mb = bytes / 1_000_000;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

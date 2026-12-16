/**
 * In-app YouTube search (owner, 2026-12-16): the same search the website runs logged out, through the yt-dlp the
 * downloader already installs (`ytsearchN:<query>` in flat mode), a page at a time as the list scrolls. Pure on
 * purpose — what yt-dlp is asked and what its JSON becomes is tested without a network or a binary.
 */

/** Results per page; the list asks for the next page as it scrolls. */
export const YOUTUBE_SEARCH_PAGE_SIZE = 20;
/** No search scrolls further than this many results (25 pages). */
export const YOUTUBE_SEARCH_MAX_RESULTS = 500;
export const YOUTUBE_SEARCH_MAX_QUERY = 200;

export type YoutubeSearchItem = {
  id: string;
  /** The watch link the downloader fetches (`youtube.com/watch?v=…` or `/shorts/…`). */
  url: string;
  title: string;
  channel: string | null;
  durationSeconds: number | null;
  viewCount: number | null;
  /** A vertical short, marked so the operator knows before downloading it. */
  isShort: boolean;
};

/** A search query as yt-dlp gets it: trimmed, one line, capped. Empty means there is nothing to search. */
export function normalizeYoutubeQuery(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, YOUTUBE_SEARCH_MAX_QUERY);
}

/** yt-dlp's arguments for page `page` (1-based) of `query`: the first `page × size` results, flat (no per-video
 *  lookups), of which only this page's are returned. */
export function youtubeSearchArgs(query: string, page: number): string[] {
  const end = Math.min(page * YOUTUBE_SEARCH_PAGE_SIZE, YOUTUBE_SEARCH_MAX_RESULTS);
  const start = (page - 1) * YOUTUBE_SEARCH_PAGE_SIZE + 1;
  return [
    `ytsearch${end}:${query}`,
    "--flat-playlist",
    "--dump-single-json",
    "--no-warnings",
    "--playlist-items",
    `${start}:${end}`,
  ];
}

const VIDEO_ID = /^[\w-]{11}$/;

/** The videos in yt-dlp's flat search JSON, in YouTube's order. A live stream (nothing to download yet) and anything
 *  that is not a video (a channel, a playlist) are left out; a duplicate is listed once. */
export function mapYoutubeSearchEntries(raw: unknown): YoutubeSearchItem[] {
  if (!raw || typeof raw !== "object") return [];
  const entries = (raw as { entries?: unknown }).entries;
  if (!Array.isArray(entries)) return [];
  const items: YoutubeSearchItem[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Record<string, unknown>;
    const id = typeof rec.id === "string" ? rec.id : "";
    if (!VIDEO_ID.test(id) || seen.has(id)) continue;
    const liveStatus = typeof rec.live_status === "string" ? rec.live_status : "";
    if (rec.is_live === true || liveStatus === "is_live" || liveStatus === "is_upcoming") continue;
    const rawUrl = typeof rec.url === "string" ? rec.url : "";
    const isShort = rawUrl.includes("/shorts/");
    const title = typeof rec.title === "string" && rec.title.trim() ? rec.title.trim() : null;
    if (!title) continue;
    const channel =
      (typeof rec.channel === "string" && rec.channel.trim()) || (typeof rec.uploader === "string" && rec.uploader.trim()) || null;
    const duration = typeof rec.duration === "number" && Number.isFinite(rec.duration) ? Math.round(rec.duration) : null;
    const views = typeof rec.view_count === "number" && Number.isFinite(rec.view_count) ? rec.view_count : null;
    seen.add(id);
    items.push({
      id,
      url: isShort ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`,
      title,
      channel,
      durationSeconds: duration,
      viewCount: views,
      isShort,
    });
  }
  return items;
}

/** The still a result shows: YouTube's 320×180 one, the same every video has. */
export function youtubeThumbnailUrl(id: string): string {
  return `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
}

/** «1.2M views», «3.4K views», «512 views», as YouTube writes them. */
export function formatYoutubeViews(count: number | null): string | null {
  if (count === null || count < 0) return null;
  const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(count);
  return `${compact} ${count === 1 ? "view" : "views"}`;
}

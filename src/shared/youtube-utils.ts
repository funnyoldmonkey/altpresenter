import type { YoutubeDownloadMode, YoutubeVideoFormatOption } from "./types/youtube";

export type YtDlpDownloadArgsOptions = {
  url: string;
  mode: YoutubeDownloadMode;
  outTemplate: string;
  ffmpegLocation: string;
  height: number;
  bitrateKbps: 320 | 256 | 192 | 128;
};

/** Builds `yt-dlp` CLI arguments with live newline progress even alongside `--print after_move:...`. */
export function buildYtDlpDownloadArgs(opts: YtDlpDownloadArgsOptions): string[] {
  // `--print` implies `--quiet` in yt-dlp, so `--no-quiet --progress` is required to keep progress streaming live.
  const args: string[] = [
    "--no-playlist",
    "--no-warnings",
    "--no-quiet",
    "--progress",
    "--newline",
    "--no-colors",
    "--concurrent-fragments",
    "8",
    "--ffmpeg-location",
    opts.ffmpegLocation,
    "--progress-template",
    "download:PROGRESS|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s",
    "--progress-template",
    "postprocess:POSTPROCESS|%(progress.status)s",
    "--print",
    "after_move:SAVED_PATH:%(filepath)s",
    "-o",
    opts.outTemplate,
  ];

  if (opts.mode === "video") {
    args.push(
      "-f",
      `bestvideo[height<=${opts.height}][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=${opts.height}]+bestaudio/best[height<=${opts.height}][ext=mp4]/best[height<=${opts.height}]/best`,
      "--merge-output-format",
      "mp4",
      "--remux-video",
      "mp4",
    );
  } else {
    args.push(
      "-f",
      "bestaudio/best",
      "-x",
      "--audio-format",
      "mp3",
      "--audio-quality",
      `${opts.bitrateKbps}K`,
      "--add-metadata",
    );
  }

  args.push(opts.url);
  return args;
}

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);

/** Validates whether a user-entered string points to a YouTube URL. */
export function isValidYoutubeUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    return YOUTUBE_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/** Human-friendly resolution label for video heights (e.g. 8K, 4K, 1080p). */
export function formatResolutionLabel(height: number): string {
  if (height >= 4320) return `${height}p (8K)`;
  if (height >= 2160) return `${height}p (4K)`;
  if (height >= 1440) return `${height}p (2K)`;
  return `${height}p`;
}

/** Extracts unique descending video resolutions reported by yt-dlp JSON metadata. */
export function extractVideoFormats(formats: unknown): YoutubeVideoFormatOption[] {
  if (!Array.isArray(formats)) return [];
  const heights = new Set<number>();
  for (const entry of formats) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    const vcodec = record.vcodec;
    const height = record.height;
    if (typeof vcodec !== "string" || vcodec === "none") continue;
    if (typeof height !== "number" || !Number.isFinite(height) || height < 144) continue;
    heights.add(Math.round(height));
  }
  return [...heights]
    .sort((a, b) => b - a)
    .map((height) => ({ height, label: formatResolutionLabel(height) }));
}

const ANSI_ESCAPE_RE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");

function cleanField(raw: string | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(ANSI_ESCAPE_RE, "").trim();
  if (!cleaned || cleaned === "NA" || cleaned === "N/A" || cleaned === "Unknown" || cleaned === "~") {
    return null;
  }
  return cleaned;
}

/** Parses custom `--progress-template` or fallback standard `[download]` output lines. */
export function parseYtDlpProgressLine(
  line: string,
): { percent: number; speed: string | null; eta: string | null } | null {
  const trimmed = line.trim();
  if (trimmed.startsWith("PROGRESS|")) {
    const parts = trimmed.slice("PROGRESS|".length).split("|");
    const downloaded = Number(parts[0]);
    const total = Number(parts[1]);
    const estimate = Number(parts[2]);
    const denom = Number.isFinite(total) && total > 0 ? total : Number.isFinite(estimate) && estimate > 0 ? estimate : 0;
    let percent: number | null = null;
    if (Number.isFinite(downloaded) && downloaded >= 0 && denom > 0) {
      percent = Math.min(100, Math.max(0, (downloaded / denom) * 100));
    } else {
      const pctText = cleanField(parts[3]);
      const match = pctText ? /([\d.]+)%/.exec(pctText) : null;
      if (match) {
        const parsed = Number(match[1]);
        if (Number.isFinite(parsed)) percent = Math.min(100, Math.max(0, parsed));
      }
    }
    if (percent === null) return null;
    return {
      percent,
      speed: cleanField(parts[4]),
      eta: cleanField(parts[5]),
    };
  }

  const std = /^\[download\]\s+([\d.]+)%(?:.*?at\s+(\S+))?(?:.*?ETA\s+(\S+))?/i.exec(trimmed);
  if (std) {
    const parsed = Number(std[1]);
    if (!Number.isFinite(parsed)) return null;
    return {
      percent: Math.min(100, Math.max(0, parsed)),
      speed: cleanField(std[2]),
      eta: cleanField(std[3]),
    };
  }
  return null;
}

import type { YoutubeSearchItem } from "../youtube-search";

export type YoutubeToolId = "yt-dlp" | "ffmpeg";

export type YoutubeToolStatus = {
  id: YoutubeToolId;
  installed: boolean;
  path: string | null;
  version: string | null;
  latestVersion: string | null;
  updateAvailable: boolean;
  checking: boolean;
  downloading: boolean;
  progressPercent: number;
  error: string | null;
};

export type YoutubeToolsState = {
  ytDlp: YoutubeToolStatus;
  ffmpeg: YoutubeToolStatus;
};

export type YoutubeVideoFormatOption = {
  height: number;
  label: string;
};

export type YoutubeAudioQualityOption = {
  bitrateKbps: 320 | 256 | 192 | 128;
  label: string;
};

export const YOUTUBE_AUDIO_QUALITIES: readonly YoutubeAudioQualityOption[] = [
  { bitrateKbps: 320, label: "320 kbps (Best)" },
  { bitrateKbps: 256, label: "256 kbps (High)" },
  { bitrateKbps: 192, label: "192 kbps (Standard)" },
  { bitrateKbps: 128, label: "128 kbps (Compact)" },
];

export type YoutubeInspectResult = {
  url: string;
  title: string;
  channel: string | null;
  durationSeconds: number | null;
  thumbnailDataUrl: string | null;
  videoFormats: YoutubeVideoFormatOption[];
  audioQualities: readonly YoutubeAudioQualityOption[];
};

/** One page of an in-app YouTube search: the videos with their still inlined (the window loads nothing from the web). */
export type YoutubeSearchResult = {
  items: (YoutubeSearchItem & { thumbnailDataUrl: string | null })[];
  hasMore: boolean;
};

export type YoutubeDownloadMode = "video" | "audio";

export type YoutubeDownloadRequest = {
  url: string;
  mode: YoutubeDownloadMode;
  height?: number;
  bitrateKbps?: number;
  title?: string;
};

export type YoutubeDownloadPhase = "idle" | "downloading" | "processing" | "done" | "error" | "canceled";

export type YoutubeDownloadState = {
  phase: YoutubeDownloadPhase;
  mode: YoutubeDownloadMode | null;
  title: string | null;
  percent: number;
  speed: string | null;
  eta: string | null;
  destFolder: string | null;
  savedPath: string | null;
  fileName: string | null;
  error: string | null;
};

export const DEFAULT_YOUTUBE_DOWNLOAD_STATE: YoutubeDownloadState = {
  phase: "idle",
  mode: null,
  title: null,
  percent: 0,
  speed: null,
  eta: null,
  destFolder: null,
  savedPath: null,
  fileName: null,
  error: null,
};

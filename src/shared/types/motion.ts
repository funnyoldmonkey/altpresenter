/** One Pixabay motion-graphics result, reduced to what the Motion BG Finder shows and downloads. */
export type MotionSearchItem = {
  /** Pixabay's own video id, as a string. */
  id: string;
  /** A readable name built from the video's tags (Pixabay videos have no title). */
  title: string;
  creator: string | null;
  /** Seconds. */
  durationSeconds: number | null;
  /** The size of the file that will be downloaded (the rendition closest to 1080p). */
  width: number;
  height: number;
  sizeBytes: number | null;
  /** The chosen rendition first, then a smaller one that stands in only if it fails. */
  downloadUrls: string[];
  thumbnailUrl: string;
  /** The thumbnail inlined by main: the renderer's CSP blocks remote images. */
  thumbnailDataUrl: string | null;
  /** `worship://motion-preview/<token>`: the smallest rendition, streamed by main for the hover preview. */
  previewUrl: string | null;
};

export type MotionSearchResponse = {
  query: string;
  results: MotionSearchItem[];
};

export type MotionDownloadItemInput = {
  id: string;
  title: string;
  downloadUrls: string[];
};

export type MotionDownloadRequest = {
  items: MotionDownloadItemInput[];
};

export type MotionDownloadResult = {
  destFolder: string;
  savedPaths: string[];
  /** Selected videos already in the Backgrounds folder from an earlier download. */
  skippedCount: number;
  failedCount: number;
};

/** Pushed while a download runs, at most 4 times a second. */
export type MotionDownloadProgress = {
  /** 1-based: which of the selected videos is downloading now. */
  current: number;
  total: number;
  /** Of the whole batch, 0–100. */
  percent: number;
};

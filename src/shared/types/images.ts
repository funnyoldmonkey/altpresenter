export type ImageDestination = "images" | "backgrounds";

/** One Pixabay search result, already reduced to what the Image Finder shows and downloads. */
export type ImageSearchItem = {
  /** Pixabay's own image id, as a string. */
  id: string;
  /** A readable name built from the image's tags (Pixabay images have no title). */
  title: string;
  creator: string | null;
  /** The original upload's size, for the caption. */
  width: number | null;
  height: number | null;
  /** The files this key may download, best first (Full HD when the key has it, then 1280 px). */
  downloadUrls: string[];
  thumbnailUrl: string;
  /** The thumbnail inlined by main: the renderer's CSP blocks remote images. */
  thumbnailDataUrl: string | null;
};

export type ImageSearchResponse = {
  query: string;
  results: ImageSearchItem[];
};

export type ImageDownloadItemInput = {
  id: string;
  title: string;
  downloadUrls: string[];
};

export type ImageDownloadRequest = {
  destination: ImageDestination;
  items: ImageDownloadItemInput[];
};

export type ImageDownloadResult = {
  destination: ImageDestination;
  destFolder: string;
  /** Files written by this download. */
  savedPaths: string[];
  /** Selected images already in the folder from an earlier download, left as they were. */
  skippedCount: number;
  failedCount: number;
};

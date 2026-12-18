export type LyricsSearchMode = "title" | "snippet";

export type LyricsOpenSearchRequest = {
  mode: LyricsSearchMode;
  query: string;
};

export type LyricsFetchTabRequest = {
  tabUrl: string;
};

export type LyricsExtractedSong = {
  title: string;
  artist: string | null;
  lyrics: string;
  firstVersePreview: string;
  sectionsCount: number;
  sourceUrl: string | null;
  /** The page's chord sheet, kept for the Worship Team when this song is saved (owner, 2026-12-18); null or absent
   *  when the page had no chords. Never shown in the app. */
  chordSheet?: string | null;
};

export type LyricsSearchCandidate = {
  id: string;
  title: string;
  artist: string;
  version: number | null;
  rating: number | null;
  votes: number | null;
  tabUrl: string;
  source: "ultimate-guitar";
};

export type LyricsAutoSearchResponse = {
  query: string;
  mode: LyricsSearchMode;
  results: LyricsSearchCandidate[];
};

export type LyricsBrowserStatus = {
  open: boolean;
  loading: boolean;
  url: string | null;
  pageTitle: string | null;
  extracted: LyricsExtractedSong | null;
  error: string | null;
};

export const LYRICS_BROWSER_PARTITION = "persist:lyrics-browser";

export const DEFAULT_LYRICS_BROWSER_STATUS: LyricsBrowserStatus = {
  open: false,
  loading: false,
  url: null,
  pageTitle: null,
  extracted: null,
  error: null,
};

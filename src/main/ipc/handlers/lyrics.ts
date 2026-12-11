import type { Handlers } from "../register";
import {
  closeLyricsBrowser,
  getLyricsBrowserStatus,
  openLyricsSearch,
  scanCurrentLyricsPage,
  searchLyricsOnline,
} from "../../services/lyrics-finder";

export const lyricsHandlers: Pick<
  Handlers,
  "lyrics:search" | "lyrics:openSearch" | "lyrics:scanPage" | "lyrics:closeBrowser" | "lyrics:status"
> = {
  "lyrics:search": (req) => searchLyricsOnline(req),
  "lyrics:openSearch": (req) => openLyricsSearch(req),
  "lyrics:scanPage": () => scanCurrentLyricsPage(),
  "lyrics:closeBrowser": () => closeLyricsBrowser(),
  "lyrics:status": () => getLyricsBrowserStatus(),
};

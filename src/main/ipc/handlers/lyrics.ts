import type { Handlers } from "../register";
import {
  closeLyricsBrowser,
  fetchUltimateGuitarTab,
  getLyricsBrowserStatus,
  openLyricsSearch,
  scanCurrentLyricsPage,
  searchLyricsOnline,
} from "../../services/lyrics-finder";

export const lyricsHandlers: Pick<
  Handlers,
  "lyrics:search" | "lyrics:fetchTab" | "lyrics:openSearch" | "lyrics:scanPage" | "lyrics:closeBrowser" | "lyrics:status"
> = {
  "lyrics:search": (req) => searchLyricsOnline(req),
  "lyrics:fetchTab": (req) => fetchUltimateGuitarTab(req.tabUrl),
  "lyrics:openSearch": (req) => openLyricsSearch(req),
  "lyrics:scanPage": () => scanCurrentLyricsPage(),
  "lyrics:closeBrowser": () => closeLyricsBrowser(),
  "lyrics:status": () => getLyricsBrowserStatus(),
};

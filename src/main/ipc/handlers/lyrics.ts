import type { Handlers } from "../register";
import {
  closeLyricsBrowser,
  getLyricsBrowserStatus,
  openLyricsSearch,
  scanCurrentLyricsPage,
} from "../../services/lyrics-finder";

export const lyricsHandlers: Pick<
  Handlers,
  "lyrics:openSearch" | "lyrics:scanPage" | "lyrics:closeBrowser" | "lyrics:status"
> = {
  "lyrics:openSearch": (req) => openLyricsSearch(req),
  "lyrics:scanPage": () => scanCurrentLyricsPage(),
  "lyrics:closeBrowser": () => closeLyricsBrowser(),
  "lyrics:status": () => getLyricsBrowserStatus(),
};

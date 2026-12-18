import { BrowserWindow } from "electron";
import { chordSheetFromRaw } from "@shared/chord-sheet";
import {
  DEFAULT_LYRICS_BROWSER_STATUS,
  LYRICS_BROWSER_PARTITION,
  type LyricsAutoSearchResponse,
  type LyricsBrowserStatus,
  type LyricsExtractedSong,
  type LyricsOpenSearchRequest,
} from "@shared/types/lyrics";
import {
  buildUltimateGuitarSearchUrl,
  buildWebLyricsSearchUrl,
  cleanChordSheetToLyrics,
  extractUltimateGuitarStoreJsonFromHtml,
  parseUltimateGuitarSearchResults,
  parseUltimateGuitarStoreJson,
} from "@shared/lyrics-cleaner";
import { broadcast } from "./broadcast";

const UG_TIMEOUT_MS = 12_000;
const TAB_CACHE_MAX = 50;
const UG_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
};

const tabCache = new Map<string, LyricsExtractedSong>();

function cacheTab(tabUrl: string, extracted: LyricsExtractedSong): void {
  if (tabCache.size >= TAB_CACHE_MAX) {
    const oldest = tabCache.keys().next().value;
    if (oldest !== undefined) tabCache.delete(oldest);
  }
  tabCache.set(tabUrl, extracted);
}

function getUgBaseUrl(): string {
  return (process.env["WORSHIP_LYRICS_UG_BASE_URL"] ?? "https://www.ultimate-guitar.com").replace(/\/+$/, "");
}

function getWebSearchBaseUrl(): string {
  return process.env["WORSHIP_LYRICS_WEB_SEARCH_URL"] ?? "https://duckduckgo.com/";
}

async function fetchUgHtml(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: UG_HEADERS,
    signal: AbortSignal.timeout(UG_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`Ultimate Guitar request failed (HTTP ${res.status}). Try Open in Browser instead.`);
  }
  return res.text();
}

/** Searches Ultimate Guitar community Chords results in the background (up to 10 deduplicated songs). */
export async function searchLyricsOnline(req: LyricsOpenSearchRequest): Promise<LyricsAutoSearchResponse> {
  const query = req.query.trim();
  if (!query) {
    throw new Error("Enter a song title or part of the lyrics to search.");
  }

  const searchUrl = buildUltimateGuitarSearchUrl("title", query, getUgBaseUrl());
  const html = await fetchUgHtml(searchUrl);
  const storeJson = extractUltimateGuitarStoreJsonFromHtml(html);
  if (!storeJson) {
    throw new Error("Could not read Ultimate Guitar search results. Try Open in Browser instead.");
  }

  const results = parseUltimateGuitarSearchResults(storeJson, 10);
  return { query, mode: req.mode, results };
}

/** Fetches a specific Ultimate Guitar tab page in the background and extracts chord-free structured lyrics. */
export async function fetchUltimateGuitarTab(tabUrl: string): Promise<LyricsExtractedSong> {
  const trimmed = tabUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Invalid Ultimate Guitar URL.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Invalid Ultimate Guitar URL.");
  }

  const ugHost = new URL(getUgBaseUrl()).host;
  const isUgDomain = parsed.hostname === "ultimate-guitar.com" || parsed.hostname.endsWith(".ultimate-guitar.com");
  if (!isUgDomain && parsed.host !== ugHost) {
    throw new Error("Unsupported Ultimate Guitar URL.");
  }

  const cached = tabCache.get(trimmed);
  if (cached) return cached;

  const html = await fetchUgHtml(trimmed);
  const storeJson = extractUltimateGuitarStoreJsonFromHtml(html);
  const extracted = storeJson ? parseUltimateGuitarStoreJson(storeJson, trimmed) : null;
  if (!extracted || !extracted.lyrics) {
    throw new Error("Could not extract lyrics from this Ultimate Guitar chart. Try another result or Open in Browser.");
  }

  cacheTab(trimmed, extracted);
  return extracted;
}

const AUTO_SCAN_HOST_RE = /(?:^|\.)(?:tabs\.ultimate-guitar\.com|azlyrics\.com|genius\.com|worshiptogether\.com|chords\.tabs\.ultimate-guitar\.com)$/i;

let lyricsWindow: BrowserWindow | null = null;
let status: LyricsBrowserStatus = { ...DEFAULT_LYRICS_BROWSER_STATUS };

function emitStatus(next: Partial<LyricsBrowserStatus>): LyricsBrowserStatus {
  status = { ...status, ...next };
  broadcast("lyrics-browser-status", status);
  return status;
}

export function getLyricsBrowserStatus(): LyricsBrowserStatus {
  return status;
}

function deriveTitleFromPage(pageTitle: string | null): { title: string; artist: string | null } {
  if (!pageTitle) return { title: "Imported Song", artist: null };

  const clean = pageTitle
    .replace(/\s*[@|-]\s*Ultimate-?Guitar.*$/i, "")
    .replace(/\s*[|-]\s*(?:Genius Lyrics|AZLyrics(?:\.com)?|WorshipTogether|Lyrics|Chords).*$/i, "")
    .trim();

  const ugMatch = /^(.*?)\s+(?:chords|tabs|lyrics)\s+by\s+(.+)$/i.exec(clean);
  if (ugMatch) {
    return { title: ugMatch[1]!.trim(), artist: ugMatch[2]!.trim() };
  }

  const dashMatch = /^(.+?)\s+[-–]\s+(.+?)(?:\s+Lyrics)?$/i.exec(clean);
  if (dashMatch) {
    return { title: dashMatch[2]!.trim(), artist: dashMatch[1]!.trim() };
  }

  return { title: clean || "Imported Song", artist: null };
}

function isAllowedExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function ensureLyricsWindow(): BrowserWindow {
  if (lyricsWindow && !lyricsWindow.isDestroyed()) {
    return lyricsWindow;
  }

  const win = new BrowserWindow({
    width: 1120,
    height: 780,
    minWidth: 720,
    minHeight: 540,
    title: "AltPresenter — Lyrics Finder",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      partition: LYRICS_BROWSER_PARTITION,
    },
  });

  // Load any `target="_blank"` link right inside the same Lyrics Finder browser window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) {
      void win.loadURL(url);
    }
    return { action: "deny" };
  });

  win.webContents.on("did-start-loading", () => {
    emitStatus({ open: true, loading: true, error: null });
  });

  const handleNavigated = () => {
    const currentUrl = win.webContents.getURL() || null;
    const pageTitle = win.webContents.getTitle() || null;
    emitStatus({ open: true, loading: false, url: currentUrl, pageTitle, error: null });
    try {
      if (currentUrl && AUTO_SCAN_HOST_RE.test(new URL(currentUrl).hostname)) {
        void scanCurrentLyricsPage();
      }
    } catch {
      // Ignore malformed URL during navigation
    }
  };

  win.webContents.on("did-finish-load", handleNavigated);
  win.webContents.on("did-navigate-in-page", handleNavigated);
  win.webContents.on("did-fail-load", (_ev, code, desc) => {
    // ERR_ABORTED (-3) occurs normally on quick redirects/subsequent navigations.
    if (code === -3) return;
    emitStatus({ open: true, loading: false, error: desc || "Failed to load page." });
  });

  win.on("closed", () => {
    lyricsWindow = null;
    emitStatus({ ...DEFAULT_LYRICS_BROWSER_STATUS });
  });

  lyricsWindow = win;
  return win;
}

export async function openLyricsSearch(req: LyricsOpenSearchRequest): Promise<LyricsBrowserStatus> {
  const query = req.query.trim();
  if (!query) {
    throw new Error("Enter a song title or part of the lyrics to search.");
  }
  const targetUrl = buildWebLyricsSearchUrl(req.mode, query, getWebSearchBaseUrl());
  const win = ensureLyricsWindow();
  emitStatus({ open: true, loading: true, url: targetUrl, extracted: null, error: null });
  win.show();
  win.focus();
  await win.loadURL(targetUrl).catch((error: unknown) => {
    emitStatus({
      loading: false,
      error: error instanceof Error ? error.message : "Could not load search results.",
    });
  });
  return status;
}

export async function scanCurrentLyricsPage(): Promise<LyricsBrowserStatus> {
  if (!lyricsWindow || lyricsWindow.isDestroyed()) {
    return emitStatus({ ...DEFAULT_LYRICS_BROWSER_STATUS });
  }

  try {
    const payload = (await lyricsWindow.webContents.executeJavaScript(
      `(() => {
        const store = document.querySelector(".js-store")?.getAttribute("data-content") || null;
        const preNodes = Array.from(document.querySelectorAll("pre, code"))
          .map((el) => el.textContent || "")
          .filter((txt) => txt.trim().length > 20);
        const longestPre = preNodes.sort((a, b) => b.length - a.length)[0] || null;
        const containerSelectors = [
          '[data-lyrics-container="true"]',
          '.lyricbox',
          '.lyrics',
          '.song-lyrics',
          '[class*="lyrics"]',
          'article',
          'main',
        ];
        let lyricsContainerText = null;
        for (const selector of containerSelectors) {
          const matches = Array.from(document.querySelectorAll(selector))
            .map((el) => (el.innerText || el.textContent || "").trim())
            .filter((txt) => txt.length > 40 && txt.length < 15000);
          if (matches.length > 0) {
            lyricsContainerText = matches.join("\\n\\n");
            break;
          }
        }
        return {
          url: window.location.href,
          pageTitle: document.title || null,
          storeJson: store,
          fallbackText: longestPre || lyricsContainerText,
        };
      })()`,
      true,
    )) as { url: string | null; pageTitle: string | null; storeJson: string | null; fallbackText: string | null };

    let extracted: LyricsExtractedSong | null = null;
    if (payload.storeJson) {
      extracted = parseUltimateGuitarStoreJson(payload.storeJson, payload.url);
    }
    if (!extracted && payload.fallbackText) {
      const cleaned = cleanChordSheetToLyrics(payload.fallbackText);
      if (cleaned.lyrics) {
        const meta = deriveTitleFromPage(payload.pageTitle);
        extracted = {
          title: meta.title,
          artist: meta.artist,
          lyrics: cleaned.lyrics,
          firstVersePreview: cleaned.firstVersePreview,
          sectionsCount: cleaned.sectionsCount,
          sourceUrl: payload.url,
          chordSheet: chordSheetFromRaw(payload.fallbackText),
        };
      }
    }

    return emitStatus({
      open: true,
      loading: false,
      url: payload.url,
      pageTitle: payload.pageTitle,
      extracted,
      error: extracted ? null : "Open a song chord or lyric page in the browser, then click Scan open page.",
    });
  } catch (error) {
    return emitStatus({
      open: true,
      loading: false,
      error: error instanceof Error ? error.message : "Could not read the open browser page.",
    });
  }
}

export function closeLyricsBrowser(): void {
  if (lyricsWindow && !lyricsWindow.isDestroyed()) {
    lyricsWindow.close();
  }
  lyricsWindow = null;
  emitStatus({ ...DEFAULT_LYRICS_BROWSER_STATUS });
}

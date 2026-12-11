import type { LyricsExtractedSong, LyricsSearchCandidate, LyricsSearchMode } from "./types/lyrics";

/** Builds the search URL for title search on Ultimate Guitar or lyric-snippet web search. */
export function buildUltimateGuitarSearchUrl(mode: LyricsSearchMode, query: string): string {
  const trimmed = query.trim();
  if (mode === "title") {
    return `https://www.ultimate-guitar.com/search.php?search_type=title&value=${encodeURIComponent(trimmed)}`;
  }
  return `https://duckduckgo.com/?q=${encodeURIComponent(`${trimmed} chords lyrics`)}`;
}

const CHORD_CORE_RE =
  /^[A-G](?:#|b)?(?:(?:maj|min|m|dim|aug|sus|add|M)(?:2|4|5|6|7|9|11|13)?|(?:2|4|5|6|7|9|11|13))*(?:\/[A-G](?:#|b)?)?$/;

const SINGLE_LETTER_PROSE_TOKENS = new Set(["A", "I"]);

function stripChordTokenWrappers(token: string): string {
  return token
    .replace(/^[([{"']+/, "")
    .replace(/[)\]}",.;:*!?]+$/, "")
    .replace(/\([^)]*\)/g, "");
}

/** Whether a whitespace-separated token represents a chord symbol or chord-chart separator. */
export function isChordToken(token: string): boolean {
  const cleaned = stripChordTokenWrappers(token);
  if (!cleaned) return false;
  if (/^(?:N\.?C\.?|x\d+|\d+x|[|/\\-]+)$/i.test(cleaned)) return true;
  return CHORD_CORE_RE.test(cleaned);
}

/**
 * True when a non-empty line consists purely of chord symbols (such as `"G   D/F#  Em7  C"`),
 * ignoring lines of English prose like `"A grace so sweet"` or a lone `"I"`.
 */
export function isChordOnlyLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (/[a-z]{3,}/.test(trimmed.replace(/(?:maj|min|dim|aug|sus|add|N\.?C\.?)/gi, ""))) {
    // Reject obvious words early, except genuine chord modifiers.
    return false;
  }

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;

  let musicalCount = 0;
  let hasQualifierOrSlash = false;

  for (const rawTok of tokens) {
    const bare = stripChordTokenWrappers(rawTok);
    if (!bare) continue;
    if (/^(?:N\.?C\.?|x\d+|\d+x|[|/\\-]+)$/i.test(bare)) {
      hasQualifierOrSlash = true;
      continue;
    }
    if (!CHORD_CORE_RE.test(bare)) return false;
    musicalCount += 1;
    if (bare.length > 1 || /[#bm/]/.test(rawTok)) {
      hasQualifierOrSlash = true;
    }
  }

  if (musicalCount === 0) return hasQualifierOrSlash;
  if (musicalCount === 1 && !hasQualifierOrSlash && SINGLE_LETTER_PROSE_TOKENS.has(stripChordTokenWrappers(tokens[0] ?? ""))) {
    return false;
  }
  return true;
}

const GUITAR_TAB_LINE_RE = /^[eBGDAE]\|[-0-9hpb/\\~x|s\s().^*]+$/;
const METADATA_LINE_RE =
  /^(?:capo|tuning|key|tempo|bpm|time signature|chords(?: used)?|strumming(?: pattern)?|difficulty|artist|title|album|author|written by|ccli)\b\s*(?::|-|=|\d|$)/i;
const CHORD_DIAGRAM_RE = /^(?:[A-G](?:#|b)?(?:maj|min|m|dim|aug|sus|add|M|\d)*(?:\/[A-G](?:#|b)?)?\s*[:=-]\s*[xX0-9]{4,7}(?:\s+|$))+$/;
const PURE_INSTRUMENTAL_NOTE_RE = /^\(?\s*(?:instrumental|interlude|solo|break|intro|outro|music only|ad lib|repeat(?:\s+x?\d+)?)\s*\)?$/i;

const SECTION_HEADER_RE =
  /^(?:\[([^\]]+)\]|\(([^)]+)\)|((?:verse|pre[-\s]?chorus|prechorus|chorus|bridge|ending|outro|intro|tag|coda|interlude|instrumental|solo|estrofa|coro|puente|precoro|final|refr[aã]o)(?:\s+\d+)?))\s*:?$/i;

function normalizeSectionHeader(rawLine: string, counters: { verse: number; chorus: number; bridge: number; prechorus: number; other: number }): { header: string; instrumental: boolean } | null {
  const match = SECTION_HEADER_RE.exec(rawLine.trim());
  if (!match) return null;
  const inner = (match[1] ?? match[2] ?? match[3] ?? "").trim();
  if (!inner) return null;

  const numMatch = /(\d+)\s*$/.exec(inner);
  const explicitNum = numMatch ? Number(numMatch[1]) : null;
  const base = inner.replace(/\s*\d+\s*$/, "").trim().toLowerCase();

  if (/^(?:verse|estrofa|estrofe|strofa|v)$/.test(base)) {
    const num = explicitNum ?? (counters.verse += 1);
    return { header: `[Verse ${num}]`, instrumental: false };
  }
  if (/^(?:pre[-\s]?chorus|prechorus|precoro|pr[eé][-\s]?refr[aã]o|pre[-\s]?ritornello|pc)$/.test(base)) {
    counters.prechorus += 1;
    const suffix = explicitNum ? ` ${explicitNum}` : "";
    return { header: `[Pre-Chorus${suffix}]`, instrumental: false };
  }
  if (/^(?:chorus|coro|ritornello|refr[aã]o|c)$/.test(base)) {
    counters.chorus += 1;
    const suffix = explicitNum && explicitNum > 1 ? ` ${explicitNum}` : explicitNum === 1 ? "" : "";
    return { header: `[Chorus${suffix}]`, instrumental: false };
  }
  if (/^(?:bridge|puente|ponte|b)$/.test(base)) {
    counters.bridge += 1;
    const suffix = explicitNum && explicitNum > 1 ? ` ${explicitNum}` : "";
    return { header: `[Bridge${suffix}]`, instrumental: false };
  }
  if (/^(?:ending|outro|tag|coda|final|finale|f)$/.test(base)) {
    return { header: "[Ending]", instrumental: false };
  }
  if (/^(?:intro|instrumental|interlude|solo)$/.test(base)) {
    const label = base === "intro" ? "[Intro]" : "[Other]";
    return { header: label, instrumental: true };
  }
  return null;
}

function stripInlineChordsFromLyricLine(line: string): string {
  // Strip UG [ch]G[/ch] markup and ChordPro [G] / [D/F#] bracketed chords inside lyric lines.
  const withoutChTags = line.replace(/\[ch\](.*?)\[\/ch\]/gi, "");
  const withoutChordBrackets = withoutChTags.replace(/\[([^\]]+)\]/g, (full, inside: string) =>
    isChordToken(inside.trim()) ? "" : full,
  );
  return withoutChordBrackets.replace(/[ \t]{2,}/g, " ").trim();
}

/**
 * Strips chords, guitar tabs, fingering diagrams, and metadata from a chord sheet or UG tab,
 * returning clean section-structured AltPresenter lyrics plus a first-verse preview.
 */
export function cleanChordSheetToLyrics(raw: string): {
  lyrics: string;
  firstVersePreview: string;
  sectionsCount: number;
} {
  const normalized = raw
    .replace(/\r\n?/g, "\n")
    .replace(/\[\/?tab\]/gi, "")
    .replace(/&nbsp;/gi, " ");

  const rawLines = normalized.split("\n");
  const counters = { verse: 0, chorus: 0, bridge: 0, prechorus: 0, other: 0 };

  type SectionBucket = { header: string | null; lines: string[] };
  const buckets: SectionBucket[] = [];
  let current: SectionBucket = { header: null, lines: [] };

  const pushBucket = () => {
    // Trim leading/trailing blank lines inside a section
    const lines = [...current.lines];
    while (lines.length > 0 && lines[0] === "") lines.shift();
    while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
    if (lines.length > 0) {
      buckets.push({ header: current.header, lines });
    }
  };

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (current.lines.length > 0 && current.lines[current.lines.length - 1] !== "") {
        current.lines.push("");
      }
      continue;
    }

    if (GUITAR_TAB_LINE_RE.test(trimmed)) continue;
    if (METADATA_LINE_RE.test(trimmed)) continue;
    if (CHORD_DIAGRAM_RE.test(trimmed)) continue;

    // Check section header before inline chord stripping (so `[Chorus]` isn't treated as a chord `[C]`)
    const section = normalizeSectionHeader(trimmed, counters);
    if (section) {
      pushBucket();
      current = { header: section.header, lines: [] };
      continue;
    }

    if (PURE_INSTRUMENTAL_NOTE_RE.test(trimmed)) continue;

    // Check standalone chord line after stripping [ch]...[/ch] tags (keep text inside [ch] to test!)
    const forChordCheck = trimmed.replace(/\[\/?ch\]/gi, " ").trim();
    if (isChordOnlyLine(forChordCheck)) continue;

    const cleanedLyric = stripInlineChordsFromLyricLine(trimmed);
    if (!cleanedLyric || isChordOnlyLine(cleanedLyric) || PURE_INSTRUMENTAL_NOTE_RE.test(cleanedLyric)) {
      continue;
    }
    current.lines.push(cleanedLyric);
  }
  pushBucket();

  const renderedSections: string[] = [];
  for (const bucket of buckets) {
    const block = bucket.header ? `${bucket.header}\n${bucket.lines.join("\n")}` : bucket.lines.join("\n");
    renderedSections.push(block);
  }

  const lyrics = renderedSections.join("\n\n").trim();
  const firstBucket = buckets[0];
  const previewLines = firstBucket ? firstBucket.lines.filter(Boolean).slice(0, 4) : [];
  const firstVersePreview = previewLines.join("\n");

  return {
    lyrics,
    firstVersePreview,
    sectionsCount: buckets.length,
  };
}

/** Parses Ultimate Guitar's embedded `.js-store[data-content]` JSON into clean lyrics and song metadata. */
export function parseUltimateGuitarStoreJson(rawJson: string, sourceUrl: string | null): LyricsExtractedSong | null {
  try {
    const parsed = JSON.parse(rawJson) as {
      store?: {
        page?: {
          data?: {
            tab?: { song_name?: unknown; artist_name?: unknown };
            tab_view?: { wiki_tab?: { content?: unknown } };
          };
        };
      };
    };
    const data = parsed.store?.page?.data;
    const rawContent = typeof data?.tab_view?.wiki_tab?.content === "string" ? data.tab_view.wiki_tab.content : null;
    if (!rawContent) return null;

    const cleaned = cleanChordSheetToLyrics(rawContent);
    if (!cleaned.lyrics) return null;

    const title = typeof data?.tab?.song_name === "string" && data.tab.song_name.trim() ? data.tab.song_name.trim() : "Untitled Song";
    const artist = typeof data?.tab?.artist_name === "string" && data.tab.artist_name.trim() ? data.tab.artist_name.trim() : null;

    return {
      title,
      artist,
      lyrics: cleaned.lyrics,
      firstVersePreview: cleaned.firstVersePreview,
      sectionsCount: cleaned.sectionsCount,
      sourceUrl,
    };
  } catch {
    return null;
  }
}

const LRC_TIMESTAMP_RE = /\[(?:\d{1,3}:)?\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]\s*/g;

/** Removes `[mm:ss.xx]` LRC timestamps while preserving stanza blank lines. */
export function stripSyncedLrcTimestamps(synced: string): string {
  return synced
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(LRC_TIMESTAMP_RE, "").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function normalizeStanzaKey(lines: string[]): string {
  return lines
    .join(" ")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const HAS_SECTION_HEADER_RE =
  /^\s*\[(?:verse|pre[-\s]?chorus|prechorus|chorus|bridge|ending|outro|intro|estrofa|coro|puente|precoro|final|refr[aã]o)(?:\s+\d+)?\]\s*$/im;

/**
 * Turns plain lyrics into structured AltPresenter sections by detecting repeated stanzas
 * as `[Chorus]` (or `[Pre-Chorus]` / `[Bridge]`) and numbering verses sequentially.
 */
export function structurePlainLyrics(raw: string): {
  lyrics: string;
  firstVersePreview: string;
  sectionsCount: number;
} {
  const normalized = raw.replace(/\r\n?/g, "\n").trim();
  if (!normalized) return { lyrics: "", firstVersePreview: "", sectionsCount: 0 };

  if (HAS_SECTION_HEADER_RE.test(normalized)) {
    return cleanChordSheetToLyrics(normalized);
  }

  let stanzas = normalized
    .split(/\n{2,}/)
    .map((block) =>
      block
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean),
    )
    .filter((lines) => lines.length > 0);

  if (stanzas.length === 1 && stanzas[0]!.length > 8) {
    const allLines = stanzas[0]!;
    stanzas = [];
    for (let i = 0; i < allLines.length; i += 4) {
      stanzas.push(allLines.slice(i, i + 4));
    }
  }

  if (stanzas.length === 0) return { lyrics: "", firstVersePreview: "", sectionsCount: 0 };

  const counts = new Map<string, number>();
  for (const stanza of stanzas) {
    const key = normalizeStanzaKey(stanza);
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  let chorusKey: string | null = null;
  let maxChorusCount = 1;
  for (const [key, count] of counts.entries()) {
    if (count > maxChorusCount) {
      maxChorusCount = count;
      chorusKey = key;
    }
  }

  const labels: string[] = [];
  let verseNum = 0;
  let bridgeNum = 0;
  let seenChorus = false;

  for (let i = 0; i < stanzas.length; i++) {
    const key = normalizeStanzaKey(stanzas[i]!);
    const freq = counts.get(key) ?? 1;
    const nextKey = i + 1 < stanzas.length ? normalizeStanzaKey(stanzas[i + 1]!) : null;

    if (chorusKey && key === chorusKey) {
      seenChorus = true;
      labels.push("[Chorus]");
    } else if (freq >= 2) {
      if (chorusKey && nextKey === chorusKey) {
        labels.push("[Pre-Chorus]");
      } else {
        bridgeNum += 1;
        labels.push(bridgeNum > 1 ? `[Bridge ${bridgeNum}]` : "[Bridge]");
      }
    } else if (seenChorus && chorusKey && nextKey === chorusKey && verseNum >= 2) {
      bridgeNum += 1;
      labels.push(bridgeNum > 1 ? `[Bridge ${bridgeNum}]` : "[Bridge]");
    } else {
      verseNum += 1;
      labels.push(`[Verse ${verseNum}]`);
    }
  }

  const sections = stanzas.map((lines, idx) => `${labels[idx]}\n${lines.join("\n")}`);
  const firstVersePreview = stanzas[0]!.slice(0, 4).join("\n");

  return {
    lyrics: sections.join("\n\n").trim(),
    firstVersePreview,
    sectionsCount: sections.length,
  };
}

/** Maps raw LRCLIB `/api/search` items into deduplicated, structured AltPresenter candidates (capped at `limit`). */
export function mapLrclibItemsToCandidates(items: unknown, limit = 10): LyricsSearchCandidate[] {
  if (!Array.isArray(items)) return [];
  const results: LyricsSearchCandidate[] = [];
  const seen = new Set<string>();

  for (const entry of items) {
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Record<string, unknown>;
    if (rec.instrumental === true) continue;

    const rawPlain = typeof rec.plainLyrics === "string" ? rec.plainLyrics.trim() : "";
    const rawSynced = typeof rec.syncedLyrics === "string" ? stripSyncedLrcTimestamps(rec.syncedLyrics) : "";
    const rawLyrics = rawPlain || rawSynced;
    if (!rawLyrics) continue;

    const structured = structurePlainLyrics(rawLyrics);
    if (!structured.lyrics) continue;

    const title = typeof rec.trackName === "string" && rec.trackName.trim() ? rec.trackName.trim() : "Untitled Song";
    const artist = typeof rec.artistName === "string" && rec.artistName.trim() ? rec.artistName.trim() : "Unknown Artist";
    const album = typeof rec.albumName === "string" && rec.albumName.trim() ? rec.albumName.trim() : null;
    const durationSeconds =
      typeof rec.duration === "number" && Number.isFinite(rec.duration) && rec.duration > 0
        ? Math.round(rec.duration)
        : null;

    const firstLine = (structured.firstVersePreview.split("\n")[0] ?? "").toLowerCase().trim();
    const dedupeKey = `${title.toLowerCase()}|${artist.toLowerCase()}|${firstLine}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    results.push({
      id: typeof rec.id === "number" || typeof rec.id === "string" ? String(rec.id) : `lrc-${results.length + 1}`,
      title,
      artist,
      album,
      durationSeconds,
      lyrics: structured.lyrics,
      firstVersePreview: structured.firstVersePreview,
      sectionsCount: structured.sectionsCount,
      source: "lrclib",
    });

    if (results.length >= limit) break;
  }

  return results;
}

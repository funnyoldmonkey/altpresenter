import type { LyricsExtractedSong, LyricsSearchCandidate, LyricsSearchMode } from "./types/lyrics";
import { chordSheetFromRaw } from "./chord-sheet";

/** Builds the search URL for web lyrics lookup (`+ Lyrics` without duplicating a trailing `"Lyrics"`). */
export function buildWebLyricsSearchUrl(
  _mode: LyricsSearchMode,
  query: string,
  searchBaseUrl = "https://duckduckgo.com/",
): string {
  const trimmed = query.trim();
  const withLyrics = /\blyrics\s*$/i.test(trimmed) ? trimmed : `${trimmed} Lyrics`;
  const sep = searchBaseUrl.includes("?") ? "&" : "?";
  const base = searchBaseUrl.endsWith("/") || searchBaseUrl.includes("?") ? searchBaseUrl : `${searchBaseUrl}/`;
  return `${base}${sep}q=${encodeURIComponent(withLyrics)}`;
}

/** Builds the search URL for title search on Ultimate Guitar or lyric-snippet web search. */
export function buildUltimateGuitarSearchUrl(
  mode: LyricsSearchMode,
  query: string,
  baseUrl = "https://www.ultimate-guitar.com",
): string {
  const trimmed = query.trim();
  if (mode === "title") {
    return `${baseUrl.replace(/\/+$/, "")}/search.php?search_type=title&value=${encodeURIComponent(trimmed)}`;
  }
  return buildWebLyricsSearchUrl("snippet", trimmed);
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

const URL_LINE_RE = /^https?:\/\/\S+$/i;
const SECTION_HEADER_RE =
  /^(?:\[([^\]]+)\]|\(([^)]+)\)|((?:verse|pre[-\s]?chorus|prechorus|chorus|bridge|ending|outro|intro|tag|coda|interlude|instrumental|solo|turnaround|vamp|refrain|reprise|estrofa|coro|puente|precoro|final|refr[aã]o)(?:\s+\d+)?))\s*:?(?:\s*(?:[-–—]\s*)?(?:\([^)]*\)|(?:[x×]\s*\d+|\d+\s*[x×])))*$/i;

function normalizeSectionHeader(rawLine: string, counters: { verse: number; chorus: number; bridge: number; prechorus: number; other: number }): { header: string; instrumental: boolean } | null {
  const match = SECTION_HEADER_RE.exec(rawLine.trim());
  if (!match) return null;
  const rawInner = (match[1] ?? match[2] ?? match[3] ?? "").trim();
  const inner = rawInner.split(/\s*\/\s*/)[0]?.trim() ?? "";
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
  if (/^(?:chorus|coro|ritornello|refr[aã]o|refrain|c)$/.test(base)) {
    counters.chorus += 1;
    const suffix = explicitNum && explicitNum > 1 ? ` ${explicitNum}` : explicitNum === 1 ? "" : "";
    return { header: `[Chorus${suffix}]`, instrumental: false };
  }
  if (/^(?:bridge|vamp|puente|ponte|b)$/.test(base)) {
    counters.bridge += 1;
    const suffix = explicitNum && explicitNum > 1 ? ` ${explicitNum}` : "";
    return { header: `[Bridge${suffix}]`, instrumental: false };
  }
  if (/^(?:ending|outro|reprise|tag|coda|final|finale|f)$/.test(base)) {
    return { header: "[Ending]", instrumental: false };
  }
  if (/^(?:intro|instrumental|interlude|solo|turnaround)$/.test(base)) {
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
  const normalized = decodeHtmlEntities(raw)
    .replace(/\r\n?/g, "\n")
    .replace(/\[\/?tab\]/gi, "");

  const rawLines = normalized.split("\n");
  const counters = { verse: 0, chorus: 0, bridge: 0, prechorus: 0, other: 0 };

  type SectionBucket = { header: string | null; instrumental: boolean; lines: string[] };
  const buckets: SectionBucket[] = [];
  let current: SectionBucket = { header: null, instrumental: false, lines: [] };

  const pushBucket = () => {
    if (current.instrumental) return;
    // Trim leading/trailing blank lines inside a section
    const lines = [...current.lines];
    while (lines.length > 0 && lines[0] === "") lines.shift();
    while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
    if (lines.length > 0) {
      buckets.push({ header: current.header, instrumental: false, lines });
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

    if (URL_LINE_RE.test(trimmed)) continue;
    if (GUITAR_TAB_LINE_RE.test(trimmed)) continue;
    if (METADATA_LINE_RE.test(trimmed)) continue;
    if (CHORD_DIAGRAM_RE.test(trimmed)) continue;

    // Check section header before inline chord stripping (so `[Chorus]` isn't treated as a chord `[C]`)
    const section = normalizeSectionHeader(trimmed, counters);
    if (section) {
      pushBucket();
      current = { header: section.header, instrumental: section.instrumental, lines: [] };
      continue;
    }

    if (PURE_INSTRUMENTAL_NOTE_RE.test(trimmed)) continue;

    // Skip `[ch]` lines that contain only chord markup/separators/repeat markers.
    if (/\[ch\][\s\S]*?\[\/ch\]/i.test(trimmed)) {
      const remainder = trimmed
        .replace(/\[ch\][\s\S]*?\[\/ch\]/gi, " ")
        .replace(/(?:x\d+|\d+x|[|/\\(),.\-\s])/gi, "");
      if (remainder.length === 0) continue;
    }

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

  if (buckets.some((bucket) => bucket.header !== null)) {
    while (buckets.length > 0 && buckets[0]!.header === null) {
      buckets.shift();
    }
  }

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
      chordSheet: chordSheetFromRaw(rawContent),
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

const VOCAL_INTERJECTIONS = new Set([
  "oh",
  "ooh",
  "oooh",
  "yeah",
  "yea",
  "hey",
  "woah",
  "whoa",
  "mm",
  "mmm",
  "uh",
  "ah",
  "aah",
  "la",
  "na",
  "eh",
  "hm",
  "hmm",
]);

type StanzaSignature = {
  tokens: string[];
  tokenSet: Set<string>;
  exactKey: string;
  adlibScore: number;
};

function buildStanzaSignature(lines: readonly string[]): StanzaSignature {
  const joined = lines.join(" ");
  const withoutParens = joined.replace(/\([^)]*\)/g, " ");
  const source = withoutParens.replace(/[^a-z0-9]/gi, "").length > 0 ? withoutParens : joined;
  const rawWords = source
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const tokens: string[] = [];
  let adlibCount = 0;
  for (const w of rawWords) {
    if (VOCAL_INTERJECTIONS.has(w)) adlibCount += 1;
    else tokens.push(w);
  }
  const finalTokens = tokens.length > 0 ? tokens : rawWords;
  return {
    tokens: finalTokens,
    tokenSet: new Set(finalTokens),
    exactKey: finalTokens.join(" "),
    adlibScore: adlibCount + (joined.length - source.length > 0 ? 1 : 0),
  };
}

function areStanzasSimilar(a: StanzaSignature, b: StanzaSignature): boolean {
  if (!a.exactKey || !b.exactKey) return false;
  if (a.exactKey === b.exactKey) return true;

  const minLen = Math.min(a.tokens.length, b.tokens.length);
  const maxLen = Math.max(a.tokens.length, b.tokens.length);
  if (minLen === 0 || maxLen === 0) return false;
  const lengthRatio = minLen / maxLen;
  if (lengthRatio < 0.55) return false;

  let intersection = 0;
  const smaller = a.tokenSet.size <= b.tokenSet.size ? a.tokenSet : b.tokenSet;
  const larger = a.tokenSet.size <= b.tokenSet.size ? b.tokenSet : a.tokenSet;
  for (const tok of smaller) {
    if (larger.has(tok)) intersection += 1;
  }
  const union = a.tokenSet.size + b.tokenSet.size - intersection;
  const jaccard = union > 0 ? intersection / union : 0;
  if (jaccard >= 0.68) return true;

  const overlap = smaller.size > 0 ? intersection / smaller.size : 0;
  return overlap >= 0.8 && smaller.size >= 5;
}

const HAS_SECTION_HEADER_RE =
  /^\s*\[(?:verse|pre[-\s]?chorus|prechorus|chorus|bridge|ending|outro|intro|estrofa|coro|puente|precoro|final|refr[aã]o)(?:\s+\d+)?\]\s*$/im;

/**
 * Turns plain lyrics into structured AltPresenter sections by clustering repeated stanzas
 * (ignoring minor ad-lib variations and collapsing consecutive vamp repeats), distinguishing
 * `[Verse N]`, `[Pre-Chorus]`, `[Chorus]`, and `[Bridge]` by song structure.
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

  const signatures = stanzas.map(buildStanzaSignature);
  const clusterRepresentatives: StanzaSignature[] = [];
  const stanzaClusters: number[] = [];

  for (let i = 0; i < signatures.length; i++) {
    const sig = signatures[i]!;
    let matchedCluster = -1;
    for (let c = 0; c < clusterRepresentatives.length; c++) {
      if (areStanzasSimilar(sig, clusterRepresentatives[c]!)) {
        matchedCluster = c;
        break;
      }
    }
    if (matchedCluster === -1) {
      matchedCluster = clusterRepresentatives.length;
      clusterRepresentatives.push(sig);
    }
    stanzaClusters.push(matchedCluster);
  }

  // Collapse back-to-back repeats of the same stanza (common in live worship bridge/chorus vamps).
  type StanzaRun = { clusterId: number; lines: string[]; totalInRun: number };
  const runs: StanzaRun[] = [];
  for (let i = 0; i < stanzas.length; i++) {
    const clusterId = stanzaClusters[i]!;
    const lines = stanzas[i]!;
    const sig = signatures[i]!;
    const prevRun = runs[runs.length - 1];
    if (prevRun && prevRun.clusterId === clusterId) {
      prevRun.totalInRun += 1;
      const prevSig = buildStanzaSignature(prevRun.lines);
      if (sig.adlibScore < prevSig.adlibScore || (sig.adlibScore === prevSig.adlibScore && lines.length > prevRun.lines.length)) {
        prevRun.lines = lines;
      }
    } else {
      runs.push({ clusterId, lines, totalInRun: 1 });
    }
  }

  type ClusterStats = {
    clusterId: number;
    distinctVisits: number;
    totalCount: number;
    firstRunIdx: number;
    lastRunIdx: number;
  };
  const statsMap = new Map<number, ClusterStats>();
  runs.forEach((run, runIdx) => {
    const existing = statsMap.get(run.clusterId);
    if (existing) {
      existing.distinctVisits += 1;
      existing.totalCount += run.totalInRun;
      existing.lastRunIdx = runIdx;
    } else {
      statsMap.set(run.clusterId, {
        clusterId: run.clusterId,
        distinctVisits: 1,
        totalCount: run.totalInRun,
        firstRunIdx: runIdx,
        lastRunIdx: runIdx,
      });
    }
  });

  // Identify the primary Chorus cluster by distinct visits & structural position (first half + span across song).
  const candidateClusters = [...statsMap.values()].filter(
    (s) => s.distinctVisits >= 2 || (s.totalCount >= 2 && s.firstRunIdx <= Math.ceil(runs.length * 0.5)),
  );
  let chorusCluster: number | null = null;
  if (candidateClusters.length > 0) {
    const halfThreshold = Math.max(1, Math.floor(runs.length * 0.5));
    candidateClusters.sort((a, b) => {
      const aEarlyBonus = a.firstRunIdx <= halfThreshold ? 1 : 0;
      const bEarlyBonus = b.firstRunIdx <= halfThreshold ? 1 : 0;
      const aScore = a.distinctVisits * 10 + aEarlyBonus * 6 + (a.lastRunIdx - a.firstRunIdx);
      const bScore = b.distinctVisits * 10 + bEarlyBonus * 6 + (b.lastRunIdx - b.firstRunIdx);
      if (bScore !== aScore) return bScore - aScore;
      return a.firstRunIdx - b.firstRunIdx;
    });
    chorusCluster = candidateClusters[0]!.clusterId;
  }

  // Detect a coupled two-stanza Chorus pair (e.g., `After all I've seen` always followed by `Overwhelming grace`):
  // Part B must immediately follow Part A on both of Part A's first two appearances and rarely stand alone.
  let coupledChorusFollower: number | null = null;
  if (chorusCluster !== null) {
    const chorusIndices = runs
      .map((r, idx) => (r.clusterId === chorusCluster ? idx : -1))
      .filter((idx) => idx >= 0);
    if (chorusIndices.length >= 2) {
      const firstFollower = runs[chorusIndices[0]! + 1]?.clusterId;
      const secondFollower = runs[chorusIndices[1]! + 1]?.clusterId;
      if (
        firstFollower !== undefined &&
        firstFollower !== chorusCluster &&
        firstFollower === secondFollower
      ) {
        const pairCount = chorusIndices.filter((idx) => runs[idx + 1]?.clusterId === firstFollower).length;
        const followerStats = statsMap.get(firstFollower);
        if (
          followerStats &&
          pairCount >= 2 &&
          pairCount / chorusIndices.length >= 0.65 &&
          pairCount / followerStats.distinctVisits >= 0.75
        ) {
          coupledChorusFollower = firstFollower;
        }
      }
    }
  }

  // Combine coupled two-stanza Chorus runs cleanly into one multi-slide Chorus run.
  const finalRuns: StanzaRun[] = [];
  for (let i = 0; i < runs.length; i++) {
    const run = runs[i]!;
    const next = runs[i + 1];
    if (
      chorusCluster !== null &&
      coupledChorusFollower !== null &&
      run.clusterId === chorusCluster &&
      next?.clusterId === coupledChorusFollower
    ) {
      finalRuns.push({
        clusterId: chorusCluster,
        lines: [...run.lines, "", ...next.lines],
        totalInRun: run.totalInRun + next.totalInRun,
      });
      i += 1;
    } else {
      finalRuns.push(run);
    }
  }

  const chorusFirstIdx =
    chorusCluster !== null ? finalRuns.findIndex((r) => r.clusterId === chorusCluster) : -1;
  const chorusSecondIdx =
    chorusCluster !== null && chorusFirstIdx >= 0
      ? finalRuns.findIndex((r, idx) => idx > chorusFirstIdx && r.clusterId === chorusCluster)
      : -1;

  // Map recurring non-chorus clusters consistently to `[Pre-Chorus]` or `[Bridge]`.
  const recurringClusterRole = new Map<number, string>();
  let bridgeTypeCount = 0;
  for (const [clusterId, stats] of statsMap.entries()) {
    if (clusterId === chorusCluster || clusterId === coupledChorusFollower) continue;
    if (stats.distinctVisits < 2 && stats.totalCount < 2) continue;
    const indices = finalRuns.map((r, idx) => (r.clusterId === clusterId ? idx : -1)).filter((idx) => idx >= 0);
    const precedesChorus =
      chorusCluster !== null && indices.some((idx) => finalRuns[idx + 1]?.clusterId === chorusCluster);
    const firstIdx = indices[0] ?? stats.firstRunIdx;
    const isBeforeSecondChorus = chorusSecondIdx >= 0 ? firstIdx < chorusSecondIdx : true;
    if (precedesChorus && chorusFirstIdx >= 0 && firstIdx < chorusFirstIdx && isBeforeSecondChorus) {
      recurringClusterRole.set(clusterId, "[Pre-Chorus]");
    } else {
      bridgeTypeCount += 1;
      recurringClusterRole.set(clusterId, bridgeTypeCount > 1 ? `[Bridge ${bridgeTypeCount}]` : "[Bridge]");
    }
  }

  const labels: string[] = [];
  let verseNum = 0;
  let seenChorusCount = 0;

  for (let i = 0; i < finalRuns.length; i++) {
    const run = finalRuns[i]!;
    const nextRun = i + 1 < finalRuns.length ? finalRuns[i + 1]! : null;
    const recurringLabel = recurringClusterRole.get(run.clusterId);

    if (chorusCluster !== null && run.clusterId === chorusCluster) {
      seenChorusCount += 1;
      labels.push("[Chorus]");
    } else if (recurringLabel) {
      labels.push(recurringLabel);
    } else if (
      chorusCluster !== null &&
      seenChorusCount >= 2 &&
      nextRun?.clusterId === chorusCluster
    ) {
      bridgeTypeCount += 1;
      labels.push(bridgeTypeCount > 1 ? `[Bridge ${bridgeTypeCount}]` : "[Bridge]");
    } else {
      verseNum += 1;
      labels.push(`[Verse ${verseNum}]`);
    }
  }

  const sections = finalRuns.map((run, idx) => `${labels[idx]}\n${run.lines.join("\n")}`);
  const firstVersePreview = finalRuns[0]!.lines.filter(Boolean).slice(0, 4).join("\n");

  return {
    lyrics: sections.join("\n\n").trim(),
    firstVersePreview,
    sectionsCount: sections.length,
  };
}

const NAMED_HTML_ENTITIES: Record<string, string> = {
  quot: '"',
  apos: "'",
  rsquo: "'",
  lsquo: "'",
  ldquo: '"',
  rdquo: '"',
  mdash: "—",
  ndash: "–",
  hellip: "…",
  lt: "<",
  gt: ">",
  amp: "&",
  nbsp: " ",
};

/** Decodes standard HTML named, decimal, and hex entities used inside embedded UG JSON attributes. */
export function decodeHtmlEntities(raw: string): string {
  return raw.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (full, entity: string) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    if (entity.startsWith("#")) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    return NAMED_HTML_ENTITIES[entity.toLowerCase()] ?? full;
  });
}

/** Extracts and HTML-decodes Ultimate Guitar's `.js-store` `data-content` JSON from raw HTML. */
export function extractUltimateGuitarStoreJsonFromHtml(html: string): string | null {
  const match =
    /<div\b[^>]*class="[^"]*\bjs-store\b[^"]*"[^>]*\bdata-content="([^"]+)"/i.exec(html) ??
    /<div\b[^>]*\bdata-content="([^"]+)"[^>]*class="[^"]*\bjs-store\b[^"]*"/i.exec(html);
  if (!match?.[1]) return null;
  return decodeHtmlEntities(match[1]);
}

type UgRawResult = {
  id?: unknown;
  song_name?: unknown;
  artist_name?: unknown;
  type?: unknown;
  marketing_type?: unknown;
  version?: unknown;
  rating?: unknown;
  votes?: unknown;
  tab_url?: unknown;
};

function isBetterUgVersion(next: LyricsSearchCandidate, prev: LyricsSearchCandidate): boolean {
  const nextVotes = next.votes ?? -1;
  const prevVotes = prev.votes ?? -1;
  if (nextVotes !== prevVotes) return nextVotes > prevVotes;
  const nextRating = next.rating ?? -1;
  const prevRating = prev.rating ?? -1;
  if (nextRating !== prevRating) return nextRating > prevRating;
  const nextVer = next.version ?? Number.MAX_SAFE_INTEGER;
  const prevVer = prev.version ?? Number.MAX_SAFE_INTEGER;
  return nextVer < prevVer;
}

/**
 * Parses Ultimate Guitar search `.js-store` JSON into community Chords results,
 * keeping the highest-voted / top-rated version per Song + Artist (Option A) in relevance order.
 */
export function parseUltimateGuitarSearchResults(storeJson: string, limit = 10): LyricsSearchCandidate[] {
  try {
    const parsed = JSON.parse(storeJson) as {
      store?: { page?: { data?: { results?: unknown } } };
    };
    const rawResults = parsed.store?.page?.data?.results;
    if (!Array.isArray(rawResults)) return [];

    const orderKeys: string[] = [];
    const bestByGroup = new Map<string, LyricsSearchCandidate>();

    for (const entry of rawResults) {
      if (!entry || typeof entry !== "object") continue;
      const item = entry as UgRawResult;
      if (item.type !== "Chords" || item.marketing_type) continue;

      const title = typeof item.song_name === "string" ? item.song_name.trim() : "";
      const tabUrl = typeof item.tab_url === "string" ? item.tab_url.trim() : "";
      if (!title || !tabUrl) continue;

      const artist =
        typeof item.artist_name === "string" && item.artist_name.trim() ? item.artist_name.trim() : "Unknown Artist";
      const version = typeof item.version === "number" && Number.isFinite(item.version) ? item.version : null;
      const rating =
        typeof item.rating === "number" && Number.isFinite(item.rating) && item.rating > 0
          ? Math.round(item.rating * 10) / 10
          : null;
      const votes = typeof item.votes === "number" && Number.isFinite(item.votes) && item.votes >= 0 ? item.votes : null;
      const id =
        typeof item.id === "number" || typeof item.id === "string" ? String(item.id) : `ug-${orderKeys.length + 1}`;

      const candidate: LyricsSearchCandidate = {
        id,
        title,
        artist,
        version,
        rating,
        votes,
        tabUrl,
        source: "ultimate-guitar",
      };

      const groupKey = `${title.toLowerCase()}|${artist.toLowerCase()}`;
      const existing = bestByGroup.get(groupKey);
      if (!existing) {
        orderKeys.push(groupKey);
        bestByGroup.set(groupKey, candidate);
      } else if (isBetterUgVersion(candidate, existing)) {
        bestByGroup.set(groupKey, candidate);
      }
    }

    const out: LyricsSearchCandidate[] = [];
    for (const key of orderKeys) {
      const winner = bestByGroup.get(key);
      if (winner) out.push(winner);
      if (out.length >= limit) break;
    }
    return out;
  } catch {
    return [];
  }
}

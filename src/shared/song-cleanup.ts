/**
 * The song editor's Cleanup (owner, 2026-12-19, v1.0.28): lyrics from chord and lyric sites made fit for slides, by rule
 * — no AI. Punctuation goes (an apostrophe or hyphen stays only inside a word: `'Cause` → `Cause`, `lovin'` → `lovin`,
 * `It's`, `Spirit-filled`); performance notes go (`(x2)`, `Repeat chorus`, a bare `CHORUS`, a header with no lines);
 * a word split by a dash for a chord change is joined when the joined word is one an installed Bible writes
 * (`Je - sus` → `Jesus`, `a - [C]lone` → `a[C]lone`). Chords are never touched, a chord line's chords never dropped,
 * and repeated sections are left as written. Pure, so it is tested without the app.
 */
import type { Locale } from "./constants";
import { CHORD_PATTERN, headerLineFlags, isSectionLabel } from "./song-text";

/** What Cleanup changed, for its toast. */
export type CleanupReport = {
  punctuation: number;
  /** Lines that were notes, or a note at a sung line's end. */
  notes: number;
  /** Headers left with no lines («[Chorus]» written as «sing the chorus again»), by name. */
  emptySections: string[];
  joined: { from: string; to: string }[];
};

export type CleanupResult = { lyrics: string; report: CleanupReport; changed: boolean };

type Section = { header: string | null; lines: string[] };

const ESCAPE = "\\";
const LETTER = /\p{L}/u;
const DASHES = "-\u2013\u2014";
const APOSTROPHES = "'\u2019\u2018`\u00b4";
/** Marks a lyric does not need on a slide (owner): sentence punctuation, quotes, ellipses, Spanish openers. */
const DROPPED = new Set([..."\uff0c,.!?;:\"\u201c\u201d\u201e\u00ab\u00bb\u2026\u00bf\u00a1"]);

/* ---------------------------------------------------------------------------
 * The text ↔ sections
 * ------------------------------------------------------------------------ */

function splitSections(lyrics: string, locale: Locale): Section[] {
  const raw = lyrics.replace(/\r\n?/g, "\n").split("\n");
  const flags = headerLineFlags(lyrics, locale);
  const out: Section[] = [];
  let current: Section | null = null;
  raw.forEach((line, index) => {
    if (flags[index]) {
      current = { header: line.trim(), lines: [] };
      out.push(current);
      return;
    }
    if (!current) {
      if (line.trim() === "") return;
      current = { header: null, lines: [] };
      out.push(current);
    }
    current.lines.push(line.trimEnd());
  });
  return out;
}

/** Blank lines at a section's ends dropped, runs of them one (a slide break is one blank line). */
function tidy(lines: readonly string[]): string[] {
  const out: string[] = [];
  for (const line of lines) {
    if (line.trim() === "") {
      if (out.length > 0 && out[out.length - 1] !== "") out.push("");
    } else out.push(line);
  }
  while (out.length > 0 && out[out.length - 1] === "") out.pop();
  return out;
}

function joinSections(sections: readonly Section[]): string {
  return sections
    .map((section) => [...(section.header !== null ? [section.header] : []), ...tidy(section.lines)].join("\n"))
    .filter((text) => text !== "")
    .join("\n\n");
}

/* ---------------------------------------------------------------------------
 * Words, outside the chords
 * ------------------------------------------------------------------------ */

/** A line's escape and its words-and-chords, so a rule works on the words only. */
function parts(line: string): { escape: string; segments: { chord: boolean; text: string }[] } {
  const escape = line.startsWith(ESCAPE) ? ESCAPE : "";
  const body = line.slice(escape.length);
  const segments: { chord: boolean; text: string }[] = [];
  let last = 0;
  for (const match of body.matchAll(new RegExp(CHORD_PATTERN.source, "g"))) {
    if (match.index > last) segments.push({ chord: false, text: body.slice(last, match.index) });
    segments.push({ chord: true, text: match[0] });
    last = match.index + match[0].length;
  }
  if (last < body.length) segments.push({ chord: false, text: body.slice(last) });
  return { escape, segments };
}

/** A line's words alone: no chords, no escape. */
function wordsOf(line: string): string {
  return parts(line)
    .segments.filter((segment) => !segment.chord)
    .map((segment) => segment.text)
    .join("");
}

const hasChords = (line: string) => parts(line).segments.some((segment) => segment.chord);

/** A chord line's chords alone, a space between each. */
function chordsOnly(line: string): string {
  const { escape, segments } = parts(line);
  return (
    escape +
    segments
      .filter((segment) => segment.chord)
      .map((segment) => segment.text)
      .join(" ")
  );
}

/* ---------------------------------------------------------------------------
 * Punctuation
 * ------------------------------------------------------------------------ */

/** A line without the punctuation a slide does not need: sentence marks and quotes go; an apostrophe or a hyphen stays
 *  only inside a word (`It's`, `Spirit-filled`), so `'Cause` and `lovin'` lose theirs; a dash between words becomes a
 *  space. Chords are never touched. Returns the line and how many marks went. */
export function stripPunctuation(line: string): { line: string; removed: number } {
  let removed = 0;
  const { escape, segments } = parts(line);
  const rewritten = segments
    .map((segment) => {
      if (segment.chord) return segment.text;
      const text = segment.text;
      let out = "";
      for (let i = 0; i < text.length; i += 1) {
        const c = text[i]!;
        const inside = LETTER.test(text[i - 1] ?? "") && LETTER.test(text[i + 1] ?? "");
        if (DROPPED.has(c)) removed += 1;
        else if (DASHES.includes(c) || APOSTROPHES.includes(c)) {
          if (inside && (c === "-" || APOSTROPHES.includes(c))) out += c;
          else {
            removed += 1;
            if (DASHES.includes(c)) out += " ";
          }
        } else out += c;
      }
      return out.replace(/\(\s*\)/g, "");
    })
    .join("");
  if (removed === 0) return { line, removed };
  return { line: escape + rewritten.replace(/[ \t]{2,}/g, " ").trim(), removed };
}

/* ---------------------------------------------------------------------------
 * Notes
 * ------------------------------------------------------------------------ */

const SECTION = "chorus|verse|bridge|pre-?chorus|refrain|tag|ending|outro|intro|coda|hook|vamp|interlude|instrumental";
const COUNT = "(?:x|\u00d7)\\s?\\d+|\\d+\\s?(?:x|\u00d7|times)";
/** A whole line that is a note, not sung: «2x», «Repeat», «Repeat chorus», «To bridge», «Chorus x2», «Instrumental».
 *  «Repeat the sounding joy» is a lyric: after «repeat» only a section, a count or «all» makes a note. */
const NOTE_ONLY = new RegExp(
  `^(?:(?:repeat|rpt)(?:\\s+(?:the\\s+)?(?:(?:last\\s+)?(?:${SECTION}|line|lines|all|${COUNT})|\\d+(?:st|nd|rd|th)\\s+(?:${SECTION}))\\b.*)?` +
    `|${COUNT}` +
    `|(?:(?:back\\s+)?to|go\\s+to|then)\\s+(?:the\\s+)?(?:${SECTION})\\b.*` +
    `|(?:${SECTION})(?:\\s*\\d+)?(?:\\s*(?:${COUNT}))?` +
    `|solo|music|break|ad[\\s-]?lib|fine|fade(?:\\s+out)?)$`,
  "i",
);
/** «(x2)», «[Repeat]», « 2x» at the end of a sung line. */
const TRAILING_NOTE = new RegExp(
  `\\s*(?:[([{]\\s*(?:${COUNT}|repeat(?:\\s+[^)\\]}]*)?)\\s*[)\\]}]|\\s(?:${COUNT}))\\s*$`,
  "i",
);

/** Whether a line's words are a note and nothing else (brackets, a colon and closing marks aside). */
export function isNoteLine(line: string, locale: Locale): boolean {
  let core = wordsOf(line).trim();
  const wrapped = /^[([{]\s*(.*?)\s*[)\]}]$/.exec(core);
  if (wrapped) core = wrapped[1]!;
  core = core.replace(/[:.!]+$/, "").trim();
  if (!core || core.split(/\s+/).length > 6) return false;
  return NOTE_ONLY.test(core) || isSectionLabel(core, locale);
}

/** A line with its notes gone: `null` when it was nothing but a note, its chords alone when it was a chord line. */
function withoutNotes(line: string, locale: Locale): { line: string | null; note: boolean } {
  if (!wordsOf(line).trim()) return { line, note: false };
  const trimmed = line.replace(TRAILING_NOTE, "").trimEnd();
  const note = trimmed !== line.trimEnd();
  if (!wordsOf(trimmed).trim() || isNoteLine(trimmed, locale)) {
    return { line: hasChords(trimmed) ? chordsOnly(trimmed) : null, note: true };
  }
  return { line: trimmed, note };
}

/* ---------------------------------------------------------------------------
 * Words split for a chord change
 * ------------------------------------------------------------------------ */

const PIECE = "\\p{L}+";
const SEPARATOR = `(?:\\s|\\[[^\\]]*\\])*[${DASHES}]+(?:\\s|\\[[^\\]]*\\])*`;
/** Letters, a dash (spaces and chords around it allowed), letters — as many times as the word was split. */
const SPLIT_WORD = new RegExp(`(?<![\\p{L}${APOSTROPHES}])${PIECE}(?:${SEPARATOR}${PIECE})+(?![\\p{L}${APOSTROPHES}])`, "gu");

/** A split word's pieces and what sits between them. */
function splitPieces(text: string): { pieces: string[]; between: string[] } {
  const pieces: string[] = [];
  const between: string[] = [];
  let gap = "";
  // A chord's letters are not a piece: `a - [C]lone` is «a» and «lone», with « - [C]» between them.
  for (const match of text.matchAll(/(\[[^\]]*\])|(\p{L}+)|([^[\p{L}]+)/gu)) {
    if (match[2] !== undefined) {
      if (pieces.length > 0) between.push(gap);
      pieces.push(match[2]);
      gap = "";
    } else gap += match[0];
  }
  return { pieces, between };
}

/** The words Cleanup would join, lower case: what to look up in the Bibles before it runs. */
export function joinCandidates(lyrics: string): string[] {
  const out = new Set<string>();
  for (const line of lyrics.replace(/\r\n?/g, "\n").split("\n")) {
    for (const match of line.matchAll(SPLIT_WORD)) {
      const { pieces } = splitPieces(match[0]);
      out.add(pieces.join("").toLowerCase());
      for (let i = 0; i + 1 < pieces.length; i += 1) out.add((pieces[i]! + pieces[i + 1]!).toLowerCase());
    }
  }
  return [...out];
}

/** A line with each split word joined when its letters make a known word; a chord between the pieces stays where it
 *  sat (`Je - [D]sus` → `Je[D]sus`). The whole word first, else neighbouring pieces two by two. */
function joinSplitWords(line: string, known: ReadonlySet<string>, joined: CleanupReport["joined"]): string {
  return line.replace(SPLIT_WORD, (text) => {
    const { pieces, between } = splitPieces(text);
    const chords = (gap: string) => (gap.match(/\[[^\]]*\]/g) ?? []).join("");
    const whole = pieces.join("");
    if (known.has(whole.toLowerCase())) {
      joined.push({ from: text.replace(/\[[^\]]*\]/g, "").replace(/\s+/g, " "), to: whole });
      return pieces.map((piece, i) => (i === 0 ? piece : chords(between[i - 1]!) + piece)).join("");
    }
    let out = pieces[0]!;
    let previous = pieces[0]!;
    for (let i = 1; i < pieces.length; i += 1) {
      const pair = previous + pieces[i]!;
      if (known.has(pair.toLowerCase())) {
        joined.push({ from: `${previous} - ${pieces[i]}`, to: pair });
        out += chords(between[i - 1]!) + pieces[i]!;
        previous = pair;
      } else {
        out += between[i - 1]! + pieces[i]!;
        previous = pieces[i]!;
      }
    }
    return out;
  });
}

/* ---------------------------------------------------------------------------
 * Cleanup
 * ------------------------------------------------------------------------ */

/** What a header names, for the toast. */
const headerName = (header: string) => header.replace(/^\[|\]$/g, "").trim();

/**
 * The lyrics cleaned up. `knownWords`: the words an installed Bible writes, of those `joinCandidates` asked about —
 * with none (no Bible installed), split words stay split. An already clean song comes back exactly as typed.
 */
export function cleanupLyrics(lyrics: string, locale: Locale, knownWords: readonly string[] = []): CleanupResult {
  const known = new Set(knownWords.map((word) => word.toLowerCase()));
  const report: CleanupReport = { punctuation: 0, notes: 0, emptySections: [], joined: [] };
  const sections = splitSections(lyrics, locale).map((section) => ({
    header: section.header,
    lines: section.lines.flatMap((line) => {
      if (line.trim() === "") return [line];
      const joinedLine = joinSplitWords(line, known, report.joined);
      const { line: kept, note } = withoutNotes(joinedLine, locale);
      if (note) report.notes += 1;
      if (kept === null) return [];
      const clean = stripPunctuation(kept);
      report.punctuation += clean.removed;
      return [clean.line];
    }),
  }));
  const kept = sections.filter((section) => {
    if (section.header === null || tidy(section.lines).length > 0) return true;
    report.emptySections.push(headerName(section.header));
    return false;
  });
  const changed = report.punctuation + report.notes + report.emptySections.length + report.joined.length > 0;
  return { lyrics: changed ? joinSections(kept) : lyrics, report, changed };
}

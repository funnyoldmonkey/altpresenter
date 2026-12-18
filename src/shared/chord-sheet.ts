import { decodeHtmlEntities } from "./lyrics-cleaner";

/**
 * The Worship Team's chord sheets (owner, 2026-12-18): what a chord page wrote — chord lines over lyric lines, section
 * headers, capo notes — kept as text, in the columns it came in, so a fixed-width font puts every chord over its
 * syllable. Changing the key rewrites only the chord names, each at its own column.
 */

const CHORD_RE = /^([A-G])([#b♯♭]?)(.*?)(?:\/([A-G])([#b♯♭]?))?$/;

/**
 * What a chord sheet writes after a chord's root, every way a chord page spells it (2026-12-18, «Tono sa Pagdayeg»):
 * the qualities (`m`, `maj`, `M`, `-`, `Δ`, `dim`, `°`, `ø`, `aug`, `+`, `sus`, `add`, `alt`), the extensions, the
 * altered ones (`7#9`, `7b9`, `m7-5`, `9#11`, `13b9`), the bracketed ones (`7(b9)`, `m(maj7)`, `(add9)`) and `6/9`. Lyrics
 * Finder's cleaner keeps its own, narrower recognizer: this one is only the Team's sheets.
 */
const QUALITY = String.raw`(?:6\/9|\/maj7|o(?=\d)|maj|Maj|MAJ|min|dim|aug|sus|add|alt|no3|omit|m|M|\u0394|\u25b3|\u00b0|\u00f8|\u00d8|\+|-|[#b\u266f\u266d+\-]?(?:13|11|9|7|6|5|4|2)|\((?:[#b\u266f\u266d+\-]?\d{1,2}|maj7?|M7|add\d{1,2}|sus\d?|no3|omit\d)(?:[,\s]?(?:[#b\u266f\u266d+\-]?\d{1,2}|maj7?|M7|add\d{1,2}|sus\d?))*\))*`;
const NOTE = String.raw`[A-G][#b\u266f\u266d]?`;
const SHEET_CHORD_RE = new RegExp(String.raw`^${NOTE}${QUALITY}(?:\/${NOTE})?$`);
/** A chord inside its marks: `(G)`, `[D/F#]`, `G*`, `|Em|`, `C,`. */
const MARKED_CHORD_RE = new RegExp(String.raw`^([(\[{|"'*]*)(${NOTE}${QUALITY}(?:\/${NOTE})?)([)\]}|*,.;:!?"'~]*)$`);
/** What sits on a chord line without being a chord: bars, repeats, rests, slashes, dashes, arrows. */
const CHART_MARK_RE = /^(?:[|/\\\-.~:%>]+|N\.?C\.?|x\s?\d+|\d+\s?x|\(\s*x?\d+x?\s*\)|\[\s*x?\d+x?\s*\]|\(?(?:x|\u00d7)\d+\)?|\d+)$/i;
/** A label in front of a chord line: `Intro:`, `[Chorus]`, `Verse 2:`, `(Instrumental)`. */
const LINE_LABEL_RE =
  /^\s*(?:\[[^\]]+\]|\([A-Za-z][A-Za-z\- ]{0,24}(?:\s*\d+)?\)|[A-Za-z][A-Za-z\- ]{0,24}(?:\s*\d+)?\s*:|(?:intro|verse|pre-?chorus|chorus|bridge|outro|interlude|instrumental|tag|ending|coda|refrain|solo|hook|turnaround|vamp)(?:\s*\d+)?)\s+/i;
/** A note after a chord line's chords: `(repeat)`, `(2x)`, `(to chorus)`. */
const LINE_NOTE_RE = /\s+\([^()]*\)\s*$/;

/** Whether a token is a chord a sheet writes, marks around it allowed (`(Bm11)`, `G#m7-5`, `F#7#9`, `E7(b9)`). */
export function isSheetChord(token: string): boolean {
  return MARKED_CHORD_RE.test(token);
}

function isChordOrMark(token: string): "chord" | "mark" | null {
  if (isSheetChord(token)) return "chord";
  if (CHART_MARK_RE.test(token)) return "mark";
  // `G|D`, `G-D`, `G/D/Em`: chords joined without spaces.
  const parts = token.split(/[|]+|(?<=[A-Za-z0-9#)])-(?=[A-G])|\.{2,}/).filter(Boolean);
  if (parts.length > 1 && parts.every((part) => isSheetChord(part) || CHART_MARK_RE.test(part))) return "chord";
  return null;
}
const SHARPS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;
const FLATS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"] as const;
const NATURAL: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function noteIndex(letter: string, accidental: string): number {
  const base = NATURAL[letter] ?? 0;
  const sharp = accidental === "#" || accidental === "\u266f";
  const flat = accidental === "b" || accidental === "\u266d";
  return (base + (sharp ? 1 : flat ? -1 : 0) + 12) % 12;
}

function noteName(index: number, flats: boolean): string {
  const at = ((index % 12) + 12) % 12;
  return (flats ? FLATS : SHARPS)[at]!;
}

/** How each key is written, as musicians write it: Ab, Bb and Eb rather than G#, A# and D#, but F# major and C#
 *  minor. */
const MAJOR_KEYS = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"] as const;
const MINOR_KEYS = ["Cm", "C#m", "Dm", "Ebm", "Em", "Fm", "F#m", "Gm", "G#m", "Am", "Bbm", "Bm"] as const;

/** A key (`G`, `Em`) `semitones` away, spelled the usual way. */
export function transposeKey(key: string, semitones: number): string {
  const match = /^([A-G])([#b]?)(m?)$/.exec(key);
  if (!match) return key;
  const index = noteIndex(match[1]!, match[2]!) + Math.round(semitones);
  return (match[3] ? MINOR_KEYS : MAJOR_KEYS)[((index % 12) + 12) % 12]!;
}

/** Whether chords in `key` are written with flats. */
export function keyUsesFlats(key: string | null): boolean | undefined {
  if (!key) return undefined;
  return /^[A-G]b/.test(key) || ["F", "Dm", "Gm", "Cm", "Fm"].includes(key);
}

/** One chord `semitones` up (or down), its quality and bass kept: `D/F#` +2 is `E/G#`. Spelled with flats when
 *  `flats` says so (the key's way), else the way the chord was written. Anything that is not a chord comes back as
 *  it was. */
export function transposeChord(chord: string, semitones: number, flatsInKey?: boolean): string {
  const step = ((Math.round(semitones) % 12) + 12) % 12;
  const match = CHORD_RE.exec(chord);
  if (step === 0 || !match) return chord;
  const [, root = "", rootAcc = "", quality = "", bass, bassAcc = ""] = match;
  const flats = flatsInKey ?? (rootAcc === "b" || rootAcc === "\u266d" || bassAcc === "b" || bassAcc === "\u266d");
  const moved = noteName(noteIndex(root, rootAcc) + step, flats) + quality;
  return bass ? `${moved}/${noteName(noteIndex(bass, bassAcc) + step, flats)}` : moved;
}

/** Whether a line of a sheet is chords only (drawn in the chords' colour, and the only kind transposed). */
export function isChordLine(line: string): boolean {
  const label = LINE_LABEL_RE.exec(line);
  const rest = label ? line.slice(label[0].length) : line;
  const tokens = rest.replace(LINE_NOTE_RE, "").trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;
  let chords = 0;
  for (const token of tokens) {
    const kind = isChordOrMark(token);
    if (kind === null) return false;
    if (kind === "chord") chords += 1;
  }
  // A lone `A` is a chord (2026-12-18, «Tono sa Pagdayeg»: the A over «krus» was drawn as a lyric): on a sheet, a
  // line that is only the word «a» never happens, an A held over a line's last word does.
  return chords > 0;
}

/** One token of a chord line with its chord (or chords, `G|D`) rewritten and its marks kept. */
function rewriteToken(token: string, rewrite: (chord: string) => string): string {
  const marked = MARKED_CHORD_RE.exec(token);
  if (marked) return marked[1]! + rewrite(marked[2]!) + marked[3]!;
  if (isChordOrMark(token) !== "chord") return token;
  return token.replace(new RegExp(String.raw`${NOTE}${QUALITY}(?:\/${NOTE})?`, "g"), (chord) => (SHEET_CHORD_RE.test(chord) ? rewrite(chord) : chord));
}

/** A chord line with each chord rewritten by `rewrite`, each at the column it had; one that grew pushes the next along
 *  by a space at least, never into it. */
function mapChordLine(line: string, rewrite: (chord: string) => string): string {
  let out = "";
  for (const match of line.matchAll(/\S+/g)) {
    const token = match[0];
    const column = match.index;
    // `(G)`, `G*`, `|`: the chord inside its marks, the marks as they were.
    const moved = rewriteToken(token, rewrite);
    if (out.length < column) out += " ".repeat(column - out.length);
    else if (out.length > 0) out += " ";
    out += moved;
  }
  return out;
}

/** A chord line in another key, each chord at the column it had. */
export function transposeChordLine(line: string, semitones: number, flats?: boolean): string {
  if (Math.round(semitones) % 12 === 0) return line;
  return mapChordLine(line, (chord) => transposeChord(chord, semitones, flats));
}

/**
 * A chord as a beginner plays it (owner, 2026-12-18, Ultimate Guitar's «Simplify»): its root, major or minor —
 * sevenths, extensions, sus, add and the bass note dropped (`Gmaj7` → `G`, `Em7` → `Em`, `Dsus4` → `D`, `D/F#` →
 * `D`). Diminished and augmented stay what they are (`Bm7b5` is `Bdim`). Anything that is not a chord comes back as
 * it was.
 */
export function simplifyChord(chord: string): string {
  const match = CHORD_RE.exec(chord);
  if (!match) return chord;
  const [, root = "", accidental = "", quality = ""] = match;
  const name = root + ({ "\u266f": "#", "\u266d": "b" }[accidental] ?? accidental);
  if (/^(?:dim|\u00b0|o(?![a-z]))/.test(quality) || /^(?:m|min|-)7?\(?[b\u266d-]5/.test(quality) || /^[\u00f8\u00d8]/.test(quality)) return `${name}dim`;
  if (/^(?:aug|\+)/.test(quality)) return `${name}aug`;
  if (/^(?:m(?!aj)|min|-)/.test(quality)) return `${name}m`;
  return name;
}

/** A chord line simplified, each chord at the column it had. */
export function simplifyChordLine(line: string): string {
  return mapChordLine(line, simplifyChord);
}

/** Whether Simplify would change anything in the sheet: with nothing to simplify, the button does nothing. */
export function canSimplify(sheet: string): boolean {
  return sheet.split("\n").some((line) => isChordLine(line) && simplifyChordLine(line) !== mapChordLine(line, (chord) => chord));
}

/** A ChordPro line (`[G]Amazing [D/F#]grace`) as a chord line over a lyric line, the way the sheets are kept. */
function inlineToStacked(line: string): string[] | null {
  const parts = [...line.matchAll(/\[([^\]]+)\]/g)].filter((match) => SHEET_CHORD_RE.test(match[1]!.trim()));
  if (parts.length === 0) return null;
  let lyric = "";
  let chords = "";
  let last = 0;
  for (const part of parts) {
    lyric += line.slice(last, part.index);
    const column = lyric.length;
    if (chords.length < column) chords += " ".repeat(column - chords.length);
    else if (chords.length > 0) chords += " ";
    chords += part[1]!.trim();
    last = part.index + part[0].length;
  }
  lyric += line.slice(last);
  return lyric.trim() ? [chords, lyric] : [chords];
}

/**
 * The sheet to keep from what a Lyrics Finder save came from — an Ultimate Guitar tab's text (`[ch]G[/ch]` marks,
 * `[tab]` blocks), a chord page scanned, or what was pasted — or null when it has no chords to keep (Genius,
 * AZLyrics, plain lyrics).
 */
export function chordSheetFromRaw(raw: string): string | null {
  const text = decodeHtmlEntities(raw).replace(/\r\n?/g, "\n").replace(/\[\/?tab\]/gi, "");
  let chords = 0;
  const lines: string[] = [];
  for (const rawLine of text.split("\n")) {
    const hadMarks = /\[ch\]/i.test(rawLine);
    // A mark takes no column on the page: removing it is what lines the chord up with its syllable.
    const line = rawLine.replace(/\[ch\](.*?)\[\/ch\]/gi, "$1").replace(/\s+$/, "");
    const stacked = hadMarks ? null : inlineToStacked(line);
    if (stacked) {
      chords += 1;
      lines.push(...stacked);
      continue;
    }
    if (hadMarks || isChordLine(line)) chords += 1;
    lines.push(line);
  }
  if (chords === 0) return null;
  return lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\n+|\n+$/g, "");
}

/** The sheet's first chord, read as its key («Key: G» on the phone), or null. */
export function sheetKey(sheet: string): string | null {
  for (const line of sheet.split("\n")) {
    if (!isChordLine(line)) continue;
    for (const token of line.trim().split(/\s+/)) {
      const marked = MARKED_CHORD_RE.exec(token);
      if (!marked) continue;
      const match = /^([A-G])([#b\u266f\u266d]?)(m(?!aj)|min|-(?!\d*5))?/.exec(marked[2]!)!;
      return match[1]! + ({ "\u266f": "#", "\u266d": "b" }[match[2]!] ?? match[2]!) + (match[3] ? "m" : "");
    }
  }
  return null;
}

/** What makes two saves the same song: title and artist, any case, accents and spacing. */
export function chordMatchKey(title: string, artist: string | null): string {
  const norm = (value: string) =>
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  return `${norm(title)}\n${norm(artist ?? "")}`;
}

/** The key a sheet is played in after `transpose` (`G` +2 → `A`), or null when it has no chords to read one from. */
export function playedKey(sheet: string, transpose: number): string | null {
  const key = sheetKey(sheet);
  return key ? transposeKey(key, transpose) : null;
}

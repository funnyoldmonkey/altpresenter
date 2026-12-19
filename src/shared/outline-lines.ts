/**
 * The outline's lines, numbered (owner, 2026-12-19, v1.0.28): the AI Builder cites the lines each slide shows (`from`)
 * and the ones it leaves out on purpose (`skip`), so the app knows — without guessing from words — which line is on
 * which slide. From that, by rule: slides in the outline's order, the lines no slide shows and nothing skipped, a line
 * shown twice, a slide that cites nothing (made up). The AI labels; this module keeps the books.
 */
import type { EditableSlide } from "./types/deck-editor";

export type OutlineLine = { n: number; text: string };
export type SkippedLine = { line: number; why: string };

/** Where the outline starts in a prompt the quick buttons filled: after «Outline:», else the whole prompt. */
const OUTLINE_MARK = /\bOutline:\s*\n/i;

/**
 * The prompt split into what is asked and the outline, its lines numbered. A prompt is an outline when a quick button
 * marked it, or when it is four lines or more; a short request («make slide 3 blue») is not numbered.
 */
export function numberOutline(prompt: string): { isOutline: boolean; lines: OutlineLine[]; text: string } {
  const mark = OUTLINE_MARK.exec(prompt);
  const head = mark ? prompt.slice(0, mark.index).trim() : "";
  const body = mark ? prompt.slice(mark.index + mark[0].length) : prompt;
  const raw = body.split(/\r?\n/).map((line) => line.trim()).filter((line) => /\p{L}|\p{N}/u.test(line));
  if (!mark && raw.length < 4) return { isOutline: false, lines: [], text: prompt };
  const lines = raw.map((text, i) => ({ n: i + 1, text }));
  const text = [
    ...(head ? [head, ""] : []),
    `OUTLINE — ${lines.length} numbered lines. Cite them: every slide lists the lines it shows in "from"; every line you leave out goes in "skip" with why.`,
    ...lines.map((line) => `L${line.n}: ${line.text}`),
  ].join("\n");
  return { isOutline: true, lines, text };
}

/** A cited line number: `12`, `"12"` or `"L12"`. */
export function lineNumbers(value: unknown): number[] {
  const list = Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];
  return list.flatMap((item) => {
    const match = /^\s*L?(\d{1,4})\s*$/i.exec(String(item));
    return match ? [Number(match[1])] : [];
  });
}

/** `skip` entries as the AI writes them: `{line, why}`, `"L4"`, `4`. */
export function skippedLines(value: unknown): SkippedLine[] {
  const list = Array.isArray(value) ? value : [];
  return list.flatMap((item): SkippedLine[] => {
    if (item && typeof item === "object") {
      const rec = item as Record<string, unknown>;
      const [line] = lineNumbers(rec.line ?? rec.n);
      const why = typeof rec.why === "string" ? rec.why.trim() : typeof rec.reason === "string" ? rec.reason.trim() : "";
      return line === undefined ? [] : [{ line, why }];
    }
    const [line] = lineNumbers(item);
    return line === undefined ? [] : [{ line, why: "" }];
  });
}

/**
 * The deck with the slides that cite lines put in the outline's order (by the first line each shows), each in one of
 * the places such slides held; a slide that cites nothing, or one from before this build, stays where it was.
 */
export function inOutlineOrder(slides: readonly EditableSlide[], sources: ReadonlyMap<string, readonly number[]>): EditableSlide[] {
  const places = slides.flatMap((slide, index) => ((sources.get(slide.uid)?.length ?? 0) > 0 ? [index] : []));
  const sorted = places
    .map((index) => slides[index]!)
    // Stable: slides from one outline item (a list continued, cards 3 + 2) keep their own order.
    .map((slide, order) => ({ slide, order, first: Math.min(...sources.get(slide.uid)!) }))
    .sort((a, b) => a.first - b.first || a.order - b.order)
    .map(({ slide }) => slide);
  const out = [...slides];
  places.forEach((index, i) => {
    out[index] = sorted[i]!;
  });
  return out;
}

const SMALL_WORDS = new Set(
  "the and for but with that this from your you are was were have has had into onto over just they them their there then than when what who whom which will would could should about also only very more most some such even like".split(
    " ",
  ),
);

/** A line's words worth finding: four letters or more, not the little ones. */
function keyWords(text: string): string[] {
  return (text.toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter((word) => !SMALL_WORDS.has(word));
}

/**
 * Whether a slide really shows a line it cites: a third of the line's words on it at least (2026-12-19: a Lite model
 * cited nine outline lines on one slide of three cards — the books balanced, the sermon did not).
 */
function shows(slideWords: ReadonlySet<string>, line: OutlineLine): boolean {
  const words = keyWords(line.text);
  if (words.length < 3) return true;
  return words.filter((word) => slideWords.has(word)).length / words.length >= 1 / 3;
}

/** What the books say: lines on no slide and not skipped, lines on two slides that are not one item continued, and
 *  slides built this time that cite no line. A cited line the slide hardly shows counts as on no slide. */
export function outlineCoverage(
  lines: readonly OutlineLine[],
  slides: readonly EditableSlide[],
  sources: ReadonlyMap<string, readonly number[]>,
  groups: ReadonlyMap<string, string>,
  skipped: readonly SkippedLine[],
): { missing: OutlineLine[]; twice: { line: OutlineLine; slides: number[] }[]; uncited: number[] } {
  const shownOn = new Map<number, number[]>();
  const groupsOf = new Map<number, Set<string>>();
  const uncited: number[] = [];
  const byNumber = new Map(lines.map((line) => [line.n, line]));
  // An item continued over several slides shows its lines across them: its words are counted together.
  const itemWords = new Map<string, Set<string>>();
  for (const slide of slides) {
    const key = groups.get(slide.uid) ?? slide.uid;
    const words = itemWords.get(key) ?? new Set<string>();
    for (const el of slide.elements) if (el.kind === "text") for (const word of keyWords(el.text)) words.add(word);
    itemWords.set(key, words);
  }
  slides.forEach((slide, index) => {
    const cited = sources.get(slide.uid);
    if (cited === undefined) return;
    if (cited.length === 0) uncited.push(index + 1);
    const words = itemWords.get(groups.get(slide.uid) ?? slide.uid)!;
    for (const n of new Set(cited)) {
      const line = byNumber.get(n);
      if (line && !shows(words, line)) continue;
      shownOn.set(n, [...(shownOn.get(n) ?? []), index + 1]);
      groupsOf.set(n, new Set([...(groupsOf.get(n) ?? []), groups.get(slide.uid) ?? slide.uid]));
    }
  });
  const skip = new Set(skipped.map((entry) => entry.line));
  return {
    missing: lines.filter((line) => !shownOn.has(line.n) && !skip.has(line.n)),
    twice: lines.flatMap((line) =>
      (groupsOf.get(line.n)?.size ?? 0) > 1 ? [{ line, slides: shownOn.get(line.n)! }] : [],
    ),
    uncited,
  };
}

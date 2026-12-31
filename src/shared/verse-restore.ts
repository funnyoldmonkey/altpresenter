/**
 * A verse the AI shortened, put back whole from the outline, by rule (v1.0.29). The test of 2026-12-31 found the Lite
 * models cutting verses with «...» or dropping their last sentence in most decks, and the check step never put them
 * back. The outline is the source: each slide cites the lines it shows (`from`), and a verse box whose words all come
 * from a cited line's quotation, but do not cover it, is that quotation cut short.
 */
import { fitTextElementToBox } from "./ai-presentation-ops";
import type { OutlineLine } from "./outline-lines";
import type { EditableSlide, EditableTextElement } from "./types/deck-editor";

const REFERENCE =
  /\b(?:[1-3]\s?)?[A-Z][a-z]+\.?\s+\d+:\d+(?:\s*[-\u2013]\s*\d+)?(?:\s+[A-Z]{2,6}\d{0,2}|\s*\([A-Za-z]+\))?/g;
const words = (text: string) => text.toLowerCase().replace(/[\u2019']/g, "").match(/[\p{L}\p{N}]+/gu) ?? [];

/** The words of a verse an outline line quotes, as written there: the quotation, else the line without its reference. */
export function quotedVerse(line: string): string | null {
  const quote = /["\u201c]([^"\u201d]{20,})["\u201d]/u.exec(line);
  if (quote) return quote[1]!.trim();
  // A pastor's shorthand: «ch3:17-18 Although the fig tree…», «2:3 For the vision…» — the verse is what follows.
  const shorthand = /(?:^|\s)(?:ch\.?\s?)?\d+:\d+(?:\s*[-\u2013]\s*\d+)?\s+(.+)$/u.exec(line);
  if (shorthand && !REFERENCE.test(line) && words(shorthand[1]!).length >= 12) return shorthand[1]!.trim();
  REFERENCE.lastIndex = 0;
  if (!REFERENCE.test(line)) return null;
  REFERENCE.lastIndex = 0;
  const rest = line.replace(REFERENCE, " ").replace(/^[\s\-\u2013\u2014:]+|[\s\-\u2013\u2014:]+$/g, "").replace(/\s{2,}/g, " ");
  return words(rest).length >= 8 ? rest : null;
}

/** `text` cut into `parts` pieces at sentence ends (else at words), each about as long as the others. */
function shareSentences(text: string, parts: number): string[] {
  if (parts <= 1) return [text];
  const units = text.match(/[^.!?;:]+[.!?;:]+["\u201d]?\s*|[^.!?;:]+$/g)?.map((u) => u.trim()).filter(Boolean) ?? [text];
  const pieces = units.length >= parts ? units : text.split(/\s+/);
  const total = pieces.join(" ").split(/\s+/).length;
  const out: string[] = [];
  let current: string[] = [];
  let count = 0;
  for (const piece of pieces) {
    current.push(piece);
    count += piece.split(/\s+/).length;
    if (out.length < parts - 1 && count >= (total / parts) * (out.length + 1)) {
      out.push(current.join(" "));
      current = [];
    }
  }
  if (current.length > 0) out.push(current.join(" "));
  return out;
}

/** The deck with every shortened verse whole again, and how many were put back. A verse too long for one slide goes on
 *  two of the same look, the second right after the first. */
export function restoreVerses(
  slides: readonly EditableSlide[],
  sources: Map<string, readonly number[]>,
  lines: readonly OutlineLine[],
  nextUid: (prefix: string) => string,
  groups?: Map<string, string>,
): { slides: EditableSlide[]; restored: number } {
  const byLine = new Map(lines.map((line) => [line.n, line.text]));
  let deck = [...slides];
  let restored = 0;
  for (const line of lines) {
    const verse = quotedVerse(line.text);
    if (!verse) continue;
    const want = words(verse);
    const wantSet = new Set(want);
    // The boxes that show this verse: on slides citing its line, mostly its words.
    const boxes: { slide: number; el: EditableTextElement }[] = [];
    deck.forEach((slide, index) => {
      if (!(sources.get(slide.uid) ?? []).includes(line.n)) return;
      for (const el of slide.elements) {
        if (el.kind !== "text") continue;
        const mine = words(el.text.replace(/\.{3}|\u2026/g, " "));
        if (mine.length < 4) continue;
        if (mine.filter((w) => wantSet.has(w)).length / mine.length >= 0.85) boxes.push({ slide: index, el });
      }
    });
    if (boxes.length === 0) continue;
    const shown = new Set(boxes.flatMap(({ el }) => words(el.text)));
    const covered = want.filter((w) => shown.has(w)).length / want.length;
    const cut = boxes.some(({ el }) => /\.{3}|\u2026/.test(el.text) && !/\.{3}|\u2026/.test(byLine.get(line.n) ?? ""));
    if (covered >= 0.97 && !cut) continue;

    // Whole again, over the slides that showed it (one more when it no longer reads on one).
    let parts = shareSentences(verse, boxes.length);
    const fitted = (el: EditableTextElement, text: string) => fitTextElementToBox({ ...el, text, dirty: true, textDirty: true });
    const last = boxes[boxes.length - 1]!;
    if (boxes.length === 1 && fitted(last.el, verse).fontSize < 20 && want.length > 40) parts = shareSentences(verse, 2);
    boxes.forEach(({ slide, el }, i) => {
      deck[slide] = {
        ...deck[slide]!,
        elements: deck[slide]!.elements.map((e) => (e.id === el.id && e.kind === "text" ? fitted(e, parts[i] ?? "") : e)),
      };
    });
    if (parts.length > boxes.length) {
      const source = deck[last.slide]!;
      const uid = nextUid("slide");
      const copy: EditableSlide = {
        ...source,
        uid,
        elements: source.elements.map((e) =>
          e.id === last.el.id && e.kind === "text"
            ? fitted({ ...e, id: nextUid("el"), xmlId: null, sourceElementIndex: null }, parts[parts.length - 1]!)
            : { ...e, id: nextUid("el"), xmlId: null, sourceElementIndex: null, dirty: true },
        ),
        deletedXmlIds: [],
        backgroundOverride: { ...source.backgroundOverride },
      };
      deck = [...deck.slice(0, last.slide + 1), copy, ...deck.slice(last.slide + 1)];
      sources.set(uid, [...(sources.get(source.uid) ?? [])]);
      const group = groups?.get(source.uid);
      if (group !== undefined) groups?.set(uid, group);
    }
    restored += 1;
  }
  return { slides: deck, restored };
}

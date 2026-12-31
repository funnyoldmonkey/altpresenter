/**
 * The AI Builder's templates as named slots (owner, 2026-12-19, v1.0.28). A template is three drawn slides; this reads
 * each one's boxes once — label, title, subtitle, body, cards — so the AI fills them by NAME, never by the order the
 * designer happened to add them in, and builds what the content needs from them:
 *
 * - six kinds of slide in every template's own look: intro, section (an intro with no subtitle), list, cards,
 *   scripture (the conclusion's centred statement and reference), conclusion;
 * - cards that fit the points: fewer than the template drew → the rest re-spaced over the same area (one is full
 *   width); more → the rest continue on another slide of the same layout (owner: «3 + 2»);
 * - a box with nothing for it is removed with the card, panel or badge that held it — never an empty card.
 *
 * Pure: the slides come back built, the editor applies them.
 */
import {
  buildEditableSlideFromTemplate,
  DECK_TEMPLATES,
  type DeckTemplate,
  type DeckTemplateSlideSpec,
} from "./deck-templates";
import type { EditableElement, EditableSlide, EditableTextElement } from "./types/deck-editor";

export const SLIDE_KINDS = ["intro", "section", "list", "cards", "scripture", "conclusion"] as const;
export type SlideKind = (typeof SLIDE_KINDS)[number];

/** What the AI writes for one slide; each kind reads the fields it has. */
export type SlideFields = {
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  body?: string;
  items?: string[];
  text?: string;
  reference?: string;
  /** The label over the title is the outline's own words (v1.0.29): on a layout with no label box it is kept on the
   *  slide — in the subtitle line, or before the title — instead of dropped. Set by the app, never by the AI. */
  keepLabel?: boolean;
  /** With `keepLabel`: the title is the AI's own words, so the outline's label takes its place. Set by the app. */
  labelOverTitle?: boolean;
};

type Frame = { x: number; y: number; w: number; h: number };
type Axis = "row" | "column";

/** One template slide's boxes by name: element indexes in its spec. */
export type SlideLayout = {
  eyebrow: number | null;
  title: number | null;
  subtitle: number | null;
  body: number | null;
  /** The cards' text boxes, left to right or top to bottom. */
  cards: number[];
  axis: Axis | null;
  /** Each card's frame: the shape that holds it alone, else its own text box. */
  cardFrames: number[];
  /** Text boxes that are none of the above: removed, never left with the designer's words. */
  extras: number[];
};

const contains = (outer: Frame, inner: Frame, tolerance: number) =>
  inner.x >= outer.x - tolerance &&
  inner.y >= outer.y - tolerance &&
  inner.x + inner.w <= outer.x + outer.w + tolerance &&
  inner.y + inner.h <= outer.y + outer.h + tolerance;

const near = (a: number, b: number, tolerance: number) => Math.abs(a - b) <= tolerance;

/** Shapes that can hold text: cards, panels, badges — not lines, not the whole slide. */
function isHolder(el: { kind: string; shapeKind?: string; w: number; h: number }, W: number, H: number): boolean {
  return el.kind === "shape" && el.shapeKind !== "line" && el.w * el.h < W * H * 0.85;
}

/** Reads a template slide's boxes. Cards are text boxes of one size side by side or stacked (2 to 4 of them). */
export function analyzeTemplateSlide(spec: DeckTemplateSlideSpec, W: number, H: number): SlideLayout {
  const els = spec.elements;
  const texts = els.flatMap((el, index) => (el.kind === "text" ? [{ el, index }] : []));

  let cards: number[] = [];
  let axis: Axis | null = null;
  if (spec.role === "body") {
    const big = texts.filter(({ el }) => el.h >= H * 0.12);
    for (const anchor of big) {
      const alike = big.filter(
        ({ el }) =>
          near(el.w, anchor.el.w, Math.max(el.w, anchor.el.w) * 0.15) &&
          near(el.h, anchor.el.h, Math.max(el.h, anchor.el.h) * 0.2),
      );
      if (alike.length < 2 || alike.length <= cards.length) continue;
      if (alike.every(({ el }) => near(el.y, anchor.el.y, H * 0.06))) {
        cards = alike.sort((a, b) => a.el.x - b.el.x).map(({ index }) => index);
        axis = "row";
      } else if (alike.every(({ el }) => near(el.x, anchor.el.x, W * 0.03))) {
        cards = alike.sort((a, b) => a.el.y - b.el.y).map(({ index }) => index);
        axis = "column";
      }
    }
  }

  const rest = texts.filter(({ index }) => !cards.includes(index));
  const title = [...rest].sort((a, b) => b.el.fontSize - a.el.fontSize || a.el.y - b.el.y)[0] ?? null;
  let eyebrow: number | null = null;
  let subtitle: number | null = null;
  let body: number | null = null;
  const extras: number[] = [];
  if (title) {
    const above = rest.filter(({ index, el }) => index !== title.index && el.y + el.h / 2 < title.el.y);
    const nearest = above.sort((a, b) => b.el.y - a.el.y)[0];
    if (nearest) eyebrow = nearest.index;
    for (const { el, index } of rest) {
      if (index === title.index || index === eyebrow) continue;
      if (el.y + el.h / 2 < title.el.y) extras.push(index);
      else if (cards.length === 0 && body === null && el.h >= H * 0.2) body = index;
      else if (subtitle === null && el.h < H * 0.2) subtitle = index;
      else extras.push(index);
    }
  }

  const cardFrames = cards.map((cardIndex) => {
    const card = els[cardIndex]!;
    const holders = els
      .map((el, index) => ({ el, index }))
      .filter(
        ({ el }) =>
          isHolder(el, W, H) &&
          contains(el, card, W * 0.01) &&
          // A frame holds its own card and no other one.
          cards.every((other) => other === cardIndex || !contains(el, els[other]!, W * 0.01)),
      )
      .sort((a, b) => a.el.w * a.el.h - b.el.w * b.el.h);
    return holders[0]?.index ?? cardIndex;
  });

  return { eyebrow, title: title?.index ?? null, subtitle, body, cards, axis, cardFrames, extras };
}

/* ---------------------------------------------------------------------------
 * What the AI is told about each template
 * ------------------------------------------------------------------------ */

const W16 = 12192000;
const H9 = 6858000;

function describeLayout(layout: SlideLayout, role: string): string {
  const parts = [
    ...(layout.eyebrow !== null ? ["label"] : []),
    ...(layout.title !== null ? [role === "conclusion" ? "statement" : "title"] : []),
    ...(layout.subtitle !== null ? [role === "conclusion" ? "reference" : "subtitle"] : []),
    ...(layout.body !== null ? ["one body box"] : []),
    ...(layout.cards.length > 0
      ? [`${layout.cards.length} cards ${layout.axis === "row" ? "side by side" : "stacked"}`]
      : []),
  ];
  return parts.join(" + ");
}

/** One line per template for the system prompt: what its body, intro and closing slides hold. */
export function describeTemplateLayouts(): string {
  return DECK_TEMPLATES.map((tpl) => {
    const [intro, body, conclusion] = tpl.buildSlides(W16, H9);
    return `${tpl.id} (${tpl.category}): ${tpl.tagline} | body: ${describeLayout(analyzeTemplateSlide(body, W16, H9), "body")} | intro: ${describeLayout(analyzeTemplateSlide(intro, W16, H9), "intro")} | closing: ${describeLayout(analyzeTemplateSlide(conclusion, W16, H9), "conclusion")}`;
  }).join("\n");
}

/** Every sample line the templates ship with: on a built slide, one of these is a leftover. */
export const TEMPLATE_SAMPLE_TEXTS: ReadonlySet<string> = new Set(
  DECK_TEMPLATES.flatMap((tpl) =>
    tpl
      .buildSlides(W16, H9)
      .flatMap((spec) => spec.elements.flatMap((el) => (el.kind === "text" && el.text.trim() ? [el.text.trim()] : []))),
  ),
);

/* ---------------------------------------------------------------------------
 * What the outline says that no slide does
 * ------------------------------------------------------------------------ */

const SMALL_WORDS = new Set(
  "the and for but with that this from your you are was were have has had into onto over just they them their there then than when what who whom which will would could should about also only very more most some such even like".split(
    " ",
  ),
);

/** A line's words worth finding: four letters or more, not the little ones. */
const keyWords = (text: string) =>
  (text.toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter((word) => !SMALL_WORDS.has(word));

/**
 * The outline's lines that no slide carries (2026-12-19: a Lite reviewer comparing an outline with pictures missed a
 * whole announcements section). A line counts as there when most of its words are somewhere in the deck; a reminder to
 * the preacher comes back too — the reviewer decides, it only has to know.
 */
export function missingOutlineLines(outline: string, slides: readonly EditableSlide[]): string[] {
  const deck = new Set(
    slides.flatMap((slide) => slide.elements.flatMap((el) => (el.kind === "text" ? keyWords(el.text) : []))),
  );
  const body = /\bOutline:\s*\n/i.test(outline) ? outline.slice(outline.search(/\bOutline:\s*\n/i)).replace(/^Outline:\s*/i, "") : outline;
  return body
    .split(/\n+/)
    .map((line) => line.replace(/^\s*(?:[-*•–]|\d+[.)]|[IVX]+\.|[A-Z][.)])\s*/, "").trim())
    .filter((line) => {
      const words = keyWords(line);
      if (words.length < 2) return false;
      const found = words.filter((word) => deck.has(word)).length;
      return found / words.length < 0.6;
    })
    .slice(0, 40);
}

/* ---------------------------------------------------------------------------
 * Building
 * ------------------------------------------------------------------------ */

const frameOf = (el: Frame): Frame => ({ x: el.x, y: el.y, w: el.w, h: el.h });

/** The cards re-spaced so `count` of them share the area all of them had; the rest go with their frames and anything
 *  drawn inside those frames. Returns the element indexes removed. */
function respaceCards(elements: EditableElement[], layout: SlideLayout, count: number): Set<number> {
  const removed = new Set<number>();
  const k = layout.cards.length;
  if (count >= k || layout.axis === null) return removed;
  const frames = layout.cardFrames.map((index) => frameOf(elements[index]!));
  const row = layout.axis === "row";
  const start = row ? frames[0]!.x : frames[0]!.y;
  const end = row ? frames[k - 1]!.x + frames[k - 1]!.w : frames[k - 1]!.y + frames[k - 1]!.h;
  const gap = row ? frames[1]!.x - (frames[0]!.x + frames[0]!.w) : frames[1]!.y - (frames[0]!.y + frames[0]!.h);
  const size = Math.round((end - start - gap * (count - 1)) / count);

  // What sits inside each card's frame (its text, accent bars, numbers): moves and stretches with it.
  const members = layout.cardFrames.map((frameIndex, card) => {
    const frame = frames[card]!;
    const inside = elements.flatMap((el, index) =>
      index !== frameIndex && contains(frame, el, 2) ? [index] : [],
    );
    return [frameIndex, ...inside.filter((index) => index !== frameIndex)];
  });

  layout.cards.forEach((_, card) => {
    const frame = frames[card]!;
    if (card >= count) {
      for (const index of members[card]!) removed.add(index);
      return;
    }
    const offset = start + card * (size + gap);
    const grow = size - (row ? frame.w : frame.h);
    for (const index of members[card]!) {
      const el = elements[index]!;
      const fromStart = row ? el.x - frame.x : el.y - frame.y;
      const length = row ? el.w : el.h;
      // The frame and what spans it stretch; a small mark keeps its size and its place from the card's start.
      const spans = length >= (row ? frame.w : frame.h) * 0.6;
      const next: EditableElement = { ...el };
      if (row) {
        next.x = offset + fromStart;
        if (spans) next.w = Math.max(10000, el.w + grow);
      } else {
        next.y = offset + fromStart;
        if (spans) next.h = Math.max(10000, el.h + grow);
      }
      next.dirty = true;
      next.styleDirty = true;
      elements[index] = next;
    }
  });
  return removed;
}

/** Holders left with no text and no picture in them go too (a card, a panel, a label's badge), with what they held. */
function dropEmptyHolders(elements: EditableElement[], removed: Set<number>, W: number, H: number): void {
  const before = elements.map((el, index) => ({ el, index }));
  const textsBefore = before.filter(({ el }) => el.kind === "text" || el.kind === "image");
  for (const { el, index } of before) {
    if (removed.has(index) || !isHolder(el, W, H)) continue;
    const held = textsBefore.filter(({ el: inner }) => contains(el, inner, W * 0.01));
    if (held.length > 0 && held.every(({ index: inner }) => removed.has(inner))) {
      removed.add(index);
      for (const { el: other, index: otherIndex } of before) {
        if (otherIndex !== index && other.kind === "shape" && contains(el, other, 2)) removed.add(otherIndex);
      }
    }
  }
}

/** A divider between the title and a line that went (a reference, a subtitle, a label) goes with it: left alone it
 *  hangs under nothing. */
function dropOrphanRules(elements: EditableElement[], layout: SlideLayout, removed: Set<number>, H: number): void {
  if (layout.title === null) return;
  const title = elements[layout.title]!;
  for (const slot of [layout.eyebrow, layout.subtitle]) {
    if (slot === null || !removed.has(slot)) continue;
    const gone = elements[slot]!;
    const below = gone.y >= title.y;
    elements.forEach((el, index) => {
      if (el.kind !== "shape" || el.shapeKind !== "line") return;
      const middle = el.y + el.h / 2;
      const between = below
        ? middle >= title.y + title.h - H * 0.02 && middle <= gone.y + H * 0.02
        : middle >= gone.y + gone.h - H * 0.02 && middle <= title.y + H * 0.02;
      const overlaps = el.x < Math.max(title.x + title.w, gone.x + gone.w) && el.x + el.w > Math.min(title.x, gone.x);
      if (between && overlaps) removed.add(index);
    });
  }
}

type Fit = (el: EditableTextElement) => EditableTextElement;

function specFor(tpl: DeckTemplate, kind: SlideKind, W: number, H: number): DeckTemplateSlideSpec {
  const [intro, body, conclusion] = tpl.buildSlides(W, H);
  return kind === "intro" || kind === "section" ? intro : kind === "list" || kind === "cards" ? body : conclusion;
}

const clean = (value: string | undefined) => (typeof value === "string" && value.trim() ? value.trim() : null);

/** A Bible reference (`Luke 15:20`, `1 John 4:8-10`, `Psalm 46`, `v.21`) or a short name under a quote (`C.S. Lewis`). */
// A version after it, bare or in brackets («Philippians 2:12 EASY», «John 3:16 (NLT)»), and the part of a verse split
// over slides («(1/2)») are still a reference (v1.0.29: «Philippians 2:12 EASY» was dropped as a made-up label).
const BIBLE_REFERENCE =
  /^(?:(?:[1-3]|I{1,3})\s?)?\p{L}[\p{L}.]*(?:\s+(?:of\s+)?\p{L}[\p{L}.]*){0,3}\s+\d+(?::\d+(?:\s*[-\u2013]\s*\d+)?(?:\s*,\s*\d+(?:\s*[-\u2013]\s*\d+)?)*)?(?:\s*\(\p{L}+\)|\s+\p{Lu}{2,6}\d{0,2})?(?:\s*\(\d+\s*\/\s*\d+\))?$/u;
const VERSE_ONLY = /^(?:vv?\.?\s*)\d+(?:\s*[-\u2013]\s*\d+)?$/iu;

/** Whether a line belongs in the small reference line under a verse or a statement (2026-12-19: the AI kept putting a
 *  second sentence, a series name or a cue for the team there, in tiny letters). */
export function isReferenceLine(text: string): boolean {
  const line = text.trim().replace(/^[\u2014\u2013-]\s*/, "");
  if (BIBLE_REFERENCE.test(line) || VERSE_ONLY.test(line)) return true;
  const words = line.split(/\s+/);
  // A name: a few capitalised words, nothing that ends or asks like a sentence, no number (not a reference, so not
  // «Philippians 2 context»), no article in front (not «A Christmas Reflection»), no word a label uses.
  return (
    words.length <= 4 &&
    /^\p{Lu}/u.test(line) &&
    !/[.!?:;,]$/.test(line) &&
    !/[?!]/.test(line) &&
    !/\d/.test(line) &&
    !/^(?:a|an|the)\s/i.test(line) &&
    !words.some((word) => LABEL_WORDS.has(word.toLowerCase()))
  );
}

/** Words of a label the AI writes under a slide, never of someone's name (2026-12-19). */
const LABEL_WORDS = new Set(
  "application applications reflection context series week part message sermon theme focus summary closing conclusion introduction intro opening response prayer reading scripture gospel faith home christmas easter advent sunday service study encouragement takeaway lesson point points notes".split(
    " ",
  ),
);

/** The main line and the small one under it, the small one only when it is a reference; anything else joins the main
 *  text on a line of its own. */
function splitReference(main: string | null, small: string | null): { main: string | null; small: string | null } {
  if (small === null || isReferenceLine(small)) return { main, small };
  // A short label the AI made up («Coming Home», «A Christmas Reflection») says nothing from the outline: it goes. A
  // sentence («Ang pultahan bukas pa.») is the outline's: it joins the main text.
  const label = small.split(/\s+/).length <= 4 && !/[.!?]$/.test(small.trim());
  if (label) return { main, small: null };
  return { main: main === null ? small : `${main}\n${small}`, small: null };
}

/** An outline label on a layout with no label box (v1.0.29): in the empty subtitle line, after a verse's reference, or
 *  before the title — never dropped, and never twice when the slide already says it. */
function withLabelPlaced<T extends { eyebrow: string | null; title: string | null; subtitle: string | null; body: string | null; cards: string[] }>(
  kind: SlideKind,
  values: T,
  hasSubtitle: boolean,
): T {
  const label = values.eyebrow?.replace(/[:\s]+$/u, "").trim();
  if (!label) return values;
  const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const said = new Set(words([values.title, values.subtitle, values.body, ...values.cards].filter(Boolean).join(" ")));
  if (words(label).every((word) => said.has(word))) return values;
  if (kind === "scripture") return { ...values, subtitle: values.subtitle ? `${values.subtitle} \u00b7 ${label}` : label };
  if ((values as { labelOverTitle?: boolean }).labelOverTitle) return { ...values, title: label };
  if (hasSubtitle && values.subtitle === null) return { ...values, subtitle: label };
  return { ...values, title: values.title ? `${label}: ${values.title}` : label };
}

/** One slide of a kind, its named boxes filled with `values` and every unfilled one removed with its holder. */
function buildOne(
  tpl: DeckTemplate,
  kind: SlideKind,
  given: {
    eyebrow: string | null;
    title: string | null;
    subtitle: string | null;
    body: string | null;
    cards: string[];
    keepLabel?: boolean;
    labelOverTitle?: boolean;
  },
  W: number,
  H: number,
  nextUid: (prefix: string) => string,
  fit: Fit,
): EditableSlide {
  const spec = specFor(tpl, kind, W, H);
  const layout = analyzeTemplateSlide(spec, W, H);
  const values = layout.eyebrow === null && given.keepLabel ? withLabelPlaced(kind, given, layout.subtitle !== null) : given;
  const slide = buildEditableSlideFromTemplate(spec, W, H, nextUid);
  const elements = [...slide.elements];
  const removed = new Set<number>();
  const fill = new Map<number, string>();

  const put = (index: number | null, value: string | null) => {
    if (index === null) return;
    if (value === null) removed.add(index);
    else fill.set(index, value);
  };
  put(layout.eyebrow, values.eyebrow);
  put(layout.title, values.title);
  put(layout.subtitle, values.subtitle);
  for (const index of layout.extras) removed.add(index);

  if (layout.cards.length > 0) {
    // A list on a card layout is one card across the whole area.
    const items = values.cards.length > 0 ? values.cards : values.body !== null ? [values.body] : [];
    for (const index of respaceCards(elements, layout, Math.max(1, items.length))) removed.add(index);
    layout.cards.forEach((index, card) => {
      if (card < items.length) fill.set(index, items[card]!);
      else removed.add(index);
    });
  } else {
    put(layout.body, values.body ?? (values.cards.length > 0 ? values.cards.join("\n") : null));
  }

  dropOrphanRules(elements, layout, removed, H);
  dropEmptyHolders(elements, removed, W, H);
  const built: EditableSlide = {
    ...slide,
    elements: elements.flatMap((el, index) => {
      if (removed.has(index)) return [];
      const value = fill.get(index);
      if (value === undefined || el.kind !== "text") return [el];
      return [fit({ ...el, text: value, dirty: true, textDirty: true })];
    }),
  };
  // Every card in the first card's type (v1.0.29): a template whose second «card» is a plain side note (Cathedral) set
  // the points of one list in two different fonts.
  const firstCard = layout.cards.map((index) => elements[index]!).find((el) => el.kind === "text");
  if (firstCard && firstCard.kind === "text") {
    built.elements = built.elements.map((el) =>
      el.kind === "text" && el.id !== firstCard.id && layout.cards.some((index) => elements[index]!.id === el.id)
        ? fit({
            ...el,
            fontFamily: firstCard.fontFamily,
            italic: firstCard.italic,
            bold: firstCard.bold,
            color: firstCard.color,
            align: firstCard.align,
            dirty: true,
            textDirty: true,
            styleDirty: true,
          })
        : el,
    );
  }
  const cardIds = layout.cards.flatMap((index) => (removed.has(index) ? [] : [elements[index]!.id]));
  if (cardIds.length > 0) CARD_IDS.set(built, new Set(cardIds));
  return built;
}

const sameReference = (a: string, b: string) => {
  const flat = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  return flat(a) === flat(b) || flat(a).includes(flat(b)) || flat(b).includes(flat(a));
};

/** A card's lines trimmed (« Jesus is…» began with a space), and no more than one blank line between them. */
const tidyCard = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** The size the template drew its card (or body) words at. */
function designedCardSize(tpl: DeckTemplate, W: number, H: number): number {
  const spec = specFor(tpl, "cards", W, H);
  const layout = analyzeTemplateSlide(spec, W, H);
  const index = layout.cards[0] ?? layout.body;
  const el = index === null || index === undefined ? undefined : spec.elements[index];
  return el && el.kind === "text" ? el.fontSize : 24;
}

/** Whether a card's words had to shrink below three quarters of the template's size to fit. */
function cardsCrowded(slide: EditableSlide, title: string | null, designed: number): boolean {
  return slide.elements.some(
    (el) => el.kind === "text" && el.textDirty && el.text !== title && el.fontSize < designed * 0.75,
  );
}

/** A label is a few words over the title: «SUNDAY DEC 28 / LAST SERMON OF THE YEAR — COMING HOME WK 4» overflowed
 *  Cathedral's badge. A long one keeps its first part; the rest goes to the start of the subtitle line. */
function shortLabel(eyebrow: string | null, subtitle: string | null): { eyebrow: string | null; subtitle: string | null } {
  if (eyebrow === null || eyebrow.length <= 32) return { eyebrow, subtitle };
  const cut = /\s*(?:\/|\||\u2022|\u00b7|\u2014|\u2013|\s-\s)\s*/u.exec(eyebrow);
  if (!cut || cut.index === 0) return { eyebrow, subtitle };
  const head = eyebrow.slice(0, cut.index).trim();
  const rest = eyebrow.slice(cut.index + cut[0].length).trim();
  if (!rest) return { eyebrow: head, subtitle };
  return { eyebrow: head, subtitle: subtitle === null ? rest : `${rest} \u00b7 ${subtitle}` };
}

/** Points shared out over as few slides as `per` allows, evenly (owner's «3 + 2»; 4 on three cards is 2 + 2, never
 *  3 + 1 with a card alone; 7 is 3 + 2 + 2). */
function shareOut<T>(points: readonly T[], per: number): T[][] {
  const slides = Math.ceil(points.length / per);
  const base = Math.floor(points.length / slides);
  const extra = points.length % slides;
  const out: T[][] = [];
  let at = 0;
  for (let i = 0; i < slides; i += 1) {
    const size = base + (i < extra ? 1 : 0);
    out.push(points.slice(at, at + size));
    at += size;
  }
  return out;
}

/** What marks the body box `columnize` cuts, until it is cut. */
const COLUMN_MARK = "\u2063columns\u2063";

/** The slide's body box, and the panel holding it with what is drawn inside that panel, cut into one column per
 *  point side by side; each column keeps the box's insets and the panel's look. */
function columnize(slide: EditableSlide, points: readonly string[], W: number, H: number, nextUid: (prefix: string) => string, fit: Fit): EditableSlide {
  const body = slide.elements.find((el): el is EditableTextElement => el.kind === "text" && el.text === COLUMN_MARK);
  if (!body) return slide;
  if (points.length < 2) return { ...slide, elements: slide.elements.map((el) => (el === body ? fit({ ...body, text: points[0] ?? "" }) : el)) };
  const holder = slide.elements
    .filter((el) => el !== body && isHolder(el, W, H) && contains(el, body, W * 0.01))
    .filter((el) => !slide.elements.some((other) => other.kind === "text" && other !== body && contains(el, other, W * 0.01)))
    .sort((a, b) => a.w * a.h - b.w * b.h)[0];
  const frame: Frame = frameOf(holder ?? body);
  const members = new Set<EditableElement>([
    ...(holder ? [holder] : []),
    ...slide.elements.filter((el) => el !== holder && el.kind === "shape" && holder !== undefined && contains(frame, el, 2)),
    body,
  ]);
  const gap = Math.round(W * 0.025);
  const n = points.length;
  const size = Math.round((frame.w - gap * (n - 1)) / n);
  // The big box's inner margin, kept on a narrow card, left the words a third of it (2026-12-19, Covenant): a card's
  // margin is at most 8 % of its width.
  const inset = (el: EditableElement) => Math.min(el.x - frame.x, Math.round(size * 0.08));
  const column = (el: EditableElement, i: number): EditableElement => {
    const fromStart = el.x - frame.x;
    const spans = el.w >= frame.w * 0.6;
    const start = el.kind === "text" ? inset(el) : spans ? fromStart : Math.min(fromStart, size * 0.5);
    const width = el.kind === "text" ? size - 2 * inset(el) : spans ? el.w + (size - frame.w) : el.w;
    const next: EditableElement = {
      ...el,
      id: i === 0 ? el.id : nextUid("el"),
      xmlId: i === 0 ? el.xmlId : null,
      x: frame.x + i * (size + gap) + start,
      w: Math.max(10000, width),
      dirty: true,
      styleDirty: true,
      border: el.border ? { ...el.border } : null,
    };
    if (next.kind === "text") return fit({ ...next, text: points[i]!, textDirty: true });
    return next;
  };
  const cut: EditableSlide = {
    ...slide,
    elements: slide.elements.flatMap((el) => (members.has(el) ? points.map((_, i) => column(el, i)) : [el])),
  };
  // The columns: the body box's id and the ids its copies were given.
  const before = new Set(slide.elements.map((el) => el.id));
  CARD_IDS.set(cut, new Set(cut.elements.filter((el) => el.kind === "text" && (el.id === body.id || !before.has(el.id))).map((el) => el.id)));
  return evenCards(cut);
}

/** Which text boxes of a built slide are its cards (`buildOne`, `columnize`). */
const CARD_IDS = new WeakMap<EditableSlide, ReadonlySet<string>>();

/** The cards of one slide at one size and one line spacing: each fitted alone, they read as different designs. */
function evenCards(slide: EditableSlide): EditableSlide {
  const ids = CARD_IDS.get(slide);
  const cards = slide.elements.filter((el): el is EditableTextElement => el.kind === "text" && ids !== undefined && ids.has(el.id));
  if (cards.length < 2) return slide;
  const size = Math.min(...cards.map((el) => el.fontSize));
  const spacing = Math.min(...cards.map((el) => el.lineSpacing ?? 1.2));
  const even = {
    ...slide,
    elements: slide.elements.map((el) =>
      el.kind === "text" && ids!.has(el.id) ? { ...el, fontSize: size, lineSpacing: spacing, styleDirty: true } : el,
    ),
  };
  CARD_IDS.set(even, ids!);
  return even;
}

/** How many cards a template's body draws (0: one body box). */
function cardCount(tpl: DeckTemplate, W: number, H: number): number {
  return analyzeTemplateSlide(specFor(tpl, "cards", W, H), W, H).cards.length;
}

/** The body box's font after fitting, against the template's own: below 60 % the slide is too full to read. */
function crowded(slide: EditableSlide, tpl: DeckTemplate, W: number, H: number): boolean {
  const spec = specFor(tpl, "list", W, H);
  const layout = analyzeTemplateSlide(spec, W, H);
  const designed = [layout.body, ...layout.cards]
    .filter((index): index is number => index !== null)
    .map((index) => spec.elements[index]!)
    .filter((el): el is Omit<EditableTextElement, "id"> => el.kind === "text");
  const size = Math.max(...designed.map((el) => el.fontSize), 0);
  return slide.elements.some(
    (el) => el.kind === "text" && el.textDirty && size > 0 && el.h >= H * 0.2 && el.fontSize < size * 0.6,
  );
}

/**
 * The slides for one request's slide: usually one; a list too long to read, or more points than the template has
 * cards, continues on more slides of the same layout under the same title.
 */
export function buildLayoutSlides(
  templateId: string,
  kind: SlideKind,
  fields: SlideFields,
  W: number,
  H: number,
  nextUid: (prefix: string) => string,
  fit: Fit,
): EditableSlide[] {
  const tpl = DECK_TEMPLATES.find((t) => t.id === templateId) ?? DECK_TEMPLATES[0]!;
  const eyebrow = clean(fields.eyebrow);
  const title = clean(fields.title);
  const items = (fields.items ?? []).map((item) => String(item ?? "").trim()).filter(Boolean);

  switch (kind) {
    case "intro": {
      const label = shortLabel(eyebrow, clean(fields.subtitle));
      return [buildOne(tpl, kind, { keepLabel: fields.keepLabel === true, labelOverTitle: fields.labelOverTitle === true, eyebrow: label.eyebrow, title, subtitle: label.subtitle, body: null, cards: [] }, W, H, nextUid, fit)];
    }
    case "conclusion": {
      const lines = splitReference(title, clean(fields.subtitle) ?? clean(fields.reference));
      return [buildOne(tpl, kind, { keepLabel: fields.keepLabel === true, labelOverTitle: fields.labelOverTitle === true, eyebrow, title: lines.main, subtitle: lines.small, body: null, cards: [] }, W, H, nextUid, fit)];
    }
    case "section":
      return [buildOne(tpl, kind, { keepLabel: fields.keepLabel === true, labelOverTitle: fields.labelOverTitle === true, eyebrow, title, subtitle: null, body: null, cards: [] }, W, H, nextUid, fit)];
    case "scripture": {
      const lines = splitReference(clean(fields.text) ?? title, clean(fields.reference) ?? clean(fields.subtitle));
      // «LUKE 15:20» over the verse and «Luke 15:20» under it say it twice: the reference stays, the label goes.
      const label = eyebrow !== null && lines.small !== null && sameReference(eyebrow, lines.small) ? null : eyebrow;
      return [buildOne(tpl, kind, { keepLabel: fields.keepLabel === true, labelOverTitle: fields.labelOverTitle === true, eyebrow: label, title: lines.main, subtitle: lines.small, body: null, cards: [] }, W, H, nextUid, fit)];
    }
    case "cards": {
      const points = (items.length > 0 ? items : (clean(fields.body)?.split(/\n+/).filter((line) => line.trim()) ?? [])).map(
        tidyCard,
      );
      const per = cardCount(tpl, W, H);
      const designed = designedCardSize(tpl, W, H);
      // A slide whose cards had to shrink their words gives some of them to the next slide: fewer cards, bigger ones.
      // Never below two cards a slide (2026-12-19: halving three crowded cards left one card on each of three
      // slides): four or more share out over slides; two or three too full for cards become one list across the
      // width, unless that is crowded too, when the cards stay.
      const roomy = (part: string[], make: (part: string[]) => EditableSlide): EditableSlide[] => {
        const slide = make(part);
        if (part.length < 2 || !cardsCrowded(slide, title, designed)) return [slide];
        if (part.length >= 4) {
          const half = Math.ceil(part.length / 2);
          return [...roomy(part.slice(0, half), make), ...roomy(part.slice(half), make)];
        }
        const list = buildLayoutSlides(templateId, "list", { ...fields, items: part }, W, H, nextUid, fit);
        return list.length === 1 && !crowded(list[0]!, tpl, W, H) ? list : [slide];
      };
      if (points.length === 0) return buildLayoutSlides(templateId, "list", fields, W, H, nextUid, fit);
      // A template with one body box: its box (and the panel holding it) cut into columns, up to three a slide and
      // shared out evenly (4 → 2 + 2), so parallel points still read as cards in its look.
      if (per === 0) {
        const out: EditableSlide[] = [];
        for (const chunk of shareOut(points, 3)) {
          out.push(
            ...roomy(chunk, (part) =>
              columnize(buildOne(tpl, "list", { keepLabel: fields.keepLabel === true, labelOverTitle: fields.labelOverTitle === true, eyebrow, title, subtitle: null, body: COLUMN_MARK, cards: [] }, W, H, nextUid, fit), part, W, H, nextUid, fit),
            ),
          );
        }
        return out;
      }
      const out: EditableSlide[] = [];
      for (const chunk of shareOut(points, per)) {
        out.push(
          ...roomy(chunk, (part) =>
            evenCards(buildOne(tpl, kind, { keepLabel: fields.keepLabel === true, labelOverTitle: fields.labelOverTitle === true, eyebrow, title, subtitle: null, body: null, cards: part }, W, H, nextUid, fit)),
          ),
        );
      }
      return out;
    }
    case "list": {
      const lines = items.length > 0 ? items : (clean(fields.body)?.split("\n") ?? []);
      const build = (part: string[]) =>
        buildOne(tpl, kind, { keepLabel: fields.keepLabel === true, labelOverTitle: fields.labelOverTitle === true, eyebrow, title, subtitle: null, body: part.length > 0 ? part.join("\n") : null, cards: [] }, W, H, nextUid, fit);
      const split = (part: string[], depth: number): EditableSlide[] => {
        const slide = build(part);
        const points = part.filter((line) => line.trim());
        if (depth >= 3 || points.length < 4 || !crowded(slide, tpl, W, H)) return [slide];
        const half = Math.ceil(part.length / 2);
        return [...split(part.slice(0, half), depth + 1), ...split(part.slice(half), depth + 1)];
      };
      return split(lines, 0);
    }
  }
}

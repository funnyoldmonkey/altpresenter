import type {
  EditableElement,
  EditableSlide,
  EditableSlideBackground,
  EditableTextElement,
} from "./types/deck-editor";
import type {
  AiDeckElementSummary,
  AiDeckSlideSummary,
  AiTextBoxSpec,
  PresentationAiOperation,
} from "./types/llm";
import type { SlideModel } from "./types/slide-model";

const DEFAULT_BG_COLOR = "#0F172A";
const MIN_BOX_PCT = 6;
const MAX_SUMMARY_SLIDES = 40;
const MAX_SUMMARY_TEXT_CHARS = 300;

function clampPct(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function pctToEmu(pct: number, totalEmu: number): number {
  return Math.round((pct / 100) * totalEmu);
}

function emuToPct(emu: number, totalEmu: number): number {
  if (!totalEmu || !Number.isFinite(totalEmu)) return 0;
  return Math.round((emu / totalEmu) * 1000) / 10;
}

export function normalizeHexColor(raw: string | undefined | null, fallback = "#FFFFFF"): string {
  if (!raw || typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  const six = /^#?([0-9a-fA-F]{6})$/.exec(trimmed);
  if (six) return `#${six[1]!.toUpperCase()}`;
  const three = /^#?([0-9a-fA-F]{3})$/.exec(trimmed);
  if (three) {
    const [r, g, b] = three[1]!.toUpperCase().split("");
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return fallback;
}

function createEmptyBaseModel(width: number, height: number, bg: EditableSlideBackground): SlideModel {
  return {
    width,
    height,
    background:
      bg.kind === "solid"
        ? { kind: "solid", color: bg.color }
        : bg.kind === "image"
          ? {
              kind: "image",
              image: { part: bg.dataUrl, crop: null, fill: null, alpha: 1, effects: [] },
              mode: "stretch",
            }
          : { kind: "solid", color: DEFAULT_BG_COLOR },
    elements: [],
    fonts: [],
  };
}

function buildTextElement(
  spec: AiTextBoxSpec,
  deckWidth: number,
  deckHeight: number,
  makeUid: (prefix: string) => string,
): EditableTextElement {
  const xPct = clampPct(spec.x, 0, 100 - MIN_BOX_PCT);
  const yPct = clampPct(spec.y, 0, 100 - MIN_BOX_PCT);
  const wPct = clampPct(spec.w, MIN_BOX_PCT, 100 - xPct);
  const hPct = clampPct(spec.h, MIN_BOX_PCT, 100 - yPct);

  const fontSize =
    typeof spec.fontSize === "number" && Number.isFinite(spec.fontSize)
      ? Math.max(8, Math.min(144, Math.round(spec.fontSize)))
      : 28;

  const align = spec.align === "l" || spec.align === "r" ? spec.align : "ctr";
  const valign = spec.valign === "t" || spec.valign === "b" ? spec.valign : "ctr";

  return {
    id: makeUid("el"),
    kind: "text",
    xmlId: null,
    sourceElementIndex: null,
    dirty: true,
    textDirty: true,
    fillDirty: true,
    x: pctToEmu(xPct, deckWidth),
    y: pctToEmu(yPct, deckHeight),
    w: pctToEmu(wPct, deckWidth),
    h: pctToEmu(hPct, deckHeight),
    rot: 0,
    text: String(spec.text ?? ""),
    fontFamily: spec.fontFamily?.trim() || "Arial",
    fontSize,
    bold: Boolean(spec.bold),
    italic: Boolean(spec.italic),
    underline: Boolean(spec.underline),
    color: normalizeHexColor(spec.color, "#FFFFFF"),
    align,
    valign,
    fillColor: spec.fillColor ? normalizeHexColor(spec.fillColor, "#1E293B") : null,
  };
}

function cloneSlideWithNewUids(
  slide: EditableSlide,
  makeUid: (prefix: string) => string,
): EditableSlide {
  return {
    ...slide,
    uid: makeUid("slide"),
    elements: slide.elements.map((el) => ({ ...el, id: makeUid("el") })),
    deletedXmlIds: [...slide.deletedXmlIds],
    backgroundOverride: { ...slide.backgroundOverride },
  };
}

/** Builds a compact, token-efficient summary of the deck for the LLM prompt. */
export function summarizeDeckForAi(
  slides: readonly EditableSlide[],
  deckWidth: number,
  deckHeight: number,
): AiDeckSlideSummary[] {
  return slides.slice(0, MAX_SUMMARY_SLIDES).map((slide, index) => {
    const elements: AiDeckElementSummary[] = slide.elements.map((el) => {
      const base: AiDeckElementSummary = {
        id: el.id,
        kind: el.kind,
        x: emuToPct(el.x, deckWidth),
        y: emuToPct(el.y, deckHeight),
        w: emuToPct(el.w, deckWidth),
        h: emuToPct(el.h, deckHeight),
      };
      if (el.kind === "text") {
        base.text =
          el.text.length > MAX_SUMMARY_TEXT_CHARS
            ? `${el.text.slice(0, MAX_SUMMARY_TEXT_CHARS)}…`
            : el.text;
        base.fontFamily = el.fontFamily;
        base.fontSize = Math.round(el.fontSize);
        base.bold = el.bold;
        base.italic = el.italic;
        base.underline = el.underline;
        base.color = el.color;
        base.align = el.align;
        base.valign = el.valign;
        base.fillColor = el.fillColor;
      }
      return base;
    });

    return {
      index,
      isOriginalPptx: slide.sourcePart !== null,
      background: {
        kind: slide.backgroundOverride.kind,
        color: slide.backgroundOverride.kind === "solid" ? slide.backgroundOverride.color : null,
      },
      elements,
    };
  });
}

export function applyPresentationAiOperations(params: {
  title: string;
  slides: readonly EditableSlide[];
  activeSlideIdx: number;
  deckWidth: number;
  deckHeight: number;
  isExistingDeck: boolean;
  operations: readonly PresentationAiOperation[];
  makeUid: (prefix: string) => string;
}): {
  title: string;
  slides: EditableSlide[];
  activeSlideIdx: number;
  changedCount: number;
} {
  let nextTitle = params.title;
  let nextSlides: EditableSlide[] = params.slides.map((s) => ({
    ...s,
    elements: [...s.elements],
    deletedXmlIds: [...s.deletedXmlIds],
    backgroundOverride: { ...s.backgroundOverride },
  }));
  let nextActiveIdx = Math.max(0, Math.min(params.activeSlideIdx, Math.max(0, nextSlides.length - 1)));
  let changedCount = 0;

  for (const op of params.operations) {
    switch (op.op) {
      case "set_title": {
        const clean = op.title.trim();
        if (clean && !params.isExistingDeck) {
          nextTitle = clean;
          changedCount += 1;
        }
        break;
      }
      case "replace_deck": {
        if (op.title?.trim() && !params.isExistingDeck) {
          nextTitle = op.title.trim();
        }
        if (op.slides.length > 0) {
          nextSlides = op.slides.map((spec) => {
            const bgColor = normalizeHexColor(spec.background, DEFAULT_BG_COLOR);
            const bg: EditableSlideBackground = { kind: "solid", color: bgColor };
            return {
              uid: params.makeUid("slide"),
              sourcePart: null,
              baseModel: createEmptyBaseModel(params.deckWidth, params.deckHeight, bg),
              elements: spec.elements.map((el) =>
                buildTextElement(el, params.deckWidth, params.deckHeight, params.makeUid),
              ),
              deletedXmlIds: [],
              backgroundOverride: bg,
            };
          });
          nextActiveIdx = 0;
          changedCount += 1;
        }
        break;
      }
      case "add_slide": {
        const bgColor = normalizeHexColor(op.background, DEFAULT_BG_COLOR);
        const bg: EditableSlideBackground = { kind: "solid", color: bgColor };
        const created: EditableSlide = {
          uid: params.makeUid("slide"),
          sourcePart: null,
          baseModel: createEmptyBaseModel(params.deckWidth, params.deckHeight, bg),
          elements: op.elements.map((el) =>
            buildTextElement(el, params.deckWidth, params.deckHeight, params.makeUid),
          ),
          deletedXmlIds: [],
          backgroundOverride: bg,
        };
        const insertAt =
          typeof op.insertAt === "number" && Number.isInteger(op.insertAt)
            ? Math.max(0, Math.min(nextSlides.length, op.insertAt))
            : nextSlides.length;
        nextSlides.splice(insertAt, 0, created);
        nextActiveIdx = insertAt;
        changedCount += 1;
        break;
      }
      case "duplicate_slide": {
        const source = nextSlides[op.slideIndex];
        if (!source) break;
        const copy = cloneSlideWithNewUids(source, params.makeUid);
        const insertAt =
          typeof op.insertAt === "number" && Number.isInteger(op.insertAt)
            ? Math.max(0, Math.min(nextSlides.length, op.insertAt))
            : op.slideIndex + 1;
        nextSlides.splice(insertAt, 0, copy);
        nextActiveIdx = insertAt;
        changedCount += 1;
        break;
      }
      case "delete_slide": {
        if (nextSlides.length <= 1) break;
        if (op.slideIndex < 0 || op.slideIndex >= nextSlides.length) break;
        nextSlides.splice(op.slideIndex, 1);
        if (nextActiveIdx >= nextSlides.length) {
          nextActiveIdx = nextSlides.length - 1;
        }
        changedCount += 1;
        break;
      }
      case "reorder_slide": {
        if (
          op.fromIndex < 0 ||
          op.fromIndex >= nextSlides.length ||
          op.toIndex < 0 ||
          op.toIndex >= nextSlides.length ||
          op.fromIndex === op.toIndex
        ) {
          break;
        }
        const [moved] = nextSlides.splice(op.fromIndex, 1);
        if (!moved) break;
        nextSlides.splice(op.toIndex, 0, moved);
        nextActiveIdx = op.toIndex;
        changedCount += 1;
        break;
      }
      case "set_background": {
        const target = nextSlides[op.slideIndex];
        if (!target) break;
        const color = normalizeHexColor(op.color, DEFAULT_BG_COLOR);
        target.backgroundOverride = { kind: "solid", color };
        nextActiveIdx = op.slideIndex;
        changedCount += 1;
        break;
      }
      case "add_text_box": {
        const target = nextSlides[op.slideIndex];
        if (!target) break;
        target.elements.push(buildTextElement(op.element, params.deckWidth, params.deckHeight, params.makeUid));
        nextActiveIdx = op.slideIndex;
        changedCount += 1;
        break;
      }
      case "update_text_box": {
        const target = nextSlides[op.slideIndex];
        if (!target) break;
        let updated = false;
        target.elements = target.elements.map((el): EditableElement => {
          if (el.id !== op.elementId || el.kind !== "text") return el;
          updated = true;
          const patch = op.patch;
          const xPct = patch.x !== undefined ? clampPct(patch.x, 0, 100 - MIN_BOX_PCT) : emuToPct(el.x, params.deckWidth);
          const yPct = patch.y !== undefined ? clampPct(patch.y, 0, 100 - MIN_BOX_PCT) : emuToPct(el.y, params.deckHeight);
          const wPct = patch.w !== undefined ? clampPct(patch.w, MIN_BOX_PCT, 100 - xPct) : emuToPct(el.w, params.deckWidth);
          const hPct = patch.h !== undefined ? clampPct(patch.h, MIN_BOX_PCT, 100 - yPct) : emuToPct(el.h, params.deckHeight);
          const hasFillPatch = Object.prototype.hasOwnProperty.call(patch, "fillColor");
          return {
            ...el,
            x: patch.x !== undefined ? pctToEmu(xPct, params.deckWidth) : el.x,
            y: patch.y !== undefined ? pctToEmu(yPct, params.deckHeight) : el.y,
            w: patch.w !== undefined ? pctToEmu(wPct, params.deckWidth) : el.w,
            h: patch.h !== undefined ? pctToEmu(hPct, params.deckHeight) : el.h,
            text: patch.text !== undefined ? String(patch.text) : el.text,
            fontFamily: patch.fontFamily !== undefined ? patch.fontFamily.trim() || el.fontFamily : el.fontFamily,
            fontSize:
              patch.fontSize !== undefined && Number.isFinite(patch.fontSize)
                ? Math.max(8, Math.min(144, Math.round(patch.fontSize)))
                : el.fontSize,
            bold: patch.bold !== undefined ? Boolean(patch.bold) : el.bold,
            italic: patch.italic !== undefined ? Boolean(patch.italic) : el.italic,
            underline: patch.underline !== undefined ? Boolean(patch.underline) : el.underline,
            color: patch.color !== undefined ? normalizeHexColor(patch.color, el.color) : el.color,
            align:
              patch.align === "l" || patch.align === "ctr" || patch.align === "r" ? patch.align : el.align,
            valign:
              patch.valign === "t" || patch.valign === "ctr" || patch.valign === "b" ? patch.valign : el.valign,
            fillColor: hasFillPatch
              ? patch.fillColor
                ? normalizeHexColor(patch.fillColor, "#1E293B")
                : null
              : el.fillColor,
            dirty: true,
            textDirty: true,
            fillDirty: el.fillDirty || hasFillPatch,
          };
        });
        if (updated) {
          nextActiveIdx = op.slideIndex;
          changedCount += 1;
        }
        break;
      }
      case "delete_element": {
        const target = nextSlides[op.slideIndex];
        if (!target) break;
        const found = target.elements.find((el) => el.id === op.elementId);
        if (!found) break;
        target.elements = target.elements.filter((el) => el.id !== op.elementId);
        if (found.xmlId && !target.deletedXmlIds.includes(found.xmlId)) {
          target.deletedXmlIds.push(found.xmlId);
        }
        nextActiveIdx = op.slideIndex;
        changedCount += 1;
        break;
      }
    }
  }

  return {
    title: nextTitle,
    slides: nextSlides,
    activeSlideIdx: Math.max(0, Math.min(nextActiveIdx, Math.max(0, nextSlides.length - 1))),
    changedCount,
  };
}

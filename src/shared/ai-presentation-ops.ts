import {
  buildEditableSlideFromTemplate,
  createEmptyBaseModel,
  DECK_TEMPLATES,
  type DeckTemplate,
  type DeckTemplateSlideRole,
} from "./deck-templates";
import type {
  AiLayerDirection,
  AiPresentationOp,
  AiSlideAlignAction,
  AiSlideSummary,
  AiTemplateSlideInput,
} from "./types/ai";
import type {
  EditableBorder,
  EditableDashStyle,
  EditableElement,
  EditableShapeElement,
  EditableShapeKind,
  EditableSlide,
  EditableSlideBackground,
  EditableTextElement,
} from "./types/deck-editor";

const MIN_BOX_EMU = 180000;
const EMU_PER_PT = 12700;
const TEXT_PAD_X_EMU = 91440;
const TEXT_PAD_Y_EMU = 45720;
const MIN_AUTOFIT_FONT_PT = 11;

function measureTextLines(
  text: string,
  fontSize: number,
  availWPt: number,
  bold: boolean,
  allCaps: boolean,
  letterSpacing: number,
): { lines: number; maxWordWidthPt: number } {
  const charFactor = (bold ? 0.62 : 0.56) * (allCaps ? 1.12 : 1.0);
  const charAdvancePt = fontSize * charFactor + Math.max(0, letterSpacing);
  const spaceWidthPt = fontSize * 0.28 + Math.max(0, letterSpacing);

  let totalLines = 0;
  let maxWordWidthPt = 0;

  for (const para of text.split(/\r?\n/)) {
    const trimmed = para.trim();
    if (!trimmed) {
      totalLines += 1;
      continue;
    }
    const words = trimmed.split(/\s+/);
    let currentLinePt = 0;
    let paraLines = 1;

    for (const word of words) {
      const wordWidthPt = word.length * charAdvancePt;
      if (wordWidthPt > maxWordWidthPt) maxWordWidthPt = wordWidthPt;

      if (currentLinePt === 0) {
        if (wordWidthPt > availWPt) {
          const wrapped = Math.ceil(wordWidthPt / availWPt);
          paraLines += wrapped - 1;
          currentLinePt = wordWidthPt % availWPt || availWPt;
        } else {
          currentLinePt = wordWidthPt;
        }
      } else if (currentLinePt + spaceWidthPt + wordWidthPt <= availWPt) {
        currentLinePt += spaceWidthPt + wordWidthPt;
      } else {
        paraLines += 1;
        if (wordWidthPt > availWPt) {
          const wrapped = Math.ceil(wordWidthPt / availWPt);
          paraLines += wrapped - 1;
          currentLinePt = wordWidthPt % availWPt || availWPt;
        } else {
          currentLinePt = wordWidthPt;
        }
      }
    }

    totalLines += paraLines;
  }

  return { lines: Math.max(1, totalLines), maxWordWidthPt };
}

/** Shrinks fontSize (and loosens tall lineSpacing when dense) so AI-generated text never overflows or clips. */
export function fitTextElementToBox(el: EditableTextElement): EditableTextElement {
  if (!el.text.trim()) return el;

  const availWPt = Math.max(24, (el.w - TEXT_PAD_X_EMU * 2) / EMU_PER_PT);
  const availHPt = Math.max(14, (el.h - TEXT_PAD_Y_EMU * 2) / EMU_PER_PT);
  const bold = el.bold;
  const allCaps = Boolean(el.allCaps);
  const letterSpacing = el.letterSpacing ?? 0;
  const origLineSpacing = el.lineSpacing ?? 1.2;

  const fitsAt = (size: number, lineSpacing: number): boolean => {
    const { lines, maxWordWidthPt } = measureTextLines(
      el.text,
      size,
      availWPt,
      bold,
      allCaps,
      letterSpacing,
    );
    const fitsHorizontal = maxWordWidthPt <= availWPt * 0.98;
    const fitsVertical = lines * size * lineSpacing * 1.08 <= availHPt;
    return fitsHorizontal && fitsVertical;
  };

  if (fitsAt(el.fontSize, origLineSpacing)) return el;

  let nextLineSpacing = origLineSpacing;
  if (origLineSpacing > 1.22) {
    nextLineSpacing = 1.2;
    if (fitsAt(el.fontSize, nextLineSpacing)) {
      return {
        ...el,
        lineSpacing: nextLineSpacing,
        dirty: true,
        textDirty: true,
        styleDirty: true,
      };
    }
  }

  let nextSize = Math.floor(el.fontSize);
  while (nextSize > MIN_AUTOFIT_FONT_PT && !fitsAt(nextSize, nextLineSpacing)) {
    nextSize -= 1;
  }

  return {
    ...el,
    fontSize: Math.min(el.fontSize, nextSize),
    lineSpacing: nextLineSpacing,
    dirty: true,
    textDirty: true,
    styleDirty: true,
  };
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function normalizeHex(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  const six = /^#?([0-9a-f]{6})$/i.exec(trimmed);
  if (six) return `#${six[1]!.toUpperCase()}`;
  const three = /^#?([0-9a-f]{3})$/i.exec(trimmed);
  if (three) {
    const [r, g, b] = three[1]!;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

function pctToEmu(val: unknown, dimEmu: number, referencePx: number, fallbackPct: number): number {
  const num = typeof val === "number" && Number.isFinite(val) ? val : fallbackPct;
  // Values in 0..100 are treated as normalized percentages; values >100 are scaled from 1280x720 px.
  const pct = num > 100 ? (num / referencePx) * 100 : num;
  return Math.round((clamp(pct, -10, 110) / 100) * dimEmu);
}

function pctSizeToEmu(val: unknown, dimEmu: number, referencePx: number, fallbackPct: number): number {
  const num = typeof val === "number" && Number.isFinite(val) ? val : fallbackPct;
  const pct = num > 100 ? (num / referencePx) * 100 : num;
  return Math.max(MIN_BOX_EMU, Math.round((clamp(pct, 1, 100) / 100) * dimEmu));
}

function normalizeDash(raw: unknown): EditableDashStyle {
  if (raw === "dash" || raw === "dashed") return "dash";
  if (raw === "dot" || raw === "dotted") return "dot";
  return "solid";
}

function normalizeBorder(raw: unknown, defaultColor = "#FFFFFF"): EditableBorder | null {
  if (raw === null || raw === false) return null;
  if (typeof raw === "string") {
    return {
      color: normalizeHex(raw, defaultColor),
      widthPt: 2,
      dash: "solid",
      opacity: 100,
    };
  }
  if (typeof raw !== "object") return null;
  const rec = raw as Record<string, unknown>;
  const widthPt = typeof rec.widthPt === "number" && Number.isFinite(rec.widthPt)
    ? clamp(rec.widthPt, 0.5, 24)
    : typeof rec.width === "number" && Number.isFinite(rec.width)
      ? clamp(rec.width, 0.5, 24)
      : 2;
  const opacity = typeof rec.opacity === "number" && Number.isFinite(rec.opacity)
    ? clamp(Math.round(rec.opacity), 10, 100)
    : 100;
  return {
    color: normalizeHex(rec.color, defaultColor),
    widthPt,
    dash: normalizeDash(rec.dash),
    opacity,
  };
}

function normalizeBackground(raw: unknown, fallback: EditableSlideBackground): EditableSlideBackground {
  if (!raw) return fallback;
  if (typeof raw === "string") {
    return { kind: "solid", color: normalizeHex(raw, "#0F172A") };
  }
  if (typeof raw !== "object") return fallback;
  const rec = raw as Record<string, unknown>;
  if (rec.kind === "original") return { kind: "original" };
  if (rec.kind === "gradient") {
    return {
      kind: "gradient",
      color1: normalizeHex(rec.color1, "#0B1938"),
      color2: normalizeHex(rec.color2, "#162C5E"),
      angle: typeof rec.angle === "number" && Number.isFinite(rec.angle)
        ? ((Math.round(rec.angle) % 360) + 360) % 360
        : 135,
    };
  }
  if (rec.kind === "solid") {
    return { kind: "solid", color: normalizeHex(rec.color, "#0F172A") };
  }
  return fallback;
}

function normalizeShapeKind(raw: unknown): EditableShapeKind {
  const s = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (s === "line") return "line";
  if (s === "ellipse" || s === "circle" || s === "oval") return "ellipse";
  if (s === "roundrect" || s === "round_rect" || s === "rounded" || s === "roundedbox") return "roundRect";
  return "rect";
}

function resolveTemplate(query: unknown): DeckTemplate | null {
  if (typeof query !== "string") return null;
  const needle = query.trim().toLowerCase();
  if (!needle) return null;
  return (
    DECK_TEMPLATES.find((t) => t.id.toLowerCase() === needle || t.name.toLowerCase() === needle) ??
    DECK_TEMPLATES.find((t) => needle.includes(t.id.toLowerCase())) ??
    null
  );
}

function describeBackground(bg: EditableSlideBackground): string {
  if (bg.kind === "solid") return `solid ${bg.color}`;
  if (bg.kind === "gradient") return `gradient ${bg.color1}->${bg.color2} (${bg.angle}deg)`;
  if (bg.kind === "image") return "image background";
  return "original slide background";
}

export function summarizeDeckForAi(
  title: string,
  slides: readonly EditableSlide[],
  activeSlideIdx: number,
  width: number,
  height: number,
): AiSlideSummary[] {
  void title;
  void activeSlideIdx;
  const safeW = width > 0 ? width : 12192000;
  const safeH = height > 0 ? height : 6858000;

  return slides.map((slide, idx) => ({
    slideIndex: idx + 1,
    background: describeBackground(slide.backgroundOverride),
    elements: slide.elements.map((el) => {
      const base = {
        id: el.id,
        kind: el.kind,
        xPct: Math.round((el.x / safeW) * 100),
        yPct: Math.round((el.y / safeH) * 100),
        wPct: Math.round((el.w / safeW) * 100),
        hPct: Math.round((el.h / safeH) * 100),
      };
      if (el.kind === "text") {
        const snippet = el.text.replace(/\s+/g, " ").trim().slice(0, 90);
        return {
          ...base,
          fontSize: Math.round(el.fontSize),
          text: snippet,
        };
      }
      if (el.kind === "shape") {
        return {
          ...base,
          shapeKind: el.shapeKind,
        };
      }
      return base;
    }),
  }));
}

function applyTextsToTemplateSlide(
  slide: EditableSlide,
  texts?: readonly string[],
  clearText?: boolean,
): EditableSlide {
  if (clearText) {
    return {
      ...slide,
      elements: slide.elements.filter((el) => el.kind !== "text"),
    };
  }
  if (!texts || texts.length === 0) return slide;

  const cleaned = texts.map((t) => String(t ?? "")).filter((t) => t.trim().length > 0);
  if (cleaned.length === 0) return slide;

  const textEntries = slide.elements
    .map((el, idx) => ({ el, idx }))
    .filter((item): item is { el: EditableTextElement; idx: number } => item.el.kind === "text");

  if (textEntries.length === 0) return slide;

  const nextTextByIndex = new Map<number, string>();
  const keepIndexes = new Set<number>();

  if (cleaned.length >= textEntries.length) {
    for (let i = 0; i < textEntries.length; i++) {
      const target = textEntries[i]!;
      const value =
        i === textEntries.length - 1 && cleaned.length > textEntries.length
          ? cleaned.slice(i).join("\n")
          : cleaned[i]!;
      nextTextByIndex.set(target.idx, value);
      keepIndexes.add(target.idx);
    }
  } else {
    // Fewer provided strings than template text slots:
    // Prefer the largest font slot (main title) first so eyebrow placeholders like "SERMON SERIES" don't stay stale.
    let mainPos = 0;
    let bestSize = -1;
    for (let i = 0; i < textEntries.length; i++) {
      if (textEntries[i]!.el.fontSize > bestSize) {
        bestSize = textEntries[i]!.el.fontSize;
        mainPos = i;
      }
    }

    if (cleaned.length === 1) {
      const target = textEntries[mainPos]!;
      nextTextByIndex.set(target.idx, cleaned[0]!);
      keepIndexes.add(target.idx);
    } else if (cleaned.length === 2 && mainPos > 0 && textEntries.length >= 3) {
      const titleEntry = textEntries[mainPos]!;
      const secondaryEntry = textEntries[mainPos + 1] ?? textEntries[0]!;
      nextTextByIndex.set(titleEntry.idx, cleaned[0]!);
      nextTextByIndex.set(secondaryEntry.idx, cleaned[1]!);
      keepIndexes.add(titleEntry.idx);
      keepIndexes.add(secondaryEntry.idx);
    } else {
      for (let i = 0; i < cleaned.length; i++) {
        const target = textEntries[i]!;
        nextTextByIndex.set(target.idx, cleaned[i]!);
        keepIndexes.add(target.idx);
      }
    }
  }

  const nextElements: EditableElement[] = [];
  for (let i = 0; i < slide.elements.length; i++) {
    const el = slide.elements[i]!;
    if (el.kind !== "text") {
      nextElements.push(el);
      continue;
    }
    if (!keepIndexes.has(i)) continue;
    nextElements.push(
      fitTextElementToBox({
        ...el,
        text: nextTextByIndex.get(i) ?? el.text,
        dirty: true,
        textDirty: true,
      }),
    );
  }

  return {
    ...slide,
    elements: nextElements,
  };
}

function cloneElementDeep(el: EditableElement, nextUid: (prefix: string) => string): EditableElement {
  return {
    ...el,
    id: nextUid("el"),
    xmlId: null,
    sourceElementIndex: null,
    dirty: true,
    styleDirty: true,
    ...(el.kind === "text" ? { textDirty: true, fillDirty: true } : {}),
    border: el.border ? { ...el.border } : null,
  };
}

function cloneSlideWithAliases(
  source: EditableSlide,
  nextUid: (prefix: string) => string,
): { slide: EditableSlide; aliases: Map<string, string> } {
  const aliases = new Map<string, string>();
  const elements = source.elements.map((el) => {
    const cloned = cloneElementDeep(el, nextUid);
    aliases.set(el.id, cloned.id);
    return cloned;
  });
  return {
    slide: {
      ...source,
      uid: nextUid("slide"),
      sourcePart: null,
      elements,
      deletedXmlIds: [],
      backgroundOverride: { ...source.backgroundOverride },
    },
    aliases,
  };
}

function resolveElementIndex(
  slide: EditableSlide,
  elementId: string,
  aliasesBySlideUid: Map<string, Map<string, string>>,
): number {
  const direct = slide.elements.findIndex((e) => e.id === elementId);
  if (direct >= 0) return direct;
  const alias = aliasesBySlideUid.get(slide.uid)?.get(elementId);
  if (alias) {
    const viaAlias = slide.elements.findIndex((e) => e.id === alias);
    if (viaAlias >= 0) return viaAlias;
  }
  return -1;
}

export function applyAiPresentationOps(
  initialSlides: readonly EditableSlide[],
  initialTitle: string,
  width: number,
  height: number,
  rawOps: readonly unknown[],
  nextUid: (prefix: string) => string,
): {
  title: string;
  slides: EditableSlide[];
  activeSlideIndex: number;
  appliedCount: number;
} {
  let title = initialTitle;
  let slides: EditableSlide[] = initialSlides.map((s) => ({
    ...s,
    elements: s.elements.map((e) => ({ ...e, border: e.border ? { ...e.border } : null })),
    deletedXmlIds: [...s.deletedXmlIds],
    backgroundOverride: { ...s.backgroundOverride },
  }));
  let activeSlideIndex = 0;
  let appliedCount = 0;
  const aliasesBySlideUid = new Map<string, Map<string, string>>();

  const clampSlideIdx = (oneBased: unknown, fallback = 0): number => {
    if (slides.length === 0) return 0;
    if (typeof oneBased !== "number" || !Number.isFinite(oneBased)) return fallback;
    return clamp(Math.round(oneBased) - 1, 0, slides.length - 1);
  };

  for (const raw of rawOps) {
    if (!raw || typeof raw !== "object") continue;
    const rec = raw as Record<string, unknown>;
    const rawOp = rec.op ?? rec.type;
    const opName = typeof rawOp === "string" ? rawOp.trim() : "";
    if (!opName) continue;

    switch (opName as AiPresentationOp["op"]) {
      case "set_title": {
        if (typeof rec.title === "string" && rec.title.trim()) {
          title = rec.title.trim().slice(0, 140);
          appliedCount += 1;
        }
        break;
      }

      case "use_template": {
        const tpl = resolveTemplate(rec.template) ?? DECK_TEMPLATES[0]!;
        const specs = tpl.buildSlides(width, height);
        const byRole: Record<DeckTemplateSlideRole, (typeof specs)[number]> = {
          intro: specs[0],
          body: specs[1],
          conclusion: specs[2],
        };
        const replaceAll = rec.replaceAll !== false;
        const clearText = rec.clearText === true;

        let builtSlides: EditableSlide[] = [];
        if (Array.isArray(rec.slides) && rec.slides.length > 0) {
          builtSlides = rec.slides.map((entry) => {
            const item = (entry && typeof entry === "object" ? entry : {}) as AiTemplateSlideInput;
            const role: DeckTemplateSlideRole =
              item.role === "intro" || item.role === "conclusion" ? item.role : "body";
            const built = buildEditableSlideFromTemplate(byRole[role], width, height, nextUid);
            return applyTextsToTemplateSlide(built, item.texts, item.clearText ?? clearText);
          });
        } else {
          const intro = applyTextsToTemplateSlide(
            buildEditableSlideFromTemplate(specs[0], width, height, nextUid),
            Array.isArray(rec.introTexts) ? (rec.introTexts as string[]) : undefined,
            clearText,
          );
          const body = applyTextsToTemplateSlide(
            buildEditableSlideFromTemplate(specs[1], width, height, nextUid),
            Array.isArray(rec.bodyTexts) ? (rec.bodyTexts as string[]) : undefined,
            clearText,
          );
          const conclusion = applyTextsToTemplateSlide(
            buildEditableSlideFromTemplate(specs[2], width, height, nextUid),
            Array.isArray(rec.conclusionTexts) ? (rec.conclusionTexts as string[]) : undefined,
            clearText,
          );
          builtSlides = [intro, body, conclusion];
        }

        if (builtSlides.length > 0) {
          slides = replaceAll ? builtSlides : [...slides, ...builtSlides];
          activeSlideIndex = replaceAll ? 0 : slides.length - builtSlides.length;
          appliedCount += 1;
        }
        break;
      }

      case "insert_template_slide": {
        const tpl = resolveTemplate(rec.template) ?? DECK_TEMPLATES[0]!;
        const specs = tpl.buildSlides(width, height);
        const role: DeckTemplateSlideRole =
          rec.role === "intro" || rec.role === "conclusion" ? rec.role : "body";
        const spec = role === "intro" ? specs[0] : role === "conclusion" ? specs[2] : specs[1];
        const built = applyTextsToTemplateSlide(
          buildEditableSlideFromTemplate(spec, width, height, nextUid),
          Array.isArray(rec.texts) ? (rec.texts as string[]) : undefined,
          rec.clearText === true,
        );
        const insertAt =
          typeof rec.afterSlide === "number" && Number.isFinite(rec.afterSlide)
            ? clamp(Math.round(rec.afterSlide), 0, slides.length)
            : slides.length;
        slides = [...slides.slice(0, insertAt), built, ...slides.slice(insertAt)];
        activeSlideIndex = insertAt;
        appliedCount += 1;
        break;
      }

      case "add_slide": {
        const fallbackBg: EditableSlideBackground =
          slides[activeSlideIndex]?.backgroundOverride.kind === "solid" ||
          slides[activeSlideIndex]?.backgroundOverride.kind === "gradient"
            ? { ...slides[activeSlideIndex]!.backgroundOverride }
            : { kind: "solid", color: "#0F172A" };
        const bg = normalizeBackground(rec.bg, fallbackBg);
        const created: EditableSlide = {
          uid: nextUid("slide"),
          sourcePart: null,
          baseModel: createEmptyBaseModel(width, height, bg),
          elements: [],
          deletedXmlIds: [],
          backgroundOverride: bg,
        };
        const insertAt =
          typeof rec.afterSlide === "number" && Number.isFinite(rec.afterSlide)
            ? clamp(Math.round(rec.afterSlide), 0, slides.length)
            : slides.length;
        slides = [...slides.slice(0, insertAt), created, ...slides.slice(insertAt)];
        activeSlideIndex = insertAt;
        appliedCount += 1;
        break;
      }

      case "duplicate_slide": {
        if (slides.length === 0) break;
        const srcIdx = clampSlideIdx(rec.slideIndex, activeSlideIndex);
        const source = slides[srcIdx];
        if (!source) break;
        const { slide: cloned, aliases } = cloneSlideWithAliases(source, nextUid);
        aliasesBySlideUid.set(cloned.uid, aliases);
        const insertAt =
          typeof rec.afterSlide === "number" && Number.isFinite(rec.afterSlide)
            ? clamp(Math.round(rec.afterSlide), 0, slides.length)
            : srcIdx + 1;
        slides = [...slides.slice(0, insertAt), cloned, ...slides.slice(insertAt)];
        activeSlideIndex = insertAt;
        appliedCount += 1;
        break;
      }

      case "move_slide": {
        if (slides.length <= 1) break;
        const fromIdx = clampSlideIdx(rec.fromSlide, -1);
        const toIdx = clampSlideIdx(rec.toSlide, -1);
        if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) break;
        const next = [...slides];
        const [moved] = next.splice(fromIdx, 1);
        if (moved) {
          next.splice(toIdx, 0, moved);
          slides = next;
          activeSlideIndex = toIdx;
          appliedCount += 1;
        }
        break;
      }

      case "delete_slide": {
        if (slides.length <= 1) break;
        const idx = clampSlideIdx(rec.slideIndex, -1);
        if (idx < 0) break;
        slides = slides.filter((_, i) => i !== idx);
        activeSlideIndex = Math.min(activeSlideIndex, slides.length - 1);
        appliedCount += 1;
        break;
      }

      case "set_background": {
        if (slides.length === 0) break;
        const idx = clampSlideIdx(rec.slideIndex, activeSlideIndex);
        const currentBg = slides[idx]?.backgroundOverride ?? { kind: "solid", color: "#0F172A" };
        const bg = normalizeBackground(rec.bg, currentBg);
        if (rec.applyToAll) {
          slides = slides.map((s) => ({ ...s, backgroundOverride: { ...bg } }));
        } else {
          slides = slides.map((s, i) => (i === idx ? { ...s, backgroundOverride: { ...bg } } : s));
        }
        appliedCount += 1;
        break;
      }

      case "add_text": {
        if (slides.length === 0) break;
        const idx = clampSlideIdx(rec.slideIndex, activeSlideIndex);
        const target = slides[idx];
        if (!target) break;
        const newEl: EditableTextElement = {
          id: nextUid("el"),
          kind: "text",
          xmlId: null,
          sourceElementIndex: null,
          dirty: true,
          textDirty: true,
          fillDirty: true,
          styleDirty: true,
          x: pctToEmu(rec.x, width, 1280, 10),
          y: pctToEmu(rec.y, height, 720, 20),
          w: pctSizeToEmu(rec.w, width, 1280, 80),
          h: pctSizeToEmu(rec.h, height, 720, 18),
          rot: typeof rec.rot === "number" && Number.isFinite(rec.rot) ? ((Math.round(rec.rot) % 360) + 360) % 360 : 0,
          text: typeof rec.text === "string" ? rec.text : "",
          fontFamily: typeof rec.fontFamily === "string" && rec.fontFamily.trim() ? rec.fontFamily.trim() : "Montserrat",
          fontSize: typeof rec.fontSize === "number" && Number.isFinite(rec.fontSize) ? clamp(Math.round(rec.fontSize), 8, 144) : 28,
          bold: Boolean(rec.bold),
          italic: Boolean(rec.italic),
          underline: Boolean(rec.underline),
          allCaps: Boolean(rec.allCaps),
          color: normalizeHex(rec.color, "#FFFFFF"),
          align: rec.align === "ctr" || rec.align === "r" ? rec.align : "l",
          valign: rec.valign === "t" || rec.valign === "b" ? rec.valign : "ctr",
          lineSpacing: typeof rec.lineSpacing === "number" && Number.isFinite(rec.lineSpacing) ? clamp(rec.lineSpacing, 0.8, 3) : 1.2,
          letterSpacing: typeof rec.letterSpacing === "number" && Number.isFinite(rec.letterSpacing) ? clamp(rec.letterSpacing, -2, 20) : 0,
          fillColor: rec.fillColor ? normalizeHex(rec.fillColor, "#1E293B") : null,
          fillOpacity: typeof rec.fillOpacity === "number" && Number.isFinite(rec.fillOpacity) ? clamp(Math.round(rec.fillOpacity), 0, 100) : 100,
          border: normalizeBorder(rec.border),
          cornerRadius: typeof rec.cornerRadius === "number" && Number.isFinite(rec.cornerRadius) ? clamp(Math.round(rec.cornerRadius), 0, 50) : 0,
          shadow: Boolean(rec.shadow),
        };
        const fitted = fitTextElementToBox(newEl);
        slides = slides.map((s, i) => (i === idx ? { ...s, elements: [...s.elements, fitted] } : s));
        activeSlideIndex = idx;
        appliedCount += 1;
        break;
      }

      case "update_text": {
        if (slides.length === 0 || typeof rec.elementId !== "string") break;
        const idx = clampSlideIdx(rec.slideIndex, activeSlideIndex);
        const slide = slides[idx];
        if (!slide) break;
        const elIdx = resolveElementIndex(slide, rec.elementId, aliasesBySlideUid);
        if (elIdx < 0) break;
        const existing = slide.elements[elIdx]!;
        if (existing.kind !== "text") break;

        const updated: EditableTextElement = {
          ...existing,
          dirty: true,
          textDirty: true,
          fillDirty: rec.fillColor !== undefined || rec.fillOpacity !== undefined ? true : existing.fillDirty,
          styleDirty: true,
          ...(rec.x !== undefined ? { x: pctToEmu(rec.x, width, 1280, 10) } : {}),
          ...(rec.y !== undefined ? { y: pctToEmu(rec.y, height, 720, 20) } : {}),
          ...(rec.w !== undefined ? { w: pctSizeToEmu(rec.w, width, 1280, 80) } : {}),
          ...(rec.h !== undefined ? { h: pctSizeToEmu(rec.h, height, 720, 18) } : {}),
          ...(typeof rec.rot === "number" && Number.isFinite(rec.rot)
            ? { rot: ((Math.round(rec.rot) % 360) + 360) % 360 }
            : {}),
          ...(typeof rec.text === "string" ? { text: rec.text } : {}),
          ...(typeof rec.fontFamily === "string" && rec.fontFamily.trim()
            ? { fontFamily: rec.fontFamily.trim() }
            : {}),
          ...(typeof rec.fontSize === "number" && Number.isFinite(rec.fontSize)
            ? { fontSize: clamp(Math.round(rec.fontSize), 8, 144) }
            : {}),
          ...(typeof rec.bold === "boolean" ? { bold: rec.bold } : {}),
          ...(typeof rec.italic === "boolean" ? { italic: rec.italic } : {}),
          ...(typeof rec.underline === "boolean" ? { underline: rec.underline } : {}),
          ...(typeof rec.allCaps === "boolean" ? { allCaps: rec.allCaps } : {}),
          ...(rec.color !== undefined ? { color: normalizeHex(rec.color, existing.color) } : {}),
          ...(rec.align === "l" || rec.align === "ctr" || rec.align === "r" ? { align: rec.align } : {}),
          ...(rec.valign === "t" || rec.valign === "ctr" || rec.valign === "b" ? { valign: rec.valign } : {}),
          ...(typeof rec.lineSpacing === "number" && Number.isFinite(rec.lineSpacing)
            ? { lineSpacing: clamp(rec.lineSpacing, 0.8, 3) }
            : {}),
          ...(typeof rec.letterSpacing === "number" && Number.isFinite(rec.letterSpacing)
            ? { letterSpacing: clamp(rec.letterSpacing, -2, 20) }
            : {}),
          ...(rec.fillColor !== undefined
            ? { fillColor: rec.fillColor === null ? null : normalizeHex(rec.fillColor, "#1E293B") }
            : {}),
          ...(typeof rec.fillOpacity === "number" && Number.isFinite(rec.fillOpacity)
            ? { fillOpacity: clamp(Math.round(rec.fillOpacity), 0, 100) }
            : {}),
          ...(rec.border !== undefined ? { border: normalizeBorder(rec.border) } : {}),
          ...(typeof rec.cornerRadius === "number" && Number.isFinite(rec.cornerRadius)
            ? { cornerRadius: clamp(Math.round(rec.cornerRadius), 0, 50) }
            : {}),
          ...(typeof rec.shadow === "boolean" ? { shadow: rec.shadow } : {}),
        };

        const fittedUpdated = fitTextElementToBox(updated);
        slides = slides.map((s, i) =>
          i === idx
            ? { ...s, elements: s.elements.map((e, ei) => (ei === elIdx ? fittedUpdated : e)) }
            : s,
        );
        activeSlideIndex = idx;
        appliedCount += 1;
        break;
      }

      case "add_shape": {
        if (slides.length === 0) break;
        const idx = clampSlideIdx(rec.slideIndex, activeSlideIndex);
        const target = slides[idx];
        if (!target) break;
        const shapeKind = normalizeShapeKind(rec.shapeKind ?? rec.shape ?? rec.shapeType);
        const isLine = shapeKind === "line";
        const borderInput = rec.border ?? rec.stroke ?? rec.lineColor ?? (isLine ? rec.color : undefined);
        const defaultLineColor = normalizeHex(rec.fillColor ?? rec.fill ?? rec.color, "#FFFFFF");
        const border = isLine
          ? normalizeBorder(borderInput ?? defaultLineColor, defaultLineColor)
          : normalizeBorder(borderInput);
        const rawFill = rec.fillColor !== undefined ? rec.fillColor : rec.fill;
        const fillColor = isLine
          ? null
          : rawFill === null
            ? null
            : rawFill !== undefined
              ? normalizeHex(rawFill, "#1E293B")
              : "#1E293B";

        const newShape: EditableShapeElement = {
          id: nextUid("el"),
          kind: "shape",
          shapeKind,
          xmlId: null,
          sourceElementIndex: null,
          dirty: true,
          styleDirty: true,
          x: pctToEmu(rec.x, width, 1280, 15),
          y: pctToEmu(rec.y, height, 720, isLine ? 48 : 25),
          w: pctSizeToEmu(rec.w ?? rec.width, width, 1280, 70),
          h: isLine
            ? Math.max(Math.round(height * 0.03), pctSizeToEmu(rec.h ?? rec.height, height, 720, 3))
            : pctSizeToEmu(rec.h ?? rec.height, height, 720, 30),
          rot: typeof rec.rot === "number" && Number.isFinite(rec.rot) ? ((Math.round(rec.rot) % 360) + 360) % 360 : 0,
          fillColor,
          fillOpacity: typeof rec.fillOpacity === "number" && Number.isFinite(rec.fillOpacity) ? clamp(Math.round(rec.fillOpacity), 0, 100) : 100,
          border,
          cornerRadius: typeof rec.cornerRadius === "number" && Number.isFinite(rec.cornerRadius)
            ? clamp(Math.round(rec.cornerRadius), 0, 50)
            : shapeKind === "roundRect"
              ? 12
              : 0,
          shadow: Boolean(rec.shadow),
        };
        slides = slides.map((s, i) => (i === idx ? { ...s, elements: [...s.elements, newShape] } : s));
        activeSlideIndex = idx;
        appliedCount += 1;
        break;
      }

      case "update_shape": {
        if (slides.length === 0 || typeof rec.elementId !== "string") break;
        const idx = clampSlideIdx(rec.slideIndex, activeSlideIndex);
        const slide = slides[idx];
        if (!slide) break;
        const elIdx = resolveElementIndex(slide, rec.elementId, aliasesBySlideUid);
        if (elIdx < 0) break;
        const existing = slide.elements[elIdx]!;
        if (existing.kind !== "shape") break;

        const nextKind =
          rec.shapeKind !== undefined || rec.shape !== undefined || rec.shapeType !== undefined
            ? normalizeShapeKind(rec.shapeKind ?? rec.shape ?? rec.shapeType)
            : existing.shapeKind;

        const updated: EditableShapeElement = {
          ...existing,
          shapeKind: nextKind,
          dirty: true,
          styleDirty: true,
          ...(rec.x !== undefined ? { x: pctToEmu(rec.x, width, 1280, 15) } : {}),
          ...(rec.y !== undefined ? { y: pctToEmu(rec.y, height, 720, 25) } : {}),
          ...(rec.w !== undefined ? { w: pctSizeToEmu(rec.w, width, 1280, 50) } : {}),
          ...(rec.h !== undefined ? { h: pctSizeToEmu(rec.h, height, 720, 30) } : {}),
          ...(typeof rec.rot === "number" && Number.isFinite(rec.rot)
            ? { rot: ((Math.round(rec.rot) % 360) + 360) % 360 }
            : {}),
          ...(rec.fillColor !== undefined
            ? { fillColor: rec.fillColor === null ? null : normalizeHex(rec.fillColor, "#1E293B") }
            : {}),
          ...(typeof rec.fillOpacity === "number" && Number.isFinite(rec.fillOpacity)
            ? { fillOpacity: clamp(Math.round(rec.fillOpacity), 0, 100) }
            : {}),
          ...(rec.border !== undefined ? { border: normalizeBorder(rec.border) } : {}),
          ...(typeof rec.cornerRadius === "number" && Number.isFinite(rec.cornerRadius)
            ? { cornerRadius: clamp(Math.round(rec.cornerRadius), 0, 50) }
            : {}),
          ...(typeof rec.shadow === "boolean" ? { shadow: rec.shadow } : {}),
        };

        slides = slides.map((s, i) =>
          i === idx
            ? { ...s, elements: s.elements.map((e, ei) => (ei === elIdx ? updated : e)) }
            : s,
        );
        activeSlideIndex = idx;
        appliedCount += 1;
        break;
      }

      case "delete_element": {
        if (slides.length === 0 || typeof rec.elementId !== "string") break;
        const idx = clampSlideIdx(rec.slideIndex, activeSlideIndex);
        const slide = slides[idx];
        if (!slide) break;
        const elIdx = resolveElementIndex(slide, rec.elementId, aliasesBySlideUid);
        if (elIdx < 0) break;
        const target = slide.elements[elIdx]!;
        slides = slides.map((s, i) =>
          i === idx
            ? {
                ...s,
                elements: s.elements.filter((_, ei) => ei !== elIdx),
                deletedXmlIds: target.xmlId ? [...s.deletedXmlIds, target.xmlId] : s.deletedXmlIds,
              }
            : s,
        );
        activeSlideIndex = idx;
        appliedCount += 1;
        break;
      }

      case "set_layer_order": {
        if (slides.length === 0 || typeof rec.elementId !== "string") break;
        const idx = clampSlideIdx(rec.slideIndex, activeSlideIndex);
        const slide = slides[idx];
        if (!slide) break;
        const elIdx = resolveElementIndex(slide, rec.elementId, aliasesBySlideUid);
        if (elIdx < 0) break;
        const count = slide.elements.length;
        const dir = rec.direction as AiLayerDirection;
        const targetIdx =
          dir === "front"
            ? count - 1
            : dir === "back"
              ? 0
              : dir === "forward"
                ? Math.min(count - 1, elIdx + 1)
                : Math.max(0, elIdx - 1);
        if (targetIdx === elIdx) break;
        const nextEls = [...slide.elements];
        const [moved] = nextEls.splice(elIdx, 1);
        if (!moved) break;
        nextEls.splice(targetIdx, 0, { ...moved, dirty: true });
        slides = slides.map((s, i) => (i === idx ? { ...s, elements: nextEls, orderDirty: true } : s));
        activeSlideIndex = idx;
        appliedCount += 1;
        break;
      }

      case "align_element": {
        if (slides.length === 0 || typeof rec.elementId !== "string") break;
        const idx = clampSlideIdx(rec.slideIndex, activeSlideIndex);
        const slide = slides[idx];
        if (!slide) break;
        const elIdx = resolveElementIndex(slide, rec.elementId, aliasesBySlideUid);
        if (elIdx < 0) break;
        const align = rec.align as AiSlideAlignAction;
        const marginX = Math.round(width * 0.05);
        const marginY = Math.round(height * 0.05);
        const el = slide.elements[elIdx]!;
        let nextX = el.x;
        let nextY = el.y;
        if (align === "left") nextX = marginX;
        else if (align === "center") nextX = Math.round((width - el.w) / 2);
        else if (align === "right") nextX = Math.round(width - marginX - el.w);
        else if (align === "top") nextY = marginY;
        else if (align === "middle") nextY = Math.round((height - el.h) / 2);
        else if (align === "bottom") nextY = Math.round(height - marginY - el.h);

        slides = slides.map((s, i) =>
          i === idx
            ? {
                ...s,
                elements: s.elements.map((e, ei) => (ei === elIdx ? { ...e, x: nextX, y: nextY, dirty: true } : e)),
              }
            : s,
        );
        activeSlideIndex = idx;
        appliedCount += 1;
        break;
      }

      default:
        break;
    }
  }

  return {
    title,
    slides,
    activeSlideIndex,
    appliedCount,
  };
}

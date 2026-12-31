import { pastedElement, withElementStyle } from "./element-clipboard";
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
import { buildLayoutSlides, SLIDE_KINDS, type SlideFields, type SlideKind } from "./template-layouts";
import { lineNumbers, skippedLines, type SkippedLine } from "./outline-lines";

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

export function parseCssColorToHex(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!s) return null;
  if (s.toLowerCase() === "white") return "#FFFFFF";
  if (s.toLowerCase() === "black") return "#000000";
  const six = /^#?([0-9a-f]{6})$/i.exec(s);
  if (six) return `#${six[1]!.toUpperCase()}`;
  const three = /^#?([0-9a-f]{3})$/i.exec(s);
  if (three) {
    const [r, g, b] = three[1]!;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const rgba = /^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+))?\s*\)$/i.exec(s);
  if (rgba) {
    const alpha = rgba[4] !== undefined ? Number(rgba[4]) : 1;
    if (Number.isFinite(alpha) && alpha <= 0.05) return null;
    const h = (n: string) => clamp(Math.round(Number(n)), 0, 255).toString(16).padStart(2, "0").toUpperCase();
    return `#${h(rgba[1]!)}${h(rgba[2]!)}${h(rgba[3]!)}`;
  }
  return null;
}

export function relativeLuminance(hex: string): number {
  const clean = parseCssColorToHex(hex) ?? "#000000";
  const r = parseInt(clean.slice(1, 3), 16) / 255;
  const g = parseInt(clean.slice(3, 5), 16) / 255;
  const b = parseInt(clean.slice(5, 7), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const hi = Math.max(lumA, lumB);
  const lo = Math.min(lumA, lumB);
  return (hi + 0.05) / (lo + 0.05);
}

function toneFromHex(hex: string | null): "light" | "dark" | "unknown" {
  if (!hex) return "unknown";
  return relativeLuminance(hex) >= 0.45 ? "light" : "dark";
}

function inferToneFromSlideTexts(slide: EditableSlide): "light" | "dark" | "unknown" {
  let lightVotes = 0;
  let darkVotes = 0;
  for (const el of slide.elements) {
    if (el.kind !== "text" || !el.text.trim()) continue;
    const hex = parseCssColorToHex(el.color);
    if (!hex) continue;
    if (relativeLuminance(hex) >= 0.5) lightVotes += 1;
    else darkVotes += 1;
  }
  if (lightVotes > darkVotes) return "dark";
  if (darkVotes > lightVotes) return "light";
  return "unknown";
}

export function resolveSlideEffectiveBackground(slide: EditableSlide): {
  description: string;
  hex: string | null;
  tone: "light" | "dark" | "unknown";
} {
  const bg = slide.backgroundOverride;
  if (bg.kind === "solid") {
    const hex = parseCssColorToHex(bg.color) ?? "#0F172A";
    const tone = toneFromHex(hex);
    return { description: `solid ${hex} (${tone})`, hex, tone };
  }
  if (bg.kind === "gradient") {
    const c1 = parseCssColorToHex(bg.color1) ?? "#0B1938";
    const c2 = parseCssColorToHex(bg.color2) ?? "#162C5E";
    const avgLum = (relativeLuminance(c1) + relativeLuminance(c2)) / 2;
    const tone: "light" | "dark" = avgLum >= 0.45 ? "light" : "dark";
    return {
      description: `gradient ${c1}->${c2} (${bg.angle}deg, ${tone})`,
      hex: c1,
      tone,
    };
  }
  if (bg.kind === "image") {
    const ovHex = bg.overlayColor ? parseCssColorToHex(bg.overlayColor) : null;
    if (ovHex && (bg.overlayOpacity ?? 0) >= 60) {
      const tone = toneFromHex(ovHex);
      return { description: `image background (${tone}, overlay ${ovHex})`, hex: ovHex, tone };
    }
    const inferred = inferToneFromSlideTexts(slide);
    return {
      description: inferred === "unknown" ? "image background" : `image background (${inferred})`,
      hex: ovHex,
      tone: inferred,
    };
  }

  // backgroundOverride.kind === "original": inspect slide.baseModel.background
  const baseBg = slide.baseModel?.background;
  if (!baseBg) {
    return { description: "original solid #FFFFFF (light)", hex: "#FFFFFF", tone: "light" };
  }
  if (baseBg.kind === "solid") {
    const hex = parseCssColorToHex(baseBg.color);
    if (hex) {
      const tone = toneFromHex(hex);
      return { description: `original solid ${hex} (${tone})`, hex, tone };
    }
  }
  if (baseBg.kind === "linear" || baseBg.kind === "path") {
    const stops = baseBg.stops;
    const c1 = parseCssColorToHex(stops[0]?.color);
    const c2 = parseCssColorToHex(stops[stops.length - 1]?.color);
    if (c1 && c2) {
      const avgLum = (relativeLuminance(c1) + relativeLuminance(c2)) / 2;
      const tone: "light" | "dark" = avgLum >= 0.45 ? "light" : "dark";
      return { description: `original gradient ${c1}->${c2} (${tone})`, hex: c1, tone };
    }
    if (c1) {
      const tone = toneFromHex(c1);
      return { description: `original gradient ${c1} (${tone})`, hex: c1, tone };
    }
  }
  if (baseBg.kind === "pattern") {
    const hex = parseCssColorToHex(baseBg.bg);
    if (hex) {
      const tone = toneFromHex(hex);
      return { description: `original pattern ${hex} (${tone})`, hex, tone };
    }
  }
  const inferred = inferToneFromSlideTexts(slide);
  return {
    description:
      inferred === "unknown"
        ? "original slide background"
        : `original slide background (${inferred})`,
    hex: null,
    tone: inferred,
  };
}

type SlideDesignProfile = {
  tone: "light" | "dark" | "unknown";
  bgHex: string | null;
  titleFont: string | null;
  titleColor: string | null;
  bodyFont: string | null;
  bodyColor: string | null;
  accents: string[];
};

function inferSlideDesignProfile(
  slides: readonly EditableSlide[],
  preferredSlideIdx: number,
): SlideDesignProfile {
  const orderedSlides: EditableSlide[] = [];
  const preferred = slides[preferredSlideIdx];
  if (preferred) orderedSlides.push(preferred);
  for (let i = 0; i < slides.length; i++) {
    if (i !== preferredSlideIdx) orderedSlides.push(slides[i]!);
  }

  let tone: "light" | "dark" | "unknown" = "unknown";
  let bgHex: string | null = null;
  if (orderedSlides[0]) {
    const eff = resolveSlideEffectiveBackground(orderedSlides[0]);
    tone = eff.tone;
    bgHex = eff.hex;
  }
  if (tone === "unknown") {
    for (const s of orderedSlides) {
      const eff = resolveSlideEffectiveBackground(s);
      if (eff.tone !== "unknown") {
        tone = eff.tone;
        bgHex = bgHex ?? eff.hex;
        break;
      }
    }
  }

  const allTextEls: EditableTextElement[] = [];
  const accentSet = new Set<string>();
  for (const s of orderedSlides) {
    for (const el of s.elements) {
      if (el.kind === "text") {
        allTextEls.push(el);
        const fc = el.fillColor ? parseCssColorToHex(el.fillColor) : null;
        if (fc) accentSet.add(fc);
        const bc = el.border?.color ? parseCssColorToHex(el.border.color) : null;
        if (bc) accentSet.add(bc);
      } else if (el.kind === "shape") {
        const fc = el.fillColor ? parseCssColorToHex(el.fillColor) : null;
        if (fc) accentSet.add(fc);
        const bc = el.border?.color ? parseCssColorToHex(el.border.color) : null;
        if (bc) accentSet.add(bc);
      }
    }
  }

  const nonEmptyTexts = allTextEls.filter((el) => el.text.trim().length > 0);
  const pool = nonEmptyTexts.length > 0 ? nonEmptyTexts : allTextEls;
  const sortedBySize = [...pool].sort((a, b) => b.fontSize - a.fontSize);

  const titleEl = sortedBySize[0] ?? null;
  const bodyEl =
    sortedBySize.find((el) => el !== titleEl && el.fontSize < (titleEl?.fontSize ?? 999)) ??
    sortedBySize[sortedBySize.length - 1] ??
    titleEl;

  const titleFont = titleEl?.fontFamily?.trim() || null;
  const titleColor = parseCssColorToHex(titleEl?.color);
  const bodyFont = bodyEl?.fontFamily?.trim() || titleFont;
  const bodyColor = parseCssColorToHex(bodyEl?.color) ?? titleColor;

  if (tone === "unknown" && (bodyColor ?? titleColor)) {
    const sampleHex = bodyColor ?? titleColor!;
    tone = relativeLuminance(sampleHex) >= 0.5 ? "dark" : "light";
  }

  return {
    tone,
    bgHex,
    titleFont,
    titleColor,
    bodyFont,
    bodyColor,
    accents: [...accentSet].slice(0, 4),
  };
}

export function summarizeDeckStyleForAi(
  slides: readonly EditableSlide[],
  activeSlideIdx: number,
): string {
  if (slides.length === 0) return "";
  const profile = inferSlideDesignProfile(slides, activeSlideIdx);
  const parts: string[] = [];
  if (profile.tone !== "unknown") parts.push(`${profile.tone} theme`);
  if (profile.bgHex) parts.push(`bg=${profile.bgHex}`);
  if (profile.titleColor || profile.titleFont) {
    parts.push(`title=${[profile.titleColor, profile.titleFont].filter(Boolean).join(" ")}`);
  }
  if (profile.bodyColor || profile.bodyFont) {
    parts.push(`body=${[profile.bodyColor, profile.bodyFont].filter(Boolean).join(" ")}`);
  }
  if (profile.accents.length > 0) {
    parts.push(`accents=${profile.accents.join(", ")}`);
  }
  return parts.join(" | ");
}

function pickContrastingTextColor(
  preferredColor: string,
  backdropHex: string | null,
  profile: SlideDesignProfile,
): string {
  if (!backdropHex) return preferredColor;
  if (contrastRatio(preferredColor, backdropHex) >= 2.6) {
    return preferredColor;
  }
  const lightInk = "#FFFFFF";
  const darkInk = "#111827";
  const fallbackInk = relativeLuminance(backdropHex) >= 0.45 ? darkInk : lightInk;
  const candidates = [profile.bodyColor, profile.titleColor, fallbackInk, darkInk, lightInk].filter(
    (c): c is string => Boolean(c),
  );
  let best = fallbackInk;
  let bestRatio = contrastRatio(fallbackInk, backdropHex);
  for (const c of candidates) {
    const r = contrastRatio(c, backdropHex);
    if (r >= 4.5) return c;
    if (r > bestRatio) {
      bestRatio = r;
      best = c;
    }
  }
  return best;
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

  return slides.map((slide, idx) => {
    const bgInfo = resolveSlideEffectiveBackground(slide);
    return {
      slideIndex: idx + 1,
      background: bgInfo.description,
      backgroundTone: bgInfo.tone,
      backgroundHex: bgInfo.hex,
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
            fontFamily: el.fontFamily,
            color: parseCssColorToHex(el.color) ?? el.color,
            bold: el.bold,
            align: el.align,
            fillColor: el.fillColor ? (parseCssColorToHex(el.fillColor) ?? el.fillColor) : null,
            text: snippet,
          };
        }
        if (el.kind === "shape") {
          return {
            ...base,
            shapeKind: el.shapeKind,
            fillColor: el.fillColor ? (parseCssColorToHex(el.fillColor) ?? el.fillColor) : null,
            borderColor: el.border?.color ? (parseCssColorToHex(el.border.color) ?? el.border.color) : null,
          };
        }
        return base;
      }),
    };
  });
}

export function normalizeAiText(raw: string): string {
  return raw.replace(/\\r\\n/g, "\n").replace(/\\n/g, "\n").replace(/\\t/g, "  ");
}

function elementsOverlap(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function extractTemplateSlideTexts(raw: Record<string, unknown>): string[] | undefined {
  if (Array.isArray(raw.texts)) {
    return raw.texts.map((v) => String(v ?? ""));
  }
  const out: string[] = [];
  const pushStr = (v: unknown) => {
    if (typeof v === "string" && v.trim()) out.push(v.trim());
  };
  pushStr(raw.eyebrow);
  pushStr(raw.title ?? raw.heading);
  pushStr(raw.subtitle);
  pushStr(raw.body ?? raw.content ?? raw.text);
  const bullets = raw.bullets ?? raw.lines;
  if (Array.isArray(bullets)) {
    const joined = bullets
      .map((b) => String(b ?? "").trim())
      .filter(Boolean)
      .join("\n");
    if (joined) out.push(joined);
  }
  return out.length > 0 ? out : undefined;
}

function applyTextsToTemplateSlide(
  slide: EditableSlide,
  texts?: readonly string[],
  clearText?: boolean,
): EditableSlide {
  const cleaned = (texts ?? []).map((t) => normalizeAiText(String(t ?? ""))).filter((t) => t.trim().length > 0);
  if (clearText && cleaned.length === 0) {
    const removedXmlIds = slide.elements
      .filter((el): el is EditableTextElement => el.kind === "text" && el.xmlId !== null)
      .map((el) => el.xmlId!);
    return {
      ...slide,
      elements: slide.elements.filter((el) => el.kind !== "text"),
      deletedXmlIds: removedXmlIds.length > 0 ? [...slide.deletedXmlIds, ...removedXmlIds] : slide.deletedXmlIds,
    };
  }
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
  const nextDeletedXmlIds = [...slide.deletedXmlIds];
  for (let i = 0; i < slide.elements.length; i++) {
    const el = slide.elements[i]!;
    if (el.kind !== "text") {
      nextElements.push(el);
      continue;
    }
    if (!keepIndexes.has(i)) {
      if (el.xmlId && !nextDeletedXmlIds.includes(el.xmlId)) {
        nextDeletedXmlIds.push(el.xmlId);
      }
      continue;
    }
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
    deletedXmlIds: nextDeletedXmlIds,
  };
}

function cloneElementDeep(el: EditableElement, nextUid: (prefix: string) => string): EditableElement {
  return {
    ...el,
    id: nextUid("el"),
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
      sourcePart: source.sourcePart,
      elements,
      deletedXmlIds: [...source.deletedXmlIds],
      backgroundOverride: { ...source.backgroundOverride },
    },
    aliases,
  };
}

/** Whether a short text is the outline's own words: most of its words are in the lines its slide cites (or, citing none,
 *  anywhere in the outline). «REFLECTION» from «REFLECTION:» is; «THE TWIST» the AI made up is not. */
function isOutlineText(text: string, cited: readonly number[], outline: ReadonlyMap<number, string>): boolean {
  const words = (value: string) => value.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [];
  const mine = words(text);
  if (mine.length === 0) return false;
  // The cited lines and the one before the first: a heading («REFLECTION:») sits on its own line over what it heads.
  const near = cited.length > 0 ? [Math.min(...cited) - 1, ...cited] : [];
  const lines = near.length > 0 ? near.map((n) => outline.get(n) ?? "") : [...outline.values()];
  const theirs = new Set(words(lines.join(" ")));
  return mine.filter((word) => theirs.has(word)).length / mine.length >= 0.6;
}

/** An element by its id, or by its words (`match`): the AI names a box by what it says as reliably as by an id. */
function findElement(
  slide: EditableSlide,
  rec: Record<string, unknown>,
  aliasesBySlideUid: Map<string, Map<string, string>>,
): number {
  if (typeof rec.elementId === "string") {
    const byId = resolveElementIndex(slide, rec.elementId, aliasesBySlideUid);
    if (byId >= 0) return byId;
  }
  const match = typeof rec.match === "string" ? rec.match.trim().toLowerCase() : "";
  if (!match) return -1;
  const texts = slide.elements.map((e, i) => ({ e, i })).filter(({ e }) => e.kind === "text");
  const exact = texts.find(({ e }) => e.kind === "text" && e.text.trim().toLowerCase() === match);
  if (exact) return exact.i;
  const partial = texts.find(({ e }) => e.kind === "text" && e.text.toLowerCase().includes(match));
  return partial ? partial.i : -1;
}

/** How much of the smaller of two boxes the other covers, 0..1. */
function overlapShare(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / Math.max(1, Math.min(a.w * a.h, b.w * b.h));
}

/** The free strip above a slide's first text (`top`) or below its last (`bottom`): where a copied header or footer
 *  covers nothing. */
function freeBand(slide: EditableSlide, height: number, side: "top" | "bottom"): { y: number; h: number } | null {
  const texts = slide.elements.filter((e) => e.kind === "text" && e.text.trim());
  const margin = Math.round(height * 0.02);
  if (texts.length === 0) return side === "top" ? { y: margin, h: Math.round(height * 0.08) } : { y: height - margin - Math.round(height * 0.08), h: Math.round(height * 0.08) };
  if (side === "top") {
    const top = Math.min(...texts.map((e) => e.y));
    return top - margin * 2 >= height * 0.06 ? { y: margin, h: Math.min(Math.round(height * 0.08), top - margin * 2) } : null;
  }
  const bottom = Math.max(...texts.map((e) => e.y + e.h));
  const room = height - bottom - margin * 2;
  return room >= height * 0.06 ? { y: height - margin - Math.min(Math.round(height * 0.08), room), h: Math.min(Math.round(height * 0.08), room) } : null;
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
  /** The numbered outline the request was built from (v1.0.29): a label over a title that is the outline's own words is
   *  kept on a layout with no label box. Without it such labels go, as before. */
  outline?: ReadonlyMap<number, string>,
): {
  title: string;
  slides: EditableSlide[];
  activeSlideIndex: number;
  appliedCount: number;
  /** The template `build_slides` last built from: the deck's look from now on. */
  templateId: string | null;
  /** Each slide `build_slides` made, by uid: the outline lines it shows (`from`, `[]` when it cites none). */
  sources: Map<string, number[]>;
  /** Each such slide's outline item: the slides one item became (a list continued, cards 3 + 2) share it. */
  groups: Map<string, string>;
  /** Lines the AI left out on purpose, and why. */
  skipped: SkippedLine[];
  /** What the copy tools did, for the panel. */
  notes: string[];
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
  let templateId: string | null = null;
  const sources = new Map<string, number[]>();
  const groups = new Map<string, string>();
  const skipped: SkippedLine[] = [];
  const aliasesBySlideUid = new Map<string, Map<string, string>>();
  /** What the copy tools really did, in words for the panel (v1.0.29): the AI's own message can claim what never happened. */
  const notes: string[] = [];
  const untouchedClonedTextIdsBySlideUid = new Map<string, Set<string>>();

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

      // Slides by kind with named fields (v1.0.28): the layout fits the content, never the other way round.
      case "build_slides": {
        const tpl = resolveTemplate(rec.template) ?? DECK_TEMPLATES[0]!;
        const entries = Array.isArray(rec.slides) ? rec.slides : [];
        skipped.push(...skippedLines(rec.skip));
        const built = entries.flatMap((entry, entryIndex) => {
          const item = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
          const kind: SlideKind = SLIDE_KINDS.includes(item.kind as SlideKind) ? (item.kind as SlideKind) : "list";
          const text = (key: string) => (typeof item[key] === "string" ? normalizeAiText(item[key]) : undefined);
          const fields: SlideFields = {
            ...(text("eyebrow") !== undefined ? { eyebrow: text("eyebrow")! } : {}),
            ...(text("title") !== undefined ? { title: text("title")! } : {}),
            ...(text("subtitle") !== undefined ? { subtitle: text("subtitle")! } : {}),
            ...(text("body") !== undefined ? { body: text("body")! } : {}),
            ...(text("text") !== undefined ? { text: text("text")! } : {}),
            ...(text("reference") !== undefined ? { reference: text("reference")! } : {}),
            ...(Array.isArray(item.items) ? { items: item.items.map((v) => normalizeAiText(String(v ?? ""))) } : {}),
          };
          const cited = lineNumbers(item.from);
          if (fields.eyebrow && outline && isOutlineText(fields.eyebrow, cited, outline)) {
            fields.keepLabel = true;
            // A heading taken from the line above the cited ones is shown too: the books count it (v1.0.29).
            const above = Math.min(...cited) - 1;
            if (cited.length > 0 && !cited.includes(above) && isOutlineText(fields.eyebrow, [above + 1], new Map([[above + 1, outline.get(above) ?? ""]])))
              cited.unshift(above);
            // The outline's heading over a title the AI wrote: the heading alone («ANNOUNCEMENTS», not
            // «ANNOUNCEMENTS: Ministry Updates»).
            if (fields.title && !isOutlineText(fields.title, cited, outline)) fields.labelOverTitle = true;
          }
          const made = buildLayoutSlides(tpl.id, kind, fields, width, height, nextUid, fitTextElementToBox);
          const group = `${nextUid("item")}-${entryIndex}`;
          for (const slide of made) {
            sources.set(slide.uid, cited);
            groups.set(slide.uid, group);
          }
          return made;
        });
        if (built.length === 0) break;
        const insertAt =
          typeof rec.afterSlide === "number" && Number.isFinite(rec.afterSlide) && rec.replaceAll !== true
            ? clamp(Math.round(rec.afterSlide), 0, slides.length)
            : null;
        if (insertAt === null) {
          slides = built;
          activeSlideIndex = 0;
        } else {
          slides = [...slides.slice(0, insertAt), ...built, ...slides.slice(insertAt)];
          activeSlideIndex = insertAt;
        }
        templateId = tpl.id;
        appliedCount += 1;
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
            const itemRec = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
            const item = itemRec as AiTemplateSlideInput;
            const role: DeckTemplateSlideRole =
              item.role === "intro" || item.role === "conclusion" ? item.role : "body";
            const built = buildEditableSlideFromTemplate(byRole[role], width, height, nextUid);
            return applyTextsToTemplateSlide(built, extractTemplateSlideTexts(itemRec), item.clearText ?? clearText);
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
          extractTemplateSlideTexts(rec),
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
        const { slide: rawCloned, aliases } = cloneSlideWithAliases(source, nextUid);
        const suppliedTexts = extractTemplateSlideTexts(rec);
        const clearText = rec.clearText === true;
        const cloned =
          suppliedTexts || clearText
            ? applyTextsToTemplateSlide(rawCloned, suppliedTexts, clearText)
            : rawCloned;
        aliasesBySlideUid.set(cloned.uid, aliases);
        if (!suppliedTexts && !clearText) {
          const clonedTextIds = new Set(
            cloned.elements.filter((el) => el.kind === "text").map((el) => el.id),
          );
          if (clonedTextIds.size > 0) {
            untouchedClonedTextIdsBySlideUid.set(cloned.uid, clonedTextIds);
          }
        }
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
        const profile = inferSlideDesignProfile(slides, idx);
        const bgInfo = resolveSlideEffectiveBackground(target);
        const defaultFont = profile.bodyFont || profile.titleFont || "Montserrat";
        const defaultColor =
          profile.bodyColor ||
          profile.titleColor ||
          (bgInfo.tone === "light" ? "#111827" : "#FFFFFF");

        const rawBoxFill = rec.fillColor ? normalizeHex(rec.fillColor, "#1E293B") : null;
        const fillOpacity =
          typeof rec.fillOpacity === "number" && Number.isFinite(rec.fillOpacity)
            ? clamp(Math.round(rec.fillOpacity), 0, 100)
            : 100;
        const xEmu = pctToEmu(rec.x, width, 1280, 10);
        const yEmu = pctToEmu(rec.y, height, 720, 20);
        const wEmu = pctSizeToEmu(rec.w, width, 1280, 80);
        const hEmu = pctSizeToEmu(rec.h, height, 720, 18);

        let backdropHex: string | null = null;
        if (rawBoxFill && fillOpacity >= 45) {
          backdropHex = rawBoxFill;
        } else {
          for (let ei = target.elements.length - 1; ei >= 0; ei -= 1) {
            const existing = target.elements[ei]!;
            if (
              existing.kind === "shape" &&
              existing.fillColor &&
              existing.fillOpacity >= 45 &&
              elementsOverlap({ x: xEmu, y: yEmu, w: wEmu, h: hEmu }, existing)
            ) {
              backdropHex = parseCssColorToHex(existing.fillColor);
              if (backdropHex) break;
            }
          }
          if (!backdropHex) {
            backdropHex = bgInfo.hex;
          }
        }

        const requestedColor = rec.color !== undefined ? normalizeHex(rec.color, defaultColor) : defaultColor;
        const safeColor = pickContrastingTextColor(requestedColor, backdropHex, profile);

        const newEl: EditableTextElement = {
          id: nextUid("el"),
          kind: "text",
          xmlId: null,
          sourceElementIndex: null,
          dirty: true,
          textDirty: true,
          fillDirty: true,
          styleDirty: true,
          x: xEmu,
          y: yEmu,
          w: wEmu,
          h: hEmu,
          rot: typeof rec.rot === "number" && Number.isFinite(rec.rot) ? ((Math.round(rec.rot) % 360) + 360) % 360 : 0,
          text: typeof rec.text === "string" ? normalizeAiText(rec.text) : "",
          fontFamily: typeof rec.fontFamily === "string" && rec.fontFamily.trim() ? rec.fontFamily.trim() : defaultFont,
          fontSize: typeof rec.fontSize === "number" && Number.isFinite(rec.fontSize) ? clamp(Math.round(rec.fontSize), 8, 144) : 28,
          bold: Boolean(rec.bold),
          italic: Boolean(rec.italic),
          underline: Boolean(rec.underline),
          allCaps: Boolean(rec.allCaps),
          color: safeColor,
          align: rec.align === "ctr" || rec.align === "r" ? rec.align : "l",
          valign: rec.valign === "t" || rec.valign === "b" ? rec.valign : "ctr",
          lineSpacing: typeof rec.lineSpacing === "number" && Number.isFinite(rec.lineSpacing) ? clamp(rec.lineSpacing, 0.8, 3) : 1.2,
          letterSpacing: typeof rec.letterSpacing === "number" && Number.isFinite(rec.letterSpacing) ? clamp(rec.letterSpacing, -2, 20) : 0,
          fillColor: rawBoxFill,
          fillOpacity,
          border: normalizeBorder(rec.border),
          cornerRadius: typeof rec.cornerRadius === "number" && Number.isFinite(rec.cornerRadius) ? clamp(Math.round(rec.cornerRadius), 0, 50) : 0,
          shadow: Boolean(rec.shadow),
        };
        const fitted = fitTextElementToBox(newEl);
        // Prevent duplicate_slide + add_text from stacking new text on top of untouched cloned text.
        const untouched = untouchedClonedTextIdsBySlideUid.get(target.uid);
        let baseElements = target.elements;
        let nextDeletedXmlIds = target.deletedXmlIds;
        if (untouched && untouched.size > 0) {
          const addedDeleted: string[] = [];
          baseElements = target.elements.filter((el) => {
            if (el.kind === "text" && untouched.has(el.id) && elementsOverlap(fitted, el)) {
              untouched.delete(el.id);
              if (el.xmlId && !target.deletedXmlIds.includes(el.xmlId)) {
                addedDeleted.push(el.xmlId);
              }
              return false;
            }
            return true;
          });
          if (addedDeleted.length > 0) {
            nextDeletedXmlIds = [...target.deletedXmlIds, ...addedDeleted];
          }
        }
        slides = slides.map((s, i) =>
          i === idx ? { ...s, elements: [...baseElements, fitted], deletedXmlIds: nextDeletedXmlIds } : s,
        );
        activeSlideIndex = idx;
        appliedCount += 1;
        // «toSlides» (v1.0.29): the same box on other slides too, by the copy rules — the AI cannot name a box it is
        // only now creating, so «add this to every slide» is one step.
        if (rec.toSlides === "all" || Array.isArray(rec.toSlides)) {
          const more = applyAiPresentationOps(slides, title, width, height, [{ op: "copy_element", slideIndex: idx + 1, elementId: fitted.id, toSlides: rec.toSlides }], nextUid);
          slides = more.slides;
          notes.push(...more.notes);
        }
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
        untouchedClonedTextIdsBySlideUid.get(slide.uid)?.delete(existing.id);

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
          ...(typeof rec.text === "string" ? { text: normalizeAiText(rec.text) } : {}),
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
        // Filled AI cards/boxes overlapping slide text should sit behind the text so they never hide lyrics/points.
        const overlapsText =
          !isLine &&
          fillColor !== null &&
          target.elements.some((el) => el.kind === "text" && elementsOverlap(newShape, el));
        const firstTextIdx = overlapsText ? target.elements.findIndex((el) => el.kind === "text") : -1;
        const nextSlideElements =
          firstTextIdx >= 0
            ? [...target.elements.slice(0, firstTextIdx), newShape, ...target.elements.slice(firstTextIdx)]
            : [...target.elements, newShape];
        slides = slides.map((s, i) => (i === idx ? { ...s, elements: nextSlideElements } : s));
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
        untouchedClonedTextIdsBySlideUid.get(slide.uid)?.delete(target.id);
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

      case "copy_element": {
        if (slides.length === 0) break;
        const idx = clampSlideIdx(rec.slideIndex, activeSlideIndex);
        const source = slides[idx];
        if (!source) break;
        const elIdx = findElement(source, rec, aliasesBySlideUid);
        if (elIdx < 0) {
          notes.push(`could not find the element to copy on slide ${idx + 1}`);
          break;
        }
        const original = source.elements[elIdx]!;
        const targets = new Set<number>();
        if (rec.toSlides === "all") {
          slides.forEach((_, i) => {
            if (i !== idx) targets.add(i);
          });
        } else if (Array.isArray(rec.toSlides)) {
          for (const n of rec.toSlides) {
            if (typeof n !== "number" || !Number.isFinite(n)) continue;
            const i = Math.round(n) - 1;
            if (i >= 0 && i < slides.length && i !== idx) targets.add(i);
          }
        }
        let copied = 0;
        let moved = 0;
        let noRoom = 0;
        // One strip for the whole deck — the top where most slides have room there, else the bottom — so a moved copy
        // sits in the same place slide after slide.
        const tops = [...targets].filter((i) => freeBand(slides[i]!, height, "top")).length;
        const bottoms = [...targets].filter((i) => freeBand(slides[i]!, height, "bottom")).length;
        const side: "top" | "bottom" = tops >= bottoms ? "top" : "bottom";
        slides = slides.map((s, i) => {
          if (!targets.has(i)) return s;
          // A slide that already shows it there (the AI asked twice, or "all" after a few) gets no second one.
          const already = s.elements.some(
            (e) =>
              e.kind === original.kind &&
              (e.kind !== "text" || original.kind !== "text" || e.text === original.text) &&
              (original.kind === "text" || (Math.abs(e.x - original.x) < 2 && Math.abs(e.y - original.y) < 2)),
          );
          if (already) return s;
          const copy = pastedElement(original, nextUid("el"));
          // A shape with no words goes behind everything: a copied card or panel must never cover a slide's text.
          if (copy.kind !== "text") {
            copied += 1;
            return { ...s, elements: [copy, ...s.elements], orderDirty: true };
          }
          // Words in the same place, unless that covers the slide's own text: then the free band at the top (or the
          // bottom), the copy shrunk to fit it — «the title on every slide» becomes a header, never a box over a verse.
          const covers = (box: { x: number; y: number; w: number; h: number }) =>
            s.elements.some((e) => e.kind === "text" && e.text.trim() && overlapShare(box, e) > 0.08);
          if (!covers(copy)) {
            copied += 1;
            return { ...s, elements: [...s.elements, copy] };
          }
          const band = freeBand(s, height, side) ?? freeBand(s, height, side === "top" ? "bottom" : "top");
          if (!band) {
            noRoom += 1;
            return s;
          }
          const placed = fitTextElementToBox({
            ...copy,
            y: band.y,
            h: band.h,
            fontSize: Math.min(copy.fontSize, Math.max(14, Math.round((band.h / EMU_PER_PT) * 0.55))),
          });
          copied += 1;
          moved += 1;
          return { ...s, elements: [...s.elements, placed] };
        });
        const what = original.kind === "text" ? `\u201c${original.text.trim().slice(0, 30)}\u201d` : `a ${original.kind}`;
        if (copied > 0) {
          appliedCount += 1;
          notes.push(
            `copied ${what} to ${copied} ${copied === 1 ? "slide" : "slides"}` +
              (moved > 0 ? ` (on ${moved}, moved to a free strip so it covers no text)` : "") +
              (original.kind !== "text" ? " (behind the text)" : ""),
          );
        }
        if (noRoom > 0) notes.push(`${what} left off ${noRoom} ${noRoom === 1 ? "slide" : "slides"} with no free space`);
        break;
      }

      case "copy_style": {
        if (slides.length === 0 || !Array.isArray(rec.targets)) break;
        const idx = clampSlideIdx(rec.slideIndex, activeSlideIndex);
        const source = slides[idx];
        if (!source) break;
        const elIdx = findElement(source, rec, aliasesBySlideUid);
        if (elIdx < 0) {
          notes.push(`could not find the element whose style to copy on slide ${idx + 1}`);
          break;
        }
        const style = source.elements[elIdx]!;
        let styled = 0;
        for (const t of rec.targets) {
          if (!t || typeof t !== "object") continue;
          const target = t as Record<string, unknown>;
          const ti = clampSlideIdx(target.slideIndex, idx);
          const slide = slides[ti];
          if (!slide) continue;
          const te = findElement(slide, target, aliasesBySlideUid);
          if (te < 0 || (ti === idx && te === elIdx)) continue;
          slides = slides.map((s, i) =>
            i === ti
              ? {
                  ...s,
                  elements: s.elements.map((e, ei) => {
                    if (ei !== te) return e;
                    const styled = withElementStyle(e, style);
                    // A title's look on a smaller box: the words shrink to fit it rather than spill out.
                    return styled.kind === "text" ? fitTextElementToBox(styled) : styled;
                  }),
                }
              : s,
          );
          styled += 1;
        }
        if (styled > 0) {
          appliedCount += 1;
          const what = style.kind === "text" ? `\u201c${style.text.trim().slice(0, 30)}\u201d` : `a ${style.kind}`;
          notes.push(`gave ${styled} ${styled === 1 ? "box" : "boxes"} the look of ${what}`);
        }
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
    notes,
    templateId,
    sources,
    groups,
    skipped,
  };
}

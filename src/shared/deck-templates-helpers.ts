import type {
  EditableBorder,
  EditableShapeElement,
  EditableShapeKind,
  EditableTextElement,
} from "./types/deck-editor";
import type { DeckTemplateSlideSpec } from "./deck-templates";

export type TemplateDim = { w: number; h: number };

export function tplBox(dim: TemplateDim, fx: number, fy: number, fw: number, fh: number) {
  return {
    x: Math.round(dim.w * fx),
    y: Math.round(dim.h * fy),
    w: Math.max(10000, Math.round(dim.w * fw)),
    h: Math.max(10000, Math.round(dim.h * fh)),
  };
}

export function tplShape(
  dim: TemplateDim,
  shapeKind: EditableShapeKind,
  fx: number,
  fy: number,
  fw: number,
  fh: number,
  opts: {
    fillColor?: string | null;
    fillOpacity?: number;
    border?: EditableBorder | null;
    cornerRadius?: number;
    shadow?: boolean;
    rot?: number;
  } = {},
): Omit<EditableShapeElement, "id"> {
  const box = tplBox(dim, fx, fy, fw, fh);
  return {
    kind: "shape",
    shapeKind,
    xmlId: null,
    sourceElementIndex: null,
    dirty: true,
    styleDirty: true,
    ...box,
    rot: opts.rot ?? 0,
    fillColor: opts.fillColor === undefined ? null : opts.fillColor,
    fillOpacity: opts.fillOpacity ?? 100,
    border: opts.border ?? null,
    cornerRadius: opts.cornerRadius ?? (shapeKind === "roundRect" ? 10 : 0),
    shadow: opts.shadow ?? false,
  };
}

export function tplHLine(
  dim: TemplateDim,
  fx: number,
  fyCenter: number,
  fw: number,
  color: string,
  widthPt = 2,
  dash: EditableBorder["dash"] = "solid",
  opacity = 100,
): Omit<EditableShapeElement, "id"> {
  const hitFrac = 0.03;
  return tplShape(dim, "line", fx, fyCenter - hitFrac / 2, fw, hitFrac, {
    fillColor: null,
    fillOpacity: 100,
    border: { color, widthPt, dash, opacity },
    cornerRadius: 0,
    shadow: false,
  });
}

export function tplTxt(
  dim: TemplateDim,
  fx: number,
  fy: number,
  fw: number,
  fh: number,
  text: string,
  opts: {
    font?: string;
    size?: number;
    bold?: boolean;
    italic?: boolean;
    color?: string;
    align?: "l" | "ctr" | "r";
    valign?: "t" | "ctr" | "b";
    fillColor?: string | null;
    fillOpacity?: number;
    border?: EditableBorder | null;
    cornerRadius?: number;
    shadow?: boolean;
    allCaps?: boolean;
    letterSpacing?: number;
    lineSpacing?: number;
  } = {},
): Omit<EditableTextElement, "id"> {
  const box = tplBox(dim, fx, fy, fw, fh);
  return {
    kind: "text",
    xmlId: null,
    sourceElementIndex: null,
    dirty: true,
    textDirty: true,
    fillDirty: true,
    styleDirty: true,
    ...box,
    rot: 0,
    text,
    fontFamily: opts.font ?? "Montserrat",
    fontSize: opts.size ?? 24,
    bold: opts.bold ?? false,
    italic: opts.italic ?? false,
    underline: false,
    color: opts.color ?? "#FFFFFF",
    align: opts.align ?? "l",
    valign: opts.valign ?? "t",
    fillColor: opts.fillColor ?? null,
    fillOpacity: opts.fillOpacity ?? 100,
    border: opts.border ?? null,
    cornerRadius: opts.cornerRadius ?? 0,
    shadow: opts.shadow ?? false,
    allCaps: opts.allCaps ?? false,
    letterSpacing: opts.letterSpacing ?? 0,
    lineSpacing: opts.lineSpacing ?? 1.2,
  };
}

export function makeThreeSlides(
  build: (dim: TemplateDim) => [DeckTemplateSlideSpec, DeckTemplateSlideSpec, DeckTemplateSlideSpec],
): (width: number, height: number) => [DeckTemplateSlideSpec, DeckTemplateSlideSpec, DeckTemplateSlideSpec] {
  return (width, height) => build({ w: width, h: height });
}

/**
 * Copying a slide element, and copying only its look (v1.0.29). Pure, so the editor's Ctrl+C / Ctrl+V and the AI
 * Builder's `copy_element` / `copy_style` ops make exactly the same copies.
 */
import type {
  EditableBorder,
  EditableElement,
  EditableImageElement,
  EditableShapeElement,
  EditableTextElement,
} from "./types/deck-editor";

type Size = { w: number; h: number };

/** A copy of `source` as a new element, in the same place — scaled when the destination deck has another size. */
export function pastedElement(source: EditableElement, id: string, from?: Size, to?: Size): EditableElement {
  const sx = from && to && from.w > 0 ? to.w / from.w : 1;
  const sy = from && to && from.h > 0 ? to.h / from.h : 1;
  const frame = {
    x: Math.round(source.x * sx),
    y: Math.round(source.y * sy),
    w: Math.max(1, Math.round(source.w * sx)),
    h: Math.max(1, Math.round(source.h * sy)),
  };
  const common = {
    id,
    xmlId: null,
    sourceElementIndex: null,
    dirty: true,
    styleDirty: true,
    ...frame,
  };
  if (source.kind === "text") {
    return {
      ...source,
      ...common,
      textDirty: true,
      fillDirty: true,
      border: source.border ? { ...source.border } : null,
    };
  }
  if (source.kind === "shape") {
    return { ...source, ...common, border: source.border ? { ...source.border } : null };
  }
  return { ...source, ...common, border: source.border ? { ...source.border } : null };
}

/** `target` wearing `style`'s look — font, colours, fill, border, corners, shadow, spacing — with its own text,
 *  picture, place and size. Between kinds only what both have is taken (a shape's fill onto a text box, say). */
export function withElementStyle(target: EditableElement, style: EditableElement): EditableElement {
  const border = "border" in style ? (style.border ? { ...style.border } : null) : undefined;
  const box: { border?: EditableBorder | null; cornerRadius?: number; shadow?: boolean } = {};
  if (border !== undefined) box.border = border;
  if (style.cornerRadius !== undefined) box.cornerRadius = style.cornerRadius;
  if (style.shadow !== undefined) box.shadow = style.shadow;

  if (target.kind === "text") {
    const next: EditableTextElement = { ...target, dirty: true, textDirty: true, fillDirty: true, styleDirty: true };
    if (style.kind === "text") {
      Object.assign(next, {
        fontFamily: style.fontFamily,
        fontSize: style.fontSize,
        bold: style.bold,
        italic: style.italic,
        underline: style.underline,
        color: style.color,
        align: style.align,
        valign: style.valign,
        fillColor: style.fillColor,
      });
      for (const key of ["fillOpacity", "allCaps", "letterSpacing", "lineSpacing"] as const) {
        if (style[key] !== undefined) (next as Record<string, unknown>)[key] = style[key];
        else delete (next as Record<string, unknown>)[key];
      }
    } else if (style.kind === "shape") {
      next.fillColor = style.fillColor;
      next.fillOpacity = style.fillOpacity;
    }
    return { ...next, ...box, kind: "text" };
  }
  if (target.kind === "shape") {
    const next: EditableShapeElement = { ...target, dirty: true, styleDirty: true };
    if (style.kind === "shape" || style.kind === "text") {
      next.fillColor = style.fillColor;
      next.fillOpacity = style.fillOpacity ?? 1;
    }
    return {
      ...next,
      border: box.border === undefined ? next.border : box.border,
      cornerRadius: box.cornerRadius ?? next.cornerRadius,
      shadow: box.shadow ?? next.shadow,
    };
  }
  const next: EditableImageElement = { ...target, dirty: true, styleDirty: true };
  if (style.kind === "image" && style.opacity !== undefined) next.opacity = style.opacity;
  return { ...next, ...box, kind: "image" };
}

/** Copying a slide element whole, and copying only its look (v1.0.29). */
import { describe, expect, test } from "vitest";
import { pastedElement, withElementStyle } from "@shared/element-clipboard";
import type { EditableImageElement, EditableShapeElement, EditableTextElement } from "@shared/types/deck-editor";

const text = (over: Partial<EditableTextElement> = {}): EditableTextElement => ({
  id: "t1",
  kind: "text",
  xmlId: "sp-4",
  sourceElementIndex: 2,
  dirty: false,
  textDirty: false,
  fillDirty: false,
  x: 100,
  y: 200,
  w: 300,
  h: 80,
  rot: 5,
  text: "Philippians 2:5",
  fontFamily: "Literata",
  fontSize: 36,
  bold: true,
  italic: true,
  underline: false,
  color: "#F5C451",
  align: "ctr",
  valign: "b",
  fillColor: "#102030",
  fillOpacity: 0.6,
  border: { color: "#FFFFFF", widthPt: 2, dash: "dash" },
  cornerRadius: 12,
  shadow: true,
  allCaps: true,
  letterSpacing: 2,
  lineSpacing: 1.3,
  ...over,
});

const shape = (over: Partial<EditableShapeElement> = {}): EditableShapeElement => ({
  id: "s1",
  kind: "shape",
  shapeKind: "roundRect",
  xmlId: null,
  sourceElementIndex: null,
  dirty: false,
  x: 0,
  y: 0,
  w: 10,
  h: 10,
  rot: 0,
  fillColor: "#AA0000",
  fillOpacity: 0.5,
  border: null,
  cornerRadius: 4,
  shadow: false,
  ...over,
});

describe("pastedElement", () => {
  test("is the same element, everything kept, as a new one in the same place", () => {
    const source = text();
    const copy = pastedElement(source, "el-9");
    expect(copy).toEqual({
      ...source,
      id: "el-9",
      xmlId: null,
      sourceElementIndex: null,
      dirty: true,
      textDirty: true,
      fillDirty: true,
      styleDirty: true,
    });
    expect(copy.kind === "text" && copy.border).not.toBe(source.border);
  });

  test("lands in the same place on a deck of another size", () => {
    const copy = pastedElement(text(), "el-9", { w: 1000, h: 750 }, { w: 2000, h: 1125 });
    expect(copy).toMatchObject({ x: 200, y: 300, w: 600, h: 120, fontSize: 36 });
  });

  test("keeps a picture's data", () => {
    const image: EditableImageElement = {
      id: "i1",
      kind: "image",
      xmlId: "pic-2",
      sourceElementIndex: 0,
      dirty: false,
      x: 1,
      y: 2,
      w: 3,
      h: 4,
      rot: 0,
      part: null,
      dataUrl: "data:image/png;base64,AAAA",
      mimeExt: "png",
      opacity: 0.7,
    };
    expect(pastedElement(image, "el-2")).toMatchObject({ dataUrl: image.dataUrl, opacity: 0.7, xmlId: null });
  });
});

describe("withElementStyle", () => {
  test("a text box takes another's whole look and keeps its own words, place and size", () => {
    const target = text({ text: "Christ is the center", fontFamily: "Noto Sans", fontSize: 20, bold: false, italic: false, color: "#FFFFFF", x: 5, y: 6, w: 7, h: 8, allCaps: false, border: null, shadow: false });
    const styled = withElementStyle(target, text());
    expect(styled).toMatchObject({
      text: "Christ is the center",
      x: 5,
      y: 6,
      w: 7,
      h: 8,
      fontFamily: "Literata",
      fontSize: 36,
      bold: true,
      italic: true,
      color: "#F5C451",
      align: "ctr",
      valign: "b",
      fillColor: "#102030",
      fillOpacity: 0.6,
      border: { color: "#FFFFFF", widthPt: 2, dash: "dash" },
      cornerRadius: 12,
      shadow: true,
      allCaps: true,
      letterSpacing: 2,
      lineSpacing: 1.3,
      dirty: true,
      textDirty: true,
      styleDirty: true,
    });
  });

  test("between kinds only what both have: a shape's fill onto a text box, a text box's fill onto a shape", () => {
    const onText = withElementStyle(text({ fontSize: 20 }), shape());
    expect(onText).toMatchObject({ fontSize: 20, fillColor: "#AA0000", fillOpacity: 0.5, cornerRadius: 4, shadow: false, border: null });
    const onShape = withElementStyle(shape(), text());
    expect(onShape).toMatchObject({ kind: "shape", fillColor: "#102030", fillOpacity: 0.6, cornerRadius: 12, shadow: true });
    expect(onShape).not.toHaveProperty("fontSize");
  });
});

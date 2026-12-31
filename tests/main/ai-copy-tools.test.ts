/** The AI Builder's copy_element and copy_style (v1.0.29), and how its tools are described to it. */
import { describe, expect, it } from "vitest";
import { applyAiPresentationOps } from "@shared/ai-presentation-ops";
import { createEmptyBaseModel } from "@shared/deck-templates";
import type { EditableSlide, EditableTextElement } from "@shared/types/deck-editor";
import { buildPresentationSystemPrompt, buildReviewSystemPrompt } from "../../src/main/ai/gemini-service";

const W = 12192000;
const H = 6858000;

const text = (id: string, words: string, over: Partial<EditableTextElement> = {}): EditableTextElement => ({
  id,
  kind: "text",
  xmlId: null,
  sourceElementIndex: null,
  dirty: false,
  textDirty: false,
  fillDirty: false,
  x: 1000,
  y: 2000,
  w: 6000000,
  h: 1200000,
  rot: 0,
  text: words,
  fontFamily: "Arial",
  fontSize: 24,
  bold: false,
  italic: false,
  underline: false,
  color: "#FFFFFF",
  align: "l",
  valign: "t",
  fillColor: null,
  ...over,
});

const slide = (uid: string, elements: EditableTextElement[]): EditableSlide => ({
  uid,
  sourcePart: null,
  baseModel: createEmptyBaseModel(W, H, { kind: "solid", color: "#0F172A" }),
  elements,
  deletedXmlIds: [],
  backgroundOverride: { kind: "solid", color: "#0F172A" },
});

let n = 0;
const nextUid = (prefix: string) => `${prefix}-new-${++n}`;

const deck = () => [
  slide("s1", [text("logo", "GRACE CHURCH", { x: 500, y: 300, h: 600000, fontFamily: "Literata", bold: true, color: "#F5C451" })]),
  slide("s2", [text("h2", "Point one", { y: 3000000 })]),
  slide("s3", [text("h3", "Point two", { y: 3000000, fontSize: 40 })]),
];

describe("copy_element", () => {
  it("copies the element whole onto every other slide, in the same place, once", () => {
    const res = applyAiPresentationOps(
      deck(),
      "T",
      W,
      H,
      [
        { op: "copy_element", slideIndex: 1, elementId: "logo", toSlides: "all" },
        { op: "copy_element", slideIndex: 1, elementId: "logo", toSlides: [2, 3] },
      ],
      nextUid,
    );
    for (const s of res.slides.slice(1)) {
      const copies = s.elements.filter((e) => e.kind === "text" && e.text === "GRACE CHURCH");
      expect(copies).toHaveLength(1);
      expect(copies[0]).toMatchObject({ x: 500, y: 300, fontFamily: "Literata", bold: true, color: "#F5C451", dirty: true });
      expect(copies[0]!.id).not.toBe("logo");
    }
    expect(res.slides[0]!.elements).toHaveLength(1);
  });

  it("takes only the slides named, and ignores numbers out of the deck", () => {
    const res = applyAiPresentationOps(deck(), "T", W, H, [{ op: "copy_element", slideIndex: 1, elementId: "logo", toSlides: [3, 9] }], nextUid);
    expect(res.slides.map((s) => s.elements.length)).toEqual([1, 1, 2]);
  });
});

describe("copy_element on a real deck (v1.0.29)", () => {
  const verse = (id: string) => text(id, "It is of the LORD's mercies that we are not consumed", { x: 1000000, y: 2500000, w: 10000000, h: 2500000, fontSize: 28 });
  const bigTitle = text("t1", "New Mercies", { x: 1000000, y: 2500000, w: 10000000, h: 1800000, fontSize: 46 });
  const card = { ...text("c", ""), kind: "shape" as const, shapeKind: "roundRect" as const, x: 900000, y: 2000000, w: 10300000, h: 3500000, fillColor: "#222222", fillOpacity: 0.8, border: null, cornerRadius: 10, shadow: false } as never;

  it("finds the element by its words, and never lays a title over a slide's own text", () => {
    const res = applyAiPresentationOps(
      [slide("s1", [bigTitle]), slide("s2", [verse("v2")]), slide("s3", [verse("v3")])],
      "T",
      W,
      H,
      [{ op: "copy_element", slideIndex: 1, match: "new mercies", toSlides: "all" }],
      nextUid,
    );
    for (const s of res.slides.slice(1)) {
      const copy = s.elements.find((e) => e.kind === "text" && e.text === "New Mercies") as EditableTextElement;
      const own = s.elements[0] as EditableTextElement;
      expect(copy).toBeDefined();
      expect(copy.y + copy.h <= own.y || copy.y >= own.y + own.h).toBe(true);
      expect(copy.fontSize).toBeLessThan(46);
    }
    // One strip for every slide.
    expect(new Set(res.slides.slice(1).map((s) => s.elements.find((e) => e.kind === "text" && e.text === "New Mercies")!.y)).size).toBe(1);
    expect(res.notes[0]).toMatch(/copied “New Mercies” to 2 slides/);
  });

  it("a copied shape goes behind the text", () => {
    const res = applyAiPresentationOps([slide("s1", [verse("v1")]), slide("s2", [verse("v2")])], "T", W, H, [], nextUid);
    res.slides[0]!.elements.unshift(card);
    const out = applyAiPresentationOps(res.slides, "T", W, H, [{ op: "copy_element", slideIndex: 1, elementId: "c", toSlides: [2] }], nextUid);
    expect(out.slides[1]!.elements[0]!.kind).toBe("shape");
    expect(out.notes[0]).toMatch(/behind the text/);
  });

  it("add_text with toSlides puts the same header on every slide", () => {
    const res = applyAiPresentationOps(
      [slide("s1", []), slide("s2", []), slide("s3", [])],
      "T",
      W,
      H,
      [{ op: "add_text", slideIndex: 1, x: 6, y: 3, w: 88, h: 7, text: "Grace Church", toSlides: "all" }],
      nextUid,
    );
    expect(res.slides.every((s) => s.elements.some((e) => e.kind === "text" && e.text === "Grace Church"))).toBe(true);
  });

  it("says when it found nothing to copy", () => {
    const res = applyAiPresentationOps([slide("s1", [bigTitle]), slide("s2", [])], "T", W, H, [{ op: "copy_element", slideIndex: 1, match: "Grace Church", toSlides: "all" }], nextUid);
    expect(res.appliedCount).toBe(0);
    expect(res.notes[0]).toMatch(/could not find/);
  });
});

describe("copy_style", () => {
  it("gives the targets the look and keeps their own words, place and size", () => {
    const res = applyAiPresentationOps(
      deck(),
      "T",
      W,
      H,
      [{ op: "copy_style", slideIndex: 1, elementId: "logo", targets: [{ slideIndex: 2, elementId: "h2" }, { slideIndex: 3, elementId: "h3" }] }],
      nextUid,
    );
    expect(res.slides[1]!.elements[0]).toMatchObject({ text: "Point one", x: 1000, y: 3000000, fontFamily: "Literata", bold: true, color: "#F5C451" });
    expect(res.slides[2]!.elements[0]).toMatchObject({ text: "Point two", fontSize: 24, fontFamily: "Literata" });
    expect(res.appliedCount).toBe(1);
  });
});

describe("the tools as the AI reads them", () => {
  const TOOLS = [
    "set_title",
    "build_slides",
    "add_slide",
    "duplicate_slide",
    "move_slide",
    "delete_slide",
    "set_background",
    "add_text",
    "update_text",
    "add_shape",
    "update_shape",
    "delete_element",
    "set_layer_order",
    "align_element",
    "copy_element",
    "copy_style",
  ];

  it("every tool has its shape and an example", () => {
    const prompt = buildPresentationSystemPrompt();
    for (const op of TOOLS) {
      expect(prompt, op).toContain(`{"op":"${op}"`);
      expect(prompt.split(`{"op":"${op}"`).length - 1, op).toBeGreaterThanOrEqual(2);
    }
    expect(prompt.match(/\n {3,4}EXAMPLE:/g)?.length).toBeGreaterThanOrEqual(TOOLS.length);
  });

  it("no example shortens a verse, and the review can match styles", () => {
    const prompt = buildPresentationSystemPrompt();
    const examples = prompt.split("\n").filter((line) => line.includes("EXAMPLE:"));
    for (const line of examples) expect(line).not.toMatch(/\.\.\.|…/);
    expect(buildReviewSystemPrompt()).toContain('{"op":"copy_style"');
  });
});

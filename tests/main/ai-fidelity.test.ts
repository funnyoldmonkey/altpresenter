/**
 * v1.0.29, from the AI Builder test of 2026-12-31: what our own code lost (a verse's reference with its version, an
 * outline label on a layout with no label box) and the verses the model cut short, put back by rule.
 */
import { describe, expect, test } from "vitest";
import { applyAiPresentationOps, fitTextElementToBox } from "@shared/ai-presentation-ops";
import { createEmptyBaseModel, DECK_TEMPLATES } from "@shared/deck-templates";
import { analyzeTemplateSlide, buildLayoutSlides, isReferenceLine } from "@shared/template-layouts";
import { quotedVerse, restoreVerses } from "@shared/verse-restore";
import type { EditableSlide, EditableTextElement } from "@shared/types/deck-editor";

const W = 12192000;
const H = 6858000;
let n = 0;
const nextUid = (p: string) => `${p}-${++n}`;
const texts = (slides: readonly EditableSlide[]) =>
  slides.flatMap((s) => s.elements.filter((e): e is EditableTextElement => e.kind === "text").map((e) => e.text));

describe("a verse's reference", () => {
  test("keeps its version or the part of a split verse", () => {
    for (const ref of ["Philippians 2:12 EASY", "Philippians 2:6 NLT", "Philippians 2:14-15 EASY (1/2)", "John 3:16 (NLT)", "Romans 8:35-37 (2/2)", "Psalm 23:1 KJV"]) {
      expect(isReferenceLine(ref), ref).toBe(true);
    }
    for (const label of ["A Christmas Reflection", "Philippians 2 context", "Coming Home series"]) expect(isReferenceLine(label), label).toBe(false);
  });

  test("goes under the verse on every template", () => {
    for (const tpl of DECK_TEMPLATES.slice(0, 10)) {
      const slides = buildLayoutSlides(tpl.id, "scripture", { text: "So, my friends, you must continue to obey.", reference: "Philippians 2:12 EASY" }, W, H, nextUid, fitTextElementToBox);
      expect(texts(slides).join(" | "), tpl.id).toContain("Philippians 2:12 EASY");
    }
  });
});

describe("an outline label on a layout with no label box", () => {
  const noLabel = DECK_TEMPLATES.find((tpl) => {
    const spec = tpl.buildSlides(W, H)[1];
    return analyzeTemplateSlide(spec, W, H).eyebrow === null;
  });
  const op = (eyebrow: string, from: number[]) => ({
    op: "build_slides",
    template: noLabel!.id,
    slides: [{ kind: "list", eyebrow, title: "How will you approach Christmas Gatherings?", items: ["With your unsaved loved ones"], from }],
  });
  const outline = new Map([
    [1, "REFLECTION:"],
    [2, "How will you approach Christmas Gatherings this year with your unsaved loved ones?"],
  ]);

  test("is kept when it is the outline's words, and dropped when the AI made it up", () => {
    expect(noLabel).toBeDefined();
    const kept = applyAiPresentationOps([], "T", W, H, [op("REFLECTION", [1, 2])], nextUid, outline);
    expect(texts(kept.slides).join(" | ")).toMatch(/REFLECTION/);
    const made = applyAiPresentationOps([], "T", W, H, [op("THE TWIST", [1, 2])], nextUid, outline);
    expect(texts(made.slides).join(" | ")).not.toMatch(/TWIST/);
    const without = applyAiPresentationOps([], "T", W, H, [op("REFLECTION", [1, 2])], nextUid);
    expect(texts(without.slides).join(" | ")).not.toMatch(/REFLECTION/);
  });

  test("over a title the AI wrote, the outline's heading stands alone, and its line counts as shown", () => {
    const outline2 = new Map([
      [1, "announcements: prayer & fasting week jan 4-10"],
      [2, "youth camp sign up til jan 15"],
    ]);
    const res = applyAiPresentationOps(
      [],
      "T",
      W,
      H,
      [{ op: "build_slides", template: noLabel!.id, slides: [{ kind: "list", eyebrow: "ANNOUNCEMENTS", title: "Ministry Updates", items: ["Prayer & fasting week: Jan 4-10", "Youth camp sign up until Jan 15"], from: [2] }] }],
      nextUid,
      outline2,
    );
    const all = texts(res.slides).join(" | ");
    expect(all).toMatch(/ANNOUNCEMENTS/);
    expect(all).not.toMatch(/Ministry Updates/);
    expect([...res.sources.values()][0]).toEqual([1, 2]);
  });
});

describe("restoreVerses", () => {
  const VERSE =
    "So, my friends, you must continue to obey. When I was with you, you always obeyed. Now that I am not with you, that is even more important. God has saved you. You must always live in a way which shows that this is true. Respect God and remember his great power.";
  const line = { n: 3, text: `"${VERSE}" - Philippians 2:12 EASY` };
  const deck = (verseText: string) =>
    applyAiPresentationOps(
      [{ uid: "s0", sourcePart: null, baseModel: createEmptyBaseModel(W, H, { kind: "solid", color: "#000000" }), elements: [], deletedXmlIds: [], backgroundOverride: { kind: "original" } }],
      "T",
      W,
      H,
      [{ op: "build_slides", template: "sanctuary", slides: [{ kind: "scripture", text: verseText, reference: "Philippians 2:12 EASY", from: [3] }] }],
      nextUid,
    );

  test("finds the quotation in an outline line, or the line without its reference", () => {
    expect(quotedVerse(line.text)).toBe(VERSE);
    expect(quotedVerse("Romans 8:28 And we know that all things work together for good to them that love God")).toBe(
      "And we know that all things work together for good to them that love God",
    );
    expect(quotedVerse("point 2 - nothing can separate us")).toBeNull();
  });

  test("puts back a verse cut with «...» or missing its end, and leaves a whole one alone", () => {
    for (const cut of ["So, my friends, you must continue to obey... God has saved you.", "So, my friends, you must continue to obey. When I was with you, you always obeyed."]) {
      const built = deck(cut);
      const sources = new Map(built.sources);
      const whole = restoreVerses(built.slides, sources, [line], nextUid);
      expect(whole.restored).toBe(1);
      const all = texts(whole.slides).join(" ");
      expect(all).toContain("Respect God and remember his great power.");
      expect(all).not.toContain("...");
      expect(all).toContain("Philippians 2:12 EASY");
    }
    const built = deck(VERSE);
    expect(restoreVerses(built.slides, new Map(built.sources), [line], nextUid).restored).toBe(0);
  });

  test("a verse split over two slides on purpose stays split", () => {
    const halves = [VERSE.slice(0, VERSE.indexOf("God has saved")), VERSE.slice(VERSE.indexOf("God has saved"))];
    const built = applyAiPresentationOps(
      [],
      "T",
      W,
      H,
      [{ op: "build_slides", template: "sanctuary", slides: halves.map((text, i) => ({ kind: "scripture", text, reference: `Philippians 2:12 EASY (${i + 1}/2)`, from: [3] })) }],
      nextUid,
    );
    expect(restoreVerses(built.slides, new Map(built.sources), [line], nextUid).restored).toBe(0);
  });
});

describe("a pastor's shorthand verse", () => {
  test("«ch3:17-18 Although…» is the verse that follows the numbers", () => {
    expect(quotedVerse("the big turn ch3:17-18  Although the fig tree shall not blossom, neither shall fruit be in the vines; the labour of the olive shall fail")).toMatch(/^Although the fig tree/);
    expect(quotedVerse("2:3 is the key verse")).toBeNull();
  });
});

describe("cards on a template whose second card is a side note", () => {
  test("every card is in the first card's type", () => {
    const slides = buildLayoutSlides("cathedral", "cards", { title: "RESPONSE", items: ["Write down 1 thing", "Pray for 1 person"] }, W, H, nextUid, fitTextElementToBox);
    const cards = slides[0]!.elements.filter((e): e is EditableTextElement => e.kind === "text" && e.text !== "RESPONSE");
    expect(new Set(cards.map((c) => `${c.fontFamily} ${c.italic}`)).size).toBe(1);
  });
});

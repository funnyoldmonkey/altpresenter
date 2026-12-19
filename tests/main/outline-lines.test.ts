/**
 * The numbered outline (v1.0.28): each slide cites the lines it shows, so order, coverage, lines shown twice and slides
 * that show none are counted, not guessed.
 */
import { describe, expect, test } from "vitest";
import { applyAiPresentationOps } from "@shared/ai-presentation-ops";
import { inOutlineOrder, numberOutline, outlineCoverage, skippedLines } from "@shared/outline-lines";

const OUTLINE = `Choose the best-fitting built-in template.

Outline:
the prodigal - but really its about the older brother?? (Luke 15:11-32)
open w/ story about my dad (keep short!!)
read Luke 15:20 "But while he was still a long way off"
then the older brother.. this is the twist
Mahal ka sa Amahan. Ang pultahan bukas pa.
announcements after - new years eve service 10pm`;

let n = 0;
const uid = (prefix: string) => `${prefix}-${++n}`;
const W = 12192000;
const H = 6858000;

describe("numbering", () => {
  test("the outline's lines are numbered after the quick button's words; a short request is not an outline", () => {
    const numbered = numberOutline(OUTLINE);
    expect(numbered.isOutline).toBe(true);
    expect(numbered.lines.map((line) => line.n)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(numbered.text).toContain("Choose the best-fitting built-in template.");
    expect(numbered.text).toContain("L5: Mahal ka sa Amahan. Ang pultahan bukas pa.");
    expect(numberOutline("Make slide 3 blue").isOutline).toBe(false);
    expect(numberOutline("one\ntwo\nthree\nfour").isOutline).toBe(true);
  });

  test("cited lines and skipped ones, however the AI writes them", () => {
    expect(skippedLines([{ line: "L2", why: "note to the preacher" }, 7, "L9", { reason: "x" }])).toEqual([
      { line: 2, why: "note to the preacher" },
      { line: 7, why: "" },
      { line: 9, why: "" },
    ]);
  });
});

describe("the books", () => {
  const build = (slides: unknown[], skip: unknown[] = []) =>
    applyAiPresentationOps([], "", W, H, [{ op: "build_slides", template: "obsidian", slides, skip }], uid);

  test("slides go in outline order by the first line each shows, an item's continuation kept after it", () => {
    const applied = build([
      { kind: "intro", title: "The Prodigal", from: [1] },
      { kind: "list", title: "Announcements", items: ["New year's eve 10pm"], from: ["L6"] },
      { kind: "scripture", text: "But while he was still a long way off", reference: "Luke 15:20", from: [3] },
      { kind: "cards", title: "Twist", items: ["A", "B", "C", "D", "E", "F", "G"], from: [4] },
    ]);
    const ordered = inOutlineOrder(applied.slides, applied.sources);
    const firstLine = (i: number) => Math.min(...applied.sources.get(ordered[i]!.uid)!);
    expect(ordered.map((_, i) => firstLine(i))).toEqual([1, 3, 4, 4, 4, 6]);
  });

  test("a line on no slide and not skipped is missing; a skipped line is not; a slide citing nothing is uncited; a line on two items is twice", () => {
    const lines = numberOutline(OUTLINE).lines;
    const applied = build(
      [
        { kind: "intro", title: "The Prodigal", subtitle: "Really about the older brother · Luke 15", from: [1] },
        { kind: "section", title: "The older brother: this is the twist", from: [4] },
        { kind: "list", title: "The Older Brother", items: ["This is the twist"], from: [4] },
        { kind: "conclusion", title: "Happy New Year!" },
      ],
      [{ line: 2, why: "note to the preacher" }],
    );
    const books = outlineCoverage(lines, applied.slides, applied.sources, applied.groups, applied.skipped);
    expect(books.missing.map((line) => line.n)).toEqual([3, 5, 6]);
    expect(books.twice.map((entry) => [entry.line.n, entry.slides])).toEqual([[4, [2, 3]]]);
    expect(books.uncited).toEqual([4]);
  });

  test("a line cited by a slide that hardly shows it is still missing", () => {
    const lines = numberOutline(OUTLINE).lines;
    const applied = build([
      { kind: "intro", title: "The Prodigal", subtitle: "really about the older brother (Luke 15:11-32)", from: [1] },
      { kind: "list", title: "The Twist", items: ["The older brother"], from: [4, 5, 6] },
    ]);
    const books = outlineCoverage(lines, applied.slides, applied.sources, applied.groups, []);
    expect(books.missing.map((line) => line.n)).toEqual([2, 3, 5, 6]);
  });

  test("one item continued over two slides is not a line shown twice", () => {
    const lines = numberOutline(OUTLINE).lines;
    const applied = build([{ kind: "cards", title: "Twist", items: ["1", "2", "3", "4", "5"], from: [4] }]);
    expect(applied.slides.length).toBeGreaterThan(1);
    expect(outlineCoverage(lines, applied.slides, applied.sources, applied.groups, []).twice).toEqual([]);
  });
});

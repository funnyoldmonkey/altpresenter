/**
 * The AI Builder's templates as named slots (v1.0.28): every template read once, slides built by kind, cards that fit
 * the points, and nothing left empty or holding the designer's sample words.
 */
import { describe, expect, test } from "vitest";
import { fitTextElementToBox } from "@shared/ai-presentation-ops";
import { DECK_TEMPLATES } from "@shared/deck-templates";
import {
  analyzeTemplateSlide,
  buildLayoutSlides,
  SLIDE_KINDS,
  TEMPLATE_SAMPLE_TEXTS,
  isReferenceLine,
  missingOutlineLines,
  type SlideKind,
} from "@shared/template-layouts";
import type { EditableSlide, EditableTextElement } from "@shared/types/deck-editor";

const W = 12192000;
const H = 6858000;
let uid = 0;
const nextUid = (prefix: string) => `${prefix}-${++uid}`;
const build = (template: string, kind: SlideKind, fields: Parameters<typeof buildLayoutSlides>[2]) =>
  buildLayoutSlides(template, kind, fields, W, H, nextUid, fitTextElementToBox);
const texts = (slide: EditableSlide) => slide.elements.filter((el): el is EditableTextElement => el.kind === "text");
const holders = (slide: EditableSlide) =>
  slide.elements.filter((el) => el.kind === "shape" && el.shapeKind !== "line" && el.w * el.h < W * H * 0.85 && el.w * el.h > W * H * 0.06);

/** The holders that hold one of the points (not the title's band). */
const cardHolders = (slide: EditableSlide) => {
  const title = texts(slide)[0];
  return holders(slide).filter((holder) =>
    texts(slide).some(
      (el) => el !== title && el.x >= holder.x - 1 && el.x + el.w <= holder.x + holder.w + 1 && el.y >= holder.y - 1 && el.y + el.h <= holder.y + holder.h + 1,
    ),
  );
};

const FIELDS = {
  eyebrow: "SUNDAY",
  title: "Grace That Holds",
  subtitle: "Romans 8",
  body: "Point one\nPoint two",
  items: ["First", "Second"],
  text: "For God so loved the world",
  reference: "John 3:16",
};

describe("every template, every kind", () => {
  test("each slide's boxes are read: a title always, cards only on a body slide", () => {
    for (const tpl of DECK_TEMPLATES) {
      const [intro, body, conclusion] = tpl.buildSlides(W, H);
      for (const spec of [intro, body, conclusion]) {
        const layout = analyzeTemplateSlide(spec, W, H);
        expect(layout.title, `${tpl.id} ${spec.role}`).not.toBeNull();
        if (spec.role !== "body") expect(layout.cards, `${tpl.id} ${spec.role}`).toEqual([]);
      }
    }
  });

  test("no built slide keeps a sample line, and every card or panel left holds something", () => {
    for (const tpl of DECK_TEMPLATES) {
      for (const kind of SLIDE_KINDS) {
        for (const slide of build(tpl.id, kind, FIELDS)) {
          for (const el of texts(slide)) expect(TEMPLATE_SAMPLE_TEXTS.has(el.text.trim()), `${tpl.id} ${kind}: ${el.text}`).toBe(false);
          for (const holder of holders(slide)) {
            const held = slide.elements.filter(
              (el) => el !== holder && el.kind === "text" && el.x >= holder.x - 1 && el.x + el.w <= holder.x + holder.w + 1 && el.y >= holder.y - 1 && el.y + el.h <= holder.y + holder.h + 1,
            );
            const original = tpl.buildSlides(W, H).some((spec) =>
              spec.elements.some((el) => el.kind === "shape" && el.x === holder.x && el.w === holder.w && el.y === holder.y && el.h === holder.h) &&
              spec.elements.every((el) => el.kind !== "text" || !(el.x >= holder.x && el.x + el.w <= holder.x + holder.w && el.y >= holder.y && el.y + el.h <= holder.y + holder.h)),
            );
            // A decoration the designer drew empty may stay empty; a card that held words never does.
            if (!original) expect(held.length, `${tpl.id} ${kind}: an empty holder`).toBeGreaterThan(0);
          }
        }
      }
    }
  });
});

describe("cards fit the points", () => {
  test("fewer points than cards: the rest are re-spaced over the same area; one card is full width", () => {
    const [one] = build("marble", "cards", { title: "One thing", items: ["Only this"] });
    const [two] = build("marble", "cards", { title: "Two things", items: ["This", "That"] });
    const [three] = build("marble", "cards", { title: "Three", items: ["A", "B", "C"] });
    expect(texts(one!).map((el) => el.text)).toEqual(["One thing", "Only this"]);
    const width = (slide: EditableSlide) => Math.max(...cardHolders(slide).map((el) => el.w));
    expect(cardHolders(three!)).toHaveLength(3);
    expect(cardHolders(two!)).toHaveLength(2);
    expect(cardHolders(one!)).toHaveLength(1);
    // Three cards and their gaps span what one card now spans.
    const span = (slide: EditableSlide) => {
      const cards = cardHolders(slide);
      return Math.max(...cards.map((el) => el.x + el.w)) - Math.min(...cards.map((el) => el.x));
    };
    expect(Math.abs(span(one!) - span(three!))).toBeLessThan(W * 0.01);
    expect(width(one!)).toBeGreaterThan(width(two!));
  });

  test("more points than cards continue on another slide of the same layout, under the same title", () => {
    const slides = build("iron", "cards", { title: "Five Commitments", items: ["1", "2", "3", "4", "5"] });
    expect(slides).toHaveLength(2);
    expect(cardHolders(slides[0]!)).toHaveLength(3);
    expect(cardHolders(slides[1]!)).toHaveLength(2);
    // Four on three cards: 2 + 2, never a card alone.
    expect(build("iron", "cards", { title: "Four", items: ["1", "2", "3", "4"] }).map((slide) => cardHolders(slide).length)).toEqual([2, 2]);
    expect(texts(slides[1]!)[0]!.text).toBe("Five Commitments");
  });

  test("a stacked-card template stacks the points", () => {
    const [rows] = build("sanctuary", "cards", { title: "Steps", items: ["Pray", "Read"] });
    expect(cardHolders(rows!)).toHaveLength(2);
  });

  test("a one-box template cuts its box into cards side by side, three at most, shared out evenly", () => {
    const [two] = build("obsidian", "cards", { title: "Steps", items: ["Pray", "Read"] });
    expect(texts(two!).map((el) => el.text)).toEqual(["Steps", "Pray", "Read"]);
    expect(cardHolders(two!)).toHaveLength(2);
    const [left, right] = cardHolders(two!).sort((a, b) => a.x - b.x);
    expect(right!.x).toBeGreaterThan(left!.x + left!.w);
    const four = build("obsidian", "cards", { title: "Four", items: ["1", "2", "3", "4"] });
    expect(four.map((slide) => cardHolders(slide).length)).toEqual([2, 2]);
    const seven = build("shadow", "cards", { title: "Seven", items: ["1", "2", "3", "4", "5", "6", "7"] });
    expect(seven.map((slide) => texts(slide).length - 1)).toEqual([3, 2, 2]);
    // Every one-box template: the cards never overlap and stay on the slide.
    for (const tpl of DECK_TEMPLATES) {
      for (const slide of build(tpl.id, "cards", { title: "T", items: ["A", "B", "C"] })) {
        const points = texts(slide).slice(1).sort((a, b) => a.x - b.x);
        points.forEach((el, i) => {
          expect(el.x + el.w, tpl.id).toBeLessThanOrEqual(W);
          if (i > 0 && points[i - 1]!.y === el.y) expect(el.x, tpl.id).toBeGreaterThanOrEqual(points[i - 1]!.x + points[i - 1]!.w);
        });
      }
    }
  });

  test("a list on a card template is one card across the area", () => {
    const [slide] = build("solstice", "list", { title: "Notes", body: "One\nTwo\nThree" });
    expect(cardHolders(slide!)).toHaveLength(1);
    expect(texts(slide!).map((el) => el.text)).toEqual(["Notes", "One\nTwo\nThree"]);
  });
});

describe("the boxes are filled by name", () => {
  test("a label above the title stays a label: the title goes in the title's box", () => {
    const [slide] = build("nocturne", "list", { eyebrow: "MEDITATION", title: "Quiet Hearts", body: "Breathe" });
    const byText = Object.fromEntries(texts(slide!).map((el) => [el.text, el.fontSize]));
    expect(byText["Quiet Hearts"]).toBeGreaterThan(byText["MEDITATION"]!);
  });

  test("scripture: the verse in the statement's box, its reference under it", () => {
    const [slide] = build("obsidian", "scripture", { text: "For God so loved the world", reference: "John 3:16" });
    expect([...texts(slide!)].sort((a, b) => a.y - b.y).map((el) => el.text)).toEqual(["For God so loved the world", "John 3:16"]);
    expect(texts(slide!).some((el) => el.text === "KEY TAKEAWAY")).toBe(false);
  });

  test("a divider under the title goes when the line it introduced goes", () => {
    const [bare] = build("marble", "conclusion", { title: "Held by Grace" });
    const [full] = build("marble", "conclusion", { title: "Held by Grace", subtitle: "Romans 8:39" });
    const lines = (slide: EditableSlide) => slide.elements.filter((el) => el.kind === "shape" && el.shapeKind === "line").length;
    expect(lines(full!)).toBe(lines(bare!) + 1);
  });

  test("a section is a title alone: no subtitle, no sample", () => {
    const [slide] = build("cathedral", "section", { title: "Part Two" });
    expect(texts(slide!).map((el) => el.text)).toEqual(["Part Two"]);
  });

  test("a list too long to read continues on another slide", () => {
    const lines = Array.from({ length: 24 }, (_, i) => `Point number ${i + 1} with a few more words to read`);
    const slides = build("obsidian", "list", { title: "Many", items: lines });
    expect(slides.length).toBeGreaterThan(1);
    expect(slides.every((slide) => texts(slide)[0]!.text === "Many")).toBe(true);
  });
});

describe("the small line under a verse or a statement", () => {
  test("holds a reference or a short name, nothing else", () => {
    for (const ok of ["Luke 15:20", "1 John 4:8-10", "Psalm 46:1-3, 10-11", "Romans 5:8", "v.21", "vv 1-2", "Song of Solomon 2:4", "— C.S. Lewis", "Isaiah 26:3 (NIV)", "Psalm 46"]) {
      expect(isReferenceLine(ok), ok).toBe(true);
    }
    for (const no of ["Ang pultahan bukas pa.", "The only question is: will you come in?", "No one leaves unprayed for.", "ISAIAH 26:3 • Go in peace. The ground may move, but He will not.", "Philippians 2 context", "A Christmas Reflection", "Coming Home", "Philippians 2 Application"]) {
      expect(isReferenceLine(no), no).toBe(false);
    }
  });

  test("a sentence put there joins the main text instead of shrinking into the reference line", () => {
    const [slide] = build("obsidian", "scripture", { text: "Mahal ka sa Amahan.", reference: "Ang pultahan bukas pa." });
    expect(texts(slide!).map((el) => el.text)).toEqual(["Mahal ka sa Amahan.\nAng pultahan bukas pa."]);
    const [end] = build("obsidian", "conclusion", { title: "The party has started", subtitle: "The only question is: will you come in?" });
    expect(texts(end!).map((el) => el.text)).toEqual(["The party has started\nThe only question is: will you come in?"]);
    const [verse] = build("obsidian", "scripture", { text: "Be still", reference: "Psalm 46:10" });
    expect(texts(verse!).map((el) => el.text)).toEqual(["Be still", "Psalm 46:10"]);
  });
});

describe("cards and verses tidy themselves", () => {
  test("cards too full for their size become a list instead of shrinking the words", () => {
    const long = "SLAVING\n\n'All these years I've been slaving for you and never disobeyed your orders, yet you never gave me even a young goat so I could celebrate with my friends' (v29) — he saw himself as a servant, not a son, and kept score";
    const slides = build("ember", "cards", { title: "The Older Brother", items: ["STAYED HOME\n\nDid everything right", long, "FAR FROM HEART\n\nClose to the house, far from the heart"] });
    // Three too full for Ember's rows: one list across the width, at a size people can read.
    expect(slides).toHaveLength(1);
    const designed = texts(build("ember", "cards", { title: "T", items: ["A", "B", "C"] })[0]!)[1]!.fontSize;
    for (const slide of slides) for (const el of texts(slide).slice(1)) expect(el.fontSize).toBeGreaterThanOrEqual(designed * 0.6);
  });

  test("a card's lines are trimmed", () => {
    const [slide] = build("ember", "cards", { title: "T", items: ["PHARISEES\n Jesus is speaking", "B"] });
    expect(texts(slide!)[1]!.text).toBe("PHARISEES\nJesus is speaking");
  });

  test("a label that repeats the reference goes; the reference stays under the verse", () => {
    const [slide] = build("obsidian", "scripture", { eyebrow: "LUKE 15:20", text: "But while he was still a long way off", reference: "Luke 15:20" });
    expect(texts(slide!).map((el) => el.text)).toEqual(["But while he was still a long way off", "Luke 15:20"]);
  });
});

describe("what the outline says that no slide does", () => {
  test("a whole section left out is found; lines the slides carry are not; the instructions above «Outline:» are not the outline", () => {
    const outline = `Choose the best-fitting built-in template.\n\nOutline:\nthe older brother stayed home and did everything right\nannouncements after - new years eve service 10pm, bring food to share, no evening service jan 4\nkeep short!!`;
    const slides = build("obsidian", "list", { title: "The Older Brother", items: ["Stayed home, did everything right"] });
    // A reminder to the preacher comes back too: the reviewer is told to leave those out.
    expect(missingOutlineLines(outline, slides)).toEqual([
      "announcements after - new years eve service 10pm, bring food to share, no evening service jan 4",
      "keep short!!",
    ]);
  });
});

describe("cards read as one design", () => {
  test("every card on a slide has one size and one line spacing; a narrow card keeps a narrow margin", () => {
    for (const template of ["covenant", "marble", "ember", "obsidian"]) {
      const [slide] = build(template, "cards", {
        title: "Three People in the Story",
        items: ["THE PHARISEES\nJesus is talking to the grumbling Pharisees (v.1-2)", "THE YOUNGER SON\nRan away", "THE OLDER BROTHER\nThe twist"],
      });
      const cards = texts(slide!).slice(1);
      expect(new Set(cards.map((el) => el.fontSize)).size, template).toBe(1);
      expect(new Set(cards.map((el) => el.lineSpacing)).size, template).toBe(1);
      // The title kept its own size.
      expect(texts(slide!)[0]!.fontSize, template).toBeGreaterThan(cards[0]!.fontSize);
    }
    const [cols] = build("covenant", "cards", { title: "T", items: ["A", "B", "C"] });
    for (const card of cardHolders(cols!)) {
      const text = texts(cols!).find((el) => el.x >= card.x && el.x + el.w <= card.x + card.w + 1)!;
      expect(text.w / card.w).toBeGreaterThan(0.8);
    }
  });

  test("a long label over the title keeps its first part; the rest leads the subtitle", () => {
    const [slide] = build("cathedral", "intro", {
      eyebrow: "SUNDAY DEC 28 / LAST SERMON OF THE YEAR — COMING HOME WK 4",
      title: "Coming Home",
      subtitle: "Luke 15:11-32",
    });
    expect(texts(slide!).map((el) => el.text)).toEqual(["SUNDAY DEC 28", "Coming Home", "LAST SERMON OF THE YEAR — COMING HOME WK 4 · Luke 15:11-32"]);
  });
});

describe("round 3 (2026-12-19)", () => {
  test("a made-up label under a verse goes; the verse stays as it was", () => {
    const [slide] = build("obsidian", "scripture", { text: "If we treat Christmas just as a season", reference: "Philippians 2 context" });
    expect(texts(slide!).map((el) => el.text)).toEqual(["If we treat Christmas just as a season"]);
    const [named] = build("obsidian", "scripture", { text: "Gratitude can transform common days", reference: "William Arthur Ward" });
    expect(texts(named!).map((el) => el.text)).toEqual(["Gratitude can transform common days", "William Arthur Ward"]);
  });

  test("three cards too full never become three one-card slides: one list across the width instead", () => {
    const long = (word: string) => `${word}\nFor Christians, Christmas is never an event, it is a person, and Christ must be the center of our whole life this season and every season after it`;
    for (const template of ["covenant", "ember", "iron", "marble", "obsidian"]) {
      const slides = build(template, "cards", { title: "Advocating for Jesus", items: [long("NOT ABOUT US"), long("A PERSON"), long("THE CENTER")] });
      expect(slides.length, template).toBe(1);
    }
    // Four or more still share out, two at least on each slide.
    const four = build("ember", "cards", { title: "T", items: [long("A"), long("B"), long("C"), long("D")] });
    for (const slide of four) expect(texts(slide).length - 1).toBeGreaterThanOrEqual(1);
    // Each slide holds two points at least: as cards, or as one list.
    for (const slide of four) {
      const points = texts(slide).slice(1);
      expect(points.length >= 2 || points.some((el) => el.text.split("\n").filter(Boolean).length >= 4)).toBe(true);
    }
  });
});

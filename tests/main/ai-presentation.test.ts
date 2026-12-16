import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyAiPresentationOps,
  fitTextElementToBox,
  normalizeAiText,
  summarizeDeckForAi,
  summarizeDeckStyleForAi,
} from "@shared/ai-presentation-ops";
import { createEmptyBaseModel } from "@shared/deck-templates";
import { getFallbackAiModel } from "@shared/types/ai";
import type { EditableSlide } from "@shared/types/deck-editor";
import {
  getBackupGeminiApiKey,
  getDefaultGeminiApiKey,
  resolveGeminiApiKey,
  resolveGeminiApiKeys,
} from "../../src/main/ai/gemini-key";
import {
  buildPresentationSystemPrompt,
  generatePresentationWithGemini,
  testGeminiConnection,
  type FetchLike,
} from "../../src/main/ai/gemini-service";

const W = 12192000;
const H = 6858000;

function makeBlankSlide(text = "Slide Title"): EditableSlide {
  return {
    uid: "slide-init-1",
    sourcePart: null,
    baseModel: createEmptyBaseModel(W, H, { kind: "solid", color: "#0F172A" }),
    elements: [
      {
        id: "el-init-1",
        kind: "text",
        xmlId: null,
        sourceElementIndex: null,
        dirty: true,
        textDirty: true,
        fillDirty: true,
        styleDirty: true,
        x: Math.round(W * 0.1),
        y: Math.round(H * 0.2),
        w: Math.round(W * 0.8),
        h: Math.round(H * 0.25),
        rot: 0,
        text,
        fontFamily: "Arial",
        fontSize: 44,
        bold: true,
        italic: false,
        underline: false,
        color: "#FFFFFF",
        align: "ctr",
        valign: "ctr",
        fillColor: null,
        fillOpacity: 100,
        border: null,
        cornerRadius: 0,
        shadow: false,
        allCaps: false,
        letterSpacing: 0,
        lineSpacing: 1.2,
      },
    ],
    deletedXmlIds: [],
    backgroundOverride: { kind: "solid", color: "#0F172A" },
  };
}

function makeLightDeckSlide(titleText = "Christmas Service", bodyText = "Welcome Church"): EditableSlide {
  const base = createEmptyBaseModel(W, H, { kind: "solid", color: "#FFFFFF" });
  return {
    uid: "slide-light-1",
    sourcePart: "ppt/slides/slide1.xml",
    baseModel: { ...base, background: null },
    elements: [
      {
        id: "el-light-title",
        kind: "text",
        xmlId: "10",
        sourceElementIndex: 0,
        dirty: false,
        textDirty: false,
        fillDirty: false,
        x: Math.round(W * 0.08),
        y: Math.round(H * 0.12),
        w: Math.round(W * 0.84),
        h: Math.round(H * 0.16),
        rot: 0,
        text: titleText,
        fontFamily: "Calibri",
        fontSize: 40,
        bold: true,
        italic: false,
        underline: false,
        color: "#1E293B",
        align: "l",
        valign: "ctr",
        fillColor: null,
        fillOpacity: 100,
        border: null,
        cornerRadius: 0,
        shadow: false,
        allCaps: false,
        letterSpacing: 0,
        lineSpacing: 1.2,
      },
      {
        id: "el-light-body",
        kind: "text",
        xmlId: "11",
        sourceElementIndex: 1,
        dirty: false,
        textDirty: false,
        fillDirty: false,
        x: Math.round(W * 0.08),
        y: Math.round(H * 0.34),
        w: Math.round(W * 0.84),
        h: Math.round(H * 0.45),
        rot: 0,
        text: bodyText,
        fontFamily: "Calibri",
        fontSize: 26,
        bold: false,
        italic: false,
        underline: false,
        color: "#334155",
        align: "l",
        valign: "t",
        fillColor: null,
        fillOpacity: 100,
        border: null,
        cornerRadius: 0,
        shadow: false,
        allCaps: false,
        letterSpacing: 0,
        lineSpacing: 1.2,
      },
    ],
    deletedXmlIds: [],
    backgroundOverride: { kind: "original" },
  };
}

function makeUid() {
  let c = 0;
  return (p: string) => {
    c += 1;
    return `${p}-${c}`;
  };
}

describe("Google AI Studio (Gemini) key obfuscation", () => {
  it("reconstructs primary and hidden backup Gemini API keys without storing plaintext secret literals in source", () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, "../../src/main/ai/gemini-key.ts"),
      "utf8",
    );
    expect(src).not.toContain("AQ." + "Ab8RN6");

    const decoded = getDefaultGeminiApiKey();
    const backup = getBackupGeminiApiKey();
    expect(decoded.startsWith("AQ.")).toBe(true);
    expect(decoded.length).toBe(53);
    expect(backup.startsWith("AQ.")).toBe(true);
    expect(backup.length).toBe(53);
    expect(backup).not.toBe(decoded);

    expect(resolveGeminiApiKey(null)).toEqual({ apiKey: decoded, source: "default" });
    expect(resolveGeminiApiKey("   ")).toEqual({ apiKey: decoded, source: "default" });
    expect(resolveGeminiApiKey("  custom-gemini-key  ")).toEqual({
      apiKey: "custom-gemini-key",
      source: "custom",
    });
    expect(resolveGeminiApiKeys("  custom-gemini-key  ")).toEqual({
      primaryKey: "custom-gemini-key",
      backupKey: backup,
      source: "custom",
    });
  });
});

describe("applyAiPresentationOps", () => {
  it("builds a multi-slide sermon deck from use_template + insert_template_slide without leftover placeholder strings", () => {
    const uid = makeUid();
    const res = applyAiPresentationOps(
      [makeBlankSlide()],
      "Untitled Presentation",
      W,
      H,
      [
        { op: "set_title", title: "Christmas Gathering" },
        {
          op: "use_template",
          template: "cathedral",
          replaceAll: true,
          slides: [
            { role: "intro", texts: ["A Christmas Gathering", "Philippians 2:1-16"] },
            { role: "body", texts: ["1. Attitude of Christ", "Jesus humbled Himself"] },
            { role: "conclusion", texts: ["Prayer & Reflection", "Philippians 2:15"] },
          ],
        },
        {
          op: "insert_template_slide",
          template: "obsidian",
          role: "body",
          afterSlide: 2,
          texts: ["2. Live With Gratitude"],
        },
      ],
      uid,
    );

    expect(res.title).toBe("Christmas Gathering");
    expect(res.slides).toHaveLength(4);
    expect(res.appliedCount).toBe(3);

    const slide1Texts = res.slides[0]!.elements.filter((e) => e.kind === "text").map((e) => e.text);
    expect(slide1Texts).toEqual(["A Christmas Gathering", "Philippians 2:1-16"]);

    const insertedTexts = res.slides[2]!.elements.filter((e) => e.kind === "text").map((e) => e.text);
    expect(insertedTexts).toEqual(["2. Live With Gratitude"]);
  });

  it("duplicates slides cleanly, resolves source element aliases, places overlapping filled boxes behind text, and updates backgrounds", () => {
    const uid = makeUid();
    const initial = [makeBlankSlide("Point One")];

    const res = applyAiPresentationOps(
      initial,
      "Sermon",
      W,
      H,
      [
        { op: "duplicate_slide", slideIndex: 1, afterSlide: 1 },
        { op: "update_text", slideIndex: 2, elementId: "el-init-1", text: "Point Two\\nLine B", allCaps: true },
        {
          op: "add_shape",
          slideIndex: 2,
          shapeKind: "line",
          x: 15,
          y: 48,
          w: 70,
          h: 3,
          border: { color: "#F59E0B", widthPt: 3, dash: "solid" },
        },
        {
          op: "add_shape",
          slideIndex: 2,
          shapeKind: "roundRect",
          x: 10,
          y: 18,
          w: 80,
          h: 30,
          fillColor: "#1E293B",
          fillOpacity: 85,
          cornerRadius: 12,
          shadow: true,
        },
        {
          op: "add_text",
          slideIndex: 2,
          x: 14,
          y: 58,
          w: 72,
          h: 18,
          text: "Philippians 2:13\\nRejoice",
          fontSize: 28,
          color: "#F8FAFC",
          align: "ctr",
        },
        {
          op: "set_background",
          slideIndex: 1,
          bg: { kind: "gradient", color1: "#0B1938", color2: "#162C5E", angle: 135 },
          applyToAll: true,
        },
      ],
      uid,
    );

    expect(res.slides).toHaveLength(2);
    const slide2 = res.slides[1]!;
    expect(slide2.backgroundOverride).toEqual({
      kind: "gradient",
      color1: "#0B1938",
      color2: "#162C5E",
      angle: 135,
    });

    // Filled roundRect overlaps the updated text box, so it must be placed before the first text element in Z-order
    const firstTextIdx = slide2.elements.findIndex((e) => e.kind === "text");
    const roundRectIdx = slide2.elements.findIndex((e) => e.kind === "shape" && e.shapeKind === "roundRect");
    expect(roundRectIdx).toBeGreaterThanOrEqual(0);
    expect(roundRectIdx).toBeLessThan(firstTextIdx);

    const textValues = slide2.elements.filter((e) => e.kind === "text").map((e) => e.text);
    expect(textValues).toEqual(["Point Two\nLine B", "Philippians 2:13\nRejoice"]);

    const summary = summarizeDeckForAi(res.title, res.slides, 1, W, H);
    expect(summary).toHaveLength(2);
    expect(summary[1]!.elements.length).toBe(4);
  });

  it("normalizes literal escaped newlines and preserves template slide text cleanly", () => {
    expect(normalizeAiText("Jingle bells,\\nJingle all the way\\r\\nHey!")).toBe(
      "Jingle bells,\nJingle all the way\nHey!",
    );

    const uid = makeUid();
    const res = applyAiPresentationOps(
      [makeBlankSlide()],
      "Untitled Presentation",
      W,
      H,
      [
        {
          op: "use_template",
          template: "obsidian",
          replaceAll: true,
          clearText: true,
          slides: [
            { role: "intro", texts: ["Hello\\nChurch", "Welcome"] },
            { role: "body", title: "Point 1", bullets: ["Line A", "Line B"] } as never,
          ],
        },
      ],
      uid,
    );

    expect(res.slides).toHaveLength(2);
    expect(res.slides[0]!.elements.filter((e) => e.kind === "text").map((e) => e.text)).toEqual([
      "Hello\nChurch",
      "Welcome",
    ]);
    expect(res.slides[1]!.elements.filter((e) => e.kind === "text").map((e) => e.text)).toEqual([
      "Point 1",
      "Line A\nLine B",
    ]);
  });

  it("auto-shrinks dense text in template body slots and add_text boxes without shrinking short text", () => {
    const uid = makeUid();
    const longParagraph = Array.from({ length: 14 }, (_, i) =>
      `Point ${i + 1}: Walking steadily in faith, love, humility, and grateful endurance throughout every season of life together.`,
    ).join("\n");

    const res = applyAiPresentationOps(
      [makeBlankSlide()],
      "Untitled Presentation",
      W,
      H,
      [
        {
          op: "use_template",
          template: "obsidian",
          replaceAll: true,
          slides: [
            { role: "intro", texts: ["Grace Alone"] },
            { role: "body", texts: ["Dense Body Slide", longParagraph] },
          ],
        },
        {
          op: "add_text",
          slideIndex: 1,
          x: 10,
          y: 78,
          w: 30,
          h: 10,
          fontSize: 42,
          text: "A much longer subtitle than a tiny 10%-tall box could ever hold cleanly at 42pt font size.",
        },
      ],
      uid,
    );

    const bodyTexts = res.slides[1]!.elements.filter((e) => e.kind === "text");
    expect(bodyTexts).toHaveLength(2);
    if (bodyTexts[1]?.kind === "text") {
      expect(bodyTexts[1].fontSize).toBeLessThan(24);
      expect(bodyTexts[1].lineSpacing).toBeLessThanOrEqual(1.2);
    }

    const addedSmallBox = res.slides[0]!.elements[res.slides[0]!.elements.length - 1]!;
    expect(addedSmallBox.kind).toBe("text");
    if (addedSmallBox.kind === "text") {
      expect(addedSmallBox.fontSize).toBeLessThan(42);
    }

    const shortDirect = fitTextElementToBox(makeBlankSlide("Short Title").elements[0] as never);
    expect(shortDirect.fontSize).toBe(44);
  });

  it("supports atomic duplicate_slide texts replacement and removes overlapping untouched cloned text when add_text is used", () => {
    const uid = makeUid();
    const light = makeLightDeckSlide("Old Title", "Old Body");

    // 1) Atomic duplicate_slide with texts replaces slots cleanly and preserves light font/color
    const resAtomic = applyAiPresentationOps(
      [light],
      "Christmas",
      W,
      H,
      [
        {
          op: "duplicate_slide",
          slideIndex: 1,
          texts: ["Jingle Bells", "Dashing through the snow"],
        },
      ],
      uid,
    );
    expect(resAtomic.slides).toHaveLength(2);
    const dup1 = resAtomic.slides[1]!;
    const dup1Texts = dup1.elements.filter((e) => e.kind === "text");
    expect(dup1Texts.map((t) => t.text)).toEqual(["Jingle Bells", "Dashing through the snow"]);
    expect(dup1Texts[0]!.fontFamily).toBe("Calibri");
    expect(dup1Texts[0]!.color).toBe("#1E293B");

    // 2) duplicate_slide without texts + overlapping add_text removes untouched cloned text & prevents white-on-white
    const resOverlap = applyAiPresentationOps(
      [light],
      "Christmas",
      W,
      H,
      [
        { op: "duplicate_slide", slideIndex: 1 },
        {
          op: "add_text",
          slideIndex: 2,
          x: 8,
          y: 34,
          w: 84,
          h: 45,
          color: "#FFFFFF",
          text: "O'er the fields we go\nLaughing all the way",
        },
      ],
      uid,
    );
    const dup2 = resOverlap.slides[1]!;
    const dup2Texts = dup2.elements.filter((e) => e.kind === "text");
    expect(dup2Texts.map((t) => t.text)).toEqual([
      "Old Title",
      "O'er the fields we go\nLaughing all the way",
    ]);
    // White-on-white contrast guardrail flips #FFFFFF on white #FFFFFF background to dark contrasting ink
    expect(dup2Texts[1]!.color).not.toBe("#FFFFFF");
    expect(dup2Texts[1]!.fontFamily).toBe("Calibri");

    const styleSummary = summarizeDeckStyleForAi([light], 0);
    expect(styleSummary).toContain("light theme");
    expect(styleSummary).toContain("#FFFFFF");
    expect(styleSummary).toContain("Calibri");
    const slideSummary = summarizeDeckForAi("Christmas", [light], 0, W, H);
    expect(slideSummary[0]!.backgroundTone).toBe("light");
    expect(slideSummary[0]!.elements[0]!.color).toBe("#1E293B");
    expect(slideSummary[0]!.elements[0]!.fontFamily).toBe("Calibri");
  });

  it("preserves sourcePart, sourceElementIndex, clean untouched dirty flags, and deletedXmlIds when duplicating an imported PPTX slide", () => {
    const uid = makeUid();
    const base = createEmptyBaseModel(W, H, { kind: "solid", color: "#FAF8F2" });
    base.elements = [
      { kind: "shape", sourceId: "2", frame: { x: 975360, y: 822960, w: 6000000, h: 1097280, rot: 0, flipH: false, flipV: false }, preset: "rect", fill: null, line: null, effects: { shadow: null, glow: null, softEdge: null, reflection: null }, text: null } as never,
      { kind: "shape", sourceId: "3", frame: { x: 975360, y: 2331720, w: 10241280, h: 3291840, rot: 0, flipH: false, flipV: false }, preset: "rect", fill: null, line: null, effects: { shadow: null, glow: null, softEdge: null, reflection: null }, text: null } as never,
      { kind: "shape", sourceId: "4", frame: { x: 975360, y: 6000000, w: 10241280, h: 500000, rot: 0, flipH: false, flipV: false }, preset: "rect", fill: null, line: null, effects: { shadow: null, glow: null, softEdge: null, reflection: null }, text: null } as never,
    ];
    const importedSlide: EditableSlide = {
      uid: "slide-imported-2",
      sourcePart: "ppt/slides/slide2.xml",
      baseModel: base,
      elements: [
        {
          id: "el-imp-title",
          kind: "text",
          xmlId: "2",
          sourceElementIndex: 0,
          dirty: false,
          textDirty: false,
          fillDirty: false,
          x: 975360,
          y: 822960,
          w: 6000000,
          h: 1097280,
          rot: 0,
          text: "Psalm 15:1-3",
          fontFamily: "Georgia",
          fontSize: 40,
          bold: true,
          italic: false,
          underline: false,
          color: "#1B4332",
          align: "l",
          valign: "ctr",
          fillColor: null,
          fillOpacity: 100,
          border: null,
          cornerRadius: 0,
          shadow: false,
        },
        {
          id: "el-imp-body",
          kind: "text",
          xmlId: "3",
          sourceElementIndex: 1,
          dirty: false,
          textDirty: false,
          fillDirty: false,
          x: 975360,
          y: 2331720,
          w: 10241280,
          h: 3291840,
          rot: 0,
          text: "1 Lord, who may abide...",
          fontFamily: "Georgia",
          fontSize: 26,
          bold: false,
          italic: false,
          underline: false,
          color: "#334155",
          align: "l",
          valign: "t",
          fillColor: null,
          fillOpacity: 100,
          border: null,
          cornerRadius: 0,
          shadow: false,
        },
        {
          id: "el-imp-footer",
          kind: "text",
          xmlId: "4",
          sourceElementIndex: 2,
          dirty: false,
          textDirty: false,
          fillDirty: false,
          x: 975360,
          y: 6000000,
          w: 10241280,
          h: 500000,
          rot: 0,
          text: "CAMOTES · NOVEMBER 29, 2026",
          fontFamily: "Georgia",
          fontSize: 16,
          bold: false,
          italic: false,
          underline: false,
          color: "#475569",
          align: "ctr",
          valign: "ctr",
          fillColor: null,
          fillOpacity: 100,
          border: null,
          cornerRadius: 0,
          shadow: false,
        },
        {
          id: "el-imp-badge",
          kind: "shape",
          shapeKind: "roundRect",
          xmlId: "5",
          sourceElementIndex: 3,
          dirty: false,
          x: 9800000,
          y: 822960,
          w: 1400000,
          h: 500000,
          rot: 0,
          fillColor: "#1B4332",
          fillOpacity: 100,
          border: null,
          cornerRadius: 12,
          shadow: false,
        },
      ],
      deletedXmlIds: [],
      backgroundOverride: { kind: "original" },
    };

    // Case A: duplicate_slide with texts keeps sourcePart/sourceElementIndex on updated elements & tracks dropped xmlId in deletedXmlIds
    const resAtomic = applyAiPresentationOps(
      [importedSlide],
      "Worship",
      W,
      H,
      [{ op: "duplicate_slide", slideIndex: 1, texts: ["Jingle Bells", "Dashing through the snow"] }],
      uid,
    );
    const clonedA = resAtomic.slides[1]!;
    expect(clonedA.sourcePart).toBe("ppt/slides/slide2.xml");
    // Footer slot was dropped (only 2 texts supplied for 3 text boxes), so xmlId "4" must be hidden/deleted
    expect(clonedA.deletedXmlIds).toContain("4");
    const clonedAText0 = clonedA.elements[0]!;
    const clonedAText1 = clonedA.elements[1]!;
    const clonedABadge = clonedA.elements[2]!;
    expect(clonedAText0.sourceElementIndex).toBe(0);
    expect(clonedAText0.xmlId).toBe("2");
    expect(clonedAText0.dirty).toBe(true);
    expect(clonedAText1.sourceElementIndex).toBe(1);
    expect(clonedAText1.xmlId).toBe("3");
    expect(clonedAText1.dirty).toBe(true);
    // Untouched badge keeps dirty: false so SlideCanvas renders it cleanly once from baseModel
    expect(clonedABadge.kind).toBe("shape");
    expect(clonedABadge.dirty).toBe(false);
    expect(clonedABadge.sourceElementIndex).toBe(3);

    // Case B: duplicate_slide without texts + overlapping add_text records removed untouched element's xmlId in deletedXmlIds
    const resAddText = applyAiPresentationOps(
      [importedSlide],
      "Worship",
      W,
      H,
      [
        { op: "duplicate_slide", slideIndex: 1 },
        {
          op: "add_text",
          slideIndex: 2,
          x: 8,
          y: 34,
          w: 84,
          h: 45,
          text: "Dashing through the snow",
        },
      ],
      uid,
    );
    const clonedB = resAddText.slides[1]!;
    expect(clonedB.deletedXmlIds).toContain("3");
    // Footer and badge remain untouched (dirty: false) so neither ghosts over baseModel
    const footerB = clonedB.elements.find((e) => e.xmlId === "4");
    const badgeB = clonedB.elements.find((e) => e.xmlId === "5");
    expect(footerB?.dirty).toBe(false);
    expect(badgeB?.dirty).toBe(false);
  });
});

describe("Google AI Studio (Gemini) presentation service", () => {
  it("sends x-goog-api-key, LOW thinking config, JSON mime type, and strips thought parts", async () => {
    const calls: { url: string; apiKeyHeader: string | undefined; body: Record<string, unknown> }[] = [];
    const mockFetch: FetchLike = (url, init) => {
      const urlText = typeof url === "string" ? url : url instanceof URL ? url.toString() : url.url;
      const rawBody = typeof init?.body === "string" ? init.body : "{}";
      const hdrs = init?.headers as Record<string, string> | undefined;
      calls.push({
        url: urlText,
        apiKeyHeader: hdrs?.["x-goog-api-key"],
        body: JSON.parse(rawBody) as Record<string, unknown>,
      });
      return Promise.resolve(
        new Response(
          JSON.stringify({
            modelVersion: "gemini-3.5-flash-lite",
            candidates: [
              {
                content: {
                  parts: [
                    { thought: true, text: "thinking internal notes" },
                    {
                      text: JSON.stringify({
                        refused: false,
                        message: "Built 3 slides using Obsidian.",
                        ops: [{ op: "use_template", template: "obsidian" }],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    };

    const res = await generatePresentationWithGemini(
      "test-gemini-key",
      "gemini-3.5-flash-lite",
      {
        prompt: "Build 3 slides on Hope",
        deckTitle: "Untitled Presentation",
        activeSlideIndex: 1,
        slidesSummary: [],
      },
      false,
      mockFetch,
    );

    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent");
    expect(calls[0]!.apiKeyHeader).toBe("test-gemini-key");
    const genCfg = calls[0]!.body.generationConfig as Record<string, unknown>;
    expect(genCfg.responseMimeType).toBe("application/json");
    expect(genCfg.thinkingConfig).toEqual({ thinkingLevel: "LOW" });
    expect(res.refused).toBe(false);
    expect(res.usedFallback).toBe(false);
    expect(res.ops).toEqual([{ op: "use_template", template: "obsidian" }]);
  });

  it("automatically fails over between gemini-3.5-flash-lite and gemini-3.1-flash-lite with fallbackReason", async () => {
    expect(getFallbackAiModel("gemini-3.5-flash-lite")).toBe("gemini-3.1-flash-lite");
    expect(getFallbackAiModel("gemini-3.1-flash-lite")).toBe("gemini-3.5-flash-lite");

    const urlsTried: string[] = [];
    const mockFetch: FetchLike = (url) => {
      const urlText = typeof url === "string" ? url : url instanceof URL ? url.toString() : url.url;
      urlsTried.push(urlText);
      if (urlText.includes("gemini-3.5-flash-lite")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({ error: { message: "This model is currently experiencing high demand." } }),
            { status: 503 },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            modelVersion: "gemini-3.1-flash-lite",
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        refused: true,
                        message: "I can only help create or edit presentations in AltPresenter.",
                        ops: [],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        ),
      );
    };

    const res = await generatePresentationWithGemini(
      "test-gemini-key",
      "gemini-3.5-flash-lite",
      {
        prompt: "What is 2 + 2?",
        deckTitle: "Untitled Presentation",
        activeSlideIndex: 1,
        slidesSummary: [],
      },
      false,
      { fetchImpl: mockFetch, retryDelayMs: 0 },
    );

    expect(urlsTried).toHaveLength(3);
    expect(urlsTried[0]).toContain("gemini-3.5-flash-lite:generateContent");
    expect(urlsTried[1]).toContain("gemini-3.5-flash-lite:generateContent");
    expect(urlsTried[2]).toContain("gemini-3.1-flash-lite:generateContent");
    expect(res.usedFallback).toBe(true);
    expect(res.modelUsed).toBe("gemini-3.1-flash-lite");
    expect(res.fallbackReason).toBe("high demand");
    expect(res.refused).toBe(true);
  });

  it("executes the full 9-step rotation (Key1+Primary x2 -> Key2+Primary x2 -> Key1+Fallback x2 -> Key2+Fallback x2 -> Key1+Primary x1), skips retry on 429, and supports AbortSignal cancel", async () => {
    const seq: string[] = [];
    const mockFetchRotation: FetchLike = (url, init) => {
      const urlText = typeof url === "string" ? url : url instanceof URL ? url.toString() : url.url;
      const model = urlText.includes("gemini-3.1-flash-lite") ? "3.1" : "3.5";
      const key = (init?.headers as Record<string, string> | undefined)?.["x-goog-api-key"] ?? "?";
      seq.push(`${key}:${model}`);
      if (seq.length < 9) {
        return Promise.resolve(
          new Response(JSON.stringify({ error: { message: "high demand" } }), { status: 503 }),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            modelVersion: "gemini-3.5-flash-lite",
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        refused: false,
                        message: "Built 3 slides.",
                        ops: [{ op: "use_template", template: "obsidian" }],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        ),
      );
    };

    const res9 = await generatePresentationWithGemini(
      { primaryKey: "K1", backupKey: "K2" },
      "gemini-3.5-flash-lite",
      {
        prompt: "Build 3 slides",
        deckTitle: "Untitled",
        activeSlideIndex: 1,
        slidesSummary: [],
      },
      true,
      { fetchImpl: mockFetchRotation, retryDelayMs: 0 },
    );
    expect(seq).toEqual([
      "K1:3.5",
      "K1:3.5",
      "K2:3.5",
      "K2:3.5",
      "K1:3.1",
      "K1:3.1",
      "K2:3.1",
      "K2:3.1",
      "K1:3.5",
    ]);
    expect(res9.usedFallback).toBe(false);
    expect(res9.modelUsed).toBe("gemini-3.5-flash-lite");

    // 429 should rotate straight to K2 without retrying K1 immediately
    const rateSeq: string[] = [];
    const mockFetch429: FetchLike = (url, init) => {
      const urlText = typeof url === "string" ? url : url instanceof URL ? url.toString() : url.url;
      const model = urlText.includes("gemini-3.1-flash-lite") ? "3.1" : "3.5";
      const key = (init?.headers as Record<string, string> | undefined)?.["x-goog-api-key"] ?? "?";
      rateSeq.push(`${key}:${model}`);
      if (key === "K1") {
        return Promise.resolve(
          new Response(JSON.stringify({ error: { message: "RESOURCE_EXHAUSTED" } }), { status: 429 }),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            modelVersion: "gemini-3.5-flash-lite",
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        refused: false,
                        message: "Done.",
                        ops: [{ op: "use_template", template: "obsidian" }],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        ),
      );
    };
    await generatePresentationWithGemini(
      { primaryKey: "K1", backupKey: "K2" },
      "gemini-3.5-flash-lite",
      { prompt: "Build deck", deckTitle: "Untitled", activeSlideIndex: 1, slidesSummary: [] },
      false,
      { fetchImpl: mockFetch429, retryDelayMs: 0 },
    );
    expect(rateSeq).toEqual(["K1:3.5", "K2:3.5"]);

    // AbortSignal cancels cleanly without retrying
    const abortCtrl = new AbortController();
    abortCtrl.abort();
    await expect(
      generatePresentationWithGemini(
        { primaryKey: "K1", backupKey: "K2" },
        "gemini-3.5-flash-lite",
        { prompt: "Build deck", deckTitle: "Untitled", activeSlideIndex: 1, slidesSummary: [] },
        false,
        { fetchImpl: mockFetch429, signal: abortCtrl.signal, retryDelayMs: 0 },
      ),
    ).rejects.toThrow("canceled");
  });

  it("reports Gemini connection test status cleanly", async () => {
    const mockFetch: FetchLike = () =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            modelVersion: "gemini-3.5-flash-lite",
            candidates: [{ content: { parts: [{ text: "{\"ok\":true}" }] } }],
          }),
          { status: 200 },
        ),
      );

    const res = await testGeminiConnection("test-gemini-key", "gemini-3.5-flash-lite", mockFetch);
    expect(res.ok).toBe(true);
    expect(res.model).toBe("gemini-3.5-flash-lite");
    expect(res.message).toContain("Gemini 3.5 Flash Lite");
  });

  it("includes all 50 templates dynamically in the presentation system prompt", () => {
    const prompt = buildPresentationSystemPrompt();
    expect(prompt).toContain("50 BUILT-IN TEMPLATES");
    expect(prompt).toContain("nativity (warm):");
    expect(prompt).toContain("triumph (vibrant):");
    expect(prompt).toContain("nocturne (dark):");
    expect(prompt).toContain("alabaster (light):");
  });
});

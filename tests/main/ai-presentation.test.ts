import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyAiPresentationOps,
  fitTextElementToBox,
  summarizeDeckForAi,
} from "@shared/ai-presentation-ops";
import { createEmptyBaseModel } from "@shared/deck-templates";
import type { EditableSlide } from "@shared/types/deck-editor";
import { getDefaultOpenRouterApiKey, resolveOpenRouterApiKey } from "../../src/main/ai/openrouter-key";
import {
  buildPresentationSystemPrompt,
  generatePresentationWithOpenRouter,
  testOpenRouterConnection,
  type FetchLike,
} from "../../src/main/ai/openrouter-service";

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

function makeUid() {
  let c = 0;
  return (p: string) => {
    c += 1;
    return `${p}-${c}`;
  };
}

describe("OpenRouter key obfuscation", () => {
  it("reconstructs the default OpenRouter key at runtime without storing a plaintext secret literal in source", () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, "../../src/main/ai/openrouter-key.ts"),
      "utf8",
    );
    expect(src).not.toContain("sk-or-v1-");

    const decoded = getDefaultOpenRouterApiKey();
    expect(decoded.startsWith("sk-or-v1-")).toBe(true);
    expect(decoded.length).toBe(73);

    expect(resolveOpenRouterApiKey(null)).toEqual({ apiKey: decoded, source: "default" });
    expect(resolveOpenRouterApiKey("   ")).toEqual({ apiKey: decoded, source: "default" });
    expect(resolveOpenRouterApiKey("  custom-user-key  ")).toEqual({
      apiKey: "custom-user-key",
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

  it("duplicates slides cleanly, resolves source element aliases, adds shapes/lines/text, and updates layout & backgrounds", () => {
    const uid = makeUid();
    const initial = [makeBlankSlide("Point One")];

    const res = applyAiPresentationOps(
      initial,
      "Sermon",
      W,
      H,
      [
        { op: "duplicate_slide", slideIndex: 1, afterSlide: 1 },
        // Targets original el-init-1 on duplicated slide 2 using alias mapping
        { op: "update_text", slideIndex: 2, elementId: "el-init-1", text: "Point Two", allCaps: true },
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
          y: 55,
          w: 80,
          h: 25,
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
          text: "Philippians 2:13",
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
        { op: "align_element", slideIndex: 2, elementId: "el-init-1", align: "center" },
        { op: "set_layer_order", slideIndex: 2, elementId: "el-init-1", direction: "front" },
      ],
      uid,
    );

    expect(res.slides).toHaveLength(2);
    // Slide 1 untouched text
    expect(res.slides[0]!.elements[0]!.kind).toBe("text");
    if (res.slides[0]!.elements[0]!.kind === "text") {
      expect(res.slides[0]!.elements[0]!.text).toBe("Point One");
    }

    // Slide 2 updated via alias, line + roundRect + extra text added, gradient applied to all
    const slide2 = res.slides[1]!;
    expect(slide2.backgroundOverride).toEqual({
      kind: "gradient",
      color1: "#0B1938",
      color2: "#162C5E",
      angle: 135,
    });
    expect(slide2.elements.length).toBe(4);
    expect(slide2.elements[slide2.elements.length - 1]!).toMatchObject({
      kind: "text",
      text: "Point Two",
      allCaps: true,
    });

    const summary = summarizeDeckForAi(res.title, res.slides, 1, W, H);
    expect(summary).toHaveLength(2);
    expect(summary[1]!.elements.length).toBe(4);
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

    const introTitle = res.slides[0]!.elements.find((e) => e.kind === "text");
    expect(introTitle?.kind).toBe("text");
    if (introTitle?.kind === "text") {
      expect(introTitle.fontSize).toBe(48);
    }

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
});

describe("OpenRouter presentation service", () => {
  it("sends mandatory reasoning config for meta/muse-ember-1.1:free and parses JSON ops", async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    const mockFetch: FetchLike = (url, init) => {
      const urlText = typeof url === "string" ? url : url instanceof URL ? url.toString() : url.url;
      const rawBody = typeof init?.body === "string" ? init.body : "{}";
      calls.push({
        url: urlText,
        body: JSON.parse(rawBody) as Record<string, unknown>,
      });
      return Promise.resolve(
        new Response(
          JSON.stringify({
            model: "meta/muse-ember-1.1:free",
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    refused: false,
                    message: "Built 3 slides using Obsidian.",
                    ops: [{ op: "use_template", template: "obsidian" }],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    };

    const res = await generatePresentationWithOpenRouter(
      "test-key",
      "meta/muse-ember-1.1:free",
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
    expect(calls[0]!.body.model).toBe("meta/muse-ember-1.1:free");
    expect(calls[0]!.body.reasoning).toEqual({ effort: "low", exclude: true });
    expect(calls[0]!.body.response_format).toEqual({ type: "json_object" });
    expect(res.refused).toBe(false);
    expect(res.usedFallback).toBe(false);
    expect(res.ops).toEqual([{ op: "use_template", template: "obsidian" }]);
  });

  it("automatically fails over from Muse Ember 1.1 to openrouter/free on HTTP 429", async () => {
    const modelsTried: string[] = [];
    const mockFetch: FetchLike = (_url, init) => {
      const rawBody = typeof init?.body === "string" ? init.body : "{}";
      const body = JSON.parse(rawBody) as { model: string };
      modelsTried.push(body.model);
      if (body.model === "meta/muse-ember-1.1:free") {
        return Promise.resolve(
          new Response(
            JSON.stringify({ error: { message: "Rate limit exceeded" } }),
            { status: 429 },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            model: "openrouter/free",
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    refused: true,
                    message: "I can only help create or edit presentations in AltPresenter.",
                    ops: [],
                  }),
                },
              },
            ],
          }),
          { status: 200 },
        ),
      );
    };

    const res = await generatePresentationWithOpenRouter(
      "test-key",
      "meta/muse-ember-1.1:free",
      {
        prompt: "What is 2 + 2?",
        deckTitle: "Untitled Presentation",
        activeSlideIndex: 1,
        slidesSummary: [],
      },
      false,
      mockFetch,
    );

    expect(modelsTried).toEqual(["meta/muse-ember-1.1:free", "openrouter/free"]);
    expect(res.usedFallback).toBe(true);
    expect(res.modelUsed).toBe("openrouter/free");
    expect(res.refused).toBe(true);
    expect(res.ops).toEqual([]);
  });

  it("reports connection test status cleanly", async () => {
    const mockFetch: FetchLike = () =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            model: "meta/muse-ember-1.1:free",
            choices: [{ message: { content: "{\"ok\":true}" } }],
          }),
          { status: 200 },
        ),
      );

    const res = await testOpenRouterConnection("test-key", "meta/muse-ember-1.1:free", mockFetch);
    expect(res.ok).toBe(true);
    expect(res.model).toBe("meta/muse-ember-1.1:free");
    expect(res.message).toContain("Meta: Muse Ember 1.1");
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

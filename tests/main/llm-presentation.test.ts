import http from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import {
  DEFAULT_LLM_MODEL,
  DEFAULT_LLM_PROVIDER,
  getLlmModelMeta,
  LLM_MODELS,
  normalizeGeminiApiKey,
  OPENROUTER_MODEL_ID,
  type LlmProviderId,
} from "../../src/shared/types/llm";
import {
  applyPresentationAiOperations,
  summarizeDeckForAi,
} from "../../src/shared/llm-presentation-ops";
import type { EditableSlide } from "../../src/shared/types/deck-editor";
import {
  extractTextFromGeminiPayload,
  extractTextFromOpenRouterPayload,
  generatePresentationOperations,
  parseAndValidateAiResponse,
} from "../../src/main/llm/gemini-service";

let mockSettings: {
  "llm.provider": LlmProviderId;
  "llm.apiKey": string | null;
  "llm.openrouterApiKey": string | null;
  "llm.model": typeof DEFAULT_LLM_MODEL;
} = {
  "llm.provider": DEFAULT_LLM_PROVIDER,
  "llm.apiKey": "mock-gemini-key-for-unit-tests",
  "llm.openrouterApiKey": null,
  "llm.model": DEFAULT_LLM_MODEL,
};

vi.mock("../../src/main/services/repos", () => ({
  getSettingsRepo: () => ({
    get: (key: keyof typeof mockSettings) => mockSettings[key],
  }),
}));

const DECK_WIDTH = 12192000;
const DECK_HEIGHT = 6858000;

let uidSeq = 0;
function makeUid(prefix: string): string {
  uidSeq += 1;
  return `${prefix}-${uidSeq}`;
}

function makeSampleSlide(text = "Starter Heading"): EditableSlide {
  return {
    uid: makeUid("slide"),
    sourcePart: "ppt/slides/slide1.xml",
    baseModel: {
      width: DECK_WIDTH,
      height: DECK_HEIGHT,
      background: { kind: "solid", color: "#0F172A" },
      elements: [],
      fonts: [],
    },
    elements: [
      {
        id: "el-existing-1",
        kind: "text",
        xmlId: "42",
        sourceElementIndex: 0,
        dirty: false,
        textDirty: false,
        fillDirty: false,
        x: Math.round(DECK_WIDTH * 0.1),
        y: Math.round(DECK_HEIGHT * 0.15),
        w: Math.round(DECK_WIDTH * 0.8),
        h: Math.round(DECK_HEIGHT * 0.25),
        rot: 0,
        text,
        fontFamily: "Arial",
        fontSize: 40,
        bold: true,
        italic: false,
        underline: false,
        color: "#FFFFFF",
        align: "ctr",
        valign: "ctr",
        fillColor: null,
      },
    ],
    deletedXmlIds: [],
    backgroundOverride: { kind: "original" },
  };
}

describe("LLM catalog and response validation", () => {
  test("provides friendly display names and rate limits for all 4 Gemini models", () => {
    expect(DEFAULT_LLM_MODEL).toBe("gemini-4-hydrogen");
    expect(LLM_MODELS.map((m) => m.id)).toEqual([
      "gemini-4-hydrogen",
      "gemini-3.8-flash",
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-lite",
    ]);
    expect(getLlmModelMeta("gemini-4-hydrogen").displayName).toBe("Gemini 4 Hydrogen");
    expect(getLlmModelMeta("gemini-3.8-flash").displayName).toBe("Gemini 3.8 Flash");
    expect(getLlmModelMeta("gemini-3.5-flash-lite").rpd).toBe(500);
    expect(getLlmModelMeta("gemini-3.1-flash-lite").rpm).toBe(15);
    expect(normalizeGeminiApiKey('  "abc-123" \n')).toBe("abc-123");
  });

  test("extracts non-thought text parts and sanitizes AI operations", () => {
    const raw = extractTextFromGeminiPayload({
      candidates: [
        {
          content: {
            parts: [
              { thought: true, text: "Internal chain of thought" },
              {
                text: '```json\n{"refused":false,"message":"Built 1 slide","operations":[{"op":"add_slide","background":"172554","elements":[{"text":"Welcome","x":-5,"y":20,"w":90,"h":20,"fontSize":200,"color":"fff","align":"ctr"}]}]}\n```',
              },
            ],
          },
        },
      ],
    });

    const parsed = parseAndValidateAiResponse(raw, "gemini-3.8-flash");
    expect(parsed.refused).toBe(false);
    expect(parsed.modelId).toBe("gemini-3.8-flash");
    expect(parsed.operations).toHaveLength(1);
    const op = parsed.operations[0]!;
    expect(op.op).toBe("add_slide");
    if (op.op === "add_slide") {
      expect(op.background).toBe("#172554");
      expect(op.elements[0]!.x).toBe(0);
      expect(op.elements[0]!.fontSize).toBe(144);
      expect(op.elements[0]!.color).toBe("#FFFFFF");
    }
  });

  test("returns refused=true with zero operations for off-topic refusal", () => {
    const res = parseAndValidateAiResponse(
      JSON.stringify({
        refused: true,
        message: "I can only help create or edit presentation slides.",
        operations: [{ op: "delete_slide", slideIndex: 0 }],
      }),
      "gemini-4-hydrogen",
    );
    expect(res.refused).toBe(true);
    expect(res.operations).toEqual([]);
  });
});

describe("applyPresentationAiOperations", () => {
  test("handles targeted edits on existing .pptx while preserving xmlId & baseModel", () => {
    const slides = [makeSampleSlide("Original Sermon")];
    const summary = summarizeDeckForAi(slides, DECK_WIDTH, DECK_HEIGHT);
    expect(summary[0]!.elements[0]!.id).toBe("el-existing-1");

    const applied = applyPresentationAiOperations({
      title: "Sunday Service",
      slides,
      activeSlideIdx: 0,
      deckWidth: DECK_WIDTH,
      deckHeight: DECK_HEIGHT,
      isExistingDeck: true,
      makeUid,
      operations: [
        { op: "set_title", title: "Should Not Rename Existing Deck" },
        {
          op: "update_text_box",
          slideIndex: 0,
          elementId: "el-existing-1",
          patch: { text: "Updated Sermon Title", color: "#F59E0B" },
        },
        {
          op: "add_text_box",
          slideIndex: 0,
          element: { text: "John 3:16", x: 10, y: 55, w: 80, h: 15, fontSize: 28 },
        },
        { op: "set_background", slideIndex: 0, color: "#1E293B" },
        { op: "duplicate_slide", slideIndex: 0 },
        { op: "reorder_slide", fromIndex: 1, toIndex: 0 },
      ],
    });

    expect(applied.title).toBe("Sunday Service");
    expect(applied.slides).toHaveLength(2);
    // Original slide moved to index 1
    expect(applied.slides[1]!.sourcePart).toBe("ppt/slides/slide1.xml");
    expect(applied.slides[1]!.backgroundOverride).toEqual({ kind: "solid", color: "#1E293B" });
    expect(applied.slides[1]!.elements[0]!.kind === "text" && applied.slides[1]!.elements[0]!.text).toBe(
      "Updated Sermon Title",
    );
    expect(applied.slides[1]!.elements[0]!.xmlId).toBe("42");
    expect(applied.slides[1]!.elements[0]!.dirty).toBe(true);
    expect(applied.slides[1]!.elements).toHaveLength(2);
  });

  test("handles delete_element tracking xmlId and replace_deck cleanly", () => {
    const slides = [makeSampleSlide()];
    const deletedRes = applyPresentationAiOperations({
      title: "Untitled Presentation",
      slides,
      activeSlideIdx: 0,
      deckWidth: DECK_WIDTH,
      deckHeight: DECK_HEIGHT,
      isExistingDeck: true,
      makeUid,
      operations: [{ op: "delete_element", slideIndex: 0, elementId: "el-existing-1" }],
    });
    expect(deletedRes.slides[0]!.elements).toHaveLength(0);
    expect(deletedRes.slides[0]!.deletedXmlIds).toEqual(["42"]);

    const replaced = applyPresentationAiOperations({
      title: "Untitled Presentation",
      slides,
      activeSlideIdx: 0,
      deckWidth: DECK_WIDTH,
      deckHeight: DECK_HEIGHT,
      isExistingDeck: false,
      makeUid,
      operations: [
        {
          op: "replace_deck",
          title: "Good Friday Service",
          slides: [
            {
              background: "#0F172A",
              elements: [{ text: "Welcome", x: 10, y: 30, w: 80, h: 20, fontSize: 48, bold: true }],
            },
            {
              background: "#172554",
              elements: [{ text: "Closing Prayer", x: 10, y: 35, w: 80, h: 20, fontSize: 40 }],
            },
          ],
        },
        { op: "delete_slide", slideIndex: 1 },
      ],
    });

    expect(replaced.title).toBe("Good Friday Service");
    expect(replaced.slides).toHaveLength(1);
  });
});

describe("generatePresentationOperations with local mock Gemini & OpenRouter APIs", () => {
  let geminiServer: http.Server;
  let openrouterServer: http.Server;
  let geminiHeaders: http.IncomingHttpHeaders = {};
  let geminiUrl = "";
  let geminiPlan: Array<{ status: number; body: unknown }> = [];
  let openrouterHeaders: http.IncomingHttpHeaders = {};
  let openrouterBody = "";
  let openrouterPlan: Array<{ status: number; body: unknown }> = [];

  beforeAll(async () => {
    geminiServer = http.createServer((req, res) => {
      geminiHeaders = req.headers;
      geminiUrl = req.url ?? "";
      const next = geminiPlan.shift() ?? { status: 200, body: {} };
      res.writeHead(next.status, { "content-type": "application/json" });
      res.end(JSON.stringify(next.body));
    });
    openrouterServer = http.createServer((req, res) => {
      openrouterHeaders = req.headers;
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        openrouterBody = Buffer.concat(chunks).toString("utf8");
        const next = openrouterPlan.shift() ?? { status: 200, body: {} };
        res.writeHead(next.status, { "content-type": "application/json" });
        res.end(JSON.stringify(next.body));
      });
    });

    await new Promise<void>((resolve) => {
      geminiServer.listen(0, "127.0.0.1", () => {
        const addr = geminiServer.address() as { port: number };
        process.env["WORSHIP_LLM_API_URL"] = `http://127.0.0.1:${addr.port}/v1beta`;
        resolve();
      });
    });
    await new Promise<void>((resolve) => {
      openrouterServer.listen(0, "127.0.0.1", () => {
        const addr = openrouterServer.address() as { port: number };
        process.env["WORSHIP_OPENROUTER_API_URL"] = `http://127.0.0.1:${addr.port}/api/v1`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    delete process.env["WORSHIP_LLM_API_URL"];
    delete process.env["WORSHIP_OPENROUTER_API_URL"];
    await new Promise<void>((resolve) => geminiServer.close(() => resolve()));
    await new Promise<void>((resolve) => openrouterServer.close(() => resolve()));
  });

  beforeEach(() => {
    mockSettings = {
      "llm.provider": "gemini",
      "llm.apiKey": "mock-gemini-key-for-unit-tests",
      "llm.openrouterApiKey": null,
      "llm.model": DEFAULT_LLM_MODEL,
    };
    geminiPlan = [];
    openrouterPlan = [];
    geminiHeaders = {};
    geminiUrl = "";
    openrouterHeaders = {};
    openrouterBody = "";
  });

  test("sends x-goog-api-key header, retries once on 503 when alone, and parses slide ops", async () => {
    geminiPlan = [
      { status: 503, body: { error: { code: 503, message: "Temporary high demand" } } },
      {
        status: 200,
        body: {
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      refused: false,
                      message: "Created a welcome deck.",
                      operations: [
                        {
                          op: "replace_deck",
                          title: "Sunday Welcome",
                          slides: [
                            {
                              background: "#0F172A",
                              elements: [{ text: "Welcome Home", x: 10, y: 30, w: 80, h: 20 }],
                            },
                          ],
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        },
      },
    ];

    const res = await generatePresentationOperations({
      prompt: "Create a Sunday welcome slide",
      title: "Untitled Presentation",
      isNewDeck: true,
      activeSlideIndex: 0,
      slides: [],
    });

    expect(geminiHeaders["x-goog-api-key"]).toBe("mock-gemini-key-for-unit-tests");
    expect(geminiUrl).not.toContain("key=");
    expect(geminiUrl).toContain("models/gemini-4-hydrogen:generateContent");
    expect(res.refused).toBe(false);
    expect(res.usedFallback).toBe(false);
    expect(res.provider).toBe("gemini");
    expect(res.operations).toHaveLength(1);
  });

  test("surfaces friendly error on 429 quota/rate limit when no fallback is configured", async () => {
    geminiPlan = [{ status: 429, body: { error: { code: 429, message: "Quota exceeded" } } }];
    await expect(
      generatePresentationOperations({
        prompt: "Add a welcome slide",
        title: "Untitled",
        isNewDeck: true,
        activeSlideIndex: 0,
        slides: [],
      }),
    ).rejects.toThrow(/Gemini 4 Hydrogen.*5 RPM.*20 RPD/i);
  });

  test("seamlessly falls back from Gemini to OpenRouter (openrouter/free) on rate limit", async () => {
    mockSettings["llm.provider"] = "gemini";
    mockSettings["llm.apiKey"] = "mock-gemini-key";
    mockSettings["llm.openrouterApiKey"] = "mock-openrouter-key";

    geminiPlan = [{ status: 429, body: { error: { code: 429, message: "Rate limit" } } }];
    openrouterPlan = [
      {
        status: 200,
        body: {
          choices: [
            {
              message: {
                content:
                  '<think>planning slides</think>\n{"refused":false,"message":"Built slides via OpenRouter.","operations":[{"op":"add_slide","background":"#172554","elements":[{"text":"Backup Worked","x":10,"y":30,"w":80,"h":20}]}]}',
              },
            },
          ],
        },
      },
    ];

    const res = await generatePresentationOperations({
      prompt: "Add a slide for offering",
      title: "Sunday Service",
      isNewDeck: false,
      activeSlideIndex: 0,
      slides: [],
    });

    expect(res.provider).toBe("openrouter");
    expect(res.modelId).toBe(OPENROUTER_MODEL_ID);
    expect(res.usedFallback).toBe(true);
    expect(res.fallbackFrom).toBe("Gemini 4 Hydrogen");
    expect(res.operations).toHaveLength(1);
    expect(openrouterHeaders["authorization"]).toBe("Bearer mock-openrouter-key");
    expect((JSON.parse(openrouterBody) as { model?: string }).model).toBe(OPENROUTER_MODEL_ID);
    expect(
      extractTextFromOpenRouterPayload({
        choices: [{ message: { content: [{ type: "text", text: "Hello" }] } }],
      }),
    ).toBe("Hello");
  });

  test("runs OpenRouter as primary when chosen and seamlessly falls back to Gemini on 429", async () => {
    mockSettings["llm.provider"] = "openrouter";
    mockSettings["llm.apiKey"] = "mock-gemini-key";
    mockSettings["llm.openrouterApiKey"] = "mock-openrouter-key";

    openrouterPlan = [{ status: 429, body: { error: { code: 429, message: "Too many free requests" } } }];
    geminiPlan = [
      {
        status: 200,
        body: {
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      refused: false,
                      message: "Built slides via Gemini backup.",
                      operations: [{ op: "set_background", slideIndex: 0, color: "#1E293B" }],
                    }),
                  },
                ],
              },
            },
          ],
        },
      },
    ];

    const res = await generatePresentationOperations({
      prompt: "Make slide 1 dark slate",
      title: "Sunday Service",
      isNewDeck: false,
      activeSlideIndex: 0,
      slides: [],
    });

    expect(res.provider).toBe("gemini");
    expect(res.usedFallback).toBe(true);
    expect(res.fallbackFrom).toBe("OpenRouter Free");
    expect(res.operations).toHaveLength(1);
  });
});

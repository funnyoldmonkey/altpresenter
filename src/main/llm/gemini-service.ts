import { shell } from "electron";
import { IpcError } from "@shared/ipc/result";
import {
  DEFAULT_LLM_MODEL,
  DEFAULT_LLM_PROVIDER,
  getLlmModelMeta,
  LLM_MODEL_IDS,
  LLM_PROVIDER_IDS,
  normalizeLlmApiKey,
  OPENROUTER_DISPLAY_NAME,
  OPENROUTER_MODEL_ID,
  type AiSlideCreationSpec,
  type AiTextBoxSpec,
  type LlmModelId,
  type LlmProviderId,
  type LlmTestKeyResponse,
  type PresentationAiOperation,
  type PresentationAiRequest,
  type PresentationAiResponse,
} from "@shared/types/llm";
import { normalizeHexColor } from "@shared/llm-presentation-ops";
import { getSettingsRepo } from "../services/repos";

export const AI_STUDIO_KEY_PAGE = "https://aistudio.google.com/apikey";
export const OPENROUTER_KEY_PAGE = "https://openrouter.ai/keys";

const DEFAULT_GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";
const DEFAULT_OPENROUTER_BASE = "https://openrouter.ai/api/v1";
const REQUEST_TIMEOUT_MS = 65_000;
const TEST_TIMEOUT_MS = 20_000;
const RPM_WINDOW_MS = 60_000;

const ALLOWED_FONTS = new Set([
  "Arial",
  "Calibri",
  "Segoe UI",
  "Montserrat",
  "Open Sans",
  "Georgia",
  "Times New Roman",
  "Verdana",
  "Courier New",
]);

const recentCallsByModel = new Map<LlmModelId, number[]>();

export function llmApiBaseUrl(): string {
  return (process.env["WORSHIP_LLM_API_URL"] ?? DEFAULT_GEMINI_BASE).replace(/\/+$/, "");
}

export function openrouterApiBaseUrl(): string {
  return (process.env["WORSHIP_OPENROUTER_API_URL"] ?? DEFAULT_OPENROUTER_BASE).replace(/\/+$/, "");
}

/** Strict, low-bloat instruction defining every presentation tool and the presentation-only guardrail. */
export const PRESENTATION_SYSTEM_INSTRUCTION = `You are the AI Slide Builder inside AltPresenter, a church presentation app.

STRICT SCOPE RULE:
- ONLY perform requests about creating, editing, designing, rewriting, translating, formatting, reordering, or styling presentation slides/decks.
- If the user asks anything NOT about building or editing presentation slides (e.g., general trivia, weather, cooking, programming, personal chat, unrelated Q&A), you MUST refuse:
  {"refused":true,"message":"I can only help create or edit presentation slides.","operations":[]}

OUTPUT FORMAT (strict JSON only, no markdown fences, no extra prose):
{"refused":boolean,"message":string,"operations":Operation[]}

COORDINATES & DESIGN RULES (16:9 widescreen):
- Canvas positions x, y, w, h are PERCENTAGES from 0 to 100.
- Safe margins: keep boxes inside x: 6..94, y: 8..92, w >= 10, h >= 8. Never overlap boxes on the same slide.
- Example Title + Body slide: Title (x:8, y:10, w:84, h:16, fontSize:40, bold:true), Body (x:8, y:30, w:84, h:58, fontSize:24, valign:"t").
- Example Hero Title slide: Title (x:10, y:28, w:80, h:24, fontSize:48, bold:true, align:"ctr"), Subtitle (x:14, y:56, w:72, h:14, fontSize:24, align:"ctr").
- Colors: "#RRGGBB" hex with strong contrast (e.g. "#FFFFFF" or "#F8FAFC" text on "#0F172A" / "#172554" / "#1E293B" / "#0B132B" backgrounds).
- Fonts: Arial, Calibri, Segoe UI, Montserrat, Open Sans, Georgia, Times New Roman, Verdana, Courier New.
- align: "l" | "ctr" | "r". valign: "t" | "ctr" | "b".

TEXT BOX OBJECT:
{"text":string,"x":number,"y":number,"w":number,"h":number,"fontFamily":string,"fontSize":number,"bold":boolean,"italic":boolean,"underline":boolean,"color":"#RRGGBB","align":"l"|"ctr"|"r","valign":"t"|"ctr"|"b","fillColor":"#RRGGBB"|null}

AVAILABLE OPERATIONS:
1. Build or replace the entire deck (best when starting from a blank/new deck):
   {"op":"replace_deck","title":string,"slides":[{"background":"#0F172A","elements":[TextBox,...]}]}
2. Rename deck (new decks only):
   {"op":"set_title","title":string}
3. Add a slide (insertAt is 0-based optional):
   {"op":"add_slide","insertAt":number,"background":"#0F172A","elements":[TextBox,...]}
4. Duplicate an existing slide:
   {"op":"duplicate_slide","slideIndex":number,"insertAt":number}
5. Delete a slide (0-based slideIndex):
   {"op":"delete_slide","slideIndex":number}
6. Reorder a slide:
   {"op":"reorder_slide","fromIndex":number,"toIndex":number}
7. Set slide solid background:
   {"op":"set_background","slideIndex":number,"color":"#RRGGBB"}
8. Add a text box to an existing slide:
   {"op":"add_text_box","slideIndex":number,"element":TextBox}
9. Edit an existing text box by exact elementId from the deck state (only include changed fields in patch):
   {"op":"update_text_box","slideIndex":number,"elementId":string,"patch":{...TextBox fields...}}
10. Delete an element by exact elementId:
   {"op":"delete_element","slideIndex":number,"elementId":string}

RULES FOR EXISTING DECKS:
- Preserve existing slides/graphics unless asked to replace everything: use targeted ops (update_text_box, add_text_box, set_background, add_slide, etc.) with exact slideIndex and elementId from the current deck JSON.`;

function enforceRpmLimit(modelId: LlmModelId): void {
  if (process.env["WORSHIP_LLM_API_URL"]) return;
  const meta = getLlmModelMeta(modelId);
  const now = Date.now();
  const prev = (recentCallsByModel.get(modelId) ?? []).filter((ts) => now - ts < RPM_WINDOW_MS);
  if (prev.length >= meta.rpm) {
    const oldest = prev[0]!;
    const waitSeconds = Math.max(1, Math.ceil((RPM_WINDOW_MS - (now - oldest)) / 1000));
    throw new IpcError({
      code: "RATE_LIMITED",
      message: `${meta.displayName} allows up to ${meta.rpm} requests per minute. Please wait ${waitSeconds}s or switch models in Settings › LLM API.`,
    });
  }
  prev.push(now);
  recentCallsByModel.set(modelId, prev);
}

function resolveModelId(raw?: string | null): LlmModelId {
  if (raw && (LLM_MODEL_IDS as readonly string[]).includes(raw)) {
    return raw as LlmModelId;
  }
  return DEFAULT_LLM_MODEL;
}

function resolveProviderId(raw?: string | null): LlmProviderId {
  if (raw && (LLM_PROVIDER_IDS as readonly string[]).includes(raw)) {
    return raw as LlmProviderId;
  }
  return DEFAULT_LLM_PROVIDER;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function asFiniteNumber(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

function sanitizeTextBoxSpec(raw: unknown, requireTextAndBounds: boolean): AiTextBoxSpec | null {
  const obj = asRecord(raw);
  if (!obj) return null;

  const text = typeof obj["text"] === "string" ? obj["text"] : requireTextAndBounds ? "" : undefined;
  const x = asFiniteNumber(obj["x"]);
  const y = asFiniteNumber(obj["y"]);
  const w = asFiniteNumber(obj["w"]);
  const h = asFiniteNumber(obj["h"]);

  if (requireTextAndBounds && (x === undefined || y === undefined || w === undefined || h === undefined)) {
    return null;
  }

  const out: AiTextBoxSpec = {
    text: text ?? "",
    x: x !== undefined ? Math.max(0, Math.min(94, x)) : 8,
    y: y !== undefined ? Math.max(0, Math.min(94, y)) : 12,
    w: w !== undefined ? Math.max(6, Math.min(100, w)) : 84,
    h: h !== undefined ? Math.max(6, Math.min(100, h)) : 20,
  };

  if (typeof obj["fontFamily"] === "string" && ALLOWED_FONTS.has(obj["fontFamily"].trim())) {
    out.fontFamily = obj["fontFamily"].trim();
  }
  const fontSize = asFiniteNumber(obj["fontSize"]);
  if (fontSize !== undefined) {
    out.fontSize = Math.max(8, Math.min(144, Math.round(fontSize)));
  }
  if (typeof obj["bold"] === "boolean") out.bold = obj["bold"];
  if (typeof obj["italic"] === "boolean") out.italic = obj["italic"];
  if (typeof obj["underline"] === "boolean") out.underline = obj["underline"];
  if (typeof obj["color"] === "string") out.color = normalizeHexColor(obj["color"], "#FFFFFF");
  if (obj["align"] === "l" || obj["align"] === "ctr" || obj["align"] === "r") out.align = obj["align"];
  if (obj["valign"] === "t" || obj["valign"] === "ctr" || obj["valign"] === "b") out.valign = obj["valign"];
  if (obj["fillColor"] === null) out.fillColor = null;
  else if (typeof obj["fillColor"] === "string") out.fillColor = normalizeHexColor(obj["fillColor"], "#1E293B");

  return out;
}

function sanitizeTextPatch(raw: unknown): Partial<AiTextBoxSpec> | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  const patch: Partial<AiTextBoxSpec> = {};

  if (typeof obj["text"] === "string") patch.text = obj["text"];
  const x = asFiniteNumber(obj["x"]);
  const y = asFiniteNumber(obj["y"]);
  const w = asFiniteNumber(obj["w"]);
  const h = asFiniteNumber(obj["h"]);
  if (x !== undefined) patch.x = Math.max(0, Math.min(94, x));
  if (y !== undefined) patch.y = Math.max(0, Math.min(94, y));
  if (w !== undefined) patch.w = Math.max(6, Math.min(100, w));
  if (h !== undefined) patch.h = Math.max(6, Math.min(100, h));

  if (typeof obj["fontFamily"] === "string" && ALLOWED_FONTS.has(obj["fontFamily"].trim())) {
    patch.fontFamily = obj["fontFamily"].trim();
  }
  const fontSize = asFiniteNumber(obj["fontSize"]);
  if (fontSize !== undefined) {
    patch.fontSize = Math.max(8, Math.min(144, Math.round(fontSize)));
  }
  if (typeof obj["bold"] === "boolean") patch.bold = obj["bold"];
  if (typeof obj["italic"] === "boolean") patch.italic = obj["italic"];
  if (typeof obj["underline"] === "boolean") patch.underline = obj["underline"];
  if (typeof obj["color"] === "string") patch.color = normalizeHexColor(obj["color"], "#FFFFFF");
  if (obj["align"] === "l" || obj["align"] === "ctr" || obj["align"] === "r") patch.align = obj["align"];
  if (obj["valign"] === "t" || obj["valign"] === "ctr" || obj["valign"] === "b") patch.valign = obj["valign"];
  if (obj["fillColor"] === null) patch.fillColor = null;
  else if (typeof obj["fillColor"] === "string") patch.fillColor = normalizeHexColor(obj["fillColor"], "#1E293B");

  return Object.keys(patch).length > 0 ? patch : null;
}

function sanitizeSlideSpec(raw: unknown): AiSlideCreationSpec | null {
  const obj = asRecord(raw);
  if (!obj) return null;
  const rawEls = Array.isArray(obj["elements"]) ? obj["elements"] : [];
  const elements: AiTextBoxSpec[] = [];
  for (const el of rawEls) {
    const clean = sanitizeTextBoxSpec(el, false);
    if (clean) elements.push(clean);
  }
  return {
    background: normalizeHexColor(typeof obj["background"] === "string" ? obj["background"] : undefined, "#0F172A"),
    elements,
  };
}

function sanitizeOperation(raw: unknown): PresentationAiOperation | null {
  const obj = asRecord(raw);
  if (!obj || typeof obj["op"] !== "string") return null;

  switch (obj["op"]) {
    case "set_title": {
      if (typeof obj["title"] !== "string" || !obj["title"].trim()) return null;
      return { op: "set_title", title: obj["title"].trim().slice(0, 120) };
    }
    case "replace_deck": {
      if (!Array.isArray(obj["slides"]) || obj["slides"].length === 0) return null;
      const slides = obj["slides"].map(sanitizeSlideSpec).filter((s): s is AiSlideCreationSpec => s !== null);
      if (slides.length === 0) return null;
      const title = typeof obj["title"] === "string" && obj["title"].trim() ? obj["title"].trim().slice(0, 120) : undefined;
      return title !== undefined ? { op: "replace_deck", title, slides } : { op: "replace_deck", slides };
    }
    case "add_slide": {
      const slide = sanitizeSlideSpec(obj);
      if (!slide) return null;
      const insertAt = asFiniteNumber(obj["insertAt"]);
      return insertAt !== undefined && Number.isInteger(insertAt)
        ? { op: "add_slide", insertAt, background: slide.background, elements: slide.elements }
        : { op: "add_slide", background: slide.background, elements: slide.elements };
    }
    case "duplicate_slide": {
      const slideIndex = asFiniteNumber(obj["slideIndex"]);
      if (slideIndex === undefined || !Number.isInteger(slideIndex) || slideIndex < 0) return null;
      const insertAt = asFiniteNumber(obj["insertAt"]);
      return insertAt !== undefined && Number.isInteger(insertAt)
        ? { op: "duplicate_slide", slideIndex, insertAt }
        : { op: "duplicate_slide", slideIndex };
    }
    case "delete_slide": {
      const slideIndex = asFiniteNumber(obj["slideIndex"]);
      if (slideIndex === undefined || !Number.isInteger(slideIndex) || slideIndex < 0) return null;
      return { op: "delete_slide", slideIndex };
    }
    case "reorder_slide": {
      const fromIndex = asFiniteNumber(obj["fromIndex"]);
      const toIndex = asFiniteNumber(obj["toIndex"]);
      if (
        fromIndex === undefined ||
        toIndex === undefined ||
        !Number.isInteger(fromIndex) ||
        !Number.isInteger(toIndex) ||
        fromIndex < 0 ||
        toIndex < 0
      ) {
        return null;
      }
      return { op: "reorder_slide", fromIndex, toIndex };
    }
    case "set_background": {
      const slideIndex = asFiniteNumber(obj["slideIndex"]);
      if (slideIndex === undefined || !Number.isInteger(slideIndex) || slideIndex < 0) return null;
      const color = normalizeHexColor(typeof obj["color"] === "string" ? obj["color"] : undefined, "#0F172A");
      return { op: "set_background", slideIndex, color };
    }
    case "add_text_box": {
      const slideIndex = asFiniteNumber(obj["slideIndex"]);
      if (slideIndex === undefined || !Number.isInteger(slideIndex) || slideIndex < 0) return null;
      const element = sanitizeTextBoxSpec(obj["element"], true);
      if (!element) return null;
      return { op: "add_text_box", slideIndex, element };
    }
    case "update_text_box": {
      const slideIndex = asFiniteNumber(obj["slideIndex"]);
      const elementId = typeof obj["elementId"] === "string" ? obj["elementId"].trim() : "";
      if (slideIndex === undefined || !Number.isInteger(slideIndex) || slideIndex < 0 || !elementId) return null;
      const patch = sanitizeTextPatch(obj["patch"]);
      if (!patch) return null;
      return { op: "update_text_box", slideIndex, elementId, patch };
    }
    case "delete_element": {
      const slideIndex = asFiniteNumber(obj["slideIndex"]);
      const elementId = typeof obj["elementId"] === "string" ? obj["elementId"].trim() : "";
      if (slideIndex === undefined || !Number.isInteger(slideIndex) || slideIndex < 0 || !elementId) return null;
      return { op: "delete_element", slideIndex, elementId };
    }
    default:
      return null;
  }
}

export function extractTextFromGeminiPayload(payload: unknown): string {
  const root = asRecord(payload);
  const candidates = root && Array.isArray(root["candidates"]) ? root["candidates"] : [];
  const first = asRecord(candidates[0]);
  const content = first ? asRecord(first["content"]) : null;
  const parts = content && Array.isArray(content["parts"]) ? content["parts"] : [];

  const textParts: string[] = [];
  for (const part of parts) {
    const p = asRecord(part);
    if (!p || p["thought"] === true) continue;
    if (typeof p["text"] === "string") textParts.push(p["text"]);
  }
  return textParts.join("").trim();
}

export function extractTextFromOpenRouterPayload(payload: unknown): string {
  const root = asRecord(payload);
  const choices = root && Array.isArray(root["choices"]) ? root["choices"] : [];
  const first = asRecord(choices[0]);
  const message = first ? asRecord(first["message"]) : null;
  if (!message) return "";
  const content = message["content"];
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((item) => {
        const rec = asRecord(item);
        return rec && typeof rec["text"] === "string" ? rec["text"] : "";
      })
      .join("")
      .trim();
  }
  return "";
}

export function parseAndValidateAiResponse(
  rawText: string,
  modelId: string,
  provider: LlmProviderId = "gemini",
  modelDisplayName?: string,
): PresentationAiResponse {
  let cleaned = rawText
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  }
  if (!cleaned.startsWith("{")) {
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      cleaned = cleaned.slice(firstBrace, lastBrace + 1);
    }
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new IpcError({
      code: "LLM_INVALID_RESPONSE",
      message: "The AI returned an unreadable response. Please try phrasing your prompt again.",
    });
  }

  const obj = asRecord(parsed);
  if (!obj) {
    throw new IpcError({
      code: "LLM_INVALID_RESPONSE",
      message: "The AI returned an unexpected response format.",
    });
  }

  const displayName =
    modelDisplayName ??
    (provider === "openrouter" ? OPENROUTER_DISPLAY_NAME : getLlmModelMeta(modelId).displayName);

  const refused = Boolean(obj["refused"]);
  const message =
    typeof obj["message"] === "string" && obj["message"].trim()
      ? obj["message"].trim()
      : refused
        ? "I can only help create or edit presentation slides."
        : "Updated your presentation.";

  if (refused) {
    return {
      refused: true,
      message,
      operations: [],
      provider,
      modelId,
      modelDisplayName: displayName,
      usedFallback: false,
    };
  }

  const rawOps = Array.isArray(obj["operations"]) ? obj["operations"] : [];
  const operations = rawOps
    .map(sanitizeOperation)
    .filter((op): op is PresentationAiOperation => op !== null);

  return {
    refused: false,
    message,
    operations,
    provider,
    modelId,
    modelDisplayName: displayName,
    usedFallback: false,
  };
}

function parseErrorMessageFromBody(bodyText: string): string {
  try {
    const parsed = asRecord(JSON.parse(bodyText));
    const err = parsed ? asRecord(parsed["error"]) : null;
    if (err && typeof err["message"] === "string") return err["message"];
  } catch {
    // Ignore non-JSON error body
  }
  return "";
}

function buildFriendlyGeminiHttpError(status: number, bodyText: string, modelId: LlmModelId): IpcError {
  const meta = getLlmModelMeta(modelId);
  const apiMessage = parseErrorMessageFromBody(bodyText);

  if (status === 400 && /API key not valid/i.test(apiMessage)) {
    return new IpcError({
      code: "LLM_AUTH_ERROR",
      message: "Your Google AI Studio API key is invalid. Check it in Settings › LLM API.",
    });
  }
  if (status === 401 || status === 403) {
    return new IpcError({
      code: "LLM_AUTH_ERROR",
      message: apiMessage || "API key rejected by Google AI Studio. Check your key in Settings › LLM API.",
    });
  }
  if (status === 429) {
    return new IpcError({
      code: "RATE_LIMITED",
      message: `${meta.displayName} rate or daily quota limit reached (${meta.rpm} RPM / ${meta.rpd} RPD).`,
    });
  }
  if (status === 503) {
    return new IpcError({
      code: "LLM_UNAVAILABLE",
      message: `${meta.displayName} is temporarily busy on Google AI Studio.`,
    });
  }
  return new IpcError({
    code: "LLM_ERROR",
    message: apiMessage || `Google AI Studio returned HTTP ${status}.`,
  });
}

function buildFriendlyOpenRouterHttpError(status: number, bodyText: string): IpcError {
  const apiMessage = parseErrorMessageFromBody(bodyText);
  if (status === 401 || status === 403) {
    return new IpcError({
      code: "LLM_AUTH_ERROR",
      message: apiMessage || "Your OpenRouter API key is invalid or rejected. Check it in Settings › LLM API.",
    });
  }
  if (status === 402) {
    return new IpcError({
      code: "LLM_AUTH_ERROR",
      message: apiMessage || "OpenRouter account or key limit reached.",
    });
  }
  if (status === 429) {
    return new IpcError({
      code: "RATE_LIMITED",
      message: "OpenRouter Free rate limit reached.",
    });
  }
  if (status === 502 || status === 503) {
    return new IpcError({
      code: "LLM_UNAVAILABLE",
      message: "OpenRouter Free upstream provider is temporarily busy.",
    });
  }
  return new IpcError({
    code: "LLM_ERROR",
    message: apiMessage || `OpenRouter returned HTTP ${status}.`,
  });
}

async function postGeminiGenerateContent(params: {
  apiKey: string;
  modelId: LlmModelId;
  body: Record<string, unknown>;
  timeoutMs: number;
  allowRetryOn503: boolean;
}): Promise<unknown> {
  const url = `${llmApiBaseUrl()}/models/${encodeURIComponent(params.modelId)}:generateContent`;
  const maxAttempts = params.allowRetryOn503 ? 2 : 1;
  const retryDelayMs = process.env["WORSHIP_LLM_API_URL"] ? 30 : 2_000;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": params.apiKey,
        },
        body: JSON.stringify(params.body),
        signal: AbortSignal.timeout(params.timeoutMs),
      });
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new IpcError({
          code: "LLM_TIMEOUT",
          message: `${getLlmModelMeta(params.modelId).displayName} timed out.`,
        });
      }
      throw new IpcError({
        code: "LLM_NETWORK",
        message: "Could not reach Google AI Studio. Check your internet connection.",
      });
    }

    if (response.ok) {
      return await response.json();
    }

    const bodyText = await response.text().catch(() => "");
    if (response.status === 503 && attempt < maxAttempts) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      continue;
    }
    throw buildFriendlyGeminiHttpError(response.status, bodyText, params.modelId);
  }

  throw new IpcError({
    code: "LLM_UNAVAILABLE",
    message: "Google AI Studio did not answer. Please try again.",
  });
}

async function postOpenRouterChatCompletions(params: {
  apiKey: string;
  body: Record<string, unknown>;
  timeoutMs: number;
  allowRetryOn503: boolean;
}): Promise<unknown> {
  const url = `${openrouterApiBaseUrl()}/chat/completions`;
  const maxAttempts = params.allowRetryOn503 ? 2 : 1;
  const retryDelayMs = process.env["WORSHIP_OPENROUTER_API_URL"] ? 30 : 1_500;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${params.apiKey}`,
          "http-referer": "https://funnyoldmonkey.github.io/altpresenter/",
          "x-title": "AltPresenter",
        },
        body: JSON.stringify(params.body),
        signal: AbortSignal.timeout(params.timeoutMs),
      });
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new IpcError({
          code: "LLM_TIMEOUT",
          message: "OpenRouter Free timed out.",
        });
      }
      throw new IpcError({
        code: "LLM_NETWORK",
        message: "Could not reach OpenRouter. Check your internet connection.",
      });
    }

    if (response.ok) {
      return await response.json();
    }

    const bodyText = await response.text().catch(() => "");
    if ((response.status === 502 || response.status === 503) && attempt < maxAttempts) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      continue;
    }
    throw buildFriendlyOpenRouterHttpError(response.status, bodyText);
  }

  throw new IpcError({
    code: "LLM_UNAVAILABLE",
    message: "OpenRouter did not answer. Please try again.",
  });
}

async function runGeminiPresentation(params: {
  apiKey: string;
  modelId: LlmModelId;
  userMessage: string;
  allowRetryOn503: boolean;
}): Promise<PresentationAiResponse> {
  enforceRpmLimit(params.modelId);
  const payload = await postGeminiGenerateContent({
    apiKey: params.apiKey,
    modelId: params.modelId,
    timeoutMs: REQUEST_TIMEOUT_MS,
    allowRetryOn503: params.allowRetryOn503,
    body: {
      systemInstruction: {
        parts: [{ text: PRESENTATION_SYSTEM_INSTRUCTION }],
      },
      contents: [
        {
          role: "user",
          parts: [{ text: params.userMessage }],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.35,
      },
    },
  });

  const rawText = extractTextFromGeminiPayload(payload);
  if (!rawText) {
    throw new IpcError({
      code: "LLM_INVALID_RESPONSE",
      message: `${getLlmModelMeta(params.modelId).displayName} returned an empty response.`,
    });
  }

  return parseAndValidateAiResponse(
    rawText,
    params.modelId,
    "gemini",
    getLlmModelMeta(params.modelId).displayName,
  );
}

async function runOpenRouterPresentation(params: {
  apiKey: string;
  userMessage: string;
  allowRetryOn503: boolean;
}): Promise<PresentationAiResponse> {
  const payload = await postOpenRouterChatCompletions({
    apiKey: params.apiKey,
    timeoutMs: REQUEST_TIMEOUT_MS,
    allowRetryOn503: params.allowRetryOn503,
    body: {
      model: OPENROUTER_MODEL_ID,
      messages: [
        { role: "system", content: PRESENTATION_SYSTEM_INSTRUCTION },
        { role: "user", content: params.userMessage },
      ],
      temperature: 0.35,
    },
  });

  const rawText = extractTextFromOpenRouterPayload(payload);
  if (!rawText) {
    throw new IpcError({
      code: "LLM_INVALID_RESPONSE",
      message: `${OPENROUTER_DISPLAY_NAME} returned an empty response.`,
    });
  }

  return parseAndValidateAiResponse(
    rawText,
    OPENROUTER_MODEL_ID,
    "openrouter",
    OPENROUTER_DISPLAY_NAME,
  );
}

export async function generatePresentationOperations(
  req: PresentationAiRequest,
): Promise<PresentationAiResponse> {
  const settings = getSettingsRepo();
  const preferredProvider = resolveProviderId(settings.get("llm.provider"));
  const geminiKey = normalizeLlmApiKey(settings.get("llm.apiKey") ?? "");
  const openrouterKey = normalizeLlmApiKey(settings.get("llm.openrouterApiKey") ?? "");
  const geminiModelId = resolveModelId(settings.get("llm.model"));
  const geminiDisplayName = getLlmModelMeta(geminiModelId).displayName;

  if (!geminiKey && !openrouterKey) {
    throw new IpcError({
      code: "LLM_NO_KEY",
      message: "No LLM API key is saved. Add a Google AI Studio or OpenRouter API key in Settings › LLM API.",
    });
  }

  const prompt = req.prompt.trim();
  if (!prompt) {
    throw new IpcError({
      code: "INVALID_ARGUMENT",
      message: "Enter a prompt describing the slides to create or edit.",
    });
  }

  const deckContext = {
    title: req.title,
    isNewDeck: req.isNewDeck,
    activeSlideIndex: req.activeSlideIndex,
    slideCount: req.slides.length,
    slides: req.slides,
  };

  const userMessage = `CURRENT DECK STATE:\n${JSON.stringify(deckContext)}\n\nUSER REQUEST:\n${prompt}`;

  type ProviderAttempt = {
    provider: LlmProviderId;
    displayName: string;
    run: (allowRetryOn503: boolean) => Promise<PresentationAiResponse>;
  };

  const candidates: Record<LlmProviderId, ProviderAttempt | null> = {
    gemini: geminiKey
      ? {
          provider: "gemini",
          displayName: geminiDisplayName,
          run: (allowRetryOn503) =>
            runGeminiPresentation({
              apiKey: geminiKey,
              modelId: geminiModelId,
              userMessage,
              allowRetryOn503,
            }),
        }
      : null,
    openrouter: openrouterKey
      ? {
          provider: "openrouter",
          displayName: OPENROUTER_DISPLAY_NAME,
          run: (allowRetryOn503) =>
            runOpenRouterPresentation({
              apiKey: openrouterKey,
              userMessage,
              allowRetryOn503,
            }),
        }
      : null,
  };

  const secondaryProvider: LlmProviderId = preferredProvider === "gemini" ? "openrouter" : "gemini";
  const ordered = [candidates[preferredProvider], candidates[secondaryProvider]].filter(
    (entry): entry is ProviderAttempt => entry !== null,
  );

  const primary = ordered[0]!;
  const fallback = ordered[1] ?? null;

  try {
    // When a fallback provider is configured, fail over immediately on 503 instead of stalling.
    return await primary.run(fallback === null);
  } catch (primaryError) {
    if (!fallback) throw primaryError;

    const primaryMsg =
      primaryError instanceof Error ? primaryError.message : "Primary provider failed.";
    console.warn(`[llm] ${primary.displayName} failed (${primaryMsg}); switching to ${fallback.displayName}`);

    try {
      const res = await fallback.run(true);
      return {
        ...res,
        usedFallback: true,
        fallbackFrom: primary.displayName,
      };
    } catch (fallbackError) {
      const fallbackMsg =
        fallbackError instanceof Error ? fallbackError.message : "Fallback provider failed.";
      throw new IpcError({
        code: "LLM_ALL_FAILED",
        message: `${primary.displayName} failed (${primaryMsg}), and fallback ${fallback.displayName} also failed (${fallbackMsg})`,
      });
    }
  }
}

export async function testLlmConnection(params?: {
  provider?: LlmProviderId;
  apiKey?: string | null;
  modelId?: LlmModelId;
}): Promise<LlmTestKeyResponse> {
  const settings = getSettingsRepo();
  const provider = resolveProviderId(params?.provider ?? settings.get("llm.provider"));

  if (provider === "openrouter") {
    const apiKey = normalizeLlmApiKey(params?.apiKey ?? settings.get("llm.openrouterApiKey") ?? "");
    if (!apiKey) {
      throw new IpcError({
        code: "LLM_NO_KEY",
        message: "Enter and save your OpenRouter API key first.",
      });
    }
    await postOpenRouterChatCompletions({
      apiKey,
      timeoutMs: TEST_TIMEOUT_MS,
      allowRetryOn503: false,
      body: {
        model: OPENROUTER_MODEL_ID,
        messages: [{ role: "user", content: "Reply with OK" }],
        max_tokens: 12,
        temperature: 0,
      },
    });
    return {
      ok: true,
      provider: "openrouter",
      modelId: OPENROUTER_MODEL_ID,
      message: `Connected to ${OPENROUTER_DISPLAY_NAME}.`,
    };
  }

  const apiKey = normalizeLlmApiKey(params?.apiKey ?? settings.get("llm.apiKey") ?? "");
  if (!apiKey) {
    throw new IpcError({
      code: "LLM_NO_KEY",
      message: "Enter and save your Google AI Studio API key first.",
    });
  }

  const modelId = resolveModelId(params?.modelId ?? settings.get("llm.model"));
  const meta = getLlmModelMeta(modelId);
  enforceRpmLimit(modelId);

  await postGeminiGenerateContent({
    apiKey,
    modelId,
    timeoutMs: TEST_TIMEOUT_MS,
    allowRetryOn503: false,
    body: {
      contents: [{ role: "user", parts: [{ text: "Reply with OK" }] }],
      generationConfig: { maxOutputTokens: 8, temperature: 0 },
    },
  });

  return {
    ok: true,
    provider: "gemini",
    modelId,
    message: `Connected to ${meta.displayName}.`,
  };
}

export const testGeminiConnection = testLlmConnection;

export async function openLlmKeyPage(provider: LlmProviderId = "gemini"): Promise<void> {
  await shell.openExternal(provider === "openrouter" ? OPENROUTER_KEY_PAGE : AI_STUDIO_KEY_PAGE);
}

export const openAiStudioKeyPage = () => openLlmKeyPage("gemini");

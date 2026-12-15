import { DECK_TEMPLATES } from "@shared/deck-templates";
import {
  AI_MODELS,
  getFallbackAiModel,
  type AiModelId,
  type AiPresentationOp,
  type AiPresentationRequest,
  type AiPresentationResponse,
  type AiTestResult,
} from "@shared/types/ai";

const OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";
const GENERATE_TIMEOUT_MS = 45_000;
const TEST_TIMEOUT_MS = 20_000;

export type FetchLike = typeof fetch;

function buildTemplateCatalogSummary(): string {
  return DECK_TEMPLATES.map((t) => `${t.id} (${t.category}): ${t.tagline}`).join("\n");
}

export function buildPresentationSystemPrompt(): string {
  return `You are AltPresenter Slide Builder — a church presentation designer for 16:9 widescreen slides.

STRICT SCOPE RULE:
- You ONLY help create, design, structure, edit, or organize presentations inside AltPresenter.
- If the user asks a general knowledge question, coding help, translation unrelated to building slides, trivia, chat, or anything NOT about creating/editing presentation slides, you MUST REFUSE by returning:
  {"refused":true,"message":"I can only help create or edit presentations in AltPresenter.","ops":[]}

OUTPUT FORMAT:
- Return ONLY one valid JSON object (no markdown fences, no commentary):
  {"refused":boolean,"message":"concise 1-sentence summary","ops":[...]}

COORDINATES & SIZING:
- x, y, w, h are normalized 0..100 percentages of the 16:9 canvas (safe margins x:6..94, y:6..94).
- Church readability & anti-cutoff rules:
  - Titles: 34–52pt bold, max ~8–10 words (1–2 lines). Body: 18–26pt, max 3–5 concise bullets (~45–60 words per slide).
  - NEVER cram long passages or paragraphs into one text box where lines get cut off. Split long Scripture verses or dense sermon points across multiple consecutive slides (e.g., "(1/2)", "(2/2)"), or use smaller fontSize (e.g., 16–20pt) and generous box height h.
  - Keep strong text-to-background contrast and zero overlapping text or shapes.

${DECK_TEMPLATES.length} BUILT-IN TEMPLATES (each has 3 styled slides: "intro", "body", "conclusion"):
${buildTemplateCatalogSummary()}

TOOLS ("op" actions executed sequentially; slideIndex & afterSlide are 1-based):
1. {"op":"set_title","title":string}
2. {"op":"use_template","template":id,"replaceAll"?:bool,"clearText"?:bool,"slides"?:[{"role":"intro"|"body"|"conclusion","texts":[string,...]}]}
   - Best starting tool! ReplaceAll defaults true. In "slides", pass exact slides you need in order (e.g. 1 intro + N body + 1 conclusion). Put each slide's strings in "texts" (e.g. [title, subtitle] or [eyebrow, heading, bodyBullets]); unused template placeholder text boxes are removed automatically while keeping all template shapes/bars/backgrounds.
3. {"op":"insert_template_slide","template":id,"role":"intro"|"body"|"conclusion","afterSlide"?:number,"texts"?:[string,...],"clearText"?:bool}
   - Inserts one styled template slide at afterSlide (or end) without wiping existing slides.
4. {"op":"add_slide","afterSlide"?:number,"bg"?:{"kind":"solid","color":"#HEX"}|{"kind":"gradient","color1":"#HEX","color2":"#HEX","angle":number}}
5. {"op":"duplicate_slide","slideIndex":number,"afterSlide"?:number}
   - Clones an existing slide's exact background, shapes, and text elements cleanly. Ideal when user asks to keep/copy an existing slide's design and change its text.
6. {"op":"move_slide","fromSlide":number,"toSlide":number}
7. {"op":"delete_slide","slideIndex":number}
8. {"op":"set_background","slideIndex":number,"bg":{"kind":"solid","color":"#HEX"}|{"kind":"gradient","color1":"#HEX","color2":"#HEX","angle":number}|{"kind":"original"},"applyToAll"?:bool}
9. {"op":"add_text","slideIndex":number,"x":n,"y":n,"w":n,"h":n,"text":string,"fontFamily"?:string,"fontSize"?:n,"bold"?:bool,"italic"?:bool,"underline"?:bool,"allCaps"?:bool,"color"?:"#HEX","align"?:"l"|"ctr"|"r","valign"?:"t"|"ctr"|"b","lineSpacing"?:n,"letterSpacing"?:n,"fillColor"?:"#HEX"|null,"fillOpacity"?:0..100,"border"?:{"color":"#HEX","widthPt":n,"dash":"solid"|"dash"|"dot","opacity"?:n}|null,"cornerRadius"?:0..50,"shadow"?:bool,"rot"?:n}
10. {"op":"update_text","slideIndex":number,"elementId":string,"text"?:string,...any add_text box/style field}
    - When updating elements on a newly duplicated slide, you may reference the original elementId from that source slide.
11. {"op":"add_shape","slideIndex":number,"shapeKind":"rect"|"roundRect"|"ellipse"|"line","x":n,"y":n,"w":n,"h":n,"fillColor"?:"#HEX"|null,"fillOpacity"?:0..100,"border"?:{"color":"#HEX","widthPt":n,"dash":"solid"|"dash"|"dot","opacity"?:n}|null,"cornerRadius"?:0..50,"shadow"?:bool,"rot"?:n}
12. {"op":"update_shape","slideIndex":number,"elementId":string,"shapeKind"?:...,"fillColor"?:...,"border"?:...,...}
13. {"op":"delete_element","slideIndex":number,"elementId":string}
14. {"op":"set_layer_order","slideIndex":number,"elementId":string,"direction":"front"|"forward"|"backward"|"back"}
15. {"op":"align_element","slideIndex":number,"elementId":string,"align":"left"|"center"|"right"|"top"|"middle"|"bottom"}

WORKFLOW TIPS:
- Sermon outline (auto template): set_title + use_template choosing a fitting template, with "slides" containing intro + 1 body slide per main point/scripture (split long points across 2 body slides!) + conclusion.
- Keep current template: if ActiveTemplate is set (not "none"), call use_template with that exact template ID (or insert_template_slide); if ActiveTemplate is "none", preserve the existing deck's style via duplicate_slide + update_text on copied elementIds.
- Editing existing slides: preserve existing slides unless asked to replace; use duplicate_slide + update_text/add_shape/set_layer_order as needed.`;
}

function formatDeckContext(req: AiPresentationRequest): string {
  const lines: string[] = [
    `CURRENT DECK: Title=${JSON.stringify(req.deckTitle)}, ActiveTemplate=${req.activeTemplateId || "none"}, ActiveSlide=${req.activeSlideIndex}, TotalSlides=${req.slidesSummary.length}`,
  ];
  for (const s of req.slidesSummary.slice(0, 25)) {
    const els = s.elements
      .slice(0, 12)
      .map((el) => {
        const geo = `${el.xPct},${el.yPct} ${el.wPct}x${el.hPct}`;
        if (el.kind === "text") {
          return `id=${JSON.stringify(el.id)} text(${geo}, ${el.fontSize ?? 24}pt) ${JSON.stringify(el.text ?? "")}`;
        }
        if (el.kind === "shape") {
          return `id=${JSON.stringify(el.id)} shape:${el.shapeKind ?? "rect"}(${geo})`;
        }
        return `id=${JSON.stringify(el.id)} image(${geo})`;
      })
      .join(" | ");
    lines.push(`Slide ${s.slideIndex}: bg=${s.background} | [${els}]`);
  }
  if (req.slidesSummary.length > 25) {
    lines.push(`... (${req.slidesSummary.length - 25} more slides omitted)`);
  }
  lines.push("", "USER REQUEST:", req.prompt.trim());
  return lines.join("\n");
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1]!.trim() : trimmed;

  try {
    const parsed: unknown = JSON.parse(candidate);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Fall back to balanced brace extraction below
  }

  const first = candidate.indexOf("{");
  const last = candidate.lastIndexOf("}");
  if (first >= 0 && last > first) {
    try {
      const parsed: unknown = JSON.parse(candidate.slice(first, last + 1));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

function buildRequestBody(
  model: AiModelId,
  messages: { role: "system" | "user"; content: string }[],
  opts: {
    maxTokens: number;
    temperature: number;
    includeReasoning: boolean;
    includeResponseFormat: boolean;
    reasoningEffort: "minimal" | "low";
  },
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model,
    messages,
    temperature: opts.temperature,
    max_tokens: opts.maxTokens,
  };
  if (opts.includeResponseFormat) {
    body.response_format = { type: "json_object" };
  }
  if (opts.includeReasoning) {
    body.reasoning = { effort: opts.reasoningEffort, exclude: true };
  }
  return body;
}

class AuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthError";
  }
}

async function callOpenRouterJson(
  apiKey: string,
  model: AiModelId,
  body: Record<string, unknown>,
  timeoutMs: number,
  fetchImpl: FetchLike,
): Promise<{ content: string; resolvedModel: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(OPENROUTER_CHAT_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://altpresenter.local",
        "X-Title": "AltPresenter",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    let json: Record<string, unknown> | null = null;
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = null;
    }

    if (res.status === 401 || res.status === 403) {
      const errMsg =
        (json?.error as { message?: string } | undefined)?.message ??
        "OpenRouter rejected this API key.";
      throw new AuthError(errMsg);
    }

    if (!res.ok) {
      const errMsg =
        (json?.error as { message?: string } | undefined)?.message ??
        `OpenRouter returned HTTP ${res.status}.`;
      throw new Error(errMsg);
    }

    const choices = json?.choices as { message?: { content?: unknown } }[] | undefined;
    const rawContent = choices?.[0]?.message?.content;
    const content =
      typeof rawContent === "string"
        ? rawContent
        : Array.isArray(rawContent)
          ? rawContent
              .map((part: unknown) => {
                if (part && typeof part === "object" && "text" in part) {
                  const val = part.text;
                  return typeof val === "string" || typeof val === "number" ? String(val) : "";
                }
                return "";
              })
              .join("")
          : "";

    if (!content.trim()) {
      throw new Error(`Model ${model} returned an empty response.`);
    }

    const resolvedModel = typeof json?.model === "string" && json.model.trim() ? json.model.trim() : model;
    return { content, resolvedModel };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`Request to ${model} timed out after ${Math.round(timeoutMs / 1000)}s.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function runSingleModelCompletion(
  apiKey: string,
  model: AiModelId,
  messages: { role: "system" | "user"; content: string }[],
  opts: {
    maxTokens: number;
    temperature: number;
    reasoningEffort: "minimal" | "low";
    timeoutMs: number;
  },
  fetchImpl: FetchLike,
): Promise<{ content: string; resolvedModel: string }> {
  const isMuse = model === "meta/muse-ember-1.1:free";
  try {
    return await callOpenRouterJson(
      apiKey,
      model,
      buildRequestBody(model, messages, {
        maxTokens: opts.maxTokens,
        temperature: opts.temperature,
        includeReasoning: true,
        includeResponseFormat: isMuse,
        reasoningEffort: opts.reasoningEffort,
      }),
      opts.timeoutMs,
      fetchImpl,
    );
  } catch (err) {
    if (err instanceof AuthError) throw err;
    const msg = err instanceof Error ? err.message.toLowerCase() : "";
    // Some routed free models on openrouter/free reject explicit reasoning/response_format params.
    if (!isMuse && (msg.includes("reasoning") || msg.includes("response_format") || msg.includes("unsupported"))) {
      return await callOpenRouterJson(
        apiKey,
        model,
        buildRequestBody(model, messages, {
          maxTokens: opts.maxTokens,
          temperature: opts.temperature,
          includeReasoning: false,
          includeResponseFormat: false,
          reasoningEffort: opts.reasoningEffort,
        }),
        opts.timeoutMs,
        fetchImpl,
      );
    }
    throw err;
  }
}

export function getModelLabel(model: AiModelId): string {
  return AI_MODELS.find((m) => m.id === model)?.label ?? model;
}

export async function testOpenRouterConnection(
  apiKey: string,
  model: AiModelId,
  fetchImpl: FetchLike = fetch,
): Promise<AiTestResult> {
  const t0 = Date.now();
  try {
    const res = await runSingleModelCompletion(
      apiKey,
      model,
      [
        {
          role: "system",
          content: "Reply with a short JSON object {\"ok\":true}.",
        },
        { role: "user", content: "Ping" },
      ],
      {
        maxTokens: model === "meta/muse-ember-1.1:free" ? 256 : 512,
        temperature: 0,
        reasoningEffort: "minimal",
        timeoutMs: TEST_TIMEOUT_MS,
      },
      fetchImpl,
    );
    return {
      ok: true,
      model,
      resolvedModel: res.resolvedModel,
      message: `Connected to ${getModelLabel(model)}.`,
      latencyMs: Date.now() - t0,
    };
  } catch (err) {
    return {
      ok: false,
      model,
      message: err instanceof Error ? err.message : "Could not connect to OpenRouter.",
      latencyMs: Date.now() - t0,
    };
  }
}

export async function generatePresentationWithOpenRouter(
  apiKey: string,
  primaryModel: AiModelId,
  req: AiPresentationRequest,
  usingCustomKey: boolean,
  fetchImpl: FetchLike = fetch,
): Promise<AiPresentationResponse> {
  const t0 = Date.now();
  const prompt = req.prompt.trim();
  if (!prompt) {
    return {
      refused: true,
      message: "Enter a presentation description or sermon outline first.",
      ops: [],
      modelUsed: primaryModel,
      actualModel: primaryModel,
      usedFallback: false,
      latencyMs: 0,
    };
  }

  const messages: { role: "system" | "user"; content: string }[] = [
    { role: "system", content: buildPresentationSystemPrompt() },
    { role: "user", content: formatDeckContext(req) },
  ];

  const fallbackModel = getFallbackAiModel(primaryModel);
  const attempts: { model: AiModelId; isFallback: boolean }[] = [
    { model: primaryModel, isFallback: false },
    { model: fallbackModel, isFallback: true },
  ];

  let lastError: Error | null = null;
  for (const attempt of attempts) {
    try {
      const res = await runSingleModelCompletion(
        apiKey,
        attempt.model,
        messages,
        {
          maxTokens: 8000,
          temperature: 0.25,
          reasoningEffort: "low",
          timeoutMs: GENERATE_TIMEOUT_MS,
        },
        fetchImpl,
      );

      const parsed = extractJsonObject(res.content);
      if (!parsed) {
        throw new Error(`Model ${attempt.model} returned invalid JSON.`);
      }

      const refused = Boolean(parsed.refused);
      const message =
        typeof parsed.message === "string" && parsed.message.trim()
          ? parsed.message.trim()
          : refused
            ? "I can only help create or edit presentations in AltPresenter."
            : "Updated presentation slides.";
      const ops = Array.isArray(parsed.ops) ? (parsed.ops as AiPresentationOp[]) : [];

      if (!refused && ops.length === 0) {
        throw new Error(`Model ${attempt.model} returned no slide operations.`);
      }

      return {
        refused,
        message,
        ops: refused ? [] : ops,
        modelUsed: attempt.model,
        actualModel: res.resolvedModel,
        usedFallback: attempt.isFallback,
        latencyMs: Date.now() - t0,
      };
    } catch (err) {
      if (err instanceof AuthError) {
        const hint = usingCustomKey
          ? " Check your custom key or click Restore default in Settings › AI Settings."
          : "";
        throw new Error(`${err.message}${hint}`);
      }
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }

  throw lastError ?? new Error("Both OpenRouter models failed to respond. Please try again.");
}

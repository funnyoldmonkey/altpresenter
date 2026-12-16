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

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const TOTAL_GENERATE_TIMEOUT_MS = 120_000;
const PER_ATTEMPT_TIMEOUT_MS = 45_000;
const RETRY_DELAY_MS = 1_000;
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
5. {"op":"duplicate_slide","slideIndex":number,"afterSlide"?:number,"texts"?:[string,...],"clearText"?:bool}
   - Clones an existing slide's exact background, shapes, fonts, colors, and layout. Passing "texts" atomically replaces the existing text slots cleanly and removes unused old text boxes (zero leftover/overlapping text). Use this when asked to copy/keep a slide's design and put new content on it.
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
- Keep current template: if ActiveTemplate is set (not "none"), call use_template with that exact template ID (or insert_template_slide); if ActiveTemplate is "none", preserve the existing deck's style via duplicate_slide + "texts" (or update_text).
- DESIGN-LANGUAGE & ANTI-OVERLAP RULE: When editing an existing deck (especially ActiveTemplate=none), ALWAYS match DECK STYLE (light/dark polarity, background, fontFamily, text colors, accents). NEVER place light/white text on a light background or dark text on a dark background, and NEVER switch to an unrelated template unless explicitly asked to restyle. Never call add_text on top of existing text without replacing/deleting the old text boxes first.`;
}

function formatDeckContext(req: AiPresentationRequest): string {
  const lines: string[] = [
    `CURRENT DECK: Title=${JSON.stringify(req.deckTitle)}, ActiveTemplate=${req.activeTemplateId || "none"}, ActiveSlide=${req.activeSlideIndex}, TotalSlides=${req.slidesSummary.length}`,
  ];
  if (req.deckStyleSummary?.trim()) {
    lines.push(`DECK STYLE: ${req.deckStyleSummary.trim()}`);
  }
  for (const s of req.slidesSummary.slice(0, 25)) {
    const textEls = s.elements.filter((el) => el.kind === "text").slice(0, 24);
    const otherEls = s.elements.filter((el) => el.kind !== "text").slice(0, 10);
    const visibleEls = [...textEls, ...otherEls];
    const els = visibleEls
      .map((el) => {
        const geo = `${el.xPct},${el.yPct} ${el.wPct}x${el.hPct}`;
        if (el.kind === "text") {
          const styleParts = [
            geo,
            `${el.fontSize ?? 24}pt`,
            el.bold ? "bold" : null,
            el.color ?? null,
            el.fontFamily ?? null,
            el.align ? `align=${el.align}` : null,
            el.fillColor ? `box=${el.fillColor}` : null,
          ]
            .filter(Boolean)
            .join(", ");
          return `id=${JSON.stringify(el.id)} text(${styleParts}) ${JSON.stringify(el.text ?? "")}`;
        }
        if (el.kind === "shape") {
          const paint = [
            el.fillColor ? `fill=${el.fillColor}` : null,
            el.borderColor ? `border=${el.borderColor}` : null,
          ]
            .filter(Boolean)
            .join(" ");
          return `id=${JSON.stringify(el.id)} shape:${el.shapeKind ?? "rect"}(${geo}${paint ? `, ${paint}` : ""})`;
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

class AuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthError";
  }
}

class CancelError extends Error {
  constructor(message = "AI generation canceled.") {
    super(message);
    this.name = "CancelError";
  }
}

class GeminiHttpError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "GeminiHttpError";
    this.status = status;
  }
}

function buildGeminiBody(
  systemPrompt: string,
  userPrompt: string,
  opts: {
    temperature: number;
    maxOutputTokens: number;
    thinkingLevel: "MINIMAL" | "LOW" | null;
  },
): Record<string, unknown> {
  const generationConfig: Record<string, unknown> = {
    temperature: opts.temperature,
    maxOutputTokens: opts.maxOutputTokens,
    responseMimeType: "application/json",
  };
  if (opts.thinkingLevel !== null) {
    generationConfig.thinkingConfig = { thinkingLevel: opts.thinkingLevel };
  }
  return {
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents: [{ role: "user", parts: [{ text: userPrompt }] }],
    generationConfig,
  };
}

function isInvalidApiKeyMessage(msg: string, statusCodeText?: string): boolean {
  const lower = msg.toLowerCase();
  return (
    statusCodeText === "UNAUTHENTICATED" ||
    statusCodeText === "PERMISSION_DENIED" ||
    lower.includes("api_key_invalid") ||
    lower.includes("api key not valid") ||
    lower.includes("invalid api key")
  );
}

async function callGeminiJson(
  apiKey: string,
  model: AiModelId,
  body: Record<string, unknown>,
  timeoutMs: number,
  fetchImpl: FetchLike,
  signal?: AbortSignal,
): Promise<{ content: string; resolvedModel: string }> {
  if (signal?.aborted) {
    throw new CancelError();
  }
  const controller = new AbortController();
  let timedOut = false;
  const onParentAbort = () => controller.abort();
  signal?.addEventListener("abort", onParentAbort, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, Math.max(250, timeoutMs));
  const url = `${GEMINI_API_BASE}/${model}:generateContent`;
  try {
    const res = await fetchImpl(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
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

    const errObj = json?.error as { message?: string; status?: string } | undefined;
    const rawMsg = typeof errObj?.message === "string" && errObj.message.trim() ? errObj.message.trim() : "";

    if (res.status === 401 || res.status === 403 || (res.status === 400 && isInvalidApiKeyMessage(rawMsg, errObj?.status))) {
      throw new AuthError(rawMsg || "Google AI Studio rejected this API key.");
    }

    if (!res.ok) {
      const errMsg = rawMsg || `Google AI Studio returned HTTP ${res.status}.`;
      throw new GeminiHttpError(errMsg, res.status);
    }

    const candidates = json?.candidates as
      | { content?: { parts?: { text?: unknown; thought?: unknown }[] } }[]
      | undefined;
    const parts = candidates?.[0]?.content?.parts ?? [];
    const content = parts
      .filter((part) => part?.thought !== true && typeof part?.text === "string")
      .map((part) => part.text as string)
      .join("");

    if (!content.trim()) {
      throw new Error(`Model ${model} returned an empty response.`);
    }

    const resolvedModel =
      typeof json?.modelVersion === "string" && json.modelVersion.trim() ? json.modelVersion.trim() : model;
    return { content, resolvedModel };
  } catch (err) {
    if (signal?.aborted && !timedOut) {
      throw new CancelError();
    }
    if (timedOut || (err instanceof Error && err.name === "AbortError")) {
      throw new Error(`Request to ${model} timed out after ${Math.round(timeoutMs / 1000)}s.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onParentAbort);
  }
}

export async function runSingleGeminiCompletion(
  apiKey: string,
  model: AiModelId,
  systemPrompt: string,
  userPrompt: string,
  opts: {
    temperature: number;
    maxOutputTokens: number;
    thinkingLevel: "MINIMAL" | "LOW";
    timeoutMs: number;
    signal?: AbortSignal | undefined;
  },
  fetchImpl: FetchLike,
): Promise<{ content: string; resolvedModel: string }> {
  try {
    return await callGeminiJson(
      apiKey,
      model,
      buildGeminiBody(systemPrompt, userPrompt, {
        temperature: opts.temperature,
        maxOutputTokens: opts.maxOutputTokens,
        thinkingLevel: opts.thinkingLevel,
      }),
      opts.timeoutMs,
      fetchImpl,
      opts.signal,
    );
  } catch (err) {
    if (err instanceof AuthError || err instanceof CancelError) throw err;
    const httpStatus = err instanceof GeminiHttpError ? err.status : null;
    const msg = err instanceof Error ? err.message.toLowerCase() : "";
    if (httpStatus === 400 && msg.includes("thinking")) {
      return await callGeminiJson(
        apiKey,
        model,
        buildGeminiBody(systemPrompt, userPrompt, {
          temperature: opts.temperature,
          maxOutputTokens: opts.maxOutputTokens,
          thinkingLevel: null,
        }),
        opts.timeoutMs,
        fetchImpl,
        opts.signal,
      );
    }
    throw err;
  }
}

export function getModelLabel(model: AiModelId): string {
  return AI_MODELS.find((m) => m.id === model)?.label ?? model;
}

export async function testGeminiConnection(
  apiKey: string,
  model: AiModelId,
  fetchImpl: FetchLike = fetch,
): Promise<AiTestResult> {
  const t0 = Date.now();
  try {
    const res = await runSingleGeminiCompletion(
      apiKey,
      model,
      "Reply with a short JSON object {\"ok\":true}.",
      "Ping",
      {
        temperature: 0,
        maxOutputTokens: 256,
        thinkingLevel: "MINIMAL",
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
      message: err instanceof Error ? err.message : "Could not connect to Google AI Studio.",
      latencyMs: Date.now() - t0,
    };
  }
}

function isRateLimitError(err: unknown): boolean {
  const httpStatus = err instanceof GeminiHttpError ? err.status : null;
  if (httpStatus === 429) return true;
  const lower = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return lower.includes("rate") || lower.includes("quota") || lower.includes("resource_exhausted");
}

function summarizeFailoverReason(err: unknown): string {
  const httpStatus = err instanceof GeminiHttpError ? err.status : null;
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (isRateLimitError(err)) {
    return "rate-limited";
  }
  if (httpStatus === 503 || lower.includes("high demand") || lower.includes("overloaded") || lower.includes("unavailable")) {
    return "high demand";
  }
  if (lower.includes("timed out")) {
    return "timed out";
  }
  if (lower.includes("empty response")) {
    return "empty response";
  }
  const clean = raw.replace(/\s+/g, " ").trim();
  return clean.length > 80 ? `${clean.slice(0, 77)}...` : clean;
}

function sleepMs(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) {
    return signal?.aborted ? Promise.reject(new CancelError()) : Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new CancelError());
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new CancelError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export type GeminiKeySet = string | { primaryKey: string; backupKey?: string | null };

export type GeneratePresentationOptions = {
  fetchImpl?: FetchLike;
  signal?: AbortSignal;
  retryDelayMs?: number;
  totalTimeoutMs?: number;
  perAttemptTimeoutMs?: number;
};

export async function generatePresentationWithGemini(
  apiKeys: GeminiKeySet,
  primaryModel: AiModelId,
  req: AiPresentationRequest,
  usingCustomKey: boolean,
  fetchOrOptions: FetchLike | GeneratePresentationOptions = fetch,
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

  const opts: GeneratePresentationOptions =
    typeof fetchOrOptions === "function" ? { fetchImpl: fetchOrOptions } : fetchOrOptions;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const signal = opts.signal;
  const retryDelayMs = opts.retryDelayMs ?? RETRY_DELAY_MS;
  const totalTimeoutMs = opts.totalTimeoutMs ?? TOTAL_GENERATE_TIMEOUT_MS;
  const perAttemptTimeoutMs = opts.perAttemptTimeoutMs ?? PER_ATTEMPT_TIMEOUT_MS;
  const deadline = t0 + totalTimeoutMs;

  const primaryKey = (typeof apiKeys === "string" ? apiKeys : apiKeys.primaryKey).trim();
  const rawBackup = typeof apiKeys === "string" ? "" : (apiKeys.backupKey?.trim() ?? "");
  const backupKey = rawBackup && rawBackup !== primaryKey ? rawBackup : "";

  const systemPrompt = buildPresentationSystemPrompt();
  const userPrompt = formatDeckContext(req);
  const fallbackModel = getFallbackAiModel(primaryModel);

  type AttemptStage = {
    key: string;
    model: AiModelId;
    isFallback: boolean;
    maxTries: number;
  };

  // Exact rotation: Key1+Primary (x2) -> Key2+Primary (x2) -> Key1+Fallback (x2) -> Key2+Fallback (x2) -> Key1+Primary (x1)
  const stages: AttemptStage[] = [
    { key: primaryKey, model: primaryModel, isFallback: false, maxTries: 2 },
    ...(backupKey ? [{ key: backupKey, model: primaryModel, isFallback: false, maxTries: 2 }] : []),
    { key: primaryKey, model: fallbackModel, isFallback: true, maxTries: 2 },
    ...(backupKey ? [{ key: backupKey, model: fallbackModel, isFallback: true, maxTries: 2 }] : []),
    { key: primaryKey, model: primaryModel, isFallback: false, maxTries: 1 },
  ];

  const invalidKeys = new Set<string>();
  let lastError: Error | null = null;
  let lastAuthError: AuthError | null = null;
  let primaryErrorReason: string | undefined;

  for (const stage of stages) {
    if (!stage.key || invalidKeys.has(stage.key)) continue;

    for (let tryIdx = 0; tryIdx < stage.maxTries; tryIdx += 1) {
      if (signal?.aborted) {
        throw new CancelError();
      }
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) {
        throw new Error(`AI generation timed out after ${Math.round(totalTimeoutMs / 1000)}s.`);
      }

      try {
        const res = await runSingleGeminiCompletion(
          stage.key,
          stage.model,
          systemPrompt,
          userPrompt,
          {
            temperature: 0.25,
            maxOutputTokens: 8192,
            thinkingLevel: "LOW",
            timeoutMs: Math.min(perAttemptTimeoutMs, remainingMs),
            ...(signal ? { signal } : {}),
          },
          fetchImpl,
        );

        const parsed = extractJsonObject(res.content);
        if (!parsed) {
          throw new Error(`Model ${stage.model} returned invalid JSON.`);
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
          throw new Error(`Model ${stage.model} returned no slide operations.`);
        }

        return {
          refused,
          message,
          ops: refused ? [] : ops,
          modelUsed: stage.model,
          actualModel: res.resolvedModel,
          usedFallback: stage.isFallback,
          ...(stage.isFallback && primaryErrorReason ? { fallbackReason: primaryErrorReason } : {}),
          latencyMs: Date.now() - t0,
        };
      } catch (err) {
        if (err instanceof CancelError) {
          throw err;
        }
        if (err instanceof AuthError) {
          invalidKeys.add(stage.key);
          lastAuthError = err;
          if (!stage.isFallback && !primaryErrorReason) {
            primaryErrorReason = "key rejected";
          }
          break;
        }

        if (!stage.isFallback) {
          primaryErrorReason = summarizeFailoverReason(err);
        }
        lastError = err instanceof Error ? err : new Error(String(err));

        // On rate limit / quota exhaustion, skip retrying the same key and rotate immediately.
        if (isRateLimitError(err)) {
          break;
        }

        const hasAnotherTryInStage = tryIdx + 1 < stage.maxTries;
        const canRetryWithinBudget = deadline - Date.now() > retryDelayMs + 1_500;
        if (hasAnotherTryInStage && canRetryWithinBudget) {
          await sleepMs(retryDelayMs, signal);
        } else if (!hasAnotherTryInStage) {
          break;
        } else {
          break;
        }
      }
    }
  }

  if (lastAuthError && !lastError) {
    const hint = usingCustomKey
      ? " Check your custom key or click Restore default in Settings › AI Settings."
      : "";
    throw new Error(`${lastAuthError.message}${hint}`);
  }

  throw lastError ?? lastAuthError ?? new Error("Gemini models failed to respond. Please try again.");
}

import { DECK_TEMPLATES } from "@shared/deck-templates";
import { describeTemplateLayouts } from "@shared/template-layouts";
import {
  AI_MODELS,
  getFallbackAiModel,
  type AiModelId,
  type AiPresentationOp,
  type AiPresentationRequest,
  type AiPresentationResponse,
  type AiReviewRequest,
  type AiReviewResponse,
  type AiReviewVerdict,
  type AiTestResult,
} from "@shared/types/ai";

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const TOTAL_GENERATE_TIMEOUT_MS = 120_000;
const PER_ATTEMPT_TIMEOUT_MS = 45_000;
const RETRY_DELAY_MS = 1_000;
const TEST_TIMEOUT_MS = 20_000;
const REVIEW_TOTAL_TIMEOUT_MS = 150_000;
const REVIEW_PER_ATTEMPT_TIMEOUT_MS = 90_000;

export type FetchLike = typeof fetch;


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

${DECK_TEMPLATES.length} BUILT-IN TEMPLATES — what each one's slides hold ("label" = small caps line above the title):
${describeTemplateLayouts()}

TOOLS — "op" actions, run in order. slideIndex, afterSlide, fromSlide, toSlide and toSlides are 1-based slide numbers; elementId is an id from CURRENT DECK. Each tool says what it is FOR, WHEN to use it rather than a similar tool, and an EXAMPLE.

1. set_title — names the presentation (the file's title, not a slide).
   {"op":"set_title","title":string}
   WHEN: once, when you build a new deck or the user asks to rename it.
   EXAMPLE: {"op":"set_title","title":"Have the Attitude of Christ"}

2. build_slides — THE tool for content: makes whole slides from one of the templates above, each slide a "kind" with named fields. The app lays the fields out in the template's own boxes.
   {"op":"build_slides","template":id,"replaceAll"?:bool,"afterSlide"?:number,"slides":[SLIDE,...],"skip"?:[{"line":n,"why":str},...]}
   Without afterSlide (or with replaceAll:true) it replaces the whole deck; with afterSlide it inserts after that slide. Each SLIDE is one of:
   {"kind":"intro","eyebrow"?:str,"title":str,"subtitle"?:str}            — opening: series/date label, sermon title, passage or speaker
   {"kind":"section","eyebrow"?:str,"title":str}                          — a part's title alone ("Point 2", "Response")
   {"kind":"list","eyebrow"?:str,"title":str,"items":[str,...]}           — a heading and short lines in one box
   {"kind":"cards","eyebrow"?:str,"title":str,"items":[str,...]}          — parallel points, one per card; "HEADING\n\ndetail" reads well in a card
   {"kind":"scripture","eyebrow"?:str,"text":str,"reference":str}         — a verse, centred, its reference under it
   {"kind":"conclusion","eyebrow"?:str,"title":str,"subtitle"?:str}       — the closing statement and its reference or call to action
   With a numbered OUTLINE, every SLIDE also has "from":[line numbers it shows, e.g. 12,13], and the op has "skip":[{"line":4,"why":"note to the preacher"},...]. EVERY outline line is either in some slide's "from" or in "skip" — never neither.
   The app fits the layout to the content: unused boxes vanish WITH their cards/panels; fewer points than the template's cards are re-spaced to fill the space; more points continue on another slide of the same layout; a list too long is split. So send each field only when it has real content — never placeholder or filler text — and never pad points to match a card count.
   WHEN: any time slides are made from an outline, a sermon, notes or a request for new content. Prefer it to add_slide + add_text.
   EXAMPLE: {"op":"build_slides","template":"sanctuary","slides":[{"kind":"intro","title":"The Prodigal Son","subtitle":"Luke 15:11-32","from":[1,2]},{"kind":"scripture","text":"For this my son was dead, and is alive again; he was lost, and is found.","reference":"Luke 15:24","from":[5]}],"skip":[{"line":3,"why":"note to the worship team"}]}

3. use_template / insert_template_slide — older template tools. They still work; use build_slides instead.

4. add_slide — one empty slide with a plain background.
   {"op":"add_slide","afterSlide"?:number,"bg"?:{"kind":"solid","color":"#HEX"}|{"kind":"gradient","color1":"#HEX","color2":"#HEX","angle":number}}
   WHEN: only for a slide you will design by hand with add_text/add_shape, when no template fits. For content in the deck's look, use build_slides or duplicate_slide.
   EXAMPLE: {"op":"add_slide","afterSlide":3,"bg":{"kind":"solid","color":"#0F172A"}}

5. duplicate_slide — copies a whole slide (background, shapes, fonts, colours, layout) and can put new words in its text boxes.
   {"op":"duplicate_slide","slideIndex":number,"afterSlide"?:number,"texts"?:[string,...],"clearText"?:bool}
   "texts" replaces the copy's text boxes in order, top to bottom, and removes the ones left over (no leftover or overlapping text).
   WHEN: the deck has no template (ActiveTemplate "none") and you need another slide that looks like an existing one.
   EXAMPLE: {"op":"duplicate_slide","slideIndex":4,"afterSlide":4,"texts":["Point 3","Live as lights in the world"]}

6. move_slide — puts a slide somewhere else in the order.
   {"op":"move_slide","fromSlide":number,"toSlide":number}
   EXAMPLE: {"op":"move_slide","fromSlide":7,"toSlide":3}

7. delete_slide — removes a slide.
   {"op":"delete_slide","slideIndex":number}
   WHEN: a slide is empty, repeats another, or the user asks. Never to make room: content that does not fit goes on another slide.
   EXAMPLE: {"op":"delete_slide","slideIndex":9}

8. set_background — a slide's background, or every slide's with applyToAll.
   {"op":"set_background","slideIndex":number,"bg":{"kind":"solid","color":"#HEX"}|{"kind":"gradient","color1":"#HEX","color2":"#HEX","angle":number}|{"kind":"original"},"applyToAll"?:bool}
   EXAMPLE: {"op":"set_background","slideIndex":1,"bg":{"kind":"gradient","color1":"#1E293B","color2":"#0F172A","angle":90},"applyToAll":true}

9. add_text — a new text box, placed and styled by you.
   {"op":"add_text","slideIndex":number,"x":n,"y":n,"w":n,"h":n,"text":string,"fontFamily"?:string,"fontSize"?:n,"bold"?:bool,"italic"?:bool,"underline"?:bool,"allCaps"?:bool,"color"?:"#HEX","align"?:"l"|"ctr"|"r","valign"?:"t"|"ctr"|"b","lineSpacing"?:n,"letterSpacing"?:n,"fillColor"?:"#HEX"|null,"fillOpacity"?:0..100,"border"?:{"color":"#HEX","widthPt":n,"dash":"solid"|"dash"|"dot","opacity"?:n}|null,"cornerRadius"?:0..50,"shadow"?:bool,"rot"?:n}
   "toSlides":[n,...]|"all" puts the same box on those slides too (by copy_element's rules) — the way to add a header or footer to every slide in one step.
   WHEN: one extra line a slide needs (a caption, a date), or a new header/footer for many slides (with toSlides). To make it look like a box already in the deck, add it and then copy_style from that box.
   EXAMPLE: {"op":"add_text","slideIndex":2,"x":6,"y":84,"w":88,"h":8,"text":"Philippians 2:5","fontSize":20,"align":"ctr","color":"#F5C451"}
   EXAMPLE: {"op":"add_text","slideIndex":1,"x":6,"y":3,"w":88,"h":7,"text":"Grace Church","fontSize":18,"align":"ctr","toSlides":"all"}

10. update_text — changes an existing text box: its words, place, size or any add_text style field.
    {"op":"update_text","slideIndex":number,"elementId":string,"text"?:string,...any add_text field}
    On a slide you just duplicated you may use the source slide's elementId.
    WHEN: fixing or replacing the words or look of one box. To give many boxes the same look, use copy_style.
    EXAMPLE: {"op":"update_text","slideIndex":3,"elementId":"el-12","text":"Christ gave up His divine privileges","fontSize":28}

11. add_shape — a rectangle, rounded rectangle, ellipse or line (panels, dividers, accents).
    {"op":"add_shape","slideIndex":number,"shapeKind":"rect"|"roundRect"|"ellipse"|"line","x":n,"y":n,"w":n,"h":n,"fillColor"?:"#HEX"|null,"fillOpacity"?:0..100,"border"?:{...}|null,"cornerRadius"?:0..50,"shadow"?:bool,"rot"?:n}
    EXAMPLE: {"op":"add_shape","slideIndex":2,"shapeKind":"line","x":40,"y":30,"w":20,"h":0,"border":{"color":"#F5C451","widthPt":2,"dash":"solid"}}

12. update_shape — changes an existing shape's kind, place, size, fill, border or effects.
    {"op":"update_shape","slideIndex":number,"elementId":string,"shapeKind"?:...,"x"?:n,"y"?:n,"w"?:n,"h"?:n,"fillColor"?:"#HEX"|null,"fillOpacity"?:0..100,"border"?:{...}|null,"cornerRadius"?:0..50,"shadow"?:bool,"rot"?:n}
    EXAMPLE: {"op":"update_shape","slideIndex":5,"elementId":"el-30","fillColor":"#1E3A5F"}

13. delete_element — removes one box, shape or picture from a slide.
    {"op":"delete_element","slideIndex":number,"elementId":string}
    WHEN: an empty or leftover box, or a repeat. Never delete a box that holds outline content.
    EXAMPLE: {"op":"delete_element","slideIndex":4,"elementId":"el-18"}

14. set_layer_order — moves an element in front of or behind the others.
    {"op":"set_layer_order","slideIndex":number,"elementId":string,"direction":"front"|"forward"|"backward"|"back"}
    EXAMPLE: {"op":"set_layer_order","slideIndex":2,"elementId":"el-7","direction":"back"}

15. align_element — snaps an element to a side or the centre of the slide.
    {"op":"align_element","slideIndex":number,"elementId":string,"align":"left"|"center"|"right"|"top"|"middle"|"bottom"}
    EXAMPLE: {"op":"align_element","slideIndex":6,"elementId":"el-40","align":"center"}

16. copy_element — copies one element WHOLE (its text, font, size, colours, fill, border, corners, shadow, picture) onto other slides, in the same place.
    {"op":"copy_element","slideIndex":number,"elementId":string,"match"?:string,"toSlides":[n,...]|"all"}
    Name the element by elementId, or by "match": its words as shown in CURRENT DECK (e.g. "New Mercies") — use match when unsure of the id. "all" means every other slide. A slide that already shows the same words gets no second copy. Where a copied text would cover a slide's own text, the app moves it to the free strip at the top (or bottom) and shrinks it to fit — so copying a big title gives a header. A copied shape (card, panel, bar) always goes behind the text.
    WHEN: something that repeats across slides — a logo, a church name, a series label, a footer, a decorative bar — that the user wants on more slides. Not for content: each outline line belongs on its own slide, made with build_slides.
    EXAMPLE: {"op":"copy_element","slideIndex":1,"elementId":"el-3","toSlides":"all"}

17. copy_style — gives other elements the LOOK of one element (font, size, bold/italic, colour, alignment, fill, border, corners, shadow, spacing). Each keeps its own text, picture, place and size.
    {"op":"copy_style","slideIndex":number,"elementId":string,"match"?:string,"targets":[{"slideIndex":n,"elementId":string,"match"?:string},...]}
    The source and each target can be named by "match" (their words) instead of elementId. Style FROM exactly the element the user names ("the heading on point 1" = that slide's heading box, not the deck's title).
    WHEN: making headings, verses or cards match across slides, or styling a box you just added like one already in the deck. Prefer it to many update_text calls with the same fields.
    EXAMPLE: {"op":"copy_style","slideIndex":2,"elementId":"el-5","targets":[{"slideIndex":4,"elementId":"el-11"},{"slideIndex":6,"elementId":"el-19"}]}

WORKFLOW TIPS:
- Sermon outline: set_title + build_slides with a template whose look AND layouts suit the outline: intro, then for each main point a "section", "list" or "cards" slide (cards for 2–4 parallel points; a template with N cards side by side suits N parallel points), a "scripture" slide for every verse quoted (one verse or short passage per slide; long passages over several scripture slides), and a conclusion.
- Pick the kind by the content, not by the template: a verse is "scripture" even on a card template; parallel items (anything the outline calls "side by side", or 2–6 short items that each have a name and a short line) are "cards" on any template — the app draws them as cards even on a one-box template.
- NOTHING IN THE OUTLINE IS LEFT OUT: every point, sub-point, verse, quote, testimony, response, announcement and closing line appears on some slide, in the outline's order. Never shorten a verse or a quote with "..." or a summary: when it is long, continue it on the next "scripture" slide (about 45 words a slide), each slide with the reference of the verses it shows.
- "reference" holds ONLY a Bible reference (John 3:16) or the name of who said a quote. Never a series name, a theme, or a second sentence. A quote with no author is a "scripture" slide with no reference.
- A benediction, sending or last line is its own "conclusion" slide after the last verse — never added to another slide's reference.
- NUMBERED OUTLINE: the app checks your "from" and "skip" against every line and puts the slides in outline order by their "from". Cite honestly: a line in "from" must really be on that slide; a line you merge into another slide is cited by that slide. "skip" is only for reminders to the preacher or the team — never for content you ran out of room for (make another slide instead).
- Outlines are notes. Reminders to the preacher or the team ("keep short", "ask Ana first", "worship team come up", "altar call", timings) are NOT slides. A cue for a story or illustration ("open w/ story about my dad") is at most a "section" slide with a title from the outline's own words — never bullets you made up.
- A quote keeps who said it: its "reference" is the author's name as the outline writes it ("Charles Spurgeon"), never dropped and never replaced by a made-up title. A point's heading ("3. WORTH THE WAIT") goes on the slides of THAT point (as the eyebrow over its verse, or its own section slide), never on another point's slide.
- "skip" is ONLY for instructions to people (the team, the tech booth, who does what, timings, "ask X", "not on screen"). A sentence or question the preacher will SAY ("hope is a choice of memory", "what are you choosing to remember?") is content: put it on a slide.
- NEVER INVENT: every line on a slide comes from the outline (tidied, not rewritten). No greetings, wishes, extra bullets or summaries that are not there; do not split one line into several to fill a slide.
- Keep current template: if ActiveTemplate is set (not "none"), build_slides with that exact template ID (afterSlide to add, no afterSlide to rebuild); if ActiveTemplate is "none", preserve the existing deck's style via duplicate_slide + "texts" (or update_text).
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

/** A request's user turn: text, or text with pictures (the review step's slides). */
export type GeminiUserContent = string | GeminiPart[];
export type GeminiPart = { text: string } | { inline_data: { mime_type: string; data: string } };

function buildGeminiBody(
  systemPrompt: string,
  userPrompt: GeminiUserContent,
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
    contents: [{ role: "user", parts: typeof userPrompt === "string" ? [{ text: userPrompt }] : userPrompt }],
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
  userPrompt: GeminiUserContent,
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

  const { response, parsed } = await runGeminiOps(
    apiKeys,
    primaryModel,
    buildPresentationSystemPrompt(),
    formatDeckContext(req),
    usingCustomKey,
    fetchOrOptions,
    {
      t0,
      refusedMessage: "I can only help create or edit presentations in AltPresenter.",
      doneMessage: "Updated presentation slides.",
      emptyOpsError: "returned no slide operations",
      allowEmptyOps: false,
    },
  );
  // «skip» written beside the ops instead of in build_slides is the same list.
  return parsed.skip === undefined ? response : { ...response, skip: parsed.skip };
}

/**
 * The AI Builder's check (owner, 2026-12-19): the slides it just built, seen as pictures with the app's own
 * measurements, before they reach the deck. A checklist slide by slide, not «anything wrong?»: a Lite model asked
 * that glances and says yes.
 */
export function buildReviewSystemPrompt(): string {
  return `You are AltPresenter Slide Reviewer. You are shown slides that were JUST BUILT for a church presentation, as pictures, each with FACTS the app measured, plus the outline they were built from. Your job is to find what is wrong and fix it before the congregation sees it.

Go through EVERY slide, one by one, and answer all six checks for it before deciding:
1. LEFTOVERS — Is any box holding sample/placeholder text that is not from the outline (e.g. "SUNDAY SERIES", "Three Anchors for the Journey")? Is any box, card, panel or badge empty?
2. FIT — Is any text cut off, running outside its box or off the slide, overlapping another text or shape, or too small to read from the back of a church (FACTS: body under 18pt, a title under 26pt)?
3. PLACE — Is each thing in its proper box: the title in the title box, a verse with its reference under it, one point per card, no point split across two cards?
4. CONTRAST — Can every text be read against what is behind it (no light on light, dark on dark, text over a busy area)?
5. BALANCE — Is there a large empty area beside crammed text, or text crowded into one corner, when the space could be used?
6. FAITHFUL — Is every point, verse, quote and line of the outline there exactly once? Start from the BOOKS below, which the app measured from the outline's numbered lines: MISSING lines are on no slide and were not skipped; TWICE lines are on two slides; UNCITED slides show no outline line (likely made up). Is anything on a slide that the outline does not say (an invented bullet, a greeting, a wish)? Is a note to the preacher or the team ("keep short", "worship team come up", "no one leaves unprayed for") shown as slide text? Names and Bible references spelled as in the outline?

The FACTS are exact; the pictures are small. Trust the FACTS for sizes and text, the picture for how it looks.
A slide is "ok" only when all six checks pass. Do not mark everything ok to be done: if you found nothing, look again at checks 1, 2 and 6.

OUTPUT — one JSON object only:
{"slides":[{"slide":n,"ok":true|false,"problems":["short description",...]}],"message":"one short sentence","ops":[...]}
- One entry per slide shown, using its slide number. "problems" is [] only when ok is true.
- "ops" fix the problems ([] when every slide is ok). Prefer the smallest fix. Slide numbers and element ids are the ones in FACTS.

TOOLS (x, y, w, h in 0..100 % of the slide):
- {"op":"update_text","slideIndex":n,"elementId":id,"text"?:str,"fontSize"?:n,"x"?:n,"y"?:n,"w"?:n,"h"?:n,"color"?:"#HEX","align"?:"l"|"ctr"|"r","valign"?:"t"|"ctr"|"b"}
- {"op":"delete_element","slideIndex":n,"elementId":id}
- {"op":"update_shape","slideIndex":n,"elementId":id,"x"?:n,"y"?:n,"w"?:n,"h"?:n,"fillColor"?:"#HEX"|null}
- {"op":"set_background","slideIndex":n,"bg":{"kind":"solid","color":"#HEX"}}
- {"op":"duplicate_slide","slideIndex":n,"afterSlide"?:n,"texts"?:[str,...]} — e.g. to move overflow onto a new slide of the same look
- {"op":"delete_slide","slideIndex":n}
- {"op":"build_slides","template":TEMPLATE,"afterSlide":n,"slides":[{"kind":"list"|"cards"|"scripture"|"section"|"conclusion",...}]} — adds slides after slide n in the deck's template (kinds and fields as the Slide Builder's: title, items, text, reference, subtitle). Use it for MISSING content.
- {"op":"copy_style","slideIndex":n,"elementId":id,"targets":[{"slideIndex":n,"elementId":id},...]} — gives the targets that element's look (font, size, colour, fill, border), each keeping its own text. Use it when the same kind of box (headings, verses, cards) looks different from slide to slide.

MISSING lines: add each with build_slides, giving every new slide "from":[its line numbers] — the app places it in outline order by them, so afterSlide only needs to be roughly right. A line that is a reminder to the preacher or the team (timings, "keep short", "ask X first", "worship team come up", altar-call cues) stays out: put it in the op's "skip" with why.
TWICE lines: often right — one outline line can hold a point AND a verse, each on its own slide. Act only when two slides really repeat the same words: then delete the repeat. UNCITED slides: delete them unless the outline really says what they show.`;
}

function verdictsOf(parsed: Record<string, unknown>, shown: readonly number[]): AiReviewVerdict[] {
  const raw = Array.isArray(parsed.slides) ? parsed.slides : [];
  const out: AiReviewVerdict[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Record<string, unknown>;
    const slide = typeof rec.slide === "number" ? Math.round(rec.slide) : Number(rec.slide);
    if (!shown.includes(slide)) continue;
    const problems = Array.isArray(rec.problems) ? rec.problems.filter((p): p is string => typeof p === "string" && p.trim() !== "") : [];
    out.push({ slide, ok: rec.ok === true && problems.length === 0, problems });
  }
  return out;
}

/** The check: one request with the slides' pictures and facts. Its ops are applied (and checked) by the editor. */
export async function reviewPresentationWithGemini(
  apiKeys: GeminiKeySet,
  primaryModel: AiModelId,
  req: AiReviewRequest,
  usingCustomKey: boolean,
  options: GeneratePresentationOptions = {},
): Promise<AiReviewResponse> {
  const t0 = Date.now();
  const parts: GeminiPart[] = [
    {
      text: [
        `DECK: ${JSON.stringify(req.deckTitle)}${req.template ? ` · TEMPLATE: ${req.template}` : ""} · ${req.slides.length} slide(s) to check`,
        "",
        "OUTLINE THE SLIDES WERE BUILT FROM:",
        req.outline.trim(),
        "",
        "BOOKS (measured by the app):",
        req.missing && req.missing.length > 0
          ? `MISSING — on no slide (or cited by a slide that hardly shows it) and not skipped:\n${req.missing.map((line) => `- ${line}`).join("\n")}`
          : "MISSING — none.",
        req.twice && req.twice.length > 0 ? `TWICE:\n${req.twice.map((line) => `- ${line}`).join("\n")}` : "TWICE — none.",
        req.uncited && req.uncited.length > 0 ? `UNCITED slides: ${req.uncited.join(", ")}` : "UNCITED — none.",
        "",
        "The slides follow, each as FACTS then its picture.",
      ].join("\n"),
    },
    ...req.slides.flatMap((slide): GeminiPart[] => [
      { text: `SLIDE ${slide.slide} — FACTS:\n${slide.facts}` },
      { inline_data: { mime_type: "image/jpeg", data: slide.image } },
    ]),
  ];
  // Up to 50 pictures: more time than a build gets, or a big check would always be skipped.
  const reviewOptions: GeneratePresentationOptions = {
    totalTimeoutMs: REVIEW_TOTAL_TIMEOUT_MS,
    perAttemptTimeoutMs: REVIEW_PER_ATTEMPT_TIMEOUT_MS,
    ...options,
  };
  const { response, parsed } = await runGeminiOps(apiKeys, primaryModel, buildReviewSystemPrompt(), parts, usingCustomKey, reviewOptions, {
    t0,
    refusedMessage: "The slides could not be checked.",
    doneMessage: "Checked the slides.",
    emptyOpsError: "returned no review",
    allowEmptyOps: true,
  });
  return { ...response, verdicts: verdictsOf(parsed, req.slides.map((slide) => slide.slide)) };
}

/** What a JSON-ops request needs besides its prompts: the messages it falls back to, and whether an answer with no
 *  ops is an answer (slides that need no fix) or a failure (slides asked for and none built). */
type OpsRequestShape = {
  t0: number;
  refusedMessage: string;
  doneMessage: string;
  emptyOpsError: string;
  allowEmptyOps: boolean;
};

/**
 * One `{"refused","message","ops"}` request through the key and model rotation — the AI Builder's build and its review
 * share it, so both get the same failover, timeouts and cancel. `parsed` is the whole answer, for fields of its own.
 */
async function runGeminiOps(
  apiKeys: GeminiKeySet,
  primaryModel: AiModelId,
  systemPrompt: string,
  userPrompt: GeminiUserContent,
  usingCustomKey: boolean,
  fetchOrOptions: FetchLike | GeneratePresentationOptions,
  shape: OpsRequestShape,
): Promise<{ response: AiPresentationResponse; parsed: Record<string, unknown> }> {
  const { t0 } = shape;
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
              ? shape.refusedMessage
              : shape.doneMessage;
        const ops = Array.isArray(parsed.ops) ? (parsed.ops as AiPresentationOp[]) : [];

        if (!refused && ops.length === 0 && !shape.allowEmptyOps) {
          throw new Error(`Model ${stage.model} ${shape.emptyOpsError}.`);
        }

        return {
          parsed,
          response: {
            refused,
            message,
            ops: refused ? [] : ops,
            modelUsed: stage.model,
            actualModel: res.resolvedModel,
            usedFallback: stage.isFallback,
            ...(stage.isFallback && primaryErrorReason ? { fallbackReason: primaryErrorReason } : {}),
            latencyMs: Date.now() - t0,
          },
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

export const LLM_PROVIDER_IDS = ["gemini", "openrouter"] as const;

export type LlmProviderId = (typeof LLM_PROVIDER_IDS)[number];

export const DEFAULT_LLM_PROVIDER: LlmProviderId = "gemini";

export const OPENROUTER_MODEL_ID = "openrouter/free" as const;
export const OPENROUTER_DISPLAY_NAME = "OpenRouter Free";

export function getLlmProviderDisplayName(provider: LlmProviderId): string {
  return provider === "openrouter" ? "OpenRouter Free" : "Google AI Studio (Gemini)";
}

export const LLM_MODEL_IDS = [
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
] as const;

export type LlmModelId = (typeof LLM_MODEL_IDS)[number];

export const DEFAULT_LLM_MODEL: LlmModelId = "gemini-4-hydrogen";

export type LlmModelMeta = {
  id: LlmModelId;
  displayName: string;
  rpm: number;
  tpm: number;
  rpd: number;
  tierLabel: string;
  summary: string;
  isDefault?: boolean;
};

export const LLM_MODELS: readonly LlmModelMeta[] = [
  {
    id: "gemini-4-hydrogen",
    displayName: "Gemini 4 Hydrogen",
    rpm: 5,
    tpm: 250_000,
    rpd: 20,
    tierLabel: "5 RPM · 250K TPM · 20 RPD",
    summary: "Default flagship model for slide layout and writing quality.",
    isDefault: true,
  },
  {
    id: "gemini-3.8-flash",
    displayName: "Gemini 3.8 Flash",
    rpm: 5,
    tpm: 250_000,
    rpd: 20,
    tierLabel: "5 RPM · 250K TPM · 20 RPD",
    summary: "Fast general-purpose Flash model with strong formatting.",
  },
  {
    id: "gemini-3.5-flash-lite",
    displayName: "Gemini 3.5 Flash Lite",
    rpm: 15,
    tpm: 250_000,
    rpd: 500,
    tierLabel: "15 RPM · 250K TPM · 500 RPD",
    summary: "Higher daily quota (500 requests/day) for frequent deck edits.",
  },
  {
    id: "gemini-3.1-flash-lite",
    displayName: "Gemini 3.1 Flash Lite",
    rpm: 15,
    tpm: 250_000,
    rpd: 500,
    tierLabel: "15 RPM · 250K TPM · 500 RPD",
    summary: "Lightweight high-quota model (500 requests/day).",
  },
];

export function getLlmModelMeta(id: string | null | undefined): LlmModelMeta {
  return LLM_MODELS.find((m) => m.id === id) ?? LLM_MODELS[0]!;
}

/** Strips surrounding whitespace/newlines and accidental quotes from a pasted API key. */
export function normalizeLlmApiKey(raw: string): string {
  return raw.trim().replace(/^["']+|["']+$/g, "").trim();
}

export const normalizeGeminiApiKey = normalizeLlmApiKey;

export type AiTextAlign = "l" | "ctr" | "r";
export type AiTextValign = "t" | "ctr" | "b";

export type AiTextBoxSpec = {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  fontFamily?: string;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  color?: string;
  align?: AiTextAlign;
  valign?: AiTextValign;
  fillColor?: string | null;
};

export type AiDeckElementSummary = {
  id: string;
  kind: "text" | "image";
  x: number;
  y: number;
  w: number;
  h: number;
  text?: string;
  fontFamily?: string;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  color?: string;
  align?: AiTextAlign;
  valign?: AiTextValign;
  fillColor?: string | null;
};

export type AiDeckSlideSummary = {
  index: number;
  isOriginalPptx: boolean;
  background: {
    kind: "original" | "solid" | "image";
    color: string | null;
  };
  elements: AiDeckElementSummary[];
};

export type AiSlideCreationSpec = {
  background: string;
  elements: AiTextBoxSpec[];
};

export type PresentationAiOperation =
  | { op: "set_title"; title: string }
  | { op: "replace_deck"; title?: string; slides: AiSlideCreationSpec[] }
  | { op: "add_slide"; insertAt?: number; background: string; elements: AiTextBoxSpec[] }
  | { op: "duplicate_slide"; slideIndex: number; insertAt?: number }
  | { op: "delete_slide"; slideIndex: number }
  | { op: "reorder_slide"; fromIndex: number; toIndex: number }
  | { op: "set_background"; slideIndex: number; color: string }
  | { op: "add_text_box"; slideIndex: number; element: AiTextBoxSpec }
  | { op: "update_text_box"; slideIndex: number; elementId: string; patch: Partial<AiTextBoxSpec> }
  | { op: "delete_element"; slideIndex: number; elementId: string };

export type PresentationAiRequest = {
  prompt: string;
  title: string;
  isNewDeck: boolean;
  activeSlideIndex: number;
  slides: AiDeckSlideSummary[];
};

export type PresentationAiResponse = {
  refused: boolean;
  message: string;
  operations: PresentationAiOperation[];
  provider: LlmProviderId;
  modelId: string;
  modelDisplayName: string;
  usedFallback: boolean;
  fallbackFrom?: string;
};

export type LlmTestKeyRequest = {
  provider?: LlmProviderId;
  apiKey?: string | null;
  modelId?: LlmModelId;
};

export type LlmTestKeyResponse = {
  ok: boolean;
  provider: LlmProviderId;
  modelId: string;
  message: string;
};

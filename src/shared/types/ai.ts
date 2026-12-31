import type {
  EditableBorder,
  EditableShapeKind,
  EditableSlideBackground,
} from "./deck-editor";
import type { DeckTemplateSlideRole } from "../deck-templates";
import type { SlideFields, SlideKind } from "../template-layouts";

export const AI_MODEL_IDS = ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"] as const;
export type AiModelId = (typeof AI_MODEL_IDS)[number];

/** 3.1 Flash Lite since v1.0.29: in the test of 2026-12-31 it kept verses whole and made nothing up far more often
 *  than 3.5 Flash Lite, at the same speed. */
export const AI_DEFAULT_MODEL: AiModelId = "gemini-3.1-flash-lite";

export type AiModelOption = {
  id: AiModelId;
  label: string;
  description: string;
  quotaSummary: string;
};

export const AI_MODELS: readonly AiModelOption[] = [
  {
    id: "gemini-3.1-flash-lite",
    label: "Gemini 3.1 Flash Lite",
    description: "Fast Google AI Studio Lite model with 1M context; keeps verses and outline lines most faithfully (default).",
    quotaSummary: "15 RPM · 250K TPM · 500 RPD",
  },
  {
    id: "gemini-3.5-flash-lite",
    label: "Gemini 3.5 Flash Lite",
    description: "Fast Google AI Studio Lite model with 1M context and structured JSON output.",
    quotaSummary: "15 RPM · 250K TPM · 500 RPD",
  },
];

export function getFallbackAiModel(primary: AiModelId): AiModelId {
  return primary === "gemini-3.5-flash-lite" ? "gemini-3.1-flash-lite" : "gemini-3.5-flash-lite";
}

export type AiReviewResponse = AiPresentationResponse & { verdicts: AiReviewVerdict[] };

export type AiStatus = {
  model: AiModelId;
  fallbackModel: AiModelId;
  usingDefaultKey: boolean;
  hasCustomKey: boolean;
};

export type AiTestResult = {
  ok: boolean;
  model: AiModelId;
  resolvedModel?: string;
  message: string;
  latencyMs?: number;
};

export type AiSlideElementSummary = {
  id: string;
  kind: "text" | "shape" | "image";
  shapeKind?: EditableShapeKind;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  fontSize?: number;
  fontFamily?: string;
  color?: string;
  bold?: boolean;
  align?: "l" | "ctr" | "r";
  fillColor?: string | null;
  borderColor?: string | null;
  text?: string;
};

export type AiSlideSummary = {
  slideIndex: number;
  background: string;
  backgroundTone?: "light" | "dark" | "unknown";
  backgroundHex?: string | null;
  elements: AiSlideElementSummary[];
};

export type AiTemplateSlideInput = {
  role: DeckTemplateSlideRole;
  texts?: string[];
  clearText?: boolean;
};

export type AiLayerDirection = "front" | "forward" | "backward" | "back";
export type AiSlideAlignAction = "left" | "center" | "right" | "top" | "middle" | "bottom";

/** One slide of `build_slides` (v1.0.28): a kind and its named fields (`template-layouts.ts`). */
export type AiBuildSlideInput = SlideFields & { kind: SlideKind; from?: (number | string)[] };

export type AiPresentationOp =
  | { op: "set_title"; title: string }
  | {
      op: "build_slides";
      template: string;
      replaceAll?: boolean;
      afterSlide?: number;
      slides: AiBuildSlideInput[];
      skip?: ({ line: number | string; why?: string } | number | string)[];
    }
  | {
      op: "use_template";
      template: string;
      replaceAll?: boolean;
      clearText?: boolean;
      introTexts?: string[];
      bodyTexts?: string[];
      conclusionTexts?: string[];
      slides?: AiTemplateSlideInput[];
    }
  | {
      op: "insert_template_slide";
      template: string;
      role: DeckTemplateSlideRole;
      afterSlide?: number;
      texts?: string[];
      clearText?: boolean;
    }
  | {
      op: "add_slide";
      afterSlide?: number;
      bg?: EditableSlideBackground;
    }
  | {
      op: "duplicate_slide";
      slideIndex: number;
      afterSlide?: number;
      texts?: string[];
      clearText?: boolean;
    }
  | {
      op: "move_slide";
      fromSlide: number;
      toSlide: number;
    }
  | {
      op: "delete_slide";
      slideIndex: number;
    }
  | {
      op: "set_background";
      slideIndex: number;
      bg: EditableSlideBackground;
      applyToAll?: boolean;
    }
  | {
      op: "add_text";
      slideIndex: number;
      x: number;
      y: number;
      w: number;
      h: number;
      text: string;
      fontFamily?: string;
      fontSize?: number;
      bold?: boolean;
      italic?: boolean;
      underline?: boolean;
      allCaps?: boolean;
      color?: string;
      align?: "l" | "ctr" | "r";
      valign?: "t" | "ctr" | "b";
      lineSpacing?: number;
      letterSpacing?: number;
      fillColor?: string | null;
      fillOpacity?: number;
      border?: EditableBorder | null;
      cornerRadius?: number;
      shadow?: boolean;
      rot?: number;
    }
  | {
      op: "update_text";
      slideIndex: number;
      elementId: string;
      x?: number;
      y?: number;
      w?: number;
      h?: number;
      text?: string;
      fontFamily?: string;
      fontSize?: number;
      bold?: boolean;
      italic?: boolean;
      underline?: boolean;
      allCaps?: boolean;
      color?: string;
      align?: "l" | "ctr" | "r";
      valign?: "t" | "ctr" | "b";
      lineSpacing?: number;
      letterSpacing?: number;
      fillColor?: string | null;
      fillOpacity?: number;
      border?: EditableBorder | null;
      cornerRadius?: number;
      shadow?: boolean;
      rot?: number;
    }
  | {
      op: "add_shape";
      slideIndex: number;
      shapeKind: EditableShapeKind;
      x: number;
      y: number;
      w: number;
      h: number;
      fillColor?: string | null;
      fillOpacity?: number;
      border?: EditableBorder | null;
      cornerRadius?: number;
      shadow?: boolean;
      rot?: number;
    }
  | {
      op: "update_shape";
      slideIndex: number;
      elementId: string;
      shapeKind?: EditableShapeKind;
      x?: number;
      y?: number;
      w?: number;
      h?: number;
      fillColor?: string | null;
      fillOpacity?: number;
      border?: EditableBorder | null;
      cornerRadius?: number;
      shadow?: boolean;
      rot?: number;
    }
  | {
      op: "delete_element";
      slideIndex: number;
      elementId: string;
    }
  | {
      op: "set_layer_order";
      slideIndex: number;
      elementId: string;
      direction: AiLayerDirection;
    }
  | {
      op: "align_element";
      slideIndex: number;
      elementId: string;
      align: AiSlideAlignAction;
    }
  | {
      /** v1.0.29: the element, whole (text, font, colours, fill, border, effects), onto other slides in the same place. */
      op: "copy_element";
      slideIndex: number;
      elementId: string;
      toSlides: number[] | "all";
    }
  | {
      /** v1.0.29: only the element's look onto other elements, each keeping its own text, place and size. */
      op: "copy_style";
      slideIndex: number;
      elementId: string;
      targets: { slideIndex: number; elementId: string }[];
    };

export type AiPresentationRequest = {
  prompt: string;
  deckTitle: string;
  activeSlideIndex: number;
  activeTemplateId?: string | null;
  deckStyleSummary?: string;
  slidesSummary: AiSlideSummary[];
};

/** The AI Builder's check (owner, 2026-12-19): each slide a build made, as a picture and as the app's measurements. */
export type AiReviewSlide = { slide: number; image: string; facts: string };
export type AiReviewRequest = {
  outline: string;
  deckTitle: string;
  slides: AiReviewSlide[];
  /** From the numbered outline (`outlineCoverage`): lines on no slide and not skipped ("L12: …"), lines on two slides,
   *  and slides that cite no line. */
  missing?: string[];
  twice?: string[];
  uncited?: number[];
  /** The template the build used, for slides the reviewer adds. */
  template?: string | null;
};
/** The reviewer's word on one slide: `ok`, or what it found. */
export type AiReviewVerdict = { slide: number; ok: boolean; problems: string[] };

export type AiPresentationResponse = {
  /** Lines the build left out on purpose, when written beside the ops rather than in `build_slides`. */
  skip?: unknown;
  refused: boolean;
  message: string;
  ops: AiPresentationOp[];
  modelUsed: AiModelId;
  actualModel: string;
  usedFallback: boolean;
  fallbackReason?: string;
  latencyMs: number;
};

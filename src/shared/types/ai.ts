import type {
  EditableBorder,
  EditableShapeKind,
  EditableSlideBackground,
} from "./deck-editor";
import type { DeckTemplateSlideRole } from "../deck-templates";

export const AI_MODEL_IDS = ["meta/muse-ember-1.1:free", "openrouter/free"] as const;
export type AiModelId = (typeof AI_MODEL_IDS)[number];

export const AI_DEFAULT_MODEL: AiModelId = "meta/muse-ember-1.1:free";

export type AiModelOption = {
  id: AiModelId;
  label: string;
  description: string;
};

export const AI_MODELS: readonly AiModelOption[] = [
  {
    id: "meta/muse-ember-1.1:free",
    label: "Meta: Muse Ember 1.1 (Free)",
    description: "Fast OpenRouter inference with 1M context and structured JSON output (default).",
  },
  {
    id: "openrouter/free",
    label: "OpenRouter Free",
    description: "OpenRouter automatic free router across available zero-cost models.",
  },
];

export function getFallbackAiModel(primary: AiModelId): AiModelId {
  return primary === "meta/muse-ember-1.1:free" ? "openrouter/free" : "meta/muse-ember-1.1:free";
}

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
  text?: string;
};

export type AiSlideSummary = {
  slideIndex: number;
  background: string;
  elements: AiSlideElementSummary[];
};

export type AiTemplateSlideInput = {
  role: DeckTemplateSlideRole;
  texts?: string[];
  clearText?: boolean;
};

export type AiLayerDirection = "front" | "forward" | "backward" | "back";
export type AiSlideAlignAction = "left" | "center" | "right" | "top" | "middle" | "bottom";

export type AiPresentationOp =
  | { op: "set_title"; title: string }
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
    };

export type AiPresentationRequest = {
  prompt: string;
  deckTitle: string;
  activeSlideIndex: number;
  activeTemplateId?: string | null;
  slidesSummary: AiSlideSummary[];
};

export type AiPresentationResponse = {
  refused: boolean;
  message: string;
  ops: AiPresentationOp[];
  modelUsed: AiModelId;
  actualModel: string;
  usedFallback: boolean;
  latencyMs: number;
};

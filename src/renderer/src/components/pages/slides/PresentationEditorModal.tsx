import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
} from "react";
import { ConfirmModal, Modal, ModalTitle } from "@renderer/components/shared/modal";
import { LiveIndicator } from "@renderer/components/shared/editor-screen/LiveIndicator";
import {
  Badge,
  Button,
  ColorField,
  FieldRow,
  Icon,
  IconButton,
  Input,
  Inspector,
  InspectorSection,
  LoadingState,
  Select,
  Slider,
  Textarea,
  Tooltip,
} from "@renderer/components/ui";
import { api } from "@renderer/lib/api";
import { cn, describeError } from "@renderer/lib/utils";
import { toast } from "@renderer/lib/toast";
import { holdUnsavedEditor, MAX_MINIMIZED_EDITORS, useUiStore } from "@renderer/stores/ui.store";
import { useElementClipboard } from "@renderer/stores/element-clipboard.store";
import { pastedElement, withElementStyle } from "@shared/element-clipboard";
import { applyAiPresentationOps, summarizeDeckForAi, summarizeDeckStyleForAi } from "@shared/ai-presentation-ops";
import { AI_DEFAULT_MODEL, AI_MODELS, type AiModelId, type AiReviewSlide } from "@shared/types/ai";
import { TEMPLATE_SAMPLE_TEXTS } from "@shared/template-layouts";
import { restoreVerses } from "@shared/verse-restore";
import {
  inOutlineOrder,
  numberOutline,
  outlineCoverage,
  skippedLines,
  type OutlineLine,
  type SkippedLine,
} from "@shared/outline-lines";
import {
  buildEditableSlideFromTemplate,
  createEmptyBaseModel,
  DECK_TEMPLATES,
  type DeckTemplate,
  type DeckTemplateSlideSpec,
} from "@shared/deck-templates";
import type { DeckDTO } from "@shared/types/deck";
import type {
  DeckEditorPickedImage,
  DeckEditorSlidePayload,
  EditableDeck,
  EditableElement,
  EditableImageElement,
  EditableShapeElement,
  EditableShapeKind,
  EditableSlide,
  EditableSlideBackground,
  EditableTextElement,
} from "@shared/types/deck-editor";
import type { MediaAsset } from "@shared/types/media";
import { deckPartUrl } from "@shared/urls";
import {
  ArrangeInspectorSection,
  BorderInspectorSection,
  EffectsInspectorSection,
  type LayerDirection,
  type SlideAlignAction,
} from "./EditorInspectorSections";
import { EditorMediaPickerModal } from "./EditorMediaPickerModal";
import { PresentationTemplateGallery } from "./PresentationTemplateGallery";
import { SlideCanvas } from "./SlideCanvas";

const DEFAULT_WIDTH_EMU = 12192000;
const DEFAULT_HEIGHT_EMU = 6858000;
const MIN_BOX_EMU = 300000;
const MAX_UNDO = 50;

const FONT_OPTIONS = [
  "Montserrat",
  "Montserrat Black",
  "Montserrat SemiBold",
  "Source Sans 3",
  "Open Sans",
  "Caladea",
  "Carlito",
  "Georgia",
  "Arial",
  "Calibri",
  "Segoe UI",
  "Times New Roman",
  "Verdana",
  "Courier New",
];

const BG_SWATCHES = ["#0F172A", "#000000", "#1E293B", "#172554", "#3F1D2B", "#F8FAFC"];

const GRADIENT_PRESETS: { label: string; color1: string; color2: string; angle: number }[] = [
  { label: "Midnight Gold", color1: "#0B1938", color2: "#162C5E", angle: 135 },
  { label: "Aurora Teal", color1: "#0F172A", color2: "#0D5C63", angle: 120 },
  { label: "Dawn", color1: "#4C1D4B", color2: "#D97706", angle: 130 },
  { label: "Sanctuary", color1: "#0B241B", color2: "#163B2D", angle: 160 },
  { label: "Covenant", color1: "#3B0A20", color2: "#1F091A", angle: 145 },
  { label: "Glacier", color1: "#F8FAFC", color2: "#DCEEFB", angle: 150 },
];

let uidCounter = 1;
/** The words of a slide worth comparing. */
function slideWords(slide: EditableSlide): Set<string> {
  return new Set(
    slide.elements.flatMap((el) => (el.kind === "text" ? (el.text.toLowerCase().match(/\p{L}{3,}/gu) ?? []) : [])),
  );
}

/** The deck without the slides added since `before` whose words are (nearly) all on one other slide already: the same
 *  question asked twice in other words («What are you carrying…» / «What's one thing you're carrying…», v1.0.29). */
function withoutRepeats(slides: readonly EditableSlide[], before: ReadonlySet<string>): EditableSlide[] {
  return slides.filter((slide, index) => {
    if (before.has(slide.uid)) return true;
    const words = slideWords(slide);
    if (words.size === 0) return true;
    // Against what was there, or an earlier addition: two copies added at once keep the first.
    return !slides.some((other, otherIndex) => {
      if (otherIndex === index || !(before.has(other.uid) || otherIndex < index)) return false;
      const theirs = slideWords(other);
      const shared = [...words].filter((word) => theirs.has(word)).length;
      return shared === words.size || (words.size >= 4 && shared / words.size >= 0.7);
    });
  });
}

/** A build's outline books: its numbered lines, which slide shows which, and what was left out on purpose. */
type OutlineBooks = {
  lines: OutlineLine[];
  sources: ReadonlyMap<string, readonly number[]>;
  groups: ReadonlyMap<string, string>;
  skipped: SkippedLine[];
};

function nextUid(prefix: string): string {
  uidCounter += 1;
  return `${prefix}-${Date.now()}-${uidCounter}`;
}

function createInitialBlankSlide(
  width: number,
  height: number,
  withStarterTitle: boolean,
): EditableSlide {
  const bg: EditableSlideBackground = { kind: "solid", color: "#0F172A" };
  const elements: EditableElement[] = withStarterTitle
    ? [
        {
          id: nextUid("el"),
          kind: "text",
          xmlId: null,
          sourceElementIndex: null,
          dirty: true,
          textDirty: true,
          fillDirty: true,
          styleDirty: true,
          x: Math.round(width * 0.1),
          y: Math.round(height * 0.16),
          w: Math.round(width * 0.8),
          h: Math.round(height * 0.28),
          rot: 0,
          text: "Slide Title",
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
      ]
    : [];
  return {
    uid: nextUid("slide"),
    sourcePart: null,
    baseModel: createEmptyBaseModel(width, height, bg),
    elements,
    deletedXmlIds: [],
    backgroundOverride: bg,
  };
}

function cloneBackground(bg: EditableSlideBackground): EditableSlideBackground {
  return { ...bg };
}

function cloneElement(el: EditableElement): EditableElement {
  if (el.kind === "text") {
    return {
      ...el,
      id: nextUid("el"),
      border: el.border ? { ...el.border } : null,
    };
  }
  if (el.kind === "shape") {
    return {
      ...el,
      id: nextUid("el"),
      border: el.border ? { ...el.border } : null,
    };
  }
  return {
    ...el,
    id: nextUid("el"),
    border: el.border ? { ...el.border } : null,
  };
}

function cloneSlide(slide: EditableSlide): EditableSlide {
  return {
    ...slide,
    uid: nextUid("slide"),
    elements: slide.elements.map((el) => cloneElement(el)),
    deletedXmlIds: [...slide.deletedXmlIds],
    backgroundOverride: cloneBackground(slide.backgroundOverride),
  };
}

function toSlidePayloads(slides: readonly EditableSlide[]): DeckEditorSlidePayload[] {
  return slides.map((s) => ({
    uid: s.uid,
    sourcePart: s.sourcePart,
    elements: s.elements,
    deletedXmlIds: s.deletedXmlIds,
    backgroundOverride: s.backgroundOverride,
    ...(s.orderDirty ? { orderDirty: true } : {}),
  }));
}

type EditorSnapshot = {
  title: string;
  slides: EditableSlide[];
};

function toHexColor(color: string | undefined, fallback: string): string {
  if (!color) return fallback;
  const trimmed = color.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toUpperCase();
  const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(trimmed);
  if (rgb) {
    const h = (s: string) =>
      Math.max(0, Math.min(255, Math.round(Number(s))))
        .toString(16)
        .padStart(2, "0")
        .toUpperCase();
    return `#${h(rgb[1]!)}${h(rgb[2]!)}${h(rgb[3]!)}`;
  }
  return fallback;
}

export type PresentationEditorModalProps = {
  open: boolean;
  minimized?: boolean;
  sessionKey?: number;
  /** `null` when creating a new presentation from scratch. */
  assetId: number | null;
  /** Target linked folder/subfolder (or `null` for default Presentations folder) when saving new/copy. */
  folderPath: string | null;
  onOpenChange: (open: boolean) => void;
  onMinimize?: () => void;
  onMetaChange?: (meta: { title: string; dirty: boolean; aiBusy: boolean; assetId: number | null }) => void;
  onSaved: (result: { asset: MediaAsset; deck: DeckDTO; isNewOrCopy: boolean }) => void;
};

export function PresentationEditorModal({
  open,
  minimized = false,
  sessionKey = 0,
  assetId,
  folderPath,
  onOpenChange,
  onMinimize,
  onMetaChange,
  onSaved,
}: PresentationEditorModalProps) {
  // The top bar holds three minimized editors at most (owner, 2026-12-17): past that, no chevron.
  const roomToMinimize = useUiStore((s) => s.minimizedEditors.length < MAX_MINIMIZED_EDITORS);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentAssetId, setCurrentAssetId] = useState<number | null>(assetId);
  const [deckId, setDeckId] = useState<number | null>(null);
  const [deckWidth, setDeckWidth] = useState(DEFAULT_WIDTH_EMU);
  const [deckHeight, setDeckHeight] = useState(DEFAULT_HEIGHT_EMU);
  const [title, setTitle] = useState("Untitled Presentation");
  const [slides, setSlides] = useState<EditableSlide[]>([]);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [selectedElId, setSelectedElId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [past, setPast] = useState<EditorSnapshot[]>([]);
  const [future, setFuture] = useState<EditorSnapshot[]>([]);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);
  const [dragSlideIdx, setDragSlideIdx] = useState<number | null>(null);
  const [dragOverSlideIdx, setDragOverSlideIdx] = useState<number | null>(null);

  // Template gallery & dropdown menus & media picker & AI Builder state
  const [templateGalleryMode, setTemplateGalleryMode] = useState<"startup" | "insert" | null>(null);
  const [mediaPickerTarget, setMediaPickerTarget] = useState<"element" | "background" | null>(null);
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  /** The check after a build (owner, 2026-12-19): the slide being photographed for the AI to look at, and which. */
  const [reviewShot, setReviewShot] = useState<{ slide: EditableSlide; step: number; of: number } | null>(null);
  const [aiChecking, setAiChecking] = useState(false);
  const reviewBoxRef = useRef<HTMLDivElement>(null);
  const [aiModelId, setAiModelId] = useState<AiModelId>(AI_DEFAULT_MODEL);
  const aiModelLabel = AI_MODELS.find((m) => m.id === aiModelId)?.label ?? aiModelId;
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);
  const [aiFeedback, setAiFeedback] = useState<{
    tone: "success" | "warning" | "danger";
    text: string;
  } | null>(null);

  const dragSnapshotRef = useRef<EditorSnapshot | null>(null);
  const textBatchTimerRef = useRef<number | null>(null);
  const lastTextUndoAtRef = useRef<number>(0);
  const lastLoadedSessionKeyRef = useRef<number | null>(null);
  const aiRequestSeqRef = useRef(0);

  // Sync Refs so keyboard shortcuts read current state cleanly
  const stateRef = useRef({
    title,
    slides,
    activeSlideIdx,
    selectedElId,
    editingTextId,
    dirty,
    saving,
    past,
    future,
    deckWidth,
    deckHeight,
    templateGalleryMode,
    mediaPickerTarget,
  });
  stateRef.current = {
    title,
    slides,
    activeSlideIdx,
    selectedElId,
    editingTextId,
    dirty,
    saving,
    past,
    future,
    deckWidth,
    deckHeight,
    templateGalleryMode,
    mediaPickerTarget,
  };

  useEffect(() => (open && dirty ? holdUnsavedEditor() : undefined), [dirty, open]);

  useEffect(() => {
    if (!open) return;
    onMetaChange?.({ title, dirty, aiBusy, assetId: currentAssetId });
  }, [aiBusy, currentAssetId, dirty, onMetaChange, open, title]);

  // Refresh active AI model badge when editor opens or AI Builder panel opens
  useEffect(() => {
    if (!open) return;
    let alive = true;
    void api.ai
      .status()
      .then((status) => {
        if (alive) setAiModelId(status.model);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [open, aiPanelOpen]);

  // Load or initialize new presentation when opened (preserved across minimize/restore via sessionKey)
  useEffect(() => {
    if (!open) {
      if (lastLoadedSessionKeyRef.current !== null) {
        aiRequestSeqRef.current += 1;
        void api.ai.cancelPresentation().catch(() => undefined);
      }
      lastLoadedSessionKeyRef.current = null;
      setTemplateGalleryMode(null);
      setMediaPickerTarget(null);
      setAiPanelOpen(false);
      setAiPrompt("");
      setAiFeedback(null);
      setAiBusy(false);
      setActiveTemplateId(null);
      return;
    }
    if (lastLoadedSessionKeyRef.current === sessionKey) {
      return;
    }
    lastLoadedSessionKeyRef.current = sessionKey;
    let canceled = false;
    setLoadError(null);
    setSelectedElId(null);
    setEditingTextId(null);
    setPast([]);
    setFuture([]);
    setDiscardConfirmOpen(false);
    setMediaPickerTarget(null);
    setActiveTemplateId(null);

    if (assetId === null) {
      setLoading(false);
      setCurrentAssetId(null);
      setDeckId(null);
      setDeckWidth(DEFAULT_WIDTH_EMU);
      setDeckHeight(DEFAULT_HEIGHT_EMU);
      setTitle("Untitled Presentation");
      const firstSlide = createInitialBlankSlide(DEFAULT_WIDTH_EMU, DEFAULT_HEIGHT_EMU, true);
      setSlides([firstSlide]);
      setActiveSlideIdx(0);
      setSelectedElId(firstSlide.elements[0]?.id ?? null);
      setDirty(true);
      setTemplateGalleryMode("startup");
      return;
    }

    setTemplateGalleryMode(null);
    setAiFeedback(null);
    setLoading(true);
    setCurrentAssetId(assetId);
    void api.deckEditor
      .load(assetId)
      .then((loaded: EditableDeck) => {
        if (canceled) return;
        setDeckId(loaded.deckId);
        setDeckWidth(loaded.width);
        setDeckHeight(loaded.height);
        setTitle(loaded.title);
        setSlides(
          loaded.slides.length > 0
            ? loaded.slides
            : [createInitialBlankSlide(loaded.width, loaded.height, false)],
        );
        setActiveSlideIdx(0);
        setDirty(false);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (canceled) return;
        setLoading(false);
        setLoadError(err instanceof Error ? err.message : "Could not open presentation for editing.");
      });

    return () => {
      canceled = true;
    };
  }, [assetId, open, sessionKey]);

  const activeSlide = slides[activeSlideIdx] ?? slides[0] ?? null;
  const selectedElIndex =
    activeSlide && selectedElId
      ? activeSlide.elements.findIndex((e) => e.id === selectedElId)
      : -1;
  const selectedEl = selectedElIndex >= 0 ? activeSlide!.elements[selectedElIndex]! : null;

  const pushHistory = useCallback((snapshot?: EditorSnapshot) => {
    const snap = snapshot ?? {
      title: stateRef.current.title,
      slides: stateRef.current.slides,
    };
    setPast((prev) => [...prev.slice(-(MAX_UNDO - 1)), snap]);
    setFuture([]);
    setDirty(true);
  }, []);

  const handleUndo = useCallback(() => {
    const { past: p, title: curTitle, slides: curSlides } = stateRef.current;
    if (p.length === 0) return;
    const prev = p[p.length - 1]!;
    setPast(p.slice(0, -1));
    setFuture((f) => [{ title: curTitle, slides: curSlides }, ...f]);
    setTitle(prev.title);
    setSlides(prev.slides);
    setActiveSlideIdx((idx) => Math.min(idx, Math.max(0, prev.slides.length - 1)));
    setSelectedElId(null);
    setEditingTextId(null);
    setDirty(true);
  }, []);

  const handleRedo = useCallback(() => {
    const { future: f, title: curTitle, slides: curSlides } = stateRef.current;
    if (f.length === 0) return;
    const [next, ...rest] = f;
    if (!next) return;
    setPast((p) => [...p, { title: curTitle, slides: curSlides }]);
    setFuture(rest);
    setTitle(next.title);
    setSlides(next.slides);
    setActiveSlideIdx((idx) => Math.min(idx, Math.max(0, next.slides.length - 1)));
    setSelectedElId(null);
    setEditingTextId(null);
    setDirty(true);
  }, []);

  const updateActiveSlide = useCallback(
    (updater: (slide: EditableSlide) => EditableSlide, recordUndo = true) => {
      if (recordUndo) pushHistory();
      setSlides((prev) =>
        prev.map((slide, idx) => (idx === stateRef.current.activeSlideIdx ? updater(slide) : slide)),
      );
      if (!recordUndo) setDirty(true);
    },
    [pushHistory],
  );

  const updateSelectedElement = useCallback(
    (
      elId: string,
      updater: (el: EditableElement) => EditableElement,
      opts?: { recordUndo?: boolean; coalesceText?: boolean },
    ) => {
      if (opts?.coalesceText) {
        const now = Date.now();
        if (now - lastTextUndoAtRef.current > 700) {
          pushHistory();
        }
        lastTextUndoAtRef.current = now;
        if (textBatchTimerRef.current !== null) {
          window.clearTimeout(textBatchTimerRef.current);
        }
        textBatchTimerRef.current = window.setTimeout(() => {
          lastTextUndoAtRef.current = 0;
        }, 800);
      } else if (opts?.recordUndo !== false) {
        pushHistory();
      }
      setSlides((prev) =>
        prev.map((slide, idx) =>
          idx !== stateRef.current.activeSlideIdx
            ? slide
            : {
                ...slide,
                elements: slide.elements.map((el) => (el.id === elId ? updater(el) : el)),
              },
        ),
      );
      setDirty(true);
    },
    [pushHistory],
  );

  const handleLayerChange = useCallback(
    (elId: string, dir: LayerDirection) => {
      const slide = stateRef.current.slides[stateRef.current.activeSlideIdx];
      if (!slide) return;
      const idx = slide.elements.findIndex((e) => e.id === elId);
      if (idx < 0) return;
      const count = slide.elements.length;
      const targetIdx =
        dir === "front"
          ? count - 1
          : dir === "back"
            ? 0
            : dir === "forward"
              ? Math.min(count - 1, idx + 1)
              : Math.max(0, idx - 1);
      if (targetIdx === idx) return;

      updateActiveSlide((s) => {
        const nextEls = [...s.elements];
        const [moved] = nextEls.splice(idx, 1);
        if (!moved) return s;
        nextEls.splice(targetIdx, 0, { ...moved, dirty: true });
        return { ...s, elements: nextEls, orderDirty: true };
      });
    },
    [updateActiveSlide],
  );

  const handleAlignElement = useCallback(
    (elId: string, align: SlideAlignAction) => {
      const w = stateRef.current.deckWidth;
      const h = stateRef.current.deckHeight;
      const marginX = Math.round(w * 0.05);
      const marginY = Math.round(h * 0.05);
      updateSelectedElement(elId, (el) => {
        let nextX = el.x;
        let nextY = el.y;
        if (align === "left") nextX = marginX;
        else if (align === "center") nextX = Math.round((w - el.w) / 2);
        else if (align === "right") nextX = Math.round(w - marginX - el.w);
        else if (align === "top") nextY = marginY;
        else if (align === "middle") nextY = Math.round((h - el.h) / 2);
        else if (align === "bottom") nextY = Math.round(h - marginY - el.h);
        return { ...el, x: nextX, y: nextY, dirty: true };
      });
    },
    [updateSelectedElement],
  );

  const handleDuplicateElement = useCallback(
    (elId: string) => {
      const slide = stateRef.current.slides[stateRef.current.activeSlideIdx];
      const source = slide?.elements.find((e) => e.id === elId);
      if (!source) return;
      const offsetX = Math.round(stateRef.current.deckWidth * 0.02);
      const offsetY = Math.round(stateRef.current.deckHeight * 0.025);

      let copy: EditableElement;
      if (source.kind === "text") {
        copy = {
          ...source,
          id: nextUid("el"),
          xmlId: null,
          sourceElementIndex: null,
          dirty: true,
          textDirty: true,
          fillDirty: true,
          styleDirty: true,
          x: source.x + offsetX,
          y: source.y + offsetY,
          border: source.border ? { ...source.border } : null,
        };
      } else if (source.kind === "shape") {
        copy = {
          ...source,
          id: nextUid("el"),
          xmlId: null,
          sourceElementIndex: null,
          dirty: true,
          styleDirty: true,
          x: source.x + offsetX,
          y: source.y + offsetY,
          border: source.border ? { ...source.border } : null,
        };
      } else {
        copy = {
          ...source,
          id: nextUid("el"),
          xmlId: null,
          sourceElementIndex: null,
          dirty: true,
          styleDirty: true,
          x: source.x + offsetX,
          y: source.y + offsetY,
          border: source.border ? { ...source.border } : null,
        };
      }
      updateActiveSlide((s) => ({ ...s, elements: [...s.elements, copy] }));
      setSelectedElId(copy.id);
      setEditingTextId(null);
    },
    [updateActiveSlide],
  );

  const clipboardElement = useElementClipboard((c) => c.element);
  const clipboardStyle = useElementClipboard((c) => c.style);

  /** Ctrl+C: the element as it is — every font, colour, fill, border and effect. A picture that only lives in this
   *  deck's file is read into the copy, so it pastes into another presentation too. */
  const handleCopyElement = useCallback(
    async (elId: string, quiet = false) => {
      const { slides: all, activeSlideIdx: idx, deckWidth: w, deckHeight: h } = stateRef.current;
      const source = all[idx]?.elements.find((e) => e.id === elId);
      if (!source) return false;
      let element: EditableElement = source;
      if (source.kind === "image" && !source.dataUrl && source.part && deckId !== null) {
        try {
          const blob = await (await fetch(deckPartUrl(deckId, source.part))).blob();
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(typeof reader.result === "string" ? reader.result : "");
            reader.onerror = () => reject(reader.error ?? new Error("Failed to read image data."));
            reader.readAsDataURL(blob);
          });
          const mimeExt = blob.type.includes("jpeg")
            ? "jpg"
            : blob.type.includes("webp")
              ? "webp"
              : blob.type.includes("gif")
                ? "gif"
                : "png";
          if (dataUrl) element = { ...source, dataUrl, mimeExt, part: null };
        } catch {
          // Still pastes within this presentation, where its picture lives.
        }
      }
      useElementClipboard.getState().copyElement(element, w, h);
      if (!quiet) toast.success("Copied. Ctrl+V pastes it on any slide, in any presentation.");
      return true;
    },
    [deckId],
  );

  const handlePasteElement = useCallback(() => {
    const clip = useElementClipboard.getState().element;
    if (!clip || !stateRef.current.slides[stateRef.current.activeSlideIdx]) return;
    const { deckWidth: w, deckHeight: h } = stateRef.current;
    const copy = pastedElement(
      clip.element,
      nextUid("el"),
      { w: clip.deckWidth, h: clip.deckHeight },
      { w, h },
    );
    updateActiveSlide((s) => ({ ...s, elements: [...s.elements, copy] }));
    setSelectedElId(copy.id);
    setEditingTextId(null);
  }, [updateActiveSlide]);

  const handleCopyStyle = useCallback((elId: string) => {
    const source = stateRef.current.slides[stateRef.current.activeSlideIdx]?.elements.find((e) => e.id === elId);
    if (!source) return;
    useElementClipboard.getState().copyStyle(source);
    toast.success("Style copied. Ctrl+Shift+V puts it on the selected element.");
  }, []);

  const handlePasteStyle = useCallback(
    (elId: string) => {
      const style = useElementClipboard.getState().style;
      if (!style) return;
      updateSelectedElement(elId, (el) => withElementStyle(el, style));
    },
    [updateSelectedElement],
  );

  function handleAddSlide() {
    if (!activeSlide) return;
    const bg: EditableSlideBackground =
      activeSlide.backgroundOverride.kind === "solid" ||
      activeSlide.backgroundOverride.kind === "gradient"
        ? { ...activeSlide.backgroundOverride }
        : currentAssetId === null
          ? { kind: "solid", color: "#0F172A" }
          : { kind: "original" };
    const created: EditableSlide = {
      uid: nextUid("slide"),
      sourcePart: null,
      baseModel: createEmptyBaseModel(deckWidth, deckHeight, bg),
      elements: [],
      deletedXmlIds: [],
      backgroundOverride: bg,
    };
    pushHistory();
    const insertAt = activeSlideIdx + 1;
    setSlides((prev) => [...prev.slice(0, insertAt), created, ...prev.slice(insertAt)]);
    setActiveSlideIdx(insertAt);
    setSelectedElId(null);
    setEditingTextId(null);
  }

  function handleDuplicateSlide(idx = activeSlideIdx) {
    const source = slides[idx];
    if (!source) return;
    const copy = cloneSlide(source);
    pushHistory();
    const insertAt = idx + 1;
    setSlides((prev) => [...prev.slice(0, insertAt), copy, ...prev.slice(insertAt)]);
    setActiveSlideIdx(insertAt);
    setSelectedElId(null);
    setEditingTextId(null);
  }

  function handleDeleteSlide(idx = activeSlideIdx) {
    if (slides.length <= 1) return;
    pushHistory();
    setSlides((prev) => prev.filter((_, i) => i !== idx));
    setActiveSlideIdx((cur) => {
      if (cur > idx) return cur - 1;
      return Math.min(cur, slides.length - 2);
    });
    setSelectedElId(null);
    setEditingTextId(null);
  }

  function handleMoveSlide(fromIdx: number, toIdx: number) {
    if (fromIdx === toIdx || toIdx < 0 || toIdx >= slides.length) return;
    pushHistory();
    setSlides((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      if (moved) next.splice(toIdx, 0, moved);
      return next;
    });
    setActiveSlideIdx(toIdx);
  }

  function handleAddTextBox() {
    if (!activeSlide) return;
    const newEl: EditableTextElement = {
      id: nextUid("el"),
      kind: "text",
      xmlId: null,
      sourceElementIndex: null,
      dirty: true,
      textDirty: true,
      fillDirty: true,
      styleDirty: true,
      x: Math.round(deckWidth * 0.15),
      y: Math.round(deckHeight * (0.54 + (activeSlide.elements.length % 3) * 0.05)),
      w: Math.round(deckWidth * 0.7),
      h: Math.round(deckHeight * 0.22),
      rot: 0,
      text: "New Text",
      fontFamily: "Montserrat",
      fontSize: 32,
      bold: false,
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
    };
    updateActiveSlide((s) => ({ ...s, elements: [...s.elements, newEl] }));
    setSelectedElId(newEl.id);
    setEditingTextId(null);
  }

  function handleAddShape(shapeKind: EditableShapeKind) {
    if (!activeSlide) return;
    const isLine = shapeKind === "line";
    const newEl: EditableShapeElement = isLine
      ? {
          id: nextUid("el"),
          kind: "shape",
          shapeKind: "line",
          xmlId: null,
          sourceElementIndex: null,
          dirty: true,
          styleDirty: true,
          x: Math.round(deckWidth * 0.2),
          y: Math.round(deckHeight * 0.485),
          w: Math.round(deckWidth * 0.6),
          h: Math.round(deckHeight * 0.03),
          rot: 0,
          fillColor: null,
          fillOpacity: 100,
          border: { color: "#FFFFFF", widthPt: 3, dash: "solid", opacity: 100 },
          cornerRadius: 0,
          shadow: false,
        }
      : {
          id: nextUid("el"),
          kind: "shape",
          shapeKind,
          xmlId: null,
          sourceElementIndex: null,
          dirty: true,
          styleDirty: true,
          x: Math.round(deckWidth * 0.25),
          y: Math.round(deckHeight * 0.25),
          w: shapeKind === "ellipse" ? Math.round(deckWidth * 0.25) : Math.round(deckWidth * 0.5),
          h: shapeKind === "ellipse" ? Math.round(deckWidth * 0.25) : Math.round(deckHeight * 0.45),
          rot: 0,
          fillColor: "#1E293B",
          fillOpacity: 90,
          border: { color: "#60A5FA", widthPt: 1.5, dash: "solid", opacity: 100 },
          cornerRadius: shapeKind === "roundRect" ? 12 : 0,
          shadow: false,
        };
    updateActiveSlide((s) => ({ ...s, elements: [...s.elements, newEl] }));
    setSelectedElId(newEl.id);
    setEditingTextId(null);
  }

  const applyPickedImage = useCallback(
    (picked: DeckEditorPickedImage, target: "element" | "background") => {
      if (target === "background") {
        updateActiveSlide((s) => ({
          ...s,
          backgroundOverride: {
            kind: "image",
            dataUrl: picked.dataUrl,
            mimeExt: picked.mimeExt,
          },
        }));
        return;
      }
      const w = stateRef.current.deckWidth;
      const h = stateRef.current.deckHeight;
      const targetW = Math.round(w * 0.45);
      const ratio = picked.width > 0 && picked.height > 0 ? picked.height / picked.width : 0.75;
      const targetH = Math.min(Math.round(h * 0.8), Math.max(MIN_BOX_EMU, Math.round(targetW * ratio)));
      const newEl: EditableImageElement = {
        id: nextUid("el"),
        kind: "image",
        xmlId: null,
        sourceElementIndex: null,
        dirty: true,
        styleDirty: true,
        x: Math.round((w - targetW) / 2),
        y: Math.round((h - targetH) / 2),
        w: targetW,
        h: targetH,
        rot: 0,
        part: null,
        dataUrl: picked.dataUrl,
        mimeExt: picked.mimeExt,
        opacity: 100,
        border: null,
        cornerRadius: 0,
        shadow: false,
      };
      updateActiveSlide((s) => ({ ...s, elements: [...s.elements, newEl] }));
      setSelectedElId(newEl.id);
      setEditingTextId(null);
    },
    [updateActiveSlide],
  );

  async function handleBrowseComputerImage(target: "element" | "background") {
    const picked = await api.deckEditor.pickImage();
    if (!picked) return;
    applyPickedImage(picked, target);
  }

  async function handleSelectMediaPath(filePath: string, target: "element" | "background") {
    setMediaPickerTarget(null);
    const picked = await api.deckEditor.loadImageFromPath(filePath);
    if (!picked) {
      toast.danger("Could not load the selected image.");
      return;
    }
    applyPickedImage(picked, target);
  }

  const handleDropImageFiles = useCallback(
    (paths: string[]) => {
      void (async () => {
        for (const p of paths) {
          const picked = await api.deckEditor.loadImageFromPath(p);
          if (picked) {
            applyPickedImage(picked, "element");
          }
        }
      })();
    },
    [applyPickedImage],
  );

  async function handleUseImageAsBackground(el: EditableImageElement) {
    let dataUrl = el.dataUrl;
    let mimeExt = el.mimeExt ?? "png";
    if (!dataUrl && el.part && deckId) {
      try {
        const res = await fetch(deckPartUrl(deckId, el.part));
        const blob = await res.blob();
        dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () =>
            resolve(typeof reader.result === "string" ? reader.result : "");
          reader.onerror = () =>
            reject(reader.error ?? new Error("Failed to read image data."));
          reader.readAsDataURL(blob);
        });
        if (blob.type.includes("jpeg")) mimeExt = "jpg";
        else if (blob.type.includes("webp")) mimeExt = "webp";
        else if (blob.type.includes("gif")) mimeExt = "gif";
      } catch {
        toast.danger("Could not convert image to slide background.");
        return;
      }
    }
    if (!dataUrl) return;
    updateActiveSlide((s) => ({
      ...s,
      elements: s.elements.filter((item) => item.id !== el.id),
      deletedXmlIds: el.xmlId ? [...s.deletedXmlIds, el.xmlId] : s.deletedXmlIds,
      backgroundOverride: { kind: "image", dataUrl, mimeExt },
    }));
    setSelectedElId(null);
  }

  function handleApplyBackgroundToAll() {
    if (!activeSlide) return;
    const bg = activeSlide.backgroundOverride;
    if (bg.kind === "original") {
      toast.info("Pick a Color, Gradient, or Image background first.");
      return;
    }
    pushHistory();
    setSlides((prev) =>
      prev.map((s) => ({
        ...s,
        backgroundOverride: cloneBackground(bg),
      })),
    );
    toast.success("Applied background to all slides.");
  }

  function handleApplyTemplateStartup(
    tpl: DeckTemplate,
    specs: [DeckTemplateSlideSpec, DeckTemplateSlideSpec, DeckTemplateSlideSpec],
  ) {
    const built = specs.map((spec) =>
      buildEditableSlideFromTemplate(spec, deckWidth, deckHeight, nextUid),
    );
    setActiveTemplateId(tpl.id);
    setSlides(built);
    setActiveSlideIdx(0);
    setSelectedElId(built[0]?.elements.find((e) => e.kind === "text")?.id ?? null);
    setEditingTextId(null);
    setPast([]);
    setFuture([]);
    setDirty(true);
    setTemplateGalleryMode(null);
  }

  function handleInsertTemplateSlides(
    _tpl: DeckTemplate,
    specs: readonly DeckTemplateSlideSpec[],
  ) {
    const built = specs.map((spec) =>
      buildEditableSlideFromTemplate(spec, deckWidth, deckHeight, nextUid),
    );
    pushHistory();
    const insertAt = Math.min(slides.length, activeSlideIdx + 1);
    setSlides((prev) => [...prev.slice(0, insertAt), ...built, ...prev.slice(insertAt)]);
    setActiveSlideIdx(insertAt);
    setSelectedElId(built[0]?.elements.find((e) => e.kind === "text")?.id ?? null);
    setEditingTextId(null);
    setTemplateGalleryMode(null);
  }

  const handleDeleteElement = useCallback(
    (elId: string) => {
      const target = stateRef.current.slides[stateRef.current.activeSlideIdx]?.elements.find(
        (e) => e.id === elId,
      );
      if (!target) return;
      updateActiveSlide((s) => ({
        ...s,
        elements: s.elements.filter((e) => e.id !== elId),
        deletedXmlIds: target.xmlId ? [...s.deletedXmlIds, target.xmlId] : s.deletedXmlIds,
      }));
      setSelectedElId(null);
      setEditingTextId(null);
    },
    [updateActiveSlide],
  );

  const handleCancelAiGenerate = useCallback(() => {
    if (!aiBusy) return;
    aiRequestSeqRef.current += 1;
    setAiBusy(false);
    setAiFeedback({ tone: "warning", text: "AI generation canceled." });
    void api.ai.cancelPresentation().catch(() => undefined);
  }, [aiBusy]);

  /**
   * The check before a build reaches the deck (owner, 2026-12-19). First by rule: a box still holding a template's
   * sample words is removed. Then each slide the build made or changed is drawn, photographed and sent with the app's
   * measurements to the AI, which answers a checklist slide by slide and fixes what it found. A check that fails or
   * times out never costs the build: the slides go in as built, and the panel says the check was skipped.
   * `null` when the request was cancelled meanwhile.
   */
  const checkBuild = useCallback(
    async (
      outline: string,
      before: readonly EditableSlide[],
      built: { title: string; slides: EditableSlide[]; templateId: string | null },
      W: number,
      H: number,
      reqSeq: number,
      books: OutlineBooks | null,
    ): Promise<{ slides: EditableSlide[]; note: string } | null> => {
      // The numbered outline's books: which line is on which slide, kept up to date as the check adds slides.
      const sources = new Map(books?.sources ?? []);
      const outlineText = books ? new Map(books.lines.map((line) => [line.n, line.text])) : undefined;
      const groups = new Map(books?.groups ?? []);
      const skipped = [...(books?.skipped ?? [])];
      const ledger = (deck: readonly EditableSlide[]) =>
        books ? outlineCoverage(books.lines, deck, sources, groups, skipped) : null;
      const quote = (line: string) => `“${line.length > 48 ? `${line.slice(0, 45).trimEnd()}…` : line}”`;
      const list = (items: string[]) => `${items.slice(0, 3).join(", ")}${items.length > 3 ? ` and ${items.length - 3} more` : ""}`;
      /** What the books say is still owed, and what was left out on purpose, for the panel. */
      const booksNote = (deck: readonly EditableSlide[]) => {
        const books = ledger(deck);
        // An edit request («copy the title to every slide») is no outline: nothing of it belongs on a slide (v1.0.29).
        if (!books) return "";
        const missing = books.missing.map((line) => `L${line.n} ${quote(line.text)}`);
        const left = skipped.map((entry) => `L${entry.line}${entry.why ? ` (${entry.why})` : ""}`);
        return [
          missing.length > 0 ? ` · not on any slide: ${list(missing)}` : "",
          // Every one, never «and 2 more»: a section skipped by mistake (the announcements) must show (2026-12-19).
          left.length > 0 ? ` · left out on purpose: ${left.join(", ")}` : "",
        ].join("");
      };
      const old = new Map(before.map((slide) => [slide.uid, slide]));
      let leftovers = 0;
      let slides = built.slides.map((slide) => {
        const previous = old.get(slide.uid);
        const kept = new Set(previous?.elements.map((el) => el.id) ?? []);
        const elements = slide.elements.filter((el) => {
          const sample = el.kind === "text" && !kept.has(el.id) && TEMPLATE_SAMPLE_TEXTS.has(el.text.trim());
          if (sample) leftovers += 1;
          return !sample;
        });
        return elements.length === slide.elements.length ? slide : { ...slide, elements };
      });
      // A verse the AI shortened is whole again before anyone looks (v1.0.29), and again after the check adds slides.
      let restoredVerses = 0;
      const wholeVerses = (deck: EditableSlide[]) => {
        if (!books) return deck;
        const whole = restoreVerses(deck, sources, books.lines, nextUid, groups);
        restoredVerses += whole.restored;
        return whole.slides;
      };
      slides = wholeVerses(slides);
      const changed = slides
        .map((slide, index) => ({ slide, index }))
        .filter(({ slide }) => JSON.stringify(old.get(slide.uid)?.elements) !== JSON.stringify(slide.elements))
        .slice(0, 50);
      const ruleNote = leftovers > 0 ? `removed ${leftovers} leftover sample ${leftovers === 1 ? "line" : "lines"}` : null;
      const withRule = (note: string) =>
        [
          ruleNote,
          restoredVerses > 0 ? `put back ${restoredVerses} shortened ${restoredVerses === 1 ? "verse" : "verses"} in full` : null,
          note,
        ]
          .filter(Boolean)
          .join(" · ");
      if (changed.length === 0) return { slides, note: withRule(booksNote(slides).replace(/^ · /, "")) };

      setAiChecking(true);
      try {
        const summaries = summarizeDeckForAi(built.title, slides, 0, W, H);
        const shots: AiReviewSlide[] = [];
        for (const [step, { slide, index }] of changed.entries()) {
          setReviewShot({ slide, step: step + 1, of: changed.length });
          // Drawn, its fonts and pictures in, before the window is photographed.
          await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
          await document.fonts.ready;
          await new Promise((resolve) => setTimeout(resolve, 150));
          if (aiRequestSeqRef.current !== reqSeq) return null;
          const box = reviewBoxRef.current?.getBoundingClientRect();
          if (!box) throw new Error("The slides could not be drawn for the check.");
          const image = await api.ai.captureRegion({ x: box.left, y: box.top, width: box.width, height: box.height, outWidth: 768 });
          const summary = summaries[index]!;
          const facts = [
            `Background: ${summary.background}`,
            ...summary.elements.map((el) => {
              const geo = `${el.xPct},${el.yPct} ${el.wPct}x${el.hPct}`;
              if (el.kind === "text") {
                const small = (el.fontSize ?? 24) < 18 ? " [SMALL]" : "";
                return `id=${JSON.stringify(el.id)} text ${geo} ${el.fontSize ?? 24}pt${small} ${el.color ?? ""} ${JSON.stringify(el.text ?? "")}`;
              }
              if (el.kind === "shape") return `id=${JSON.stringify(el.id)} ${el.shapeKind ?? "shape"} ${geo}${el.fillColor ? ` fill=${el.fillColor}` : ""}`;
              return `id=${JSON.stringify(el.id)} image ${geo}`;
            }),
          ].join("\n");
          shots.push({ slide: index + 1, image, facts });
        }
        setReviewShot(null);
        if (aiRequestSeqRef.current !== reqSeq) return null;

        const review = await api.ai.reviewPresentation({
          outline,
          deckTitle: built.title,
          slides: shots,
          ...(() => {
            const books = ledger(slides);
            if (!books) return {};
            return {
              missing: books.missing.map((line) => `L${line.n}: ${line.text}`),
              twice: books.twice.map((entry) => `L${entry.line.n} on slides ${entry.slides.join(" and ")}: ${entry.line.text}`),
              uncited: books.uncited,
            };
          })(),
          template: built.templateId,
        });
        if (aiRequestSeqRef.current !== reqSeq) return null;
        // What the reviewer adds goes after a slide, never in place of the deck.
        const fixes = review.ops.map((op) =>
          op && typeof op === "object" && (op as { op?: unknown }).op === "build_slides"
            ? {
                ...op,
                replaceAll: false,
                afterSlide:
                  typeof (op as { afterSlide?: unknown }).afterSlide === "number" ? (op as { afterSlide: number }).afterSlide : slides.length,
                template: (op as { template?: unknown }).template ?? built.templateId ?? undefined,
              }
            : op,
        );
        const found = review.verdicts.filter((verdict) => !verdict.ok);
        let fixedNote = "";
        if (fixes.length > 0) {
          const applied = applyAiPresentationOps(slides, built.title, W, H, fixes, nextUid, outlineText);
          // A slide the check added that only repeats words already on another slide goes (2026-12-19: asked for a
          // missing title line, it added the title slide again).
          const kept = withoutRepeats(applied.slides, new Set(slides.map((slide) => slide.uid)));
          const dropped = applied.slides.length - kept.length;
          const fixed = { ...applied, slides: kept, appliedCount: applied.appliedCount - (dropped > 0 ? 1 : 0) };
          if (fixed.appliedCount > 0) {
            for (const [uid, lines] of fixed.sources) sources.set(uid, lines);
            for (const [uid, group] of fixed.groups) groups.set(uid, group);
            skipped.push(...fixed.skipped);
            // What the check added goes where its lines are in the outline, wherever it was put.
            slides = books ? inOutlineOrder(fixed.slides, sources) : fixed.slides;
            fixedNote = `, fixed ${fixed.appliedCount} ${fixed.appliedCount === 1 ? "thing" : "things"}`;
          }
        }
        const okCount = shots.length - found.length;

        // Lines still on no slide after the check (2026-12-19: told exactly which, it passed them anyway): one more
        // request whose only job is those lines, its slides put in outline order and a repeat of another slide dropped.
        let addedNote = "";
        const owed = ledger(slides)?.missing ?? [];
        if (owed.length > 0) {
          const ask = [
            "ADD THE MISSING OUTLINE LINES. This deck was built from a numbered outline, and these lines are on no slide:",
            ...owed.map((line) => `L${line.n}: ${line.text}`),
            "",
            `Add them with ONE build_slides op${built.templateId ? ` using template "${built.templateId}"` : ""}: a "scripture" slide for a Bible verse (its text and reference), otherwise a "list", "cards" or "section" slide titled in the outline's own words. Give every slide "from" with its line numbers. Do not change, move or repeat any other slide. A line that is only a reminder to the preacher or the team goes in the op's "skip" with why.`,
          ].join("\n");
          try {
            const fill = await api.ai.generatePresentation({
              prompt: ask,
              deckTitle: built.title,
              activeSlideIndex: 1,
              activeTemplateId: built.templateId,
              slidesSummary: summarizeDeckForAi(built.title, slides, 0, W, H),
            });
            if (aiRequestSeqRef.current !== reqSeq) return null;
            const ops = fill.refused
              ? []
              : fill.ops.map((op) =>
                  op && typeof op === "object" && (op as { op?: unknown }).op === "build_slides"
                    ? { ...op, replaceAll: false, afterSlide: slides.length, template: (op as { template?: unknown }).template ?? built.templateId ?? undefined }
                    : null,
                ).filter((op) => op !== null);
            if (ops.length > 0) {
              const added = applyAiPresentationOps(slides, built.title, W, H, ops, nextUid, outlineText);
              for (const [uid, lines] of added.sources) sources.set(uid, lines);
              for (const [uid, group] of added.groups) groups.set(uid, group);
              skipped.push(...added.skipped, ...skippedLines(fill.skip));
              const kept = withoutRepeats(added.slides, new Set(slides.map((slide) => slide.uid)));
              const count = kept.length - slides.length;
              slides = books ? inOutlineOrder(kept, sources) : kept;
              if (count > 0) addedNote = `, added ${count} ${count === 1 ? "slide" : "slides"} for missing lines`;
            }
          } catch {
            // The lines stay named in the panel.
          }
        }
        slides = wholeVerses(slides);
        return {
          slides,
          note: withRule(
            `checked ${shots.length} ${shots.length === 1 ? "slide" : "slides"}: ${okCount} looked right${fixedNote}${addedNote}${booksNote(slides)}`,
          ),
        };
      } catch (err) {
        if (aiRequestSeqRef.current !== reqSeq) return null;
        return { slides, note: withRule(`check skipped (${describeError(err, "no answer")})${booksNote(slides)}`) };
      } finally {
        setReviewShot(null);
        setAiChecking(false);
      }
    },
    [],
  );

  const handleAiGenerate = useCallback(async () => {
    const prompt = aiPrompt.trim();
    if (!prompt || aiBusy || loading || loadError) return;
    // An outline goes with its lines numbered, so each slide says which it shows (`outline-lines.ts`).
    const numbered = numberOutline(prompt);
    const reqSeq = ++aiRequestSeqRef.current;
    setAiBusy(true);
    setAiFeedback(null);
    try {
      const snapSlides = stateRef.current.slides;
      const snapTitle = stateRef.current.title;
      const snapW = stateRef.current.deckWidth;
      const snapH = stateRef.current.deckHeight;
      const res = await api.ai.generatePresentation({
        prompt: numbered.text,
        deckTitle: snapTitle,
        activeSlideIndex: stateRef.current.activeSlideIdx + 1,
        activeTemplateId,
        deckStyleSummary: summarizeDeckStyleForAi(snapSlides, stateRef.current.activeSlideIdx),
        slidesSummary: summarizeDeckForAi(snapTitle, snapSlides, stateRef.current.activeSlideIdx, snapW, snapH),
      });
      if (aiRequestSeqRef.current !== reqSeq) return;

      if (res.refused) {
        setAiFeedback({ tone: "warning", text: res.message });
        return;
      }

      const applied = applyAiPresentationOps(
        snapSlides,
        snapTitle,
        snapW,
        snapH,
        res.ops,
        nextUid,
        numbered.isOutline ? new Map(numbered.lines.map((line) => [line.n, line.text])) : undefined,
      );
      if (applied.appliedCount === 0) {
        setAiFeedback({
          tone: "warning",
          text: "AI could not apply any slide changes for that request. Try rephrasing with specific slide instructions.",
        });
        return;
      }

      const books: OutlineBooks | null = numbered.isOutline
        ? { lines: numbered.lines, sources: applied.sources, groups: applied.groups, skipped: [...applied.skipped, ...skippedLines(res.skip)] }
        : null;
      const checked = await checkBuild(
        prompt,
        snapSlides,
        {
          ...applied,
          slides: books ? inOutlineOrder(applied.slides, books.sources) : applied.slides,
          templateId: applied.templateId ?? activeTemplateId,
        },
        snapW,
        snapH,
        reqSeq,
        books,
      );
      if (checked === null || aiRequestSeqRef.current !== reqSeq) return;

      pushHistory({ title: snapTitle, slides: snapSlides });
      if (currentAssetId === null && applied.title.trim()) {
        setTitle(applied.title);
      }
      if (applied.templateId) setActiveTemplateId(applied.templateId);
      setSlides(checked.slides);
      setActiveSlideIdx(Math.min(applied.activeSlideIndex, Math.max(0, checked.slides.length - 1)));
      setSelectedElId(null);
      setEditingTextId(null);
      setDirty(true);

      const usedModelLabel = AI_MODELS.find((m) => m.id === res.modelUsed)?.label ?? res.modelUsed;
      const viaBackup = res.usedFallback
        ? res.fallbackReason
          ? ` (via ${usedModelLabel} — ${res.fallbackReason})`
          : ` (via ${usedModelLabel})`
        : "";
      // What really happened, not what the AI says happened (v1.0.29: «added the title to all slides» and nothing changed).
      const looks = (deck: readonly EditableSlide[]) =>
        JSON.stringify(deck.map((slide) => [slide.backgroundOverride, slide.elements.map((el) => ({ ...el, id: "", dirty: false }))]));
      if (looks(snapSlides) === looks(checked.slides)) {
        const nothing = `Nothing on the slides changed${applied.notes.length > 0 ? ` (${applied.notes.join("; ")})` : ""}. Try naming the slide and the box, for example “the title on slide 1”.`;
        setAiFeedback({ tone: "warning", text: nothing });
        toast.warning(nothing);
        return;
      }
      const said = applied.notes.length > 0 ? `${applied.notes.join(" · ").replace(/^./, (c) => c.toUpperCase())}.` : res.message;
      const summary = `${said}${viaBackup}${checked.note ? ` · ${checked.note.charAt(0).toUpperCase()}${checked.note.slice(1)}` : ""}`;
      setAiFeedback({ tone: "success", text: summary });
      toast.success(summary);
    } catch (err) {
      if (aiRequestSeqRef.current !== reqSeq) return;
      setAiFeedback({
        tone: "danger",
        text: describeError(err, "AI Builder could not complete this request."),
      });
    } finally {
      if (aiRequestSeqRef.current === reqSeq) {
        setAiBusy(false);
      }
    }
  }, [activeTemplateId, aiBusy, aiPrompt, checkBuild, currentAssetId, loadError, loading, pushHistory]);

  const performSave = useCallback(
    async (saveAsCopy = false): Promise<boolean> => {
      if (stateRef.current.saving || loading || loadError) return false;
      const wasNewOrCopy = currentAssetId === null || saveAsCopy;
      setSaving(true);
      try {
        const res = await api.deckEditor.save({
          assetId: currentAssetId,
          folderPath,
          title: stateRef.current.title.trim() || "Untitled Presentation",
          width: deckWidth,
          height: deckHeight,
          slides: toSlidePayloads(stateRef.current.slides),
          saveAsCopy,
        });
        setCurrentAssetId(res.asset.id);
        setDeckId(res.deck.deckId);
        setTitle(res.asset.name);
        setDirty(false);
        setPast([]);
        setFuture([]);
        onSaved({ asset: res.asset, deck: res.deck, isNewOrCopy: wasNewOrCopy });

        // Reload clean XML IDs / baseModels for subsequent edits on this file
        const reloaded = await api.deckEditor.load(res.asset.id);
        setDeckId(reloaded.deckId);
        setSlides(reloaded.slides);
        setActiveSlideIdx((idx) => Math.min(idx, Math.max(0, reloaded.slides.length - 1)));
        setSelectedElId(null);
        setEditingTextId(null);

        toast.success(saveAsCopy ? "Saved presentation copy." : "Presentation saved.");
        return true;
      } catch (err) {
        toast.danger(err instanceof Error ? err.message : "Could not save presentation.");
        return false;
      } finally {
        setSaving(false);
      }
    },
    [currentAssetId, deckHeight, deckWidth, folderPath, loadError, loading, onSaved],
  );

  function requestClose() {
    if (dirty) {
      setDiscardConfirmOpen(true);
      return;
    }
    onOpenChange(false);
  }

  // Global keyboard shortcuts inside the editor
  useEffect(() => {
    if (!open || minimized) return;
    const onKeyDown = (e: KeyboardEvent) => {
      // Do not steal shortcuts when a sub-modal (template gallery / media picker) is open
      if (stateRef.current.templateGalleryMode || stateRef.current.mediaPickerTarget) return;

      const target = e.target as HTMLElement | null;
      const isTyping =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.isContentEditable;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void performSave(false);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && !isTyping) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "z")
      ) {
        if (!isTyping) {
          e.preventDefault();
          handleRedo();
        }
        return;
      }

      const selId = stateRef.current.selectedElId;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !isTyping) {
        const key = e.key.toLowerCase();
        if (key === "c" && e.shiftKey && selId) {
          e.preventDefault();
          handleCopyStyle(selId);
          return;
        }
        if (key === "v" && e.shiftKey && selId) {
          if (useElementClipboard.getState().style) {
            e.preventDefault();
            handlePasteStyle(selId);
          }
          return;
        }
        if (key === "c" && !e.shiftKey && selId) {
          e.preventDefault();
          void handleCopyElement(selId);
          return;
        }
        if (key === "x" && !e.shiftKey && selId) {
          e.preventDefault();
          void handleCopyElement(selId, true).then((copied) => {
            if (!copied) return;
            handleDeleteElement(selId);
            toast.success("Cut. Ctrl+V pastes it on any slide, in any presentation.");
          });
          return;
        }
        if (key === "v" && !e.shiftKey) {
          if (useElementClipboard.getState().element) {
            e.preventDefault();
            handlePasteElement();
          }
          return;
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d" && !isTyping && selId) {
        e.preventDefault();
        handleDuplicateElement(selId);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === "]" || e.key === "[") && !isTyping && selId) {
        e.preventDefault();
        const dir: LayerDirection =
          e.key === "]"
            ? e.shiftKey
              ? "front"
              : "forward"
            : e.shiftKey
              ? "back"
              : "backward";
        handleLayerChange(selId, dir);
        return;
      }
      if (
        (e.key === "ArrowLeft" ||
          e.key === "ArrowRight" ||
          e.key === "ArrowUp" ||
          e.key === "ArrowDown") &&
        !isTyping &&
        selId
      ) {
        e.preventDefault();
        const stepX = Math.round(stateRef.current.deckWidth * (e.shiftKey ? 0.025 : 0.005));
        const stepY = Math.round(stateRef.current.deckHeight * (e.shiftKey ? 0.025 : 0.005));
        const dx = e.key === "ArrowLeft" ? -stepX : e.key === "ArrowRight" ? stepX : 0;
        const dy = e.key === "ArrowUp" ? -stepY : e.key === "ArrowDown" ? stepY : 0;
        updateSelectedElement(selId, (el) => ({
          ...el,
          x: el.x + dx,
          y: el.y + dy,
          dirty: true,
        }));
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && !isTyping && selId) {
        e.preventDefault();
        handleDeleteElement(selId);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    handleCopyElement,
    handleCopyStyle,
    handleDeleteElement,
    handleDuplicateElement,
    handlePasteElement,
    handlePasteStyle,
    handleLayerChange,
    handleRedo,
    handleUndo,
    minimized,
    open,
    performSave,
    updateSelectedElement,
  ]);

  const fontOptions = useMemo(() => {
    const fonts = new Set(FONT_OPTIONS);
    if (selectedEl?.kind === "text" && selectedEl.fontFamily) {
      fonts.add(selectedEl.fontFamily);
    }
    return [...fonts].map((f) => ({ label: f, value: f }));
  }, [selectedEl]);

  const initialGradientForSlide = useMemo(() => {
    if (!activeSlide) return { color1: "#0B1938", color2: "#162C5E", angle: 135 };
    if (activeSlide.backgroundOverride.kind === "gradient") {
      return {
        color1: activeSlide.backgroundOverride.color1,
        color2: activeSlide.backgroundOverride.color2,
        angle: activeSlide.backgroundOverride.angle,
      };
    }
    if (activeSlide.baseModel.background?.kind === "linear") {
      const stops = activeSlide.baseModel.background.stops;
      return {
        color1: toHexColor(stops[0]?.color, "#0B1938"),
        color2: toHexColor(stops[stops.length - 1]?.color, "#162C5E"),
        angle: Math.round(activeSlide.baseModel.background.angle),
      };
    }
    return { color1: "#0B1938", color2: "#162C5E", angle: 135 };
  }, [activeSlide]);

  return (
    <>
      <Modal
        onOpenChange={(next) => {
          if (!next) requestClose();
        }}
        open={open && !minimized}
        size="screen"
      >
        <div className="flex min-h-0 flex-1 flex-col" data-testid="ppt-editor-modal">
          {/* Header bar matching EditorScreen */}
          <header className="app-drag titlebar-inset-left titlebar-inset-right flex h-strip shrink-0 items-center gap-2 border-b border-border px-2">
            <IconButton
              aria-label="Close presentation editor"
              data-testid="ppt-editor-close"
              onClick={requestClose}
              size="sm"
              title="Close"
              variant="ghost"
            >
              <Icon name="close" />
            </IconButton>
            {onMinimize && roomToMinimize ? (
              <IconButton
                aria-label="Minimize"
                data-testid="ppt-editor-minimize"
                onClick={onMinimize}
                size="sm"
                title="Minimize"
                variant="ghost"
              >
                <Icon name="chevronDown" />
              </IconButton>
            ) : null}
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <ModalTitle className="shrink-0 text-muted-foreground">Presentation</ModalTitle>
              <span aria-hidden="true" className="text-subtle">
                /
              </span>
              <input
                aria-label="Presentation title"
                className="h-8 min-w-28 max-w-80 truncate rounded-md border border-transparent bg-transparent px-2 text-lg font-bold text-foreground hover:border-border focus-ring focus:border-border focus:bg-surface"
                data-testid="ppt-editor-title"
                disabled={currentAssetId !== null}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setDirty(true);
                }}
                placeholder="Untitled Presentation"
                spellCheck={false}
                value={title}
              />
              {dirty ? <span className="shrink-0 text-dense text-subtle">Edited</span> : null}
            </div>

            {/* Editor quick tools */}
            <div className="flex shrink-0 items-center gap-1">
              <Tooltip content="Undo (Ctrl+Z)">
                <IconButton
                  aria-label="Undo"
                  data-testid="ppt-editor-undo"
                  disabled={past.length === 0 || loading}
                  onClick={handleUndo}
                  size="sm"
                  variant="ghost"
                >
                  <Icon name="undo" />
                </IconButton>
              </Tooltip>
              <Tooltip content="Redo (Ctrl+Y)">
                <IconButton
                  aria-label="Redo"
                  data-testid="ppt-editor-redo"
                  disabled={future.length === 0 || loading}
                  onClick={handleRedo}
                  size="sm"
                  variant="ghost"
                >
                  <Icon name="redo" />
                </IconButton>
              </Tooltip>
              <span aria-hidden="true" className="mx-1 h-5 w-px bg-border" />
              {currentAssetId !== null ? (
                <Button
                  data-testid="ppt-editor-save-copy"
                  disabled={saving || loading || !!loadError}
                  onClick={() => void performSave(true)}
                  size="sm"
                  variant="outline"
                >
                  <Icon name="copy" />
                  Save as copy
                </Button>
              ) : null}
              <Button
                data-testid="ppt-editor-save"
                disabled={loading || !!loadError || (!dirty && currentAssetId !== null)}
                loading={saving}
                onClick={() => void performSave(false)}
                size="sm"
                title="Save presentation (Ctrl+S)"
              >
                <Icon name="save" />
                Save
              </Button>
            </div>
            <div className="h-8 w-px shrink-0 bg-border" />
            <LiveIndicator />
          </header>

          {/* Body: Slide strip | Interactive canvas | Inspector */}
          {loading ? (
            <div className="flex flex-1 items-center justify-center bg-card">
              <LoadingState progress={null} title="Opening presentation…" />
            </div>
          ) : loadError ? (
            <div className="flex flex-1 items-center justify-center bg-card p-6">
              <LoadingState
                action={
                  <Button onClick={() => onOpenChange(false)} size="sm" variant="outline">
                    Close
                  </Button>
                }
                hint={loadError}
                icon="alert"
                title="Could not open presentation"
                tone="failed"
              />
            </div>
          ) : (
            <div className="flex min-h-0 flex-1">
              {/* Left strip: slides */}
              <aside className="flex w-56 shrink-0 flex-col border-r border-border bg-background">
                <div className="flex shrink-0 items-center gap-1.5 border-b border-border p-2">
                  <Button
                    className="flex-1 justify-start"
                    data-testid="ppt-editor-add-slide"
                    onClick={handleAddSlide}
                    size="sm"
                    variant="ghost"
                  >
                    <Icon name="add" />
                    Add slide
                  </Button>
                  <Tooltip content="Duplicate current slide">
                    <IconButton
                      aria-label="Duplicate slide"
                      data-testid="ppt-editor-dup-slide"
                      disabled={!activeSlide}
                      onClick={() => handleDuplicateSlide()}
                      size="sm"
                      variant="ghost"
                    >
                      <Icon name="copy" />
                    </IconButton>
                  </Tooltip>
                </div>

                <div className="flex-1 space-y-2 overflow-y-auto p-2">
                  {slides.map((slide, idx) => {
                    const isSelected = idx === activeSlideIdx;
                    return (
                      <div
                        aria-selected={isSelected}
                        className={cn(
                          "group relative rounded-md border p-1 transition-colors",
                          isSelected
                            ? "border-accent bg-accent/10"
                            : "border-border bg-surface/50 hover:border-muted-foreground/40",
                          dragOverSlideIdx === idx && dragSlideIdx !== idx && "ring-2 ring-accent",
                        )}
                        data-testid="ppt-editor-slide-thumb"
                        draggable
                        key={slide.uid}
                        onDragEnd={() => {
                          setDragSlideIdx(null);
                          setDragOverSlideIdx(null);
                        }}
                        onDragOver={(e: ReactDragEvent<HTMLDivElement>) => {
                          e.preventDefault();
                          setDragOverSlideIdx(idx);
                        }}
                        onDragStart={() => setDragSlideIdx(idx)}
                        onDrop={(e: ReactDragEvent<HTMLDivElement>) => {
                          e.preventDefault();
                          if (dragSlideIdx !== null && dragSlideIdx !== idx) {
                            handleMoveSlide(dragSlideIdx, idx);
                          }
                          setDragSlideIdx(null);
                          setDragOverSlideIdx(null);
                        }}
                      >
                        <div className="mb-1 flex items-center justify-between px-0.5 text-2xs text-muted-foreground">
                          <span className="font-semibold tabular-nums">Slide {idx + 1}</span>
                          <div
                            className={cn(
                              "flex items-center gap-0.5",
                              isSelected ? "opacity-100" : "opacity-0 group-hover:opacity-100",
                            )}
                          >
                            <IconButton
                              aria-label={`Move slide ${idx + 1} up`}
                              className="size-5"
                              data-testid="ppt-editor-slide-up"
                              disabled={idx === 0}
                              onClick={() => handleMoveSlide(idx, idx - 1)}
                              size="xs"
                              variant="ghost"
                            >
                              <Icon className="size-3" name="arrowUp" />
                            </IconButton>
                            <IconButton
                              aria-label={`Move slide ${idx + 1} down`}
                              className="size-5"
                              data-testid="ppt-editor-slide-down"
                              disabled={idx === slides.length - 1}
                              onClick={() => handleMoveSlide(idx, idx + 1)}
                              size="xs"
                              variant="ghost"
                            >
                              <Icon className="size-3" name="arrowDown" />
                            </IconButton>
                            <IconButton
                              aria-label={`Delete slide ${idx + 1}`}
                              className="size-5 text-danger hover:text-danger"
                              data-testid="ppt-editor-slide-delete"
                              disabled={slides.length <= 1}
                              onClick={() => handleDeleteSlide(idx)}
                              size="xs"
                              variant="ghost"
                            >
                              <Icon className="size-3" name="remove" />
                            </IconButton>
                          </div>
                        </div>
                        <button
                          aria-label={`Select slide ${idx + 1}`}
                          className="block w-full cursor-pointer rounded-xs text-left focus-ring"
                          onClick={() => {
                            setActiveSlideIdx(idx);
                            setSelectedElId(null);
                            setEditingTextId(null);
                          }}
                          type="button"
                        >
                          <SlideCanvas
                            deckHeight={deckHeight}
                            deckId={deckId}
                            deckWidth={deckWidth}
                            editingTextId={null}
                            interactive={false}
                            selectedElementId={null}
                            slide={slide}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </aside>

              {/* Center stage + optional AI Presentation Builder drawer */}
              <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-card">
                <main
                  className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-6"
                  onPointerDown={(e) => {
                    if (e.target === e.currentTarget) {
                      setSelectedElId(null);
                      setEditingTextId(null);
                    }
                  }}
                >
                  {activeSlide ? (
                    <div
                      className="flex h-full w-full items-center justify-center"
                      style={{ containerType: "size" }}
                    >
                      <div
                        style={{
                          width: `min(100cqw, ${deckWidth / deckHeight} * 100cqh)`,
                        }}
                      >
                        <SlideCanvas
                          deckHeight={deckHeight}
                          deckId={deckId}
                          deckWidth={deckWidth}
                          editingTextId={editingTextId}
                          interactive
                          onBeginGeometryDrag={() => {
                            dragSnapshotRef.current = {
                              title: stateRef.current.title,
                              slides: stateRef.current.slides,
                            };
                          }}
                          onCommitGeometryDrag={() => {
                            if (dragSnapshotRef.current) {
                              pushHistory(dragSnapshotRef.current);
                              dragSnapshotRef.current = null;
                            }
                          }}
                          onDropImageFiles={handleDropImageFiles}
                          onLiveGeometryChange={(elId, frame) => {
                            updateSelectedElement(
                              elId,
                              (el) => ({ ...el, ...frame, dirty: true }),
                              { recordUndo: false },
                            );
                          }}
                          onLiveTextChange={(elId, nextText) => {
                            updateSelectedElement(
                              elId,
                              (el) =>
                                el.kind === "text"
                                  ? { ...el, text: nextText, dirty: true, textDirty: true }
                                  : el,
                              { coalesceText: true },
                            );
                          }}
                          onSelectElement={setSelectedElId}
                          onStartEditText={setEditingTextId}
                          onStopEditText={() => setEditingTextId(null)}
                          selectedElementId={selectedElId}
                          slide={activeSlide}
                        />
                      </div>
                    </div>
                  ) : null}
                  {/* The AI Builder floats over the canvas's foot (owner, 2026-12-17) and steps aside while its
                      panel is open: the panel's own ✕ closes it. */}
                  {!aiPanelOpen && activeSlide ? (
                    <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
                      <Button
                        aria-expanded={false}
                        className="pointer-events-auto shadow-overlay"
                        data-testid="ppt-editor-ai-btn"
                        disabled={loading || !!loadError}
                        onClick={() => setAiPanelOpen(true)}
                        size="sm"
                        variant="primary"
                      >
                        <Icon name="sparkles" />
                        AI Builder
                      </Button>
                    </div>
                  ) : null}
                </main>

                {aiPanelOpen ? (
                  <section
                    aria-label="AI Presentation Builder"
                    className="shrink-0 border-t border-border bg-background px-4 py-3"
                    data-testid="ppt-ai-panel"
                  >
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Icon className="size-4 text-accent" name="sparkles" />
                        <span className="text-xs font-semibold text-foreground">
                          AI Presentation Builder
                        </span>
                        <Badge variant="neutral">
                          {aiModelLabel}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          data-testid="ppt-ai-chip-auto"
                          onClick={() =>
                            setAiPrompt(
                              "Choose the best-fitting built-in template and build a complete multi-slide presentation from the outline below. Keep every slide clean, scannable, and well-aligned: split long scripture passages or dense sections across multiple slides, keep bullet points concise, reduce font sizes whenever needed so no text is cut off or overflows its box, and avoid any overlapping elements.\n\nOutline:\n",
                            )
                          }
                          size="xs"
                          variant="ghost"
                        >
                          Outline (auto template)
                        </Button>
                        <Button
                          data-testid="ppt-ai-chip-current"
                          onClick={() => {
                            const activeTplName = activeTemplateId
                              ? DECK_TEMPLATES.find((t) => t.id === activeTemplateId)?.name
                              : undefined;
                            const introLine = activeTplName
                              ? `Keep the current ${activeTplName} template design and build a complete multi-slide presentation from the outline below.`
                              : "Keep the current presentation's slide design, colors, and layout (duplicate existing slides as needed) and build a complete multi-slide presentation from the outline below.";
                            setAiPrompt(
                              `${introLine} Keep every slide clean, scannable, and well-aligned: split long scripture passages or dense sections across multiple slides, keep bullet points concise, reduce font sizes whenever needed so no text is cut off or overflows its box, and avoid any overlapping elements.\n\nOutline:\n`,
                            );
                          }}
                          size="xs"
                          variant="ghost"
                        >
                          Outline (current template)
                        </Button>
                        <IconButton
                          aria-label="Close AI Builder"
                          onClick={() => setAiPanelOpen(false)}
                          size="xs"
                          variant="ghost"
                        >
                          <Icon name="close" />
                        </IconButton>
                      </div>
                    </div>

                    <Textarea
                      aria-label="AI presentation prompt"
                      className="max-h-56 min-h-24 resize-y text-xs leading-relaxed"
                      data-testid="ppt-ai-prompt"
                      disabled={aiBusy}
                      onChange={(e) => setAiPrompt(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                          e.preventDefault();
                          void handleAiGenerate();
                        }
                      }}
                      placeholder="Describe the presentation or paste a full sermon outline, scripture references, or slide edit instructions…"
                      rows={4}
                      value={aiPrompt}
                    />

                    {aiFeedback ? (
                      <div
                        className={cn(
                          "mt-2 rounded-md border px-2.5 py-1.5 text-xs",
                          aiFeedback.tone === "success"
                            ? "border-accent/40 bg-accent/10 text-foreground"
                            : aiFeedback.tone === "warning"
                              ? "border-amber-500/40 bg-amber-500/10 text-foreground"
                              : "border-danger/40 bg-danger/10 text-danger-ink",
                        )}
                        data-testid="ppt-ai-feedback"
                        role="status"
                      >
                        {aiFeedback.text}
                      </div>
                    ) : null}

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-2xs text-subtle">
                        Presentations only · Ctrl+Enter to build · Ctrl+Z undoes AI edits
                      </span>
                      <div className="flex items-center gap-2">
                        {aiBusy ? (
                          <Button
                            data-testid="ppt-ai-cancel"
                            onClick={handleCancelAiGenerate}
                            size="xs"
                            variant="outline"
                          >
                            Cancel
                          </Button>
                        ) : aiPrompt.length > 0 ? (
                          <Button
                            disabled={aiBusy}
                            onClick={() => {
                              setAiPrompt("");
                              setAiFeedback(null);
                            }}
                            size="xs"
                            variant="ghost"
                          >
                            Clear
                          </Button>
                        ) : null}
                        <Button
                          data-testid="ppt-ai-submit"
                          disabled={aiBusy || !aiPrompt.trim()}
                          loading={aiBusy}
                          loadingLabel={aiChecking ? "Checking slides…" : "Thinking…"}
                          onClick={() => void handleAiGenerate()}
                          size="sm"
                          variant="primary"
                        >
                          <Icon name="sparkles" />
                          Generate slides
                        </Button>
                      </div>
                    </div>
                  </section>
                ) : null}
              </div>

              {/* Right inspector */}
              <Inspector id="presentation-editor" label="Presentation inspector">
                {/* Everything that adds to the slide, in one place and always there — with a box selected too
                    (owner, 2026-12-17: the top bar's tools and «Slide actions» said it twice). */}
                {activeSlide ? (
                  <InspectorSection id="insert" title="Insert">
                    <div className="flex flex-col gap-1.5 py-1" data-testid="ppt-editor-insert">
                      <div className="flex items-center gap-1">
                        {(
                          [
                            ["ppt-editor-add-text", "text", "Text box", () => handleAddTextBox()],
                            ["ppt-add-shape-rect", "stop", "Box", () => handleAddShape("rect")],
                            ["ppt-add-shape-roundRect", "rectangle", "Rounded box", () => handleAddShape("roundRect")],
                            ["ppt-add-shape-ellipse", "circle", "Circle", () => handleAddShape("ellipse")],
                            ["ppt-add-shape-line", "line", "Line", () => handleAddShape("line")],
                          ] as const
                        ).map(([testId, icon, label, onAdd]) => (
                          <Tooltip content={label} key={testId}>
                            <IconButton
                              aria-label={`Add ${label.toLowerCase()}`}
                              data-testid={testId}
                              disabled={loading || !!loadError}
                              onClick={onAdd}
                              size="sm"
                              variant="outline"
                            >
                              <Icon name={icon} />
                            </IconButton>
                          </Tooltip>
                        ))}
                      </div>
                      <Button
                        className="justify-start"
                        data-testid="ppt-add-image-media"
                        disabled={loading || !!loadError}
                        onClick={() => setMediaPickerTarget("element")}
                        size="sm"
                        variant="outline"
                      >
                        <Icon name="image" />
                        Image from App Media
                      </Button>
                      <Button
                        className="justify-start"
                        data-testid="ppt-add-image-file"
                        disabled={loading || !!loadError}
                        onClick={() => void handleBrowseComputerImage("element")}
                        size="sm"
                        variant="outline"
                      >
                        <Icon name="folderOpen" />
                        Image from computer
                      </Button>
                      <Button
                        className="justify-start"
                        data-testid="ppt-editor-templates-btn"
                        disabled={loading || !!loadError}
                        onClick={() => setTemplateGalleryMode("insert")}
                        size="sm"
                        variant="outline"
                      >
                        <Icon name="layoutGrid" />
                        Template slides
                      </Button>
                    </div>
                  </InspectorSection>
                ) : null}
                {selectedEl?.kind === "text" ? (
                  <>
                    <InspectorSection id="text-content" title="Text box">
                      <div className="space-y-2 py-1">
                        <Textarea
                          aria-label="Text content"
                          data-testid="ppt-editor-text-input"
                          onChange={(e) =>
                            updateSelectedElement(
                              selectedEl.id,
                              (el) =>
                                el.kind === "text"
                                  ? { ...el, text: e.target.value, dirty: true, textDirty: true }
                                  : el,
                              { coalesceText: true },
                            )
                          }
                          placeholder="Type slide text…"
                          rows={4}
                          value={selectedEl.text}
                        />
                        <p className="text-2xs text-subtle">
                          Tip: Double-click the box on the slide to type directly.
                        </p>
                      </div>
                    </InspectorSection>

                    <InspectorSection id="text-typography" title="Typography">
                      <FieldRow label="Font">
                        <Select
                          aria-label="Font family"
                          onChange={(value) =>
                            updateSelectedElement(selectedEl.id, (el) =>
                              el.kind === "text"
                                ? { ...el, fontFamily: value, dirty: true, textDirty: true }
                                : el,
                            )
                          }
                          options={fontOptions}
                          value={selectedEl.fontFamily}
                        />
                      </FieldRow>
                      <FieldRow label="Size (pt)">
                        <div className="flex items-center gap-1">
                          <Input
                            aria-label="Font size"
                            className="w-20"
                            data-testid="ppt-editor-font-size"
                            max={144}
                            min={8}
                            onChange={(e) => {
                              const next = Number(e.target.value);
                              if (!Number.isFinite(next) || next < 6 || next > 200) return;
                              updateSelectedElement(selectedEl.id, (el) =>
                                el.kind === "text"
                                  ? { ...el, fontSize: next, dirty: true, textDirty: true }
                                  : el,
                              );
                            }}
                            type="number"
                            value={Math.round(selectedEl.fontSize)}
                          />
                          <IconButton
                            aria-label="Decrease font size"
                            onClick={() =>
                              updateSelectedElement(selectedEl.id, (el) =>
                                el.kind === "text"
                                  ? {
                                      ...el,
                                      fontSize: Math.max(8, el.fontSize - 2),
                                      dirty: true,
                                      textDirty: true,
                                    }
                                  : el,
                              )
                            }
                            size="sm"
                            variant="outline"
                          >
                            -
                          </IconButton>
                          <IconButton
                            aria-label="Increase font size"
                            onClick={() =>
                              updateSelectedElement(selectedEl.id, (el) =>
                                el.kind === "text"
                                  ? {
                                      ...el,
                                      fontSize: Math.min(144, el.fontSize + 2),
                                      dirty: true,
                                      textDirty: true,
                                    }
                                  : el,
                              )
                            }
                            size="sm"
                            variant="outline"
                          >
                            +
                          </IconButton>
                        </div>
                      </FieldRow>
                      <FieldRow label="Style">
                        <div className="flex items-center gap-1">
                          <IconButton
                            aria-label="Bold"
                            onClick={() =>
                              updateSelectedElement(selectedEl.id, (el) =>
                                el.kind === "text"
                                  ? { ...el, bold: !el.bold, dirty: true, textDirty: true }
                                  : el,
                              )
                            }
                            size="sm"
                            toggled={selectedEl.bold}
                            variant="outline"
                          >
                            <Icon name="bold" />
                          </IconButton>
                          <IconButton
                            aria-label="Italic"
                            onClick={() =>
                              updateSelectedElement(selectedEl.id, (el) =>
                                el.kind === "text"
                                  ? { ...el, italic: !el.italic, dirty: true, textDirty: true }
                                  : el,
                              )
                            }
                            size="sm"
                            toggled={selectedEl.italic}
                            variant="outline"
                          >
                            <Icon name="italic" />
                          </IconButton>
                          <IconButton
                            aria-label="Underline"
                            onClick={() =>
                              updateSelectedElement(selectedEl.id, (el) =>
                                el.kind === "text"
                                  ? {
                                      ...el,
                                      underline: !el.underline,
                                      dirty: true,
                                      textDirty: true,
                                    }
                                  : el,
                              )
                            }
                            size="sm"
                            toggled={selectedEl.underline}
                            variant="outline"
                          >
                            <Icon name="underline" />
                          </IconButton>
                          <Tooltip content="All caps">
                            <IconButton
                              aria-label="All caps"
                              data-testid="ppt-text-allcaps"
                              onClick={() =>
                                updateSelectedElement(selectedEl.id, (el) =>
                                  el.kind === "text"
                                    ? {
                                        ...el,
                                        allCaps: !el.allCaps,
                                        dirty: true,
                                        textDirty: true,
                                      }
                                    : el,
                                )
                              }
                              size="sm"
                              toggled={Boolean(selectedEl.allCaps)}
                              variant="outline"
                            >
                              <Icon name="caseUpper" />
                            </IconButton>
                          </Tooltip>
                        </div>
                      </FieldRow>
                      <FieldRow label="Text color">
                        <ColorField
                          label="Text color"
                          onChange={(color) =>
                            updateSelectedElement(selectedEl.id, (el) =>
                              el.kind === "text"
                                ? { ...el, color, dirty: true, textDirty: true }
                                : el,
                            )
                          }
                          value={selectedEl.color}
                        />
                      </FieldRow>
                      <FieldRow label="Align">
                        <div className="flex items-center gap-1">
                          {(
                            [
                              ["l", "alignLeft", "Align left"],
                              ["ctr", "alignCenter", "Align center"],
                              ["r", "alignRight", "Align right"],
                            ] as const
                          ).map(([val, icon, label]) => (
                            <IconButton
                              aria-label={label}
                              key={val}
                              onClick={() =>
                                updateSelectedElement(selectedEl.id, (el) =>
                                  el.kind === "text"
                                    ? { ...el, align: val, dirty: true, textDirty: true }
                                    : el,
                                )
                              }
                              size="sm"
                              toggled={selectedEl.align === val}
                              variant="outline"
                            >
                              <Icon name={icon} />
                            </IconButton>
                          ))}
                        </div>
                      </FieldRow>
                      <FieldRow label="Vertical">
                        <div className="flex items-center gap-1">
                          {(
                            [
                              ["t", "Top"],
                              ["ctr", "Middle"],
                              ["b", "Bottom"],
                            ] as const
                          ).map(([val, label]) => (
                            <Button
                              aria-pressed={selectedEl.valign === val}
                              key={val}
                              onClick={() =>
                                updateSelectedElement(selectedEl.id, (el) =>
                                  el.kind === "text"
                                    ? { ...el, valign: val, dirty: true, textDirty: true }
                                    : el,
                                )
                              }
                              size="xs"
                              variant={selectedEl.valign === val ? "primary" : "outline"}
                            >
                              {label}
                            </Button>
                          ))}
                        </div>
                      </FieldRow>
                      <FieldRow label="Line height">
                        <Slider
                          label="Line height"
                          max={2.2}
                          min={0.9}
                          onChange={(lineSpacing) =>
                            updateSelectedElement(selectedEl.id, (el) =>
                              el.kind === "text"
                                ? { ...el, lineSpacing, dirty: true, textDirty: true }
                                : el,
                            )
                          }
                          step={0.05}
                          value={selectedEl.lineSpacing ?? 1.2}
                        />
                      </FieldRow>
                      <FieldRow label="Tracking">
                        <Slider
                          label="Letter spacing"
                          max={12}
                          min={0}
                          onChange={(letterSpacing) =>
                            updateSelectedElement(selectedEl.id, (el) =>
                              el.kind === "text"
                                ? { ...el, letterSpacing, dirty: true, textDirty: true }
                                : el,
                            )
                          }
                          step={0.5}
                          unit=" pt"
                          value={selectedEl.letterSpacing ?? 0}
                        />
                      </FieldRow>
                      <FieldRow label="Box fill">
                        <div className="flex items-center gap-1.5">
                          <Button
                            onClick={() =>
                              updateSelectedElement(selectedEl.id, (el) =>
                                el.kind === "text"
                                  ? {
                                      ...el,
                                      fillColor: el.fillColor === null ? "#1E293B" : null,
                                      dirty: true,
                                      fillDirty: true,
                                    }
                                  : el,
                              )
                            }
                            size="xs"
                            variant={selectedEl.fillColor === null ? "outline" : "primary"}
                          >
                            {selectedEl.fillColor === null ? "None" : "Solid"}
                          </Button>
                          {selectedEl.fillColor !== null ? (
                            <ColorField
                              label="Box fill color"
                              onChange={(fillColor) =>
                                updateSelectedElement(selectedEl.id, (el) =>
                                  el.kind === "text"
                                    ? { ...el, fillColor, dirty: true, fillDirty: true }
                                    : el,
                                )
                              }
                              value={selectedEl.fillColor}
                            />
                          ) : null}
                        </div>
                      </FieldRow>
                      {selectedEl.fillColor !== null ? (
                        <FieldRow label="Fill opacity">
                          <Slider
                            label="Box fill opacity"
                            max={100}
                            min={10}
                            onChange={(fillOpacity) =>
                              updateSelectedElement(selectedEl.id, (el) =>
                                el.kind === "text"
                                  ? { ...el, fillOpacity, dirty: true, fillDirty: true }
                                  : el,
                              )
                            }
                            step={5}
                            unit="%"
                            value={selectedEl.fillOpacity ?? 100}
                          />
                        </FieldRow>
                      ) : null}
                    </InspectorSection>

                    <BorderInspectorSection
                      border={selectedEl.border ?? null}
                      onChange={(border) =>
                        updateSelectedElement(selectedEl.id, (el) =>
                          el.kind === "text"
                            ? { ...el, border, dirty: true, styleDirty: true }
                            : el,
                        )
                      }
                    />

                    <EffectsInspectorSection
                      cornerRadius={selectedEl.cornerRadius ?? 0}
                      onCornerRadiusChange={(cornerRadius) =>
                        updateSelectedElement(selectedEl.id, (el) =>
                          el.kind === "text"
                            ? { ...el, cornerRadius, dirty: true, styleDirty: true }
                            : el,
                        )
                      }
                      onShadowChange={(shadow) =>
                        updateSelectedElement(selectedEl.id, (el) =>
                          el.kind === "text"
                            ? { ...el, shadow, dirty: true, styleDirty: true }
                            : el,
                        )
                      }
                      shadow={Boolean(selectedEl.shadow)}
                    />

                    <ArrangeInspectorSection
                      count={activeSlide?.elements.length ?? 0}
                      index={selectedElIndex}
                      onAlign={(align) => handleAlignElement(selectedEl.id, align)}
                      onLayer={(dir) => handleLayerChange(selectedEl.id, dir)}
                      onRotate={(rot) =>
                        updateSelectedElement(selectedEl.id, (el) => ({
                          ...el,
                          rot,
                          dirty: true,
                        }))
                      }
                      rot={selectedEl.rot}
                    />

                    <div className="space-y-1.5 p-4">
                      <Button
                        className="w-full"
                        data-testid="ppt-editor-duplicate-el"
                        onClick={() => handleDuplicateElement(selectedEl.id)}
                        size="sm"
                        variant="outline"
                      >
                        <Icon name="copy" />
                        Duplicate text box
                      </Button>
                      <div className="grid grid-cols-2 gap-1.5">
                        <Tooltip content="Ctrl+C, then Ctrl+V on any slide or presentation">
                          <Button
                            className="w-full"
                            data-testid="ppt-editor-copy-el"
                            onClick={() => void handleCopyElement(selectedEl.id)}
                            size="sm"
                            variant="outline"
                          >
                            <Icon name="copy" />
                            <span className="truncate">Copy</span>
                          </Button>
                        </Tooltip>
                        <Tooltip content="Ctrl+Shift+C: copies only the look">
                          <Button
                            className="w-full"
                            data-testid="ppt-editor-copy-style"
                            onClick={() => handleCopyStyle(selectedEl.id)}
                            size="sm"
                            variant="outline"
                          >
                            <Icon name="palette" />
                            <span className="truncate">Copy style</span>
                          </Button>
                        </Tooltip>
                      </div>
                      {clipboardStyle ? (
                        <Tooltip content="Ctrl+Shift+V: keeps this element's own text and picture">
                          <Button
                            className="w-full"
                            data-testid="ppt-editor-paste-style"
                            onClick={() => handlePasteStyle(selectedEl.id)}
                            size="sm"
                            variant="outline"
                          >
                            <Icon name="paintbrush" />
                            <span className="truncate">Paste style</span>
                          </Button>
                        </Tooltip>
                      ) : null}
                      <Button
                        className="w-full"
                        data-testid="ppt-editor-delete-el"
                        onClick={() => handleDeleteElement(selectedEl.id)}
                        size="sm"
                        variant="danger"
                      >
                        <Icon name="remove" />
                        Delete text box
                      </Button>
                    </div>
                  </>
                ) : selectedEl?.kind === "shape" ? (
                  <>
                    {selectedEl.shapeKind !== "line" ? (
                      <InspectorSection id="shape-fill" title="Shape fill">
                        <div className="space-y-2 py-1">
                          <FieldRow label="Fill">
                            <div className="flex items-center gap-1.5">
                              <Button
                                data-testid="ppt-shape-fill-toggle"
                                onClick={() =>
                                  updateSelectedElement(selectedEl.id, (el) =>
                                    el.kind === "shape"
                                      ? {
                                          ...el,
                                          fillColor: el.fillColor === null ? "#1E293B" : null,
                                          dirty: true,
                                          styleDirty: true,
                                        }
                                      : el,
                                  )
                                }
                                size="xs"
                                variant={selectedEl.fillColor === null ? "outline" : "primary"}
                              >
                                {selectedEl.fillColor === null ? "None" : "Solid"}
                              </Button>
                              {selectedEl.fillColor !== null ? (
                                <ColorField
                                  label="Shape fill color"
                                  onChange={(fillColor) =>
                                    updateSelectedElement(selectedEl.id, (el) =>
                                      el.kind === "shape"
                                        ? { ...el, fillColor, dirty: true, styleDirty: true }
                                        : el,
                                    )
                                  }
                                  value={selectedEl.fillColor}
                                />
                              ) : null}
                            </div>
                          </FieldRow>
                          {selectedEl.fillColor !== null ? (
                            <FieldRow label="Opacity">
                              <Slider
                                label="Fill opacity"
                                max={100}
                                min={5}
                                onChange={(fillOpacity) =>
                                  updateSelectedElement(selectedEl.id, (el) =>
                                    el.kind === "shape"
                                      ? { ...el, fillOpacity, dirty: true, styleDirty: true }
                                      : el,
                                  )
                                }
                                step={5}
                                unit="%"
                                value={selectedEl.fillOpacity}
                              />
                            </FieldRow>
                          ) : null}
                        </div>
                      </InspectorSection>
                    ) : null}

                    <BorderInspectorSection
                      border={selectedEl.border}
                      forcedEnabled={selectedEl.shapeKind === "line"}
                      onChange={(border) =>
                        updateSelectedElement(selectedEl.id, (el) =>
                          el.kind === "shape"
                            ? { ...el, border, dirty: true, styleDirty: true }
                            : el,
                        )
                      }
                    />

                    <EffectsInspectorSection
                      cornerRadius={selectedEl.cornerRadius}
                      onCornerRadiusChange={(cornerRadius) =>
                        updateSelectedElement(selectedEl.id, (el) =>
                          el.kind === "shape"
                            ? {
                                ...el,
                                cornerRadius,
                                shapeKind:
                                  cornerRadius > 0 && el.shapeKind === "rect"
                                    ? "roundRect"
                                    : cornerRadius === 0 && el.shapeKind === "roundRect"
                                      ? "rect"
                                      : el.shapeKind,
                                dirty: true,
                                styleDirty: true,
                              }
                            : el,
                        )
                      }
                      onShadowChange={(shadow) =>
                        updateSelectedElement(selectedEl.id, (el) =>
                          el.kind === "shape"
                            ? { ...el, shadow, dirty: true, styleDirty: true }
                            : el,
                        )
                      }
                      shadow={selectedEl.shadow}
                      showRadius={
                        selectedEl.shapeKind === "rect" || selectedEl.shapeKind === "roundRect"
                      }
                    />

                    <ArrangeInspectorSection
                      count={activeSlide?.elements.length ?? 0}
                      index={selectedElIndex}
                      onAlign={(align) => handleAlignElement(selectedEl.id, align)}
                      onLayer={(dir) => handleLayerChange(selectedEl.id, dir)}
                      onRotate={(rot) =>
                        updateSelectedElement(selectedEl.id, (el) => ({
                          ...el,
                          rot,
                          dirty: true,
                        }))
                      }
                      rot={selectedEl.rot}
                    />

                    <div className="space-y-1.5 p-4">
                      <Button
                        className="w-full"
                        data-testid="ppt-editor-duplicate-el"
                        onClick={() => handleDuplicateElement(selectedEl.id)}
                        size="sm"
                        variant="outline"
                      >
                        <Icon name="copy" />
                        Duplicate {selectedEl.shapeKind === "line" ? "line" : "shape"}
                      </Button>
                      <div className="grid grid-cols-2 gap-1.5">
                        <Tooltip content="Ctrl+C, then Ctrl+V on any slide or presentation">
                          <Button
                            className="w-full"
                            data-testid="ppt-editor-copy-el"
                            onClick={() => void handleCopyElement(selectedEl.id)}
                            size="sm"
                            variant="outline"
                          >
                            <Icon name="copy" />
                            <span className="truncate">Copy</span>
                          </Button>
                        </Tooltip>
                        <Tooltip content="Ctrl+Shift+C: copies only the look">
                          <Button
                            className="w-full"
                            data-testid="ppt-editor-copy-style"
                            onClick={() => handleCopyStyle(selectedEl.id)}
                            size="sm"
                            variant="outline"
                          >
                            <Icon name="palette" />
                            <span className="truncate">Copy style</span>
                          </Button>
                        </Tooltip>
                      </div>
                      {clipboardStyle ? (
                        <Tooltip content="Ctrl+Shift+V: keeps this element's own text and picture">
                          <Button
                            className="w-full"
                            data-testid="ppt-editor-paste-style"
                            onClick={() => handlePasteStyle(selectedEl.id)}
                            size="sm"
                            variant="outline"
                          >
                            <Icon name="paintbrush" />
                            <span className="truncate">Paste style</span>
                          </Button>
                        </Tooltip>
                      ) : null}
                      <Button
                        className="w-full"
                        data-testid="ppt-editor-delete-el"
                        onClick={() => handleDeleteElement(selectedEl.id)}
                        size="sm"
                        variant="danger"
                      >
                        <Icon name="remove" />
                        Delete {selectedEl.shapeKind === "line" ? "line" : "shape"}
                      </Button>
                    </div>
                  </>
                ) : selectedEl?.kind === "image" ? (
                  <>
                    <InspectorSection id="image-box" title="Image">
                      <div className="space-y-3 py-1">
                        <div className="overflow-hidden rounded border border-border bg-black/50 p-1">
                          <img
                            alt=""
                            className="mx-auto max-h-36 object-contain"
                            src={
                              selectedEl.dataUrl ??
                              (selectedEl.part && deckId ? deckPartUrl(deckId, selectedEl.part) : "")
                            }
                          />
                        </div>
                        <FieldRow label="Size">
                          <span className="text-xs tabular-nums text-muted-foreground">
                            {Math.round((selectedEl.w / deckWidth) * 100)}% ×{" "}
                            {Math.round((selectedEl.h / deckHeight) * 100)}%
                          </span>
                        </FieldRow>
                        <FieldRow label="Opacity">
                          <Slider
                            label="Image opacity"
                            max={100}
                            min={10}
                            onChange={(opacity) =>
                              updateSelectedElement(selectedEl.id, (el) =>
                                el.kind === "image"
                                  ? { ...el, opacity, dirty: true, styleDirty: true }
                                  : el,
                              )
                            }
                            step={5}
                            unit="%"
                            value={selectedEl.opacity ?? 100}
                          />
                        </FieldRow>
                        <Button
                          className="w-full"
                          data-testid="ppt-image-as-bg"
                          onClick={() => void handleUseImageAsBackground(selectedEl)}
                          size="xs"
                          variant="outline"
                        >
                          <Icon name="palette" />
                          Use as slide background
                        </Button>
                      </div>
                    </InspectorSection>

                    <BorderInspectorSection
                      border={selectedEl.border ?? null}
                      onChange={(border) =>
                        updateSelectedElement(selectedEl.id, (el) =>
                          el.kind === "image"
                            ? { ...el, border, dirty: true, styleDirty: true }
                            : el,
                        )
                      }
                    />

                    <EffectsInspectorSection
                      cornerRadius={selectedEl.cornerRadius ?? 0}
                      onCornerRadiusChange={(cornerRadius) =>
                        updateSelectedElement(selectedEl.id, (el) =>
                          el.kind === "image"
                            ? { ...el, cornerRadius, dirty: true, styleDirty: true }
                            : el,
                        )
                      }
                      onShadowChange={(shadow) =>
                        updateSelectedElement(selectedEl.id, (el) =>
                          el.kind === "image"
                            ? { ...el, shadow, dirty: true, styleDirty: true }
                            : el,
                        )
                      }
                      shadow={Boolean(selectedEl.shadow)}
                    />

                    <ArrangeInspectorSection
                      count={activeSlide?.elements.length ?? 0}
                      index={selectedElIndex}
                      onAlign={(align) => handleAlignElement(selectedEl.id, align)}
                      onLayer={(dir) => handleLayerChange(selectedEl.id, dir)}
                      onRotate={(rot) =>
                        updateSelectedElement(selectedEl.id, (el) => ({
                          ...el,
                          rot,
                          dirty: true,
                        }))
                      }
                      rot={selectedEl.rot}
                    />

                    <div className="space-y-1.5 p-4">
                      <Button
                        className="w-full"
                        data-testid="ppt-editor-duplicate-el"
                        onClick={() => handleDuplicateElement(selectedEl.id)}
                        size="sm"
                        variant="outline"
                      >
                        <Icon name="copy" />
                        Duplicate image
                      </Button>
                      <div className="grid grid-cols-2 gap-1.5">
                        <Tooltip content="Ctrl+C, then Ctrl+V on any slide or presentation">
                          <Button
                            className="w-full"
                            data-testid="ppt-editor-copy-el"
                            onClick={() => void handleCopyElement(selectedEl.id)}
                            size="sm"
                            variant="outline"
                          >
                            <Icon name="copy" />
                            <span className="truncate">Copy</span>
                          </Button>
                        </Tooltip>
                        <Tooltip content="Ctrl+Shift+C: copies only the look">
                          <Button
                            className="w-full"
                            data-testid="ppt-editor-copy-style"
                            onClick={() => handleCopyStyle(selectedEl.id)}
                            size="sm"
                            variant="outline"
                          >
                            <Icon name="palette" />
                            <span className="truncate">Copy style</span>
                          </Button>
                        </Tooltip>
                      </div>
                      {clipboardStyle ? (
                        <Tooltip content="Ctrl+Shift+V: keeps this element's own text and picture">
                          <Button
                            className="w-full"
                            data-testid="ppt-editor-paste-style"
                            onClick={() => handlePasteStyle(selectedEl.id)}
                            size="sm"
                            variant="outline"
                          >
                            <Icon name="paintbrush" />
                            <span className="truncate">Paste style</span>
                          </Button>
                        </Tooltip>
                      ) : null}
                      <Button
                        className="w-full"
                        data-testid="ppt-editor-delete-el"
                        onClick={() => handleDeleteElement(selectedEl.id)}
                        size="sm"
                        variant="danger"
                      >
                        <Icon name="remove" />
                        Delete image
                      </Button>
                    </div>
                  </>
                ) : activeSlide ? (
                  <>
                    {clipboardElement ? (
                      <div className="p-4 pb-0">
                        <Tooltip content="Ctrl+V: lands in the same place it was copied from">
                          <Button
                            className="w-full"
                            data-testid="ppt-editor-paste-el"
                            onClick={handlePasteElement}
                            size="sm"
                            variant="outline"
                          >
                            <Icon name="clipboard" />
                            <span className="truncate">Paste copied element</span>
                          </Button>
                        </Tooltip>
                      </div>
                    ) : null}
                    <InspectorSection id="slide-background" title="Slide background">
                      <div className="space-y-3 py-1" data-testid="ppt-editor-bg-section">
                        <div className="grid grid-cols-2 gap-1">
                          {activeSlide.sourcePart !== null ? (
                            <Button
                              onClick={() =>
                                updateActiveSlide((s) => ({
                                  ...s,
                                  backgroundOverride: { kind: "original" },
                                }))
                              }
                              size="xs"
                              variant={
                                activeSlide.backgroundOverride.kind === "original"
                                  ? "primary"
                                  : "outline"
                              }
                            >
                              Original
                            </Button>
                          ) : null}
                          <Button
                            data-testid="ppt-bg-mode-solid"
                            onClick={() =>
                              updateActiveSlide((s) => ({
                                ...s,
                                backgroundOverride: {
                                  kind: "solid",
                                  color:
                                    s.backgroundOverride.kind === "solid"
                                      ? s.backgroundOverride.color
                                      : "#0F172A",
                                },
                              }))
                            }
                            size="xs"
                            variant={
                              activeSlide.backgroundOverride.kind === "solid"
                                ? "primary"
                                : "outline"
                            }
                          >
                            Color
                          </Button>
                          <Button
                            data-testid="ppt-bg-mode-gradient"
                            onClick={() =>
                              updateActiveSlide((s) => ({
                                ...s,
                                backgroundOverride: {
                                  kind: "gradient",
                                  color1: initialGradientForSlide.color1,
                                  color2: initialGradientForSlide.color2,
                                  angle: initialGradientForSlide.angle,
                                },
                              }))
                            }
                            size="xs"
                            variant={
                              activeSlide.backgroundOverride.kind === "gradient"
                                ? "primary"
                                : "outline"
                            }
                          >
                            Gradient
                          </Button>
                          <Button
                            data-testid="ppt-bg-mode-image"
                            onClick={() => setMediaPickerTarget("background")}
                            size="xs"
                            variant={
                              activeSlide.backgroundOverride.kind === "image"
                                ? "primary"
                                : "outline"
                            }
                          >
                            Image…
                          </Button>
                        </div>

                        {activeSlide.backgroundOverride.kind === "solid" ? (
                          <>
                            <FieldRow label="Color">
                              <ColorField
                                label="Slide background color"
                                onChange={(color) =>
                                  updateActiveSlide((s) => ({
                                    ...s,
                                    backgroundOverride: { kind: "solid", color },
                                  }))
                                }
                                value={activeSlide.backgroundOverride.color}
                              />
                            </FieldRow>
                            <div className="flex flex-wrap gap-1.5">
                              {BG_SWATCHES.map((swatch) => (
                                <button
                                  aria-label={`Background color ${swatch}`}
                                  className="size-6 rounded border border-border transition-transform hover:scale-110"
                                  key={swatch}
                                  onClick={() =>
                                    updateActiveSlide((s) => ({
                                      ...s,
                                      backgroundOverride: { kind: "solid", color: swatch },
                                    }))
                                  }
                                  style={{ backgroundColor: swatch }}
                                  type="button"
                                />
                              ))}
                            </div>
                          </>
                        ) : null}

                        {activeSlide.backgroundOverride.kind === "gradient" ? (
                          <>
                            <FieldRow label="Color 1">
                              <ColorField
                                label="Gradient start color"
                                onChange={(color1) =>
                                  updateActiveSlide((s) =>
                                    s.backgroundOverride.kind === "gradient"
                                      ? {
                                          ...s,
                                          backgroundOverride: {
                                            ...s.backgroundOverride,
                                            color1,
                                          },
                                        }
                                      : s,
                                  )
                                }
                                value={activeSlide.backgroundOverride.color1}
                              />
                            </FieldRow>
                            <FieldRow label="Color 2">
                              <ColorField
                                label="Gradient end color"
                                onChange={(color2) =>
                                  updateActiveSlide((s) =>
                                    s.backgroundOverride.kind === "gradient"
                                      ? {
                                          ...s,
                                          backgroundOverride: {
                                            ...s.backgroundOverride,
                                            color2,
                                          },
                                        }
                                      : s,
                                  )
                                }
                                value={activeSlide.backgroundOverride.color2}
                              />
                            </FieldRow>
                            <FieldRow label="Angle">
                              <Slider
                                label="Gradient angle"
                                max={360}
                                min={0}
                                onChange={(angle) =>
                                  updateActiveSlide((s) =>
                                    s.backgroundOverride.kind === "gradient"
                                      ? {
                                          ...s,
                                          backgroundOverride: {
                                            ...s.backgroundOverride,
                                            angle,
                                          },
                                        }
                                      : s,
                                  )
                                }
                                step={15}
                                unit="°"
                                value={activeSlide.backgroundOverride.angle}
                              />
                            </FieldRow>
                            <div className="flex flex-wrap gap-1.5">
                              {GRADIENT_PRESETS.map((preset) => (
                                <button
                                  aria-label={`Gradient preset ${preset.label}`}
                                  className="size-6 rounded border border-border transition-transform hover:scale-110"
                                  key={preset.label}
                                  onClick={() =>
                                    updateActiveSlide((s) => ({
                                      ...s,
                                      backgroundOverride: {
                                        kind: "gradient",
                                        color1: preset.color1,
                                        color2: preset.color2,
                                        angle: preset.angle,
                                      },
                                    }))
                                  }
                                  style={{
                                    background: `linear-gradient(${(preset.angle + 90) % 360}deg, ${preset.color1}, ${preset.color2})`,
                                  }}
                                  title={preset.label}
                                  type="button"
                                />
                              ))}
                            </div>
                          </>
                        ) : null}

                        {activeSlide.backgroundOverride.kind === "image" ? (
                          <div className="space-y-2">
                            <div className="grid grid-cols-2 gap-1.5">
                              <Button
                                onClick={() => setMediaPickerTarget("background")}
                                size="xs"
                                variant="outline"
                              >
                                <Icon name="image" />
                                App Media…
                              </Button>
                              <Button
                                onClick={() => void handleBrowseComputerImage("background")}
                                size="xs"
                                variant="outline"
                              >
                                <Icon name="folderOpen" />
                                Computer…
                              </Button>
                            </div>
                            <FieldRow label="Tint overlay">
                              <div className="flex items-center gap-1.5">
                                <Button
                                  onClick={() =>
                                    updateActiveSlide((s) =>
                                      s.backgroundOverride.kind === "image"
                                        ? {
                                            ...s,
                                            backgroundOverride: {
                                              ...s.backgroundOverride,
                                              overlayColor: s.backgroundOverride.overlayColor
                                                ? null
                                                : "#000000",
                                              overlayOpacity: s.backgroundOverride.overlayColor
                                                ? 0
                                                : 40,
                                            },
                                          }
                                        : s,
                                    )
                                  }
                                  size="xs"
                                  variant={
                                    activeSlide.backgroundOverride.overlayColor ? "primary" : "outline"
                                  }
                                >
                                  {activeSlide.backgroundOverride.overlayColor ? "On" : "Off"}
                                </Button>
                                {activeSlide.backgroundOverride.overlayColor ? (
                                  <ColorField
                                    label="Overlay tint color"
                                    onChange={(overlayColor) =>
                                      updateActiveSlide((s) =>
                                        s.backgroundOverride.kind === "image"
                                          ? {
                                              ...s,
                                              backgroundOverride: {
                                                ...s.backgroundOverride,
                                                overlayColor,
                                              },
                                            }
                                          : s,
                                      )
                                    }
                                    value={activeSlide.backgroundOverride.overlayColor}
                                  />
                                ) : null}
                              </div>
                            </FieldRow>
                            {activeSlide.backgroundOverride.overlayColor ? (
                              <FieldRow label="Tint opacity">
                                <Slider
                                  label="Tint opacity"
                                  max={85}
                                  min={10}
                                  onChange={(overlayOpacity) =>
                                    updateActiveSlide((s) =>
                                      s.backgroundOverride.kind === "image"
                                        ? {
                                            ...s,
                                            backgroundOverride: {
                                              ...s.backgroundOverride,
                                              overlayOpacity,
                                            },
                                          }
                                        : s,
                                    )
                                  }
                                  step={5}
                                  unit="%"
                                  value={activeSlide.backgroundOverride.overlayOpacity ?? 40}
                                />
                              </FieldRow>
                            ) : null}
                          </div>
                        ) : null}

                        {slides.length > 1 && activeSlide.backgroundOverride.kind !== "original" ? (
                          <Button
                            className="w-full"
                            data-testid="ppt-bg-apply-all"
                            onClick={handleApplyBackgroundToAll}
                            size="xs"
                            variant="outline"
                          >
                            Apply background to all slides
                          </Button>
                        ) : null}
                      </div>
                    </InspectorSection>

                  </>
                ) : null}
              </Inspector>
            </div>
          )}
          {/* The check's camera (owner, 2026-12-19): each slide the AI just built, drawn large on top of the editor
              while it is photographed for the AI to look at. The operator sees what is being checked. */}
          {reviewShot ? (
            <div
              aria-live="polite"
              className="fixed inset-0 z-[300] flex flex-col items-center justify-center gap-3 bg-background"
              data-testid="ppt-ai-review"
            >
              <span className="text-sm font-semibold text-foreground">
                Checking slide {reviewShot.step} of {reviewShot.of}…
              </span>
              <div
                className="w-[min(768px,90vw)] overflow-hidden"
                ref={reviewBoxRef}
                style={{ aspectRatio: `${deckWidth} / ${deckHeight}` }}
              >
                <SlideCanvas
                  deckHeight={deckHeight}
                  deckId={deckId}
                  deckWidth={deckWidth}
                  editingTextId={null}
                  interactive={false}
                  selectedElementId={null}
                  slide={reviewShot.slide}
                />
              </div>
              <span className="text-xs text-muted-foreground">The AI looks at each new slide before it goes into your deck.</span>
            </div>
          ) : null}
        </div>
      </Modal>

      <PresentationTemplateGallery
        deckHeight={deckHeight}
        deckWidth={deckWidth}
        mode={templateGalleryMode ?? "insert"}
        onClose={() => setTemplateGalleryMode(null)}
        onInsertSingleSlide={(tpl, spec) => handleInsertTemplateSlides(tpl, [spec])}
        onStartBlank={() => {
          setActiveTemplateId(null);
          setTemplateGalleryMode(null);
        }}
        onUseTemplate={(tpl, specs) => {
          if (templateGalleryMode === "startup") {
            handleApplyTemplateStartup(tpl, specs);
          } else {
            handleInsertTemplateSlides(tpl, specs);
          }
        }}
        open={templateGalleryMode !== null}
      />

      <EditorMediaPickerModal
        onBrowseComputer={() => {
          if (mediaPickerTarget) {
            void handleBrowseComputerImage(mediaPickerTarget);
          }
        }}
        onClose={() => setMediaPickerTarget(null)}
        onSelectPath={(filePath) => {
          if (mediaPickerTarget) {
            void handleSelectMediaPath(filePath, mediaPickerTarget);
          }
        }}
        open={mediaPickerTarget !== null}
        title={
          mediaPickerTarget === "background" ? "Choose Slide Background Image" : "Insert Image"
        }
      />

      <ConfirmModal
        confirmLabel="Discard changes"
        danger
        description="You have unsaved changes in this presentation."
        onConfirm={() => {
          setDiscardConfirmOpen(false);
          onOpenChange(false);
        }}
        onOpenChange={setDiscardConfirmOpen}
        onSave={async () => {
          const ok = await performSave(false);
          if (ok) onOpenChange(false);
          return ok;
        }}
        open={discardConfirmOpen}
        saveLabel="Save & close"
        title="Unsaved changes"
      />
    </>
  );
}

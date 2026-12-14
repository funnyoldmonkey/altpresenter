import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { ConfirmModal, Modal, ModalTitle } from "@renderer/components/shared/modal";
import { LiveIndicator } from "@renderer/components/shared/editor-screen/LiveIndicator";
import { SlideView } from "@renderer/components/shared/slide-view/SlideView";
import {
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
  Textarea,
  Tooltip,
} from "@renderer/components/ui";
import { api } from "@renderer/lib/api";
import { cn, describeError } from "@renderer/lib/utils";
import { toast } from "@renderer/lib/toast";
import { holdUnsavedEditor, useUiStore } from "@renderer/stores/ui.store";
import { useSettingsStore } from "@renderer/stores/settings.store";
import { getLlmModelMeta, OPENROUTER_DISPLAY_NAME } from "@shared/types/llm";
import { applyPresentationAiOperations, summarizeDeckForAi } from "@shared/llm-presentation-ops";
import type { DeckDTO } from "@shared/types/deck";
import type {
  DeckEditorSlidePayload,
  EditableDeck,
  EditableElement,
  EditableImageElement,
  EditableSlide,
  EditableSlideBackground,
  EditableTextElement,
} from "@shared/types/deck-editor";
import type { MediaAsset } from "@shared/types/media";
import type { SlideModel } from "@shared/types/slide-model";
import { deckPartUrl } from "@shared/urls";

const DEFAULT_WIDTH_EMU = 12192000;
const DEFAULT_HEIGHT_EMU = 6858000;
const MIN_BOX_EMU = 300000;
const MAX_UNDO = 50;

const FONT_OPTIONS = [
  "Arial",
  "Calibri",
  "Segoe UI",
  "Montserrat",
  "Open Sans",
  "Georgia",
  "Times New Roman",
  "Verdana",
  "Courier New",
];

const BG_SWATCHES = ["#0F172A", "#000000", "#1E293B", "#172554", "#3F1D2B", "#FFFFFF"];

let uidCounter = 1;
function nextUid(prefix: string): string {
  uidCounter += 1;
  return `${prefix}-${Date.now()}-${uidCounter}`;
}

function createEmptyBaseModel(width: number, height: number, bg: EditableSlideBackground): SlideModel {
  return {
    width,
    height,
    background:
      bg.kind === "solid"
        ? { kind: "solid", color: bg.color }
        : bg.kind === "image"
          ? {
              kind: "image",
              image: { part: bg.dataUrl, crop: null, fill: null, alpha: 1, effects: [] },
              mode: "stretch",
            }
          : { kind: "solid", color: "#0F172A" },
    elements: [],
    fonts: [],
  };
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

function cloneSlide(slide: EditableSlide): EditableSlide {
  return {
    ...slide,
    uid: nextUid("slide"),
    elements: slide.elements.map((el) => ({
      ...el,
      id: nextUid("el"),
    })),
    deletedXmlIds: [...slide.deletedXmlIds],
    backgroundOverride: { ...slide.backgroundOverride },
  };
}

function toSlidePayloads(slides: readonly EditableSlide[]): DeckEditorSlidePayload[] {
  return slides.map((s) => ({
    uid: s.uid,
    sourcePart: s.sourcePart,
    elements: s.elements,
    deletedXmlIds: s.deletedXmlIds,
    backgroundOverride: s.backgroundOverride,
  }));
}

type EditorSnapshot = {
  title: string;
  slides: EditableSlide[];
};

type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

const HANDLE_CURSORS: Record<ResizeHandle, string> = {
  nw: "nwse-resize",
  n: "ns-resize",
  ne: "nesw-resize",
  e: "ew-resize",
  se: "nwse-resize",
  s: "ns-resize",
  sw: "nesw-resize",
  w: "ew-resize",
};

const HANDLE_POSITIONS: Record<ResizeHandle, string> = {
  nw: "-left-1.5 -top-1.5",
  n: "left-1/2 -top-1.5 -translate-x-1/2",
  ne: "-right-1.5 -top-1.5",
  e: "-right-1.5 top-1/2 -translate-y-1/2",
  se: "-bottom-1.5 -right-1.5",
  s: "-bottom-1.5 left-1/2 -translate-x-1/2",
  sw: "-bottom-1.5 -left-1.5",
  w: "-left-1.5 top-1/2 -translate-y-1/2",
};

type SlideCanvasProps = {
  deckId: number | null;
  deckWidth: number;
  deckHeight: number;
  slide: EditableSlide;
  interactive: boolean;
  selectedElementId: string | null;
  editingTextId: string | null;
  onSelectElement?: (id: string | null) => void;
  onStartEditText?: (id: string) => void;
  onStopEditText?: () => void;
  onLiveTextChange?: (id: string, text: string) => void;
  onBeginGeometryDrag?: () => void;
  onLiveGeometryChange?: (id: string, frame: { x: number; y: number; w: number; h: number }) => void;
  onCommitGeometryDrag?: () => void;
};

function SlideCanvas({
  deckId,
  deckWidth,
  deckHeight,
  slide,
  interactive,
  selectedElementId,
  editingTextId,
  onSelectElement,
  onStartEditText,
  onStopEditText,
  onLiveTextChange,
  onBeginGeometryDrag,
  onLiveGeometryChange,
  onCommitGeometryDrag,
}: SlideCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  const resolvePart = useCallback(
    (part: string) => {
      if (part.startsWith("data:") || part.startsWith("blob:")) return part;
      return deckId ? deckPartUrl(deckId, part) : part;
    },
    [deckId],
  );

  // Build filtered SlideModel hiding deleted/dirty elements and applying background override
  const computedModel = useMemo<SlideModel>(() => {
    const hiddenIdx = new Set<number>();
    for (const el of slide.elements) {
      if (el.dirty && el.sourceElementIndex !== null) {
        hiddenIdx.add(el.sourceElementIndex);
      }
    }
    const deletedSet = new Set(slide.deletedXmlIds);
    const filteredElements = slide.baseModel.elements.filter((el, idx) => {
      if (hiddenIdx.has(idx)) return false;
      if ((el.kind === "shape" || el.kind === "picture") && el.sourceId && deletedSet.has(el.sourceId)) {
        return false;
      }
      return true;
    });
    const bg: SlideModel["background"] =
      slide.backgroundOverride.kind === "solid"
        ? { kind: "solid", color: slide.backgroundOverride.color }
        : slide.backgroundOverride.kind === "image"
          ? {
              kind: "image",
              image: {
                part: slide.backgroundOverride.dataUrl,
                crop: null,
                fill: null,
                alpha: 1,
                effects: [],
              },
              mode: "stretch",
            }
          : slide.baseModel.background;

    return {
      ...slide.baseModel,
      width: deckWidth,
      height: deckHeight,
      background: bg,
      elements: filteredElements,
    };
  }, [deckHeight, deckWidth, slide.backgroundOverride, slide.baseModel, slide.deletedXmlIds, slide.elements]);

  function startPointerOp(
    e: ReactPointerEvent<HTMLElement>,
    el: EditableElement,
    mode: "move" | ResizeHandle,
  ) {
    if (!interactive) return;
    e.stopPropagation();
    onSelectElement?.(el.id);

    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const orig = { x: el.x, y: el.y, w: el.w, h: el.h };
    let moved = false;

    const onPointerMove = (ev: PointerEvent) => {
      const dxPx = ev.clientX - startClientX;
      const dyPx = ev.clientY - startClientY;
      if (!moved && Math.hypot(dxPx, dyPx) < 3) return;
      if (!moved) {
        moved = true;
        onBeginGeometryDrag?.();
      }
      const dxEmu = Math.round((dxPx / rect.width) * deckWidth);
      const dyEmu = Math.round((dyPx / rect.height) * deckHeight);

      if (mode === "move") {
        onLiveGeometryChange?.(el.id, {
          x: orig.x + dxEmu,
          y: orig.y + dyEmu,
          w: orig.w,
          h: orig.h,
        });
        return;
      }

      let { x, y, w, h } = orig;
      if (mode.includes("w")) {
        const nextW = Math.max(MIN_BOX_EMU, orig.w - dxEmu);
        x = orig.x + (orig.w - nextW);
        w = nextW;
      } else if (mode.includes("e")) {
        w = Math.max(MIN_BOX_EMU, orig.w + dxEmu);
      }
      if (mode.includes("n")) {
        const nextH = Math.max(MIN_BOX_EMU, orig.h - dyEmu);
        y = orig.y + (orig.h - nextH);
        h = nextH;
      } else if (mode.includes("s")) {
        h = Math.max(MIN_BOX_EMU, orig.h + dyEmu);
      }
      onLiveGeometryChange?.(el.id, { x, y, w, h });
    };

    const onPointerUp = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      if (moved) onCommitGeometryDrag?.();
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
  }

  return (
    <div
      className="relative select-none overflow-hidden rounded-sm bg-black shadow-lg"
      onPointerDown={(e) => {
        if (!interactive) return;
        if (e.target === e.currentTarget) {
          onSelectElement?.(null);
          onStopEditText?.();
        }
      }}
      ref={containerRef}
      style={{
        position: "relative",
        width: "100%",
        aspectRatio: `${deckWidth} / ${deckHeight}`,
        containerType: "size",
      }}
    >
      <div className="pointer-events-none absolute inset-0">
        <SlideView model={computedModel} resolve={resolvePart} />
      </div>

      {/* Overlay for dirty/new elements (even in thumbnails!) + interactive handles in main canvas */}
      <div
        className={cn("absolute inset-0", interactive ? "pointer-events-auto" : "pointer-events-none")}
        onPointerDown={() => {
          if (!interactive) return;
          onSelectElement?.(null);
          onStopEditText?.();
        }}
      >
        {slide.elements.map((el) => {
          const left = `${(el.x / deckWidth) * 100}%`;
          const top = `${(el.y / deckHeight) * 100}%`;
          const width = `${(el.w / deckWidth) * 100}%`;
          const height = `${(el.h / deckHeight) * 100}%`;
          const isSelected = interactive && selectedElementId === el.id;
          const isEditingThisText = interactive && editingTextId === el.id && el.kind === "text";
          const shouldRenderOverlayVisual = el.dirty || el.xmlId === null;

          const textAlignCss = el.kind === "text" ? (el.align === "ctr" ? "center" : el.align === "r" ? "right" : "left") : "left";
          const justifyCss = el.kind === "text" ? (el.valign === "ctr" ? "center" : el.valign === "b" ? "flex-end" : "flex-start") : "flex-start";
          const fontCqw = el.kind === "text" ? `${((el.fontSize * 12700) / deckWidth) * 100}cqw` : undefined;

          return (
            <div
              data-testid={interactive ? `ppt-canvas-el-${el.kind}` : undefined}
              key={el.id}
              onDoubleClick={(e) => {
                if (!interactive || el.kind !== "text") return;
                e.stopPropagation();
                onSelectElement?.(el.id);
                onStartEditText?.(el.id);
              }}
              onPointerDown={(e) => {
                if (!interactive || isEditingThisText) return;
                startPointerOp(e, el, "move");
              }}
              style={{
                position: "absolute",
                left,
                top,
                width,
                height,
                transform: el.rot ? `rotate(${el.rot}deg)` : undefined,
                cursor: interactive ? (isEditingThisText ? "text" : "move") : "default",
              }}
              className={cn(
                "group box-border",
                interactive &&
                  !isSelected &&
                  "hover:outline hover:outline-1 hover:outline-dashed hover:outline-sky-400/70",
                isSelected && "outline outline-2 outline-accent ring-1 ring-white/40",
              )}
            >
              {shouldRenderOverlayVisual && el.kind === "text" ? (
                <div
                  style={{
                    width: "100%",
                    height: "100%",
                    backgroundColor: el.fillColor ?? "transparent",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: justifyCss,
                    padding: `${(45720 / deckWidth) * 100}cqw ${(91440 / deckWidth) * 100}cqw`,
                    overflow: "hidden",
                  }}
                >
                  {isEditingThisText ? (
                    <textarea
                      className="h-full w-full resize-none border-0 bg-transparent p-0 outline-none"
                      onBlur={() => onStopEditText?.()}
                      onChange={(e) => onLiveTextChange?.(el.id, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          e.stopPropagation();
                          onStopEditText?.();
                        }
                      }}
                      onPointerDown={(e) => e.stopPropagation()}
                      ref={(node) => {
                        if (node && document.activeElement !== node) {
                          node.focus();
                        }
                      }}
                      style={{
                        fontFamily: el.fontFamily,
                        fontSize: fontCqw,
                        fontWeight: el.bold ? 700 : 400,
                        fontStyle: el.italic ? "italic" : "normal",
                        textDecoration: el.underline ? "underline" : "none",
                        color: el.color,
                        textAlign: textAlignCss,
                        lineHeight: 1.2,
                      }}
                      value={el.text}
                    />
                  ) : (
                    <div
                      style={{
                        fontFamily: el.fontFamily,
                        fontSize: fontCqw,
                        fontWeight: el.bold ? 700 : 400,
                        fontStyle: el.italic ? "italic" : "normal",
                        textDecoration: el.underline ? "underline" : "none",
                        color: el.color,
                        textAlign: textAlignCss,
                        lineHeight: 1.2,
                        whiteSpace: "pre-wrap",
                        wordBreak: "break-word",
                      }}
                    >
                      {el.text}
                    </div>
                  )}
                </div>
              ) : null}

              {shouldRenderOverlayVisual && el.kind === "image" ? (
                <img
                  alt=""
                  className="pointer-events-none h-full w-full object-fill"
                  src={el.dataUrl ?? (el.part ? resolvePart(el.part) : "")}
                />
              ) : null}

              {isSelected && !isEditingThisText
                ? (Object.keys(HANDLE_POSITIONS) as ResizeHandle[]).map((handle) => (
                    <div
                      key={handle}
                      onPointerDown={(e) => startPointerOp(e, el, handle)}
                      style={{ cursor: HANDLE_CURSORS[handle] }}
                      className={cn(
                        "absolute z-10 size-2.5 rounded-xs border border-slate-900 bg-white shadow",
                        HANDLE_POSITIONS[handle],
                      )}
                    />
                  ))
                : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export type PresentationEditorModalProps = {
  open: boolean;
  /** `null` when creating a new presentation from scratch. */
  assetId: number | null;
  /** Target linked folder/subfolder (or `null` for default Presentations folder) when saving new/copy. */
  folderPath: string | null;
  onOpenChange: (open: boolean) => void;
  onSaved: (result: { asset: MediaAsset; deck: DeckDTO; isNewOrCopy: boolean }) => void;
};

export function PresentationEditorModal({
  open,
  assetId,
  folderPath,
  onOpenChange,
  onSaved,
}: PresentationEditorModalProps) {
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
  const [aiPanelOpen, setAiPanelOpen] = useState(true);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiRunning, setAiRunning] = useState(false);
  const [aiFeedback, setAiFeedback] = useState<
    | { kind: "applied"; message: string; changedCount: number }
    | { kind: "refused"; message: string }
    | { kind: "error"; message: string }
    | null
  >(null);

  const llmProvider = useSettingsStore((s) => s.settings["llm.provider"]);
  const llmApiKey = useSettingsStore((s) => s.settings["llm.apiKey"]);
  const openrouterApiKey = useSettingsStore((s) => s.settings["llm.openrouterApiKey"]);
  const llmModelId = useSettingsStore((s) => s.settings["llm.model"]);
  const hasGeminiKey = Boolean(llmApiKey && llmApiKey.trim());
  const hasOpenRouterKey = Boolean(openrouterApiKey && openrouterApiKey.trim());
  const hasLlmKey = hasGeminiKey || hasOpenRouterKey;
  const bothLlmProvidersConfigured = hasGeminiKey && hasOpenRouterKey;
  const geminiModelMeta = getLlmModelMeta(llmModelId);
  const primaryDisplayName =
    llmProvider === "openrouter"
      ? hasOpenRouterKey
        ? OPENROUTER_DISPLAY_NAME
        : geminiModelMeta.displayName
      : hasGeminiKey
        ? geminiModelMeta.displayName
        : OPENROUTER_DISPLAY_NAME;
  const fallbackDisplayName =
    primaryDisplayName === OPENROUTER_DISPLAY_NAME ? geminiModelMeta.displayName : OPENROUTER_DISPLAY_NAME;
  const openSettings = useUiStore((s) => s.openSettings);
  const settingsOpen = useUiStore((s) => s.settingsSection !== null);

  const dragSnapshotRef = useRef<EditorSnapshot | null>(null);
  const textBatchTimerRef = useRef<number | null>(null);
  const lastTextUndoAtRef = useRef<number>(0);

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
  };

  useEffect(() => (open && dirty ? holdUnsavedEditor() : undefined), [dirty, open]);

  // Load or initialize new presentation when opened
  useEffect(() => {
    if (!open) return;
    let canceled = false;
    setLoadError(null);
    setSelectedElId(null);
    setEditingTextId(null);
    setPast([]);
    setFuture([]);
    setDiscardConfirmOpen(false);
    setAiPanelOpen(true);
    setAiPrompt("");
    setAiRunning(false);
    setAiFeedback(null);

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
      return;
    }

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
  }, [assetId, open]);

  const activeSlide = slides[activeSlideIdx] ?? slides[0] ?? null;
  const selectedEl =
    activeSlide?.elements.find((e) => e.id === selectedElId) ?? null;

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

  function handleAddSlide() {
    if (!activeSlide) return;
    const bg: EditableSlideBackground =
      activeSlide.backgroundOverride.kind === "solid"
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
      x: Math.round(deckWidth * 0.15),
      y: Math.round(deckHeight * (0.54 + (activeSlide.elements.length % 3) * 0.05)),
      w: Math.round(deckWidth * 0.7),
      h: Math.round(deckHeight * 0.22),
      rot: 0,
      text: "New Text",
      fontFamily: "Arial",
      fontSize: 32,
      bold: false,
      italic: false,
      underline: false,
      color: "#FFFFFF",
      align: "ctr",
      valign: "ctr",
      fillColor: null,
    };
    updateActiveSlide((s) => ({ ...s, elements: [...s.elements, newEl] }));
    setSelectedElId(newEl.id);
    setEditingTextId(null);
  }

  async function handleAddImage() {
    const picked = await api.deckEditor.pickImage();
    if (!picked) return;
    const targetW = Math.round(deckWidth * 0.45);
    const ratio = picked.width > 0 && picked.height > 0 ? picked.height / picked.width : 0.75;
    const targetH = Math.min(Math.round(deckHeight * 0.8), Math.max(MIN_BOX_EMU, Math.round(targetW * ratio)));
    const newEl: EditableImageElement = {
      id: nextUid("el"),
      kind: "image",
      xmlId: null,
      sourceElementIndex: null,
      dirty: true,
      x: Math.round((deckWidth - targetW) / 2),
      y: Math.round((deckHeight - targetH) / 2),
      w: targetW,
      h: targetH,
      rot: 0,
      part: null,
      dataUrl: picked.dataUrl,
      mimeExt: picked.mimeExt,
    };
    updateActiveSlide((s) => ({ ...s, elements: [...s.elements, newEl] }));
    setSelectedElId(newEl.id);
    setEditingTextId(null);
  }

  async function handlePickBackgroundImage() {
    const picked = await api.deckEditor.pickImage();
    if (!picked) return;
    updateActiveSlide((s) => ({
      ...s,
      backgroundOverride: { kind: "image", dataUrl: picked.dataUrl, mimeExt: picked.mimeExt },
    }));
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

  const performSave = useCallback(
    async (saveAsCopy = false): Promise<boolean> => {
      if (stateRef.current.saving || aiRunning || loading || loadError) return false;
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
    [aiRunning, currentAssetId, deckHeight, deckWidth, folderPath, loadError, loading, onSaved],
  );

  function requestClose() {
    if (dirty) {
      setDiscardConfirmOpen(true);
      return;
    }
    onOpenChange(false);
  }

  async function handleAiGenerate(): Promise<void> {
    const trimmed = aiPrompt.trim();
    if (!trimmed || aiRunning || !hasLlmKey) return;
    setAiRunning(true);
    setAiFeedback(null);
    setEditingTextId(null);

    try {
      const response = await api.llm.generatePresentation({
        prompt: trimmed,
        title: stateRef.current.title,
        isNewDeck: currentAssetId === null,
        activeSlideIndex: stateRef.current.activeSlideIdx,
        slides: summarizeDeckForAi(stateRef.current.slides, deckWidth, deckHeight),
      });

      if (response.refused) {
        setAiFeedback({ kind: "refused", message: response.message });
        return;
      }

      if (response.operations.length === 0) {
        setAiFeedback({ kind: "applied", message: response.message, changedCount: 0 });
        return;
      }

      const applied = applyPresentationAiOperations({
        title: stateRef.current.title,
        slides: stateRef.current.slides,
        activeSlideIdx: stateRef.current.activeSlideIdx,
        deckWidth,
        deckHeight,
        isExistingDeck: currentAssetId !== null,
        operations: response.operations,
        makeUid: nextUid,
      });

      if (applied.changedCount > 0) {
        pushHistory();
        setTitle(applied.title);
        setSlides(applied.slides);
        setActiveSlideIdx(applied.activeSlideIdx);
        setSelectedElId(null);
        setEditingTextId(null);
      }

      setAiPrompt("");
      const feedbackMsg = response.usedFallback
        ? `${response.message} (Switched automatically to ${response.modelDisplayName})`
        : response.message;
      setAiFeedback({
        kind: "applied",
        message: feedbackMsg,
        changedCount: applied.changedCount,
      });
    } catch (error) {
      setAiFeedback({
        kind: "error",
        message: describeError(error, "Could not generate presentation changes."),
      });
    } finally {
      setAiRunning(false);
    }
  }

  // Global keyboard shortcuts inside the editor
  useEffect(() => {
    if (!open || settingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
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
      if ((e.key === "Delete" || e.key === "Backspace") && !isTyping && stateRef.current.selectedElId) {
        e.preventDefault();
        handleDeleteElement(stateRef.current.selectedElId);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleDeleteElement, handleRedo, handleUndo, open, performSave, settingsOpen]);

  const fontOptions = useMemo(() => {
    const fonts = new Set(FONT_OPTIONS);
    if (selectedEl?.kind === "text" && selectedEl.fontFamily) {
      fonts.add(selectedEl.fontFamily);
    }
    return [...fonts].map((f) => ({ label: f, value: f }));
  }, [selectedEl]);

  return (
    <>
      <Modal
        onOpenChange={(next) => {
          if (!next) requestClose();
        }}
        open={open}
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
              <Button
                data-testid="ppt-editor-add-text"
                disabled={loading || !!loadError || !activeSlide}
                onClick={handleAddTextBox}
                size="sm"
                variant="outline"
              >
                <Icon name="text" />
                Add text
              </Button>
              <Button
                data-testid="ppt-editor-add-image"
                disabled={loading || !!loadError || !activeSlide || aiRunning}
                onClick={() => void handleAddImage()}
                size="sm"
                variant="outline"
              >
                <Icon name="image" />
                Add image
              </Button>
              <Button
                aria-pressed={aiPanelOpen}
                data-testid="ppt-editor-ai-toggle"
                disabled={loading || !!loadError}
                onClick={() => setAiPanelOpen((v) => !v)}
                size="sm"
                variant={aiPanelOpen ? "primary" : "outline"}
              >
                <Icon name="sparkles" />
                AI
              </Button>
              <span aria-hidden="true" className="mx-1 h-5 w-px bg-border" />
              {currentAssetId !== null ? (
                <Button
                  data-testid="ppt-editor-save-copy"
                  disabled={saving || aiRunning || loading || !!loadError}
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
                disabled={loading || !!loadError || aiRunning || (!dirty && currentAssetId !== null)}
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
                          className="block w-full cursor-pointer text-left focus-ring rounded-xs"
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

              {/* Center stage + AI slide builder bar */}
              <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
                <main
                  className="flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-card p-6"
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
                          interactive={!aiRunning}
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
                </main>

                {aiPanelOpen ? (
                  <section
                    aria-label="AI Slide Builder"
                    className="shrink-0 border-t border-border bg-surface px-4 py-2.5"
                    data-testid="ppt-editor-ai-bar"
                  >
                    {aiRunning ? (
                      <div
                        className="mb-2 flex items-center gap-2 rounded-md border border-accent/40 bg-accent/10 px-3 py-1.5 text-xs text-foreground"
                        data-testid="ppt-editor-ai-thinking"
                      >
                        <Icon className="size-3.5 animate-spin text-accent-ink" name="spinner" />
                        <span>
                          Thinking &amp; building slides with {primaryDisplayName}
                          {bothLlmProvidersConfigured ? ` (${fallbackDisplayName} ready as backup)` : ""}…
                        </span>
                      </div>
                    ) : aiFeedback ? (
                      <div
                        className={cn(
                          "mb-2 flex items-center justify-between gap-2 rounded-md border px-3 py-1.5 text-xs",
                          aiFeedback.kind === "error"
                            ? "border-danger/40 bg-danger/10 text-danger-ink"
                            : aiFeedback.kind === "refused"
                              ? "border-amber-500/40 bg-amber-500/10 text-amber-200"
                              : "border-accent/40 bg-accent/10 text-foreground",
                        )}
                        data-testid="ppt-editor-ai-feedback"
                      >
                        <span className="min-w-0 flex-1 truncate" title={aiFeedback.message}>
                          {aiFeedback.message}
                        </span>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {aiFeedback.kind === "applied" && aiFeedback.changedCount > 0 && past.length > 0 ? (
                            <Button
                              data-testid="ppt-editor-ai-undo"
                              onClick={() => {
                                handleUndo();
                                setAiFeedback(null);
                              }}
                              size="xs"
                              variant="outline"
                            >
                              Undo AI changes
                            </Button>
                          ) : null}
                          <IconButton
                            aria-label="Dismiss AI message"
                            className="size-5"
                            onClick={() => setAiFeedback(null)}
                            size="xs"
                            variant="ghost"
                          >
                            <Icon className="size-3" name="close" />
                          </IconButton>
                        </div>
                      </div>
                    ) : null}

                    {hasLlmKey ? (
                      <div className="flex items-center gap-2">
                        <span
                          className="inline-flex shrink-0 items-center gap-1 rounded border border-border bg-background px-2 py-1 text-2xs font-medium text-muted-foreground"
                          title={
                            bothLlmProvidersConfigured
                              ? `Primary: ${primaryDisplayName} · Automatic backup: ${fallbackDisplayName}`
                              : `Using ${primaryDisplayName}`
                          }
                        >
                          <Icon className="size-3 text-accent-ink" name="sparkles" />
                          {primaryDisplayName}
                        </span>
                        <Input
                          aria-label="AI presentation prompt"
                          className="h-8 flex-1 text-xs"
                          data-testid="ppt-editor-ai-prompt"
                          disabled={aiRunning}
                          onChange={(e) => setAiPrompt(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && !e.shiftKey && aiPrompt.trim()) {
                              e.preventDefault();
                              void handleAiGenerate();
                            }
                          }}
                          placeholder="Describe slides to create or edit (e.g. 'Create a 4-slide Sunday welcome presentation')…"
                          value={aiPrompt}
                        />
                        <Button
                          data-testid="ppt-editor-ai-send"
                          disabled={aiRunning || !aiPrompt.trim()}
                          loading={aiRunning}
                          loadingLabel="Working…"
                          onClick={() => void handleAiGenerate()}
                          size="sm"
                          variant="primary"
                        >
                          <Icon name="sparkles" />
                          Generate
                        </Button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1.5">
                          <Icon className="size-3.5 text-accent-ink" name="sparkles" />
                          Add a Google AI Studio or OpenRouter API key to generate or edit slides with AI.
                        </span>
                        <Button
                          data-testid="ppt-editor-ai-open-settings"
                          onClick={() => openSettings("llm")}
                          size="xs"
                          variant="outline"
                        >
                          Open LLM API Settings
                        </Button>
                      </div>
                    )}
                  </section>
                ) : null}
              </div>

              {/* Right inspector */}
              <Inspector id="presentation-editor" label="Presentation inspector">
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
                                  ? { ...el, underline: !el.underline, dirty: true, textDirty: true }
                                  : el,
                              )
                            }
                            size="sm"
                            toggled={selectedEl.underline}
                            variant="outline"
                          >
                            <Icon name="underline" />
                          </IconButton>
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
                    </InspectorSection>

                    <div className="p-4">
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
                      </div>
                    </InspectorSection>
                    <div className="p-4">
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
                    <InspectorSection id="slide-background" title="Slide background">
                      <div className="space-y-3 py-1" data-testid="ppt-editor-bg-section">
                        <div className="grid grid-cols-3 gap-1">
                          <Button
                            disabled={activeSlide.sourcePart === null}
                            onClick={() =>
                              updateActiveSlide((s) => ({
                                ...s,
                                backgroundOverride: { kind: "original" },
                              }))
                            }
                            size="xs"
                            variant={
                              activeSlide.backgroundOverride.kind === "original" ? "primary" : "outline"
                            }
                          >
                            Original
                          </Button>
                          <Button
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
                              activeSlide.backgroundOverride.kind === "solid" ? "primary" : "outline"
                            }
                          >
                            Color
                          </Button>
                          <Button
                            onClick={() => void handlePickBackgroundImage()}
                            size="xs"
                            variant={
                              activeSlide.backgroundOverride.kind === "image" ? "primary" : "outline"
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

                        {activeSlide.backgroundOverride.kind === "image" ? (
                          <Button
                            className="w-full"
                            onClick={() => void handlePickBackgroundImage()}
                            size="sm"
                            variant="outline"
                          >
                            <Icon name="image" />
                            Change background image
                          </Button>
                        ) : null}
                      </div>
                    </InspectorSection>

                    <InspectorSection id="slide-actions" title="Slide actions">
                      <div className="flex flex-col gap-1.5 py-1">
                        <Button onClick={handleAddTextBox} size="sm" variant="outline">
                          <Icon name="text" />
                          Add text box
                        </Button>
                        <Button onClick={() => void handleAddImage()} size="sm" variant="outline">
                          <Icon name="image" />
                          Add image
                        </Button>
                        <Button onClick={() => handleDuplicateSlide()} size="sm" variant="outline">
                          <Icon name="copy" />
                          Duplicate slide
                        </Button>
                        <Button
                          disabled={slides.length <= 1}
                          onClick={() => handleDeleteSlide()}
                          size="sm"
                          variant="danger"
                        >
                          <Icon name="remove" />
                          Delete slide
                        </Button>
                      </div>
                    </InspectorSection>
                  </>
                ) : null}
              </Inspector>
            </div>
          )}
        </div>
      </Modal>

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

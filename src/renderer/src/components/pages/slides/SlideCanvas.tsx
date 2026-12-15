import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { SlideView } from "@renderer/components/shared/slide-view/SlideView";
import { cn } from "@renderer/lib/utils";
import type {
  EditableBorder,
  EditableElement,
  EditableSlide,
} from "@shared/types/deck-editor";
import type { SlideModel } from "@shared/types/slide-model";
import { deckPartUrl } from "@shared/urls";

const MIN_BOX_EMU = 300000;
const MIN_LINE_HIT_EMU = 180000;
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif)$/i;

function cssColorWithOpacity(color: string, opacity = 100): string {
  const clamped = Math.max(0, Math.min(100, opacity));
  if (clamped >= 100) return color;
  const clean = color.trim().replace(/^#/, "");
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${(clamped / 100).toFixed(3)})`;
  }
  return color;
}

function borderDashCss(border: EditableBorder, strokeCqw: number): string | undefined {
  if (border.dash === "dash") return `${strokeCqw * 4}cqw ${strokeCqw * 2.5}cqw`;
  if (border.dash === "dot") return `${strokeCqw}cqw ${strokeCqw * 2}cqw`;
  return undefined;
}

export type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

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

const ALL_HANDLES: ResizeHandle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const LINE_HANDLES: ResizeHandle[] = ["w", "e"];

type SnapGuideState = {
  xFrac: number | null;
  yFrac: number | null;
};

function computeSnappedAxis(
  proposedStart: number,
  size: number,
  slideSize: number,
  siblingIntervals: { start: number; size: number }[],
): { snappedStart: number; guideFrac: number | null } {
  const threshold = slideSize * 0.012;
  const targets = [
    0,
    slideSize * 0.05,
    slideSize * 0.5,
    slideSize * 0.95,
    slideSize,
    ...siblingIntervals.flatMap((s) => [s.start, s.start + s.size / 2, s.start + s.size]),
  ];

  const anchors: { offset: number; val: number }[] = [
    { offset: 0, val: proposedStart },
    { offset: size / 2, val: proposedStart + size / 2 },
    { offset: size, val: proposedStart + size },
  ];

  let bestDiff = threshold + 1;
  let bestTarget: number | null = null;
  let bestDelta = 0;

  for (const anchor of anchors) {
    for (const target of targets) {
      const diff = Math.abs(target - anchor.val);
      if (diff <= threshold && diff < bestDiff) {
        bestDiff = diff;
        bestTarget = target;
        bestDelta = target - anchor.val;
      }
    }
  }

  if (bestTarget === null) {
    return { snappedStart: Math.round(proposedStart), guideFrac: null };
  }
  return {
    snappedStart: Math.round(proposedStart + bestDelta),
    guideFrac: bestTarget / slideSize,
  };
}

export type SlideCanvasProps = {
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
  onDropImageFiles?: (paths: string[]) => void;
};

export function SlideCanvas({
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
  onDropImageFiles,
}: SlideCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [snapGuides, setSnapGuides] = useState<SnapGuideState>({ xFrac: null, yFrac: null });
  const [imageDragOver, setImageDragOver] = useState(false);

  const dropCallbackRef = useRef(onDropImageFiles);
  dropCallbackRef.current = onDropImageFiles;

  // Native drag/drop listener for dropping image files straight onto the interactive canvas
  useEffect(() => {
    const node = containerRef.current;
    if (!interactive || !node) return;

    const hasExternalFiles = (dt: DataTransfer | null): boolean => {
      if (!dt) return false;
      return Array.from(dt.types ?? []).includes("Files");
    };

    const onDragEnter = (e: DragEvent) => {
      if (!hasExternalFiles(e.dataTransfer)) return;
      e.preventDefault();
      e.stopPropagation();
      setImageDragOver(true);
    };

    const onDragOver = (e: DragEvent) => {
      if (!hasExternalFiles(e.dataTransfer)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
      setImageDragOver(true);
    };

    const onDragLeave = (e: DragEvent) => {
      if (!hasExternalFiles(e.dataTransfer)) return;
      const related = e.relatedTarget as Node | null;
      if (related && node.contains(related)) return;
      setImageDragOver(false);
    };

    const onDrop = (e: DragEvent) => {
      if (!hasExternalFiles(e.dataTransfer)) return;
      e.preventDefault();
      e.stopPropagation();
      setImageDragOver(false);

      const dt = e.dataTransfer;
      const droppedFiles: File[] =
        dt?.files && dt.files.length > 0
          ? Array.from(dt.files)
          : Array.from(dt?.items ?? [])
              .filter((item) => item.kind === "file")
              .map((item) => item.getAsFile())
              .filter((file): file is File => file !== null);

      const paths = droppedFiles
        .map((file) => {
          try {
            const resolved = window.worship?.getPathForFile(file);
            if (resolved) return resolved;
          } catch {
            /* ignore getPathForFile error for synthetic test files */
          }
          return (file as File & { path?: string }).path ?? "";
        })
        .filter((p) => p.length > 0 && IMAGE_EXT_RE.test(p));

      if (paths.length > 0) {
        dropCallbackRef.current?.(paths);
      }
    };

    node.addEventListener("dragenter", onDragEnter);
    node.addEventListener("dragover", onDragOver);
    node.addEventListener("dragleave", onDragLeave);
    node.addEventListener("drop", onDrop);
    return () => {
      node.removeEventListener("dragenter", onDragEnter);
      node.removeEventListener("dragover", onDragOver);
      node.removeEventListener("dragleave", onDragLeave);
      node.removeEventListener("drop", onDrop);
    };
  }, [interactive]);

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
    const hideBgOverlay =
      Boolean(slide.bgOverlayXmlId) && slide.backgroundOverride.kind !== "original";

    const filteredElements = slide.baseModel.elements.filter((el, idx) => {
      if (hiddenIdx.has(idx)) return false;
      if ((el.kind === "shape" || el.kind === "picture") && el.sourceId) {
        if (deletedSet.has(el.sourceId)) return false;
        if (hideBgOverlay && el.sourceId === slide.bgOverlayXmlId) return false;
      }
      return true;
    });

    const bg: SlideModel["background"] =
      slide.backgroundOverride.kind === "solid"
        ? { kind: "solid", color: slide.backgroundOverride.color }
        : slide.backgroundOverride.kind === "gradient"
          ? {
              kind: "linear",
              angle: slide.backgroundOverride.angle,
              scaled: true,
              stops: [
                { pos: 0, color: slide.backgroundOverride.color1 },
                { pos: 1, color: slide.backgroundOverride.color2 },
              ],
            }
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
  }, [
    deckHeight,
    deckWidth,
    slide.backgroundOverride,
    slide.baseModel,
    slide.bgOverlayXmlId,
    slide.deletedXmlIds,
    slide.elements,
  ]);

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
    const isLine = el.kind === "shape" && el.shapeKind === "line";
    const minH = isLine ? MIN_LINE_HIT_EMU : MIN_BOX_EMU;
    const siblingsX = slide.elements
      .filter((s) => s.id !== el.id)
      .map((s) => ({ start: s.x, size: s.w }));
    const siblingsY = slide.elements
      .filter((s) => s.id !== el.id)
      .map((s) => ({ start: s.y, size: s.h }));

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
        if (ev.altKey) {
          setSnapGuides({ xFrac: null, yFrac: null });
          onLiveGeometryChange?.(el.id, {
            x: orig.x + dxEmu,
            y: orig.y + dyEmu,
            w: orig.w,
            h: orig.h,
          });
          return;
        }
        const snapX = computeSnappedAxis(orig.x + dxEmu, orig.w, deckWidth, siblingsX);
        const snapY = computeSnappedAxis(orig.y + dyEmu, orig.h, deckHeight, siblingsY);
        setSnapGuides({ xFrac: snapX.guideFrac, yFrac: snapY.guideFrac });
        onLiveGeometryChange?.(el.id, {
          x: snapX.snappedStart,
          y: snapY.snappedStart,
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
      if (!isLine) {
        if (mode.includes("n")) {
          const nextH = Math.max(minH, orig.h - dyEmu);
          y = orig.y + (orig.h - nextH);
          h = nextH;
        } else if (mode.includes("s")) {
          h = Math.max(minH, orig.h + dyEmu);
        }
      }
      onLiveGeometryChange?.(el.id, { x, y, w, h });
    };

    const onPointerUp = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      setSnapGuides({ xFrac: null, yFrac: null });
      if (moved) onCommitGeometryDrag?.();
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
  }

  const imageOverlayCss =
    slide.backgroundOverride.kind === "image" &&
    slide.backgroundOverride.overlayColor &&
    (slide.backgroundOverride.overlayOpacity ?? 0) > 0
      ? cssColorWithOpacity(
          slide.backgroundOverride.overlayColor,
          slide.backgroundOverride.overlayOpacity,
        )
      : null;

  return (
    <div
      className={cn(
        "relative select-none overflow-hidden rounded-sm bg-black shadow-lg",
        imageDragOver && "ring-2 ring-accent",
      )}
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

      {imageOverlayCss ? (
        <div
          className="pointer-events-none absolute inset-0"
          style={{ backgroundColor: imageOverlayCss }}
        />
      ) : null}

      {/* Overlay for dirty/new elements (even in thumbnails) + interactive handles in main canvas */}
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
          const isLine = el.kind === "shape" && el.shapeKind === "line";

          const border =
            el.kind === "text" || el.kind === "shape" || el.kind === "image"
              ? el.border ?? null
              : null;
          const borderWidthCqw = border ? (border.widthPt * 12700 * 100) / deckWidth : 0;
          const borderCssStyle =
            border && border.widthPt > 0
              ? `${borderWidthCqw}cqw ${border.dash === "dash" ? "dashed" : border.dash === "dot" ? "dotted" : "solid"} ${cssColorWithOpacity(border.color, border.opacity ?? 100)}`
              : undefined;

          const minSideEmu = Math.min(el.w, el.h);
          const cornerRadiusPct =
            el.kind === "shape" && el.shapeKind === "ellipse"
              ? "50%"
              : (el.cornerRadius ?? 0) > 0
                ? `${((minSideEmu * ((el.cornerRadius ?? 0) / 100)) / deckWidth) * 100}cqw`
                : undefined;

          const dropShadowFilter = el.shadow
            ? `drop-shadow(0 ${((38100 * 100) / deckWidth).toFixed(3)}cqw ${((50800 * 100) / deckWidth).toFixed(3)}cqw rgba(0, 0, 0, 0.38))`
            : undefined;

          const textAlignCss =
            el.kind === "text"
              ? el.align === "ctr"
                ? "center"
                : el.align === "r"
                  ? "right"
                  : "left"
              : "left";
          const justifyCss =
            el.kind === "text"
              ? el.valign === "ctr"
                ? "center"
                : el.valign === "b"
                  ? "flex-end"
                  : "flex-start"
              : "flex-start";
          const fontCqw =
            el.kind === "text" ? `${((el.fontSize * 12700) / deckWidth) * 100}cqw` : undefined;
          const letterSpcCqw =
            el.kind === "text" && el.letterSpacing
              ? `${((el.letterSpacing * 12700) / deckWidth) * 100}cqw`
              : undefined;

          const handles = isLine ? LINE_HANDLES : ALL_HANDLES;

          return (
            <div
              data-testid={
                interactive
                  ? el.kind === "shape"
                    ? `ppt-canvas-el-shape-${el.shapeKind}`
                    : `ppt-canvas-el-${el.kind}`
                  : undefined
              }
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
                    backgroundColor: el.fillColor
                      ? cssColorWithOpacity(el.fillColor, el.fillOpacity ?? 100)
                      : "transparent",
                    border: borderCssStyle,
                    borderRadius: cornerRadiusPct,
                    filter: dropShadowFilter,
                    boxSizing: "border-box",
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
                        textTransform: el.allCaps ? "uppercase" : "none",
                        letterSpacing: letterSpcCqw,
                        color: el.color,
                        textAlign: textAlignCss,
                        lineHeight: el.lineSpacing ?? 1.2,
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
                        textTransform: el.allCaps ? "uppercase" : "none",
                        letterSpacing: letterSpcCqw,
                        color: el.color,
                        textAlign: textAlignCss,
                        lineHeight: el.lineSpacing ?? 1.2,
                        whiteSpace: "pre-wrap",
                        wordBreak: "break-word",
                      }}
                    >
                      {el.text}
                    </div>
                  )}
                </div>
              ) : null}

              {shouldRenderOverlayVisual && el.kind === "shape" && el.shapeKind === "line" ? (
                <div
                  className="pointer-events-none flex h-full w-full items-center"
                  style={{ filter: dropShadowFilter }}
                >
                  <svg className="h-full w-full overflow-visible">
                    <line
                      stroke={cssColorWithOpacity(
                        el.border?.color ?? "#FFFFFF",
                        el.border?.opacity ?? 100,
                      )}
                      strokeDasharray={
                        el.border ? borderDashCss(el.border, borderWidthCqw) : undefined
                      }
                      strokeLinecap="butt"
                      strokeWidth={`${Math.max(0.08, borderWidthCqw || 0.25)}cqw`}
                      x1="0%"
                      x2="100%"
                      y1="50%"
                      y2="50%"
                    />
                  </svg>
                </div>
              ) : null}

              {shouldRenderOverlayVisual && el.kind === "shape" && el.shapeKind !== "line" ? (
                <div
                  className="pointer-events-none h-full w-full box-border"
                  style={{
                    backgroundColor: el.fillColor
                      ? cssColorWithOpacity(el.fillColor, el.fillOpacity)
                      : "transparent",
                    border: borderCssStyle,
                    borderRadius: cornerRadiusPct,
                    filter: dropShadowFilter,
                  }}
                />
              ) : null}

              {shouldRenderOverlayVisual && el.kind === "image" ? (
                <div
                  className="pointer-events-none h-full w-full overflow-hidden box-border"
                  style={{
                    opacity: (el.opacity ?? 100) / 100,
                    border: borderCssStyle,
                    borderRadius: cornerRadiusPct,
                    filter: dropShadowFilter,
                  }}
                >
                  <img
                    alt=""
                    className="h-full w-full object-fill"
                    src={el.dataUrl ?? (el.part ? resolvePart(el.part) : "")}
                  />
                </div>
              ) : null}

              {isSelected && !isEditingThisText
                ? handles.map((handle) => (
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

      {/* Smart snap alignment guide lines */}
      {interactive && snapGuides.xFrac !== null ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 bottom-0 z-20 w-px bg-sky-400/90 shadow-[0_0_4px_rgba(56,189,248,0.8)]"
          style={{ left: `${snapGuides.xFrac * 100}%` }}
        />
      ) : null}
      {interactive && snapGuides.yFrac !== null ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 left-0 z-20 h-px bg-sky-400/90 shadow-[0_0_4px_rgba(56,189,248,0.8)]"
          style={{ top: `${snapGuides.yFrac * 100}%` }}
        />
      ) : null}

      {imageDragOver ? (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-slate-950/60 backdrop-blur-[1px]">
          <div className="rounded-md border border-accent bg-card/90 px-4 py-2 text-xs font-semibold text-foreground shadow-lg">
            Drop image onto slide
          </div>
        </div>
      ) : null}
    </div>
  );
}

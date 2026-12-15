import { useMemo, useState } from "react";
import { Modal, ModalTitle } from "@renderer/components/shared/modal";
import { Button, Icon, IconButton, Input } from "@renderer/components/ui";
import { cn } from "@renderer/lib/utils";
import {
  buildEditableSlideFromTemplate,
  DECK_TEMPLATES,
  type DeckTemplate,
  type DeckTemplateCategory,
  type DeckTemplateSlideSpec,
} from "@shared/deck-templates";
import type { EditableSlide } from "@shared/types/deck-editor";
import { SlideCanvas } from "./SlideCanvas";

type CategoryFilter = "all" | DeckTemplateCategory;

const CATEGORY_LABELS: { id: CategoryFilter; label: string }[] = [
  { id: "all", label: "All (20)" },
  { id: "dark", label: "Dark" },
  { id: "light", label: "Light" },
  { id: "warm", label: "Warm" },
  { id: "vibrant", label: "Vibrant" },
];

export type PresentationTemplateGalleryProps = {
  open: boolean;
  mode: "startup" | "insert";
  deckWidth: number;
  deckHeight: number;
  onClose: () => void;
  onStartBlank?: () => void;
  onUseTemplate: (template: DeckTemplate, slides: [DeckTemplateSlideSpec, DeckTemplateSlideSpec, DeckTemplateSlideSpec]) => void;
  onInsertSingleSlide?: (template: DeckTemplate, slide: DeckTemplateSlideSpec) => void;
};

let previewUidSeq = 1;
function previewUid(prefix: string): string {
  previewUidSeq += 1;
  return `tpl-prev-${prefix}-${previewUidSeq}`;
}

export function PresentationTemplateGallery({
  open,
  mode,
  deckWidth,
  deckHeight,
  onClose,
  onStartBlank,
  onUseTemplate,
  onInsertSingleSlide,
}: PresentationTemplateGalleryProps) {
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string>(DECK_TEMPLATES[0]?.id ?? "obsidian");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return DECK_TEMPLATES.filter((tpl) => {
      if (category !== "all" && tpl.category !== category) return false;
      if (!q) return true;
      return (
        tpl.name.toLowerCase().includes(q) ||
        tpl.tagline.toLowerCase().includes(q) ||
        tpl.category.toLowerCase().includes(q)
      );
    });
  }, [category, search]);

  const selectedTemplate = useMemo(
    () =>
      DECK_TEMPLATES.find((t) => t.id === selectedId) ??
      filtered[0] ??
      DECK_TEMPLATES[0]!,
    [filtered, selectedId],
  );

  // Build preview slide models for each card's Intro slide (memoized on dimensions)
  const cardPreviews = useMemo(() => {
    const map = new Map<
      string,
      {
        specs: [DeckTemplateSlideSpec, DeckTemplateSlideSpec, DeckTemplateSlideSpec];
        introSlide: EditableSlide;
      }
    >();
    for (const tpl of DECK_TEMPLATES) {
      const specs = tpl.buildSlides(deckWidth, deckHeight);
      const introSlide = buildEditableSlideFromTemplate(specs[0], deckWidth, deckHeight, previewUid);
      map.set(tpl.id, { specs, introSlide });
    }
    return map;
  }, [deckHeight, deckWidth]);

  const selectedData = cardPreviews.get(selectedTemplate.id);
  const selectedSlides = useMemo<EditableSlide[]>(() => {
    if (!selectedData) return [];
    return selectedData.specs.map((spec) =>
      buildEditableSlideFromTemplate(spec, deckWidth, deckHeight, previewUid),
    );
  }, [deckHeight, deckWidth, selectedData]);

  return (
    <Modal
      className="flex h-[88vh] w-[94vw] max-w-6xl flex-col overflow-hidden p-0"
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      open={open}
      size="sm"
    >
      <div className="flex min-h-0 flex-1 flex-col" data-testid="ppt-template-gallery">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <ModalTitle className="text-base font-bold">
              {mode === "startup" ? "Choose a Presentation Template" : "Insert Template Slides"}
            </ModalTitle>
            <p className="text-xs text-muted-foreground">
              {mode === "startup"
                ? "Pick a 3-slide template to customize, or start with a blank presentation."
                : "Insert all 3 slides or pick an individual Intro, Body, or Conclusion slide."}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {mode === "startup" && onStartBlank ? (
              <Button
                data-testid="ppt-template-start-blank"
                onClick={onStartBlank}
                size="sm"
                variant="outline"
              >
                <Icon name="filePlus" />
                Start Blank
              </Button>
            ) : null}
            <IconButton
              aria-label="Close templates"
              onClick={onClose}
              size="sm"
              variant="ghost"
            >
              <Icon name="close" />
            </IconButton>
          </div>
        </div>

        {/* Selected template 3-slide live preview strip */}
        {selectedData ? (
          <div className="shrink-0 border-b border-border bg-card/60 px-4 py-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-foreground" data-testid="ppt-template-selected-name">
                  {selectedTemplate.name}
                </span>
                <span className="rounded bg-surface px-1.5 py-0.5 text-2xs font-medium capitalize text-muted-foreground">
                  {selectedTemplate.category}
                </span>
                <span className="text-xs text-muted-foreground">
                  {selectedTemplate.tagline}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {mode === "startup" ? (
                  <Button
                    data-testid="ppt-template-apply"
                    onClick={() => onUseTemplate(selectedTemplate, selectedData.specs)}
                    size="sm"
                    variant="primary"
                  >
                    <Icon name="check" />
                    Use {selectedTemplate.name}
                  </Button>
                ) : (
                  <Button
                    data-testid="ppt-template-insert-all"
                    onClick={() => onUseTemplate(selectedTemplate, selectedData.specs)}
                    size="sm"
                    variant="primary"
                  >
                    <Icon name="add" />
                    Insert all 3 slides
                  </Button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              {selectedData.specs.map((spec, idx) => {
                const previewSlide = selectedSlides[idx];
                if (!previewSlide) return null;
                return (
                  <div
                    className="rounded-md border border-border bg-background p-1.5"
                    key={`${selectedTemplate.id}-${spec.role}`}
                  >
                    <SlideCanvas
                      deckHeight={deckHeight}
                      deckId={null}
                      deckWidth={deckWidth}
                      editingTextId={null}
                      interactive={false}
                      selectedElementId={null}
                      slide={previewSlide}
                    />
                    <div className="mt-1.5 flex items-center justify-between px-0.5">
                      <span className="text-2xs font-semibold text-muted-foreground">
                        {idx + 1}. {spec.label}
                      </span>
                      {mode === "insert" && onInsertSingleSlide ? (
                        <Button
                          data-testid={`ppt-template-insert-${spec.role}`}
                          onClick={() => onInsertSingleSlide(selectedTemplate, spec)}
                          size="xs"
                          variant="outline"
                        >
                          <Icon className="size-3" name="add" />
                          Insert
                        </Button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* Filter bar */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-background px-4 py-2">
          <div className="flex items-center gap-1">
            {CATEGORY_LABELS.map((cat) => (
              <Button
                key={cat.id}
                onClick={() => setCategory(cat.id)}
                size="xs"
                variant={category === cat.id ? "primary" : "ghost"}
              >
                {cat.label}
              </Button>
            ))}
          </div>
          <div className="w-56">
            <Input
              aria-label="Search templates"
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search templates…"
              value={search}
            />
          </div>
        </div>

        {/* Template Grid */}
        <div className="min-h-0 flex-1 overflow-y-auto bg-background p-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {mode === "startup" && onStartBlank && category === "all" && !search.trim() ? (
              <button
                className="flex flex-col rounded-md border border-dashed border-border bg-surface/40 p-2 text-left transition-colors hover:border-accent hover:bg-surface focus-ring"
                data-testid="ppt-template-blank-card"
                onClick={onStartBlank}
                type="button"
              >
                <div
                  className="flex w-full items-center justify-center rounded-sm bg-[#0F172A] text-slate-300 shadow"
                  style={{ aspectRatio: `${deckWidth} / ${deckHeight}` }}
                >
                  <div className="flex flex-col items-center gap-1">
                    <Icon className="size-6 text-slate-400" name="filePlus" />
                    <span className="text-xs font-semibold">Blank Slide</span>
                  </div>
                </div>
                <div className="mt-2 flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-foreground">Blank</span>
                  <span className="text-2xs text-subtle">1 slide</span>
                </div>
                <p className="mt-0.5 truncate text-2xs text-muted-foreground">
                  Clean dark slide with starter title
                </p>
              </button>
            ) : null}

            {filtered.map((tpl) => {
              const data = cardPreviews.get(tpl.id);
              if (!data) return null;
              const isSelected = tpl.id === selectedTemplate.id;
              return (
                <button
                  aria-pressed={isSelected}
                  className={cn(
                    "flex flex-col rounded-md border p-2 text-left transition-colors focus-ring",
                    isSelected
                      ? "border-accent bg-accent/10 ring-1 ring-accent"
                      : "border-border bg-surface/50 hover:border-muted-foreground/50 hover:bg-surface",
                  )}
                  data-template-id={tpl.id}
                  data-testid="ppt-template-card"
                  key={tpl.id}
                  onClick={() => setSelectedId(tpl.id)}
                  onDoubleClick={() => onUseTemplate(tpl, data.specs)}
                  type="button"
                >
                  <SlideCanvas
                    deckHeight={deckHeight}
                    deckId={null}
                    deckWidth={deckWidth}
                    editingTextId={null}
                    interactive={false}
                    selectedElementId={null}
                    slide={data.introSlide}
                  />
                  <div className="mt-2 flex items-center justify-between gap-1">
                    <span className="truncate text-xs font-bold text-foreground">
                      {tpl.name}
                    </span>
                    <span className="shrink-0 rounded bg-background px-1.5 py-0.5 text-2xs capitalize text-muted-foreground">
                      {tpl.category}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-2xs text-muted-foreground">
                    {tpl.tagline}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </Modal>
  );
}

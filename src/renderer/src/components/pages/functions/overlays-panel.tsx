import { useEffect, useMemo, useState } from "react";
import { EDITOR_KEYS, useUiStore } from "@renderer/stores/ui.store";
import { useI18n } from "@renderer/lib/i18n/i18n-provider";
import { Button, EmptyState, Icon, IconButton, ListRow, Tooltip } from "@renderer/components/ui";
import { PanelBody, PanelFooter } from "@renderer/components/shared/panel";
import { LibraryFilterBar } from "@renderer/components/shared/library-filter-bar";
import { SelectDeleteFooter, SelectionCheckbox, SimpleDeleteConfirm } from "@renderer/components/shared/select-delete-bar";
import { viewNamed } from "@renderer/lib/named-list";
import { useSettingsStore } from "@renderer/stores/settings.store";
import { NAMED_SORT_ORDERS, type NamedSortOrder } from "@shared/types/settings";
import { ModalBoundary } from "@renderer/components/shared/modal-boundary";
import { useRecovering } from "@renderer/components/shared/editor-screen";
import { PlateAirStatus } from "@renderer/components/shared/plate-air-status";
import { toast } from "@renderer/lib/toast";
import { setOverlayPlateDrag } from "@renderer/lib/dnd";
import { previewPlate } from "@renderer/lib/actions/preview";
import { goLive } from "@renderer/lib/actions/playback";
import { deletePlate } from "@renderer/lib/actions/overlays";
import { useOverlayStore } from "@renderer/stores/overlay.store";
import { usePreviewStore } from "@renderer/stores/preview.store";
import { useProgramStore } from "@renderer/stores/program.store";
import { useProjectionStore } from "@renderer/stores/projection.store";
import { PlatesModal } from "./PlatesModal";
import { PLATE_KIND_ICON, PLATE_KIND_LABEL } from "./plate-display";

/**
 * The Overlays tab: the saved plates.
 *
 * The same two-stage flow as every other list: a click previews the plate —
 * the PREVIEW monitor draws it over what is live, and its row under the
 * monitor carries its own GO LIVE — and a double click puts it up. `goLive()`
 * is the only path either way (`goLiveWithPlate`), which puts it up without
 * replacing what is projected.
 *
 * A plate reaches the order of service the same two ways a time scene does:
 * the footer button for the selected row, and dragging the row onto the
 * schedule.
 */
export function OverlaysPanel() {
  const { locale, t } = useI18n();
  const [editorOpen, setEditorOpen] = useState(false);
  // «Recuperar» after a crash opens the editor on what was left unsaved (DU-1).
  const recovered = useRecovering("plate");
  useEffect(() => {
    if (recovered) setEditorOpen(true);
  }, [recovered]);
  const plates = useOverlayStore((s) => s.plates);
  const sort = useSettingsStore((s) => s.settings["functions.platesSort"]);
  const [query, setQuery] = useState("");
  const shown = useMemo(() => viewNamed(plates, sort, query, locale), [plates, sort, query, locale]);
  // Only the id of its own kind, never the whole PREVIEW target (2026-11-15 audit, R28; as Songs, agent7-03).
  const previewedId = usePreviewStore((s) => (s.target?.kind === "plate" ? s.target.plateId : null));
  const livePlates = useProjectionStore((s) => s.livePlates);
  const addItem = useProgramStore((s) => s.addItem);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const [confirmBatchDeleteOpen, setConfirmBatchDeleteOpen] = useState(false);

  useEffect(() => {
    if (!selectMode || confirmBatchDeleteOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectMode(false);
        setSelectedIds(new Set());
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmBatchDeleteOpen, selectMode]);

  return (
    <>
      {/* Searched and ordered like Media's and Songs' lists (owner, 2026-11-05). */}
      <LibraryFilterBar<NamedSortOrder>
        onQueryChange={setQuery}
        onSortChange={(order) => void useSettingsStore.getState().update({ "functions.platesSort": order })}
        query={query}
        searchLabel={t("resources.search")}
        sort={sort}
        sortHint={t("overlays.sortHint")}
        sortOptions={NAMED_SORT_ORDERS.map((order) => ({ label: t(`resources.sortOrders.${order}`), value: order }))}
      />
      <PanelBody className="gap-1.5 p-1.5">
        {plates.length === 0 ? (
          // No button: «Placas» is in the footer right below (2026-11-04 review).
          <EmptyState
            description={t("overlays.emptyHint")}
            icon="overlay"
            title={t("overlays.empty")}
          />
        ) : shown.length === 0 ? (
          <EmptyState
            action={
              <Button onClick={() => setQuery("")} size="sm" variant="outline">
                {t("resources.clearSearch")}
              </Button>
            }
            description={t("resources.searchNoNameHint", { query })}
            icon="search"
            title={t("resources.searchNoResults")}
          />
        ) : (
          <ul aria-label={t("overlays.listLabel")} className="flex flex-col gap-0.5" title={t("overlays.selectHint")}>
            {shown.map((plate) => {
              const checked = selectMode && selectedIds.has(plate.id);
              return (
                <ListRow
                  active={!selectMode && livePlates.some((live) => live.id === plate.id)}
                  draggable={!selectMode}
                  key={plate.id}
                  // No on-air rail: `PlateAirStatus` on the right already says
                  // «On air» or «Covered», and the rail can't tell the two
                  // apart. Same call as the Utilities list — see `ListRow`'s `rail`.
                  rail={false}
                  leading={
                    selectMode ? (
                      <span className="flex items-center gap-1.5">
                        <SelectionCheckbox checked={checked} />
                        <Icon className="text-subtle" name={PLATE_KIND_ICON[plate.kind]} />
                      </span>
                    ) : (
                      <Icon className="text-subtle" name={PLATE_KIND_ICON[plate.kind]} />
                    )
                  }
                  onClick={() => {
                    if (selectMode) {
                      setSelectedIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(plate.id)) next.delete(plate.id);
                        else next.add(plate.id);
                        return next;
                      });
                    } else {
                      previewPlate(plate.id);
                    }
                  }}
                  onDoubleClick={
                    selectMode
                      ? undefined
                      : () => {
                          previewPlate(plate.id);
                          void goLive();
                        }
                  }
                  onDragStart={selectMode ? undefined : (e) => setOverlayPlateDrag(e, plate.id)}
                  selected={selectMode ? checked : previewedId === plate.id}
                  trailing={
                    livePlates.some((live) => live.id === plate.id) ? (
                      <PlateAirStatus plateId={plate.id} />
                    ) : plate.name === t(PLATE_KIND_LABEL[plate.kind]) ? null : (
                      <span className="text-xs text-subtle">{t(PLATE_KIND_LABEL[plate.kind])}</span>
                    )
                  }
                >
                  {plate.name}
                </ListRow>
              );
            })}
          </ul>
        )}
      </PanelBody>

      {/* The footer every resource tab has: the editor on the left as an icon,
          «Add to schedule» pinned right with its word. */}
      <PanelFooter>
        {selectMode ? (
          <SelectDeleteFooter
            count={selectedIds.size}
            onCancel={() => {
              setSelectMode(false);
              setSelectedIds(new Set());
            }}
            onDelete={() => setConfirmBatchDeleteOpen(true)}
            onToggleAll={() => {
              const allIds = shown.map((p) => p.id);
              setSelectedIds((prev) =>
                prev.size === allIds.length && allIds.length > 0 ? new Set() : new Set(allIds),
              );
            }}
            total={shown.length}
          />
        ) : (
          <>
            <Tooltip content={t("overlays.manageHint")}>
              <IconButton aria-label={t("overlays.manage")} onClick={() => {
                useUiStore.getState().restoreEditor(EDITOR_KEYS.overlays);
                setEditorOpen(true);
              }} size="sm" variant="ghost">
                <Icon name="overlay" />
              </IconButton>
            </Tooltip>
            <Tooltip content="Select overlays to delete">
              <IconButton
                aria-label="Delete overlays"
                data-testid="overlays-delete-mode"
                disabled={shown.length === 0}
                onClick={() => {
                  const initial = new Set<number>();
                  if (previewedId !== null && shown.some((p) => p.id === previewedId)) {
                    initial.add(previewedId);
                  }
                  setSelectedIds(initial);
                  setSelectMode(true);
                }}
                size="sm"
                variant="ghost"
              >
                <Icon name="remove" />
              </IconButton>
            </Tooltip>
            <Tooltip className="ml-auto" content={t("resources.addToScheduleHint")}>
              <Button
                aria-label={t("resources.addToSchedule")}
                disabled={previewedId === null}
                onClick={() => previewedId !== null && addItem({ kind: "plate", overlayPlateId: previewedId, title: null })}
                size="sm"
                variant="outline"
              >
                <Icon name="addToSchedule" />
                {t("resources.addToScheduleShort")}
              </Button>
            </Tooltip>
          </>
        )}
      </PanelFooter>

      <SimpleDeleteConfirm
        count={selectedIds.size}
        onConfirm={async () => {
          for (const id of selectedIds) await deletePlate(id, true);
          setSelectMode(false);
          setSelectedIds(new Set());
        }}
        onOpenChange={setConfirmBatchDeleteOpen}
        open={confirmBatchDeleteOpen}
      />

      <ModalBoundary
        onCrash={() => {
          setEditorOpen(false);
          toast.danger(t("app.modalCrashed"));
        }}
        open={editorOpen}
      >
        <PlatesModal onOpenChange={setEditorOpen} open={editorOpen} />
      </ModalBoundary>
    </>
  );
}

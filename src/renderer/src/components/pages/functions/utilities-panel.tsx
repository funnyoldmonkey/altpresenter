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
import { toast } from "@renderer/lib/toast";
import { useUtilityStore } from "@renderer/stores/utility.store";
import { usePreviewStore } from "@renderer/stores/preview.store";
import { useProgramStore } from "@renderer/stores/program.store";
import { setUtilitySceneDrag } from "@renderer/lib/dnd";
import { useProjectionStore } from "@renderer/stores/projection.store";
import { previewUtilityScene } from "@renderer/lib/actions/preview";
import { goLive } from "@renderer/lib/actions/playback";
import { deleteScene } from "@renderer/lib/actions/utility";
import { ScenesModal } from "./ScenesModal";
import { SceneReadout } from "./scene-readout";
import { TOOL_ICON, TOOL_LABEL } from "./tool-display";

/**
 * The Utilities tab: the saved time scenes, and the transport of the one
 * timer that is armed.
 *
 * Follows the two-stage flow like every other list in the app — a click
 * previews, a double click goes live, and `goLive()` is the only path to the
 * projector. Starting the countdown is deliberately NOT part of selecting it:
 * a timer that started because somebody clicked a row is a timer nobody asked
 * for. GO LIVE starts it (see `goLiveWithUtilityScene`), and so does the
 * transport on the row of the column the scene is in — `UtilityTrackRow`,
 * under the PREVIEW monitor and inside the LIVE media panel. This tab holds no
 * transport of its own: controlling a scene belongs next to the picture of
 * that scene, not next to a list of names. All a row keeps is the running
 * value and a STOP, and only while its clock is actually going (see
 * `SceneReadout`).
 *
 * Creating and editing is a modal of its own rather than an inline form: a
 * scene has some thirty fields and this column is the narrowest in the app.
 *
 * A scene reaches the order of service the same two ways an asset does — the
 * footer button for the selected row, and dragging the row onto the schedule.
 * It belongs there because a time scene IS full-screen base content; an
 * overlay, which only modifies what is projected, deliberately will not be.
 */
export function UtilitiesPanel() {
  const { locale, t } = useI18n();
  const [editorOpen, setEditorOpen] = useState(false);
  // «Recuperar» after a crash opens the editor on what was left unsaved (DU-1).
  const recovered = useRecovering("scene");
  useEffect(() => {
    if (recovered) setEditorOpen(true);
  }, [recovered]);
  const scenes = useUtilityStore((s) => s.scenes);
  const sort = useSettingsStore((s) => s.settings["functions.scenesSort"]);
  const [query, setQuery] = useState("");
  const shown = useMemo(() => viewNamed(scenes, sort, query, locale), [scenes, sort, query, locale]);
  const runSceneId = useUtilityStore((s) => s.run?.sceneId ?? null);
  const runStarted = useUtilityStore((s) => s.run?.started ?? false);
  // Only the id of its own kind, never the whole PREVIEW target (2026-11-15 audit, R28; as Songs, agent7-03).
  const previewedId = usePreviewStore((s) => (s.target?.kind === "utility" ? s.target.sceneId : null));
  const liveSceneId = useProjectionStore((s) => (s.base?.kind === "utility" ? s.base.sceneId : null));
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

  // Whose clock is actually going: the projected one, and the armed one once
  // it has been started. Decided here, per row, rather than inside the readout
  // — a resting wall clock is still a *running* clock, so mounting a ticking
  // component for every row would re-render the whole list once a second to
  // paint values nobody asked for.
  const startedSceneId = runStarted ? runSceneId : null;

  return (
    <>
      {/* Searched and ordered like Media's and Songs' lists (owner, 2026-11-05). */}
      <LibraryFilterBar<NamedSortOrder>
        onQueryChange={setQuery}
        onSortChange={(order) => void useSettingsStore.getState().update({ "functions.scenesSort": order })}
        query={query}
        searchLabel={t("resources.search")}
        sort={sort}
        sortHint={t("utilities.sortHint")}
        sortOptions={NAMED_SORT_ORDERS.map((order) => ({ label: t(`resources.sortOrders.${order}`), value: order }))}
      />
      <PanelBody className="gap-1.5 p-1.5">
        {scenes.length === 0 ? (
          // No button: «Escenas» is in the footer right below (2026-11-04 review).
          <EmptyState
            description={t("utilities.emptyHint")}
            icon="clock"
            title={t("utilities.empty")}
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
          <ul aria-label={t("utilities.listLabel")} className="flex flex-col gap-0.5">
            {shown.map((scene) => {
              const checked = selectMode && selectedIds.has(scene.id);
              return (
                <ListRow
                  active={!selectMode && liveSceneId === scene.id}
                  key={scene.id}
                  // No on-air rail here: the live scene is already the one
                  // showing a running clock on its right (`SceneReadout`), and a
                  // red bar beside it reads as an alert rather than as «this
                  // is projected». See `ListRow`'s `rail`.
                  rail={false}
                  leading={
                    selectMode ? (
                      <span className="flex items-center gap-1.5">
                        <SelectionCheckbox checked={checked} />
                        <Icon className="text-subtle" name={TOOL_ICON[scene.tool]} />
                      </span>
                    ) : (
                      <Icon className="text-subtle" name={TOOL_ICON[scene.tool]} />
                    )
                  }
                  draggable={!selectMode}
                  onClick={() => {
                    if (selectMode) {
                      setSelectedIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(scene.id)) next.delete(scene.id);
                        else next.add(scene.id);
                        return next;
                      });
                    } else {
                      previewUtilityScene(scene.id);
                    }
                  }}
                  onDoubleClick={
                    selectMode
                      ? undefined
                      : () => {
                          previewUtilityScene(scene.id);
                          void goLive();
                        }
                  }
                  onDragStart={selectMode ? undefined : (e) => setUtilitySceneDrag(e, scene.id)}
                  selected={selectMode ? checked : previewedId === scene.id}
                  trailing={
                    scene.id === liveSceneId || scene.id === startedSceneId ? (
                      <SceneReadout scene={scene} />
                    ) : scene.name === t(TOOL_LABEL[scene.tool]) ? null : (
                      // The kind, unless the name already says it: «Reloj · Reloj» (2026-11-05 review).
                      <span className="text-xs text-subtle">{t(TOOL_LABEL[scene.tool])}</span>
                    )
                  }
                >
                  {scene.name}
                </ListRow>
              );
            })}
          </ul>
        )}

      </PanelBody>

      {/* The same footer every resource tab has, so the two buttons that act
          on the selected row sit where the operator already looks for them —
          «Scenes…» on the left like the tab's own tools, «Add to
          schedule» pinned right like the media browser's. */}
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
              const allIds = shown.map((s) => s.id);
              setSelectedIds((prev) =>
                prev.size === allIds.length && allIds.length > 0 ? new Set() : new Set(allIds),
              );
            }}
            total={shown.length}
          />
        ) : (
          <>
            <Tooltip content={t("utilities.manageHint")}>
              <IconButton aria-label={t("utilities.manage")} onClick={() => {
                useUiStore.getState().restoreEditor(EDITOR_KEYS.timerScenes);
                setEditorOpen(true);
              }} size="sm" variant="ghost">
                <Icon name="timer" />
              </IconButton>
            </Tooltip>
            <Tooltip content="Select timers to delete">
              <IconButton
                aria-label="Delete timers"
                data-testid="timers-delete-mode"
                disabled={shown.length === 0}
                onClick={() => {
                  const initial = new Set<number>();
                  if (previewedId !== null && shown.some((s) => s.id === previewedId)) {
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
                onClick={() =>
                  previewedId !== null && addItem({ kind: "utility", utilitySceneId: previewedId, title: null })
                }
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
          for (const id of selectedIds) await deleteScene(id, true);
          setSelectMode(false);
          setSelectedIds(new Set());
        }}
        onOpenChange={setConfirmBatchDeleteOpen}
        open={confirmBatchDeleteOpen}
      />

      {/* Its own boundary, like every other dialog: a throw while rendering
          thirty form fields must cost the operator this dialog, never the
          order of service behind it. */}
      <ModalBoundary
        onCrash={() => {
          setEditorOpen(false);
          toast.danger(t("app.modalCrashed"));
        }}
        open={editorOpen}
      >
        <ScenesModal onOpenChange={setEditorOpen} open={editorOpen} />
      </ModalBoundary>
    </>
  );
}

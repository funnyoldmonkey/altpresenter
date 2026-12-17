import { useEffect, useState } from "react";
import { useT } from "@renderer/lib/i18n/i18n-provider";
import { Button, Caption, EmptyState, Icon, IconButton, ListRow, RowThumb, Switch, Tooltip } from "@renderer/components/ui";
import { PanelBody, PanelFooter } from "@renderer/components/shared/panel";
import { SelectDeleteFooter, SelectionCheckbox, SimpleDeleteConfirm } from "@renderer/components/shared/select-delete-bar";
import { InputPicture } from "@renderer/components/shared/input-picture";
import { goLive } from "@renderer/lib/actions/playback";
import { deleteInput, previewInput, setInputAsBackground } from "@renderer/lib/actions/inputs";
import { setInputDrag } from "@renderer/lib/dnd";
import { useInputConnected } from "@renderer/effects/input-devices";
import { useInputState } from "@renderer/lib/input-streams";
import { usePreviewStore } from "@renderer/stores/preview.store";
import { useProgramStore } from "@renderer/stores/program.store";
import { useProjectionStore } from "@renderer/stores/projection.store";
import { useSettingsStore } from "@renderer/stores/settings.store";
import type { VideoInput } from "@shared/types/inputs";
import { InputDialog } from "./InputDialog";

/**
 * Functions › Inputs (owner, 2026-12-17): the cameras and capture devices the operator added. A click puts one in
 * PREVIEW, a double-click (or GO LIVE) sends it full screen with its sound; its switch lists it in the BG popup, where
 * it goes behind songs, Scripture and timers, silent. Dragged onto the schedule, or «Add to schedule», it is a row of
 * the order of service. The trash selects inputs to delete, like every other list of the resources.
 */
export function InputsPanel() {
  const t = useT();
  const inputs = useSettingsStore((s) => s.settings["inputs.list"]);
  const previewedId = usePreviewStore((s) => (s.target?.kind === "input" ? s.target.inputId : null));
  const liveId = useProjectionStore((s) => (s.base?.kind === "input" ? s.base.inputId : null));
  const addItem = useProgramStore((s) => s.addItem);
  const [editing, setEditing] = useState<{ input: VideoInput | null } | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const previewed = inputs.find((input) => input.id === previewedId) ?? null;

  const leaveSelectMode = () => {
    setSelectMode(false);
    setSelectedIds(new Set());
  };

  useEffect(() => {
    if (!selectMode || confirmDeleteOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") leaveSelectMode();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmDeleteOpen, selectMode]);

  return (
    <>
      <PanelBody className="p-1.5">
        {inputs.length === 0 ? (
          <EmptyState description={t("inputs.emptyHint")} icon="camera" title={t("inputs.empty")} />
        ) : (
          <ul aria-label={t("inputs.listLabel")} className="flex flex-col gap-0.5" data-testid="inputs-list">
            {inputs.map((input) => {
              const checked = selectMode && selectedIds.has(input.id);
              return (
                <InputRow
                  checked={checked}
                  input={input}
                  key={input.id}
                  live={liveId === input.id}
                  onClick={() => {
                    if (!selectMode) {
                      previewInput(input.id);
                      return;
                    }
                    setSelectedIds((prev) => {
                      const next = new Set(prev);
                      if (next.has(input.id)) next.delete(input.id);
                      else next.add(input.id);
                      return next;
                    });
                  }}
                  onEdit={() => setEditing({ input })}
                  selectMode={selectMode}
                  selected={selectMode ? checked : previewedId === input.id}
                />
              );
            })}
          </ul>
        )}
      </PanelBody>

      <PanelFooter>
        {selectMode ? (
          <SelectDeleteFooter
            count={selectedIds.size}
            onCancel={leaveSelectMode}
            onDelete={() => setConfirmDeleteOpen(true)}
            onToggleAll={() => {
              const all = inputs.map((input) => input.id);
              setSelectedIds((prev) => (prev.size === all.length && all.length > 0 ? new Set() : new Set(all)));
            }}
            total={inputs.length}
          />
        ) : (
          <>
            <Tooltip content={t("inputs.addHint")}>
              <IconButton
                aria-label={t("inputs.add")}
                data-testid="inputs-add"
                onClick={() => setEditing({ input: null })}
                size="sm"
                variant="ghost"
              >
                <Icon name="add" />
              </IconButton>
            </Tooltip>
            <Tooltip content={t("inputs.edit")}>
              <IconButton
                aria-label={t("inputs.edit")}
                disabled={previewed === null}
                onClick={() => previewed && setEditing({ input: previewed })}
                size="sm"
                variant="ghost"
              >
                <Icon name="pencil" />
              </IconButton>
            </Tooltip>
            <Tooltip content={t("inputs.selectToDelete")}>
              <IconButton
                aria-label={t("inputs.deleteMany")}
                data-testid="inputs-delete-mode"
                disabled={inputs.length === 0}
                onClick={() => {
                  setSelectedIds(new Set(previewedId !== null ? [previewedId] : []));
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
                aria-label={t("inputs.addToSchedule")}
                data-testid="inputs-add-to-schedule"
                disabled={previewed === null}
                onClick={() => previewed && addItem({ kind: "input", inputId: previewed.id, title: null })}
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

      <InputDialog
        input={editing?.input ?? null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        open={editing !== null}
      />
      <SimpleDeleteConfirm
        count={selectedIds.size}
        onConfirm={async () => {
          for (const id of selectedIds) await deleteInput(id);
          leaveSelectMode();
        }}
        onOpenChange={setConfirmDeleteOpen}
        open={confirmDeleteOpen}
      />
    </>
  );
}

function InputRow({
  checked,
  input,
  live,
  onClick,
  onEdit,
  selectMode,
  selected,
}: {
  checked: boolean;
  input: VideoInput;
  live: boolean;
  onClick: () => void;
  onEdit: () => void;
  selectMode: boolean;
  selected: boolean;
}) {
  const t = useT();
  const connected = useInputConnected(input);
  // Its thumbnail holds the device here, so this is what the projector gets too: one connection for the whole app.
  const busy = useInputState(input.id) === "busy";
  const thumb = <RowThumb icon="camera" media={connected ? <InputPicture input={input} /> : undefined} tone="neutral" />;
  return (
    <ListRow
      active={!selectMode && live}
      data-input-row={input.id}
      draggable={!selectMode}
      leading={
        selectMode ? (
          <span className="flex items-center gap-1.5">
            <SelectionCheckbox checked={checked} />
            {thumb}
          </span>
        ) : (
          thumb
        )
      }
      onClick={onClick}
      onDoubleClick={
        selectMode
          ? undefined
          : () => {
              previewInput(input.id);
              void goLive();
            }
      }
      onDragStart={selectMode ? undefined : (e) => setInputDrag(e, input.id)}
      selected={selected}
      trailing={
        selectMode ? null : (
          <span className="flex items-center gap-2">
            {!connected ? (
              <Caption>{t("inputs.notConnected")}</Caption>
            ) : busy ? (
              <Caption className="text-danger-ink" data-testid="input-busy">
                {t("inputs.busy")}
              </Caption>
            ) : null}
            <Tooltip content={t("inputs.useAsBackgroundHint")}>
              <Switch
                aria-label={t("inputs.useAsBackground")}
                checked={input.useAsBackground}
                data-testid="input-use-as-bg"
                onChange={(e) => void setInputAsBackground(input.id, e.target.checked)}
                onClick={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
              />
            </Tooltip>
            <IconButton
              aria-label={t("inputs.edit")}
              onClick={(e) => {
                e.stopPropagation();
                onEdit();
              }}
              onDoubleClick={(e) => e.stopPropagation()}
              size="sm"
              variant="ghost"
            >
              <Icon name="pencil" />
            </IconButton>
          </span>
        )
      }
    >
      <span className="truncate">{input.name}</span>
    </ListRow>
  );
}

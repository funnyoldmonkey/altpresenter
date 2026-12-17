import { useState } from "react";
import {
  Button,
  Callout,
  Caption,
  DialogContent,
  DialogFooter,
  DialogHeader,
  FieldLayoutContext,
  FieldRow,
  Select,
  type SelectOption,
} from "@renderer/components/ui";
import { Modal, ModalTitle } from "@renderer/components/shared/modal";
import { useT } from "@renderer/lib/i18n/i18n-provider";
import { api } from "@renderer/lib/api";
import { IpcError } from "@shared/ipc/result";
import type { CanvaDownloadReady, CanvaFileGroup, CanvaFolderChoice } from "@shared/types/canva";

function folderName(folder: string): string {
  return folder.split(/[\\/]/).filter(Boolean).pop() ?? folder;
}

/**
 * Where a Canva download goes (owner, 2026-12-17): asked every time, with the last folder used for that kind already
 * chosen. A .zip arrives already unpacked, so the box says what is inside and asks once per kind. Cancel keeps nothing.
 * `onDone` gets the bar's «Saved…» line, or null when nothing was saved.
 */
export function CanvaSaveDialog({ download, onDone }: { download: CanvaDownloadReady; onDone: (message: string | null) => void }) {
  const t = useT();
  const [folders, setFolders] = useState<Record<string, CanvaFolderChoice[]>>(() =>
    Object.fromEntries(download.groups.map((group) => [group.group, group.folders])),
  );
  const [chosen, setChosen] = useState<Partial<Record<CanvaFileGroup, string>>>(() =>
    Object.fromEntries(download.groups.flatMap((group) => (group.folders[0] ? [[group.group, group.folders[0].path]] : []))),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canSave = download.groups.every((group) => chosen[group.group] !== undefined) && !saving;

  function cancel(): void {
    void api.canva.discardDownload(download.id).catch(() => undefined);
    onDone(null);
  }

  async function pickOther(group: CanvaFileGroup): Promise<void> {
    const picked = await api.files.pickFolder(chosen[group]).catch(() => null);
    if (!picked) return;
    setFolders((previous) => {
      const list = previous[group] ?? [];
      return list.some((folder) => folder.path === picked)
        ? previous
        : { ...previous, [group]: [...list, { path: picked, label: folderName(picked), linked: false }] };
    });
    setChosen((previous) => ({ ...previous, [group]: picked }));
  }

  async function save(): Promise<void> {
    setSaving(true);
    setError(null);
    try {
      const result = await api.canva.saveDownload({
        id: download.id,
        choices: download.groups.map((group) => ({ group: group.group, folder: chosen[group.group] ?? "" })),
      });
      const first = result.folders[0];
      onDone(t("canva.savedTo", { count: result.saved, folder: result.folders.length === 1 && first ? folderName(first) : result.folders.map(folderName).join(", ") }));
    } catch (failure) {
      setSaving(false);
      setError(t("canva.saveFailed", { message: failure instanceof IpcError || failure instanceof Error ? failure.message : String(failure) }));
    }
  }

  return (
    <Modal onOpenChange={(open) => (open ? undefined : cancel())} open size="sm">
      <DialogHeader>
        <ModalTitle>{t("canva.saveTitle")}</ModalTitle>
      </DialogHeader>
      <FieldLayoutContext value="compact">
        <DialogContent className="flex flex-col gap-3" data-testid="canva-save-dialog">
          <Caption className="truncate">
            {t(download.unzipped ? "canva.saveFromZip" : "canva.saveFrom", { name: download.name })}
          </Caption>
          {download.groups.map((group) => {
            const options: SelectOption[] = (folders[group.group] ?? []).map((folder) => ({
              value: folder.path,
              label: folder.label,
              description: folder.linked ? `${folder.path} · ${t("canva.connectedTag")}` : folder.path,
            }));
            return (
              <FieldRow
                description={group.group === "other" ? t("canva.otherHint") : undefined}
                key={group.group}
                label={t(`canva.groups.${group.group}`, { count: group.count })}
              >
                <Select
                  action={{ label: t("canva.otherFolder"), onSelect: () => void pickOther(group.group) }}
                  aria-label={t(`canva.groups.${group.group}`, { count: group.count })}
                  data-canva-group={group.group}
                  onChange={(value) => setChosen((previous) => ({ ...previous, [group.group]: value }))}
                  options={options}
                  placeholder={t("canva.otherFolder")}
                  size="sm"
                  value={chosen[group.group] ?? ""}
                />
              </FieldRow>
            );
          })}
          {download.skipped > 0 ? <Caption>{t("canva.skipped", { count: download.skipped })}</Caption> : null}
          {error ? (
            <Callout className="py-2" role="alert" tone="danger">
              {error}
            </Callout>
          ) : null}
        </DialogContent>
      </FieldLayoutContext>
      <DialogFooter>
        <Button data-testid="canva-save-cancel" onClick={cancel} variant="ghost">
          {t("common.cancel")}
        </Button>
        <Button data-testid="canva-save" disabled={!canSave} loading={saving} onClick={() => void save()} variant="primary">
          {t("common.save")}
        </Button>
      </DialogFooter>
    </Modal>
  );
}

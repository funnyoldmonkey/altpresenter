import { useEffect, useState } from "react";
import { useT } from "@renderer/lib/i18n/i18n-provider";
import { Button, DialogContent, DialogFooter, DialogHeader, Icon } from "@renderer/components/ui";
import { Modal, ModalTitle } from "@renderer/components/shared/modal";
import { api } from "@renderer/lib/api";
import { loadSongs } from "@renderer/lib/actions/songs";
import { toast } from "@renderer/lib/toast";
import { useSettingsStore } from "@renderer/stores/settings.store";

/**
 * Shown on existing installs updating to independent Backgrounds (`!welcome.pending && !backgrounds.migrated`):
 * lets the user choose or confirm their Backgrounds folder, displays progress while copying starter &
 * legacy theme backgrounds cleanly, and migrates legacy song themes into unified `songs.style`.
 */
export function BackgroundsMigrationModal({ open }: { open: boolean }) {
  const t = useT();
  const savedFolder = useSettingsStore((s) => s.settings["backgrounds.folder"]);
  const loadSettings = useSettingsStore((s) => s.load);
  const [folder, setFolder] = useState<string>("");
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (savedFolder) {
      setFolder(savedFolder);
      return;
    }
    let alive = true;
    void api.backgrounds
      .defaultFolder()
      .then((fallback) => {
        if (alive) setFolder((prev) => prev || fallback);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [open, savedFolder]);

  async function pickFolder() {
    if (running) return;
    const chosen = await api.files.pickFolder(folder || undefined);
    if (chosen !== null) setFolder(chosen);
  }

  async function runMigration() {
    if (running || !folder.trim()) return;
    setRunning(true);
    try {
      const target = folder.trim();
      const result = await api.backgrounds.setup(target);
      await Promise.all([loadSettings(), loadSongs()]);
      toast.success(t("bgMigration.done", { count: result.totalCount }));
    } catch (error) {
      console.warn("[backgrounds] migration failed", error);
      toast.danger(t("bgMigration.error"));
    } finally {
      setRunning(false);
    }
  }

  return (
    <Modal className="max-w-lg" onOpenChange={() => undefined} open={open} size="sm">
      <div data-testid="bg-migration-modal">
        <DialogHeader>
          <ModalTitle>{t("bgMigration.title")}</ModalTitle>
        </DialogHeader>

        <DialogContent className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">{t("bgMigration.body")}</p>
          {running ? (
            <div className="flex flex-col items-center gap-3 rounded-lg border border-border bg-surface-muted/40 p-6 text-center">
              <Icon className="size-8 animate-spin text-primary" name="spinner" />
              <p className="text-sm font-medium text-foreground">{t("bgMigration.running")}</p>
              <p className="text-xs text-muted-foreground break-all">{folder}</p>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-muted-foreground">{t("bgMigration.folderLabel")}</span>
              <div className="flex items-center gap-2 rounded-md border border-border bg-surface-muted/30 px-3 py-2">
                <Icon className="size-4 shrink-0 text-muted-foreground" name="folder" />
                <span className="min-w-0 flex-1 truncate text-sm text-foreground" data-testid="bg-migration-folder" title={folder}>
                  {folder}
                </span>
                <Button onClick={() => void pickFolder()} size="sm" variant="outline">
                  {t("settings.chooseFolder")}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">{t("bgMigration.copyNote")}</p>
            </div>
          )}
        </DialogContent>

        <DialogFooter>
          <Button
            data-testid="bg-migration-confirm"
            disabled={running || !folder.trim()}
            loading={running}
            onClick={() => void runMigration()}
            variant="primary"
          >
            {t("bgMigration.confirm")}
          </Button>
        </DialogFooter>
      </div>
    </Modal>
  );
}

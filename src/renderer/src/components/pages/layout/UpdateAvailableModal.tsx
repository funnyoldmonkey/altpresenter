import { useEffect, useState } from "react";
import { useI18n } from "@renderer/lib/i18n/i18n-provider";
import {
  Badge,
  Button,
  DialogContent,
  DialogFooter,
  DialogHeader,
  ProgressMeter,
} from "@renderer/components/ui";
import { ConfirmModal, Modal, ModalTitle } from "@renderer/components/shared/modal";
import { dropEditorDrafts } from "@renderer/components/shared/editor-screen";
import { quitRiskText, quitRisks } from "@renderer/effects/draft-autosave";
import { commitPendingRemovals } from "@renderer/lib/actions/remove-asset";
import { api } from "@renderer/lib/api";
import { onIpc } from "@renderer/lib/ipc";
import { toast } from "@renderer/lib/toast";
import { type CloseGuardReasons, useUiStore } from "@renderer/stores/ui.store";
import type { Locale } from "@shared/types/settings";
import type { UpdateStatus } from "@shared/types/updates";

const megabytes = (bytes: number, locale: Locale) =>
  new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(bytes / 1_000_000);

function offeredVersion(status: UpdateStatus | null): string | null {
  return status?.kind === "available" || status?.kind === "downloading" || status?.kind === "downloaded"
    ? status.version
    : null;
}

/**
 * Pops up automatically outside Settings › About whenever an available, downloading,
 * or downloaded release is present so operators never miss updates.
 */
export function UpdateAvailableModal({ blocked }: { blocked: boolean }) {
  const { locale, t } = useI18n();
  const settingsSection = useUiStore((s) => s.settingsSection);
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(null);
  const [risks, setRisks] = useState<CloseGuardReasons | null>(null);

  useEffect(() => {
    const stop = onIpc("update-status", setStatus);
    api.updates
      .getStatus()
      .then((current) => setStatus((pushed) => pushed ?? current))
      .catch((error: unknown) => console.warn("[updates] status failed", error));
    return stop;
  }, []);

  const version = offeredVersion(status);
  const open = !blocked && settingsSection !== "about" && version !== null && dismissedVersion !== version;
  const failed = () => toast.danger(t("settings.updatesErrors.unknown"));

  const installLabel =
    status?.kind === "downloaded" && status.opensInstaller
      ? t("settings.updatesOpenInstaller")
      : t("settings.updatesInstallNow");

  function installNow() {
    const found = quitRisks();
    if (found) setRisks(found);
    else void quitToInstall().catch(failed);
  }

  async function quitToInstall(): Promise<void> {
    await commitPendingRemovals();
    await api.updates.install("now");
  }

  const readyDescription =
    status?.kind === "downloaded"
      ? t(
          status.opensInstaller
            ? status.installOnQuit
              ? "settings.updatesState.readyDmgOnQuit"
              : "settings.updatesState.readyDmg"
            : status.installOnQuit
              ? "settings.updatesState.readyOnQuit"
              : "settings.updatesState.ready",
          { version: status.version },
        )
      : null;

  return (
    <>
      <Modal
        className="max-w-md"
        onOpenChange={(next) => {
          if (!next && version) setDismissedVersion(version);
        }}
        open={open}
        size="sm"
      >
        <div data-testid="update-available-modal">
          <DialogHeader>
            <ModalTitle>{t("settings.updatesNew")}</ModalTitle>
            {version ? <Badge variant="blue">v{version}</Badge> : null}
          </DialogHeader>

          <DialogContent className="flex flex-col gap-3">
            {status?.kind === "available" ? (
              <>
                <p className="text-sm text-foreground">{t("settings.updatesState.available", { version: status.version })}</p>
                <p className="text-xs text-muted-foreground">{t("settings.updatesPopupNote")}</p>
              </>
            ) : status?.kind === "downloading" ? (
              <ProgressMeter
                aria-label={t("settings.updatesProgress")}
                detail={
                  status.total > 0
                    ? t("settings.updatesSize", {
                        transferred: megabytes(status.transferred, locale),
                        total: megabytes(status.total, locale),
                      })
                    : undefined
                }
                label={t("settings.updatesState.downloading", { version: status.version })}
                readout={new Intl.NumberFormat(locale, { style: "percent" }).format(status.percent / 100)}
                value={status.percent / 100}
              />
            ) : readyDescription ? (
              <p className="text-sm text-foreground">{readyDescription}</p>
            ) : null}
          </DialogContent>

          <DialogFooter>
            <Button
              onClick={() =>
                void api.updates.openReleaseNotes().catch(() => toast.danger(t("settings.updatesNotesFailed")))
              }
              variant="outline"
            >
              {t("settings.updatesNotes")}
            </Button>
            <Button
              onClick={() => {
                if (version) setDismissedVersion(version);
              }}
              variant="ghost"
            >
              {t("settings.updatesLater")}
            </Button>
            {status?.kind === "available" ? (
              <Button onClick={() => void api.updates.download().catch(failed)} variant="primary">
                {t("settings.updatesDownload")}
              </Button>
            ) : status?.kind === "downloaded" ? (
              <>
                {status.installOnQuit ? null : (
                  <Button onClick={() => void api.updates.install("onQuit").catch(failed)} variant="outline">
                    {t("settings.updatesInstallOnQuit")}
                  </Button>
                )}
                <Button onClick={installNow} variant="primary">
                  {installLabel}
                </Button>
              </>
            ) : null}
          </DialogFooter>
        </div>
      </Modal>

      <ConfirmModal
        confirmLabel={installLabel}
        danger
        description={quitRiskText(risks)}
        onConfirm={() => {
          if (risks?.editor) dropEditorDrafts();
          return quitToInstall();
        }}
        onOpenChange={(next) => {
          if (!next) setRisks(null);
        }}
        open={risks !== null}
        title={t("settings.updatesInstallTitle")}
      />
    </>
  );
}

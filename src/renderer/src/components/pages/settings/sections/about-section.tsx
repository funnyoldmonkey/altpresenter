import { useEffect, useRef, useState } from "react";
import { NDI_TRADEMARK } from "@shared/types/ndi";
import { useI18n, type Translate } from "@renderer/lib/i18n/i18n-provider";
import {
  Badge,
  Button,
  Caption,
  FieldGroup,
  FieldRow,
  Icon,
  ProgressMeter,
  Switch,
  Wordmark,
} from "@renderer/components/ui";
import { ConfirmModal } from "@renderer/components/shared/modal";
import { dropEditorDrafts } from "@renderer/components/shared/editor-screen";
import { quitRiskText, quitRisks } from "@renderer/effects/draft-autosave";
import { api } from "@renderer/lib/api";
import { onIpc } from "@renderer/lib/ipc";
import { toast } from "@renderer/lib/toast";
import { useSettingsStore } from "@renderer/stores/settings.store";
import { type CloseGuardReasons, useUiStore } from "@renderer/stores/ui.store";
import type { Locale } from "@shared/types/settings";
import { canCheck, type UpdateStatus } from "@shared/types/updates";
import { commitPendingRemovals } from "@renderer/lib/actions/remove-asset";

/** Main's update status, kept current. Subscribed before asking, and the
 *  answer never overwrites an event that arrived first. */
function useUpdateStatus(): UpdateStatus | null {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  useEffect(() => {
    const stop = onIpc("update-status", setStatus);
    api.updates
      .getStatus()
      .then((current) => setStatus((pushed) => pushed ?? current))
      .catch((error: unknown) => console.warn("[updates] status failed", error));
    return stop;
  }, []);
  return status;
}

/** The version on offer, while there is one. */
function offeredVersion(status: UpdateStatus | null): string | null {
  return status?.kind === "available" || status?.kind === "downloading" || status?.kind === "downloaded"
    ? status.version
    : null;
}

function describe(status: UpdateStatus | null, t: Translate, locale: Locale): string | undefined {
  switch (status?.kind) {
    case undefined:
      return undefined;
    case "unsupported":
    case "idle":
    case "checking":
      return t(`settings.updatesState.${status.kind}`);
    case "upToDate":
      return t("settings.updatesState.upToDate", {
        time: new Date(status.checkedAt).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }),
      });
    case "available":
      return t("settings.updatesState.available", { version: status.version });
    case "downloading":
      return t("settings.updatesState.downloading", { version: status.version });
    case "downloaded":
      return t(
        status.opensInstaller
          ? status.installOnQuit
            ? "settings.updatesState.readyDmgOnQuit"
            : "settings.updatesState.readyDmg"
          : status.installOnQuit
            ? "settings.updatesState.readyOnQuit"
            : "settings.updatesState.ready",
        { version: status.version },
      );
    case "error":
      return t(`settings.updatesErrors.${status.code}`);
  }
}

/** Megabytes as the operating system counts them (Finder, Explorer's «MB»). */
const megabytes = (bytes: number, locale: Locale) =>
  new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(bytes / 1_000_000);

/** About page: AltPresenter branding, free-and-open-source line, Jall Fiel
 *  attribution, version & GitHub updates, logs/license, and core capabilities. */
export function AboutSection() {
  const { t, locale } = useI18n();
  const status = useUpdateStatus();
  const autoCheck = useSettingsStore((s) => s.settings["updates.autoCheck"]);
  const updateSettings = useSettingsStore((s) => s.update);
  const updateRedirectHighlight = useUiStore((s) => s.updateRedirectHighlight);
  const highlightBannerRef = useRef<HTMLDivElement>(null);
  /** «Restart and update» with something at risk: the close's own question. */
  const [risks, setRisks] = useState<CloseGuardReasons | null>(null);
  const offered = offeredVersion(status);

  useEffect(() => {
    if (offered && updateRedirectHighlight) {
      highlightBannerRef.current?.scrollIntoView?.({ block: "nearest" });
    }
  }, [offered, updateRedirectHighlight]);
  const failed = () => toast.danger(t("settings.updatesErrors.unknown"));
  const installLabel =
    status?.kind === "downloaded" && status.opensInstaller
      ? t("settings.updatesOpenInstaller")
      : t("settings.updatesInstallNow");

  /** Installing quits the app, so it asks exactly when a quit would — and
   *  before main starts the installer, which kills the app within seconds
   *  whatever is answered after. */
  function installNow() {
    const found = quitRisks();
    if (found) setRisks(found);
    else void quitToInstall().catch(failed);
  }

  /** This quit skips main's close request, so a removal still in its undo window is done here (audit D14). */
  async function quitToInstall(): Promise<void> {
    await commitPendingRemovals();
    await api.updates.install("now");
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-start justify-between gap-5 py-2">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <Wordmark className="text-5xl" />
            <Badge className="select-text">v{__APP_VERSION__}</Badge>
          </div>
          <Caption className="select-text">{t("settings.aboutTagline")}</Caption>
          <p className="select-text text-sm font-medium text-foreground">{t("settings.aboutMinistry")}</p>
          <p className="select-text text-xs text-muted-foreground">{t("settings.aboutBuiltBy")}</p>
        </div>
      </div>

      {offered ? (
        <div
          className="flex items-start gap-3 rounded-lg border border-accent/60 bg-accent/12 px-4 py-3 ring-1 ring-accent/30"
          data-redirected={updateRedirectHighlight ? "true" : undefined}
          data-testid="update-highlight-banner"
          ref={highlightBannerRef}
        >
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md bg-accent/20 text-accent-ink">
            <Icon className="size-4" name="download" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-foreground">
                {status?.kind === "downloaded"
                  ? "Update ready to install"
                  : status?.kind === "downloading"
                    ? "Downloading update"
                    : "New update available"}
              </p>
              <Badge variant="blue">v{offered}</Badge>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {status?.kind === "downloaded"
                ? `AltPresenter v${offered} is downloaded and ready to install below.`
                : status?.kind === "downloading"
                  ? `Downloading AltPresenter v${offered}. Installation options will appear below once complete.`
                  : updateRedirectHighlight
                    ? "AltPresenter opened Settings › About because a new version is available. Click Download below to update."
                    : `AltPresenter v${offered} is ready to download below.`}
            </p>
          </div>
        </div>
      ) : null}

      <FieldGroup title={t("settings.groups.about")}>
        <FieldRow description={t("settings.versionDesc")} label={t("settings.version")}>
          <Caption className="select-text">{__APP_VERSION__}</Caption>
        </FieldRow>
        <div
          className={offered ? "border-l-2 border-l-accent bg-accent/10 transition-colors" : undefined}
          data-highlighted={offered ? "true" : undefined}
          data-testid="updates-highlight-row"
        >
          <FieldRow
            description={
              status?.kind === "downloading" ? (
                <ProgressMeter
                  aria-label={t("settings.updatesProgress")}
                  className="mt-2"
                  detail={
                    status.total > 0
                      ? t("settings.updatesSize", {
                          transferred: megabytes(status.transferred, locale),
                          total: megabytes(status.total, locale),
                        })
                      : undefined
                  }
                  label={describe(status, t, locale)}
                  readout={new Intl.NumberFormat(locale, { style: "percent" }).format(status.percent / 100)}
                  value={status.percent / 100}
                />
              ) : (
                describe(status, t, locale)
              )
            }
            label={
              offered ? (
                <span className="flex items-center gap-2">
                  {t("settings.updates")}
                  <Badge variant="blue">{offered}</Badge>
                </span>
              ) : (
                t("settings.updates")
              )
            }
          >
            {status?.kind === "available" ? (
              <Button onClick={() => void api.updates.download().catch(failed)} size="sm" variant="primary">
                {t("settings.updatesDownload")}
              </Button>
            ) : status?.kind === "downloading" ? null : status?.kind === "downloaded" ? (
              <>
                {status.installOnQuit ? null : (
                  <Button onClick={() => void api.updates.install("onQuit").catch(failed)} size="sm" variant="outline">
                    {t("settings.updatesInstallOnQuit")}
                  </Button>
                )}
                <Button onClick={installNow} size="sm" variant="primary">
                  {installLabel}
                </Button>
              </>
            ) : (
              <Button
                disabled={status === null || !canCheck(status)}
                onClick={() => void api.updates.check().catch(failed)}
                size="sm"
                variant="outline"
              >
                {t("settings.updatesCheck")}
              </Button>
            )}
          </FieldRow>
        </div>
        {status && status.kind !== "unsupported" ? (
          <FieldRow description={t("settings.updatesAutoCheckDesc")} label={t("settings.updatesAutoCheck")}>
            <Switch
              checked={autoCheck}
              onChange={(e) => void updateSettings({ "updates.autoCheck": e.target.checked })}
            />
          </FieldRow>
        ) : null}
        <FieldRow description={t("settings.logsDesc")} label={t("settings.logs")}>
          <Button
            onClick={() => void api.system.openLogsFolder().catch(() => toast.danger(t("settings.logsError")))}
            size="sm"
            variant="outline"
          >
            {t("settings.logsOpen")}
          </Button>
        </FieldRow>
        <FieldRow label={t("settings.trademarks")}>
          <Caption className="select-text">{NDI_TRADEMARK}</Caption>
        </FieldRow>
      </FieldGroup>

      <FieldGroup title={t("settings.aboutCapabilitiesTitle")}>
        <FieldRow description={t("settings.aboutCapProjectionDesc")} label={t("settings.aboutCapProjectionTitle")}>
          <Badge>LIVE</Badge>
        </FieldRow>
        <FieldRow description={t("settings.aboutCapBibleDesc")} label={t("settings.aboutCapBibleTitle")}>
          <Badge>FTS5</Badge>
        </FieldRow>
        <FieldRow description={t("settings.aboutCapMediaDesc")} label={t("settings.aboutCapMediaTitle")}>
          <Badge>libmpv</Badge>
        </FieldRow>
        <FieldRow description={t("settings.aboutCapReliabilityDesc")} label={t("settings.aboutCapReliabilityTitle")}>
          <Badge>NDI®</Badge>
        </FieldRow>
      </FieldGroup>

      <ConfirmModal
        confirmLabel={installLabel}
        danger
        description={quitRiskText(risks)}
        onConfirm={() => {
          if (risks?.editor) dropEditorDrafts();
          return quitToInstall();
        }}
        onOpenChange={(open) => {
          if (!open) setRisks(null);
        }}
        open={risks !== null}
        title={t("settings.updatesInstallTitle")}
      />
    </div>
  );
}

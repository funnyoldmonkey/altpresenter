import { useEffect, useState } from "react";
import { Button, Icon, IconButton, LoadingState } from "@renderer/components/ui";
import { useT } from "@renderer/lib/i18n/i18n-provider";
import { api } from "@renderer/lib/api";
import { onIpc } from "@renderer/lib/ipc";
import { useCanvaWindow } from "@renderer/lib/hooks/use-canva-window";
import { CANVA_PANEL_PX, CANVA_TOP_BAR_PX, type CanvaDownloadReady } from "@shared/types/canva";
import type { SettingsMap } from "@shared/types/settings";
import { CanvaFilePanel } from "./CanvaFilePanel";
import { CanvaSaveDialog } from "./CanvaSaveDialog";

/** How long the bar keeps a «Saved…» or «didn't download» line. */
const STATUS_MS = 6000;

/**
 * The Canva window's own page (`main/windows/canva-window.ts`): a bar, the file panel, and the save box for what
 * Canva downloads. canva.com itself is NOT in this page: main lays it over the area right of the panel and under the
 * bar, at `CANVA_TOP_BAR_PX` / `CANVA_PANEL_PX`, so this page draws exactly those sizes. That view floats above this
 * page, which is why nothing here may open over its area (a menu, a toast, an app tooltip): the buttons use the OS's
 * own tooltip (`title`), which is a window of its own, and the save box hides the view while it is open.
 */
export function CanvaApp() {
  const t = useT();
  const win = useCanvaWindow();
  const [settings, setSettings] = useState<SettingsMap | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const [queue, setQueue] = useState<CanvaDownloadReady[]>([]);
  const [status, setStatus] = useState<{ text: string; until: number | null } | null>(null);
  const [savedTick, setSavedTick] = useState(0);

  useEffect(() => {
    void api.settings
      .get()
      .then((loaded) => {
        document.documentElement.dataset["theme"] = loaded["ui.theme"];
        setSettings(loaded);
        setPanelOpen(loaded["canva.panelOpen"]);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const stopStatus = onIpc("canva-download-status", (next) => {
      if (next.state === "failed") setStatus({ text: t("canva.downloadFailed", { name: next.name }), until: Date.now() + STATUS_MS });
      else setStatus({ text: t(next.state === "downloading" ? "canva.downloading" : "canva.unpacking", { name: next.name }), until: null });
    });
    const stopReady = onIpc("canva-download", (ready) => {
      setStatus(null);
      setQueue((previous) => [...previous, ready]);
    });
    return () => {
      stopStatus();
      stopReady();
    };
  }, [t]);

  useEffect(() => {
    if (status?.until == null) return;
    const timer = setTimeout(() => setStatus(null), Math.max(0, status.until - Date.now()));
    return () => clearTimeout(timer);
  }, [status]);

  const current = queue[0];
  const covered = current !== undefined;
  useEffect(() => {
    void api.canva.setLayout({ panel: panelOpen, covered }).catch(() => undefined);
  }, [panelOpen, covered]);

  function togglePanel(): void {
    const next = !panelOpen;
    setPanelOpen(next);
    void api.settings.set({ "canva.panelOpen": next }).catch(() => undefined);
  }

  const toolTitle = (label: string) => ({ "aria-label": label, title: label });

  return (
    <div className="flex h-full flex-col bg-background text-foreground">
      <header
        className="app-drag flex shrink-0 items-center gap-1 border-b border-border bg-surface px-1.5"
        style={{ height: CANVA_TOP_BAR_PX }}
      >
        <IconButton
          {...toolTitle(panelOpen ? t("canva.hideFiles") : t("canva.showFiles"))}
          data-testid="canva-toggle-files"
          onClick={togglePanel}
          toggled={panelOpen}
          variant="ghost"
        >
          <Icon name="panelLeft" />
        </IconButton>
        <span className="flex min-w-0 items-center gap-1.5 px-1.5 text-sm font-medium">
          <Icon className="text-accent-ink" name="palette" />
          <span className="truncate">{t("canva.title")}</span>
        </span>
        <span aria-live="polite" className="min-w-0 flex-1 truncate px-2 text-xs text-muted-foreground" data-testid="canva-status" role="status">
          {status?.text ?? ""}
        </span>
        <IconButton
          {...toolTitle(t("canva.back"))}
          data-testid="canva-back"
          disabled={!win.canGoBack}
          onClick={() => void api.canva.back()}
          variant="ghost"
        >
          <Icon name="arrowLeft" />
        </IconButton>
        <IconButton {...toolTitle(t("canva.reload"))} data-testid="canva-reload" onClick={() => void api.canva.reload()} variant="ghost">
          <Icon name="refresh" />
        </IconButton>
        <IconButton {...toolTitle(t("canva.minimize"))} data-testid="canva-minimize" onClick={() => void api.canva.minimize()} variant="ghost">
          <Icon name="chevronDown" />
        </IconButton>
        <IconButton
          {...toolTitle(win.maximized ? t("canva.restore") : t("canva.maximize"))}
          data-testid="canva-maximize"
          onClick={() => void api.canva.toggleMaximize()}
          variant="ghost"
        >
          <Icon name={win.maximized ? "unmaximize" : "maximize"} />
        </IconButton>
        <IconButton {...toolTitle(t("canva.close"))} data-testid="canva-close" onClick={() => void api.canva.close()} variant="ghost">
          <Icon name="close" />
        </IconButton>
      </header>
      <div className="flex min-h-0 flex-1">
        {panelOpen && settings ? (
          <CanvaFilePanel refreshKey={savedTick} settings={settings} width={CANVA_PANEL_PX} />
        ) : null}
        {/* Under canva.com's view: seen while it loads, when it can't be reached, and behind the save box. */}
        <main className="flex min-w-0 flex-1 items-center justify-center p-6">
          {win.page === "failed" ? (
            <LoadingState
              action={
                <Button onClick={() => void api.canva.reload()} size="sm" variant="outline">
                  {t("canva.retry")}
                </Button>
              }
              surface="panel"
              title={t("canva.failed")}
              tone="failed"
            />
          ) : covered ? null : (
            <LoadingState surface="panel" title={t("canva.loading")} />
          )}
        </main>
      </div>
      {current ? (
        <CanvaSaveDialog
          download={current}
          key={current.id}
          onDone={(message) => {
            setQueue((previous) => previous.slice(1));
            if (message) {
              setStatus({ text: message, until: Date.now() + STATUS_MS });
              setSavedTick((tick) => tick + 1);
            }
          }}
        />
      ) : null}
    </div>
  );
}

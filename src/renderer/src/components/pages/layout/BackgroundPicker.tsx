import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@renderer/lib/i18n/i18n-provider";
import { Button, Caption, Icon, IconButton, Tooltip } from "@renderer/components/ui";
import { api } from "@renderer/lib/api";
import { goLiveWithBackground } from "@renderer/lib/actions/playback";
import { cn } from "@renderer/lib/utils";
import { useSettingsStore } from "@renderer/stores/settings.store";
import type { ActiveBackground, BackgroundItem } from "@shared/types/backgrounds";
import { assetThumbUrl } from "@shared/urls";
import { InputPicture } from "@renderer/components/shared/input-picture";
import { findInputDevice, listInputDevices } from "@renderer/lib/input-streams";
import { useInputDevicesStore } from "@renderer/stores/input-devices.store";

/**
 * Top-bar BG selector: opens a compact grid popover of images and looping videos
 * from the configured Backgrounds folder. Selecting one updates `backgrounds.active`
 * immediately for both Songs and Bible verses with zero cut/restart when switching.
 */
export function BackgroundPicker() {
  const t = useT();
  const active = useSettingsStore((s) => s.settings["backgrounds.active"]);
  const folder = useSettingsStore((s) => s.settings["backgrounds.folder"]);
  const update = useSettingsStore((s) => s.update);
  // The cameras and capture devices listed as backgrounds (owner, 2026-12-17), after «None» and before the folder's
  // files — only while their device is connected: unplugged, one leaves the list, and comes back with its device.
  const inputs = useSettingsStore((s) => s.settings["inputs.list"]);
  const devicesReady = useInputDevicesStore((s) => s.ready);
  const videoDevices = useInputDevicesStore((s) => s.video);
  const bgInputs = inputs.filter(
    (input) => input.useAsBackground && (!devicesReady || findInputDevice(input, videoDevices) !== undefined),
  );
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<BackgroundItem[]>([]);
  const [loading, setLoading] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [next, devices] = await Promise.all([api.backgrounds.list(), listInputDevices()]);
      setItems(next);
      useInputDevicesStore.getState().setDevices(devices);
    } catch (error) {
      console.warn("[backgrounds] failed listing folder", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void refresh();
  }, [open, folder, refresh]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const select = (next: ActiveBackground) => {
    void update({ "backgrounds.active": next });
  };
  // Double-click: that background on the screen now, on its own (owner, 2026-12-16).
  const show = async (next: ActiveBackground) => {
    await update({ "backgrounds.active": next });
    await goLiveWithBackground();
  };

  const hasActiveBg = active.kind !== "none";

  return (
    <div className="relative" ref={rootRef}>
      <Tooltip content={t("backgrounds.hint")}>
        <Button
          aria-expanded={open}
          aria-haspopup="dialog"
          className="px-2"
          data-testid="bg-picker-button"
          onClick={() => setOpen((was) => !was)}
          size="sm"
          toggled={hasActiveBg}
          toggledTone="accent"
          variant="outline"
        >
          <Icon name="layers" />
          <span className="@max-[25rem]/onair:sr-only">{t("backgrounds.button")}</span>
        </Button>
      </Tooltip>

      {open ? (
        <div
          aria-label={t("backgrounds.title")}
          className="bg-card border-border fixed right-3 top-12 z-[var(--z-popover)] flex w-[26rem] max-w-[92vw] flex-col gap-2 rounded-xl border p-3 shadow-overlay"
          data-testid="bg-picker-popover"
          role="dialog"
        >
          <div className="flex items-center gap-1.5 border-b border-border pb-2">
            <Icon className="size-4 text-muted-foreground" name="layers" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
              {t("backgrounds.title")}
            </span>
            <Tooltip content={t("backgrounds.refresh")}>
              <IconButton
                aria-label={t("backgrounds.refresh")}
                data-testid="bg-picker-refresh"
                disabled={loading}
                onClick={() => void refresh()}
                size="xs"
                variant="ghost"
              >
                <Icon className={loading ? "animate-spin" : ""} name="refresh" />
              </IconButton>
            </Tooltip>
            <Tooltip content={t("backgrounds.openFolder")}>
              <IconButton
                aria-label={t("backgrounds.openFolder")}
                data-testid="bg-picker-open-folder"
                onClick={() => void api.backgrounds.openFolder()}
                size="xs"
                variant="ghost"
              >
                <Icon name="folderOpen" />
              </IconButton>
            </Tooltip>
          </div>

          <div className="grid max-h-[22rem] grid-cols-3 gap-2 overflow-y-auto pr-0.5">
            <button
              className={cn(
                "bg-surface group relative flex flex-col overflow-hidden rounded-md border text-left transition",
                active.kind === "none"
                  ? "border-primary ring-primary/40 ring-2"
                  : "border-border hover:border-foreground/40",
              )}
              data-testid="bg-tile-none"
              onClick={() => select({ kind: "none" })}
              type="button"
            >
              <div className="relative flex aspect-video w-full items-center justify-center bg-black text-xs text-white/70">
                {t("backgrounds.noneBadge")}
                {active.kind === "none" ? (
                  <span className="bg-primary text-primary-foreground absolute right-1 top-1 flex size-4 items-center justify-center rounded-full">
                    <Icon className="size-3" name="check" />
                  </span>
                ) : null}
              </div>
              <span className="truncate px-1.5 py-1 text-[11px] font-medium text-foreground">
                {t("backgrounds.none")}
              </span>
            </button>

            {bgInputs.map((input) => {
              const selected = active.kind === "input" && active.inputId === input.id;
              return (
                <button
                  className={cn(
                    "bg-surface group relative flex flex-col overflow-hidden rounded-md border text-left transition",
                    selected
                      ? "border-primary ring-primary/40 ring-2"
                      : "border-border hover:border-foreground/40",
                  )}
                  data-bg-kind="input"
                  data-testid={`bg-tile-input-${input.id}`}
                  key={input.id}
                  onClick={() => select({ kind: "input", inputId: input.id })}
                  onDoubleClick={() => void show({ kind: "input", inputId: input.id })}
                  title={input.name}
                  type="button"
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-black">
                    <InputPicture input={input} />
                    <span
                      className="absolute bottom-1 left-1 inline-flex items-center gap-0.5 rounded-sm bg-black/75 px-1 py-0.5 text-[10px] font-semibold leading-none tracking-wide text-white"
                      data-bg-badge="input"
                    >
                      <Icon className="size-2.5" name="camera" />
                      {t("inputs.badge")}
                    </span>
                    {selected ? (
                      <span className="bg-primary text-primary-foreground absolute right-1 top-1 flex size-4 items-center justify-center rounded-full">
                        <Icon className="size-3" name="check" />
                      </span>
                    ) : null}
                  </div>
                  <span className="truncate px-1.5 py-1 text-[11px] font-medium text-foreground">{input.name}</span>
                </button>
              );
            })}

            {items.map((item) => {
              const selected = active.kind === item.kind && "assetId" in active && active.assetId === item.assetId;
              const badge = item.kind === "video" ? t("backgrounds.videoBadge") : t("backgrounds.imageBadge");
              return (
                <button
                  className={cn(
                    "bg-surface group relative flex flex-col overflow-hidden rounded-md border text-left transition",
                    selected
                      ? "border-primary ring-primary/40 ring-2"
                      : "border-border hover:border-foreground/40",
                  )}
                  data-bg-kind={item.kind}
                  data-testid={`bg-tile-${item.assetId}`}
                  key={item.assetId}
                  onClick={() => select({ kind: item.kind, assetId: item.assetId })}
                  onDoubleClick={() => void show({ kind: item.kind, assetId: item.assetId })}
                  title={item.name}
                  type="button"
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-black">
                    <img
                      alt={item.name}
                      className="size-full object-cover"
                      loading="lazy"
                      src={assetThumbUrl(item.assetId, `${item.sizeBytes}-${item.mtimeMs}`)}
                    />
                    <span
                      className={cn(
                        "absolute bottom-1 left-1 inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-semibold leading-none tracking-wide text-white",
                        item.kind === "video" ? "bg-indigo-600/90" : "bg-black/75",
                      )}
                      data-bg-badge={item.kind}
                    >
                      <Icon className="size-2.5" name={item.kind === "video" ? "video" : "image"} />
                      {badge}
                    </span>
                    {selected ? (
                      <span className="bg-primary text-primary-foreground absolute right-1 top-1 flex size-4 items-center justify-center rounded-full">
                        <Icon className="size-3" name="check" />
                      </span>
                    ) : null}
                  </div>
                  <span className="truncate px-1.5 py-1 text-[11px] font-medium text-foreground">
                    {item.name}
                  </span>
                </button>
              );
            })}
          </div>

          {items.length === 0 && bgInputs.length === 0 && !loading ? (
            <Caption className="py-1 text-center">{t("backgrounds.empty")}</Caption>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

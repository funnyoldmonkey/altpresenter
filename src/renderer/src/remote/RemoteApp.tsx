import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useT } from "@renderer/lib/i18n/i18n-provider";
import { Button, Icon, type IconName } from "@renderer/components/ui";
import { cn } from "@renderer/lib/utils";
import type { RemoteSendTarget, RemoteState } from "@shared/types/remote";
import { frameUrl, rpc, useRemote, type Connection } from "./client";
import { LiveTab } from "./tabs/LiveTab";
import { ScheduleTab } from "./tabs/ScheduleTab";
import { BibleTab } from "./tabs/BibleTab";
import { SongsTab } from "./tabs/SongsTab";
import { MediaTab } from "./tabs/MediaTab";
import { FunctionsTab } from "./tabs/FunctionsTab";

/** What the phone has picked and not sent yet: only on the phone, never in the PC's PREVIEW. */
export type Ready = { label: string; detail?: string | undefined; target: RemoteSendTarget };

export type RemoteContext = {
  state: RemoteState;
  ready: Ready | null;
  pick: (ready: Ready | null) => void;
  /** Runs a request, reporting a failure in the banner. */
  act: (request: Parameters<typeof rpc>[0]) => Promise<boolean>;
};

type TabId = "live" | "schedule" | "bible" | "songs" | "media" | "functions";
const TABS: { id: TabId; icon: IconName }[] = [
  { id: "live", icon: "display" },
  { id: "schedule", icon: "layers" },
  { id: "bible", icon: "bible" },
  { id: "songs", icon: "song" },
  { id: "media", icon: "media" },
  { id: "functions", icon: "functions" },
];

/** The phone's GO LIVE waits this long before it answers again: the PC's own guard against a double press. */
const GO_LIVE_HOLD_MS = 600;
/** STOP turns the projector off: held this long, never a tap. */
const STOP_HOLD_MS = 1000;

export function RemoteApp() {
  const t = useT();
  const { connection, state, frameVersion } = useRemote();
  const [tab, setTab] = useState<TabId>("live");
  const [visited, setVisited] = useState<readonly TabId[]>(["live"]);
  const [ready, setReady] = useState<Ready | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showPicture, setShowPicture] = useState(readPicturePref);

  function selectTab(next: TabId) {
    setTab(next);
    setVisited((current) => (current.includes(next) ? current : [...current, next]));
  }

  const act = useCallback(async (request: Parameters<typeof rpc>[0]) => {
    try {
      await rpc(request);
      setError(null);
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      return false;
    }
  }, []);

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), 5000);
    return () => clearTimeout(timer);
  }, [error]);

  if (connection === "unpaired") return <Unpaired />;
  // Reconnecting, the buttons stay: a tap made meanwhile is sent once the line is back (`rpc` tries twice).
  const online = (connection === "online" || connection === "reconnecting") && state !== null;
  const context: RemoteContext | null = state ? { state, ready, pick: setReady, act } : null;

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <header className="flex h-10 shrink-0 items-center gap-2 border-b border-border bg-surface px-2.5">
        <Icon className="text-accent-ink" name="smartphone" />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{t("remote.title")}</span>
        <ConnectionBadge connection={connection} />
      </header>

      <LiveBar
        onToggle={() =>
          setShowPicture((was) => {
            writePicturePref(!was);
            return !was;
          })
        }
        showPicture={showPicture}
        state={state}
      />
      {showPicture ? <LivePicture frameVersion={frameVersion} state={state} /> : null}

      <div aria-label={t("remote.tabsLabel")} className="flex shrink-0 border-b border-border bg-surface" role="tablist">
        {TABS.map(({ icon, id }) => (
          <button
            aria-selected={tab === id}
            className={cn(
              "focus-ring-inset flex h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-2xs font-medium transition-colors",
              tab === id ? "bg-active text-foreground" : "text-muted-foreground",
            )}
            data-testid={`remote-tab-${id}`}
            key={id}
            onClick={() => selectTab(id)}
            role="tab"
            type="button"
          >
            <Icon className="size-4" name={icon} />
            <span className="truncate">{t(`remote.tabs.${id}`)}</span>
          </button>
        ))}
      </div>

      <main className="min-h-0 flex-1 overflow-hidden">
        {context ? (
          <TabBody context={context} tab={tab} visited={visited} />
        ) : (
          <p className="p-6 text-center text-sm text-muted-foreground">{t("remote.connecting")}</p>
        )}
      </main>

      {error ? (
        <div className="shrink-0 border-t border-border bg-card px-3 py-2 text-sm text-danger-ink" data-testid="remote-error" role="alert">
          {error}
        </div>
      ) : null}

      <footer className="shrink-0 border-t border-border bg-surface px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {ready ? <ReadyCard act={act} disabled={!online} onDone={() => setReady(null)} ready={ready} /> : null}
        <ControlStrip act={act} disabled={!online} state={state} />
      </footer>
    </div>
  );
}

function TabBody({ context, tab, visited }: { context: RemoteContext; tab: TabId; visited: readonly TabId[] }) {
  return (
    <>
      {TABS.filter(({ id }) => visited.includes(id)).map(({ id }) => {
        const active = id === tab;
        return (
          <div
            className={active ? "h-full overflow-y-auto overscroll-contain" : "hidden"}
            hidden={!active}
            key={id}
            role="tabpanel"
          >
            {id === "live" ? (
              <LiveTab context={context} />
            ) : id === "schedule" ? (
              <ScheduleTab context={context} />
            ) : id === "bible" ? (
              <BibleTab context={context} />
            ) : id === "songs" ? (
              <SongsTab active={active} context={context} />
            ) : id === "media" ? (
              <MediaTab active={active} context={context} />
            ) : (
              <FunctionsTab active={active} context={context} />
            )}
          </div>
        );
      })}
    </>
  );
}

function ConnectionBadge({ connection }: { connection: Connection }) {
  const t = useT();
  const online = connection === "online";
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground" data-testid="remote-connection" role="status">
      <span
        className={cn(
          "size-2 rounded-full",
          online ? "bg-success" : connection === "connecting" || connection === "reconnecting" ? "bg-warning" : "bg-danger",
        )}
      />
      {t(`remote.connection.${connection}`)}
    </span>
  );
}

/** Whether the phone shows the projector's picture: off unless asked for (owner, 2026-12-11 — the room's screen is in
 *  view anyway, and the controls need the space), and remembered on this phone. */
const PICTURE_STORAGE = "altpresenter.remote.picture";

function readPicturePref(): boolean {
  try {
    return window.localStorage.getItem(PICTURE_STORAGE) === "on";
  } catch {
    return false;
  }
}

function writePicturePref(on: boolean): void {
  try {
    window.localStorage.setItem(PICTURE_STORAGE, on ? "on" : "off");
  } catch {
    // No storage (a private window): the choice lasts as long as the page.
  }
}

/** One slim line: what is live, and the button that shows or hides the projector's picture. */
function LiveBar({ onToggle, showPicture, state }: { onToggle: () => void; showPicture: boolean; state: RemoteState | null }) {
  const t = useT();
  const caption = state ? liveCaption(state, t) : t("remote.connecting");
  const onAir = state !== null && state.overlay === "none" && state.hasBase;
  return (
    <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border bg-surface px-2.5">
      <span
        className={cn(
          "min-w-0 flex-1 truncate rounded-sm px-2 py-1 text-sm font-medium",
          onAir ? "bg-on-air text-on-air-foreground" : "bg-card text-foreground",
        )}
        data-testid="remote-live-caption"
      >
        {caption}
      </span>
      <Button
        aria-expanded={showPicture}
        aria-label={showPicture ? t("remote.hidePicture") : t("remote.showPicture")}
        data-testid="remote-picture-toggle"
        onClick={onToggle}
        size="sm"
        toggled={showPicture}
        variant="outline"
      >
        <Icon name="display" />
        {t("remote.picture")}
      </Button>
    </div>
  );
}

/** What the projector shows, about once a second. */
function LivePicture({ frameVersion, state }: { frameVersion: number | null; state: RemoteState | null }) {
  const t = useT();
  return (
    <div className="flex shrink-0 justify-center bg-black">
      <div className="relative aspect-video h-[22vh] max-h-52 max-w-full">
        {frameVersion !== null ? (
          <img alt={t("remote.pictureAlt")} className="size-full object-contain" data-testid="remote-picture" src={frameUrl(frameVersion)} />
        ) : (
          <div className="flex size-full items-center justify-center text-sm text-muted-foreground">
            {state?.projectorOpen ? t("remote.noPicture") : t("remote.projectorOff")}
          </div>
        )}
      </div>
    </div>
  );
}

function liveCaption(state: RemoteState, t: ReturnType<typeof useT>): string {
  if (state.overlay === "black") return t("remote.caption.black");
  if (state.overlay === "logo") return t("remote.caption.logo");
  const live = state.live;
  switch (live.kind) {
    case "none":
      return t("remote.caption.nothing");
    case "background":
      return live.name ? `${t("remote.liveBackground")} · ${live.name}` : t("remote.liveBackground");
    case "input":
      return live.name ? `${t("remote.liveInput")} · ${live.name}` : t("remote.liveInput");
    case "song":
      return `${live.title} · ${live.slides[live.slideIndex - 1]?.short ?? ""}`;
    case "bible":
      return live.versionLabel ? `${live.reference} · ${live.versionLabel}` : live.reference;
    case "deck":
      return `${live.name} · ${live.slideIndex}/${live.total || "…"}`;
    case "video":
    case "image":
      return live.name;
    case "timer":
      return live.name;
  }
}

/** The phone's pick, and the one GO LIVE that sends it — saying exactly what it sends. */
function ReadyCard({ act, disabled, onDone, ready }: { act: RemoteContext["act"]; disabled: boolean; onDone: () => void; ready: Ready }) {
  const t = useT();
  const [holding, setHolding] = useState(false);
  async function send() {
    if (holding) return;
    setHolding(true);
    const ok = await act({ op: "send", target: ready.target });
    setTimeout(() => setHolding(false), GO_LIVE_HOLD_MS);
    if (ok) onDone();
  }
  return (
    <div className="mb-2 flex items-center gap-2 rounded-md border border-border bg-card p-2" data-testid="remote-ready">
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs text-muted-foreground">{t("remote.ready")}</p>
        <p className="truncate text-sm font-medium">{ready.label}</p>
        {ready.detail ? <p className="truncate text-xs text-muted-foreground">{ready.detail}</p> : null}
      </div>
      <Button aria-label={t("remote.cancelReady")} onClick={onDone} size="touch" variant="ghost">
        <Icon name="close" />
      </Button>
      <Button
        aria-label={t("remote.goLiveWith", { name: ready.label })}
        data-testid="remote-go-live"
        disabled={disabled || holding}
        onClick={() => void send()}
        size="touch"
        variant="live"
      >
        <Icon name="play" />
        {t("remote.goLive")}
      </Button>
    </div>
  );
}

function ControlStrip({ act, disabled, state }: { act: RemoteContext["act"]; disabled: boolean; state: RemoteState | null }) {
  const t = useT();
  const overlay = state?.overlay ?? "none";
  const hasBase = state?.hasBase ?? false;
  const projectorOpen = state?.projectorOpen ?? false;
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2">
        <Button aria-label={t("remote.prev")} className="h-12" data-testid="remote-prev" disabled={disabled} onClick={() => void act({ op: "step", direction: -1 })} size="touch" variant="outline">
          <Icon className="size-6" name="prev" />
          {t("remote.prev")}
        </Button>
        <Button aria-label={t("remote.next")} className="h-12" data-testid="remote-next" disabled={disabled} onClick={() => void act({ op: "step", direction: 1 })} size="touch" variant="outline">
          {t("remote.next")}
          <Icon className="size-6" name="next" />
        </Button>
      </div>
      <div className="grid grid-cols-4 gap-2">
        <Button
          className="px-1"
          data-testid="remote-black"
          disabled={disabled}
          onClick={() => void act({ op: "overlay", overlay: "black" })}
          size="touch"
          toggled={overlay === "black"}
          toggledTone="warning"
          variant="outline"
        >
          {t("remote.black")}
        </Button>
        <Button
          className="px-1"
          data-testid="remote-logo"
          disabled={disabled}
          onClick={() => void act({ op: "overlay", overlay: "logo" })}
          size="touch"
          toggled={overlay === "logo"}
          toggledTone="warning"
          variant="outline"
        >
          {t("remote.logo")}
        </Button>
        <Button
          className="px-1"
          data-testid="remote-live"
          disabled={disabled || !hasBase}
          onClick={() => void act({ op: "uncover" })}
          size="touch"
          toggled={projectorOpen && overlay === "none" && hasBase}
          toggledTone="onAir"
          variant="outline"
        >
          {t("remote.live")}
        </Button>
        <HoldButton disabled={disabled || !projectorOpen} label={t("remote.stop")} onHeld={() => void act({ op: "stop" })} />
      </div>
    </div>
  );
}

/** STOP: pressed and held for a second, with a bar filling up; let go early and nothing happens. */
function HoldButton({ disabled, label, onHeld }: { disabled: boolean; label: string; onHeld: () => void }) {
  const t = useT();
  const [holding, setHolding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
  };
  useEffect(() => cancel, []);
  return (
    <Button
      aria-label={t("remote.stopHint")}
      className="relative px-1 select-none"
      data-testid="remote-stop"
      disabled={disabled}
      onContextMenu={(e) => e.preventDefault()}
      onPointerCancel={cancel}
      onPointerDown={() => {
        if (disabled) return;
        setHolding(true);
        timer.current = setTimeout(() => {
          timer.current = null;
          setHolding(false);
          onHeld();
        }, STOP_HOLD_MS);
      }}
      onPointerLeave={cancel}
      onPointerUp={cancel}
      size="touch"
      variant="outline"
    >
      {label}
      <span
        aria-hidden="true"
        className={cn("absolute inset-x-0 bottom-0 h-1 origin-left bg-danger", holding ? "scale-x-100 transition-transform duration-1000 ease-linear" : "scale-x-0")}
      />
    </Button>
  );
}

function Unpaired() {
  const t = useT();
  return (
    <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-background p-6 text-center text-foreground" data-testid="remote-unpaired">
      <Icon className="size-10 text-muted-foreground" name="smartphone" />
      <p className="text-lg font-medium">{t("remote.unpairedTitle")}</p>
      <p className="text-sm text-muted-foreground">{t("remote.unpairedHint")}</p>
    </div>
  );
}

/** A section's heading inside a tab. */
export function TabSection({
  children = null,
  pinned = false,
  title,
  trailing,
}: {
  children?: ReactNode;
  /** Kept at the top while the rest of the tab scrolls under it: the controls used most, never scrolled away. */
  pinned?: boolean;
  title?: string;
  trailing?: ReactNode;
}) {
  return (
    <section className={cn("flex flex-col gap-1.5 p-2", pinned && "sticky top-0 z-10 border-b border-border bg-background")}>
      {title || trailing ? (
        <div className="flex items-center justify-between gap-2">
          {title ? <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h2> : <span />}
          {trailing}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** One tappable row of a list: big enough for a thumb, the picked one marked, the live one with the on-air rail. */
const LONG_PRESS_MS = 550;
const LONG_PRESS_MOVE_PX = 10;

export function PickRow({
  autoScroll = false,
  children,
  detail,
  leading,
  live = false,
  onLongPress,
  onPick,
  picked = false,
  testId,
}: {
  /** Brought into view when it becomes true: the live verse or slide, the picked verse. */
  autoScroll?: boolean;
  children: ReactNode;
  detail?: string | null | undefined;
  leading?: ReactNode;
  live?: boolean;
  onLongPress?: (() => void) | undefined;
  onPick: () => void;
  picked?: boolean;
  testId?: string;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startPoint = useRef<{ x: number; y: number } | null>(null);
  const firedLongPress = useRef(false);

  const clearHold = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    startPoint.current = null;
  };

  useEffect(() => clearHold, []);
  useEffect(() => {
    if (autoScroll) ref.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [autoScroll]);

  return (
    <button
      aria-pressed={picked}
      className={cn(
        "focus-ring-inset relative flex min-h-11 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm select-none transition-colors",
        picked ? "bg-active ring-1 ring-accent ring-inset" : "active:bg-muted",
      )}
      data-live={live || undefined}
      data-testid={testId}
      onClick={() => {
        if (firedLongPress.current) {
          firedLongPress.current = false;
          return;
        }
        onPick();
      }}
      onContextMenu={(e) => {
        if (onLongPress) e.preventDefault();
      }}
      onPointerCancel={clearHold}
      onPointerDown={(e) => {
        if (!onLongPress) return;
        firedLongPress.current = false;
        startPoint.current = { x: e.clientX, y: e.clientY };
        clearHold();
        startPoint.current = { x: e.clientX, y: e.clientY };
        holdTimer.current = setTimeout(() => {
          holdTimer.current = null;
          startPoint.current = null;
          firedLongPress.current = true;
          onLongPress();
        }, LONG_PRESS_MS);
      }}
      onPointerLeave={clearHold}
      onPointerMove={(e) => {
        if (!holdTimer.current || !startPoint.current) return;
        const dx = Math.abs(e.clientX - startPoint.current.x);
        const dy = Math.abs(e.clientY - startPoint.current.y);
        if (dx > LONG_PRESS_MOVE_PX || dy > LONG_PRESS_MOVE_PX) clearHold();
      }}
      onPointerUp={clearHold}
      ref={ref}
      type="button"
    >
      {live ? <span className="absolute inset-y-1.5 left-0 w-1 rounded-full bg-on-air" /> : null}
      {leading ? <span className="flex shrink-0 items-center">{leading}</span> : null}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={cn("truncate text-sm", live && "font-medium")}>{children}</span>
        {detail ? <span className="truncate text-xs text-muted-foreground">{detail}</span> : null}
      </span>
    </button>
  );
}

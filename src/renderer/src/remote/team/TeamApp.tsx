import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useT } from "@renderer/lib/i18n/i18n-provider";
import { Button, Icon, Input } from "@renderer/components/ui";
import { SelectionCheckbox } from "@renderer/components/shared/select-delete-bar";
import { cn, normalizeForSearch } from "@renderer/lib/utils";
import { TEAM_SET_NAME_MAX, TRANSPOSE_LIMIT, type ChordSheet, type ChordSheetRow, type TeamSet, type TeamSetRow } from "@shared/types/team";
import { TeamUnpairedError, teamRpc, useTeamLine } from "./team-client";
import { ChordSheetView } from "./ChordSheetView";
import { canSimplify, playedKey } from "@shared/chord-sheet";
import { holdScreenOn } from "./keep-awake";

/**
 * Worship Team on a team phone (owner, 2026-12-18): the chord sheets the church saved from the Lyrics Finder and the
 * sets made of them. Paired with the Team QR code, which opens this and nothing else.
 */

type View =
  | { kind: "lists" }
  | { kind: "song"; sheetId: number }
  /** A set: its list of songs (`index` null), or one of them open (owner, 2026-12-18: the list first, then a tap). */
  | { kind: "set"; setId: number; index: number | null }
  /** A new set from songs picked (`setId` null), or a set's songs changed. */
  | { kind: "edit"; setId: number | null; name: string; items: { sheetId: number; title: string; transpose: number }[] };

const FONT_STORAGE = "altpresenter.team.fontSize";
const FONT_MIN = 10;
const FONT_MAX = 40;

function readFont(): number {
  try {
    const value = Number(window.localStorage.getItem(FONT_STORAGE));
    return Number.isFinite(value) && value >= FONT_MIN && value <= FONT_MAX ? value : 16;
  } catch {
    return 16;
  }
}

export function TeamApp() {
  const t = useT();
  const [tab, setTab] = useState<"songs" | "sets">("sets");
  const [view, setView] = useState<View>({ kind: "lists" });
  const [unpaired, setUnpaired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [focus, setFocus] = useState(false);
  const line = useTeamLine();

  const run = useCallback(async <T,>(request: Parameters<typeof teamRpc>[0]): Promise<T | null> => {
    try {
      const data = await teamRpc<T>(request);
      setError(null);
      return data;
    } catch (failure) {
      if (failure instanceof TeamUnpairedError) setUnpaired(true);
      else setError(failure instanceof Error ? failure.message : String(failure));
      return null;
    }
  }, []);

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), 5000);
    return () => clearTimeout(timer);
  }, [error]);

  if (unpaired || line.unpaired) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-background p-6 text-center text-foreground">
        <Icon className="size-10 text-muted-foreground" name="smartphone" />
        <h1 className="text-lg font-semibold">{t("team.unpairedTitle")}</h1>
        <p className="text-sm text-muted-foreground">{t("team.unpairedHint")}</p>
      </div>
    );
  }

  // From a song of a set, back to the set's list; from anything else, back to the lists.
  const back = () => {
    setFocus(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    setView(view.kind === "set" && view.index !== null ? { ...view, index: null } : { kind: "lists" });
  };

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground" data-testid="team-app">
      {focus ? null : (
        <header className="flex h-10 shrink-0 items-center gap-2 border-b border-border bg-surface px-2">
          {view.kind === "lists" ? (
            <Icon className="text-accent-ink" name="song" />
          ) : (
            <Button aria-label={t("team.back")} data-testid="team-back" onClick={back} size="xs" variant="ghost">
              <Icon name="arrowLeft" />
            </Button>
          )}
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{t("team.title")}</span>
          <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground" data-testid="team-connection" role="status">
            <span className={cn("size-2 rounded-full", line.online ? "bg-success" : "bg-warning")} />
            {line.online ? t("remote.connection.online") : t("remote.connection.reconnecting")}
          </span>
        </header>
      )}
      {view.kind === "lists" ? (
        <>
          <div className="flex shrink-0 border-b border-border bg-surface" role="tablist">
            {(["sets", "songs"] as const).map((id) => (
              <button
                aria-selected={tab === id}
                className={cn(
                  "focus-ring-inset flex h-10 flex-1 items-center justify-center gap-2 text-sm font-medium",
                  tab === id ? "bg-active text-foreground" : "text-muted-foreground",
                )}
                data-testid={`team-tab-${id}`}
                key={id}
                onClick={() => setTab(id)}
                role="tab"
                type="button"
              >
                <Icon name={id === "sets" ? "layers" : "song"} />
                {t(`team.tabs.${id}`)}
              </button>
            ))}
          </div>
          <main className="min-h-0 flex-1 overflow-y-auto">
            {tab === "songs" ? (
              <SongsList
                onNewSet={(items) => setView({ kind: "edit", setId: null, name: "", items })}
                onOpen={(sheetId) => setView({ kind: "song", sheetId })}
                onOpenSet={(setId) => setView({ kind: "set", setId, index: null })}
                run={run}
              />
            ) : (
              <SetsList onOpen={(setId) => setView({ kind: "set", setId, index: null })} run={run} />
            )}
          </main>
        </>
      ) : view.kind === "song" ? (
        <SongPlayer focus={focus} onFocus={setFocus} run={run} sheetId={view.sheetId} />
      ) : view.kind === "set" ? (
        <SetPlayer
          focus={focus}
          onEdit={(set) =>
            setView({
              kind: "edit",
              setId: set.id,
              name: set.name,
              items: set.items.map((item) => ({ sheetId: item.sheetId, title: item.title, transpose: item.transpose })),
            })
          }
          onFocus={setFocus}
          onIndex={(index) => setView({ ...view, index })}
          index={view.index}
          run={run}
          setId={view.setId}
        />
      ) : (
        <SetEditor
          initial={view}
          onDone={(setId) => {
            setTab("sets");
            setView(setId === null ? { kind: "lists" } : { kind: "set", setId, index: null });
          }}
          run={run}
        />
      )}
      {error ? (
        <div className="shrink-0 border-t border-border bg-card px-3 py-2 text-sm text-danger-ink" data-testid="team-error" role="alert">
          {error}
        </div>
      ) : null}
    </div>
  );
}

type Run = <T>(request: Parameters<typeof teamRpc>[0]) => Promise<T | null>;

/** A list's select mode: tick rows, then act on them — «Select all» too (owner: «delete multiple and delete all»). */
function useSelection(ids: readonly number[]) {
  const [on, setOn] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  const all = ids.length > 0 && ids.every((id) => picked.includes(id));
  return {
    on,
    picked,
    all,
    start: () => setOn(true),
    stop: () => {
      setOn(false);
      setPicked([]);
    },
    toggle: (id: number) => setPicked((now) => (now.includes(id) ? now.filter((other) => other !== id) : [...now, id])),
    toggleAll: () => setPicked(all ? [] : [...ids]),
  };
}

function Row({
  checked,
  children,
  detail,
  leading,
  onTap,
  trailing,
  testId,
}: {
  checked: boolean | null;
  children: ReactNode;
  detail?: string | null;
  leading?: ReactNode;
  onTap: () => void;
  trailing?: ReactNode;
  testId: string;
}) {
  return (
    <button
      className={cn(
        "focus-ring-inset flex min-h-11 w-full items-center gap-2.5 border-b border-border px-2.5 py-1.5 text-left",
        checked ? "bg-active" : "active:bg-muted",
      )}
      data-testid={testId}
      onClick={onTap}
      type="button"
    >
      {checked !== null ? <SelectionCheckbox checked={checked} /> : null}
      {leading}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm">{children}</span>
        {detail ? <span className="truncate text-xs text-muted-foreground">{detail}</span> : null}
      </span>
      {trailing}
    </button>
  );
}

function SelectBar({
  all,
  children,
  count,
  onCancel,
  onToggleAll,
}: {
  all: boolean;
  children: ReactNode;
  count: number;
  onCancel: () => void;
  onToggleAll: () => void;
}) {
  const t = useT();
  return (
    <div className="sticky bottom-0 flex flex-col gap-1.5 border-t border-border bg-surface p-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]">
      <div className="flex items-center gap-1.5">
        <Button onClick={onCancel} size="xs" variant="ghost">
          {t("common.cancel")}
        </Button>
        <span className="min-w-0 flex-1 truncate text-center text-xs text-muted-foreground" data-testid="team-selected">
          {t("team.selected", { count })}
        </span>
        <Button data-testid="team-select-all" onClick={onToggleAll} size="xs" variant="ghost">
          {all ? t("team.clear") : t("team.selectAll")}
        </Button>
      </div>
      <div className="flex gap-1.5 *:flex-1">{children}</div>
    </div>
  );
}

/** Asked in place, like every delete: a tap away from gone. */
function ConfirmStrip({ onCancel, onConfirm, text }: { onCancel: () => void; onConfirm: () => void; text: string }) {
  const t = useT();
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border bg-card p-2" data-testid="team-confirm" role="alertdialog">
      <p className="min-w-0 flex-1 text-sm">{text}</p>
      <Button onClick={onCancel} size="sm" variant="ghost">
        {t("common.cancel")}
      </Button>
      <Button data-testid="team-confirm-delete" onClick={onConfirm} size="sm" variant="danger">
        {t("common.delete")}
      </Button>
    </div>
  );
}

function SongsList({
  onNewSet,
  onOpen,
  onOpenSet,
  run,
}: {
  onNewSet: (items: { sheetId: number; title: string; transpose: number }[]) => void;
  onOpen: (sheetId: number) => void;
  onOpenSet: (setId: number) => void;
  run: Run;
}) {
  const t = useT();
  const [sheets, setSheets] = useState<ChordSheetRow[] | null>(null);
  const [query, setQuery] = useState("");
  const [confirming, setConfirming] = useState(false);
  const load = useCallback(() => void run<ChordSheetRow[]>({ op: "sheets" }).then((list) => list && setSheets(list)), [run]);
  useEffect(load, [load]);
  const shown = useMemo(() => {
    const needle = normalizeForSearch(query.trim());
    return (sheets ?? []).filter((sheet) => !needle || normalizeForSearch(`${sheet.title} ${sheet.artist ?? ""}`).includes(needle));
  }, [query, sheets]);
  const selection = useSelection(shown.map((sheet) => sheet.id));
  // «Add to set»: the sets to pick from, while open (owner, 2026-12-18).
  const [sets, setSets] = useState<TeamSetRow[] | null>(null);

  async function pickSets() {
    const list = await run<TeamSetRow[]>({ op: "sets" });
    if (list) setSets(list);
  }

  async function addTo(setId: number) {
    // In the list's order, as «New set» does.
    const sheetIds = (sheets ?? []).filter((sheet) => selection.picked.includes(sheet.id)).map((sheet) => sheet.id);
    setSets(null);
    if ((await run({ op: "set.add", id: setId, sheetIds })) !== null) {
      selection.stop();
      onOpenSet(setId);
    }
  }

  async function remove() {
    const ids = selection.all && !query.trim() ? "all" : selection.picked;
    setConfirming(false);
    if ((await run({ op: "sheets.delete", ids })) !== null) {
      selection.stop();
      load();
    }
  }

  return (
    <div className="flex min-h-full flex-col">
      <div className="flex items-center gap-2 p-2">
        <Input
          aria-label={t("team.search")}
          className="h-9 flex-1 text-sm"
          data-testid="team-search"
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("team.search")}
          type="search"
          value={query}
        />
        {selection.on ? null : (
          <Button data-testid="team-select" disabled={!sheets?.length} onClick={selection.start} size="sm" variant="outline">
            {t("team.select")}
          </Button>
        )}
      </div>
      {confirming ? (
        <ConfirmStrip onCancel={() => setConfirming(false)} onConfirm={() => void remove()} text={t("team.deleteSongs", { count: selection.picked.length })} />
      ) : null}
      {sets ? (
        <div className="border-b border-border bg-card" data-testid="team-pick-set">
          <div className="flex items-center justify-between gap-2 px-2 py-1.5">
            <p className="text-sm font-medium">{t("team.addToWhich", { count: selection.picked.length })}</p>
            <Button onClick={() => setSets(null)} size="xs" variant="ghost">
              {t("common.cancel")}
            </Button>
          </div>
          {sets.length === 0 ? <p className="px-2 pb-2 text-sm text-muted-foreground">{t("team.noSets")}</p> : null}
          {sets.map((set) => (
            <Row checked={null} detail={t("team.songCount", { count: set.count })} key={set.id} onTap={() => void addTo(set.id)} testId="team-pick-set-row">
              {set.name}
            </Row>
          ))}
        </div>
      ) : null}
      {sheets === null ? <p className="p-2 text-sm text-muted-foreground">{t("team.loading")}</p> : null}
      {sheets !== null && sheets.length === 0 ? <p className="p-2 text-sm text-muted-foreground">{t("team.noSongs")}</p> : null}
      <div className="flex-1">
        {shown.map((sheet) => (
          <Row
            checked={selection.on ? selection.picked.includes(sheet.id) : null}
            detail={sheet.artist}
            key={sheet.id}
            onTap={() => (selection.on ? selection.toggle(sheet.id) : onOpen(sheet.id))}
            testId="team-song"
            trailing={sheet.key ? <span className="shrink-0 text-xs text-muted-foreground">{t("team.key", { key: sheet.key })}</span> : null}
          >
            {sheet.title}
          </Row>
        ))}
      </div>
      {selection.on ? (
        <SelectBar all={selection.all} count={selection.picked.length} onCancel={selection.stop} onToggleAll={selection.toggleAll}>
          <Button
            data-testid="team-add-to-set"
            disabled={selection.picked.length === 0}
            onClick={() => void pickSets()}
            size="sm"
            variant="outline"
          >
            {t("team.addToSet")}
          </Button>
          <Button
            data-testid="team-new-set"
            disabled={selection.picked.length === 0}
            onClick={() =>
              onNewSet(
                shown
                  .filter((sheet) => selection.picked.includes(sheet.id))
                  .map((sheet) => ({ sheetId: sheet.id, title: sheet.title, transpose: 0 })),
              )
            }
            size="sm"
            variant="primary"
          >
            {t("team.newSet")}
          </Button>
          <Button data-testid="team-delete" disabled={selection.picked.length === 0} onClick={() => setConfirming(true)} size="sm" variant="danger">
            {t("common.delete")}
          </Button>
        </SelectBar>
      ) : null}
    </div>
  );
}

function SetsList({ onOpen, run }: { onOpen: (setId: number) => void; run: Run }) {
  const t = useT();
  const [sets, setSets] = useState<TeamSetRow[] | null>(null);
  const [confirming, setConfirming] = useState(false);
  const load = useCallback(() => void run<TeamSetRow[]>({ op: "sets" }).then((list) => list && setSets(list)), [run]);
  useEffect(load, [load]);
  const selection = useSelection((sets ?? []).map((set) => set.id));

  async function remove() {
    setConfirming(false);
    if ((await run({ op: "sets.delete", ids: selection.all ? "all" : selection.picked })) !== null) {
      selection.stop();
      load();
    }
  }

  return (
    <div className="flex min-h-full flex-col">
      <div className="flex items-center justify-between gap-2 p-2">
        <p className="text-sm text-muted-foreground">{t("team.setsHint")}</p>
        {selection.on ? null : (
          <Button data-testid="team-select-sets" disabled={!sets?.length} onClick={selection.start} size="sm" variant="outline">
            {t("team.select")}
          </Button>
        )}
      </div>
      {confirming ? (
        <ConfirmStrip onCancel={() => setConfirming(false)} onConfirm={() => void remove()} text={t("team.deleteSets", { count: selection.picked.length })} />
      ) : null}
      {sets === null ? <p className="p-2 text-sm text-muted-foreground">{t("team.loading")}</p> : null}
      {sets !== null && sets.length === 0 ? <p className="p-2 text-sm text-muted-foreground">{t("team.noSets")}</p> : null}
      <div className="flex-1">
        {(sets ?? []).map((set) => (
          <Row
            checked={selection.on ? selection.picked.includes(set.id) : null}
            detail={t("team.songCount", { count: set.count })}
            key={set.id}
            onTap={() => (selection.on ? selection.toggle(set.id) : onOpen(set.id))}
            testId="team-set"
          >
            {set.name}
          </Row>
        ))}
      </div>
      {selection.on ? (
        <SelectBar all={selection.all} count={selection.picked.length} onCancel={selection.stop} onToggleAll={selection.toggleAll}>
          <Button data-testid="team-delete-sets" disabled={selection.picked.length === 0} onClick={() => setConfirming(true)} size="sm" variant="danger">
            {t("common.delete")}
          </Button>
        </SelectBar>
      ) : null}
    </div>
  );
}

/** What every song screen shares: the sheet, and the bar of key, size, full screen and moving between songs. */
function Player({
  count,
  focus,
  index,
  onFocus,
  onMove,
  onTranspose,
  sheet,
  title,
  transpose,
}: {
  count: number;
  focus: boolean;
  index: number;
  onFocus: (focus: boolean) => void;
  onMove?: ((direction: 1 | -1) => void) | undefined;
  onTranspose: (transpose: number) => void;
  sheet: Pick<ChordSheet, "title" | "artist" | "sheet">;
  title: string | null;
  transpose: number;
}) {
  const t = useT();
  const [fontSize, setFontSize] = useState(readFont);
  // This song only, this phone only (owner, 2026-12-18): the guitarist simplifies, the keyboardist doesn't, and the
  // next song opens as written. A sheet with nothing to simplify is left as it is.
  const [simplified, setSimplified] = useState(false);
  const simplifiable = useMemo(() => canSimplify(sheet.sheet), [sheet.sheet]);
  const rootRef = useRef<HTMLDivElement>(null);
  // Where a touch began, and whether the sheet could still scroll sideways each way then: a sheet wider than the phone
  // (a big font) is scrolled by a swipe, and only a swipe that starts with it already at that edge changes song.
  const swipe = useRef<{ x: number; y: number; atLeft: boolean; atRight: boolean } | null>(null);
  useEffect(() => holdScreenOn(), []);

  function size(delta: number) {
    setFontSize((now) => {
      const next = Math.min(FONT_MAX, Math.max(FONT_MIN, now + delta));
      try {
        window.localStorage.setItem(FONT_STORAGE, String(next));
      } catch {
        // No storage: the size lasts as long as the page.
      }
      return next;
    });
  }

  function toggleFocus() {
    const next = !focus;
    onFocus(next);
    // A real full screen where the phone offers one (Android); an iPhone gets the bars hidden.
    if (next && document.fullscreenEnabled) void rootRef.current?.requestFullscreen().catch(() => undefined);
    if (!next && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  }

  useEffect(() => {
    const left = () => {
      if (!document.fullscreenElement) onFocus(false);
    };
    document.addEventListener("fullscreenchange", left);
    return () => document.removeEventListener("fullscreenchange", left);
  }, [onFocus]);

  const key = playedKey(sheet.sheet, transpose);
  const shift = transpose === 0 ? "" : ` (${transpose > 0 ? "+" : ""}${transpose})`;
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background" ref={rootRef}>
      <div className="flex shrink-0 flex-wrap items-center gap-0.5 border-b border-border bg-surface px-1.5 py-1">
        <div className="flex min-w-0 flex-1 flex-col">
          {title ? <span className="truncate text-xs text-muted-foreground">{title}</span> : null}
          <span className="truncate text-sm font-semibold" data-testid="team-song-title">
            {sheet.title}
            {count > 1 ? <span className="font-normal text-muted-foreground"> · {index + 1}/{count}</span> : null}
          </span>
        </div>
        <div className="flex items-center gap-1" role="group" aria-label={t("team.keyGroup")}>
          <Button aria-label={t("team.keyDown")} data-testid="team-key-down" disabled={transpose <= -TRANSPOSE_LIMIT} onClick={() => onTranspose(transpose - 1)} size="xs" variant="outline">
            −
          </Button>
          <span className="min-w-12 text-center text-xs tabular-nums" data-testid="team-key">
            {key ? `${key}${shift}` : shift || "—"}
          </span>
          <Button aria-label={t("team.keyUp")} data-testid="team-key-up" disabled={transpose >= TRANSPOSE_LIMIT} onClick={() => onTranspose(transpose + 1)} size="xs" variant="outline">
            +
          </Button>
        </div>
        <div className="flex items-center gap-1">
          <Button aria-label={t("team.smaller")} data-testid="team-font-down" onClick={() => size(-1)} size="xs" variant="ghost">
            A−
          </Button>
          <Button aria-label={t("team.bigger")} data-testid="team-font-up" onClick={() => size(1)} size="xs" variant="ghost">
            A+
          </Button>
          <Button
            aria-pressed={simplified}
            data-testid="team-simplify"
            onClick={() => {
              if (simplifiable) setSimplified((now) => !now);
            }}
            size="xs"
            title={t("team.simplifyHint")}
            variant={simplified ? "primary" : "ghost"}
          >
            {t("team.simplify")}
          </Button>
          <Button aria-label={focus ? t("team.exitFullScreen") : t("team.fullScreen")} data-testid="team-fullscreen" onClick={toggleFocus} size="xs" variant="ghost">
            <Icon name={focus ? "unmaximize" : "maximize"} />
          </Button>
        </div>
      </div>
      <div
        className="min-h-0 flex-1 overflow-y-auto px-2.5 py-2"
        onTouchEnd={(event) => {
          const start = swipe.current;
          const touch = event.changedTouches[0];
          swipe.current = null;
          if (!start || !touch || !onMove) return;
          const dx = touch.clientX - start.x;
          const dy = touch.clientY - start.y;
          if (Math.abs(dx) <= 80 || Math.abs(dy) >= 50) return;
          if (dx < 0 && start.atRight) onMove(1);
          else if (dx > 0 && start.atLeft) onMove(-1);
        }}
        onTouchStart={(event) => {
          const touch = event.touches[0];
          const sheetBox = event.currentTarget.querySelector<HTMLElement>('[data-testid="team-sheet"]');
          const left = sheetBox?.scrollLeft ?? 0;
          const room = sheetBox ? sheetBox.scrollWidth - sheetBox.clientWidth : 0;
          swipe.current = touch ? { x: touch.clientX, y: touch.clientY, atLeft: left <= 1, atRight: left >= room - 1 } : null;
        }}
      >
        {sheet.artist ? <p className="mb-1 text-xs text-muted-foreground">{sheet.artist}</p> : null}
        <ChordSheetView fontSize={fontSize} sheet={sheet.sheet} simplified={simplified} transpose={transpose} />
      </div>
    </div>
  );
}

/** A song from the Songs list: its key changes here are only for looking — in a set they are kept. */
function SongPlayer({ focus, onFocus, run, sheetId }: { focus: boolean; onFocus: (focus: boolean) => void; run: Run; sheetId: number }) {
  const [sheet, setSheet] = useState<ChordSheet | null>(null);
  const [transpose, setTranspose] = useState(0);
  useEffect(() => {
    void run<ChordSheet>({ op: "sheet", id: sheetId }).then((loaded) => loaded && setSheet(loaded));
  }, [run, sheetId]);
  if (!sheet) return <div className="flex-1" />;
  return <Player count={1} focus={focus} index={0} onFocus={onFocus} onTranspose={setTranspose} sheet={sheet} title={null} transpose={transpose} />;
}

/** A set: its songs listed first, each tapped open (owner, 2026-12-18), in the key the set keeps for it — the same
 *  on every phone. Open, a swipe left or right goes to the next or the previous; Back returns to the list. */
function SetPlayer({
  focus,
  index,
  onEdit,
  onFocus,
  onIndex,
  run,
  setId,
}: {
  focus: boolean;
  index: number | null;
  onEdit: (set: TeamSet) => void;
  onFocus: (focus: boolean) => void;
  onIndex: (index: number) => void;
  run: Run;
  setId: number;
}) {
  const t = useT();
  const [set, setSet] = useState<TeamSet | null>(null);
  useEffect(() => {
    void run<TeamSet>({ op: "set", id: setId }).then((loaded) => loaded && setSet(loaded));
  }, [run, setId]);
  if (!set) return <div className="flex-1" />;
  const item = index !== null ? set.items[index] : undefined;
  if (index !== null && item) {
    return (
      <Player
        count={set.items.length}
        key={item.itemId}
        focus={focus}
        index={index}
        onFocus={onFocus}
        onMove={(direction) => onIndex(Math.min(set.items.length - 1, Math.max(0, index + direction)))}
        onTranspose={(transpose) => {
          setSet({ ...set, items: set.items.map((other) => (other.itemId === item.itemId ? { ...other, transpose } : other)) });
          void run({ op: "set.transpose", itemId: item.itemId, transpose });
        }}
        sheet={item}
        title={focus ? set.name : null}
        transpose={item.transpose}
      />
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-2 py-1.5">
        <span className="min-w-0 flex-1 truncate text-sm font-semibold" data-testid="team-set-name">
          {set.name}
        </span>
        <Button data-testid="team-edit-set" onClick={() => onEdit(set)} size="xs" variant="outline">
          <Icon name="pencil" />
          {t("team.editSet")}
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {set.items.length === 0 ? <p className="p-2 text-sm text-muted-foreground">{t("team.emptySet")}</p> : null}
        {set.items.map((song, at) => {
          const key = playedKey(song.sheet, song.transpose);
          return (
            <Row
              checked={null}
              detail={song.artist}
              key={song.itemId}
              leading={<span className="w-5 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{at + 1}</span>}
              onTap={() => onIndex(at)}
              testId="team-set-song"
              trailing={key ? <span className="shrink-0 text-xs text-muted-foreground">{t("team.key", { key })}</span> : null}
            >
              {song.title}
            </Row>
          );
        })}
      </div>
    </div>
  );
}

/** A set's name and songs: renamed, reordered, songs taken out or added. Saved whole. */
function SetEditor({ initial, onDone, run }: { initial: Extract<View, { kind: "edit" }>; onDone: (setId: number | null) => void; run: Run }) {
  const t = useT();
  const [name, setName] = useState(initial.name);
  const [items, setItems] = useState(initial.items);
  const [adding, setAdding] = useState(false);
  const [sheets, setSheets] = useState<ChordSheetRow[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const found = useMemo(() => {
    const needle = normalizeForSearch(query.trim());
    return (sheets ?? []).filter((sheet) => !needle || normalizeForSearch(`${sheet.title} ${sheet.artist ?? ""}`).includes(needle));
  }, [query, sheets]);

  useEffect(() => {
    if (adding && sheets === null) void run<ChordSheetRow[]>({ op: "sheets" }).then((list) => list && setSheets(list));
  }, [adding, run, sheets]);

  const move = (at: number, direction: 1 | -1) =>
    setItems((now) => {
      const next = [...now];
      const target = at + direction;
      if (target < 0 || target >= next.length) return now;
      [next[at], next[target]] = [next[target]!, next[at]!];
      return next;
    });

  async function save() {
    setSaving(true);
    const id = await run<number>({
      op: "set.save",
      ...(initial.setId !== null ? { id: initial.setId } : {}),
      name: name.trim(),
      items: items.map((item) => ({ sheetId: item.sheetId, transpose: item.transpose })),
    });
    setSaving(false);
    if (id !== null) onDone(id);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-col gap-2 border-b border-border p-2">
        <Input
          aria-label={t("team.setName")}
          className="h-9 text-sm"
          data-testid="team-set-name-input"
          maxLength={TEAM_SET_NAME_MAX}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("team.setNamePlaceholder")}
          value={name}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {items.map((item, at) => (
          <div className="flex min-h-10 items-center gap-1.5 border-b border-border px-2" data-testid="team-edit-item" key={`${item.sheetId}-${at}`}>
            <span className="w-6 text-right text-xs text-muted-foreground tabular-nums">{at + 1}</span>
            <span className="min-w-0 flex-1 truncate">{item.title}</span>
            <Button aria-label={t("team.moveUp")} disabled={at === 0} onClick={() => move(at, -1)} size="sm" variant="ghost">
              <Icon name="chevronUp" />
            </Button>
            <Button aria-label={t("team.moveDown")} disabled={at === items.length - 1} onClick={() => move(at, 1)} size="sm" variant="ghost">
              <Icon name="chevronDown" />
            </Button>
            <Button aria-label={t("team.remove")} onClick={() => setItems((now) => now.filter((_, other) => other !== at))} size="sm" variant="ghost">
              <Icon name="close" />
            </Button>
          </div>
        ))}
        {adding ? (
          <div className="border-b border-border" data-testid="team-add-songs">
            <div className="sticky top-0 bg-background p-2">
              <Input
                aria-label={t("team.search")}
                className="h-9 text-sm"
                data-testid="team-add-search"
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("team.search")}
                type="search"
                value={query}
              />
            </div>
            {found.map((sheet) => {
              const inSet = items.some((item) => item.sheetId === sheet.id);
              return (
                <Row
                  checked={inSet}
                  detail={sheet.artist}
                  key={sheet.id}
                  onTap={() =>
                    setItems((now) =>
                      inSet ? now.filter((item) => item.sheetId !== sheet.id) : [...now, { sheetId: sheet.id, title: sheet.title, transpose: 0 }],
                    )
                  }
                  testId="team-add-song"
                >
                  {sheet.title}
                </Row>
              );
            })}
          </div>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-wrap gap-1.5 border-t border-border bg-surface p-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]">
        <Button onClick={() => onDone(initial.setId)} size="sm" variant="ghost">
          {t("common.cancel")}
        </Button>
        <Button data-testid="team-add" onClick={() => setAdding((now) => !now)} size="sm" variant="outline">
          <Icon name="add" />
          {adding ? t("team.doneAdding") : t("team.addSongs")}
        </Button>
        <Button
          className="ml-auto"
          data-testid="team-save-set"
          disabled={!name.trim() || items.length === 0 || saving}
          onClick={() => void save()}
          size="sm"
          variant="primary"
        >
          {t("common.save")}
        </Button>
      </div>
    </div>
  );
}

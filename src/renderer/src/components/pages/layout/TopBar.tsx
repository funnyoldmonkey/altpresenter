import { useState } from "react";
import { useT } from "@renderer/lib/i18n/i18n-provider";
import { BrandMark, Button, Icon, IconButton, Kbd, Toolbar, Tooltip } from "@renderer/components/ui";
import { selectOutputMemo, useProjectionStore } from "@renderer/stores/projection.store";
import { useDisplayStore } from "@renderer/stores/display.store";
import { useProgramStore } from "@renderer/stores/program.store";
import { goLive, setOverlayDirect, toggleOverlay } from "@renderer/lib/actions/playback";
import { hasUnsavedChanges, newProgram, saveCurrentProgram } from "@renderer/lib/actions/programs";
import { ConfirmModal } from "@renderer/components/shared/modal";
import { BackgroundPicker } from "./BackgroundPicker";
import { usePreviewContent } from "@renderer/lib/hooks/use-preview";
import { useRemoteStore } from "@renderer/stores/remote.store";
import { EDITOR_KEYS, useUiStore, type MinimizedEditor } from "@renderer/stores/ui.store";
import { useCanvaWindow } from "@renderer/lib/hooks/use-canva-window";
import { api } from "@renderer/lib/api";

type TopBarProps = {
  onOpenPrograms: (opts?: { mode: "create" }) => void;
  onOpenSettings: () => void;
};

/**
 * Chrome bar, laid out in the same three columns as the workspace below it so
 * each group of controls sits exactly above the column it acts on:
 *
 *   col 1 (schedule/resources) — the mark, settings, the program: name, Save, New, Programs
 *   col 2 (slides)             — GO LIVE: preview -> live, right now
 *   col 3 (monitors)           — BLACK / LOGO / LIVE: what the projector shows
 *
 * Screen selection, theme and logo all live in Settings now — this bar only
 * ever changes what is on the projector, never how the app is configured.
 */
export function TopBar({ onOpenPrograms, onOpenSettings }: TopBarProps) {
  const t = useT();
  const overlay = useProjectionStore((s) => s.overlay);
  const presentationOpen = useProjectionStore((s) => s.presentationOpen);
  // Lit by what the projector SHOWS, read off the same output the monitor
  // draws: with nothing live the room sees the logo, and LOGO said nothing
  // (2026-11-05 review; `useLiveStatus` warns against re-deriving it by hand).
  // With no projector open the room sees nothing: lit, LOGO claimed it at
  // every launch (QA, 2026-11-06).
  const outputKind = useProjectionStore((s) => (s.presentationOpen ? selectOutputMemo(s).kind : null));
  const base = useProjectionStore((s) => s.base);
  const previewContent = usePreviewContent();
  const currentProgramId = useProgramStore((s) => s.currentProgramId);
  const currentProgramName = useProgramStore((s) => s.currentProgramName);
  const dirty = useProgramStore((s) => s.dirty);
  // A save is a round-trip (write, then re-read the saved row). Nothing marked
  // that window, so a second click inside it sent a second `programs:save` for
  // the same schedule — two writes racing, and the second one re-hydrating the
  // store from whichever finished last.
  const [saving, setSaving] = useState(false);

  function handleQuickSave() {
    if (currentProgramId === null) {
      onOpenPrograms({ mode: "create" });
      return;
    }
    if (saving) return;
    setSaving(true);
    // `saveCurrentProgram` reports its own failure as a toast, so there is
    // nothing to catch here — only the busy flag to put back.
    void saveCurrentProgram().finally(() => setSaving(false));
  }

  // Unsaved work is only thrown away when the operator says so, with the same
  // small dialog every other «discard?» uses (2026-11-04 review: it was a toast
  // with an action here and a dialog everywhere else) — or saved first, for a
  // program that has its row, like closing the app (owner, 2026-11-06).
  const [confirmNew, setConfirmNew] = useState(false);
  function handleNewProgram() {
    if (hasUnsavedChanges()) setConfirmNew(true);
    else newProgram();
  }

  return (
    <>
      {/* The columns' own grid (`AppShell`: thirds, 1 px apart) and their
          headers' 12 px edges, so each group ends where its column does. */}
      {/* The window's title bar too (owner, 2026-12-11): its empty parts move the window, and its two ends keep
          clear of the system's window buttons (`titlebar-inset-*`). */}
      <Toolbar className="app-drag grid grid-cols-3 items-center gap-px px-0">
        {/* The program's name as plain text, and «Save» with its word
            (2026-11-04 redesign, P7): saving the next service's program was a 16 px
            icon, and the name floated in a capsule. */}
        <div className="@container/program titlebar-inset-left flex min-w-0 items-center gap-1.5 pr-3">
          <BrandMark className="mr-1" />
          <Tooltip content={t("settings.title")}>
            <IconButton aria-label={t("settings.title")} onClick={onOpenSettings} variant="ghost">
              <Icon name="settings" />
            </IconButton>
          </Tooltip>

          <div className="mx-1 h-5 w-px shrink-0 bg-border" />

          <span className="min-w-0 flex-1 truncate text-sm font-medium" title={currentProgramName || t("header.untitled")}>
            {currentProgramName || t("header.untitled")}
          </span>

          <Tooltip content={dirty ? t("programs.saveHint") : t("programs.saveNoChanges")}>
            <Button
              aria-busy={saving || undefined}
              disabled={!dirty || saving}
              onClick={handleQuickSave}
              size="sm"
              variant="outline"
            >
              <Icon name="save" />
              {/* Only its icon in a column too narrow for the program's name beside the word (owner, 2026-11-16: at
                  1000 px «Senza titolo» read «Senza …»; 2026-11-15 audit, U14). Still named «Guardar», and the
                  tooltip says it. */}
              <span className="@max-[23rem]/program:sr-only">{t("programs.save")}</span>
            </Button>
          </Tooltip>
          <Tooltip content={t("programs.newHint")}>
            <IconButton aria-label={t("programs.new")} onClick={handleNewProgram} variant="ghost">
              <Icon name="filePlus" />
            </IconButton>
          </Tooltip>
          <Tooltip content={t("programs.manage")}>
            <IconButton aria-label={t("programs.manage")} onClick={() => onOpenPrograms()} variant="ghost">
              <Icon name="folderOpen" />
            </IconButton>
          </Tooltip>
        </div>

        {/* 32 px like every control of a bar, not the 40 of what is pressed
            during a service: the bar is a strip tall like all the others
            (owner, 2026-11-06). They keep their width and their words. */}
        <div className="flex min-w-0 items-center justify-end gap-2 px-3">
          <MinimizedEditorPills />
          <RemoteMark />
          <Tooltip content={<>{t("footerHints.goLive")}<Kbd>{t("keys.enter")}</Kbd></>}>
            <Button disabled={previewContent === null} onClick={() => void goLive()} size="sm" variant="live">
              <Icon name="play" /> {t("actions.goLive")}
            </Button>
          </Tooltip>
        </div>

        {/* With the window buttons at its end, a narrow column keeps only the icons: each still has its tooltip and
            its name (`sr-only`), like «Save» on the left. */}
        <div className="@container/onair titlebar-inset-right flex min-w-0 items-center justify-end gap-1 pl-3">
          <BackgroundPicker />
          <Tooltip content={<>{t("footerHints.logo")}<Kbd>L</Kbd></>}>
            <Button
              className="px-2"
              // Pressed again it uncovers, like its key (owner, 2026-11-16).
              onClick={() => void toggleOverlay("logo")}
              size="sm"
              toggled={outputKind === "logo"}
              toggledTone="warning"
              variant="outline"
            >
              <Icon name="image" />
              <span className="@max-[25rem]/onair:sr-only">{t("footer.logo")}</span>
            </Button>
          </Tooltip>
          <Tooltip content={<>{t("footerHints.black")}<Kbd>B</Kbd></>}>
            <Button
              className="px-2"
              // Pressed again it uncovers, like its key (owner, 2026-11-16).
              onClick={() => void toggleOverlay("black")}
              size="sm"
              toggled={outputKind === "black"}
              toggledTone="warning"
              variant="outline"
            >
              <Icon name="stop" />
              <span className="@max-[25rem]/onair:sr-only">{t("footer.black")}</span>
            </Button>
          </Tooltip>
          <Tooltip content={t("footerHints.live")}>
            <Button
              className="px-2"
              disabled={base === null}
              onClick={() => void setOverlayDirect("none")}
              size="sm"
              // Lit only while content IS on the projector, and with its own
              // icon: the ▷ of GO LIVE beside it read as a second GO LIVE, lit
              // all service long — even with nothing live (2026-11-05 review;
              // the owner kept its word, VIVO).
              toggled={presentationOpen && overlay === "none" && base !== null}
              toggledTone="onAir"
              variant="outline"
            >
              <Icon name="display" />
              <span className="@max-[25rem]/onair:sr-only">{t("footer.live")}</span>
            </Button>
          </Tooltip>
          <Tooltip content={t("footerHints.stopLive")}>
            <Button
              className="px-2"
              disabled={!presentationOpen}
              onClick={() => void useDisplayStore.getState().close()}
              size="sm"
              variant="outline"
            >
              <Icon name="offAir" />
              <span className="@max-[25rem]/onair:sr-only">{t("footer.stopLive")}</span>
            </Button>
          </Tooltip>
        </div>
      </Toolbar>
      <ConfirmModal
        confirmLabel={t("programs.discardAndNew")}
        danger
        description={t("programs.discardWarning")}
        onConfirm={newProgram}
        onOpenChange={setConfirmNew}
        onSave={currentProgramId !== null ? saveCurrentProgram : undefined}
        open={confirmNew}
        saveLabel={t("programs.saveAndNew")}
        title={t("programs.discardTitle")}
      />
    </>
  );
}

/**
 * The minimized editors (owner, 2026-12-17): up to three, from the Preview column's edge to GO LIVE. The first one
 * minimized sits next to GO LIVE (past the phone mark), the later ones to its left; they share the room and shrink
 * with the window, each keeping its icon and its whole name in the tooltip.
 */
function MinimizedEditorPills() {
  const editors = useUiStore((s) => s.minimizedEditors);
  const canva = useCanvaWindow();
  const canvaFolded = canva.open && canva.minimized;
  if (editors.length === 0 && !canvaFolded) return null;
  return (
    <div className="flex min-w-0 flex-1 flex-row-reverse items-center gap-1.5" data-testid="minimized-editors">
      {editors.map((editor) => (
        <MinimizedEditorPill editor={editor} key={editor.key} />
      ))}
      {/* Canva's pill is its own, past the editors' three (owner, 2026-12-17). */}
      {canvaFolded ? <CanvaPill /> : null}
    </div>
  );
}

/** Canva's window folded into the top bar (`main/windows/canva-window.ts`): clicked, it comes back as it was. */
function CanvaPill() {
  const t = useT();
  return (
    <Tooltip className="min-w-0 shrink" content={t("canva.resume")}>
      <Button
        aria-label={t("canva.resume")}
        className="w-full min-w-0 max-w-44 shrink gap-1.5 px-2"
        data-testid="canva-pill"
        onClick={() => void api.canva.open()}
        size="sm"
        variant="outline"
      >
        <Icon className="text-accent-ink" name="palette" />
        <span className="min-w-0 truncate text-xs">{t("canva.title")}</span>
      </Button>
    </Tooltip>
  );
}

function MinimizedEditorPill({ editor }: { editor: MinimizedEditor }) {
  const t = useT();
  const presentation = useUiStore((s) => s.presentationEditor);
  // The presentation editor keeps its own name and state as it works (its AI Builder runs on while folded).
  const isPresentation = editor.key === EDITOR_KEYS.presentation;
  const label = (isPresentation ? presentation.title : editor.label).trim() || t("header.untitled");
  const dirty = isPresentation ? presentation.dirty : editor.dirty;
  const busy = isPresentation ? presentation.aiBusy : (editor.busy ?? false);
  const tip = busy
    ? t("editor.resumeBusy", { name: label })
    : dirty
      ? t("editor.resumeUnsaved", { name: label })
      : t("editor.resume", { name: label });
  return (
    // The tooltip's wrapper is the flex item, so it is what has to give way: left `inline-flex` at its content's
    // width, the pills spilled over «Save» on a smaller screen instead of shrinking (owner, 2026-12-17).
    <Tooltip className="min-w-0 shrink" content={tip}>
      <Button
        aria-label={tip}
        className="w-full min-w-0 max-w-44 shrink gap-1.5 px-2"
        data-minimized-editor={editor.key}
        data-testid={isPresentation ? "ppt-editor-minimized-pill" : "minimized-editor-pill"}
        onClick={() => {
          if (isPresentation) useUiStore.getState().restorePresentationEditor();
          else useUiStore.getState().restoreEditor(editor.key);
        }}
        size="sm"
        variant="outline"
      >
        <Icon className={busy ? "animate-spin text-accent-ink" : "text-accent-ink"} name={busy ? "spinner" : editor.icon} />
        <span className="min-w-0 truncate text-xs">{label}</span>
        {dirty && !busy ? <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-warning" /> : null}
      </Button>
    </Tooltip>
  );
}

/** «A phone remote is connected» (owner, 2026-12-11): so whoever is at the table knows someone else can move the
 *  projector too. Nothing while no phone is connected. */
function RemoteMark() {
  const t = useT();
  const clients = useRemoteStore((s) => s.status?.clients ?? 0);
  if (clients === 0) return null;
  return (
    <Tooltip content={t("remote.connectedMark", { count: clients })}>
      <span
        aria-label={t("remote.connectedMark", { count: clients })}
        className="flex items-center gap-1 text-xs text-accent-ink"
        data-testid="remote-connected-mark"
        role="status"
      >
        <Icon name="smartphone" />
        {clients > 1 ? <span className="tabular-nums">{clients}</span> : null}
      </span>
    </Tooltip>
  );
}


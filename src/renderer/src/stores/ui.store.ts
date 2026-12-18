import { create } from "zustand";
import type { SongDraft } from "@renderer/components/pages/songs/song-draft";
import type { IconName } from "@renderer/components/ui/icon";

/** A chord sheet waiting for its song to be saved (`pendingChordSheet`). */
export type PendingChordSheet = { sheet: string; sourceUrl: string | null };

export type SettingsSection =
  | "projection"
  | "screens"
  | "stream"
  | "remote"
  | "sound"
  | "slides"
  | "bible"
  | "songs"
  | "system"
  | "lyrics"
  /** Image & Motion BG Finder: one page since 2026-12-18 (owner), the Pixabay key once on top. */
  | "images"
  | "youtube"
  | "ai"
  | "backups"
  | "about";

/**
 * App-level chrome that something outside React has to be able to open.
 *
 * Modal visibility normally belongs in `App.tsx`'s own state, and `programsOpen`
 * still lives there. Settings is the exception: two toasts offer a way into it
 * — "Choose screen" from `display.store` when there is no screen to project
 * on, «View» from `effects/update-announcement.ts` when a new version is out —
 * and a toast action is a plain function with no component tree under it.
 * Routing Settings and its section through a store is what lets each offer
 * land on the section it names (Screen, About) instead of only naming it.
 */
type UiStoreState = {
  /** The Settings section on screen; `null` while Settings is closed. */
  settingsSection: SettingsSection | null;
  /** True when Settings › About was opened automatically because a new update was found. */
  updateRedirectHighlight: boolean;
  /** The page Settings was last on, this session (owner, 2026-12-17): Settings opened without naming a page goes back
   *  to it. Not saved — every launch starts on Projection. */
  lastSettingsSection: SettingsSection;
  /** Opens Settings on `section` — the last page it was on when none is named —, or switches to it when open. */
  openSettings: (section?: SettingsSection, options?: { highlightUpdate?: boolean }) => void;
  closeSettings: () => void;
  /** The first-run welcome (`WelcomeScreen`): opened by `App` on a new profile, or by hand from
   *  Settings ▸ About — which it then replaces, the two being full screens. */
  welcomeOpen: boolean;
  openWelcome: () => void;
  closeWelcome: () => void;
  /** «Novedades» (`WhatsNewScreen`): opened by `App` once after an update, or by hand from Settings ▸ About, which
   *  it then replaces like the welcome. Settings opened FROM it stacks on top and gives it back on close. */
  whatsNewOpen: boolean;
  openWhatsNew: () => void;
  closeWhatsNew: () => void;
  /** The asset whose "remove anyway" confirmation is open, `null` when
   *  none. Here for the same reason as `settingsSection`: the offer is a toast
   *  action raised from `lib/actions/remove-asset.ts`, with no component tree
   *  under it. Global also means the dialog can be rendered ONCE, in `App`,
   *  rather than by every mounted `MediaBrowser` — see `F1`. */
  removeAssetConfirmId: number | null;
  setRemoveAssetConfirmId: (id: number | null) => void;
  /** "Close anyway?" — raised from `effects/draft-autosave.ts` when main
   *  asks whether the window may close, which again is not a component's
   *  question to ask. `null` when closed; otherwise why it is asking. */
  closeGuard: CloseGuardReasons | null;
  setCloseGuard: (reasons: CloseGuardReasons | null) => void;
  /** Pre-filled New Song draft handed off from Lyrics Finder (opens the global New Song editor). */
  pendingNewSongDraft: Partial<SongDraft> | null;
  /** Bumped for every draft handed over: a new one remounts the editor, so it never keeps the last one's text. */
  newSongSession: number;
  /** A draft handed over while the new-song editor is minimized with unsaved changes: waits for the operator. */
  replacingNewSongDraft: Partial<SongDraft> | null;
  /** The chord sheet the Lyrics Finder found with `pendingNewSongDraft` (owner, 2026-12-18): kept for the Worship
   *  Team when that song is saved, dropped if it never is. `replacingChordSheet` is `replacingNewSongDraft`'s. */
  pendingChordSheet: PendingChordSheet | null;
  replacingChordSheet: PendingChordSheet | null;
  openNewSongWithDraft: (draft: Partial<SongDraft>, chords?: PendingChordSheet | null) => void;
  /** The operator's answer to `replacingNewSongDraft`: discard the minimized song for it, or keep the minimized one. */
  answerReplacingNewSong: (replace: boolean) => void;
  clearPendingNewSongDraft: () => void;
  /** How many full-screen editors are open with unsaved changes: each
   *  `EditorScreen` counts itself in (`holdUnsavedEditor`), so a quit asks
   *  about them like it asks about the schedule (2026-11-06). */
  unsavedEditors: number;
  /** The full-screen editors folded into the top bar (owner, 2026-12-17), in the order they were minimized: the first
   *  sits next to GO LIVE, the later ones to its left. At most `MAX_MINIMIZED_EDITORS`. An editor is minimized while
   *  its key is here; taking the key out shows it again. */
  minimizedEditors: MinimizedEditor[];
  minimizeEditor: (editor: MinimizedEditor) => void;
  restoreEditor: (key: string) => void;
  /** The editor closed (saved, discarded, or its parent let it go): its pill goes with it. */
  forgetEditor: (key: string) => void;
  /** What a minimized editor's pill says: its name and whether it has unsaved changes. */
  updateMinimizedEditor: (key: string, meta: { label: string; dirty: boolean; busy?: boolean }) => void;
  /** Persistent session state for the global Presentation Editor modal (supports Minimize / Resume). */
  presentationEditor: {
    open: boolean;
    minimized: boolean;
    sessionKey: number;
    assetId: number | null;
    folderPath: string | null;
    title: string;
    dirty: boolean;
    aiBusy: boolean;
  };
  pendingPresentationRequest: { assetId: number | null; folderPath: string | null } | null;
  pptSavedTick: number;
  requestOpenPresentationEditor: (target: { assetId: number | null; folderPath: string | null }) => void;
  confirmSwitchPresentationEditor: () => void;
  cancelSwitchPresentationEditor: () => void;
  minimizePresentationEditor: () => void;
  restorePresentationEditor: () => void;
  closePresentationEditor: () => void;
  syncPresentationEditorMeta: (meta: {
    title?: string;
    dirty?: boolean;
    aiBusy?: boolean;
    assetId?: number | null;
  }) => void;
  bumpPptSavedTick: () => void;
};

/** Why closing needs a confirmation: work that is not saved — the schedule
 *  (`unsaved`) or an open editor's (`editor`) —, and/or something the
 *  congregation is looking at right now. */
/** `sound`: the name of what is playing in the room when nothing is on the projector (the prelude over the resting
 *  LOGO): closing silences it. */
export type CloseGuardReasons = { unsaved: boolean; editor: boolean; onAir: boolean; sound: string | null };

/** How many editors fit in the top bar at once (owner, 2026-12-17): past it, no editor offers to minimize. */
export const MAX_MINIMIZED_EDITORS = 3;

/** The keys of the editors that can be minimized. One per editor instance. */
export const EDITOR_KEYS = {
  presentation: "presentation",
  song: "song",
  newSong: "new-song",
  songThemes: "song-themes",
  verseStyle: "verse-style",
  overlays: "overlays",
  timerScenes: "timer-scenes",
} as const;

export type MinimizedEditor = {
  key: string;
  icon: IconName;
  label: string;
  dirty: boolean;
  /** Working on its own while folded (the presentation editor's AI Builder). */
  busy?: boolean;
};

const withoutEditor = (list: MinimizedEditor[], key: string): MinimizedEditor[] =>
  list.some((editor) => editor.key === key) ? list.filter((editor) => editor.key !== key) : list;

export const useUiStore = create<UiStoreState>((set) => ({
  minimizedEditors: [],
  minimizeEditor: (editor) =>
    set((s) =>
      s.minimizedEditors.length >= MAX_MINIMIZED_EDITORS || s.minimizedEditors.some((e) => e.key === editor.key)
        ? s
        : { minimizedEditors: [...s.minimizedEditors, editor] },
    ),
  restoreEditor: (key) =>
    set((s) => {
      const minimizedEditors = withoutEditor(s.minimizedEditors, key);
      if (key !== EDITOR_KEYS.presentation) return minimizedEditors === s.minimizedEditors ? s : { minimizedEditors };
      return {
        minimizedEditors,
        presentationEditor: s.presentationEditor.open ? { ...s.presentationEditor, minimized: false } : s.presentationEditor,
        pendingPresentationRequest: null,
      };
    }),
  forgetEditor: (key) =>
    set((s) => {
      const minimizedEditors = withoutEditor(s.minimizedEditors, key);
      return minimizedEditors === s.minimizedEditors ? s : { minimizedEditors };
    }),
  updateMinimizedEditor: (key, meta) =>
    set((s) => {
      const current = s.minimizedEditors.find((e) => e.key === key);
      if (!current) return s;
      if (current.label === meta.label && current.dirty === meta.dirty && current.busy === meta.busy) return s;
      return {
        minimizedEditors: s.minimizedEditors.map((e) =>
          e.key === key ? { ...e, label: meta.label, dirty: meta.dirty, ...(meta.busy !== undefined ? { busy: meta.busy } : {}) } : e,
        ),
      };
    }),
  settingsSection: null,
  updateRedirectHighlight: false,
  lastSettingsSection: "projection",
  openSettings: (section, options) =>
    set((state) => {
      const next = section ?? state.lastSettingsSection;
      return { settingsSection: next, lastSettingsSection: next, updateRedirectHighlight: Boolean(options?.highlightUpdate) };
    }),
  closeSettings: () => set({ settingsSection: null, updateRedirectHighlight: false }),
  welcomeOpen: false,
  // Never both full screens at once: the welcome covers what «Novedades» would say.
  openWelcome: () => set({ settingsSection: null, updateRedirectHighlight: false, welcomeOpen: true, whatsNewOpen: false }),
  closeWelcome: () => set({ welcomeOpen: false }),
  whatsNewOpen: false,
  openWhatsNew: () => set({ settingsSection: null, updateRedirectHighlight: false, whatsNewOpen: true }),
  closeWhatsNew: () => set({ whatsNewOpen: false }),
  removeAssetConfirmId: null,
  setRemoveAssetConfirmId: (removeAssetConfirmId) => set({ removeAssetConfirmId }),
  closeGuard: null,
  setCloseGuard: (closeGuard) => set({ closeGuard }),
  pendingNewSongDraft: null,
  newSongSession: 0,
  replacingNewSongDraft: null,
  pendingChordSheet: null,
  replacingChordSheet: null,
  openNewSongWithDraft: (draft, chords = null) =>
    set((s) => {
      const minimized = s.minimizedEditors.find((e) => e.key === EDITOR_KEYS.newSong);
      if (s.pendingNewSongDraft !== null && minimized?.dirty) {
        return { settingsSection: null, replacingNewSongDraft: draft, replacingChordSheet: chords };
      }
      return {
        settingsSection: null,
        pendingNewSongDraft: draft,
        pendingChordSheet: chords,
        newSongSession: s.newSongSession + 1,
        replacingNewSongDraft: null,
        minimizedEditors: withoutEditor(s.minimizedEditors, EDITOR_KEYS.newSong),
      };
    }),
  answerReplacingNewSong: (replace) =>
    set((s) => {
      const draft = s.replacingNewSongDraft;
      if (!draft) return s;
      const minimizedEditors = withoutEditor(s.minimizedEditors, EDITOR_KEYS.newSong);
      return replace
        ? {
            replacingNewSongDraft: null,
            replacingChordSheet: null,
            pendingNewSongDraft: draft,
            pendingChordSheet: s.replacingChordSheet,
            newSongSession: s.newSongSession + 1,
            minimizedEditors,
          }
        : { replacingNewSongDraft: null, replacingChordSheet: null, minimizedEditors };
    }),
  clearPendingNewSongDraft: () => set({ pendingNewSongDraft: null, pendingChordSheet: null }),
  unsavedEditors: 0,
  presentationEditor: {
    open: false,
    minimized: false,
    sessionKey: 0,
    assetId: null,
    folderPath: null,
    title: "Untitled Presentation",
    dirty: false,
    aiBusy: false,
  },
  pendingPresentationRequest: null,
  pptSavedTick: 0,
  requestOpenPresentationEditor: (target) =>
    set((s) => {
      const cur = s.presentationEditor;
      if (!cur.open) {
        return {
          presentationEditor: {
            open: true,
            minimized: false,
            sessionKey: cur.sessionKey + 1,
            assetId: target.assetId,
            folderPath: target.folderPath,
            title: "Untitled Presentation",
            dirty: false,
            aiBusy: false,
          },
          pendingPresentationRequest: null,
        };
      }
      if (target.assetId !== null && cur.assetId === target.assetId) {
        return {
          presentationEditor: { ...cur, minimized: false },
          pendingPresentationRequest: null,
          minimizedEditors: withoutEditor(s.minimizedEditors, EDITOR_KEYS.presentation),
        };
      }
      if (!cur.dirty && !cur.aiBusy) {
        return {
          minimizedEditors: withoutEditor(s.minimizedEditors, EDITOR_KEYS.presentation),
          presentationEditor: {
            open: true,
            minimized: false,
            sessionKey: cur.sessionKey + 1,
            assetId: target.assetId,
            folderPath: target.folderPath,
            title: "Untitled Presentation",
            dirty: false,
            aiBusy: false,
          },
          pendingPresentationRequest: null,
        };
      }
      return { pendingPresentationRequest: target };
    }),
  confirmSwitchPresentationEditor: () =>
    set((s) => {
      const req = s.pendingPresentationRequest;
      if (!req) return s;
      return {
        minimizedEditors: withoutEditor(s.minimizedEditors, EDITOR_KEYS.presentation),
        presentationEditor: {
          open: true,
          minimized: false,
          sessionKey: s.presentationEditor.sessionKey + 1,
          assetId: req.assetId,
          folderPath: req.folderPath,
          title: "Untitled Presentation",
          dirty: false,
          aiBusy: false,
        },
        pendingPresentationRequest: null,
      };
    }),
  cancelSwitchPresentationEditor: () => set({ pendingPresentationRequest: null }),
  minimizePresentationEditor: () =>
    set((s) => {
      const cur = s.presentationEditor;
      if (!cur.open || s.minimizedEditors.length >= MAX_MINIMIZED_EDITORS) return s;
      return {
        presentationEditor: { ...cur, minimized: true },
        minimizedEditors: [
          ...withoutEditor(s.minimizedEditors, EDITOR_KEYS.presentation),
          { key: EDITOR_KEYS.presentation, icon: "ppt", label: cur.title, dirty: cur.dirty, busy: cur.aiBusy },
        ],
      };
    }),
  restorePresentationEditor: () =>
    set((s) =>
      s.presentationEditor.open
        ? {
            presentationEditor: { ...s.presentationEditor, minimized: false },
            pendingPresentationRequest: null,
            minimizedEditors: withoutEditor(s.minimizedEditors, EDITOR_KEYS.presentation),
          }
        : { pendingPresentationRequest: null },
    ),
  closePresentationEditor: () =>
    set((s) => ({
      minimizedEditors: withoutEditor(s.minimizedEditors, EDITOR_KEYS.presentation),
      presentationEditor: {
        ...s.presentationEditor,
        open: false,
        minimized: false,
        dirty: false,
        aiBusy: false,
      },
      pendingPresentationRequest: null,
    })),
  syncPresentationEditorMeta: (meta) =>
    set((s) =>
      s.presentationEditor.open
        ? {
            presentationEditor: {
              ...s.presentationEditor,
              ...(meta.title !== undefined ? { title: meta.title } : {}),
              ...(meta.dirty !== undefined ? { dirty: meta.dirty } : {}),
              ...(meta.aiBusy !== undefined ? { aiBusy: meta.aiBusy } : {}),
              ...(meta.assetId !== undefined ? { assetId: meta.assetId } : {}),
            },
          }
        : s,
    ),
  bumpPptSavedTick: () => set((s) => ({ pptSavedTick: s.pptSavedTick + 1 })),
}));

/** An editor with unsaved changes counts itself in; the returned function counts it out. */
export function holdUnsavedEditor(): () => void {
  useUiStore.setState((state) => ({ unsavedEditors: state.unsavedEditors + 1 }));
  return () => useUiStore.setState((state) => ({ unsavedEditors: state.unsavedEditors - 1 }));
}

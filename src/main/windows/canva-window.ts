import { app, BrowserWindow, screen, session, WebContentsView, type HandlerDetails, type WindowOpenHandlerResponse } from "electron";
import path from "node:path";
import {
  CANVA_PANEL_PX,
  CANVA_PARTITION,
  CANVA_TOP_BAR_PX,
  CLOSED_CANVA_WINDOW,
  browserUserAgent,
  type CanvaDownloadReady,
  type CanvaDownloadStatus,
  type CanvaWindowState,
} from "@shared/types/canva";
import type { IpcEventName, IpcEvents } from "@shared/ipc/contract";
import { loadPage } from "./load-page";
import { trustWindow } from "../ipc/trusted-senders";
import { broadcast, controlWindows } from "../services/broadcast";
import { getSettingsRepo, isDatabaseOpen } from "../services/repos";
import { handleCanvaDownload, setCanvaDownloadSink, sweepCanvaTemp } from "../services/canva-downloads";
import { forgetCanvaListings } from "../services/canva-files";

const PRELOAD = path.join(__dirname, "../preload/index.js");

/**
 * Canva inside AltPresenter (owner, 2026-12-17, v1.0.26). A window OWNED by the control window — on Windows that
 * means it minimizes and comes back with AltPresenter and has no taskbar button of its own — that always stays in
 * front of it: never lost behind, it is folded away into a pill next to GO LIVE (`hideCanvaToPill`) or moved to
 * another screen. It opens maximized; there is no full screen of its own (owner: the same as maximized).
 *
 * Two pages make it: AltPresenter's own `canva.html` (the bar, the file panel, the save box; a trusted window) and
 * canva.com in a `WebContentsView` laid over it, in a session of its own kept on disk (`CANVA_PARTITION`), with no
 * preload and no way to the IPC contract. The sign-in lives in that session the way it lives in a browser, so it
 * outlasts restarts and updates; when it ends is Canva's call. A view floats above every DOM of its window, so
 * whatever AltPresenter draws over that area (the save box) hides it first (`canva:setLayout`'s `covered`).
 *
 * The E2E suite points it at a local page (`WORSHIP_CANVA_URL`).
 */
let win: BrowserWindow | null = null;
let view: WebContentsView | null = null;
let state: CanvaWindowState = CLOSED_CANVA_WINDOW;
let layout = { panel: true, covered: false };
let sessionReady = false;
/** The windows canva.com opened (a sign-in) that were open when Canva was folded into its pill. */
let foldedChildren: BrowserWindow[] = [];

function canvaUrl(): string {
  return process.env["WORSHIP_CANVA_URL"] ?? "https://www.canva.com/";
}

/** What canva.com may ask for: the clipboard (copy and paste between designs) and full screen (its own present
 *  mode). Not the camera, the microphone, notifications or the location. */
const CANVA_PERMISSIONS = new Set(["clipboard-read", "clipboard-sanitized-write", "fullscreen", "pointerLock"]);

function prepareSession(): void {
  if (sessionReady) return;
  sessionReady = true;
  const canva = session.fromPartition(CANVA_PARTITION);
  canva.setUserAgent(browserUserAgent(app.userAgentFallback));
  canva.setPermissionRequestHandler((_contents, permission, callback) => callback(CANVA_PERMISSIONS.has(permission)));
  canva.setPermissionCheckHandler((_contents, permission) => CANVA_PERMISSIONS.has(permission));
  canva.on("will-download", (_event, item) => handleCanvaDownload(item));
}

/** Whether `url` is a page of Canva itself (or of the E2E suite's stand-in for it). */
function isCanvaPage(url: URL): boolean {
  const start = new URL(canvaUrl());
  if (start.protocol === "file:") return url.protocol === "file:";
  return url.protocol === "https:" && (url.hostname === "canva.com" || url.hostname.endsWith(".canva.com"));
}

/** A sign-in or a connection to another service: those talk back to the page that opened them, so they stay a
 *  window of their own. */
const SIGN_IN_PATH = /(^|[/_-])(oauth2?|login|signup|auth|sso|connect|callback)([/_-]|$)/i;

/**
 * A window canva.com opens. Canva's own pages (a design it opens «in a new tab», the editor) load in the Canva window
 * itself, in place of what it shows — the bar's Back returns (owner, 2026-12-17: the editor opened as a window of its
 * own that the pill did not take along). A sign-in with another service stays a small window, a child of the Canva
 * window, in the same session and sandboxed like it. `navigation-guards.ts` asks this for every page in Canva's
 * session.
 */
export function canvaWindowOpen({ url }: HandlerDetails): WindowOpenHandlerResponse {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { action: "deny" };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:" && !isCanvaPage(parsed)) return { action: "deny" };
  if (isCanvaPage(parsed) && !SIGN_IN_PATH.test(parsed.pathname) && view && !view.webContents.isDestroyed()) {
    void view.webContents.loadURL(url).catch(() => undefined);
    win?.focus();
    return { action: "deny" };
  }
  return {
    action: "allow",
    overrideBrowserWindowOptions: {
      ...(win && !win.isDestroyed() ? { parent: win } : {}),
      autoHideMenuBar: true,
      width: 1000,
      height: 760,
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true },
    },
  };
}

function send<K extends IpcEventName>(channel: K, payload: IpcEvents[K]): void {
  if (win && !win.isDestroyed() && !win.webContents.isCrashed()) win.webContents.send(channel, payload);
}

function emit(patch: Partial<CanvaWindowState>): void {
  state = { ...state, ...patch };
  broadcast("canva-window", state);
  send("canva-window", state);
}

function relayout(): void {
  if (!win || win.isDestroyed() || !view) return;
  const [width = 0, height = 0] = win.getContentSize();
  const x = layout.panel ? CANVA_PANEL_PX : 0;
  view.setBounds({ x, y: CANVA_TOP_BAR_PX, width: Math.max(0, width - x), height: Math.max(0, height - CANVA_TOP_BAR_PX) });
  view.setVisible(!layout.covered && state.page !== "failed");
}

export function canvaWindowState(): CanvaWindowState {
  return state;
}

/** Opens Canva, or brings it back from its pill, or to the front. */
export function openCanvaWindow(): void {
  if (win && !win.isDestroyed()) {
    if (!win.isVisible()) {
      win.show();
      // What was folded with it (a sign-in window it opened) comes back with it.
      for (const child of foldedChildren) if (!child.isDestroyed()) child.show();
      foldedChildren = [];
    }
    if (win.isMinimized()) win.restore();
    win.focus();
    if (state.minimized) emit({ minimized: false });
    return;
  }
  const parent = controlWindows()[0];
  const area = parent ? screen.getDisplayMatching(parent.getBounds()).workArea : screen.getPrimaryDisplay().workArea;
  const width = Math.round(area.width * 0.85);
  const height = Math.round(area.height * 0.85);
  const theme = isDatabaseOpen() ? getSettingsRepo().get("ui.theme") : "dark";
  layout = { panel: isDatabaseOpen() ? getSettingsRepo().get("canva.panelOpen") : true, covered: false };
  sweepCanvaTemp();
  prepareSession();

  const created = new BrowserWindow({
    ...(parent ? { parent } : {}),
    x: area.x + Math.round((area.width - width) / 2),
    y: area.y + Math.round((area.height - height) / 2),
    width,
    height,
    minWidth: 900,
    minHeight: 560,
    show: false,
    skipTaskbar: true,
    title: "Canva — AltPresenter",
    backgroundColor: theme === "light" ? "#ffffff" : "#162231",
    // Its own bar draws minimize-to-pill, maximize, full screen and close: the OS's minimize would leave it a bare
    // title on the desktop, not the pill (owner).
    titleBarStyle: "hidden",
    fullscreenable: true,
    webPreferences: { preload: PRELOAD, contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true },
  });
  win = created;
  if (process.platform === "darwin") created.setWindowButtonVisibility(false);
  trustWindow(created);
  void loadPage(created, "canva.html");

  const canvaView = new WebContentsView({
    webPreferences: { partition: CANVA_PARTITION, contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true },
  });
  view = canvaView;
  created.contentView.addChildView(canvaView);
  const contents = canvaView.webContents;
  contents.on("did-start-navigation", (details) => {
    if (details.isMainFrame && !details.isSameDocument) emit({ page: "loading" });
  });
  contents.on("did-finish-load", () => {
    if (state.page !== "failed") emit({ page: "ready" });
    relayout();
  });
  const history = () => emit({ canGoBack: contents.navigationHistory.canGoBack() });
  contents.on("did-navigate", history);
  contents.on("did-navigate-in-page", history);
  contents.on("did-fail-load", (_event, code, _description, _url, isMainFrame) => {
    // -3 is a navigation that another one replaced, not a failure.
    if (!isMainFrame || code === -3) return;
    emit({ page: "failed" });
    relayout();
  });
  void contents.loadURL(canvaUrl()).catch(() => undefined);

  setCanvaDownloadSink({
    status: (status: CanvaDownloadStatus) => send("canva-download-status", status),
    ready: (ready: CanvaDownloadReady) => {
      // A download finishing while folded into the pill brings Canva back: its save box is waiting.
      if (state.minimized) openCanvaWindow();
      send("canva-download", ready);
    },
  });

  for (const event of ["resize", "maximize", "unmaximize", "enter-full-screen", "leave-full-screen"] as const) {
    created.on(event as "resize", () => {
      relayout();
      if (!created.isDestroyed()) emit({ maximized: created.isMaximized() || created.isFullScreen() });
    });
  }
  // The OS's own minimize (Win+↓, a shortcut): the pill, as the bar's button. AltPresenter itself minimizing takes
  // it along, which is not this.
  created.on("minimize", () => {
    if (parent && !parent.isDestroyed() && parent.isMinimized()) return;
    created.restore();
    hideCanvaToPill();
  });
  // Maximized, every time it opens (owner, 2026-12-17); «Restore down» gives the centred 85 % above.
  created.once("ready-to-show", () => {
    created.maximize();
    created.show();
    relayout();
  });
  created.on("closed", () => {
    if (!canvaView.webContents.isDestroyed()) canvaView.webContents.close();
    win = null;
    view = null;
    foldedChildren = [];
    setCanvaDownloadSink(null);
    forgetCanvaListings();
    emit({ ...CLOSED_CANVA_WINDOW });
  });
  emit({ open: true, minimized: false, maximized: false, canGoBack: false, page: "loading" });
  relayout();
}

/** Folds Canva into its pill next to GO LIVE: hidden, with everything in it as it was. */
export function hideCanvaToPill(): void {
  if (!win || win.isDestroyed()) return;
  // Hiding a window does not hide the ones it owns, as minimizing does: they go into the pill with it.
  foldedChildren = win.getChildWindows().filter((child) => child.isVisible());
  for (const child of foldedChildren) child.hide();
  win.hide();
  emit({ minimized: true });
  const parent = controlWindows()[0];
  if (parent && !parent.isDestroyed()) parent.focus();
}

export function toggleCanvaMaximized(): void {
  if (!win || win.isDestroyed()) return;
  // Canva's own Present can take the window full screen: the same button brings it back.
  if (win.isFullScreen()) win.setFullScreen(false);
  else if (win.isMaximized()) win.unmaximize();
  else win.maximize();
}

export function canvaGoBack(): void {
  if (view && view.webContents.navigationHistory.canGoBack()) view.webContents.navigationHistory.goBack();
}

export function closeCanvaWindow(): void {
  if (win && !win.isDestroyed()) win.close();
}

export function setCanvaLayout(next: { panel: boolean; covered: boolean }): void {
  layout = next;
  relayout();
}

export function reloadCanva(): void {
  if (!view) return;
  emit({ page: "loading" });
  relayout();
  void view.webContents.loadURL(canvaUrl()).catch(() => undefined);
}

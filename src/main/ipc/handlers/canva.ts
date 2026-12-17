import type { Handlers } from "../register";
import {
  canvaGoBack,
  canvaWindowState,
  closeCanvaWindow,
  hideCanvaToPill,
  openCanvaWindow,
  reloadCanva,
  setCanvaLayout,
  toggleCanvaMaximized,
} from "../../windows/canva-window";
import { canvaThumbnail, listCanvaFolder, startCanvaDrag } from "../../services/canva-files";
import { discardCanvaDownload, saveCanvaDownload } from "../../services/canva-downloads";

export const canvaHandlers: Pick<
  Handlers,
  | "canva:open"
  | "canva:state"
  | "canva:minimize"
  | "canva:toggleMaximize"
  | "canva:back"
  | "canva:close"
  | "canva:reload"
  | "canva:setLayout"
  | "canva:listFolder"
  | "canva:thumbnail"
  | "canva:startDrag"
  | "canva:saveDownload"
  | "canva:discardDownload"
> = {
  "canva:open": () => openCanvaWindow(),
  "canva:state": () => canvaWindowState(),
  "canva:minimize": () => hideCanvaToPill(),
  "canva:toggleMaximize": () => toggleCanvaMaximized(),
  "canva:back": () => canvaGoBack(),
  "canva:close": () => closeCanvaWindow(),
  "canva:reload": () => reloadCanva(),
  "canva:setLayout": ({ panel, covered }) => setCanvaLayout({ panel: panel === true, covered: covered === true }),
  "canva:listFolder": ({ path }) => listCanvaFolder(path),
  "canva:thumbnail": ({ path }) => canvaThumbnail(path),
  "canva:startDrag": ({ paths }, ev) => startCanvaDrag(ev.sender, Array.isArray(paths) ? paths : []),
  "canva:saveDownload": (req) => saveCanvaDownload(req),
  "canva:discardDownload": ({ id }) => discardCanvaDownload(id),
};

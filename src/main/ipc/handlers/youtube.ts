import type { Handlers } from "../register";
import {
  cancelYoutubeDownload,
  checkToolUpdates,
  getToolsStatus,
  getYoutubeDownloadState,
  inspectYoutubeUrl,
  searchYoutube,
  installOrUpdateTool,
  openYoutubeDestinationFolder,
  resetYoutubeDownload,
  startYoutubeDownload,
} from "../../services/youtube";

export const youtubeHandlers: Pick<
  Handlers,
  | "youtube:toolsStatus"
  | "youtube:checkToolUpdates"
  | "youtube:installTool"
  | "youtube:inspect"
  | "youtube:search"
  | "youtube:download"
  | "youtube:cancel"
  | "youtube:reset"
  | "youtube:downloadStatus"
  | "youtube:openFolder"
> = {
  "youtube:toolsStatus": () => getToolsStatus(),
  "youtube:checkToolUpdates": (req) => checkToolUpdates(req?.tool),
  "youtube:installTool": ({ tool }) => installOrUpdateTool(tool),
  "youtube:inspect": ({ url }) => inspectYoutubeUrl(url),
  "youtube:search": ({ query, page }) => searchYoutube(query, page),
  "youtube:download": (req) => startYoutubeDownload(req),
  "youtube:cancel": () => cancelYoutubeDownload(),
  "youtube:reset": () => resetYoutubeDownload(),
  "youtube:downloadStatus": () => getYoutubeDownloadState(),
  "youtube:openFolder": ({ kind }) => openYoutubeDestinationFolder(kind),
};

import { api } from "@renderer/lib/api";
import { t } from "@renderer/lib/i18n/i18n-provider";
import { onIpc } from "@renderer/lib/ipc";
import { toast } from "@renderer/lib/toast";
import { useYoutubeStore } from "@renderer/stores/youtube.store";
import type { YoutubeDownloadPhase, YoutubeDownloadState } from "@shared/types/youtube";

/**
 * Mirrors main-process YouTube tool and download status into `youtube.store`
 * globally so downloads continue when switching away from Settings and pop up
 * a completion toast wherever the user is in the app.
 */
export function startYoutubeEffects(): () => void {
  let previousPhase: YoutubeDownloadPhase = useYoutubeStore.getState().download.phase;

  const handleDownloadUpdate = (next: YoutubeDownloadState) => {
    useYoutubeStore.getState().setDownload(next);
    if (next.phase === "done" && previousPhase !== "done") {
      const kind = next.mode === "audio" ? "audio" : "video";
      const key = kind === "audio" ? "youtube.toastDoneAudio" : "youtube.toastDoneVideo";
      toast.success(t(key, { name: next.fileName ?? next.title ?? "" }), {
        action: { label: t("youtube.openFolder"), onClick: () => void api.youtube.openFolder(kind) },
      });
    } else if (next.phase === "error" && previousPhase !== "error" && next.error) {
      toast.danger(next.error);
    }
    previousPhase = next.phase;
  };

  const stopTools = onIpc("youtube-tools-status", (tools) => {
    useYoutubeStore.getState().setTools(tools);
  });
  const stopDownload = onIpc("youtube-download-status", handleDownloadUpdate);

  void api.youtube
    .toolsStatus()
    .then((tools) => useYoutubeStore.getState().setTools(tools))
    .catch((error: unknown) => console.warn("[youtube] tools status failed", error));
  void api.youtube
    .downloadStatus()
    .then(handleDownloadUpdate)
    .catch((error: unknown) => console.warn("[youtube] download status failed", error));

  return () => {
    stopTools();
    stopDownload();
  };
}

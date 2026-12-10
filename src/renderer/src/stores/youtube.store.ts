import { create } from "zustand";
import {
  DEFAULT_YOUTUBE_DOWNLOAD_STATE,
  type YoutubeDownloadMode,
  type YoutubeDownloadState,
  type YoutubeInspectResult,
  type YoutubeToolsState,
} from "@shared/types/youtube";

type YoutubeStoreState = {
  url: string;
  mode: YoutubeDownloadMode;
  selectedHeight: number | null;
  selectedBitrate: 320 | 256 | 192 | 128;
  inspecting: boolean;
  inspectError: string | null;
  inspected: YoutubeInspectResult | null;
  tools: YoutubeToolsState | null;
  download: YoutubeDownloadState;
  autoCheckedTools: boolean;

  setUrl: (url: string) => void;
  setMode: (mode: YoutubeDownloadMode) => void;
  setSelectedHeight: (height: number | null) => void;
  setSelectedBitrate: (bitrate: 320 | 256 | 192 | 128) => void;
  setInspecting: (inspecting: boolean) => void;
  setInspectResult: (inspected: YoutubeInspectResult | null, error?: string | null) => void;
  setTools: (tools: YoutubeToolsState) => void;
  setDownload: (download: YoutubeDownloadState) => void;
  markAutoCheckedTools: () => void;
  reset: () => void;
};

export const useYoutubeStore = create<YoutubeStoreState>((set) => ({
  url: "",
  mode: "video",
  selectedHeight: null,
  selectedBitrate: 192,
  inspecting: false,
  inspectError: null,
  inspected: null,
  tools: null,
  download: DEFAULT_YOUTUBE_DOWNLOAD_STATE,
  autoCheckedTools: false,

  setUrl: (url) => set({ url }),
  setMode: (mode) => set({ mode }),
  setSelectedHeight: (selectedHeight) => set({ selectedHeight }),
  setSelectedBitrate: (selectedBitrate) => set({ selectedBitrate }),
  setInspecting: (inspecting) => set({ inspecting }),
  setInspectResult: (inspected, error = null) =>
    set(() => {
      let nextHeight: number | null = null;
      if (inspected && inspected.videoFormats.length > 0) {
        const preferred = inspected.videoFormats.find((f) => f.height <= 1080) ?? inspected.videoFormats[0]!;
        nextHeight = preferred.height;
      }
      return { inspected, inspectError: error, inspecting: false, selectedHeight: nextHeight };
    }),
  setTools: (tools) => set({ tools }),
  setDownload: (download) => set({ download }),
  markAutoCheckedTools: () => set({ autoCheckedTools: true }),
  reset: () =>
    set({
      url: "",
      inspecting: false,
      inspectError: null,
      inspected: null,
      selectedHeight: null,
      download: DEFAULT_YOUTUBE_DOWNLOAD_STATE,
    }),
}));

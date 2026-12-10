import { describe, expect, test } from "vitest";
import {
  buildYtDlpDownloadArgs,
  extractVideoFormats,
  formatResolutionLabel,
  isValidYoutubeUrl,
  parseYtDlpProgressLine,
} from "../../src/shared/youtube-utils";

describe("youtube-utils", () => {
  test("validates standard YouTube URLs and rejects invalid or non-YouTube URLs", () => {
    expect(isValidYoutubeUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe(true);
    expect(isValidYoutubeUrl("https://youtu.be/dQw4w9WgXcQ")).toBe(true);
    expect(isValidYoutubeUrl("https://music.youtube.com/watch?v=abc123")).toBe(true);
    expect(isValidYoutubeUrl("https://vimeo.com/123456")).toBe(false);
    expect(isValidYoutubeUrl("not a url")).toBe(false);
    expect(isValidYoutubeUrl("")).toBe(false);
  });

  test("formats resolutions including 8K/4K/2K and deduplicates descending heights", () => {
    expect(formatResolutionLabel(4320)).toBe("4320p (8K)");
    expect(formatResolutionLabel(2160)).toBe("2160p (4K)");
    expect(formatResolutionLabel(1440)).toBe("1440p (2K)");
    expect(formatResolutionLabel(1080)).toBe("1080p");

    const extracted = extractVideoFormats([
      { vcodec: "none", height: 1080 },
      { vcodec: "avc1", height: 720 },
      { vcodec: "vp9", height: 2160 },
      { vcodec: "av01", height: 4320 },
      { vcodec: "avc1", height: 720 },
      { vcodec: "avc1", height: 1080 },
    ]);
    expect(extracted).toEqual([
      { height: 4320, label: "4320p (8K)" },
      { height: 2160, label: "2160p (4K)" },
      { height: 1080, label: "1080p" },
      { height: 720, label: "720p" },
    ]);
  });

  test("parses structured PROGRESS and fallback yt-dlp download progress lines", () => {
    expect(parseYtDlpProgressLine("PROGRESS|5242880|10485760|10485760| 50.0%| 4.20MiB/s|00:02")).toEqual({
      percent: 50,
      speed: "4.20MiB/s",
      eta: "00:02",
    });

    expect(parseYtDlpProgressLine("[download]  75.5% of 20.00MiB at 6.10MiB/s ETA 00:01")).toEqual({
      percent: 75.5,
      speed: "6.10MiB/s",
      eta: "00:01",
    });

    expect(parseYtDlpProgressLine("random output line")).toBeNull();
  });

  test("builds yt-dlp download args with live progress flags alongside --print after_move", () => {
    const videoArgs = buildYtDlpDownloadArgs({
      url: "https://youtu.be/dQw4w9WgXcQ",
      mode: "video",
      outTemplate: "C:/Videos/%(title).120B.%(ext)s",
      ffmpegLocation: "C:/tools",
      height: 1080,
      bitrateKbps: 192,
    });
    expect(videoArgs).toContain("--no-quiet");
    expect(videoArgs).toContain("--progress");
    expect(videoArgs).toContain("--newline");
    expect(videoArgs).toContain("--no-colors");
    expect(videoArgs).toContain("download:PROGRESS|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s");
    expect(videoArgs).toContain("postprocess:POSTPROCESS|%(progress.status)s");
    expect(videoArgs).toContain("after_move:SAVED_PATH:%(filepath)s");
    expect(videoArgs).toContain("--remux-video");

    const audioArgs = buildYtDlpDownloadArgs({
      url: "https://youtu.be/dQw4w9WgXcQ",
      mode: "audio",
      outTemplate: "C:/Audio/%(title).120B.%(ext)s",
      ffmpegLocation: "C:/tools",
      height: 1080,
      bitrateKbps: 320,
    });
    expect(audioArgs).toContain("--no-quiet");
    expect(audioArgs).toContain("--progress");
    expect(audioArgs).toContain("--audio-format");
    expect(audioArgs).toContain("mp3");
    expect(audioArgs).toContain("320K");
  });
});

import fs from "node:fs";
import path from "node:path";
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { promisify } from "node:util";
import { shell } from "electron";
import {
  DEFAULT_YOUTUBE_DOWNLOAD_STATE,
  YOUTUBE_AUDIO_QUALITIES,
  type YoutubeDownloadRequest,
  type YoutubeDownloadState,
  type YoutubeInspectResult,
  type YoutubeSearchResult,
  type YoutubeToolId,
  type YoutubeToolsState,
  type YoutubeToolStatus,
} from "@shared/types/youtube";
import { buildYtDlpDownloadArgs, extractVideoFormats, isValidYoutubeUrl, parseYtDlpProgressLine } from "@shared/youtube-utils";
import {
  YOUTUBE_SEARCH_MAX_RESULTS,
  YOUTUBE_SEARCH_PAGE_SIZE,
  mapYoutubeSearchEntries,
  normalizeYoutubeQuery,
  youtubeSearchArgs,
  youtubeThumbnailUrl,
} from "@shared/youtube-search";
import { systemMediaFolder, toolsDir } from "../paths";
import { broadcast } from "./broadcast";
import { getSettingsRepo } from "./repos";
import { importPaths } from "./library-import";
import { notifyMediaChanged } from "../media/engine-assets";
import { copyZipEntries } from "../slides/zip-reader";

const execFileAsync = promisify(execFile);
const FETCH_TIMEOUT_MS = 15_000;
const INSPECT_TIMEOUT_MS = 35_000;
const FFMPEG_ZIP_BUDGET_BYTES = 260 * 1024 * 1024;

type StoredToolMeta = {
  ytDlpLatest?: string | null;
  ytDlpVersion?: string | null;
  ffmpegLatest?: string | null;
  ffmpegVersion?: string | null;
};

type ReleaseAssetInfo = {
  latestVersion: string;
  downloadUrl: string;
  isZip: boolean;
};

function toolFileName(id: YoutubeToolId): string {
  const ext = process.platform === "win32" ? ".exe" : "";
  return id === "yt-dlp" ? `yt-dlp${ext}` : `ffmpeg${ext}`;
}

function managedToolPath(id: YoutubeToolId): string {
  return path.join(toolsDir, toolFileName(id));
}

function metaFilePath(): string {
  return path.join(toolsDir, "tools-meta.json");
}

function readToolMeta(): StoredToolMeta {
  try {
    const raw = fs.readFileSync(metaFilePath(), "utf-8");
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeToolMeta(patch: Partial<StoredToolMeta>): void {
  fs.mkdirSync(toolsDir, { recursive: true });
  const next = { ...readToolMeta(), ...patch };
  fs.writeFileSync(metaFilePath(), JSON.stringify(next, null, 2), "utf-8");
}

async function resolveBinary(id: YoutubeToolId): Promise<string | null> {
  const local = managedToolPath(id);
  if (fs.existsSync(local)) return local;
  const cmd = process.platform === "win32" ? "where" : "which";
  try {
    const { stdout } = await execFileAsync(cmd, [toolFileName(id)], { timeout: 3000, windowsHide: true });
    const first = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find(Boolean);
    return first && fs.existsSync(first) ? first : null;
  } catch {
    return null;
  }
}

async function readInstalledVersion(id: YoutubeToolId, binPath: string): Promise<string | null> {
  try {
    if (id === "yt-dlp") {
      const { stdout } = await execFileAsync(binPath, ["--version"], { timeout: 5000, windowsHide: true });
      return stdout.trim().split(/\s+/)[0] || null;
    }
    const { stdout } = await execFileAsync(binPath, ["-version"], { timeout: 5000, windowsHide: true });
    const match = /ffmpeg version\s+([^\s]+)/i.exec(stdout);
    return match?.[1] ?? (stdout.trim().split(/\s+/)[2] || null);
  } catch {
    return null;
  }
}

function normalizeTag(v: string | null): string {
  return (v ?? "").trim().replace(/^v/i, "");
}

function versionsEqual(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  const na = normalizeTag(a);
  const nb = normalizeTag(b);
  return na === nb || na.startsWith(`${nb}-`) || nb.startsWith(`${na}-`);
}

let toolsState: YoutubeToolsState = {
  ytDlp: {
    id: "yt-dlp",
    installed: false,
    path: null,
    version: null,
    latestVersion: null,
    updateAvailable: false,
    checking: false,
    downloading: false,
    progressPercent: 0,
    error: null,
  },
  ffmpeg: {
    id: "ffmpeg",
    installed: false,
    path: null,
    version: null,
    latestVersion: null,
    updateAvailable: false,
    checking: false,
    downloading: false,
    progressPercent: 0,
    error: null,
  },
};

function emitToolsState(): void {
  broadcast("youtube-tools-status", toolsState);
}

function patchTool(id: YoutubeToolId, patch: Partial<YoutubeToolStatus>): void {
  if (id === "yt-dlp") toolsState = { ...toolsState, ytDlp: { ...toolsState.ytDlp, ...patch } };
  else toolsState = { ...toolsState, ffmpeg: { ...toolsState.ffmpeg, ...patch } };
  emitToolsState();
}

export async function getToolsStatus(): Promise<YoutubeToolsState> {
  const meta = readToolMeta();
  const [ytPath, ffPath] = await Promise.all([resolveBinary("yt-dlp"), resolveBinary("ffmpeg")]);
  const [ytVer, ffVer] = await Promise.all([
    ytPath ? readInstalledVersion("yt-dlp", ytPath) : Promise.resolve(meta.ytDlpVersion ?? null),
    ffPath ? readInstalledVersion("ffmpeg", ffPath) : Promise.resolve(meta.ffmpegVersion ?? null),
  ]);
  const ytLatest = meta.ytDlpLatest ?? toolsState.ytDlp.latestVersion;
  const ffLatest = meta.ffmpegLatest ?? toolsState.ffmpeg.latestVersion;
  toolsState = {
    ytDlp: {
      ...toolsState.ytDlp,
      installed: ytPath !== null,
      path: ytPath,
      version: ytPath ? ytVer : null,
      latestVersion: ytLatest,
      updateAvailable: ytLatest !== null && (!ytPath || (ytVer !== null && !versionsEqual(ytVer, ytLatest))),
    },
    ffmpeg: {
      ...toolsState.ffmpeg,
      installed: ffPath !== null,
      path: ffPath,
      version: ffPath ? ffVer : null,
      latestVersion: ffLatest,
      updateAvailable: ffLatest !== null && (!ffPath || (ffVer !== null && !versionsEqual(ffVer, ffLatest))),
    },
  };
  return toolsState;
}

async function fetchJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: { "User-Agent": "AltPresenter" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function fetchLatestReleaseInfo(id: YoutubeToolId): Promise<ReleaseAssetInfo> {
  if (id === "yt-dlp") {
    const data = (await fetchJson("https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest")) as {
      tag_name?: string;
      assets?: { name?: string; browser_download_url?: string }[];
    };
    const assetName =
      process.platform === "win32" ? "yt-dlp.exe" : process.platform === "darwin" ? "yt-dlp_macos" : "yt-dlp";
    const asset = data.assets?.find((a) => a.name === assetName);
    if (!data.tag_name || !asset?.browser_download_url) {
      throw new Error("Could not find yt-dlp release binary for this platform.");
    }
    return { latestVersion: normalizeTag(data.tag_name), downloadUrl: asset.browser_download_url, isZip: false };
  }

  if (process.platform === "win32") {
    const data = (await fetchJson("https://api.github.com/repos/GyanD/codexffmpeg/releases/latest")) as {
      tag_name?: string;
      assets?: { name?: string; browser_download_url?: string }[];
    };
    const asset = data.assets?.find((a) => /^ffmpeg-.*-essentials_build\.zip$/i.test(a.name ?? ""));
    if (!data.tag_name || !asset?.browser_download_url) {
      throw new Error("Could not find ffmpeg release archive for Windows.");
    }
    return { latestVersion: normalizeTag(data.tag_name), downloadUrl: asset.browser_download_url, isZip: true };
  }

  if (process.platform === "darwin") {
    const data = (await fetchJson("https://evermeet.cx/ffmpeg/info/ffmpeg/release")) as {
      version?: string;
      download?: { zip?: { url?: string } };
    };
    if (!data.version || !data.download?.zip?.url) {
      throw new Error("Could not find ffmpeg release archive for macOS.");
    }
    return { latestVersion: normalizeTag(data.version), downloadUrl: data.download.zip.url, isZip: true };
  }

  const data = (await fetchJson("https://api.github.com/repos/BtbN/FFmpeg-Builds/releases/latest")) as {
    tag_name?: string;
    assets?: { name?: string; browser_download_url?: string }[];
  };
  const asset = data.assets?.find((a) => /linux64-gpl\.zip$/i.test(a.name ?? ""));
  if (!data.tag_name || !asset?.browser_download_url) {
    throw new Error("Could not find ffmpeg release archive for Linux.");
  }
  return { latestVersion: normalizeTag(data.tag_name), downloadUrl: asset.browser_download_url, isZip: true };
}

export async function checkToolUpdates(target?: YoutubeToolId): Promise<YoutubeToolsState> {
  await getToolsStatus();
  const ids: YoutubeToolId[] = target ? [target] : ["yt-dlp", "ffmpeg"];
  await Promise.all(
    ids.map(async (id) => {
      patchTool(id, { checking: true, error: null });
      try {
        const info = await fetchLatestReleaseInfo(id);
        const current = id === "yt-dlp" ? toolsState.ytDlp : toolsState.ffmpeg;
        const updateAvailable = !current.installed || !versionsEqual(current.version, info.latestVersion);
        if (id === "yt-dlp") writeToolMeta({ ytDlpLatest: info.latestVersion });
        else writeToolMeta({ ffmpegLatest: info.latestVersion });
        patchTool(id, { checking: false, latestVersion: info.latestVersion, updateAvailable, error: null });
      } catch (error) {
        patchTool(id, {
          checking: false,
          error: error instanceof Error ? error.message : "Could not check updates.",
        });
      }
    }),
  );
  return toolsState;
}

async function downloadFileWithProgress(
  url: string,
  destPath: string,
  onProgress: (percent: number) => void,
): Promise<void> {
  const res = await fetch(url, {
    headers: { "User-Agent": "AltPresenter" },
    redirect: "follow",
  });
  if (!res.ok || !res.body) throw new Error(`Download failed (HTTP ${res.status})`);
  const total = Number(res.headers.get("content-length") ?? "0");
  let received = 0;
  let lastReport = 0;
  const out = fs.createWriteStream(destPath);
  const reader = (
    res.body as unknown as { getReader(): { read(): Promise<{ done: boolean; value?: Uint8Array }> } }
  ).getReader();
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (chunk.value) {
        const buf = Buffer.from(chunk.value);
        received += buf.byteLength;
        await new Promise<void>((resolve, reject) => {
          out.write(buf, (err) => (err ? reject(err) : resolve()));
        });
        const now = Date.now();
        if (total > 0 && now - lastReport >= 100) {
          lastReport = now;
          onProgress(Math.min(94, Math.round((received / total) * 94)));
        }
      }
    }
    await new Promise<void>((resolve, reject) => {
      out.end(() => resolve());
      out.on("error", reject);
    });
  } catch (error) {
    out.destroy();
    fs.rmSync(destPath, { force: true });
    throw error;
  }
}

export async function installOrUpdateTool(id: YoutubeToolId): Promise<YoutubeToolsState> {
  const current = id === "yt-dlp" ? toolsState.ytDlp : toolsState.ffmpeg;
  if (current.downloading) return toolsState;

  fs.mkdirSync(toolsDir, { recursive: true });
  patchTool(id, { downloading: true, progressPercent: 0, error: null });
  const targetBin = managedToolPath(id);
  const tempDownload = path.join(toolsDir, `.download-${id}-${Date.now()}`);
  const tempExtract = `${targetBin}.tmp-${Date.now()}`;

  try {
    const info = await fetchLatestReleaseInfo(id);
    await downloadFileWithProgress(info.downloadUrl, tempDownload, (pct) => {
      patchTool(id, { progressPercent: pct });
    });
    patchTool(id, { progressPercent: 96 });

    if (info.isZip) {
      const binName = toolFileName(id);
      const written = copyZipEntries(
        tempDownload,
        (entryName) => (entryName.toLowerCase().endsWith(`/${binName.toLowerCase()}`) || entryName.toLowerCase() === binName.toLowerCase() ? tempExtract : null),
        undefined,
        FFMPEG_ZIP_BUDGET_BYTES,
      );
      if (written.size === 0 || !fs.existsSync(tempExtract)) {
        throw new Error(`Downloaded archive did not contain ${binName}.`);
      }
      fs.rmSync(tempDownload, { force: true });
      fs.renameSync(tempExtract, targetBin);
    } else {
      fs.renameSync(tempDownload, targetBin);
    }

    if (process.platform !== "win32") fs.chmodSync(targetBin, 0o755);

    const installedVersion = (await readInstalledVersion(id, targetBin)) ?? info.latestVersion;
    if (id === "yt-dlp") writeToolMeta({ ytDlpVersion: installedVersion, ytDlpLatest: info.latestVersion });
    else writeToolMeta({ ffmpegVersion: installedVersion, ffmpegLatest: info.latestVersion });

    patchTool(id, {
      downloading: false,
      progressPercent: 100,
      installed: true,
      path: targetBin,
      version: installedVersion,
      latestVersion: info.latestVersion,
      updateAvailable: false,
      error: null,
    });
  } catch (error) {
    fs.rmSync(tempDownload, { force: true });
    fs.rmSync(tempExtract, { force: true });
    patchTool(id, {
      downloading: false,
      progressPercent: 0,
      error: error instanceof Error ? error.message : `Failed to install ${id}.`,
    });
  }
  return toolsState;
}

async function fetchThumbnailAsDataUrl(url: string | undefined): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    const type = res.headers.get("content-type")?.split(";")[0]?.trim() || "image/jpeg";
    if (!type.startsWith("image/")) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return `data:${type};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

export async function inspectYoutubeUrl(rawUrl: string): Promise<YoutubeInspectResult> {
  const url = rawUrl.trim();
  if (!isValidYoutubeUrl(url)) {
    throw new Error("Please enter a valid YouTube link.");
  }
  const ytBin = await resolveBinary("yt-dlp");
  if (!ytBin) {
    throw new Error("yt-dlp is not installed yet. Download it below first.");
  }

  const { stdout } = await execFileAsync(
    ytBin,
    ["--dump-single-json", "--no-playlist", "--no-warnings", url],
    { timeout: INSPECT_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024, windowsHide: true },
  );
  const meta = JSON.parse(stdout) as {
    title?: string;
    uploader?: string;
    channel?: string;
    duration?: number;
    thumbnail?: string;
    thumbnails?: { url?: string; width?: number }[];
    formats?: unknown[];
  };

  const thumbUrl =
    meta.thumbnail ??
    [...(meta.thumbnails ?? [])]
      .sort((a, b) => (b.width ?? 0) - (a.width ?? 0))
      .find((item) => Boolean(item.url))?.url;
  const thumbnailDataUrl = await fetchThumbnailAsDataUrl(thumbUrl);
  const videoFormats = extractVideoFormats(meta.formats);

  return {
    url,
    title: meta.title?.trim() || "YouTube video",
    channel: meta.channel?.trim() || meta.uploader?.trim() || null,
    durationSeconds: typeof meta.duration === "number" && Number.isFinite(meta.duration) ? Math.round(meta.duration) : null,
    thumbnailDataUrl,
    videoFormats: videoFormats.length > 0 ? videoFormats : [{ height: 1080, label: "1080p" }, { height: 720, label: "720p" }],
    audioQualities: YOUTUBE_AUDIO_QUALITIES,
  };
}

const SEARCH_TIMEOUT_MS = 45_000;

/** A page of an in-app search (owner, 2026-12-16): what YouTube's own search lists, logged out, with each still
 *  fetched here and inlined, as the link lookup's is. */
export async function searchYoutube(rawQuery: string, rawPage: number): Promise<YoutubeSearchResult> {
  const query = normalizeYoutubeQuery(typeof rawQuery === "string" ? rawQuery : "");
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;
  if (!query) return { items: [], hasMore: false };
  if ((page - 1) * YOUTUBE_SEARCH_PAGE_SIZE >= YOUTUBE_SEARCH_MAX_RESULTS) return { items: [], hasMore: false };
  const ytBin = await resolveBinary("yt-dlp");
  if (!ytBin) {
    throw new Error("yt-dlp is not installed yet. Download it below first.");
  }
  const { stdout } = await execFileAsync(ytBin, youtubeSearchArgs(query, page), {
    timeout: SEARCH_TIMEOUT_MS,
    maxBuffer: 32 * 1024 * 1024,
    windowsHide: true,
  });
  const raw = JSON.parse(stdout) as { entries?: unknown[] };
  const items = mapYoutubeSearchEntries(raw);
  const withThumbs = await Promise.all(
    items.map(async (item) => ({ ...item, thumbnailDataUrl: await fetchThumbnailAsDataUrl(youtubeThumbnailUrl(item.id)) })),
  );
  const returned = Array.isArray(raw.entries) ? raw.entries.length : 0;
  return {
    items: withThumbs,
    hasMore: returned >= YOUTUBE_SEARCH_PAGE_SIZE && page * YOUTUBE_SEARCH_PAGE_SIZE < YOUTUBE_SEARCH_MAX_RESULTS,
  };
}

let downloadState: YoutubeDownloadState = { ...DEFAULT_YOUTUBE_DOWNLOAD_STATE };
let activeProcess: ChildProcess | null = null;
let canceledByOperator = false;

function setDownloadState(next: YoutubeDownloadState): void {
  downloadState = next;
  broadcast("youtube-download-status", downloadState);
}

export function getYoutubeDownloadState(): YoutubeDownloadState {
  return downloadState;
}

export function resolveDestinationFolder(kind: "video" | "audio"): string {
  const override = getSettingsRepo().get("files.defaultFolders")[kind];
  const dest = override && override.trim() ? override.trim() : systemMediaFolder(kind);
  fs.mkdirSync(dest, { recursive: true });
  return dest;
}

export async function openYoutubeDestinationFolder(kind: "video" | "audio"): Promise<void> {
  const folder = resolveDestinationFolder(kind);
  const err = await shell.openPath(folder);
  if (err) console.warn("[youtube] openPath failed:", err);
}

export async function startYoutubeDownload(req: YoutubeDownloadRequest): Promise<YoutubeDownloadState> {
  const titleHint = req.title;
  if (activeProcess) {
    throw new Error("A download is already in progress.");
  }
  const url = req.url.trim();
  if (!isValidYoutubeUrl(url)) {
    throw new Error("Please enter a valid YouTube link.");
  }
  const [ytBin, ffBin] = await Promise.all([resolveBinary("yt-dlp"), resolveBinary("ffmpeg")]);
  if (!ytBin || !ffBin) {
    throw new Error("Please make sure both yt-dlp and ffmpeg are installed first.");
  }

  const assetKind = req.mode === "video" ? "video" : "audio";
  const destFolder = resolveDestinationFolder(assetKind);
  const ffmpegLocation = path.dirname(ffBin);
  const outTemplate = path.join(destFolder, "%(title).120B.%(ext)s");
  const height = req.height && req.height >= 144 ? Math.round(req.height) : 1080;
  const bitrate: 320 | 256 | 192 | 128 =
    req.bitrateKbps === 320 || req.bitrateKbps === 256 || req.bitrateKbps === 192 || req.bitrateKbps === 128
      ? req.bitrateKbps
      : 192;

  const args = buildYtDlpDownloadArgs({
    url,
    mode: req.mode,
    outTemplate,
    ffmpegLocation,
    height,
    bitrateKbps: bitrate,
  });

  canceledByOperator = false;
  setDownloadState({
    phase: "downloading",
    mode: req.mode,
    title: titleHint ?? "YouTube download",
    percent: 0,
    speed: null,
    eta: null,
    destFolder,
    savedPath: null,
    fileName: null,
    error: null,
  });

  const child = spawn(ytBin, args, {
    windowsHide: true,
    env: { ...process.env, PYTHONUNBUFFERED: "1" },
  });
  activeProcess = child;

  let streamIndex = 0;
  let lastRawPct = 0;
  let maxOverallPct = 0;
  let savedPath: string | null = null;
  let stderrTail = "";

  const handleLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    if (trimmed.startsWith("SAVED_PATH:")) {
      savedPath = trimmed.slice("SAVED_PATH:".length).trim();
      return;
    }
    if (trimmed.startsWith("[download] Destination:")) {
      streamIndex += 1;
      lastRawPct = 0;
      return;
    }
    if (
      trimmed.startsWith("POSTPROCESS|") ||
      /^\[(Merger|ExtractAudio|VideoRemuxer|Fixup|ModifyChapters)\]/i.test(trimmed) ||
      /^Merging formats/i.test(trimmed)
    ) {
      const nextPct = Math.max(maxOverallPct, 96);
      maxOverallPct = nextPct;
      setDownloadState({
        ...downloadState,
        phase: "processing",
        percent: nextPct,
        speed: null,
        eta: null,
      });
      return;
    }
    const parsed = parseYtDlpProgressLine(trimmed);
    if (parsed) {
      if (req.mode === "video" && parsed.percent + 25 < lastRawPct && streamIndex <= 1) {
        streamIndex = 2;
      }
      lastRawPct = parsed.percent;
      let scaled: number;
      if (req.mode === "audio") {
        scaled = (parsed.percent / 100) * 90;
      } else if (streamIndex <= 1) {
        scaled = (parsed.percent / 100) * 82;
      } else {
        scaled = 82 + (parsed.percent / 100) * 13;
      }
      const nextPct = Math.min(95, Math.max(maxOverallPct, Math.round(scaled * 10) / 10));
      maxOverallPct = nextPct;
      setDownloadState({
        ...downloadState,
        phase: "downloading",
        percent: nextPct,
        speed: parsed.speed,
        eta: parsed.eta,
      });
    }
  };

  const createLinePumper = () => {
    let buffer = "";
    return {
      push(chunk: Buffer) {
        buffer += chunk.toString("utf-8");
        const parts = buffer.split(/\r?\n|\r/);
        buffer = parts.pop() ?? "";
        for (const part of parts) handleLine(part);
      },
      flush() {
        if (buffer.trim()) handleLine(buffer);
        buffer = "";
      },
    };
  };

  const stdoutPumper = createLinePumper();
  const stderrPumper = createLinePumper();

  child.stdout.on("data", (chunk: Buffer) => stdoutPumper.push(chunk));
  child.stderr.on("data", (chunk: Buffer) => {
    const text = chunk.toString("utf-8");
    stderrTail = (stderrTail + text).slice(-2000);
    stderrPumper.push(chunk);
  });

  const handleClose = async (code: number | null) => {
    activeProcess = null;
    stdoutPumper.flush();
    stderrPumper.flush();
    if (canceledByOperator) {
      setDownloadState({ ...DEFAULT_YOUTUBE_DOWNLOAD_STATE, phase: "canceled", mode: req.mode, destFolder });
      return;
    }
    if (code !== 0) {
      const reason =
        stderrTail
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => /^ERROR:/i.test(l))
          .pop() ?? "YouTube download failed.";
      setDownloadState({
        ...downloadState,
        phase: "error",
        error: reason.replace(/^ERROR:\s*/i, ""),
      });
      return;
    }

    const finalPath = savedPath && fs.existsSync(savedPath) ? savedPath : null;
    if (finalPath) {
      try {
        await importPaths([finalPath], assetKind);
        broadcast("library-changed", { kind: assetKind });
        notifyMediaChanged();
      } catch (error) {
        console.warn("[youtube] library refresh after download failed:", error);
      }
    }

    setDownloadState({
      ...downloadState,
      phase: "done",
      percent: 100,
      speed: null,
      eta: null,
      savedPath: finalPath,
      fileName: finalPath ? path.basename(finalPath) : downloadState.title,
      error: null,
    });
  };

  child.on("close", (code) => {
    void handleClose(code);
  });

  child.on("error", (error) => {
    activeProcess = null;
    setDownloadState({
      ...downloadState,
      phase: "error",
      error: error instanceof Error ? error.message : "Failed to launch yt-dlp.",
    });
  });

  return downloadState;
}

export function cancelYoutubeDownload(): void {
  if (!activeProcess) return;
  canceledByOperator = true;
  activeProcess.kill();
}

export function resetYoutubeDownload(): YoutubeDownloadState {
  if (!activeProcess) {
    setDownloadState({ ...DEFAULT_YOUTUBE_DOWNLOAD_STATE });
  }
  return downloadState;
}

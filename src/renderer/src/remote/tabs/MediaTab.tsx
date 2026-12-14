import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@renderer/lib/i18n/i18n-provider";
import { Badge, Button, Icon, Input, ProgressMeter, Segmented, type IconName } from "@renderer/components/ui";
import { normalizeForSearch } from "@renderer/lib/utils";
import { isSameDir, isSameOrSubfolder, parentFolderOf, relativeSubfolderLabel } from "@shared/folder-path";
import type { AssetKind } from "@shared/constants";
import type { RemoteMediaFolder, RemoteMediaListing, RemoteMediaRow } from "@shared/types/remote";
import { downloadMediaUrl, rpc, slideUrl, thumbUrl, uploadMediaFile } from "../client";
import { RemoteModelSlide } from "../RemoteModelSlide";
import { PickRow, TabSection, type RemoteContext } from "../RemoteApp";

const KINDS: { kind: AssetKind; icon: IconName }[] = [
  { kind: "video", icon: "video" },
  { kind: "image", icon: "image" },
  { kind: "audio", icon: "audio" },
  { kind: "ppt", icon: "ppt" },
];

const EMPTY_FOLDERS: Record<AssetKind, string[]> = { video: [], image: [], audio: [], ppt: [] };
const EMPTY_SELECTED_FOLDER: Record<AssetKind, string | null> = { video: null, image: null, audio: null, ppt: null };
const EMPTY_QUERY: Record<AssetKind, string> = { video: "", image: "", audio: "", ppt: "" };
const PPT_THUMB_REFRESH_MS = 1500;
const PPT_THUMB_MAX_RETRIES = 5;

function MediaRowThumb({
  fallbackIcon,
  row,
}: {
  fallbackIcon: IconName;
  row: RemoteMediaRow;
}) {
  const src =
    !row.missing && row.thumbSlide
      ? slideUrl(row.thumbSlide)
      : !row.missing && row.hasThumb
        ? thumbUrl(row.id)
        : null;
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!row.missing && row.modelSlide) {
    return (
      <span className="relative flex aspect-video h-10 shrink-0 items-center justify-center overflow-hidden rounded-sm bg-muted text-muted-foreground">
        <Icon name={fallbackIcon} />
        <RemoteModelSlide url={row.modelSlide} />
      </span>
    );
  }

  if (src && failedSrc !== src) {
    return (
      <img
        alt=""
        className="aspect-video h-10 shrink-0 rounded-sm bg-black object-cover"
        loading="lazy"
        onError={() => setFailedSrc(src)}
        src={src}
      />
    );
  }

  return (
    <span className="flex aspect-video h-10 shrink-0 items-center justify-center rounded-sm bg-muted text-muted-foreground">
      <Icon name={fallbackIcon} />
    </span>
  );
}

function formatBytes(bytes: number | null): string | null {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/** Videos, Images, Audio and Presentations, from the library or a linked folder, with upload and long-press download. */
export function MediaTab({ active = true, context }: { active?: boolean; context: RemoteContext }) {
  const t = useT();
  const [kind, setKind] = useState<AssetKind>("video");
  const [foldersByKind, setFoldersByKind] = useState<Record<AssetKind, string[]>>(EMPTY_FOLDERS);
  const [folderByKind, setFolderByKind] = useState<Record<AssetKind, string | null>>(EMPTY_SELECTED_FOLDER);
  const [subpathByKind, setSubpathByKind] = useState<Record<AssetKind, string | null>>(EMPTY_SELECTED_FOLDER);
  const [queryByKind, setQueryByKind] = useState<Record<AssetKind, string>>(EMPTY_QUERY);
  const [subfolders, setSubfolders] = useState<RemoteMediaFolder[]>([]);
  const [rows, setRows] = useState<RemoteMediaRow[] | null>(null);
  const [downloadTarget, setDownloadTarget] = useState<RemoteMediaRow | null>(null);

  const folders = foldersByKind[kind];
  const rootFolder = folderByKind[kind];
  const currentFolder = rootFolder !== null ? (subpathByKind[kind] ?? rootFolder) : null;
  const isInSubfolder = rootFolder !== null && currentFolder !== null && !isSameDir(rootFolder, currentFolder);
  const query = queryByKind[kind];

  const fileInputRef = useRef<HTMLInputElement>(null);
  const listRequestIdRef = useRef(0);
  const pptRefreshAttemptsRef = useRef(0);
  const [uploading, setUploading] = useState<{
    currentName: string;
    done: number;
    total: number;
    percent: number;
  } | null>(null);
  const [uploadNotice, setUploadNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    let alive = true;
    void rpc<string[]>({ op: "media.folders", kind })
      .then((list) => {
        if (!alive) return;
        setFoldersByKind((prev) => ({ ...prev, [kind]: list }));
        setFolderByKind((prev) => {
          const current = prev[kind];
          if (current !== null && !list.includes(current)) {
            setSubpathByKind((subPrev) => ({ ...subPrev, [kind]: null }));
            return { ...prev, [kind]: null };
          }
          return prev;
        });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [kind]);

  const loadList = useCallback(
    (silent = false) => {
      const reqId = ++listRequestIdRef.current;
      if (!silent) {
        setRows(null);
        setSubfolders([]);
      }
      void rpc<RemoteMediaListing>({ op: "media.list", kind, folder: currentFolder })
        .then((listing) => {
          if (listRequestIdRef.current !== reqId) return;
          setSubfolders(listing.folders);
          setRows(listing.rows);
        })
        .catch(() => {
          if (listRequestIdRef.current === reqId && !silent) {
            setSubfolders([]);
            setRows([]);
          }
        });
    },
    [kind, currentFolder],
  );

  useEffect(() => {
    pptRefreshAttemptsRef.current = 0;
    loadList(false);
  }, [loadList]);

  const wasActiveRef = useRef(active);
  useEffect(() => {
    const wasActive = wasActiveRef.current;
    wasActiveRef.current = active;
    if (active && !wasActive) {
      pptRefreshAttemptsRef.current = 0;
      loadList(true);
    }
    if (!active) setDownloadTarget(null);
  }, [active, loadList]);

  const needsPptThumbs = useMemo(
    () => active && kind === "ppt" && rows !== null && rows.some((row) => !row.missing && !row.modelSlide && !row.thumbSlide),
    [active, kind, rows],
  );

  useEffect(() => {
    if (!needsPptThumbs || pptRefreshAttemptsRef.current >= PPT_THUMB_MAX_RETRIES) return;
    const timer = setTimeout(() => {
      pptRefreshAttemptsRef.current += 1;
      loadList(true);
    }, PPT_THUMB_REFRESH_MS);
    return () => clearTimeout(timer);
  }, [loadList, needsPptThumbs, rows]);

  useEffect(() => {
    if (!uploadNotice) return;
    const timer = setTimeout(() => setUploadNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [uploadNotice]);

  async function handleFilesChosen(fileList: FileList | null): Promise<void> {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setUploadNotice(null);
    let savedCount = 0;

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i]!;
        setUploading({
          currentName: file.name,
          done: i,
          total: files.length,
          percent: 0,
        });
        await uploadMediaFile(kind, currentFolder, file, (pct) => {
          setUploading((prev) => (prev ? { ...prev, percent: pct } : prev));
        });
        savedCount += 1;
      }
      setUploading(null);
      setUploadNotice({
        tone: "ok",
        text: t("remote.uploadDone", { count: savedCount }),
      });
      loadList();
    } catch (error) {
      setUploading(null);
      setUploadNotice({
        tone: "error",
        text: error instanceof Error ? error.message : t("remote.uploadFailed"),
      });
      if (savedCount > 0) loadList();
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function openSubfolder(nextPath: string) {
    if (!rootFolder) return;
    setSubpathByKind((prev) => ({ ...prev, [kind]: nextPath }));
    setQueryByKind((prev) => ({ ...prev, [kind]: "" }));
    setDownloadTarget(null);
  }

  function goBackFolder() {
    if (!rootFolder || !currentFolder || !isInSubfolder) return;
    const parent = parentFolderOf(currentFolder);
    const next =
      !parent || !isSameOrSubfolder(rootFolder, parent) || isSameDir(rootFolder, parent) ? null : parent;
    setSubpathByKind((prev) => ({ ...prev, [kind]: next }));
    setQueryByKind((prev) => ({ ...prev, [kind]: "" }));
    setDownloadTarget(null);
  }

  function goParentFolder() {
    setSubpathByKind((prev) => ({ ...prev, [kind]: null }));
    setQueryByKind((prev) => ({ ...prev, [kind]: "" }));
    setDownloadTarget(null);
  }

  const shownSubfolders = useMemo(() => {
    const needle = normalizeForSearch(query.trim());
    return needle ? subfolders.filter((sub) => normalizeForSearch(sub.name).includes(needle)) : subfolders;
  }, [query, subfolders]);

  const shown = useMemo(() => {
    const needle = normalizeForSearch(query.trim());
    return needle && rows ? rows.filter((row) => normalizeForSearch(row.name).includes(needle)) : (rows ?? []);
  }, [query, rows]);

  const live = context.state.live;
  const liveAsset = live.kind === "video" || live.kind === "image" || live.kind === "deck" ? live.assetId : null;
  const picked = context.ready?.target.kind === "asset" ? context.ready.target.assetId : null;
  const targetSizeText = downloadTarget ? formatBytes(downloadTarget.sizeBytes) : null;

  return (
    <TabSection>
      <Segmented
        className="w-full"
        label={t("remote.mediaKind")}
        onChange={(next) => {
          setKind(next);
          setDownloadTarget(null);
        }}
        options={KINDS.map(({ icon, kind: value }) => ({ icon, label: t(`remote.kinds.${value}`), value }))}
        size="sm"
        value={kind}
      />
      {folders.length > 0 ? (
        <select
          aria-label={t("remote.source")}
          className="focus-ring h-12 rounded-md border border-border bg-surface px-3 text-base text-foreground"
          onChange={(e) => {
            const next = e.target.value === "" ? null : e.target.value;
            setFolderByKind((prev) => ({ ...prev, [kind]: next }));
            setSubpathByKind((prev) => ({ ...prev, [kind]: null }));
            setQueryByKind((prev) => ({ ...prev, [kind]: "" }));
            setDownloadTarget(null);
          }}
          value={rootFolder ?? ""}
        >
          <option value="">{t("remote.library")}</option>
          {folders.map((path) => (
            <option key={path} value={path}>
              {path.split(/[\\/]/).filter(Boolean).pop() ?? path}
            </option>
          ))}
        </select>
      ) : null}

      {isInSubfolder && rootFolder && currentFolder ? (
        <div
          className="flex items-center gap-1 rounded-md border border-border bg-surface px-1.5 py-1"
          data-testid="remote-media-subfolder-bar"
        >
          <Button
            className="h-8 gap-1 px-2 text-xs"
            data-testid="remote-media-back"
            onClick={goBackFolder}
            size="sm"
            variant="ghost"
          >
            <Icon className="size-4" name="arrowLeft" />
            {t("remote.folderBack")}
          </Button>
          <Button
            className="h-8 gap-1 px-2 text-xs"
            data-testid="remote-media-parent"
            onClick={goParentFolder}
            size="sm"
            variant="ghost"
          >
            <Icon className="size-4" name="home" />
            {t("remote.folderParent")}
          </Button>
          <span aria-hidden="true" className="mx-0.5 h-4 w-px shrink-0 bg-border" />
          <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground" title={currentFolder}>
            {relativeSubfolderLabel(rootFolder, currentFolder)}
          </span>
        </div>
      ) : null}

      <div className="flex items-center gap-2">
        <Input
          aria-label={t("remote.searchMedia")}
          className="h-12 flex-1 text-base"
          onChange={(e) => setQueryByKind((prev) => ({ ...prev, [kind]: e.target.value }))}
          placeholder={t("remote.searchMedia")}
          type="search"
          value={query}
        />
        <input
          className="hidden"
          data-testid="remote-media-upload-input"
          multiple
          onChange={(e) => void handleFilesChosen(e.target.files)}
          ref={fileInputRef}
          type="file"
        />
        <Button
          aria-label={t("remote.upload")}
          data-testid="remote-media-upload"
          disabled={uploading !== null}
          onClick={() => fileInputRef.current?.click()}
          size="touch"
          title={t("remote.upload")}
          variant="outline"
        >
          <Icon className="size-5" name="upload" />
        </Button>
      </div>

      {uploading ? (
        <div className="rounded-md border border-border bg-card p-3" data-testid="remote-upload-progress">
          <ProgressMeter
            aria-label={t("remote.upload")}
            detail={uploading.currentName}
            label={t("remote.uploading", { done: uploading.done + 1, total: uploading.total })}
            readout={`${uploading.percent}%`}
            value={uploading.percent / 100}
          />
        </div>
      ) : null}

      {uploadNotice ? (
        <div
          className={
            uploadNotice.tone === "error"
              ? "rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger-ink"
              : "rounded-md border border-border bg-card px-3 py-2 text-xs text-foreground"
          }
          data-testid="remote-upload-status"
          role="status"
        >
          {uploadNotice.text}
        </div>
      ) : null}

      {rows === null ? <p className="text-sm text-muted-foreground">{t("remote.loading")}</p> : null}
      {rows !== null && shownSubfolders.length === 0 && shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("remote.noMedia")}</p>
      ) : null}
      <div className="flex flex-col gap-1">
        {shownSubfolders.map((sub) => (
          <PickRow
            key={sub.path}
            leading={
              <span className="flex aspect-video h-10 shrink-0 items-center justify-center rounded-sm bg-accent/15 text-accent-ink">
                <Icon className="size-5" name="folder" />
              </span>
            }
            onPick={() => openSubfolder(sub.path)}
            testId="remote-media-folder-row"
          >
            <span className="flex items-center justify-between gap-2">
              <span className="truncate font-medium">{sub.name}</span>
              <Icon className="size-4 shrink-0 text-muted-foreground" name="chevronRight" />
            </span>
          </PickRow>
        ))}
        {shown.map((row) => (
          <PickRow
            key={row.id}
            leading={
              <MediaRowThumb fallbackIcon={KINDS.find((k) => k.kind === kind)?.icon ?? "file"} row={row} />
            }
            live={liveAsset === row.id}
            onLongPress={!row.missing ? () => setDownloadTarget(row) : undefined}
            onPick={() => context.pick({ label: row.name, target: { kind: "asset", assetId: row.id, assetKind: kind } })}
            picked={picked === row.id}
            testId="remote-media-row"
          >
            <span className="flex items-center gap-2">
              <span className="truncate">{row.name}</span>
              {row.missing ? <Badge variant="danger">{t("library.missing")}</Badge> : null}
            </span>
          </PickRow>
        ))}
      </div>

      {downloadTarget ? (
        <div
          aria-modal="true"
          className="fixed inset-x-3 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 rounded-lg border border-border bg-surface p-4 shadow-2xl"
          data-testid="remote-download-confirm"
          role="dialog"
        >
          <p className="text-sm font-semibold text-foreground">{t("remote.downloadTitle")}</p>
          <p className="mt-1 truncate text-sm text-foreground">{downloadTarget.name}</p>
          {targetSizeText ? <p className="mt-0.5 text-xs text-muted-foreground">{targetSizeText}</p> : null}
          <div className="mt-4 flex items-center justify-end gap-2">
            <Button onClick={() => setDownloadTarget(null)} size="touch" variant="ghost">
              {t("common.cancel")}
            </Button>
            <a
              className="focus-ring inline-flex h-11 items-center justify-center gap-2 rounded-md bg-accent px-4 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent/90"
              data-testid="remote-download-confirm-btn"
              download={downloadTarget.name}
              href={downloadMediaUrl(downloadTarget.id)}
              onClick={() => setDownloadTarget(null)}
            >
              <Icon name="download" />
              {t("remote.downloadAction")}
            </a>
          </div>
        </div>
      ) : null}
    </TabSection>
  );
}

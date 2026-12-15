import { useEffect, useMemo, useState } from "react";
import { Modal, ModalTitle } from "@renderer/components/shared/modal";
import { Button, Icon, IconButton, Input, LoadingState } from "@renderer/components/ui";
import { api } from "@renderer/lib/api";
import { cn } from "@renderer/lib/utils";
import { assetThumbUrl } from "@shared/urls";

type PickerTab = "images" | "backgrounds";

type PickerEntry = {
  id: string;
  assetId: number;
  name: string;
  path: string;
  thumbUrl: string;
  subfolder: string | null;
};

export type EditorMediaPickerModalProps = {
  open: boolean;
  title: string;
  onClose: () => void;
  onSelectPath: (filePath: string) => void;
  onBrowseComputer: () => void;
};

export function EditorMediaPickerModal({
  open,
  title,
  onClose,
  onSelectPath,
  onBrowseComputer,
}: EditorMediaPickerModalProps) {
  const [tab, setTab] = useState<PickerTab>("images");
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [images, setImages] = useState<PickerEntry[]>([]);
  const [backgrounds, setBackgrounds] = useState<PickerEntry[]>([]);

  useEffect(() => {
    if (!open) return;
    let canceled = false;
    setLoading(true);
    setSearch("");

    void (async () => {
      try {
        const res = await api.deckEditor.listAppImages();
        const toEntry = (prefix: string) => (item: (typeof res.images)[number]): PickerEntry => ({
          id: `${prefix}-${item.assetId}`,
          assetId: item.assetId,
          name: item.name,
          path: item.path,
          thumbUrl: assetThumbUrl(item.assetId, item.thumbVersion),
          subfolder: item.subfolder,
        });

        if (!canceled) {
          setImages(res.images.map(toEntry("img")));
          setBackgrounds(res.backgrounds.map(toEntry("bg")));
          setLoading(false);
        }
      } catch {
        if (!canceled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      canceled = true;
    };
  }, [open]);

  const list = tab === "images" ? images : backgrounds;
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        (item.subfolder?.toLowerCase().includes(q) ?? false),
    );
  }, [list, search]);

  return (
    <Modal
      className="flex h-[76vh] w-[86vw] max-w-4xl flex-col overflow-hidden p-0"
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      open={open}
      size="sm"
    >
      <div className="flex min-h-0 flex-1 flex-col" data-testid="ppt-media-picker-modal">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-4 py-3">
          <ModalTitle className="text-base font-bold">{title}</ModalTitle>
          <div className="flex items-center gap-2">
            <Button
              data-testid="ppt-media-picker-browse"
              onClick={() => {
                onClose();
                onBrowseComputer();
              }}
              size="sm"
              variant="outline"
            >
              <Icon name="folderOpen" />
              Browse Computer…
            </Button>
            <IconButton aria-label="Close" onClick={onClose} size="sm" variant="ghost">
              <Icon name="close" />
            </IconButton>
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-background px-4 py-2">
          <div className="flex items-center gap-1">
            <Button
              data-testid="ppt-media-picker-tab-images"
              onClick={() => setTab("images")}
              size="xs"
              variant={tab === "images" ? "primary" : "ghost"}
            >
              <Icon name="image" />
              Images ({images.length})
            </Button>
            <Button
              data-testid="ppt-media-picker-tab-backgrounds"
              onClick={() => setTab("backgrounds")}
              size="xs"
              variant={tab === "backgrounds" ? "primary" : "ghost"}
            >
              <Icon name="palette" />
              Backgrounds ({backgrounds.length})
            </Button>
          </div>
          <div className="w-56">
            <Input
              aria-label="Filter images"
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search…"
              value={search}
            />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto bg-background p-4">
          {loading ? (
            <div className="flex h-full items-center justify-center">
              <LoadingState progress={null} title="Loading media…" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
              <Icon className="size-8 text-muted-foreground" name="image" />
              <p className="text-sm font-medium text-foreground">
                No {tab === "images" ? "images" : "background images"} found
              </p>
              <p className="text-xs text-muted-foreground">
                Add images to your Media folders or choose a file from your computer.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5">
              {filtered.map((item) => (
                <button
                  className={cn(
                    "group flex flex-col overflow-hidden rounded-md border border-border bg-surface/50 text-left transition-colors hover:border-accent focus-ring",
                  )}
                  data-testid="ppt-media-picker-item"
                  key={item.id}
                  onClick={() => onSelectPath(item.path)}
                  type="button"
                >
                  <div className="aspect-video w-full overflow-hidden bg-black">
                    <img
                      alt={item.name}
                      className="h-full w-full object-cover transition-transform group-hover:scale-105"
                      src={item.thumbUrl}
                    />
                  </div>
                  <div className="px-2 py-1.5">
                    <div className="truncate text-2xs font-medium text-foreground">{item.name}</div>
                    {item.subfolder ? (
                      <div
                        className="mt-0.5 flex items-center gap-1 text-[10px] text-muted-foreground"
                        data-testid="ppt-media-picker-subfolder"
                      >
                        <Icon className="size-2.5 shrink-0" name="folder" />
                        <span className="truncate">{item.subfolder}</span>
                      </div>
                    ) : null}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

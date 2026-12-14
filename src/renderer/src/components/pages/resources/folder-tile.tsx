import { ThumbTile } from "@renderer/components/ui";
import { SelectionCheckbox } from "@renderer/components/shared/select-delete-bar";
import type { MediaSubfolder } from "@shared/types/media";

/** Bespoke folder tile using the same frame geometry as `AssetTile`, styled in AltPresenter's dark teal tokens. */
export function FolderTile({
  checked = false,
  folder,
  onOpen,
  selectMode = false,
  sublabel,
  tabIndex,
}: {
  checked?: boolean;
  folder: MediaSubfolder;
  onOpen: () => void;
  selectMode?: boolean;
  sublabel?: string | null | undefined;
  tabIndex?: number | undefined;
}) {
  return (
    <ThumbTile
      label={folder.name}
      media={<FolderArtwork />}
      onClick={onOpen}
      overlay={selectMode ? <SelectionCheckbox checked={checked} className="absolute top-1.5 right-1.5 z-10 shadow-sm" /> : undefined}
      selected={selectMode && checked}
      sublabel={sublabel}
      tabIndex={tabIndex}
      testId="media-folder-tile"
      title={sublabel ? `${folder.name} — ${sublabel}\n${folder.path}` : folder.path}
    />
  );
}

function FolderArtwork() {
  return (
    <div className="flex size-full items-center justify-center bg-gradient-to-b from-surface to-card">
      <svg
        aria-hidden="true"
        className="size-11 transition-transform duration-150 group-hover:scale-105"
        viewBox="0 0 48 40"
      >
        <path
          className="fill-accent/15 stroke-accent-ink/70"
          d="M4 9.5A3.5 3.5 0 0 1 7.5 6h10.2c1.1 0 2.15.52 2.81 1.4L22.7 10H40.5A3.5 3.5 0 0 1 44 13.5v17A3.5 3.5 0 0 1 40.5 34h-33A3.5 3.5 0 0 1 4 30.5v-21Z"
          strokeLinejoin="round"
          strokeWidth="1.75"
        />
        <path
          className="fill-accent/25 stroke-accent-ink"
          d="M4 14.5h40v16a3.5 3.5 0 0 1-3.5 3.5h-33A3.5 3.5 0 0 1 4 30.5v-16Z"
          strokeLinejoin="round"
          strokeWidth="1.75"
        />
        <path className="stroke-accent-ink/45" d="M8 18.5h32" strokeLinecap="round" strokeWidth="1.25" />
      </svg>
    </div>
  );
}

import { Button, Icon } from "@renderer/components/ui";
import { ConfirmModal } from "@renderer/components/shared/modal";
import { cn } from "@renderer/lib/utils";

/** Compact checkbox badge displayed on tiles or list rows during multi-select delete mode. */
export function SelectionCheckbox({ checked, className }: { checked: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded-sm border transition-colors",
        checked
          ? "border-accent bg-accent text-accent-foreground"
          : "border-border-light bg-background/85 text-transparent",
        className,
      )}
    >
      <Icon className="size-3" name="check" />
    </span>
  );
}

/** Shared footer action bar for desktop multi-select delete mode (`Cancel`, `Select all`/`Clear`, red `Delete (N)`). */
export function SelectDeleteFooter({
  count,
  onCancel,
  onDelete,
  onToggleAll,
  total,
}: {
  count: number;
  total: number;
  onCancel: () => void;
  onToggleAll: () => void;
  onDelete: () => void;
}) {
  const allSelected = total > 0 && count === total;
  return (
    <>
      <Button data-testid="select-delete-cancel" onClick={onCancel} size="sm" variant="ghost">
        Cancel
      </Button>
      <Button
        data-testid="select-delete-all"
        disabled={total === 0}
        onClick={onToggleAll}
        size="sm"
        variant="ghost"
      >
        {allSelected ? "Clear" : "Select all"}
      </Button>
      <Button
        className="ml-auto"
        data-testid="select-delete-submit"
        disabled={count === 0}
        onClick={onDelete}
        size="sm"
        variant="danger"
      >
        <Icon name="remove" />
        {count > 0 ? `Delete (${count})` : "Delete"}
      </Button>
    </>
  );
}

/** Simple Yes/No confirmation modal with zero per-item summary clutter. */
export function SimpleDeleteConfirm({
  count,
  onConfirm,
  onOpenChange,
  open,
}: {
  count: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => Promise<void> | void;
}) {
  return (
    <ConfirmModal
      confirmLabel="Delete"
      danger
      onConfirm={onConfirm}
      onOpenChange={onOpenChange}
      open={open}
      title={count === 1 ? "Delete selected item?" : `Delete ${count} selected items?`}
    />
  );
}

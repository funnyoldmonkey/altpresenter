import type { ReactNode } from "react";
import { useT } from "@renderer/lib/i18n/i18n-provider";
import { Icon, type IconName } from "@renderer/components/ui";
import { cn } from "@renderer/lib/utils";

/**
 * The phone's action sheet (owner, 2026-12-18), as phones draw their own: up from the bottom over the page, dimmed
 * behind; what it is about on top, one full-width row per action, the destructive one red and last, and Cancel apart
 * at the bottom where the thumb is. Tapping outside cancels.
 */
export function ActionSheet({
  children,
  detail,
  onClose,
  testId,
  title,
}: {
  children: ReactNode;
  detail?: string | null;
  onClose: () => void;
  testId: string;
  title: string;
}) {
  const t = useT();
  return (
    <div className="fixed inset-0 z-40 flex flex-col justify-end">
      <button aria-label={t("common.cancel")} className="absolute inset-0 cursor-default bg-background/70" onClick={onClose} tabIndex={-1} type="button" />
      <div
        aria-modal="true"
        className="relative mx-2 mb-[max(0.5rem,env(safe-area-inset-bottom))] flex flex-col gap-1.5"
        data-testid={testId}
        role="dialog"
      >
        <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-overlay">
          <div className="border-b border-border px-3 py-2 text-center">
            <p className="truncate text-sm font-semibold text-foreground">{title}</p>
            {detail ? <p className="truncate text-xs text-muted-foreground">{detail}</p> : null}
          </div>
          <div className="flex flex-col divide-y divide-border">{children}</div>
        </div>
        <button
          className="focus-ring h-11 rounded-xl border border-border bg-surface text-sm font-semibold text-foreground active:bg-muted"
          onClick={onClose}
          type="button"
        >
          {t("common.cancel")}
        </button>
      </div>
    </div>
  );
}

const rowClass = "focus-ring-inset flex h-11 w-full items-center justify-center gap-2 text-sm font-medium active:bg-muted disabled:opacity-50";

/** One row of an `ActionSheet`: a button, or a link when `href` is given (a download). */
export function SheetAction({
  danger = false,
  disabled = false,
  download,
  href,
  icon,
  label,
  onClick,
  testId,
}: {
  danger?: boolean;
  disabled?: boolean;
  download?: string;
  href?: string;
  icon: IconName;
  label: string;
  onClick?: () => void;
  testId: string;
}) {
  const className = cn(rowClass, danger ? "text-danger-ink" : "text-foreground");
  const content = (
    <>
      <Icon name={icon} />
      {label}
    </>
  );
  return href ? (
    <a className={className} data-testid={testId} download={download} href={href} onClick={onClick}>
      {content}
    </a>
  ) : (
    <button className={className} data-testid={testId} disabled={disabled} onClick={onClick} type="button">
      {content}
    </button>
  );
}

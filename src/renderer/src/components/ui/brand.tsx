import type { SVGProps } from "react";
import { cn } from "@renderer/lib/utils";

/**
 * AltPresenter's mark: a geometric A shaped like a sanctuary arch with a subtle
 * projection keystone above it. Used at 20 px in the toolbar in muted grey so
 * the only colour on that bar remains ON-AIR red, and in brand gold inside the
 * wordmark.
 *
 * Decorative: wherever it appears, the product name is also on screen or in the window title.
 */
const MARK_20 =
  "M9.4 2H10.6L11.4 4H8.6ZM8.6 5H11.4L17 18H12.2V14C12.2 12.785 11.215 11.8 10 11.8C8.785 11.8 7.8 12.785 7.8 14V18H3ZM10 7.6L8.35 10.7H11.65Z";

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden className={cn("size-5 shrink-0 text-muted-foreground select-none", className)} viewBox="0 0 20 20">
      <path d={MARK_20} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

/** «AltPresenter»: the sanctuary-arch A mark in brand gold (`brand-mark`),
 *  paired with the AltPresenter wordmark in the text colour. `font-size` sets its height. */
export function Wordmark({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      aria-label="AltPresenter"
      className={cn("h-[1em] w-auto shrink-0 text-foreground", className)}
      role="img"
      viewBox="0 0 250 40"
      {...props}
    >
      <g transform="translate(0 2) scale(1.8)">
        <path className="fill-brand-mark" d={MARK_20} fillRule="evenodd" />
      </g>
      <text
        fill="currentColor"
        fontFamily="var(--font-sans)"
        fontSize="30"
        letterSpacing="-0.02em"
        x="42"
        y="31"
      >
        <tspan fontWeight="700">Alt</tspan>
        <tspan fontWeight="400">Presenter</tspan>
      </text>
    </svg>
  );
}

import type { SVGProps } from "react";
import { cn } from "@renderer/lib/utils";

/**
 * AltPresenter's mark (v1.0.12): a stack of three slides, the front one carrying an «A». One colour
 * (`currentColor`), the two slides behind it at lower opacity, the «A» cut out of the front slide — so it reads
 * in muted grey at 20 px in the toolbar, where the only colour on that bar stays ON-AIR red, and in brand gold
 * inside the wordmark and the splash. The app icons (`build/icon.*`) are the same drawing, gold on navy.
 *
 * Decorative: wherever it appears, the product name is also on screen or in the window title.
 */
const BACK = "M4 2.86A2 2 0 0 1 6 .86H18A2 2 0 0 1 20 2.86V10.29A2 2 0 0 1 18 12.29H18V6A2 2 0 0 0 16 4H4Z";
const MIDDLE = "M2 6A2 2 0 0 1 4 4H16A2 2 0 0 1 18 6V13.43A2 2 0 0 1 16 15.43H16V9.14A2 2 0 0 0 14 7.14H2Z";
/** The front slide with the «A» (and its counter) cut out: drawn with `evenodd`. */
const FRONT =
  "M0 9.14A2 2 0 0 1 2 7.14H14A2 2 0 0 1 16 9.14V17.14A2 2 0 0 1 14 19.14H2A2 2 0 0 1 0 17.14Z" +
  "M8 8.86L12.14 17.71H10.29L9.61 16.14H6.39L5.71 17.71H3.86Z" +
  "M8 12.43L9.05 14.86H6.95Z";

function MarkShapes({ className }: { className?: string }) {
  return (
    <g className={className}>
      <path d={BACK} fill="currentColor" fillOpacity={0.3} />
      <path d={MIDDLE} fill="currentColor" fillOpacity={0.55} />
      <path d={FRONT} fill="currentColor" fillRule="evenodd" />
    </g>
  );
}

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden className={cn("size-5 shrink-0 text-muted-foreground select-none", className)} viewBox="0 0 20 20">
      <MarkShapes />
    </svg>
  );
}

/** «AltPresenter»: the slide-stack mark in brand gold (`brand-mark`), paired with the AltPresenter wordmark in the
 *  text colour. `font-size` sets its height. */
export function Wordmark({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      aria-label="AltPresenter"
      className={cn("h-[1em] w-auto shrink-0 text-foreground", className)}
      role="img"
      viewBox="0 0 250 40"
      {...props}
    >
      <g className="text-brand-mark" transform="translate(0 2) scale(1.8)">
        <MarkShapes />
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

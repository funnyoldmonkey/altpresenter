import { useMemo } from "react";
import { encode } from "uqr";
import { cn } from "@renderer/lib/utils";

type QrCodeProps = {
  className?: string;
  /** What the code holds. */
  value: string;
  /** Accessible name. */
  label: string;
};

/**
 * A QR code drawn as SVG squares (no HTML injected: `uqr` only computes the matrix). Black on white with its quiet
 * zone whatever the theme: a phone's camera reads dark-on-light reliably and an inverted code often not at all — the
 * one place a fixed colour, not a theme token, is the requirement.
 */
export function QrCode({ className, label, value }: QrCodeProps) {
  const { data, size } = useMemo(() => encode(value, { ecc: "M", border: 0 }), [value]);
  const quiet = 4;
  const total = size + quiet * 2;
  const path = useMemo(() => {
    let d = "";
    data.forEach((row, y) =>
      row.forEach((on, x) => {
        if (on) d += `M${x + quiet} ${y + quiet}h1v1h-1z`;
      }),
    );
    return d;
  }, [data]);
  return (
    <svg
      aria-label={label}
      className={cn("rounded-md", className)}
      role="img"
      shapeRendering="crispEdges"
      viewBox={`0 0 ${total} ${total}`}
    >
      <rect fill="#ffffff" height={total} width={total} />
      <path d={path} fill="#000000" />
    </svg>
  );
}

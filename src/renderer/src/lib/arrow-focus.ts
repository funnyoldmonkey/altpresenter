export type ArrowFocus = "live" | "preview";

let currentArrowFocus: ArrowFocus = "preview";

/** Which vertical column (Preview or Live) currently owns Up/Down arrow stepping for Bible & Songs. */
export function getArrowFocus(): ArrowFocus {
  return currentArrowFocus;
}

export function setArrowFocus(next: ArrowFocus): void {
  currentArrowFocus = next;
}

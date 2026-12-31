/**
 * The published engine (`engine-<n>`) was built from Himnova Live's `native/`, and Windows names it from its version
 * resource: the firewall prompt the first time it sends NDI read «Himnova Live media engine». The resource's strings
 * are UTF-16 and these pairs are the same length, so they are swapped in place — no resource compiler, nothing
 * resized, the rest of the file byte for byte the pinned one. The copyright line stays: the engine is its author's.
 */
const SWAPS: ReadonlyArray<readonly [string, string]> = [
  ["Himnova Live media engine", "AltPresenter Media Engine"],
  ["Himnova Live", "AltPresenter"],
];

/** The engine's `.exe` with AltPresenter's name in its version resource, and how many strings changed. */
export function rebrandWindowsEngine(exe: Uint8Array): { data: Buffer; swapped: number } {
  const data = Buffer.from(exe);
  let swapped = 0;
  for (const [from, to] of SWAPS) {
    if (from.length !== to.length) throw new Error(`"${from}" and "${to}" must be the same length`);
    const needle = Buffer.from(from, "utf16le");
    const replacement = Buffer.from(to, "utf16le");
    let at = data.indexOf(needle);
    while (at >= 0) {
      replacement.copy(data, at);
      swapped += 1;
      at = data.indexOf(needle, at + needle.length);
    }
  }
  return { data, swapped };
}

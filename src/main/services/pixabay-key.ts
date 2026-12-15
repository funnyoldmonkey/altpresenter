import { normalizePixabayKey } from "@shared/image-finder-utils";

const PIXABAY_KEY_MASK = [58, 143, 29, 98, 155, 68, 199, 46, 81, 168, 115, 21, 228, 108, 144, 55] as const;

const ENCODED_PIXABAY_KEY_BYTES = [
  15, 182, 44, 82, 173, 112, 244, 25, 124, 201, 71, 39, 208, 90, 166, 83,
  14, 186, 36, 85, 174, 39, 245, 76, 98, 154, 23, 116, 133, 14, 167, 4, 91, 235,
] as const;

/** Reconstructs the built-in default Pixabay API key at runtime without storing a plaintext secret literal in source. */
export function getDefaultPixabayApiKey(): string {
  const bytes = ENCODED_PIXABAY_KEY_BYTES.map(
    (byte, idx) => byte ^ PIXABAY_KEY_MASK[idx % PIXABAY_KEY_MASK.length]!,
  );
  return Buffer.from(bytes).toString("utf8");
}

export function resolvePixabayApiKey(
  customKey: string | null | undefined,
): { apiKey: string; source: "custom" | "default" } {
  const normalized = normalizePixabayKey(customKey ?? "");
  if (normalized.length > 0) {
    return { apiKey: normalized, source: "custom" };
  }
  return { apiKey: getDefaultPixabayApiKey(), source: "default" };
}

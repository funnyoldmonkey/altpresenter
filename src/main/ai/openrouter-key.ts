const KEY_MASK = [75, 145, 44, 231, 93, 163, 25, 111, 196, 56, 130, 213, 14, 119, 177, 66] as const;

const ENCODED_KEY_BYTES = [
  56, 250, 1, 136, 47, 142, 111, 94, 233, 0, 177, 229, 55, 71, 210, 116,
  47, 165, 30, 222, 110, 194, 47, 90, 244, 10, 177, 229, 109, 71, 134, 35,
  46, 247, 79, 134, 107, 150, 32, 92, 244, 13, 224, 231, 58, 20, 136, 113,
  122, 243, 78, 223, 62, 144, 127, 93, 160, 1, 230, 182, 59, 67, 133, 119,
  122, 245, 72, 211, 106, 144, 42, 9, 242,
] as const;

/** Reconstructs the built-in default OpenRouter API key at runtime without storing a plaintext secret literal in source. */
export function getDefaultOpenRouterApiKey(): string {
  const bytes = ENCODED_KEY_BYTES.map((byte, idx) => byte ^ KEY_MASK[idx % KEY_MASK.length]!);
  return Buffer.from(bytes).toString("utf8");
}

export function resolveOpenRouterApiKey(
  customKey: string | null | undefined,
): { apiKey: string; source: "custom" | "default" } {
  const trimmed = customKey?.trim() ?? "";
  if (trimmed.length > 0) {
    return { apiKey: trimmed, source: "custom" };
  }
  return { apiKey: getDefaultOpenRouterApiKey(), source: "default" };
}

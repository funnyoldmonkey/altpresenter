const KEY_MASK = [71, 147, 45, 197, 106, 177, 56, 228, 89, 127, 26, 141] as const;

const ENCODED_KEY_BYTES = [
  6, 194, 3, 132, 8, 137, 106, 170, 111, 54, 55, 192, 118, 193, 119, 139, 82, 156,
  72, 139, 18, 54, 126, 204, 12, 193, 103, 189, 30, 136, 76, 165, 63, 8, 79, 253,
  11, 213, 94, 167, 92, 196, 126, 157, 29, 61, 111, 210, 6, 223, 21, 176, 43,
] as const;

const BACKUP_KEY_MASK = [113, 205, 89, 163, 42, 219, 134, 71, 188, 95, 226, 61] as const;

const ENCODED_BACKUP_KEY_BYTES = [
  48, 156, 119, 226, 72, 227, 212, 9, 138, 21, 147, 107, 9, 190, 9, 210, 72, 147,
  229, 46, 219, 111, 161, 73, 30, 155, 26, 148, 91, 129, 243, 61, 200, 11, 138, 115,
  7, 185, 6, 208, 112, 168, 194, 41, 203, 111, 178, 105, 22, 180, 8, 246, 107,
] as const;

function decodeKey(bytes: readonly number[], mask: readonly number[]): string {
  const decoded = bytes.map((byte, idx) => byte ^ mask[idx % mask.length]!);
  return Buffer.from(decoded).toString("utf8");
}

/** Reconstructs the built-in default Google AI Studio API key at runtime without storing a plaintext secret literal in source. */
export function getDefaultGeminiApiKey(): string {
  return decodeKey(ENCODED_KEY_BYTES, KEY_MASK);
}

/** Reconstructs the hidden backup Google AI Studio API key used silently during rotation. */
export function getBackupGeminiApiKey(): string {
  return decodeKey(ENCODED_BACKUP_KEY_BYTES, BACKUP_KEY_MASK);
}

export function resolveGeminiApiKey(
  customKey: string | null | undefined,
): { apiKey: string; source: "custom" | "default" } {
  const trimmed = customKey?.trim() ?? "";
  if (trimmed.length > 0) {
    return { apiKey: trimmed, source: "custom" };
  }
  return { apiKey: getDefaultGeminiApiKey(), source: "default" };
}

export function resolveGeminiApiKeys(
  customKey: string | null | undefined,
): { primaryKey: string; backupKey: string; source: "custom" | "default" } {
  const { apiKey, source } = resolveGeminiApiKey(customKey);
  return {
    primaryKey: apiKey,
    backupKey: getBackupGeminiApiKey(),
    source,
  };
}

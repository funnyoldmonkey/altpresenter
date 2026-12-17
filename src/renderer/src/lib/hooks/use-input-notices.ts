import { useMemo } from "react";
import { useT } from "@renderer/lib/i18n/i18n-provider";

/** What the PREVIEW and LIVE monitors say over a camera they cannot show (owner, 2026-12-17). */
export function useInputNotices(): Record<"busy" | "missing", { label: string; detail: string }> {
  const t = useT();
  return useMemo(
    () => ({
      busy: { label: t("inputs.busyNotice"), detail: t("inputs.busyNoticeHint") },
      missing: { label: t("inputs.missingNotice"), detail: t("inputs.missingNoticeHint") },
    }),
    [t],
  );
}

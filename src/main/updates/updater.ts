import type { UpdateStatus } from "@shared/types/updates";

const status: UpdateStatus = { kind: "unsupported" };

export function getUpdateStatus(): UpdateStatus {
  return status;
}

export function initUpdates(): void {
  // Auto-update checks are disabled for AltPresenter.
}

export function checkForUpdates(_manual: boolean): void {
  // Auto-update checks are disabled for AltPresenter.
}

export function downloadUpdate(): void {
  // Auto-update downloads are disabled for AltPresenter.
}

export function installUpdate(_when: "now" | "onQuit"): void {
  // Auto-update installs are disabled for AltPresenter.
}

export function openReleaseNotes(): Promise<void> {
  return Promise.resolve();
}

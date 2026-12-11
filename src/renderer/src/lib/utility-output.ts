import type { ProjectionOutputKind } from "@shared/types/projection";
import type { TimerClock } from "@shared/types/timer";
import type { UtilityScene } from "@shared/types/utility";

/**
 * A utility scene as the projection window wants it.
 *
 * Shared by `selectOutput` (what actually goes on the projector) and
 * `usePreviewOutput` (the PREVIEW monitor), which is the point: two
 * independent translations of the same scene would be two chances for the
 * monitor to show something the projector does not — the one thing the
 * confidence monitors may never do.
 *
 * A time scene has no background of its own (owner, 2026-12-11): it draws over
 * the shared BG layer, which travels as `stageBackgroundImage`/`songVideo` like
 * a song's or a verse's, so `backgroundUrl` is always `null` now.
 */
export function timerOutputFor(
  scene: UtilityScene,
  clock: TimerClock,
): Extract<ProjectionOutputKind, { kind: "timer" }> {
  return {
    kind: "timer",
    clock,
    format: scene.config.format,
    style: scene.style,
    backgroundUrl: null,
    title: scene.title,
    message: scene.message,
    endMessage: scene.config.endMessage,
  };
}

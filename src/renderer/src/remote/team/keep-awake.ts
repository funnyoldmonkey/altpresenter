import keepAwakeMp4 from "../keep-awake.mp4?url";
import keepAwakeWebm from "../keep-awake.webm?url";

/**
 * Keeps a team phone's screen on while a song is open (owner, 2026-12-18): a musician's hands are on the instrument.
 * The Screen Wake Lock is only offered to secure pages, and the phone's page is plain http on the church's network, so
 * where it is missing a two-second black video with no sound loops out of sight — what keeps iPhones and Android
 * phones awake while a video plays. Started from a tap (a phone plays nothing before one), stopped when the song
 * closes.
 */
let video: HTMLVideoElement | null = null;
let lock: { release: () => Promise<void> } | null = null;
let users = 0;

export function holdScreenOn(): () => void {
  users += 1;
  if (users === 1) void start();
  return () => {
    users = Math.max(0, users - 1);
    if (users === 0) stop();
  };
}

async function start(): Promise<void> {
  const wakeLock = (navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> } })
    .wakeLock;
  if (wakeLock && window.isSecureContext) {
    try {
      lock = await wakeLock.request("screen");
      return;
    } catch {
      // Refused (battery saver): the video, then.
    }
  }
  if (!video) {
    video = document.createElement("video");
    video.setAttribute("playsinline", "");
    video.setAttribute("aria-hidden", "true");
    video.muted = true;
    video.loop = true;
    video.style.cssText = "position:fixed;width:1px;height:1px;opacity:0.01;pointer-events:none;bottom:0;left:0";
    const mp4 = document.createElement("source");
    mp4.src = keepAwakeMp4;
    mp4.type = "video/mp4";
    const webm = document.createElement("source");
    webm.src = keepAwakeWebm;
    webm.type = "video/webm";
    video.append(webm, mp4);
    document.body.append(video);
  }
  await video.play().catch(() => undefined);
}

function stop(): void {
  void lock?.release().catch(() => undefined);
  lock = null;
  video?.pause();
}

/** Back on the page after the phone locked: a wake lock is dropped then, and asked for again. */
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && users > 0) void start();
});

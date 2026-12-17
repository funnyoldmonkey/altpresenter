## `captureStream()` on an element playing a live stream returns that stream's OWN tracks, so the level meter that stopped the copy's picture switched the camera off

**Area:** projection / audio / inputs
**Trigger:** a camera or capture-card input that shows for a split second on the projector and then goes black, or
plays no sound; touching `src/renderer/src/lib/level-tap.ts` or any code that calls `captureStream()` and then
`stop()`s tracks; a `MediaStreamTrack` `ended` event nobody caused.

- **What happened (2026-12-17, owner's Windows laptop, and reproduced with Electron's fake capture device):** the
  projector's camera track fired `ended` about 41 ms after it went live — one tick of the strips' level meter
  (`TICK_MS = 40`). The meter measures every sounding `<video>`/`<audio>` from `element.captureStream()` and stops the
  copy's video tracks («a captured picture would copy every frame»), then stops its audio tracks when the element goes
  quiet. For a file (`src`) those are copies. For an element playing a `MediaStream` (`srcObject`), Chromium hands back
  the stream's **own** tracks: stopping them stopped the camera (black after a blink) and its microphone (silence).
- **First misread:** it looked like «a stream opened while the window starts up ends at once», and a retry on `ended`
  hid it in the test (the reopened stream survived when nothing re-tapped it). The tell was the 41 ms — the meter's tick.
- **Fix:** for a `srcObject` element the meter measures `srcObject.getAudioTracks().map((t) => t.clone())` and never
  calls `captureStream()`; clones stop alone. Its «cannot measure» memory is keyed by the stream's id, since
  `currentSrc` is empty for every live stream.
- **And the camera's sound is its own stream on its own `<audio>` element** (`input-streams.ts`: `kind: "audio"`), never
  tracks of the picture's stream: a microphone that will not open (or never answers — `getUserMedia` is given up on
  after 10 s) costs the sound, never the picture. The `<video>` is always muted, so the meter never touches it.
- Kept from the first round, still right for real capture cards: an `ended` track whose device is still there is
  opened again with a growing pause; a device another program holds (`NotReadableError`) is retried every 3 s.

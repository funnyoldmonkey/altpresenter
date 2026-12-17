## `setSinkId` on an element playing a live stream with no sound rejects (`AbortError`), and that one refusal sent the whole LIVE bus to the default

**Area:** audio / projection / inputs
**Trigger:** the toast «Live output: … can't be used. Playing through the system default.» right when a camera goes
live; touching `src/renderer/src/lib/hooks/use-audio-sink.ts`; any new `<video>`/`<audio>` with `srcObject`.

- **Measured (2026-12-17, Electron's fake devices, LIVE set to «Fake Audio Output 1"):** `useAudioSink` applies the
  bus's output to every media element at `loadstart`. The camera's picture `<video>` (a `MediaStream` with a video track
  only, always muted) answered `AbortError: The operation could not be performed and was aborted`, and the hook reports
  any refusal as `audioRoute:sinkFailed`, which moves the whole bus — every video, audio track and the engine — to the
  system default. The owner saw it as «errors with the speakers».
- **Fix:** an element playing a live stream is handled apart: one with no audio tracks is skipped (nothing to route);
  one with sound gets its output once it has metadata, retried a few times, and a final refusal is only logged — a
  camera's sound must never move the room's output.
- Same afternoon, same symptom family: the full-screen camera `<video>` had no `z-index`, and the scene layers have
  `LAYER_Z` 0–2 with an opaque stage for anything that is not text over the BG — so the empty `input` layer drew black
  over a camera that was decoding fine (the E2E checked `videoWidth`, which says nothing about being seen). The camera
  layer sits at 3 now; the E2E asserts it is what `elementFromPoint` finds at the projector's middle.

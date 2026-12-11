## A `settings:set` sent from a test (or main) never reaches the control window's settings store
**Area:** renderer
**Trigger:** an E2E that calls `app.invoke("settings:set", …)` and then expects the UI (or an effect keyed off `useSettingsStore`) to follow; a feature in the control window that must react to a setting main can change
**Last updated:** 2026-12-11 (v1.0.11, phone remote)

- `app.invoke("settings:set")` writes main's `SettingsRepo` and nothing else: the control window's `settings.store` keeps the
  value it loaded at startup (there is no `settings-changed` push). Settings ▸ Remote showed the switch OFF and port 9999
  right after a test had turned the remote on at 19999; a field disabled by a setting set this way stays disabled
  (the Motion BG Finder's search box with a key set by invoke).
- So an effect must not gate on a setting main can change behind its back. The phone remote's bridge first published
  its state only while `settings["remote.enabled"]` was true — a test that enabled it by invoke saw the phone stuck on
  «Nothing live». It now gates on what main itself reports (`remote-status`: phones connected), which is also cheaper:
  nothing is built while no phone listens.
- In a test, drive such settings through the UI when the renderer must follow (the remote's switch, Image Finder's
  key field); `settings:set` by invoke is fine only for what main alone reads (`backgrounds.folder`, `remote.port`).
- Related, for the same feature: a page added to an iPhone's Home Screen gets storage of its own, apart from Safari's —
  a pairing key kept only in `localStorage` is gone there. The remote keeps `#k=` in its address on purpose.

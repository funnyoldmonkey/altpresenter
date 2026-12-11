## Only `altpresenter.spec.ts` is a live E2E baseline, and a Windows checkout reads as CRLF churn from Linux git
**Area:** build
**Trigger:** running the test suites for an AltPresenter release, seeing dozens of E2E/Vitest failures, or a `git diff` from Linux showing whole files rewritten
**Last updated:** 2026-12-11 (v1.0.9)

- **The inherited Himnova suites are broken on purpose-unrelated grounds.** AltPresenter forces `ui.locale` to `en` at
  every launch (`src/main/index.ts`), but almost every inherited E2E spec locates Spanish strings (`EN VIVO`,
  «Ajustes», «Acerca de») and times out at 20 s. Measured on v1.0.8 and v1.0.9 alike: `settings.spec.ts` and
  `startup.spec.ts` fail whole. The AltPresenter E2E baseline is `tests/e2e/altpresenter.spec.ts` (17 tests as of v1.0.11, ~70 s);
  write new feature tests there, in English (`test.use({ appLocale: "en" })`).
- **Vitest has a known red baseline too**, identical on v1.0.8: 9 in `main` (Spanish texts expected in
  `bible-passage`, `crash-dialog`, `songs`; `deck-source` PDF errors) and 30 in `renderer` (audio-route,
  audio-strips, editor-drafts, radius-scale on older files…). Compare a run against `git archive HEAD` before blaming
  a change; only a failure missing from HEAD's list is new.
- **CRLF is not churn.** The owner's checkout is Windows with `core.autocrlf`: every file on disk is CRLF while git
  stores LF. A Linux `git diff` (Cowork's device shell) then shows any re-statted file as rewritten. Use
  `git diff --ignore-cr-at-eol --stat` to see the real change; files written with LF commit identically.
- **Running the real E2E from Linux needs a separate copy.** The project's `node_modules` holds Windows binaries
  (Electron, rollup). Copy the tree (no `node_modules`), `npm ci --ignore-scripts`, `npx install-electron`,
  `npx tsx scripts/fetch-binaries.ts`, then run under `xvfb-run`; missing GTK libraries can be unpacked from
  `apt-get download` debs into a folder on `LD_LIBRARY_PATH`, no root needed.

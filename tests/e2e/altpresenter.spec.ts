import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import type { UpdateStatus } from "../../src/shared/types/updates";
import { expect, test } from "./support/app";

test.use({ appLocale: "en" });

test("Req 1 & 2: AltPresenter branding and enriched About section", async ({ app }) => {
  const { control } = app;
  await expect(control).toHaveTitle("AltPresenter");

  await control.getByRole("button", { name: "Settings" }).click();
  const dialog = control.getByRole("dialog", { name: "Settings" });
  await dialog.getByRole("tab", { name: "About" }).click();

  await expect(dialog.getByRole("img", { name: "AltPresenter" })).toBeVisible();
  await expect(dialog.getByText("v1.0.1")).toBeVisible();
  await expect(dialog.getByText("Built for the sole use of Revival Christian Ministry.")).toBeVisible();
  await expect(dialog.getByText("Built by Jall Fiel.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Check for updates" })).toBeVisible();
  await expect(dialog.getByText("What AltPresenter does")).toBeVisible();
  await expect(dialog.getByText("GPL-3.0-or-later")).toBeVisible();
  await expect(dialog.getByText(/Himnova/i)).toHaveCount(0);
});

test.describe("Update checker", () => {
  test.use({ appLocale: "en", launchCheck: true });

  const FAKE_BIN = Buffer.from("altpresenter fake installer bytes");
  const FAKE_SHA512 = createHash("sha512").update(FAKE_BIN).digest("base64");
  const LATEST_YML = [
    "version: 9.9.9",
    "files:",
    "  - url: AltPresenter-win-x64.exe",
    `    sha512: ${FAKE_SHA512}`,
    `    size: ${FAKE_BIN.length}`,
    "path: AltPresenter-win-x64.exe",
    `sha512: ${FAKE_SHA512}`,
    "releaseDate: '2026-12-10T00:00:00.000Z'",
  ].join("\n");

  let hits = 0;
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
    if (pathname.endsWith(".yml")) {
      hits += 1;
      res.writeHead(200, { "content-type": "text/yaml" });
      res.end(LATEST_YML);
      return;
    }
    res.writeHead(404);
    res.end();
  });

  test.beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    process.env["WORSHIP_UPDATE_FEED_URL"] = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  });

  test.afterAll(async () => {
    delete process.env["WORSHIP_UPDATE_FEED_URL"];
    await new Promise((resolve) => server.close(resolve));
  });

  test("checks the configured update feed manually and announces available updates in About", async ({ app }) => {
    const { control } = app;
    await control.getByRole("button", { name: "Settings" }).click();
    const dialog = control.getByRole("dialog", { name: "Settings" });
    await dialog.getByRole("tab", { name: "About" }).click();

    await expect(dialog.getByRole("switch", { name: "Check when the app opens" })).toBeChecked();
    await dialog.getByRole("button", { name: "Check for updates" }).click();

    await expect.poll(async () => (await app.invoke<UpdateStatus>("updates:getStatus")).kind).toBe("available");
    expect(hits).toBeGreaterThan(0);
    await expect(dialog.getByText("AltPresenter 9.9.9 is available.")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Download" })).toBeVisible();
  });
});

test("Req 4: Bible page downloads a valid sample JSON Bible that imports cleanly", async ({ app }) => {
  const { control } = app;
  await control.getByRole("button", { name: "Settings" }).click();
  const settings = control.getByRole("dialog", { name: "Settings" });
  await settings.getByRole("tab", { name: "Bible" }).click();

  const samplePath = path.join(app.profile, "sample-bible.json");
  await app.answerSaveDialog(samplePath);
  await settings.getByRole("button", { name: "Download sample JSON" }).click();
  await expect(control.getByRole("status").filter({ hasText: "Sample JSON Bible saved" })).toBeVisible();
  expect(fs.existsSync(samplePath)).toBe(true);

  await app.answerOpenDialog(samplePath);
  await settings.getByRole("button", { name: "Import", exact: true }).click();
  await expect(control.getByRole("status").filter({ hasText: "Imported sample-bible (10 verses)" })).toBeVisible();

  const row = settings.getByRole("list", { name: "Installed versions" }).getByRole("group", { name: "sample-bible" });
  await row.getByRole("button", { name: "Set as default" }).click();
  await settings.getByRole("button", { name: "Back" }).click();
  await expect(settings).toBeHidden();

  await control.getByRole("tab", { name: "Bible" }).click();
  const biblePanel = control.getByRole("tabpanel", { name: "Bible" });
  await biblePanel.getByRole("combobox", { name: "Book" }).click();
  await control.getByRole("option", { name: "Genesis", exact: true }).click();
  await biblePanel.getByRole("combobox", { name: "Chapter" }).click();
  await control.getByRole("option", { name: "1", exact: true }).click();
  await expect(biblePanel.getByText("In the beginning God created the heaven and the earth.")).toBeVisible();
});

test.describe("Req 5: Stop Live button and no auto-project on startup", () => {
  test.use({ appLocale: "en", chromiumArgs: ["--auto-projector"] });

  test("starts without projecting, opens on LOGO, and stops live cleanly", async ({ app }) => {
    const { control } = app;
    expect(await app.invoke<boolean>("projection:autoOpen")).toBe(false);
    expect(app.hasProjector()).toBe(false);

    const stopBtn = control.getByRole("button", { name: "STOP", exact: true });
    const logoBtn = control.getByRole("button", { name: "LOGO", exact: true });
    const blackBtn = control.getByRole("button", { name: "BLACK", exact: true });
    const liveBtn = control.getByRole("button", { name: "LIVE", exact: true });

    await expect(stopBtn).toBeDisabled();

    await logoBtn.click();
    await app.projector();
    expect(app.hasProjector()).toBe(true);
    await expect(stopBtn).toBeEnabled();
    await expect(logoBtn).toHaveAttribute("aria-pressed", "true");

    await stopBtn.click();
    await expect.poll(() => app.hasProjector()).toBe(false);
    await expect(stopBtn).toBeDisabled();
    await expect(logoBtn).not.toHaveAttribute("aria-pressed", "true");
    await expect(blackBtn).not.toHaveAttribute("aria-pressed", "true");
    await expect(liveBtn).not.toHaveAttribute("aria-pressed", "true");

    await logoBtn.click();
    await app.projector();
    expect(app.hasProjector()).toBe(true);
    await expect(stopBtn).toBeEnabled();
  });
});

test.describe("Startup splash screen", () => {
  test.use({ appLocale: "en", chromiumArgs: ["--splash"] });

  test("shows logo and attribution for ~6 seconds on launch, then fades into the app", async ({ app }) => {
    const { control } = app;
    const splash = control.getByTestId("startup-splash");
    await expect(splash).toBeVisible();
    await expect(splash.getByRole("img", { name: "AltPresenter" })).toBeVisible();
    await expect(splash.getByText("Built for the sole use of Revival Christian Ministry.")).toBeVisible();
    await expect(splash.getByText("Built by Jall Fiel.")).toBeVisible();

    const startedAt = Date.now();
    await expect(splash).toBeHidden({ timeout: 10_000 });
    const elapsedMs = Date.now() - startedAt;
    expect(elapsedMs).toBeGreaterThanOrEqual(3_500);
    expect(elapsedMs).toBeLessThanOrEqual(8_500);
  });
});

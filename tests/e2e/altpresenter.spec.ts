import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import type { UpdateStatus } from "../../src/shared/types/updates";
import { expect, test } from "./support/app";

test.use({ appLocale: "en" });

test("Req 1 & 2: AltPresenter branding and simplified About page", async ({ app }) => {
  const { control } = app;
  await expect(control).toHaveTitle("AltPresenter");

  await control.getByRole("button", { name: "Settings" }).click();
  const dialog = control.getByRole("dialog", { name: "Settings" });
  await dialog.getByRole("tab", { name: "About" }).click();

  await expect(dialog.getByRole("img", { name: "AltPresenter" })).toBeVisible();
  await expect(dialog.getByText("Built for the sole use of Revival Christian Ministry.")).toBeVisible();
  await expect(dialog.getByText("Built by Jall Fiel.")).toBeVisible();

  await expect(dialog.getByRole("button", { name: "Check for updates" })).toHaveCount(0);
  await expect(dialog.getByText("Source code")).toHaveCount(0);
  await expect(dialog.getByText("Online guide")).toHaveCount(0);
  await expect(dialog.getByText("License")).toHaveCount(0);
  await expect(dialog.getByText("Trademarks")).toHaveCount(0);
  await expect(dialog.getByText(/Himnova/i)).toHaveCount(0);
});

test.describe("Req 3: no auto-update check on launch", () => {
  test.use({ appLocale: "en", launchCheck: true });

  let hits = 0;
  const server = http.createServer((_req, res) => {
    hits += 1;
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

  test("update status remains unsupported and makes zero network requests", async ({ app }) => {
    expect(await app.invoke<UpdateStatus>("updates:getStatus")).toEqual({ kind: "unsupported" });
    await app.invoke("updates:check");
    expect(await app.invoke<UpdateStatus>("updates:getStatus")).toEqual({ kind: "unsupported" });
    expect(hits).toBe(0);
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

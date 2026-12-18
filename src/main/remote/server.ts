import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { app, net } from "electron";
import { ASSET_KINDS, type AssetKind } from "@shared/constants";
import {
  REMOTE_DEFAULT_PORT,
  type RemoteRequest,
  type RemoteState,
  type RemoteStatus,
} from "@shared/types/remote";
import { broadcast } from "../services/broadcast";
import { getMediaRepo, getSettingsRepo, getTeamRepo, isDatabaseOpen } from "../services/repos";
import { projectionState } from "../services/projection-state";
import { ensureThumbnail } from "../media/thumbnail-service";
import { sanitizeUploadedFileName, uniqueCopyPath } from "@shared/media-copy-utils";
import {
  registerCopiedMediaFile,
  resolveTargetMediaFolder,
} from "../services/media-copy";
import { askControlWindow } from "./bridge";
import { answerOnce } from "./answer-once";
import { answerTeamRequest, isTeamRequest } from "./team-api";

/**
 * The phone remote's server (owner, 2026-12-11): plain HTTP on this computer's networks, off until Settings ▸ Remote
 * turns it on. It serves the phone page (`remote.html`, built with the rest of the renderer) and four kinds of
 * request, every one but the page itself refused without the secret key the QR code carries:
 *
 * - `POST /api/rpc`: a `RemoteRequest`, answered by the control window (`bridge.ts`);
 * - `GET /api/events`: Server-Sent Events — the live state as the control window publishes it, and «a new picture»;
 * - `GET /api/frame.jpg`: what the projector shows, captured about once a second while a phone is connected;
 * - `GET /api/thumb/<id>` and `GET /api/slide?u=`: a library file's thumbnail and a deck's slide picture.
 *
 * No dependency: Node's `http` and SSE are all a page in a phone's browser needs.
 */

const STATIC_DIR = path.join(__dirname, "../renderer");
const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
};
const FRAME_INTERVAL_MS = 1000;
const FRAME_WIDTH = 640;
/** A named event, not an SSE comment: the phone's page has to SEE it to know its line is alive (owner, 2026-12-18:
 *  idle for a while, a phone's taps went nowhere until it noticed). Often enough to keep its Wi-Fi from dozing. */
const KEEPALIVE_MS = 10_000;

const MAX_BODY_BYTES = 64 * 1024;
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024;
/** Every request a phone may make (`RemoteRequest`); anything else is refused here, before the control window. */
const ALLOWED_OPS = new Set<RemoteRequest["op"]>([
  "state", "schedule", "songs", "bible.versions", "bible.books", "bible.chapter", "media.list", "media.folders",
  "media.delete", "deck.slides", "timers", "plates", "send", "step", "overlay", "uncover", "stop", "song.slide",
  "song.lyrics", "bible.verse", "bible.text", "deck.slide", "video.toggle", "video.seek", "video.volume",
  "audio.toggle", "audio.stop", "audio.volume", "timer.toggle", "timer.reset", "plate.hide",
]);

type Client = { res: http.ServerResponse; key: string };

let server: http.Server | null = null;
let listeningPort: number | null = null;
let lastError: string | null = null;
const clients = new Set<Client>();
/** The Worship Team's phones with their page open (`/api/team/events`): counted in Settings ▸ Remote, pinged like the
 *  remote's so a phone sees its line is alive (owner, 2026-12-18). */
const teamClients = new Set<http.ServerResponse>();
let frame: Buffer | null = null;
let frameVersion = 0;
let frameTimer: NodeJS.Timeout | null = null;
let keepAliveTimer: NodeJS.Timeout | null = null;

function settings() {
  return getSettingsRepo();
}

function currentKey(): string | null {
  return isDatabaseOpen() ? settings().get("remote.key") : null;
}

/** Makes a new secret, which disconnects every phone that had the old one («Disconnect all phones»). */
export function newRemoteKey(): string {
  const key = crypto.randomBytes(24).toString("hex");
  settings().setMany({ "remote.key": key });
  for (const client of [...clients]) {
    sendEvent(client, "revoked", {});
    client.res.end();
    clients.delete(client);
  }
  pushStatus();
  return key;
}

function currentTeamKey(): string | null {
  return isDatabaseOpen() ? settings().get("remote.teamKey") : null;
}

/** A new Worship Team key: every team phone has to scan the Team QR code again (its own «Disconnect»). */
export function newTeamKey(): string {
  const key = crypto.randomBytes(24).toString("hex");
  settings().setMany({ "remote.teamKey": key });
  for (const res of [...teamClients]) {
    res.write("event: revoked\ndata: {}\n\n");
    res.end();
    teamClients.delete(res);
  }
  pushStatus();
  return key;
}

function keyMatches(given: string | null | undefined, key = currentKey()): boolean {
  if (!key || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(key);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** This computer's addresses on its networks, private ones (the church's Wi-Fi or cable) first. */
function lanAddresses(): string[] {
  const all: string[] = [];
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal) all.push(entry.address);
    }
  }
  const isPrivate = (ip: string) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
  return [...all.filter(isPrivate), ...all.filter((ip) => !isPrivate(ip))];
}

export function remoteStatus(): RemoteStatus {
  const enabled = isDatabaseOpen() && settings().get("remote.enabled");
  const port = isDatabaseOpen() ? settings().get("remote.port") : REMOTE_DEFAULT_PORT;
  const key = currentKey();
  const teamKey = currentTeamKey();
  return {
    enabled,
    running: server !== null && listeningPort !== null,
    port,
    error: enabled ? lastError : null,
    urls: key && listeningPort !== null ? lanAddresses().map((ip) => `http://${ip}:${listeningPort}/remote.html#k=${key}`) : [],
    clients: clients.size,
    teamUrls:
      teamKey && listeningPort !== null ? lanAddresses().map((ip) => `http://${ip}:${listeningPort}/remote.html#t=${teamKey}`) : [],
    teamClients: teamClients.size,
  };
}

function pushStatus(): void {
  broadcast("remote-status", remoteStatus());
}

/** Starts, restarts or stops the server to match Settings. Called at startup and whenever a `remote.*` setting changes. */
export function syncRemoteServer(): void {
  if (!isDatabaseOpen()) return;
  const enabled = settings().get("remote.enabled");
  const port = settings().get("remote.port");
  if (enabled && !currentKey()) newRemoteKey();
  if (enabled && !currentTeamKey()) newTeamKey();
  if (!enabled) {
    stopServer();
    lastError = null;
    pushStatus();
    return;
  }
  if (server && listeningPort === port) {
    pushStatus();
    return;
  }
  stopServer();
  startServer(port);
}

function startServer(port: number): void {
  lastError = null;
  const created = http.createServer((req, res) => {
    void handle(req, res).catch((error: unknown) => {
      console.warn("[remote] request failed:", error);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });
  created.on("error", (error: NodeJS.ErrnoException) => {
    lastError =
      error.code === "EADDRINUSE"
        ? `Port ${port} is already used by another app on this computer. Choose another port.`
        : error.code === "EACCES"
          ? `This computer does not allow port ${port}. Choose another port.`
          : `The remote could not start (${error.code ?? error.message}).`;
    console.warn("[remote] server error:", error.code ?? error.message);
    if (server === created) {
      server = null;
      listeningPort = null;
    }
    pushStatus();
  });
  created.listen(port, "0.0.0.0", () => {
    listeningPort = port;
    console.info(`[remote] listening on port ${port}`);
    pushStatus();
  });
  server = created;
  keepAliveTimer = setInterval(() => {
    for (const client of clients) sendEvent(client, "ping", {});
    for (const res of teamClients) res.write("event: ping\ndata: {}\n\n");
  }, KEEPALIVE_MS);
}

function stopServer(): void {
  for (const client of [...clients]) client.res.end();
  clients.clear();
  for (const res of [...teamClients]) res.end();
  teamClients.clear();
  stopFrames();
  if (keepAliveTimer) clearInterval(keepAliveTimer);
  keepAliveTimer = null;
  server?.close();
  server = null;
  listeningPort = null;
}

/** For `before-quit`: synchronous, nothing awaited. */
export function closeRemoteServer(): void {
  stopServer();
}

/* ---------------------------------------------------------------------------
 * The live state and the projector's picture
 * ------------------------------------------------------------------------ */

/** The control window's latest state, sent on to every phone. */
export function publishRemoteState(state: RemoteState): void {
  for (const client of clients) sendEvent(client, "state", state);
}

function sendEvent(client: Client, event: string, data: unknown): void {
  client.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function startFrames(): void {
  if (frameTimer) return;
  frameTimer = setInterval(() => void captureFrame(), FRAME_INTERVAL_MS);
  void captureFrame();
}

function stopFrames(): void {
  if (frameTimer) clearInterval(frameTimer);
  frameTimer = null;
  frame = null;
}

async function captureFrame(): Promise<void> {
  const win = projectionState.getWindow();
  let next: Buffer | null = null;
  if (win && !win.isDestroyed() && win.isVisible()) {
    try {
      const image = await win.webContents.capturePage();
      if (!image.isEmpty()) next = image.resize({ width: FRAME_WIDTH, quality: "good" }).toJPEG(70);
    } catch {
      next = null;
    }
  }
  const changed = next === null ? frame !== null : frame === null || !next.equals(frame);
  if (!changed) return;
  frame = next;
  frameVersion += 1;
  for (const client of clients) sendEvent(client, "frame", { version: frame ? frameVersion : null });
}

/* ---------------------------------------------------------------------------
 * Requests
 * ------------------------------------------------------------------------ */

async function handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const url = new URL(req.url ?? "/", "http://remote");
  const route = url.pathname;
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");

  if (req.method === "GET" && (route === "/" || route === "/index.html")) {
    res.writeHead(302, { Location: "/remote.html" });
    res.end();
    return;
  }
  if (!route.startsWith("/api/")) {
    serveStatic(route, res);
    return;
  }

  // A Worship Team phone's open page: counted while it lasts. Its key in the address, as EventSource sends no header.
  if (route === "/api/team/events") {
    if (req.method !== "GET" || !keyMatches(url.searchParams.get("t"), currentTeamKey())) {
      res.writeHead(401);
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" });
    res.write("event: hello\ndata: {}\n\n");
    teamClients.add(res);
    pushStatus();
    req.on("close", () => {
      teamClients.delete(res);
      pushStatus();
    });
    return;
  }

  // The Worship Team's phones: their own key, and only their own requests (owner, 2026-12-18).
  if (route === "/api/team") {
    if (req.method !== "POST" || !keyMatches(req.headers["x-team-key"] as string | undefined, currentTeamKey())) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "This phone is not paired. Scan the Worship Team QR code in Settings ▸ Remote again." }));
      return;
    }
    const body = await readBody(req);
    let request: unknown;
    try {
      request = JSON.parse(body);
    } catch {
      request = null;
    }
    if (!isTeamRequest(request)) {
      res.writeHead(400);
      res.end();
      return;
    }
    const response = await answerOnce(req.headers["x-request-id"], () => Promise.resolve(answerTeamRequest(getTeamRepo(), request)));
    res.setHeader("Connection", "close");
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify(response));
    return;
  }

  const given = (req.headers["x-remote-key"] as string | undefined) ?? url.searchParams.get("k");
  if (!keyMatches(given)) {
    res.writeHead(401, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: false, error: "This phone is not paired. Scan the QR code in Settings ▸ Remote again." }));
    return;
  }

  if (req.method === "POST" && route === "/api/rpc") {
    const body = await readBody(req);
    let request: RemoteRequest;
    try {
      request = JSON.parse(body) as RemoteRequest;
    } catch {
      res.writeHead(400);
      res.end();
      return;
    }
    if (!request || typeof request !== "object" || !ALLOWED_OPS.has((request as { op?: unknown }).op as RemoteRequest["op"])) {
      res.writeHead(400);
      res.end();
      return;
    }
    const response = await answerOnce(req.headers["x-request-id"], () => askControlWindow(request));
    // A new connection for every request: a phone that idled reused one the PC (or its own Wi-Fi) had already let go,
    // and that tap was lost (owner, 2026-12-18). On the church's network a connection costs nothing.
    res.setHeader("Connection", "close");
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify(response));
    return;
  }

  if (req.method === "GET" && route === "/api/events") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
    });
    const client: Client = { res, key: given ?? "" };
    clients.add(client);
    sendEvent(client, "hello", { version: app.getVersion() });
    // Always fresh: nothing is published while no phone is connected, so a kept copy could be any age.
    void askControlWindow({ op: "state" }).then((answer) => {
      if (answer.ok && clients.has(client)) sendEvent(client, "state", answer.data);
    });
    sendEvent(client, "frame", { version: frame ? frameVersion : null });
    startFrames();
    pushStatus();
    req.on("close", () => {
      clients.delete(client);
      if (clients.size === 0) stopFrames();
      pushStatus();
    });
    return;
  }

  if (req.method === "GET" && route === "/api/frame.jpg") {
    if (!frame) {
      res.writeHead(204, { "Cache-Control": "no-store" });
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "no-store", "Content-Length": frame.length });
    res.end(frame);
    return;
  }

  const thumb = /^\/api\/thumb\/(\d+)$/.exec(route);
  if (req.method === "GET" && thumb) {
    const repo = getMediaRepo();
    const asset = repo.getById(repo.survivingId(Number(thumb[1])));
    const file = asset ? await ensureThumbnail(asset) : null;
    if (!file) {
      res.writeHead(404, { "Cache-Control": "no-store" });
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600" });
    fs.createReadStream(file).pipe(res);
    return;
  }

  if (req.method === "GET" && route === "/api/slide") {
    // A deck's own slide image, JSON model, embedded font, or part picture, by the `worship://`
    // URL the control window gave the phone — never an arbitrary filesystem path.
    const target = url.searchParams.get("u") ?? "";
    if (!/^worship:\/\/(deck|raster)\//.test(target)) {
      res.writeHead(404);
      res.end();
      return;
    }
    const upstream = await net.fetch(target).catch(() => null);
    if (!upstream || !upstream.ok) {
      res.writeHead(404);
      res.end();
      return;
    }
    const type = upstream.headers.get("content-type") ?? "image/jpeg";
    const allowedType =
      type.startsWith("image/") ||
      type.startsWith("application/json") ||
      type.startsWith("font/") ||
      type.startsWith("application/font") ||
      type === "application/octet-stream";
    if (!allowedType) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Type": type, "Cache-Control": "private, max-age=600" });
    res.end(Buffer.from(await upstream.arrayBuffer()));
    return;
  }

  const downloadMatch = /^\/api\/media\/download\/(\d+)$/.exec(route);
  if (req.method === "GET" && downloadMatch) {
    const repo = getMediaRepo();
    const asset = repo.getById(repo.survivingId(Number(downloadMatch[1])));
    const stat = asset
      ? await fs.promises.stat(asset.path).catch(() => null)
      : null;
    if (!asset || !stat?.isFile()) {
      res.writeHead(404, { "Cache-Control": "no-store" });
      res.end();
      return;
    }
    const fileName = path.basename(asset.path);
    const asciiName = fileName.replace(/[^\x20-\x7e]+/g, "_").replace(/["\\]/g, "_");
    res.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      "Content-Length": stat.size,
      "Cache-Control": "no-store",
    });
    fs.createReadStream(asset.path).pipe(res);
    return;
  }

  if (req.method === "POST" && route === "/api/media/upload") {
    const kindParam = url.searchParams.get("kind") ?? "";
    if (!(ASSET_KINDS as readonly string[]).includes(kindParam)) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "Invalid media kind." }));
      return;
    }
    const kind = kindParam as AssetKind;
    const rawFolder = url.searchParams.get("folder");
    const folderPath = rawFolder && rawFolder.trim() ? rawFolder.trim() : null;
    const rawName = url.searchParams.get("name") ?? "";
    const safeName = sanitizeUploadedFileName(rawName);

    let destDir: string;
    try {
      destDir = await resolveTargetMediaFolder(kind, folderPath);
    } catch (error) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : "Target folder unavailable." }));
      return;
    }

    const outPath = uniqueCopyPath(destDir, safeName);
    try {
      await streamRequestToFile(req, outPath, MAX_UPLOAD_BYTES);
      const { supportedCount } = await registerCopiedMediaFile(kind, folderPath, [outPath]);
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(
        JSON.stringify({
          ok: true,
          data: { fileName: path.basename(outPath), supported: supportedCount > 0 },
        }),
      );
    } catch (error) {
      fs.rmSync(outPath, { force: true });
      const status = error instanceof Error && error.message.includes("too large") ? 413 : 500;
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : "Upload failed." }));
    }
    return;
  }

  res.writeHead(404);
  res.end();
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function streamRequestToFile(req: http.IncomingMessage, destPath: string, maxBytes: number): Promise<number> {
  return new Promise((resolve, reject) => {
    let total = 0;
    let settled = false;
    const ws = fs.createWriteStream(destPath);
    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      req.unpipe(ws);
      ws.destroy();
      reject(err);
    };
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        req.destroy();
        fail(new Error("File is too large."));
      }
    });
    req.on("aborted", () => fail(new Error("Upload aborted.")));
    req.on("error", (err) => fail(err));
    ws.on("error", (err) => fail(err));
    ws.on("finish", () => {
      if (settled) return;
      settled = true;
      resolve(total);
    });
    req.pipe(ws);
  });
}

/** Only the phone page and its own assets leave this folder: the other windows' pages stay the computer's. */
function serveStatic(route: string, res: http.ServerResponse): void {
  const allowed = route === "/remote.html" || route.startsWith("/assets/");
  const file = path.resolve(STATIC_DIR, `.${decodeURIComponent(route)}`);
  if (!allowed || !file.startsWith(STATIC_DIR + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404);
    res.end();
    return;
  }
  const type = CONTENT_TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream";
  res.writeHead(200, {
    "Content-Type": type,
    // Hashed asset names never change; the page itself always comes fresh, so a new version reaches the phone.
    "Cache-Control": route === "/remote.html" ? "no-store" : "public, max-age=31536000, immutable",
  });
  fs.createReadStream(file).pipe(res);
}

import http from "node:http";
import { TikTokLiveConnection, WebcastEvent, ControlEvent } from "tiktok-live-connector";

const PORT = Number(process.env.PORT || 8787);
const USERNAME = (process.env.TIKTOK_USERNAME || "offcode_rff").replace(/^@/, "");
const clients = new Set();
let connection = null;
let state = "starting";
let roomId = null;
let lastError = null;
let lastEventAt = null;

function send(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}
function broadcast(event, data) {
  for (const res of clients) {
    try { send(res, event, data); } catch { clients.delete(res); }
  }
}
function clean(value) {
  return String(value ?? "").replace(/[<>]/g, "").slice(0, 160);
}
function startConnection() {
  connection = new TikTokLiveConnection(USERNAME, { enableExtendedGiftInfo: true });
  connection.on(ControlEvent.ERROR, ({ info, exception } = {}) => {
    lastError = clean(info || exception?.message || "TikTok connection error");
    state = "error";
    broadcast("status", status());
    console.error("[TikTok]", lastError);
  });
  connection.on(WebcastEvent.CHAT, event => {
    lastEventAt = Date.now();
    broadcast("chat", {
      username: clean(event.user?.displayId || event.user?.nickname || "viewer"),
      comment: clean(event.content)
    });
  });
  connection.on(WebcastEvent.GIFT, event => {
    if (event.gift?.type === 1 && event.repeatEnd !== 1) return;
    lastEventAt = Date.now();
    broadcast("gift", {
      username: clean(event.user?.displayId || event.user?.nickname || "viewer"),
      giftName: clean(event.gift?.name || event.extendedGiftInfo?.name || "Unknown gift"),
      giftId: String(event.giftId ?? ""),
      diamondCount: Number(event.gift?.diamondCount || event.extendedGiftInfo?.diamondCount || 0),
      count: Math.max(1, Number(event.repeatCount || 1))
    });
  });
  connection.on("disconnected", () => {
    state = "disconnected";
    broadcast("status", status());
    scheduleReconnect();
  });
  connection.connect().then(result => {
    roomId = String(result?.roomId || "");
    state = "connected";
    lastError = null;
    broadcast("status", status());
    console.log(`[TikTok] Connected @${USERNAME} room ${roomId}`);
  }).catch(error => {
    state = "error";
    lastError = clean(error?.message || error);
    broadcast("status", status());
    console.error("[TikTok] Connect failed:", error);
    scheduleReconnect();
  });
}
let reconnectTimer = null;
function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    try { connection?.disconnect(); } catch {}
    state = "reconnecting";
    broadcast("status", status());
    startConnection();
  }, 12000);
}
function status() {
  return { state, username: USERNAME, roomId, lastError, lastEventAt };
}
const server = http.createServer((req, res) => {
  const origin = req.headers.origin || "*";
  res.setHeader("Access-Control-Allow-Origin", process.env.ALLOWED_ORIGIN || origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  if (req.method === "GET" && url.pathname === "/health") {
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    return res.end(JSON.stringify({ ok: true, ...status() }));
  }
  if (req.method === "GET" && url.pathname === "/events") {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" });
    res.write("retry: 3000\n\n");
    clients.add(res);
    send(res, "status", status());
    const heartbeat = setInterval(() => { try { res.write(": keepalive\n\n"); } catch {} }, 20000);
    req.on("close", () => { clearInterval(heartbeat); clients.delete(res); });
    return;
  }
  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "not_found" }));
});
server.listen(PORT, "0.0.0.0", () => {
  console.log(`PROJECT Z LIVE bridge listening on :${PORT} for @${USERNAME}`);
  startConnection();
});
process.once("SIGINT", async () => { try { await connection?.disconnect(); } finally { server.close(() => process.exit(0)); } });
process.once("SIGTERM", async () => { try { await connection?.disconnect(); } finally { server.close(() => process.exit(0)); } });

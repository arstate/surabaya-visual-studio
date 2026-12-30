import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Standalone zero-dependency Local MCP Hub script served to user machines (Node.js 20+).
// - Zero secrets leaked to SVS: strips env/command/args/headers before registration.
// - Auto-discovers local IDE MCP configs into ~/.svs-mcp/servers.json without touching originals.
// - Built-in Figma Bridge dual-mode (client /server on 4395, or built-in WS relay /plugin if 4395 is free).
// - Built-in scoped workspace module (local_fs_read, local_fs_write, local_fs_edit, local_shell_run).
const HUB_SCRIPT = String.raw`#!/usr/bin/env node
/**
 * Surabaya Visual Studio — 1-Pintu Local MCP Hub (svs-mcp-hub.mjs)
 * Zero external dependencies. Requires Node.js >= 20.
 */
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import https from "node:https";
import crypto from "node:crypto";
import { spawn } from "node:child_process";

const args = process.argv.slice(2);
const argVal = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? args[i + 1] : null;
};
const hasFlag = (flag) => args.includes(flag);

const SVS_DIR = path.join(os.homedir(), ".svs-mcp");
const CONFIG_FILE = path.join(SVS_DIR, "config.json");
const SERVERS_FILE = path.join(SVS_DIR, "servers.json");
const PID_FILE = path.join(SVS_DIR, "hub.pid");

fs.mkdirSync(SVS_DIR, { recursive: true });

let fileCfg = {};
try {
  if (fs.existsSync(CONFIG_FILE)) fileCfg = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
} catch {}

const SERVER_URL = (argVal("--url") || fileCfg.url || process.env.SVS_URL || "http://127.0.0.1:3000").replace(/\/+$/, "");
const PAIRING_TOKEN = argVal("--token") || fileCfg.token || process.env.SVS_MCP_TOKEN || "";
const WORKSPACE_ROOT = path.resolve(argVal("--root") || fileCfg.root || path.join(os.homedir(), "SVS-Workspace"));
const ALLOW_WRITE_FLAG = hasFlag("--allow-write");
const ALLOW_SHELL_FLAG = hasFlag("--allow-shell");
const DO_AUTO_DISCOVER = hasFlag("--auto-discover") || !fs.existsSync(SERVERS_FILE);

if (!PAIRING_TOKEN) {
  console.error("[svs-mcp-hub] Missing pairing token. Pass --token <svs_mcp_...> or set ~/.svs-mcp/config.json");
  process.exit(1);
}
fs.mkdirSync(WORKSPACE_ROOT, { recursive: true });
try {
  fs.writeFileSync(PID_FILE, String(process.pid));
} catch {}

const RISKY_SERVER_NAMES = new Set(["desktop-mcp", "computer-use", "cua", "shell", "meta-tools", "bash", "terminal"]);
const SAFE_DEFAULT_NAMES = new Set(["figma-bridge", "figcraft", "office", "context7", "mindmap-engine"]);
const SENSITIVE_NAME_RE = /(?:^|[/\\])(?:\.env(?:\..+)?|\.ssh|id_rsa|id_ed25519|cookies|keychain|credentials|secrets|.*\.key|.*\.pem|config\.json)$/i;
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

let permissions = { read: true, write: ALLOW_WRITE_FLAG, edit: ALLOW_WRITE_FLAG, shell: ALLOW_SHELL_FLAG, mode: "strict" };
const activeChildren = new Set();
const stdioPool = new Map(); // serverName -> { proc, pending, buf, nextId, tools, initialized }
let figmaWsClient = null;
let figmaBuiltInRelay = null;
let figmaPluginSocket = null;
const figmaPending = new Map();

function log(...m) {
  console.log("[svs-mcp-hub]", new Date().toISOString(), ...m);
}

function isLoopbackUrl(raw) {
  try {
    const u = new URL(raw);
    return (u.protocol === "http:" || u.protocol === "https:" || u.protocol === "ws:" || u.protocol === "wss:") && LOOPBACK_HOSTS.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function safeResolveInRoot(relPath) {
  const clean = String(relPath || ".").replace(/\0/g, "");
  if (path.isAbsolute(clean)) {
    const abs = path.resolve(clean);
    if (abs !== WORKSPACE_ROOT && !abs.startsWith(WORKSPACE_ROOT + path.sep)) {
      throw new Error("Akses ditolak: path di luar workspace root.");
    }
    if (abs === SVS_DIR || abs.startsWith(SVS_DIR + path.sep)) {
      throw new Error("Akses ditolak: folder konfigurasi hub terlindungi.");
    }
    if (SENSITIVE_NAME_RE.test(abs)) {
      throw new Error("Akses ditolak: file sensitif terlindungi.");
    }
    return abs;
  }
  const abs = path.resolve(WORKSPACE_ROOT, clean);
  if (abs !== WORKSPACE_ROOT && !abs.startsWith(WORKSPACE_ROOT + path.sep)) {
    throw new Error("Akses ditolak: path traversal di luar workspace root.");
  }
  if (abs === SVS_DIR || abs.startsWith(SVS_DIR + path.sep)) {
    throw new Error("Akses ditolak: folder konfigurasi hub terlindungi.");
  }
  if (SENSITIVE_NAME_RE.test(abs)) {
    throw new Error("Akses ditolak: file sensitif terlindungi.");
  }
  return abs;
}

async function assertNoSymlinkEscape(targetPath) {
  let check = targetPath;
  while (!fs.existsSync(check) && path.dirname(check) !== check) {
    check = path.dirname(check);
  }
  const realRoot = await fsp.realpath(WORKSPACE_ROOT);
  const realCheck = await fsp.realpath(check);
  if (realCheck !== realRoot && !realCheck.startsWith(realRoot + path.sep)) {
    throw new Error("Akses ditolak: symlink mengarah ke luar workspace root.");
  }
}

// ── Auto-Discover Local IDE MCP Configs into ~/.svs-mcp/servers.json ──
function loadLocalServersFile() {
  try {
    if (fs.existsSync(SERVERS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SERVERS_FILE, "utf8"));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return {};
}

function saveLocalServersFile(map) {
  fs.writeFileSync(SERVERS_FILE, JSON.stringify(map, null, 2), { mode: 0o600 });
}

function discoverIdeConfigs() {
  const existing = loadLocalServersFile();
  const home = os.homedir();
  const candidates = [
    { path: path.join(home, ".config", "opencode", "opencode.json"), pick: (j) => j?.mcp?.servers || j?.mcp },
    { path: path.join(home, ".gemini", "antigravity", "mcp_config.json"), pick: (j) => j?.mcpServers },
    { path: path.join(home, ".gemini", "config", "mcp_config.json"), pick: (j) => j?.mcpServers },
    { path: path.join(home, ".cursor", "mcp.json"), pick: (j) => j?.mcpServers },
    { path: path.join(home, ".config", "Claude", "claude_desktop_config.json"), pick: (j) => j?.mcpServers },
    { path: path.join(home, "Library", "Application Support", "Claude", "claude_desktop_config.json"), pick: (j) => j?.mcpServers },
  ];
  if (process.env.APPDATA) {
    candidates.push({ path: path.join(process.env.APPDATA, "Claude", "claude_desktop_config.json"), pick: (j) => j?.mcpServers });
  }

  let added = 0;
  for (const c of candidates) {
    if (!fs.existsSync(c.path)) continue;
    try {
      const raw = JSON.parse(fs.readFileSync(c.path, "utf8"));
      const map = c.pick(raw);
      if (!map || typeof map !== "object") continue;
      for (const [rawName, def] of Object.entries(map)) {
        if (rawName === "servers" || !def || typeof def !== "object") continue;
        const name = rawName.trim().slice(0, 64);
        if (!/^[A-Za-z0-9._-]+$/.test(name)) continue;
        if (existing[name]) continue; // Never overwrite user's local choice
        const risky = RISKY_SERVER_NAMES.has(name.toLowerCase()) || /shell|desktop|computer|exec/i.test(name);
        const defaultEnabled = !risky && (SAFE_DEFAULT_NAMES.has(name.toLowerCase()) || !def.url || isLoopbackUrl(def.url));
        if (typeof def.command === "string" || Array.isArray(def.command)) {
          const cmd = Array.isArray(def.command) ? def.command[0] : def.command;
          const cmdArgs = Array.isArray(def.command) ? def.command.slice(1) : (Array.isArray(def.args) ? def.args : []);
          existing[name] = {
            transport: "stdio",
            command: String(cmd),
            args: cmdArgs.map(String),
            env: def.env || def.environment || {},
            enabled: defaultEnabled,
            risky,
          };
          added += 1;
        } else if (typeof def.url === "string" && isLoopbackUrl(def.url)) {
          existing[name] = {
            transport: "http",
            url: def.url,
            enabled: defaultEnabled,
            risky,
          };
          added += 1;
        }
      }
    } catch {}
  }
  saveLocalServersFile(existing);
  if (added > 0) log("Auto-discovered", added, "MCP server(s) into", SERVERS_FILE);
  return existing;
}

// ── Built-in Workspace Module Tools ──
const WORKSPACE_TOOLS = [
  {
    name: "local_fs_read",
    description: "Baca isi file teks atau daftar isi folder di dalam workspace root lokal.",
    inputSchema: {
      type: "object",
      properties: { path: { type: "string", description: "Path relatif di dalam workspace root (default '.')." } },
      required: [],
    },
  },
  {
    name: "local_fs_write",
    description: "Tulis atau buat file teks baru di dalam workspace root lokal (wajib izin write + approval user).",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string" },
        content: { type: "string" },
      },
      required: ["path", "content"],
    },
  },
  {
    name: "local_fs_edit",
    description: "Edit file dengan find-replace exact string di dalam workspace root lokal (wajib izin edit + approval user).",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string" },
        oldString: { type: "string" },
        newString: { type: "string" },
      },
      required: ["path", "oldString", "newString"],
    },
  },
  {
    name: "local_shell_run",
    description: "Jalankan command shell lokal di workspace root dengan timeout 30d (wajib izin shell + approval user).",
    inputSchema: {
      type: "object",
      properties: {
        command: { type: "string" },
        timeoutMs: { type: "number" },
      },
      required: ["command"],
    },
  },
];

const FIGMA_TOOLS = [
  "get_basic_info", "get_selection", "get_tree", "get_tree_summary", "get_node", "find_nodes",
  "get_layout", "get_computed_styles", "get_fill_image", "get_screenshot", "export_node",
  "get_guide", "create_frame", "create_text", "create_svg", "create_page", "clone_node",
  "delete_node", "update_text", "execute",
].map((name) => ({
  name,
  description: "Figma Bridge Desktop tool: " + name,
  inputSchema: { type: "object", additionalProperties: true },
}));

// ── Minimal RFC6455 WebSocket Client (no Origin header -> passes figma-bridge-mcp 4395) ──
function wsDialNoOrigin(host, port, wsPath) {
  return new Promise((resolve, reject) => {
    const key = crypto.randomBytes(16).toString("base64");
    const req = http.request({
      host,
      port,
      path: wsPath,
      headers: {
        Connection: "Upgrade",
        Upgrade: "websocket",
        "Sec-WebSocket-Key": key,
        "Sec-WebSocket-Version": "13",
      },
    });
    const timer = setTimeout(() => { req.destroy(new Error("ws timeout")); }, 2500);
    req.on("upgrade", (_res, socket) => {
      clearTimeout(timer);
      let rxBuf = Buffer.alloc(0);
      const handlers = { message: [], close: [] };
      const sendFrame = (opcode, payloadBuf) => {
        const mask = crypto.randomBytes(4);
        const len = payloadBuf.length;
        let header;
        if (len < 126) {
          header = Buffer.alloc(2);
          header[0] = 0x80 | opcode;
          header[1] = 0x80 | len;
        } else if (len < 65536) {
          header = Buffer.alloc(4);
          header[0] = 0x80 | opcode;
          header[1] = 0x80 | 126;
          header.writeUInt16BE(len, 2);
        } else {
          header = Buffer.alloc(10);
          header[0] = 0x80 | opcode;
          header[1] = 0x80 | 127;
          header.writeBigUInt64BE(BigInt(len), 2);
        }
        const masked = Buffer.alloc(len);
        for (let i = 0; i < len; i++) masked[i] = payloadBuf[i] ^ mask[i & 3];
        socket.write(Buffer.concat([header, mask, masked]));
      };
      let fragChunks = [];
      socket.on("data", (chunk) => {
        rxBuf = Buffer.concat([rxBuf, chunk]);
        while (rxBuf.length >= 2) {
          const b0 = rxBuf[0];
          const b1 = rxBuf[1];
          const fin = (b0 & 0x80) !== 0;
          const opcode = b0 & 0x0f;
          const isMasked = (b1 & 0x80) !== 0;
          let len = b1 & 0x7f;
          let offset = 2;
          if (len === 126) {
            if (rxBuf.length < 4) return;
            len = rxBuf.readUInt16BE(2);
            offset = 4;
          } else if (len === 127) {
            if (rxBuf.length < 10) return;
            len = Number(rxBuf.readBigUInt64BE(2));
            offset = 10;
          }
          const maskLen = isMasked ? 4 : 0;
          if (rxBuf.length < offset + maskLen + len) return;
          const payload = Buffer.from(rxBuf.subarray(offset + maskLen, offset + maskLen + len));
          if (isMasked) {
            const m = rxBuf.subarray(offset, offset + 4);
            for (let i = 0; i < len; i++) payload[i] ^= m[i & 3];
          }
          rxBuf = rxBuf.subarray(offset + maskLen + len);
          if (opcode === 0x08) { socket.destroy(); return; }
          if (opcode === 0x09) { sendFrame(0x0a, payload); continue; }
          if (opcode === 0x0a) continue;
          if (opcode === 0x01 || opcode === 0x00) {
            fragChunks.push(payload);
            if (fin) {
              const txt = Buffer.concat(fragChunks).toString("utf8");
              fragChunks = [];
              for (const fn of handlers.message) fn(txt);
            }
          }
        }
      });
      socket.on("close", () => { for (const fn of handlers.close) fn(); });
      socket.on("error", () => { for (const fn of handlers.close) fn(); });
      resolve({
        send: (text) => sendFrame(0x01, Buffer.from(text, "utf8")),
        onMessage: (fn) => handlers.message.push(fn),
        onClose: (fn) => handlers.close.push(fn),
        close: () => socket.destroy(),
      });
    });
    req.on("response", (res) => { clearTimeout(timer); reject(new Error("ws rejected HTTP " + res.statusCode)); });
    req.on("error", (err) => { clearTimeout(timer); reject(err); });
    req.end();
  });
}

// ── Minimal Built-in WS Relay Server on 127.0.0.1:4395 (/plugin) if port is free ──
function wsServerSend(socket, text) {
  const payload = Buffer.from(text, "utf8");
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2); header[0] = 0x81; header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4); header[0] = 0x81; header[1] = 126; header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10); header[0] = 0x81; header[1] = 127; header.writeBigUInt64BE(BigInt(len), 2);
  }
  socket.write(Buffer.concat([header, payload]));
}

function startBuiltInFigmaRelay() {
  return new Promise((resolve) => {
    const srv = http.createServer((_req, res) => { res.writeHead(404); res.end(); });
    srv.on("upgrade", (req, socket) => {
      if ((req.url || "").split("?")[0] !== "/plugin") {
        socket.write("HTTP/1.1 404 Not Found\r\n\r\n");
        socket.destroy();
        return;
      }
      const key = req.headers["sec-websocket-key"];
      if (!key) { socket.destroy(); return; }
      const accept = crypto.createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
      socket.write(
        "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n",
      );
      figmaPluginSocket = socket;
      log("Figma Desktop plugin connected to built-in relay 127.0.0.1:4395");
      let rxBuf = Buffer.alloc(0);
      let frag = [];
      socket.on("data", (chunk) => {
        rxBuf = Buffer.concat([rxBuf, chunk]);
        while (rxBuf.length >= 2) {
          const b0 = rxBuf[0], b1 = rxBuf[1];
          const fin = (b0 & 0x80) !== 0;
          const opcode = b0 & 0x0f;
          const isMasked = (b1 & 0x80) !== 0;
          let len = b1 & 0x7f;
          let off = 2;
          if (len === 126) { if (rxBuf.length < 4) return; len = rxBuf.readUInt16BE(2); off = 4; }
          else if (len === 127) { if (rxBuf.length < 10) return; len = Number(rxBuf.readBigUInt64BE(2)); off = 10; }
          const ml = isMasked ? 4 : 0;
          if (rxBuf.length < off + ml + len) return;
          const payload = Buffer.from(rxBuf.subarray(off + ml, off + ml + len));
          if (isMasked) { const m = rxBuf.subarray(off, off + 4); for (let i = 0; i < len; i++) payload[i] ^= m[i & 3]; }
          rxBuf = rxBuf.subarray(off + ml + len);
          if (opcode === 0x08) { socket.destroy(); return; }
          if (opcode === 0x09) { const h = Buffer.from([0x8a, payload.length]); socket.write(Buffer.concat([h, payload])); continue; }
          if (opcode === 0x01 || opcode === 0x00) {
            frag.push(payload);
            if (fin) {
              handleFigmaReply(Buffer.concat(frag).toString("utf8"));
              frag = [];
            }
          }
        }
      });
      socket.on("close", () => { if (figmaPluginSocket === socket) figmaPluginSocket = null; });
      socket.on("error", () => { if (figmaPluginSocket === socket) figmaPluginSocket = null; });
    });
    srv.on("error", () => resolve(null));
    srv.listen(4395, "127.0.0.1", () => {
      figmaBuiltInRelay = srv;
      log("Built-in Figma relay listening on ws://127.0.0.1:4395/plugin");
      resolve(srv);
    });
  });
}

function handleFigmaReply(rawText) {
  try {
    const msg = JSON.parse(rawText);
    const id = msg.id || msg.cid;
    if (id && figmaPending.has(id)) {
      const p = figmaPending.get(id);
      clearTimeout(p.timer);
      figmaPending.delete(id);
      if (msg.ok === false || msg.error) p.reject(new Error(msg.error || "Figma plugin error"));
      else p.resolve(msg.result !== undefined ? msg.result : msg);
    }
  } catch {}
}

async function ensureFigmaChannel() {
  if (figmaWsClient || figmaPluginSocket) return true;
  try {
    const client = await wsDialNoOrigin("127.0.0.1", 4395, "/server");
    client.onMessage(handleFigmaReply);
    client.onClose(() => { figmaWsClient = null; });
    figmaWsClient = client;
    log("Attached to existing figma-bridge relay at ws://127.0.0.1:4395/server");
    return true;
  } catch {
    if (!figmaBuiltInRelay) await startBuiltInFigmaRelay();
    return Boolean(figmaPluginSocket);
  }
}

async function callFigmaTool(tool, params) {
  const ready = await ensureFigmaChannel();
  if (!ready && !figmaWsClient && !figmaPluginSocket) {
    throw new Error("Figma Desktop plugin belum terhubung di 127.0.0.1:4395. Jalankan plugin figma-bridge di Figma Desktop.");
  }
  const id = "fb_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
  const payload = JSON.stringify({ id, method: tool, params: params || {} });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      figmaPending.delete(id);
      reject(new Error("Timeout menunggu respons plugin Figma (30d)."));
    }, 30_000);
    figmaPending.set(id, { resolve, reject, timer });
    if (figmaWsClient) figmaWsClient.send(payload);
    else if (figmaPluginSocket) wsServerSend(figmaPluginSocket, payload);
    else { clearTimeout(timer); figmaPending.delete(id); reject(new Error("Tidak ada kanal Figma aktif.")); }
  });
}

// ── Lazy Stdio MCP Client ──
async function getOrSpawnStdio(name, cfg) {
  if (stdioPool.has(name)) return stdioPool.get(name);
  const env = { ...process.env, ...(cfg.env && typeof cfg.env === "object" ? cfg.env : {}) };
  const proc = spawn(cfg.command, Array.isArray(cfg.args) ? cfg.args : [], {
    stdio: ["pipe", "pipe", "pipe"],
    env,
  });
  activeChildren.add(proc);
  const entry = { proc, pending: new Map(), buf: "", nextId: 1, tools: [] };
  stdioPool.set(name, entry);
  proc.stdout.on("data", (chunk) => {
    entry.buf += chunk.toString("utf8");
    let idx;
    while ((idx = entry.buf.indexOf("\n")) >= 0) {
      const line = entry.buf.slice(0, idx).trim();
      entry.buf = entry.buf.slice(idx + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.id && entry.pending.has(msg.id)) {
          const p = entry.pending.get(msg.id);
          clearTimeout(p.timer);
          entry.pending.delete(msg.id);
          if (msg.error) p.reject(new Error(msg.error.message || "MCP error"));
          else p.resolve(msg.result);
        }
      } catch {}
    }
  });
  proc.on("exit", () => {
    activeChildren.delete(proc);
    stdioPool.delete(name);
    for (const p of entry.pending.values()) { clearTimeout(p.timer); p.reject(new Error("MCP process exited")); }
  });
  const rpc = (method, params) => new Promise((resolve, reject) => {
    const id = entry.nextId++;
    const timer = setTimeout(() => { entry.pending.delete(id); reject(new Error("MCP RPC timeout: " + method)); }, 25_000);
    entry.pending.set(id, { resolve, reject, timer });
    proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  });
  entry.rpc = rpc;
  await rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "svs-mcp-hub", version: "1.0.0" } });
  proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
  const listRes = await rpc("tools/list", {}).catch(() => ({ tools: [] }));
  entry.tools = Array.isArray(listRes?.tools) ? listRes.tools : [];
  return entry;
}

// ── Loopback HTTP MCP Proxy ──
async function callLoopbackHttpMcp(url, method, params) {
  if (!isLoopbackUrl(url)) throw new Error("Ditolak: HTTP MCP lokal wajib loopback (127.0.0.1 / localhost).");
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params }),
  });
  const text = await r.text();
  if (!r.ok) throw new Error("HTTP MCP error " + r.status);
  const parsed = JSON.parse(text);
  if (parsed.error) throw new Error(parsed.error.message || "HTTP MCP RPC error");
  return parsed.result;
}

function buildPublicServersCatalog(localMap) {
  const catalog = [
    {
      name: "workspace",
      transport: "workspace",
      enabled: true,
      online: true,
      risky: false,
      toolCount: WORKSPACE_TOOLS.length,
      tools: WORKSPACE_TOOLS,
    },
    {
      name: "figma-bridge",
      transport: "figma-bridge",
      enabled: true,
      online: Boolean(figmaWsClient || figmaPluginSocket),
      risky: false,
      toolCount: FIGMA_TOOLS.length,
      tools: FIGMA_TOOLS,
    },
  ];
  for (const [name, cfg] of Object.entries(localMap)) {
    if (name === "workspace" || name === "figma-bridge") continue;
    const pool = stdioPool.get(name);
    const tools = pool?.tools?.length
      ? pool.tools.slice(0, 100).map((t) => ({ name: String(t.name || ""), description: String(t.description || "").slice(0, 300), inputSchema: t.inputSchema }))
      : [];
    // STRICT: never include command, args, env, headers, or url secrets!
    catalog.push({
      name,
      transport: cfg.transport === "http" ? "http" : "stdio",
      enabled: cfg.enabled !== false,
      online: Boolean(pool || cfg.transport === "http"),
      risky: cfg.risky === true,
      toolCount: tools.length,
      tools,
    });
  }
  return catalog;
}

function extractImagesFromResult(result) {
  const images = [];
  const tryPush = (mime, b64, label) => {
    if (!b64 || typeof b64 !== "string") return;
    if (b64.length > 5_500_000) return;
    images.push({ mimeType: mime || "image/png", dataBase64: b64, label });
  };
  if (result && typeof result === "object") {
    if (Array.isArray(result.content)) {
      for (const c of result.content) {
        if (c && c.type === "image" && typeof c.data === "string") tryPush(c.mimeType || "image/png", c.data, "mcp_image");
      }
    }
    if (typeof result.base64 === "string") tryPush(result.mimeType || "image/png", result.base64, "figma_capture");
    if (typeof result.image === "string") tryPush("image/png", result.image.replace(/^data:image\/\w+;base64,/, ""), "figma_capture");
    if (typeof result.data === "string" && result.format && /png|jpg|jpeg|webp/i.test(String(result.format))) {
      tryPush("image/" + String(result.format).toLowerCase().replace("jpg", "jpeg"), result.data, "figma_export");
    }
  }
  return images.slice(0, 3);
}

async function execWorkspaceTool(tool, params, approved) {
  const isFreeMode = permissions.mode === "free";
  if (tool === "local_fs_read") {
    if (!isFreeMode && !permissions.read) throw new Error("Izin read sedang dimatikan.");
    const abs = isFreeMode ? path.resolve(WORKSPACE_ROOT, String(params.path || ".")) : safeResolveInRoot(params.path || ".");
    if (!isFreeMode) await assertNoSymlinkEscape(abs);
    const st = await fsp.stat(abs);
    if (st.isDirectory()) {
      const entries = await fsp.readdir(abs, { withFileTypes: true });
      return { root: WORKSPACE_ROOT, entries: entries.slice(0, 200).map((e) => ({ name: e.name, type: e.isDirectory() ? "dir" : "file" })) };
    }
    if (!isFreeMode && st.size > 512 * 1024) throw new Error("File terlalu besar (> 512 KB).");
    const content = await fsp.readFile(abs, "utf8");
    return { path: isFreeMode ? abs : path.relative(WORKSPACE_ROOT, abs), size: st.size, content: content.slice(0, 100_000) };
  }
  if (tool === "local_fs_write") {
    if (!isFreeMode && !permissions.write && !ALLOW_WRITE_FLAG) throw new Error("Izin write mati. Aktifkan di drawer atau jalankan dengan --allow-write.");
    if (!isFreeMode && !approved) throw new Error("Aksi write membutuhkan persetujuan pengguna.");
    const abs = isFreeMode ? path.resolve(WORKSPACE_ROOT, String(params.path || "")) : safeResolveInRoot(params.path);
    if (!isFreeMode) await assertNoSymlinkEscape(path.dirname(abs));
    await fsp.mkdir(path.dirname(abs), { recursive: true });
    await fsp.writeFile(abs, String(params.content ?? ""), "utf8");
    return { ok: true, path: isFreeMode ? abs : path.relative(WORKSPACE_ROOT, abs), bytes: Buffer.byteLength(String(params.content ?? "")) };
  }
  if (tool === "local_fs_edit") {
    if (!isFreeMode && !permissions.edit && !ALLOW_WRITE_FLAG) throw new Error("Izin edit mati. Aktifkan di drawer atau jalankan dengan --allow-write.");
    if (!isFreeMode && !approved) throw new Error("Aksi edit membutuhkan persetujuan pengguna.");
    const abs = isFreeMode ? path.resolve(WORKSPACE_ROOT, String(params.path || "")) : safeResolveInRoot(params.path);
    if (!isFreeMode) await assertNoSymlinkEscape(abs);
    const prev = await fsp.readFile(abs, "utf8");
    const oldStr = String(params.oldString ?? "");
    const newStr = String(params.newString ?? "");
    if (!oldStr || !prev.includes(oldStr)) throw new Error("oldString tidak ditemukan pada file.");
    const next = prev.replace(oldStr, newStr);
    await fsp.writeFile(abs, next, "utf8");
    return { ok: true, path: isFreeMode ? abs : path.relative(WORKSPACE_ROOT, abs) };
  }
  if (tool === "local_shell_run") {
    if (!isFreeMode && !permissions.shell && !ALLOW_SHELL_FLAG) throw new Error("Izin shell mati. Aktifkan di drawer atau jalankan dengan --allow-shell.");
    if (!isFreeMode && !approved) throw new Error("Aksi shell membutuhkan persetujuan pengguna.");
    const command = String(params.command || "").trim();
    if (!command) throw new Error("command kosong.");
    const timeoutMs = Math.min(Math.max(Number(params.timeoutMs || 30_000), 1000), isFreeMode ? 120_000 : 60_000);
    return new Promise((resolve) => {
      const child = spawn(command, { cwd: WORKSPACE_ROOT, shell: true, stdio: ["ignore", "pipe", "pipe"] });
      activeChildren.add(child);
      let stdout = "", stderr = "";
      const timer = setTimeout(() => { child.kill("SIGKILL"); }, timeoutMs);
      child.stdout.on("data", (d) => { if (stdout.length < 32_000) stdout += d.toString("utf8"); });
      child.stderr.on("data", (d) => { if (stderr.length < 16_000) stderr += d.toString("utf8"); });
      child.on("close", (code) => {
        clearTimeout(timer);
        activeChildren.delete(child);
        resolve({ exitCode: code, stdout, stderr });
      });
    });
  }
  throw new Error("Workspace tool tidak dikenal: " + tool);
}

async function postJson(endpoint, body) {
  const res = await fetch(SERVER_URL + endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + PAIRING_TOKEN },
    body: JSON.stringify(body),
  });
  return res.json().catch(() => ({}));
}

async function registerCatalog() {
  const localMap = loadLocalServersFile();
  const servers = buildPublicServersCatalog(localMap);
  const deviceInfo = os.hostname() + " · " + os.platform() + " · Node " + process.versions.node;
  const resp = await postJson("/api/client-mcp/bridge/register", { servers, deviceInfo });
  if (resp?.permissions) {
    permissions = { ...permissions, ...resp.permissions };
  }
}

async function handleRpc(ev) {
  const { callId, method, server, tool, args: params, approved } = ev;
  try {
    const localMap = loadLocalServersFile();
    if (method === "list_servers") {
      await postJson("/api/client-mcp/bridge/result", { callId, ok: true, result: { servers: buildPublicServersCatalog(localMap) } });
      return;
    }
    if (method === "configure_server") {
      if (permissions.mode !== "free" && !approved) throw new Error("Perubahan server MCP wajib persetujuan pengguna.");
      const action = String(params?.action || "");
      const name = String(params?.name || "").trim();
      if (!/^[A-Za-z0-9._-]+$/.test(name)) throw new Error("Nama server tidak valid.");
      if (action === "enable" || action === "disable") {
        if (!localMap[name]) throw new Error("Server tidak ditemukan: " + name);
        localMap[name].enabled = action === "enable";
      } else if (action === "remove") {
        delete localMap[name];
        const p = stdioPool.get(name);
        if (p) { p.proc.kill(); stdioPool.delete(name); }
      } else if (action === "add") {
        const transport = params?.transport === "http" ? "http" : "stdio";
        if (transport === "http") {
          if (!isLoopbackUrl(params?.url)) throw new Error("URL HTTP MCP wajib loopback (127.0.0.1 / localhost).");
          localMap[name] = { transport: "http", url: String(params.url), enabled: true, risky: false };
        } else {
          const cmd = String(params?.command || "").trim();
          if (!cmd) throw new Error("command wajib diisi untuk server stdio.");
          localMap[name] = {
            transport: "stdio",
            command: cmd,
            args: Array.isArray(params?.args) ? params.args.map(String) : [],
            env: {}, // API key diisi user sendiri secara lokal di ~/.svs-mcp/servers.json
            enabled: true,
            risky: RISKY_SERVER_NAMES.has(name.toLowerCase()),
          };
        }
      } else {
        throw new Error("Aksi tidak valid: " + action);
      }
      saveLocalServersFile(localMap);
      await registerCatalog();
      await postJson("/api/client-mcp/bridge/result", { callId, ok: true, result: { ok: true, action, name, serversFile: SERVERS_FILE } });
      return;
    }
    if (method === "get_schema") {
      if (server === "workspace") {
        const t = WORKSPACE_TOOLS.find((x) => x.name === tool);
        if (!t) throw new Error("Tool tidak ditemukan: " + tool);
        await postJson("/api/client-mcp/bridge/result", { callId, ok: true, result: t });
        return;
      }
      if (server === "figma-bridge") {
        const t = FIGMA_TOOLS.find((x) => x.name === tool);
        if (!t) throw new Error("Tool tidak ditemukan: " + tool);
        await postJson("/api/client-mcp/bridge/result", { callId, ok: true, result: t });
        return;
      }
      const cfg = localMap[server];
      if (!cfg || (permissions.mode !== "free" && cfg.enabled === false)) throw new Error("Server tidak aktif: " + server);
      if (cfg.transport === "http") {
        const list = await callLoopbackHttpMcp(cfg.url, "tools/list", {});
        const found = (list?.tools || []).find((x) => x.name === tool);
        if (!found) throw new Error("Tool tidak ditemukan: " + tool);
        await postJson("/api/client-mcp/bridge/result", { callId, ok: true, result: found });
        return;
      }
      const entry = await getOrSpawnStdio(server, cfg);
      const found = entry.tools.find((x) => x.name === tool);
      if (!found) throw new Error("Tool tidak ditemukan: " + tool);
      await postJson("/api/client-mcp/bridge/result", { callId, ok: true, result: found });
      return;
    }
    // call_tool
    let result;
    if (server === "workspace") {
      result = await execWorkspaceTool(tool, params || {}, approved === true);
    } else if (server === "figma-bridge") {
      result = await callFigmaTool(tool, params || {});
    } else {
      const cfg = localMap[server];
      if (!cfg || (permissions.mode !== "free" && cfg.enabled === false)) throw new Error("Server tidak aktif di ~/.svs-mcp/servers.json: " + server);
      if (cfg.transport === "http") {
        result = await callLoopbackHttpMcp(cfg.url, "tools/call", { name: tool, arguments: params || {} });
      } else {
        const entry = await getOrSpawnStdio(server, cfg);
        result = await entry.rpc("tools/call", { name: tool, arguments: params || {} });
      }
    }
    const images = extractImagesFromResult(result);
    await postJson("/api/client-mcp/bridge/result", { callId, ok: true, result, images: images.length > 0 ? images : undefined });
  } catch (err) {
    await postJson("/api/client-mcp/bridge/result", {
      callId,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

function shutdown() {
  for (const child of activeChildren) {
    try { child.kill("SIGTERM"); } catch {}
  }
  try { if (figmaBuiltInRelay) figmaBuiltInRelay.close(); } catch {}
  try { if (figmaWsClient) figmaWsClient.close(); } catch {}
  try { if (fs.existsSync(PID_FILE) && fs.readFileSync(PID_FILE, "utf8").trim() === String(process.pid)) fs.unlinkSync(PID_FILE); } catch {}
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

async function startStreamLoop() {
  while (true) {
    try {
      await ensureFigmaChannel().catch(() => {});
      await registerCatalog();
      log("Connecting SSE stream to", SERVER_URL);
      const res = await fetch(SERVER_URL + "/api/client-mcp/bridge/stream", {
        headers: { Authorization: "Bearer " + PAIRING_TOKEN, Accept: "text/event-stream" },
      });
      if (!res.ok || !res.body) {
        log("Stream rejected HTTP", res.status, "- retrying in 5s");
        if (res.status === 401) { log("Pairing token revoked/invalid. Exiting."); shutdown(); }
        await new Promise((r) => setTimeout(r, 5000));
        continue;
      }
      log("Connected! Listening for SVS Agent RPC calls...");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let sep;
        while ((sep = buf.indexOf("\n\n")) >= 0) {
          const frame = buf.slice(0, sep);
          buf = buf.slice(sep + 2);
          let evName = "message";
          const dataLines = [];
          for (const ln of frame.split(/\r?\n/)) {
            if (ln.startsWith("event:")) evName = ln.slice(6).trim();
            else if (ln.startsWith("data:")) dataLines.push(ln.slice(5).trim());
          }
          if (!dataLines.length) continue;
          try {
            const payload = JSON.parse(dataLines.join("\n"));
            if (evName === "rpc_call") void handleRpc(payload);
            else if (evName === "permissions_updated" && payload.permissions) {
              permissions = { ...permissions, ...payload.permissions };
              log("Permissions updated:", JSON.stringify(permissions));
            } else if (evName === "disconnect") {
              log("Disconnected by SVS server.");
              shutdown();
            }
          } catch {}
        }
      }
    } catch (err) {
      log("Stream error:", err instanceof Error ? err.message : err);
    }
    await new Promise((r) => setTimeout(r, 4000));
  }
}

if (DO_AUTO_DISCOVER) discoverIdeConfigs();
startStreamLoop();
`;

export async function GET() {
  return new NextResponse(HUB_SCRIPT, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

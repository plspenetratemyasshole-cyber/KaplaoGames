import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = path.join(__dirname, "duel-host-config.json");

if (!fs.existsSync(CONFIG_PATH)) {
  console.error("[DuelHost] Missing duel-host-config.json!");
  console.error(
    "[DuelHost] Copy duel-host-config.example.json to duel-host-config.json and fill in publicIp, gameServerSecret, and serverExePath."
  );
  process.exit(1);
}

let config;
try {
  config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
} catch (err) {
  console.error("[DuelHost] Failed to parse duel-host-config.json:", err.message);
  process.exit(1);
}

const hostId = String(config.hostId || "home-pc-1").trim();
const websiteUrl = String(config.websiteUrl || "https://kaplao.ru").replace(/\/+$/, "");
const gameServerSecret = String(config.gameServerSecret || "").trim();
const publicIp = String(config.publicIp || "127.0.0.1").trim();
const serverExePath = path.resolve(__dirname, String(config.serverExePath || "../Builds/Server/KaplaoServer.exe"));
const portRangeStart = Number(config.portRangeStart ?? 26001);
const portRangeEnd = Number(config.portRangeEnd ?? 26010);
const maxConcurrentMatches = Math.max(1, Number(config.maxConcurrentMatches ?? 4));
const pollIntervalMs = Math.max(500, Number(config.pollIntervalMs ?? 2000));
const matchStartupTimeoutSec = Math.max(5, Number(config.matchStartupTimeoutSec ?? 30));
const matchMaxDurationMin = Math.max(1, Number(config.matchMaxDurationMin ?? 25));

if (!fs.existsSync(serverExePath)) {
  console.error(`[DuelHost] Server executable not found at: ${serverExePath}`);
  process.exit(1);
}

if (!gameServerSecret || gameServerSecret === "PASTE_YOUR_GAME_SERVER_SECRET_HERE") {
  console.error("[DuelHost] Please set a valid gameServerSecret in duel-host-config.json.");
  process.exit(1);
}

const activeMatches = new Map();
const usedPorts = new Set();
let shuttingDown = false;

function pickFreePort() {
  for (let p = portRangeStart; p <= portRangeEnd; p++) {
    if (!usedPorts.has(p)) return p;
  }
  return null;
}

async function postJson(endpoint, body) {
  const res = await fetch(`${websiteUrl}${endpoint}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Kaplao-Game-Secret": gameServerSecret,
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  try {
    return { ok: res.ok, status: res.status, data: JSON.parse(text) };
  } catch {
    return { ok: res.ok, status: res.status, data: text };
  }
}

function spawnMatchServer(match) {
  const port = pickFreePort();
  if (port === null) {
    console.warn(`[DuelHost] No free ports available for match ${match.matchId}`);
    void postJson("/api/game/duels/match-cancel", {
      matchId: match.matchId,
      reason: "host_error",
    });
    return;
  }

  usedPorts.add(port);
  const shortId = String(match.matchId).slice(0, 8);
  const prefix = `[match:${shortId} port:${port}]`;

  const args = [
    "-batchmode",
    "-nographics",
    "-logFile",
    "-",
    "-duel",
    "-port",
    String(port),
    "-matchId",
    String(match.matchId),
    "-playerAEmail",
    String(match.playerAEmail ?? ""),
    "-playerANickname",
    String(match.playerANickname ?? ""),
    "-playerBEmail",
    String(match.playerBEmail ?? ""),
    "-playerBNickname",
    String(match.playerBNickname ?? ""),
    "-matchSecret",
    String(match.matchSecret ?? ""),
    "-websiteUrl",
    websiteUrl,
    "-gameServerSecret",
    gameServerSecret,
  ];

  console.log(`${prefix} Spawning server...`);
  const child = spawn(serverExePath, args, { stdio: ["ignore", "pipe", "pipe"] });

  const entry = {
    port,
    child,
    startedAt: Date.now(),
    readyReported: false,
    startupTimer: null,
  };
  activeMatches.set(match.matchId, entry);

  const reportReady = async () => {
    if (entry.readyReported) return;
    entry.readyReported = true;
    if (entry.startupTimer) {
      clearTimeout(entry.startupTimer);
      entry.startupTimer = null;
    }
    console.log(`${prefix} Reporting match ready (${publicIp}:${port})`);
    try {
      await postJson("/api/game/duels/match-ready", {
        matchId: match.matchId,
        hostIp: publicIp,
        hostPort: port,
      });
    } catch (err) {
      console.error(`${prefix} Failed to report match-ready:`, err.message);
    }
  };

  entry.startupTimer = setTimeout(() => {
    if (!entry.readyReported) {
      console.error(`${prefix} Startup timeout (${matchStartupTimeoutSec}s). Killing process.`);
      try {
        child.kill("SIGKILL");
      } catch {}
      void postJson("/api/game/duels/match-cancel", {
        matchId: match.matchId,
        reason: "timeout",
      });
    }
  }, matchStartupTimeoutSec * 1000);

  const handleOutput = (chunk, isErr = false) => {
    const lines = chunk.toString("utf8").split(/\r?\n/);
    for (const line of lines) {
      if (!line.trim()) continue;
      if (isErr) {
        console.error(`${prefix} ${line}`);
      } else {
        console.log(`${prefix} ${line}`);
      }
      if (line.includes("[DUEL_READY]")) {
        void reportReady();
      }
    }
  };

  child.stdout?.on("data", (d) => handleOutput(d, false));
  child.stderr?.on("data", (d) => handleOutput(d, true));

  child.on("exit", (code, signal) => {
    if (entry.startupTimer) {
      clearTimeout(entry.startupTimer);
      entry.startupTimer = null;
    }
    usedPorts.delete(port);
    activeMatches.delete(match.matchId);
    console.log(`${prefix} Exited (code=${code}, signal=${signal})`);

    if (!shuttingDown) {
      void postJson("/api/game/duels/match-cancel", {
        matchId: match.matchId,
        reason: entry.readyReported ? "host_exit" : "host_error",
      });
    }
  });
}

let isPolling = false;
async function pollLoop() {
  if (shuttingDown || isPolling) return;
  isPolling = true;
  try {
    const availableSlots = Math.max(0, maxConcurrentMatches - activeMatches.size);
    const res = await postJson("/api/game/duels/host-poll", {
      hostId,
      publicIp,
      availableSlots,
      activeMatches: activeMatches.size,
    });

    if (res.ok && res.data?.ok && Array.isArray(res.data.matches)) {
      for (const match of res.data.matches) {
        if (!activeMatches.has(match.matchId)) {
          spawnMatchServer(match);
        }
      }
    } else if (!res.ok) {
      console.warn(`[DuelHost] host-poll HTTP ${res.status}:`, res.data);
    }
  } catch (err) {
    console.error("[DuelHost] host-poll error:", err.message);
  } finally {
    isPolling = false;
  }
}

// Watchdog for max match duration
setInterval(() => {
  const maxMs = matchMaxDurationMin * 60 * 1000;
  const now = Date.now();
  for (const [matchId, entry] of activeMatches.entries()) {
    if (now - entry.startedAt > maxMs) {
      console.warn(`[DuelHost] Match ${matchId} exceeded ${matchMaxDurationMin}m. Killing.`);
      try {
        entry.child.kill("SIGKILL");
      } catch {}
      void postJson("/api/game/duels/match-cancel", {
        matchId,
        reason: "timeout",
      });
    }
  }
}, 15_000);

function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log("[DuelHost] Shutting down child processes...");
  for (const entry of activeMatches.values()) {
    try {
      entry.child.kill("SIGTERM");
    } catch {}
  }
  setTimeout(() => process.exit(0), 1000);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

console.log(`[DuelHost] Started hostId=${hostId} publicIp=${publicIp} website=${websiteUrl}`);
console.log(`[DuelHost] Server exe: ${serverExePath}`);
console.log(`[DuelHost] Ports: ${portRangeStart}-${portRangeEnd}, maxConcurrent=${maxConcurrentMatches}`);

void pollLoop();
setInterval(pollLoop, pollIntervalMs);

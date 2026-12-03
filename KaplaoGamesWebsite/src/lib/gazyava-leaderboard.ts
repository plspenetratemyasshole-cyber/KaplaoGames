import { randomUUID } from "crypto";
import { getSupabase, isSupabaseConfigured } from "./supabase";
import { auditGazyavaRun, sanitizeRunLog, type AuditStatus } from "./gazyava-audit";

export type GazyavaMode = "classic" | "hardcore";
export type GazyavaAnyMode = "classic" | "hardcore" | "tutorial";

export type GazyavaRunBoardState =
  | "active"
  | "superseded"
  | "removed"
  | "not_pb"
  | "tutorial"
  | "too_short"
  | "guest_unsubmitted";

export type GazyavaScoreRecord = {
  id: string;
  mode: GazyavaMode;
  playerKey: string;
  nickname: string;
  email?: string;
  isVerifiedAccount: boolean;
  score: number;
  rank: string;
  endingId: string;
  endingTitle: string;
  durationSec: number;
  goldenSips: number;
  combos: number;
  maxNoise: number;
  shopPurchases: number;
  unflushedCount: number;
  bestRunId?: string | null;
  auditStatus?: AuditStatus;
  auditFlags?: string[];
  recomputedScore?: number | null;
  createdAt: string;
  updatedAt: string;
};

export type GazyavaRunListItem = {
  id: string;
  mode: GazyavaAnyMode;
  playerKey: string;
  nickname: string;
  email?: string;
  isVerifiedAccount: boolean;
  score: number;
  rank: string;
  endingId: string;
  endingTitle: string;
  durationSec: number;
  goldenSips: number;
  combos: number;
  maxNoise: number;
  shopPurchases: number;
  unflushedCount: number;
  scoreId?: string | null;
  placedOnBoard: boolean;
  achievedPosition: number | null;
  auditStatus: AuditStatus;
  auditFlags: string[];
  recomputedScore: number | null;
  summary: Record<string, unknown>;
  eventCount: number;
  createdAt: string;
  currentPosition: number | null;
  playerCurrentPosition: number | null;
  boardState: GazyavaRunBoardState;
};

export type GazyavaRunLogRecord = {
  id?: string;
  runId?: string;
  scoreId?: string | null;
  mode: GazyavaAnyMode;
  playerKey: string;
  nickname: string;
  email?: string;
  score?: number;
  claimedScore: number;
  recomputedScore: number | null;
  auditStatus: AuditStatus;
  auditFlags: string[];
  summary: Record<string, unknown>;
  events: unknown[];
  achievedPosition?: number | null;
  placedOnBoard?: boolean;
  durationSec?: number;
  rank?: string;
  endingId?: string;
  endingTitle?: string;
  createdAt: string;
  updatedAt?: string;
};

export type GazyavaRunDbRow = {
  id: string;
  mode: GazyavaAnyMode;
  player_key: string;
  nickname: string;
  email?: string | null;
  is_verified_account: boolean;
  score: number;
  rank: string;
  ending_id: string;
  ending_title: string;
  duration_sec: number;
  golden_sips: number;
  combos: number;
  max_noise: number;
  shop_purchases: number;
  unflushed_count: number;
  score_id: string | null;
  placed_on_board: boolean;
  achieved_position: number | null;
  audit_status: string;
  audit_flags: string[];
  recomputed_score: number | null;
  summary: Record<string, unknown>;
  events: unknown[];
  created_at: string;
};

export const ALLOWED_ENDING_IDS = new Set<string>([
  "ascension",
  "hardcore_immortal",
  "kuraga",
  "ouroboros",
  "betrayal",
  "woke_building",
  "burp_apocalypse",
  "tap_water",
  "hrumka_king",
  "energy_astral",
  "shame_unflushed",
  "dragon_breath",
  "vasya_cyborg",
  "ninja_silence",
  "dry_ascetic",
  "ice_sculptor",
  "dawn_win",
]);

export function computeGazyavaRank(score: number): string {
  if (score >= 7000) return "S+";
  if (score >= 5000) return "S";
  if (score >= 3200) return "A";
  if (score >= 1800) return "B";
  return "C";
}

export function sanitizeGazyavaNickname(raw: string): string {
  if (!raw) return "";
  return String(raw)
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 20);
}

function isValidUuid(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
}

type FileFs = typeof import("fs/promises");
type FilePath = typeof import("path");

type LeaderboardFileShape = {
  scores: GazyavaScoreRecord[];
};

type RunLogsFileShape = {
  logs: Record<string, GazyavaRunLogRecord>;
};

type RunsFileShape = {
  runs: GazyavaRunDbRow[];
};

let memoryScores: LeaderboardFileShape | null = null;
let memoryRunLogs: RunLogsFileShape | null = null;
let memoryRuns: RunsFileShape | null = null;

function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return randomUUID();
}

function isMissingRelationError(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205" || error.code === "PGRST116") return true;
  const msg = (error.message || "").toLowerCase();
  return msg.includes("does not exist") || msg.includes("could not find the table");
}

async function loadFs(): Promise<{ fs: FileFs; path: FilePath } | null> {
  try {
    const [fs, path] = await Promise.all([import("fs/promises"), import("path")]);
    return { fs, path };
  } catch {
    return null;
  }
}

function leaderboardFilePath(pathMod: FilePath) {
  const dir = process.env.DATA_DIR || pathMod.join(process.cwd(), "data");
  return { dir, file: pathMod.join(dir, "gazyava-leaderboard.json") };
}

function runLogsFilePath(pathMod: FilePath) {
  const dir = process.env.DATA_DIR || pathMod.join(process.cwd(), "data");
  return { dir, file: pathMod.join(dir, "gazyava-run-logs.json") };
}

function runsFilePath(pathMod: FilePath) {
  const dir = process.env.DATA_DIR || pathMod.join(process.cwd(), "data");
  return { dir, file: pathMod.join(dir, "gazyava-runs.json") };
}

async function readFileScores(): Promise<LeaderboardFileShape> {
  if (memoryScores) return memoryScores;
  const loaded = await loadFs();
  if (!loaded) {
    memoryScores = { scores: [] };
    return memoryScores;
  }

  const { fs, path } = loaded;
  const { dir, file } = leaderboardFilePath(path);
  try {
    await fs.mkdir(dir, { recursive: true });
    const raw = await fs.readFile(file, "utf8");
    const parsed = JSON.parse(raw) as LeaderboardFileShape;
    memoryScores = {
      scores: Array.isArray(parsed.scores) ? parsed.scores : [],
    };
    return memoryScores;
  } catch {
    memoryScores = { scores: [] };
    return memoryScores;
  }
}

async function writeFileScores(data: LeaderboardFileShape): Promise<void> {
  memoryScores = data;
  const loaded = await loadFs();
  if (!loaded) return;
  const { fs, path } = loaded;
  const { dir, file } = leaderboardFilePath(path);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(file, JSON.stringify(data, null, 2), "utf8");
}

async function readFileRunLogs(): Promise<RunLogsFileShape> {
  if (memoryRunLogs) return memoryRunLogs;
  const loaded = await loadFs();
  if (!loaded) {
    memoryRunLogs = { logs: {} };
    return memoryRunLogs;
  }

  const { fs, path } = loaded;
  const { dir, file } = runLogsFilePath(path);
  try {
    await fs.mkdir(dir, { recursive: true });
    const raw = await fs.readFile(file, "utf8");
    const parsed = JSON.parse(raw) as RunLogsFileShape;
    memoryRunLogs = {
      logs: parsed && typeof parsed.logs === "object" ? parsed.logs : {},
    };
    return memoryRunLogs;
  } catch {
    memoryRunLogs = { logs: {} };
    return memoryRunLogs;
  }
}

async function writeFileRunLogs(data: RunLogsFileShape): Promise<void> {
  memoryRunLogs = data;
  const loaded = await loadFs();
  if (!loaded) return;
  const { fs, path } = loaded;
  const { dir, file } = runLogsFilePath(path);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(file, JSON.stringify(data, null, 2), "utf8");
}

async function readFileRuns(): Promise<RunsFileShape> {
  if (memoryRuns) return memoryRuns;
  const loaded = await loadFs();
  if (!loaded) {
    memoryRuns = { runs: [] };
    return memoryRuns;
  }

  const { fs, path } = loaded;
  const { dir, file } = runsFilePath(path);
  try {
    await fs.mkdir(dir, { recursive: true });
    const raw = await fs.readFile(file, "utf8");
    const parsed = JSON.parse(raw) as RunsFileShape;
    memoryRuns = {
      runs: Array.isArray(parsed.runs) ? parsed.runs : [],
    };
    return memoryRuns;
  } catch {
    memoryRuns = { runs: [] };
    return memoryRuns;
  }
}

async function writeFileRuns(data: RunsFileShape): Promise<void> {
  memoryRuns = data;
  const loaded = await loadFs();
  if (!loaded) return;
  const { fs, path } = loaded;
  const { dir, file } = runsFilePath(path);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(file, JSON.stringify(data, null, 2), "utf8");
}

async function saveRunToFile(row: GazyavaRunDbRow): Promise<void> {
  const current = await readFileRuns();
  const existingIdx = current.runs.findIndex((r) => r.id === row.id && r.player_key === row.player_key);
  if (existingIdx >= 0) {
    current.runs[existingIdx] = { ...current.runs[existingIdx], ...row };
  } else {
    current.runs.unshift(row);
  }
  await writeFileRuns(current);
}

async function readRunFromFile(runId: string): Promise<GazyavaRunLogRecord | null> {
  const current = await readFileRuns();
  const found = current.runs.find((r) => r.id === runId);
  if (!found) return null;
  return {
    id: found.id,
    runId: found.id,
    scoreId: found.score_id || null,
    mode: found.mode,
    playerKey: found.player_key,
    nickname: found.nickname,
    email: found.email || undefined,
    score: found.score,
    claimedScore: found.score,
    recomputedScore: found.recomputed_score != null ? Number(found.recomputed_score) : null,
    auditStatus: (found.audit_status === "suspicious"
      ? "suspicious"
      : found.audit_status === "clean"
      ? "clean"
      : "unverified") as AuditStatus,
    auditFlags: Array.isArray(found.audit_flags) ? found.audit_flags : [],
    summary: found.summary && typeof found.summary === "object" ? found.summary : {},
    events: Array.isArray(found.events) ? found.events : [],
    achievedPosition: found.achieved_position != null ? Number(found.achieved_position) : null,
    placedOnBoard: Boolean(found.placed_on_board),
    durationSec: found.duration_sec,
    rank: found.rank,
    endingId: found.ending_id,
    endingTitle: found.ending_title,
    createdAt: found.created_at,
    updatedAt: found.created_at,
  };
}

async function saveRunLogToFile(runLog: GazyavaRunLogRecord): Promise<void> {
  const current = await readFileRunLogs();
  const key = runLog.scoreId || runLog.runId || newId();
  current.logs[key] = runLog;
  await writeFileRunLogs(current);
}

async function readRunLogFromFile(scoreId: string): Promise<GazyavaRunLogRecord | null> {
  const current = await readFileRunLogs();
  return current.logs[scoreId] || null;
}

function rowToScoreRecord(row: {
  id: string;
  mode: string;
  player_key: string;
  nickname: string;
  email?: string | null;
  is_verified_account?: boolean | null;
  score: number;
  rank: string;
  ending_id: string;
  ending_title?: string | null;
  duration_sec: number;
  golden_sips?: number | null;
  combos?: number | null;
  max_noise?: number | null;
  shop_purchases?: number | null;
  unflushed_count?: number | null;
  best_run_id?: string | null;
  audit_status?: string | null;
  audit_flags?: unknown;
  recomputed_score?: number | null;
  created_at: string;
  updated_at: string;
}): GazyavaScoreRecord {
  return {
    id: row.id,
    mode: (row.mode === "hardcore" ? "hardcore" : "classic") as GazyavaMode,
    playerKey: row.player_key,
    nickname: row.nickname || "Вась",
    email: row.email || undefined,
    isVerifiedAccount: Boolean(row.is_verified_account),
    score: Number(row.score) || 0,
    rank: row.rank || computeGazyavaRank(Number(row.score) || 0),
    endingId: row.ending_id || "dawn_win",
    endingTitle: row.ending_title || "",
    durationSec: Number(row.duration_sec) || 0,
    goldenSips: Number(row.golden_sips) || 0,
    combos: Number(row.combos) || 0,
    maxNoise: Number(row.max_noise) || 0,
    shopPurchases: Number(row.shop_purchases) || 0,
    unflushedCount: Number(row.unflushed_count) || 0,
    bestRunId: row.best_run_id || null,
    auditStatus: (row.audit_status === "suspicious"
      ? "suspicious"
      : row.audit_status === "clean"
      ? "clean"
      : "unverified") as AuditStatus,
    auditFlags: Array.isArray(row.audit_flags) ? (row.audit_flags as string[]) : [],
    recomputedScore: row.recomputed_score != null ? Number(row.recomputed_score) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function supabaseClient() {
  return isSupabaseConfigured() ? getSupabase() : null;
}

async function listScoresFromFile(
  mode: GazyavaMode,
  limit = 50,
  playerKey?: string
): Promise<{
  entries: (GazyavaScoreRecord & { position: number })[];
  myEntry: (GazyavaScoreRecord & { position: number }) | null;
  totalCount: number;
}> {
  const file = await readFileScores();
  const sorted = file.scores
    .filter((s) => s.mode === mode)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.updatedAt.localeCompare(b.updatedAt);
    });

  const totalCount = sorted.length;
  const cap = Math.min(Math.max(limit, 1), 100);

  const entriesWithPos = sorted.map((item, idx) => ({
    ...item,
    position: idx + 1,
  }));

  const entries = entriesWithPos.slice(0, cap);
  let myEntry: (GazyavaScoreRecord & { position: number }) | null = null;
  if (playerKey) {
    const found = entriesWithPos.find((e) => e.playerKey === playerKey);
    if (found) myEntry = found;
  }

  return { entries, myEntry, totalCount };
}

export async function listGazyavaLeaderboard(
  mode: GazyavaMode,
  limit = 50,
  playerKey?: string
): Promise<{
  entries: (GazyavaScoreRecord & { position: number })[];
  myEntry: (GazyavaScoreRecord & { position: number }) | null;
  totalCount: number;
}> {
  const sb = supabaseClient();
  if (sb) {
    try {
      const cap = Math.min(Math.max(limit, 1), 100);

      // 1. Total count
      const countRes = await sb
        .from("kaplao_gazyava_scores")
        .select("*", { count: "exact", head: true })
        .eq("mode", mode);

      if (countRes.error) {
        if (isMissingRelationError(countRes.error)) {
          return listScoresFromFile(mode, limit, playerKey);
        }
        throw new Error(countRes.error.message);
      }
      const totalCount = countRes.count ?? 0;

      // 2. Top entries
      const topRes = await sb
        .from("kaplao_gazyava_scores")
        .select("*")
        .eq("mode", mode)
        .order("score", { ascending: false })
        .order("updated_at", { ascending: true })
        .limit(cap);

      if (topRes.error) {
        if (isMissingRelationError(topRes.error)) {
          return listScoresFromFile(mode, limit, playerKey);
        }
        throw new Error(topRes.error.message);
      }

      const entries = (topRes.data || []).map((row, idx) => ({
        ...rowToScoreRecord(row),
        position: idx + 1,
      }));

      // 3. myEntry calculation
      let myEntry: (GazyavaScoreRecord & { position: number }) | null = null;
      if (playerKey) {
        const found = entries.find((e) => e.playerKey === playerKey);
        if (found) {
          myEntry = found;
        } else {
          const myRes = await sb
            .from("kaplao_gazyava_scores")
            .select("*")
            .eq("mode", mode)
            .eq("player_key", playerKey)
            .maybeSingle();

          if (myRes.data) {
            const myRecord = rowToScoreRecord(myRes.data);
            const betterRes = await sb
              .from("kaplao_gazyava_scores")
              .select("*", { count: "exact", head: true })
              .eq("mode", mode)
              .gt("score", myRecord.score);

            const tiesRes = await sb
              .from("kaplao_gazyava_scores")
              .select("*", { count: "exact", head: true })
              .eq("mode", mode)
              .eq("score", myRecord.score)
              .lt("updated_at", myRecord.updatedAt);

            const pos = (betterRes.count ?? 0) + (tiesRes.count ?? 0) + 1;
            myEntry = { ...myRecord, position: pos };
          }
        }
      }

      return { entries, myEntry, totalCount };
    } catch (err: any) {
      if (isMissingRelationError(err)) {
        return listScoresFromFile(mode, limit, playerKey);
      }
      throw err;
    }
  }

  return listScoresFromFile(mode, limit, playerKey);
}

export type SubmitGazyavaScoreInput = {
  mode: GazyavaAnyMode;
  playerKey: string;
  nickname: string;
  email?: string;
  isVerifiedAccount: boolean;
  score: number;
  durationSec: number;
  goldenSips?: number;
  combos?: number;
  maxNoise?: number;
  shopPurchases?: number;
  unflushedCount?: number;
  endingId?: string;
  endingTitle?: string;
  runLog?: unknown;
  logOnly?: boolean;
  runId?: string;
};

export async function submitGazyavaScore(input: SubmitGazyavaScoreInput): Promise<{
  runId: string;
  improved: boolean;
  placedOnBoard: boolean;
  entry: GazyavaScoreRecord | null;
  position: number;
  totalCount: number;
}> {
  const mode = input.mode;
  if (mode !== "classic" && mode !== "hardcore" && mode !== "tutorial") {
    throw new Error("Invalid mode: classic, hardcore or tutorial accepted.");
  }

  const score = Math.min(Math.max(Math.round(Number(input.score) || 0), 0), 25000);
  const durationSec = Math.min(Math.max(Math.round(Number(input.durationSec) || 0), 0), 900);
  const goldenSips = Math.min(Math.max(Math.round(Number(input.goldenSips) || 0), 0), 150);
  const combos = Math.min(Math.max(Math.round(Number(input.combos) || 0), 0), 80);
  const maxNoise = Math.min(Math.max(Math.round(Number(input.maxNoise) || 0), 0), 100);
  const shopPurchases = Math.min(Math.max(Math.round(Number(input.shopPurchases) || 0), 0), 30);
  const unflushedCount = Math.min(Math.max(Math.round(Number(input.unflushedCount) || 0), 0), 20);

  const rawEndingId = String(input.endingId || "").trim();
  const endingId = ALLOWED_ENDING_IDS.has(rawEndingId) ? rawEndingId : "dawn_win";
  const endingTitle = String(input.endingTitle || "").trim().slice(0, 60);

  const rank = computeGazyavaRank(score);
  const rawNick = sanitizeGazyavaNickname(input.nickname);
  const nickname = rawNick || (input.logOnly ? "Гость (без ника)" : "Вась");
  const playerKey = String(input.playerKey || "").trim();
  const email = input.email ? input.email.trim().toLowerCase() : undefined;
  const isVerifiedAccount = Boolean(input.isVerifiedAccount);

  // 2. Compute audit
  let auditStatus: AuditStatus = "clean";
  let auditFlags: string[] = [];
  let recomputedScore: number | null = null;
  let sanitizedRunLog: ReturnType<typeof sanitizeRunLog>;

  if (mode === "tutorial") {
    auditStatus = "unverified";
    auditFlags = [];
    recomputedScore = null;
    sanitizedRunLog = sanitizeRunLog(input.runLog);
  } else {
    const audit = auditGazyavaRun({
      mode: mode as "classic" | "hardcore",
      claimedScore: score,
      durationSec,
      endingId,
      goldenSips,
      combos,
      shopPurchases,
      unflushedCount,
      runLog: input.runLog,
    });
    auditStatus = audit.auditStatus;
    auditFlags = audit.auditFlags;
    recomputedScore = audit.recomputedScore;
    sanitizedRunLog = audit.sanitizedRunLog;
  }

  // Ensure summary has eventCount for lightning-fast listings
  sanitizedRunLog.summary = {
    ...sanitizedRunLog.summary,
    eventCount: sanitizedRunLog.events.length,
  };

  // 3. Determine eligibility for the public leaderboard
  const eligibleForBoard =
    !input.logOnly &&
    (mode === "classic" || mode === "hardcore") &&
    score >= 1 &&
    durationSec >= 8 &&
    nickname.length >= 2;

  // 4. Assign effective run ID
  let effectiveRunId =
    input.runId && isValidUuid(input.runId) ? input.runId : newId();
  let existingOwnRun = false;

  let improved = false;
  let placedOnBoard = false;
  let achievedPosition: number | null = null;
  let linkedScoreId: string | null = null;
  let returnedEntry: GazyavaScoreRecord | null = null;
  let position = 0;
  let totalCount = 0;
  let isSameBestRun = false;

  const sb = supabaseClient();
  if (sb) {
    try {
      if (input.runId && isValidUuid(input.runId)) {
        const ownershipRes = await sb
          .from("kaplao_gazyava_runs")
          .select("id, player_key")
          .eq("id", effectiveRunId)
          .maybeSingle();

        if (ownershipRes.error) {
          if (isMissingRelationError(ownershipRes.error)) {
            const fileRuns = await readFileRuns();
            const existingFileRun = fileRuns.runs.find((r) => r.id === effectiveRunId);
            if (existingFileRun) {
              if (existingFileRun.player_key !== playerKey) {
                effectiveRunId = newId();
              } else {
                existingOwnRun = true;
              }
            }
          } else {
            throw ownershipRes.error;
          }
        } else if (ownershipRes.data) {
          if (ownershipRes.data.player_key !== playerKey) {
            effectiveRunId = newId();
          } else {
            existingOwnRun = true;
          }
        }
      }

      if (eligibleForBoard) {
        const boardMode = mode as GazyavaMode;
        const existingRes = await sb
          .from("kaplao_gazyava_scores")
          .select("*")
          .eq("mode", boardMode)
          .eq("player_key", playerKey)
          .maybeSingle();

        if (existingRes.error) throw existingRes.error;

        const existing = existingRes.data ? rowToScoreRecord(existingRes.data) : null;

        if (existing && existing.score >= score) {
          // Did not beat personal best
          if (
            existing.nickname !== nickname ||
            existing.isVerifiedAccount !== isVerifiedAccount ||
            (email && !existing.email)
          ) {
            const updatePayload: Record<string, unknown> = {
              nickname,
              is_verified_account: isVerifiedAccount,
            };
            if (email) updatePayload.email = email;
            await sb
              .from("kaplao_gazyava_scores")
              .update(updatePayload)
              .eq("id", existing.id);
            existing.nickname = nickname;
            existing.isVerifiedAccount = isVerifiedAccount;
            if (email) existing.email = email;
          }

          const totalCountRes = await sb
            .from("kaplao_gazyava_scores")
            .select("*", { count: "exact", head: true })
            .eq("mode", boardMode);

          const betterRes = await sb
            .from("kaplao_gazyava_scores")
            .select("*", { count: "exact", head: true })
            .eq("mode", boardMode)
            .gt("score", existing.score);

          const tiesRes = await sb
            .from("kaplao_gazyava_scores")
            .select("*", { count: "exact", head: true })
            .eq("mode", boardMode)
            .eq("score", existing.score)
            .lt("updated_at", existing.updatedAt);

          position = (betterRes.count ?? 0) + (tiesRes.count ?? 0) + 1;
          totalCount = totalCountRes.count ?? 1;

          isSameBestRun = Boolean(existing.bestRunId && existing.bestRunId === effectiveRunId);
          improved = false;
          placedOnBoard = isSameBestRun;
          achievedPosition = isSameBestRun ? position : null;
          linkedScoreId = existing.id;
          returnedEntry = existing;
        } else {
          // Improved score or first score
          const now = new Date().toISOString();
          const savedRecord: GazyavaScoreRecord = {
            id: existing ? existing.id : newId(),
            mode: boardMode,
            playerKey,
            nickname,
            email,
            isVerifiedAccount,
            score,
            rank,
            endingId,
            endingTitle,
            durationSec,
            goldenSips,
            combos,
            maxNoise,
            shopPurchases,
            unflushedCount,
            bestRunId: effectiveRunId,
            auditStatus,
            auditFlags,
            recomputedScore,
            createdAt: existing ? existing.createdAt : now,
            updatedAt: now,
          };

          const dbPayload: Record<string, unknown> = {
            id: savedRecord.id,
            mode: savedRecord.mode,
            player_key: savedRecord.playerKey,
            nickname: savedRecord.nickname,
            email: savedRecord.email || null,
            is_verified_account: savedRecord.isVerifiedAccount,
            score: savedRecord.score,
            rank: savedRecord.rank,
            ending_id: savedRecord.endingId,
            ending_title: savedRecord.endingTitle,
            duration_sec: savedRecord.durationSec,
            golden_sips: savedRecord.goldenSips,
            combos: savedRecord.combos,
            max_noise: savedRecord.maxNoise,
            shop_purchases: savedRecord.shopPurchases,
            unflushed_count: savedRecord.unflushedCount,
            best_run_id: savedRecord.bestRunId,
            audit_status: savedRecord.auditStatus,
            audit_flags: savedRecord.auditFlags,
            recomputed_score: savedRecord.recomputedScore,
            created_at: savedRecord.createdAt,
            updated_at: savedRecord.updatedAt,
          };

          let saveError: any = null;
          if (existing) {
            const updateRes = await sb
              .from("kaplao_gazyava_scores")
              .update(dbPayload)
              .eq("id", existing.id);
            if (updateRes.error) saveError = updateRes.error;
          } else {
            const insertRes = await sb
              .from("kaplao_gazyava_scores")
              .insert(dbPayload);
            if (insertRes.error) saveError = insertRes.error;
          }

          if (saveError) {
            if (isMissingRelationError(saveError)) throw saveError;
            const msg = (saveError.message || "").toLowerCase();
            if (saveError.code === "42703" || msg.includes("column")) {
              const basePayload = { ...dbPayload };
              delete basePayload.best_run_id;
              delete basePayload.audit_status;
              delete basePayload.audit_flags;
              delete basePayload.recomputed_score;
              if (existing) {
                const retryRes = await sb
                  .from("kaplao_gazyava_scores")
                  .update(basePayload)
                  .eq("id", existing.id);
                if (retryRes.error) throw retryRes.error;
              } else {
                const retryRes = await sb
                  .from("kaplao_gazyava_scores")
                  .insert(basePayload);
                if (retryRes.error) throw retryRes.error;
              }
              saveError = null;
            } else {
              throw new Error(saveError.message);
            }
          }

          const totalCountRes = await sb
            .from("kaplao_gazyava_scores")
            .select("*", { count: "exact", head: true })
            .eq("mode", boardMode);

          const betterRes = await sb
            .from("kaplao_gazyava_scores")
            .select("*", { count: "exact", head: true })
            .eq("mode", boardMode)
            .gt("score", savedRecord.score);

          const tiesRes = await sb
            .from("kaplao_gazyava_scores")
            .select("*", { count: "exact", head: true })
            .eq("mode", boardMode)
            .eq("score", savedRecord.score)
            .lt("updated_at", savedRecord.updatedAt);

          position = (betterRes.count ?? 0) + (tiesRes.count ?? 0) + 1;
          totalCount = totalCountRes.count ?? 1;

          improved = true;
          placedOnBoard = true;
          achievedPosition = position;
          linkedScoreId = savedRecord.id;
          returnedEntry = savedRecord;
        }
      }

      // 6. Record or update run in kaplao_gazyava_runs
      let runRowUpdated = false;
      if (existingOwnRun) {
        const updateRunPayload: Record<string, unknown> = isSameBestRun
          ? {
              nickname,
              is_verified_account: isVerifiedAccount,
              placed_on_board: true,
            }
          : {
              nickname,
              score,
              rank,
              ending_id: endingId,
              ending_title: endingTitle,
              duration_sec: durationSec,
              golden_sips: goldenSips,
              combos,
              max_noise: maxNoise,
              shop_purchases: shopPurchases,
              unflushed_count: unflushedCount,
              score_id: linkedScoreId || null,
              placed_on_board: placedOnBoard,
              achieved_position: achievedPosition,
              audit_status: auditStatus,
              audit_flags: auditFlags,
              recomputed_score: recomputedScore,
              summary: sanitizedRunLog.summary,
              events: sanitizedRunLog.events,
              is_verified_account: isVerifiedAccount,
            };
        if (email) updateRunPayload.email = email;

        const updateRunRes = await sb
          .from("kaplao_gazyava_runs")
          .update(updateRunPayload)
          .eq("id", effectiveRunId);

        if (!updateRunRes.error) {
          runRowUpdated = true;
        }
      }

      if (!runRowUpdated) {
        const insertRunPayload: GazyavaRunDbRow = {
          id: effectiveRunId,
          mode,
          player_key: playerKey,
          nickname,
          email: email || null,
          is_verified_account: isVerifiedAccount,
          score,
          rank,
          ending_id: endingId,
          ending_title: endingTitle,
          duration_sec: durationSec,
          golden_sips: goldenSips,
          combos,
          max_noise: maxNoise,
          shop_purchases: shopPurchases,
          unflushed_count: unflushedCount,
          score_id: linkedScoreId || null,
          placed_on_board: placedOnBoard,
          achieved_position: achievedPosition,
          audit_status: auditStatus,
          audit_flags: auditFlags,
          recomputed_score: recomputedScore,
          summary: sanitizedRunLog.summary,
          events: sanitizedRunLog.events,
          created_at: new Date().toISOString(),
        };

        const insRes = await sb.from("kaplao_gazyava_runs").insert(insertRunPayload);
        if (insRes.error) {
          if (isMissingRelationError(insRes.error)) {
            await saveRunToFile(insertRunPayload);
          } else {
            console.error("[gazyava-leaderboard] insert run error", insRes.error);
          }
        }
      }

      // Legacy run logs sync for backwards compatibility
      if (linkedScoreId && placedOnBoard && (mode === "classic" || mode === "hardcore")) {
        try {
          await sb.from("kaplao_gazyava_run_logs").upsert(
            {
              score_id: linkedScoreId,
              mode,
              player_key: playerKey,
              nickname,
              email: email || null,
              claimed_score: score,
              recomputed_score: recomputedScore ?? score,
              audit_status: auditStatus,
              audit_flags: auditFlags,
              summary: sanitizedRunLog.summary,
              events: sanitizedRunLog.events,
            },
            { onConflict: "score_id" }
          );
        } catch {}
      }

      return {
        runId: effectiveRunId,
        improved,
        placedOnBoard,
        entry: returnedEntry,
        position,
        totalCount,
      };
    } catch (err: any) {
      if (!isMissingRelationError(err)) {
        console.error("[gazyava-leaderboard] submit error", err);
        throw err;
      }
    }
  }

  // File storage fallback
  if (input.runId && isValidUuid(input.runId)) {
    const fileRuns = await readFileRuns();
    const existingFileRun = fileRuns.runs.find((r) => r.id === effectiveRunId);
    if (existingFileRun && existingFileRun.player_key !== playerKey) {
      effectiveRunId = newId();
    }
  }

  const file = await readFileScores();
  if (eligibleForBoard) {
    const boardMode = mode as GazyavaMode;
    const existingIdx = file.scores.findIndex((s) => s.mode === boardMode && s.playerKey === playerKey);

    if (existingIdx >= 0) {
      const existing = file.scores[existingIdx];
      if (existing.score >= score) {
        if (
          existing.nickname !== nickname ||
          existing.isVerifiedAccount !== isVerifiedAccount ||
          (email && !existing.email)
        ) {
          existing.nickname = nickname;
          existing.isVerifiedAccount = isVerifiedAccount;
          if (email) existing.email = email;
          await writeFileScores(file);
        }
        const sorted = file.scores
          .filter((s) => s.mode === boardMode)
          .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.updatedAt.localeCompare(b.updatedAt)));
        position = sorted.findIndex((s) => s.id === existing.id) + 1;
        totalCount = sorted.length;
        isSameBestRun = Boolean(existing.bestRunId && existing.bestRunId === effectiveRunId);
        improved = false;
        placedOnBoard = isSameBestRun;
        achievedPosition = isSameBestRun ? position : null;
        linkedScoreId = existing.id;
        returnedEntry = existing;
      } else {
        const now = new Date().toISOString();
        existing.nickname = nickname;
        if (email) existing.email = email;
        existing.isVerifiedAccount = isVerifiedAccount;
        existing.score = score;
        existing.rank = rank;
        existing.endingId = endingId;
        existing.endingTitle = endingTitle;
        existing.durationSec = durationSec;
        existing.goldenSips = goldenSips;
        existing.combos = combos;
        existing.maxNoise = maxNoise;
        existing.shopPurchases = shopPurchases;
        existing.unflushedCount = unflushedCount;
        existing.bestRunId = effectiveRunId;
        existing.auditStatus = auditStatus;
        existing.auditFlags = auditFlags;
        existing.recomputedScore = recomputedScore;
        existing.updatedAt = now;

        await writeFileScores(file);

        const sorted = file.scores
          .filter((s) => s.mode === boardMode)
          .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.updatedAt.localeCompare(b.updatedAt)));
        position = sorted.findIndex((s) => s.id === existing.id) + 1;
        totalCount = sorted.length;
        improved = true;
        placedOnBoard = true;
        achievedPosition = position;
        linkedScoreId = existing.id;
        returnedEntry = existing;
      }
    } else {
      const now = new Date().toISOString();
      const newRecord: GazyavaScoreRecord = {
        id: newId(),
        mode: boardMode,
        playerKey,
        nickname,
        email,
        isVerifiedAccount,
        score,
        rank,
        endingId,
        endingTitle,
        durationSec,
        goldenSips,
        combos,
        maxNoise,
        shopPurchases,
        unflushedCount,
        bestRunId: effectiveRunId,
        auditStatus,
        auditFlags,
        recomputedScore,
        createdAt: now,
        updatedAt: now,
      };

      file.scores.push(newRecord);
      await writeFileScores(file);

      const sorted = file.scores
        .filter((s) => s.mode === boardMode)
        .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.updatedAt.localeCompare(b.updatedAt)));
      position = sorted.findIndex((s) => s.id === newRecord.id) + 1;
      totalCount = sorted.length;
      improved = true;
      placedOnBoard = true;
      achievedPosition = position;
      linkedScoreId = newRecord.id;
      returnedEntry = newRecord;
    }
  }

  // Save run to local file runs
  const runPayload: GazyavaRunDbRow = {
    id: effectiveRunId,
    mode,
    player_key: playerKey,
    nickname,
    email: email || null,
    is_verified_account: isVerifiedAccount,
    score,
    rank,
    ending_id: endingId,
    ending_title: endingTitle,
    duration_sec: durationSec,
    golden_sips: goldenSips,
    combos,
    max_noise: maxNoise,
    shop_purchases: shopPurchases,
    unflushed_count: unflushedCount,
    score_id: linkedScoreId || null,
    placed_on_board: placedOnBoard,
    achieved_position: achievedPosition,
    audit_status: auditStatus,
    audit_flags: auditFlags,
    recomputed_score: recomputedScore,
    summary: sanitizedRunLog.summary,
    events: sanitizedRunLog.events,
    created_at: new Date().toISOString(),
  };

  if (isSameBestRun) {
    const currentRuns = await readFileRuns();
    const existingRun = currentRuns.runs.find(
      (r) => r.id === effectiveRunId && r.player_key === playerKey
    );
    if (existingRun) {
      existingRun.nickname = nickname;
      if (email) existingRun.email = email;
      existingRun.is_verified_account = isVerifiedAccount;
      existingRun.placed_on_board = true;
      await writeFileRuns(currentRuns);
    } else {
      await saveRunToFile(runPayload);
    }
  } else {
    await saveRunToFile(runPayload);
  }

  if (linkedScoreId && placedOnBoard && (mode === "classic" || mode === "hardcore")) {
    await saveRunLogToFile({
      scoreId: linkedScoreId,
      runId: effectiveRunId,
      mode,
      playerKey,
      nickname,
      email,
      claimedScore: score,
      recomputedScore,
      auditStatus,
      auditFlags,
      summary: sanitizedRunLog.summary,
      events: sanitizedRunLog.events,
      createdAt: runPayload.created_at,
      updatedAt: runPayload.created_at,
    });
  }

  return {
    runId: effectiveRunId,
    improved,
    placedOnBoard,
    entry: returnedEntry,
    position,
    totalCount,
  };
}

async function listRunsFromFile(
  mode: "all" | GazyavaAnyMode,
  audit: "all" | "suspicious" | "active",
  limit = 200
): Promise<GazyavaRunListItem[]> {
  const fileRuns = await readFileRuns();
  const fileScores = await readFileScores();

  let runs = [...fileRuns.runs].sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (mode !== "all") {
    runs = runs.filter((r) => r.mode === mode);
  }
  if (audit === "suspicious") {
    runs = runs.filter((r) => r.audit_status === "suspicious");
  }
  runs = runs.slice(0, limit);

  const classicScores = fileScores.scores
    .filter((s) => s.mode === "classic")
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.updatedAt.localeCompare(b.updatedAt)));

  const hardcoreScores = fileScores.scores
    .filter((s) => s.mode === "hardcore")
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.updatedAt.localeCompare(b.updatedAt)));

  const scoreRankById = new Map<string, { position: number; bestRunId: string | null; score: number }>();
  const playerRankByModeKey = new Map<string, number>();

  classicScores.forEach((row, idx) => {
    const pos = idx + 1;
    scoreRankById.set(row.id, { position: pos, bestRunId: row.bestRunId || null, score: row.score });
    playerRankByModeKey.set(`classic:${row.playerKey}`, pos);
  });

  hardcoreScores.forEach((row, idx) => {
    const pos = idx + 1;
    scoreRankById.set(row.id, { position: pos, bestRunId: row.bestRunId || null, score: row.score });
    playerRankByModeKey.set(`hardcore:${row.playerKey}`, pos);
  });

  const items: GazyavaRunListItem[] = [];

  for (const run of runs) {
    const runMode = run.mode;
    const playerKey = run.player_key;
    const score = Number(run.score) || 0;
    const durationSec = Number(run.duration_sec) || 0;
    const nickname = run.nickname || "Гость";
    const placedOnBoard = Boolean(run.placed_on_board);
    const scoreId = run.score_id || null;
    const achievedPosition = run.achieved_position != null ? Number(run.achieved_position) : null;
    const auditStatus = (run.audit_status === "suspicious"
      ? "suspicious"
      : run.audit_status === "clean"
      ? "clean"
      : "unverified") as AuditStatus;
    const summary = run.summary && typeof run.summary === "object" ? run.summary : {};
    const eventCount = typeof summary.eventCount === "number" ? summary.eventCount : (Array.isArray(run.events) ? run.events.length : 0);

    let boardState: GazyavaRunBoardState;
    let currentPosition: number | null = null;
    let playerCurrentPosition: number | null = null;

    const playerLiveRank = playerRankByModeKey.get(`${runMode}:${playerKey}`) ?? null;

    if (runMode === "tutorial") {
      boardState = "tutorial";
      currentPosition = null;
      playerCurrentPosition = null;
    } else if (durationSec < 8 || score < 1) {
      boardState = "too_short";
      currentPosition = null;
      playerCurrentPosition = null;
    } else if (!placedOnBoard && nickname === "Гость (без ника)") {
      boardState = "guest_unsubmitted";
      currentPosition = null;
      playerCurrentPosition = null;
    } else if (!placedOnBoard) {
      boardState = "not_pb";
      currentPosition = null;
      playerCurrentPosition = playerLiveRank;
    } else {
      const live = scoreId ? scoreRankById.get(scoreId) : undefined;
      if (!live) {
        boardState = "removed";
        currentPosition = null;
        playerCurrentPosition = null;
      } else if (live.bestRunId === run.id || (!live.bestRunId && live.score === score)) {
        boardState = "active";
        currentPosition = live.position;
        playerCurrentPosition = live.position;
      } else {
        boardState = "superseded";
        currentPosition = null;
        playerCurrentPosition = live.position;
      }
    }

    if (audit === "suspicious" && auditStatus !== "suspicious") continue;
    if (audit === "active" && boardState !== "active") continue;

    items.push({
      id: run.id,
      mode: runMode,
      playerKey,
      nickname,
      email: run.email || undefined,
      isVerifiedAccount: Boolean(run.is_verified_account),
      score,
      rank: run.rank || computeGazyavaRank(score),
      endingId: run.ending_id || "dawn_win",
      endingTitle: run.ending_title || "",
      durationSec,
      goldenSips: Number(run.golden_sips) || 0,
      combos: Number(run.combos) || 0,
      maxNoise: Number(run.max_noise) || 0,
      shopPurchases: Number(run.shop_purchases) || 0,
      unflushedCount: Number(run.unflushed_count) || 0,
      scoreId,
      placedOnBoard,
      achievedPosition,
      auditStatus,
      auditFlags: Array.isArray(run.audit_flags) ? run.audit_flags : [],
      recomputedScore: run.recomputed_score != null ? Number(run.recomputed_score) : null,
      summary,
      eventCount,
      createdAt: run.created_at,
      currentPosition,
      playerCurrentPosition,
      boardState,
    });
  }

  return items;
}

export async function listAllGazyavaRuns(options: {
  mode?: "all" | GazyavaAnyMode;
  audit?: "all" | "suspicious" | "active";
  limit?: number;
}): Promise<GazyavaRunListItem[]> {
  const modeOpt = options.mode || "all";
  const auditOpt = options.audit || "all";
  const limit = Math.min(Math.max(Number(options.limit) || 200, 1), 500);

  const sb = supabaseClient();
  if (sb) {
    try {
      let runsQuery = sb
        .from("kaplao_gazyava_runs")
        .select(
          "id, mode, player_key, nickname, email, is_verified_account, score, rank, ending_id, ending_title, duration_sec, golden_sips, combos, max_noise, shop_purchases, unflushed_count, score_id, placed_on_board, achieved_position, audit_status, audit_flags, recomputed_score, summary, created_at"
        );

      if (modeOpt !== "all") {
        runsQuery = runsQuery.eq("mode", modeOpt);
      }
      if (auditOpt === "suspicious") {
        runsQuery = runsQuery.eq("audit_status", "suspicious");
      }

      runsQuery = runsQuery
        .order("created_at", { ascending: false })
        .limit(limit);

      const runsRes = await runsQuery;
      if (runsRes.error) {
        if (isMissingRelationError(runsRes.error)) {
          return listRunsFromFile(modeOpt, auditOpt, limit);
        }
        throw new Error(runsRes.error.message);
      }

      const rawRuns = runsRes.data || [];

      let scoresRes = await sb
        .from("kaplao_gazyava_scores")
        .select("id, mode, player_key, score, best_run_id, updated_at");

      if (scoresRes.error) {
        const fallbackRes = await sb
          .from("kaplao_gazyava_scores")
          .select("id, mode, player_key, score, updated_at");
        if (fallbackRes.error) {
          if (isMissingRelationError(fallbackRes.error)) {
            return listRunsFromFile(modeOpt, auditOpt, limit);
          }
          throw new Error(fallbackRes.error.message);
        }
        scoresRes = { data: fallbackRes.data, error: null } as any;
      }

      const rawScores = scoresRes.data || [];

      const classicScores = rawScores
        .filter((s: any) => s.mode === "classic")
        .sort((a: any, b: any) => (b.score !== a.score ? b.score - a.score : a.updated_at.localeCompare(b.updated_at)));

      const hardcoreScores = rawScores
        .filter((s: any) => s.mode === "hardcore")
        .sort((a: any, b: any) => (b.score !== a.score ? b.score - a.score : a.updated_at.localeCompare(b.updated_at)));

      const scoreRankById = new Map<string, { position: number; bestRunId: string | null; score: number }>();
      const playerRankByModeKey = new Map<string, number>();

      classicScores.forEach((row: any, idx: number) => {
        const pos = idx + 1;
        scoreRankById.set(row.id, { position: pos, bestRunId: row.best_run_id || null, score: Number(row.score) });
        playerRankByModeKey.set(`classic:${row.player_key}`, pos);
      });

      hardcoreScores.forEach((row: any, idx: number) => {
        const pos = idx + 1;
        scoreRankById.set(row.id, { position: pos, bestRunId: row.best_run_id || null, score: Number(row.score) });
        playerRankByModeKey.set(`hardcore:${row.player_key}`, pos);
      });

      const items: GazyavaRunListItem[] = [];
      for (const run of rawRuns) {
        const runMode = run.mode as GazyavaAnyMode;
        const playerKey = run.player_key;
        const score = Number(run.score) || 0;
        const durationSec = Number(run.duration_sec) || 0;
        const nickname = run.nickname || "Гость";
        const placedOnBoard = Boolean(run.placed_on_board);
        const scoreId = run.score_id || null;
        const achievedPosition = run.achieved_position != null ? Number(run.achieved_position) : null;
        const auditStatus = (run.audit_status === "suspicious"
          ? "suspicious"
          : run.audit_status === "clean"
          ? "clean"
          : "unverified") as AuditStatus;
        const summary = run.summary && typeof run.summary === "object" ? run.summary : {};
        const eventCount = typeof summary.eventCount === "number" ? summary.eventCount : 0;

        let boardState: GazyavaRunBoardState;
        let currentPosition: number | null = null;
        let playerCurrentPosition: number | null = null;

        const playerLiveRank = playerRankByModeKey.get(`${runMode}:${playerKey}`) ?? null;

        if (runMode === "tutorial") {
          boardState = "tutorial";
          currentPosition = null;
          playerCurrentPosition = null;
        } else if (durationSec < 8 || score < 1) {
          boardState = "too_short";
          currentPosition = null;
          playerCurrentPosition = null;
        } else if (!placedOnBoard && nickname === "Гость (без ника)") {
          boardState = "guest_unsubmitted";
          currentPosition = null;
          playerCurrentPosition = null;
        } else if (!placedOnBoard) {
          boardState = "not_pb";
          currentPosition = null;
          playerCurrentPosition = playerLiveRank;
        } else {
          const live = scoreId ? scoreRankById.get(scoreId) : undefined;
          if (!live) {
            boardState = "removed";
            currentPosition = null;
            playerCurrentPosition = null;
          } else if (live.bestRunId === run.id || (!live.bestRunId && live.score === score)) {
            boardState = "active";
            currentPosition = live.position;
            playerCurrentPosition = live.position;
          } else {
            boardState = "superseded";
            currentPosition = null;
            playerCurrentPosition = live.position;
          }
        }

        if (auditOpt === "suspicious" && auditStatus !== "suspicious") continue;
        if (auditOpt === "active" && boardState !== "active") continue;

        items.push({
          id: run.id,
          mode: runMode,
          playerKey,
          nickname,
          email: run.email || undefined,
          isVerifiedAccount: Boolean(run.is_verified_account),
          score,
          rank: run.rank || computeGazyavaRank(score),
          endingId: run.ending_id || "dawn_win",
          endingTitle: run.ending_title || "",
          durationSec,
          goldenSips: Number(run.golden_sips) || 0,
          combos: Number(run.combos) || 0,
          maxNoise: Number(run.max_noise) || 0,
          shopPurchases: Number(run.shop_purchases) || 0,
          unflushedCount: Number(run.unflushed_count) || 0,
          scoreId,
          placedOnBoard,
          achievedPosition,
          auditStatus,
          auditFlags: Array.isArray(run.audit_flags) ? (run.audit_flags as string[]) : [],
          recomputedScore: run.recomputed_score != null ? Number(run.recomputed_score) : null,
          summary,
          eventCount,
          createdAt: run.created_at,
          currentPosition,
          playerCurrentPosition,
          boardState,
        });
      }

      return items;
    } catch (err: any) {
      if (isMissingRelationError(err)) {
        return listRunsFromFile(modeOpt, auditOpt, limit);
      }
      throw err;
    }
  }

  return listRunsFromFile(modeOpt, auditOpt, limit);
}

export async function getGazyavaRunById(runId: string): Promise<GazyavaRunLogRecord | null> {
  if (!runId) return null;
  const sb = supabaseClient();
  if (sb) {
    try {
      const res = await sb
        .from("kaplao_gazyava_runs")
        .select("*")
        .eq("id", runId)
        .maybeSingle();

      if (res.error) {
        if (isMissingRelationError(res.error)) {
          return readRunFromFile(runId);
        }
        throw new Error(res.error.message);
      }

      if (res.data) {
        const row = res.data;
        return {
          id: row.id,
          runId: row.id,
          scoreId: row.score_id || null,
          mode: row.mode as GazyavaAnyMode,
          playerKey: row.player_key,
          nickname: row.nickname,
          email: row.email || undefined,
          score: Number(row.score) || 0,
          claimedScore: Number(row.score) || 0,
          recomputedScore: row.recomputed_score != null ? Number(row.recomputed_score) : null,
          auditStatus: (row.audit_status === "suspicious"
            ? "suspicious"
            : row.audit_status === "clean"
            ? "clean"
            : "unverified") as AuditStatus,
          auditFlags: Array.isArray(row.audit_flags) ? (row.audit_flags as string[]) : [],
          summary: row.summary && typeof row.summary === "object" ? row.summary : {},
          events: Array.isArray(row.events) ? row.events : [],
          achievedPosition: row.achieved_position != null ? Number(row.achieved_position) : null,
          placedOnBoard: Boolean(row.placed_on_board),
          durationSec: Number(row.duration_sec) || 0,
          rank: row.rank || computeGazyavaRank(Number(row.score) || 0),
          endingId: row.ending_id || "dawn_win",
          endingTitle: row.ending_title || "",
          createdAt: row.created_at,
          updatedAt: row.created_at,
        };
      }
      return null;
    } catch (err: any) {
      if (isMissingRelationError(err)) {
        return readRunFromFile(runId);
      }
      throw err;
    }
  }

  return readRunFromFile(runId);
}

export async function getGazyavaRunLog(scoreId: string): Promise<GazyavaRunLogRecord | null> {
  if (!scoreId) return null;
  const sb = supabaseClient();
  if (sb) {
    try {
      const res = await sb
        .from("kaplao_gazyava_run_logs")
        .select("*")
        .eq("score_id", scoreId)
        .maybeSingle();

      if (res.error) {
        if (isMissingRelationError(res.error)) {
          return readRunLogFromFile(scoreId);
        }
        throw new Error(res.error.message);
      }

      if (res.data) {
        return {
          id: res.data.score_id,
          runId: res.data.score_id,
          scoreId: res.data.score_id,
          mode: res.data.mode as GazyavaMode,
          playerKey: res.data.player_key,
          nickname: res.data.nickname,
          email: res.data.email || undefined,
          score: Number(res.data.claimed_score) || 0,
          claimedScore: Number(res.data.claimed_score) || 0,
          recomputedScore: Number(res.data.recomputed_score) || 0,
          auditStatus: (res.data.audit_status === "suspicious"
            ? "suspicious"
            : res.data.audit_status === "clean"
            ? "clean"
            : "unverified") as AuditStatus,
          auditFlags: Array.isArray(res.data.audit_flags) ? (res.data.audit_flags as string[]) : [],
          summary: res.data.summary && typeof res.data.summary === "object" ? res.data.summary : {},
          events: Array.isArray(res.data.events) ? res.data.events : [],
          createdAt: res.data.created_at,
          updatedAt: res.data.updated_at,
        };
      }
      return null;
    } catch (err: any) {
      if (isMissingRelationError(err)) {
        return readRunLogFromFile(scoreId);
      }
      throw err;
    }
  }

  return readRunLogFromFile(scoreId);
}

export async function deleteGazyavaRun(runId: string, alsoRemoveFromBoard = false): Promise<boolean> {
  if (!runId) return false;

  const sb = supabaseClient();
  if (sb) {
    try {
      if (alsoRemoveFromBoard) {
        const runRes = await sb
          .from("kaplao_gazyava_runs")
          .select("score_id")
          .eq("id", runId)
          .maybeSingle();

        if (runRes.data?.score_id) {
          const scoreId = runRes.data.score_id;
          const scoreRes = await sb
            .from("kaplao_gazyava_scores")
            .select("best_run_id")
            .eq("id", scoreId)
            .maybeSingle();

          if (scoreRes.data && (!scoreRes.data.best_run_id || scoreRes.data.best_run_id === runId)) {
            await deleteGazyavaScore(scoreId);
          }
        }
      }

      const delRes = await sb.from("kaplao_gazyava_runs").delete().eq("id", runId);
      if (delRes.error && !isMissingRelationError(delRes.error)) {
        throw new Error(delRes.error.message);
      }
    } catch (err: any) {
      if (!isMissingRelationError(err)) {
        console.error("[gazyava-leaderboard] delete run error", err);
        throw err;
      }
    }
  }

  const file = await readFileRuns();
  const existing = file.runs.find((r) => r.id === runId);
  if (alsoRemoveFromBoard && existing?.score_id) {
    const scoresFile = await readFileScores();
    const score = scoresFile.scores.find((s) => s.id === existing.score_id);
    if (score && (!score.bestRunId || score.bestRunId === runId)) {
      await deleteGazyavaScore(existing.score_id);
    }
  }
  file.runs = file.runs.filter((r) => r.id !== runId);
  await writeFileRuns(file);

  return true;
}

export async function clearGazyavaRuns(mode: GazyavaAnyMode | "all"): Promise<number> {
  let count = 0;
  const sb = supabaseClient();
  if (sb) {
    try {
      let query = sb.from("kaplao_gazyava_runs").delete();
      if (mode !== "all") {
        query = query.eq("mode", mode);
      } else {
        query = query.neq("id", "00000000-0000-0000-0000-000000000000");
      }
      const res = await query;
      if (res.error && !isMissingRelationError(res.error)) {
        throw new Error(res.error.message);
      }
    } catch (err: any) {
      if (!isMissingRelationError(err)) {
        console.error("[gazyava-leaderboard] clear runs error", err);
        throw err;
      }
    }
  }

  const file = await readFileRuns();
  const before = file.runs.length;
  if (mode === "all") {
    file.runs = [];
  } else {
    file.runs = file.runs.filter((r) => r.mode !== mode);
  }
  count = before - file.runs.length;
  await writeFileRuns(file);

  return count;
}

export async function deleteGazyavaScore(id: string): Promise<boolean> {
  if (!id) return false;

  const sb = supabaseClient();
  if (sb) {
    try {
      const result = await sb.from("kaplao_gazyava_scores").delete().eq("id", id);
      if (result.error && !isMissingRelationError(result.error)) {
        throw new Error(result.error.message);
      }
    } catch (err: any) {
      if (!isMissingRelationError(err)) {
        console.error("[gazyava-leaderboard] delete error", err);
        throw err;
      }
    }
  }

  const runLogsData = await readFileRunLogs();
  if (runLogsData.logs[id]) {
    delete runLogsData.logs[id];
    await writeFileRunLogs(runLogsData);
  }

  const file = await readFileScores();
  const before = file.scores.length;
  file.scores = file.scores.filter((s) => s.id !== id);
  if (file.scores.length !== before) {
    await writeFileScores(file);
    return true;
  }

  return isSupabaseConfigured();
}

export async function clearGazyavaLeaderboard(mode: GazyavaMode | "all"): Promise<number> {
  let count = 0;
  const sb = supabaseClient();
  if (sb) {
    try {
      let query = sb.from("kaplao_gazyava_scores").delete();
      if (mode !== "all") {
        query = query.eq("mode", mode);
      } else {
        query = query.neq("id", "00000000-0000-0000-0000-000000000000");
      }
      const res = await query;
      if (res.error && !isMissingRelationError(res.error)) {
        throw new Error(res.error.message);
      }
    } catch (err: any) {
      if (!isMissingRelationError(err)) {
        console.error("[gazyava-leaderboard] clear error", err);
        throw err;
      }
    }
  }

  const runLogsData = await readFileRunLogs();
  if (mode === "all") {
    runLogsData.logs = {};
    await writeFileRunLogs(runLogsData);
  } else {
    let changed = false;
    for (const [key, val] of Object.entries(runLogsData.logs)) {
      if (val.mode === mode) {
        delete runLogsData.logs[key];
        changed = true;
      }
    }
    if (changed) {
      await writeFileRunLogs(runLogsData);
    }
  }

  const file = await readFileScores();
  const before = file.scores.length;
  if (mode === "all") {
    file.scores = [];
  } else {
    file.scores = file.scores.filter((s) => s.mode !== mode);
  }
  count = before - file.scores.length;
  if (count > 0 || mode === "all") {
    await writeFileScores(file);
  }

  return count;
}

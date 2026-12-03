import { createHash, randomUUID } from "crypto";
import { SignJWT, jwtVerify } from "jose";
import { getSupabase, isSupabaseConfigured } from "./supabase";
import { auditGazyavaRun, sanitizeRunLog } from "./gazyava-audit";
import { sanitizeGazyavaNickname, computeGazyavaRank } from "./gazyava-leaderboard";
import {
  evaluatePlayerEffort,
  detectAlternatingInput,
  type EffortFeatures,
} from "./gazyava-pvp-neural";

export type GazyavaLeague = {
  id: string;
  title: string;
  emoji: string;
};

export type PvpRatingRecord = {
  playerKey: string;
  nickname: string;
  isVerifiedAccount: boolean;
  elo: number;
  peakElo: number;
  placementsDone: number;
  rankedWins: number;
  rankedLosses: number;
  voidMatches: number;
  unrankedWins: number;
  unrankedLosses: number;
  cooldownUntil: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PvpQueueRow = {
  player_key: string;
  profile_id: string;
  nickname: string;
  is_verified_account: boolean;
  elo: number;
  placements_done: number;
  status: "waiting" | "claiming" | "matched";
  matched_match_id: string | null;
  joined_at: string;
  updated_at: string;
};

export type PvpMatchRecord = {
  id: string;
  matchKey: string | null;
  isRanked: boolean;
  status: "active" | "settled" | "void";
  roomCode: string;
  seed: number;
  voteSeed: number;
  mode: "pvp_classic" | "pvp_hardcore";
  variant: "dirty" | "clean";
  p1Key: string;
  p1Nick: string;
  p1Verified: boolean;
  p1EloBefore: number;
  p1EloAfter: number;
  p1EloDelta: number;
  p1Score: number;
  p1Ending: string | null;
  p1Duration: number;
  p1Effort: number | null;
  p1Features: EffortFeatures | Record<string, unknown> | null;
  p1Audit: string | null;
  p1Submitted: boolean;
  p1SubmittedAt: string | null;
  p1Outcome: string | null;
  p1RunLog?: unknown;
  p2Key: string;
  p2Nick: string;
  p2Verified: boolean;
  p2EloBefore: number;
  p2EloAfter: number;
  p2EloDelta: number;
  p2Score: number;
  p2Ending: string | null;
  p2Duration: number;
  p2Effort: number | null;
  p2Features: EffortFeatures | Record<string, unknown> | null;
  p2Audit: string | null;
  p2Submitted: boolean;
  p2SubmittedAt: string | null;
  p2Outcome: string | null;
  p2RunLog?: unknown;
  winnerKey: string | null;
  winReason: string | null;
  flags: string[];
  createdAt: string;
  settledAt: string | null;
};

export type RankedMatchTokenPayload = {
  matchId: string;
  playerKey: string;
  role: "p1" | "p2";
  roomCode: string;
  seed: number;
  voteSeed: number;
};

export type RankedLeaderboardEntry = {
  profileId: string;
  position: number | null;
  nickname: string;
  isVerifiedAccount: boolean;
  elo: number;
  peakElo: number;
  placementsDone: number;
  rankedWins: number;
  rankedLosses: number;
  rankedWinrate: number;
  league: GazyavaLeague;
};

export type PublicRecentMatch = {
  id: string;
  isRanked: boolean;
  difficulty: "classic" | "hardcore";
  variant: "dirty" | "clean";
  result: "W" | "L" | "D" | "V";
  myScore: number;
  oppScore: number;
  oppNick: string;
  oppProfileId: string | null;
  eloDelta: number;
  createdAt: string;
};

export type PublicPlayerProfile = {
  profileId: string;
  nickname: string;
  isVerifiedAccount: boolean;
  league: GazyavaLeague;
  elo: number;
  peakElo: number;
  placementsDone: number;
  rankedWins: number;
  rankedLosses: number;
  rankedWinrate: number;
  unrankedWins: number;
  unrankedLosses: number;
  unrankedWinrate: number;
  classicBest: { score: number; rank: string } | null;
  hardcoreBest: { score: number; rank: string } | null;
  recentMatches: PublicRecentMatch[];
};

const STARTING_ELO = 1200;
const QUEUE_TTL_MS = 15_000;
const PEER_WAIT_TIMEOUT_MS = 7_000;
const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const profileIdToPlayerKeyCache = new Map<string, string>();

export function makePublicProfileId(playerKey: string): string {
  const secret = process.env.JWT_SECRET || "dev";
  const digest = createHash("sha256")
    .update("gazyava_profile_v1:" + playerKey + ":" + secret)
    .digest("hex")
    .slice(0, 16);
  const pid = "p_" + digest;
  profileIdToPlayerKeyCache.set(pid, playerKey);
  return pid;
}

export function getGazyavaLeague(elo: number, placementsDone: number): GazyavaLeague {
  if (placementsDone < 3) {
    return { id: "unranked", title: "Калибровка", emoji: "🎯" };
  }
  if (elo < 1000) {
    return { id: "flat", title: "Выдохшийся", emoji: "🫠" };
  }
  if (elo < 1500) {
    return { id: "kiriki", title: "Кирикоед", emoji: "🚰" };
  }
  if (elo < 2000) {
    return { id: "vasya", title: "Ночной Вась", emoji: "🥤" };
  }
  if (elo < 2600) {
    return { id: "energy", title: "Энерго-Маньяк", emoji: "⚡" };
  }
  if (elo < 3200) {
    return { id: "ninja", title: "Ниндзя Хрущёвки", emoji: "🥷" };
  }
  if (elo < 3800) {
    return { id: "dragon", title: "Ледяной Дракон", emoji: "🐉" };
  }
  if (elo < 4000) {
    return { id: "lord", title: "Повелитель 03:17", emoji: "🔥" };
  }
  return { id: "absolute", title: "АБСОЛЮТ 03:17", emoji: "👑" };
}

function clampNum(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(Math.max(val, min), max);
}

export function computeRankedEloDelta(params: {
  myElo: number;
  oppElo: number;
  won: boolean;
  placementsDone: number;
  effortScore?: number;
  ignoreGapProtection?: boolean;
}): number {
  const myElo = clampNum(Math.round(params.myElo), 100, 6000);
  const oppElo = clampNum(Math.round(params.oppElo), 100, 6000);
  const won = Boolean(params.won);
  const placementsDone = Math.max(0, Math.round(params.placementsDone || 0));
  const effort = clampNum(params.effortScore ?? 0.5, 0, 1);

  const winnerElo = won ? myElo : oppElo;
  const loserElo = won ? oppElo : myElo;
  if (!params.ignoreGapProtection && winnerElo - loserElo >= 600) {
    return 0;
  }

  const expected = 1 / (1 + Math.pow(10, (oppElo - myElo) / 500));

  if (placementsDone < 3) {
    const kCal = 140;
    if (won) {
      const base = 2 * kCal * (1 - expected);
      const perfBonus = Math.round(effort * 75);
      const rawDelta = Math.max(1, Math.round(base + perfBonus));
      const nextElo = myElo >= 1850 ? clampNum(myElo + Math.round(48 * (1 - expected)), 100, 6000) : Math.min(1850, myElo + rawDelta);
      return nextElo - myElo;
    } else {
      const base = 2 * kCal * (0 - expected);
      const rawDelta = Math.min(-1, Math.round(base));
      const floor = Math.min(750, myElo);
      const nextElo = Math.max(floor, myElo + rawDelta);
      return nextElo - myElo;
    }
  }

  const k = 48;
  if (won) {
    const mWin = Math.max(0.18, 1 - Math.max(0, myElo - 1800) * 0.00037);
    const delta = Math.max(1, Math.round(k * (1 - expected) * mWin));
    return clampNum(myElo + delta, 100, 6000) - myElo;
  } else {
    const mLoss = 1 + Math.max(0, myElo - 2000) * 0.0006;
    const delta = Math.min(-1, Math.round(k * (0 - expected) * mLoss));
    return clampNum(myElo + delta, 100, 6000) - myElo;
  }
}

function jwtSecretBytes() {
  const secret = process.env.JWT_SECRET || "dev-only-kaplao-secret-change-me";
  return new TextEncoder().encode(secret);
}

export async function signRankedMatchToken(payload: RankedMatchTokenPayload): Promise<string> {
  return new SignJWT({
    kind: "gazyava_pvp_ranked",
    matchId: payload.matchId,
    playerKey: payload.playerKey,
    role: payload.role,
    roomCode: payload.roomCode,
    seed: payload.seed,
    voteSeed: payload.voteSeed,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.matchId)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(jwtSecretBytes());
}

export async function verifyRankedMatchToken(
  token: string
): Promise<RankedMatchTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, jwtSecretBytes());
    if (payload.kind !== "gazyava_pvp_ranked") return null;
    const matchId = String(payload.matchId || "");
    const playerKey = String(payload.playerKey || "");
    const role = payload.role === "p2" ? "p2" : payload.role === "p1" ? "p1" : null;
    const roomCode = String(payload.roomCode || "");
    const seed = Number(payload.seed);
    const voteSeed = Number(payload.voteSeed);
    if (!matchId || !playerKey || !role || !roomCode || !Number.isFinite(seed)) return null;
    return { matchId, playerKey, role, roomCode, seed, voteSeed: Number.isFinite(voteSeed) ? voteSeed : 1 };
  } catch {
    return null;
  }
}

function supabaseClient() {
  return isSupabaseConfigured() ? getSupabase() : null;
}

function isMissingRelationError(error: { message?: string; code?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  const msg = (error.message || "").toLowerCase();
  return msg.includes("does not exist") || msg.includes("could not find the table");
}

// ============================================================================
// File Storage Fallback (when Supabase tables are missing or unconfigured)
// ============================================================================

type FileFs = typeof import("fs/promises");
type FilePath = typeof import("path");

let memoryRatings: PvpRatingRecord[] | null = null;
let memoryQueue: PvpQueueRow[] | null = null;
let memoryMatches: PvpMatchRecord[] | null = null;

async function loadFs(): Promise<{ fs: FileFs; path: FilePath } | null> {
  try {
    const [fs, path] = await Promise.all([import("fs/promises"), import("path")]);
    return { fs, path };
  } catch {
    return null;
  }
}

async function readJsonFile<T>(filename: string, fallback: T): Promise<T> {
  const loaded = await loadFs();
  if (!loaded) return fallback;
  const { fs, path } = loaded;
  const dir = process.env.DATA_DIR || path.join(process.cwd(), "data");
  const file = path.join(dir, filename);
  try {
    await fs.mkdir(dir, { recursive: true });
    const raw = await fs.readFile(file, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function writeJsonFile<T>(filename: string, data: T): Promise<void> {
  const loaded = await loadFs();
  if (!loaded) return;
  const { fs, path } = loaded;
  const dir = process.env.DATA_DIR || path.join(process.cwd(), "data");
  const file = path.join(dir, filename);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(file, JSON.stringify(data, null, 2), "utf8");
}

async function getFileRatings(): Promise<PvpRatingRecord[]> {
  if (memoryRatings) return memoryRatings;
  const data = await readJsonFile<{ ratings: PvpRatingRecord[] }>("gazyava-pvp-ratings.json", { ratings: [] });
  memoryRatings = Array.isArray(data.ratings) ? data.ratings : [];
  return memoryRatings;
}

async function saveFileRatings(ratings: PvpRatingRecord[]): Promise<void> {
  memoryRatings = ratings;
  await writeJsonFile("gazyava-pvp-ratings.json", { ratings });
}

async function getFileQueue(): Promise<PvpQueueRow[]> {
  if (memoryQueue) return memoryQueue;
  const data = await readJsonFile<{ queue: PvpQueueRow[] }>("gazyava-pvp-queue.json", { queue: [] });
  memoryQueue = Array.isArray(data.queue) ? data.queue : [];
  return memoryQueue;
}

async function saveFileQueue(queue: PvpQueueRow[]): Promise<void> {
  memoryQueue = queue;
  await writeJsonFile("gazyava-pvp-queue.json", { queue });
}

async function getFileMatches(): Promise<PvpMatchRecord[]> {
  if (memoryMatches) return memoryMatches;
  const data = await readJsonFile<{ matches: PvpMatchRecord[] }>("gazyava-pvp-matches.json", { matches: [] });
  memoryMatches = Array.isArray(data.matches) ? data.matches : [];
  return memoryMatches;
}

async function saveFileMatches(matches: PvpMatchRecord[]): Promise<void> {
  memoryMatches = matches;
  await writeJsonFile("gazyava-pvp-matches.json", { matches });
}

// ============================================================================
// Row Mappers
// ============================================================================

function rowToRating(row: Record<string, any>): PvpRatingRecord {
  const playerKey = String(row.player_key || "");
  makePublicProfileId(playerKey);
  return {
    playerKey,
    nickname: String(row.nickname || "Вась"),
    isVerifiedAccount: Boolean(row.is_verified_account),
    elo: Number(row.elo) || STARTING_ELO,
    peakElo: Number(row.peak_elo ?? row.elo) || STARTING_ELO,
    placementsDone: Number(row.placements_done) || 0,
    rankedWins: Number(row.ranked_wins) || 0,
    rankedLosses: Number(row.ranked_losses) || 0,
    voidMatches: Number(row.void_matches) || 0,
    unrankedWins: Number(row.unranked_wins) || 0,
    unrankedLosses: Number(row.unranked_losses) || 0,
    cooldownUntil: row.cooldown_until ? String(row.cooldown_until) : null,
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

function cleanFeaturesForDisplay(raw: unknown): EffortFeatures | Record<string, unknown> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const copy = { ...(raw as Record<string, unknown>) };
  delete copy._pending;
  return Object.keys(copy).length > 0 ? copy : null;
}

function rowToMatch(row: Record<string, any>): PvpMatchRecord {
  const p1RunLogObj =
    row.p1_run_log && typeof row.p1_run_log === "object" && !Array.isArray(row.p1_run_log)
      ? (row.p1_run_log as Record<string, any>)
      : null;
  const p2RunLogObj =
    row.p2_run_log && typeof row.p2_run_log === "object" && !Array.isArray(row.p2_run_log)
      ? (row.p2_run_log as Record<string, any>)
      : null;
  const p1EloBefore = Number(row.p1_elo_before) || STARTING_ELO;
  const p1EloDelta = Number(row.p1_elo_delta) || 0;
  const p2EloBefore = Number(row.p2_elo_before) || STARTING_ELO;
  const p2EloDelta = Number(row.p2_elo_delta) || 0;

  return {
    id: String(row.id || ""),
    matchKey: row.match_key ? String(row.match_key) : null,
    isRanked: row.is_ranked !== false,
    status: (row.status === "settled" ? "settled" : row.status === "void" ? "void" : "active") as
      | "active"
      | "settled"
      | "void",
    roomCode: String(row.room_code || ""),
    seed: Number(row.seed) || 1,
    voteSeed: Number(row.vote_seed) || 1,
    mode: row.difficulty === "hardcore" ? "pvp_hardcore" : "pvp_classic",
    variant: row.variant === "clean" ? "clean" : "dirty",
    p1Key: String(row.p1_key || ""),
    p1Nick: String(row.p1_nick || "Вась"),
    p1Verified: Boolean(row.p1_verified),
    p1EloBefore,
    p1EloAfter:
      row.p1_elo_after != null
        ? Number(row.p1_elo_after)
        : clampNum(p1EloBefore + p1EloDelta, 100, 6000),
    p1EloDelta,
    p1Score: Number(row.p1_score) || 0,
    p1Ending: row.p1_ending_id ? String(row.p1_ending_id) : null,
    p1Duration: Number(row.p1_duration) || 0,
    p1Effort: row.p1_effort != null ? Number(row.p1_effort) : null,
    p1Features: cleanFeaturesForDisplay(row.p1_features),
    p1Audit: row.p1_audit ? String(row.p1_audit) : null,
    p1Submitted: Boolean(row.p1_submitted_at),
    p1SubmittedAt: row.p1_submitted_at ? String(row.p1_submitted_at) : null,
    p1Outcome: p1RunLogObj?.outcome ? String(p1RunLogObj.outcome) : null,
    p1RunLog: row.p1_run_log ?? undefined,
    p2Key: String(row.p2_key || ""),
    p2Nick: String(row.p2_nick || "Вась"),
    p2Verified: Boolean(row.p2_verified),
    p2EloBefore,
    p2EloAfter:
      row.p2_elo_after != null
        ? Number(row.p2_elo_after)
        : clampNum(p2EloBefore + p2EloDelta, 100, 6000),
    p2EloDelta,
    p2Score: Number(row.p2_score) || 0,
    p2Ending: row.p2_ending_id ? String(row.p2_ending_id) : null,
    p2Duration: Number(row.p2_duration) || 0,
    p2Effort: row.p2_effort != null ? Number(row.p2_effort) : null,
    p2Features: cleanFeaturesForDisplay(row.p2_features),
    p2Audit: row.p2_audit ? String(row.p2_audit) : null,
    p2Submitted: Boolean(row.p2_submitted_at),
    p2SubmittedAt: row.p2_submitted_at ? String(row.p2_submitted_at) : null,
    p2Outcome: p2RunLogObj?.outcome ? String(p2RunLogObj.outcome) : null,
    p2RunLog: row.p2_run_log ?? undefined,
    winnerKey: row.winner_key ? String(row.winner_key) : null,
    winReason: row.win_reason ? String(row.win_reason) : null,
    flags: Array.isArray(row.flags) ? row.flags.map(String) : [],
    createdAt: String(row.created_at || new Date().toISOString()),
    settledAt: row.settled_at ? String(row.settled_at) : null,
  };
}

// ============================================================================
// Rating Read/Upsert Helpers
// ============================================================================

async function getOrCreateRating(identity: {
  playerKey: string;
  nickname: string;
  isVerifiedAccount: boolean;
}): Promise<PvpRatingRecord> {
  const now = new Date().toISOString();
  const safeNick = sanitizeGazyavaNickname(identity.nickname) || "Вась";
  const profileId = makePublicProfileId(identity.playerKey);

  const sb = supabaseClient();
  if (sb) {
    try {
      const existingRes = await sb
        .from("kaplao_gazyava_pvp_ratings")
        .select("*")
        .eq("player_key", identity.playerKey)
        .maybeSingle();

      if (existingRes.error) {
        if (!isMissingRelationError(existingRes.error)) {
          throw new Error(existingRes.error.message);
        }
      } else if (existingRes.data) {
        const current = rowToRating(existingRes.data);
        if (
          current.nickname !== safeNick ||
          current.isVerifiedAccount !== identity.isVerifiedAccount
        ) {
          await sb
            .from("kaplao_gazyava_pvp_ratings")
            .update({
              nickname: safeNick,
              is_verified_account: identity.isVerifiedAccount,
              updated_at: now,
            })
            .eq("player_key", identity.playerKey);
          current.nickname = safeNick;
          current.isVerifiedAccount = identity.isVerifiedAccount;
        }
        return current;
      } else {
        const insertPayload = {
          player_key: identity.playerKey,
          profile_id: profileId,
          nickname: safeNick,
          email: identity.playerKey.startsWith("user:") ? identity.playerKey.slice(5) : null,
          is_verified_account: identity.isVerifiedAccount,
          elo: STARTING_ELO,
          peak_elo: STARTING_ELO,
          placements_done: 0,
          ranked_wins: 0,
          ranked_losses: 0,
          void_matches: 0,
          unranked_wins: 0,
          unranked_losses: 0,
          cooldown_until: null,
          created_at: now,
          updated_at: now,
        };
        const insRes = await sb
          .from("kaplao_gazyava_pvp_ratings")
          .insert(insertPayload)
          .select("*")
          .maybeSingle();
        if (!insRes.error && insRes.data) {
          return rowToRating(insRes.data);
        }
        if (insRes.error && !isMissingRelationError(insRes.error)) {
          // Concurrent insert race check
          const retry = await sb
            .from("kaplao_gazyava_pvp_ratings")
            .select("*")
            .eq("player_key", identity.playerKey)
            .maybeSingle();
          if (retry.data) return rowToRating(retry.data);
        }
      }
    } catch (err: any) {
      if (!isMissingRelationError(err)) {
        console.error("[gazyava-pvp] getOrCreateRating error", err);
      }
    }
  }

  // File fallback
  const list = await getFileRatings();
  const idx = list.findIndex((r) => r.playerKey === identity.playerKey);
  if (idx >= 0) {
    if (list[idx].nickname !== safeNick || list[idx].isVerifiedAccount !== identity.isVerifiedAccount) {
      list[idx].nickname = safeNick;
      list[idx].isVerifiedAccount = identity.isVerifiedAccount;
      list[idx].updatedAt = now;
      await saveFileRatings(list);
    }
    return list[idx];
  }

  const created: PvpRatingRecord = {
    playerKey: identity.playerKey,
    nickname: safeNick,
    isVerifiedAccount: identity.isVerifiedAccount,
    elo: STARTING_ELO,
    peakElo: STARTING_ELO,
    placementsDone: 0,
    rankedWins: 0,
    rankedLosses: 0,
    voidMatches: 0,
    unrankedWins: 0,
    unrankedLosses: 0,
    cooldownUntil: null,
    createdAt: now,
    updatedAt: now,
  };
  list.push(created);
  await saveFileRatings(list);
  return created;
}

async function getRatingByKey(playerKey: string): Promise<PvpRatingRecord | null> {
  const sb = supabaseClient();
  if (sb) {
    try {
      const res = await sb
        .from("kaplao_gazyava_pvp_ratings")
        .select("*")
        .eq("player_key", playerKey)
        .maybeSingle();
      if (!res.error) {
        return res.data ? rowToRating(res.data) : null;
      }
      if (!isMissingRelationError(res.error)) {
        throw new Error(res.error.message);
      }
    } catch (err: any) {
      if (!isMissingRelationError(err)) {
        console.error("[gazyava-pvp] getRatingByKey error", err);
      }
    }
  }
  const list = await getFileRatings();
  return list.find((r) => r.playerKey === playerKey) || null;
}

async function updateRatingRecord(
  playerKey: string,
  patch: Partial<{
    elo: number;
    peakElo: number;
    placementsDone: number;
    rankedWins: number;
    rankedLosses: number;
    voidMatches: number;
    unrankedWins: number;
    unrankedLosses: number;
    cooldownUntil: string | null;
    nickname: string;
    isVerifiedAccount: boolean;
  }>
): Promise<void> {
  const now = new Date().toISOString();
  const sb = supabaseClient();
  if (sb) {
    try {
      const dbPatch: Record<string, unknown> = { updated_at: now };
      if (patch.elo !== undefined) dbPatch.elo = patch.elo;
      if (patch.peakElo !== undefined) dbPatch.peak_elo = patch.peakElo;
      if (patch.placementsDone !== undefined) dbPatch.placements_done = patch.placementsDone;
      if (patch.rankedWins !== undefined) dbPatch.ranked_wins = patch.rankedWins;
      if (patch.rankedLosses !== undefined) dbPatch.ranked_losses = patch.rankedLosses;
      if (patch.voidMatches !== undefined) dbPatch.void_matches = patch.voidMatches;
      if (patch.unrankedWins !== undefined) dbPatch.unranked_wins = patch.unrankedWins;
      if (patch.unrankedLosses !== undefined) dbPatch.unranked_losses = patch.unrankedLosses;
      if (patch.cooldownUntil !== undefined) dbPatch.cooldown_until = patch.cooldownUntil;
      if (patch.nickname !== undefined) dbPatch.nickname = patch.nickname;
      if (patch.isVerifiedAccount !== undefined) dbPatch.is_verified_account = patch.isVerifiedAccount;

      const res = await sb
        .from("kaplao_gazyava_pvp_ratings")
        .update(dbPatch)
        .eq("player_key", playerKey);

      if (!res.error) return;
      if (!isMissingRelationError(res.error)) {
        throw new Error(res.error.message);
      }
    } catch (err: any) {
      if (!isMissingRelationError(err)) {
        console.error("[gazyava-pvp] updateRatingRecord error", err);
      }
    }
  }

  const list = await getFileRatings();
  const idx = list.findIndex((r) => r.playerKey === playerKey);
  if (idx >= 0) {
    list[idx] = { ...list[idx], ...patch, updatedAt: now };
    await saveFileRatings(list);
  }
}

// ============================================================================
// Queue Operations
// ============================================================================

function generateRoomCode(): string {
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += ROOM_ALPHABET.charAt(Math.floor(Math.random() * ROOM_ALPHABET.length));
  }
  return code;
}

async function buildQueueMatchResponse(
  match: PvpMatchRecord,
  myKey: string
): Promise<{
  matched: true;
  matchId: string;
  roomCode: string;
  seed: number;
  voteSeed: number;
  matchToken: string;
  role: "p1" | "p2";
  myPlacementsDone: number;
  opponent: {
    profileId: string;
    nickname: string;
    isVerifiedAccount: boolean;
    elo: number;
    placementsDone: number;
    league: GazyavaLeague;
  };
}> {
  const isP1 = match.p1Key === myKey;
  const role: "p1" | "p2" = isP1 ? "p1" : "p2";
  const oppKey = isP1 ? match.p2Key : match.p1Key;
  const oppNick = isP1 ? match.p2Nick : match.p1Nick;
  const oppVerified = isP1 ? match.p2Verified : match.p1Verified;
  const oppElo = isP1 ? match.p2EloBefore : match.p1EloBefore;
  const [myRating, oppRating] = await Promise.all([
    getRatingByKey(myKey),
    getRatingByKey(oppKey),
  ]);
  const oppPlacements = oppRating?.placementsDone ?? 0;

  const matchToken = await signRankedMatchToken({
    matchId: match.id,
    playerKey: myKey,
    role,
    roomCode: match.roomCode,
    seed: match.seed,
    voteSeed: match.voteSeed,
  });

  return {
    matched: true,
    matchId: match.id,
    roomCode: match.roomCode,
    seed: match.seed,
    voteSeed: match.voteSeed,
    matchToken,
    role,
    myPlacementsDone: myRating?.placementsDone ?? 0,
    opponent: {
      profileId: makePublicProfileId(oppKey),
      nickname: oppNick,
      isVerifiedAccount: oppVerified,
      elo: oppRating?.elo ?? oppElo,
      placementsDone: oppPlacements,
      league: getGazyavaLeague(oppRating?.elo ?? oppElo, oppPlacements),
    },
  };
}

export async function joinOrPollRankedQueue(params: {
  action: "join" | "poll";
  playerKey: string;
  nickname: string;
  isVerifiedAccount: boolean;
}): Promise<
  | { error: string; cooldownSec?: number }
  | { matched: false; waiting: true }
  | Awaited<ReturnType<typeof buildQueueMatchResponse>>
> {
  const safeNick = sanitizeGazyavaNickname(params.nickname) || "Вась";
  const myRating = await getOrCreateRating({
    playerKey: params.playerKey,
    nickname: safeNick,
    isVerifiedAccount: params.isVerifiedAccount,
  });

  // Check AFK/low-effort cooldown
  if (myRating.cooldownUntil) {
    const cdMs = new Date(myRating.cooldownUntil).getTime() - Date.now();
    if (Number.isFinite(cdMs) && cdMs > 1000) {
      const cooldownSec = Math.ceil(cdMs / 1000);
      return {
        error: `Пауза перед следующим ранговым боем: ${cooldownSec} сек.`,
        cooldownSec,
      };
    }
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const staleCutoffIso = new Date(nowMs - QUEUE_TTL_MS).toISOString();
  const myProfileId = makePublicProfileId(params.playerKey);

  const sb = supabaseClient();
  if (sb) {
    try {
      // 1. Clean stale queue rows older than 15s
      const cleanupRes = await sb
        .from("kaplao_gazyava_pvp_queue")
        .delete()
        .lt("updated_at", staleCutoffIso);

      if (cleanupRes.error && isMissingRelationError(cleanupRes.error)) {
        // Fall through to file queue fallback below
      } else {
        if (params.action === "join") {
          const joinUpsert = await sb.from("kaplao_gazyava_pvp_queue").upsert(
            {
              player_key: params.playerKey,
              profile_id: myProfileId,
              nickname: safeNick,
              is_verified_account: params.isVerifiedAccount,
              elo: myRating.elo,
              placements_done: myRating.placementsDone,
              status: "waiting",
              matched_match_id: null,
              joined_at: nowIso,
              updated_at: nowIso,
            },
            { onConflict: "player_key" }
          );
          if (joinUpsert.error) {
            if (isMissingRelationError(joinUpsert.error)) throw joinUpsert.error;
            throw new Error(joinUpsert.error.message);
          }
        } else {
          // Poll: check if already matched
          const myQueueRes = await sb
            .from("kaplao_gazyava_pvp_queue")
            .select("*")
            .eq("player_key", params.playerKey)
            .maybeSingle();

          if (myQueueRes.data?.status === "matched" && myQueueRes.data?.matched_match_id) {
            const matchRes = await sb
              .from("kaplao_gazyava_pvp_matches")
              .select("*")
              .eq("id", myQueueRes.data.matched_match_id)
              .maybeSingle();
            if (matchRes.data) {
              return buildQueueMatchResponse(rowToMatch(matchRes.data), params.playerKey);
            }
          }

          if (!myQueueRes.data) {
            const pollUpsert = await sb.from("kaplao_gazyava_pvp_queue").upsert(
              {
                player_key: params.playerKey,
                profile_id: myProfileId,
                nickname: safeNick,
                is_verified_account: params.isVerifiedAccount,
                elo: myRating.elo,
                placements_done: myRating.placementsDone,
                status: "waiting",
                matched_match_id: null,
                joined_at: nowIso,
                updated_at: nowIso,
              },
              { onConflict: "player_key" }
            );
            if (pollUpsert.error) {
              if (isMissingRelationError(pollUpsert.error)) throw pollUpsert.error;
              throw new Error(pollUpsert.error.message);
            }
          } else {
            await sb
              .from("kaplao_gazyava_pvp_queue")
              .update({ updated_at: nowIso, nickname: safeNick })
              .eq("player_key", params.playerKey)
              .eq("status", "waiting");
          }
        }

        // 2. Look for ANY waiting peer
        const peerRes = await sb
          .from("kaplao_gazyava_pvp_queue")
          .select("*")
          .neq("player_key", params.playerKey)
          .eq("status", "waiting")
          .gte("updated_at", staleCutoffIso)
          .order("joined_at", { ascending: true })
          .limit(5);

        const peers = peerRes.data || [];
        for (const peer of peers) {
          // Step A: Lock my own row into claiming
          const claimMe = await sb
            .from("kaplao_gazyava_pvp_queue")
            .update({ status: "claiming", updated_at: nowIso })
            .eq("player_key", params.playerKey)
            .eq("status", "waiting")
            .select("player_key")
            .maybeSingle();

          if (!claimMe.data) {
            // Maybe peer just matched me!
            const recheck = await sb
              .from("kaplao_gazyava_pvp_queue")
              .select("*")
              .eq("player_key", params.playerKey)
              .maybeSingle();
            if (recheck.data?.status === "matched" && recheck.data?.matched_match_id) {
              const matchRes = await sb
                .from("kaplao_gazyava_pvp_matches")
                .select("*")
                .eq("id", recheck.data.matched_match_id)
                .maybeSingle();
              if (matchRes.data) {
                return buildQueueMatchResponse(rowToMatch(matchRes.data), params.playerKey);
              }
            }
            return { matched: false, waiting: true };
          }

          // Step B: Create active match row BEFORE notifying peer
          const matchId = randomUUID();
          const roomCode = generateRoomCode();
          const seed = Math.floor(Math.random() * 2147483646) + 1;
          const voteSeed = Math.floor(Math.random() * 2147483646) + 1;
          const peerElo = Number(peer.elo) || STARTING_ELO;
          const peerKey = String(peer.player_key);

          const newMatchPayload = {
            id: matchId,
            match_key: `rnk_${matchId}`,
            is_ranked: true,
            status: "active",
            room_code: roomCode,
            seed,
            vote_seed: voteSeed,
            difficulty: "classic",
            variant: "dirty",
            p1_key: params.playerKey,
            p1_profile_id: myProfileId,
            p1_nick: safeNick,
            p1_verified: params.isVerifiedAccount,
            p1_elo_before: myRating.elo,
            p1_elo_after: myRating.elo,
            p1_elo_delta: 0,
            p1_score: 0,
            p1_duration: 0,
            p2_key: peerKey,
            p2_profile_id: makePublicProfileId(peerKey),
            p2_nick: String(peer.nickname || "Вась"),
            p2_verified: Boolean(peer.is_verified_account),
            p2_elo_before: peerElo,
            p2_elo_after: peerElo,
            p2_elo_delta: 0,
            p2_score: 0,
            p2_duration: 0,
            flags: [],
            created_at: nowIso,
          };

          let insMatch: Record<string, any> | null = null;
          try {
            insMatch = await insertMatchRow(sb, newMatchPayload);
          } catch (insErr: any) {
            if (isMissingRelationError(insErr)) throw insErr;
            console.error("[gazyava-pvp] queue match insert error", insErr);
          }
          if (!insMatch) {
            await sb
              .from("kaplao_gazyava_pvp_queue")
              .update({ status: "waiting", updated_at: nowIso })
              .eq("player_key", params.playerKey)
              .eq("status", "claiming");
            return { matched: false, waiting: true };
          }

          // Step C: Atomically match peer
          const claimPeer = await sb
            .from("kaplao_gazyava_pvp_queue")
            .update({
              status: "matched",
              matched_match_id: matchId,
              updated_at: nowIso,
            })
            .eq("player_key", peer.player_key)
            .eq("status", "waiting")
            .select("player_key")
            .maybeSingle();

          if (!claimPeer.data) {
            // Peer already taken or vanished — roll back
            await sb.from("kaplao_gazyava_pvp_matches").delete().eq("id", matchId);
            await sb
              .from("kaplao_gazyava_pvp_queue")
              .update({ status: "waiting", updated_at: nowIso })
              .eq("player_key", params.playerKey)
              .eq("status", "claiming");
            continue;
          }

          // Step D: Mark me matched too
          await sb
            .from("kaplao_gazyava_pvp_queue")
            .update({
              status: "matched",
              matched_match_id: matchId,
              updated_at: nowIso,
            })
            .eq("player_key", params.playerKey);

          return buildQueueMatchResponse(rowToMatch(insMatch), params.playerKey);
        }

        return { matched: false, waiting: true };
      }
    } catch (err: any) {
      if (!isMissingRelationError(err)) {
        console.error("[gazyava-pvp] queue supabase error", err);
      }
    }
  }

  // File fallback queue
  let queue = (await getFileQueue()).filter((q) => q.updated_at >= staleCutoffIso);

  if (params.action === "join") {
    queue = queue.filter((q) => q.player_key !== params.playerKey);
    queue.push({
      player_key: params.playerKey,
      profile_id: myProfileId,
      nickname: safeNick,
      is_verified_account: params.isVerifiedAccount,
      elo: myRating.elo,
      placements_done: myRating.placementsDone,
      status: "waiting",
      matched_match_id: null,
      joined_at: nowIso,
      updated_at: nowIso,
    });
  } else {
    const mine = queue.find((q) => q.player_key === params.playerKey);
    if (mine && mine.status === "matched" && mine.matched_match_id) {
      const matches = await getFileMatches();
      const m = matches.find((it) => it.id === mine.matched_match_id);
      if (m) {
        await saveFileQueue(queue);
        return buildQueueMatchResponse(m, params.playerKey);
      }
    }
    if (!mine) {
      queue.push({
        player_key: params.playerKey,
        profile_id: myProfileId,
        nickname: safeNick,
        is_verified_account: params.isVerifiedAccount,
        elo: myRating.elo,
        placements_done: myRating.placementsDone,
        status: "waiting",
        matched_match_id: null,
        joined_at: nowIso,
        updated_at: nowIso,
      });
    } else {
      mine.updated_at = nowIso;
      mine.nickname = safeNick;
    }
  }

  const peer = queue.find(
    (q) => q.player_key !== params.playerKey && q.status === "waiting" && q.updated_at >= staleCutoffIso
  );
  if (peer) {
    const matchId = randomUUID();
    const roomCode = generateRoomCode();
    const seed = Math.floor(Math.random() * 2147483646) + 1;
    const voteSeed = Math.floor(Math.random() * 2147483646) + 1;

    const newMatch: PvpMatchRecord = {
      id: matchId,
      matchKey: `rnk_${matchId}`,
      isRanked: true,
      status: "active",
      roomCode,
      seed,
      voteSeed,
      mode: "pvp_classic",
      variant: "dirty",
      p1Key: params.playerKey,
      p1Nick: safeNick,
      p1Verified: params.isVerifiedAccount,
      p1EloBefore: myRating.elo,
      p1EloAfter: myRating.elo,
      p1EloDelta: 0,
      p1Score: 0,
      p1Ending: null,
      p1Duration: 0,
      p1Effort: null,
      p1Features: null,
      p1Audit: null,
      p1Submitted: false,
      p1SubmittedAt: null,
      p1Outcome: null,
      p2Key: peer.player_key,
      p2Nick: peer.nickname,
      p2Verified: peer.is_verified_account,
      p2EloBefore: peer.elo,
      p2EloAfter: peer.elo,
      p2EloDelta: 0,
      p2Score: 0,
      p2Ending: null,
      p2Duration: 0,
      p2Effort: null,
      p2Features: null,
      p2Audit: null,
      p2Submitted: false,
      p2SubmittedAt: null,
      p2Outcome: null,
      winnerKey: null,
      winReason: null,
      flags: [],
      createdAt: nowIso,
      settledAt: null,
    };

    const matches = await getFileMatches();
    matches.unshift(newMatch);
    await saveFileMatches(matches);

    peer.status = "matched";
    peer.matched_match_id = matchId;
    peer.updated_at = nowIso;
    const mine = queue.find((q) => q.player_key === params.playerKey);
    if (mine) {
      mine.status = "matched";
      mine.matched_match_id = matchId;
      mine.updated_at = nowIso;
    }
    await saveFileQueue(queue);
    return buildQueueMatchResponse(newMatch, params.playerKey);
  }

  await saveFileQueue(queue);
  return { matched: false, waiting: true };
}

export async function cancelRankedQueue(playerKey: string): Promise<void> {
  const sb = supabaseClient();
  if (sb) {
    try {
      const res = await sb
        .from("kaplao_gazyava_pvp_queue")
        .delete()
        .eq("player_key", playerKey)
        .eq("status", "waiting");
      if (!res.error || isMissingRelationError(res.error)) {
        if (!res.error) return;
      }
    } catch {}
  }

  const queue = await getFileQueue();
  const next = queue.filter((q) => !(q.player_key === playerKey && q.status === "waiting"));
  await saveFileQueue(next);
}

// ============================================================================
// Supabase Match Write Helpers
// ============================================================================

async function insertMatchRow(
  sb: NonNullable<ReturnType<typeof getSupabase>>,
  payload: Record<string, unknown>
): Promise<Record<string, any> | null> {
  const res = await sb
    .from("kaplao_gazyava_pvp_matches")
    .insert(payload)
    .select("*")
    .maybeSingle();
  if (!res.error) return res.data;
  if (isMissingRelationError(res.error)) throw res.error;
  throw new Error(res.error.message);
}

async function updateMatchRow(
  sb: NonNullable<ReturnType<typeof getSupabase>>,
  matchId: string,
  payload: Record<string, unknown>,
  requireStatus?: "active" | "settled"
): Promise<Record<string, any> | null> {
  let q = sb.from("kaplao_gazyava_pvp_matches").update(payload).eq("id", matchId);
  if (requireStatus) {
    q = q.eq("status", requireStatus);
  }
  const res = await q.select("*").maybeSingle();
  if (!res.error) return res.data;
  if (isMissingRelationError(res.error)) throw res.error;
  throw new Error(res.error.message);
}

// ============================================================================
// Anti-Farm Helper Queries
// ============================================================================

async function countRecentRankedWinsBetween(
  winnerKey: string,
  loserKey: string
): Promise<number> {
  const sinceIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const sb = supabaseClient();
  if (sb) {
    try {
      const res = await sb
        .from("kaplao_gazyava_pvp_matches")
        .select("id, p1_key, p2_key, winner_key, settled_at")
        .eq("is_ranked", true)
        .eq("status", "settled")
        .eq("winner_key", winnerKey)
        .gte("settled_at", sinceIso);
      if (!res.error && res.data) {
        return res.data.filter(
          (m: any) =>
            (m.p1_key === loserKey || m.p2_key === loserKey)
        ).length;
      }
    } catch {}
  }
  const matches = await getFileMatches();
  return matches.filter(
    (m) =>
      m.isRanked &&
      m.status === "settled" &&
      m.winnerKey === winnerKey &&
      (m.p1Key === loserKey || m.p2Key === loserKey) &&
      (m.settledAt || m.createdAt) >= sinceIso
  ).length;
}

async function countSoloScoresForPlayer(playerKey: string): Promise<number> {
  const sb = supabaseClient();
  if (sb) {
    try {
      const res = await sb
        .from("kaplao_gazyava_scores")
        .select("id", { count: "exact", head: true })
        .eq("player_key", playerKey);
      if (!res.error) return res.count ?? 0;
    } catch {}
  }
  const scoresFile = await readJsonFile<{ scores: Array<{ playerKey: string }> }>(
    "gazyava-leaderboard.json",
    { scores: [] }
  );
  return (scoresFile.scores || []).filter((s) => s.playerKey === playerKey).length;
}

async function countRecentFreshLowEffortWins(winnerKey: string): Promise<number> {
  const sb = supabaseClient();
  if (sb) {
    try {
      const res = await sb
        .from("kaplao_gazyava_pvp_matches")
        .select("id, p1_key, p2_key, p1_effort, p2_effort, flags, settled_at")
        .eq("is_ranked", true)
        .eq("status", "settled")
        .eq("winner_key", winnerKey)
        .order("settled_at", { ascending: false })
        .limit(6);

      if (!res.error && res.data) {
        let count = 0;
        for (const m of res.data as any[]) {
          const flags: string[] = Array.isArray(m.flags) ? m.flags : [];
          if (flags.includes("fresh_guest_loser")) {
            count++;
            continue;
          }
          const loserIsP1 = m.p2_key === winnerKey;
          const loserEffort = Number(loserIsP1 ? m.p1_effort : m.p2_effort);
          const loserKey = String(loserIsP1 ? m.p1_key : m.p2_key);
          if (Number.isFinite(loserEffort) && loserEffort < 0.45) {
            const lr = await getRatingByKey(loserKey);
            if (lr && !lr.isVerifiedAccount && lr.rankedWins + lr.rankedLosses < 2) {
              const soloCnt = await countSoloScoresForPlayer(loserKey);
              if (soloCnt === 0) count++;
            }
          }
        }
        return count;
      }
    } catch {}
  }

  const matches = await getFileMatches();
  const recent = matches
    .filter((m) => m.isRanked && m.status === "settled" && m.winnerKey === winnerKey)
    .sort((a, b) => (b.settledAt || b.createdAt).localeCompare(a.settledAt || a.createdAt))
    .slice(0, 6);

  let count = 0;
  for (const m of recent) {
    if (m.flags.includes("fresh_guest_loser")) {
      count++;
      continue;
    }
    const loserIsP1 = m.p2Key === winnerKey;
    const loserEffort = loserIsP1 ? m.p1Effort : m.p2Effort;
    const loserKey = loserIsP1 ? m.p1Key : m.p2Key;
    if (loserEffort !== null && loserEffort < 0.45) {
      const lr = await getRatingByKey(loserKey);
      if (lr && !lr.isVerifiedAccount && lr.rankedWins + lr.rankedLosses < 2) {
        count++;
      }
    }
  }
  return count;
}

// ============================================================================
// Match Settlement
// ============================================================================

export type RankedSubmissionInput = {
  matchToken: string;
  callerPlayerKey: string;
  callerNickname: string;
  callerVerified: boolean;
  difficulty: "classic" | "hardcore";
  variant: "dirty" | "clean";
  outcome: "win" | "lose" | "draw";
  reasonCode?: string;
  score: number;
  endingId?: string;
  durationSec: number;
  goldenSips?: number;
  combos?: number;
  shopPurchases?: number;
  unflushedCount?: number;
  runLog?: unknown;
};

export type SettlementPublicResponse = {
  settled: boolean;
  waitingPeer?: boolean;
  status?: "active" | "settled" | "void";
  matchId: string;
  myRole?: "p1" | "p2";
  winnerRole?: "p1" | "p2" | null;
  myEloBefore?: number;
  myEloDelta?: number;
  myEloAfter?: number;
  myPlacementsDone?: number;
  myLeague?: GazyavaLeague;
  oppEloBefore?: number;
  oppEloDelta?: number;
  oppEloAfter?: number;
  myEffortPct?: number | null;
  oppEffortPct?: number | null;
  flags?: string[];
  cooldownSec?: number;
};

async function buildSettlementResponse(
  match: PvpMatchRecord,
  callerKey: string
): Promise<SettlementPublicResponse> {
  const isP1 = match.p1Key === callerKey;
  const myRole: "p1" | "p2" = isP1 ? "p1" : "p2";
  const myEloBefore = isP1 ? match.p1EloBefore : match.p2EloBefore;
  const myEloDelta = isP1 ? match.p1EloDelta : match.p2EloDelta;
  const oppEloBefore = isP1 ? match.p2EloBefore : match.p1EloBefore;
  const oppEloDelta = isP1 ? match.p2EloDelta : match.p1EloDelta;
  const myEffort = isP1 ? match.p1Effort : match.p2Effort;
  const oppEffort = isP1 ? match.p2Effort : match.p1Effort;

  const myRating = await getRatingByKey(callerKey);
  const myEloAfter = myRating
    ? myRating.elo
    : (isP1 ? match.p1EloAfter : match.p2EloAfter) ?? clampNum(myEloBefore + myEloDelta, 100, 6000);
  const myPlacementsDone = myRating ? myRating.placementsDone : 0;
  let cooldownSec = 0;
  if (myRating?.cooldownUntil) {
    const ms = new Date(myRating.cooldownUntil).getTime() - Date.now();
    if (ms > 1000) cooldownSec = Math.ceil(ms / 1000);
  }

  const winnerRole =
    match.winnerKey === match.p1Key
      ? "p1"
      : match.winnerKey === match.p2Key
      ? "p2"
      : null;

  return {
    settled: match.status === "settled" || match.status === "void",
    status: match.status,
    matchId: match.id,
    myRole,
    winnerRole,
    myEloBefore,
    myEloDelta,
    myEloAfter,
    myPlacementsDone,
    myLeague: getGazyavaLeague(myEloAfter, myPlacementsDone),
    oppEloBefore,
    oppEloDelta,
    oppEloAfter:
      (isP1 ? match.p2EloAfter : match.p1EloAfter) ?? clampNum(oppEloBefore + oppEloDelta, 100, 6000),
    myEffortPct: myEffort != null ? Math.round(myEffort * 100) : null,
    oppEffortPct: oppEffort != null ? Math.round(oppEffort * 100) : null,
    flags: match.flags,
    cooldownSec,
  };
}

type SideEval = {
  key: string;
  score: number;
  duration: number;
  ending: string;
  outcome: string;
  reasonCode?: string;
  effortScore: number;
  features: EffortFeatures;
  auditSus: boolean;
  auditFlags: string[];
  events: unknown[];
};

function extractSideEval(match: PvpMatchRecord, side: "p1" | "p2"): SideEval {
  const key = side === "p1" ? match.p1Key : match.p2Key;
  const score = side === "p1" ? match.p1Score : match.p2Score;
  const duration = side === "p1" ? match.p1Duration : match.p2Duration;
  const ending = (side === "p1" ? match.p1Ending : match.p2Ending) || "kuraga";
  const outcome = (side === "p1" ? match.p1Outcome : match.p2Outcome) || "lose";
  const rawEffort = side === "p1" ? match.p1Effort : match.p2Effort;
  const rawFeatures = (side === "p1" ? match.p1Features : match.p2Features) as EffortFeatures | null;
  const runLog = side === "p1" ? match.p1RunLog : match.p2RunLog;

  let auditSus = false;
  let auditFlags: string[] = [];
  let events: unknown[] = [];
  let reasonCode: string | undefined = undefined;

  if (runLog && typeof runLog === "object") {
    const rl = runLog as Record<string, any>;
    if (typeof rl.reasonCode === "string" && rl.reasonCode.trim()) {
      reasonCode = rl.reasonCode.trim();
    }
    if (typeof rl.auditSus === "boolean") {
      auditSus = rl.auditSus;
      auditFlags = Array.isArray(rl.auditFlags) ? rl.auditFlags : [];
      events = Array.isArray(rl.events) ? rl.events : [];
    } else {
      const audit = auditGazyavaRun({
        mode: match.mode,
        claimedScore: score,
        durationSec: duration,
        endingId: ending,
        runLog: rl,
      });
      auditSus = audit.auditStatus === "suspicious";
      auditFlags = audit.auditFlags;
      events = audit.sanitizedRunLog.events;
    }
  }

  let effortScore = rawEffort != null ? Number(rawEffort) : 0;
  let features: EffortFeatures =
    rawFeatures && typeof rawFeatures.durationNorm === "number"
      ? (rawFeatures as EffortFeatures)
      : evaluatePlayerEffort(runLog || { events }, duration, score).features;

  if (rawEffort == null) {
    const evalRes = evaluatePlayerEffort(runLog || { events }, duration, score);
    effortScore = evalRes.effortScore;
    features = evalRes.features;
  }

  return {
    key,
    score,
    duration,
    ending,
    outcome,
    reasonCode,
    effortScore,
    features,
    auditSus,
    auditFlags,
    events,
  };
}

async function settleMatchIfReady(
  match: PvpMatchRecord,
  allowSingleTimeoutSettle: boolean
): Promise<PvpMatchRecord> {
  if (match.status !== "active") return match;

  const bothSubmitted = match.p1Submitted && match.p2Submitted;
  if (!bothSubmitted) {
    if (!allowSingleTimeoutSettle) return match;
    const firstSubmittedAtStr = match.p1SubmittedAt || match.p2SubmittedAt;
    if (!firstSubmittedAtStr) return match;
    const elapsedMs = Date.now() - new Date(firstSubmittedAtStr).getTime();
    if (!Number.isFinite(elapsedMs) || elapsedMs <= PEER_WAIT_TIMEOUT_MS) {
      return match;
    }
  }

  const singleSubmitOnly = !bothSubmitted;
  const p1Eval = match.p1Submitted ? extractSideEval(match, "p1") : null;
  const p2Eval = match.p2Submitted ? extractSideEval(match, "p2") : null;

  let winnerKey: string | null = null;
  let loserKey: string | null = null;
  let isDraw = false;

  if (singleSubmitOnly) {
    const sub = p1Eval || p2Eval;
    if (!sub) return match;
    const otherKey = sub.key === match.p1Key ? match.p2Key : match.p1Key;
    if (sub.outcome === "win") {
      winnerKey = sub.key;
      loserKey = otherKey;
    } else if (sub.outcome === "lose") {
      winnerKey = otherKey;
      loserKey = sub.key;
    } else {
      isDraw = true;
    }
  } else if (p1Eval && p2Eval) {
    if (p1Eval.outcome === "win" && p2Eval.outcome === "lose") {
      winnerKey = p1Eval.key;
      loserKey = p2Eval.key;
    } else if (p2Eval.outcome === "win" && p1Eval.outcome === "lose") {
      winnerKey = p2Eval.key;
      loserKey = p1Eval.key;
    } else if (p1Eval.outcome === "draw" && p2Eval.outcome === "draw") {
      isDraw = true;
    } else if (p1Eval.outcome === "win" && p2Eval.outcome === "win") {
      if (p1Eval.auditSus !== p2Eval.auditSus) {
        winnerKey = p1Eval.auditSus ? p2Eval.key : p1Eval.key;
        loserKey = p1Eval.auditSus ? p1Eval.key : p2Eval.key;
      } else if (p1Eval.score !== p2Eval.score) {
        winnerKey = p1Eval.score > p2Eval.score ? p1Eval.key : p2Eval.key;
        loserKey = p1Eval.score > p2Eval.score ? p2Eval.key : p1Eval.key;
      } else {
        isDraw = true;
      }
    } else {
      if (p1Eval.score !== p2Eval.score) {
        winnerKey = p1Eval.score > p2Eval.score ? p1Eval.key : p2Eval.key;
        loserKey = p1Eval.score > p2Eval.score ? p2Eval.key : p1Eval.key;
      } else {
        isDraw = true;
      }
    }
  }

  const r1 = await getOrCreateRating({
    playerKey: match.p1Key,
    nickname: match.p1Nick,
    isVerifiedAccount: match.p1Verified,
  });
  const r2 = await getOrCreateRating({
    playerKey: match.p2Key,
    nickname: match.p2Nick,
    isVerifiedAccount: match.p2Verified,
  });

  const flags: string[] = [];
  let finalStatus: "settled" | "void" = "settled";
  let p1Delta = 0;
  let p2Delta = 0;
  let p1IncPlacement = false;
  let p2IncPlacement = false;
  let p1CountResult = false;
  let p2CountResult = false;
  let p1CooldownUntil: string | null | undefined = undefined;
  let p2CooldownUntil: string | null | undefined = undefined;

  if (!singleSubmitOnly && p1Eval && p2Eval) {
    const simSec = Math.min(p1Eval.duration, p2Eval.duration);
    const alt = detectAlternatingInput(p1Eval.events, p2Eval.events, simSec);
    if (alt.flagged) {
      flags.push("alternating_input_alt");
      finalStatus = "void";
    }
  }

  if (finalStatus !== "void") {
    if (isDraw) {
      p1Delta = 0;
      p2Delta = 0;
    } else if (winnerKey && loserKey) {
      const winnerIsP1 = winnerKey === match.p1Key;
      const winRating = winnerIsP1 ? r1 : r2;
      const loseRating = winnerIsP1 ? r2 : r1;
      const winEval = winnerIsP1 ? p1Eval : p2Eval;
      const loseEval = winnerIsP1 ? p2Eval : p1Eval;

      let winDelta = 0;
      let loseDelta = 0;
      let winIncPlacement = false;
      let loseIncPlacement = false;
      let winCount = true;
      let loseCount = true;
      let loseCooldown: string | undefined = undefined;

      if (singleSubmitOnly) {
        flags.push("peer_no_submit");
        if (winEval && !loseEval) {
          // Winner submitted, loser never submitted
          if (winEval.auditSus) {
            flags.push("winner_audit_sus");
            finalStatus = "void";
            winCount = false;
            loseCount = false;
          } else if (winEval.effortScore < 0.4) {
            flags.push("low_effort_winner_no_peer");
            winDelta = 0;
            winIncPlacement = false;
            loseDelta = computeRankedEloDelta({
              myElo: loseRating.elo,
              oppElo: winRating.elo,
              won: false,
              placementsDone: loseRating.placementsDone,
              ignoreGapProtection: true,
            });
            loseIncPlacement = true;
          } else {
            const isGapZero = winRating.elo - loseRating.elo >= 600;
            if (isGapZero) flags.push("elo_gap_zero");

            winDelta = computeRankedEloDelta({
              myElo: winRating.elo,
              oppElo: loseRating.elo,
              won: true,
              placementsDone: winRating.placementsDone,
              effortScore: winEval.effortScore,
            });
            loseDelta = computeRankedEloDelta({
              myElo: loseRating.elo,
              oppElo: winRating.elo,
              won: false,
              placementsDone: loseRating.placementsDone,
              ignoreGapProtection: true,
            });

            const priorPairWins = await countRecentRankedWinsBetween(winnerKey, loserKey);
            const pairMult =
              priorPairWins === 0 ? 1.0 : priorPairWins === 1 ? 0.5 : priorPairWins === 2 ? 0.2 : 0.0;
            if (pairMult === 0) {
              flags.push("pair_cap_24h");
              winDelta = 0;
              loseDelta = 0;
            } else if (pairMult < 1.0) {
              flags.push(priorPairWins === 1 ? "pair_diminish_50" : "pair_diminish_20");
              if (winDelta > 0) winDelta = Math.max(1, Math.round(winDelta * pairMult));
              if (loseDelta < 0) loseDelta = Math.min(-1, Math.round(loseDelta * pairMult));
            }

            winIncPlacement = !isGapZero && pairMult > 0;
            loseIncPlacement = pairMult > 0;
          }
        } else if (loseEval && !winEval) {
          // Loser submitted, winner never submitted
          flags.push("winner_no_submit");
          winDelta = 0;
          loseDelta = computeRankedEloDelta({
            myElo: loseRating.elo,
            oppElo: winRating.elo,
            won: false,
            placementsDone: loseRating.placementsDone,
          });
          loseIncPlacement = loseDelta !== 0;
        }
      } else if (winEval && loseEval) {
        if (winEval.auditSus) {
          flags.push("winner_audit_sus");
          finalStatus = "void";
          winCount = false;
          loseCount = false;
        } else {
          const isGapZero = winRating.elo - loseRating.elo >= 600;
          if (isGapZero) flags.push("elo_gap_zero");

          if (loseEval.effortScore < 0.25) {
            flags.push("low_effort_loser");
            winDelta = 0;
            winIncPlacement = false;
            loseDelta = computeRankedEloDelta({
              myElo: loseRating.elo,
              oppElo: winRating.elo,
              won: false,
              placementsDone: loseRating.placementsDone,
              ignoreGapProtection: true,
            });
            loseIncPlacement = true;
            loseCooldown = new Date(Date.now() + 3 * 60 * 1000).toISOString();
          } else {
            winDelta = computeRankedEloDelta({
              myElo: winRating.elo,
              oppElo: loseRating.elo,
              won: true,
              placementsDone: winRating.placementsDone,
              effortScore: winEval.effortScore,
            });
            loseDelta = computeRankedEloDelta({
              myElo: loseRating.elo,
              oppElo: winRating.elo,
              won: false,
              placementsDone: loseRating.placementsDone,
            });

            if (loseEval.effortScore < 0.42) {
              flags.push("partial_effort_loser");
              if (winRating.elo >= 2500) {
                winDelta = 0;
              } else if (winDelta > 0) {
                winDelta = Math.max(1, Math.round(winDelta * 0.35));
              }
            }

            const priorPairWins = await countRecentRankedWinsBetween(winnerKey, loserKey);
            const pairMult =
              priorPairWins === 0 ? 1.0 : priorPairWins === 1 ? 0.5 : priorPairWins === 2 ? 0.2 : 0.0;
            if (pairMult === 0) {
              flags.push("pair_cap_24h");
              winDelta = 0;
              loseDelta = 0;
            } else if (pairMult < 1.0) {
              flags.push(priorPairWins === 1 ? "pair_diminish_50" : "pair_diminish_20");
              if (winDelta > 0) winDelta = Math.max(1, Math.round(winDelta * pairMult));
              if (loseDelta < 0) loseDelta = Math.min(-1, Math.round(loseDelta * pairMult));
            }

            // Fresh-Account Alt Farm Check
            let isFreshAltFarm = false;
            if (
              !loseRating.isVerifiedAccount &&
              loseRating.rankedWins + loseRating.rankedLosses < 2 &&
              loseEval.effortScore < 0.45
            ) {
              const soloCount = await countSoloScoresForPlayer(loserKey);
              if (soloCount === 0) {
                flags.push("fresh_guest_loser");
                const priorFreshWins = await countRecentFreshLowEffortWins(winnerKey);
                if (priorFreshWins + 1 >= 3) {
                  isFreshAltFarm = true;
                  flags.push("fresh_alt_farm");
                  winDelta = 0;
                }
              }
            }

            winIncPlacement = !isGapZero && pairMult > 0 && !isFreshAltFarm;
            loseIncPlacement = !isGapZero && pairMult > 0;
          }
        }
      }

      if (winnerIsP1) {
        p1Delta = winDelta;
        p2Delta = loseDelta;
        p1IncPlacement = winIncPlacement;
        p2IncPlacement = loseIncPlacement;
        p1CountResult = winCount;
        p2CountResult = loseCount;
        if (loseCooldown) p2CooldownUntil = loseCooldown;
      } else {
        p2Delta = winDelta;
        p1Delta = loseDelta;
        p2IncPlacement = winIncPlacement;
        p1IncPlacement = loseIncPlacement;
        p2CountResult = winCount;
        p1CountResult = loseCount;
        if (loseCooldown) p1CooldownUntil = loseCooldown;
      }
    }
  }

  const nowIso = new Date().toISOString();
  const cleanP1Features = p1Eval ? p1Eval.features : match.p1Features;
  const cleanP2Features = p2Eval ? p2Eval.features : match.p2Features;
  const p1Audit = p1Eval ? (p1Eval.auditSus ? "suspicious" : "clean") : match.p1Audit ?? null;
  const p2Audit = p2Eval ? (p2Eval.auditSus ? "suspicious" : "clean") : match.p2Audit ?? null;

  const nextElo1 =
    finalStatus === "settled" && !isDraw && winnerKey && loserKey
      ? clampNum(r1.elo + p1Delta, 100, 6000)
      : r1.elo;
  const nextElo2 =
    finalStatus === "settled" && !isDraw && winnerKey && loserKey
      ? clampNum(r2.elo + p2Delta, 100, 6000)
      : r2.elo;

  let winReason: string | null = null;
  if (finalStatus === "void") {
    winReason = flags[0] || "void";
  } else if (isDraw) {
    winReason = "draw";
  } else if (singleSubmitOnly) {
    winReason = flags.includes("winner_no_submit") ? "winner_no_submit" : "peer_no_submit";
  } else if (winnerKey) {
    const winnerEval = winnerKey === match.p1Key ? p1Eval : p2Eval;
    const loserEval = winnerKey === match.p1Key ? p2Eval : p1Eval;
    winReason =
      winnerEval?.reasonCode ||
      loserEval?.reasonCode ||
      (p1Eval?.outcome === p2Eval?.outcome ? "score_tiebreak" : "match_win");
  }

  const sb = supabaseClient();
  let updatedMatch: PvpMatchRecord | null = null;

  if (sb) {
    try {
      const dbUpdate = await updateMatchRow(
        sb,
        match.id,
        {
          status: finalStatus,
          winner_key: finalStatus === "void" ? null : winnerKey,
          win_reason: winReason,
          p1_elo_after: nextElo1,
          p2_elo_after: nextElo2,
          p1_elo_delta: p1Delta,
          p2_elo_delta: p2Delta,
          p1_effort: p1Eval ? p1Eval.effortScore : match.p1Effort,
          p2_effort: p2Eval ? p2Eval.effortScore : match.p2Effort,
          p1_features: cleanP1Features,
          p2_features: cleanP2Features,
          p1_audit: p1Audit,
          p2_audit: p2Audit,
          flags,
          settled_at: nowIso,
        },
        "active"
      );

      if (dbUpdate) {
        updatedMatch = rowToMatch(dbUpdate);
      } else {
        // Another request settled it first
        const freshRes = await sb
          .from("kaplao_gazyava_pvp_matches")
          .select("*")
          .eq("id", match.id)
          .maybeSingle();
        if (freshRes.data) {
          return rowToMatch(freshRes.data);
        }
      }
    } catch (err: any) {
      if (!isMissingRelationError(err)) {
        console.error("[gazyava-pvp] settleMatchIfReady error", err);
        throw err;
      }
    }
  }

  if (!updatedMatch) {
    const matches = await getFileMatches();
    const idx = matches.findIndex((m) => m.id === match.id);
    if (idx < 0) return match;
    if (matches[idx].status !== "active") {
      return matches[idx];
    }
    matches[idx] = {
      ...matches[idx],
      status: finalStatus,
      winnerKey: finalStatus === "void" ? null : winnerKey,
      winReason,
      p1EloAfter: nextElo1,
      p2EloAfter: nextElo2,
      p1EloDelta: p1Delta,
      p2EloDelta: p2Delta,
      p1Effort: p1Eval ? p1Eval.effortScore : matches[idx].p1Effort,
      p2Effort: p2Eval ? p2Eval.effortScore : matches[idx].p2Effort,
      p1Features: cleanP1Features,
      p2Features: cleanP2Features,
      p1Audit,
      p2Audit,
      flags,
      settledAt: nowIso,
    };
    await saveFileMatches(matches);
    updatedMatch = matches[idx];
  }

  // Apply rating updates ONLY if we won the atomic active -> settled transition
  if (finalStatus === "settled" && !isDraw && winnerKey && loserKey) {
    await updateRatingRecord(r1.playerKey, {
      elo: nextElo1,
      peakElo: Math.max(r1.peakElo, nextElo1),
      placementsDone: p1IncPlacement && r1.placementsDone < 3 ? r1.placementsDone + 1 : r1.placementsDone,
      rankedWins: p1CountResult && winnerKey === r1.playerKey ? r1.rankedWins + 1 : r1.rankedWins,
      rankedLosses: p1CountResult && loserKey === r1.playerKey ? r1.rankedLosses + 1 : r1.rankedLosses,
      ...(p1CooldownUntil !== undefined ? { cooldownUntil: p1CooldownUntil } : {}),
    });

    await updateRatingRecord(r2.playerKey, {
      elo: nextElo2,
      peakElo: Math.max(r2.peakElo, nextElo2),
      placementsDone: p2IncPlacement && r2.placementsDone < 3 ? r2.placementsDone + 1 : r2.placementsDone,
      rankedWins: p2CountResult && winnerKey === r2.playerKey ? r2.rankedWins + 1 : r2.rankedWins,
      rankedLosses: p2CountResult && loserKey === r2.playerKey ? r2.rankedLosses + 1 : r2.rankedLosses,
      ...(p2CooldownUntil !== undefined ? { cooldownUntil: p2CooldownUntil } : {}),
    });
  } else if (finalStatus === "void") {
    await updateRatingRecord(r1.playerKey, {
      voidMatches: (r1.voidMatches || 0) + 1,
    });
    await updateRatingRecord(r2.playerKey, {
      voidMatches: (r2.voidMatches || 0) + 1,
    });
  }

  return updatedMatch;
}

export async function submitPvpMatchResult(
  input: RankedSubmissionInput
): Promise<SettlementPublicResponse> {
  const tokenPayload = await verifyRankedMatchToken(input.matchToken);
  if (!tokenPayload || tokenPayload.playerKey !== input.callerPlayerKey) {
    throw new Error("Недействительный токен рейтингового матча.");
  }

  const difficulty: "classic" | "hardcore" = input.difficulty === "hardcore" ? "hardcore" : "classic";
  const mode = difficulty === "hardcore" ? "pvp_hardcore" : "pvp_classic";
  const variant = input.variant === "clean" ? "clean" : "dirty";
  const score = clampNum(Math.round(Number(input.score) || 0), 0, 50000);
  const durationSec = clampNum(Math.round(Number(input.durationSec) || 0), 0, 1800);
  const endingId = String(input.endingId || "kuraga").slice(0, 48);

  const audit = auditGazyavaRun({
    mode,
    claimedScore: score,
    durationSec,
    endingId,
    goldenSips: input.goldenSips,
    combos: input.combos,
    shopPurchases: input.shopPurchases,
    unflushedCount: input.unflushedCount,
    runLog: input.runLog,
  });

  const effort = evaluatePlayerEffort(audit.sanitizedRunLog, durationSec, score);
  const nowIso = new Date().toISOString();
  const compactEvents = audit.sanitizedRunLog.events.map((ev) => ({
    t: ev.t,
    gt: ev.gt,
    act: ev.act,
    type: ev.type,
    d: ev.d,
    s: ev.s,
  }));
  const runLogPayload = {
    outcome: input.outcome,
    ...(input.reasonCode ? { reasonCode: String(input.reasonCode).slice(0, 64) } : {}),
    auditSus: audit.auditStatus === "suspicious",
    auditFlags: audit.auditFlags,
    effortReasons: effort.reasons,
    events: compactEvents,
  };

  const sb = supabaseClient();
  let match: PvpMatchRecord | null = null;

  if (sb) {
    try {
      const res = await sb
        .from("kaplao_gazyava_pvp_matches")
        .select("*")
        .eq("id", tokenPayload.matchId)
        .maybeSingle();

      if (res.error) {
        if (!isMissingRelationError(res.error)) {
          throw new Error(res.error.message);
        }
      } else if (res.data) {
        const current = rowToMatch(res.data);
        if (current.status !== "active") {
          return buildSettlementResponse(current, input.callerPlayerKey);
        }

        const isP1 = current.p1Key === input.callerPlayerKey;
        const isP2 = current.p2Key === input.callerPlayerKey;
        if (!isP1 && !isP2) {
          throw new Error("Игрок не является участником этого матча.");
        }

        if ((isP1 && current.p1Submitted) || (isP2 && current.p2Submitted)) {
          const settled = await settleMatchIfReady(current, false);
          return buildSettlementResponse(settled, input.callerPlayerKey);
        }

        const prefix = isP1 ? "p1" : "p2";
        const updatePayload: Record<string, unknown> = {
          difficulty,
          variant,
          [`${prefix}_profile_id`]: makePublicProfileId(input.callerPlayerKey),
          [`${prefix}_nick`]: sanitizeGazyavaNickname(input.callerNickname) || current[`${prefix}Nick`],
          [`${prefix}_verified`]: input.callerVerified,
          [`${prefix}_score`]: score,
          [`${prefix}_ending_id`]: endingId,
          [`${prefix}_duration`]: durationSec,
          [`${prefix}_effort`]: effort.effortScore,
          [`${prefix}_features`]: effort.features,
          [`${prefix}_audit`]: audit.auditStatus,
          [`${prefix}_run_log`]: runLogPayload,
          [`${prefix}_submitted_at`]: nowIso,
        };

        await updateMatchRow(sb, current.id, updatePayload, "active");

        const reRead = await sb
          .from("kaplao_gazyava_pvp_matches")
          .select("*")
          .eq("id", current.id)
          .maybeSingle();
        if (reRead.data) {
          match = rowToMatch(reRead.data);
        }
      }
    } catch (err: any) {
      if (!isMissingRelationError(err)) {
        throw err;
      }
    }
  }

  if (!match) {
    const matches = await getFileMatches();
    const idx = matches.findIndex((m) => m.id === tokenPayload.matchId);
    if (idx < 0) {
      throw new Error("Матч не найден.");
    }
    const current = matches[idx];
    if (current.status !== "active") {
      return buildSettlementResponse(current, input.callerPlayerKey);
    }

    const isP1 = current.p1Key === input.callerPlayerKey;
    const isP2 = current.p2Key === input.callerPlayerKey;
    if (!isP1 && !isP2) {
      throw new Error("Игрок не является участником этого матча.");
    }

    if (isP1 && !current.p1Submitted) {
      current.mode = mode;
      current.variant = variant;
      current.p1Nick = sanitizeGazyavaNickname(input.callerNickname) || current.p1Nick;
      current.p1Verified = input.callerVerified;
      current.p1Score = score;
      current.p1Ending = endingId;
      current.p1Duration = durationSec;
      current.p1Effort = effort.effortScore;
      current.p1Features = effort.features;
      current.p1Audit = audit.auditStatus;
      current.p1Submitted = true;
      current.p1SubmittedAt = nowIso;
      current.p1Outcome = input.outcome;
      current.p1RunLog = runLogPayload;
    } else if (isP2 && !current.p2Submitted) {
      current.mode = mode;
      current.variant = variant;
      current.p2Nick = sanitizeGazyavaNickname(input.callerNickname) || current.p2Nick;
      current.p2Verified = input.callerVerified;
      current.p2Score = score;
      current.p2Ending = endingId;
      current.p2Duration = durationSec;
      current.p2Effort = effort.effortScore;
      current.p2Features = effort.features;
      current.p2Audit = audit.auditStatus;
      current.p2Submitted = true;
      current.p2SubmittedAt = nowIso;
      current.p2Outcome = input.outcome;
      current.p2RunLog = runLogPayload;
    }

    await saveFileMatches(matches);
    match = current;
  }

  const finalMatch = await settleMatchIfReady(match, false);
  const res = await buildSettlementResponse(finalMatch, input.callerPlayerKey);
  if (!res.settled) {
    return { ...res, waitingPeer: true };
  }
  return res;
}

export async function getPvpMatchSettlement(
  matchId: string,
  callerPlayerKey: string
): Promise<SettlementPublicResponse | null> {
  const sb = supabaseClient();
  let match: PvpMatchRecord | null = null;

  if (sb) {
    try {
      const res = await sb
        .from("kaplao_gazyava_pvp_matches")
        .select("*")
        .eq("id", matchId)
        .maybeSingle();
      if (!res.error && res.data) {
        match = rowToMatch(res.data);
      } else if (res.error && !isMissingRelationError(res.error)) {
        throw new Error(res.error.message);
      }
    } catch (err: any) {
      if (!isMissingRelationError(err)) {
        throw err;
      }
    }
  }

  if (!match) {
    const matches = await getFileMatches();
    match = matches.find((m) => m.id === matchId) || null;
  }

  if (!match) return null;
  if (match.p1Key !== callerPlayerKey && match.p2Key !== callerPlayerKey) {
    return null;
  }

  const finalMatch = await settleMatchIfReady(match, true);
  const res = await buildSettlementResponse(finalMatch, callerPlayerKey);
  if (!res.settled) {
    return { ...res, waitingPeer: true };
  }
  return res;
}

export async function recordUnrankedPvpResult(input: {
  playerKey: string;
  nickname: string;
  isVerifiedAccount: boolean;
  roomCode: string;
  seed: number;
  difficulty: "classic" | "hardcore";
  variant: "dirty" | "clean";
  outcome: "win" | "lose" | "draw";
  reasonCode?: string;
  score: number;
  endingId?: string;
  durationSec: number;
  goldenSips?: number;
  combos?: number;
  shopPurchases?: number;
  unflushedCount?: number;
  runLog?: unknown;
}): Promise<{ ok: boolean; recorded: boolean }> {
  const roomCode = String(input.roomCode || "ROOM")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8);
  const seed = Math.round(Number(input.seed) || 0);
  const matchKey = `unr_${roomCode}_${seed}`;
  const safeNick = sanitizeGazyavaNickname(input.nickname) || "Вась";
  const nowIso = new Date().toISOString();
  const difficulty: "classic" | "hardcore" = input.difficulty === "hardcore" ? "hardcore" : "classic";
  const mode = difficulty === "hardcore" ? "pvp_hardcore" : "pvp_classic";
  const variant = input.variant === "clean" ? "clean" : "dirty";
  const score = clampNum(Math.round(Number(input.score) || 0), 0, 50000);
  const durationSec = clampNum(Math.round(Number(input.durationSec) || 0), 0, 1800);
  const endingId = String(input.endingId || "kuraga").slice(0, 48);
  const myProfileId = makePublicProfileId(input.playerKey);

  const audit = auditGazyavaRun({
    mode,
    claimedScore: score,
    durationSec,
    endingId,
    goldenSips: input.goldenSips,
    combos: input.combos,
    shopPurchases: input.shopPurchases,
    unflushedCount: input.unflushedCount,
    runLog: input.runLog,
  });
  const effort = evaluatePlayerEffort(audit.sanitizedRunLog, durationSec, score);
  const compactEvents = audit.sanitizedRunLog.events.map((ev) => ({
    t: ev.t,
    gt: ev.gt,
    act: ev.act,
    type: ev.type,
    d: ev.d,
    s: ev.s,
  }));
  const reasonCode = input.reasonCode ? String(input.reasonCode).slice(0, 64) : undefined;
  const runLogPayload = {
    outcome: input.outcome,
    ...(reasonCode ? { reasonCode } : {}),
    auditSus: audit.auditStatus === "suspicious",
    auditFlags: audit.auditFlags,
    effortReasons: effort.reasons,
    events: compactEvents,
  };

  const initialFlags = ["unranked"];
  if (effort.effortScore < 0.25) initialFlags.push("low_effort_p1");
  if (audit.auditStatus === "suspicious") initialFlags.push("p1_audit_sus");

  const computeUnrankedClaimResolution = (m: PvpMatchRecord) => {
    const p1Rl =
      m.p1RunLog && typeof m.p1RunLog === "object" && !Array.isArray(m.p1RunLog)
        ? (m.p1RunLog as Record<string, any>)
        : null;
    const p1Events = p1Rl && Array.isArray(p1Rl.events) ? p1Rl.events : [];
    const simSec = Math.min(m.p1Duration, durationSec);
    const alt = detectAlternatingInput(p1Events, compactEvents, simSec);

    const flags = ["unranked"];
    if (alt.flagged) flags.push("alternating_input_alt");
    if (m.p1Effort != null && m.p1Effort < 0.25) flags.push("low_effort_p1");
    if (effort.effortScore < 0.25) flags.push("low_effort_p2");
    if (m.p1Audit === "suspicious") flags.push("p1_audit_sus");
    if (audit.auditStatus === "suspicious") flags.push("p2_audit_sus");

    let winnerKey: string | null = null;
    if (input.outcome === "win") {
      winnerKey = input.playerKey;
    } else if (m.p1Outcome === "win") {
      winnerKey = m.p1Key;
    } else if (input.outcome === "lose") {
      winnerKey = m.p1Key;
    } else if (m.p1Outcome === "lose") {
      winnerKey = input.playerKey;
    }

    const p1Reason = typeof p1Rl?.reasonCode === "string" && p1Rl.reasonCode ? String(p1Rl.reasonCode) : undefined;
    const winReason = winnerKey
      ? (winnerKey === m.p1Key ? p1Reason || reasonCode : reasonCode || p1Reason) || "unranked_win"
      : input.outcome === "draw" || m.p1Outcome === "draw"
      ? "draw"
      : "unranked_duel";

    return { flags, winnerKey, winReason };
  };

  const rating = await getOrCreateRating({
    playerKey: input.playerKey,
    nickname: safeNick,
    isVerifiedAccount: input.isVerifiedAccount,
  });

  let newlyRecorded = false;
  const sb = supabaseClient();

  if (sb) {
    try {
      const existingRes = await sb
        .from("kaplao_gazyava_pvp_matches")
        .select("*")
        .eq("match_key", matchKey)
        .maybeSingle();

      if (existingRes.error && isMissingRelationError(existingRes.error)) {
        // fall back to file
      } else {
        let row = existingRes.data;
        if (!row) {
          const inserted = await insertMatchRow(sb, {
            id: randomUUID(),
            match_key: matchKey,
            is_ranked: false,
            status: "active",
            room_code: roomCode,
            seed,
            vote_seed: 1,
            difficulty,
            variant,
            p1_key: input.playerKey,
            p1_profile_id: myProfileId,
            p1_nick: safeNick,
            p1_verified: input.isVerifiedAccount,
            p1_elo_before: rating.elo,
            p1_elo_after: rating.elo,
            p1_elo_delta: 0,
            p1_score: score,
            p1_ending_id: endingId,
            p1_duration: durationSec,
            p1_effort: effort.effortScore,
            p1_features: effort.features,
            p1_audit: audit.auditStatus,
            p1_run_log: runLogPayload,
            p1_submitted_at: nowIso,
            p2_key: "",
            p2_profile_id: "",
            p2_nick: "Соперник",
            p2_verified: false,
            p2_elo_before: STARTING_ELO,
            p2_elo_after: STARTING_ELO,
            p2_elo_delta: 0,
            p2_score: 0,
            p2_duration: 0,
            winner_key: input.outcome === "win" ? input.playerKey : null,
            win_reason:
              reasonCode ||
              (input.outcome === "win" ? "unranked_win" : input.outcome === "draw" ? "draw" : null),
            flags: initialFlags,
            created_at: nowIso,
          }).catch(() => null);

          if (inserted) {
            newlyRecorded = true;
          } else {
            const retry = await sb
              .from("kaplao_gazyava_pvp_matches")
              .select("*")
              .eq("match_key", matchKey)
              .maybeSingle();
            row = retry.data;
          }
        }

        if (row) {
          const m = rowToMatch(row);
          if (m.p1Key === input.playerKey || m.p2Key === input.playerKey) {
            return { ok: true, recorded: false };
          }
          if (!m.p2Key) {
            const { flags, winnerKey, winReason } = computeUnrankedClaimResolution(m);
            const claimP2 = await sb
              .from("kaplao_gazyava_pvp_matches")
              .update({
                p2_key: input.playerKey,
                p2_profile_id: myProfileId,
                p2_nick: safeNick,
                p2_verified: input.isVerifiedAccount,
                p2_elo_before: rating.elo,
                p2_elo_after: rating.elo,
                p2_score: score,
                p2_ending_id: endingId,
                p2_duration: durationSec,
                p2_effort: effort.effortScore,
                p2_features: effort.features,
                p2_audit: audit.auditStatus,
                p2_run_log: runLogPayload,
                p2_submitted_at: nowIso,
                status: "settled",
                winner_key: winnerKey,
                win_reason: winReason,
                flags,
                settled_at: nowIso,
              })
              .eq("id", m.id)
              .eq("p2_key", "")
              .select("id")
              .maybeSingle();
            if (claimP2.data) {
              newlyRecorded = true;
            }
          }
        }

        if (newlyRecorded) {
          if (input.outcome === "win") {
            await updateRatingRecord(input.playerKey, {
              unrankedWins: rating.unrankedWins + 1,
            });
          } else if (input.outcome === "lose") {
            await updateRatingRecord(input.playerKey, {
              unrankedLosses: rating.unrankedLosses + 1,
            });
          }
        }
        return { ok: true, recorded: newlyRecorded };
      }
    } catch (err: any) {
      if (!isMissingRelationError(err)) {
        console.error("[gazyava-pvp] recordUnrankedPvpResult error", err);
      }
    }
  }

  // File fallback
  const matches = await getFileMatches();
  let match = matches.find((m) => m.matchKey === matchKey);
  if (!match) {
    match = {
      id: randomUUID(),
      matchKey,
      isRanked: false,
      status: "active",
      roomCode,
      seed,
      voteSeed: 1,
      mode,
      variant,
      p1Key: input.playerKey,
      p1Nick: safeNick,
      p1Verified: input.isVerifiedAccount,
      p1EloBefore: rating.elo,
      p1EloAfter: rating.elo,
      p1EloDelta: 0,
      p1Score: score,
      p1Ending: endingId,
      p1Duration: durationSec,
      p1Effort: effort.effortScore,
      p1Features: effort.features,
      p1Audit: audit.auditStatus,
      p1Submitted: true,
      p1SubmittedAt: nowIso,
      p1Outcome: input.outcome,
      p1RunLog: runLogPayload,
      p2Key: "",
      p2Nick: "Соперник",
      p2Verified: false,
      p2EloBefore: STARTING_ELO,
      p2EloAfter: STARTING_ELO,
      p2EloDelta: 0,
      p2Score: 0,
      p2Ending: null,
      p2Duration: 0,
      p2Effort: null,
      p2Features: null,
      p2Audit: null,
      p2Submitted: false,
      p2SubmittedAt: null,
      p2Outcome: null,
      winnerKey: input.outcome === "win" ? input.playerKey : null,
      winReason:
        reasonCode ||
        (input.outcome === "win" ? "unranked_win" : input.outcome === "draw" ? "draw" : null),
      flags: initialFlags,
      createdAt: nowIso,
      settledAt: null,
    };
    matches.unshift(match);
    newlyRecorded = true;
    await saveFileMatches(matches);
  } else if (match.p1Key !== input.playerKey && match.p2Key !== input.playerKey && !match.p2Key) {
    const { flags, winnerKey, winReason } = computeUnrankedClaimResolution(match);
    match.p2Key = input.playerKey;
    match.p2Nick = safeNick;
    match.p2Verified = input.isVerifiedAccount;
    match.p2EloBefore = rating.elo;
    match.p2EloAfter = rating.elo;
    match.p2Score = score;
    match.p2Ending = endingId;
    match.p2Duration = durationSec;
    match.p2Effort = effort.effortScore;
    match.p2Features = effort.features;
    match.p2Audit = audit.auditStatus;
    match.p2Submitted = true;
    match.p2SubmittedAt = nowIso;
    match.p2Outcome = input.outcome;
    match.p2RunLog = runLogPayload;
    match.status = "settled";
    match.settledAt = nowIso;
    match.winnerKey = winnerKey;
    match.winReason = winReason;
    match.flags = flags;
    newlyRecorded = true;
    await saveFileMatches(matches);
  }

  if (newlyRecorded) {
    if (input.outcome === "win") {
      await updateRatingRecord(input.playerKey, { unrankedWins: rating.unrankedWins + 1 });
    } else if (input.outcome === "lose") {
      await updateRatingRecord(input.playerKey, { unrankedLosses: rating.unrankedLosses + 1 });
    }
  }

  return { ok: true, recorded: newlyRecorded };
}

// ============================================================================
// Ranked Leaderboard & Unified Public Player Profile
// ============================================================================

function ratingToLeaderboardEntry(
  r: PvpRatingRecord,
  position: number | null
): RankedLeaderboardEntry {
  const totalRanked = r.rankedWins + r.rankedLosses;
  const winrate = totalRanked > 0 ? Math.round((r.rankedWins / totalRanked) * 100) : 0;
  return {
    profileId: makePublicProfileId(r.playerKey),
    position,
    nickname: r.nickname,
    isVerifiedAccount: r.isVerifiedAccount,
    elo: r.elo,
    peakElo: r.peakElo,
    placementsDone: r.placementsDone,
    rankedWins: r.rankedWins,
    rankedLosses: r.rankedLosses,
    rankedWinrate: winrate,
    league: getGazyavaLeague(r.elo, r.placementsDone),
  };
}

export async function listRankedLeaderboard(
  limit = 50,
  callerPlayerKey?: string
): Promise<{
  entries: RankedLeaderboardEntry[];
  myEntry: RankedLeaderboardEntry | null;
  totalCount: number;
}> {
  const cap = clampNum(limit, 1, 100);
  const sb = supabaseClient();

  if (sb) {
    try {
      const countRes = await sb
        .from("kaplao_gazyava_pvp_ratings")
        .select("*", { count: "exact", head: true })
        .gte("placements_done", 3);

      if (countRes.error) {
        if (!isMissingRelationError(countRes.error)) {
          throw new Error(countRes.error.message);
        }
      } else {
        const totalCount = countRes.count ?? 0;

        const topRes = await sb
          .from("kaplao_gazyava_pvp_ratings")
          .select("*")
          .gte("placements_done", 3)
          .order("elo", { ascending: false })
          .order("ranked_wins", { ascending: false })
          .limit(cap);

        if (topRes.error) {
          throw new Error(topRes.error.message);
        }

        const topRatings = (topRes.data || []).map(rowToRating);
        const entries = topRatings.map((r, idx) => ratingToLeaderboardEntry(r, idx + 1));

        let myEntry: RankedLeaderboardEntry | null = null;
        if (callerPlayerKey) {
          const idxInTop = topRatings.findIndex((r) => r.playerKey === callerPlayerKey);
          if (idxInTop >= 0) {
            myEntry = entries[idxInTop];
          } else {
            const myRes = await sb
              .from("kaplao_gazyava_pvp_ratings")
              .select("*")
              .eq("player_key", callerPlayerKey)
              .maybeSingle();

            if (myRes.data) {
              const mine = rowToRating(myRes.data);
              if (mine.placementsDone >= 3) {
                const betterEloRes = await sb
                  .from("kaplao_gazyava_pvp_ratings")
                  .select("*", { count: "exact", head: true })
                  .gte("placements_done", 3)
                  .gt("elo", mine.elo);
                const tieWinsRes = await sb
                  .from("kaplao_gazyava_pvp_ratings")
                  .select("*", { count: "exact", head: true })
                  .gte("placements_done", 3)
                  .eq("elo", mine.elo)
                  .gt("ranked_wins", mine.rankedWins);
                const pos = (betterEloRes.count ?? 0) + (tieWinsRes.count ?? 0) + 1;
                myEntry = ratingToLeaderboardEntry(mine, pos);
              } else {
                myEntry = ratingToLeaderboardEntry(mine, null);
              }
            }
          }
        }

        return { entries, myEntry, totalCount };
      }
    } catch (err: any) {
      if (!isMissingRelationError(err)) {
        console.error("[gazyava-pvp] listRankedLeaderboard error", err);
        throw err;
      }
    }
  }

  // File fallback
  const ratings = await getFileRatings();
  const sorted = ratings
    .filter((r) => r.placementsDone >= 3)
    .sort((a, b) => (b.elo !== a.elo ? b.elo - a.elo : b.rankedWins - a.rankedWins));

  const entries = sorted.slice(0, cap).map((r, idx) => ratingToLeaderboardEntry(r, idx + 1));
  let myEntry: RankedLeaderboardEntry | null = null;
  if (callerPlayerKey) {
    const posIdx = sorted.findIndex((r) => r.playerKey === callerPlayerKey);
    if (posIdx >= 0) {
      myEntry = ratingToLeaderboardEntry(sorted[posIdx], posIdx + 1);
    } else {
      const mine = ratings.find((r) => r.playerKey === callerPlayerKey);
      if (mine) myEntry = ratingToLeaderboardEntry(mine, null);
    }
  }

  return { entries, myEntry, totalCount: sorted.length };
}

async function resolvePlayerKeyFromProfileId(profileId: string): Promise<string | null> {
  const cached = profileIdToPlayerKeyCache.get(profileId);
  if (cached) return cached;

  const sb = supabaseClient();
  if (sb) {
    try {
      const directRes = await sb
        .from("kaplao_gazyava_pvp_ratings")
        .select("player_key")
        .eq("profile_id", profileId)
        .maybeSingle();
      if (!directRes.error && directRes.data?.player_key) {
        const pk = String(directRes.data.player_key);
        profileIdToPlayerKeyCache.set(profileId, pk);
        return pk;
      }
    } catch {}

    try {
      const scoresRes = await sb.from("kaplao_gazyava_scores").select("player_key");
      if (!scoresRes.error && scoresRes.data) {
        for (const row of scoresRes.data as any[]) {
          const pk = String(row.player_key || "");
          if (pk && makePublicProfileId(pk) === profileId) {
            return pk;
          }
        }
      }
    } catch {}
  }

  const fileRatings = await getFileRatings();
  for (const r of fileRatings) {
    if (makePublicProfileId(r.playerKey) === profileId) {
      return r.playerKey;
    }
  }

  const scoresFile = await readJsonFile<{ scores: Array<{ playerKey: string }> }>(
    "gazyava-leaderboard.json",
    { scores: [] }
  );
  for (const s of scoresFile.scores || []) {
    if (s.playerKey && makePublicProfileId(s.playerKey) === profileId) {
      return s.playerKey;
    }
  }

  return null;
}

function mapMatchToPublicRecent(
  row: {
    id: string;
    isRanked: boolean;
    status: string;
    difficulty: "classic" | "hardcore";
    variant: "dirty" | "clean";
    p1Key: string;
    p1Nick: string;
    p1Score: number;
    p1EloDelta: number;
    p2Key: string;
    p2Nick: string;
    p2Score: number;
    p2EloDelta: number;
    winnerKey: string | null;
    createdAt: string;
  },
  playerKey: string
): PublicRecentMatch {
  const isP1 = row.p1Key === playerKey;
  const oppKey = isP1 ? row.p2Key : row.p1Key;
  let result: "W" | "L" | "D" | "V" = "D";
  if (row.status === "void") {
    result = "V";
  } else if (row.winnerKey === playerKey) {
    result = "W";
  } else if (row.winnerKey && row.winnerKey !== playerKey) {
    result = "L";
  }

  return {
    id: row.id,
    isRanked: row.isRanked,
    difficulty: row.difficulty,
    variant: row.variant,
    result,
    myScore: isP1 ? row.p1Score : row.p2Score,
    oppScore: isP1 ? row.p2Score : row.p1Score,
    oppNick: (isP1 ? row.p2Nick : row.p1Nick) || "Соперник",
    oppProfileId: oppKey ? makePublicProfileId(oppKey) : null,
    eloDelta: row.isRanked ? (isP1 ? row.p1EloDelta : row.p2EloDelta) : 0,
    createdAt: row.createdAt,
  };
}

async function getRecentMatchesForPlayer(playerKey: string): Promise<PublicRecentMatch[]> {
  const sb = supabaseClient();
  let fetchedFromSb = false;

  if (sb) {
    try {
      const cols =
        "id, is_ranked, status, difficulty, variant, p1_key, p1_nick, p1_score, p1_elo_delta, p2_key, p2_nick, p2_score, p2_elo_delta, winner_key, created_at";
      const [r1, r2] = await Promise.all([
        sb
          .from("kaplao_gazyava_pvp_matches")
          .select(cols)
          .eq("p1_key", playerKey)
          .in("status", ["settled", "void"])
          .order("created_at", { ascending: false })
          .limit(10),
        sb
          .from("kaplao_gazyava_pvp_matches")
          .select(cols)
          .eq("p2_key", playerKey)
          .in("status", ["settled", "void"])
          .order("created_at", { ascending: false })
          .limit(10),
      ]);

      if (!r1.error && !r2.error) {
        fetchedFromSb = true;
        const byId = new Map<string, any>();
        for (const item of [...(r1.data || []), ...(r2.data || [])]) {
          if (item && item.id) byId.set(String(item.id), item);
        }
        return Array.from(byId.values())
          .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")))
          .slice(0, 10)
          .map((row) =>
            mapMatchToPublicRecent(
              {
                id: String(row.id),
                isRanked: row.is_ranked !== false,
                status: String(row.status || "settled"),
                difficulty: row.difficulty === "hardcore" ? "hardcore" : "classic",
                variant: row.variant === "clean" ? "clean" : "dirty",
                p1Key: String(row.p1_key || ""),
                p1Nick: String(row.p1_nick || "Вась"),
                p1Score: Number(row.p1_score) || 0,
                p1EloDelta: Number(row.p1_elo_delta) || 0,
                p2Key: String(row.p2_key || ""),
                p2Nick: String(row.p2_nick || "Вась"),
                p2Score: Number(row.p2_score) || 0,
                p2EloDelta: Number(row.p2_elo_delta) || 0,
                winnerKey: row.winner_key ? String(row.winner_key) : null,
                createdAt: String(row.created_at || new Date().toISOString()),
              },
              playerKey
            )
          );
      }
      if ((r1.error && !isMissingRelationError(r1.error)) || (r2.error && !isMissingRelationError(r2.error))) {
        console.error("[gazyava-pvp] getRecentMatchesForPlayer error", r1.error || r2.error);
      }
    } catch {}
  }

  if (!fetchedFromSb) {
    const matches = await getFileMatches();
    return matches
      .filter(
        (m) =>
          (m.status === "settled" || m.status === "void") &&
          (m.p1Key === playerKey || m.p2Key === playerKey)
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 10)
      .map((m) =>
        mapMatchToPublicRecent(
          {
            id: m.id,
            isRanked: m.isRanked,
            status: m.status,
            difficulty: m.mode === "pvp_hardcore" ? "hardcore" : "classic",
            variant: m.variant,
            p1Key: m.p1Key,
            p1Nick: m.p1Nick,
            p1Score: m.p1Score,
            p1EloDelta: m.p1EloDelta,
            p2Key: m.p2Key,
            p2Nick: m.p2Nick,
            p2Score: m.p2Score,
            p2EloDelta: m.p2EloDelta,
            winnerKey: m.winnerKey,
            createdAt: m.createdAt,
          },
          playerKey
        )
      );
  }

  return [];
}

export async function getPublicPlayerProfile(
  profileIdOrPlayerKey: string,
  callerMeta?: { nickname?: string; isVerifiedAccount?: boolean }
): Promise<PublicPlayerProfile | null> {
  const isProfileId = profileIdOrPlayerKey.startsWith("p_");
  const playerKey = isProfileId
    ? await resolvePlayerKeyFromProfileId(profileIdOrPlayerKey)
    : profileIdOrPlayerKey;

  if (!playerKey) return null;

  const [rating, recentMatches] = await Promise.all([
    getRatingByKey(playerKey),
    getRecentMatchesForPlayer(playerKey),
  ]);

  // Fetch solo best scores from kaplao_gazyava_scores (or file fallback)
  let classicBest: { score: number; rank: string } | null = null;
  let hardcoreBest: { score: number; rank: string } | null = null;
  let soloNick = "";
  let soloVerified = false;

  const sb = supabaseClient();
  let fetchedFromSb = false;
  if (sb) {
    try {
      const scoresRes = await sb
        .from("kaplao_gazyava_scores")
        .select("mode, score, rank, nickname, is_verified_account")
        .eq("player_key", playerKey);
      if (!scoresRes.error) {
        fetchedFromSb = true;
        for (const row of (scoresRes.data || []) as any[]) {
          const sc = Number(row.score) || 0;
          const rk = String(row.rank || computeGazyavaRank(sc));
          if (!soloNick && row.nickname) soloNick = String(row.nickname);
          if (row.is_verified_account) soloVerified = true;
          if (row.mode === "classic") classicBest = { score: sc, rank: rk };
          else if (row.mode === "hardcore") hardcoreBest = { score: sc, rank: rk };
        }
      }
    } catch {}
  }

  if (!fetchedFromSb) {
    const scoresFile = await readJsonFile<{
      scores: Array<{
        playerKey: string;
        mode: string;
        score: number;
        rank: string;
        nickname: string;
        isVerifiedAccount: boolean;
      }>;
    }>("gazyava-leaderboard.json", { scores: [] });
    for (const row of scoresFile.scores || []) {
      if (row.playerKey !== playerKey) continue;
      if (!soloNick && row.nickname) soloNick = row.nickname;
      if (row.isVerifiedAccount) soloVerified = true;
      if (row.mode === "classic") classicBest = { score: row.score, rank: row.rank };
      else if (row.mode === "hardcore") hardcoreBest = { score: row.score, rank: row.rank };
    }
  }

  // If external profileId has no rating, solo scores, or match history, return null
  if (isProfileId && !rating && !classicBest && !hardcoreBest && recentMatches.length === 0) {
    return null;
  }

  const elo = rating?.elo ?? STARTING_ELO;
  const peakElo = rating?.peakElo ?? STARTING_ELO;
  const placementsDone = rating?.placementsDone ?? 0;
  const rankedWins = rating?.rankedWins ?? 0;
  const rankedLosses = rating?.rankedLosses ?? 0;
  const unrankedWins = rating?.unrankedWins ?? 0;
  const unrankedLosses = rating?.unrankedLosses ?? 0;

  const totalRanked = rankedWins + rankedLosses;
  const totalUnranked = unrankedWins + unrankedLosses;

  return {
    profileId: makePublicProfileId(playerKey),
    nickname:
      rating?.nickname ||
      soloNick ||
      sanitizeGazyavaNickname(callerMeta?.nickname || "") ||
      "Вась",
    isVerifiedAccount: Boolean(
      rating?.isVerifiedAccount || soloVerified || callerMeta?.isVerifiedAccount
    ),
    league: getGazyavaLeague(elo, placementsDone),
    elo,
    peakElo,
    placementsDone,
    rankedWins,
    rankedLosses,
    rankedWinrate: totalRanked > 0 ? Math.round((rankedWins / totalRanked) * 100) : 0,
    unrankedWins,
    unrankedLosses,
    unrankedWinrate: totalUnranked > 0 ? Math.round((unrankedWins / totalUnranked) * 100) : 0,
    classicBest,
    hardcoreBest,
    recentMatches,
  };
}

// ============================================================================
// Admin Panel Functions
// ============================================================================

export type AdminPvpMatchItem = {
  id: string;
  matchKey: string | null;
  isRanked: boolean;
  status: "active" | "settled" | "void";
  roomCode: string;
  mode: "pvp_classic" | "pvp_hardcore";
  variant: "dirty" | "clean";
  p1Nick: string;
  p1Verified: boolean;
  p1EloBefore: number;
  p1EloAfter: number;
  p1EloDelta: number;
  p1Score: number;
  p1Ending: string | null;
  p1Duration: number;
  p1Effort: number | null;
  p1Features: EffortFeatures | Record<string, unknown> | null;
  p1Audit: string | null;
  p1EffortReasons: string[];
  p1EventCount: number;
  p2Nick: string;
  p2Verified: boolean;
  p2EloBefore: number;
  p2EloAfter: number;
  p2EloDelta: number;
  p2Score: number;
  p2Ending: string | null;
  p2Duration: number;
  p2Effort: number | null;
  p2Features: EffortFeatures | Record<string, unknown> | null;
  p2Audit: string | null;
  p2EffortReasons: string[];
  p2EventCount: number;
  winnerSide: "p1" | "p2" | null;
  winReason: string | null;
  overlapRatio: number | null;
  flags: string[];
  createdAt: string;
  settledAt: string | null;
};

export type AdminPvpMatchDetail = AdminPvpMatchItem & {
  seed: number;
  p1Key: string;
  p2Key: string;
  p1Outcome: string | null;
  p2Outcome: string | null;
  p1ReasonCode: string | null;
  p2ReasonCode: string | null;
  p1Events: unknown[];
  p2Events: unknown[];
  p1AuditFlags: string[];
  p2AuditFlags: string[];
  altMetrics: {
    b1Count: number;
    b2Count: number;
    bothCount: number;
  } | null;
};

export type AdminPvpPlayerRow = {
  playerKey: string;
  profileId: string;
  nickname: string;
  email: string | null;
  isVerifiedAccount: boolean;
  elo: number;
  peakElo: number;
  placementsDone: number;
  rankedWins: number;
  rankedLosses: number;
  rankedWinrate: number;
  voidMatches: number;
  unrankedWins: number;
  unrankedLosses: number;
  unrankedWinrate: number;
  cooldownUntil: string | null;
  updatedAt: string;
};

function extractRunLogMeta(
  runLog: unknown,
  durationSec: number,
  score: number
): {
  events: unknown[];
  auditFlags: string[];
  effortReasons: string[];
  reasonCode: string | null;
} {
  const rl =
    runLog && typeof runLog === "object" && !Array.isArray(runLog)
      ? (runLog as Record<string, any>)
      : null;
  const events = rl && Array.isArray(rl.events) ? rl.events : [];
  const auditFlags = rl && Array.isArray(rl.auditFlags) ? rl.auditFlags.map(String) : [];
  const reasonCode =
    typeof rl?.reasonCode === "string" && rl.reasonCode.trim() ? rl.reasonCode.trim() : null;
  let effortReasons: string[] = [];
  if (rl && Array.isArray(rl.effortReasons)) {
    effortReasons = rl.effortReasons.map(String);
  } else if (events.length > 0) {
    effortReasons = evaluatePlayerEffort({ events }, durationSec, score).reasons;
  }
  return { events, auditFlags, effortReasons, reasonCode };
}

function computeMatchAltMetrics(
  m: PvpMatchRecord,
  p1Events: unknown[],
  p2Events: unknown[]
): {
  overlapRatio: number | null;
  altMetrics: { b1Count: number; b2Count: number; bothCount: number } | null;
} {
  if (!m.p1Key || !m.p2Key || p1Events.length === 0 || p2Events.length === 0) {
    return { overlapRatio: null, altMetrics: null };
  }
  const simSec = Math.min(m.p1Duration, m.p2Duration);
  const alt = detectAlternatingInput(p1Events, p2Events, simSec);
  if (simSec < 25 || alt.b1Count < 8 || alt.b2Count < 8) {
    return {
      overlapRatio: null,
      altMetrics: {
        b1Count: alt.b1Count,
        b2Count: alt.b2Count,
        bothCount: alt.bothCount,
      },
    };
  }
  return {
    overlapRatio: alt.overlapRatio,
    altMetrics: {
      b1Count: alt.b1Count,
      b2Count: alt.b2Count,
      bothCount: alt.bothCount,
    },
  };
}

function toAdminMatchItem(m: PvpMatchRecord): AdminPvpMatchItem {
  const p1Meta = extractRunLogMeta(m.p1RunLog, m.p1Duration, m.p1Score);
  const p2Meta = extractRunLogMeta(m.p2RunLog, m.p2Duration, m.p2Score);
  const { overlapRatio } = computeMatchAltMetrics(m, p1Meta.events, p2Meta.events);

  return {
    id: m.id,
    matchKey: m.matchKey,
    isRanked: m.isRanked,
    status: m.status,
    roomCode: m.roomCode,
    mode: m.mode,
    variant: m.variant,
    p1Nick: m.p1Nick,
    p1Verified: m.p1Verified,
    p1EloBefore: m.p1EloBefore,
    p1EloAfter: m.p1EloAfter,
    p1EloDelta: m.p1EloDelta,
    p1Score: m.p1Score,
    p1Ending: m.p1Ending,
    p1Duration: m.p1Duration,
    p1Effort: m.p1Effort,
    p1Features: cleanFeaturesForDisplay(m.p1Features),
    p1Audit: m.p1Audit,
    p1EffortReasons: p1Meta.effortReasons,
    p1EventCount: p1Meta.events.length,
    p2Nick: m.p2Nick,
    p2Verified: m.p2Verified,
    p2EloBefore: m.p2EloBefore,
    p2EloAfter: m.p2EloAfter,
    p2EloDelta: m.p2EloDelta,
    p2Score: m.p2Score,
    p2Ending: m.p2Ending,
    p2Duration: m.p2Duration,
    p2Effort: m.p2Effort,
    p2Features: cleanFeaturesForDisplay(m.p2Features),
    p2Audit: m.p2Audit,
    p2EffortReasons: p2Meta.effortReasons,
    p2EventCount: p2Meta.events.length,
    winnerSide: m.winnerKey === m.p1Key ? "p1" : m.winnerKey === m.p2Key ? "p2" : null,
    winReason: m.winReason,
    overlapRatio,
    flags: m.flags,
    createdAt: m.createdAt,
    settledAt: m.settledAt,
  };
}

function toAdminMatchDetail(m: PvpMatchRecord): AdminPvpMatchDetail {
  const base = toAdminMatchItem(m);
  const p1Meta = extractRunLogMeta(m.p1RunLog, m.p1Duration, m.p1Score);
  const p2Meta = extractRunLogMeta(m.p2RunLog, m.p2Duration, m.p2Score);
  const { overlapRatio, altMetrics } = computeMatchAltMetrics(m, p1Meta.events, p2Meta.events);

  return {
    ...base,
    overlapRatio,
    seed: m.seed,
    p1Key: m.p1Key,
    p2Key: m.p2Key,
    p1Outcome: m.p1Outcome,
    p2Outcome: m.p2Outcome,
    p1ReasonCode: p1Meta.reasonCode,
    p2ReasonCode: p2Meta.reasonCode,
    p1Events: p1Meta.events,
    p2Events: p2Meta.events,
    p1AuditFlags: p1Meta.auditFlags,
    p2AuditFlags: p2Meta.auditFlags,
    altMetrics,
  };
}

function isFlaggedMatchRecord(m: PvpMatchRecord): boolean {
  return (
    m.status === "void" ||
    m.flags.some((f) => f !== "unranked") ||
    m.p1Audit === "suspicious" ||
    m.p2Audit === "suspicious"
  );
}

export async function listAdminPvpMatches(
  filter: "all" | "ranked" | "unranked" | "flagged" = "all",
  limit = 150
): Promise<AdminPvpMatchItem[]> {
  const cap = clampNum(limit, 1, 150);
  const sb = supabaseClient();

  if (sb) {
    try {
      let query = sb
        .from("kaplao_gazyava_pvp_matches")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(cap);

      if (filter === "ranked") {
        query = query.eq("is_ranked", true);
      } else if (filter === "unranked") {
        query = query.eq("is_ranked", false);
      }

      const res = await query;
      if (res.error) {
        if (!isMissingRelationError(res.error)) {
          throw new Error(res.error.message);
        }
      } else {
        let items = (res.data || []).map(rowToMatch);
        if (filter === "flagged") {
          items = items.filter(isFlaggedMatchRecord);
        }
        return items.map(toAdminMatchItem);
      }
    } catch (err: any) {
      if (!isMissingRelationError(err)) {
        console.error("[gazyava-pvp] listAdminPvpMatches error", err);
        throw err;
      }
    }
  }

  let matches = (await getFileMatches())
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  if (filter === "ranked") {
    matches = matches.filter((m) => m.isRanked);
  } else if (filter === "unranked") {
    matches = matches.filter((m) => !m.isRanked);
  } else if (filter === "flagged") {
    matches = matches.filter(isFlaggedMatchRecord);
  }

  return matches.slice(0, cap).map(toAdminMatchItem);
}

export async function getAdminPvpMatchDetail(matchId: string): Promise<AdminPvpMatchDetail | null> {
  if (!matchId) return null;
  const sb = supabaseClient();

  if (sb) {
    try {
      const res = await sb
        .from("kaplao_gazyava_pvp_matches")
        .select("*")
        .eq("id", matchId)
        .maybeSingle();

      if (!res.error) {
        if (res.data) {
          return toAdminMatchDetail(rowToMatch(res.data));
        }
      } else if (!isMissingRelationError(res.error)) {
        throw new Error(res.error.message);
      }
    } catch (err: any) {
      if (!isMissingRelationError(err)) {
        console.error("[gazyava-pvp] getAdminPvpMatchDetail error", err);
        throw err;
      }
    }
  }

  const matches = await getFileMatches();
  const found = matches.find((m) => m.id === matchId);
  return found ? toAdminMatchDetail(found) : null;
}

export async function deleteAdminPvpMatch(matchId: string): Promise<boolean> {
  if (!matchId) return false;
  let deleted = false;
  const sb = supabaseClient();

  if (sb) {
    try {
      const res = await sb
        .from("kaplao_gazyava_pvp_matches")
        .delete()
        .eq("id", matchId)
        .select("id");
      if (!res.error) {
        if ((res.data?.length || 0) > 0) deleted = true;
      } else if (!isMissingRelationError(res.error)) {
        throw new Error(res.error.message);
      }
    } catch (err: any) {
      if (!isMissingRelationError(err)) {
        console.error("[gazyava-pvp] deleteAdminPvpMatch error", err);
        throw err;
      }
    }
  }

  const matches = await getFileMatches();
  const next = matches.filter((m) => m.id !== matchId);
  if (next.length !== matches.length) {
    await saveFileMatches(next);
    deleted = true;
  }

  return deleted;
}

function ratingToAdminPlayerRow(r: PvpRatingRecord, emailOverride?: string | null): AdminPvpPlayerRow {
  const totalRanked = r.rankedWins + r.rankedLosses;
  const totalUnranked = r.unrankedWins + r.unrankedLosses;
  const email =
    emailOverride !== undefined
      ? emailOverride
      : r.playerKey.startsWith("user:")
      ? r.playerKey.slice(5)
      : null;

  return {
    playerKey: r.playerKey,
    profileId: makePublicProfileId(r.playerKey),
    nickname: r.nickname,
    email,
    isVerifiedAccount: r.isVerifiedAccount,
    elo: r.elo,
    peakElo: r.peakElo,
    placementsDone: r.placementsDone,
    rankedWins: r.rankedWins,
    rankedLosses: r.rankedLosses,
    rankedWinrate: totalRanked > 0 ? Math.round((r.rankedWins / totalRanked) * 100) : 0,
    voidMatches: r.voidMatches,
    unrankedWins: r.unrankedWins,
    unrankedLosses: r.unrankedLosses,
    unrankedWinrate: totalUnranked > 0 ? Math.round((r.unrankedWins / totalUnranked) * 100) : 0,
    cooldownUntil: r.cooldownUntil,
    updatedAt: r.updatedAt,
  };
}

export async function listAdminPvpPlayers(limit = 200): Promise<AdminPvpPlayerRow[]> {
  const cap = clampNum(limit, 1, 500);
  const sb = supabaseClient();

  if (sb) {
    try {
      const res = await sb
        .from("kaplao_gazyava_pvp_ratings")
        .select("*")
        .order("updated_at", { ascending: false })
        .limit(cap);

      if (!res.error) {
        return (res.data || []).map((row: Record<string, any>) =>
          ratingToAdminPlayerRow(
            rowToRating(row),
            row.email ? String(row.email) : row.player_key?.startsWith("user:") ? String(row.player_key).slice(5) : null
          )
        );
      }
      if (!isMissingRelationError(res.error)) {
        throw new Error(res.error.message);
      }
    } catch (err: any) {
      if (!isMissingRelationError(err)) {
        console.error("[gazyava-pvp] listAdminPvpPlayers error", err);
        throw err;
      }
    }
  }

  const ratings = await getFileRatings();
  return ratings
    .slice()
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, cap)
    .map((r) => ratingToAdminPlayerRow(r));
}

export async function adminUpdatePvpPlayerStats(input: {
  playerKey: string;
  nickname?: string;
  elo?: number;
  peakElo?: number;
  placementsDone?: number;
  rankedWins?: number;
  rankedLosses?: number;
  unrankedWins?: number;
  unrankedLosses?: number;
  clearCooldown?: boolean;
}): Promise<AdminPvpPlayerRow | null> {
  const playerKey = String(input.playerKey || "").trim();
  if (!playerKey) return null;

  const existing = await getRatingByKey(playerKey);
  if (!existing) return null;

  const nextElo =
    input.elo !== undefined && Number.isFinite(Number(input.elo))
      ? clampNum(Math.round(Number(input.elo)), 100, 6000)
      : existing.elo;

  const rawPeak =
    input.peakElo !== undefined && Number.isFinite(Number(input.peakElo))
      ? clampNum(Math.round(Number(input.peakElo)), 100, 6000)
      : existing.peakElo;
  const nextPeakElo = Math.max(rawPeak, nextElo);

  const patch: Parameters<typeof updateRatingRecord>[1] = {
    elo: nextElo,
    peakElo: nextPeakElo,
  };

  if (input.nickname !== undefined) {
    const safeNick = sanitizeGazyavaNickname(input.nickname);
    if (safeNick) patch.nickname = safeNick;
  }
  if (input.placementsDone !== undefined && Number.isFinite(Number(input.placementsDone))) {
    patch.placementsDone = clampNum(Math.round(Number(input.placementsDone)), 0, 3);
  }
  if (input.rankedWins !== undefined && Number.isFinite(Number(input.rankedWins))) {
    patch.rankedWins = clampNum(Math.round(Number(input.rankedWins)), 0, 99999);
  }
  if (input.rankedLosses !== undefined && Number.isFinite(Number(input.rankedLosses))) {
    patch.rankedLosses = clampNum(Math.round(Number(input.rankedLosses)), 0, 99999);
  }
  if (input.unrankedWins !== undefined && Number.isFinite(Number(input.unrankedWins))) {
    patch.unrankedWins = clampNum(Math.round(Number(input.unrankedWins)), 0, 99999);
  }
  if (input.unrankedLosses !== undefined && Number.isFinite(Number(input.unrankedLosses))) {
    patch.unrankedLosses = clampNum(Math.round(Number(input.unrankedLosses)), 0, 99999);
  }
  if (input.clearCooldown) {
    patch.cooldownUntil = null;
  }

  await updateRatingRecord(playerKey, patch);

  const updated = await getRatingByKey(playerKey);
  return updated ? ratingToAdminPlayerRow(updated) : null;
}

export async function adminDeletePvpPlayer(playerKey: string): Promise<boolean> {
  const key = String(playerKey || "").trim();
  if (!key) return false;
  let deleted = false;
  const sb = supabaseClient();

  if (sb) {
    try {
      const res = await sb
        .from("kaplao_gazyava_pvp_ratings")
        .delete()
        .eq("player_key", key)
        .select("player_key");
      if (!res.error) {
        if ((res.data?.length || 0) > 0) deleted = true;
      } else if (!isMissingRelationError(res.error)) {
        throw new Error(res.error.message);
      }
    } catch (err: any) {
      if (!isMissingRelationError(err)) {
        console.error("[gazyava-pvp] adminDeletePvpPlayer error", err);
        throw err;
      }
    }
  }

  const ratings = await getFileRatings();
  const next = ratings.filter((r) => r.playerKey !== key);
  if (next.length !== ratings.length) {
    await saveFileRatings(next);
    deleted = true;
  }

  return deleted;
}

export async function voidAdminPvpMatch(matchId: string): Promise<{ ok: boolean; reverted: boolean }> {
  if (!matchId) return { ok: false, reverted: false };
  const sb = supabaseClient();
  let match: PvpMatchRecord | null = null;
  let wasSettled = false;

  if (sb) {
    try {
      const existingRes = await sb
        .from("kaplao_gazyava_pvp_matches")
        .select("*")
        .eq("id", matchId)
        .maybeSingle();

      if (!existingRes.error && existingRes.data) {
        const cur = rowToMatch(existingRes.data);
        if (cur.status === "void") {
          return { ok: true, reverted: false };
        }
        const nextFlags = Array.from(new Set([...cur.flags, "admin_voided"]));
        if (cur.status === "settled") {
          const upd = await sb
            .from("kaplao_gazyava_pvp_matches")
            .update({ status: "void", flags: nextFlags })
            .eq("id", matchId)
            .eq("status", "settled")
            .select("*")
            .maybeSingle();
          if (upd.data) {
            match = rowToMatch(upd.data);
            wasSettled = true;
          }
        } else {
          const upd = await sb
            .from("kaplao_gazyava_pvp_matches")
            .update({ status: "void", flags: nextFlags })
            .eq("id", matchId)
            .select("*")
            .maybeSingle();
          if (upd.data) {
            match = rowToMatch(upd.data);
          }
        }
      } else if (existingRes.error && !isMissingRelationError(existingRes.error)) {
        throw new Error(existingRes.error.message);
      }
    } catch (err: any) {
      if (!isMissingRelationError(err)) {
        console.error("[gazyava-pvp] voidAdminPvpMatch error", err);
        throw err;
      }
    }
  }

  if (!match) {
    const matches = await getFileMatches();
    const idx = matches.findIndex((m) => m.id === matchId);
    if (idx < 0) return { ok: false, reverted: false };
    if (matches[idx].status === "void") return { ok: true, reverted: false };
    wasSettled = matches[idx].status === "settled";
    matches[idx].status = "void";
    matches[idx].flags = Array.from(new Set([...matches[idx].flags, "admin_voided"]));
    await saveFileMatches(matches);
    match = matches[idx];
  }

  if (match && match.isRanked) {
    const r1 = await getRatingByKey(match.p1Key);
    if (r1) {
      await updateRatingRecord(r1.playerKey, {
        ...(wasSettled
          ? {
              elo: clampNum(r1.elo - match.p1EloDelta, 100, 6000),
              rankedWins:
                match.winnerKey === r1.playerKey && !match.flags.includes("low_effort_loser")
                  ? Math.max(0, r1.rankedWins - 1)
                  : r1.rankedWins,
              rankedLosses:
                match.winnerKey && match.winnerKey !== r1.playerKey
                  ? Math.max(0, r1.rankedLosses - 1)
                  : r1.rankedLosses,
            }
          : {}),
        voidMatches: (r1.voidMatches || 0) + 1,
      });
    }

    const r2 = await getRatingByKey(match.p2Key);
    if (r2) {
      await updateRatingRecord(r2.playerKey, {
        ...(wasSettled
          ? {
              elo: clampNum(r2.elo - match.p2EloDelta, 100, 6000),
              rankedWins:
                match.winnerKey === r2.playerKey && !match.flags.includes("low_effort_loser")
                  ? Math.max(0, r2.rankedWins - 1)
                  : r2.rankedWins,
              rankedLosses:
                match.winnerKey && match.winnerKey !== r2.playerKey
                  ? Math.max(0, r2.rankedLosses - 1)
                  : r2.rankedLosses,
            }
          : {}),
        voidMatches: (r2.voidMatches || 0) + 1,
      });
    }
  }

  return { ok: true, reverted: wasSettled };
}

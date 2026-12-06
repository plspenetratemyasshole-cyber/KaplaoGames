import { getSupabase } from "./supabase";
import { deleteTimewebObject, isTimewebS3Configured } from "./timeweb-s3";

export const DUEL_MAP_RANKS = ["F", "E", "D", "C", "B", "A", "S"] as const;
export type DuelMapRank = (typeof DUEL_MAP_RANKS)[number];

export function rankToOrder(rank: string): number {
  const idx = DUEL_MAP_RANKS.indexOf(normalizeDuelRank(rank));
  return idx >= 0 ? idx : 3;
}

export function normalizeDuelRank(raw: string): DuelMapRank {
  const upper = String(raw ?? "").trim().toUpperCase();
  if ((DUEL_MAP_RANKS as readonly string[]).includes(upper)) {
    return upper as DuelMapRank;
  }
  return "C";
}

export interface DuelMapMeta {
  id: string;
  title: string;
  description: string;
  rank: DuelMapRank;
  rankOrder: number;
  isActive: boolean;
  sourceLevelId: string | null;
  archiveKey: string | null;
  payloadType: "json" | "zip";
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface DuelHostStatus {
  online: boolean;
  activeHosts: number;
  availableSlots: number;
}

export interface DuelQueueSyncResult {
  queueStatus: "idle" | "searching" | "matched";
  matchId: string | null;
  matchStatus: string | null;
  hostIp: string | null;
  hostPort: number | null;
  opponentNickname: string | null;
  matchSecret: string | null;
  searchingCount: number;
  error?: string;
}

export interface DuelPlayerStats {
  email: string;
  nickname: string;
  matchesPlayed: number;
  wins: number;
  losses: number;
  winratePercent: number;
  roundsWon: number;
  roundsLost: number;
  currentWinStreak: number;
  bestWinStreak: number;
}

export interface DuelRecentMatchForPlayer {
  id: string;
  opponentNickname: string;
  myScore: number;
  opponentScore: number;
  won: boolean;
  finishReason: string;
  roundsCount: number;
  createdAt: string;
}

export interface DuelAdminMatchRow {
  id: string;
  playerAEmail: string;
  playerANickname: string;
  playerBEmail: string;
  playerBNickname: string;
  status: string;
  scoreA: number;
  scoreB: number;
  winnerEmail: string | null;
  finishReason: string | null;
  hostId: string | null;
  hostIp: string | null;
  hostPort: number | null;
  createdAt: string;
  endedAt: string | null;
}

function normalizeEmail(email: string): string {
  return String(email ?? "").trim().toLowerCase();
}

function isMissingRelationError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code ?? "");
  const msg = String(error.message ?? "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    code === "42883" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table") ||
    msg.includes("could not find the function")
  );
}

function mapRowToDuelMap(row: Record<string, unknown>): DuelMapMeta {
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    description: String(row.description ?? ""),
    rank: normalizeDuelRank(String(row.rank ?? "C")),
    rankOrder: Number(row.rank_order ?? 3),
    isActive: Boolean(row.is_active ?? true),
    sourceLevelId: row.source_level_id ? String(row.source_level_id) : null,
    archiveKey: row.archive_key ? String(row.archive_key) : null,
    payloadType: String(row.payload_type ?? "json") === "zip" ? "zip" : "json",
    createdBy: String(row.created_by ?? ""),
    createdAt: String(row.created_at ?? ""),
    updatedAt: String(row.updated_at ?? ""),
  };
}

export async function isDuelHostOnline(): Promise<DuelHostStatus> {
  const sb = getSupabase();
  if (!sb) return { online: false, activeHosts: 0, availableSlots: 0 };

  const cutoff = new Date(Date.now() - 20_000).toISOString();
  const { data, error } = await sb
    .from("kaplao_duel_hosts")
    .select("host_id, available_slots, last_seen_at")
    .gte("last_seen_at", cutoff);

  if (error) {
    if (isMissingRelationError(error)) {
      return { online: false, activeHosts: 0, availableSlots: 0 };
    }
    throw new Error(`isDuelHostOnline failed: ${error.message}`);
  }

  const rows = data ?? [];
  const availableSlots = rows.reduce((sum, r) => sum + Math.max(0, Number(r.available_slots ?? 0)), 0);
  return {
    online: rows.length > 0,
    activeHosts: rows.length,
    availableSlots,
  };
}

export async function listDuelMaps(onlyActive = false): Promise<DuelMapMeta[]> {
  const sb = getSupabase();
  if (!sb) return [];

  let query = sb
    .from("kaplao_duel_maps")
    .select("id, title, description, rank, rank_order, is_active, source_level_id, archive_key, payload_type, created_by, created_at, updated_at")
    .order("rank_order", { ascending: true })
    .order("title", { ascending: true });

  if (onlyActive) {
    query = query.eq("is_active", true);
  }

  const { data, error } = await query;
  if (error) {
    if (isMissingRelationError(error)) return [];
    throw new Error(`listDuelMaps failed: ${error.message}`);
  }
  return (data ?? []).map((r) => mapRowToDuelMap(r as Record<string, unknown>));
}

export async function getDuelMapPayload(mapId: string): Promise<{ map: DuelMapMeta; levelJson: string } | null> {
  const sb = getSupabase();
  if (!sb) return null;

  const { data: mapRow, error: mapErr } = await sb
    .from("kaplao_duel_maps")
    .select("id, title, description, rank, rank_order, is_active, source_level_id, archive_key, payload_type, created_by, created_at, updated_at")
    .eq("id", mapId)
    .maybeSingle();

  if (mapErr) {
    if (isMissingRelationError(mapErr)) return null;
    throw new Error(`getDuelMapPayload.map failed: ${mapErr.message}`);
  }
  if (!mapRow) return null;

  const map = mapRowToDuelMap(mapRow as Record<string, unknown>);
  if (map.payloadType === "zip") {
    return { map, levelJson: "" };
  }

  const { data: payloadRow, error: payloadErr } = await sb
    .from("kaplao_duel_map_payloads")
    .select("level_json")
    .eq("map_id", mapId)
    .maybeSingle();

  if (payloadErr) {
    if (isMissingRelationError(payloadErr)) return null;
    throw new Error(`getDuelMapPayload.payload failed: ${payloadErr.message}`);
  }
  if (!payloadRow) return null;

  return {
    map,
    levelJson: String(payloadRow.level_json ?? ""),
  };
}

function checkHasFinishTile(levelJson: string): boolean {
  try {
    const parsed = JSON.parse(levelJson);
    const tiles = Array.isArray(parsed?.tiles) ? parsed.tiles : [];
    for (const tile of tiles) {
      if (!tile || typeof tile !== "object") continue;
      if (tile.type === 7 || String(tile.type ?? "").toLowerCase() === "duelfinish") {
        return true;
      }
    }
  } catch {
    // Fallback to string check below
  }
  const lower = levelJson.toLowerCase();
  return lower.includes("duelfinish") || lower.includes("duel_finish") || lower.includes("\"finish\"");
}

export async function createDuelMap(input: {
  title: string;
  description?: string;
  rank?: string;
  isActive?: boolean;
  payloadType?: "json" | "zip";
  archiveKey?: string | null;
  hasFinishTile?: boolean;
  levelJson?: string;
  sourceLevelId?: string | null;
  createdBy?: string;
}): Promise<{ map: DuelMapMeta; hasFinishTile: boolean }> {
  const sb = getSupabase();
  if (!sb) throw new Error("Supabase is not configured.");

  const title = String(input.title ?? "").trim();
  if (!title) throw new Error("Map title is required.");

  const payloadType: "json" | "zip" = input.payloadType === "zip" ? "zip" : "json";
  const archiveKey = input.archiveKey ? String(input.archiveKey).trim() : null;
  const levelJson = String(input.levelJson ?? "").trim();

  if (payloadType === "zip") {
    if (!archiveKey) throw new Error("Archive key is required for zip maps.");
  } else {
    if (!levelJson) throw new Error("Level JSON is required.");
    try {
      JSON.parse(levelJson);
    } catch {
      throw new Error("Level JSON is not valid JSON.");
    }
  }

  const rank = normalizeDuelRank(input.rank ?? "C");
  const rankOrder = rankToOrder(rank);
  const nowIso = new Date().toISOString();

  const { data: mapRow, error: mapErr } = await sb
    .from("kaplao_duel_maps")
    .insert({
      title,
      description: String(input.description ?? "").trim(),
      rank,
      rank_order: rankOrder,
      is_active: input.isActive ?? true,
      source_level_id: input.sourceLevelId ?? null,
      archive_key: payloadType === "zip" ? archiveKey : null,
      payload_type: payloadType,
      created_by: String(input.createdBy ?? "").trim(),
      created_at: nowIso,
      updated_at: nowIso,
    })
    .select("id, title, description, rank, rank_order, is_active, source_level_id, archive_key, payload_type, created_by, created_at, updated_at")
    .single();

  if (mapErr) throw new Error(`createDuelMap failed: ${mapErr.message}`);

  if (payloadType === "json") {
    const { error: payloadErr } = await sb.from("kaplao_duel_map_payloads").insert({
      map_id: mapRow.id,
      level_json: levelJson,
      updated_at: nowIso,
    });

    if (payloadErr) {
      await sb.from("kaplao_duel_maps").delete().eq("id", mapRow.id);
      throw new Error(`createDuelMap.payload failed: ${payloadErr.message}`);
    }
  }

  return {
    map: mapRowToDuelMap(mapRow as Record<string, unknown>),
    hasFinishTile: payloadType === "zip" ? Boolean(input.hasFinishTile) : checkHasFinishTile(levelJson),
  };
}

export async function updateDuelMap(
  id: string,
  patch: {
    title?: string;
    description?: string;
    rank?: string;
    isActive?: boolean;
    levelJson?: string;
  }
): Promise<DuelMapMeta> {
  const sb = getSupabase();
  if (!sb) throw new Error("Supabase is not configured.");

  const nowIso = new Date().toISOString();
  const updateFields: Record<string, unknown> = { updated_at: nowIso };
  if (patch.title !== undefined) {
    const t = String(patch.title).trim();
    if (!t) throw new Error("Title cannot be empty.");
    updateFields.title = t;
  }
  if (patch.description !== undefined) {
    updateFields.description = String(patch.description).trim();
  }
  if (patch.rank !== undefined) {
    const r = normalizeDuelRank(patch.rank);
    updateFields.rank = r;
    updateFields.rank_order = rankToOrder(r);
  }
  if (patch.isActive !== undefined) {
    updateFields.is_active = Boolean(patch.isActive);
  }

  const { data: mapRow, error: mapErr } = await sb
    .from("kaplao_duel_maps")
    .update(updateFields)
    .eq("id", id)
    .select("id, title, description, rank, rank_order, is_active, source_level_id, created_by, created_at, updated_at")
    .single();

  if (mapErr) throw new Error(`updateDuelMap failed: ${mapErr.message}`);

  if (patch.levelJson !== undefined) {
    const jsonStr = String(patch.levelJson).trim();
    if (!jsonStr) throw new Error("Level JSON cannot be empty.");
    try {
      JSON.parse(jsonStr);
    } catch {
      throw new Error("Level JSON is not valid JSON.");
    }
    const { error: payloadErr } = await sb
      .from("kaplao_duel_map_payloads")
      .upsert({ map_id: id, level_json: jsonStr, updated_at: nowIso }, { onConflict: "map_id" });
    if (payloadErr) throw new Error(`updateDuelMap.payload failed: ${payloadErr.message}`);
  }

  return mapRowToDuelMap(mapRow as Record<string, unknown>);
}

export async function deleteDuelMap(id: string): Promise<void> {
  const sb = getSupabase();
  if (!sb) throw new Error("Supabase is not configured.");

  const { data: existing } = await sb
    .from("kaplao_duel_maps")
    .select("archive_key")
    .eq("id", id)
    .maybeSingle();

  const { error } = await sb.from("kaplao_duel_maps").delete().eq("id", id);
  if (error) throw new Error(`deleteDuelMap failed: ${error.message}`);

  const archiveKey = existing?.archive_key ? String(existing.archive_key).trim() : "";
  if (archiveKey && isTimewebS3Configured()) {
    try {
      await deleteTimewebObject(archiveKey);
    } catch (err) {
      console.warn(`[deleteDuelMap] Failed to delete S3 object '${archiveKey}':`, err);
    }
  }
}

export async function syncDuelQueue(
  email: string,
  nickname: string,
  action: "join" | "poll" | "leave"
): Promise<DuelQueueSyncResult> {
  const sb = getSupabase();
  const normEmail = normalizeEmail(email);
  if (!sb) {
    return {
      queueStatus: "idle",
      matchId: null,
      matchStatus: null,
      hostIp: null,
      hostPort: null,
      opponentNickname: null,
      matchSecret: null,
      searchingCount: 0,
      error: "Database is not configured.",
    };
  }

  if (action === "leave") {
    const { error } = await sb
      .from("kaplao_duel_queue")
      .delete()
      .eq("email", normEmail)
      .eq("status", "searching");
    if (error && !isMissingRelationError(error)) {
      throw new Error(`syncDuelQueue.leave failed: ${error.message}`);
    }
    return {
      queueStatus: "idle",
      matchId: null,
      matchStatus: null,
      hostIp: null,
      hostPort: null,
      opponentNickname: null,
      matchSecret: null,
      searchingCount: 0,
    };
  }

  if (action === "join") {
    const [maps, hostStatus] = await Promise.all([listDuelMaps(true), isDuelHostOnline()]);
    if (maps.length === 0) {
      return {
        queueStatus: "idle",
        matchId: null,
        matchStatus: null,
        hostIp: null,
        hostPort: null,
        opponentNickname: null,
        matchSecret: null,
        searchingCount: 0,
        error: "No active duel maps available.",
      };
    }
    if (!hostStatus.online) {
      return {
        queueStatus: "idle",
        matchId: null,
        matchStatus: null,
        hostIp: null,
        hostPort: null,
        opponentNickname: null,
        matchSecret: null,
        searchingCount: 0,
        error: "Duel server host is offline.",
      };
    }
  }

  const { data, error } = await sb.rpc("kaplao_duel_queue_sync", {
    p_email: normEmail,
    p_nickname: String(nickname ?? "").trim(),
    p_join: action === "join",
  });

  if (error) {
    if (isMissingRelationError(error)) {
      return {
        queueStatus: "idle",
        matchId: null,
        matchStatus: null,
        hostIp: null,
        hostPort: null,
        opponentNickname: null,
        matchSecret: null,
        searchingCount: 0,
        error: "Duel system is not initialized.",
      };
    }
    throw new Error(`syncDuelQueue.rpc failed: ${error.message}`);
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    return {
      queueStatus: "idle",
      matchId: null,
      matchStatus: null,
      hostIp: null,
      hostPort: null,
      opponentNickname: null,
      matchSecret: null,
      searchingCount: 0,
    };
  }

  return {
    queueStatus: (row.queue_status as "idle" | "searching" | "matched") ?? "idle",
    matchId: row.match_id ? String(row.match_id) : null,
    matchStatus: row.match_status ? String(row.match_status) : null,
    hostIp: row.host_ip ? String(row.host_ip) : null,
    hostPort: row.host_port != null ? Number(row.host_port) : null,
    opponentNickname: row.opponent_nickname ? String(row.opponent_nickname) : null,
    matchSecret: row.match_secret ? String(row.match_secret) : null,
    searchingCount: Number(row.searching_count ?? 0),
  };
}

export async function getPlayerDuelProfile(email: string): Promise<{
  stats: DuelPlayerStats;
  recentMatches: DuelRecentMatchForPlayer[];
  hostOnline: boolean;
  activeMapCount: number;
}> {
  const normEmail = normalizeEmail(email);
  const emptyStats: DuelPlayerStats = {
    email: normEmail,
    nickname: "",
    matchesPlayed: 0,
    wins: 0,
    losses: 0,
    winratePercent: 0,
    roundsWon: 0,
    roundsLost: 0,
    currentWinStreak: 0,
    bestWinStreak: 0,
  };

  const sb = getSupabase();
  if (!sb) {
    return { stats: emptyStats, recentMatches: [], hostOnline: false, activeMapCount: 0 };
  }

  const [statsRes, matchesARes, matchesBRes, hostStatus, activeMaps] = await Promise.all([
    sb.from("kaplao_duel_stats").select("*").eq("email", normEmail).maybeSingle(),
    sb
      .from("kaplao_duel_matches")
      .select("id, player_a_email, player_a_nickname, player_b_email, player_b_nickname, score_a, score_b, winner_email, finish_reason, rounds_log, created_at")
      .eq("status", "completed")
      .eq("player_a_email", normEmail)
      .order("created_at", { ascending: false })
      .limit(20),
    sb
      .from("kaplao_duel_matches")
      .select("id, player_a_email, player_a_nickname, player_b_email, player_b_nickname, score_a, score_b, winner_email, finish_reason, rounds_log, created_at")
      .eq("status", "completed")
      .eq("player_b_email", normEmail)
      .order("created_at", { ascending: false })
      .limit(20),
    isDuelHostOnline(),
    listDuelMaps(true),
  ]);

  let stats = emptyStats;
  if (statsRes.data && !statsRes.error) {
    const s = statsRes.data;
    const played = Number(s.matches_played ?? 0);
    const wins = Number(s.wins ?? 0);
    const winratePercent = played > 0 ? Math.round((wins / played) * 1000) / 10 : 0;
    stats = {
      email: normEmail,
      nickname: String(s.nickname ?? ""),
      matchesPlayed: played,
      wins,
      losses: Number(s.losses ?? 0),
      winratePercent,
      roundsWon: Number(s.rounds_won ?? 0),
      roundsLost: Number(s.rounds_lost ?? 0),
      currentWinStreak: Number(s.current_win_streak ?? 0),
      bestWinStreak: Number(s.best_win_streak ?? 0),
    };
  }

  const recentMatches: DuelRecentMatchForPlayer[] = [];
  const mergedMap = new Map<string, typeof matchesARes.data extends (infer T)[] | null ? T : never>();
  if (matchesARes.data && !matchesARes.error) {
    for (const m of matchesARes.data) mergedMap.set(String(m.id), m);
  }
  if (matchesBRes.data && !matchesBRes.error) {
    for (const m of matchesBRes.data) mergedMap.set(String(m.id), m);
  }
  const mergedMatches = Array.from(mergedMap.values())
    .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")))
    .slice(0, 20);

  if (mergedMatches.length > 0) {
    for (const m of mergedMatches) {
      const isPlayerA = normalizeEmail(String(m.player_a_email ?? "")) === normEmail;
      const myScore = isPlayerA ? Number(m.score_a ?? 0) : Number(m.score_b ?? 0);
      const opponentScore = isPlayerA ? Number(m.score_b ?? 0) : Number(m.score_a ?? 0);
      const opponentNickname = isPlayerA
        ? String(m.player_b_nickname ?? "Opponent")
        : String(m.player_a_nickname ?? "Opponent");
      const won = normalizeEmail(String(m.winner_email ?? "")) === normEmail;
      const roundsLog = Array.isArray(m.rounds_log) ? m.rounds_log : [];

      recentMatches.push({
        id: String(m.id),
        opponentNickname,
        myScore,
        opponentScore,
        won,
        finishReason: String(m.finish_reason ?? "normal"),
        roundsCount: roundsLog.length,
        createdAt: String(m.created_at ?? ""),
      });
    }
  }

  return {
    stats,
    recentMatches,
    hostOnline: hostStatus.online,
    activeMapCount: activeMaps.length,
  };
}

export async function claimMatchesForHost(input: {
  hostId: string;
  publicIp: string;
  availableSlots: number;
  activeMatches: number;
}): Promise<
  Array<{
    matchId: string;
    playerAEmail: string;
    playerANickname: string;
    playerBEmail: string;
    playerBNickname: string;
    matchSecret: string;
  }>
> {
  const sb = getSupabase();
  if (!sb) return [];

  const { data, error } = await sb.rpc("kaplao_duel_claim_matches", {
    p_host_id: String(input.hostId ?? "").trim(),
    p_public_ip: String(input.publicIp ?? "").trim(),
    p_available_slots: Math.max(0, Number(input.availableSlots ?? 0)),
    p_active_matches: Math.max(0, Number(input.activeMatches ?? 0)),
  });

  if (error) {
    if (isMissingRelationError(error)) return [];
    throw new Error(`claimMatchesForHost failed: ${error.message}`);
  }

  return (Array.isArray(data) ? data : []).map((r) => ({
    matchId: String(r.match_id),
    playerAEmail: String(r.player_a_email),
    playerANickname: String(r.player_a_nickname ?? ""),
    playerBEmail: String(r.player_b_email),
    playerBNickname: String(r.player_b_nickname ?? ""),
    matchSecret: String(r.match_secret),
  }));
}

export async function markMatchReady(matchId: string, hostIp: string, hostPort: number): Promise<void> {
  const sb = getSupabase();
  if (!sb) return;
  const { error } = await sb
    .from("kaplao_duel_matches")
    .update({
      status: "ready",
      host_ip: String(hostIp).trim(),
      host_port: Number(hostPort),
    })
    .eq("id", matchId)
    .in("status", ["allocating", "ready"]);
  if (error) throw new Error(`markMatchReady failed: ${error.message}`);
}

export async function markMatchInProgress(matchId: string): Promise<void> {
  const sb = getSupabase();
  if (!sb) return;
  const { error } = await sb
    .from("kaplao_duel_matches")
    .update({
      status: "in_progress",
      started_at: new Date().toISOString(),
    })
    .eq("id", matchId)
    .in("status", ["allocating", "ready"]);
  if (error) throw new Error(`markMatchInProgress failed: ${error.message}`);
}

export async function cancelMatch(matchId: string, reason: string): Promise<void> {
  const sb = getSupabase();
  if (!sb) return;
  const { error } = await sb
    .from("kaplao_duel_matches")
    .update({
      status: "cancelled",
      finish_reason: String(reason || "cancelled").trim(),
      ended_at: new Date().toISOString(),
    })
    .eq("id", matchId)
    .in("status", ["allocating", "ready", "in_progress"]);
  if (error) throw new Error(`cancelMatch failed: ${error.message}`);

  await sb.from("kaplao_duel_queue").delete().eq("match_id", matchId);
}

export async function completeDuelMatch(input: {
  matchId: string;
  winnerEmail: string;
  scoreA: number;
  scoreB: number;
  finishReason?: string;
  roundsLog?: unknown[];
}): Promise<{ ok: boolean; errorMsg: string | null }> {
  const sb = getSupabase();
  if (!sb) return { ok: false, errorMsg: "Supabase not configured." };

  const { data, error } = await sb.rpc("kaplao_duel_record_result", {
    p_match_id: input.matchId,
    p_winner_email: normalizeEmail(input.winnerEmail),
    p_score_a: Number(input.scoreA ?? 0),
    p_score_b: Number(input.scoreB ?? 0),
    p_finish_reason: String(input.finishReason ?? "normal"),
    p_rounds_log: Array.isArray(input.roundsLog) ? input.roundsLog : [],
  });

  if (error) throw new Error(`completeDuelMatch failed: ${error.message}`);
  const row = Array.isArray(data) ? data[0] : data;
  return {
    ok: Boolean(row?.ok ?? true),
    errorMsg: row?.error_msg ? String(row.error_msg) : null,
  };
}

export async function listRecentDuelMatchesForAdmin(limit = 20): Promise<DuelAdminMatchRow[]> {
  const sb = getSupabase();
  if (!sb) return [];

  const { data, error } = await sb
    .from("kaplao_duel_matches")
    .select("id, player_a_email, player_a_nickname, player_b_email, player_b_nickname, status, score_a, score_b, winner_email, finish_reason, host_id, host_ip, host_port, created_at, ended_at")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    if (isMissingRelationError(error)) return [];
    throw new Error(`listRecentDuelMatchesForAdmin failed: ${error.message}`);
  }

  return (data ?? []).map((m) => ({
    id: String(m.id),
    playerAEmail: String(m.player_a_email ?? ""),
    playerANickname: String(m.player_a_nickname ?? ""),
    playerBEmail: String(m.player_b_email ?? ""),
    playerBNickname: String(m.player_b_nickname ?? ""),
    status: String(m.status ?? ""),
    scoreA: Number(m.score_a ?? 0),
    scoreB: Number(m.score_b ?? 0),
    winnerEmail: m.winner_email ? String(m.winner_email) : null,
    finishReason: m.finish_reason ? String(m.finish_reason) : null,
    hostId: m.host_id ? String(m.host_id) : null,
    hostIp: m.host_ip ? String(m.host_ip) : null,
    hostPort: m.host_port != null ? Number(m.host_port) : null,
    createdAt: String(m.created_at ?? ""),
    endedAt: m.ended_at ? String(m.ended_at) : null,
  }));
}

export async function deletePlayerDuelData(email: string): Promise<void> {
  const key = normalizeEmail(email);
  if (!key) return;
  const sb = getSupabase();
  if (!sb) return;

  for (const table of ["kaplao_duel_queue", "kaplao_duel_stats"] as const) {
    const res = await sb.from(table).delete().eq("email", key);
    if (res.error && !isMissingRelationError(res.error)) {
      throw new Error(`deletePlayerDuelData.${table} failed: ${res.error.message}`);
    }
  }
}

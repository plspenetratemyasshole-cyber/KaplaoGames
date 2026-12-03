import { NextResponse } from "next/server";
import { requireWebConsoleSession } from "@/lib/auth";
import {
  adminDeletePvpPlayer,
  adminUpdatePvpPlayerStats,
  deleteAdminPvpMatch,
  getAdminPvpMatchDetail,
  listAdminPvpMatches,
  listAdminPvpPlayers,
  voidAdminPvpMatch,
} from "@/lib/gazyava-pvp";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, private" };

export async function GET(request: Request) {
  const session = await requireWebConsoleSession(request);
  if (!session) {
    return NextResponse.json(
      { error: "Forbidden." },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const url = new URL(request.url);
    const view = (url.searchParams.get("view") || "").trim();
    if (view === "players") {
      const players = await listAdminPvpPlayers(200);
      return NextResponse.json({ ok: true, players }, { headers: NO_STORE_HEADERS });
    }

    const matchId = (url.searchParams.get("matchId") || "").trim();
    if (matchId) {
      const detail = await getAdminPvpMatchDetail(matchId);
      if (!detail) {
        return NextResponse.json(
          { error: "Match not found." },
          { status: 404, headers: NO_STORE_HEADERS }
        );
      }
      return NextResponse.json({ ok: true, detail }, { headers: NO_STORE_HEADERS });
    }

    const rawFilter = (url.searchParams.get("filter") || "all").trim();
    const filter: "all" | "ranked" | "unranked" | "flagged" =
      rawFilter === "ranked" || rawFilter === "unranked" || rawFilter === "flagged"
        ? rawFilter
        : "all";

    const rawLimit = Number(url.searchParams.get("limit"));
    const limit = Math.min(Math.max(isNaN(rawLimit) ? 150 : rawLimit, 1), 150);

    const matches = await listAdminPvpMatches(filter, limit);
    return NextResponse.json({ ok: true, matches }, { headers: NO_STORE_HEADERS });
  } catch (error: any) {
    console.error("[admin-gazyava-pvp] GET error", error);
    return NextResponse.json(
      { error: error?.message || "Failed to load PvP data." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function PUT(request: Request) {
  const session = await requireWebConsoleSession(request);
  if (!session) {
    return NextResponse.json(
      { error: "Forbidden." },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid JSON body." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const playerKey = typeof body.playerKey === "string" ? body.playerKey.trim() : "";
    if (!playerKey) {
      return NextResponse.json(
        { error: "playerKey must be a non-empty string." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const player = await adminUpdatePvpPlayerStats({
      playerKey,
      nickname: typeof body.nickname === "string" ? body.nickname : undefined,
      elo: body.elo !== undefined ? Number(body.elo) : undefined,
      peakElo: body.peakElo !== undefined ? Number(body.peakElo) : undefined,
      placementsDone:
        body.placementsDone !== undefined ? Number(body.placementsDone) : undefined,
      rankedWins: body.rankedWins !== undefined ? Number(body.rankedWins) : undefined,
      rankedLosses: body.rankedLosses !== undefined ? Number(body.rankedLosses) : undefined,
      unrankedWins: body.unrankedWins !== undefined ? Number(body.unrankedWins) : undefined,
      unrankedLosses:
        body.unrankedLosses !== undefined ? Number(body.unrankedLosses) : undefined,
      clearCooldown: Boolean(body.clearCooldown),
    });

    if (!player) {
      return NextResponse.json(
        { error: "PvP player not found." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json({ ok: true, player }, { headers: NO_STORE_HEADERS });
  } catch (error: any) {
    console.error("[admin-gazyava-pvp] PUT error", error);
    return NextResponse.json(
      { error: error?.message || "Failed to update PvP player stats." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function DELETE(request: Request) {
  const session = await requireWebConsoleSession(request);
  if (!session) {
    return NextResponse.json(
      { error: "Forbidden." },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid JSON body." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const action = String(body.action || "").trim();

    if (action === "void_match") {
      const matchId = String(body.matchId || "").trim();
      if (!matchId) {
        return NextResponse.json(
          { error: "matchId required for void_match." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }
      const result = await voidAdminPvpMatch(matchId);
      return NextResponse.json(
        { ok: result.ok, reverted: result.reverted, action: "void_match" },
        { headers: NO_STORE_HEADERS }
      );
    }

    if (action === "delete_match") {
      const matchId = String(body.matchId || "").trim();
      if (!matchId) {
        return NextResponse.json(
          { error: "matchId required for delete_match." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }
      const ok = await deleteAdminPvpMatch(matchId);
      return NextResponse.json(
        { ok, action: "delete_match" },
        { headers: NO_STORE_HEADERS }
      );
    }

    if (action === "delete_player") {
      const playerKey = String(body.playerKey || "").trim();
      if (!playerKey) {
        return NextResponse.json(
          { error: "playerKey required for delete_player." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }
      const ok = await adminDeletePvpPlayer(playerKey);
      return NextResponse.json(
        { ok, action: "delete_player" },
        { headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { error: "Invalid action. Supported: void_match, delete_match, delete_player." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  } catch (error: any) {
    console.error("[admin-gazyava-pvp] DELETE error", error);
    return NextResponse.json(
      { error: error?.message || "Failed to process PvP delete action." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

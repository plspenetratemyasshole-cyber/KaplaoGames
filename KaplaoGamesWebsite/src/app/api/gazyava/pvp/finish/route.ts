import { NextResponse } from "next/server";
import { authSessionFromRequest } from "@/lib/auth";
import { sanitizeGazyavaNickname } from "@/lib/gazyava-leaderboard";
import {
  getPvpMatchSettlement,
  recordUnrankedPvpResult,
  submitPvpMatchResult,
  verifyRankedMatchToken,
} from "@/lib/gazyava-pvp";

export const dynamic = "force-dynamic";

const GUEST_ID_REGEX = /^[a-zA-Z0-9_-]{6,48}$/;

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const matchId = (url.searchParams.get("matchId") || "").trim();
    if (!matchId) {
      return NextResponse.json({ error: "matchId обязателен." }, { status: 400 });
    }

    let playerKey = "";
    const session = await authSessionFromRequest(request);
    if (session) {
      playerKey = "user:" + session.email.toLowerCase();
    } else {
      const guestId = (url.searchParams.get("guestId") || "").trim();
      if (GUEST_ID_REGEX.test(guestId)) {
        playerKey = "guest:" + guestId;
      } else {
        const matchToken = (url.searchParams.get("matchToken") || "").trim();
        if (matchToken) {
          const verified = await verifyRankedMatchToken(matchToken);
          if (verified && verified.matchId === matchId) {
            playerKey = verified.playerKey;
          }
        }
      }
    }

    if (!playerKey) {
      return NextResponse.json({ error: "Не удалось определить игрока." }, { status: 401 });
    }

    const result = await getPvpMatchSettlement(matchId, playerKey);
    if (!result) {
      return NextResponse.json({ error: "Матч не найден." }, { status: 404 });
    }

    return NextResponse.json(
      { ok: true, ...result },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error: any) {
    console.error("[gazyava-pvp-finish] GET error", error);
    return NextResponse.json(
      { error: "Не удалось получить итоги матча." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const session = await authSessionFromRequest(request);
    let playerKey = "";
    let nickname = "";
    let isVerifiedAccount = false;

    if (session) {
      playerKey = "user:" + session.email.toLowerCase();
      nickname = sanitizeGazyavaNickname(session.nickname) || "Игрок";
      isVerifiedAccount = true;
    } else {
      const guestId = String(body.guestId || "").trim();
      if (!GUEST_ID_REGEX.test(guestId)) {
        return NextResponse.json({ error: "Некорректный ID гостя." }, { status: 400 });
      }
      playerKey = "guest:" + guestId;
      nickname = sanitizeGazyavaNickname(String(body.nickname || "")) || "Вась";
      isVerifiedAccount = false;
    }

    const rawOutcome = String(body.outcome || "").trim();
    const outcome: "win" | "lose" | "draw" =
      rawOutcome === "win" ? "win" : rawOutcome === "draw" ? "draw" : "lose";
    const difficulty: "classic" | "hardcore" =
      body.difficulty === "hardcore" ? "hardcore" : "classic";
    const variant: "dirty" | "clean" = body.variant === "clean" ? "clean" : "dirty";
    const score = Math.max(0, Math.min(50000, Math.round(Number(body.score) || 0)));
    const durationSec = Math.max(0, Math.min(1800, Math.round(Number(body.durationSec) || 0)));
    const endingId = typeof body.endingId === "string" ? body.endingId.slice(0, 48) : undefined;

    const isRanked = Boolean(body.isRanked);
    if (!isRanked) {
      const roomCode = String(body.roomCode || "").trim();
      const seed = Number(body.seed) || 0;
      if (!roomCode || seed <= 0) {
        return NextResponse.json({ ok: true, recorded: false });
      }
      const res = await recordUnrankedPvpResult({
        playerKey,
        nickname,
        isVerifiedAccount,
        roomCode,
        seed,
        difficulty,
        variant,
        outcome,
        reasonCode: typeof body.reasonCode === "string" ? body.reasonCode : undefined,
        score,
        endingId,
        durationSec,
        goldenSips: Number(body.goldenSips) || 0,
        combos: Number(body.combos) || 0,
        shopPurchases: Number(body.shopPurchases) || 0,
        unflushedCount: Number(body.unflushedCount) || 0,
        runLog: body.runLog,
      });
      return NextResponse.json(res, { headers: { "Cache-Control": "no-store" } });
    }

    const matchToken = String(body.matchToken || "").trim();
    if (!matchToken) {
      return NextResponse.json({ error: "matchToken обязателен для рангового матча." }, { status: 400 });
    }

    const settlement = await submitPvpMatchResult({
      matchToken,
      callerPlayerKey: playerKey,
      callerNickname: nickname,
      callerVerified: isVerifiedAccount,
      difficulty,
      variant,
      outcome,
      reasonCode: typeof body.reasonCode === "string" ? body.reasonCode : undefined,
      score,
      endingId,
      durationSec,
      goldenSips: Number(body.goldenSips) || 0,
      combos: Number(body.combos) || 0,
      shopPurchases: Number(body.shopPurchases) || 0,
      unflushedCount: Number(body.unflushedCount) || 0,
      runLog: body.runLog,
    });

    return NextResponse.json(
      { ok: true, ...settlement },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error: any) {
    console.error("[gazyava-pvp-finish] POST error", error);
    return NextResponse.json(
      { error: error?.message || "Не удалось зафиксировать результат дуэли." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

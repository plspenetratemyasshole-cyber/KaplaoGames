import { NextResponse } from "next/server";
import { authSessionFromRequest, requireWebConsoleSession } from "@/lib/auth";
import {
  GazyavaMode,
  GazyavaAnyMode,
  listGazyavaLeaderboard,
  submitGazyavaScore,
  deleteGazyavaScore,
  clearGazyavaLeaderboard,
  sanitizeGazyavaNickname,
} from "@/lib/gazyava-leaderboard";
import { makePublicProfileId } from "@/lib/gazyava-pvp";

export const dynamic = "force-dynamic";

const GUEST_ID_REGEX = /^[a-zA-Z0-9_-]{6,48}$/;

function stripSensitiveEntry<T extends Record<string, any>>(
  entry: T
): Omit<T, "email" | "playerKey" | "bestRunId" | "auditStatus" | "auditFlags" | "recomputedScore"> {
  const { email, playerKey, bestRunId, auditStatus, auditFlags, recomputedScore, ...rest } = entry;
  return rest;
}

function toPublicLeaderboardEntry<T extends Record<string, any>>(entry: T) {
  const withProfile = {
    ...entry,
    profileId: entry.playerKey ? makePublicProfileId(String(entry.playerKey)) : undefined,
  };
  return stripSensitiveEntry(withProfile);
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const rawMode = url.searchParams.get("mode");
    const mode: GazyavaMode = rawMode === "hardcore" ? "hardcore" : "classic";

    const rawLimit = Number(url.searchParams.get("limit"));
    const limit = Math.min(Math.max(isNaN(rawLimit) ? 50 : rawLimit, 1), 100);

    const guestIdParam = (url.searchParams.get("guestId") || "").trim();
    const isAdminRequested = url.searchParams.get("admin") === "1";

    // Check if requester has admin web console session
    let isAdmin = false;
    if (isAdminRequested) {
      const adminSession = await requireWebConsoleSession(request);
      if (!adminSession) {
        return NextResponse.json(
          { error: "Forbidden: Admin access required." },
          { status: 403, headers: { "Cache-Control": "no-store, private" } }
        );
      }
      isAdmin = true;
    }

    // Determine caller's playerKey for myEntry lookup
    let playerKey: string | undefined;
    const session = await authSessionFromRequest(request);
    if (session) {
      playerKey = "user:" + session.email.toLowerCase();
    } else if (guestIdParam && GUEST_ID_REGEX.test(guestIdParam)) {
      playerKey = "guest:" + guestIdParam;
    }

    const result = await listGazyavaLeaderboard(mode, limit, playerKey);

    if (isAdmin) {
      return NextResponse.json(
        {
          ok: true,
          mode,
          entries: result.entries,
          myEntry: result.myEntry,
          totalCount: result.totalCount,
        },
        { headers: { "Cache-Control": "no-store, private" } }
      );
    }

    // Public view: strip email, playerKey, auditStatus, auditFlags, recomputedScore
    return NextResponse.json({
      ok: true,
      mode,
      entries: result.entries.map((e) => toPublicLeaderboardEntry(e)),
      myEntry: result.myEntry ? toPublicLeaderboardEntry(result.myEntry) : null,
      totalCount: result.totalCount,
    });
  } catch (error: any) {
    console.error("[gazyava-leaderboard] GET error", error);
    return NextResponse.json({ error: "Failed to load leaderboard." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const isLogOnly = Boolean(body.logOnly);
    const session = await authSessionFromRequest(request);

    let playerKey: string;
    let nickname: string;
    let email: string | undefined;
    let isVerifiedAccount: boolean;

    if (session) {
      playerKey = "user:" + session.email.toLowerCase();
      nickname = sanitizeGazyavaNickname(session.nickname);
      email = session.email.toLowerCase();
      isVerifiedAccount = true;
    } else {
      const guestId = String(body.guestId || "").trim();
      if (!GUEST_ID_REGEX.test(guestId)) {
        return NextResponse.json(
          { error: "Некорректный ID гостя (Guest ID invalid)." },
          { status: 400 }
        );
      }
      playerKey = "guest:" + guestId;
      email = undefined;
      isVerifiedAccount = false;

      const rawNick = sanitizeGazyavaNickname(String(body.nickname || ""));
      if (isLogOnly) {
        nickname = rawNick || "Гость (без ника)";
      } else {
        if (rawNick.length < 2 || rawNick.length > 20) {
          return NextResponse.json(
            { error: "Никнейм должен быть от 2 до 20 символов (Nickname must be 2-20 chars)." },
            { status: 400 }
          );
        }
        nickname = rawNick;
      }
    }

    const rawMode = body.mode;
    if (rawMode !== "classic" && rawMode !== "hardcore" && rawMode !== "tutorial") {
      return NextResponse.json(
        { error: "Недопустимый режим (Mode must be classic, hardcore, or tutorial)." },
        { status: 400 }
      );
    }
    const mode = rawMode as GazyavaAnyMode;

    if (!isLogOnly && (mode !== "classic" && mode !== "hardcore")) {
      return NextResponse.json(
        { error: "Режим обучения не может быть отправлен в таблицу рекордов." },
        { status: 400 }
      );
    }

    const rawScore = body.score;
    const score = typeof rawScore === "number" ? rawScore : Number(rawScore);
    const minScore = isLogOnly ? 0 : 1;
    if (!Number.isFinite(score) || score < minScore || score > 25000) {
      return NextResponse.json(
        { error: `Недопустимый счёт (Score must be between ${minScore} and 25000).` },
        { status: 400 }
      );
    }

    const rawDuration = body.durationSec;
    const durationSec = typeof rawDuration === "number" ? rawDuration : Number(rawDuration);
    const minDuration = isLogOnly ? 0 : 8;
    if (!Number.isFinite(durationSec) || durationSec < minDuration || durationSec > 900) {
      return NextResponse.json(
        { error: `Недопустимая длительность забега (Duration must be between ${minDuration} and 900 sec).` },
        { status: 400 }
      );
    }

    const rawGolden = body.goldenSips;
    const goldenSips =
      rawGolden === undefined || rawGolden === null
        ? 0
        : typeof rawGolden === "number"
        ? rawGolden
        : Number(rawGolden);
    if (!Number.isFinite(goldenSips) || goldenSips < 0 || goldenSips > 150) {
      return NextResponse.json(
        { error: "Недопустимое число золотых глотков (Golden sips 0..150)." },
        { status: 400 }
      );
    }

    const rawCombos = body.combos;
    const combos =
      rawCombos === undefined || rawCombos === null
        ? 0
        : typeof rawCombos === "number"
        ? rawCombos
        : Number(rawCombos);
    if (!Number.isFinite(combos) || combos < 0 || combos > 80) {
      return NextResponse.json(
        { error: "Недопустимое число комбо (Combos 0..80)." },
        { status: 400 }
      );
    }

    const rawNoise = body.maxNoise;
    const maxNoise =
      rawNoise === undefined || rawNoise === null
        ? 0
        : typeof rawNoise === "number"
        ? rawNoise
        : Number(rawNoise);
    if (!Number.isFinite(maxNoise) || maxNoise < 0 || maxNoise > 100) {
      return NextResponse.json(
        { error: "Недопустимый максимальный шум (Max noise 0..100)." },
        { status: 400 }
      );
    }

    const rawShop = body.shopPurchases;
    const shopPurchases =
      rawShop === undefined || rawShop === null
        ? 0
        : typeof rawShop === "number"
        ? rawShop
        : Number(rawShop);
    if (!Number.isFinite(shopPurchases) || shopPurchases < 0 || shopPurchases > 30) {
      return NextResponse.json(
        { error: "Недопустимое число покупок в схроне (Shop purchases 0..30)." },
        { status: 400 }
      );
    }

    const rawUnflushed = body.unflushedCount;
    const unflushedCount =
      rawUnflushed === undefined || rawUnflushed === null
        ? 0
        : typeof rawUnflushed === "number"
        ? rawUnflushed
        : Number(rawUnflushed);
    if (!Number.isFinite(unflushedCount) || unflushedCount < 0 || unflushedCount > 20) {
      return NextResponse.json(
        { error: "Недопустимое число несмытых походов в туалет (Unflushed count 0..20)." },
        { status: 400 }
      );
    }

    const runId = typeof body.runId === "string" ? body.runId.trim() : undefined;

    const result = await submitGazyavaScore({
      mode,
      playerKey,
      nickname,
      email,
      isVerifiedAccount,
      score,
      durationSec,
      goldenSips,
      combos,
      maxNoise,
      shopPurchases,
      unflushedCount,
      endingId: typeof body.endingId === "string" ? body.endingId : undefined,
      endingTitle: typeof body.endingTitle === "string" ? body.endingTitle : undefined,
      runLog: body.runLog,
      logOnly: isLogOnly,
      runId,
    });

    const publicEntry = result.entry ? toPublicLeaderboardEntry(result.entry) : null;

    return NextResponse.json({
      ok: true,
      runId: result.runId,
      improved: result.improved,
      placedOnBoard: result.placedOnBoard,
      entry: publicEntry,
      position: result.position,
      totalCount: result.totalCount,
    });
  } catch (error: any) {
    console.error("[gazyava-leaderboard] POST error", error);
    return NextResponse.json(
      { error: error?.message || "Failed to submit score." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await requireWebConsoleSession(request);
    if (!session) {
      return NextResponse.json({ error: "Forbidden: Admin access required." }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    if (typeof body.id === "string" && body.id.trim()) {
      const ok = await deleteGazyavaScore(body.id.trim());
      return NextResponse.json({ ok });
    }

    if (body.mode === "classic" || body.mode === "hardcore" || body.mode === "all") {
      const clearedCount = await clearGazyavaLeaderboard(body.mode);
      return NextResponse.json({ ok: true, clearedCount });
    }

    return NextResponse.json(
      { error: "Must specify 'id' or 'mode' ('classic' | 'hardcore' | 'all')." },
      { status: 400 }
    );
  } catch (error: any) {
    console.error("[gazyava-leaderboard] DELETE error", error);
    return NextResponse.json(
      { error: error?.message || "Failed to process delete." },
      { status: 500 }
    );
  }
}

import { NextResponse } from "next/server";
import { authSessionFromRequest } from "@/lib/auth";
import { listRankedLeaderboard } from "@/lib/gazyava-pvp";

export const dynamic = "force-dynamic";

const GUEST_ID_REGEX = /^[a-zA-Z0-9_-]{6,48}$/;

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const rawLimit = Number(url.searchParams.get("limit"));
    const limit = Math.min(Math.max(isNaN(rawLimit) ? 50 : rawLimit, 1), 100);
    const guestIdParam = (url.searchParams.get("guestId") || "").trim();

    let playerKey: string | undefined;
    const session = await authSessionFromRequest(request);
    if (session) {
      playerKey = "user:" + session.email.toLowerCase();
    } else if (guestIdParam && GUEST_ID_REGEX.test(guestIdParam)) {
      playerKey = "guest:" + guestIdParam;
    }

    const result = await listRankedLeaderboard(limit, playerKey);

    return NextResponse.json(
      {
        ok: true,
        entries: result.entries,
        myEntry: result.myEntry,
        totalCount: result.totalCount,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error: any) {
    console.error("[gazyava-pvp-leaderboard] GET error", error);
    return NextResponse.json(
      { error: "Не удалось загрузить рейтинг ELO." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

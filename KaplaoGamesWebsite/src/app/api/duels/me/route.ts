import { NextResponse } from "next/server";
import { resolveRequestSession } from "@/lib/economy";
import { getPlayerDuelProfile } from "@/lib/duels";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const session = await resolveRequestSession(request);
    if (!session) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const profile = await getPlayerDuelProfile(session.email);
    return NextResponse.json({
      ok: true,
      stats: profile.stats,
      recentMatches: profile.recentMatches,
      hostOnline: profile.hostOnline,
      activeMapCount: profile.activeMapCount,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to load duel profile." },
      { status: 500 }
    );
  }
}

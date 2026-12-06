import { NextResponse } from "next/server";
import { verifyGameServerSecret } from "@/lib/auth";
import { cancelMatch } from "@/lib/duels";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!verifyGameServerSecret(request)) {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      matchId?: string;
      reason?: string;
    };

    const matchId = String(body.matchId ?? "").trim();
    if (!matchId) {
      return NextResponse.json({ ok: false, error: "matchId is required." }, { status: 400 });
    }

    await cancelMatch(matchId, String(body.reason ?? "cancelled"));
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to cancel match." },
      { status: 500 }
    );
  }
}

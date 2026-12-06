import { NextResponse } from "next/server";
import { verifyGameServerSecret } from "@/lib/auth";
import { completeDuelMatch } from "@/lib/duels";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!verifyGameServerSecret(request)) {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      matchId?: string;
      winnerEmail?: string;
      scoreA?: number;
      scoreB?: number;
      finishReason?: string;
      roundsLog?: unknown[];
    };

    const matchId = String(body.matchId ?? "").trim();
    const winnerEmail = String(body.winnerEmail ?? "").trim();
    if (!matchId || !winnerEmail) {
      return NextResponse.json({ ok: false, error: "matchId and winnerEmail are required." }, { status: 400 });
    }

    const res = await completeDuelMatch({
      matchId,
      winnerEmail,
      scoreA: Number(body.scoreA ?? 0),
      scoreB: Number(body.scoreB ?? 0),
      finishReason: body.finishReason ?? "normal",
      roundsLog: Array.isArray(body.roundsLog) ? body.roundsLog : [],
    });

    if (!res.ok) {
      return NextResponse.json({ ok: false, error: res.errorMsg ?? "Failed to record match." }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to complete match." },
      { status: 500 }
    );
  }
}

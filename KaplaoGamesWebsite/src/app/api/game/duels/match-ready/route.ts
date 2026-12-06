import { NextResponse } from "next/server";
import { verifyGameServerSecret } from "@/lib/auth";
import { markMatchReady } from "@/lib/duels";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!verifyGameServerSecret(request)) {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      matchId?: string;
      hostIp?: string;
      hostPort?: number;
    };

    const matchId = String(body.matchId ?? "").trim();
    const hostIp = String(body.hostIp ?? "").trim();
    const hostPort = Number(body.hostPort ?? 0);
    if (!matchId || !hostIp || !hostPort) {
      return NextResponse.json({ ok: false, error: "matchId, hostIp, and hostPort are required." }, { status: 400 });
    }

    await markMatchReady(matchId, hostIp, hostPort);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to mark match ready." },
      { status: 500 }
    );
  }
}

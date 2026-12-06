import { NextResponse } from "next/server";
import { verifyGameServerSecret } from "@/lib/auth";
import { claimMatchesForHost } from "@/lib/duels";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!verifyGameServerSecret(request)) {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      hostId?: string;
      publicIp?: string;
      availableSlots?: number;
      activeMatches?: number;
    };

    const hostId = String(body.hostId ?? "").trim();
    const publicIp = String(body.publicIp ?? "").trim();
    if (!hostId || !publicIp) {
      return NextResponse.json({ ok: false, error: "hostId and publicIp are required." }, { status: 400 });
    }

    const matches = await claimMatchesForHost({
      hostId,
      publicIp,
      availableSlots: Number(body.availableSlots ?? 0),
      activeMatches: Number(body.activeMatches ?? 0),
    });

    return NextResponse.json({ ok: true, matches });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Host poll failed." },
      { status: 500 }
    );
  }
}

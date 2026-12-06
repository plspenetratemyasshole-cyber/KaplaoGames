import { NextResponse } from "next/server";
import { verifyGameServerSecret } from "@/lib/auth";
import { listDuelMaps } from "@/lib/duels";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!verifyGameServerSecret(request)) {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    const maps = await listDuelMaps(true);
    return NextResponse.json({ ok: true, maps });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to list duel maps." },
      { status: 500 }
    );
  }
}

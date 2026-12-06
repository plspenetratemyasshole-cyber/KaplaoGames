import { NextResponse } from "next/server";
import { verifyGameServerSecret } from "@/lib/auth";
import { getDuelMapPayload } from "@/lib/duels";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyGameServerSecret(request)) {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    const { id } = await context.params;
    const payload = await getDuelMapPayload(id);
    if (!payload) {
      return NextResponse.json({ ok: false, error: "Map not found." }, { status: 404 });
    }
    return NextResponse.json({ ok: true, map: payload.map, levelJson: payload.levelJson });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to load duel map." },
      { status: 500 }
    );
  }
}

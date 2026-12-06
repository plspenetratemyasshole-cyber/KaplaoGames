import { NextResponse } from "next/server";
import { equipNicknamePreset, resolveRequestSession } from "@/lib/economy";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await resolveRequestSession(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const presetName = String(body.presetName ?? body.preset ?? "none").trim();

    const result = await equipNicknamePreset(session.email, presetName);
    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: result.error || "Could not equip preset.",
          nicknamePreset: result.nicknamePreset,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      nicknamePreset: result.nicknamePreset,
    });
  } catch (error) {
    console.error("[economy/equip]", error);
    const message = error instanceof Error ? error.message : "Failed to equip nickname preset.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

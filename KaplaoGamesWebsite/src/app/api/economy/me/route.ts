import { NextResponse } from "next/server";
import { resolvePlayerRole } from "@/lib/auth";
import { getPlayerEconomyOverview, resolveRequestSession } from "@/lib/economy";
import { listNicknamePresets } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const session = await resolveRequestSession(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const [overview, role, customPresets] = await Promise.all([
      getPlayerEconomyOverview(session.email),
      resolvePlayerRole(session.email),
      listNicknamePresets(),
    ]);

    const presetStyles: Record<string, unknown> = {};
    for (const preset of customPresets) {
      presetStyles[preset.name] = preset.style;
    }

    return NextResponse.json({
      ok: true,
      email: session.email,
      nickname: session.nickname,
      isAdmin: role.isAdmin,
      ...overview,
      presetStyles,
    });
  } catch (error) {
    console.error("[economy/me]", error);
    const message = error instanceof Error ? error.message : "Failed to load economy overview.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

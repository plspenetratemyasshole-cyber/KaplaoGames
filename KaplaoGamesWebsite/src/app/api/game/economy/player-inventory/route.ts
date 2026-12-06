import { NextResponse } from "next/server";
import { verifyGameServerSecret } from "@/lib/auth";
import { getPlayerTradeableInventory } from "@/lib/marketplace";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    if (!verifyGameServerSecret(request)) {
      return NextResponse.json({ ok: false, error: "Forbidden." }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const email = String(body.email || "").trim().toLowerCase();
    if (!email) {
      return NextResponse.json({ ok: false, error: "email is required." }, { status: 400 });
    }

    const res = await getPlayerTradeableInventory(email);
    if (!res.ok) {
      return NextResponse.json({ ok: false, error: res.error || "Failed to load inventory." }, { status: 400 });
    }

    return NextResponse.json({
      ok: true,
      email: res.email,
      balance: res.balance,
      items: res.items,
    });
  } catch (error) {
    console.error("[game/economy/player-inventory]", error);
    const message = error instanceof Error ? error.message : "Failed to fetch player inventory.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

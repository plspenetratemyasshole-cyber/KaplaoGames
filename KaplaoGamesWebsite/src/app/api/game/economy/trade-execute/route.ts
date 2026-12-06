import { NextResponse } from "next/server";
import { verifyGameServerSecret } from "@/lib/auth";
import { executeServerTrade } from "@/lib/marketplace";

export const dynamic = "force-dynamic";

type TradeSideInput = {
  email?: unknown;
  nickname?: unknown;
  itemIds?: unknown;
  coins?: unknown;
};

function parseSide(raw: unknown) {
  const obj = raw && typeof raw === "object" ? (raw as TradeSideInput) : {};
  const email = String(obj.email || "").trim().toLowerCase();
  const nickname = String(obj.nickname || "").trim();
  const itemIds = Array.isArray(obj.itemIds)
    ? obj.itemIds.map((id) => String(id || "").trim()).filter(Boolean)
    : [];
  const coins = Number(obj.coins ?? 0);
  return { email, nickname, itemIds, coins };
}

export async function POST(request: Request) {
  try {
    if (!verifyGameServerSecret(request)) {
      return NextResponse.json({ ok: false, error: "Forbidden." }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const playerA = parseSide(body.playerA);
    const playerB = parseSide(body.playerB);

    const result = await executeServerTrade({ playerA, playerB });
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error || "Trade execution failed." },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      tradeId: result.tradeId ?? "",
      playerA: result.playerA,
      playerB: result.playerB,
    });
  } catch (error) {
    console.error("[game/economy/trade-execute]", error);
    const message = error instanceof Error ? error.message : "Failed to execute trade.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

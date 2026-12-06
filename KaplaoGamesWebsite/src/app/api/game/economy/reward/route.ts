import { NextResponse } from "next/server";
import { verifyGameServerSecret } from "@/lib/auth";
import { grantServerReward } from "@/lib/economy";

export const dynamic = "force-dynamic";

const ALLOWED_SERVER_TX_TYPES = new Set(["playtime", "script_reward", "admin_grant"]);

export async function POST(request: Request) {
  try {
    if (!verifyGameServerSecret(request)) {
      return NextResponse.json({ ok: false, error: "Forbidden." }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const email = body.email ? String(body.email).trim().toLowerCase() : undefined;
    const nickname = body.nickname ? String(body.nickname).trim() : undefined;
    const amount = Number(body.amount);
    const txTypeRaw = String(body.txType || "playtime").trim().toLowerCase();
    const description = body.description ? String(body.description).trim() : undefined;

    if (!ALLOWED_SERVER_TX_TYPES.has(txTypeRaw)) {
      return NextResponse.json(
        { ok: false, error: "txType must be 'playtime', 'script_reward', or 'admin_grant'." },
        { status: 400 }
      );
    }

    if (!email && !nickname) {
      return NextResponse.json(
        { ok: false, error: "Either email or nickname is required." },
        { status: 400 }
      );
    }

    const txType = txTypeRaw as "playtime" | "script_reward" | "admin_grant";
    const result = await grantServerReward({
      email,
      nickname,
      amount,
      txType,
      description,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: result.error || "Reward grant failed.",
          email: result.email ?? "",
          nickname: result.nickname ?? "",
          amount: result.amount,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      email: result.email,
      nickname: result.nickname,
      amount: result.amount,
      newBalance: result.newBalance,
    });
  } catch (error) {
    console.error("[game/economy/reward]", error);
    const message = error instanceof Error ? error.message : "Server reward failed.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

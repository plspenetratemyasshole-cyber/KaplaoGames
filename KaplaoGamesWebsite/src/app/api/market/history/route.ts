import { NextResponse } from "next/server";
import { resolveRequestSession } from "@/lib/economy";
import { getPlayerMarketAndTradeHistory } from "@/lib/marketplace";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const session = await resolveRequestSession(request);
    if (!session) {
      return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
    }

    const history = await getPlayerMarketAndTradeHistory(session.email);
    return NextResponse.json({
      ok: true,
      marketDeals: history.marketDeals,
      trades: history.trades,
    });
  } catch (error) {
    console.error("[market/history GET]", error);
    const message = error instanceof Error ? error.message : "Failed to load market history.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

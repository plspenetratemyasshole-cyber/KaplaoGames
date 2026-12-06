import { NextResponse } from "next/server";
import { resolveRequestSession } from "@/lib/economy";
import { buyMarketListing } from "@/lib/marketplace";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await resolveRequestSession(request);
    if (!session) {
      return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const listingId = String(body.listingId || "").trim();
    if (!listingId) {
      return NextResponse.json({ ok: false, error: "listingId is required." }, { status: 400 });
    }

    const result = await buyMarketListing({
      buyerEmail: session.email,
      buyerNickname: session.nickname,
      listingId,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: result.error || "Purchase failed.",
          newBalance: result.buyerNewBalance,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      listingId,
      newBalance: result.buyerNewBalance,
      buyerNewBalance: result.buyerNewBalance,
      sellerNewBalance: result.sellerNewBalance,
      inventoryItemId: result.inventoryItemId ?? "",
    });
  } catch (error) {
    console.error("[market/buy POST]", error);
    const message = error instanceof Error ? error.message : "Failed to purchase listing.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

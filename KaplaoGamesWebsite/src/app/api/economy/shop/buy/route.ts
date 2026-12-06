import { NextResponse } from "next/server";
import { buyCatalogItem, resolveRequestSession } from "@/lib/economy";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await resolveRequestSession(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const itemId = String(body.itemId || "").trim();
    if (!itemId) {
      return NextResponse.json({ ok: false, error: "itemId is required." }, { status: 400 });
    }

    const result = await buyCatalogItem(session.email, itemId);
    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: result.error || "Purchase failed.",
          newBalance: result.newBalance,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      newBalance: result.newBalance,
      inventoryId: result.inventoryId,
    });
  } catch (error) {
    console.error("[economy/shop/buy]", error);
    const message = error instanceof Error ? error.message : "Purchase failed.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

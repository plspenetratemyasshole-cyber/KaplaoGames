import { NextResponse } from "next/server";
import { resolvePlayerRole } from "@/lib/auth";
import { resolveRequestSession } from "@/lib/economy";
import { createMarketListing } from "@/lib/marketplace";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await resolveRequestSession(request);
    if (!session) {
      return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const inventoryItemId = String(body.inventoryItemId || "").trim();
    const price = Number(body.price);

    if (!inventoryItemId) {
      return NextResponse.json(
        { ok: false, error: "inventoryItemId is required." },
        { status: 400 }
      );
    }

    if (!Number.isFinite(price)) {
      return NextResponse.json({ ok: false, error: "price must be a number." }, { status: 400 });
    }

    const result = await createMarketListing({
      sellerEmail: session.email,
      sellerNickname: session.nickname,
      inventoryItemId,
      price,
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error || "Could not create listing." },
        { status: 400 }
      );
    }

    const role = await resolvePlayerRole(session.email);

    return NextResponse.json({
      ok: true,
      listingId: result.listingId ?? "",
      unequippedPreset: Boolean(result.unequippedPreset),
      equippedNicknamePreset: role.nicknamePreset,
    });
  } catch (error) {
    console.error("[market/list POST]", error);
    const message = error instanceof Error ? error.message : "Failed to create listing.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

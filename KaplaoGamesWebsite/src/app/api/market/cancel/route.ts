import { NextResponse } from "next/server";
import { canAccessWebConsole } from "@/lib/auth";
import { resolveRequestSession } from "@/lib/economy";
import { cancelMarketListing } from "@/lib/marketplace";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await resolveRequestSession(request);
    if (!session) {
      return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const listingId = body.listingId ? String(body.listingId).trim() : undefined;
    const inventoryItemId = body.inventoryItemId ? String(body.inventoryItemId).trim() : undefined;

    if (!listingId && !inventoryItemId) {
      return NextResponse.json(
        { ok: false, error: "listingId or inventoryItemId is required." },
        { status: 400 }
      );
    }

    const isAdmin = await canAccessWebConsole(session.email);
    const result = await cancelMarketListing({
      callerEmail: session.email,
      listingId,
      inventoryItemId,
      isAdmin,
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error || "Could not cancel listing." },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      listingId: result.listingId ?? listingId ?? "",
    });
  } catch (error) {
    console.error("[market/cancel POST]", error);
    const message = error instanceof Error ? error.message : "Failed to cancel listing.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

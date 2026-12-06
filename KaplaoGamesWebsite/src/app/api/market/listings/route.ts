import { NextResponse } from "next/server";
import { resolveRequestSession } from "@/lib/economy";
import { listMarketplaceListings } from "@/lib/marketplace";
import { listNicknamePresets } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const search = url.searchParams.get("search") || "";
    const itemType = url.searchParams.get("itemType") || "all";
    const rarity = url.searchParams.get("rarity") || "all";
    const sort = url.searchParams.get("sort") || "price_asc";
    const mine = url.searchParams.get("mine") === "1";

    const session = await resolveRequestSession(request);
    if (mine && !session) {
      return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
    }

    const [marketData, customPresets] = await Promise.all([
      listMarketplaceListings({
        search,
        itemType,
        rarity,
        sort,
        mineEmail: mine && session ? session.email : undefined,
        viewerEmail: session?.email,
      }),
      listNicknamePresets(),
    ]);

    const presetStyles: Record<string, unknown> = {};
    for (const preset of customPresets) {
      presetStyles[preset.name] = preset.style;
    }

    return NextResponse.json({
      ok: true,
      listings: marketData.listings,
      priceStatsByItemId: marketData.priceStatsByItemId,
      marketSettings: marketData.marketSettings,
      presetStyles,
    });
  } catch (error) {
    console.error("[market/listings GET]", error);
    const message = error instanceof Error ? error.message : "Failed to load marketplace listings.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

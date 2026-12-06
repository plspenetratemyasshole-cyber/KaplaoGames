import { NextResponse } from "next/server";
import { canAccessWebConsole, requireWebConsoleSession } from "@/lib/auth";
import {
  adjustBalance,
  createCatalogItem,
  deleteCatalogItem,
  getAdminPlayerInventory,
  getEconomySettings,
  getRecentEconomyTransactions,
  grantInventoryItem,
  ITEM_RARITIES,
  listAllWallets,
  listCatalogItems,
  normalizeItemRarity,
  normalizeItemType,
  resolveRequestSession,
  revokeInventoryItem,
  updateCatalogItem,
  updateEconomySettings,
  type ItemRarity,
} from "@/lib/economy";
import {
  cancelMarketListing,
  getAdminMarketAndTradeOverview,
} from "@/lib/marketplace";
import { ADMIN_SKIN_IDS, ADMIN_SKIN_LABELS } from "@/lib/runner-skins";
import { findUserByEmail, listAllNicknamePresetNames, listUsers } from "@/lib/store";

export const dynamic = "force-dynamic";

function parseOptionalFiniteNumber(raw: unknown, fieldName: string): number | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "" || typeof raw === "boolean") {
    throw new Error(`${fieldName} must be a valid finite number.`);
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    throw new Error(`${fieldName} must be a valid finite number.`);
  }
  return num;
}

function parseNullableFiniteNumber(raw: unknown, fieldName: string): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw === "boolean") {
    throw new Error(`${fieldName} must be a valid finite number or null.`);
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    throw new Error(`${fieldName} must be a valid finite number.`);
  }
  return num;
}

async function requireAdmin(request: Request) {
  const direct = await requireWebConsoleSession(request);
  if (direct) return direct;
  const fallback = await resolveRequestSession(request);
  if (!fallback) return null;
  if (!(await canAccessWebConsole(fallback.email))) return null;
  return fallback;
}

export async function GET(request: Request) {
  try {
    const session = await requireAdmin(request);
    if (!session) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const url = new URL(request.url);
    const emailFilter = url.searchParams.get("email") || "";
    const playerEmail = (url.searchParams.get("playerEmail") || "").trim().toLowerCase();
    const txTypeFilter = url.searchParams.get("txType") || "";
    const limitParam = Number(url.searchParams.get("limit") || 100);

    const [catalog, settings, transactions, presetNames, users, wallets, marketOverview, playerInventory] =
      await Promise.all([
        listCatalogItems(),
        getEconomySettings(),
        getRecentEconomyTransactions({
          email: emailFilter,
          txType: txTypeFilter,
          limit: Number.isFinite(limitParam) ? limitParam : 100,
        }),
        listAllNicknamePresetNames(),
        listUsers(),
        listAllWallets(),
        getAdminMarketAndTradeOverview(),
        playerEmail ? getAdminPlayerInventory(playerEmail) : Promise.resolve([]),
      ]);

    const walletByEmail = new Map(wallets.map((w) => [w.email.toLowerCase(), w]));
    const players = users
      .map((u) => {
        const w = walletByEmail.get(u.email.toLowerCase());
        return {
          email: u.email,
          nickname: u.nickname,
          verified: u.verified,
          balance: w?.balance ?? 0,
          totalEarned: w?.totalEarned ?? 0,
          totalSpent: w?.totalSpent ?? 0,
        };
      })
      .sort((a, b) => a.nickname.localeCompare(b.nickname));

    return NextResponse.json({
      ok: true,
      catalog,
      settings,
      transactions,
      players,
      playerInventory,
      marketListings: marketOverview.activeListings,
      tradeHistory: marketOverview.recentTrades,
      rarities: ITEM_RARITIES,
      skinOptions: ADMIN_SKIN_IDS.map((id) => ({
        value: id,
        label: `${ADMIN_SKIN_LABELS[id]} (${id})`,
      })),
      presetOptions: presetNames.filter((name) => name !== "none"),
    });
  } catch (error) {
    console.error("[admin/economy GET]", error);
    const message = error instanceof Error ? error.message : "Failed to load admin economy.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAdmin(request);
    if (!session) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "").trim().toLowerCase();

    if (action === "adjust_balance") {
      const email = String(body.email || "").trim().toLowerCase();
      const amount = Math.trunc(Number(body.amount));
      const reason = String(body.reason ?? body.description ?? "").trim();

      if (!email) {
        return NextResponse.json({ error: "Player email is required." }, { status: 400 });
      }
      if (!Number.isFinite(amount) || amount === 0) {
        return NextResponse.json({ error: "Amount must be a non-zero integer." }, { status: 400 });
      }

      const user = await findUserByEmail(email);
      if (!user) {
        return NextResponse.json({ error: `Player '${email}' not found.` }, { status: 404 });
      }

      const txType = amount > 0 ? "admin_grant" : "admin_deduct";
      const desc = reason || `${amount > 0 ? "Granted" : "Deducted"} by ${session.nickname}`;
      const res = await adjustBalance(email, amount, txType, session.email, desc);
      if (!res.ok) {
        return NextResponse.json(
          { ok: false, error: res.error || "Failed to adjust balance.", newBalance: res.newBalance },
          { status: 400 }
        );
      }

      return NextResponse.json({
        ok: true,
        email,
        amount,
        newBalance: res.newBalance,
      });
    }

    if (action === "grant_item") {
      const email = String(body.email || "").trim().toLowerCase();
      const itemId = String(body.itemId || "").trim();
      if (!email || !itemId) {
        return NextResponse.json({ error: "email and itemId are required." }, { status: 400 });
      }

      const item = await grantInventoryItem(email, itemId, "admin");
      return NextResponse.json({ ok: true, item });
    }

    if (action === "revoke_item") {
      const inventoryItemId = String(body.inventoryItemId || "").trim();
      if (!inventoryItemId) {
        return NextResponse.json({ error: "inventoryItemId is required." }, { status: 400 });
      }

      const res = await revokeInventoryItem(inventoryItemId);
      if (!res.ok) {
        return NextResponse.json({ ok: false, error: res.error || "Failed to revoke item." }, { status: 400 });
      }

      return NextResponse.json({
        ok: true,
        revokedItemId: res.revokedItemId,
        ownerEmail: res.ownerEmail,
        itemId: res.itemId,
        unequippedPreset: Boolean(res.unequippedPreset),
      });
    }

    if (action === "force_cancel_listing") {
      const listingId = String(body.listingId || "").trim();
      if (!listingId) {
        return NextResponse.json({ error: "listingId is required." }, { status: 400 });
      }
      const res = await cancelMarketListing({
        callerEmail: session.email,
        listingId,
        isAdmin: true,
      });
      if (!res.ok) {
        return NextResponse.json({ error: res.error || "Failed to cancel listing." }, { status: 400 });
      }
      return NextResponse.json({ ok: true, listingId: res.listingId ?? listingId });
    }

    // Default / create_item
    const itemType = normalizeItemType(body.itemType);
    if (!itemType) {
      return NextResponse.json(
        { error: "itemType must be 'skin' or 'nickname_preset'." },
        { status: 400 }
      );
    }

    const created = await createCatalogItem({
      id: body.id ? String(body.id) : undefined,
      itemType,
      targetKey: String(body.targetKey || ""),
      displayName: String(body.displayName || ""),
      description: String(body.description || ""),
      rarity: normalizeItemRarity(body.rarity),
      shopPrice: parseNullableFiniteNumber(body.shopPrice, "shopPrice"),
      isAvailableInShop: Boolean(body.isAvailableInShop),
      isTradeable: body.isTradeable !== undefined ? Boolean(body.isTradeable) : true,
      sortOrder: parseOptionalFiniteNumber(body.sortOrder, "sortOrder") ?? 100,
    });

    return NextResponse.json({ ok: true, item: created });
  } catch (error) {
    console.error("[admin/economy POST]", error);
    const message = error instanceof Error ? error.message : "Failed to save economy action.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await requireAdmin(request);
    if (!session) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "").trim().toLowerCase();

    if (action === "update_settings") {
      const s = body.settings && typeof body.settings === "object" ? body.settings : body;
      const marketFeePercent = parseOptionalFiniteNumber(s.marketFeePercent, "marketFeePercent");
      const marketMinPrice = parseOptionalFiniteNumber(s.marketMinPrice, "marketMinPrice");
      const marketMaxListingsPerPlayer = parseOptionalFiniteNumber(
        s.marketMaxListingsPerPlayer,
        "marketMaxListingsPerPlayer"
      );

      if (marketFeePercent !== undefined && (marketFeePercent < 0 || marketFeePercent > 50)) {
        return NextResponse.json(
          { error: "marketFeePercent must be between 0 and 50." },
          { status: 400 }
        );
      }
      if (marketMinPrice !== undefined && marketMinPrice < 1) {
        return NextResponse.json(
          { error: "marketMinPrice must be at least 1 KC." },
          { status: 400 }
        );
      }
      if (marketMaxListingsPerPlayer !== undefined && marketMaxListingsPerPlayer < 1) {
        return NextResponse.json(
          { error: "marketMaxListingsPerPlayer must be at least 1." },
          { status: 400 }
        );
      }

      const updated = await updateEconomySettings({
        dailyBaseReward: parseOptionalFiniteNumber(s.dailyBaseReward, "dailyBaseReward"),
        dailyStreakBonus: parseOptionalFiniteNumber(s.dailyStreakBonus, "dailyStreakBonus"),
        discordUrl: s.discordUrl !== undefined ? String(s.discordUrl) : undefined,
        discordReward: parseOptionalFiniteNumber(s.discordReward, "discordReward"),
        telegramUrl: s.telegramUrl !== undefined ? String(s.telegramUrl) : undefined,
        telegramReward: parseOptionalFiniteNumber(s.telegramReward, "telegramReward"),
        youtubeUrl: s.youtubeUrl !== undefined ? String(s.youtubeUrl) : undefined,
        youtubeReward: parseOptionalFiniteNumber(s.youtubeReward, "youtubeReward"),
        marketFeePercent,
        marketMinPrice,
        marketMaxListingsPerPlayer,
      });
      return NextResponse.json({ ok: true, settings: updated });
    }

    const id = String(body.id || "").trim();
    if (!id) {
      return NextResponse.json({ error: "Item id is required." }, { status: 400 });
    }

    const patch: {
      displayName?: string;
      description?: string;
      rarity?: ItemRarity;
      shopPrice?: number | null;
      isAvailableInShop?: boolean;
      isTradeable?: boolean;
      sortOrder?: number;
    } = {};

    if (body.displayName !== undefined) patch.displayName = String(body.displayName);
    if (body.description !== undefined) patch.description = String(body.description);
    if (body.rarity !== undefined) patch.rarity = normalizeItemRarity(body.rarity);
    if (body.shopPrice !== undefined) {
      patch.shopPrice = parseNullableFiniteNumber(body.shopPrice, "shopPrice");
    }
    if (body.isAvailableInShop !== undefined) patch.isAvailableInShop = Boolean(body.isAvailableInShop);
    if (body.isTradeable !== undefined) patch.isTradeable = Boolean(body.isTradeable);
    if (body.sortOrder !== undefined) patch.sortOrder = parseOptionalFiniteNumber(body.sortOrder, "sortOrder");

    const updated = await updateCatalogItem(id, patch);
    return NextResponse.json({ ok: true, item: updated });
  } catch (error) {
    console.error("[admin/economy PATCH]", error);
    const message = error instanceof Error ? error.message : "Failed to update economy.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await requireAdmin(request);
    if (!session) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const url = new URL(request.url);
    const body = await request.json().catch(() => ({}));
    const id = String(body.id || url.searchParams.get("id") || "").trim();
    if (!id) {
      return NextResponse.json({ error: "Item id is required." }, { status: 400 });
    }

    const removed = await deleteCatalogItem(id);
    if (!removed) {
      return NextResponse.json({ error: "Catalog item not found." }, { status: 404 });
    }

    return NextResponse.json({ ok: true, id });
  } catch (error) {
    console.error("[admin/economy DELETE]", error);
    const message = error instanceof Error ? error.message : "Failed to delete item.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

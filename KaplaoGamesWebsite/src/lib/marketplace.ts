import {
  autoUnequipPresetInFileIfUnowned,
  firstRpcRow,
  getEconomySettings,
  getMergedOwnedSkinIds,
  getOwnedPresetNamesFromInventory,
  getPlayerInventory,
  getWallet,
  isMissingRelationError,
  listCatalogItems,
  normalizeEmail,
  readFileEconomy,
  throwIfSbError,
  writeFileEconomy,
  type CatalogItemRecord,
  type FileMarketListingRow,
  type FileTradeHistoryRow,
  type ItemRarity,
  type ItemType,
  type MarketSettingsSummary,
} from "./economy";
import { resolvePlayerRole } from "./auth";
import { normalizeNicknamePresetName } from "./player-roles";
import { findUserByEmail, upsertPlayerRole } from "./store";
import { getSupabase } from "./supabase";

export type MarketListingStatus = "active" | "sold" | "cancelled";

export type MarketListingRecord = {
  id: string;
  inventoryItemId: string | null;
  itemId: string;
  displayName: string;
  description: string;
  itemType: ItemType;
  targetKey: string;
  rarity: ItemRarity;
  sellerEmail: string;
  sellerNickname: string;
  price: number;
  feePercent: number;
  feeAmount: number;
  sellerPayout: number;
  status: MarketListingStatus;
  buyerEmail?: string;
  buyerNickname?: string;
  createdAt: string;
  soldAt?: string;
  cancelledAt?: string;
};

export type PublicMarketListingRecord = Omit<MarketListingRecord, "sellerEmail" | "buyerEmail"> & {
  isMine: boolean;
};

export type MarketPriceStats = {
  floorPrice: number | null;
  lastSoldPrice: number | null;
  avgSoldPrice: number | null;
  soldCount: number;
};

export type TradeHistoryItemDetail = {
  id: string;
  itemId: string;
  itemType: ItemType;
  targetKey: string;
  displayName: string;
  rarity: ItemRarity;
};

export type TradeHistoryRecord = {
  id: string;
  playerAEmail: string;
  playerANickname: string;
  playerBEmail: string;
  playerBNickname: string;
  playerACoins: number;
  playerBCoins: number;
  playerAItemIds: string[];
  playerBItemIds: string[];
  playerAItems: TradeHistoryItemDetail[];
  playerBItems: TradeHistoryItemDetail[];
  createdAt: string;
};

export type MarketDealHistoryRecord = Omit<MarketListingRecord, "sellerEmail" | "buyerEmail"> & {
  role: "buyer" | "seller";
};

export type PublicTradeHistoryRecord = Omit<TradeHistoryRecord, "playerAEmail" | "playerBEmail"> & {
  isPlayerA: boolean;
};

type SbMarketListingRow = {
  id: string;
  inventory_item_id: string | null;
  item_id: string;
  seller_email: string;
  seller_nickname: string;
  price: number | string;
  fee_percent: number;
  fee_amount: number | string;
  seller_payout: number | string;
  status: string;
  buyer_email: string | null;
  buyer_nickname: string | null;
  created_at: string;
  sold_at: string | null;
  cancelled_at: string | null;
};

type SbTradeHistoryRow = {
  id: string;
  player_a_email: string;
  player_a_nickname: string;
  player_b_email: string;
  player_b_nickname: string;
  player_a_coins: number | string;
  player_b_coins: number | string;
  player_a_item_ids: unknown;
  player_b_item_ids: unknown;
  created_at: string;
};

type SbInvItemLookupRow = {
  id: string;
  item_id: string;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_RE.test((value || "").trim());
}

function mapListingWithCatalog(
  raw: {
    id: string;
    inventoryItemId: string | null;
    itemId: string;
    sellerEmail: string;
    sellerNickname: string;
    price: number;
    feePercent: number;
    feeAmount: number;
    sellerPayout: number;
    status: MarketListingStatus;
    buyerEmail?: string;
    buyerNickname?: string;
    createdAt: string;
    soldAt?: string;
    cancelledAt?: string;
  },
  catalogMap: Map<string, CatalogItemRecord>
): MarketListingRecord {
  const cat = catalogMap.get(raw.itemId);
  return {
    ...raw,
    displayName: cat?.displayName ?? raw.itemId,
    description: cat?.description ?? "",
    itemType: cat?.itemType ?? (raw.itemId.startsWith("preset:") ? "nickname_preset" : "skin"),
    targetKey: cat?.targetKey ?? raw.itemId.replace(/^(skin|preset):/, ""),
    rarity: cat?.rarity ?? "common",
  };
}

function toPublicMarketListing(
  listing: MarketListingRecord,
  viewerEmail?: string
): PublicMarketListingRecord {
  const viewerKey = viewerEmail ? normalizeEmail(viewerEmail) : "";
  const { sellerEmail, buyerEmail: _buyerEmail, ...publicFields } = listing;
  return {
    ...publicFields,
    isMine: Boolean(viewerKey) && normalizeEmail(sellerEmail) === viewerKey,
  };
}

function sbRowToRawListing(row: SbMarketListingRow): FileMarketListingRow {
  return {
    id: row.id,
    inventoryItemId: row.inventory_item_id ?? null,
    itemId: row.item_id,
    sellerEmail: normalizeEmail(row.seller_email),
    sellerNickname: row.seller_nickname || "",
    price: Number(row.price || 0),
    feePercent: Number(row.fee_percent ?? 5),
    feeAmount: Number(row.fee_amount || 0),
    sellerPayout: Number(row.seller_payout || 0),
    status: (row.status as MarketListingStatus) || "active",
    buyerEmail: row.buyer_email ? normalizeEmail(row.buyer_email) : undefined,
    buyerNickname: row.buyer_nickname ?? undefined,
    createdAt: row.created_at,
    soldAt: row.sold_at ?? undefined,
    cancelledAt: row.cancelled_at ?? undefined,
  };
}

function normalizeStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((x) => String(x || "").trim()).filter(Boolean);
}

function computePriceStatsByItemId(
  activeRows: Array<{ itemId: string; price: number }>,
  soldRows: Array<{ itemId: string; price: number; soldAt?: string; createdAt: string }>
): Record<string, MarketPriceStats> {
  const result: Record<string, MarketPriceStats> = {};

  const ensure = (itemId: string): MarketPriceStats => {
    if (!result[itemId]) {
      result[itemId] = {
        floorPrice: null,
        lastSoldPrice: null,
        avgSoldPrice: null,
        soldCount: 0,
      };
    }
    return result[itemId];
  };

  for (const row of activeRows) {
    const stat = ensure(row.itemId);
    if (stat.floorPrice === null || row.price < stat.floorPrice) {
      stat.floorPrice = row.price;
    }
  }

  const soldAccum = new Map<string, { sum: number; count: number; latestTime: string; lastPrice: number }>();
  for (const row of soldRows) {
    const t = row.soldAt || row.createdAt || "";
    const cur = soldAccum.get(row.itemId);
    if (!cur) {
      soldAccum.set(row.itemId, {
        sum: row.price,
        count: 1,
        latestTime: t,
        lastPrice: row.price,
      });
    } else {
      cur.sum += row.price;
      cur.count += 1;
      if (t > cur.latestTime) {
        cur.latestTime = t;
        cur.lastPrice = row.price;
      }
    }
  }

  soldAccum.forEach((acc, itemId) => {
    const stat = ensure(itemId);
    stat.soldCount = acc.count;
    stat.avgSoldPrice = acc.count > 0 ? Math.round(acc.sum / acc.count) : null;
    stat.lastSoldPrice = acc.lastPrice;
  });

  return result;
}

export async function listMarketplaceListings(options?: {
  search?: string;
  itemType?: string;
  rarity?: string;
  sort?: string;
  mineEmail?: string;
  viewerEmail?: string;
}): Promise<{
  listings: PublicMarketListingRecord[];
  priceStatsByItemId: Record<string, MarketPriceStats>;
  marketSettings: MarketSettingsSummary;
}> {
  const [catalog, settings] = await Promise.all([listCatalogItems(), getEconomySettings()]);
  const catalogMap = new Map(catalog.map((c) => [c.id, c]));
  const marketSettings: MarketSettingsSummary = {
    feePercent: settings.marketFeePercent,
    minPrice: settings.marketMinPrice,
    maxListingsPerPlayer: settings.marketMaxListingsPerPlayer,
  };

  let rawActive: FileMarketListingRow[] = [];
  let rawSold: FileMarketListingRow[] = [];

  const sb = getSupabase();
  if (sb) {
    const [activeRes, soldRes] = await Promise.all([
      sb
        .from("kaplao_market_listings")
        .select("*")
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .limit(500),
      sb
        .from("kaplao_market_listings")
        .select("*")
        .eq("status", "sold")
        .order("sold_at", { ascending: false })
        .limit(500),
    ]);

    if (!isMissingRelationError(activeRes.error)) {
      throwIfSbError(activeRes.error, "listMarketplaceListings.active");
      rawActive = (activeRes.data ?? []).map((r) => sbRowToRawListing(r as SbMarketListingRow));
    }
    if (!isMissingRelationError(soldRes.error)) {
      throwIfSbError(soldRes.error, "listMarketplaceListings.sold");
      rawSold = (soldRes.data ?? []).map((r) => sbRowToRawListing(r as SbMarketListingRow));
    }
  } else {
    const file = await readFileEconomy();
    rawActive = file.marketListings.filter((l) => l.status === "active");
    rawSold = file.marketListings.filter((l) => l.status === "sold");
  }

  const priceStatsByItemId = computePriceStatsByItemId(rawActive, rawSold);

  const search = (options?.search || "").trim().toLowerCase();
  const itemTypeFilter = (options?.itemType || "all").trim().toLowerCase();
  const rarityFilter = (options?.rarity || "all").trim().toLowerCase();
  const sort = (options?.sort || "price_asc").trim().toLowerCase();
  const mineEmail = options?.mineEmail ? normalizeEmail(options.mineEmail) : "";
  const viewerEmail = options?.viewerEmail ? normalizeEmail(options.viewerEmail) : mineEmail;

  let listings = rawActive.map((r) => mapListingWithCatalog(r, catalogMap));

  if (mineEmail) {
    listings = listings.filter((l) => normalizeEmail(l.sellerEmail) === mineEmail);
  }
  if (itemTypeFilter && itemTypeFilter !== "all") {
    listings = listings.filter((l) => l.itemType === itemTypeFilter);
  }
  if (rarityFilter && rarityFilter !== "all") {
    listings = listings.filter((l) => l.rarity === rarityFilter);
  }
  if (search) {
    listings = listings.filter(
      (l) =>
        l.displayName.toLowerCase().includes(search) ||
        l.targetKey.toLowerCase().includes(search) ||
        l.description.toLowerCase().includes(search) ||
        l.sellerNickname.toLowerCase().includes(search)
    );
  }

  if (sort === "price_desc") {
    listings.sort((a, b) => b.price - a.price || b.createdAt.localeCompare(a.createdAt));
  } else if (sort === "newest") {
    listings.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } else {
    listings.sort((a, b) => a.price - b.price || b.createdAt.localeCompare(a.createdAt));
  }

  return {
    listings: listings.map((l) => toPublicMarketListing(l, viewerEmail)),
    priceStatsByItemId,
    marketSettings,
  };
}

export async function createMarketListing(params: {
  sellerEmail: string;
  sellerNickname?: string;
  inventoryItemId: string;
  price: number;
}): Promise<{
  ok: boolean;
  listingId?: string;
  unequippedPreset?: boolean;
  error?: string;
}> {
  const email = normalizeEmail(params.sellerEmail);
  const invId = (params.inventoryItemId || "").trim();
  const price = Math.trunc(Number(params.price));

  if (!email) return { ok: false, error: "Unauthorized." };
  if (!invId) return { ok: false, error: "inventoryItemId is required." };
  if (!Number.isFinite(Number(params.price)) || price < 1 || price > 10000000) {
    return { ok: false, error: "Price must be between 1 and 10,000,000 KC." };
  }

  const sb = getSupabase();
  if (sb) {
    if (!isValidUuid(invId)) {
      return { ok: false, error: "Invalid inventoryItemId UUID." };
    }
    const res = await sb.rpc("kaplao_create_market_listing", {
      p_seller_email: email,
      p_seller_nickname: (params.sellerNickname || "").trim(),
      p_inventory_item_id: invId,
      p_price: price,
    });
    throwIfSbError(res.error, "kaplao_create_market_listing");
    const row = firstRpcRow<{
      ok: boolean;
      listing_id: string | null;
      unequipped_preset: boolean;
      error_msg: string | null;
    }>(res.data);
    if (!row) throw new Error("kaplao_create_market_listing returned empty response.");
    return {
      ok: Boolean(row.ok),
      listingId: row.listing_id ?? undefined,
      unequippedPreset: Boolean(row.unequipped_preset),
      error: row.error_msg ?? undefined,
    };
  }

  const file = await readFileEconomy();
  const settings = file.settings;
  if (price < settings.marketMinPrice) {
    return { ok: false, error: `Minimum listing price is ${settings.marketMinPrice} KC.` };
  }

  const activeCount = file.marketListings.filter(
    (l) => normalizeEmail(l.sellerEmail) === email && l.status === "active"
  ).length;
  if (activeCount >= settings.marketMaxListingsPerPlayer) {
    return {
      ok: false,
      error: `Maximum active listings limit reached (${settings.marketMaxListingsPerPlayer}).`,
    };
  }

  const inv = file.inventory.find((i) => i.id === invId);
  if (!inv) return { ok: false, error: "Inventory item not found." };
  if (normalizeEmail(inv.ownerEmail) !== email) {
    return { ok: false, error: "You do not own this inventory item." };
  }
  if (inv.status !== "owned") {
    return { ok: false, error: `Item cannot be listed (status: ${inv.status}).` };
  }
  if (!inv.isTradeable) {
    return { ok: false, error: "This item is not tradeable." };
  }

  const catalogMap = new Map(file.catalog.map((c) => [c.id, c]));
  const cat = catalogMap.get(inv.itemId);
  if (!cat || !cat.isTradeable) {
    return { ok: false, error: "This item cannot be sold on the marketplace." };
  }

  if (file.marketListings.some((l) => l.inventoryItemId === invId && l.status === "active")) {
    return { ok: false, error: "This item is already listed." };
  }

  const feePercent = Math.min(50, Math.max(0, settings.marketFeePercent));
  const feeAmount = Math.floor((price * feePercent) / 100);
  const sellerPayout = price - feeAmount;
  const user = await findUserByEmail(email);
  const sellerNickname = (params.sellerNickname || "").trim() || user?.nickname || "";
  const now = new Date().toISOString();
  const listingId = crypto.randomUUID();

  inv.status = "listed";
  const listing: FileMarketListingRow = {
    id: listingId,
    inventoryItemId: inv.id,
    itemId: inv.itemId,
    sellerEmail: email,
    sellerNickname,
    price,
    feePercent,
    feeAmount,
    sellerPayout,
    status: "active",
    createdAt: now,
  };
  file.marketListings.push(listing);
  await writeFileEconomy(file);

  let unequippedPreset = false;
  if (cat.itemType === "nickname_preset") {
    unequippedPreset = await autoUnequipPresetInFileIfUnowned(
      email,
      cat.targetKey,
      file.inventory,
      catalogMap
    );
  }

  return { ok: true, listingId, unequippedPreset };
}

export async function cancelMarketListing(params: {
  callerEmail: string;
  listingId?: string;
  inventoryItemId?: string;
  isAdmin?: boolean;
}): Promise<{ ok: boolean; listingId?: string; error?: string }> {
  const email = normalizeEmail(params.callerEmail);
  let listingId = (params.listingId || "").trim();
  const inventoryItemId = (params.inventoryItemId || "").trim();
  const isAdmin = Boolean(params.isAdmin);

  if (!email && !isAdmin) return { ok: false, error: "Unauthorized." };

  const sb = getSupabase();
  if (sb) {
    if (!listingId && inventoryItemId) {
      if (!isValidUuid(inventoryItemId)) {
        return { ok: false, error: "Invalid inventoryItemId UUID." };
      }
      const lookup = await sb
        .from("kaplao_market_listings")
        .select("id")
        .eq("inventory_item_id", inventoryItemId)
        .eq("status", "active")
        .maybeSingle();
      throwIfSbError(lookup.error, "cancelMarketListing.lookupByInv");
      if (!lookup.data) {
        return { ok: false, error: "Active listing not found for this item." };
      }
      listingId = String((lookup.data as { id: string }).id);
    }

    if (!listingId || !isValidUuid(listingId)) {
      return { ok: false, error: "Valid listingId is required." };
    }

    const res = await sb.rpc("kaplao_cancel_market_listing", {
      p_seller_email: email,
      p_listing_id: listingId,
      p_is_admin: isAdmin,
    });
    throwIfSbError(res.error, "kaplao_cancel_market_listing");
    const row = firstRpcRow<{ ok: boolean; error_msg: string | null }>(res.data);
    if (!row) throw new Error("kaplao_cancel_market_listing returned empty response.");
    return {
      ok: Boolean(row.ok),
      listingId,
      error: row.error_msg ?? undefined,
    };
  }

  const file = await readFileEconomy();
  const listing = listingId
    ? file.marketListings.find((l) => l.id === listingId)
    : file.marketListings.find((l) => l.inventoryItemId === inventoryItemId && l.status === "active");

  if (!listing) return { ok: false, error: "Listing not found." };
  if (listing.status !== "active") return { ok: false, error: "Listing is no longer active." };
  if (!isAdmin && normalizeEmail(listing.sellerEmail) !== email) {
    return { ok: false, error: "Only the seller can cancel this listing." };
  }

  listing.status = "cancelled";
  listing.cancelledAt = new Date().toISOString();
  const inv = file.inventory.find((i) => i.id === listing.inventoryItemId);
  if (inv && inv.status === "listed") {
    inv.status = "owned";
  }
  await writeFileEconomy(file);
  return { ok: true, listingId: listing.id };
}

export async function buyMarketListing(params: {
  buyerEmail: string;
  buyerNickname?: string;
  listingId: string;
}): Promise<{
  ok: boolean;
  buyerNewBalance: number;
  sellerNewBalance?: number;
  inventoryItemId?: string;
  error?: string;
}> {
  const buyerEmail = normalizeEmail(params.buyerEmail);
  const listingId = (params.listingId || "").trim();
  if (!buyerEmail) return { ok: false, buyerNewBalance: 0, error: "Unauthorized." };
  if (!listingId) return { ok: false, buyerNewBalance: 0, error: "listingId is required." };

  const sb = getSupabase();
  if (sb) {
    if (!isValidUuid(listingId)) {
      return { ok: false, buyerNewBalance: 0, error: "Invalid listingId UUID." };
    }
    const res = await sb.rpc("kaplao_buy_market_listing", {
      p_buyer_email: buyerEmail,
      p_buyer_nickname: (params.buyerNickname || "").trim(),
      p_listing_id: listingId,
    });
    throwIfSbError(res.error, "kaplao_buy_market_listing");
    const row = firstRpcRow<{
      ok: boolean;
      buyer_new_balance: number | string;
      seller_new_balance: number | string;
      inventory_item_id: string | null;
      error_msg: string | null;
    }>(res.data);
    if (!row) throw new Error("kaplao_buy_market_listing returned empty response.");
    return {
      ok: Boolean(row.ok),
      buyerNewBalance: Number(row.buyer_new_balance || 0),
      sellerNewBalance: Number(row.seller_new_balance || 0),
      inventoryItemId: row.inventory_item_id ?? undefined,
      error: row.error_msg ?? undefined,
    };
  }

  const file = await readFileEconomy();
  const now = new Date().toISOString();
  const listing = file.marketListings.find((l) => l.id === listingId);
  if (!listing) return { ok: false, buyerNewBalance: 0, error: "Listing not found." };
  if (listing.status !== "active") {
    return { ok: false, buyerNewBalance: 0, error: "Listing is no longer active." };
  }

  const sellerEmail = normalizeEmail(listing.sellerEmail);
  if (sellerEmail === buyerEmail) {
    return { ok: false, buyerNewBalance: 0, error: "You cannot buy your own listing." };
  }

  let buyerWallet = file.wallets.find((w) => w.email === buyerEmail);
  if (!buyerWallet) {
    buyerWallet = { email: buyerEmail, balance: 0, totalEarned: 0, totalSpent: 0, updatedAt: now };
    file.wallets.push(buyerWallet);
  }
  let sellerWallet = file.wallets.find((w) => w.email === sellerEmail);
  if (!sellerWallet) {
    sellerWallet = { email: sellerEmail, balance: 0, totalEarned: 0, totalSpent: 0, updatedAt: now };
    file.wallets.push(sellerWallet);
  }

  const inv = file.inventory.find((i) => i.id === listing.inventoryItemId);
  if (!inv || inv.status !== "listed" || normalizeEmail(inv.ownerEmail) !== sellerEmail) {
    return { ok: false, buyerNewBalance: buyerWallet.balance, error: "Listed item is unavailable." };
  }
  if (buyerWallet.balance < listing.price) {
    return { ok: false, buyerNewBalance: buyerWallet.balance, error: "Not enough KapCoins." };
  }

  const cat = file.catalog.find((c) => c.id === listing.itemId);
  const itemName = cat?.displayName || listing.itemId;
  const buyerUser = await findUserByEmail(buyerEmail);
  const buyerNick = (params.buyerNickname || "").trim() || buyerUser?.nickname || "";

  buyerWallet.balance -= listing.price;
  buyerWallet.totalSpent += listing.price;
  buyerWallet.updatedAt = now;

  sellerWallet.balance += listing.sellerPayout;
  sellerWallet.totalEarned += listing.sellerPayout;
  sellerWallet.updatedAt = now;

  inv.ownerEmail = buyerEmail;
  inv.status = "owned";
  inv.acquiredVia = "market";
  inv.acquiredAt = now;

  listing.status = "sold";
  listing.buyerEmail = buyerEmail;
  listing.buyerNickname = buyerNick;
  listing.soldAt = now;

  file.transactions.push(
    {
      id: crypto.randomUUID(),
      email: buyerEmail,
      amount: -listing.price,
      balanceAfter: buyerWallet.balance,
      txType: "market_buy",
      referenceId: listing.id,
      description: `Market purchase: ${itemName}`,
      createdAt: now,
    },
    {
      id: crypto.randomUUID(),
      email: sellerEmail,
      amount: listing.sellerPayout,
      balanceAfter: sellerWallet.balance,
      txType: "market_sell",
      referenceId: listing.id,
      description: `Market sale: ${itemName} (fee ${listing.feePercent}%: ${listing.feeAmount} KC)`,
      createdAt: now,
    }
  );

  await writeFileEconomy(file);
  return {
    ok: true,
    buyerNewBalance: buyerWallet.balance,
    sellerNewBalance: sellerWallet.balance,
    inventoryItemId: inv.id,
  };
}

async function resolveTradeItemDetails(
  tradeRows: Array<{
    id: string;
    playerAEmail: string;
    playerANickname: string;
    playerBEmail: string;
    playerBNickname: string;
    playerACoins: number;
    playerBCoins: number;
    playerAItemIds: string[];
    playerBItemIds: string[];
    createdAt: string;
  }>,
  catalogMap: Map<string, CatalogItemRecord>
): Promise<TradeHistoryRecord[]> {
  if (tradeRows.length === 0) return [];

  const allUuidSet = new Set<string>();
  for (const t of tradeRows) {
    for (const id of t.playerAItemIds) allUuidSet.add(id);
    for (const id of t.playerBItemIds) allUuidSet.add(id);
  }
  const allUuids = Array.from(allUuidSet);
  const invItemIdByUuid = new Map<string, string>();

  if (allUuids.length > 0) {
    const sb = getSupabase();
    if (sb) {
      const invRes = await sb
        .from("kaplao_inventory_items")
        .select("id,item_id")
        .in("id", allUuids);
      if (!isMissingRelationError(invRes.error)) {
        throwIfSbError(invRes.error, "resolveTradeItemDetails");
        for (const r of invRes.data ?? []) {
          const row = r as SbInvItemLookupRow;
          invItemIdByUuid.set(row.id, row.item_id);
        }
      }
    } else {
      const file = await readFileEconomy();
      for (const inv of file.inventory) {
        if (allUuidSet.has(inv.id)) {
          invItemIdByUuid.set(inv.id, inv.itemId);
        }
      }
    }
  }

  const mapItemList = (ids: string[]): TradeHistoryItemDetail[] =>
    ids.map((id) => {
      const itemId = invItemIdByUuid.get(id) ?? "";
      const cat = itemId ? catalogMap.get(itemId) : undefined;
      return {
        id,
        itemId,
        itemType: cat?.itemType ?? "skin",
        targetKey: cat?.targetKey ?? id.slice(0, 8),
        displayName: cat?.displayName ?? (itemId || `Item ${id.slice(0, 8)}`),
        rarity: cat?.rarity ?? "common",
      };
    });

  return tradeRows.map((t) => ({
    ...t,
    playerAItems: mapItemList(t.playerAItemIds),
    playerBItems: mapItemList(t.playerBItemIds),
  }));
}

function sbTradeRowToRaw(row: SbTradeHistoryRow) {
  return {
    id: row.id,
    playerAEmail: normalizeEmail(row.player_a_email),
    playerANickname: row.player_a_nickname || "",
    playerBEmail: normalizeEmail(row.player_b_email),
    playerBNickname: row.player_b_nickname || "",
    playerACoins: Number(row.player_a_coins || 0),
    playerBCoins: Number(row.player_b_coins || 0),
    playerAItemIds: normalizeStringArray(row.player_a_item_ids),
    playerBItemIds: normalizeStringArray(row.player_b_item_ids),
    createdAt: row.created_at,
  };
}

function toPublicDealHistory(
  listing: MarketListingRecord,
  viewerKey: string
): MarketDealHistoryRecord {
  const { sellerEmail, buyerEmail: _buyerEmail, ...publicFields } = listing;
  return {
    ...publicFields,
    role: normalizeEmail(sellerEmail) === viewerKey ? "seller" : "buyer",
  };
}

function toPublicTradeHistory(
  trade: TradeHistoryRecord,
  viewerKey: string
): PublicTradeHistoryRecord {
  const { playerAEmail, playerBEmail: _playerBEmail, ...publicFields } = trade;
  return {
    ...publicFields,
    isPlayerA: normalizeEmail(playerAEmail) === viewerKey,
  };
}

export async function getPlayerMarketAndTradeHistory(email: string): Promise<{
  marketDeals: MarketDealHistoryRecord[];
  trades: PublicTradeHistoryRecord[];
}> {
  const key = normalizeEmail(email);
  if (!key) return { marketDeals: [], trades: [] };

  const catalog = await listCatalogItems();
  const catalogMap = new Map(catalog.map((c) => [c.id, c]));

  const sb = getSupabase();
  if (sb) {
    const [sellerRes, buyerRes, tradeARes, tradeBRes] = await Promise.all([
      sb
        .from("kaplao_market_listings")
        .select("*")
        .eq("status", "sold")
        .eq("seller_email", key)
        .order("sold_at", { ascending: false })
        .limit(60),
      sb
        .from("kaplao_market_listings")
        .select("*")
        .eq("status", "sold")
        .eq("buyer_email", key)
        .order("sold_at", { ascending: false })
        .limit(60),
      sb
        .from("kaplao_trade_history")
        .select("*")
        .eq("player_a_email", key)
        .order("created_at", { ascending: false })
        .limit(60),
      sb
        .from("kaplao_trade_history")
        .select("*")
        .eq("player_b_email", key)
        .order("created_at", { ascending: false })
        .limit(60),
    ]);

    const listingById = new Map<string, MarketDealHistoryRecord>();
    const addDeals = (rows: unknown[] | null | undefined, err: { message?: string; code?: string } | null) => {
      if (isMissingRelationError(err)) return;
      throwIfSbError(err, "getPlayerMarketAndTradeHistory.market");
      for (const r of rows ?? []) {
        const mapped = mapListingWithCatalog(sbRowToRawListing(r as SbMarketListingRow), catalogMap);
        listingById.set(mapped.id, toPublicDealHistory(mapped, key));
      }
    };
    addDeals(sellerRes.data, sellerRes.error);
    addDeals(buyerRes.data, buyerRes.error);

    const marketDeals = Array.from(listingById.values()).sort((a, b) =>
      (b.soldAt || b.createdAt).localeCompare(a.soldAt || a.createdAt)
    );

    const tradeById = new Map<string, ReturnType<typeof sbTradeRowToRaw>>();
    const addTrades = (rows: unknown[] | null | undefined, err: { message?: string; code?: string } | null) => {
      if (isMissingRelationError(err)) return;
      throwIfSbError(err, "getPlayerMarketAndTradeHistory.trades");
      for (const r of rows ?? []) {
        const mapped = sbTradeRowToRaw(r as SbTradeHistoryRow);
        tradeById.set(mapped.id, mapped);
      }
    };
    addTrades(tradeARes.data, tradeARes.error);
    addTrades(tradeBRes.data, tradeBRes.error);

    const rawTrades = Array.from(tradeById.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    const resolvedTrades = await resolveTradeItemDetails(rawTrades, catalogMap);
    const trades = resolvedTrades.map((t) => toPublicTradeHistory(t, key));
    return { marketDeals, trades };
  }

  const file = await readFileEconomy();
  const marketDeals: MarketDealHistoryRecord[] = file.marketListings
    .filter(
      (l) =>
        l.status === "sold" &&
        (normalizeEmail(l.sellerEmail) === key || normalizeEmail(l.buyerEmail || "") === key)
    )
    .map((l) => toPublicDealHistory(mapListingWithCatalog(l, catalogMap), key))
    .sort((a, b) => (b.soldAt || b.createdAt).localeCompare(a.soldAt || a.createdAt))
    .slice(0, 60);

  const rawTrades = file.tradeHistory
    .filter(
      (t) =>
        normalizeEmail(t.playerAEmail) === key || normalizeEmail(t.playerBEmail) === key
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 60);
  const resolvedTrades = await resolveTradeItemDetails(rawTrades, catalogMap);
  const trades = resolvedTrades.map((t) => toPublicTradeHistory(t, key));
  return { marketDeals, trades };
}

export async function getAdminMarketAndTradeOverview(): Promise<{
  activeListings: MarketListingRecord[];
  recentTrades: TradeHistoryRecord[];
}> {
  const catalog = await listCatalogItems();
  const catalogMap = new Map(catalog.map((c) => [c.id, c]));

  const sb = getSupabase();
  if (sb) {
    const [listingsRes, tradesRes] = await Promise.all([
      sb
        .from("kaplao_market_listings")
        .select("*")
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .limit(150),
      sb
        .from("kaplao_trade_history")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100),
    ]);

    let activeListings: MarketListingRecord[] = [];
    if (!isMissingRelationError(listingsRes.error)) {
      throwIfSbError(listingsRes.error, "getAdminMarketAndTradeOverview.listings");
      activeListings = (listingsRes.data ?? []).map((r) =>
        mapListingWithCatalog(sbRowToRawListing(r as SbMarketListingRow), catalogMap)
      );
    }

    let rawTrades: ReturnType<typeof sbTradeRowToRaw>[] = [];
    if (!isMissingRelationError(tradesRes.error)) {
      throwIfSbError(tradesRes.error, "getAdminMarketAndTradeOverview.trades");
      rawTrades = (tradesRes.data ?? []).map((r) => sbTradeRowToRaw(r as SbTradeHistoryRow));
    }

    const recentTrades = await resolveTradeItemDetails(rawTrades, catalogMap);
    return { activeListings, recentTrades };
  }

  const file = await readFileEconomy();
  const activeListings = file.marketListings
    .filter((l) => l.status === "active")
    .map((l) => mapListingWithCatalog(l, catalogMap))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const rawTrades = [...file.tradeHistory]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 100);
  const recentTrades = await resolveTradeItemDetails(rawTrades, catalogMap);
  return { activeListings, recentTrades };
}

export async function getPlayerTradeableInventory(email: string): Promise<{
  ok: boolean;
  email: string;
  balance: number;
  items: Array<{
    id: string;
    itemId: string;
    itemType: ItemType;
    targetKey: string;
    displayName: string;
    rarity: ItemRarity;
  }>;
  error?: string;
}> {
  const key = normalizeEmail(email);
  if (!key) {
    return { ok: false, email: "", balance: 0, items: [], error: "Email is required." };
  }

  const [wallet, inventory, catalog] = await Promise.all([
    getWallet(key),
    getPlayerInventory(key),
    listCatalogItems(),
  ]);
  const catalogMap = new Map(catalog.map((c) => [c.id, c]));

  const items = inventory
    .filter((inv) => {
      if (inv.status !== "owned" || !inv.isTradeable) return false;
      const cat = catalogMap.get(inv.itemId);
      return cat ? cat.isTradeable : true;
    })
    .map((inv) => ({
      id: inv.id,
      itemId: inv.itemId,
      itemType: inv.itemType,
      targetKey: inv.targetKey,
      displayName: inv.displayName,
      rarity: inv.rarity,
    }));

  return {
    ok: true,
    email: key,
    balance: wallet.balance,
    items,
  };
}

export type ServerTradePlayerState = {
  email: string;
  balance: number;
  ownedSkinIds: string[];
  equippedNicknamePreset: string;
  ownedNicknamePresets: string[];
};

export async function executeServerTrade(params: {
  playerA: { email: string; nickname?: string; itemIds: string[]; coins: number };
  playerB: { email: string; nickname?: string; itemIds: string[]; coins: number };
}): Promise<{
  ok: boolean;
  tradeId?: string;
  error?: string;
  playerA?: ServerTradePlayerState;
  playerB?: ServerTradePlayerState;
}> {
  const emailA = normalizeEmail(params.playerA.email);
  const emailB = normalizeEmail(params.playerB.email);
  const nickA = (params.playerA.nickname || "").trim();
  const nickB = (params.playerB.nickname || "").trim();
  const itemsA = (params.playerA.itemIds ?? []).map((s) => String(s || "").trim()).filter(Boolean);
  const itemsB = (params.playerB.itemIds ?? []).map((s) => String(s || "").trim()).filter(Boolean);
  const coinsA = Math.trunc(Number(params.playerA.coins || 0));
  const coinsB = Math.trunc(Number(params.playerB.coins || 0));

  if (!emailA || !emailB) return { ok: false, error: "Both player emails are required." };
  if (emailA === emailB) return { ok: false, error: "Cannot trade with yourself." };
  if (!Number.isFinite(Number(params.playerA.coins || 0)) || coinsA < 0) {
    return { ok: false, error: "Invalid coins amount for Player A." };
  }
  if (!Number.isFinite(Number(params.playerB.coins || 0)) || coinsB < 0) {
    return { ok: false, error: "Invalid coins amount for Player B." };
  }
  if (coinsA > 10000000 || coinsB > 10000000) {
    return { ok: false, error: "Coin offer cannot exceed 10,000,000 KC." };
  }
  if (itemsA.length > 8 || itemsB.length > 8) {
    return { ok: false, error: "Maximum 8 items per side allowed." };
  }
  if (itemsA.length === 0 && itemsB.length === 0 && coinsA === 0 && coinsB === 0) {
    return { ok: false, error: "At least one item or KapCoin must be offered." };
  }

  const allItems = [...itemsA, ...itemsB];
  const uniqueSet = new Set(allItems);
  if (uniqueSet.size !== allItems.length) {
    return { ok: false, error: "Duplicate item UUIDs in trade offer." };
  }

  const sb = getSupabase();
  let balanceA = 0;
  let balanceB = 0;
  let tradeId = "";

  if (sb) {
    for (const id of allItems) {
      if (!isValidUuid(id)) {
        return { ok: false, error: `Invalid item UUID '${id}'.` };
      }
    }

    const res = await sb.rpc("kaplao_execute_trade", {
      p_email_a: emailA,
      p_nick_a: nickA,
      p_items_a: itemsA,
      p_coins_a: coinsA,
      p_email_b: emailB,
      p_nick_b: nickB,
      p_items_b: itemsB,
      p_coins_b: coinsB,
    });
    throwIfSbError(res.error, "kaplao_execute_trade");
    const row = firstRpcRow<{
      ok: boolean;
      balance_a: number | string;
      balance_b: number | string;
      trade_id: string | null;
      error_msg: string | null;
    }>(res.data);
    if (!row) throw new Error("kaplao_execute_trade returned empty response.");
    if (!row.ok) {
      return { ok: false, error: row.error_msg ?? "Trade failed." };
    }
    balanceA = Number(row.balance_a || 0);
    balanceB = Number(row.balance_b || 0);
    tradeId = row.trade_id ?? "";
  } else {
    const file = await readFileEconomy();
    const now = new Date().toISOString();
    let walletA = file.wallets.find((w) => w.email === emailA);
    if (!walletA) {
      walletA = { email: emailA, balance: 0, totalEarned: 0, totalSpent: 0, updatedAt: now };
      file.wallets.push(walletA);
    }
    let walletB = file.wallets.find((w) => w.email === emailB);
    if (!walletB) {
      walletB = { email: emailB, balance: 0, totalEarned: 0, totalSpent: 0, updatedAt: now };
      file.wallets.push(walletB);
    }
    if (walletA.balance < coinsA) {
      return { ok: false, error: "Player A does not have enough KapCoins." };
    }
    if (walletB.balance < coinsB) {
      return { ok: false, error: "Player B does not have enough KapCoins." };
    }

    const catalogMap = new Map(file.catalog.map((c) => [c.id, c]));
    const presetsA = new Set<string>();
    const presetsB = new Set<string>();

    for (const id of itemsA) {
      const inv = file.inventory.find((i) => i.id === id);
      const cat = inv ? catalogMap.get(inv.itemId) : undefined;
      if (
        !inv ||
        normalizeEmail(inv.ownerEmail) !== emailA ||
        inv.status !== "owned" ||
        !inv.isTradeable ||
        !cat?.isTradeable
      ) {
        return { ok: false, error: "One or more offered items from Player A are unavailable." };
      }
      if (cat.itemType === "nickname_preset") {
        presetsA.add(normalizeNicknamePresetName(cat.targetKey));
      }
    }

    for (const id of itemsB) {
      const inv = file.inventory.find((i) => i.id === id);
      const cat = inv ? catalogMap.get(inv.itemId) : undefined;
      if (
        !inv ||
        normalizeEmail(inv.ownerEmail) !== emailB ||
        inv.status !== "owned" ||
        !inv.isTradeable ||
        !cat?.isTradeable
      ) {
        return { ok: false, error: "One or more offered items from Player B are unavailable." };
      }
      if (cat.itemType === "nickname_preset") {
        presetsB.add(normalizeNicknamePresetName(cat.targetKey));
      }
    }

    const netA = coinsB - coinsA;
    const netB = coinsA - coinsB;
    walletA.balance += netA;
    if (netA > 0) walletA.totalEarned += netA;
    else if (netA < 0) walletA.totalSpent += Math.abs(netA);
    walletA.updatedAt = now;

    walletB.balance += netB;
    if (netB > 0) walletB.totalEarned += netB;
    else if (netB < 0) walletB.totalSpent += Math.abs(netB);
    walletB.updatedAt = now;

    for (const inv of file.inventory) {
      if (itemsA.includes(inv.id)) {
        inv.ownerEmail = emailB;
        inv.status = "owned";
        inv.acquiredVia = "trade";
        inv.acquiredAt = now;
      } else if (itemsB.includes(inv.id)) {
        inv.ownerEmail = emailA;
        inv.status = "owned";
        inv.acquiredVia = "trade";
        inv.acquiredAt = now;
      }
    }

    const resolvedNickA = nickA || (await findUserByEmail(emailA))?.nickname || emailA;
    const resolvedNickB = nickB || (await findUserByEmail(emailB))?.nickname || emailB;

    tradeId = crypto.randomUUID();
    const tradeRow: FileTradeHistoryRow = {
      id: tradeId,
      playerAEmail: emailA,
      playerANickname: resolvedNickA,
      playerBEmail: emailB,
      playerBNickname: resolvedNickB,
      playerACoins: coinsA,
      playerBCoins: coinsB,
      playerAItemIds: itemsA,
      playerBItemIds: itemsB,
      createdAt: now,
    };
    file.tradeHistory.push(tradeRow);

    if (netA !== 0) {
      file.transactions.push({
        id: crypto.randomUUID(),
        email: emailA,
        amount: netA,
        balanceAfter: walletA.balance,
        txType: "trade",
        referenceId: tradeId,
        description: `P2P trade with ${resolvedNickB}`,
        createdAt: now,
      });
    }
    if (netB !== 0) {
      file.transactions.push({
        id: crypto.randomUUID(),
        email: emailB,
        amount: netB,
        balanceAfter: walletB.balance,
        txType: "trade",
        referenceId: tradeId,
        description: `P2P trade with ${resolvedNickA}`,
        createdAt: now,
      });
    }

    await writeFileEconomy(file);

    for (const presetKey of Array.from(presetsA)) {
      await autoUnequipPresetInFileIfUnowned(emailA, presetKey, file.inventory, catalogMap);
    }
    for (const presetKey of Array.from(presetsB)) {
      await autoUnequipPresetInFileIfUnowned(emailB, presetKey, file.inventory, catalogMap);
    }

    balanceA = walletA.balance;
    balanceB = walletB.balance;
  }

  const [skinsA, roleA, presetsOwnedA, skinsB, roleB, presetsOwnedB] = await Promise.all([
    getMergedOwnedSkinIds(emailA),
    resolvePlayerRole(emailA),
    getOwnedPresetNamesFromInventory(emailA),
    getMergedOwnedSkinIds(emailB),
    resolvePlayerRole(emailB),
    getOwnedPresetNamesFromInventory(emailB),
  ]);

  return {
    ok: true,
    tradeId,
    playerA: {
      email: emailA,
      balance: balanceA,
      ownedSkinIds: skinsA,
      equippedNicknamePreset: roleA.nicknamePreset,
      ownedNicknamePresets: presetsOwnedA,
    },
    playerB: {
      email: emailB,
      balance: balanceB,
      ownedSkinIds: skinsB,
      equippedNicknamePreset: roleB.nicknamePreset,
      ownedNicknamePresets: presetsOwnedB,
    },
  };
}

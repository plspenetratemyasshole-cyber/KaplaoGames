import {
  authSessionFromRequest,
  resolvePlayerRole,
  sessionFromAuthToken,
  type AuthSession,
} from "./auth";
import {
  DEFAULT_NICKNAME_PRESET,
  isBuiltinNicknamePreset,
  normalizeNicknamePresetName,
} from "./player-roles";
import {
  ADMIN_SKIN_IDS,
  ADMIN_SKIN_LABELS,
  isAdminSkinId,
  normalizeAdminSkinIds,
  type AdminSkinId,
} from "./runner-skins";
import {
  findUserByEmail,
  findUserByNickname,
  listAllNicknamePresetNames,
  upsertPlayerRole,
} from "./store";
import { getSupabase } from "./supabase";

export type ItemType = "skin" | "nickname_preset";
export type ItemRarity = "common" | "rare" | "epic" | "legendary" | "mythic";
export type InventoryStatus = "owned" | "listed" | "in_trade";
export type AcquiredVia = "shop" | "admin" | "market" | "trade" | "reward";
export type SocialPlatform = "discord" | "telegram" | "youtube";
export type EconomyTxType =
  | "daily"
  | "social"
  | "playtime"
  | "script_reward"
  | "shop_buy"
  | "admin_grant"
  | "admin_deduct"
  | "market_buy"
  | "market_sell"
  | "trade";

export const ITEM_RARITIES: readonly ItemRarity[] = [
  "common",
  "rare",
  "epic",
  "legendary",
  "mythic",
] as const;

export const SOCIAL_PLATFORMS: readonly SocialPlatform[] = [
  "discord",
  "telegram",
  "youtube",
] as const;

export type WalletRecord = {
  email: string;
  balance: number;
  totalEarned: number;
  totalSpent: number;
  updatedAt: string;
};

export type CatalogItemRecord = {
  id: string;
  itemType: ItemType;
  targetKey: string;
  displayName: string;
  description: string;
  rarity: ItemRarity;
  shopPrice: number | null;
  isAvailableInShop: boolean;
  isTradeable: boolean;
  sortOrder: number;
  createdAt: string;
};

export type InventoryItemRecord = {
  id: string;
  ownerEmail: string;
  itemId: string;
  itemType: ItemType;
  targetKey: string;
  displayName: string;
  description: string;
  rarity: ItemRarity;
  shopPrice: number | null;
  status: InventoryStatus;
  isTradeable: boolean;
  acquiredVia: AcquiredVia;
  acquiredAt: string;
};

export type EconomyTransactionRecord = {
  id: string;
  email: string;
  amount: number;
  balanceAfter: number;
  txType: EconomyTxType;
  referenceId?: string;
  description: string;
  createdAt: string;
};

export type EconomySettingsRecord = {
  dailyBaseReward: number;
  dailyStreakBonus: number;
  discordUrl: string;
  discordReward: number;
  telegramUrl: string;
  telegramReward: number;
  youtubeUrl: string;
  youtubeReward: number;
  marketFeePercent: number;
  marketMinPrice: number;
  marketMaxListingsPerPlayer: number;
  updatedAt: string;
};

export type DailyRewardStatus = {
  canClaim: boolean;
  nextClaimAt: string | null;
  streak: number;
  nextRewardAmount: number;
  baseReward: number;
  streakBonus: number;
};

export type SocialQuestStatus = {
  platform: SocialPlatform;
  url: string;
  reward: number;
  claimed: boolean;
};

export type MarketSettingsSummary = {
  feePercent: number;
  minPrice: number;
  maxListingsPerPlayer: number;
};

export type PlayerEconomyOverview = {
  balance: number;
  totalEarned: number;
  totalSpent: number;
  equippedNicknamePreset: string;
  ownedSkinIds: AdminSkinId[];
  ownedNicknamePresets: string[];
  inventory: InventoryItemRecord[];
  catalog: Array<CatalogItemRecord & { ownedCount: number }>;
  daily: DailyRewardStatus;
  socialQuests: {
    discord: SocialQuestStatus;
    telegram: SocialQuestStatus;
    youtube: SocialQuestStatus;
  };
  recentTransactions: EconomyTransactionRecord[];
  marketSettings: MarketSettingsSummary;
};

const COOKIE_TOKEN_NAMES = [
  "kaplao.account.token",
  "kaplao_account_token",
  "kaplao_session",
  "kaplao_token",
];

function parseCookies(headerValue: string | null): Map<string, string> {
  const map = new Map<string, string>();
  if (!headerValue) return map;
  for (const part of headerValue.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      map.set(key, decodeURIComponent(rawVal));
    } catch {
      map.set(key, rawVal);
    }
  }
  return map;
}

/**
 * Resolves authenticated player session from `Authorization: Bearer <token>`,
 * `X-Kaplao-Auth-Token: <token>` (fallback header), or a session cookie.
 */
export async function resolveRequestSession(request: Request): Promise<AuthSession | null> {
  const bearerSession = await authSessionFromRequest(request);
  if (bearerSession) return bearerSession;

  const fallbackToken = request.headers.get("x-kaplao-auth-token")?.trim();
  if (fallbackToken) {
    const headerSession = await sessionFromAuthToken(fallbackToken);
    if (headerSession) return headerSession;
  }

  const cookies = parseCookies(request.headers.get("cookie"));
  for (const name of COOKIE_TOKEN_NAMES) {
    const token = cookies.get(name)?.trim();
    if (!token) continue;
    const session = await sessionFromAuthToken(token);
    if (session) return session;
  }

  return null;
}

// ============================================================================
// File fallback store (used when SUPABASE_URL / SERVICE_ROLE_KEY are absent)
// ============================================================================

type FileFs = typeof import("fs/promises");
type FilePath = typeof import("path");

type EconomyRewardClaimRow = {
  email: string;
  claimKey: string;
  lastClaimedAt: string;
  streakCount: number;
  claimCount: number;
};

export type EconomyInventoryRawRow = {
  id: string;
  ownerEmail: string;
  itemId: string;
  status: InventoryStatus;
  isTradeable: boolean;
  acquiredVia: AcquiredVia;
  acquiredAt: string;
};

export type FileMarketListingRow = {
  id: string;
  inventoryItemId: string | null;
  itemId: string;
  sellerEmail: string;
  sellerNickname: string;
  price: number;
  feePercent: number;
  feeAmount: number;
  sellerPayout: number;
  status: "active" | "sold" | "cancelled";
  buyerEmail?: string;
  buyerNickname?: string;
  createdAt: string;
  soldAt?: string;
  cancelledAt?: string;
};

export type FileTradeHistoryRow = {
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
};

export type EconomyFileShape = {
  wallets: WalletRecord[];
  catalog: CatalogItemRecord[];
  inventory: EconomyInventoryRawRow[];
  transactions: EconomyTransactionRecord[];
  claims: EconomyRewardClaimRow[];
  settings: EconomySettingsRecord;
  marketListings: FileMarketListingRow[];
  tradeHistory: FileTradeHistoryRow[];
};

let memoryEconomy: EconomyFileShape | null = null;

function defaultCatalogSeed(): CatalogItemRecord[] {
  const now = new Date().toISOString();
  return [
    {
      id: "skin:admin_dude_monster",
      itemType: "skin",
      targetKey: "admin_dude_monster",
      displayName: ADMIN_SKIN_LABELS.admin_dude_monster,
      description: "Exclusive blue runner monster skin.",
      rarity: "epic",
      shopPrice: 500,
      isAvailableInShop: false,
      isTradeable: true,
      sortOrder: 10,
      createdAt: now,
    },
    {
      id: "skin:admin_owlet_monster",
      itemType: "skin",
      targetKey: "admin_owlet_monster",
      displayName: ADMIN_SKIN_LABELS.admin_owlet_monster,
      description: "Exclusive owlet runner monster skin.",
      rarity: "epic",
      shopPrice: 500,
      isAvailableInShop: false,
      isTradeable: true,
      sortOrder: 20,
      createdAt: now,
    },
    {
      id: "skin:admin_pink_monster",
      itemType: "skin",
      targetKey: "admin_pink_monster",
      displayName: ADMIN_SKIN_LABELS.admin_pink_monster,
      description: "Exclusive pink runner monster skin.",
      rarity: "epic",
      shopPrice: 500,
      isAvailableInShop: false,
      isTradeable: true,
      sortOrder: 30,
      createdAt: now,
    },
  ];
}

function defaultSettings(): EconomySettingsRecord {
  return {
    dailyBaseReward: 50,
    dailyStreakBonus: 15,
    discordUrl: "",
    discordReward: 150,
    telegramUrl: "",
    telegramReward: 150,
    youtubeUrl: "",
    youtubeReward: 150,
    marketFeePercent: 5,
    marketMinPrice: 10,
    marketMaxListingsPerPlayer: 20,
    updatedAt: new Date().toISOString(),
  };
}

function emptyEconomyFile(): EconomyFileShape {
  return {
    wallets: [],
    catalog: defaultCatalogSeed(),
    inventory: [],
    transactions: [],
    claims: [],
    settings: defaultSettings(),
    marketListings: [],
    tradeHistory: [],
  };
}

async function loadFs(): Promise<{ fs: FileFs; path: FilePath } | null> {
  try {
    const [fs, path] = await Promise.all([import("fs/promises"), import("path")]);
    return { fs, path };
  } catch {
    return null;
  }
}

function economyFilePath(pathMod: FilePath) {
  const dir = process.env.DATA_DIR || pathMod.join(process.cwd(), "data");
  return { dir, file: pathMod.join(dir, "economy.json") };
}

export async function readFileEconomy(): Promise<EconomyFileShape> {
  const mods = await loadFs();
  if (!mods) {
    if (!memoryEconomy) memoryEconomy = emptyEconomyFile();
    return memoryEconomy;
  }

  const { fs, path } = mods;
  const { dir, file } = economyFilePath(path);
  await fs.mkdir(dir, { recursive: true });
  try {
    const raw = await fs.readFile(file, "utf8");
    const parsed = JSON.parse(raw) as Partial<EconomyFileShape>;
    const defaults = defaultSettings();
    return {
      wallets: parsed.wallets ?? [],
      catalog: parsed.catalog && parsed.catalog.length > 0 ? parsed.catalog : defaultCatalogSeed(),
      inventory: parsed.inventory ?? [],
      transactions: parsed.transactions ?? [],
      claims: parsed.claims ?? [],
      settings: {
        ...defaults,
        ...(parsed.settings ?? {}),
      },
      marketListings: parsed.marketListings ?? [],
      tradeHistory: parsed.tradeHistory ?? [],
    };
  } catch {
    const empty = emptyEconomyFile();
    await fs.writeFile(file, JSON.stringify(empty, null, 2), "utf8");
    return empty;
  }
}

export async function writeFileEconomy(data: EconomyFileShape): Promise<void> {
  const mods = await loadFs();
  if (!mods) {
    memoryEconomy = data;
    return;
  }
  const { fs, path } = mods;
  const { dir, file } = economyFilePath(path);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(file, JSON.stringify(data, null, 2), "utf8");
}

// ============================================================================
// Supabase helpers & row mappers
// ============================================================================

export function isMissingRelationError(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  const msg = (error.message || "").toLowerCase();
  return msg.includes("does not exist") || msg.includes("could not find the table");
}

function parseOptionalNonNegativeInt(raw: unknown, fallback: number, fieldName: string): number {
  if (raw === undefined) return fallback;
  if (raw === null || raw === "" || typeof raw === "boolean") {
    throw new Error(`${fieldName} must be a valid finite number.`);
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    throw new Error(`${fieldName} must be a valid finite number.`);
  }
  return Math.max(0, Math.floor(num));
}

function parseFiniteInt(raw: unknown, fieldName: string): number {
  if (raw === null || raw === undefined || raw === "" || typeof raw === "boolean") {
    throw new Error(`${fieldName} must be a valid finite number.`);
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    throw new Error(`${fieldName} must be a valid finite number.`);
  }
  return Math.trunc(num);
}

function parseNullableShopPrice(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === ("" as unknown)) {
    return null;
  }
  if (typeof raw === "boolean") {
    throw new Error("shopPrice must be a valid non-negative number or null.");
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    throw new Error("shopPrice must be a valid finite number.");
  }
  if (num < 0) {
    throw new Error("shopPrice cannot be negative.");
  }
  return Math.trunc(num);
}

function assertShopAvailability(isAvailableInShop: boolean, shopPrice: number | null): void {
  if (isAvailableInShop && (shopPrice === null || !Number.isFinite(shopPrice) || shopPrice < 0)) {
    throw new Error("Cannot enable 'Available in shop' without a valid non-negative shopPrice.");
  }
}

export function throwIfSbError(
  error: { message?: string; code?: string; hint?: string } | null,
  action: string
) {
  if (!error) return;
  const parts = [action, error.code, error.message, error.hint].filter(Boolean);
  throw new Error(parts.join(" | "));
}

export function normalizeEmail(email: string): string {
  return (email || "").trim().toLowerCase();
}

export function normalizeItemRarity(raw: unknown): ItemRarity {
  const val = String(raw || "common")
    .trim()
    .toLowerCase();
  return (ITEM_RARITIES as readonly string[]).includes(val)
    ? (val as ItemRarity)
    : "common";
}

export function normalizeItemType(raw: unknown): ItemType | null {
  const val = String(raw || "")
    .trim()
    .toLowerCase();
  if (val === "skin" || val === "nickname_preset") return val;
  return null;
}

export function normalizeSocialPlatform(raw: unknown): SocialPlatform | null {
  const val = String(raw || "")
    .trim()
    .toLowerCase();
  if (val === "discord" || val === "telegram" || val === "youtube") return val;
  return null;
}

type SbWalletRow = {
  email: string;
  balance: number | string;
  total_earned: number | string;
  total_spent: number | string;
  updated_at: string;
};

type SbCatalogRow = {
  id: string;
  item_type: string;
  target_key: string;
  display_name: string;
  description: string;
  rarity: string;
  shop_price: number | string | null;
  is_available_in_shop: boolean;
  is_tradeable: boolean;
  sort_order: number;
  created_at: string;
};

type SbInventoryRow = {
  id: string;
  owner_email: string;
  item_id: string;
  status: string;
  is_tradeable: boolean;
  acquired_via: string;
  acquired_at: string;
};

type SbTxRow = {
  id: string;
  email: string;
  amount: number | string;
  balance_after: number | string;
  tx_type: string;
  reference_id: string | null;
  description: string;
  created_at: string;
};

type SbClaimRow = {
  email: string;
  claim_key: string;
  last_claimed_at: string;
  streak_count: number;
  claim_count: number;
};

type SbSettingsRow = {
  id: string;
  daily_base_reward: number;
  daily_streak_bonus: number;
  discord_url: string;
  discord_reward: number;
  telegram_url: string;
  telegram_reward: number;
  youtube_url: string;
  youtube_reward: number;
  market_fee_percent?: number;
  market_min_price?: number;
  market_max_listings_per_player?: number;
  updated_at: string;
};

function rowToWallet(row: SbWalletRow): WalletRecord {
  return {
    email: normalizeEmail(row.email),
    balance: Number(row.balance || 0),
    totalEarned: Number(row.total_earned || 0),
    totalSpent: Number(row.total_spent || 0),
    updatedAt: row.updated_at,
  };
}

function rowToCatalogItem(row: SbCatalogRow): CatalogItemRecord {
  return {
    id: row.id,
    itemType: row.item_type === "nickname_preset" ? "nickname_preset" : "skin",
    targetKey: row.target_key,
    displayName: row.display_name,
    description: row.description || "",
    rarity: normalizeItemRarity(row.rarity),
    shopPrice: row.shop_price === null || row.shop_price === undefined ? null : Number(row.shop_price),
    isAvailableInShop: Boolean(row.is_available_in_shop),
    isTradeable: Boolean(row.is_tradeable),
    sortOrder: Number(row.sort_order || 0),
    createdAt: row.created_at,
  };
}

function rowToTx(row: SbTxRow): EconomyTransactionRecord {
  return {
    id: row.id,
    email: normalizeEmail(row.email),
    amount: Number(row.amount || 0),
    balanceAfter: Number(row.balance_after || 0),
    txType: row.tx_type as EconomyTxType,
    referenceId: row.reference_id ?? undefined,
    description: row.description || "",
    createdAt: row.created_at,
  };
}

function rowToSettings(row: SbSettingsRow): EconomySettingsRecord {
  return {
    dailyBaseReward: Number(row.daily_base_reward ?? 50),
    dailyStreakBonus: Number(row.daily_streak_bonus ?? 15),
    discordUrl: row.discord_url || "",
    discordReward: Number(row.discord_reward ?? 150),
    telegramUrl: row.telegram_url || "",
    telegramReward: Number(row.telegram_reward ?? 150),
    youtubeUrl: row.youtube_url || "",
    youtubeReward: Number(row.youtube_reward ?? 150),
    marketFeePercent: Math.min(50, Math.max(0, Number(row.market_fee_percent ?? 5))),
    marketMinPrice: Math.max(1, Number(row.market_min_price ?? 10)),
    marketMaxListingsPerPlayer: Math.max(1, Number(row.market_max_listings_per_player ?? 20)),
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}

export function firstRpcRow<T>(data: unknown): T | null {
  if (Array.isArray(data)) return (data[0] as T) ?? null;
  if (data && typeof data === "object") return data as T;
  return null;
}

// ============================================================================
// Core read queries
// ============================================================================

export async function getWallet(email: string): Promise<WalletRecord> {
  const key = normalizeEmail(email);
  if (!key) {
    return { email: "", balance: 0, totalEarned: 0, totalSpent: 0, updatedAt: new Date().toISOString() };
  }

  const sb = getSupabase();
  if (sb) {
    const res = await sb.from("kaplao_wallets").select("*").eq("email", key).maybeSingle();
    if (isMissingRelationError(res.error)) {
      return { email: key, balance: 0, totalEarned: 0, totalSpent: 0, updatedAt: new Date().toISOString() };
    }
    throwIfSbError(res.error, "getWallet");
    if (!res.data) {
      return { email: key, balance: 0, totalEarned: 0, totalSpent: 0, updatedAt: new Date().toISOString() };
    }
    return rowToWallet(res.data as SbWalletRow);
  }

  const file = await readFileEconomy();
  const found = file.wallets.find((w) => w.email === key);
  return (
    found ?? {
      email: key,
      balance: 0,
      totalEarned: 0,
      totalSpent: 0,
      updatedAt: new Date().toISOString(),
    }
  );
}

export async function listAllWallets(): Promise<WalletRecord[]> {
  const sb = getSupabase();
  if (sb) {
    const res = await sb.from("kaplao_wallets").select("*");
    if (isMissingRelationError(res.error)) return [];
    throwIfSbError(res.error, "listAllWallets");
    return (res.data ?? []).map((r) => rowToWallet(r as SbWalletRow));
  }
  const file = await readFileEconomy();
  return [...file.wallets];
}

export async function listCatalogItems(options?: { shopOnly?: boolean }): Promise<CatalogItemRecord[]> {
  const shopOnly = Boolean(options?.shopOnly);
  const sb = getSupabase();
  if (sb) {
    let query = sb
      .from("kaplao_item_catalog")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });
    if (shopOnly) {
      query = query
        .eq("is_available_in_shop", true)
        .not("shop_price", "is", null)
        .gte("shop_price", 0);
    }
    const res = await query;
    if (isMissingRelationError(res.error)) return [];
    throwIfSbError(res.error, "listCatalogItems");
    return (res.data ?? []).map((r) => rowToCatalogItem(r as SbCatalogRow));
  }

  const file = await readFileEconomy();
  const list = shopOnly
    ? file.catalog.filter(
        (c) => c.isAvailableInShop && c.shopPrice !== null && Number.isFinite(c.shopPrice) && c.shopPrice >= 0
      )
    : [...file.catalog];
  return list.sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
}

export async function getEconomySettings(): Promise<EconomySettingsRecord> {
  const sb = getSupabase();
  if (sb) {
    const res = await sb
      .from("kaplao_economy_settings")
      .select("*")
      .eq("id", "default")
      .maybeSingle();
    if (isMissingRelationError(res.error) || !res.data) return defaultSettings();
    throwIfSbError(res.error, "getEconomySettings");
    return rowToSettings(res.data as SbSettingsRow);
  }
  const file = await readFileEconomy();
  return file.settings ?? defaultSettings();
}

export async function updateEconomySettings(
  patch: Partial<Omit<EconomySettingsRecord, "updatedAt">>
): Promise<EconomySettingsRecord> {
  const current = await getEconomySettings();
  const feePercentRaw = parseOptionalNonNegativeInt(
    patch.marketFeePercent,
    current.marketFeePercent,
    "marketFeePercent"
  );
  const minPriceRaw = parseOptionalNonNegativeInt(
    patch.marketMinPrice,
    current.marketMinPrice,
    "marketMinPrice"
  );
  const maxListingsRaw = parseOptionalNonNegativeInt(
    patch.marketMaxListingsPerPlayer,
    current.marketMaxListingsPerPlayer,
    "marketMaxListingsPerPlayer"
  );

  const next: EconomySettingsRecord = {
    dailyBaseReward: parseOptionalNonNegativeInt(patch.dailyBaseReward, current.dailyBaseReward, "dailyBaseReward"),
    dailyStreakBonus: parseOptionalNonNegativeInt(patch.dailyStreakBonus, current.dailyStreakBonus, "dailyStreakBonus"),
    discordUrl: String(patch.discordUrl ?? current.discordUrl).trim(),
    discordReward: parseOptionalNonNegativeInt(patch.discordReward, current.discordReward, "discordReward"),
    telegramUrl: String(patch.telegramUrl ?? current.telegramUrl).trim(),
    telegramReward: parseOptionalNonNegativeInt(patch.telegramReward, current.telegramReward, "telegramReward"),
    youtubeUrl: String(patch.youtubeUrl ?? current.youtubeUrl).trim(),
    youtubeReward: parseOptionalNonNegativeInt(patch.youtubeReward, current.youtubeReward, "youtubeReward"),
    marketFeePercent: Math.min(50, Math.max(0, feePercentRaw)),
    marketMinPrice: Math.max(1, minPriceRaw),
    marketMaxListingsPerPlayer: Math.max(1, maxListingsRaw),
    updatedAt: new Date().toISOString(),
  };

  const sb = getSupabase();
  if (sb) {
    const row = {
      id: "default",
      daily_base_reward: next.dailyBaseReward,
      daily_streak_bonus: next.dailyStreakBonus,
      discord_url: next.discordUrl,
      discord_reward: next.discordReward,
      telegram_url: next.telegramUrl,
      telegram_reward: next.telegramReward,
      youtube_url: next.youtubeUrl,
      youtube_reward: next.youtubeReward,
      market_fee_percent: next.marketFeePercent,
      market_min_price: next.marketMinPrice,
      market_max_listings_per_player: next.marketMaxListingsPerPlayer,
      updated_at: next.updatedAt,
    };
    const res = await sb
      .from("kaplao_economy_settings")
      .upsert(row, { onConflict: "id" })
      .select("*")
      .single();
    throwIfSbError(res.error, "updateEconomySettings");
    return rowToSettings(res.data as SbSettingsRow);
  }

  const file = await readFileEconomy();
  file.settings = next;
  await writeFileEconomy(file);
  return next;
}

export async function getPlayerInventory(email: string): Promise<InventoryItemRecord[]> {
  const key = normalizeEmail(email);
  if (!key) return [];

  const sb = getSupabase();
  if (sb) {
    const [invRes, catalog] = await Promise.all([
      sb
        .from("kaplao_inventory_items")
        .select("*")
        .eq("owner_email", key)
        .order("acquired_at", { ascending: false }),
      listCatalogItems(),
    ]);
    if (isMissingRelationError(invRes.error)) return [];
    throwIfSbError(invRes.error, "getPlayerInventory");

    const catalogMap = new Map(catalog.map((c) => [c.id, c]));
    const items: InventoryItemRecord[] = [];
    for (const raw of invRes.data ?? []) {
      const row = raw as SbInventoryRow;
      const cat = catalogMap.get(row.item_id);
      if (!cat) continue;
      items.push({
        id: row.id,
        ownerEmail: normalizeEmail(row.owner_email),
        itemId: row.item_id,
        itemType: cat.itemType,
        targetKey: cat.targetKey,
        displayName: cat.displayName,
        description: cat.description,
        rarity: cat.rarity,
        shopPrice: cat.shopPrice,
        status: (row.status as InventoryStatus) || "owned",
        isTradeable: Boolean(row.is_tradeable),
        acquiredVia: (row.acquired_via as AcquiredVia) || "shop",
        acquiredAt: row.acquired_at,
      });
    }
    return items;
  }

  const file = await readFileEconomy();
  const catalogMap = new Map(file.catalog.map((c) => [c.id, c]));
  return file.inventory
    .filter((i) => i.ownerEmail === key)
    .sort((a, b) => b.acquiredAt.localeCompare(a.acquiredAt))
    .map((row) => {
      const cat = catalogMap.get(row.itemId);
      if (!cat) return null;
      return {
        id: row.id,
        ownerEmail: row.ownerEmail,
        itemId: row.itemId,
        itemType: cat.itemType,
        targetKey: cat.targetKey,
        displayName: cat.displayName,
        description: cat.description,
        rarity: cat.rarity,
        shopPrice: cat.shopPrice,
        status: row.status,
        isTradeable: row.isTradeable,
        acquiredVia: row.acquiredVia,
        acquiredAt: row.acquiredAt,
      } satisfies InventoryItemRecord;
    })
    .filter((x): x is InventoryItemRecord => !!x);
}

export async function getOwnedSkinIdsFromInventory(email: string): Promise<AdminSkinId[]> {
  const inventory = await getPlayerInventory(email);
  const rawIds = inventory
    .filter((item) => item.status === "owned" && item.itemType === "skin")
    .map((item) => item.targetKey);
  return normalizeAdminSkinIds(rawIds);
}

export async function getMergedOwnedSkinIds(email: string): Promise<AdminSkinId[]> {
  return getOwnedSkinIdsFromInventory(email);
}

export async function getOwnedPresetNamesFromInventory(email: string): Promise<string[]> {
  const inventory = await getPlayerInventory(email);
  const set = new Set<string>();
  for (const item of inventory) {
    if (item.status === "owned" && item.itemType === "nickname_preset") {
      const norm = normalizeNicknamePresetName(item.targetKey);
      if (norm && norm !== "none") set.add(norm);
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export async function getRecentEconomyTransactions(options?: {
  email?: string;
  txType?: string;
  limit?: number;
}): Promise<EconomyTransactionRecord[]> {
  const emailFilter = normalizeEmail(options?.email || "");
  const txTypeFilter = (options?.txType || "").trim().toLowerCase();
  const limit = Math.min(200, Math.max(1, options?.limit ?? 30));

  const sb = getSupabase();
  if (sb) {
    let query = sb
      .from("kaplao_economy_transactions")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (emailFilter) query = query.eq("email", emailFilter);
    if (txTypeFilter && txTypeFilter !== "all") query = query.eq("tx_type", txTypeFilter);

    const res = await query;
    if (isMissingRelationError(res.error)) return [];
    throwIfSbError(res.error, "getRecentEconomyTransactions");
    return (res.data ?? []).map((r) => rowToTx(r as SbTxRow));
  }

  const file = await readFileEconomy();
  return file.transactions
    .filter((t) => (!emailFilter || t.email === emailFilter) && (!txTypeFilter || txTypeFilter === "all" || t.txType === txTypeFilter))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

async function getRewardClaims(email: string): Promise<EconomyRewardClaimRow[]> {
  const key = normalizeEmail(email);
  if (!key) return [];
  const sb = getSupabase();
  if (sb) {
    const res = await sb.from("kaplao_reward_claims").select("*").eq("email", key);
    if (isMissingRelationError(res.error)) return [];
    throwIfSbError(res.error, "getRewardClaims");
    return (res.data ?? []).map((r) => {
      const row = r as SbClaimRow;
      return {
        email: normalizeEmail(row.email),
        claimKey: row.claim_key,
        lastClaimedAt: row.last_claimed_at,
        streakCount: Number(row.streak_count || 1),
        claimCount: Number(row.claim_count || 1),
      };
    });
  }

  const file = await readFileEconomy();
  return file.claims.filter((c) => c.email === key);
}

function computeDailyStatus(
  claim: EconomyRewardClaimRow | undefined,
  settings: EconomySettingsRecord
): DailyRewardStatus {
  const baseReward = settings.dailyBaseReward;
  const streakBonus = settings.dailyStreakBonus;

  if (!claim) {
    return {
      canClaim: true,
      nextClaimAt: null,
      streak: 0,
      nextRewardAmount: baseReward,
      baseReward,
      streakBonus,
    };
  }

  const lastMs = Date.parse(claim.lastClaimedAt);
  const nowMs = Date.now();
  const elapsedMs = Number.isFinite(lastMs) ? nowMs - lastMs : Number.MAX_SAFE_INTEGER;
  const dayMs = 24 * 60 * 60 * 1000;
  const twoDaysMs = 48 * 60 * 60 * 1000;

  if (elapsedMs < dayMs) {
    const nextStreak = Math.min(claim.streakCount + 1, 7);
    return {
      canClaim: false,
      nextClaimAt: new Date(lastMs + dayMs).toISOString(),
      streak: claim.streakCount,
      nextRewardAmount: baseReward + (nextStreak - 1) * streakBonus,
      baseReward,
      streakBonus,
    };
  }

  if (elapsedMs < twoDaysMs) {
    const nextStreak = Math.min(claim.streakCount + 1, 7);
    return {
      canClaim: true,
      nextClaimAt: null,
      streak: claim.streakCount,
      nextRewardAmount: baseReward + (nextStreak - 1) * streakBonus,
      baseReward,
      streakBonus,
    };
  }

  return {
    canClaim: true,
    nextClaimAt: null,
    streak: 0,
    nextRewardAmount: baseReward,
    baseReward,
    streakBonus,
  };
}

export async function getPlayerEconomyOverview(email: string): Promise<PlayerEconomyOverview> {
  const key = normalizeEmail(email);
  const [wallet, inventory, role, allShopCatalog, claims, settings, recentTransactions] =
    await Promise.all([
      getWallet(key),
      getPlayerInventory(key),
      resolvePlayerRole(key),
      listCatalogItems({ shopOnly: true }),
      getRewardClaims(key),
      getEconomySettings(),
      getRecentEconomyTransactions({ email: key, limit: 30 }),
    ]);

  const ownedSkinIds = normalizeAdminSkinIds(
    inventory
      .filter((item) => item.status === "owned" && item.itemType === "skin")
      .map((item) => item.targetKey)
  );

  const ownedPresetSet = new Set<string>();
  const ownedCountByItemId = new Map<string, number>();
  for (const item of inventory) {
    if (item.status === "owned") {
      ownedCountByItemId.set(item.itemId, (ownedCountByItemId.get(item.itemId) ?? 0) + 1);
      if (item.itemType === "nickname_preset") {
        const norm = normalizeNicknamePresetName(item.targetKey);
        if (norm && norm !== "none") ownedPresetSet.add(norm);
      }
    }
  }

  const normalizedEquippedPreset = normalizeNicknamePresetName(role.nicknamePreset);
  const equippedNicknamePreset =
    normalizedEquippedPreset !== "none" && ownedPresetSet.has(normalizedEquippedPreset)
      ? normalizedEquippedPreset
      : "none";

  const claimByKey = new Map(claims.map((c) => [c.claimKey, c]));
  const daily = computeDailyStatus(claimByKey.get("daily"), settings);

  return {
    balance: wallet.balance,
    totalEarned: wallet.totalEarned,
    totalSpent: wallet.totalSpent,
    equippedNicknamePreset,
    ownedSkinIds,
    ownedNicknamePresets: Array.from(ownedPresetSet).sort((a, b) => a.localeCompare(b)),
    inventory,
    catalog: allShopCatalog.map((c) => ({
      ...c,
      ownedCount: ownedCountByItemId.get(c.id) ?? 0,
    })),
    daily,
    socialQuests: {
      discord: {
        platform: "discord",
        url: settings.discordUrl,
        reward: settings.discordReward,
        claimed: claimByKey.has("social_discord"),
      },
      telegram: {
        platform: "telegram",
        url: settings.telegramUrl,
        reward: settings.telegramReward,
        claimed: claimByKey.has("social_telegram"),
      },
      youtube: {
        platform: "youtube",
        url: settings.youtubeUrl,
        reward: settings.youtubeReward,
        claimed: claimByKey.has("social_youtube"),
      },
    },
    recentTransactions,
    marketSettings: {
      feePercent: settings.marketFeePercent,
      minPrice: settings.marketMinPrice,
      maxListingsPerPlayer: settings.marketMaxListingsPerPlayer,
    },
  };
}

// ============================================================================
// Atomic mutations (Supabase RPCs with local file fallback)
// ============================================================================

export async function adjustBalance(
  email: string,
  amount: number,
  txType: EconomyTxType,
  referenceId?: string,
  description = ""
): Promise<{ ok: boolean; newBalance: number; error?: string }> {
  const key = normalizeEmail(email);
  const rounded = Math.trunc(Number(amount));
  if (!key) return { ok: false, newBalance: 0, error: "Email is required." };
  if (!Number.isFinite(rounded) || rounded === 0) {
    return { ok: false, newBalance: 0, error: "Amount must be a non-zero integer." };
  }

  const sb = getSupabase();
  if (sb) {
    const res = await sb.rpc("kaplao_adjust_balance", {
      p_email: key,
      p_amount: rounded,
      p_tx_type: txType,
      p_ref: referenceId ?? null,
      p_desc: description,
    });
    throwIfSbError(res.error, "kaplao_adjust_balance");
    const row = firstRpcRow<{ ok: boolean; new_balance: number | string; error_msg: string | null }>(res.data);
    if (!row) throw new Error("kaplao_adjust_balance returned empty response.");
    return {
      ok: Boolean(row.ok),
      newBalance: Number(row.new_balance || 0),
      error: row.error_msg ?? undefined,
    };
  }

  const file = await readFileEconomy();
  const now = new Date().toISOString();
  let wallet = file.wallets.find((w) => w.email === key);
  if (!wallet) {
    wallet = { email: key, balance: 0, totalEarned: 0, totalSpent: 0, updatedAt: now };
    file.wallets.push(wallet);
  }
  if (wallet.balance + rounded < 0) {
    return { ok: false, newBalance: wallet.balance, error: "Insufficient KapCoins balance." };
  }
  wallet.balance += rounded;
  if (rounded > 0) wallet.totalEarned += rounded;
  else wallet.totalSpent += Math.abs(rounded);
  wallet.updatedAt = now;

  file.transactions.push({
    id: crypto.randomUUID(),
    email: key,
    amount: rounded,
    balanceAfter: wallet.balance,
    txType,
    referenceId,
    description,
    createdAt: now,
  });
  await writeFileEconomy(file);
  return { ok: true, newBalance: wallet.balance };
}

export async function buyCatalogItem(
  email: string,
  itemId: string
): Promise<{ ok: boolean; newBalance: number; inventoryId?: string; error?: string }> {
  const key = normalizeEmail(email);
  const cleanId = (itemId || "").trim();
  if (!key) return { ok: false, newBalance: 0, error: "Unauthorized." };
  if (!cleanId) return { ok: false, newBalance: 0, error: "itemId is required." };

  const sb = getSupabase();
  if (sb) {
    const res = await sb.rpc("kaplao_buy_catalog_item", {
      p_email: key,
      p_item_id: cleanId,
    });
    throwIfSbError(res.error, "kaplao_buy_catalog_item");
    const row = firstRpcRow<{
      ok: boolean;
      new_balance: number | string;
      inventory_id: string | null;
      error_msg: string | null;
    }>(res.data);
    if (!row) throw new Error("kaplao_buy_catalog_item returned empty response.");
    return {
      ok: Boolean(row.ok),
      newBalance: Number(row.new_balance || 0),
      inventoryId: row.inventory_id ?? undefined,
      error: row.error_msg ?? undefined,
    };
  }

  const file = await readFileEconomy();
  const now = new Date().toISOString();
  let wallet = file.wallets.find((w) => w.email === key);
  if (!wallet) {
    wallet = { email: key, balance: 0, totalEarned: 0, totalSpent: 0, updatedAt: now };
    file.wallets.push(wallet);
  }
  const item = file.catalog.find((c) => c.id === cleanId);
  if (!item) return { ok: false, newBalance: wallet.balance, error: "Item not found in catalog." };
  if (!item.isAvailableInShop || item.shopPrice === null || item.shopPrice < 0) {
    return { ok: false, newBalance: wallet.balance, error: "Item is not available for purchase in the shop." };
  }
  if (wallet.balance < item.shopPrice) {
    return { ok: false, newBalance: wallet.balance, error: "Not enough KapCoins." };
  }

  wallet.balance -= item.shopPrice;
  wallet.totalSpent += item.shopPrice;
  wallet.updatedAt = now;

  const invId = crypto.randomUUID();
  file.inventory.push({
    id: invId,
    ownerEmail: key,
    itemId: item.id,
    status: "owned",
    isTradeable: item.isTradeable,
    acquiredVia: "shop",
    acquiredAt: now,
  });
  file.transactions.push({
    id: crypto.randomUUID(),
    email: key,
    amount: -item.shopPrice,
    balanceAfter: wallet.balance,
    txType: "shop_buy",
    referenceId: invId,
    description: `Purchased ${item.displayName}`,
    createdAt: now,
  });
  await writeFileEconomy(file);
  return { ok: true, newBalance: wallet.balance, inventoryId: invId };
}

export async function claimDailyReward(email: string): Promise<{
  ok: boolean;
  rewardAmount: number;
  newBalance: number;
  streak: number;
  nextClaimAt: string | null;
  error?: string;
}> {
  const key = normalizeEmail(email);
  if (!key) {
    return { ok: false, rewardAmount: 0, newBalance: 0, streak: 0, nextClaimAt: null, error: "Unauthorized." };
  }

  const sb = getSupabase();
  if (sb) {
    const res = await sb.rpc("kaplao_claim_daily_reward", { p_email: key });
    throwIfSbError(res.error, "kaplao_claim_daily_reward");
    const row = firstRpcRow<{
      ok: boolean;
      reward_amount: number | string;
      new_balance: number | string;
      streak: number;
      next_claim_at: string | null;
      error_msg: string | null;
    }>(res.data);
    if (!row) throw new Error("kaplao_claim_daily_reward returned empty response.");
    return {
      ok: Boolean(row.ok),
      rewardAmount: Number(row.reward_amount || 0),
      newBalance: Number(row.new_balance || 0),
      streak: Number(row.streak || 0),
      nextClaimAt: row.next_claim_at ?? null,
      error: row.error_msg ?? undefined,
    };
  }

  const file = await readFileEconomy();
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  let wallet = file.wallets.find((w) => w.email === key);
  if (!wallet) {
    wallet = { email: key, balance: 0, totalEarned: 0, totalSpent: 0, updatedAt: now };
    file.wallets.push(wallet);
  }
  const settings = file.settings ?? defaultSettings();
  let claim = file.claims.find((c) => c.email === key && c.claimKey === "daily");
  const dayMs = 24 * 60 * 60 * 1000;
  const twoDaysMs = 48 * 60 * 60 * 1000;

  let streak = 1;
  if (claim) {
    const elapsed = nowMs - Date.parse(claim.lastClaimedAt);
    if (elapsed < dayMs) {
      return {
        ok: false,
        rewardAmount: 0,
        newBalance: wallet.balance,
        streak: claim.streakCount,
        nextClaimAt: new Date(Date.parse(claim.lastClaimedAt) + dayMs).toISOString(),
        error: "Daily reward is on cooldown.",
      };
    }
    streak = elapsed < twoDaysMs ? Math.min(claim.streakCount + 1, 7) : 1;
    claim.lastClaimedAt = now;
    claim.streakCount = streak;
    claim.claimCount += 1;
  } else {
    claim = { email: key, claimKey: "daily", lastClaimedAt: now, streakCount: 1, claimCount: 1 };
    file.claims.push(claim);
  }

  const rewardAmount = Math.max(0, settings.dailyBaseReward + (streak - 1) * settings.dailyStreakBonus);
  wallet.balance += rewardAmount;
  wallet.totalEarned += rewardAmount;
  wallet.updatedAt = now;
  const nextClaimAt = new Date(nowMs + dayMs).toISOString();

  file.transactions.push({
    id: crypto.randomUUID(),
    email: key,
    amount: rewardAmount,
    balanceAfter: wallet.balance,
    txType: "daily",
    referenceId: `daily_streak_${streak}`,
    description: `Daily bonus (Day ${streak}/7)`,
    createdAt: now,
  });
  await writeFileEconomy(file);
  return { ok: true, rewardAmount, newBalance: wallet.balance, streak, nextClaimAt };
}

export async function claimSocialReward(
  email: string,
  platformInput: string
): Promise<{
  ok: boolean;
  platform?: SocialPlatform;
  rewardAmount: number;
  newBalance: number;
  error?: string;
}> {
  const key = normalizeEmail(email);
  const platform = normalizeSocialPlatform(platformInput);
  if (!key) return { ok: false, rewardAmount: 0, newBalance: 0, error: "Unauthorized." };
  if (!platform) return { ok: false, rewardAmount: 0, newBalance: 0, error: "Invalid social platform." };

  const sb = getSupabase();
  if (sb) {
    const res = await sb.rpc("kaplao_claim_social_reward", {
      p_email: key,
      p_platform: platform,
    });
    throwIfSbError(res.error, "kaplao_claim_social_reward");
    const row = firstRpcRow<{
      ok: boolean;
      reward_amount: number | string;
      new_balance: number | string;
      error_msg: string | null;
    }>(res.data);
    if (!row) throw new Error("kaplao_claim_social_reward returned empty response.");
    return {
      ok: Boolean(row.ok),
      platform,
      rewardAmount: Number(row.reward_amount || 0),
      newBalance: Number(row.new_balance || 0),
      error: row.error_msg ?? undefined,
    };
  }

  const file = await readFileEconomy();
  const now = new Date().toISOString();
  let wallet = file.wallets.find((w) => w.email === key);
  if (!wallet) {
    wallet = { email: key, balance: 0, totalEarned: 0, totalSpent: 0, updatedAt: now };
    file.wallets.push(wallet);
  }
  const settings = file.settings ?? defaultSettings();
  const url =
    platform === "discord"
      ? settings.discordUrl
      : platform === "telegram"
        ? settings.telegramUrl
        : settings.youtubeUrl;
  const rewardAmount =
    platform === "discord"
      ? settings.discordReward
      : platform === "telegram"
        ? settings.telegramReward
        : settings.youtubeReward;

  if (!url.trim()) {
    return { ok: false, platform, rewardAmount: 0, newBalance: wallet.balance, error: "Quest not configured." };
  }

  const claimKey = `social_${platform}`;
  if (file.claims.some((c) => c.email === key && c.claimKey === claimKey)) {
    return {
      ok: false,
      platform,
      rewardAmount: 0,
      newBalance: wallet.balance,
      error: "Social reward already claimed.",
    };
  }

  file.claims.push({ email: key, claimKey, lastClaimedAt: now, streakCount: 1, claimCount: 1 });
  wallet.balance += rewardAmount;
  wallet.totalEarned += rewardAmount;
  wallet.updatedAt = now;
  file.transactions.push({
    id: crypto.randomUUID(),
    email: key,
    amount: rewardAmount,
    balanceAfter: wallet.balance,
    txType: "social",
    referenceId: claimKey,
    description: `Social reward: ${platform[0].toUpperCase()}${platform.slice(1)}`,
    createdAt: now,
  });
  await writeFileEconomy(file);
  return { ok: true, platform, rewardAmount, newBalance: wallet.balance };
}

export async function equipNicknamePreset(
  email: string,
  presetNameOrNone: string
): Promise<{ ok: boolean; nicknamePreset: string; error?: string }> {
  const key = normalizeEmail(email);
  if (!key) return { ok: false, nicknamePreset: DEFAULT_NICKNAME_PRESET, error: "Unauthorized." };

  const targetPreset = normalizeNicknamePresetName(presetNameOrNone || DEFAULT_NICKNAME_PRESET);
  const [role, ownedPresets, allPresetNames] = await Promise.all([
    resolvePlayerRole(key),
    getOwnedPresetNamesFromInventory(key),
    listAllNicknamePresetNames(),
  ]);

  if (!isBuiltinNicknamePreset(targetPreset)) {
    if (!allPresetNames.includes(targetPreset)) {
      return {
        ok: false,
        nicknamePreset: role.nicknamePreset,
        error: `Nickname preset "${targetPreset}" no longer exists.`,
      };
    }

    const ownsInInventory = ownedPresets.includes(targetPreset);
    if (!ownsInInventory) {
      return {
        ok: false,
        nicknamePreset: role.nicknamePreset,
        error: "You do not own this nickname preset.",
      };
    }
  }

  const saved = await upsertPlayerRole(key, role.rights, targetPreset, key);
  return { ok: true, nicknamePreset: saved.nicknamePreset };
}

export async function grantServerReward(params: {
  email?: string;
  nickname?: string;
  amount: number;
  txType: "playtime" | "script_reward" | "admin_grant";
  description?: string;
}): Promise<{
  ok: boolean;
  email?: string;
  nickname?: string;
  amount: number;
  newBalance?: number;
  error?: string;
}> {
  const rawAmount = Number(params.amount);
  const amount = Math.trunc(rawAmount);
  if (!Number.isFinite(rawAmount) || amount <= 0) {
    return { ok: false, amount: 0, error: "Amount must be a positive integer." };
  }

  const txType = params.txType;
  const maxCap = txType === "admin_grant" ? 10000 : 500;
  if (amount > maxCap) {
    return {
      ok: false,
      amount,
      error: `Amount ${amount} exceeds cap (${maxCap} KC) for ${txType}.`,
    };
  }

  const emailTrim = normalizeEmail(params.email || "");
  const nickTrim = (params.nickname || "").trim();

  let user = emailTrim ? await findUserByEmail(emailTrim) : undefined;
  if (!user && nickTrim) {
    user = await findUserByNickname(nickTrim);
  }
  if (!user) {
    return { ok: false, amount, error: "Verified player account not found." };
  }

  const desc = (params.description || "").trim() || `Server reward (${txType})`;
  const res = await adjustBalance(user.email, amount, txType, undefined, desc);
  if (!res.ok) {
    return { ok: false, email: user.email, nickname: user.nickname, amount, error: res.error };
  }

  return {
    ok: true,
    email: user.email,
    nickname: user.nickname,
    amount,
    newBalance: res.newBalance,
  };
}

// ============================================================================
// Admin Catalog & Inventory Grant helpers
// ============================================================================

export async function createCatalogItem(input: {
  id?: string;
  itemType: ItemType;
  targetKey: string;
  displayName: string;
  description?: string;
  rarity?: ItemRarity;
  shopPrice?: number | null;
  isAvailableInShop?: boolean;
  isTradeable?: boolean;
  sortOrder?: number;
}): Promise<CatalogItemRecord> {
  const itemType = normalizeItemType(input.itemType);
  if (!itemType) throw new Error("itemType must be 'skin' or 'nickname_preset'.");

  const targetKey =
    itemType === "skin"
      ? (input.targetKey || "").trim().toLowerCase()
      : normalizeNicknamePresetName(input.targetKey || "");

  if (!targetKey || targetKey === "none") {
    throw new Error("Valid targetKey is required.");
  }

  if (itemType === "skin" && !isAdminSkinId(targetKey)) {
    throw new Error(`Unknown skin targetKey '${targetKey}'. Expected one of: ${ADMIN_SKIN_IDS.join(", ")}`);
  }

  if (itemType === "nickname_preset") {
    const presets = await listAllNicknamePresetNames();
    if (!presets.includes(targetKey)) {
      throw new Error(`Nickname preset '${targetKey}' does not exist.`);
    }
  }

  const id =
    (input.id || "").trim() ||
    (itemType === "skin" ? `skin:${targetKey}` : `preset:${targetKey}`);

  const displayName = (input.displayName || "").trim() || targetKey;
  const description = (input.description || "").trim();
  const rarity = normalizeItemRarity(input.rarity);
  const shopPrice = parseNullableShopPrice(input.shopPrice);
  const isAvailableInShop = Boolean(input.isAvailableInShop);
  assertShopAvailability(isAvailableInShop, shopPrice);
  const isTradeable = input.isTradeable !== undefined ? Boolean(input.isTradeable) : true;
  const sortOrder = input.sortOrder !== undefined ? parseFiniteInt(input.sortOrder, "sortOrder") : 100;
  const createdAt = new Date().toISOString();

  const sb = getSupabase();
  if (sb) {
    const existing = await sb.from("kaplao_item_catalog").select("id").eq("id", id).maybeSingle();
    throwIfSbError(existing.error, "createCatalogItem.lookup");
    if (existing.data) {
      throw new Error(`Catalog item '${id}' already exists.`);
    }

    const res = await sb
      .from("kaplao_item_catalog")
      .insert({
        id,
        item_type: itemType,
        target_key: targetKey,
        display_name: displayName,
        description,
        rarity,
        shop_price: shopPrice,
        is_available_in_shop: isAvailableInShop,
        is_tradeable: isTradeable,
        sort_order: sortOrder,
        created_at: createdAt,
      })
      .select("*")
      .single();
    throwIfSbError(res.error, "createCatalogItem.insert");
    return rowToCatalogItem(res.data as SbCatalogRow);
  }

  const file = await readFileEconomy();
  if (file.catalog.some((c) => c.id === id)) {
    throw new Error(`Catalog item '${id}' already exists.`);
  }
  const record: CatalogItemRecord = {
    id,
    itemType,
    targetKey,
    displayName,
    description,
    rarity,
    shopPrice,
    isAvailableInShop,
    isTradeable,
    sortOrder,
    createdAt,
  };
  file.catalog.push(record);
  await writeFileEconomy(file);
  return record;
}

export async function updateCatalogItem(
  id: string,
  patch: Partial<{
    displayName: string;
    description: string;
    rarity: ItemRarity;
    shopPrice: number | null;
    isAvailableInShop: boolean;
    isTradeable: boolean;
    sortOrder: number;
  }>
): Promise<CatalogItemRecord> {
  const cleanId = (id || "").trim();
  if (!cleanId) throw new Error("Item id is required.");

  const sb = getSupabase();
  if (sb) {
    const existing = await sb.from("kaplao_item_catalog").select("*").eq("id", cleanId).maybeSingle();
    throwIfSbError(existing.error, "updateCatalogItem.lookup");
    if (!existing.data) throw new Error(`Catalog item '${cleanId}' not found.`);

    const cur = rowToCatalogItem(existing.data as SbCatalogRow);
    const nextPrice = patch.shopPrice === undefined ? cur.shopPrice : parseNullableShopPrice(patch.shopPrice);
    const nextAvailable =
      patch.isAvailableInShop !== undefined ? Boolean(patch.isAvailableInShop) : cur.isAvailableInShop;
    assertShopAvailability(nextAvailable, nextPrice);
    const nextSortOrder =
      patch.sortOrder !== undefined ? parseFiniteInt(patch.sortOrder, "sortOrder") : cur.sortOrder;

    const res = await sb
      .from("kaplao_item_catalog")
      .update({
        display_name:
          patch.displayName !== undefined ? patch.displayName.trim() || cur.displayName : cur.displayName,
        description: patch.description !== undefined ? patch.description.trim() : cur.description,
        rarity: patch.rarity !== undefined ? normalizeItemRarity(patch.rarity) : cur.rarity,
        shop_price: nextPrice,
        is_available_in_shop: nextAvailable,
        is_tradeable: patch.isTradeable !== undefined ? Boolean(patch.isTradeable) : cur.isTradeable,
        sort_order: nextSortOrder,
      })
      .eq("id", cleanId)
      .select("*")
      .single();
    throwIfSbError(res.error, "updateCatalogItem.update");
    return rowToCatalogItem(res.data as SbCatalogRow);
  }

  const file = await readFileEconomy();
  const idx = file.catalog.findIndex((c) => c.id === cleanId);
  if (idx < 0) throw new Error(`Catalog item '${cleanId}' not found.`);
  const cur = file.catalog[idx];
  const nextPrice = patch.shopPrice === undefined ? cur.shopPrice : parseNullableShopPrice(patch.shopPrice);
  const nextAvailable =
    patch.isAvailableInShop !== undefined ? Boolean(patch.isAvailableInShop) : cur.isAvailableInShop;
  assertShopAvailability(nextAvailable, nextPrice);
  const nextSortOrder =
    patch.sortOrder !== undefined ? parseFiniteInt(patch.sortOrder, "sortOrder") : cur.sortOrder;

  const updated: CatalogItemRecord = {
    ...cur,
    displayName:
      patch.displayName !== undefined ? patch.displayName.trim() || cur.displayName : cur.displayName,
    description: patch.description !== undefined ? patch.description.trim() : cur.description,
    rarity: patch.rarity !== undefined ? normalizeItemRarity(patch.rarity) : cur.rarity,
    shopPrice: nextPrice,
    isAvailableInShop: nextAvailable,
    isTradeable: patch.isTradeable !== undefined ? Boolean(patch.isTradeable) : cur.isTradeable,
    sortOrder: nextSortOrder,
  };
  file.catalog[idx] = updated;
  await writeFileEconomy(file);
  return updated;
}

export async function deleteCatalogItem(id: string): Promise<boolean> {
  const cleanId = (id || "").trim();
  if (!cleanId) return false;

  const ownedError = "Cannot delete item: players already own it. Disable 'Available in shop' instead.";
  const sb = getSupabase();
  if (sb) {
    const invCheck = await sb
      .from("kaplao_inventory_items")
      .select("id")
      .eq("item_id", cleanId)
      .limit(1);
    throwIfSbError(invCheck.error, "deleteCatalogItem.inventoryCheck");
    if ((invCheck.data?.length ?? 0) > 0) {
      throw new Error(ownedError);
    }

    const res = await sb.from("kaplao_item_catalog").delete().eq("id", cleanId).select("id");
    if (res.error?.code === "23503") {
      throw new Error(ownedError);
    }
    throwIfSbError(res.error, "deleteCatalogItem");
    return (res.data?.length ?? 0) > 0;
  }

  const file = await readFileEconomy();
  if (file.inventory.some((i) => i.itemId === cleanId)) {
    throw new Error(ownedError);
  }
  const before = file.catalog.length;
  file.catalog = file.catalog.filter((c) => c.id !== cleanId);
  if (file.catalog.length === before) return false;
  await writeFileEconomy(file);
  return true;
}

export async function grantInventoryItem(
  email: string,
  itemId: string,
  acquiredVia: AcquiredVia = "admin"
): Promise<InventoryItemRecord> {
  const key = normalizeEmail(email);
  const cleanId = (itemId || "").trim();
  if (!key) throw new Error("Email is required.");
  if (!cleanId) throw new Error("itemId is required.");

  const user = await findUserByEmail(key);
  if (!user) throw new Error(`Player '${key}' not found.`);

  const catalog = await listCatalogItems();
  const cat = catalog.find((c) => c.id === cleanId);
  if (!cat) throw new Error(`Catalog item '${cleanId}' not found.`);

  const now = new Date().toISOString();
  const sb = getSupabase();
  if (sb) {
    const res = await sb
      .from("kaplao_inventory_items")
      .insert({
        owner_email: key,
        item_id: cat.id,
        status: "owned",
        is_tradeable: cat.isTradeable,
        acquired_via: acquiredVia,
        acquired_at: now,
      })
      .select("*")
      .single();
    throwIfSbError(res.error, "grantInventoryItem");
    const row = res.data as SbInventoryRow;
    return {
      id: row.id,
      ownerEmail: key,
      itemId: cat.id,
      itemType: cat.itemType,
      targetKey: cat.targetKey,
      displayName: cat.displayName,
      description: cat.description,
      rarity: cat.rarity,
      shopPrice: cat.shopPrice,
      status: "owned",
      isTradeable: Boolean(row.is_tradeable),
      acquiredVia,
      acquiredAt: row.acquired_at,
    };
  }

  const file = await readFileEconomy();
  const invId = crypto.randomUUID();
  file.inventory.push({
    id: invId,
    ownerEmail: key,
    itemId: cat.id,
    status: "owned",
    isTradeable: cat.isTradeable,
    acquiredVia,
    acquiredAt: now,
  });
  await writeFileEconomy(file);
  return {
    id: invId,
    ownerEmail: key,
    itemId: cat.id,
    itemType: cat.itemType,
    targetKey: cat.targetKey,
    displayName: cat.displayName,
    description: cat.description,
    rarity: cat.rarity,
    shopPrice: cat.shopPrice,
    status: "owned",
    isTradeable: cat.isTradeable,
    acquiredVia,
    acquiredAt: now,
  };
}

export async function autoUnequipPresetInFileIfUnowned(
  email: string,
  targetKey: string,
  inventoryRows: Array<{ ownerEmail: string; itemId: string; status: string }>,
  catalogMap: Map<string, CatalogItemRecord>
): Promise<boolean> {
  const key = normalizeEmail(email);
  const normTarget = normalizeNicknamePresetName(targetKey);
  if (!key || !normTarget || normTarget === "none") return false;

  const role = await resolvePlayerRole(key);
  if (normalizeNicknamePresetName(role.nicknamePreset) !== normTarget) return false;

  const hasOwned = inventoryRows.some((inv) => {
    if (normalizeEmail(inv.ownerEmail) !== key || inv.status !== "owned") return false;
    const cat = catalogMap.get(inv.itemId);
    return (
      cat?.itemType === "nickname_preset" &&
      normalizeNicknamePresetName(cat.targetKey) === normTarget
    );
  });

  if (hasOwned) return false;

  await upsertPlayerRole(key, role.rights, "none", key);
  return true;
}

export async function getAdminPlayerInventory(email: string): Promise<InventoryItemRecord[]> {
  return getPlayerInventory(email);
}

const INVENTORY_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function revokeInventoryItem(inventoryItemId: string): Promise<{
  ok: boolean;
  revokedItemId?: string;
  ownerEmail?: string;
  itemId?: string;
  unequippedPreset?: boolean;
  error?: string;
}> {
  const cleanId = (inventoryItemId || "").trim();
  if (!cleanId) {
    return { ok: false, error: "inventoryItemId is required." };
  }

  const sb = getSupabase();
  if (sb) {
    if (!INVENTORY_UUID_RE.test(cleanId)) {
      return { ok: false, error: "Invalid inventoryItemId UUID." };
    }

    const invRes = await sb
      .from("kaplao_inventory_items")
      .select("*")
      .eq("id", cleanId)
      .maybeSingle();
    throwIfSbError(invRes.error, "revokeInventoryItem.lookup");
    if (!invRes.data) {
      return { ok: false, error: "Inventory item not found." };
    }

    const inv = invRes.data as SbInventoryRow;
    if (inv.status === "listed") {
      return {
        ok: false,
        error: "Item is currently listed on the marketplace. Cancel the listing first before revoking.",
      };
    }
    if (inv.status !== "owned") {
      return {
        ok: false,
        error: `Item cannot be revoked (status: ${inv.status}).`,
      };
    }

    const catRes = await sb
      .from("kaplao_item_catalog")
      .select("item_type,target_key")
      .eq("id", inv.item_id)
      .maybeSingle();
    throwIfSbError(catRes.error, "revokeInventoryItem.catalog");

    const delRes = await sb
      .from("kaplao_inventory_items")
      .delete()
      .eq("id", cleanId)
      .eq("status", "owned")
      .select("id");
    throwIfSbError(delRes.error, "revokeInventoryItem.delete");
    if (!delRes.data || delRes.data.length === 0) {
      return {
        ok: false,
        error: "Inventory item could not be revoked (status may have changed).",
      };
    }

    const ownerEmail = normalizeEmail(inv.owner_email);
    let unequippedPreset = false;
    const catData = catRes.data as { item_type?: string; target_key?: string } | null;
    if (catData?.item_type === "nickname_preset" && catData.target_key) {
      const rpcRes = await sb.rpc("kaplao_auto_unequip_preset_if_unowned", {
        p_email: ownerEmail,
        p_target_key: normalizeNicknamePresetName(catData.target_key),
      });
      throwIfSbError(rpcRes.error, "revokeInventoryItem.autoUnequip");
      unequippedPreset = Boolean(rpcRes.data);
    }

    return {
      ok: true,
      revokedItemId: cleanId,
      ownerEmail,
      itemId: inv.item_id,
      unequippedPreset,
    };
  }

  const file = await readFileEconomy();
  const idx = file.inventory.findIndex((i) => i.id === cleanId);
  if (idx < 0) {
    return { ok: false, error: "Inventory item not found." };
  }

  const inv = file.inventory[idx];
  if (inv.status === "listed") {
    return {
      ok: false,
      error: "Item is currently listed on the marketplace. Cancel the listing first before revoking.",
    };
  }
  if (inv.status !== "owned") {
    return {
      ok: false,
      error: `Item cannot be revoked (status: ${inv.status}).`,
    };
  }

  file.inventory.splice(idx, 1);
  for (const listing of file.marketListings) {
    if (listing.inventoryItemId === cleanId) {
      listing.inventoryItemId = null;
    }
  }
  await writeFileEconomy(file);

  const catalogMap = new Map(file.catalog.map((c) => [c.id, c]));
  const cat = catalogMap.get(inv.itemId);
  const ownerEmail = normalizeEmail(inv.ownerEmail);
  let unequippedPreset = false;
  if (cat?.itemType === "nickname_preset") {
    unequippedPreset = await autoUnequipPresetInFileIfUnowned(
      ownerEmail,
      cat.targetKey,
      file.inventory,
      catalogMap
    );
  }

  return {
    ok: true,
    revokedItemId: cleanId,
    ownerEmail,
    itemId: inv.itemId,
    unequippedPreset,
  };
}

export async function deletePlayerEconomyData(email: string): Promise<void> {
  const key = normalizeEmail(email);
  if (!key) return;
  const nowIso = new Date().toISOString();
  const sb = getSupabase();
  if (sb) {
    const cancelRes = await sb
      .from("kaplao_market_listings")
      .update({ status: "cancelled", cancelled_at: nowIso })
      .eq("seller_email", key)
      .eq("status", "active");
    if (!isMissingRelationError(cancelRes.error)) {
      throwIfSbError(cancelRes.error, "deletePlayerEconomyData.cancelMarketListings");
    }

    for (const [table, col] of [
      ["kaplao_inventory_items", "owner_email"],
      ["kaplao_economy_transactions", "email"],
      ["kaplao_reward_claims", "email"],
      ["kaplao_wallets", "email"],
    ] as const) {
      const res = await sb.from(table).delete().eq(col, key);
      if (!isMissingRelationError(res.error)) {
        throwIfSbError(res.error, `deletePlayerEconomyData.${table}`);
      }
    }
    return;
  }

  const file = await readFileEconomy();
  const deletedInvIds = new Set(
    file.inventory.filter((i) => normalizeEmail(i.ownerEmail) === key).map((i) => i.id)
  );
  for (const listing of file.marketListings) {
    if (normalizeEmail(listing.sellerEmail) === key && listing.status === "active") {
      listing.status = "cancelled";
      listing.cancelledAt = nowIso;
    }
    if (listing.inventoryItemId && deletedInvIds.has(listing.inventoryItemId)) {
      listing.inventoryItemId = null;
    }
  }
  file.wallets = file.wallets.filter((w) => normalizeEmail(w.email) !== key);
  file.inventory = file.inventory.filter((i) => normalizeEmail(i.ownerEmail) !== key);
  file.transactions = file.transactions.filter((t) => normalizeEmail(t.email) !== key);
  file.claims = file.claims.filter((c) => normalizeEmail(c.email) !== key);
  await writeFileEconomy(file);
}

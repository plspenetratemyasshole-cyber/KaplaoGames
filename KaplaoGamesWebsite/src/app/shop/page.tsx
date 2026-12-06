"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Empty,
  Input,
  Popconfirm,
  Progress,
  Radio,
  Space,
  Spin,
  Statistic,
  Table,
  Tabs,
  Tag,
  Typography,
  message,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  GiftOutlined,
  HistoryOutlined,
  InboxOutlined,
  ReloadOutlined,
  ShopOutlined,
} from "@ant-design/icons";
import MobileNav from "@/components/MobileNav";
import SellMarketItemModal, {
  type MarketPriceStatsDto,
  type MarketSettingsDto,
} from "@/components/SellMarketItemModal";
import {
  RARITY_META,
  formatKc,
  renderPresetPreview,
  type EconomyUiRarity,
} from "@/lib/economy-ui";
import type { NicknamePresetStyle } from "@/lib/nickname-preset-style";

type ItemRarity = EconomyUiRarity;
type SocialPlatform = "discord" | "telegram" | "youtube";

type ShopCatalogItem = {
  id: string;
  itemType: "skin" | "nickname_preset";
  targetKey: string;
  displayName: string;
  description: string;
  rarity: ItemRarity;
  shopPrice: number | null;
  isAvailableInShop: boolean;
  isTradeable: boolean;
  sortOrder: number;
  ownedCount: number;
};

type InventoryItem = {
  id: string;
  itemId: string;
  itemType: "skin" | "nickname_preset";
  targetKey: string;
  displayName: string;
  description: string;
  rarity: ItemRarity;
  status: "owned" | "listed" | "in_trade";
  isTradeable: boolean;
  acquiredVia: string;
  acquiredAt: string;
};

type TxRow = {
  id: string;
  amount: number;
  balanceAfter: number;
  txType: string;
  description: string;
  createdAt: string;
};

type SocialQuest = {
  platform: SocialPlatform;
  url: string;
  reward: number;
  claimed: boolean;
};

type EconomyOverviewResponse = {
  ok: boolean;
  email: string;
  nickname: string;
  isAdmin: boolean;
  balance: number;
  totalEarned: number;
  totalSpent: number;
  equippedNicknamePreset: string;
  ownedSkinIds: string[];
  ownedNicknamePresets: string[];
  inventory: InventoryItem[];
  catalog: ShopCatalogItem[];
  daily: {
    canClaim: boolean;
    nextClaimAt: string | null;
    streak: number;
    nextRewardAmount: number;
    baseReward: number;
    streakBonus: number;
  };
  socialQuests: {
    discord: SocialQuest;
    telegram: SocialQuest;
    youtube: SocialQuest;
  };
  recentTransactions: TxRow[];
  marketSettings?: MarketSettingsDto;
  presetStyles?: Record<string, NicknamePresetStyle>;
};

const SOCIAL_META: Record<
  SocialPlatform,
  { title: string; subtitle: string; accent: string }
> = {
  discord: {
    title: "Discord",
    subtitle: "Присоединяйся к нашему серверу Discord",
    accent: "#5865F2",
  },
  telegram: {
    title: "Telegram",
    subtitle: "Подпишись на наш канал Telegram",
    accent: "#26A5E4",
  },
  youtube: {
    title: "YouTube",
    subtitle: "Подпишись на канал YouTube",
    accent: "#FF0033",
  },
};

function formatCountdown(targetIso: string | null, nowMs: number): string {
  if (!targetIso) return "00:00:00";
  const diff = Math.max(0, Math.floor((Date.parse(targetIso) - nowMs) / 1000));
  const h = Math.floor(diff / 3600);
  const m = Math.floor((diff % 3600) / 60);
  const s = diff % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function ShopPage() {
  const [token, setToken] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState("");
  const [error, setError] = useState("");
  const [data, setData] = useState<EconomyOverviewResponse | null>(null);
  const [shopFilter, setShopFilter] = useState<"all" | "skin" | "nickname_preset">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [socialTimers, setSocialTimers] = useState<Partial<Record<SocialPlatform, number>>>({});
  const [sellInventoryItemId, setSellInventoryItemId] = useState<string | null>(null);
  const [marketPriceStats, setMarketPriceStats] = useState<Record<string, MarketPriceStatsDto>>({});
  const [marketSettings, setMarketSettings] = useState<MarketSettingsDto>({
    feePercent: 5,
    minPrice: 10,
    maxListingsPerPlayer: 20,
  });

  const notifyNavBalance = (balance?: number) => {
    window.dispatchEvent(new CustomEvent("kaplao:economy-updated", { detail: { balance } }));
  };

  const fetchOverview = useCallback(async (authToken: string) => {
    const [res, mktRes] = await Promise.all([
      fetch("/api/economy/me", {
        headers: { Authorization: `Bearer ${authToken}` },
        cache: "no-store",
      }),
      fetch("/api/market/listings", { cache: "no-store" }).catch(() => null),
    ]);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json.error || "Не удалось загрузить магазин.");
    }
    const overview = json as EconomyOverviewResponse;
    setData(overview);
    notifyNavBalance(overview.balance);
    if (overview.marketSettings) {
      setMarketSettings(overview.marketSettings);
    }

    if (mktRes && mktRes.ok) {
      const mktJson = await mktRes.json().catch(() => null);
      if (mktJson?.priceStatsByItemId) setMarketPriceStats(mktJson.priceStatsByItemId);
      if (mktJson?.marketSettings) setMarketSettings(mktJson.marketSettings);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const saved =
      localStorage.getItem("kaplao.account.token") ||
      localStorage.getItem("kaplao.admin.token") ||
      "";
    if (!saved) {
      setLoading(false);
      return;
    }
    setToken(saved);
    fetchOverview(saved)
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load shop.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchOverview]);

  useEffect(() => {
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const dailyClaimableNow = useMemo(() => {
    if (!data) return false;
    if (data.daily.canClaim) return true;
    if (!data.daily.nextClaimAt) return false;
    return Date.parse(data.daily.nextClaimAt) <= nowMs;
  }, [data, nowMs]);

  async function handleBuy(item: ShopCatalogItem) {
    if (!token || busyKey) return;
    setBusyKey(`buy:${item.id}`);
    try {
      const res = await fetch("/api/economy/shop/buy", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ itemId: item.id }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Не удалось купить предмет");
      }
      message.success(`Куплено: ${item.displayName}! Баланс: ${formatKc(json.newBalance)}`);
      await fetchOverview(token);
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Ошибка покупки");
    } finally {
      setBusyKey("");
    }
  }

  async function handleEquipPreset(presetName: string) {
    if (!token || busyKey) return;
    setBusyKey(`equip:${presetName}`);
    try {
      const res = await fetch("/api/economy/equip", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ presetName }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Не удалось применить пресет");
      }
      message.success(
        json.nicknamePreset === "none"
          ? "Пресет ника снят"
          : `Пресет «${json.nicknamePreset}» надет!`
      );
      await fetchOverview(token);
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Ошибка экипировки");
    } finally {
      setBusyKey("");
    }
  }

  async function handleCancelListedItem(inv: InventoryItem) {
    if (!token || busyKey) return;
    setBusyKey(`cancel:${inv.id}`);
    try {
      const res = await fetch("/api/market/cancel", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ inventoryItemId: inv.id }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Не удалось снять лот");
      }
      message.success(`Предмет «${inv.displayName}» снят с маркетплейса.`);
      await fetchOverview(token);
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Ошибка снятия лота");
    } finally {
      setBusyKey("");
    }
  }

  async function handleClaimDaily() {
    if (!token || busyKey) return;
    setBusyKey("daily");
    try {
      const res = await fetch("/api/economy/rewards/daily", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Награда пока недоступна");
      }
      message.success(`Получено +${formatKc(json.rewardAmount)}! Стрик: День ${json.streak}/7`);
      await fetchOverview(token);
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Ошибка получения награды");
    } finally {
      setBusyKey("");
    }
  }

  function startSocialCheck(platform: SocialPlatform, url: string) {
    window.open(url, "_blank", "noopener,noreferrer");
    const readyAt = Date.now() + 5000;
    setSocialTimers((prev) => ({ ...prev, [platform]: readyAt }));
  }

  async function handleClaimSocial(platform: SocialPlatform) {
    if (!token || busyKey) return;
    setBusyKey(`social:${platform}`);
    try {
      const res = await fetch("/api/economy/rewards/social", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ platform }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Не удалось забрать награду");
      }
      message.success(`+${formatKc(json.rewardAmount)} за подписку на ${SOCIAL_META[platform].title}!`);
      await fetchOverview(token);
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Ошибка получения награды");
    } finally {
      setBusyKey("");
    }
  }

  const filteredCatalog = useMemo(() => {
    const items = data?.catalog ?? [];
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (shopFilter !== "all" && item.itemType !== shopFilter) return false;
      if (
        q &&
        !(item.displayName ?? "").toLowerCase().includes(q) &&
        !(item.targetKey ?? "").toLowerCase().includes(q) &&
        !(item.description ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [data, shopFilter, searchQuery]);

  const txColumns: ColumnsType<TxRow> = [
    {
      title: "Дата",
      dataIndex: "createdAt",
      key: "createdAt",
      width: 170,
      render: (val: string) => (
        <span style={{ fontSize: 12 }}>{new Date(val).toLocaleString()}</span>
      ),
    },
    {
      title: "Тип",
      dataIndex: "txType",
      key: "txType",
      width: 130,
      render: (t: string) => <Tag color="blue">{t}</Tag>,
    },
    {
      title: "Описание",
      dataIndex: "description",
      key: "description",
    },
    {
      title: "Сумма",
      dataIndex: "amount",
      key: "amount",
      width: 120,
      align: "right",
      render: (amt: number) => (
        <strong style={{ color: amt >= 0 ? "#10B981" : "#EF4444" }}>
          {amt >= 0 ? `+${formatKc(amt)}` : formatKc(amt)}
        </strong>
      ),
    },
    {
      title: "Баланс после",
      dataIndex: "balanceAfter",
      key: "balanceAfter",
      width: 130,
      align: "right",
      render: (bal: number) => <Tag color="gold">{formatKc(bal)}</Tag>,
    },
  ];

  if (loading) {
    return (
      <>
        <MobileNav isSignedIn={false} />
        <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
          <Spin size="large" tip="Загрузка магазина KapCoins..." />
        </main>
      </>
    );
  }

  if (!token || !data) {
    return (
      <>
        <MobileNav isSignedIn={false} />
        <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
          <Card style={{ width: 460, maxWidth: "94vw", textAlign: "center" }}>
            <Typography.Title level={3} style={{ marginTop: 0 }}>
              🪙 Магазин KapCoins
            </Typography.Title>
            {error ? (
              <Alert type="error" message={error} showIcon style={{ marginBottom: 16 }} />
            ) : (
              <Typography.Paragraph type="secondary">
                Войдите в свой аккаунт Kaplao, чтобы тратить KapCoins (KC), покупать скины и пресеты ников и забирать ежедневные награды.
              </Typography.Paragraph>
            )}
            <Space>
              <Link href="/login">
                <Button type="primary" size="large">
                  Войти
                </Button>
              </Link>
              <Link href="/register">
                <Button size="large">Регистрация</Button>
              </Link>
            </Space>
          </Card>
        </main>
      </>
    );
  }

  const configuredSocials = (["discord", "telegram", "youtube"] as SocialPlatform[]).filter(
    (p) => Boolean(data.socialQuests[p]?.url?.trim())
  );

  return (
    <>
      <MobileNav
        isSignedIn={true}
        nickname={data.nickname}
        isSuperAdmin={data.isAdmin}
        balance={data.balance}
      />
      <main style={{ minHeight: "100vh", padding: "20px 16px 48px", maxWidth: 1120, margin: "0 auto" }}>
        <Space direction="vertical" size="large" style={{ width: "100%" }}>
          {/* Wallet Hero Header */}
          <Card
            style={{
              background:
                "linear-gradient(135deg, rgba(15, 23, 42, 0.96) 0%, rgba(23, 37, 84, 0.94) 60%, rgba(14, 116, 144, 0.88) 100%)",
              borderColor: "rgba(56, 189, 248, 0.35)",
              color: "#F8FAFC",
              boxShadow: "0 12px 32px rgba(15, 23, 42, 0.35)",
            }}
          >
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 16,
              }}
            >
              <div>
                <Space align="center" size={10}>
                  <Typography.Title level={2} style={{ margin: 0, color: "#F8FAFC" }}>
                    🪙 KapCoins Shop
                  </Typography.Title>
                  <Tag color="cyan">{data.nickname}</Tag>
                </Space>
                <div style={{ marginTop: 8, color: "rgba(226, 232, 240, 0.82)", fontSize: 13 }}>
                  Активный стиль ника:{" "}
                  {data.equippedNicknamePreset && data.equippedNicknamePreset !== "none" ? (
                    <>
                      {renderPresetPreview(data.nickname, data.equippedNicknamePreset, data.presetStyles)}{" "}
                      <Tag color="purple" style={{ marginLeft: 4 }}>
                        {data.equippedNicknamePreset}
                      </Tag>
                    </>
                  ) : (
                    <Tag>none (обычный)</Tag>
                  )}
                </div>
              </div>

              <Space size="large" wrap>
                <Statistic
                  title={<span style={{ color: "rgba(226,232,240,0.72)" }}>Ваш баланс</span>}
                  value={data.balance}
                  formatter={(v) => formatKc(Number(v))}
                  valueStyle={{ color: "#FBBF24", fontWeight: 800, fontSize: 28 }}
                />
                <Statistic
                  title={<span style={{ color: "rgba(226,232,240,0.72)" }}>Заработано</span>}
                  value={data.totalEarned}
                  formatter={(v) => formatKc(Number(v))}
                  valueStyle={{ color: "#34D399", fontSize: 18 }}
                />
                <Statistic
                  title={<span style={{ color: "rgba(226,232,240,0.72)" }}>Предметов</span>}
                  value={data.inventory.length}
                  valueStyle={{ color: "#38BDF8", fontSize: 18 }}
                />
                <Link href="/market">
                  <Button
                    ghost
                    style={{ color: "#38BDF8", borderColor: "rgba(56,189,248,0.5)" }}
                  >
                    ⚖️ Маркетплейс
                  </Button>
                </Link>
                <Button
                  icon={<ReloadOutlined />}
                  onClick={() => fetchOverview(token)}
                  ghost
                  style={{ color: "#E2E8F0", borderColor: "rgba(226,232,240,0.35)" }}
                >
                  Обновить
                </Button>
              </Space>
            </div>
          </Card>

          <Card>
            <Tabs
              defaultActiveKey="shop"
              items={[
                {
                  key: "shop",
                  label: (
                    <span>
                      <ShopOutlined /> Магазин ({data.catalog.length})
                    </span>
                  ),
                  children: (
                    <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          justifyContent: "space-between",
                          gap: 12,
                        }}
                      >
                        <Radio.Group
                          value={shopFilter}
                          onChange={(e) => setShopFilter(e.target.value)}
                          buttonStyle="solid"
                        >
                          <Radio.Button value="all">Все</Radio.Button>
                          <Radio.Button value="skin">Скины</Radio.Button>
                          <Radio.Button value="nickname_preset">Пресеты ников</Radio.Button>
                        </Radio.Group>
                        <Input.Search
                          allowClear
                          placeholder="Поиск товара..."
                          style={{ maxWidth: 280 }}
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                        />
                      </div>

                      {filteredCatalog.length === 0 ? (
                        <Empty description="В магазине пока нет доступных товаров." />
                      ) : (
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
                            gap: 16,
                          }}
                        >
                          {filteredCatalog.map((item) => {
                            const rMeta = RARITY_META[item.rarity] ?? RARITY_META.common;
                            const price = item.shopPrice ?? 0;
                            const canAfford = data.balance >= price;
                            const isBusy = busyKey === `buy:${item.id}`;
                            return (
                              <Card
                                key={item.id}
                                size="small"
                                style={{
                                  border: `1.5px solid ${rMeta.border}`,
                                  background: rMeta.bg,
                                  display: "flex",
                                  flexDirection: "column",
                                }}
                              >
                                <Space direction="vertical" size={10} style={{ width: "100%" }}>
                                  <div
                                    style={{
                                      display: "flex",
                                      justifyContent: "space-between",
                                      alignItems: "center",
                                      gap: 8,
                                    }}
                                  >
                                    <Tag color={rMeta.color} style={{ fontWeight: 700, margin: 0 }}>
                                      {rMeta.label.toUpperCase()}
                                    </Tag>
                                    <Tag color={item.itemType === "skin" ? "cyan" : "purple"} style={{ margin: 0 }}>
                                      {item.itemType === "skin" ? "Скин раннера" : "Пресет ника"}
                                    </Tag>
                                  </div>

                                  <div>
                                    <Typography.Title level={5} style={{ margin: "4px 0 2px" }}>
                                      {item.displayName}
                                    </Typography.Title>
                                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                      {item.description || item.targetKey}
                                    </Typography.Text>
                                  </div>

                                  {item.itemType === "nickname_preset" ? (
                                    <div
                                      style={{
                                        padding: "8px 10px",
                                        borderRadius: 8,
                                        background: "rgba(15, 23, 42, 0.85)",
                                        textAlign: "center",
                                      }}
                                    >
                                      {renderPresetPreview(data.nickname, item.targetKey, data.presetStyles)}
                                    </div>
                                  ) : null}

                                  <Space wrap size={6}>
                                    {item.ownedCount > 0 ? (
                                      <Tag color="green">В инвентаре (x{item.ownedCount})</Tag>
                                    ) : null}
                                    {item.isTradeable ? (
                                      <Tag>Можно трейдить</Tag>
                                    ) : (
                                      <Tag>Личный</Tag>
                                    )}
                                  </Space>

                                  <div
                                    style={{
                                      display: "flex",
                                      justifyContent: "space-between",
                                      alignItems: "center",
                                      paddingTop: 6,
                                      borderTop: "1px solid var(--border-color)",
                                    }}
                                  >
                                    <span style={{ fontSize: 18, fontWeight: 800, color: "#F59E0B" }}>
                                      🪙 {formatKc(price)}
                                    </span>

                                    <Popconfirm
                                      title={`Купить «${item.displayName}»?`}
                                      description={`С вашего баланса будет списано ${formatKc(price)}.`}
                                      okText="Купить"
                                      cancelText="Отмена"
                                      disabled={!canAfford}
                                      onConfirm={() => handleBuy(item)}
                                    >
                                      <Button
                                        type="primary"
                                        loading={isBusy}
                                        disabled={!canAfford}
                                      >
                                        {canAfford ? "Купить" : "Мало KC"}
                                      </Button>
                                    </Popconfirm>
                                  </div>
                                </Space>
                              </Card>
                            );
                          })}
                        </div>
                      )}
                    </Space>
                  ),
                },
                {
                  key: "inventory",
                  label: (
                    <span>
                      <InboxOutlined /> Инвентарь ({data.inventory.length})
                    </span>
                  ),
                  children: (
                    <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                        <Typography.Text type="secondary">
                          Каждый предмет хранится как отдельный экземпляр с UUID (готово к маркетплейсу и обменам).
                        </Typography.Text>
                        {data.equippedNicknamePreset && data.equippedNicknamePreset !== "none" ? (
                          <Button
                            size="small"
                            loading={busyKey === "equip:none"}
                            onClick={() => handleEquipPreset("none")}
                          >
                            Снять пресет ({data.equippedNicknamePreset})
                          </Button>
                        ) : null}
                      </div>

                      {data.inventory.length === 0 ? (
                        <Empty description="Инвентарь пуст. Купите предметы во вкладке «Магазин» или заберите награды!" />
                      ) : (
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
                            gap: 16,
                          }}
                        >
                          {data.inventory.map((inv) => {
                            const rMeta = RARITY_META[inv.rarity] ?? RARITY_META.common;
                            const isEquipped =
                              inv.itemType === "nickname_preset" &&
                              data.equippedNicknamePreset === inv.targetKey;
                            const statusColor =
                              inv.status === "owned"
                                ? "green"
                                : inv.status === "listed"
                                  ? "gold"
                                  : "purple";

                            return (
                              <Card
                                key={inv.id}
                                size="small"
                                style={{
                                  border: `1.5px solid ${isEquipped ? "#38BDF8" : rMeta.border}`,
                                  background: rMeta.bg,
                                }}
                              >
                                <Space direction="vertical" size={8} style={{ width: "100%" }}>
                                  <Space style={{ justifyContent: "space-between", width: "100%" }}>
                                    <Tag color={rMeta.color} style={{ fontWeight: 700, margin: 0 }}>
                                      {rMeta.label.toUpperCase()}
                                    </Tag>
                                    {inv.status === "listed" ? (
                                      <Tag color="orange" style={{ margin: 0 }}>
                                        На маркетплейсе
                                      </Tag>
                                    ) : (
                                      <Tag color={statusColor} style={{ margin: 0 }}>
                                        {inv.status.toUpperCase()}
                                      </Tag>
                                    )}
                                  </Space>

                                  <div>
                                    <Typography.Title level={5} style={{ margin: "2px 0" }}>
                                      {inv.displayName}
                                    </Typography.Title>
                                    <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                                      ID: {inv.id.slice(0, 8)}… · {inv.acquiredVia}
                                    </Typography.Text>
                                  </div>

                                  {inv.itemType === "nickname_preset" ? (
                                    <>
                                      <div
                                        style={{
                                          padding: "8px 10px",
                                          borderRadius: 8,
                                          background: "rgba(15, 23, 42, 0.85)",
                                          textAlign: "center",
                                        }}
                                      >
                                        {renderPresetPreview(data.nickname, inv.targetKey, data.presetStyles)}
                                      </div>
                                      <Button
                                        block
                                        type={isEquipped ? "default" : "primary"}
                                        disabled={inv.status !== "owned"}
                                        loading={
                                          busyKey === `equip:${inv.targetKey}` ||
                                          busyKey === "equip:none"
                                        }
                                        onClick={() =>
                                          handleEquipPreset(isEquipped ? "none" : inv.targetKey)
                                        }
                                      >
                                        {isEquipped ? "Снять пресет" : "Надеть пресет"}
                                      </Button>
                                    </>
                                  ) : (
                                    <Alert
                                      type="info"
                                      showIcon
                                      message="Скин доступен в игре: Settings → Skins"
                                    />
                                  )}

                                  {inv.status === "owned" && inv.isTradeable ? (
                                    <Button
                                      block
                                      onClick={() => setSellInventoryItemId(inv.id)}
                                    >
                                      Продать на маркете
                                    </Button>
                                  ) : inv.status === "listed" ? (
                                    <Popconfirm
                                      title={`Снять «${inv.displayName}» с маркетплейса?`}
                                      okText="Снять"
                                      cancelText="Отмена"
                                      onConfirm={() => handleCancelListedItem(inv)}
                                    >
                                      <Button
                                        block
                                        danger
                                        loading={busyKey === `cancel:${inv.id}`}
                                      >
                                        Снять
                                      </Button>
                                    </Popconfirm>
                                  ) : null}
                                </Space>
                              </Card>
                            );
                          })}
                        </div>
                      )}
                    </Space>
                  ),
                },
                {
                  key: "rewards",
                  label: (
                    <span>
                      <GiftOutlined /> Награды{" "}
                      {dailyClaimableNow ? <Badge status="processing" /> : null}
                    </span>
                  ),
                  children: (
                    <Space direction="vertical" size="large" style={{ width: "100%" }}>
                      {/* Daily Bonus */}
                      <Card
                        title={
                          <Space>
                            <GiftOutlined style={{ color: "#F59E0B" }} />
                            <span>Ежедневный бонус (Daily Bonus)</span>
                          </Space>
                        }
                        extra={
                          <Tag color="gold">
                            Стрик: {data.daily.streak} / 7 дней
                          </Tag>
                        }
                      >
                        <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                          <Progress
                            percent={Math.round((Math.min(data.daily.streak, 7) / 7) * 100)}
                            strokeColor={{ from: "#38BDF8", to: "#F59E0B" }}
                            showInfo={false}
                          />

                          <div
                            style={{
                              display: "grid",
                              gridTemplateColumns: "repeat(auto-fit, minmax(92px, 1fr))",
                              gap: 8,
                            }}
                          >
                            {[1, 2, 3, 4, 5, 6, 7].map((day) => {
                              const dayReward =
                                data.daily.baseReward + (day - 1) * data.daily.streakBonus;
                              const reached = day <= data.daily.streak;
                              const isNext =
                                day === Math.min(data.daily.streak + 1, 7) && dailyClaimableNow;
                              return (
                                <div
                                  key={day}
                                  style={{
                                    padding: "8px 6px",
                                    borderRadius: 8,
                                    textAlign: "center",
                                    border: isNext
                                      ? "1.5px solid #F59E0B"
                                      : reached
                                        ? "1px solid #10B981"
                                        : "1px solid var(--border-color)",
                                    background: reached
                                      ? "rgba(16, 185, 129, 0.1)"
                                      : isNext
                                        ? "rgba(245, 158, 11, 0.12)"
                                        : "transparent",
                                  }}
                                >
                                  <div style={{ fontSize: 11, opacity: 0.75 }}>День {day}</div>
                                  <div style={{ fontWeight: 700, color: "#F59E0B" }}>
                                    +{dayReward} KC
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              flexWrap: "wrap",
                              gap: 12,
                            }}
                          >
                            <Typography.Text type="secondary">
                              {dailyClaimableNow
                                ? `Готово к получению: +${formatKc(data.daily.nextRewardAmount)}`
                                : `Следующая награда через ${formatCountdown(data.daily.nextClaimAt, nowMs)}`}
                            </Typography.Text>

                            {dailyClaimableNow ? (
                              <Button
                                type="primary"
                                size="large"
                                icon={<GiftOutlined />}
                                loading={busyKey === "daily"}
                                onClick={handleClaimDaily}
                              >
                                Забрать +{formatKc(data.daily.nextRewardAmount)}
                              </Button>
                            ) : (
                              <Button size="large" disabled icon={<ClockCircleOutlined />}>
                                Таймер: {formatCountdown(data.daily.nextClaimAt, nowMs)}
                              </Button>
                            )}
                          </div>
                        </Space>
                      </Card>

                      {/* Social Quests */}
                      <Card title="Социальные задания (одноразовые награды)">
                        {configuredSocials.length === 0 ? (
                          <Alert
                            type="info"
                            showIcon
                            message="Ссылки на соцсети пока не настроены администратором."
                          />
                        ) : (
                          <div
                            style={{
                              display: "grid",
                              gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
                              gap: 16,
                            }}
                          >
                            {configuredSocials.map((platform) => {
                              const quest = data.socialQuests[platform];
                              const meta = SOCIAL_META[platform];
                              const readyAt = socialTimers[platform];
                              const secLeft = readyAt
                                ? Math.max(0, Math.ceil((readyAt - nowMs) / 1000))
                                : null;
                              const canClaimSocial = readyAt !== undefined && secLeft === 0;

                              return (
                                <Card
                                  key={platform}
                                  size="small"
                                  style={{
                                    borderColor: quest.claimed
                                      ? "rgba(16, 185, 129, 0.55)"
                                      : meta.accent,
                                  }}
                                >
                                  <Space direction="vertical" size={10} style={{ width: "100%" }}>
                                    <Space style={{ justifyContent: "space-between", width: "100%" }}>
                                      <Typography.Title level={5} style={{ margin: 0 }}>
                                        {meta.title}
                                      </Typography.Title>
                                      <Tag color={quest.claimed ? "green" : "gold"}>
                                        {quest.claimed ? "Получено ✓" : `+${formatKc(quest.reward)}`}
                                      </Tag>
                                    </Space>

                                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                      {meta.subtitle}
                                    </Typography.Text>

                                    {quest.claimed ? (
                                      <Button
                                        block
                                        disabled
                                        icon={<CheckCircleOutlined />}
                                        style={{ color: "#10B981", borderColor: "#10B981" }}
                                      >
                                        Получено ✓
                                      </Button>
                                    ) : canClaimSocial ? (
                                      <Button
                                        block
                                        type="primary"
                                        loading={busyKey === `social:${platform}`}
                                        onClick={() => handleClaimSocial(platform)}
                                      >
                                        Забрать +{formatKc(quest.reward)}
                                      </Button>
                                    ) : secLeft !== null ? (
                                      <Button block disabled loading>
                                        Проверка подписки ({secLeft}с)...
                                      </Button>
                                    ) : (
                                      <Button
                                        block
                                        type="primary"
                                        ghost
                                        onClick={() => startSocialCheck(platform, quest.url)}
                                      >
                                        Перейти и подписаться
                                      </Button>
                                    )}
                                  </Space>
                                </Card>
                              );
                            })}
                          </div>
                        )}
                      </Card>
                    </Space>
                  ),
                },
                {
                  key: "transactions",
                  label: (
                    <span>
                      <HistoryOutlined /> История ({data.recentTransactions.length})
                    </span>
                  ),
                  children: (
                    <Table
                      rowKey="id"
                      size="small"
                      dataSource={data.recentTransactions}
                      columns={txColumns}
                      pagination={{ pageSize: 15 }}
                      scroll={{ x: 640 }}
                      locale={{ emptyText: "Транзакций пока нет" }}
                    />
                  ),
                },
              ]}
            />
          </Card>
        </Space>
      </main>

      <SellMarketItemModal
        open={Boolean(sellInventoryItemId)}
        token={token}
        inventory={data.inventory}
        preselectedItemId={sellInventoryItemId}
        equippedNicknamePreset={data.equippedNicknamePreset}
        marketSettings={marketSettings}
        priceStatsByItemId={marketPriceStats}
        onClose={() => setSellInventoryItemId(null)}
        onSuccess={() => {
          setSellInventoryItemId(null);
          void fetchOverview(token).catch(() => {});
        }}
      />
    </>
  );
}

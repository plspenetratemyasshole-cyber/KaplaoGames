"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Modal,
  Popconfirm,
  Radio,
  Select,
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
  HistoryOutlined,
  PlusCircleOutlined,
  ReloadOutlined,
  ShopOutlined,
  ShoppingOutlined,
  TagOutlined,
} from "@ant-design/icons";
import MobileNav from "@/components/MobileNav";
import SellMarketItemModal, {
  type MarketPriceStatsDto,
  type MarketSettingsDto,
  type SellableInventoryItem,
} from "@/components/SellMarketItemModal";
import {
  RARITY_META,
  formatKc,
  renderPresetPreview,
  type EconomyUiRarity,
} from "@/lib/economy-ui";
import type { NicknamePresetStyle } from "@/lib/nickname-preset-style";

type MarketListingDto = {
  id: string;
  inventoryItemId: string;
  itemId: string;
  displayName: string;
  description: string;
  itemType: "skin" | "nickname_preset";
  targetKey: string;
  rarity: EconomyUiRarity;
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
};

type MarketDealHistoryDto = MarketListingDto & {
  role: "buyer" | "seller";
};

type TradeItemSummaryDto = {
  id: string;
  itemId: string;
  itemType: "skin" | "nickname_preset";
  targetKey: string;
  displayName: string;
  rarity: EconomyUiRarity;
};

type TradeHistoryDto = {
  id: string;
  playerAEmail: string;
  playerANickname: string;
  playerBEmail: string;
  playerBNickname: string;
  playerACoins: number;
  playerBCoins: number;
  playerAItems: TradeItemSummaryDto[];
  playerBItems: TradeItemSummaryDto[];
  createdAt: string;
};

type EconomyMeDto = {
  ok: boolean;
  email: string;
  nickname: string;
  isAdmin: boolean;
  balance: number;
  equippedNicknamePreset: string;
  inventory: SellableInventoryItem[];
  marketSettings?: MarketSettingsDto;
  presetStyles?: Record<string, NicknamePresetStyle>;
};

export default function MarketPage() {
  const [token, setToken] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");

  const [me, setMe] = useState<EconomyMeDto | null>(null);
  const [listings, setListings] = useState<MarketListingDto[]>([]);
  const [priceStatsByItemId, setPriceStatsByItemId] = useState<
    Record<string, MarketPriceStatsDto>
  >({});
  const [marketSettings, setMarketSettings] = useState<MarketSettingsDto>({
    feePercent: 5,
    minPrice: 10,
    maxListingsPerPlayer: 20,
  });
  const [presetStyles, setPresetStyles] = useState<Record<string, NicknamePresetStyle>>({});

  const [marketDeals, setMarketDeals] = useState<MarketDealHistoryDto[]>([]);
  const [trades, setTrades] = useState<TradeHistoryDto[]>([]);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "skin" | "nickname_preset">("all");
  const [rarityFilter, setRarityFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"price_asc" | "price_desc" | "newest">("price_asc");

  // Modals
  const [sellOpen, setSellOpen] = useState(false);
  const [buyCandidate, setBuyCandidate] = useState<MarketListingDto | null>(null);

  const notifyNavBalance = (balance?: number) => {
    window.dispatchEvent(new CustomEvent("kaplao:economy-updated", { detail: { balance } }));
  };

  const loadMarketData = useCallback(
    async (authToken: string) => {
      const headers: Record<string, string> = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;

      const marketRes = await fetch("/api/market/listings", {
        headers,
        cache: "no-store",
      });
      const marketJson = await marketRes.json().catch(() => ({}));
      if (!marketRes.ok || !marketJson.ok) {
        throw new Error(marketJson.error || "Не удалось загрузить лоты маркетплейса.");
      }

      setListings(marketJson.listings ?? []);
      setPriceStatsByItemId(marketJson.priceStatsByItemId ?? {});
      if (marketJson.marketSettings) setMarketSettings(marketJson.marketSettings);
      if (marketJson.presetStyles) setPresetStyles(marketJson.presetStyles);

      if (authToken) {
        const [meRes, histRes] = await Promise.all([
          fetch("/api/economy/me", { headers, cache: "no-store" }),
          fetch("/api/market/history", { headers, cache: "no-store" }),
        ]);

        if (meRes.ok) {
          const meJson = (await meRes.json().catch(() => null)) as EconomyMeDto | null;
          if (meJson?.ok) {
            setMe(meJson);
            notifyNavBalance(meJson.balance);
            if (meJson.marketSettings) setMarketSettings(meJson.marketSettings);
            if (meJson.presetStyles) setPresetStyles(meJson.presetStyles);
          }
        } else {
          setMe(null);
        }

        if (histRes.ok) {
          const histJson = await histRes.json().catch(() => null);
          if (histJson?.ok) {
            setMarketDeals(histJson.marketDeals ?? []);
            setTrades(histJson.trades ?? []);
          }
        }
      } else {
        setMe(null);
        setMarketDeals([]);
        setTrades([]);
      }
    },
    []
  );

  useEffect(() => {
    const saved =
      localStorage.getItem("kaplao.account.token") ||
      localStorage.getItem("kaplao.admin.token") ||
      "";
    setToken(saved);
    loadMarketData(saved)
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Ошибка загрузки маркетплейса.");
      })
      .finally(() => setLoading(false));
  }, [loadMarketData]);

  const filteredListings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = listings.filter((l) => {
      if (typeFilter !== "all" && l.itemType !== typeFilter) return false;
      if (rarityFilter !== "all" && l.rarity !== rarityFilter) return false;
      if (
        q &&
        !l.displayName.toLowerCase().includes(q) &&
        !l.targetKey.toLowerCase().includes(q) &&
        !l.description.toLowerCase().includes(q) &&
        !l.sellerNickname.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    const sorted = [...filtered];
    if (sortBy === "price_desc") {
      sorted.sort((a, b) => b.price - a.price || b.createdAt.localeCompare(a.createdAt));
    } else if (sortBy === "newest") {
      sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } else {
      sorted.sort((a, b) => a.price - b.price || b.createdAt.localeCompare(a.createdAt));
    }
    return sorted;
  }, [listings, searchQuery, typeFilter, rarityFilter, sortBy]);

  const myEmail = (me?.email || "").trim().toLowerCase();
  const myListings = useMemo(
    () => (myEmail ? listings.filter((l) => l.sellerEmail.toLowerCase() === myEmail) : []),
    [listings, myEmail]
  );

  const sellableCount = useMemo(
    () => (me?.inventory ?? []).filter((i) => i.status === "owned" && i.isTradeable).length,
    [me]
  );

  async function handleConfirmBuy() {
    if (!token || !buyCandidate) return;
    setBusyId(`buy:${buyCandidate.id}`);
    try {
      const res = await fetch("/api/market/buy", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ listingId: buyCandidate.id }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Не удалось купить лот");
      }
      message.success(
        `Куплено «${buyCandidate.displayName}» за ${formatKc(buyCandidate.price)}!`
      );
      setBuyCandidate(null);
      await loadMarketData(token);
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Ошибка покупки");
    } finally {
      setBusyId("");
    }
  }

  async function handleCancelListing(listing: MarketListingDto) {
    if (!token) return;
    setBusyId(`cancel:${listing.id}`);
    try {
      const res = await fetch("/api/market/cancel", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ listingId: listing.id }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Не удалось снять лот");
      }
      message.success(`Лот «${listing.displayName}» снят с продажи.`);
      await loadMarketData(token);
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Ошибка снятия лота");
    } finally {
      setBusyId("");
    }
  }

  const dealColumns: ColumnsType<MarketDealHistoryDto> = [
    {
      title: "Дата",
      key: "date",
      width: 165,
      render: (_, row) => (
        <span style={{ fontSize: 12 }}>
          {new Date(row.soldAt || row.createdAt).toLocaleString()}
        </span>
      ),
    },
    {
      title: "Операция",
      dataIndex: "role",
      key: "role",
      width: 115,
      render: (r: "buyer" | "seller") => (
        <Tag color={r === "buyer" ? "cyan" : "green"}>
          {r === "buyer" ? "Покупка" : "Продажа"}
        </Tag>
      ),
    },
    {
      title: "Предмет",
      key: "item",
      render: (_, row) => {
        const rMeta = RARITY_META[row.rarity] ?? RARITY_META.common;
        return (
          <Space size={6}>
            <Tag color={rMeta.color} style={{ margin: 0 }}>
              {rMeta.label.toUpperCase()}
            </Tag>
            <strong>{row.displayName}</strong>
          </Space>
        );
      },
    },
    {
      title: "Контрагент",
      key: "partner",
      render: (_, row) =>
        row.role === "buyer"
          ? row.sellerNickname || row.sellerEmail
          : row.buyerNickname || row.buyerEmail || "—",
    },
    {
      title: "Сумма",
      key: "amount",
      align: "right",
      width: 170,
      render: (_, row) =>
        row.role === "buyer" ? (
          <strong style={{ color: "#EF4444" }}>-{formatKc(row.price)}</strong>
        ) : (
          <Space direction="vertical" size={0} style={{ textAlign: "right" }}>
            <strong style={{ color: "#10B981" }}>+{formatKc(row.sellerPayout)}</strong>
            <Typography.Text type="secondary" style={{ fontSize: 11 }}>
              цена {formatKc(row.price)} (-{row.feePercent}%)
            </Typography.Text>
          </Space>
        ),
    },
  ];

  const tradeColumns: ColumnsType<TradeHistoryDto> = [
    {
      title: "Дата",
      dataIndex: "createdAt",
      key: "createdAt",
      width: 165,
      render: (v: string) => <span style={{ fontSize: 12 }}>{new Date(v).toLocaleString()}</span>,
    },
    {
      title: "Партнёр",
      key: "partner",
      width: 160,
      render: (_, row) => {
        const isA = row.playerAEmail.toLowerCase() === myEmail;
        return <strong>{isA ? row.playerBNickname : row.playerANickname}</strong>;
      },
    },
    {
      title: "Вы отдали",
      key: "gave",
      render: (_, row) => {
        const isA = row.playerAEmail.toLowerCase() === myEmail;
        const coins = isA ? row.playerACoins : row.playerBCoins;
        const items = isA ? row.playerAItems : row.playerBItems;
        return (
          <Space wrap size={4}>
            {coins > 0 ? <Tag color="gold">{formatKc(coins)}</Tag> : null}
            {items.map((it) => (
              <Tag key={it.id} color={(RARITY_META[it.rarity] ?? RARITY_META.common).color}>
                {it.displayName}
              </Tag>
            ))}
            {coins === 0 && items.length === 0 ? <Tag>Ничего</Tag> : null}
          </Space>
        );
      },
    },
    {
      title: "Вы получили",
      key: "received",
      render: (_, row) => {
        const isA = row.playerAEmail.toLowerCase() === myEmail;
        const coins = isA ? row.playerBCoins : row.playerACoins;
        const items = isA ? row.playerBItems : row.playerAItems;
        return (
          <Space wrap size={4}>
            {coins > 0 ? <Tag color="green">+{formatKc(coins)}</Tag> : null}
            {items.map((it) => (
              <Tag key={it.id} color={(RARITY_META[it.rarity] ?? RARITY_META.common).color}>
                {it.displayName}
              </Tag>
            ))}
            {coins === 0 && items.length === 0 ? <Tag>Ничего</Tag> : null}
          </Space>
        );
      },
    },
  ];

  if (loading) {
    return (
      <>
        <MobileNav isSignedIn={false} />
        <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
          <Spin size="large" tip="Загрузка маркетплейса Kaplao..." />
        </main>
      </>
    );
  }

  return (
    <>
      <MobileNav
        isSignedIn={Boolean(me)}
        nickname={me?.nickname}
        isSuperAdmin={me?.isAdmin}
        balance={me?.balance ?? null}
      />
      <main
        style={{
          minHeight: "100vh",
          padding: "20px 16px 48px",
          maxWidth: 1140,
          margin: "0 auto",
        }}
      >
        <Space direction="vertical" size="large" style={{ width: "100%" }}>
          {error ? <Alert type="error" message={error} showIcon /> : null}

          {/* Hero Bar */}
          <Card
            style={{
              background:
                "linear-gradient(135deg, rgba(15, 23, 42, 0.96) 0%, rgba(17, 24, 39, 0.94) 55%, rgba(14, 116, 144, 0.88) 100%)",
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
                <Space align="center" size={10} wrap>
                  <Typography.Title level={2} style={{ margin: 0, color: "#F8FAFC" }}>
                    ⚖️ Маркетплейс Kaplao
                  </Typography.Title>
                  {me ? <Tag color="cyan">{me.nickname}</Tag> : <Tag>Гость</Tag>}
                </Space>
                <div style={{ marginTop: 6, color: "rgba(226, 232, 240, 0.8)", fontSize: 13 }}>
                  Покупайте и продавайте скины и пресеты ников между игроками · Комиссия{" "}
                  <b>{marketSettings.feePercent}%</b> · Мин. цена{" "}
                  <b>{formatKc(marketSettings.minPrice)}</b>
                </div>
              </div>

              <Space size="middle" wrap align="center">
                {me ? (
                  <>
                    <Statistic
                      title={
                        <span style={{ color: "rgba(226,232,240,0.72)" }}>Ваш баланс</span>
                      }
                      value={me.balance}
                      formatter={(v) => formatKc(Number(v))}
                      valueStyle={{ color: "#FBBF24", fontWeight: 800, fontSize: 26 }}
                    />
                    <Button
                      type="primary"
                      size="large"
                      icon={<PlusCircleOutlined />}
                      onClick={() => setSellOpen(true)}
                    >
                      Продать предмет{sellableCount > 0 ? ` (${sellableCount})` : ""}
                    </Button>
                  </>
                ) : (
                  <Link href="/login">
                    <Button type="primary" size="large">
                      Войти для торговли
                    </Button>
                  </Link>
                )}

                <Link href="/shop">
                  <Button
                    icon={<ShopOutlined />}
                    ghost
                    style={{ color: "#E2E8F0", borderColor: "rgba(226,232,240,0.35)" }}
                  >
                    Магазин
                  </Button>
                </Link>
                <Button
                  icon={<ReloadOutlined />}
                  onClick={() => void loadMarketData(token)}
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
              defaultActiveKey="browse"
              items={[
                {
                  key: "browse",
                  label: (
                    <span>
                      <ShoppingOutlined /> Все лоты ({listings.length})
                    </span>
                  ),
                  children: (
                    <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                      {/* Filters Bar */}
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 12,
                        }}
                      >
                        <Space wrap>
                          <Radio.Group
                            value={typeFilter}
                            onChange={(e) => setTypeFilter(e.target.value)}
                            buttonStyle="solid"
                          >
                            <Radio.Button value="all">Все</Radio.Button>
                            <Radio.Button value="skin">Скины</Radio.Button>
                            <Radio.Button value="nickname_preset">Пресеты ников</Radio.Button>
                          </Radio.Group>

                          <Select
                            value={rarityFilter}
                            style={{ width: 150 }}
                            onChange={setRarityFilter}
                            options={[
                              { value: "all", label: "Все редкости" },
                              { value: "common", label: "Common" },
                              { value: "rare", label: "Rare" },
                              { value: "epic", label: "Epic" },
                              { value: "legendary", label: "Legendary" },
                              { value: "mythic", label: "Mythic" },
                            ]}
                          />

                          <Select
                            value={sortBy}
                            style={{ width: 175 }}
                            onChange={setSortBy}
                            options={[
                              { value: "price_asc", label: "Сначала дешевле" },
                              { value: "price_desc", label: "Сначала дороже" },
                              { value: "newest", label: "Сначала новые" },
                            ]}
                          />
                        </Space>

                        <Input.Search
                          allowClear
                          placeholder="Поиск предмета или продавца..."
                          style={{ width: 260, maxWidth: "100%" }}
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                        />
                      </div>

                      {filteredListings.length === 0 ? (
                        <Empty description="Активных лотов по выбранным фильтрам пока нет." />
                      ) : (
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(auto-fill, minmax(268px, 1fr))",
                            gap: 16,
                          }}
                        >
                          {filteredListings.map((listing) => {
                            const rMeta = RARITY_META[listing.rarity] ?? RARITY_META.common;
                            const stats = priceStatsByItemId[listing.itemId];
                            const isMine =
                              Boolean(myEmail) && listing.sellerEmail.toLowerCase() === myEmail;
                            const canAfford = me ? me.balance >= listing.price : false;
                            const isBusy =
                              busyId === `buy:${listing.id}` ||
                              busyId === `cancel:${listing.id}`;

                            return (
                              <Card
                                key={listing.id}
                                size="small"
                                style={{
                                  border: `1.5px solid ${isMine ? "#38BDF8" : rMeta.border}`,
                                  background: rMeta.bg,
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
                                    <Tag
                                      color={listing.itemType === "skin" ? "cyan" : "purple"}
                                      style={{ margin: 0 }}
                                    >
                                      {listing.itemType === "skin" ? "Скин" : "Пресет ника"}
                                    </Tag>
                                  </div>

                                  <div>
                                    <Typography.Title level={5} style={{ margin: "2px 0" }}>
                                      {listing.displayName}
                                    </Typography.Title>
                                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                      Продавец: <b>{listing.sellerNickname || "Игрок"}</b>
                                      {isMine ? " (Вы)" : ""}
                                    </Typography.Text>
                                  </div>

                                  {listing.itemType === "nickname_preset" ? (
                                    <div
                                      style={{
                                        padding: "8px 10px",
                                        borderRadius: 8,
                                        background: "rgba(15, 23, 42, 0.85)",
                                        textAlign: "center",
                                      }}
                                    >
                                      {renderPresetPreview(
                                        me?.nickname || "Player",
                                        listing.targetKey,
                                        presetStyles
                                      )}
                                    </div>
                                  ) : null}

                                  <div
                                    style={{
                                      fontSize: 11,
                                      color: "#94A3B8",
                                      background: "rgba(15, 23, 42, 0.45)",
                                      borderRadius: 6,
                                      padding: "4px 8px",
                                    }}
                                  >
                                    Мин:{" "}
                                    <b>
                                      {stats?.floorPrice !== null && stats?.floorPrice !== undefined
                                        ? formatKc(stats.floorPrice)
                                        : "—"}
                                    </b>{" "}
                                    • Средняя:{" "}
                                    <b>
                                      {stats?.avgSoldPrice !== null &&
                                      stats?.avgSoldPrice !== undefined
                                        ? formatKc(stats.avgSoldPrice)
                                        : "—"}
                                    </b>
                                  </div>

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
                                      🪙 {formatKc(listing.price)}
                                    </span>

                                    {isMine ? (
                                      <Popconfirm
                                        title={`Снять лот «${listing.displayName}»?`}
                                        okText="Снять"
                                        cancelText="Отмена"
                                        onConfirm={() => handleCancelListing(listing)}
                                      >
                                        <Button danger loading={isBusy}>
                                          Снять с продажи
                                        </Button>
                                      </Popconfirm>
                                    ) : me ? (
                                      <Button
                                        type="primary"
                                        disabled={!canAfford || isBusy}
                                        loading={isBusy}
                                        onClick={() => setBuyCandidate(listing)}
                                      >
                                        {canAfford ? "Купить" : "Мало KC"}
                                      </Button>
                                    ) : (
                                      <Link href="/login">
                                        <Button type="primary" ghost>
                                          Войти
                                        </Button>
                                      </Link>
                                    )}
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
                  key: "mine",
                  label: (
                    <span>
                      <TagOutlined /> Мои лоты ({myListings.length})
                    </span>
                  ),
                  children: !me ? (
                    <Alert
                      type="info"
                      showIcon
                      message="Войдите в аккаунт Kaplao, чтобы управлять своими лотами."
                    />
                  ) : (
                    <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: 8,
                        }}
                      >
                        <Typography.Text type="secondary">
                          Активно лотов: {myListings.length} / {marketSettings.maxListingsPerPlayer}
                        </Typography.Text>
                        <Button
                          type="primary"
                          icon={<PlusCircleOutlined />}
                          onClick={() => setSellOpen(true)}
                        >
                          Выставить предмет
                        </Button>
                      </div>

                      {myListings.length === 0 ? (
                        <Empty description="У вас пока нет активных лотов на маркетплейсе." />
                      ) : (
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(auto-fill, minmax(268px, 1fr))",
                            gap: 16,
                          }}
                        >
                          {myListings.map((listing) => {
                            const rMeta = RARITY_META[listing.rarity] ?? RARITY_META.common;
                            return (
                              <Card
                                key={listing.id}
                                size="small"
                                style={{
                                  border: `1.5px solid ${rMeta.border}`,
                                  background: rMeta.bg,
                                }}
                              >
                                <Space direction="vertical" size={8} style={{ width: "100%" }}>
                                  <Space style={{ justifyContent: "space-between", width: "100%" }}>
                                    <Tag color={rMeta.color} style={{ margin: 0 }}>
                                      {rMeta.label.toUpperCase()}
                                    </Tag>
                                    <Tag color="gold" style={{ margin: 0 }}>
                                      АКТИВЕН
                                    </Tag>
                                  </Space>

                                  <Typography.Title level={5} style={{ margin: "2px 0" }}>
                                    {listing.displayName}
                                  </Typography.Title>

                                  <div style={{ fontSize: 13 }}>
                                    Цена: <b style={{ color: "#F59E0B" }}>{formatKc(listing.price)}</b>
                                    <br />
                                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                      К выплате (-{listing.feePercent}%):{" "}
                                      <b style={{ color: "#34D399" }}>
                                        {formatKc(listing.sellerPayout)}
                                      </b>
                                    </Typography.Text>
                                  </div>

                                  <Popconfirm
                                    title={`Снять лот «${listing.displayName}»?`}
                                    description="Предмет сразу вернётся в ваш инвентарь."
                                    okText="Снять"
                                    cancelText="Отмена"
                                    onConfirm={() => handleCancelListing(listing)}
                                  >
                                    <Button
                                      block
                                      danger
                                      loading={busyId === `cancel:${listing.id}`}
                                    >
                                      Снять с продажи
                                    </Button>
                                  </Popconfirm>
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
                  key: "history",
                  label: (
                    <span>
                      <HistoryOutlined /> История сделок ({marketDeals.length + trades.length})
                    </span>
                  ),
                  children: !me ? (
                    <Alert
                      type="info"
                      showIcon
                      message="Войдите в аккаунт Kaplao, чтобы просмотреть историю сделок."
                    />
                  ) : (
                    <Space direction="vertical" size="large" style={{ width: "100%" }}>
                      <Card size="small" title={`Сделки на маркетплейсе (${marketDeals.length})`}>
                        <Table
                          rowKey="id"
                          size="small"
                          dataSource={marketDeals}
                          columns={dealColumns}
                          pagination={{ pageSize: 10 }}
                          scroll={{ x: 640 }}
                          locale={{ emptyText: "Сделок на маркетплейсе пока нет" }}
                        />
                      </Card>

                      <Card size="small" title={`P2P Трейды в игре (${trades.length})`}>
                        <Table
                          rowKey="id"
                          size="small"
                          dataSource={trades}
                          columns={tradeColumns}
                          pagination={{ pageSize: 10 }}
                          scroll={{ x: 640 }}
                          locale={{ emptyText: "Обменов между игроками пока нет" }}
                        />
                      </Card>
                    </Space>
                  ),
                },
              ]}
            />
          </Card>
        </Space>
      </main>

      {/* Buy Confirmation Modal */}
      <Modal
        open={Boolean(buyCandidate)}
        title="Подтверждение покупки на маркетплейсе"
        onCancel={() => setBuyCandidate(null)}
        onOk={handleConfirmBuy}
        okText={buyCandidate ? `Купить за ${formatKc(buyCandidate.price)}` : "Купить"}
        cancelText="Отмена"
        confirmLoading={Boolean(buyCandidate && busyId === `buy:${buyCandidate.id}`)}
      >
        {buyCandidate && me ? (
          <Space direction="vertical" size="middle" style={{ width: "100%" }}>
            <div>
              <Typography.Text type="secondary">Вы покупаете предмет:</Typography.Text>
              <Typography.Title level={4} style={{ margin: "4px 0" }}>
                {buyCandidate.displayName}
              </Typography.Title>
              <Tag color={(RARITY_META[buyCandidate.rarity] ?? RARITY_META.common).color}>
                {buyCandidate.rarity.toUpperCase()}
              </Tag>
              <Tag color={buyCandidate.itemType === "skin" ? "cyan" : "purple"}>
                {buyCandidate.itemType === "skin" ? "Скин" : "Пресет ника"}
              </Tag>
            </div>

            <div
              style={{
                padding: 12,
                borderRadius: 8,
                background: "rgba(15, 23, 42, 0.72)",
                border: "1px solid rgba(56, 189, 248, 0.3)",
              }}
            >
              <div>
                Продавец: <b>{buyCandidate.sellerNickname || buyCandidate.sellerEmail}</b>
              </div>
              <div>
                Цена лота: <b style={{ color: "#F59E0B" }}>{formatKc(buyCandidate.price)}</b>
              </div>
              <div>
                Ваш баланс: <b>{formatKc(me.balance)}</b> →{" "}
                <b style={{ color: "#34D399" }}>
                  {formatKc(Math.max(0, me.balance - buyCandidate.price))}
                </b>
              </div>
            </div>
          </Space>
        ) : null}
      </Modal>

      {/* Sell Item Modal */}
      {me ? (
        <SellMarketItemModal
          open={sellOpen}
          token={token}
          inventory={me.inventory}
          equippedNicknamePreset={me.equippedNicknamePreset}
          marketSettings={marketSettings}
          priceStatsByItemId={priceStatsByItemId}
          onClose={() => setSellOpen(false)}
          onSuccess={() => {
            setSellOpen(false);
            void loadMarketData(token);
          }}
        />
      ) : null}
    </>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
  message,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { ReloadOutlined, PlusOutlined, EditOutlined, DeleteOutlined } from "@ant-design/icons";

type ItemRarity = "common" | "rare" | "epic" | "legendary" | "mythic";
type ItemType = "skin" | "nickname_preset";

type CatalogItem = {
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

type EconomySettings = {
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
};

type AdminMarketListingRow = {
  id: string;
  inventoryItemId: string;
  itemId: string;
  displayName: string;
  itemType: ItemType;
  rarity: ItemRarity;
  sellerEmail: string;
  sellerNickname: string;
  price: number;
  feePercent: number;
  feeAmount: number;
  sellerPayout: number;
  createdAt: string;
};

type AdminTradeItemSummary = {
  id: string;
  itemId: string;
  displayName: string;
  rarity: ItemRarity;
};

type AdminTradeHistoryRow = {
  id: string;
  playerAEmail: string;
  playerANickname: string;
  playerBEmail: string;
  playerBNickname: string;
  playerACoins: number;
  playerBCoins: number;
  playerAItems: AdminTradeItemSummary[];
  playerBItems: AdminTradeItemSummary[];
  createdAt: string;
};

type TxRow = {
  id: string;
  email: string;
  amount: number;
  balanceAfter: number;
  txType: string;
  referenceId?: string;
  description: string;
  createdAt: string;
};

type PlayerBalanceRow = {
  email: string;
  nickname: string;
  verified: boolean;
  balance: number;
  totalEarned: number;
  totalSpent: number;
};

type PlayerInventoryItem = {
  id: string;
  ownerEmail: string;
  itemId: string;
  itemType: ItemType;
  targetKey: string;
  displayName: string;
  description: string;
  rarity: ItemRarity;
  shopPrice: number | null;
  status: "owned" | "listed" | "in_trade";
  isTradeable: boolean;
  acquiredVia: "shop" | "admin" | "market" | "trade" | "reward";
  acquiredAt: string;
};

type EconomyTabProps = {
  token: string;
};

const RARITY_COLORS: Record<ItemRarity, string> = {
  common: "default",
  rare: "cyan",
  epic: "purple",
  legendary: "gold",
  mythic: "red",
};

const TX_TYPE_OPTIONS = [
  { value: "", label: "Все типы" },
  { value: "daily", label: "daily" },
  { value: "social", label: "social" },
  { value: "playtime", label: "playtime" },
  { value: "script_reward", label: "script_reward" },
  { value: "shop_buy", label: "shop_buy" },
  { value: "admin_grant", label: "admin_grant" },
  { value: "admin_deduct", label: "admin_deduct" },
  { value: "market_buy", label: "market_buy" },
  { value: "market_sell", label: "market_sell" },
  { value: "trade", label: "trade" },
];

export function EconomyTab({ token }: EconomyTabProps) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [players, setPlayers] = useState<PlayerBalanceRow[]>([]);
  const [transactions, setTransactions] = useState<TxRow[]>([]);
  const [marketListings, setMarketListings] = useState<AdminMarketListingRow[]>([]);
  const [tradeHistory, setTradeHistory] = useState<AdminTradeHistoryRow[]>([]);
  const [skinOptions, setSkinOptions] = useState<Array<{ value: string; label: string }>>([]);
  const [presetOptions, setPresetOptions] = useState<string[]>([]);

  // Create item form
  const [newItemType, setNewItemType] = useState<ItemType>("nickname_preset");
  const [newTargetKey, setNewTargetKey] = useState("");
  const [newDisplayName, setNewDisplayName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newRarity, setNewRarity] = useState<ItemRarity>("rare");
  const [newPrice, setNewPrice] = useState<number | null>(250);
  const [newInShop, setNewInShop] = useState(true);
  const [newTradeable, setNewTradeable] = useState(true);
  const [newSortOrder, setNewSortOrder] = useState(100);

  // Edit catalog modal
  const [editingItem, setEditingItem] = useState<CatalogItem | null>(null);
  const [editDisplayName, setEditDisplayName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editRarity, setEditRarity] = useState<ItemRarity>("common");
  const [editPrice, setEditPrice] = useState<number | null>(null);
  const [editInShop, setEditInShop] = useState(false);
  const [editTradeable, setEditTradeable] = useState(true);
  const [editSortOrder, setEditSortOrder] = useState(100);

  // Player grant form & inventory
  const [selectedPlayerEmail, setSelectedPlayerEmail] = useState("");
  const [playerInventory, setPlayerInventory] = useState<PlayerInventoryItem[]>([]);
  const [playerInventoryLoading, setPlayerInventoryLoading] = useState(false);
  const [adjustAmount, setAdjustAmount] = useState<number>(100);
  const [adjustReason, setAdjustReason] = useState("");
  const [grantItemId, setGrantItemId] = useState("");

  // Settings form
  const [settingsForm] = Form.useForm<EconomySettings>();
  const [settingsPreview, setSettingsPreview] = useState<EconomySettings | null>(null);

  // Log filters
  const [txEmailFilter, setTxEmailFilter] = useState("");
  const [txTypeFilter, setTxTypeFilter] = useState("");

  const loadData = useCallback(
    async (
      emailFilter = txEmailFilter,
      txType = txTypeFilter,
      playerEmail = selectedPlayerEmail
    ) => {
      if (!token) return;
      setLoading(true);
      try {
        const params = new URLSearchParams({ limit: "100" });
        if (emailFilter.trim()) params.set("email", emailFilter.trim().toLowerCase());
        if (txType) params.set("txType", txType);
        if (playerEmail.trim()) params.set("playerEmail", playerEmail.trim().toLowerCase());

        const res = await fetch(`/api/admin/economy?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || "Failed to load economy data");
        }
        setCatalog(data.catalog ?? []);
        setPlayers(data.players ?? []);
        setTransactions(data.transactions ?? []);
        setMarketListings(data.marketListings ?? []);
        setTradeHistory(data.tradeHistory ?? []);
        setSkinOptions(data.skinOptions ?? []);
        setPresetOptions(data.presetOptions ?? []);
        if (playerEmail.trim()) {
          setPlayerInventory(data.playerInventory ?? []);
        } else {
          setPlayerInventory([]);
        }
        if (data.settings) {
          settingsForm.setFieldsValue(data.settings);
          setSettingsPreview(data.settings);
        }
      } catch (err) {
        message.error(err instanceof Error ? err.message : "Failed to load economy data");
      } finally {
        setLoading(false);
      }
    },
    [token, settingsForm, txEmailFilter, txTypeFilter, selectedPlayerEmail]
  );

  const loadPlayerInventory = useCallback(
    async (email: string) => {
      const clean = email.trim().toLowerCase();
      if (!token || !clean) {
        setPlayerInventory([]);
        return;
      }
      setPlayerInventoryLoading(true);
      try {
        const params = new URLSearchParams({ limit: "1", playerEmail: clean });
        const res = await fetch(`/api/admin/economy?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || "Failed to load player inventory");
        }
        setPlayerInventory(data.playerInventory ?? []);
      } catch (err) {
        message.error(err instanceof Error ? err.message : "Не удалось загрузить инвентарь игрока");
        setPlayerInventory([]);
      } finally {
        setPlayerInventoryLoading(false);
      }
    },
    [token]
  );

  useEffect(() => {
    void loadData("", "", "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    void loadPlayerInventory(selectedPlayerEmail);
  }, [selectedPlayerEmail, loadPlayerInventory]);

  const targetKeyOptions = useMemo(() => {
    if (newItemType === "skin") return skinOptions;
    return presetOptions.map((name) => ({ value: name, label: name }));
  }, [newItemType, skinOptions, presetOptions]);

  async function onCreateItem() {
    if (saving) return;
    if (!newTargetKey.trim()) {
      message.warning("Выберите скин или пресет ника.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/admin/economy", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "create_item",
          itemType: newItemType,
          targetKey: newTargetKey,
          displayName: newDisplayName.trim() || newTargetKey,
          description: newDescription.trim(),
          rarity: newRarity,
          shopPrice: newPrice,
          isAvailableInShop: newInShop,
          isTradeable: newTradeable,
          sortOrder: newSortOrder,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to create catalog item");
      message.success(`Товар "${data.item?.displayName ?? (newDisplayName.trim() || newTargetKey)}" добавлен в каталог.`);
      setNewDisplayName("");
      setNewDescription("");
      setNewTargetKey("");
      await loadData();
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Ошибка создания товара");
    } finally {
      setSaving(false);
    }
  }

  async function onQuickPatchItem(item: CatalogItem, patch: Partial<CatalogItem>) {
    if (saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/economy", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "update_item", id: item.id, ...patch }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to update item");
      message.success(`Обновлено: ${item.displayName}`);
      await loadData();
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Ошибка обновления");
    } finally {
      setSaving(false);
    }
  }

  function openEditModal(item: CatalogItem) {
    setEditingItem(item);
    setEditDisplayName(item.displayName ?? "");
    setEditDescription(item.description ?? "");
    setEditRarity(item.rarity);
    setEditPrice(item.shopPrice);
    setEditInShop(item.isAvailableInShop);
    setEditTradeable(item.isTradeable);
    setEditSortOrder(item.sortOrder);
  }

  async function onSaveEditModal() {
    if (saving || !editingItem) return;
    await onQuickPatchItem(editingItem, {
      displayName: editDisplayName,
      description: editDescription,
      rarity: editRarity,
      shopPrice: editPrice,
      isAvailableInShop: editInShop,
      isTradeable: editTradeable,
      sortOrder: editSortOrder,
    });
    setEditingItem(null);
  }

  async function onDeleteItem(id: string) {
    if (saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/economy", {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to delete item");
      message.success("Товар удалён из каталога.");
      await loadData();
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Ошибка удаления");
    } finally {
      setSaving(false);
    }
  }

  async function onAdjustBalance() {
    if (saving) return;
    if (!selectedPlayerEmail.trim()) {
      message.warning("Выберите игрока.");
      return;
    }
    if (!adjustAmount || adjustAmount === 0) {
      message.warning("Укажите ненулевое количество KC.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/admin/economy", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "adjust_balance",
          email: selectedPlayerEmail,
          amount: adjustAmount,
          reason: adjustReason,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to adjust balance");
      message.success(
        `Баланс ${selectedPlayerEmail}: ${adjustAmount > 0 ? `+${adjustAmount}` : adjustAmount} KC → ${data.newBalance} KC`
      );
      setAdjustReason("");
      await loadData();
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Ошибка начисления");
    } finally {
      setSaving(false);
    }
  }

  async function onGrantItem() {
    if (saving) return;
    if (!selectedPlayerEmail.trim() || !grantItemId) {
      message.warning("Выберите игрока и предмет.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/admin/economy", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "grant_item",
          email: selectedPlayerEmail,
          itemId: grantItemId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to grant item");
      message.success(`Предмет "${data.item?.displayName ?? grantItemId}" выдан игроку ${selectedPlayerEmail}!`);
      await Promise.all([loadData(), loadPlayerInventory(selectedPlayerEmail)]);
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Ошибка выдачи предмета");
    } finally {
      setSaving(false);
    }
  }

  async function onRevokeInventoryItem(item: PlayerInventoryItem) {
    if (saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/economy", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "revoke_item",
          inventoryItemId: item.id,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Не удалось забрать предмет");
      message.success(
        data.unequippedPreset
          ? `Предмет "${item.displayName}" забран; экипированный пресет сброшен на 'none'.`
          : `Предмет "${item.displayName}" забран из инвентаря.`
      );
      await loadPlayerInventory(selectedPlayerEmail);
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Ошибка изъятия предмета");
    } finally {
      setSaving(false);
    }
  }

  async function onSaveSettings(values: EconomySettings) {
    if (saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/economy", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "update_settings",
          settings: values,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to update settings");
      setSettingsPreview(data.settings);
      message.success("Настройки экономики и маркетплейса сохранены!");
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Ошибка сохранения настроек");
    } finally {
      setSaving(false);
    }
  }

  async function onForceCancelListing(listingId: string) {
    if (saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/economy", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "force_cancel_listing",
          listingId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Не удалось снять лот");
      message.success("Лот снят администратором, предмет возвращён владельцу.");
      await loadData();
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Ошибка снятия лота");
    } finally {
      setSaving(false);
    }
  }

  const catalogColumns: ColumnsType<CatalogItem> = [
    {
      title: "Название",
      key: "name",
      render: (_, row) => (
        <Space direction="vertical" size={0}>
          <strong>{row.displayName}</strong>
          <Typography.Text type="secondary" style={{ fontSize: 11, fontFamily: "monospace" }}>
            {row.id}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: "Тип",
      dataIndex: "itemType",
      key: "itemType",
      width: 130,
      render: (t: ItemType) => (
        <Tag color={t === "skin" ? "cyan" : "purple"}>
          {t === "skin" ? "Скин" : "Пресет ника"}
        </Tag>
      ),
    },
    {
      title: "Редкость",
      dataIndex: "rarity",
      key: "rarity",
      width: 110,
      render: (r: ItemRarity) => <Tag color={RARITY_COLORS[r]}>{r.toUpperCase()}</Tag>,
    },
    {
      title: "Цена (KC)",
      dataIndex: "shopPrice",
      key: "shopPrice",
      width: 110,
      render: (p: number | null) => (p === null ? <Tag>Нет цены</Tag> : <strong>{p} KC</strong>),
    },
    {
      title: "В магазине",
      dataIndex: "isAvailableInShop",
      key: "inShop",
      width: 110,
      render: (val: boolean, row) => (
        <Switch
          checked={val}
          loading={saving}
          onChange={(checked) => onQuickPatchItem(row, { isAvailableInShop: checked })}
        />
      ),
    },
    {
      title: "Трейд/Маркет",
      dataIndex: "isTradeable",
      key: "tradeable",
      width: 120,
      render: (val: boolean, row) => (
        <Switch
          checked={val}
          loading={saving}
          onChange={(checked) => onQuickPatchItem(row, { isTradeable: checked })}
        />
      ),
    },
    {
      title: "Действия",
      key: "actions",
      width: 120,
      render: (_, row) => (
        <Space size="small">
          <Button size="small" icon={<EditOutlined />} onClick={() => openEditModal(row)} />
          <Popconfirm
            title={`Удалить "${row.displayName}"?`}
            description="Все экземпляры этого товара в инвентарях также будут удалены."
            onConfirm={() => onDeleteItem(row.id)}
          >
            <Button size="small" danger icon={<DeleteOutlined />} loading={saving} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const txColumns: ColumnsType<TxRow> = [
    {
      title: "Дата",
      dataIndex: "createdAt",
      key: "createdAt",
      width: 165,
      render: (v: string) => <span style={{ fontSize: 12 }}>{new Date(v).toLocaleString()}</span>,
    },
    {
      title: "Email",
      dataIndex: "email",
      key: "email",
      width: 210,
    },
    {
      title: "Тип",
      dataIndex: "txType",
      key: "txType",
      width: 125,
      render: (t: string) => <Tag color="blue">{t}</Tag>,
    },
    {
      title: "Сумма",
      dataIndex: "amount",
      key: "amount",
      width: 110,
      align: "right",
      render: (a: number) => (
        <strong style={{ color: a >= 0 ? "#10B981" : "#EF4444" }}>
          {a >= 0 ? `+${a}` : a} KC
        </strong>
      ),
    },
    {
      title: "После",
      dataIndex: "balanceAfter",
      key: "balanceAfter",
      width: 110,
      align: "right",
      render: (b: number) => <Tag color="gold">{b} KC</Tag>,
    },
    {
      title: "Описание",
      dataIndex: "description",
      key: "description",
    },
  ];

  const marketListingColumns: ColumnsType<AdminMarketListingRow> = [
    {
      title: "Лот",
      key: "item",
      render: (_, row) => (
        <Space direction="vertical" size={0}>
          <Space size={6}>
            <strong>{row.displayName}</strong>
            <Tag color={RARITY_COLORS[row.rarity]}>{row.rarity.toUpperCase()}</Tag>
          </Space>
          <Typography.Text type="secondary" style={{ fontSize: 11, fontFamily: "monospace" }}>
            {row.itemId}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: "Продавец",
      key: "seller",
      render: (_, row) => (
        <Space direction="vertical" size={0}>
          <span>{row.sellerNickname || "—"}</span>
          <Typography.Text type="secondary" style={{ fontSize: 11 }}>
            {row.sellerEmail}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: "Цена / Выплата",
      key: "price",
      width: 170,
      render: (_, row) => (
        <Space direction="vertical" size={0}>
          <strong style={{ color: "#F59E0B" }}>{row.price} KC</strong>
          <Typography.Text type="secondary" style={{ fontSize: 11 }}>
            Выплата: {row.sellerPayout} KC (-{row.feePercent}%)
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: "Выставлен",
      dataIndex: "createdAt",
      key: "createdAt",
      width: 160,
      render: (v: string) => <span style={{ fontSize: 12 }}>{new Date(v).toLocaleString()}</span>,
    },
    {
      title: "Действие",
      key: "actions",
      width: 140,
      render: (_, row) => (
        <Popconfirm
          title={`Снять лот "${row.displayName}"?`}
          description="Предмет вернётся в инвентарь продавца."
          okText="Снять"
          cancelText="Отмена"
          onConfirm={() => onForceCancelListing(row.id)}
        >
          <Button size="small" danger loading={saving}>
            Снять (Admin)
          </Button>
        </Popconfirm>
      ),
    },
  ];

  const tradeHistoryColumns: ColumnsType<AdminTradeHistoryRow> = [
    {
      title: "Дата",
      dataIndex: "createdAt",
      key: "createdAt",
      width: 160,
      render: (v: string) => <span style={{ fontSize: 12 }}>{new Date(v).toLocaleString()}</span>,
    },
    {
      title: "Игрок A отдал",
      key: "playerA",
      render: (_, row) => (
        <Space direction="vertical" size={4}>
          <div>
            <strong>{row.playerANickname}</strong>{" "}
            <Typography.Text type="secondary" style={{ fontSize: 11 }}>
              ({row.playerAEmail})
            </Typography.Text>
          </div>
          <Space wrap size={4}>
            {row.playerACoins > 0 ? <Tag color="gold">{row.playerACoins} KC</Tag> : null}
            {row.playerAItems.map((it) => (
              <Tag key={it.id} color={RARITY_COLORS[it.rarity]}>
                {it.displayName}
              </Tag>
            ))}
            {row.playerACoins === 0 && row.playerAItems.length === 0 ? (
              <Tag>Ничего</Tag>
            ) : null}
          </Space>
        </Space>
      ),
    },
    {
      title: "Игрок B отдал",
      key: "playerB",
      render: (_, row) => (
        <Space direction="vertical" size={4}>
          <div>
            <strong>{row.playerBNickname}</strong>{" "}
            <Typography.Text type="secondary" style={{ fontSize: 11 }}>
              ({row.playerBEmail})
            </Typography.Text>
          </div>
          <Space wrap size={4}>
            {row.playerBCoins > 0 ? <Tag color="gold">{row.playerBCoins} KC</Tag> : null}
            {row.playerBItems.map((it) => (
              <Tag key={it.id} color={RARITY_COLORS[it.rarity]}>
                {it.displayName}
              </Tag>
            ))}
            {row.playerBCoins === 0 && row.playerBItems.length === 0 ? (
              <Tag>Ничего</Tag>
            ) : null}
          </Space>
        </Space>
      ),
    },
  ];

  const selectedPlayer = players.find((p) => p.email.toLowerCase() === selectedPlayerEmail.toLowerCase());

  const playerInventoryColumns: ColumnsType<PlayerInventoryItem> = [
    {
      title: "Предмет",
      key: "item",
      render: (_, row) => (
        <Space direction="vertical" size={0}>
          <Space size={6} wrap>
            <strong>{row.displayName}</strong>
            <Tag color={row.itemType === "skin" ? "cyan" : "purple"}>
              {row.itemType === "skin" ? "Скин" : "Пресет ника"}
            </Tag>
            <Tag color={RARITY_COLORS[row.rarity]}>{row.rarity.toUpperCase()}</Tag>
          </Space>
          <Typography.Text type="secondary" style={{ fontSize: 11, fontFamily: "monospace" }}>
            {row.itemId}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: "Статус",
      dataIndex: "status",
      key: "status",
      width: 110,
      render: (status: PlayerInventoryItem["status"]) => {
        const color = status === "owned" ? "green" : status === "listed" ? "orange" : "blue";
        return <Tag color={color}>{status}</Tag>;
      },
    },
    {
      title: "Источник / Дата",
      key: "acquired",
      width: 190,
      render: (_, row) => (
        <Space direction="vertical" size={0}>
          <Tag>{row.acquiredVia}</Tag>
          <Typography.Text type="secondary" style={{ fontSize: 11 }}>
            {new Date(row.acquiredAt).toLocaleString()}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: "UUID",
      dataIndex: "id",
      key: "id",
      width: 245,
      render: (id: string) => (
        <Typography.Text copyable style={{ fontSize: 11, fontFamily: "monospace" }}>
          {id}
        </Typography.Text>
      ),
    },
    {
      title: "Действие",
      key: "actions",
      width: 130,
      render: (_, row) =>
        row.status === "owned" ? (
          <Popconfirm
            title={`Забрать "${row.displayName}"?`}
            description="Экземпляр будет удалён из инвентаря. Если это последний такой пресет ника, он автоматически снимется с игрока."
            okText="Забрать"
            cancelText="Отмена"
            okButtonProps={{ danger: true }}
            onConfirm={() => onRevokeInventoryItem(row)}
          >
            <Button size="small" danger icon={<DeleteOutlined />} loading={saving}>
              Забрать
            </Button>
          </Popconfirm>
        ) : (
          <Button
            size="small"
            disabled
            title={
              row.status === "listed"
                ? "Сначала снимите лот во вкладке «Маркетплейс и Трейды»"
                : "Предмет сейчас заблокирован в трейде"
            }
          >
            Забрать
          </Button>
        ),
    },
  ];

  return (
    <Space direction="vertical" size="middle" style={{ width: "100%" }}>
      <Alert
        type="info"
        showIcon
        message="Экономика KapCoins (KC), Каталог, Инвентарь и Награды"
        description="Все списания, покупки и награды выполняются атомарно в PostgreSQL (FOR UPDATE) с записью в журнал транзакций."
      />

      <Tabs
        type="card"
        items={[
          {
            key: "catalog",
            label: `Каталог товаров (${catalog.length})`,
            children: (
              <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                <Card size="small" title="Добавить товар в каталог">
                  <Space direction="vertical" size="small" style={{ width: "100%" }}>
                    <Space wrap style={{ width: "100%" }}>
                      <Select<ItemType>
                        value={newItemType}
                        style={{ width: 170 }}
                        onChange={(val) => {
                          setNewItemType(val);
                          setNewTargetKey("");
                          setNewDisplayName("");
                        }}
                        options={[
                          { value: "nickname_preset", label: "Пресет ника" },
                          { value: "skin", label: "Скин раннера" },
                        ]}
                      />
                      <Select
                        showSearch
                        style={{ width: 240 }}
                        placeholder={
                          newItemType === "skin" ? "Выберите скин..." : "Выберите пресет ника..."
                        }
                        value={newTargetKey || undefined}
                        onChange={(val) => {
                          setNewTargetKey(val);
                          if (!newDisplayName) {
                            const opt = targetKeyOptions.find((o) => o.value === val);
                            setNewDisplayName(opt ? opt.label.replace(/\s*\(.*\)$/, "") : val);
                          }
                        }}
                        options={targetKeyOptions}
                      />
                      <Input
                        style={{ width: 200 }}
                        placeholder="Название в магазине"
                        value={newDisplayName}
                        onChange={(e) => setNewDisplayName(e.target.value)}
                      />
                      <Select<ItemRarity>
                        value={newRarity}
                        style={{ width: 135 }}
                        onChange={setNewRarity}
                        options={[
                          { value: "common", label: "Common" },
                          { value: "rare", label: "Rare" },
                          { value: "epic", label: "Epic" },
                          { value: "legendary", label: "Legendary" },
                          { value: "mythic", label: "Mythic" },
                        ]}
                      />
                      <InputNumber
                        min={0}
                        style={{ width: 130 }}
                        placeholder="Цена KC"
                        value={newPrice}
                        onChange={(v) => setNewPrice(v)}
                        addonAfter="KC"
                      />
                      <InputNumber
                        style={{ width: 110 }}
                        placeholder="Sort"
                        value={newSortOrder}
                        onChange={(v) => setNewSortOrder(Number(v ?? 100))}
                      />
                    </Space>
                    <Space wrap align="center" style={{ width: "100%", justifyContent: "space-between" }}>
                      <Input
                        style={{ width: 420, maxWidth: "100%" }}
                        placeholder="Описание товара..."
                        value={newDescription}
                        onChange={(e) => setNewDescription(e.target.value)}
                      />
                      <Space wrap>
                        <Space>
                          <span>В магазине:</span>
                          <Switch checked={newInShop} onChange={setNewInShop} />
                        </Space>
                        <Space>
                          <span>Трейд:</span>
                          <Switch checked={newTradeable} onChange={setNewTradeable} />
                        </Space>
                        <Button
                          type="primary"
                          icon={<PlusOutlined />}
                          loading={saving}
                          onClick={onCreateItem}
                        >
                          Добавить
                        </Button>
                      </Space>
                    </Space>
                  </Space>
                </Card>

                <Table
                  rowKey="id"
                  size="small"
                  loading={loading}
                  dataSource={catalog}
                  columns={catalogColumns}
                  pagination={{ pageSize: 15 }}
                  scroll={{ x: 820 }}
                />
              </Space>
            ),
          },
          {
            key: "players",
            label: "Выдача игрокам",
            children: (
              <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                <Card size="small" title="Выбор игрока">
                  <Space direction="vertical" size="small" style={{ width: "100%" }}>
                    <Select
                      showSearch
                      allowClear
                      style={{ width: "100%", maxWidth: 520 }}
                      placeholder="Поиск игрока по нику или email..."
                      value={selectedPlayerEmail || undefined}
                      onChange={(val) => setSelectedPlayerEmail(val || "")}
                      optionFilterProp="label"
                      options={players.map((p) => ({
                        value: p.email,
                        label: `${p.nickname} (${p.email}) — ${p.balance.toLocaleString("ru-RU")} KC`,
                      }))}
                    />
                    {selectedPlayer ? (
                      <Space wrap>
                        <Tag color="blue">{selectedPlayer.nickname}</Tag>
                        <Tag>{selectedPlayer.email}</Tag>
                        <Tag color="gold">Баланс: {selectedPlayer.balance.toLocaleString("ru-RU")} KC</Tag>
                        <Tag color="green">Заработано: {selectedPlayer.totalEarned} KC</Tag>
                        <Tag color="volcano">Потрачено: {selectedPlayer.totalSpent} KC</Tag>
                      </Space>
                    ) : null}
                  </Space>
                </Card>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16 }}>
                  <Card size="small" title="Выдать / Списать KapCoins">
                    <Space direction="vertical" size="small" style={{ width: "100%" }}>
                      <Space wrap>
                        <InputNumber
                          value={adjustAmount}
                          onChange={(v) => setAdjustAmount(Number(v ?? 0))}
                          style={{ width: 160 }}
                          addonAfter="KC"
                        />
                        <Button size="small" onClick={() => setAdjustAmount(100)}>+100</Button>
                        <Button size="small" onClick={() => setAdjustAmount(500)}>+500</Button>
                        <Button size="small" onClick={() => setAdjustAmount(1000)}>+1000</Button>
                        <Button size="small" danger onClick={() => setAdjustAmount(-100)}>-100</Button>
                      </Space>
                      <Input
                        placeholder="Причина (например: Победа в ивенте)"
                        value={adjustReason}
                        onChange={(e) => setAdjustReason(e.target.value)}
                      />
                      <Button
                        type="primary"
                        loading={saving}
                        disabled={!selectedPlayerEmail}
                        onClick={onAdjustBalance}
                      >
                        Применить изменение баланса
                      </Button>
                    </Space>
                  </Card>

                  <Card size="small" title="Выдать предмет в инвентарь">
                    <Space direction="vertical" size="small" style={{ width: "100%" }}>
                      <Select
                        showSearch
                        style={{ width: "100%" }}
                        placeholder="Выберите предмет из каталога..."
                        value={grantItemId || undefined}
                        onChange={setGrantItemId}
                        optionFilterProp="label"
                        options={catalog.map((c) => ({
                          value: c.id,
                          label: `${c.displayName} [${c.itemType} / ${c.rarity}]`,
                        }))}
                      />
                      <Button
                        type="primary"
                        loading={saving}
                        disabled={!selectedPlayerEmail || !grantItemId}
                        onClick={onGrantItem}
                      >
                        Выдать предмет в инвентарь
                      </Button>
                    </Space>
                  </Card>
                </div>

                <Card
                  size="small"
                  title={
                    selectedPlayer
                      ? `Текущий инвентарь игрока: ${selectedPlayer.nickname} (${playerInventory.length})`
                      : "Текущий инвентарь игрока"
                  }
                  extra={
                    selectedPlayerEmail ? (
                      <Button
                        size="small"
                        icon={<ReloadOutlined />}
                        loading={playerInventoryLoading}
                        onClick={() => loadPlayerInventory(selectedPlayerEmail)}
                      >
                        Обновить
                      </Button>
                    ) : null
                  }
                >
                  {selectedPlayerEmail ? (
                    <Table
                      rowKey="id"
                      size="small"
                      loading={playerInventoryLoading}
                      dataSource={playerInventory}
                      columns={playerInventoryColumns}
                      pagination={{ pageSize: 15 }}
                      scroll={{ x: 780 }}
                      locale={{ emptyText: "Инвентарь игрока пуст" }}
                    />
                  ) : (
                    <Typography.Text type="secondary">
                      Выберите игрока выше, чтобы просмотреть его скины и пресеты ника или забрать предмет.
                    </Typography.Text>
                  )}
                </Card>
              </Space>
            ),
          },
          {
            key: "settings",
            label: "Настройки наград",
            children: (
              <Card size="small">
                <Form
                  form={settingsForm}
                  layout="vertical"
                  onFinish={onSaveSettings}
                  onValuesChange={(_, all) => setSettingsPreview(all)}
                >
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                      gap: 16,
                    }}
                  >
                    <Form.Item label="Daily: Базовая награда (День 1)" name="dailyBaseReward">
                      <InputNumber min={0} style={{ width: "100%" }} addonAfter="KC" />
                    </Form.Item>
                    <Form.Item label="Daily: Бонус за каждый день стрика (до 7 дн.)" name="dailyStreakBonus">
                      <InputNumber min={0} style={{ width: "100%" }} addonAfter="KC" />
                    </Form.Item>
                  </div>
                  {settingsPreview ? (
                    <Typography.Paragraph type="secondary" style={{ marginTop: -8 }}>
                      Диапазон Daily-награды: День 1 ={" "}
                      <b>{settingsPreview.dailyBaseReward ?? 50} KC</b> … День 7 ={" "}
                      <b>
                        {(settingsPreview.dailyBaseReward ?? 50) +
                          6 * (settingsPreview.dailyStreakBonus ?? 15)}{" "}
                        KC
                      </b>
                    </Typography.Paragraph>
                  ) : null}

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
                      gap: 16,
                    }}
                  >
                    <Form.Item label="Discord URL (пусто = скрыто)" name="discordUrl">
                      <Input placeholder="https://discord.gg/..." />
                    </Form.Item>
                    <Form.Item label="Discord Награда" name="discordReward">
                      <InputNumber min={0} style={{ width: "100%" }} addonAfter="KC" />
                    </Form.Item>

                    <Form.Item label="Telegram URL (пусто = скрыто)" name="telegramUrl">
                      <Input placeholder="https://t.me/..." />
                    </Form.Item>
                    <Form.Item label="Telegram Награда" name="telegramReward">
                      <InputNumber min={0} style={{ width: "100%" }} addonAfter="KC" />
                    </Form.Item>

                    <Form.Item label="YouTube URL (пусто = скрыто)" name="youtubeUrl">
                      <Input placeholder="https://youtube.com/@..." />
                    </Form.Item>
                    <Form.Item label="YouTube Награда" name="youtubeReward">
                      <InputNumber min={0} style={{ width: "100%" }} addonAfter="KC" />
                    </Form.Item>
                  </div>

                  <Typography.Title level={5} style={{ marginTop: 8 }}>
                    Настройки Маркетплейса
                  </Typography.Title>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                      gap: 16,
                    }}
                  >
                    <Form.Item label="Комиссия маркета (%)" name="marketFeePercent">
                      <InputNumber min={0} max={50} style={{ width: "100%" }} addonAfter="%" />
                    </Form.Item>
                    <Form.Item label="Минимальная цена лота" name="marketMinPrice">
                      <InputNumber min={1} max={10000000} style={{ width: "100%" }} addonAfter="KC" />
                    </Form.Item>
                    <Form.Item label="Макс. лотов на игрока" name="marketMaxListingsPerPlayer">
                      <InputNumber min={1} max={200} style={{ width: "100%" }} />
                    </Form.Item>
                  </div>

                  <Button type="primary" htmlType="submit" loading={saving}>
                    Сохранить настройки наград и маркета
                  </Button>
                </Form>
              </Card>
            ),
          },
          {
            key: "market_trades",
            label: `Маркетплейс и Трейды (${marketListings.length})`,
            children: (
              <Space direction="vertical" size="large" style={{ width: "100%" }}>
                <Card
                  size="small"
                  title={`Активные лоты маркетплейса (${marketListings.length})`}
                  extra={
                    <Button icon={<ReloadOutlined />} size="small" loading={loading} onClick={() => loadData()}>
                      Обновить
                    </Button>
                  }
                >
                  <Table
                    rowKey="id"
                    size="small"
                    loading={loading}
                    dataSource={marketListings}
                    columns={marketListingColumns}
                    pagination={{ pageSize: 15 }}
                    scroll={{ x: 760 }}
                    locale={{ emptyText: "Нет активных лотов" }}
                  />
                </Card>

                <Card size="small" title={`История P2P трейдов (${tradeHistory.length})`}>
                  <Table
                    rowKey="id"
                    size="small"
                    loading={loading}
                    dataSource={tradeHistory}
                    columns={tradeHistoryColumns}
                    pagination={{ pageSize: 15 }}
                    scroll={{ x: 760 }}
                    locale={{ emptyText: "Трейдов пока не было" }}
                  />
                </Card>
              </Space>
            ),
          },
          {
            key: "transactions",
            label: `Лог транзакций (${transactions.length})`,
            children: (
              <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                <Space wrap>
                  <Input
                    allowClear
                    placeholder="Фильтр по email..."
                    style={{ width: 260 }}
                    value={txEmailFilter}
                    onChange={(e) => setTxEmailFilter(e.target.value)}
                    onPressEnter={() => loadData(txEmailFilter, txTypeFilter)}
                  />
                  <Select
                    style={{ width: 170 }}
                    value={txTypeFilter}
                    options={TX_TYPE_OPTIONS}
                    onChange={(val) => {
                      setTxTypeFilter(val);
                      void loadData(txEmailFilter, val);
                    }}
                  />
                  <Button
                    icon={<ReloadOutlined />}
                    loading={loading}
                    onClick={() => loadData(txEmailFilter, txTypeFilter)}
                  >
                    Обновить
                  </Button>
                </Space>

                <Table
                  rowKey="id"
                  size="small"
                  loading={loading}
                  dataSource={transactions}
                  columns={txColumns}
                  pagination={{ pageSize: 25, showSizeChanger: true }}
                  scroll={{ x: 860 }}
                />
              </Space>
            ),
          },
        ]}
      />

      <Modal
        open={Boolean(editingItem)}
        title={editingItem ? `Редактировать: ${editingItem.id}` : ""}
        onCancel={() => setEditingItem(null)}
        onOk={onSaveEditModal}
        confirmLoading={saving}
        okText="Сохранить"
        cancelText="Отмена"
      >
        <Space direction="vertical" size="middle" style={{ width: "100%" }}>
          <div>
            <Typography.Text strong>Название</Typography.Text>
            <Input value={editDisplayName} onChange={(e) => setEditDisplayName(e.target.value)} />
          </div>
          <div>
            <Typography.Text strong>Описание</Typography.Text>
            <Input.TextArea
              rows={2}
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
            />
          </div>
          <Space wrap>
            <div>
              <Typography.Text strong>Редкость</Typography.Text>
              <br />
              <Select<ItemRarity>
                value={editRarity}
                style={{ width: 140 }}
                onChange={setEditRarity}
                options={[
                  { value: "common", label: "Common" },
                  { value: "rare", label: "Rare" },
                  { value: "epic", label: "Epic" },
                  { value: "legendary", label: "Legendary" },
                  { value: "mythic", label: "Mythic" },
                ]}
              />
            </div>
            <div>
              <Typography.Text strong>Цена (KC)</Typography.Text>
              <br />
              <InputNumber
                min={0}
                value={editPrice}
                onChange={(v) => setEditPrice(v)}
                style={{ width: 140 }}
              />
            </div>
            <div>
              <Typography.Text strong>Порядок</Typography.Text>
              <br />
              <InputNumber
                value={editSortOrder}
                onChange={(v) => setEditSortOrder(Number(v ?? 0))}
                style={{ width: 110 }}
              />
            </div>
          </Space>
          <Space size="large">
            <Space>
              <span>В магазине:</span>
              <Switch checked={editInShop} onChange={setEditInShop} />
            </Space>
            <Space>
              <span>Можно трейдить:</span>
              <Switch checked={editTradeable} onChange={setEditTradeable} />
            </Space>
          </Space>
        </Space>
      </Modal>
    </Space>
  );
}

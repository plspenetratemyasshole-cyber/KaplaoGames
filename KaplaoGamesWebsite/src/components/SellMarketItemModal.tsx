"use client";

import { useEffect, useMemo, useState } from "react";
import { Alert, Button, InputNumber, Modal, Select, Space, Tag, Typography, message } from "antd";
import { RARITY_META, formatKc, type EconomyUiRarity } from "@/lib/economy-ui";

export type SellableInventoryItem = {
  id: string;
  itemId: string;
  itemType: "skin" | "nickname_preset";
  targetKey: string;
  displayName: string;
  rarity: EconomyUiRarity;
  status: "owned" | "listed" | "in_trade";
  isTradeable: boolean;
};

export type MarketPriceStatsDto = {
  floorPrice: number | null;
  lastSoldPrice: number | null;
  avgSoldPrice: number | null;
  soldCount: number;
};

export type MarketSettingsDto = {
  feePercent: number;
  minPrice: number;
  maxListingsPerPlayer: number;
};

type SellMarketItemModalProps = {
  open: boolean;
  token: string;
  inventory: SellableInventoryItem[];
  preselectedItemId?: string | null;
  equippedNicknamePreset?: string;
  marketSettings: MarketSettingsDto;
  priceStatsByItemId?: Record<string, MarketPriceStatsDto>;
  onClose: () => void;
  onSuccess: (result: { listingId: string; unequippedPreset: boolean }) => void;
};

export default function SellMarketItemModal({
  open,
  token,
  inventory,
  preselectedItemId,
  equippedNicknamePreset,
  marketSettings,
  priceStatsByItemId,
  onClose,
  onSuccess,
}: SellMarketItemModalProps) {
  const sellableItems = useMemo(
    () => inventory.filter((i) => i.status === "owned" && i.isTradeable),
    [inventory]
  );

  const [selectedInvId, setSelectedInvId] = useState<string>("");
  const [price, setPrice] = useState<number>(100);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const initialId =
      preselectedItemId && sellableItems.some((i) => i.id === preselectedItemId)
        ? preselectedItemId
        : sellableItems[0]?.id ?? "";
    setSelectedInvId(initialId);

    const item = sellableItems.find((i) => i.id === initialId);
    const stats = item ? priceStatsByItemId?.[item.itemId] : undefined;
    const suggested =
      stats?.floorPrice ?? stats?.avgSoldPrice ?? Math.max(marketSettings.minPrice, 100);
    setPrice(Math.max(marketSettings.minPrice, suggested));
  }, [open, preselectedItemId, sellableItems, priceStatsByItemId, marketSettings.minPrice]);

  const selectedItem = sellableItems.find((i) => i.id === selectedInvId) ?? null;
  const selectedStats = selectedItem ? priceStatsByItemId?.[selectedItem.itemId] : undefined;

  const feePercent = Math.min(50, Math.max(0, marketSettings.feePercent ?? 5));
  const cleanPrice = Math.max(0, Math.trunc(Number(price) || 0));
  const feeAmount = Math.floor((cleanPrice * feePercent) / 100);
  const sellerPayout = cleanPrice - feeAmount;

  const isLastEquippedPreset = useMemo(() => {
    if (!selectedItem || selectedItem.itemType !== "nickname_preset") return false;
    if (!equippedNicknamePreset || equippedNicknamePreset === "none") return false;
    if (selectedItem.targetKey.toLowerCase() !== equippedNicknamePreset.toLowerCase()) return false;
    const ownedCount = sellableItems.filter(
      (i) =>
        i.itemType === "nickname_preset" &&
        i.targetKey.toLowerCase() === selectedItem.targetKey.toLowerCase()
    ).length;
    return ownedCount <= 1;
  }, [selectedItem, equippedNicknamePreset, sellableItems]);

  async function handleSubmit() {
    if (!token || !selectedItem) return;
    if (cleanPrice < marketSettings.minPrice || cleanPrice > 10000000) {
      message.warning(`Укажите цену от ${marketSettings.minPrice} до 10 000 000 KC.`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/market/list", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          inventoryItemId: selectedItem.id,
          price: cleanPrice,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Не удалось выставить предмет на маркетплейс");
      }

      message.success(
        json.unequippedPreset
          ? `Лот «${selectedItem.displayName}» выставлен за ${formatKc(cleanPrice)}. Активный пресет снят.`
          : `Лот «${selectedItem.displayName}» выставлен за ${formatKc(cleanPrice)}!`
      );
      onSuccess({
        listingId: String(json.listingId || ""),
        unequippedPreset: Boolean(json.unequippedPreset),
      });
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Ошибка выставления лота");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title="⚖️ Выставить предмет на маркетплейс"
      onCancel={onClose}
      onOk={handleSubmit}
      okText="Выставить лот"
      cancelText="Отмена"
      confirmLoading={submitting}
      okButtonProps={{
        disabled:
          !selectedItem ||
          cleanPrice < marketSettings.minPrice ||
          cleanPrice > 10000000,
      }}
    >
      {sellableItems.length === 0 ? (
        <Alert
          type="info"
          showIcon
          message="Нет доступных предметов для продажи"
          description="Предмет должен находиться в статусе OWNED и иметь разрешение на торговлю."
        />
      ) : (
        <Space direction="vertical" size="middle" style={{ width: "100%" }}>
          <div>
            <Typography.Text strong>Предмет из инвентаря</Typography.Text>
            <Select
              style={{ width: "100%", marginTop: 6 }}
              value={selectedInvId || undefined}
              onChange={(val) => {
                setSelectedInvId(val);
                const item = sellableItems.find((i) => i.id === val);
                const stats = item ? priceStatsByItemId?.[item.itemId] : undefined;
                if (stats?.floorPrice) {
                  setPrice(Math.max(marketSettings.minPrice, stats.floorPrice));
                } else if (stats?.avgSoldPrice) {
                  setPrice(Math.max(marketSettings.minPrice, stats.avgSoldPrice));
                }
              }}
              options={sellableItems.map((item) => {
                const rMeta = RARITY_META[item.rarity] ?? RARITY_META.common;
                return {
                  value: item.id,
                  label: (
                    <Space size={6}>
                      <Tag color={rMeta.color} style={{ margin: 0 }}>
                        {rMeta.label.toUpperCase()}
                      </Tag>
                      <span>{item.displayName}</span>
                      <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                        ({item.itemType === "skin" ? "Скин" : "Пресет"} · #{item.id.slice(0, 6)})
                      </Typography.Text>
                    </Space>
                  ),
                };
              })}
            />
          </div>

          {selectedStats ? (
            <Alert
              type="info"
              showIcon
              message={
                <span>
                  Рынок:{" "}
                  {selectedStats.floorPrice !== null ? (
                    <>
                      Мин: <b>{formatKc(selectedStats.floorPrice)}</b>
                    </>
                  ) : (
                    "нет активных лотов"
                  )}{" "}
                  •{" "}
                  {selectedStats.avgSoldPrice !== null ? (
                    <>
                      Средняя: <b>{formatKc(selectedStats.avgSoldPrice)}</b> (продаж:{" "}
                      {selectedStats.soldCount})
                    </>
                  ) : (
                    "продаж пока нет"
                  )}
                </span>
              }
              action={
                selectedStats.floorPrice !== null ? (
                  <Button
                    size="small"
                    onClick={() =>
                      setPrice(Math.max(marketSettings.minPrice, selectedStats.floorPrice!))
                    }
                  >
                    По мин. цене
                  </Button>
                ) : undefined
              }
            />
          ) : null}

          <div>
            <Typography.Text strong>
              Цена продажи (минимум {formatKc(marketSettings.minPrice)})
            </Typography.Text>
            <InputNumber
              style={{ width: "100%", marginTop: 6 }}
              size="large"
              min={marketSettings.minPrice}
              max={10000000}
              value={price}
              onChange={(val) => setPrice(Number(val ?? marketSettings.minPrice))}
              addonAfter="KC"
            />
          </div>

          <div
            style={{
              padding: "10px 12px",
              borderRadius: 8,
              border: "1px solid rgba(56, 189, 248, 0.35)",
              background: "rgba(15, 23, 42, 0.72)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            <span style={{ color: "#94A3B8", fontSize: 13 }}>
              Комиссия {feePercent}% (-{formatKc(feeAmount)})
            </span>
            <strong style={{ color: "#34D399", fontSize: 15 }}>
              Вы получите: {formatKc(sellerPayout)}
            </strong>
          </div>

          {isLastEquippedPreset ? (
            <Alert
              type="warning"
              showIcon
              message="Это ваш последний экземпляр надетого пресета ника — после выставления он будет автоматически снят."
            />
          ) : null}
        </Space>
      )}
    </Modal>
  );
}

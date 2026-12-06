import React from "react";
import type { NicknamePresetStyle } from "./nickname-preset-style";

export type EconomyUiRarity = "common" | "rare" | "epic" | "legendary" | "mythic";

export const RARITY_META: Record<
  EconomyUiRarity,
  { label: string; color: string; border: string; bg: string }
> = {
  common: {
    label: "Common",
    color: "#94A3B8",
    border: "rgba(148, 163, 184, 0.45)",
    bg: "rgba(148, 163, 184, 0.08)",
  },
  rare: {
    label: "Rare",
    color: "#38BDF8",
    border: "rgba(56, 189, 248, 0.55)",
    bg: "rgba(56, 189, 248, 0.08)",
  },
  epic: {
    label: "Epic",
    color: "#A855F7",
    border: "rgba(168, 85, 247, 0.6)",
    bg: "rgba(168, 85, 247, 0.1)",
  },
  legendary: {
    label: "Legendary",
    color: "#F59E0B",
    border: "rgba(245, 158, 11, 0.65)",
    bg: "rgba(245, 158, 11, 0.1)",
  },
  mythic: {
    label: "Mythic",
    color: "#EF4444",
    border: "rgba(239, 68, 68, 0.68)",
    bg: "rgba(239, 68, 68, 0.1)",
  },
};

export function formatKc(value: number): string {
  return `${Math.trunc(value || 0).toLocaleString("ru-RU")} KC`;
}

export function renderPresetPreview(
  nickname: string,
  presetKey: string,
  presetStyles?: Record<string, NicknamePresetStyle>
) {
  const style = presetStyles?.[presetKey];
  if (!style) {
    return (
      <span style={{ fontWeight: 700, fontSize: 15 }}>
        {nickname || "Player"}
      </span>
    );
  }

  const colorEff = style.effects?.find(
    (e) =>
      e.type === "color" ||
      (e.type === "composite" && e.effects?.some((c) => c.type === "color"))
  );
  const resolvedColorEff =
    colorEff?.type === "composite"
      ? colorEff.effects?.find((e) => e.type === "color")
      : colorEff;

  if (
    resolvedColorEff &&
    resolvedColorEff.colorType === "Gradient" &&
    resolvedColorEff.gradientStops &&
    resolvedColorEff.gradientStops.length >= 2
  ) {
    const stops = resolvedColorEff.gradientStops
      .slice()
      .sort((a, b) => a.t - b.t)
      .map((s) => `${s.hex} ${Math.round(s.t * 100)}%`)
      .join(", ");
    return (
      <span
        style={{
          fontWeight: 800,
          fontSize: 16,
          background: `linear-gradient(90deg, ${stops})`,
          WebkitBackgroundClip: "text",
          WebkitTextFillColor: "transparent",
        }}
      >
        {nickname || "Player"}
      </span>
    );
  }

  return (
    <span
      style={{
        fontWeight: 800,
        fontSize: 16,
        color: style.baseColor || "#FFFFFF",
        textShadow:
          style.outlineWidth && style.outlineWidth > 0
            ? `0 0 2px ${style.outlineColor || "#000"}`
            : undefined,
      }}
    >
      {nickname || "Player"}
    </span>
  );
}

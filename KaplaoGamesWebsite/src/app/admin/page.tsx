"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  List,
  Modal,
  Popconfirm,
  Radio,
  Select,
  Space,
  Spin,
  Table,
  Tabs,
  Tag,
  Typography,
  message,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import MobileNav from "@/components/MobileNav";
import {
  LOG_AUTO_DELETE_OPTIONS,
  type LogAutoDeletePolicy,
  type PlayerLogAction,
} from "@/lib/player-log-types";
import { ADMIN_SKIN_IDS, ADMIN_SKIN_LABELS, type AdminSkinId } from "@/lib/runner-skins";
import {
  EMPTY_NICKNAME_STYLE,
  type NicknamePresetStyle,
} from "@/lib/nickname-preset-style";
import {
  PLAYER_RIGHT_OPTIONS,
  type PlayerRight,
} from "@/lib/player-roles";
import { NicknamePresetStyleEditor } from "./NicknamePresetStyleEditor";
import { DevChatTab } from "./DevChatTab";
import { EconomyTab } from "./EconomyTab";

type PlayerRow = {
  id: string;
  nickname: string;
  email: string;
  verified: boolean;
  createdAt: string;
  permission: "admin" | "level_mod" | "none";
  rights: PlayerRight[];
  nicknamePreset: string;
  grantedSkinIds: AdminSkinId[];
};

type PresetRecord = {
  name: string;
  createdAt: string;
  createdBy?: string;
  style: NicknamePresetStyle;
};

type LogRow = {
  id: string;
  action: PlayerLogAction;
  createdAt: string;
  nickname: string;
  email: string;
  levelTitle?: string;
  actorNickname?: string;
  actorEmail?: string;
};

type DevChatConversation = {
  playerEmail: string;
  playerNickname: string;
  lastMessage: string;
  lastMessageAt: string;
  unreadCount: number;
  isLastFromAdmin: boolean;
};

type GazyavaRunRow = {
  id: string;
  mode: "classic" | "hardcore" | "tutorial";
  playerKey: string;
  nickname: string;
  email?: string;
  isVerifiedAccount: boolean;
  score: number;
  rank: string;
  endingId: string;
  endingTitle: string;
  durationSec: number;
  goldenSips: number;
  combos: number;
  maxNoise: number;
  shopPurchases: number;
  unflushedCount: number;
  scoreId?: string | null;
  placedOnBoard: boolean;
  achievedPosition: number | null;
  auditStatus: "clean" | "suspicious" | "unverified";
  auditFlags: string[];
  recomputedScore: number | null;
  summary: Record<string, unknown>;
  eventCount: number;
  createdAt: string;
  currentPosition: number | null;
  playerCurrentPosition: number | null;
  boardState: "active" | "superseded" | "removed" | "not_pb" | "tutorial" | "too_short" | "guest_unsubmitted";
};

type AdminPvpMatchRow = {
  id: string;
  matchKey: string | null;
  isRanked: boolean;
  status: "active" | "settled" | "void";
  roomCode: string;
  mode: "pvp_classic" | "pvp_hardcore";
  variant: "dirty" | "clean";
  p1Nick: string;
  p1Verified: boolean;
  p1EloBefore: number;
  p1EloAfter: number;
  p1EloDelta: number;
  p1Score: number;
  p1Ending: string | null;
  p1Duration: number;
  p1Effort: number | null;
  p1Features: Record<string, number> | null;
  p1Audit: string | null;
  p1EffortReasons: string[];
  p1EventCount: number;
  p2Nick: string;
  p2Verified: boolean;
  p2EloBefore: number;
  p2EloAfter: number;
  p2EloDelta: number;
  p2Score: number;
  p2Ending: string | null;
  p2Duration: number;
  p2Effort: number | null;
  p2Features: Record<string, number> | null;
  p2Audit: string | null;
  p2EffortReasons: string[];
  p2EventCount: number;
  winnerSide: "p1" | "p2" | null;
  winReason: string | null;
  overlapRatio: number | null;
  flags: string[];
  createdAt: string;
  settledAt: string | null;
};

type AdminPvpMatchDetail = AdminPvpMatchRow & {
  seed: number;
  p1Key: string;
  p2Key: string;
  p1Outcome: string | null;
  p2Outcome: string | null;
  p1ReasonCode: string | null;
  p2ReasonCode: string | null;
  p1Events: any[];
  p2Events: any[];
  p1AuditFlags: string[];
  p2AuditFlags: string[];
  altMetrics: {
    b1Count: number;
    b2Count: number;
    bothCount: number;
  } | null;
};

type AdminPvpPlayerRow = {
  playerKey: string;
  profileId: string;
  nickname: string;
  email: string | null;
  isVerifiedAccount: boolean;
  elo: number;
  peakElo: number;
  placementsDone: number;
  rankedWins: number;
  rankedLosses: number;
  rankedWinrate: number;
  voidMatches: number;
  unrankedWins: number;
  unrankedLosses: number;
  unrankedWinrate: number;
  cooldownUntil: string | null;
  updatedAt: string;
};

type AdminPvpPlayerDraft = {
  elo: number;
  peakElo: number;
  placementsDone: number;
  rankedWins: number;
  rankedLosses: number;
  unrankedWins: number;
  unrankedLosses: number;
};

const NEURAL_FEATURE_LABELS: Array<{ key: string; label: string }> = [
  { key: "durationNorm", label: "Duration Norm" },
  { key: "apmBell", label: "APM Bell Curve" },
  { key: "holdQuality", label: "Hold Quality (>=0.40s)" },
  { key: "goldRate", label: "Golden Sip Rate" },
  { key: "fizzIntent", label: "Fizz Intent" },
  { key: "eventSkill", label: "Event Skill" },
  { key: "threatResponse", label: "Threat Response (8s)" },
  { key: "antiSuicide", label: "Anti-Suicide" },
  { key: "activeScorePace", label: "Active Score Pace" },
  { key: "actionEntropy", label: "Action Entropy" },
];

function getPvpEffortVerdict(effort: number): { color: string; verdict: string } {
  if (effort >= 0.7) return { color: "green", verdict: "🔥 Pro" };
  if (effort >= 0.42) return { color: "blue", verdict: "✅ OK" };
  if (effort >= 0.25) return { color: "orange", verdict: "⚠ Weak" };
  return { color: "red", verdict: "💀 AFK/Bot" };
}

function pvpEffortTag(effort: number | null, label: string) {
  if (effort === null || !Number.isFinite(effort)) {
    return <Tag>{label}: —</Tag>;
  }
  const pct = Math.round(effort * 100);
  const { color, verdict } = getPvpEffortVerdict(effort);
  return (
    <Tag color={color} style={{ fontWeight: 700 }}>
      {label}: {effort.toFixed(2)} ({pct}%) {verdict}
    </Tag>
  );
}

function getClientGazyavaLeague(elo: number, placementsDone: number): { emoji: string; title: string } {
  if (placementsDone < 3) return { emoji: "🎯", title: "Калибровка" };
  if (elo < 1000) return { emoji: "🫠", title: "Выдохшийся" };
  if (elo < 1500) return { emoji: "🚰", title: "Кирикоед" };
  if (elo < 2000) return { emoji: "🥤", title: "Ночной Вась" };
  if (elo < 2600) return { emoji: "⚡", title: "Энерго-Маньяк" };
  if (elo < 3200) return { emoji: "🥷", title: "Ниндзя Хрущёвки" };
  if (elo < 3800) return { emoji: "🐉", title: "Ледяной Дракон" };
  if (elo < 4000) return { emoji: "🔥", title: "Повелитель 03:17" };
  return { emoji: "👑", title: "АБСОЛЮТ 03:17" };
}

function filterGazyavaEvents(events: any[], category: string): any[] {
  if (!Array.isArray(events)) return [];
  if (category === "score") {
    return events.filter(
      (e: any) =>
        e.type?.startsWith("score_") ||
        e.type === "event_end" ||
        e.type === "raid_pick" ||
        e.type === "toilet_flush" ||
        e.type === "toilet_shame" ||
        e.type === "push_dismiss"
    );
  }
  if (category === "drinks") {
    return events.filter(
      (e: any) =>
        e.type?.startsWith("drink_") ||
        e.type?.startsWith("ice_") ||
        e.type === "shake" ||
        e.type?.startsWith("freezer_") ||
        e.type?.includes("bottle_") ||
        e.type?.includes("fizz_stun") ||
        e.type === "hrumka" ||
        e.type === "energy_pulse_tick"
    );
  }
  if (category === "shop") {
    return events.filter((e: any) => e.type?.startsWith("shop_"));
  }
  if (category === "events") {
    return events.filter(
      (e: any) =>
        e.type?.startsWith("event_") ||
        e.type?.startsWith("raid_") ||
        e.type?.startsWith("toilet_") ||
        e.type?.startsWith("burp_") ||
        e.type?.startsWith("energy_")
    );
  }
  return events;
}

function formatCompactPvpEvents(events: any[]): string[] {
  if (!Array.isArray(events) || events.length === 0) return ["(no events)"];
  return events.map((rawEv) => {
    const ev = (rawEv && typeof rawEv === "object" ? rawEv : {}) as Record<string, unknown>;
    const tStr = typeof ev.t === "number" && Number.isFinite(ev.t) ? ev.t.toFixed(2) : "0.00";
    const gtStr = typeof ev.gt === "string" && ev.gt ? ev.gt : "03:17";
    const actStr = ev.act ?? 1;
    const typeCol = String(ev.type || "unknown").padEnd(18, " ");
    let detailsCol = "-";
    if (ev.d && typeof ev.d === "object" && !Array.isArray(ev.d)) {
      const entries = Object.entries(ev.d as Record<string, unknown>);
      if (entries.length > 0) {
        detailsCol = entries
          .map(([k, v]) => `${k}=${v !== null && typeof v === "object" ? JSON.stringify(v) : String(v)}`)
          .join(", ");
      }
    }
    let snapshotCol = "-";
    if (ev.s && typeof ev.s === "object" && !Array.isArray(ev.s)) {
      const s = ev.s as Record<string, unknown>;
      snapshotCol = `sc=${s.sc ?? 0} cp=${s.cp ?? 0} th=${s.th ?? 0}% ns=${s.ns ?? 0}% sg=${s.sg ?? 0}% pl=${s.pl ?? 72} bl=${s.bl ?? 0}% bp=${s.bp ?? 0}%`;
    }
    return `[${tStr.padStart(6, " ")}s | ${gtStr} A${actStr}] ${typeCol} | ${detailsCol} | ${snapshotCol}`;
  });
}

function formatPvpMatchLogText(match: AdminPvpMatchDetail): string {
  const fmtDelta = (d: number) => (d > 0 ? `+${d}` : String(d));
  const winnerLabel =
    match.winnerSide === "p1"
      ? `P1 (${match.p1Nick})`
      : match.winnerSide === "p2"
      ? `P2 (${match.p2Nick})`
      : "Draw / None";
  const overlapText =
    match.overlapRatio !== null
      ? `${(match.overlapRatio * 100).toFixed(1)}%${
          match.altMetrics
            ? ` (both=${match.altMetrics.bothCount} / min(${match.altMetrics.b1Count}, ${match.altMetrics.b2Count}))`
            : ""
        }`
      : match.altMetrics
      ? `N/A (<25s or <8 buckets; P1=${match.altMetrics.b1Count}, P2=${match.altMetrics.b2Count}, both=${match.altMetrics.bothCount})`
      : "N/A";

  const lines: string[] = [
    "=== GAZYAVA 1v1 PVP MATCH LOG ===",
    `Match ID: ${match.id}${match.matchKey ? ` | Key: ${match.matchKey}` : ""}`,
    `Type: ${match.isRanked ? "Ranked" : "Unranked"} | Room: ${match.roomCode} | Mode: ${match.mode} (${match.variant}) | Status: ${match.status.toUpperCase()}`,
    `Winner: ${winnerLabel} | Reason: ${match.winReason || "—"}`,
    `Created: ${match.createdAt}${match.settledAt ? ` | Settled: ${match.settledAt}` : ""}`,
    `Flags: ${match.flags.length > 0 ? match.flags.join(", ") : "none"} | 2-Tab Overlap: ${overlapText}`,
  ];

  const appendSide = (
    label: string,
    nick: string,
    verified: boolean,
    score: number,
    dur: number,
    ending: string | null,
    eloBefore: number,
    eloAfter: number,
    eloDelta: number,
    audit: string | null,
    auditFlags: string[],
    effort: number | null,
    reasons: string[],
    features: Record<string, number> | null,
    events: any[]
  ) => {
    lines.push("");
    lines.push(`--- ${label}: ${nick} ${verified ? "(Kaplao ✓)" : "(Guest)"} ---`);
    lines.push(
      `Score: ${score} | Duration: ${dur}s | Ending: ${ending || "—"} | ELO: ${
        match.isRanked ? `${eloBefore} -> ${eloAfter} (${fmtDelta(eloDelta)})` : "Unranked"
      }`
    );
    lines.push(
      `Audit: ${(audit || "unverified").toUpperCase()} (Flags: ${
        auditFlags.length > 0 ? auditFlags.join(", ") : "none"
      })`
    );
    const effortVerdict = effort !== null ? getPvpEffortVerdict(effort).verdict : "—";
    lines.push(
      `Neural Effort: ${effort !== null ? `${effort.toFixed(4)} (${Math.round(effort * 100)}%) ${effortVerdict}` : "—"} | Reasons: ${
        reasons.length > 0 ? reasons.join(", ") : "none"
      }`
    );
    if (features) {
      const featStr = NEURAL_FEATURE_LABELS.map(
        ({ key }) => `${key}=${Number(features[key] ?? 0).toFixed(3)}`
      ).join(", ");
      lines.push(`Features (10): ${featStr}`);
    }
    lines.push(`Events (${events.length}):`);
    lines.push(...formatCompactPvpEvents(events));
  };

  appendSide(
    "P1",
    match.p1Nick,
    match.p1Verified,
    match.p1Score,
    match.p1Duration,
    match.p1Ending,
    match.p1EloBefore,
    match.p1EloAfter,
    match.p1EloDelta,
    match.p1Audit,
    match.p1AuditFlags,
    match.p1Effort,
    match.p1EffortReasons,
    match.p1Features,
    match.p1Events
  );

  appendSide(
    "P2",
    match.p2Nick,
    match.p2Verified,
    match.p2Score,
    match.p2Duration,
    match.p2Ending,
    match.p2EloBefore,
    match.p2EloAfter,
    match.p2EloDelta,
    match.p2Audit,
    match.p2AuditFlags,
    match.p2Effort,
    match.p2EffortReasons,
    match.p2Features,
    match.p2Events
  );

  return lines.join("\n");
}

function gazyavaRankTag(rank: string) {
  const colors: Record<string, string> = {
    "S+": "gold",
    S: "orange",
    A: "cyan",
    B: "blue",
    C: "default",
  };
  return <Tag color={colors[rank] || "default"}>{rank}</Tag>;
}

type GazyavaRunLogShape = {
  id?: string;
  runId?: string;
  scoreId?: string | null;
  mode?: string;
  playerKey?: string;
  nickname?: string;
  email?: string;
  isVerifiedAccount?: boolean;
  score?: number;
  claimedScore?: number;
  recomputedScore?: number | null;
  auditStatus?: string;
  auditFlags?: string[];
  achievedPosition?: number | null;
  durationSec?: number;
  rank?: string;
  endingId?: string;
  endingTitle?: string;
  startedAt?: string | null;
  finishedAt?: string | null;
  createdAt?: string;
  summary?: Record<string, unknown>;
  events?: unknown[];
};

/**
 * Formats a complete Gazyava run (metadata + audit breakdown + all chronological events)
 * into a compact, human- and AI-readable plain-text report.
 */
function formatGazyavaRunLogText(
  runMeta: GazyavaRunRow | null,
  runLog: GazyavaRunLogShape | null | undefined
): string {
  const summary = (
    runLog?.summary && typeof runLog.summary === "object"
      ? runLog.summary
      : runMeta?.summary && typeof runMeta.summary === "object"
      ? runMeta.summary
      : {}
  ) as Record<string, unknown>;

  const runId = runMeta?.id || runLog?.runId || runLog?.id || "—";
  const scoreId = runMeta?.scoreId ?? runLog?.scoreId ?? null;
  const nickname = runMeta?.nickname || runLog?.nickname || "Unknown";
  const isVerified = runMeta
    ? Boolean(runMeta.isVerifiedAccount)
    : Boolean(runLog?.isVerifiedAccount || runLog?.email);
  const email = runMeta?.email || runLog?.email;

  const mode = String(runMeta?.mode || runLog?.mode || summary.mode || "classic");
  const endingId = String(runMeta?.endingId || runLog?.endingId || summary.endingId || "");
  const rawEndingTitle = String(
    runMeta?.endingTitle || runLog?.endingTitle || summary.endingTitle || ""
  );
  const endingLabel = rawEndingTitle
    ? endingId
      ? `${rawEndingTitle} (${endingId})`
      : rawEndingTitle
    : endingId || "Run";

  const achievedPosition = runMeta?.achievedPosition ?? runLog?.achievedPosition ?? null;
  let placedText = "—";
  if (achievedPosition != null) {
    placedText = `Placed: #${achievedPosition}`;
  } else if (runMeta?.boardState === "tutorial") {
    placedText = "Placed: Tutorial";
  } else if (runMeta?.boardState === "too_short") {
    placedText = "Placed: <8s";
  } else if (runMeta?.boardState === "guest_unsubmitted") {
    placedText = "Placed: No nick";
  } else if (runMeta?.boardState) {
    placedText = `Placed: — (${runMeta.boardState})`;
  }

  let currentText = "Current: —";
  if (runMeta?.boardState === "active" && runMeta.currentPosition != null) {
    currentText = `Current: #${runMeta.currentPosition} now`;
  } else if (runMeta?.boardState === "superseded") {
    currentText =
      runMeta.playerCurrentPosition != null
        ? `Current: Overwritten (PB #${runMeta.playerCurrentPosition})`
        : "Current: Overwritten";
  } else if (runMeta?.boardState === "removed") {
    currentText = "Current: Removed";
  } else if (runMeta?.playerCurrentPosition != null) {
    currentText = `Current: — (PB #${runMeta.playerCurrentPosition})`;
  }

  const rawTimestamp =
    runMeta?.createdAt || runLog?.finishedAt || runLog?.createdAt || runLog?.startedAt || null;
  let whenText = "—";
  if (rawTimestamp) {
    const parsedDate = new Date(rawTimestamp);
    whenText = Number.isNaN(parsedDate.getTime())
      ? String(rawTimestamp)
      : `${parsedDate.toISOString()} (${parsedDate.toLocaleString()})`;
  }

  const durationSec = Number(runMeta?.durationSec ?? runLog?.durationSec ?? summary.durationSec ?? 0);
  const nightProgress =
    typeof summary.nightProgress === "number" && Number.isFinite(summary.nightProgress)
      ? summary.nightProgress
      : null;

  const claimedScore = Number(runLog?.claimedScore ?? runMeta?.score ?? runLog?.score ?? 0);
  const recomputedRaw = runLog?.recomputedScore ?? runMeta?.recomputedScore ?? null;
  const rank = String(runMeta?.rank || runLog?.rank || summary.rank || "—");
  let scoreText = `Claimed ${claimedScore} vs Recomputed — (Diff: —) | Rank: ${rank}`;
  if (typeof recomputedRaw === "number" && Number.isFinite(recomputedRaw)) {
    const diff = claimedScore - recomputedRaw;
    const diffStr = diff > 0 ? `+${diff}` : String(diff);
    scoreText = `Claimed ${claimedScore} vs Recomputed ${recomputedRaw} (Diff: ${diffStr}) | Rank: ${rank}`;
  }

  const auditStatus = String(
    runLog?.auditStatus || runMeta?.auditStatus || "unverified"
  ).toUpperCase();
  const auditFlags = Array.isArray(runLog?.auditFlags)
    ? runLog.auditFlags
    : Array.isArray(runMeta?.auditFlags)
    ? runMeta.auditFlags
    : [];

  const lines: string[] = [
    "=== GAZYAVA RUN LOG ===",
    `Run ID: ${runId}${scoreId && scoreId !== runId ? ` | Score ID: ${scoreId}` : ""}`,
    `Player: ${nickname} ${isVerified ? "(Kaplao ✓)" : "(Guest)"}${email ? ` [${email}]` : ""}`,
    `Mode: ${mode} | Ending: ${endingLabel}`,
    `Board: ${placedText} | ${currentText}`,
    `When: ${whenText} | Duration: ${durationSec}s${
      nightProgress != null ? ` (${nightProgress}s game progress)` : ""
    }`,
    `Score: ${scoreText}`,
    `Audit: ${auditStatus} | Flags: ${auditFlags.length > 0 ? auditFlags.join(", ") : "none"}`,
  ];

  const auditBreakdown =
    summary.auditBreakdown && typeof summary.auditBreakdown === "object"
      ? (summary.auditBreakdown as Record<string, unknown>)
      : null;
  if (auditBreakdown || summary.passiveScore !== undefined) {
    lines.push(
      `Breakdown: action=${auditBreakdown?.actionScore ?? "—"}, passiveMax=${auditBreakdown?.passiveScoreMax ?? "—"}, clientPassive=${summary.passiveScore ?? "—"}`
    );
  }

  const gold = summary.goldenSips ?? runMeta?.goldenSips ?? 0;
  const combos = summary.combos ?? runMeta?.combos ?? 0;
  const dragon = summary.dragonBreathSips ?? summary.dragonSips ?? 0;
  const hrumkas = summary.hrumkasEaten ?? summary.hrumkaCount ?? 0;
  const energySips = summary.energySips ?? 0;
  const capsEarned = summary.totalCapsEarned ?? 0;
  const capsEnd = summary.endCaps ?? "—";
  const peakPulse = summary.peakPulse ?? 72;
  const maxNoise = summary.maxNoise ?? runMeta?.maxNoise ?? 0;
  const freezes = summary.freezeCount ?? 0;
  const shopBuys = summary.shopPurchases ?? runMeta?.shopPurchases ?? 0;
  const unflushed = summary.unflushedCount ?? runMeta?.unflushedCount ?? 0;

  lines.push(
    `Stats: Gold=${gold}, Combos=${combos}, Dragon=${dragon}, Hrumkas=${hrumkas}, EnergySips=${energySips}, Caps=${capsEarned}/${capsEnd}, PeakPulse=${peakPulse}, MaxNoise=${maxNoise}%, Freezes=${freezes}, ShopBuys=${shopBuys}, Unflushed=${unflushed}`
  );

  if (summary.upgrades && typeof summary.upgrades === "object" && !Array.isArray(summary.upgrades)) {
    const up = summary.upgrades as Record<string, unknown>;
    const knownUpgrades = ["socks", "eagle", "insulin", "camel", "thermos", "crunch_master", "cardio"];
    const extraUpgrades = Object.keys(up).filter((k) => !knownUpgrades.includes(k));
    const upgradeParts = [
      ...knownUpgrades.map((k) => `${k}=${up[k] ?? 0}`),
      ...extraUpgrades.map((k) => `${k}=${up[k] ?? 0}`),
    ];
    lines.push(`Upgrades: ${upgradeParts.join(", ")}`);
  }

  const events = Array.isArray(runLog?.events) ? runLog.events : [];
  lines.push("");
  lines.push(`--- EVENTS (${events.length} total) ---`);

  if (events.length === 0) {
    lines.push("(no events)");
  } else {
    for (const rawEv of events) {
      const ev = (rawEv && typeof rawEv === "object" ? rawEv : {}) as Record<string, unknown>;
      const tStr =
        typeof ev.t === "number" && Number.isFinite(ev.t) ? ev.t.toFixed(2) : "0.00";
      const timeCol = `${tStr.padStart(6, " ")}s`;
      const gtStr = typeof ev.gt === "string" && ev.gt ? ev.gt : "03:17";
      const actStr = ev.act ?? 1;
      const typeCol = String(ev.type || "unknown").padEnd(20, " ");

      let detailsCol = "-";
      if (ev.d && typeof ev.d === "object" && !Array.isArray(ev.d)) {
        const entries = Object.entries(ev.d as Record<string, unknown>);
        if (entries.length > 0) {
          detailsCol = entries
            .map(
              ([k, v]) =>
                `${k}=${v !== null && typeof v === "object" ? JSON.stringify(v) : String(v)}`
            )
            .join(", ");
        }
      }

      let snapshotCol = "-";
      if (ev.s && typeof ev.s === "object" && !Array.isArray(ev.s)) {
        const s = ev.s as Record<string, unknown>;
        snapshotCol = `sc=${s.sc ?? 0} cp=${s.cp ?? 0} th=${s.th ?? 0}% ns=${s.ns ?? 0}% sg=${s.sg ?? 0}% pl=${s.pl ?? 72} bl=${s.bl ?? 0}% bp=${s.bp ?? 0}%`;
      }

      lines.push(`[${timeCol} | ${gtStr} A${actStr}] ${typeCol} | ${detailsCol} | ${snapshotCol}`);
    }
  }

  return lines.join("\n");
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to hidden textarea + execCommand when Clipboard API fails
    }
  }

  if (typeof document === "undefined") {
    return false;
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "-9999px";
  textarea.style.left = "-9999px";
  textarea.style.opacity = "0";

  const mountTarget =
    (document.activeElement?.closest?.(".ant-modal") as HTMLElement | null) || document.body;
  mountTarget.appendChild(textarea);

  textarea.focus({ preventScroll: true });
  textarea.select();
  textarea.setSelectionRange(0, textarea.value.length);

  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  } finally {
    textarea.parentNode?.removeChild(textarea);
  }
  return copied;
}


const ACTION_LABELS: Record<PlayerLogAction, string> = {
  account_login: "Login",
  account_logout: "Logout",
  account_created: "Account created",
  account_deleted: "Account deleted",
  singleplayer_world_enter: "Singleplayer world",
  server_join: "Server join",
  level_published: "Level published",
  level_deleted: "Level deleted",
};

function actionTag(action: string | undefined) {
  const key = (action || "").trim() as PlayerLogAction;
  const colors: Partial<Record<PlayerLogAction, string>> = {
    account_login: "green",
    account_logout: "default",
    account_created: "cyan",
    account_deleted: "volcano",
    singleplayer_world_enter: "blue",
    server_join: "geekblue",
    level_published: "purple",
    level_deleted: "red",
  };
  const label = ACTION_LABELS[key] || key || "unknown";
  return <Tag color={colors[key]}>{label}</Tag>;
}

function normalizeLogRow(raw: Record<string, unknown>): LogRow {
  return {
    id: String(raw.id || ""),
    action: String(raw.action || "unknown") as PlayerLogAction,
    createdAt: String(raw.createdAt || raw.created_at || ""),
    nickname: String(raw.nickname || ""),
    email: String(raw.email || ""),
    levelTitle: raw.levelTitle
      ? String(raw.levelTitle)
      : raw.level_title
        ? String(raw.level_title)
        : undefined,
    actorNickname: raw.actorNickname
      ? String(raw.actorNickname)
      : raw.actor_nickname
        ? String(raw.actor_nickname)
        : undefined,
    actorEmail: raw.actorEmail
      ? String(raw.actorEmail)
      : raw.actor_email
        ? String(raw.actor_email)
        : undefined,
  };
}

const ADMIN_SKIN_OPTIONS = ADMIN_SKIN_IDS.map((id) => ({
  value: id,
  label: ADMIN_SKIN_LABELS[id],
}));

const RIGHT_OPTIONS = PLAYER_RIGHT_OPTIONS.map((item) => ({
  value: item.value,
  label: item.label,
}));

function authHeaders(token: string) {
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
}

function rightsTags(rights: PlayerRight[]) {
  if (!rights?.length) return <Tag>None</Tag>;
  return (
    <Space size={[4, 4]} wrap>
      {rights.map((right) => {
        const meta = PLAYER_RIGHT_OPTIONS.find((o) => o.value === right);
        const color =
          right === "web_console" ? "gold" : right === "game_host" ? "red" : "blue";
        return (
          <Tag key={right} color={color}>
            {meta?.label || right}
          </Tag>
        );
      })}
    </Space>
  );
}

function AdminPanel() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [adminNickname, setAdminNickname] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [superAdminEmail] = useState("asmoloff55@gmail.com");
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [presetNames, setPresetNames] = useState<string[]>(["none"]);
  const [customPresets, setCustomPresets] = useState<PresetRecord[]>([]);
  const [newPresetName, setNewPresetName] = useState("");
  const [editingPresetName, setEditingPresetName] = useState<string | null>(null);
  const [editingStyle, setEditingStyle] = useState<NicknamePresetStyle>(EMPTY_NICKNAME_STYLE);
  const [drafts, setDrafts] = useState<
    Record<
      string,
      {
        rights: PlayerRight[];
        nicknamePreset: string;
        grantedSkinIds: AdminSkinId[];
      }
    >
  >({});
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [autoDelete, setAutoDelete] = useState<LogAutoDeletePolicy>("none");
  const [conversations, setConversations] = useState<DevChatConversation[]>([]);
  const [gazyavaModeFilter, setGazyavaModeFilter] = useState<"all" | "classic" | "hardcore" | "tutorial">("all");
  const [gazyavaAuditFilter, setGazyavaAuditFilter] = useState<"all" | "suspicious" | "active">("all");
  const [gazyavaRuns, setGazyavaRuns] = useState<GazyavaRunRow[]>([]);
  const [gazyavaLoading, setGazyavaLoading] = useState(false);
  const [inspectorVisible, setInspectorVisible] = useState(false);
  const [inspectingRun, setInspectingRun] = useState<GazyavaRunRow | null>(null);
  const [inspectingLog, setInspectingLog] = useState<any | null>(null);
  const [inspectorLoading, setInspectorLoading] = useState(false);
  const [eventCategoryFilter, setEventCategoryFilter] = useState<string>("all");
  const [pvpSubView, setPvpSubView] = useState<"matches" | "players">("matches");
  const [pvpFilter, setPvpFilter] = useState<"all" | "ranked" | "unranked" | "flagged">("all");
  const [pvpMatches, setPvpMatches] = useState<AdminPvpMatchRow[]>([]);
  const [pvpLoading, setPvpLoading] = useState(false);
  const [pvpPlayers, setPvpPlayers] = useState<AdminPvpPlayerRow[]>([]);
  const [pvpPlayersLoading, setPvpPlayersLoading] = useState(false);
  const [pvpPlayerSearch, setPvpPlayerSearch] = useState("");
  const [pvpPlayerDrafts, setPvpPlayerDrafts] = useState<Record<string, AdminPvpPlayerDraft>>({});
  const [pvpInspectorVisible, setPvpInspectorVisible] = useState(false);
  const [inspectingPvpMatch, setInspectingPvpMatch] = useState<AdminPvpMatchRow | null>(null);
  const [inspectingPvpDetail, setInspectingPvpDetail] = useState<AdminPvpMatchDetail | null>(null);
  const [pvpInspectorLoading, setPvpInspectorLoading] = useState(false);
  const [pvpEventSideTab, setPvpEventSideTab] = useState<"p1" | "p2">("p1");
  const [pvpEventCategoryFilter, setPvpEventCategoryFilter] = useState<string>("all");

  const loadPlayers = useCallback(async (authToken: string) => {
    const response = await fetch("/api/admin/players", {
      headers: authHeaders(authToken),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || "Failed to load players");
    }
    const rows: PlayerRow[] = data.players || [];
    setPlayers(rows);
    setPresetNames(data.presetNames || ["none"]);
    const nextDrafts: Record<
      string,
      {
        rights: PlayerRight[];
        nicknamePreset: string;
        grantedSkinIds: AdminSkinId[];
      }
    > = {};
    for (const row of rows) {
      nextDrafts[row.email] = {
        rights: row.rights ?? [],
        nicknamePreset: row.nicknamePreset,
        grantedSkinIds: row.grantedSkinIds ?? [],
      };
    }
    setDrafts(nextDrafts);
  }, []);

  const loadPresets = useCallback(async (authToken: string) => {
    const response = await fetch("/api/admin/nickname-presets", {
      headers: authHeaders(authToken),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || "Failed to load presets");
    }
    setCustomPresets(
      (data.customPresets || []).map((preset: PresetRecord) => ({
        ...preset,
        style: preset.style || EMPTY_NICKNAME_STYLE,
      }))
    );
    setPresetNames(data.presetNames || ["none"]);
  }, []);

  const loadLogs = useCallback(async (authToken: string) => {
    setLogsLoading(true);
    try {
      const response = await fetch("/api/admin/logs", {
        headers: authHeaders(authToken),
        cache: "no-store",
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || "Failed to load logs");
      }
      setLogs((data.logs || []).map((row: Record<string, unknown>) => normalizeLogRow(row)));
      setAutoDelete(data.settings?.autoDelete || "none");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load logs");
    } finally {
      setLogsLoading(false);
    }
  }, []);

  const loadGazyavaRuns = useCallback(
    async (
      authToken: string,
      modeFilter: "all" | "classic" | "hardcore" | "tutorial" = "all",
      auditFilter: "all" | "suspicious" | "active" = "all"
    ) => {
      setGazyavaLoading(true);
      try {
        const response = await fetch(
          `/api/admin/gazyava-runs?mode=${modeFilter}&audit=${auditFilter}&limit=200`,
          {
            headers: authHeaders(authToken),
            cache: "no-store",
          }
        );
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          message.error(data.error || "Failed to load Gazyava runs");
          return;
        }
        setGazyavaRuns(data.runs || []);
      } catch (err: any) {
        message.error(err?.message || "Failed to load Gazyava runs");
      } finally {
        setGazyavaLoading(false);
      }
    },
    []
  );

  const loadPvpMatches = useCallback(
    async (
      authToken: string,
      filter: "all" | "ranked" | "unranked" | "flagged" = "all"
    ) => {
      setPvpLoading(true);
      try {
        const response = await fetch(`/api/admin/gazyava-pvp?filter=${filter}&limit=150`, {
          headers: authHeaders(authToken),
          cache: "no-store",
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          message.error(data.error || "Failed to load PvP matches");
          return;
        }
        setPvpMatches(data.matches || []);
      } catch (err: any) {
        message.error(err?.message || "Failed to load PvP matches");
      } finally {
        setPvpLoading(false);
      }
    },
    []
  );

  const loadPvpPlayers = useCallback(async (authToken: string) => {
    setPvpPlayersLoading(true);
    try {
      const response = await fetch("/api/admin/gazyava-pvp?view=players", {
        headers: authHeaders(authToken),
        cache: "no-store",
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        message.error(data.error || "Failed to load PvP players");
        return;
      }
      const rows: AdminPvpPlayerRow[] = data.players || [];
      setPvpPlayers(rows);
      const nextDrafts: Record<string, AdminPvpPlayerDraft> = {};
      for (const r of rows) {
        nextDrafts[r.playerKey] = {
          elo: r.elo,
          peakElo: r.peakElo,
          placementsDone: r.placementsDone,
          rankedWins: r.rankedWins,
          rankedLosses: r.rankedLosses,
          unrankedWins: r.unrankedWins,
          unrankedLosses: r.unrankedLosses,
        };
      }
      setPvpPlayerDrafts(nextDrafts);
    } catch (err: any) {
      message.error(err?.message || "Failed to load PvP players");
    } finally {
      setPvpPlayersLoading(false);
    }
  }, []);

  const loadAll = useCallback(
    async (authToken: string) => {
      await Promise.all([
        loadPlayers(authToken),
        loadPresets(authToken),
        loadLogs(authToken),
        loadGazyavaRuns(authToken, "all", "all"),
        loadPvpMatches(authToken, "all"),
        loadPvpPlayers(authToken),
      ]);
    },
    [loadPlayers, loadPresets, loadLogs, loadGazyavaRuns, loadPvpMatches, loadPvpPlayers]
  );

  useEffect(() => {
    const saved = localStorage.getItem("kaplao.admin.token") || "";

    // If there's an active account session, it takes priority.
    // A non-admin account must never sneak in via a stale admin token.
    const accountToken = localStorage.getItem("kaplao.account.token") || "";
    if (accountToken) {
      (async () => {
        try {
          const meResponse = await fetch("/api/me", { headers: authHeaders(accountToken) });
          const me = await meResponse.json().catch(() => ({}));
          if (meResponse.ok && !me.isSuperAdmin) {
            // Logged-in account has no admin rights — wipe any stale admin token and block
            localStorage.removeItem("kaplao.admin.token");
            setError(
              `Your account (${me.email || "unknown"}) does not have admin rights. Sign out first, then log in with the admin account.`
            );
            setLoading(false);
            return;
          }
          // Account has admin rights — proceed with it as the admin token
          if (meResponse.ok && me.isSuperAdmin) {
            const effectiveToken = accountToken;
            localStorage.setItem("kaplao.admin.token", effectiveToken);
            setToken(effectiveToken);
            setAdminNickname(me.nickname || me.email || "Admin");
            await loadAll(effectiveToken);
            setLoading(false);
            return;
          }
          // /api/me failed (expired account token) — fall through to admin token check below
        } catch {
          // network error — fall through
        }

        // Account token check failed, fall through to admin token logic
        proceedWithAdminToken(saved);
      })();
      return;
    }

    proceedWithAdminToken(saved);

    async function proceedWithAdminToken(adminToken: string) {
      if (!adminToken) {
        // No token - show built-in login form (no redirect, so /admin always stays on /admin)
        setLoading(false);
        return;
      }

      setToken(adminToken);
      try {
        const meResponse = await fetch("/api/me", { headers: authHeaders(adminToken) });
        const me = await meResponse.json().catch(() => ({}));
        if (!meResponse.ok) {
          localStorage.removeItem("kaplao.admin.token");
          setToken("");
          setError(me.error || `Session check failed (${meResponse.status}). Redeploy the site or run Supabase SQL migration.`);
          setLoading(false);
          // Show built-in login form, don't redirect away from /admin
          return;
        }

        // CHECK ADMIN RIGHTS BEFORE LOADING ANY DATA
        if (!me.isSuperAdmin) {
          localStorage.removeItem("kaplao.admin.token");
          setToken("");
          setError(
            `Your account (${me.email || "unknown"}) does not have admin rights. Contact the site administrator to grant Web Console permission.`
          );
          setLoading(false);
          // DO NOT REDIRECT - just show error
          return;
        }

        // Only load data if user has admin rights
        setAdminNickname(me.nickname || me.email || "Admin");
        await loadAll(adminToken);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load admin panel");
      } finally {
        setLoading(false);
      }
    }
  }, [loadAll, router]);

  async function onLogin(values: { login: string; password: string }) {
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Login failed");
        return;
      }

      const meResponse = await fetch("/api/me", {
        headers: authHeaders(data.token),
      });
      const me = await meResponse.json().catch(() => ({}));
      if (!meResponse.ok) {
        setError(me.error || `Session check failed (${meResponse.status}). Redeploy the site or run Supabase SQL migration.`);
        return;
      }
      if (!me.isSuperAdmin) {
        setError(
          `Your account (${me.email || values.login}) does not have admin rights. Contact the site administrator to grant Web Console permission.`
        );
        return;
      }

      localStorage.setItem("kaplao.admin.token", data.token);
      localStorage.setItem("kaplao.account.token", data.token);
      setToken(data.token);
      setAdminNickname(me.nickname || me.email || "Admin");
      await loadAll(data.token);
      message.success("Signed in");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setSaving(false);
    }
  }

  async function onSavePlayer(email: string) {
    if (!token) return;
    const draft = drafts[email];
    if (!draft) return;

    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/admin/players", {
        method: "PUT",
        headers: authHeaders(token),
        body: JSON.stringify({
          email,
          rights: draft.rights,
          nicknamePreset: draft.nicknamePreset,
          grantedSkinIds: draft.grantedSkinIds,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || "Failed to save player");
        return;
      }
      await loadPlayers(token);
      message.success(`Saved ${email}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save player");
    } finally {
      setSaving(false);
    }
  }

  async function onAddPreset() {
    if (!token || !newPresetName.trim()) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/admin/nickname-presets", {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify({
          name: newPresetName.trim(),
          style: {
            ...EMPTY_NICKNAME_STYLE,
            effects: [],
          },
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || "Failed to add preset");
        return;
      }
      setNewPresetName("");
      await Promise.all([loadPlayers(token), loadPresets(token)]);
      const created = data.preset as PresetRecord | undefined;
      if (created?.name) {
        setEditingPresetName(created.name);
        setEditingStyle(created.style || EMPTY_NICKNAME_STYLE);
      }
      message.success("Preset added — configure effects below");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add preset");
    } finally {
      setSaving(false);
    }
  }

  async function onSavePresetStyle() {
    if (!token || !editingPresetName) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/admin/nickname-presets", {
        method: "PUT",
        headers: authHeaders(token),
        body: JSON.stringify({
          name: editingPresetName,
          style: editingStyle,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || "Failed to save preset style");
        return;
      }
      await loadPresets(token);
      message.success(`Saved style for ${editingPresetName}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save preset style");
    } finally {
      setSaving(false);
    }
  }

  async function onRemovePreset(name: string) {
    if (!token) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/admin/nickname-presets", {
        method: "DELETE",
        headers: authHeaders(token),
        body: JSON.stringify({ name }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || "Failed to remove preset");
        return;
      }
      if (editingPresetName === name) {
        setEditingPresetName(null);
        setEditingStyle(EMPTY_NICKNAME_STYLE);
      }
      await Promise.all([loadPlayers(token), loadPresets(token)]);
      message.success("Preset removed");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove preset");
    } finally {
      setSaving(false);
    }
  }

  async function onDeletePlayer(email: string) {
    if (!token) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/admin/players", {
        method: "DELETE",
        headers: authHeaders(token),
        body: JSON.stringify({ email }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || "Failed to delete account");
        return;
      }
      await loadPlayers(token);
      message.success(`Deleted ${email}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete account");
    } finally {
      setSaving(false);
    }
  }

  async function onDeleteLog(id: string) {
    if (!token) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/admin/logs", {
        method: "DELETE",
        headers: authHeaders(token),
        body: JSON.stringify({ id }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || "Failed to delete log");
        return;
      }
      await loadLogs(token);
      message.success("Log deleted");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete log");
    } finally {
      setSaving(false);
    }
  }

  async function onSaveAutoDelete(value: LogAutoDeletePolicy) {
    if (!token) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/admin/logs", {
        method: "PUT",
        headers: authHeaders(token),
        body: JSON.stringify({ autoDelete: value }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || "Failed to save auto-delete setting");
        return;
      }
      setAutoDelete(data.settings?.autoDelete || value);
      message.success("Auto-delete setting saved");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save auto-delete setting");
    } finally {
      setSaving(false);
    }
  }

  async function onKickTop(scoreId: string) {
    if (!token) return;
    setSaving(true);
    try {
      const response = await fetch("/api/admin/gazyava-runs", {
        method: "DELETE",
        headers: authHeaders(token),
        body: JSON.stringify({ action: "remove_from_board", scoreId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        message.error(data.error || "Failed to remove score from leaderboard");
        return;
      }
      message.success("Score removed from public leaderboard (run kept as Removed)");
      await loadGazyavaRuns(token, gazyavaModeFilter, gazyavaAuditFilter);
    } catch {
      message.error("Failed to remove score");
    } finally {
      setSaving(false);
    }
  }

  async function onDeleteRun(runId: string) {
    if (!token) return;
    setSaving(true);
    try {
      const response = await fetch("/api/admin/gazyava-runs", {
        method: "DELETE",
        headers: authHeaders(token),
        body: JSON.stringify({ action: "delete_run", runId, alsoRemoveFromBoard: false }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        message.error(data.error || "Failed to delete run log");
        return;
      }
      message.success("Run log deleted");
      await loadGazyavaRuns(token, gazyavaModeFilter, gazyavaAuditFilter);
    } catch {
      message.error("Failed to delete run log");
    } finally {
      setSaving(false);
    }
  }

  async function onClearRuns(mode: "all" | "classic" | "hardcore" | "tutorial") {
    if (!token) return;
    setSaving(true);
    try {
      const response = await fetch("/api/admin/gazyava-runs", {
        method: "DELETE",
        headers: authHeaders(token),
        body: JSON.stringify({ action: "clear_runs", mode }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        message.error(data.error || "Failed to clear runs");
        return;
      }
      message.success(`Cleared ${mode} run logs (${data.clearedCount ?? 0} removed)`);
      await loadGazyavaRuns(token, gazyavaModeFilter, gazyavaAuditFilter);
    } catch {
      message.error("Failed to clear runs");
    } finally {
      setSaving(false);
    }
  }

  async function onVoidPvpMatch(matchId: string) {
    if (!token) return;
    setSaving(true);
    try {
      const response = await fetch("/api/admin/gazyava-pvp", {
        method: "DELETE",
        headers: authHeaders(token),
        body: JSON.stringify({ action: "void_match", matchId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        message.error(data.error || "Failed to void match");
        return;
      }
      message.success(data.reverted ? "Match voided & ELO reverted" : "Match marked void");
      await Promise.all([loadPvpMatches(token, pvpFilter), loadPvpPlayers(token)]);
    } catch {
      message.error("Failed to void match");
    } finally {
      setSaving(false);
    }
  }

  async function onDeletePvpMatch(matchId: string) {
    if (!token) return;
    setSaving(true);
    try {
      const response = await fetch("/api/admin/gazyava-pvp", {
        method: "DELETE",
        headers: authHeaders(token),
        body: JSON.stringify({ action: "delete_match", matchId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        message.error(data.error || "Failed to delete PvP match");
        return;
      }
      message.success("PvP match deleted");
      await loadPvpMatches(token, pvpFilter);
    } catch {
      message.error("Failed to delete PvP match");
    } finally {
      setSaving(false);
    }
  }

  async function onOpenPvpInspector(row: AdminPvpMatchRow) {
    if (!token) return;
    setInspectingPvpMatch(row);
    setInspectingPvpDetail(null);
    setPvpInspectorLoading(true);
    setPvpInspectorVisible(true);
    setPvpEventSideTab("p1");
    setPvpEventCategoryFilter("all");
    try {
      const response = await fetch(
        `/api/admin/gazyava-pvp?matchId=${encodeURIComponent(row.id)}`,
        {
          headers: authHeaders(token),
          cache: "no-store",
        }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        message.error(data.error || "Failed to load match details");
        return;
      }
      setInspectingPvpDetail(data.detail || null);
    } catch (err: any) {
      message.error(err?.message || "Failed to load match details");
    } finally {
      setPvpInspectorLoading(false);
    }
  }

  async function onCopyPvpMatchLog() {
    if (!inspectingPvpDetail) return;
    try {
      const text = formatPvpMatchLogText(inspectingPvpDetail);
      const copied = await copyTextToClipboard(text);
      if (!copied) {
        message.error("Failed to copy 1v1 match log");
        return;
      }
      const totalEvents =
        (inspectingPvpDetail.p1Events?.length || 0) +
        (inspectingPvpDetail.p2Events?.length || 0);
      message.success(`Copied 1v1 match log (${totalEvents} total events)`);
    } catch {
      message.error("Failed to copy 1v1 match log");
    }
  }

  async function onSavePvpPlayer(playerKey: string) {
    if (!token) return;
    const draft = pvpPlayerDrafts[playerKey];
    if (!draft) return;
    setSaving(true);
    try {
      const response = await fetch("/api/admin/gazyava-pvp", {
        method: "PUT",
        headers: authHeaders(token),
        body: JSON.stringify({
          playerKey,
          ...draft,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        message.error(data.error || "Failed to update PvP player stats");
        return;
      }
      const updated: AdminPvpPlayerRow | undefined = data.player;
      if (updated) {
        setPvpPlayers((prev) =>
          prev.map((p) => (p.playerKey === updated.playerKey ? updated : p))
        );
        setPvpPlayerDrafts((prev) => ({
          ...prev,
          [updated.playerKey]: {
            elo: updated.elo,
            peakElo: updated.peakElo,
            placementsDone: updated.placementsDone,
            rankedWins: updated.rankedWins,
            rankedLosses: updated.rankedLosses,
            unrankedWins: updated.unrankedWins,
            unrankedLosses: updated.unrankedLosses,
          },
        }));
      }
      message.success(`Saved PvP stats for ${updated?.nickname || playerKey}`);
    } catch {
      message.error("Failed to update PvP player stats");
    } finally {
      setSaving(false);
    }
  }

  async function onClearPvpCooldown(playerKey: string) {
    if (!token) return;
    setSaving(true);
    try {
      const response = await fetch("/api/admin/gazyava-pvp", {
        method: "PUT",
        headers: authHeaders(token),
        body: JSON.stringify({
          playerKey,
          clearCooldown: true,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        message.error(data.error || "Failed to clear cooldown");
        return;
      }
      const updated: AdminPvpPlayerRow | undefined = data.player;
      if (updated) {
        setPvpPlayers((prev) =>
          prev.map((p) => (p.playerKey === updated.playerKey ? updated : p))
        );
      }
      message.success(`Cooldown cleared for ${updated?.nickname || playerKey}`);
    } catch {
      message.error("Failed to clear cooldown");
    } finally {
      setSaving(false);
    }
  }

  async function onDeletePvpPlayer(playerKey: string) {
    if (!token) return;
    setSaving(true);
    try {
      const response = await fetch("/api/admin/gazyava-pvp", {
        method: "DELETE",
        headers: authHeaders(token),
        body: JSON.stringify({ action: "delete_player", playerKey }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        message.error(data.error || "Failed to delete PvP player");
        return;
      }
      message.success("PvP player rating deleted");
      await loadPvpPlayers(token);
    } catch {
      message.error("Failed to delete PvP player");
    } finally {
      setSaving(false);
    }
  }

  async function onOpenRunLog(row: GazyavaRunRow) {
    if (!token) return;
    setInspectingRun(row);
    setInspectingLog(null);
    setInspectorLoading(true);
    setInspectorVisible(true);
    setEventCategoryFilter("all");
    try {
      const response = await fetch(`/api/admin/gazyava-run-log?runId=${encodeURIComponent(row.id)}`, {
        headers: authHeaders(token),
        cache: "no-store",
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        message.error(data.error || "Failed to load run log");
        return;
      }
      setInspectingLog(data.runLog);
    } catch (err: any) {
      message.error(err?.message || "Failed to load run log");
    } finally {
      setInspectorLoading(false);
    }
  }

  async function onCopyRunLogs() {
    if (!inspectingLog) return;
    try {
      const text = formatGazyavaRunLogText(inspectingRun, inspectingLog);
      const copied = await copyTextToClipboard(text);
      if (!copied) {
        message.error("Failed to copy run log");
        return;
      }
      const eventsCount = Array.isArray(inspectingLog.events) ? inspectingLog.events.length : 0;
      message.success(`Copied run log (${eventsCount} events)`);
    } catch {
      message.error("Failed to copy run log");
    }
  }

  const presetOptions = useMemo(
    () => presetNames.map((name) => ({ value: name, label: name })),
    [presetNames]
  );

  const playerColumns: ColumnsType<PlayerRow> = [
    {
      title: "Email",
      dataIndex: "email",
      key: "email",
      width: 240,
      ellipsis: true,
    },
    {
      title: "Nickname",
      dataIndex: "nickname",
      key: "nickname",
      width: 140,
    },
    {
      title: "Verified",
      dataIndex: "verified",
      key: "verified",
      width: 90,
      render: (verified: boolean) =>
        verified ? <Tag color="green">Yes</Tag> : <Tag color="default">No</Tag>,
    },
    {
      title: "Rights",
      key: "rights",
      width: 260,
      render: (_, row) => (
        <Select
          mode="multiple"
          size="small"
          style={{ width: 240 }}
          placeholder="None"
          value={drafts[row.email]?.rights ?? row.rights ?? []}
          options={RIGHT_OPTIONS}
          optionRender={(option) => {
            const meta = PLAYER_RIGHT_OPTIONS.find((o) => o.value === option.value);
            return (
              <div>
                <div>{meta?.label || String(option.value)}</div>
                <div style={{ fontSize: 11, opacity: 0.65 }}>{meta?.description}</div>
              </div>
            );
          }}
          onChange={(value) =>
            setDrafts((prev) => ({
              ...prev,
              [row.email]: {
                rights: value as PlayerRight[],
                nicknamePreset: prev[row.email]?.nicknamePreset ?? row.nicknamePreset,
                grantedSkinIds: prev[row.email]?.grantedSkinIds ?? row.grantedSkinIds ?? [],
              },
            }))
          }
        />
      ),
    },
    {
      title: "Nick preset",
      key: "nicknamePreset",
      width: 140,
      render: (_, row) => (
        <Select
          size="small"
          style={{ width: 120 }}
          value={drafts[row.email]?.nicknamePreset ?? row.nicknamePreset}
          options={presetOptions}
          onChange={(value) =>
            setDrafts((prev) => ({
              ...prev,
              [row.email]: {
                rights: prev[row.email]?.rights ?? row.rights ?? [],
                nicknamePreset: value,
                grantedSkinIds: prev[row.email]?.grantedSkinIds ?? row.grantedSkinIds ?? [],
              },
            }))
          }
        />
      ),
    },
    {
      title: "Monster skins",
      key: "grantedSkinIds",
      width: 220,
      render: (_, row) => (
        <Select
          mode="multiple"
          size="small"
          style={{ width: 200 }}
          placeholder="None"
          value={drafts[row.email]?.grantedSkinIds ?? row.grantedSkinIds ?? []}
          options={ADMIN_SKIN_OPTIONS}
          onChange={(value) =>
            setDrafts((prev) => ({
              ...prev,
              [row.email]: {
                rights: prev[row.email]?.rights ?? row.rights ?? [],
                nicknamePreset: prev[row.email]?.nicknamePreset ?? row.nicknamePreset,
                grantedSkinIds: value as AdminSkinId[],
              },
            }))
          }
        />
      ),
    },
    {
      title: "Current",
      key: "current",
      width: 180,
      render: (_, row) => (
        <Space direction="vertical" size={0}>
          {rightsTags(row.rights ?? [])}
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {row.nicknamePreset}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: "",
      key: "actions",
      width: 170,
      render: (_, row) => {
        const draft = drafts[row.email];
        const dirty =
          draft &&
          (JSON.stringify(draft.rights ?? []) !== JSON.stringify(row.rights ?? []) ||
            draft.nicknamePreset !== row.nicknamePreset ||
            JSON.stringify(draft.grantedSkinIds ?? []) !==
              JSON.stringify(row.grantedSkinIds ?? []));
        const isProtected =
          row.email.toLowerCase() === superAdminEmail.toLowerCase();
        return (
          <Space size="small">
            <Button
              type="primary"
              size="small"
              disabled={!dirty}
              loading={saving}
              onClick={() => onSavePlayer(row.email)}
            >
              Save
            </Button>
            {!isProtected ? (
              <Popconfirm
                title={`Delete account ${row.email}?`}
                description="This permanently removes the account, roles, and login data."
                okText="Delete"
                okButtonProps={{ danger: true }}
                onConfirm={() => onDeletePlayer(row.email)}
              >
                <Button danger size="small" loading={saving}>
                  Delete
                </Button>
              </Popconfirm>
            ) : null}
          </Space>
        );
      },
    },
  ];

  const logColumns: ColumnsType<LogRow> = [
    {
      title: "When",
      dataIndex: "createdAt",
      key: "createdAt",
      width: 170,
      render: (value: string) => new Date(value).toLocaleString(),
    },
    {
      title: "Action",
      key: "action",
      width: 150,
      render: (_, row) => actionTag(row.action),
    },
    {
      title: "Player",
      key: "player",
      width: 200,
      render: (_, row) => (
        <Space direction="vertical" size={0}>
          <Typography.Text>{row.nickname || "—"}</Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {row.email || "—"}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: "Level",
      dataIndex: "levelTitle",
      key: "levelTitle",
      width: 160,
      ellipsis: true,
      render: (value?: string) => value || "—",
    },
    {
      title: "Actor",
      key: "actor",
      width: 180,
      ellipsis: true,
      render: (_, row) => {
        if (!row.actorEmail && !row.actorNickname) return "—";
        return (
          <Space direction="vertical" size={0}>
            <Typography.Text>{row.actorNickname || "—"}</Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {row.actorEmail || "—"}
            </Typography.Text>
          </Space>
        );
      },
    },
    {
      title: "",
      key: "actions",
      width: 90,
      render: (_, row) => (
        <Popconfirm
          title="Delete this log entry?"
          okText="Delete"
          okButtonProps={{ danger: true }}
          onConfirm={() => onDeleteLog(row.id)}
        >
          <Button danger size="small" loading={saving}>
            Delete
          </Button>
        </Popconfirm>
      ),
    },
  ];

  const gazyavaRunColumns: ColumnsType<GazyavaRunRow> = [
    {
      title: "When",
      dataIndex: "createdAt",
      key: "createdAt",
      width: 140,
      render: (val: string) => (val ? new Date(val).toLocaleString() : "—"),
    },
    {
      title: "Mode",
      dataIndex: "mode",
      key: "mode",
      width: 110,
      render: (m: string) => {
        if (m === "hardcore") return <Tag color="red">🔥 Hardcore</Tag>;
        if (m === "tutorial") return <Tag color="cyan">🎓 Tutorial</Tag>;
        return <Tag color="blue">🌙 Classic</Tag>;
      },
    },
    {
      title: "Player",
      key: "player",
      width: 190,
      render: (_, row) => (
        <Space direction="vertical" size={2}>
          <Space size={4} wrap>
            <Typography.Text strong>{row.nickname}</Typography.Text>
            {row.isVerifiedAccount ? (
              <Tag color="green">Kaplao ✓</Tag>
            ) : (
              <Tag>Guest</Tag>
            )}
          </Space>
          {row.email ? (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {row.email}
            </Typography.Text>
          ) : null}
        </Space>
      ),
    },
    {
      title: "Score",
      key: "score",
      width: 120,
      render: (_, row) => (
        <Space size={6}>
          <Typography.Text strong style={{ fontSize: 14 }}>
            {row.score.toLocaleString()}
          </Typography.Text>
          {gazyavaRankTag(row.rank)}
        </Space>
      ),
    },
    {
      title: "Placed",
      key: "placed",
      width: 110,
      render: (_, row) => {
        if (row.achievedPosition != null) {
          return <Tag color="gold">#{row.achievedPosition}</Tag>;
        }
        if (row.boardState === "tutorial") {
          return <Tag>Tutorial</Tag>;
        }
        if (row.boardState === "too_short") {
          return <Tag>&lt;8s</Tag>;
        }
        if (row.boardState === "guest_unsubmitted") {
          return <Tag>No nick</Tag>;
        }
        return <Typography.Text type="secondary">— (Not PB)</Typography.Text>;
      },
    },
    {
      title: "Current",
      key: "current",
      width: 150,
      render: (_, row) => {
        if (row.boardState === "active" && row.currentPosition != null) {
          return (
            <Space size={4} wrap>
              <Tag color="green">#{row.currentPosition} now</Tag>
              {row.achievedPosition && row.achievedPosition !== row.currentPosition ? (
                <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                  was #{row.achievedPosition}
                </Typography.Text>
              ) : null}
            </Space>
          );
        }
        if (row.boardState === "superseded") {
          return (
            <Space size={4} wrap>
              <Tag>Overwritten</Tag>
              {row.playerCurrentPosition ? (
                <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                  Player #{row.playerCurrentPosition}
                </Typography.Text>
              ) : null}
            </Space>
          );
        }
        if (row.boardState === "removed") {
          return <Tag color="volcano">Removed</Tag>;
        }
        return (
          <Space size={4} wrap>
            <Typography.Text type="secondary">—</Typography.Text>
            {row.playerCurrentPosition ? (
              <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                PB #{row.playerCurrentPosition}
              </Typography.Text>
            ) : null}
          </Space>
        );
      },
    },
    {
      title: "Audit",
      key: "audit",
      width: 160,
      render: (_, row) => {
        if (row.auditStatus === "suspicious") {
          return (
            <Space direction="vertical" size={2}>
              <Tag color="red" style={{ fontWeight: 700 }}>
                ⚠ SUS
              </Tag>
              <Typography.Text type="danger" style={{ fontSize: 11, display: "block" }}>
                Recomp: {row.recomputedScore ?? "?"}
              </Typography.Text>
              {row.auditFlags && row.auditFlags.length > 0 ? (
                <Typography.Text type="danger" style={{ fontSize: 10, display: "block", lineHeight: 1.2 }}>
                  {row.auditFlags.join(", ")}
                </Typography.Text>
              ) : null}
            </Space>
          );
        }
        if (row.mode === "tutorial") {
          return <Tag>Tutorial</Tag>;
        }
        return (
          <Space size={4}>
            <Tag color="green">✓ OK</Tag>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              ({row.recomputedScore ?? "?"})
            </Typography.Text>
          </Space>
        );
      },
    },
    {
      title: "Ending & Stats",
      key: "endingStats",
      width: 240,
      render: (_, row) => (
        <Space direction="vertical" size={2}>
          <Typography.Text ellipsis style={{ maxWidth: 220, fontSize: 12 }}>
            {row.endingTitle || row.endingId}
          </Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 11 }}>
            ✨ {row.goldenSips} / 🥨 {row.combos} / 🔊 {row.maxNoise}% / ⏱️ {row.durationSec}s
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: "Actions",
      key: "actions",
      width: 160,
      render: (_, row) => (
        <Space size="small">
          <Button size="small" onClick={() => onOpenRunLog(row)}>
            Log
          </Button>
          {row.boardState === "active" && row.scoreId ? (
            <Popconfirm
              title="Remove this score from public leaderboard (keep run log)?"
              okText="Kick Top"
              okButtonProps={{ danger: true }}
              onConfirm={() => onKickTop(row.scoreId!)}
            >
              <Button size="small" danger loading={saving}>
                Kick Top
              </Button>
            </Popconfirm>
          ) : null}
          <Popconfirm
            title="Delete this run log?"
            okText="Delete"
            okButtonProps={{ danger: true }}
            onConfirm={() => onDeleteRun(row.id)}
          >
            <Button size="small" danger type="text" loading={saving}>
              Del
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const pvpMatchColumns: ColumnsType<AdminPvpMatchRow> = [
    {
      title: "When / Room / Type",
      dataIndex: "createdAt",
      key: "createdAt",
      width: 170,
      render: (val: string, row) => (
        <Space direction="vertical" size={2}>
          <span style={{ fontSize: 12 }}>{val ? new Date(val).toLocaleString() : "—"}</span>
          <Space size={4} wrap>
            <Typography.Text type="secondary" style={{ fontSize: 11, fontFamily: "monospace" }}>
              {row.roomCode || "—"}
            </Typography.Text>
            {row.isRanked ? (
              <Tag color="gold">🏆 Ranked</Tag>
            ) : (
              <Tag color="geekblue">🎮 Unranked</Tag>
            )}
          </Space>
        </Space>
      ),
    },
    {
      title: "Mode & Result",
      key: "mode",
      width: 155,
      render: (_, row) => (
        <Space direction="vertical" size={2}>
          <Space size={4} wrap>
            <Tag color={row.mode === "pvp_hardcore" ? "red" : "blue"}>
              {row.mode === "pvp_hardcore" ? "🔥 HC" : "🌙 Classic"}
            </Tag>
            <Tag color={row.variant === "dirty" ? "magenta" : "cyan"}>{row.variant}</Tag>
          </Space>
          <Space size={4} wrap>
            <Tag color={row.status === "settled" ? "green" : row.status === "void" ? "red" : "processing"}>
              {row.status.toUpperCase()}
            </Tag>
            {row.winReason ? <Tag>{row.winReason}</Tag> : null}
          </Space>
        </Space>
      ),
    },
    {
      title: "Players & Endings",
      key: "players",
      width: 240,
      render: (_, row) => (
        <Space direction="vertical" size={2}>
          <div>
            {row.winnerSide === "p1" ? "🏆 " : ""}
            <Typography.Text strong={row.winnerSide === "p1"}>{row.p1Nick}</Typography.Text>
            {row.p1Verified ? " ✓" : ""}{" "}
            <Typography.Text type="secondary" style={{ fontSize: 11 }}>
              [{row.p1Ending || "—"}]
            </Typography.Text>
          </div>
          <div>
            {row.winnerSide === "p2" ? "🏆 " : ""}
            <Typography.Text strong={row.winnerSide === "p2"}>{row.p2Nick || "—"}</Typography.Text>
            {row.p2Verified ? " ✓" : ""}{" "}
            <Typography.Text type="secondary" style={{ fontSize: 11 }}>
              [{row.p2Ending || "—"}]
            </Typography.Text>
          </div>
        </Space>
      ),
    },
    {
      title: "Scores",
      key: "scores",
      width: 145,
      render: (_, row) => (
        <Space direction="vertical" size={2} style={{ fontFamily: "monospace", fontSize: 12 }}>
          <span>P1: {row.p1Score} ({row.p1Duration}s)</span>
          <span>P2: {row.p2Score} ({row.p2Duration}s)</span>
        </Space>
      ),
    },
    {
      title: "ELO",
      key: "eloDelta",
      width: 175,
      render: (_, row) => {
        if (!row.isRanked) return <Tag>Unranked</Tag>;
        const fmt = (d: number) => (d > 0 ? `+${d}` : String(d));
        return (
          <Space direction="vertical" size={2} style={{ fontFamily: "monospace", fontWeight: 700 }}>
            <Tag color={row.p1EloDelta > 0 ? "green" : row.p1EloDelta < 0 ? "red" : "default"}>
              P1: {row.p1EloBefore} → {row.p1EloAfter} ({fmt(row.p1EloDelta)})
            </Tag>
            <Tag color={row.p2EloDelta > 0 ? "green" : row.p2EloDelta < 0 ? "red" : "default"}>
              P2: {row.p2EloBefore} → {row.p2EloAfter} ({fmt(row.p2EloDelta)})
            </Tag>
          </Space>
        );
      },
    },
    {
      title: "Neural Effort",
      key: "effort",
      width: 235,
      render: (_, row) => (
        <Space direction="vertical" size={2}>
          <Space size={4} wrap>
            {pvpEffortTag(row.p1Effort, "P1")}
            {row.p1Audit === "suspicious" ? <Tag color="red">⚠ SUS</Tag> : null}
          </Space>
          <Space size={4} wrap>
            {pvpEffortTag(row.p2Effort, "P2")}
            {row.p2Audit === "suspicious" ? <Tag color="red">⚠ SUS</Tag> : null}
          </Space>
        </Space>
      ),
    },
    {
      title: "Anti-Farm / Flags",
      key: "flags",
      width: 210,
      render: (_, row) => (
        <Space size={[4, 4]} wrap>
          {!row.flags || row.flags.length === 0 ? (
            <Tag color="green">clean</Tag>
          ) : (
            row.flags.map((flag) => (
              <Tag
                key={flag}
                color={
                  flag.includes("alt") || flag.includes("sus") || flag.includes("low_effort")
                    ? "red"
                    : flag === "unranked"
                    ? "default"
                    : "orange"
                }
              >
                {flag}
              </Tag>
            ))
          )}
          {row.overlapRatio !== null ? (
            <Tag color={row.overlapRatio < 0.12 ? "red" : "blue"}>
              2-tab overlap: {Math.round(row.overlapRatio * 100)}%
            </Tag>
          ) : null}
        </Space>
      ),
    },
    {
      title: "Actions",
      key: "actions",
      width: 245,
      render: (_, row) => (
        <Space size="small" wrap>
          <Button size="small" onClick={() => onOpenPvpInspector(row)}>
            Inspect
          </Button>
          {row.isRanked && row.status !== "void" ? (
            <Popconfirm
              title="Void this match and revert ELO deltas?"
              okText="Void & Revert"
              okButtonProps={{ danger: true }}
              onConfirm={() => onVoidPvpMatch(row.id)}
            >
              <Button size="small" danger loading={saving}>
                Void &amp; Revert ELO
              </Button>
            </Popconfirm>
          ) : null}
          <Popconfirm
            title="Permanently delete this match row?"
            okText="Delete"
            okButtonProps={{ danger: true }}
            onConfirm={() => onDeletePvpMatch(row.id)}
          >
            <Button size="small" danger type="text" loading={saving}>
              Del
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const filteredPvpPlayers = useMemo(() => {
    const q = pvpPlayerSearch.trim().toLowerCase();
    if (!q) return pvpPlayers;
    return pvpPlayers.filter(
      (p) =>
        p.nickname.toLowerCase().includes(q) ||
        (p.email && p.email.toLowerCase().includes(q)) ||
        p.profileId.toLowerCase().includes(q) ||
        p.playerKey.toLowerCase().includes(q)
    );
  }, [pvpPlayers, pvpPlayerSearch]);

  const updatePvpPlayerDraft = (
    row: AdminPvpPlayerRow,
    updater: (cur: AdminPvpPlayerDraft) => Partial<AdminPvpPlayerDraft>
  ) => {
    setPvpPlayerDrafts((prev) => {
      const cur: AdminPvpPlayerDraft = prev[row.playerKey] || {
        elo: row.elo,
        peakElo: row.peakElo,
        placementsDone: row.placementsDone,
        rankedWins: row.rankedWins,
        rankedLosses: row.rankedLosses,
        unrankedWins: row.unrankedWins,
        unrankedLosses: row.unrankedLosses,
      };
      return {
        ...prev,
        [row.playerKey]: { ...cur, ...updater(cur) },
      };
    });
  };

  const pvpPlayerColumns: ColumnsType<AdminPvpPlayerRow> = [
    {
      title: "Player",
      key: "player",
      width: 240,
      render: (_, row) => {
        const draft = pvpPlayerDrafts[row.playerKey];
        const lg = getClientGazyavaLeague(
          draft?.elo ?? row.elo,
          draft?.placementsDone ?? row.placementsDone
        );
        const cdMs = row.cooldownUntil ? new Date(row.cooldownUntil).getTime() - Date.now() : 0;
        const hasCd = Number.isFinite(cdMs) && cdMs > 1000;
        return (
          <Space direction="vertical" size={2}>
            <Space size={4} wrap>
              <Typography.Text strong>{row.nickname}</Typography.Text>
              {row.isVerifiedAccount ? (
                <Tag color="green">Kaplao ✓</Tag>
              ) : (
                <Tag>Guest</Tag>
              )}
              {hasCd ? (
                <Tag color="volcano">⏳ CD {Math.ceil(cdMs / 1000)}s</Tag>
              ) : null}
            </Space>
            <Typography.Text type="secondary" style={{ fontSize: 11 }}>
              {row.email || row.profileId}
            </Typography.Text>
            <Space size={4} wrap>
              <Tag color="purple">
                {lg.emoji} {lg.title}
              </Tag>
              {row.voidMatches > 0 ? (
                <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                  Void: {row.voidMatches}
                </Typography.Text>
              ) : null}
            </Space>
          </Space>
        );
      },
    },
    {
      title: "ELO",
      key: "elo",
      width: 95,
      render: (_, row) => {
        const draft = pvpPlayerDrafts[row.playerKey];
        return (
          <InputNumber
            size="small"
            min={100}
            max={6000}
            style={{ width: 82 }}
            value={draft?.elo ?? row.elo}
            onChange={(val) =>
              updatePvpPlayerDraft(row, () => ({
                elo: typeof val === "number" ? val : row.elo,
              }))
            }
          />
        );
      },
    },
    {
      title: "Peak ELO",
      key: "peakElo",
      width: 95,
      render: (_, row) => {
        const draft = pvpPlayerDrafts[row.playerKey];
        return (
          <InputNumber
            size="small"
            min={100}
            max={6000}
            style={{ width: 82 }}
            value={draft?.peakElo ?? row.peakElo}
            onChange={(val) =>
              updatePvpPlayerDraft(row, () => ({
                peakElo: typeof val === "number" ? val : row.peakElo,
              }))
            }
          />
        );
      },
    },
    {
      title: "Calib",
      key: "placementsDone",
      width: 75,
      render: (_, row) => {
        const draft = pvpPlayerDrafts[row.playerKey];
        return (
          <InputNumber
            size="small"
            min={0}
            max={3}
            style={{ width: 60 }}
            value={draft?.placementsDone ?? row.placementsDone}
            onChange={(val) =>
              updatePvpPlayerDraft(row, () => ({
                placementsDone: typeof val === "number" ? val : row.placementsDone,
              }))
            }
          />
        );
      },
    },
    {
      title: "Ranked W / L",
      key: "rankedWL",
      width: 170,
      render: (_, row) => {
        const draft = pvpPlayerDrafts[row.playerKey];
        const w = draft?.rankedWins ?? row.rankedWins;
        const l = draft?.rankedLosses ?? row.rankedLosses;
        const wr = w + l > 0 ? Math.round((w / (w + l)) * 100) : 0;
        return (
          <Space direction="vertical" size={2}>
            <Space size={4}>
              <InputNumber
                size="small"
                min={0}
                max={99999}
                style={{ width: 62 }}
                value={w}
                onChange={(val) =>
                  updatePvpPlayerDraft(row, () => ({
                    rankedWins: typeof val === "number" ? val : row.rankedWins,
                  }))
                }
              />
              <span>/</span>
              <InputNumber
                size="small"
                min={0}
                max={99999}
                style={{ width: 62 }}
                value={l}
                onChange={(val) =>
                  updatePvpPlayerDraft(row, () => ({
                    rankedLosses: typeof val === "number" ? val : row.rankedLosses,
                  }))
                }
              />
            </Space>
            <Typography.Text type="secondary" style={{ fontSize: 11 }}>
              WR: {wr}%
            </Typography.Text>
          </Space>
        );
      },
    },
    {
      title: "Unranked W / L",
      key: "unrankedWL",
      width: 170,
      render: (_, row) => {
        const draft = pvpPlayerDrafts[row.playerKey];
        const w = draft?.unrankedWins ?? row.unrankedWins;
        const l = draft?.unrankedLosses ?? row.unrankedLosses;
        const wr = w + l > 0 ? Math.round((w / (w + l)) * 100) : 0;
        return (
          <Space direction="vertical" size={2}>
            <Space size={4}>
              <InputNumber
                size="small"
                min={0}
                max={99999}
                style={{ width: 62 }}
                value={w}
                onChange={(val) =>
                  updatePvpPlayerDraft(row, () => ({
                    unrankedWins: typeof val === "number" ? val : row.unrankedWins,
                  }))
                }
              />
              <span>/</span>
              <InputNumber
                size="small"
                min={0}
                max={99999}
                style={{ width: 62 }}
                value={l}
                onChange={(val) =>
                  updatePvpPlayerDraft(row, () => ({
                    unrankedLosses: typeof val === "number" ? val : row.unrankedLosses,
                  }))
                }
              />
            </Space>
            <Typography.Text type="secondary" style={{ fontSize: 11 }}>
              WR: {wr}%
            </Typography.Text>
          </Space>
        );
      },
    },
    {
      title: "Actions",
      key: "actions",
      width: 265,
      render: (_, row) => {
        const draft = pvpPlayerDrafts[row.playerKey];
        const dirty = Boolean(
          draft &&
            (draft.elo !== row.elo ||
              draft.peakElo !== row.peakElo ||
              draft.placementsDone !== row.placementsDone ||
              draft.rankedWins !== row.rankedWins ||
              draft.rankedLosses !== row.rankedLosses ||
              draft.unrankedWins !== row.unrankedWins ||
              draft.unrankedLosses !== row.unrankedLosses)
        );
        const cdMs = row.cooldownUntil ? new Date(row.cooldownUntil).getTime() - Date.now() : 0;
        const hasCd = Number.isFinite(cdMs) && cdMs > 1000;
        return (
          <Space size={4} wrap>
            <Button
              type="primary"
              size="small"
              disabled={!dirty}
              loading={saving}
              onClick={() => onSavePvpPlayer(row.playerKey)}
            >
              Save
            </Button>
            <Button
              size="small"
              onClick={() =>
                updatePvpPlayerDraft(row, (cur) => ({
                  elo: 4000,
                  peakElo: Math.max(4000, cur.peakElo),
                  placementsDone: 3,
                }))
              }
            >
              4k
            </Button>
            <Button
              size="small"
              onClick={() =>
                updatePvpPlayerDraft(row, () => ({
                  elo: 1200,
                  placementsDone: 0,
                }))
              }
            >
              0/3
            </Button>
            {hasCd ? (
              <Button
                size="small"
                loading={saving}
                onClick={() => onClearPvpCooldown(row.playerKey)}
              >
                No CD
              </Button>
            ) : null}
            <Popconfirm
              title={`Delete PvP rating record for ${row.nickname}?`}
              okText="Delete"
              okButtonProps={{ danger: true }}
              onConfirm={() => onDeletePvpPlayer(row.playerKey)}
            >
              <Button size="small" danger type="text" loading={saving}>
                Del
              </Button>
            </Popconfirm>
          </Space>
        );
      },
    },
  ];

  const filteredEvents = useMemo(
    () => filterGazyavaEvents(inspectingLog?.events || [], eventCategoryFilter),
    [inspectingLog, eventCategoryFilter]
  );

  const activePvpEvents = useMemo(() => {
    if (!inspectingPvpDetail) return [];
    return pvpEventSideTab === "p1"
      ? inspectingPvpDetail.p1Events || []
      : inspectingPvpDetail.p2Events || [];
  }, [inspectingPvpDetail, pvpEventSideTab]);

  const filteredPvpEvents = useMemo(
    () => filterGazyavaEvents(activePvpEvents, pvpEventCategoryFilter),
    [activePvpEvents, pvpEventCategoryFilter]
  );

  function getEventActionTag(type: string) {
    if (type === "toilet_shame" || type === "event_miss" || type.includes("stun") || type.includes("explode") || type.includes("apocalypse") || type.includes("miss") || type.includes("shame")) {
      return <Tag color="red">{type}</Tag>;
    }
    if (type === "toilet_flush" || type === "push_dismiss" || type.startsWith("score_") || type.includes("gold") || type.includes("combo") || type.includes("victory")) {
      return <Tag color="gold">{type}</Tag>;
    }
    if (type === "hrumka" || type.startsWith("drink_") || type.startsWith("ice_") || type === "shake" || type.startsWith("freezer_") || type === "energy_pulse_tick") {
      return <Tag color="blue">{type}</Tag>;
    }
    if (type.startsWith("shop_")) {
      return <Tag color="purple">{type}</Tag>;
    }
    if (type.startsWith("event_") || type.startsWith("raid_") || type.startsWith("toilet_")) {
      return <Tag color="orange">{type}</Tag>;
    }
    return <Tag>{type}</Tag>;
  }

  function renderEventDetails(details: any) {
    if (!details || typeof details !== "object" || Object.keys(details).length === 0) {
      return <span style={{ color: "#999" }}>—</span>;
    }
    return (
      <Space size={6} wrap style={{ fontSize: 12 }}>
        {Object.entries(details).map(([k, v]) => (
          <span key={k} style={{ background: "rgba(128,128,128,0.12)", padding: "1px 5px", borderRadius: 3 }}>
            <span style={{ opacity: 0.78 }}>{k}:</span>{" "}
            <strong style={{ color: typeof v === "number" ? "#1890ff" : "inherit" }}>
              {typeof v === "object" ? JSON.stringify(v) : String(v)}
            </strong>
          </span>
        ))}
      </Space>
    );
  }

  function renderStateSnapshot(s: any) {
    if (!s) return <span style={{ color: "#999" }}>—</span>;
    return (
      <span style={{ fontSize: 11, fontFamily: "monospace", whiteSpace: "nowrap" }}>
        🏆{s.sc ?? 0} 🪙{s.cp ?? 0} 🏜️{s.th ?? 0}% 🔊{s.ns ?? 0}% 🍬{s.sg ?? 0}% ❤️{s.pl ?? 72} 🚽{s.bl ?? 0}%
      </span>
    );
  }

  const inspectorEventColumns: ColumnsType<any> = [
    {
      title: "t",
      dataIndex: "t",
      key: "t",
      width: 75,
      render: (t: number) => (
        <span style={{ fontFamily: "monospace", fontSize: 12 }}>
          {typeof t === "number" ? t.toFixed(2) : t}s
        </span>
      ),
    },
    {
      title: "Clock",
      key: "clock",
      width: 105,
      render: (_, ev: any) => (
        <span style={{ fontFamily: "monospace", fontSize: 12 }}>
          {ev.gt || "03:17"} · A{ev.act ?? 1}
        </span>
      ),
    },
    {
      title: "Action",
      dataIndex: "type",
      key: "type",
      width: 160,
      render: (type: string) => getEventActionTag(type),
    },
    {
      title: "Details",
      dataIndex: "d",
      key: "details",
      render: (d: any) => renderEventDetails(d),
    },
    {
      title: "State Snapshot",
      dataIndex: "s",
      key: "state",
      width: 250,
      render: (s: any) => renderStateSnapshot(s),
    },
  ];

  if (loading) {
    return (
      <>
        <MobileNav isSignedIn={false} />
        <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
          <Card style={{ width: 960, maxWidth: "96vw" }}>Loading…</Card>
        </main>
      </>
    );
  }

  // Show login form if no token OR if there's an error (e.g. no admin rights)
  if (!token || error) {
    return (
      <>
        <MobileNav isSignedIn={false} />
        <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
          <Card style={{ width: 420, maxWidth: "92vw", boxShadow: "0 12px 40px rgba(20,40,80,0.12)" }}>
        <Typography.Title level={2} style={{ marginTop: 0 }}>
          Admin panel
        </Typography.Title>
        <Typography.Paragraph type="secondary">
          Sign in with the super admin account to manage players and roles.
        </Typography.Paragraph>
        {error ? <Alert type="error" message={error} showIcon style={{ marginBottom: 16 }} /> : null}
        <Form layout="vertical" onFinish={onLogin} requiredMark={false}>
          <Form.Item label="Email" name="login" rules={[{ required: true, message: "Enter email" }]}>
            <Input size="large" placeholder="Email" />
          </Form.Item>
          <Form.Item
            label="Password"
            name="password"
            rules={[{ required: true, message: "Enter password" }]}
          >
            <Input.Password size="large" />
          </Form.Item>
          <Button type="primary" htmlType="submit" size="large" block loading={saving}>
            Sign in
          </Button>
        </Form>
        <Typography.Paragraph style={{ marginTop: 20, marginBottom: 0, textAlign: "center" }}>
          <Link href="/">Back to site</Link>
        </Typography.Paragraph>
      </Card>
        </main>
      </>
    );
  }

  return (
    <>
      <MobileNav 
        isSignedIn={true} 
        nickname={adminNickname}
        isSuperAdmin={true}
      />
      <main style={{ minHeight: "100vh", padding: 24, display: "flex", justifyContent: "center" }}>
        <Card style={{ width: 1100, maxWidth: "96vw", boxShadow: "0 12px 40px rgba(20,40,80,0.12)" }}>
      <Space direction="vertical" size="large" style={{ width: "100%" }}>
        <div>
          <Typography.Title level={2} style={{ marginTop: 0, marginBottom: 8 }}>
            Kaplao admin
          </Typography.Title>
          <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
            Super admin root: {superAdminEmail} (always has Web Console). Assign independent rights
            and nickname presets. Rights work like skins — pick any combination per player.
          </Typography.Paragraph>
        </div>

        {error ? <Alert type="error" message={error} showIcon closable onClose={() => setError("")} /> : null}

        <Tabs
          items={[
            {
              key: "players",
              label: `Players (${players.length})`,
              children: (
                <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                  <Alert
                    type="warning"
                    showIcon
                    message="Rights"
                    description={
                      <>
                        <b>Level Purge</b> — delete levels from public servers. <b>Game Host</b> —
                        permanent in-game admin powers (like the host). <b>Web Console</b> — access
                        this website admin panel. Assign any combination. Changes apply after they
                        rejoin a game (Web Console applies on next login here).
                      </>
                    }
                  />
                  <Table
                    rowKey="email"
                    size="small"
                    loading={loading}
                    dataSource={players}
                    columns={playerColumns}
                    pagination={{ pageSize: 20, showSizeChanger: true }}
                    scroll={{ x: 900 }}
                  />
                </Space>
              ),
            },
            {
              key: "presets",
              label: "Nickname presets",
              children: (
                <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                  <Alert
                    type="info"
                    showIcon
                    message="Full nickname customization"
                    description={
                      <>
                        Built-in <Tag>none</Tag> is plain text (no effects). Create a custom preset,
                        then edit font name (string matching Unity registry), base hex color, and as
                        many Easy Text Effects as you want (gradient, move, rotate, scale, composite,
                        per-vertex).
                      </>
                    }
                  />

                  <Space.Compact style={{ width: "100%", maxWidth: 420 }}>
                    <Input
                      placeholder="new_preset_name"
                      value={newPresetName}
                      onChange={(e) => setNewPresetName(e.target.value)}
                      onPressEnter={onAddPreset}
                    />
                    <Button type="primary" loading={saving} onClick={onAddPreset}>
                      Add preset
                    </Button>
                  </Space.Compact>

                  <List
                    bordered
                    header="Custom presets"
                    locale={{ emptyText: "No custom presets yet." }}
                    dataSource={customPresets}
                    renderItem={(item) => (
                      <List.Item
                        actions={[
                          <Button
                            key="edit"
                            size="small"
                            type={editingPresetName === item.name ? "primary" : "default"}
                            onClick={() => {
                              setEditingPresetName(item.name);
                              setEditingStyle(item.style || EMPTY_NICKNAME_STYLE);
                            }}
                          >
                            Edit style
                          </Button>,
                          <Popconfirm
                            key="remove"
                            title={`Remove preset "${item.name}"?`}
                            onConfirm={() => onRemovePreset(item.name)}
                          >
                            <Button danger size="small" loading={saving}>
                              Remove
                            </Button>
                          </Popconfirm>,
                        ]}
                      >
                        <List.Item.Meta
                          title={<Tag>{item.name}</Tag>}
                          description={
                            <>
                              {item.style?.fontName ? `font: ${item.style.fontName} · ` : ""}
                              {(item.style?.effects?.length || 0)} effect(s)
                              {item.createdBy
                                ? ` · ${item.createdBy} · ${new Date(item.createdAt).toLocaleString()}`
                                : ` · ${new Date(item.createdAt).toLocaleString()}`}
                            </>
                          }
                        />
                      </List.Item>
                    )}
                  />

                  {editingPresetName ? (
                    <Card
                      title={`Edit preset: ${editingPresetName}`}
                      extra={
                        <Button type="primary" loading={saving} onClick={onSavePresetStyle}>
                          Save style
                        </Button>
                      }
                    >
                      <NicknamePresetStyleEditor value={editingStyle} onChange={setEditingStyle} />
                    </Card>
                  ) : null}

                  <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
                    All available presets: {presetNames.join(", ")}
                  </Typography.Paragraph>
                </Space>
              ),
            },
            {
              key: "logs",
              label: `Logs (${logs.length})`,
              children: (
                <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                  <Alert
                    type="info"
                    showIcon
                    message="Player action logs"
                    description="Login, logout, world enter, server join, level publish/delete. Stored on Timeweb (Supabase or local JSON fallback)."
                  />
                  <Space wrap align="center">
                    <Typography.Text>Auto-delete logs older than:</Typography.Text>
                    <Select
                      style={{ minWidth: 180 }}
                      value={autoDelete}
                      options={LOG_AUTO_DELETE_OPTIONS}
                      onChange={onSaveAutoDelete}
                      loading={saving}
                    />
                    <Button onClick={() => token && loadLogs(token)} loading={logsLoading}>
                      Refresh
                    </Button>
                  </Space>
                  <Table
                    rowKey="id"
                    size="small"
                    loading={logsLoading}
                    dataSource={logs}
                    columns={logColumns}
                    pagination={{ pageSize: 25, showSizeChanger: true }}
                    scroll={{ x: 900 }}
                  />
                </Space>
              ),
            },
            {
              key: "devchat",
              label: `Dev Chat${conversations.filter(c => c.unreadCount > 0).length > 0 ? ` (${conversations.filter(c => c.unreadCount > 0).length} unread)` : ""}`,
              children: <DevChatTab token={token} adminNickname={adminNickname} onConversationsChange={setConversations} />,
            },
            {
              key: "gazyava",
              label: `Gazyava Runs (${gazyavaRuns.length})`,
              children: (
                <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                  <Alert
                    type="info"
                    showIcon
                    message="03:17. ПРОТОКОЛ ГАЗЯВА — Complete Chronological Run History Log"
                    description="Every played run is logged here (newest first). Shows placed rank at finish, live current rank on /gazyava, and full anti-cheat verification. Admins can inspect input logs or kick suspicious scores off the public board."
                  />
                  <Space wrap align="center" style={{ justifyContent: "space-between", width: "100%" }}>
                    <Space wrap align="center">
                      <Select<"all" | "classic" | "hardcore" | "tutorial">
                        value={gazyavaModeFilter}
                        style={{ width: 150 }}
                        onChange={(val) => {
                          setGazyavaModeFilter(val);
                          if (token) loadGazyavaRuns(token, val, gazyavaAuditFilter);
                        }}
                        options={[
                          { value: "all", label: "All modes" },
                          { value: "classic", label: "🌙 Classic" },
                          { value: "hardcore", label: "🔥 Hardcore" },
                          { value: "tutorial", label: "🎓 Tutorial" },
                        ]}
                      />
                      <Select<"all" | "suspicious" | "active">
                        value={gazyavaAuditFilter}
                        style={{ width: 170 }}
                        onChange={(val) => {
                          setGazyavaAuditFilter(val);
                          if (token) loadGazyavaRuns(token, gazyavaModeFilter, val);
                        }}
                        options={[
                          { value: "all", label: "All runs" },
                          { value: "suspicious", label: "⚠ Suspicious only" },
                          { value: "active", label: "🏆 On Board Now" },
                        ]}
                      />
                      <Button
                        onClick={() => token && loadGazyavaRuns(token, gazyavaModeFilter, gazyavaAuditFilter)}
                        loading={gazyavaLoading}
                      >
                        Refresh
                      </Button>
                    </Space>
                    <Popconfirm
                      title={`Clear ALL ${gazyavaModeFilter === "all" ? "run logs" : `${gazyavaModeFilter} run logs`}?`}
                      description="This action cannot be undone. Run history logs will be permanently deleted."
                      okText="Yes, Clear"
                      okButtonProps={{ danger: true }}
                      onConfirm={() => onClearRuns(gazyavaModeFilter)}
                    >
                      <Button danger loading={saving}>
                        Clear {gazyavaModeFilter === "all" ? "All" : gazyavaModeFilter} Run Logs
                      </Button>
                    </Popconfirm>
                  </Space>
                  <Table
                    rowKey="id"
                    size="small"
                    loading={gazyavaLoading}
                    dataSource={gazyavaRuns}
                    columns={gazyavaRunColumns}
                    pagination={{ pageSize: 25, showSizeChanger: true }}
                    scroll={{ x: 1200 }}
                  />
                </Space>
              ),
            },
            {
              key: "gazyava_pvp",
              label: `PvP 1v1 (${pvpMatches.length})`,
              children: (
                <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                  <Alert
                    type="info"
                    showIcon
                    message="03:17. ПРОТОКОЛ ГАЗЯВА — 1v1 PvP Matches, Neural Effort & Player Stats Control"
                    description="Inspect ALL 1v1 duels (Ranked & Unranked) with full audit, neural effort, two-tab overlap metrics, and event timelines — or edit any player's ELO, calibration, W/L, and cooldowns."
                  />
                  <Radio.Group
                    value={pvpSubView}
                    onChange={(e) => {
                      const next = e.target.value as "matches" | "players";
                      setPvpSubView(next);
                      if (next === "players" && token) {
                        loadPvpPlayers(token);
                      } else if (next === "matches" && token) {
                        loadPvpMatches(token, pvpFilter);
                      }
                    }}
                    buttonStyle="solid"
                  >
                    <Radio.Button value="matches">
                      ⚔️ All 1v1 Matches ({pvpMatches.length})
                    </Radio.Button>
                    <Radio.Button value="players">
                      👤 Players &amp; Stats Control ({pvpPlayers.length})
                    </Radio.Button>
                  </Radio.Group>

                  {pvpSubView === "matches" ? (
                    <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                      <Space wrap align="center" style={{ justifyContent: "space-between", width: "100%" }}>
                        <Space wrap align="center">
                          <Select<"all" | "ranked" | "unranked" | "flagged">
                            value={pvpFilter}
                            style={{ width: 185 }}
                            onChange={(val) => {
                              setPvpFilter(val);
                              if (token) loadPvpMatches(token, val);
                            }}
                            options={[
                              { value: "all", label: "All 1v1" },
                              { value: "ranked", label: "🏆 Ranked Only" },
                              { value: "unranked", label: "🎮 Unranked Only" },
                              { value: "flagged", label: "⚠ Flagged / Void" },
                            ]}
                          />
                          <Button
                            onClick={() => token && loadPvpMatches(token, pvpFilter)}
                            loading={pvpLoading}
                          >
                            Refresh
                          </Button>
                        </Space>
                      </Space>
                      <Table
                        rowKey="id"
                        size="small"
                        loading={pvpLoading}
                        dataSource={pvpMatches}
                        columns={pvpMatchColumns}
                        pagination={{ pageSize: 25, showSizeChanger: true }}
                        scroll={{ x: 1400 }}
                      />
                    </Space>
                  ) : (
                    <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                      <Space wrap align="center" style={{ justifyContent: "space-between", width: "100%" }}>
                        <Space wrap align="center">
                          <Input
                            allowClear
                            placeholder="Search nickname, email, profileId, playerKey..."
                            style={{ width: 320 }}
                            value={pvpPlayerSearch}
                            onChange={(e) => setPvpPlayerSearch(e.target.value)}
                          />
                          <Button
                            onClick={() => token && loadPvpPlayers(token)}
                            loading={pvpPlayersLoading}
                          >
                            Refresh
                          </Button>
                        </Space>
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                          Showing {filteredPvpPlayers.length} of {pvpPlayers.length} players
                        </Typography.Text>
                      </Space>
                      <Table
                        rowKey="playerKey"
                        size="small"
                        loading={pvpPlayersLoading}
                        dataSource={filteredPvpPlayers}
                        columns={pvpPlayerColumns}
                        pagination={{ pageSize: 25, showSizeChanger: true }}
                        scroll={{ x: 1180 }}
                      />
                    </Space>
                  )}
                </Space>
              ),
            },
            {
              key: "economy",
              label: "💰 Экономика",
              children: <EconomyTab token={token} />,
            },
          ]}
        />

        <Space>
          <Button onClick={() => router.push("/")}>Back to site</Button>
        </Space>
      </Space>
        </Card>
      </main>

      <Modal
        width={980}
        centered
        open={inspectorVisible}
        onCancel={() => setInspectorVisible(false)}
        footer={null}
        title={
          <Space size="middle" align="center" wrap style={{ paddingRight: 28 }}>
            <span>Gazyava Run Log Inspector</span>
            {inspectingRun ? (
              <Tag
                color={
                  inspectingRun.mode === "hardcore"
                    ? "red"
                    : inspectingRun.mode === "tutorial"
                    ? "cyan"
                    : "blue"
                }
              >
                {inspectingRun.mode.toUpperCase()}
              </Tag>
            ) : null}
            <Button
              type="primary"
              size="small"
              onClick={onCopyRunLogs}
              disabled={inspectorLoading || !inspectingLog}
            >
              📋 Copy run logs
            </Button>
          </Space>
        }
      >
        {inspectorLoading ? (
          <div style={{ padding: "40px 0", textAlign: "center" }}>
            <Spin tip="Loading detailed run log..." />
          </div>
        ) : !inspectingLog ? (
          <Alert
            type="warning"
            showIcon
            message="No Run Log Found"
            description="This score was either submitted before Patch 5.1 (legacy run) or the run log could not be loaded."
          />
        ) : (
          <Space direction="vertical" size="middle" style={{ width: "100%" }}>
            {/* Run Header Overview */}
            <Card size="small">
              <Space direction="vertical" size={8} style={{ width: "100%" }}>
                <Space wrap style={{ justifyContent: "space-between", width: "100%" }}>
                  <Space size={8} wrap align="center">
                    <Typography.Text strong style={{ fontSize: 16 }}>
                      {inspectingRun?.nickname || inspectingLog.nickname}
                    </Typography.Text>
                    {inspectingRun?.isVerifiedAccount ? (
                      <Tag color="green">Kaplao ✓</Tag>
                    ) : (
                      <Tag>Guest</Tag>
                    )}
                    {inspectingRun?.email || inspectingLog.email ? (
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        ({inspectingRun?.email || inspectingLog.email})
                      </Typography.Text>
                    ) : null}
                    <Tag color="purple">{inspectingRun?.endingTitle || "Run"}</Tag>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      ⏱️ {inspectingRun?.durationSec || inspectingLog.summary?.durationSec || 0}s
                    </Typography.Text>
                    {/* Placed Tag */}
                    {inspectingRun?.achievedPosition != null ? (
                      <Tag color="gold">Placed: #{inspectingRun.achievedPosition}</Tag>
                    ) : inspectingRun?.boardState === "tutorial" ? (
                      <Tag>Placed: Tutorial</Tag>
                    ) : inspectingRun?.boardState === "too_short" ? (
                      <Tag>Placed: &lt;8s</Tag>
                    ) : inspectingRun?.boardState === "guest_unsubmitted" ? (
                      <Tag>Placed: No nick</Tag>
                    ) : inspectingRun ? (
                      <Tag>Placed: Not PB</Tag>
                    ) : null}
                    {/* Current Tag */}
                    {inspectingRun?.boardState === "active" && inspectingRun.currentPosition != null ? (
                      <Tag color="green">Current: #{inspectingRun.currentPosition} now</Tag>
                    ) : inspectingRun?.boardState === "superseded" ? (
                      <Tag>Current: Overwritten</Tag>
                    ) : inspectingRun?.boardState === "removed" ? (
                      <Tag color="volcano">Current: Removed</Tag>
                    ) : inspectingRun ? (
                      <Tag>Current: —</Tag>
                    ) : null}
                  </Space>

                  {/* Status Badge */}
                  <div>
                    {inspectingLog.auditStatus === "suspicious" ? (
                      <Tag color="red" style={{ fontSize: 14, padding: "4px 10px", fontWeight: 700 }}>
                        ⚠ SUSPICIOUS
                      </Tag>
                    ) : inspectingLog.auditStatus === "clean" ? (
                      <Tag color="green" style={{ fontSize: 14, padding: "4px 10px", fontWeight: 700 }}>
                        ✓ CLEAN
                      </Tag>
                    ) : (
                      <Tag color="cyan" style={{ fontSize: 14, padding: "4px 10px", fontWeight: 700 }}>
                        🎓 TUTORIAL / UNVERIFIED
                      </Tag>
                    )}
                  </div>
                </Space>

                {/* Score comparison & Audit flags */}
                {(() => {
                  const claimedVal = inspectingLog.claimedScore ?? inspectingRun?.score ?? 0;
                  const recomputedVal = inspectingLog.recomputedScore ?? inspectingRun?.recomputedScore ?? null;
                  return (
                    <Space wrap size={16} align="center">
                      <div>
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>Claimed: </Typography.Text>
                        <Typography.Text strong style={{ fontSize: 15 }}>
                          {claimedVal.toLocaleString()}
                        </Typography.Text>
                      </div>
                      <div>
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>Recomputed: </Typography.Text>
                        <Typography.Text
                          strong
                          style={{
                            fontSize: 15,
                            color:
                              recomputedVal === null
                                ? undefined
                                : inspectingLog.auditStatus === "suspicious"
                                ? "#cf1322"
                                : "#389e0d",
                          }}
                        >
                          {recomputedVal === null ? "—" : recomputedVal.toLocaleString()}
                        </Typography.Text>
                      </div>
                      <div>
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>Diff: </Typography.Text>
                        <Typography.Text style={{ fontSize: 13, fontFamily: "monospace" }}>
                          {recomputedVal === null ? "—" : `${(claimedVal - recomputedVal).toLocaleString()} pts`}
                        </Typography.Text>
                      </div>
                    </Space>
                  );
                })()}

                {/* Audit flags banner */}
                {inspectingLog.auditFlags && inspectingLog.auditFlags.length > 0 ? (
                  <div style={{ marginTop: 4 }}>
                    <Space wrap size={4}>
                      <Typography.Text type="danger" strong style={{ fontSize: 12 }}>Flags: </Typography.Text>
                      {inspectingLog.auditFlags.map((flag: string) => (
                        <Tag color="error" key={flag} style={{ fontWeight: 600 }}>
                          {flag}
                        </Tag>
                      ))}
                    </Space>
                  </div>
                ) : null}

                {/* Stats summary row */}
                {inspectingLog.summary ? (
                  <div style={{ fontSize: 12, opacity: 0.78, paddingTop: 4, borderTop: "1px dashed rgba(128,128,128,0.28)" }}>
                    <Space wrap size={12}>
                      <span>🪙 Caps: {inspectingLog.summary.totalCapsEarned ?? 0}</span>
                      <span>✨ Gold: {inspectingLog.summary.goldenSips ?? 0}</span>
                      <span>🥨 Combos: {inspectingLog.summary.combos ?? 0}</span>
                      <span>❤️ Peak Pulse: {inspectingLog.summary.peakPulse ?? 72}</span>
                      <span>🔊 Max Noise: {inspectingLog.summary.maxNoise ?? 0}%</span>
                      <span>🛒 Upgrades: {inspectingLog.summary.shopPurchases ?? 0}</span>
                      <span>🚽 Unflushed: {inspectingLog.summary.unflushedCount ?? 0}</span>
                      <span>🧊 Freezes: {inspectingLog.summary.freezeCount ?? 0}</span>
                      {inspectingLog.summary.upgrades ? (
                        <span>
                          🛠️ [{Object.entries(inspectingLog.summary.upgrades).map(([k, v]) => `${k}:${v}`).join(", ")}]
                        </span>
                      ) : null}
                    </Space>
                  </div>
                ) : null}
              </Space>
            </Card>

            {/* Filter Bar */}
            <Space wrap align="center" style={{ justifyContent: "space-between", width: "100%" }}>
              <Radio.Group
                value={eventCategoryFilter}
                onChange={(e) => setEventCategoryFilter(e.target.value)}
                buttonStyle="solid"
                size="small"
              >
                <Radio.Button value="all">All ({inspectingLog.events?.length || 0})</Radio.Button>
                <Radio.Button value="score">💰 Score</Radio.Button>
                <Radio.Button value="drinks">🥤 Drinks</Radio.Button>
                <Radio.Button value="shop">🛒 Shop</Radio.Button>
                <Radio.Button value="events">🎯 Events</Radio.Button>
              </Radio.Group>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                Showing {filteredEvents.length} of {inspectingLog.events?.length || 0} events
              </Typography.Text>
            </Space>

            {/* Events Table */}
            <Table
              rowKey={(_, idx) => String(idx)}
              size="small"
              dataSource={filteredEvents}
              columns={inspectorEventColumns}
              pagination={{ pageSize: 50, showSizeChanger: true }}
              scroll={{ x: 800, y: 420 }}
            />
          </Space>
        )}
      </Modal>

      <Modal
        width={980}
        centered
        open={pvpInspectorVisible}
        onCancel={() => setPvpInspectorVisible(false)}
        footer={null}
        title={
          <Space size="middle" align="center" wrap style={{ paddingRight: 28 }}>
            <span>1v1 PvP Match Inspector</span>
            {inspectingPvpMatch ? (
              <Tag color={inspectingPvpMatch.isRanked ? "gold" : "geekblue"}>
                {inspectingPvpMatch.isRanked ? "🏆 RANKED" : "🎮 UNRANKED"}
              </Tag>
            ) : null}
            <Button
              type="primary"
              size="small"
              onClick={onCopyPvpMatchLog}
              disabled={pvpInspectorLoading || !inspectingPvpDetail}
            >
              📋 Copy 1v1 Match Log
            </Button>
          </Space>
        }
      >
        {(() => {
          const match = inspectingPvpDetail || inspectingPvpMatch;
          if (!match) return null;
          const detail = inspectingPvpDetail;
          const fmtDelta = (d: number) => (d > 0 ? `+${d}` : String(d));

          return (
            <Space direction="vertical" size="middle" style={{ width: "100%" }}>
              <Card size="small">
                <Space direction="vertical" size={6} style={{ width: "100%" }}>
                  <Space wrap size={8}>
                    <Tag color={match.isRanked ? "gold" : "geekblue"}>
                      {match.isRanked ? "🏆 Ranked" : "🎮 Unranked"}
                    </Tag>
                    <Tag color="blue">{match.mode}</Tag>
                    <Tag color="magenta">{match.variant}</Tag>
                    <Tag color={match.status === "settled" ? "green" : match.status === "void" ? "red" : "processing"}>
                      {match.status.toUpperCase()}
                    </Tag>
                    {match.roomCode ? <Tag style={{ fontFamily: "monospace" }}>Room: {match.roomCode}</Tag> : null}
                    {match.winReason ? <Tag color="purple">Reason: {match.winReason}</Tag> : null}
                    {match.overlapRatio !== null ? (
                      <Tag color={match.overlapRatio < 0.12 ? "red" : "blue"}>
                        2-Tab Overlap: {(match.overlapRatio * 100).toFixed(1)}%
                        {detail?.altMetrics
                          ? ` (${detail.altMetrics.bothCount} / min(${detail.altMetrics.b1Count}, ${detail.altMetrics.b2Count}))`
                          : ""}
                      </Tag>
                    ) : detail?.altMetrics ? (
                      <Tag>
                        2-Tab Overlap: N/A (both={detail.altMetrics.bothCount}, b1={detail.altMetrics.b1Count}, b2={detail.altMetrics.b2Count})
                      </Tag>
                    ) : null}
                  </Space>
                  <Space wrap size={4}>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      Flags:
                    </Typography.Text>
                    {match.flags.length > 0 ? (
                      match.flags.map((f) => (
                        <Tag
                          key={f}
                          color={
                            f.includes("alt") || f.includes("sus") || f.includes("low_effort")
                              ? "red"
                              : f === "unranked"
                              ? "default"
                              : "orange"
                          }
                        >
                          {f}
                        </Tag>
                      ))
                    ) : (
                      <Tag color="green">No flags</Tag>
                    )}
                  </Space>
                </Space>
              </Card>

              {pvpInspectorLoading ? (
                <div style={{ padding: "24px 0", textAlign: "center" }}>
                  <Spin tip="Loading full 1v1 match details & events..." />
                </div>
              ) : null}

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                {[
                  {
                    sideKey: "p1" as const,
                    title: `${match.winnerSide === "p1" ? "🏆 " : ""}P1: ${match.p1Nick}${match.p1Verified ? " ✓" : ""}`,
                    effort: match.p1Effort,
                    eloBefore: match.p1EloBefore,
                    eloAfter: match.p1EloAfter,
                    delta: match.p1EloDelta,
                    score: match.p1Score,
                    dur: match.p1Duration,
                    ending: match.p1Ending,
                    audit: match.p1Audit,
                    auditFlags: detail?.p1AuditFlags ?? [],
                    reasons: detail?.p1EffortReasons ?? match.p1EffortReasons ?? [],
                    feats: match.p1Features,
                  },
                  {
                    sideKey: "p2" as const,
                    title: `${match.winnerSide === "p2" ? "🏆 " : ""}P2: ${match.p2Nick || "—"}${match.p2Verified ? " ✓" : ""}`,
                    effort: match.p2Effort,
                    eloBefore: match.p2EloBefore,
                    eloAfter: match.p2EloAfter,
                    delta: match.p2EloDelta,
                    score: match.p2Score,
                    dur: match.p2Duration,
                    ending: match.p2Ending,
                    audit: match.p2Audit,
                    auditFlags: detail?.p2AuditFlags ?? [],
                    reasons: detail?.p2EffortReasons ?? match.p2EffortReasons ?? [],
                    feats: match.p2Features,
                  },
                ].map((side) => (
                  <Card
                    key={side.sideKey}
                    size="small"
                    title={side.title}
                    extra={pvpEffortTag(side.effort, "Effort")}
                  >
                    <Space direction="vertical" size={6} style={{ width: "100%" }}>
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        Score: <strong>{side.score}</strong> · Dur: <strong>{side.dur}s</strong> · Ending:{" "}
                        <strong>{side.ending || "—"}</strong>
                      </Typography.Text>
                      <Space size={6} wrap>
                        {match.isRanked ? (
                          <Tag color={side.delta > 0 ? "green" : side.delta < 0 ? "red" : "default"}>
                            ELO: {side.eloBefore} → {side.eloAfter} ({fmtDelta(side.delta)})
                          </Tag>
                        ) : (
                          <Tag>Unranked</Tag>
                        )}
                        {side.audit === "suspicious" ? (
                          <Tag color="red" style={{ fontWeight: 700 }}>
                            ⚠ SUSPICIOUS
                          </Tag>
                        ) : side.audit === "clean" ? (
                          <Tag color="green">✓ CLEAN</Tag>
                        ) : (
                          <Tag>Audit: —</Tag>
                        )}
                      </Space>
                      {side.auditFlags.length > 0 ? (
                        <Space size={[4, 4]} wrap>
                          <Typography.Text type="danger" style={{ fontSize: 11 }}>
                            Audit Flags:
                          </Typography.Text>
                          {side.auditFlags.map((af) => (
                            <Tag key={af} color="error">
                              {af}
                            </Tag>
                          ))}
                        </Space>
                      ) : null}
                      <Space size={[4, 4]} wrap>
                        <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                          Effort Reasons:
                        </Typography.Text>
                        {side.reasons.length > 0 ? (
                          side.reasons.map((r) => (
                            <Tag key={r} color={r === "early_honest_window" ? "blue" : "orange"}>
                              {r}
                            </Tag>
                          ))
                        ) : (
                          <Tag color="green">none</Tag>
                        )}
                      </Space>

                      {side.feats ? (
                        NEURAL_FEATURE_LABELS.map(({ key, label }) => {
                          const rawVal = Number(side.feats?.[key] ?? 0);
                          const pct = Math.max(0, Math.min(100, Math.round(rawVal * 100)));
                          return (
                            <div key={key} style={{ fontSize: 12 }}>
                              <div style={{ display: "flex", justifyContent: "space-between" }}>
                                <span>{label}</span>
                                <strong style={{ fontFamily: "monospace" }}>
                                  {rawVal.toFixed(3)}
                                </strong>
                              </div>
                              <div
                                style={{
                                  height: 6,
                                  borderRadius: 4,
                                  background: "rgba(128,128,128,0.18)",
                                  overflow: "hidden",
                                }}
                              >
                                <div
                                  style={{
                                    width: `${pct}%`,
                                    height: "100%",
                                    background:
                                      pct >= 65
                                        ? "#52c41a"
                                        : pct >= 35
                                        ? "#1677ff"
                                        : "#ff4d4f",
                                  }}
                                />
                              </div>
                            </div>
                          );
                        })
                      ) : (
                        <Typography.Text type="secondary">No neural features recorded</Typography.Text>
                      )}
                    </Space>
                  </Card>
                ))}
              </div>

              {detail ? (
                <Card size="small" title="Event Timeline">
                  <Space direction="vertical" size="small" style={{ width: "100%" }}>
                    <Tabs
                      activeKey={pvpEventSideTab}
                      onChange={(k) => setPvpEventSideTab(k === "p2" ? "p2" : "p1")}
                      items={[
                        {
                          key: "p1",
                          label: `P1 Events (${detail.p1Events?.length || 0})`,
                        },
                        {
                          key: "p2",
                          label: `P2 Events (${detail.p2Events?.length || 0})`,
                        },
                      ]}
                    />
                    <Space wrap align="center" style={{ justifyContent: "space-between", width: "100%" }}>
                      <Radio.Group
                        value={pvpEventCategoryFilter}
                        onChange={(e) => setPvpEventCategoryFilter(e.target.value)}
                        buttonStyle="solid"
                        size="small"
                      >
                        <Radio.Button value="all">All ({activePvpEvents.length})</Radio.Button>
                        <Radio.Button value="score">💰 Score</Radio.Button>
                        <Radio.Button value="drinks">🥤 Drinks</Radio.Button>
                        <Radio.Button value="shop">🛒 Shop</Radio.Button>
                        <Radio.Button value="events">🎯 Events</Radio.Button>
                      </Radio.Group>
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        Showing {filteredPvpEvents.length} of {activePvpEvents.length} events
                      </Typography.Text>
                    </Space>
                    <Table
                      rowKey={(_, idx) => `${pvpEventSideTab}_${idx}`}
                      size="small"
                      dataSource={filteredPvpEvents}
                      columns={inspectorEventColumns}
                      pagination={{ pageSize: 50, showSizeChanger: true }}
                      scroll={{ x: 800, y: 360 }}
                    />
                  </Space>
                </Card>
              ) : null}
            </Space>
          );
        })()}
      </Modal>
    </>
  );
}

export default function AdminPage() {
  return (
    <Suspense fallback={
      <>
        <MobileNav isSignedIn={false} />
        <main
          style={{
            minHeight: "100vh",
            display: "grid",
            placeItems: "center",
            padding: 24,
          }}
        >
          <Card style={{ width: 960 }}>Loading…</Card>
        </main>
      </>
    }>
      <AdminPanel />
    </Suspense>
  );
}

export type AuditStatus = "clean" | "suspicious" | "unverified";

export type SanitizedRunEvent = {
  t: number;
  gt: string;
  act: number;
  type: string;
  d: Record<string, string | number | boolean | null>;
  s: {
    sc: number;
    cp: number;
    th: number;
    ns: number;
    sg: number;
    pl: number;
    bl: number;
    bp: number;
  };
};

export type SanitizedRunLog = {
  clientVersion: string;
  startedAt: string | null;
  finishedAt: string | null;
  summary: Record<string, unknown>;
  events: SanitizedRunEvent[];
};

export type AuditResult = {
  auditStatus: "clean" | "suspicious";
  auditFlags: string[];
  recomputedScore: number;
  sanitizedRunLog: SanitizedRunLog;
};

export type AuditParams = {
  mode: "classic" | "hardcore" | "pvp_classic" | "pvp_hardcore";
  claimedScore: number;
  durationSec: number;
  endingId: string;
  goldenSips?: number;
  combos?: number;
  shopPurchases?: number;
  unflushedCount?: number;
  runLog?: unknown;
};

const DAWN_WIN_ENDINGS = new Set<string>([
  "ascension",
  "hardcore_immortal",
  "hrumka_king",
  "shame_unflushed",
  "vasya_cyborg",
  "ninja_silence",
  "dry_ascetic",
  "dawn_win",
]);

function clamp(val: unknown, min: number, max: number): number {
  const num = typeof val === "number" && !isNaN(val) ? val : 0;
  return Math.min(Math.max(num, min), max);
}

function sanitizeDetails(raw: unknown): Record<string, string | number | boolean | null> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const clean: Record<string, string | number | boolean | null> = {};
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 16);
  for (const [k, v] of entries) {
    const safeKey = String(k).replace(/[^\w-]/g, "").slice(0, 24);
    if (!safeKey) continue;
    if (typeof v === "number") {
      clean[safeKey] = Number.isFinite(v) ? Number(v.toFixed(2)) : 0;
    } else if (typeof v === "string") {
      clean[safeKey] = v.slice(0, 48);
    } else if (typeof v === "boolean") {
      clean[safeKey] = v;
    } else if (v === null) {
      clean[safeKey] = null;
    }
  }
  return clean;
}

function sanitizeSnapshot(raw: unknown): {
  sc: number;
  cp: number;
  th: number;
  ns: number;
  sg: number;
  pl: number;
  bl: number;
  bp: number;
} {
  const s = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    sc: clamp(s.sc, 0, 50000),
    cp: clamp(s.cp, 0, 200),
    th: clamp(s.th, 0, 100),
    ns: clamp(s.ns, 0, 100),
    sg: clamp(s.sg, 0, 100),
    pl: clamp(s.pl, 40, 260),
    bl: clamp(s.bl, 0, 100),
    bp: clamp(s.bp, 0, 100),
  };
}

export function sanitizeRunLog(raw: unknown): SanitizedRunLog {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rawEvents = Array.isArray(r.events) ? r.events : [];
  const cappedEvents = rawEvents.slice(0, 1500);

  const cleanEvents: SanitizedRunEvent[] = cappedEvents.map((evItem) => {
    const item = (evItem && typeof evItem === "object" ? evItem : {}) as Record<string, unknown>;
    const t = typeof item.t === "number" && Number.isFinite(item.t) ? Number(item.t.toFixed(2)) : 0;
    const gt = typeof item.gt === "string" ? item.gt.slice(0, 10) : "03:17";
    const act = typeof item.act === "number" && item.act >= 1 && item.act <= 4 ? Math.round(item.act) : 1;
    const type = typeof item.type === "string" ? item.type.slice(0, 32) : "unknown";

    return {
      t,
      gt,
      act,
      type,
      d: sanitizeDetails(item.d),
      s: sanitizeSnapshot(item.s),
    };
  });

  const rawSummary = (r.summary && typeof r.summary === "object" ? r.summary : {}) as Record<string, unknown>;
  const cleanSummary: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rawSummary)) {
    if (k === "upgrades" && v && typeof v === "object") {
      cleanSummary.upgrades = { ...(v as Record<string, unknown>) };
    } else if (typeof v === "number" && Number.isFinite(v)) {
      cleanSummary[k] = v;
    } else if (typeof v === "string" || typeof v === "boolean") {
      cleanSummary[k] = v;
    }
  }

  return {
    clientVersion: typeof r.clientVersion === "string" ? r.clientVersion.slice(0, 10) : "6.0",
    startedAt: typeof r.startedAt === "string" ? r.startedAt.slice(0, 36) : null,
    finishedAt: typeof r.finishedAt === "string" ? r.finishedAt.slice(0, 36) : null,
    summary: cleanSummary,
    events: cleanEvents,
  };
}

export function auditGazyavaRun(params: AuditParams): AuditResult {
  const {
    mode,
    claimedScore,
    durationSec,
    endingId,
    goldenSips = 0,
    combos = 0,
    shopPurchases = 0,
    unflushedCount = 0,
    runLog,
  } = params;

  const sanitized = sanitizeRunLog(runLog);
  const events = sanitized.events;
  const auditFlags: string[] = [];

  // 1. Missing log rule
  if (!events || events.length < 2) {
    auditFlags.push("missing_log");
  } else {
    const hasStart = events[0].type === "run_start";
    const hasEnd = events[events.length - 1].type === "run_end";
    if (!hasStart || !hasEnd) {
      auditFlags.push("missing_log");
    }
  }

  // 2. Timeline validation
  let prevT = -0.1;
  for (const ev of events) {
    if (ev.t < -0.1 || ev.t > durationSec + 6) {
      auditFlags.push("invalid_timeline");
      break;
    }
    if (ev.t < prevT - 0.08) {
      auditFlags.push("invalid_timeline");
      break;
    }
    prevT = ev.t;
  }

  // 3. Chronological state simulation
  const isHardcore = mode === "hardcore" || mode === "pvp_hardcore";
  const isPvp = mode === "pvp_classic" || mode === "pvp_hardcore";
  const startEv = events.find((ev) => ev.type === "run_start");
  const runPerk = isPvp && startEv && typeof startEv.d.perk === "string" ? startEv.d.perk : null;
  const sprinterBonus = isPvp && runPerk === "sprinter" ? 1.0 : 0;

  const hcMult = isHardcore ? 1.2 : 1.0;
  let lastEnergyT = -999;
  let lastQuietT = -999;
  let socksLvl = 0;
  let eagleLvl = 0;
  let insulinLvl = 0;
  let crunchLvl = 0;
  let cardioLvl = 0;
  const lastGoldByDrink: Record<string, number> = {
    cola: -999,
    mineral: -999,
    energy: -999,
    flat: -999,
  };
  const lastGoldWasCritByDrink: Record<string, boolean> = {
    cola: false,
    mineral: false,
    energy: false,
    flat: false,
  };

  let simCaps = isPvp && runPerk === "merchant" ? 3 : 1;
  let simScore = 0;
  let simGoldCount = 0;
  let simComboCount = 0;
  let simStreak = 0;
  let simShopBuys = 0;
  let simUnflushed = 0;
  let victoryBonusCount = 0;

  let adrenalineWindowStart = -1;
  let adrenalineWindowEnd = -1;
  let adrenalineSeconds = 0;

  const extendAdrenaline = (t: number) => {
    const turboBonus = (cardioLvl >= 2 ? 2.0 : cardioLvl === 1 ? 1.0 : 0) + sprinterBonus;
    const winStart = Math.max(0, t);
    const winEnd = t + 5.5 + turboBonus;
    if (adrenalineWindowEnd < 0) {
      adrenalineWindowStart = winStart;
      adrenalineWindowEnd = winEnd;
    } else if (winStart <= adrenalineWindowEnd) {
      adrenalineWindowEnd = Math.max(adrenalineWindowEnd, winEnd);
    } else {
      adrenalineSeconds += adrenalineWindowEnd - adrenalineWindowStart;
      adrenalineWindowStart = winStart;
      adrenalineWindowEnd = winEnd;
    }
  };

  for (const ev of events) {
    // Energy drinking tracker
    const evDrink = typeof ev.d.drink === "string" ? ev.d.drink : "";
    if (
      (ev.type === "drink_down" || ev.type === "drink_up") &&
      evDrink === "energy"
    ) {
      lastEnergyT = ev.t;
      extendAdrenaline(ev.t);
    } else if (ev.type === "energy_pulse_tick") {
      lastEnergyT = ev.t;
      extendAdrenaline(ev.t);
    }

    if (ev.type === "fizz_stun") {
      simStreak = 0;
    } else if (ev.type === "drink_up") {
      const heldSec = typeof ev.d.heldSec === "number" ? ev.d.heldSec : 0;
      const fizz = typeof ev.d.fizz === "number" ? ev.d.fizz : 0;
      const temp = typeof ev.d.temp === "number" ? ev.d.temp : 0;
      const outcome = String(ev.d.outcome || "");
      const lastT = lastGoldByDrink[evDrink] ?? -999;
      const maxPossibleCd = isHardcore ? 7.2 : 6.2;
      if (
        (evDrink === "flat" && heldSec >= 0.2) ||
        ev.d.streakBreak === true ||
        (outcome === "normal" && evDrink !== "flat" && fizz >= 42 && temp <= 18.5 && ev.t - lastT > maxPossibleCd)
      ) {
        simStreak = 0;
      }
    }

    const turboBonus = (cardioLvl >= 2 ? 2.0 : cardioLvl === 1 ? 1.0 : 0) + sprinterBonus;
    const isAdrenaline = ev.t - lastEnergyT <= 6.2 + turboBonus;
    const legalMult = hcMult * (isAdrenaline ? 1.5 : 1.0);

    if (typeof ev.d.mult === "number" && ev.d.mult > legalMult + 0.05) {
      auditFlags.push("fake_adrenaline");
    }

    let basePts = 0;
    let capsAwarded = 0;
    let appliedCritMult = 1.0;
    let appliedStreakMult = 1.0;

    const applyGoldenCritAndStreak = (drinkRaw: string) => {
      const drink = ["cola", "mineral", "energy", "flat"].includes(drinkRaw) ? drinkRaw : "cola";
      simGoldCount++;
      simStreak++;

      const baseMinCd =
        (isHardcore ? 7.0 : 6.0) - (eagleLvl >= 2 ? 2.2 : eagleLvl === 1 ? 1.2 : 0);
      const minCd = lastGoldWasCritByDrink[drink]
        ? Math.max(1.2, baseMinCd - 1.2)
        : Math.max(2.0, baseMinCd);
      const lastT = lastGoldByDrink[drink] ?? -999;
      if (ev.t - lastT < minCd - 0.4) {
        auditFlags.push("impossible_golden_cd");
      }
      lastGoldByDrink[drink] = ev.t;
      lastGoldWasCritByDrink[drink] = ev.d.isCrit === true;

      if (ev.d.isCrit === true) {
        const rawCritMult =
          typeof ev.d.critMult === "number" && Number.isFinite(ev.d.critMult) ? ev.d.critMult : 1.35;
        appliedCritMult = rawCritMult >= 1.0 && rawCritMult <= 1.35 + 0.01 ? Math.min(rawCritMult, 1.35) : 1.35;
      }

      const maxStreakMult = Number((1.0 + Math.min(5, Math.max(0, simStreak - 1)) * 0.1).toFixed(2));
      const rawStreakMult =
        typeof ev.d.streakMult === "number" && Number.isFinite(ev.d.streakMult) ? ev.d.streakMult : 1.0;
      const clampedStreak = Math.max(1.0, Math.min(maxStreakMult, rawStreakMult));
      appliedStreakMult = Number((Math.floor(clampedStreak * 10 + 1e-6) / 10).toFixed(1));
    };

    switch (ev.type) {
      case "score_gold": {
        const drink = ["cola", "mineral", "energy", "flat"].includes(evDrink) ? evDrink : "cola";
        basePts = drink === "mineral" ? 45 : drink === "energy" ? 100 : 85;
        capsAwarded = drink === "energy" ? 2 : 1;
        applyGoldenCritAndStreak(drink);
        break;
      }

      case "score_combo": {
        const drink = ["cola", "mineral", "energy", "flat"].includes(evDrink) ? evDrink : "cola";
        basePts = 250 + (crunchLvl >= 2 ? 120 : crunchLvl === 1 ? 50 : 0);
        capsAwarded = 3;
        simComboCount++;
        applyGoldenCritAndStreak(drink);
        break;
      }

      case "score_dragon": {
        const drink = ["cola", "mineral", "energy", "flat"].includes(evDrink) ? evDrink : "cola";
        basePts = 320;
        capsAwarded = 3;
        applyGoldenCritAndStreak(drink);
        break;
      }

      case "event_end": {
        const outcome = String(ev.d.outcome || "");
        const evType = String(ev.d.evType || "");
        if (evType === "quiet") {
          if (outcome === "clear") {
            basePts = 150;
            capsAwarded = 1;
            const minQuietCd = isHardcore ? 26 : 20;
            if (ev.t - lastQuietT < minQuietCd - 2.0) {
              auditFlags.push("impossible_quiet_cd");
            }
            lastQuietT = ev.t;
          } else {
            basePts = 0;
            capsAwarded = 0;
          }
        } else if (outcome === "perfect") {
          basePts = 300;
          capsAwarded = 2;
        } else if (outcome === "clear") {
          basePts = evType === "dad" ? 120 : 100;
          capsAwarded = 1;
        }
        break;
      }

      case "raid_pick": {
        const choice = String(ev.d.choice || "");
        if (choice === "kiriki") {
          basePts = 200;
        } else if (choice === "piggybank") {
          capsAwarded = 4;
        }
        break;
      }

      case "toilet_flush": {
        basePts = 350;
        capsAwarded = 2;
        break;
      }

      case "toilet_shame": {
        simScore = Math.max(0, simScore - 450);
        simUnflushed++;
        break;
      }

      case "push_dismiss": {
        basePts = 15;
        break;
      }

      case "score_victory_bonus": {
        victoryBonusCount++;
        if (victoryBonusCount > 1) {
          auditFlags.push("duplicate_victory_bonus");
        }
        const stealth = clamp(ev.d.stealthBonus, 0, 500);
        basePts = (isHardcore ? 2000 : 1000) + stealth;
        break;
      }

      case "shop_buy": {
        const item = String(ev.d.item || "");
        let cost = 0;
        if (item === "socks") {
          cost = [5, 9, 14][socksLvl] ?? 14;
          socksLvl++;
        } else if (item === "eagle") {
          cost = [6, 12][eagleLvl] ?? 12;
          eagleLvl++;
        } else if (item === "insulin") {
          cost = [6, 11][insulinLvl] ?? 11;
          insulinLvl++;
        } else if (item === "camel") {
          cost = 9;
        } else if (item === "thermos") {
          cost = 8;
        } else if (item === "crunch_master") {
          cost = [5, 10][crunchLvl] ?? 10;
          crunchLvl++;
        } else if (item === "cardio") {
          cost = [6, 11][cardioLvl] ?? 11;
          cardioLvl++;
        } else if (item === "mint") {
          cost = 6;
        } else if (item === "pvp_heat") {
          cost = isPvp && runPerk === "saboteur" ? 3 : 4;
        } else if (item === "pvp_fridge") {
          cost = isPvp && runPerk === "saboteur" ? 4 : 5;
        }

        simCaps -= cost;
        simShopBuys++;

        if (simCaps < -2) {
          auditFlags.push("caps_mismatch");
        }
        break;
      }
    }

    if (basePts > 0) {
      const appliedMult =
        typeof ev.d.mult === "number" && Number.isFinite(ev.d.mult) && ev.d.mult >= hcMult - 0.05 && ev.d.mult <= legalMult + 0.05
          ? Math.min(ev.d.mult, legalMult)
          : legalMult;
      simScore += Math.round(basePts * appliedMult * appliedCritMult * appliedStreakMult);
    }
    if (capsAwarded > 0) {
      simCaps += capsAwarded;
    }
  }

  if (adrenalineWindowEnd >= 0) {
    adrenalineSeconds += Math.max(0, Math.min(durationSec, adrenalineWindowEnd) - adrenalineWindowStart);
  }

  // Passive score
  const effectiveAdrenalineSec = Math.min(durationSec, adrenalineSeconds);
  const passiveNormal = 2.0 * (durationSec - effectiveAdrenalineSec) * hcMult;
  const passiveAdrenaline = 2.0 * effectiveAdrenalineSec * hcMult * 1.5;
  const recomputedScore = Math.round(simScore + passiveNormal + passiveAdrenaline);

  // 4. Post-simulation Audit Flags
  const tol = Math.max(90, Math.round(recomputedScore * 0.08));
  if (claimedScore > recomputedScore + tol) {
    auditFlags.push("score_mismatch");
  }

  if (!isPvp && DAWN_WIN_ENDINGS.has(endingId)) {
    const minDur = isHardcore ? 165 : 115;
    if (durationSec < minDur) {
      auditFlags.push("impossible_dawn_speed");
    }
  }

  if (
    Math.abs(goldenSips - simGoldCount) > 2 ||
    Math.abs(combos - simComboCount) > 1 ||
    Math.abs(shopPurchases - simShopBuys) > 1 ||
    Math.abs(unflushedCount - simUnflushed) > 0
  ) {
    auditFlags.push("stats_mismatch");
  }

  const uniqueFlags = Array.from(new Set(auditFlags));
  const auditStatus = uniqueFlags.length > 0 ? "suspicious" : "clean";

  sanitized.summary.auditBreakdown = {
    actionScore: Math.round(simScore),
    passiveScoreMax: Math.round(passiveNormal + passiveAdrenaline),
    recomputedScore,
    claimedScore,
    diff: claimedScore - recomputedScore,
  };

  return {
    auditStatus,
    auditFlags: uniqueFlags,
    recomputedScore,
    sanitizedRunLog: sanitized,
  };
}

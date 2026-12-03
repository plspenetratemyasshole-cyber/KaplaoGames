import { sanitizeRunLog, type SanitizedRunEvent } from "./gazyava-audit";

export type EffortFeatures = {
  durationNorm: number;
  apmBell: number;
  holdQuality: number;
  goldRate: number;
  fizzIntent: number;
  eventSkill: number;
  threatResponse: number;
  antiSuicide: number;
  activeScorePace: number;
  actionEntropy: number;
};

export const EFFORT_FEATURE_KEYS: (keyof EffortFeatures)[] = [
  "durationNorm",
  "apmBell",
  "holdQuality",
  "goldRate",
  "fizzIntent",
  "eventSkill",
  "threatResponse",
  "antiSuicide",
  "activeScorePace",
  "actionEntropy",
];

export type EffortEvaluation = {
  effortScore: number;
  features: EffortFeatures;
  reasons: string[];
};

export type AlternatingInputResult = {
  flagged: boolean;
  overlapRatio: number;
  b1Count: number;
  b2Count: number;
  bothCount: number;
};

const INPUT_ACTION_TYPES = new Set<string>([
  "drink_down",
  "hrumka",
  "freezer_on",
  "shake",
  "burp_vent_start",
  "drink_switch",
  "event_hit",
  "shop_buy",
  "toilet_flush",
  "raid_pick",
]);

const INTERACTIVE_BUCKET_TYPES = new Set<string>([
  "drink_down",
  "drink_up",
  "hrumka",
  "freezer_on",
  "freezer_off",
  "shake",
  "burp_vent_start",
  "burp_vent_end",
  "drink_switch",
  "event_hit",
  "event_miss",
  "shop_buy",
  "toilet_flush",
  "toilet_shame",
  "raid_pick",
  "ice_tap",
  "push_dismiss",
]);

const THIRST_CORRECTIVE_TYPES = new Set<string>([
  "drink_down",
  "drink_up",
  "score_gold",
  "score_combo",
  "score_dragon",
  "shop_buy",
  "raid_pick",
]);

const SUGAR_CORRECTIVE_TYPES = new Set<string>([
  "hrumka",
  "raid_pick",
  "shop_buy",
  "drink_switch",
]);

const BURP_CORRECTIVE_TYPES = new Set<string>(["burp_vent_start", "burp_vent_end"]);

const NOISE_CORRECTIVE_TYPES = new Set<string>([
  "freezer_off",
  "raid_pick",
  "shop_buy",
]);

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(Math.max(val, min), max);
}

function round4(val: number): number {
  return Number(clamp(val, 0, 1).toFixed(4));
}

function relu(x: number): number {
  return x > 0 ? x : 0;
}

function sigmoid(x: number): number {
  if (x > 30) return 1;
  if (x < -30) return 0;
  return 1 / (1 + Math.exp(-x));
}

export function featuresToVector(features: EffortFeatures): number[] {
  return EFFORT_FEATURE_KEYS.map((k) => clamp(Number(features[k]) || 0, 0, 1));
}

function computeActionScoreFromEvents(events: SanitizedRunEvent[]): number {
  let pts = 0;
  for (const ev of events) {
    if (ev.type === "toilet_shame") {
      pts = Math.max(0, pts - 450);
      continue;
    }
    if (
      ev.type === "score_gold" ||
      ev.type === "score_combo" ||
      ev.type === "score_dragon" ||
      ev.type === "raid_pick" ||
      ev.type === "toilet_flush" ||
      ev.type === "push_dismiss" ||
      ev.type === "score_victory_bonus" ||
      ev.type === "event_end"
    ) {
      if (typeof ev.d.pts === "number" && Number.isFinite(ev.d.pts)) {
        pts += Math.max(0, ev.d.pts);
      } else if (ev.type === "score_gold") {
        pts += ev.d.drink === "mineral" ? 45 : ev.d.drink === "energy" ? 100 : 85;
      } else if (ev.type === "score_combo") {
        pts += 250;
      } else if (ev.type === "score_dragon") {
        pts += 320;
      } else if (ev.type === "toilet_flush") {
        pts += 350;
      } else if (ev.type === "raid_pick" && ev.d.choice === "kiriki") {
        pts += 200;
      } else if (ev.type === "push_dismiss") {
        pts += 15;
      } else if (ev.type === "event_end") {
        const outcome = String(ev.d.outcome || "");
        const evType = String(ev.d.evType || "");
        if (evType === "quiet" && outcome === "clear") pts += 150;
        else if (outcome === "perfect") pts += 300;
        else if (outcome === "clear") pts += evType === "dad" ? 120 : 100;
      }
    }
  }
  return Math.max(0, pts);
}

function hasBurstWithinWindow(timestamps: number[], countThreshold: number, windowSec: number): boolean {
  if (timestamps.length < countThreshold) return false;
  const sorted = timestamps.slice().sort((a, b) => a - b);
  for (let i = 0; i <= sorted.length - countThreshold; i++) {
    if (sorted[i + countThreshold - 1] - sorted[i] <= windowSec + 0.001) {
      return true;
    }
  }
  return false;
}

function extractFeaturesFromEvents(
  events: SanitizedRunEvent[],
  durationSec: number,
  _score: number,
  endingIdHint?: string
): { features: EffortFeatures; reasons: string[] } {
  const reasons: string[] = [];
  const dur = Math.max(0, Number(durationSec) || 0);

  // 1. durationNorm
  const durationNorm = clamp((dur - 12) / 90, 0, 1);
  if (dur < 15) {
    reasons.push("short_duration");
  }

  // 2. apmBell
  const actionEvents = events.filter((ev) => INPUT_ACTION_TYPES.has(ev.type));
  const actionCount = actionEvents.length;
  const apm = (actionCount / Math.max(5, dur)) * 10;
  let apmBell = 0;
  if (actionCount > 0) {
    const diff = apm - 3.5;
    const sigma = diff < 0 ? 1.25 : 4.2;
    apmBell = Math.exp(-(diff * diff) / (2 * sigma * sigma));
  }
  if (apm < 0.4) {
    reasons.push("low_apm_afk");
  } else if (apm > 14) {
    reasons.push("excessive_button_mash");
  }

  // 3. holdQuality
  const drinkUps = events.filter((ev) => ev.type === "drink_up");
  let holdQuality = 0;
  if (drinkUps.length > 0) {
    const goodHolds = drinkUps.filter((ev) => Number(ev.d.heldSec) >= 0.4).length;
    holdQuality = goodHolds / drinkUps.length;
    if (holdQuality < 0.35) {
      reasons.push("tap_spam_drinks");
    }
  } else {
    reasons.push("no_drinks");
  }

  // 4. goldRate
  const goldCount = events.filter(
    (ev) => ev.type === "score_gold" || ev.type === "score_combo" || ev.type === "score_dragon"
  ).length;
  const goldRate = clamp((goldCount / Math.max(1, drinkUps.length)) * 2.2, 0, 1);

  // 5. fizzIntent
  const fizzStunCount = events.filter((ev) => ev.type === "fizz_stun").length;
  let fizzIntent = 0;
  if (drinkUps.length > 0) {
    let sumQ = 0;
    for (const ev of drinkUps) {
      const fizz = Number(ev.d.fizz) || 0;
      let q = 0;
      if (fizz < 15) {
        q = 0;
      } else if (fizz < 45) {
        q = (fizz - 15) / 30;
      } else if (fizz <= 95) {
        q = 1.0;
      } else {
        q = Math.max(0.4, 1.0 - (fizz - 95) / 10);
      }
      sumQ += q;
    }
    const avgFizzQ = sumQ / drinkUps.length;
    const stunRatio = fizzStunCount / Math.max(1, drinkUps.length);
    if (stunRatio > 0.6) {
      fizzIntent = 0;
      reasons.push("intentional_self_stun");
    } else if (stunRatio > 0.25) {
      fizzIntent = avgFizzQ * clamp(1 - (stunRatio - 0.25) / 0.35, 0, 1);
    } else {
      fizzIntent = avgFizzQ;
    }
  }

  // 6. eventSkill
  let hits = 0;
  let misses = 0;
  let timeouts = 0;
  for (const ev of events) {
    if (ev.type === "event_hit" || ev.type === "toilet_flush" || ev.type === "raid_pick") {
      hits++;
    } else if (ev.type === "event_miss") {
      misses++;
    } else if (ev.type === "event_end") {
      const outcome = String(ev.d.outcome || "");
      const evType = String(ev.d.evType || "");
      if (outcome === "timeout" || outcome === "abort") {
        timeouts++;
      } else if (outcome === "bait") {
        misses++;
      } else if ((evType === "dad" || evType === "quiet") && (outcome === "perfect" || outcome === "clear")) {
        hits++;
      }
    }
  }
  const eventSkill =
    hits + misses + timeouts === 0
      ? 0.55
      : clamp(hits / Math.max(1, hits + misses + timeouts * 2), 0, 1);

  // 7. threatResponse
  let threatStates = 0;
  let threatResponded = 0;
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const s = ev.s;
    if (!s) continue;
    const highTh = s.th >= 65;
    const highSg = s.sg >= 65;
    const highBp = s.bp >= 70;
    const highNs = s.ns >= 65;
    if (!highTh && !highSg && !highBp && !highNs) continue;

    threatStates++;
    let responded = false;
    for (let j = i; j < events.length; j++) {
      const next = events[j];
      if (next.t - ev.t > 8.0) break;
      if (next.t < ev.t - 0.01) continue;
      if (highTh && THIRST_CORRECTIVE_TYPES.has(next.type)) {
        responded = true;
        break;
      }
      if (highSg && SUGAR_CORRECTIVE_TYPES.has(next.type)) {
        responded = true;
        break;
      }
      if (highBp && BURP_CORRECTIVE_TYPES.has(next.type)) {
        responded = true;
        break;
      }
      if (
        highNs &&
        (NOISE_CORRECTIVE_TYPES.has(next.type) ||
          (next.type === "event_start" && String(next.d.evType || "") === "quiet") ||
          (next.type === "event_end" && String(next.d.evType || "") === "quiet" && String(next.d.outcome || "") === "clear"))
      ) {
        responded = true;
        break;
      }
    }
    if (responded) {
      threatResponded++;
    }
  }
  const threatResponse = threatStates === 0 ? 0.55 : clamp(threatResponded / threatStates, 0, 1);
  if (threatStates >= 1 && threatResponse < 0.25) {
    reasons.push("ignored_threats");
  }

  // 8. antiSuicide
  let antiSuicide = 1.0;
  const switchTimes = events.filter((ev) => ev.type === "drink_switch").map((ev) => ev.t);
  if (hasBurstWithinWindow(switchTimes, 5, 4.0)) {
    antiSuicide -= 0.55;
    reasons.push("drink_switch_spam");
  }

  const freezerTimes = events.filter((ev) => ev.type === "freezer_on").map((ev) => ev.t);
  if (hasBurstWithinWindow(freezerTimes, 4, 6.0)) {
    antiSuicide -= 0.45;
    reasons.push("freezer_toggle_spam");
  }

  const endEvent = [...events].reverse().find((ev) => ev.type === "run_end");
  const resolvedEnding = String(endEvent?.d.endingId || endingIdHint || "");
  if (resolvedEnding === "energy_astral" && dur < 28) {
    antiSuicide -= 0.60;
    reasons.push("fast_energy_suicide");
  }

  const hasDadBait = events.some(
    (ev) => ev.type === "event_end" && String(ev.d.evType || "") === "dad" && String(ev.d.outcome || "") === "bait"
  );
  if (resolvedEnding === "tap_water" || hasDadBait) {
    antiSuicide -= 0.80;
    reasons.push("bait_or_tap_water_suicide");
  }
  antiSuicide = clamp(antiSuicide, 0, 1);

  // 9. activeScorePace
  const actionScore = computeActionScoreFromEvents(events);
  const activeScorePace = clamp(((actionScore / Math.max(15, dur)) * 60) / 600, 0, 1);

  // 10. actionEntropy
  let actionEntropy = 0;
  if (actionCount > 0) {
    const counts = new Map<string, number>();
    for (const ev of actionEvents) {
      counts.set(ev.type, (counts.get(ev.type) || 0) + 1);
    }
    if (counts.size > 1) {
      let h = 0;
      counts.forEach((c) => {
        const p = c / actionCount;
        h -= p * Math.log2(p);
      });
      actionEntropy = clamp(h / Math.log2(5), 0, 1);
    }
  }

  return {
    features: {
      durationNorm: round4(durationNorm),
      apmBell: round4(apmBell),
      holdQuality: round4(holdQuality),
      goldRate: round4(goldRate),
      fizzIntent: round4(fizzIntent),
      eventSkill: round4(eventSkill),
      threatResponse: round4(threatResponse),
      antiSuicide: round4(antiSuicide),
      activeScorePace: round4(activeScorePace),
      actionEntropy: round4(actionEntropy),
    },
    reasons: Array.from(new Set(reasons)),
  };
}

export function extractEffortFeatures(runLog: unknown, durationSec: number, score: number): EffortFeatures {
  const sanitized = sanitizeRunLog(runLog);
  const endingIdHint =
    typeof sanitized.summary?.endingId === "string" ? sanitized.summary.endingId : undefined;
  return extractFeaturesFromEvents(sanitized.events, durationSec, score, endingIdHint).features;
}

// 3-layer MLP: 10 -> 8 (ReLU) -> 4 (ReLU) -> 1 (Sigmoid)
const W1: number[][] = [
  [0.40, 1.15, 0.85, 0.00, 0.15, 0.00, 0.00, 0.00, 0.00, 0.70],
  [0.25, 0.25, 0.00, 0.95, 0.75, 0.45, 0.00, 0.00, 0.95, 0.00],
  [0.95, 0.00, 0.30, 0.00, 0.00, 0.55, 0.95, 0.50, 0.00, 0.00],
  [0.00, 0.55, 0.65, 0.00, 0.50, 0.00, 0.00, 1.25, 0.00, 0.40],
  [0.00, -1.60, -1.40, -1.00, -0.90, 0.00, 0.00, 0.00, -1.30, -0.90],
  [0.00, -0.45, -0.45, 0.00, 0.00, 0.00, 0.00, -2.80, 0.00, -0.40],
  [0.00, 0.65, 0.65, 0.00, 0.35, 0.00, 0.50, 0.70, 0.00, 0.45],
  [0.90, 0.50, 0.00, 0.90, 0.60, 0.65, 0.65, 0.00, 0.95, 0.55],
];
const B1: number[] = [-0.55, -0.75, -0.90, -1.35, 1.15, 2.15, -1.25, -3.60];

const W2: number[][] = [
  [0.24, 0.18, 0.08, 0.14, -0.60, -0.50, 0.24, 0.05],
  [0.08, 0.20, 0.25, 0.16, -0.40, -0.50, 0.10, 0.72],
  [-0.20, -0.15, -0.10, -0.25, 1.25, 1.35, -0.20, -0.20],
  [0.18, 0.22, 0.22, 0.18, -0.50, -0.50, 0.18, 0.42],
];
const B2: number[] = [-0.30, -0.55, 0.05, -0.55];

const W3: number[] = [0.42, 0.70, -1.25, 0.46];
const B3 = -0.82;

export function runEffortMlp(features: number[] | EffortFeatures): number {
  const vec = Array.isArray(features) ? features : featuresToVector(features);
  const x = new Array<number>(10);
  for (let i = 0; i < 10; i++) {
    x[i] = clamp(Number(vec[i]) || 0, 0, 1);
  }

  const h = new Array<number>(8);
  for (let i = 0; i < 8; i++) {
    let sum = B1[i];
    const row = W1[i];
    for (let j = 0; j < 10; j++) {
      sum += row[j] * x[j];
    }
    h[i] = relu(sum);
  }

  const z = new Array<number>(4);
  for (let i = 0; i < 4; i++) {
    let sum = B2[i];
    const row = W2[i];
    for (let j = 0; j < 8; j++) {
      sum += row[j] * h[j];
    }
    z[i] = relu(sum);
  }

  let out = B3;
  for (let i = 0; i < 4; i++) {
    out += W3[i] * z[i];
  }

  return round4(sigmoid(out));
}

export function evaluatePlayerEffort(
  runLog: unknown,
  durationSec: number,
  score: number
): EffortEvaluation {
  const sanitized = sanitizeRunLog(runLog);
  const dur = Math.max(0, Number(durationSec) || 0);
  const endingIdHint =
    typeof sanitized.summary?.endingId === "string" ? sanitized.summary.endingId : undefined;

  const full = extractFeaturesFromEvents(sanitized.events, dur, score, endingIdHint);
  const fullEffort = runEffortMlp(featuresToVector(full.features));

  let effortScore = fullEffort;
  const reasons = [...full.reasons];

  if (dur >= 45) {
    const cutT = dur * 0.6;
    const earlyEvents = sanitized.events.filter((ev) => ev.t <= cutT);
    const earlyLastScore =
      earlyEvents.length > 0 ? Number(earlyEvents[earlyEvents.length - 1].s?.sc || 0) : 0;
    const early = extractFeaturesFromEvents(earlyEvents, cutT, earlyLastScore);
    const earlyEffort = runEffortMlp(featuresToVector(early.features));
    if (earlyEffort * 0.92 > fullEffort) {
      effortScore = round4(earlyEffort * 0.92);
      reasons.push("early_honest_window");
    }
  }

  return {
    effortScore,
    features: full.features,
    reasons: Array.from(new Set(reasons)),
  };
}

export function detectAlternatingInput(
  p1EventsRaw: unknown,
  p2EventsRaw: unknown,
  simultaneousSec: number
): AlternatingInputResult {
  const simSec = Math.max(0, Number(simultaneousSec) || 0);
  if (simSec < 25) {
    return { flagged: false, overlapRatio: 1, b1Count: 0, b2Count: 0, bothCount: 0 };
  }

  const p1Events = Array.isArray(p1EventsRaw) ? p1EventsRaw : [];
  const p2Events = Array.isArray(p2EventsRaw) ? p2EventsRaw : [];

  const b1 = new Set<number>();
  const b2 = new Set<number>();

  const collectBuckets = (evList: unknown[], target: Set<number>) => {
    for (const raw of evList) {
      if (!raw || typeof raw !== "object") continue;
      const ev = raw as Record<string, unknown>;
      const t = Number(ev.t);
      const type = String(ev.type || "");
      if (!Number.isFinite(t) || t < 0 || t > simSec) continue;
      if (!INTERACTIVE_BUCKET_TYPES.has(type)) continue;
      target.add(Math.floor(t / 2));
    }
  };

  collectBuckets(p1Events, b1);
  collectBuckets(p2Events, b2);

  let both = 0;
  b1.forEach((bucket) => {
    if (b2.has(bucket)) both++;
  });

  if (b1.size >= 8 && b2.size >= 8) {
    const overlapRatio = Number((both / Math.min(b1.size, b2.size)).toFixed(4));
    if (overlapRatio < 0.12) {
      return {
        flagged: true,
        overlapRatio,
        b1Count: b1.size,
        b2Count: b2.size,
        bothCount: both,
      };
    }
    return {
      flagged: false,
      overlapRatio,
      b1Count: b1.size,
      b2Count: b2.size,
      bothCount: both,
    };
  }

  return {
    flagged: false,
    overlapRatio: 1,
    b1Count: b1.size,
    b2Count: b2.size,
    bothCount: both,
  };
}

/* ==========================================================================
   ДЕТАЛЬНОЕ ЛОГИРОВАНИЕ ЗАБЕГА (TIER 2.5 — ИМПОРТ ТОЛЬКО STATE.JS)
   ПАТЧ 5.1: АУДИТ АНТИЧИТА, ПОСЕКУНДНЫЙ ТРЕКИНГ ВВОДА И ОЧКОВ
   ========================================================================== */
import { state, formatGameTime, GAME_VERSION } from './state.js';

const MAX_EVENTS = 1500;

let events = [];
let runMeta = null;
let drinkPressStartT = 0;
let peakPulse = 72;
let passiveScoreAccum = 0;
let isFrozen = false;
let frozenSnapshot = null;

export function resetRunLog(meta = {}) {
  events = [];
  passiveScoreAccum = 0;
  isFrozen = false;
  frozenSnapshot = null;
  peakPulse = state.basePulse || 72;
  const modeId = state.mode ? state.mode.id : 'classic';
  runMeta = {
    startedAt: new Date().toISOString(),
    mode: modeId,
    clientVersion: GAME_VERSION,
    ...meta
  };
  logRunEvent('run_start', {
    mode: modeId,
    startCaps: state.caps,
    perk: state.pvpPerk || null
  });
}

export function recordPassiveTick(pointsAdded) {
  if (isFrozen) return;
  if (typeof pointsAdded === 'number' && !isNaN(pointsAdded)) {
    passiveScoreAccum += pointsAdded;
  }
  if (typeof state.pulse === 'number' && !isNaN(state.pulse)) {
    peakPulse = Math.max(peakPulse, state.pulse);
  }
}

export function markDrinkHoldStart() {
  drinkPressStartT = state.realElapsed || 0;
}

export function getDrinkHoldDuration() {
  return Number(Math.max(0, (state.realElapsed || 0) - drinkPressStartT).toFixed(2));
}

export function logRunEvent(type, details = {}) {
  if (isFrozen) return;
  if (events.length >= MAX_EVENTS && type !== 'run_end') {
    return;
  }

  const modeObj = state.mode || { durationSec: 270, startMin: 197, endMin: 420 };
  const eventEntry = {
    t: Number((state.realElapsed || 0).toFixed(2)),
    gt: formatGameTime(state.nightProgress || 0, modeObj),
    act: state.currentAct || 1,
    type,
    d: details,
    s: {
      sc: Math.round(state.score || 0),
      cp: state.caps || 0,
      th: state.thirst >= 100 ? 100 : Math.floor(state.thirst || 0),
      ns: state.noise >= 100 ? 100 : Math.floor(state.noise || 0),
      sg: Math.round(state.sugarDebt || 0),
      pl: Math.round(state.pulse || 0),
      bl: Math.round(state.bladder || 0),
      bp: Math.round(state.burp || 0)
    }
  };

  events.push(eventEntry);
}

export function exportRunLog(finalSummary = {}) {
  if (isFrozen && frozenSnapshot) {
    return frozenSnapshot;
  }
  const modeId = state.mode ? state.mode.id : 'classic';
  return {
    clientVersion: GAME_VERSION,
    startedAt: runMeta?.startedAt || null,
    finishedAt: new Date().toISOString(),
    summary: {
      mode: modeId,
      durationSec: Math.round(state.realElapsed || 0),
      nightProgress: Number((state.nightProgress || 0).toFixed(1)),
      passiveScore: Math.round(passiveScoreAccum),
      peakPulse: Math.round(peakPulse),
      maxNoise: Math.round(state.maxNoiseReached || 0),
      upgrades: { ...(state.upgrades || {}) },
      totalCapsEarned: state.totalCapsEarned || 0,
      endCaps: state.caps || 0,
      goldenSips: state.goldenSips || 0,
      critSips: state.critSips || 0,
      bestGoldStreak: state.bestGoldStreak || 0,
      perfectEvents: state.perfectEvents || 0,
      totalEvents: state.totalEvents || 0,
      pvpPerk: state.pvpPerk || null,
      combos: state.combos || 0,
      dragonBreathSips: state.dragonBreathSips || 0,
      hrumkasEaten: state.hrumkasEaten || 0,
      energySips: state.energySips || 0,
      freezeCount: state.freezeCount || 0,
      shopPurchases: state.shopPurchases || 0,
      unflushedCount: state.unflushedCount || 0,
      eventCount: events.length,
      ...finalSummary
    },
    events: events.slice()
  };
}

export function freezeRunLog(finalSummary = {}) {
  if (isFrozen && frozenSnapshot) {
    return frozenSnapshot;
  }
  logRunEvent('run_end', {
    endingId: finalSummary.endingId || 'kuraga',
    isWin: Boolean(finalSummary.isWin),
    finalScore: Math.round(finalSummary.finalScore ?? state.score ?? 0)
  });
  frozenSnapshot = exportRunLog(finalSummary);
  isFrozen = true;
  return frozenSnapshot;
}

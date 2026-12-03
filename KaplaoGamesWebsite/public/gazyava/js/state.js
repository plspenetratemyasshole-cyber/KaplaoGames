/* ==========================================================================
   ИГРОВОЕ СОСТОЯНИЕ И ВРЕМЯ (TIER 2: ЧИСТЫЙ ИМПОРТ ТОЛЬКО CONFIG.JS)
   ========================================================================== */
import { MODES, DRINKS, ACTS } from './config.js';
export { GAME_VERSION } from './config.js';

export function createInitialState(selectedMode = 'classic') {
  const mode = MODES[selectedMode] || MODES.classic;
  const bottles = {};
  Object.keys(DRINKS).forEach((k) => {
    bottles[k] = {
      temp: DRINKS[k].initTemp,
      carb: DRINKS[k].initCarb !== undefined ? DRINKS[k].initCarb : (k === 'flat' ? 12 : 100),
      shakeFoamTimer: 0,
      frozenTaps: 0,
      liquidLevel: 0.88,
      goldCdTimer: 0,
      goldCdMax: 6.0,
      goldZoneStart: 70,
      goldZoneWidth: 16
    };
  });

  const isHC = Boolean(mode && (mode.id === 'hardcore' || mode.isHardcore));
  const basePulse = isHC ? 84 : 72;
  const startingCaps = mode.id === 'tutorial' ? 2 : 1;

  return {
    phase: 'start', // 'start' | 'playing' | 'ended'
    selectedMode,   // 'classic' | 'hardcore' | 'tutorial'
    mode,
    currentAct: 1,  // 1..4
    nightProgress: 0,
    realElapsed: 0,
    timeScale: 1.0,
    score: 0,

    thirst: isHC ? 42 : 34,
    fizz: 0,
    sugarDebt: isHC ? 18 : 0,
    sugarCrash: false,
    sugarCrashTick: 0,
    quietCdTimer: 0,
    noise: 0,
    maxNoiseReached: 0,
    freezeCount: 0,

    // Пульс BPM (Энергос)
    pulse: basePulse,
    basePulse,
    peakPulse: basePulse,
    pulseWarnCd: 0,

    // Динамическая золотая зона (дрейф при полном клапане)
    goldZoneDriftDir: 1,

    // Отрыжка, Клапан и Экономика
    burp: 0,             // 0..100
    isVentingBurp: false,
    bladder: 0,          // 0..100
    unflushedCount: 0,
    caps: startingCaps,
    totalCapsEarned: startingCaps,
    shopOpen: false,

    // Постоянные апгрейды ночного схрона (Патч 6.0)
    upgrades: {
      socks: 0,
      eagle: 0,
      insulin: 0,
      camel: 0,
      thermos: 0,
      crunch_master: 0,
      cardio: 0
    },
    shopPurchases: 0,

    // Временные баффы
    mintTimer: 0,            // Жвачка морозит жажду
    dragonBreathCharges: 0,  // Заряд огненно-ледяного газа
    dragonBreathSips: 0,     // Счётчик для секретной концовки

    goldenSips: 0,
    critSips: 0,
    goldStreak: 0,
    bestGoldStreak: 0,
    perfectEvents: 0,
    totalEvents: 0,
    pvpPerk: null,
    combos: 0,
    hrumkasEaten: 0,
    energySips: 0,
    energySipAccum: 0,
    flavorIdx: 0,

    // Текущий напиток и ввод
    activeDrink: 'cola',
    lastDrunkId: 'cola',
    isDrinking: false,
    activePointerId: null,
    freezerActive: false,

    // Таймеры эффектов
    ascensionTimer: 0,
    ascensionGlowTimer: 0,
    stunTimer: 0,
    energyTurboTimer: 0,
    heartbeatTick: 0,
    comboWindowTimer: 0,
    flatTimer: 0,
    flatRoastCd: 0,
    gulpTick: 0,
    tickerTimer: 4.5,
    tickerIdx: 0,
    actBannerTimer: 0,
    lastNotifTimer: 0,
    nextNotifAt: 24,

    // Состояние каждой бутылки
    bottles,

    // Состояние ночных мини-ивентов (Тайминг скилл-челленджи)
    nextEventAt: mode.eventInterval,
    raidTriggered: false,
    eventIdx: 0,
    ev: {
      active: false,
      type: null, // 'cap' | 'dad' | 'bag' | 'raid' | 'fridge_beep' | 'toilet' | 'quiet'
      progress: 0,
      needed: 4,
      pressure: 0,
      timeLeft: 0,
      stepTick: 0,
      holdingSleep: false,
      holdingToilet: false,
      holdingQuiet: false,
      toiletPhase: 1, // 1: скрипучие доски, 2: выбор смыва
      misses: 0,
      cursor: 10,
      dir: 1,
      zoneStart: 40,
      zoneWidth: 20,
      dadPhase: 'prepare', // 'prepare' | 'peek' | 'pass'
      dadTimer: 0,
      dadCycle: 0,
      caughtInPhase: false,
      breathedInPass: false,
      creakZones: [],
      creakCooldown: 0,
      fridgePos: 0,
      fridgeDir: 1,
      fridgeBeepTick: 0,
      quietPos: 45,
      quietVel: 0,
      quietZonePos: 40,
      quietZoneVel: 0,
      quietZoneTarget: 65,
      quietZoneW: 18,
      quietZoneRetarget: 1.1,
      quietTick: 0,
      angle: 0,
      tutPaused: false,
      inputLockTimer: 0,
      elapsedSec: 0
    },

    tutorial: {
      enabled: false,
      disabledAll: false,
      activeStep: null,
      completed: [],
      seenEvents: [],
      cooldown: 0,
      elapsedSinceHint: 0,
      hasSwitchedDrink: false
    },

    pvp: {
      active: false,
      isRanked: false,
      matchId: null,
      matchToken: null,
      roomCode: null,
      difficulty: 'classic', // 'classic' | 'hardcore'
      variant: 'dirty',      // 'dirty' | 'clean'
      seed: 0,
      voteSeed: 0,
      role: 'host',
      myId: '',
      myNick: 'Вась',
      myVerified: false,
      myPlacementsBefore: 0,
      myPerk: null,
      oppPerk: null,
      seriesBestOf: 1,
      seriesRound: 1,
      seriesMyWins: 0,
      seriesOppWins: 0,
      isTvSpectator: false,
      oppSummary: null,
      myEffortPct: null,
      oppEffortPct: null,
      chargedParries: 0,
      spectating: false,
      myFinalScore: null,
      myKoEndingId: null,
      chaseTargetScore: 0,   // >0 when opponent died first with higher score and we must reach it
      frozenRunLog: null,
      opponent: {
        id: '',
        nick: 'Соперник',
        verified: false,
        thirst: isHC ? 42 : 34,
        noise: 0,
        sugar: isHC ? 18 : 0,
        pulse: isHC ? 84 : 72,
        score: 0,
        act: 1,
        gt: isHC ? '02:00' : '03:17',
        drink: 'cola',
        crash: false,
        overtime: false,
        otLvl: 0,
        status: 'chill',
        alive: true,
        streak: 0,
        crits: 0,
        perk: null,
        finalScore: null,
        endingId: null,
        lastSeenAt: 0
      },
      incoming: [],       // [{ id, kind, label, emoji, timer, reflected }]
      narrowZoneTimer: 0, // >0 shrinks golden zone by -5%
      overtime: false,
      overtimeLevel: 0,
      overtimeSec: 0,
      overtimeNoiseTick: 0,
      attacksSent: 0,
      parries: 0,
      result: null        // { outcome: 'win' | 'lose' | 'draw', reason: string, oppEndingId, oppScore }
    },

    lastResult: null
  };
}

export function formatGameTime(progressSec, modeObj) {
  const ratio = Math.min(1, Math.max(0, progressSec / modeObj.durationSec));
  const totalMin = Math.floor(modeObj.startMin + (modeObj.endMin - modeObj.startMin) * ratio);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getCurrentAct(progressSec, modeObj) {
  const ratio = Math.min(1, Math.max(0, progressSec / modeObj.durationSec));
  if (ratio < 0.25) return ACTS[0];
  if (ratio < 0.50) return ACTS[1];
  if (ratio < 0.75) return ACTS[2];
  return ACTS[3];
}

export const state = createInitialState('classic');

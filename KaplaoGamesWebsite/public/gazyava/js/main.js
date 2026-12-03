/* ==========================================================================
   ТОЧКА ВХОДА: СВЯЗЫВАНИЕ МОДУЛЕЙ, ИГРОВОЙ ЦИКЛ, СЕНСОР И КЛАВИАТУРА НА ПК (ПАТЧ 4.0)
   ========================================================================== */
import {
  MODES,
  DRINKS,
  HRUMKA_FLAVORS,
  ENDINGS,
  TICKER_QUOTES,
  ASCENSION_QUOTES,
  FLAT_ROASTS,
  ACTS
} from './config.js';
import { records, saveRecords } from './storage.js';
import { sound } from './audio.js';
import {
  initCanvas,
  resizeCanvas,
  spawnParticles,
  drawCanvas,
  initSvgBubbles,
  svgBubbleNodes
} from './particles.js';
import { state, createInitialState, formatGameTime, getCurrentAct } from './state.js';
import {
  initEvents,
  triggerNextNightEvent,
  openNightEvent,
  dismissEventTutorial,
  handleCapTap,
  handleBagTap,
  handleFridgeSlam,
  handleEventDigitKey,
  closeEventModal,
  updateActiveEvent,
  setEventHold
} from './events.js';
import {
  initNotifications,
  pushPhoneNotif,
  dismissNotification,
  updateNotifications
} from './notifications.js';
import {
  initShop,
  openShopModal,
  closeShopModal,
  canAffordAnyItem
} from './shop.js';
import {
  initTutorial,
  resetTutorial,
  hideTutorialVisuals,
  updateTutorial,
  notifyTutorialAction,
  skipActiveTutorialStep
} from './tutorial.js';
import {
  dom,
  initDom,
  showToast,
  showActBanner,
  refreshRecordsUI,
  refreshVersionBadgeUI,
  openAlbumModal,
  closeAlbumModal,
  openRulesModal,
  closeRulesModal,
  openChangelogModal,
  closeChangelogModal,
  applyBottleVisuals,
  updateHUD,
  copyScorecard,
  renderEndMedals,
  renderPvpCompareBox,
  renderPvpSeriesBanner
} from './ui.js';
import {
  initLeaderboard,
  detectKaplaoAccount,
  openLeaderboardModal,
  closeLeaderboardModal,
  closePlayerProfileModal,
  handleRunFinished,
  accountState,
  getGuestProfile,
  saveGuestNickname
} from './leaderboard.js';
import {
  initPvp,
  checkUrlRoomInvite,
  pvpRandom,
  reseedPvpRng,
  pvpSendAttack,
  pvpTryParry,
  updatePvpMatch,
  pvpFreezeLocalRunLog,
  pvpNotifyLocalKO,
  pvpNotifyPlayerDown,
  pvpNotifyFinalKO,
  pvpNotifyChaseWin,
  pvpNotifyInstantWin,
  pvpSubmitMatchEnd,
  pvpBroadcastMatchSummary,
  pvpBroadcastTvEvent,
  leavePvpRoom,
  closePvpModal
} from './pvp.js';
import {
  resetRunLog,
  recordPassiveTick,
  markDrinkHoldStart,
  getDrinkHoldDuration,
  logRunEvent,
  exportRunLog,
  freezeRunLog
} from './runlog.js';

let lastTs = 0;
let bladderUrgentTimer = 0;
const DRINK_KEYS = ['cola', 'mineral', 'energy', 'flat'];
const TAB_SESSION_SUFFIX = Math.random().toString(36).slice(2, 6);
const GUEST_FALLBACK_TAG = String(Math.floor(100 + Math.random() * 900));

function getPlayerIdentity() {
  const profile = getGuestProfile();
  if (accountState.signedIn) {
    return {
      id: `u_${profile.guestId}_${TAB_SESSION_SUFFIX}`,
      nick: accountState.nickname || 'Игрок',
      verified: true
    };
  }
  return {
    id: `${profile.guestId}_${TAB_SESSION_SUFFIX}`,
    nick: profile.nickname || `Вась_${GUEST_FALLBACK_TAG}`,
    verified: false
  };
}

function isHardcoreMode() {
  return Boolean(state.mode && (state.mode.id === 'hardcore' || state.mode.isHardcore));
}

function blurActiveButton() {
  if (document.activeElement && document.activeElement.tagName === 'BUTTON') {
    document.activeElement.blur();
  }
}

function getEnergyTurboDur() {
  const cardioLvl = (state.upgrades && state.upgrades.cardio) || 0;
  const base = cardioLvl >= 2 ? 7.0 : (cardioLvl === 1 ? 6.0 : 5.0);
  return base + (state.pvpPerk === 'sprinter' ? 1.0 : 0);
}

function getStreakMult(streakVal) {
  return Number((1.0 + Math.min(5, Math.max(0, (streakVal || 0) - 1)) * 0.1).toFixed(2));
}

function isInCritCore(fizz, b) {
  const coreRatio = state.pvpPerk === 'sniper' ? 0.32 : 0.25;
  const coreW = b.goldZoneWidth * coreRatio;
  const coreStart = b.goldZoneStart + (b.goldZoneWidth - coreW) / 2;
  return fizz >= coreStart && fizz <= (coreStart + coreW);
}

function resetGoldStreak() {
  const prev = state.goldStreak || 0;
  state.goldStreak = 0;
  if (prev >= 2) {
    sound.playStreakBreak();
    return true;
  }
  return false;
}

export function getCurrentScoreMult() {
  let mult = 1.0;
  if (state.energyTurboTimer > 0) mult *= 1.5;
  if (isHardcoreMode()) mult *= 1.2;
  return Number(mult.toFixed(2));
}

export function addScore(basePoints) {
  if (basePoints <= 0) return 0;
  const mult = getCurrentScoreMult();
  const gained = Math.round(basePoints * mult);
  state.score += gained;
  return gained;
}

export function computeRank(score) {
  if (score >= 7000) return 'S+';
  if (score >= 5000) return 'S';
  if (score >= 3200) return 'A';
  if (score >= 1800) return 'B';
  return 'C';
}

function addNoise(amount, cause = null) {
  if (state.pvp && state.pvp.spectating) return;
  const mult = state.mode.noiseGainMult || 1.0;
  const socksLvl = (state.upgrades && state.upgrades.socks) || 0;
  const socks = socksLvl >= 3 ? 0.50 : (socksLvl === 2 ? 0.65 : (socksLvl === 1 ? 0.80 : 1.0));
  const perkNoiseMult = state.pvpPerk === 'stealth' ? 0.88 : 1.0;
  state.noise = Math.min(100, Math.max(0, state.noise + amount * mult * socks * perkNoiseMult));
  state.maxNoiseReached = Math.max(state.maxNoiseReached, state.noise);

  if (state.noise >= 100) {
    if (cause === 'burp_apocalypse') {
      endGame('burp_apocalypse');
    } else {
      endGame('woke_building');
    }
  }
}

function computeGoldenZoneWidth(drinkKey, b) {
  const actWidths = [16, 16, 13, 11, 9];
  let width = actWidths[state.currentAct] || 11;

  if (state.mode.id === 'tutorial') width += 3;
  else if (isHardcoreMode()) width -= 2;

  const d = DRINKS[drinkKey];
  if (d && d.goldWidthBonus) width += d.goldWidthBonus;

  const eagleLvl = (state.upgrades && state.upgrades.eagle) || 0;
  if (eagleLvl === 1) width += 5;
  else if (eagleLvl >= 2) width += 9;

  if (b.temp > 14) width -= 3;
  if (d && d.sugarAdd > 0 && state.sugarDebt >= 70) width -= 2;
  if (d && d.sugarAdd > 0 && state.sugarCrash) width -= 4;
  if (state.pvp && state.pvp.active && state.pvp.narrowZoneTimer > 0) width -= 5;
  if (state.pvpPerk === 'sniper') width += 2;

  return Math.min(28, Math.max(6, width));
}

export function refreshGoldenZoneWidths() {
  Object.keys(state.bottles).forEach((drinkKey) => {
    const b = state.bottles[drinkKey];
    if (!b) return;
    const newWidth = computeGoldenZoneWidth(drinkKey, b);
    const center = b.goldZoneStart + b.goldZoneWidth / 2;
    b.goldZoneStart = Math.round(Math.min(92 - newWidth, Math.max(46, center - newWidth / 2)));
    b.goldZoneWidth = newWidth;
  });
}

export function rollGoldenZoneForDrink(drinkKey) {
  const b = state.bottles[drinkKey];
  if (!b) return;

  const width = computeGoldenZoneWidth(drinkKey, b);

  const maxStart = Math.max(48, 92 - width);
  const start = Math.round(46 + pvpRandom() * (maxStart - 46));

  b.goldZoneStart = start;
  b.goldZoneWidth = width;
}

export function rollAllGoldenZones() {
  Object.keys(state.bottles).forEach((k) => {
    rollGoldenZoneForDrink(k);
  });
}

function setEndScreenMode(isPvp) {
  const showSolo = isPvp ? 'none' : '';
  if (dom.endLbBox) dom.endLbBox.style.display = showSolo;
  if (dom.endLeaderboardBtn) dom.endLeaderboardBtn.style.display = showSolo;
  if (dom.endAlbumBtn) dom.endAlbumBtn.style.display = showSolo;
  if (dom.restartBtn) dom.restartBtn.style.display = showSolo;

  const isRanked = Boolean(isPvp && state.pvp && state.pvp.isRanked);
  if (dom.pvpEloResultBox && !isRanked) {
    dom.pvpEloResultBox.style.display = 'none';
  }
  if (!isPvp) {
    if (dom.pvpSeriesBanner) dom.pvpSeriesBanner.style.display = 'none';
    if (dom.pvpCompareBox) dom.pvpCompareBox.style.display = 'none';
  }
  if (dom.pvpRematchBtn) {
    dom.pvpRematchBtn.style.display = isPvp ? 'block' : 'none';
    dom.pvpRematchBtn.disabled = false;
    dom.pvpRematchBtn.textContent = isRanked ? '🏆 СЛЕДУЮЩИЙ РАНГОВЫЙ' : '⚔️ РЕВАНШ';
  }
  if (dom.pvpRematchStatus) {
    dom.pvpRematchStatus.style.display = isPvp ? 'block' : 'none';
    dom.pvpRematchStatus.textContent = isPvp
      ? (isRanked ? '🏆 Ранговая дуэль завершена' : '⚔️ Готов взять реванш?')
      : '';
  }
}

function beginRun(modeKey) {
  if (document.activeElement && typeof document.activeElement.blur === 'function') {
    document.activeElement.blur();
  }
  state.mode = MODES[modeKey] || MODES.classic;
  const isHC = isHardcoreMode();
  state.phase = 'playing';
  state.currentAct = 1;
  state.nightProgress = 0;
  state.realElapsed = 0;
  state.timeScale = 1.0;
  state.score = 0;
  bladderUrgentTimer = 0;

  state.thirst = isHC ? 42 : 34;
  state.fizz = 0;
  state.sugarDebt = isHC ? 18 : 0;
  state.sugarCrash = false;
  state.sugarCrashTick = 0;
  state.quietCdTimer = 0;
  state.noise = 0;
  state.maxNoiseReached = 0;
  state.freezeCount = 0;

  // Пульс BPM
  state.basePulse = isHC ? 84 : 72;
  state.pulse = state.basePulse;
  state.peakPulse = state.basePulse;
  state.pulseWarnCd = 0;

  // Перк активен только в PvP (для честного Соло-топа)
  state.pvpPerk = state.pvp && state.pvp.active ? (state.pvp.myPerk || null) : null;

  // Золотая зона (дрейф при полном клапане)
  state.goldZoneDriftDir = 1;

  // Механики отрыжки и клапана
  state.burp = 0;
  state.isVentingBurp = false;
  state.bladder = 0;
  state.unflushedCount = 0;
  const startingCaps = state.mode.id === 'tutorial' ? 2 : (state.pvpPerk === 'merchant' ? 3 : 1);
  state.caps = startingCaps;
  state.totalCapsEarned = startingCaps;
  state.shopOpen = false;

  // Апгрейды
  state.upgrades = { socks: 0, eagle: 0, insulin: 0, camel: 0, thermos: 0, crunch_master: 0, cardio: 0 };
  state.shopPurchases = 0;

  state.mintTimer = 0;
  state.dragonBreathCharges = 0;
  state.dragonBreathSips = 0;

  state.goldenSips = 0;
  state.critSips = 0;
  state.goldStreak = 0;
  state.bestGoldStreak = 0;
  state.perfectEvents = 0;
  state.totalEvents = 0;
  state.combos = 0;
  state.hrumkasEaten = 0;
  state.energySips = 0;
  state.energySipAccum = 0;
  state.flavorIdx = 0;

  state.activeDrink = 'cola';
  state.lastDrunkId = 'cola';
  state.isDrinking = false;
  state.activePointerId = null;
  state.freezerActive = false;

  state.ascensionTimer = 0;
  state.ascensionGlowTimer = 0;
  state.stunTimer = 0;
  state.energyTurboTimer = 0;
  state.heartbeatTick = 0;
  state.comboWindowTimer = 0;
  state.flatTimer = 0;
  state.flatRoastCd = 0;
  state.gulpTick = 0;
  state.tickerTimer = 4.5;
  state.actBannerTimer = 0;
  state.lastNotifTimer = 0;
  state.nextNotifAt = 24;

  state.nextEventAt = state.mode.eventInterval;
  state.raidTriggered = false;
  state.eventIdx = 0;
  state.ev.active = false;
  state.ev.type = null;
  state.ev.tutPaused = false;
  state.ev.inputLockTimer = 0;
  state.ev.holdingSleep = false;
  state.ev.holdingToilet = false;
  state.ev.holdingQuiet = false;

  resetRunLog();

  if (state.mode.id === 'tutorial') {
    state.tutorial.enabled = true;
    resetTutorial();
  } else {
    state.tutorial.enabled = false;
    state.tutorial.disabledAll = false;
    state.tutorial.activeStep = null;
    state.tutorial.seenEvents = [];
    hideTutorialVisuals();
  }

  Object.keys(DRINKS).forEach((k) => {
    state.bottles[k] = {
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

  rollAllGoldenZones();

  dom.app.className = isHC
    ? 'mode-hardcore'
    : (state.mode.id === 'tutorial' ? 'mode-tutorial' : '');
  dom.nightBarFill.className = 'night-bar-fill' + (isHC ? ' hc' : '');
  dom.clockMeta.innerHTML = isHC
    ? '<span class="hc-tag">АКТ I</span><br>ДО 08:00'
    : 'АКТ I<br>ДО 07:00';
  dom.hrumkaFlavor.textContent = HRUMKA_FLAVORS[0];

  dom.toastLayer.innerHTML = '';
  dom.eventModal.classList.remove('open');
  dom.shopModal.classList.remove('open');
  if (dom.pvpSpectatorPanel) dom.pvpSpectatorPanel.style.display = 'none';
  if (dom.eventRadar) dom.eventRadar.style.display = 'none';
  dom.startScreen.classList.remove('visible');
  dom.endScreen.classList.remove('visible');
  dom.fxAscension.classList.remove('active');
  dom.fxHeartbeat.classList.remove('active');
  dom.fxStun.classList.remove('active');
  dom.fxBlackout.classList.remove('active');
  dom.fxDawn.classList.remove('active');
  if (dom.fxSugarCrash) dom.fxSugarCrash.classList.remove('active');
  dom.fxDesert.style.opacity = '0';

  sound.stopFreezerHum();
  sound.stopVentSound();
  applyBottleVisuals();
  updateHUD(0, 0.016);
}

function startGame() {
  state.pvp.active = false;
  state.pvp.spectating = false;
  state.pvp.myPerk = null;
  state.pvp.oppPerk = null;
  state.pvp.oppSummary = null;
  state.pvp.myEffortPct = null;
  state.pvp.oppEffortPct = null;
  state.pvp.chargedParries = 0;
  state.pvp.myFinalScore = null;
  state.pvp.myKoEndingId = null;
  state.pvp.chaseTargetScore = 0;
  state.pvp.frozenRunLog = null;
  state.pvp.incoming = [];
  state.pvp.narrowZoneTimer = 0;
  state.pvp.overtime = false;
  state.pvp.overtimeLevel = 0;
  state.pvp.overtimeSec = 0;
  state.pvp.overtimeNoiseTick = 0;
  state.pvp.result = null;
  if (dom.pvpOppBar) dom.pvpOppBar.style.display = 'none';
  if (dom.pvpAttackAlert) dom.pvpAttackAlert.style.display = 'none';
  if (dom.eventRadar) dom.eventRadar.style.display = 'none';
  if (dom.pvpSpectatorPanel) dom.pvpSpectatorPanel.style.display = 'none';
  setEndScreenMode(false);

  beginRun(state.selectedMode);

  showToast(
    state.mode.id === 'hardcore'
      ? '🔥 1 ЯНВАРЯ! ВАСЬ, ПОХМЕЛЬНЫЙ СУШНЯК!'
      : (state.mode.id === 'tutorial'
        ? '🎓 ОБУЧЕНИЕ: СМОТРИ НА ПОДСКАЗКИ И ДЕРЖИ БАЛАНС!'
        : '03:17. ВАСЬ, ХОЛОДИЛЬНИК ЗОВЁТ ❄️'),
    state.mode.id === 'hardcore' ? 'danger' : (state.mode.id === 'tutorial' ? 'vhs' : 'info')
  );
}

function startPvpGame(seed, difficulty = 'classic', variant = 'dirty') {
  const isHC = difficulty === 'hardcore';
  state.pvp.active = true;
  state.pvp.difficulty = isHC ? 'hardcore' : 'classic';
  state.pvp.variant = variant === 'clean' ? 'clean' : 'dirty';
  state.pvp.seed = seed;
  reseedPvpRng(seed);

  state.pvp.spectating = false;
  state.pvp.myFinalScore = null;
  state.pvp.myKoEndingId = null;
  state.pvp.chaseTargetScore = 0;
  state.pvp.frozenRunLog = null;
  state.pvp.incoming = [];
  state.pvp.narrowZoneTimer = 0;
  state.pvp.overtime = false;
  state.pvp.overtimeLevel = 0;
  state.pvp.overtimeSec = 0;
  state.pvp.overtimeNoiseTick = 0;
  state.pvp.attacksSent = 0;
  state.pvp.parries = 0;
  state.pvp.chargedParries = 0;
  state.pvp.oppSummary = null;
  state.pvp.myEffortPct = null;
  state.pvp.oppEffortPct = null;
  state.pvp.result = null;

  state.pvp.opponent.thirst = isHC ? 42 : 34;
  state.pvp.opponent.noise = 0;
  state.pvp.opponent.sugar = isHC ? 18 : 0;
  state.pvp.opponent.pulse = isHC ? 84 : 72;
  state.pvp.opponent.score = 0;
  state.pvp.opponent.act = 1;
  state.pvp.opponent.gt = isHC ? '02:00' : '03:17';
  state.pvp.opponent.drink = 'cola';
  state.pvp.opponent.crash = false;
  state.pvp.opponent.overtime = false;
  state.pvp.opponent.otLvl = 0;
  state.pvp.opponent.status = 'chill';
  state.pvp.opponent.alive = true;
  state.pvp.opponent.streak = 0;
  state.pvp.opponent.crits = 0;
  state.pvp.opponent.perk = state.pvp.oppPerk || null;
  state.pvp.opponent.finalScore = null;
  state.pvp.opponent.endingId = null;
  state.pvp.opponent.lastSeenAt = Date.now();

  setEndScreenMode(true);
  beginRun(isHC ? 'pvp_hardcore' : 'pvp_classic');

  const diffTag = isHC ? '🔥 ХАРДКОР' : '🌙 КЛАССИКА';
  pvpBroadcastTvEvent(
    `⚔️ Раунд ${state.pvp.seriesRound || 1} стартовал (${diffTag} • ${state.pvp.variant === 'dirty' ? 'Грязная' : 'Чистая'})!`,
    'info'
  );
  showToast(
    state.pvp.variant === 'dirty'
      ? `⚔️ ${diffTag} • ГРЯЗНАЯ ДУЭЛЬ! КИДАЙ ПАКОСТИ!`
      : `🧊 ${diffTag} • ЧИСТЫЙ ЗАБЕГ! КТО ПЕРЕЖИВЁТ НОЧЬ?`,
    isHC ? 'danger' : 'vhs'
  );
}

function startDrinking(pointerId) {
  sound.unlock();
  if (state.phase !== 'playing' || state.ev.active || state.shopOpen || (state.pvp && state.pvp.spectating)) return;

  const b = state.bottles[state.activeDrink];

  // Если бутылка в глыбе льда — тап раскалывает лёд!
  if (b.frozenTaps > 0) {
    b.frozenTaps--;
    logRunEvent('ice_tap', { drink: state.activeDrink, tapsLeft: b.frozenTaps });
    sound.playIceShatter();
    addNoise(9);
    if (state.phase !== 'playing') return;
    const rect = dom.bottleWrap.getBoundingClientRect();
    spawnParticles('ice', rect.left + rect.width / 2, rect.top + rect.height / 2, 12);
    dom.bottleWrap.style.transform = 'scale(0.9) rotate(-5deg)';
    setTimeout(() => { dom.bottleWrap.style.transform = ''; }, 90);
    if (b.frozenTaps === 0) {
      showToast('🧊 ЛЁД РАЗБИТ! МОЖНО ПИТЬ, ВАСЬ!', 'info');
      notifyTutorialAction('ice_break');
    }
    return;
  }

  if (state.isDrinking) return;
  if (state.stunTimer > 0 || state.freezerActive) return;

  markDrinkHoldStart();
  logRunEvent('drink_down', {
    drink: state.activeDrink,
    input: pointerId === 'keyboard' ? 'key' : 'ptr',
    temp: Math.round(b.temp),
    carb: Math.round(b.carb)
  });

  state.energySipAccum = 0;
  stopVentingBurp();
  state.isDrinking = true;
  state.activePointerId = pointerId;
  state.lastDrunkId = state.activeDrink;
  sound.startFizz();
}

function stopDrinking(successAttempt = true) {
  if (!state.isDrinking) return;
  state.isDrinking = false;
  state.activePointerId = null;
  sound.stopFizz();

  const heldSec = getDrinkHoldDuration();
  const fizzBeforeReset = state.fizz;
  const b = state.bottles[state.activeDrink];
  const d = DRINKS[state.activeDrink];

  if (state.phase !== 'playing') {
    logRunEvent('drink_up', {
      drink: state.activeDrink,
      heldSec,
      fizz: Math.round(fizzBeforeReset),
      temp: Math.round(b ? b.temp : 0),
      carb: Math.round(b ? b.carb : 0),
      outcome: 'cancel'
    });
    return;
  }

  const rect = dom.bottleWrap.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;

  // Проверка попадания в динамическую Золотую зону
  const inGoldZone = b.goldCdTimer <= 0 &&
    fizzBeforeReset >= b.goldZoneStart &&
    fizzBeforeReset <= (b.goldZoneStart + b.goldZoneWidth);

  let outcome = 'normal';
  if (!successAttempt) {
    outcome = 'cancel';
  } else if (inGoldZone && d.canAscend && b.temp <= 18.5) {
    if (b.carb < 25) {
      outcome = 'flat_carb';
    } else if (state.dragonBreathCharges > 0) {
      outcome = 'dragon';
    } else if (state.comboWindowTimer > 0) {
      outcome = 'combo';
    } else {
      outcome = 'gold';
    }
  }

  const isValidGold = Boolean(successAttempt && inGoldZone && d.canAscend && b.temp <= 18.5 && b.carb >= 25);
  const isCrit = isValidGold ? isInCritCore(fizzBeforeReset, b) : false;

  let streakBroke = false;
  if (!isValidGold) {
    if (state.activeDrink === 'flat' && heldSec >= 0.2) {
      streakBroke = (state.goldStreak || 0) > 0;
      resetGoldStreak();
    } else if (successAttempt && d.canAscend && b.goldCdTimer <= 0 && !inGoldZone && fizzBeforeReset >= 42) {
      streakBroke = (state.goldStreak || 0) > 0;
      resetGoldStreak();
    }
  }

  logRunEvent('drink_up', {
    drink: state.activeDrink,
    heldSec,
    fizz: Math.round(fizzBeforeReset),
    temp: Math.round(b.temp),
    carb: Math.round(b.carb),
    outcome,
    ...(isCrit ? { isCrit: true } : {}),
    ...(streakBroke ? { streakBreak: true } : {})
  });

  if (successAttempt && inGoldZone && d.canAscend && b.temp <= 18.5) {
    if (b.carb < 25) {
      sound.playSadTrombone();
      showToast('🫠 ВЫДОХЛАСЬ, ВАСЬ! ВСТРЯХНИ ИЛИ КУПИ ТЕРМОС В СХРОНЕ!', 'roast');
    } else {
      // Сброс газов в нос против машингана
      state.fizz = 0;

      // Крит + Серия точности (Патч 9.0)
      state.goldStreak = (state.goldStreak || 0) + 1;
      state.bestGoldStreak = Math.max(state.bestGoldStreak || 0, state.goldStreak);
      if (isCrit) {
        state.critSips = (state.critSips || 0) + 1;
      }

      // Расчёт КД золотой зоны
      let baseCd = isHardcoreMode() ? 7.0 : (state.mode.id === 'tutorial' ? 4.5 : 6.0);
      const eagleLvl = (state.upgrades && state.upgrades.eagle) || 0;
      if (eagleLvl === 1) baseCd -= 1.2;
      else if (eagleLvl >= 2) baseCd -= 2.2;
      b.goldCdMax = isCrit ? Math.max(1.2, baseCd - 1.2) : Math.max(2.0, baseCd);
      b.goldCdTimer = b.goldCdMax;

      const streakMult = getStreakMult(state.goldStreak);
      const critMult = isCrit ? 1.35 : 1.0;
      const bonusPrefix = `${isCrit ? '💎 КРИТ! ' : ''}${streakMult > 1.0 ? `🔥 x${streakMult.toFixed(1)} ` : ''}`;

      const crashNoFreeze = state.sugarCrash && d.sugarAdd > 0;
      const crashSuffix = crashNoFreeze ? ' (КРАШ: БЕЗ ЗАМОРОЗКИ!)' : '';

      if (state.activeDrink === 'energy') {
        const wasTurbo = state.energyTurboTimer > 0;
        state.energyTurboTimer = Math.max(state.energyTurboTimer, getEnergyTurboDur());
        if (!wasTurbo) {
          logRunEvent('energy_pulse_tick', { pulse: Math.round(state.pulse), energySips: state.energySips, source: 'gold' });
        }
      }

      if (state.dragonBreathCharges > 0) {
        // Дыхание Дракона!
        state.goldenSips++;
        state.thirst = Math.max(0, state.thirst - 16);
        if (!crashNoFreeze) state.ascensionTimer = 3.2;
        state.ascensionGlowTimer = crashNoFreeze ? 0.6 : 1.4;
        state.dragonBreathCharges--;
        state.dragonBreathSips++;
        const mult = getCurrentScoreMult();
        const gained = Math.round(320 * mult * critMult * streakMult);
        state.score += gained;
        state.caps += 3;
        state.totalCapsEarned += 3;
        logRunEvent('score_dragon', {
          drink: state.activeDrink,
          basePts: 320,
          mult,
          critMult,
          streakMult,
          isCrit,
          streak: state.goldStreak,
          pts: gained,
          caps: 3
        });
        sound.playAscension(true);
        if (isCrit) sound.playCritChime();
        spawnParticles('dragon', cx, cy, 34);
        showToast(`${bonusPrefix}🐉 ДЫХАНИЕ ЛЕДЯНОГО ДРАКОНА! (+${gained}, +3 🪙)${crashSuffix}`, 'gold');
        notifyTutorialAction('golden_sip');
        pvpTryParry('gold', isCrit);
        pvpSendAttack('frost_bite', false, false);
        if (isCrit && state.pvp && state.pvp.active) {
          pvpBroadcastTvEvent(`💎 ${state.pvp.myNick} выбил КРИТ ДРАКОНА!${streakMult > 1 ? ` (🔥 x${streakMult.toFixed(1)})` : ''}`, 'crit');
        }

        if (state.dragonBreathSips >= 3) {
          if (state.pvp && state.pvp.active) {
            pvpNotifyInstantWin('dragon_breath');
            endPvpMatch('win', 'local_dragon', 'dragon_breath', state.pvp.opponent.finalScore ?? state.pvp.opponent.score);
          } else {
            endGame('dragon_breath');
          }
          return;
        }
      } else if (state.comboWindowTimer > 0) {
        // Имба-комбо: Хрумка + Золотой глоток!
        state.goldenSips++;
        state.thirst = Math.max(0, state.thirst - 12);
        if (!crashNoFreeze) state.ascensionTimer = 2.8;
        state.ascensionGlowTimer = crashNoFreeze ? 0.6 : 1.25;
        state.combos++;
        const crunchLvl = (state.upgrades && state.upgrades.crunch_master) || 0;
        const comboBase = 250 + (crunchLvl >= 2 ? 120 : (crunchLvl === 1 ? 50 : 0));
        const mult = getCurrentScoreMult();
        const gained = Math.round(comboBase * mult * critMult * streakMult);
        state.score += gained;
        state.caps += 3;
        state.totalCapsEarned += 3;
        state.comboWindowTimer = 0;
        logRunEvent('score_combo', {
          drink: state.activeDrink,
          basePts: comboBase,
          mult,
          critMult,
          streakMult,
          isCrit,
          streak: state.goldStreak,
          pts: gained,
          caps: 3
        });
        sound.playAscension(true);
        if (isCrit) sound.playCritChime();
        spawnParticles('gold', cx, cy, 26);
        showToast(`${bonusPrefix}🥨⚡ ИМБА-КОМБО! ХРУМКА + ГАЗЯВА! (+${gained}, +3 🪙)${crashSuffix}`, 'combo');
        notifyTutorialAction('golden_sip');
        pvpTryParry('gold', isCrit);
        pvpSendAttack('noise_combo', false, false);
        if (isCrit && state.pvp && state.pvp.active) {
          pvpBroadcastTvEvent(`💎 ${state.pvp.myNick} выбил КРИТ-КОМБО!${streakMult > 1 ? ` (🔥 x${streakMult.toFixed(1)})` : ''}`, 'crit');
        }
      } else {
        // Обычный золотой глоток
        state.goldenSips++;
        state.thirst = Math.max(0, state.thirst - 8);
        if (!crashNoFreeze) state.ascensionTimer = 2.0;
        state.ascensionGlowTimer = crashNoFreeze ? 0.6 : 1.0;
        const pts = d.goldScore || 85;
        const c = d.goldCaps || 1;
        const mult = getCurrentScoreMult();
        const gained = Math.round(pts * mult * critMult * streakMult);
        state.score += gained;
        state.caps += c;
        state.totalCapsEarned += c;
        logRunEvent('score_gold', {
          drink: state.activeDrink,
          basePts: pts,
          mult,
          critMult,
          streakMult,
          isCrit,
          streak: state.goldStreak,
          pts: gained,
          caps: c
        });
        sound.playAscension(false);
        if (isCrit) sound.playCritChime();
        spawnParticles('gold', cx, cy, 20);
        const q = ASCENSION_QUOTES[Math.floor(Math.random() * ASCENSION_QUOTES.length)];
        showToast(`${bonusPrefix}${q} (+${gained}, +${c} 🪙)${crashSuffix}`, 'gold');
        notifyTutorialAction('golden_sip');
        const parried = pvpTryParry('gold', isCrit);
        if (state.activeDrink === 'energy') {
          pvpSendAttack('narrow_zone', false, !parried);
        }
        if (isCrit && state.pvp && state.pvp.active) {
          pvpBroadcastTvEvent(`💎 ${state.pvp.myNick} поймал КРИТ!${streakMult > 1 ? ` (🔥 x${streakMult.toFixed(1)})` : ''}`, 'crit');
        }
      }
    }
  } else if (successAttempt && state.activeDrink === 'flat' && state.flatRoastCd <= 0) {
    state.flatRoastCd = 3.5;
    sound.playSadTrombone();
    const r = FLAT_ROASTS[Math.floor(Math.random() * FLAT_ROASTS.length)];
    showToast(r, 'roast');
  }
}

function eatHrumka() {
  blurActiveButton();
  sound.unlock();
  if (state.phase !== 'playing' || state.ev.active || state.shopOpen || state.stunTimer > 0 || (state.pvp && state.pvp.spectating)) return;

  state.hrumkasEaten++;
  state.sugarDebt = Math.max(0, state.sugarDebt - 32);
  state.thirst = Math.min(100, state.thirst + 6.0);
  state.burp = Math.min(100, state.burp + 12);

  const crunchLvl = (state.upgrades && state.upgrades.crunch_master) || 0;
  const hrumkaNoise = crunchLvl >= 2 ? 4 : (crunchLvl === 1 ? 8 : 15);
  const comboMax = crunchLvl >= 2 ? 7.5 : (crunchLvl === 1 ? 6.0 : 4.5);

  let crashEnded = false;
  if (state.sugarCrash && state.sugarDebt <= 75) {
    state.sugarCrash = false;
    state.sugarCrashTick = 0;
    crashEnded = true;
    logRunEvent('sugar_crash_end', { sugar: Math.round(state.sugarDebt) });
    refreshGoldenZoneWidths();
  }

  logRunEvent('hrumka', {
    flavor: HRUMKA_FLAVORS[state.flavorIdx],
    sugarAfter: Math.round(state.sugarDebt)
  });
  addNoise(hrumkaNoise);
  if (state.phase !== 'playing') return;

  state.comboWindowTimer = comboMax;
  sound.playCrunch();

  const rect = dom.hrumkaBtn.getBoundingClientRect();
  spawnParticles('crumb', rect.left + rect.width / 2, rect.top + rect.height / 2, 14);

  dom.app.classList.add('state-crunch-bump');
  setTimeout(() => dom.app.classList.remove('state-crunch-bump'), 180);

  state.flavorIdx = (state.flavorIdx + 1) % HRUMKA_FLAVORS.length;
  dom.hrumkaFlavor.textContent = HRUMKA_FLAVORS[state.flavorIdx];

  if (crashEnded) {
    showToast('🥨 ФУХ! САХАРНЫЙ КРАШ ОТПУСТИЛ!', 'vhs');
  } else {
    showToast(`🥨 ХРУМКНУЛ! САХАР -32%, ШУМ +${hrumkaNoise}, ГАЗ +12%`, 'crunch');
  }
  notifyTutorialAction('hrumka');
}

function shakeActiveBottle() {
  sound.unlock();
  if (state.phase !== 'playing' || state.ev.active || state.shopOpen || (state.pvp && state.pvp.spectating)) return;

  const d = DRINKS[state.activeDrink];
  const b = state.bottles[state.activeDrink];
  if (!d.canAscend || b.carb >= 70 || b.frozenTaps > 0 || state.freezerActive) return;

  b.carb = Math.min(100, b.carb + 28);
  b.shakeFoamTimer = 4.5;
  logRunEvent('shake', {
    drink: state.activeDrink,
    carbAfter: Math.round(b.carb)
  });
  addNoise(10);
  if (state.phase !== 'playing') return;
  sound.playShake();

  const rect = dom.bottleWrap.getBoundingClientRect();
  spawnParticles('foam', rect.left + rect.width / 2, rect.top + rect.height / 2, 16);

  dom.bottleWrap.style.transform = 'scale(1.06) rotate(8deg)';
  setTimeout(() => { dom.bottleWrap.style.transform = ''; }, 140);

  showToast('🫧 ВСТРЯХНУЛ! ГАЗЫ ВЕРНУЛИСЬ, ОСТОРОЖНО — ПЕНА!', 'info');
  notifyTutorialAction('shake');
}

function startVentingBurp() {
  sound.unlock();
  if (state.phase !== 'playing' || state.ev.active || state.shopOpen || (state.pvp && state.pvp.spectating)) return;

  stopDrinking(false);
  state.isVentingBurp = true;
  logRunEvent('burp_vent_start', { burp: Math.round(state.burp) });
  sound.startVentSound();
  notifyTutorialAction('burp_vent');
}

function stopVentingBurp() {
  if (!state.isVentingBurp) return;
  state.isVentingBurp = false;
  logRunEvent('burp_vent_end', { burp: Math.round(state.burp) });
  sound.stopVentSound();
}

function triggerToiletEvent() {
  blurActiveButton();
  sound.unlock();
  if (state.phase !== 'playing' || state.ev.active || state.shopOpen || state.bladder < 20 || (state.pvp && state.pvp.spectating)) return;

  stopDrinking(false);
  stopVentingBurp();
  if (state.freezerActive) {
    state.freezerActive = false;
    sound.stopFreezerHum();
  }

  notifyTutorialAction('toilet');
  openNightEvent('toilet');
}

function triggerQuietEvent() {
  blurActiveButton();
  sound.unlock();
  if (state.phase !== 'playing' || state.ev.active || state.shopOpen || state.quietCdTimer > 0 || state.noise < 20 || (state.pvp && state.pvp.spectating)) return;

  stopDrinking(false);
  stopVentingBurp();
  if (state.freezerActive) {
    state.freezerActive = false;
    sound.stopFreezerHum();
  }

  notifyTutorialAction('quiet');
  openNightEvent('quiet');
}

function toggleFreezer() {
  blurActiveButton();
  sound.unlock();
  if (state.phase !== 'playing' || state.ev.active || state.shopOpen || (state.pvp && state.pvp.spectating)) return;

  const b = state.bottles[state.activeDrink];
  if (b.frozenTaps > 0) {
    showToast('БУТЫЛКА ВО ЛЬДУ — СНАЧАЛА РАЗБЕЙ!', 'danger');
    return;
  }

  addNoise(4);
  if (state.phase !== 'playing') return;
  state.freezerActive = !state.freezerActive;
  if (state.freezerActive) {
    logRunEvent('freezer_on', { drink: state.activeDrink, temp: Math.round(b.temp) });
    stopDrinking(false);
    stopVentingBurp();
    sound.startFreezerHum();
    showToast('❄️ МОРОЗИЛКА ВКЛЮЧЕНА! КОМПРЕССОР ГУДИТ (+ШУМ)!', 'info');
    notifyTutorialAction('freezer');
  } else {
    logRunEvent('freezer_off', { drink: state.activeDrink, temp: Math.round(b.temp) });
    sound.stopFreezerHum();
    showToast('МОРОЗИЛКА ВЫКЛЮЧЕНА', 'roast');
  }
}

function selectDrink(drinkKey) {
  blurActiveButton();
  sound.unlock();
  if (state.phase !== 'playing' || state.ev.active || state.shopOpen || (state.pvp && state.pvp.spectating)) return;
  if (state.activeDrink === drinkKey) return;

  stopDrinking(false);
  if (state.freezerActive) {
    state.freezerActive = false;
    sound.stopFreezerHum();
  }

  const prevDrink = state.activeDrink;
  addNoise(3);
  if (state.phase !== 'playing') return;
  state.activeDrink = drinkKey;
  state.fizz = 0;
  state.tutorial.hasSwitchedDrink = true;
  logRunEvent('drink_switch', { from: prevDrink, to: drinkKey });
  sound.playClick();
  applyBottleVisuals();
  notifyTutorialAction('drink_switch');
}

function cleanupOverlaysOnEnd() {
  stopDrinking(false);
  stopVentingBurp();
  state.timeScale = 1.0;
  sound.stopFreezerHum();

  closeEventModal();
  closeShopModal();
  dismissNotification(false);

  state.tutorial.activeStep = null;
  hideTutorialVisuals();

  dom.app.className = '';
  dom.fxDesert.style.opacity = '0';
  if (dom.actBanner) dom.actBanner.classList.remove('visible');
  dom.fxAscension.classList.remove('active');
  dom.fxHeartbeat.classList.remove('active');
  dom.fxStun.classList.remove('active');
  dom.fxBlackout.classList.remove('active');
  dom.fxDawn.classList.remove('active');
  if (dom.fxSugarCrash) dom.fxSugarCrash.classList.remove('active');
  if (dom.eventRadar) dom.eventRadar.style.display = 'none';
}

function enterPvpSpectatorMode(myFinalScore, endingId) {
  if (!state.pvp.active || state.phase !== 'playing') return;

  state.pvp.spectating = true;
  state.pvp.myFinalScore = Math.round(myFinalScore);
  state.pvp.myKoEndingId = endingId || 'kuraga';
  state.pvp.incoming = [];
  state.pvp.narrowZoneTimer = 0;

  cleanupOverlaysOnEnd();
  if (isHardcoreMode()) dom.app.classList.add('mode-hardcore');
  dom.app.classList.add('pvp-spectating');

  state.stunTimer = 0;
  state.ascensionTimer = 0;
  state.ascensionGlowTimer = 0;
  state.energyTurboTimer = 0;
  state.mintTimer = 0;
  state.sugarCrash = false;
  state.sugarCrashTick = 0;
  state.comboWindowTimer = 0;
  state.flatTimer = 0;

  if (dom.pvpAttackAlert) dom.pvpAttackAlert.style.display = 'none';
  if (dom.eventRadar) dom.eventRadar.style.display = 'none';
  if (dom.tapWaterBtn) dom.tapWaterBtn.classList.remove('visible');

  pvpFreezeLocalRunLog(endingId, state.pvp.myFinalScore);
  sound.playCoughStun();
  showToast(`👁️ ТЫ ВЫБЫЛ НА ${state.pvp.myFinalScore} ОЧ.! СЛЕДИ ЗА СОПЕРНИКОМ!`, 'info');
  updateHUD(performance.now() / 1000, 0.016);
}

function endPvpMatch(outcome, reasonCode, detailEndingId, oppScore) {
  if (state.phase === 'ended') return;
  const wasSpectating = Boolean(state.pvp.spectating);
  const finalScore = (wasSpectating && state.pvp.myFinalScore !== null)
    ? Math.round(state.pvp.myFinalScore)
    : Math.round(state.score);

  const isWin = outcome === 'win';
  const isDraw = outcome === 'draw';
  const myEndingId = wasSpectating
    ? (state.pvp.myKoEndingId || 'kuraga')
    : (reasonCode === 'local_dragon'
      ? 'dragon_breath'
      : (isWin ? 'dawn_win' : (detailEndingId || 'kuraga')));

  const runLogToSend = state.pvp.frozenRunLog || freezeRunLog({
    endingId: myEndingId,
    isWin,
    finalScore,
    pvp: true
  });
  const matchDurationSec = Number(runLogToSend?.summary?.durationSec ?? Math.round(state.realElapsed || 0));

  state.phase = 'ended';
  cleanupOverlaysOnEnd();
  if (dom.pvpAttackAlert) dom.pvpAttackAlert.style.display = 'none';
  if (dom.eventRadar) dom.eventRadar.style.display = 'none';
  if (dom.pvpSpectatorPanel) dom.pvpSpectatorPanel.style.display = 'none';

  const finalOppScore = Math.round(oppScore ?? state.pvp.opponent.finalScore ?? state.pvp.opponent.score ?? 0);
  const oppNick = state.pvp.opponent.nick || 'Соперник';

  if (isWin) records.pvpWins = (records.pvpWins || 0) + 1;
  else if (!isDraw) records.pvpLosses = (records.pvpLosses || 0) + 1;
  saveRecords();
  refreshRecordsUI();

  if (!state.pvp.isRanked && (state.pvp.seriesBestOf || 1) > 1) {
    if (isWin) state.pvp.seriesMyWins = (state.pvp.seriesMyWins || 0) + 1;
    else if (!isDraw) state.pvp.seriesOppWins = (state.pvp.seriesOppWins || 0) + 1;
  }

  if (isWin) sound.playVictoryFanfare();
  else if (!isDraw) sound.playSadTrombone();
  else sound.playActChime(2);

  const detailEnding = detailEndingId ? ENDINGS[detailEndingId] : null;
  let reasonText = '';
  if (reasonCode === 'opponent_ko') {
    reasonText = detailEnding
      ? `Соперник (${oppNick}) слился: ${detailEnding.emoji} ${detailEnding.title}!`
      : `Соперник (${oppNick}) не пережил эту ночь!`;
  } else if (reasonCode === 'failed_chase') {
    reasonText = detailEnding
      ? `Ты не успел догнать ${oppNick} (${finalOppScore} оч.) — слился: ${detailEnding.emoji} ${detailEnding.title}!`
      : `Ты не успел добрать счёт соперника (${finalOppScore} оч.)!`;
  } else if (reasonCode === 'chase_complete') {
    reasonText = `🔥 КАМБЭК! Ты догнал планку ${oppNick} (${finalOppScore} оч.) и вырвал победу!`;
  } else if (reasonCode === 'opponent_chased') {
    reasonText = `🎯 ${oppNick} всё-таки добрал твои ${finalScore} оч. (набрал ${finalOppScore} оч.)!`;
  } else if (reasonCode === 'opponent_failed_chase') {
    reasonText = detailEnding
      ? `🏆 ПОСМЕРТНАЯ ПОБЕДА! ${oppNick} (${finalOppScore} оч.) не дотянул до твоих ${finalScore} оч. — слился: ${detailEnding.emoji} ${detailEnding.title}!`
      : `🏆 ПОСМЕРТНАЯ ПОБЕДА! ${oppNick} упал на ${finalOppScore} оч., не добрав до твоих ${finalScore} оч.!`;
  } else if (reasonCode === 'opponent_surrender') {
    reasonText = `🏳️ Соперник (${oppNick}) сдался и признал поражение!`;
  } else if (reasonCode === 'local_surrender') {
    reasonText = `🏳️ Ты сдался досрочно — победа уходит ${oppNick}!`;
  } else if (reasonCode === 'draw') {
    reasonText = `🤝 БОЕВАЯ НИЧЬЯ! Оба Вася упали одновременно с ${finalScore} оч.!`;
  } else if (reasonCode === 'opponent_left' || reasonCode === 'timeout' || reasonCode === 'connection_lost') {
    reasonText = `Соперник (${oppNick}) покинул дуэль или потерял связь — техническая победа!`;
  } else if (reasonCode === 'self_disconnect') {
    reasonText = '📡 Потеряна связь с сервером дуэлей — техническое поражение.';
  } else if (reasonCode === 'local_dragon') {
    reasonText = 'Ты выбил 3x Дыхание Ледяного Дракона и заморозил соперника!';
  } else if (reasonCode === 'opponent_dragon') {
    reasonText = `Соперник (${oppNick}) выбил 3x Дыхание Ледяного Дракона!`;
  } else {
    reasonText = detailEnding
      ? `Ты слился: ${detailEnding.emoji} ${detailEnding.title}!`
      : 'Ночь оказалась сильнее тебя!';
  }

  state.pvp.result = {
    outcome,
    reason: reasonText,
    oppEndingId: detailEndingId || null,
    oppScore: finalOppScore
  };

  dom.endEmoji.textContent = isWin ? '🏆' : (isDraw ? '🤝' : '💀');
  dom.endBadge.textContent = isWin ? 'ПОБЕДА В ДУЭЛИ!' : (isDraw ? 'НИЧЬЯ В ДУЭЛИ' : 'ПОРАЖЕНИЕ');
  dom.endBadge.className = `end-badge ${isWin ? 'win' : (isDraw ? 'meh' : 'lose')}`;
  if (dom.endRankBadge) {
    const diffTxt = state.pvp.difficulty === 'hardcore' ? '🔥 ХАРД' : '🌙 КЛАС';
    const varTxt = state.pvp.variant === 'dirty' ? '⚔️ ГРЯЗЬ' : '🧊 ЧИСТ';
    dom.endRankBadge.textContent = `${diffTxt} • ${varTxt}`;
  }
  dom.endTitle.textContent = isWin ? '🏆 ПОБЕДА В ДУЭЛИ!' : (isDraw ? '🤝 НИЧЬЯ В ДУЭЛИ!' : '💀 НОКАУТ В ДУЭЛИ!');
  dom.endDesc.textContent = `${reasonText}\nТы: ${finalScore} оч. (⚔️ ${state.pvp.attacksSent} атак • 🛡️ ${state.pvp.parries} парирований) | ${oppNick}: ${finalOppScore} оч.`;
  dom.endClock.textContent = state.pvp.overtime
    ? (isHardcoreMode() ? '08:00+' : '07:00+')
    : formatGameTime(state.nightProgress, state.mode);
  dom.endScore.textContent = String(finalScore);
  dom.endSips.textContent = String(state.goldenSips);
  dom.endCombos.textContent = String(state.combos);

  setEndScreenMode(true);
  if (!state.pvp.isRanked) {
    const bestOf = state.pvp.seriesBestOf || 1;
    const winsNeeded = Math.ceil(bestOf / 2);
    const seriesOver = bestOf <= 1 || (state.pvp.seriesMyWins || 0) >= winsNeeded || (state.pvp.seriesOppWins || 0) >= winsNeeded;
    if (dom.pvpRematchBtn) {
      if (bestOf > 1 && !seriesOver) {
        dom.pvpRematchBtn.textContent = '⚔️ СЛЕДУЮЩИЙ РАУНД';
      } else if (bestOf > 1) {
        dom.pvpRematchBtn.textContent = '🔄 НОВАЯ СЕРИЯ';
      } else {
        dom.pvpRematchBtn.textContent = '⚔️ РЕВАНШ';
      }
    }
    if (reasonCode === 'self_disconnect') {
      if (dom.pvpRematchStatus) dom.pvpRematchStatus.textContent = '📡 Связь потеряна — выйди в меню';
      if (dom.pvpRematchBtn) dom.pvpRematchBtn.disabled = true;
    } else if (reasonCode === 'opponent_left' || reasonCode === 'timeout' || reasonCode === 'connection_lost') {
      if (dom.pvpRematchStatus) dom.pvpRematchStatus.textContent = '🚪 Соперник покинул комнату';
      if (dom.pvpRematchBtn) dom.pvpRematchBtn.disabled = true;
    }
  }

  pvpBroadcastMatchSummary(finalScore);
  renderEndMedals({ endingId: myEndingId, isWin, reasonCode });
  renderPvpSeriesBanner();
  renderPvpCompareBox();

  dom.endScreen.classList.add('visible');

  pvpSubmitMatchEnd({
    isRanked: Boolean(state.pvp.isRanked),
    matchId: state.pvp.matchId,
    matchToken: state.pvp.matchToken,
    roomCode: state.pvp.roomCode,
    seed: state.pvp.seed,
    difficulty: state.pvp.difficulty,
    variant: state.pvp.variant,
    outcome,
    reasonCode,
    score: finalScore,
    endingId: myEndingId,
    durationSec: matchDurationSec,
    goldenSips: state.goldenSips || 0,
    combos: state.combos || 0,
    shopPurchases: state.shopPurchases || 0,
    unflushedCount: state.unflushedCount || 0,
    runLog: runLogToSend
  });
}

function endGame(endingId, customNoEndingWin = false) {
  if (state.phase === 'ended') return;
  if (state.pvp && state.pvp.active) {
    if (state.pvp.spectating) return;
    const myFinalScore = Math.round(state.score);

    // Case A: Opponent is already down / we were chasing their score
    if (!state.pvp.opponent.alive || state.pvp.chaseTargetScore > 0) {
      pvpNotifyFinalKO(endingId, myFinalScore);
      const targetScore = state.pvp.opponent.finalScore ?? state.pvp.chaseTargetScore ?? state.pvp.opponent.score;
      endPvpMatch('lose', 'failed_chase', endingId, targetScore);
      return;
    }

    // Case B: Opponent is alive and already at or above our score
    if (state.pvp.opponent.score >= myFinalScore) {
      pvpNotifyLocalKO(endingId, myFinalScore);
      endPvpMatch('lose', 'local_ko', endingId, state.pvp.opponent.score);
      return;
    }

    // Case C: Opponent is alive with lower score -> enter Live Spectator Mode
    pvpNotifyPlayerDown(endingId, myFinalScore);
    enterPvpSpectatorMode(myFinalScore, endingId);
    return;
  }

  state.phase = 'ended';
  setEndScreenMode(false);
  cleanupOverlaysOnEnd();

  const finalScore = Math.round(state.score);
  const rank = computeRank(finalScore);
  const isTutorial = state.mode.id === 'tutorial';
  const isHC = state.mode.id === 'hardcore';

  if (!isTutorial) {
    if (finalScore > records.bestScore) records.bestScore = finalScore;
    if (state.realElapsed > records.bestTimeSec) records.bestTimeSec = Math.round(state.realElapsed);
    records.totalGoldenSips += state.goldenSips;
    records.totalHrumkas += state.hrumkasEaten;
    records.totalCaps = (records.totalCaps || 0) + state.caps;
  }

  let emoji = '💀';
  let badge = 'КОНЕЦ';
  let badgeClass = 'lose';
  let title = 'НОЧЬ ЗАКОНЧИЛАСЬ';
  let desc = '';
  let isWin = false;

  if (isTutorial && (endingId === 'tutorial_win' || customNoEndingWin || endingId === 'ascension' || endingId === 'hrumka_king')) {
    isWin = true;
    records.tutorialCleared = true;
    emoji = '🎓';
    badge = 'ОБУЧЕНИЕ ПРОЙДЕНО';
    badgeClass = 'win';
    title = 'ВАСЬ ПРОШЁЛ КУРС МОЛОДОГО БОЙЦА!';
    desc = 'Теперь ты знаешь всё про золотые глотки, хрумку, подушку, унитаз, пульс и схрон. Пора в настоящую Классику (и за 16 концовками)!';
  } else if (customNoEndingWin) {
    isWin = true;
    emoji = '🌅';
    badge = 'ПОБЕДА (БАЗОВАЯ)';
    badgeClass = 'win';
    title = 'ДОЖИЛ ДО РАССВЕТА!';
    desc = `Вась, ты пережил ночь! Но для истинного «Вознесения» нужно 8+ золотых глотков (сейчас ${state.goldenSips}/8), а для «Короля Хрумки» — 5+ комбо (${state.combos}/5).`;
  } else {
    const e = ENDINGS[endingId] || ENDINGS.kuraga;
    emoji = e.emoji;
    badge = e.badge;
    badgeClass = e.badgeClass;
    title = e.title;
    desc = e.desc;
    isWin = badgeClass === 'win' || badgeClass === 'secret' || badgeClass === 'hardcore';

    if (!isTutorial) {
      if (!records.endings.includes(e.id)) {
        records.endings.push(e.id);
      }
      if (e.id === 'hardcore_immortal') {
        records.hardcoreCleared = true;
      }
    } else {
      if (!isWin) {
        let tutTip = '💡 Совет: Попробуй снова и держи баланс!';
        if (endingId === 'kuraga' || endingId === 'ouroboros' || endingId === 'betrayal') {
          tutTip = '💡 Совет: Золотые глотки замораживают сушняк, а Хрумка сбивает Сахарный долг.';
        } else if (endingId === 'woke_building' || endingId === 'burp_apocalypse') {
          tutTip = '💡 Совет: Зажимай «В подушку», пока газы не бахнули, и покупай шерстяные носки в Схроне.';
        } else if (endingId === 'tap_water') {
          tutTip = '💡 Совет: Не пей из-под крана — пей ледяную газяву из холодильника!';
        } else if (endingId === 'energy_astral') {
          tutTip = '💡 Совет: Следи за пульсом! Не пей энергос, когда на значке череп 💀210!';
        }
        desc += `\n\n${tutTip}`;
      }
    }
  }

  // Если игрок выжил в Хардкоре и взял секретную концовку — хардкор всё равно зачтен!
  if (isHC && isWin && !isTutorial) {
    records.hardcoreCleared = true;
    if (!records.endings.includes('hardcore_immortal')) {
      records.endings.push('hardcore_immortal');
    }
  }

  saveRecords();
  refreshRecordsUI();

  if (isWin) sound.playVictoryFanfare();
  else sound.playSadTrombone();

  const clockStr = isWin && endingId !== 'energy_astral'
    ? state.mode.shortTag
    : formatGameTime(state.nightProgress, state.mode);

  const act = getCurrentAct(state.nightProgress, state.mode);

  dom.endEmoji.textContent = emoji;
  dom.endBadge.textContent = badge;
  dom.endBadge.className = `end-badge ${badgeClass}`;
  if (dom.endRankBadge) dom.endRankBadge.textContent = `РАНГ: ${rank}`;
  dom.endTitle.textContent = title;
  dom.endDesc.textContent = desc;
  dom.endClock.textContent = clockStr;
  dom.endScore.textContent = String(finalScore);
  dom.endSips.textContent = String(state.goldenSips);
  dom.endCombos.textContent = String(state.combos);

  if (dom.pvpSeriesBanner) dom.pvpSeriesBanner.style.display = 'none';
  if (dom.pvpCompareBox) dom.pvpCompareBox.style.display = 'none';
  renderEndMedals({ endingId: endingId || 'dawn_win', isWin, reasonCode: null });

  logRunEvent('run_end', {
    endingId: endingId || 'dawn_win',
    isWin,
    finalScore,
    rank
  });

  state.lastResult = {
    mode: state.mode.id,
    modeName: state.mode.name,
    endingId: endingId || 'dawn_win',
    endingTitle: `${emoji} ${title}`,
    actName: act.name,
    clockStr,
    score: finalScore,
    rank,
    durationSec: Math.round(state.realElapsed),
    capsEarned: state.totalCapsEarned,
    goldenSips: state.goldenSips,
    combos: state.combos,
    hrumkas: state.hrumkasEaten,
    maxNoise: Math.round(state.maxNoiseReached),
    shopPurchases: state.shopPurchases || 0,
    unflushedCount: state.unflushedCount || 0,
    unlocked: records.endings.length,
    total: Object.keys(ENDINGS).length,
    runLog: exportRunLog({ endingId: endingId || 'dawn_win', isWin, finalScore, rank })
  };

  dom.endScreen.classList.add('visible');
  handleRunFinished(state.lastResult);
}

function checkPvpChaseWin() {
  if (
    state.pvp &&
    state.pvp.active &&
    !state.pvp.spectating &&
    state.pvp.chaseTargetScore > 0 &&
    Math.round(state.score) >= state.pvp.chaseTargetScore
  ) {
    const mySc = Math.round(state.score);
    pvpNotifyChaseWin(mySc);
    endPvpMatch('win', 'chase_complete', state.pvp.opponent.endingId, state.pvp.chaseTargetScore);
    return true;
  }
  return false;
}

function updateGame(dt) {
  if (state.phase !== 'playing') return;

  // Если открыт магазин в соло — игра на паузе (в PvP не ставится на паузу)
  if (state.shopOpen && !state.pvp.active) return;

  // Синхронизация и таймеры PvP-дуэли работают всегда (в т.ч. в магазине, ивентах и в режиме наблюдателя)
  if (state.pvp && state.pvp.active) {
    updatePvpMatch(dt);
    if (state.phase !== 'playing') return;
    if (state.pvp.spectating) return;
    if (checkPvpChaseWin()) return;
  }

  // Если открыто модальное ночное событие — тикает только оно
  if (state.ev.active) {
    updateActiveEvent(dt);
    checkPvpChaseWin();
    return;
  }

  state.realElapsed += dt;

  // Скорость ночи (Энергос 2.2x на время турбо)
  const clockSpeed = state.energyTurboTimer > 0 ? 2.2 : 1.0;
  state.nightProgress += dt * clockSpeed;

  // Пассивный прирост очков (с учётом адреналина и хардкора)
  const passiveDelta = 2.0 * dt * (state.energyTurboTimer > 0 ? 1.5 : 1.0) * (isHardcoreMode() ? 1.2 : 1.0);
  state.score += passiveDelta;
  recordPassiveTick(passiveDelta);
  if (checkPvpChaseWin()) return;

  // Смена Актов ночи
  const act = getCurrentAct(state.nightProgress, state.mode);
  if (act.index > state.currentAct) {
    state.currentAct = act.index;
    logRunEvent('act_change', { act: act.index });
    rollAllGoldenZones();
    sound.playActChime(act.index);
    showActBanner(act.banner);
  }

  // Победа по достижению рассвета (в PvP — переход в Овертайм!)
  if (state.nightProgress >= state.mode.durationSec) {
    if (state.pvp && state.pvp.active) {
      state.pvp.overtime = true;
      state.nightProgress = state.mode.durationSec;
      state.pvp.overtimeSec += dt;
      const newLvl = Math.floor(state.pvp.overtimeSec / 15) + 1;
      if (newLvl > state.pvp.overtimeLevel) {
        state.pvp.overtimeLevel = newLvl;
        sound.playActChime(3);
        showActBanner('🔥 ОВЕРТАЙМ x' + newLvl + ' — СУШНЯК И ШУМ РАСТУТ!');
      }
      state.pvp.overtimeNoiseTick += dt;
      if (state.pvp.overtimeNoiseTick >= 5.0) {
        state.pvp.overtimeNoiseTick = 0;
        addNoise(3);
        if (state.phase !== 'playing') return;
      }
    } else {
      // Начисление бонуса победы
      const victoryBase = state.mode.id === 'hardcore' ? 2000 : 1000;
      const stealthBonus = Math.round(Math.max(0, 100 - state.noise) * 5);
      const mult = getCurrentScoreMult();
      const gained = addScore(victoryBase + stealthBonus);
      logRunEvent('score_victory_bonus', {
        victoryBase,
        stealthBonus,
        basePts: victoryBase + stealthBonus,
        mult,
        pts: gained
      });

      if (state.mode.id === 'tutorial') {
        endGame('tutorial_win');
        return;
      }

      const isHC = state.mode.id === 'hardcore';
      const allUpgradesOwned = state.upgrades &&
        state.upgrades.socks >= 1 &&
        state.upgrades.eagle >= 1 &&
        state.upgrades.insulin >= 1 &&
        state.upgrades.camel >= 1 &&
        state.upgrades.thermos >= 1 &&
        state.upgrades.crunch_master >= 1 &&
        state.upgrades.cardio >= 1;

      // Приоритеты победных концовок
      if (state.unflushedCount >= 3) {
        endGame('shame_unflushed');
      } else if (allUpgradesOwned) {
        endGame('vasya_cyborg');
      } else if (state.maxNoiseReached <= 45) {
        endGame('ninja_silence');
      } else if (state.shopPurchases === 0) {
        endGame('dry_ascetic');
      } else if (state.combos >= 5) {
        endGame('hrumka_king');
      } else if (isHC) {
        endGame('hardcore_immortal');
      } else if (state.goldenSips >= 8) {
        endGame('ascension');
      } else {
        endGame(null, true);
      }
      return;
    }
  }

  // Ночной рейд к холодильнику
  if (!state.raidTriggered && state.nightProgress >= state.mode.raidAt && state.stunTimer <= 0) {
    state.raidTriggered = true;
    state.nextEventAt = Math.max(state.nextEventAt, state.realElapsed + 10);
    stopDrinking(false);
    stopVentingBurp();
    if (state.freezerActive) {
      state.freezerActive = false;
      sound.stopFreezerHum();
    }
    if (state.shopOpen) closeShopModal();
    openNightEvent('raid');
    return;
  }

  // Периодические ночные мини-ивенты
  if (state.realElapsed >= state.nextEventAt && state.nightProgress < state.mode.durationSec - 10 && state.stunTimer <= 0) {
    const actFreq = act.eventFreqMult || 1.0;
    state.nextEventAt = state.realElapsed + state.mode.eventInterval * actFreq;
    triggerNextNightEvent();
    return;
  }

  // Фейковые push-уведомления
  updateNotifications(dt);

  // Смена постироничной строки статуса
  state.tickerTimer -= dt;
  if (state.tickerTimer <= 0) {
    state.tickerTimer = 5.5;
    state.tickerIdx = (state.tickerIdx + 1) % TICKER_QUOTES.length;
    dom.memeTicker.textContent = TICKER_QUOTES[state.tickerIdx];
  }

  // Таймеры баффов / дебаффов
  if (state.ascensionTimer > 0) state.ascensionTimer = Math.max(0, state.ascensionTimer - dt);
  if (state.ascensionGlowTimer > 0) state.ascensionGlowTimer = Math.max(0, state.ascensionGlowTimer - dt);
  if (state.mintTimer > 0) state.mintTimer = Math.max(0, state.mintTimer - dt);
  if (state.comboWindowTimer > 0) state.comboWindowTimer = Math.max(0, state.comboWindowTimer - dt);
  if (state.flatTimer > 0) state.flatTimer = Math.max(0, state.flatTimer - dt);
  if (state.flatRoastCd > 0) state.flatRoastCd = Math.max(0, state.flatRoastCd - dt);
  if (state.pulseWarnCd > 0) state.pulseWarnCd = Math.max(0, state.pulseWarnCd - dt);
  if (state.quietCdTimer > 0) state.quietCdTimer = Math.max(0, state.quietCdTimer - dt);

  const d = DRINKS[state.activeDrink];
  const b = state.bottles[state.activeDrink];

  // Перезарядка Золотой зоны по каждой бутылке
  Object.keys(state.bottles).forEach((k) => {
    const bk = state.bottles[k];
    if (bk.goldCdTimer > 0) {
      bk.goldCdTimer = Math.max(0, bk.goldCdTimer - dt);
      if (bk.goldCdTimer === 0) {
        rollGoldenZoneForDrink(k);
      }
    }
  });

  // Дрейф золотой зоны активной бутылки при полном клапане (>= 75)
  if (b.goldCdTimer <= 0 && state.bladder >= 75) {
    b.goldZoneStart += state.goldZoneDriftDir * 14 * dt;
    const maxS = 92 - b.goldZoneWidth;
    if (b.goldZoneStart >= maxS) {
      b.goldZoneStart = maxS;
      state.goldZoneDriftDir = -1;
    } else if (b.goldZoneStart <= 44) {
      b.goldZoneStart = 44;
      state.goldZoneDriftDir = 1;
    }
  }

  // Физика Пульса BPM (Кардио-валидол)
  const cardioLvl = (state.upgrades && state.upgrades.cardio) || 0;
  const pulseClimbMult = cardioLvl >= 2 ? 0.55 : (cardioLvl === 1 ? 0.75 : 1.0);
  const turboDur = getEnergyTurboDur();
  let pulseCoolMult = cardioLvl >= 2 ? 1.75 : (cardioLvl === 1 ? 1.35 : 1.0);
  if (state.pvpPerk === 'sprinter') pulseCoolMult *= 1.25;
  const turboNoiseMult = cardioLvl >= 2 ? 0.5 : 1.0;

  if (state.isDrinking && state.activeDrink === 'energy' && state.stunTimer <= 0 && !state.freezerActive) {
    state.pulse += 30 * pulseClimbMult * dt;
    state.peakPulse = Math.max(state.peakPulse || state.basePulse, state.pulse);

    state.energySipAccum += dt;
    if (state.energySipAccum >= 0.45) {
      state.energySipAccum = 0;
      state.energySips++;
      state.pulse += Math.round(11 * pulseClimbMult);
      state.peakPulse = Math.max(state.peakPulse || state.basePulse, state.pulse);
      const wasTurbo = state.energyTurboTimer > 0;
      state.energyTurboTimer = turboDur;
      if (!wasTurbo) {
        showToast('⚡ АДРЕНАЛИН x1.5! ВСЕ ОЧКИ УМНОЖЕНЫ!', 'combo');
      }
      sound.playHeartbeat();
      logRunEvent('energy_pulse_tick', { pulse: Math.round(state.pulse), energySips: state.energySips });
    }

    if (state.pulse >= 210) {
      endGame('energy_astral');
      return;
    }
  } else {
    const baseCool = isHardcoreMode() ? 8.5 : 11.0;
    state.pulse = Math.max(state.basePulse, state.pulse - baseCool * pulseCoolMult * dt);
  }
  state.peakPulse = Math.max(state.peakPulse || state.basePulse, state.pulse);

  if (state.pulse >= 170 && state.pulseWarnCd <= 0) {
    state.pulseWarnCd = 3.5;
    showToast('⚠️ ПУЛЬС ЗА 170! НЕ ПЕЙ ЭНЕРГОС — УЛЕТИШЬ В АСТРАЛ!', 'danger');
  }

  if (state.energyTurboTimer > 0) {
    state.energyTurboTimer = Math.max(0, state.energyTurboTimer - dt);
    addNoise(1.8 * turboNoiseMult * dt);
    if (state.phase !== 'playing') return;
    state.heartbeatTick += dt;
    if (state.heartbeatTick >= 0.52) {
      state.heartbeatTick = 0;
      sound.playHeartbeat();
    }
  }

  if (state.stunTimer > 0) {
    state.stunTimer = Math.max(0, state.stunTimer - dt);
    state.fizz = (state.stunTimer / 2.5) * 100;
  }

  // Тикер Сахарного краша (каждые 4.0с: +8 пульс до 209 и +3 шум)
  if (state.sugarCrash) {
    state.sugarCrashTick += dt;
    if (state.sugarCrashTick >= 4.0) {
      state.sugarCrashTick = 0;
      state.pulse = Math.min(209, state.pulse + 8);
      state.peakPulse = Math.max(state.peakPulse || state.basePulse, state.pulse);
      addNoise(3);
      if (state.phase !== 'playing') return;
      sound.playClick();
    }
  }

  // Затухание Шума в тишине (3 уровня носков)
  let noiseDecayRate = state.mode.noiseDecay * (act.noiseDecayMult || 1.0);
  const socksLvl = (state.upgrades && state.upgrades.socks) || 0;
  const socksDecayMult = socksLvl >= 3 ? 1.40 : (socksLvl === 2 ? 1.28 : (socksLvl === 1 ? 1.15 : 1.0));
  noiseDecayRate *= socksDecayMult;
  state.noise = Math.max(0, state.noise - noiseDecayRate * dt);

  // Температура и газация активной бутылки
  if (b.shakeFoamTimer > 0) {
    b.shakeFoamTimer = Math.max(0, b.shakeFoamTimer - dt);
  }

  const thermosMult = (state.upgrades && state.upgrades.thermos >= 1) ? 0.4 : 1.0;

  if (state.freezerActive && b.frozenTaps === 0) {
    addNoise(1.8 * dt);
    if (state.phase !== 'playing') return;
    const coolRate = b.temp <= 4 ? 2.8 : 5.8;
    b.temp -= coolRate * dt;
    if (b.temp <= 0) {
      b.temp = 0;
      b.frozenTaps = 3;
      state.freezeCount = (state.freezeCount || 0) + 1;
      logRunEvent('bottle_frozen', { drink: state.activeDrink, freezeCount: state.freezeCount });
      state.freezerActive = false;
      sound.stopFreezerHum();
      sound.playIceShatter();
      showToast('🧊 ПЕРЕДЕРЖАЛ, ВАСЬ! БУТЫЛКА ПРЕВРАТИЛАСЬ В ЛЁД!', 'info');

      if (state.freezeCount >= 4) {
        endGame('ice_sculptor');
        return;
      }
    }
  } else if (b.frozenTaps === 0) {
    b.temp = Math.min(24, b.temp + d.warmRate * state.mode.heatMult * thermosMult * dt);
  }

  // Остальные бутылки греются медленно
  Object.keys(state.bottles).forEach((k) => {
    if (k !== state.activeDrink && state.bottles[k].frozenTaps === 0) {
      state.bottles[k].temp = Math.min(24, state.bottles[k].temp + 0.22 * state.mode.heatMult * thermosMult * dt);
    }
  });

  // Выдыхание газировки
  if (d.canAscend) {
    const warmFactor = b.temp > 14 ? 1.65 : 1.0;
    b.carb = Math.max(0, b.carb - 0.85 * act.carbDrainMult * warmFactor * thermosMult * dt);
  }
  Object.keys(state.bottles).forEach((k) => {
    if (k !== state.activeDrink && DRINKS[k].canAscend) {
      state.bottles[k].carb = Math.max(0, state.bottles[k].carb - 0.18 * act.carbDrainMult * thermosMult * dt);
    }
  });
  state.bottles.flat.carb = Math.min(15, state.bottles.flat.carb);

  // Механика «В подушку» (Отрыжка)
  if (state.isVentingBurp) {
    state.burp = Math.max(0, state.burp - 38 * dt);
    addNoise(4.0 * dt);
    if (state.phase !== 'playing') return;
  } else if (!state.isDrinking) {
    state.burp = Math.max(0, state.burp - 1.1 * dt);
  }

  // 100% Взрыв отрыжки (MEGA BURP)
  if (state.burp >= 100) {
    sound.playMegaBurp();
    state.burp = 18;
    logRunEvent('burp_explode', { noiseAdded: 45 });
    addNoise(45, 'burp_apocalypse');
    if (state.phase !== 'playing') return;
    dom.app.classList.add('state-burp-shake');
    setTimeout(() => dom.app.classList.remove('state-burp-shake'), 420);
    showToast('💥 БЭЭЭЭЭЭ!! ВАСЬ НЕ УСПЕЛ В ПОДУШКУ! (+45 ШУМА)', 'danger');
  }

  // Механика клапана (стресс при переполнении)
  if (state.bladder >= 98) {
    state.thirst += 3.5 * dt;
    bladderUrgentTimer += dt;
    if (bladderUrgentTimer >= 4.0) {
      bladderUrgentTimer = 0;
      showToast('🚽 ВАСЬ, КЛАПАН ЩАС СОРВЁТ! БЕГИ В ТУАЛЕТ!', 'danger');
    }
  } else {
    bladderUrgentTimer = 0;
  }

  // Рост Сушняка
  const sugarMult = 1.0 + (state.sugarDebt / 100) * 1.65;
  let thirstClimb = (act.thirstBase + (state.nightProgress / state.mode.durationSec) * 1.5) * state.mode.thirstMult * sugarMult;
  if (state.pvp && state.pvp.active && state.pvp.overtime) {
    thirstClimb *= (1 + state.pvp.overtimeLevel * 0.18);
  }
  if (state.ascensionTimer > 0 || state.mintTimer > 0) {
    thirstClimb = 0;
  }
  state.thirst += thirstClimb * dt;

  // Процесс питья
  if (state.isDrinking && state.stunTimer <= 0 && !state.freezerActive) {
    addNoise(d.noiseRate * dt);
    if (state.phase !== 'playing') return;

    let tempEff = 1.0;
    if (b.temp > 18.5) tempEff = 0.36;
    else if (b.temp > 11.5) tempEff = 0.74;

    let carbEff = 1.0;
    if (d.canAscend) {
      if (b.carb < 25) carbEff = 0.45;
      else if (b.carb < 50) carbEff = 0.78;
    }

    let sugarEff = 1.0;
    if (d.sugarAdd > 0) {
      if (state.sugarCrash) sugarEff = 0.55;
      else if (state.sugarDebt >= 70) sugarEff = 0.80;
    }

    let breathThirstMult = state.dragonBreathCharges > 0 && d.canAscend ? 1.5 : 1.0;
    state.thirst = Math.max(0, state.thirst - d.thirstDrop * tempEff * carbEff * sugarEff * breathThirstMult * dt);

    // Накопление отрыжки и клапана
    if (d.canAscend) {
      state.burp = Math.min(100, state.burp + d.burpRate * dt);
    }
    const camelMult = (state.upgrades && state.upgrades.camel >= 1) ? 0.25 : 1.0;
    state.bladder = Math.min(100, state.bladder + d.bladderRate * camelMult * dt);

    // Рост газов в нос
    let fizzSpeed = d.fizzRate * (b.temp <= 11 ? 1.0 : 0.78);
    if (d.canAscend && b.carb < 25) fizzSpeed *= 0.4;
    if (b.shakeFoamTimer > 0) fizzSpeed *= 1.45;
    if (state.dragonBreathCharges > 0 && d.canAscend) fizzSpeed *= 2.1;
    if (state.activeDrink === 'energy') fizzSpeed *= (0.85 + pvpRandom() * 0.45);
    if (state.bladder >= 80) fizzSpeed *= (0.72 + pvpRandom() * 0.62);
    if (state.sugarCrash && d.sugarAdd > 0) fizzSpeed *= (0.76 + pvpRandom() * 0.52);

    state.fizz += fizzSpeed * dt;

    // Рост Сахарного долга (Инсулиновый щит)
    const insulinLvl = (state.upgrades && state.upgrades.insulin) || 0;
    const insulinMult = insulinLvl === 2 ? 0.40 : (insulinLvl === 1 ? 0.65 : 1.0);
    state.sugarDebt = Math.min(100, state.sugarDebt + d.sugarAdd * insulinMult * dt);

    if (state.sugarDebt >= 100 && !state.sugarCrash) {
      state.sugarCrash = true;
      state.sugarCrashTick = 0;
      refreshGoldenZoneWidths();
      sound.playCoughStun();
      logRunEvent('sugar_crash_start', { sugar: 100 });
      showToast('🍬 САХАРНЫЙ КРАШ! СБЕЙ ХРУМКОЙ ДО ≤75%!', 'danger');
    }

    // Убывание уровня жидкости
    b.liquidLevel -= 0.17 * dt;
    if (b.liquidLevel < 0.2) b.liquidLevel = 0.9;

    state.gulpTick += dt;
    if (state.gulpTick >= 0.48) {
      state.gulpTick = 0;
      sound.playGulp();
    }

    if (state.activeDrink === 'flat') {
      state.flatTimer = 1.5;
    }

    sound.updateFizz(state.fizz, state.activeDrink === 'flat');

    // Оглушение при 100% газов в нос
    if (state.fizz >= 100) {
      stopDrinking(false);
      resetGoldStreak();
      state.stunTimer = 2.5;
      state.fizz = 100;
      logRunEvent('fizz_stun', { drink: state.activeDrink, noiseAdded: 18 });
      addNoise(18);
      if (state.phase !== 'playing') return;
      sound.playCoughStun();
    }
  } else if (state.stunTimer <= 0) {
    state.fizz = Math.max(0, state.fizz - 50 * dt);
  }

  if (state.sugarCrash && state.sugarDebt <= 75) {
    state.sugarCrash = false;
    state.sugarCrashTick = 0;
    logRunEvent('sugar_crash_end', { sugar: Math.round(state.sugarDebt) });
    refreshGoldenZoneWidths();
    showToast('🥨 ФУХ! САХАРНЫЙ КРАШ ОТПУСТИЛ!', 'vhs');
  }

  // Поражение от сушняка
  if (state.thirst >= 100) {
    state.thirst = 100;
    if (state.lastDrunkId === 'flat' || state.activeDrink === 'flat') {
      endGame('betrayal');
    } else if (state.sugarDebt >= 85) {
      endGame('ouroboros');
    } else {
      endGame('kuraga');
    }
  }
}

function loop(ts) {
  if (!lastTs) lastTs = ts;
  const dtReal = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;

  updateTutorial(dtReal);
  const dtGame = dtReal * state.timeScale;

  updateGame(dtGame);
  drawCanvas(dtReal);
  if (state.phase === 'playing') {
    updateHUD(ts / 1000, dtReal);
  }
  requestAnimationFrame(loop);
}

function bindEvents() {
  window.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('selectstart', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    e.preventDefault();
  });
  window.addEventListener('resize', () => resizeCanvas());

  // 1. Блокировка жестов pinch-zoom в iOS Safari
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((evtName) => {
    document.addEventListener(evtName, (e) => e.preventDefault(), { passive: false });
  });

  // 2. Блокировка мультитач-зума (2+ пальца)
  document.addEventListener('touchstart', (e) => {
    if (e.touches.length > 1) e.preventDefault();
  }, { passive: false });

  document.addEventListener('touchmove', (e) => {
    if (e.touches.length > 1) e.preventDefault();
  }, { passive: false });

  // 3. Блокировка double-tap zoom fallback
  document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });

  let lastTouchEnd = 0;
  document.addEventListener('touchend', (e) => {
    const now = Date.now();
    const isClickControl = e.target && e.target.closest(
      'input, textarea, button, a, .drink-card, .mode-opt, .ev-choice-btn, .btn-primary, .btn-secondary, .btn-share, .btn-pvp, .icon-btn, .tap-water-btn, .shop-buy-btn, .tut-coach-skip, #tutCoachSkip, #tutCoachNext, #tutCoachDisableAll, #evTutStartBtn, #versionBtn, #closeChangelogBtn, #changelogOkBtn, #shopBtn, #toiletBtn, #phonePush, #startLeaderboardBtn, #endLeaderboardBtn, .lb-tab-btn, #lbTabRanked, #lbMyStatsBtn, .lb-my-stats-btn, .lb-row, #accountBar, #closeProfileBtn, #profileOkBtn, #guestSubmitBtn, #closeLbBtn, #lbOkBtn, #quietBtn, .ev-quiet-abort, #startPvpBtn, #pvpRankedBtn, #pvpCreateBtn, #pvpJoinBtn, #pvpQuickBtn, #pvpReadyBtn, #pvpCopyLinkBtn, #pvpCopyWatchLinkBtn, #pvpLeaveBtn, #pvpRematchBtn, #closePvpBtn, #pvpCancelQuickBtn, #pvpVoteOptA, #pvpVoteOptB, #closePvpVoteBtn, #pvpSurrenderBtn, .pvp-series-btn, .pvp-perk-btn, #tvExitBtn, .profile-hist-opp'
    );
    if (!isClickControl && now - lastTouchEnd <= 350) {
      e.preventDefault();
    }
    lastTouchEnd = now;
  }, { passive: false });

  // Зажатие бутылки
  dom.bottleZone.addEventListener('pointerdown', (e) => {
    if (e.target && e.target.closest('#shakeBtn')) return;
    e.preventDefault();
    try { dom.bottleZone.setPointerCapture(e.pointerId); } catch (err) {}
    startDrinking(e.pointerId);
  });
  const onRel = (e) => {
    if (state.activePointerId !== null && e.pointerId !== state.activePointerId) return;
    stopDrinking(true);
  };
  dom.bottleZone.addEventListener('pointerup', onRel);
  dom.bottleZone.addEventListener('pointercancel', (e) => {
    if (state.activePointerId !== null && e.pointerId !== state.activePointerId) return;
    stopDrinking(false);
  });
  dom.bottleZone.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'mouse' || !state.isDrinking || state.activePointerId !== e.pointerId) return;
    const hasCapture = typeof dom.bottleZone.hasPointerCapture === 'function' && dom.bottleZone.hasPointerCapture(e.pointerId);
    if (!hasCapture) stopDrinking(true);
  });

  // Консолидированный blur/visibilitychange хэндлер
  const handleAppBlur = () => {
    stopDrinking(false);
    stopVentingBurp();
    if (state.freezerActive) {
      state.freezerActive = false;
      logRunEvent('freezer_off', {
        drink: state.activeDrink,
        temp: Math.round(state.bottles[state.activeDrink].temp)
      });
      sound.stopFreezerHum();
    }
    setEventHold(false);
  };
  window.addEventListener('blur', handleAppBlur);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) handleAppBlur();
  });

  // Хрумка и Морозилка
  dom.hrumkaBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    eatHrumka();
  });
  dom.freezerBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    toggleFreezer();
  });

  // Кнопки «В подушку», «Туалет», «Встряхнуть»
  if (dom.burpBtn) {
    dom.burpBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { dom.burpBtn.setPointerCapture(e.pointerId); } catch (err) {}
      startVentingBurp();
    });
    const onRelBurp = () => stopVentingBurp();
    dom.burpBtn.addEventListener('pointerup', onRelBurp);
    dom.burpBtn.addEventListener('pointercancel', onRelBurp);
  }

  if (dom.toiletBtn) {
    dom.toiletBtn.addEventListener('click', (e) => {
      e.preventDefault();
      triggerToiletEvent();
    });
  }

  if (dom.quietBtn) {
    dom.quietBtn.addEventListener('click', (e) => {
      e.preventDefault();
      triggerQuietEvent();
    });
  }

  if (dom.shakeBtn) {
    dom.shakeBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      shakeActiveBottle();
    });
  }

  // 4 напитка
  dom.drinkCards.forEach((btn) => {
    btn.addEventListener('click', () => selectDrink(btn.dataset.drink));
  });

  // Вода из-под крана (запрещена в ранговом PvP)
  dom.tapWaterBtn.addEventListener('click', () => {
    sound.unlock();
    if (state.phase === 'playing' && !(state.pvp && state.pvp.spectating) && !(state.pvp && state.pvp.active && state.pvp.isRanked)) {
      endGame('tap_water');
    }
  });

  // Звук
  dom.muteBtn.addEventListener('click', () => {
    blurActiveButton();
    sound.unlock();
    const m = sound.toggleMute();
    dom.muteBtn.textContent = m ? '🔇' : '🔊';
  });

  // Выбор режима
  const selectModeUI = (modeKey) => {
    sound.unlock();
    sound.playClick();
    state.selectedMode = modeKey;
    if (dom.modeTutorialBtn) dom.modeTutorialBtn.classList.toggle('selected', modeKey === 'tutorial');
    dom.modeClassicBtn.classList.toggle('selected', modeKey === 'classic');
    dom.modeHardcoreBtn.classList.toggle('selected', modeKey === 'hardcore');
    dom.startBtn.classList.toggle('hc-start', modeKey === 'hardcore');
    if (modeKey === 'hardcore') {
      dom.startBtn.textContent = '🔥 ЗАПУСТИТЬ ПОХМЕЛЬЕ 1 ЯНВАРЯ';
    } else if (modeKey === 'tutorial') {
      dom.startBtn.textContent = '🎓 НАЧАТЬ ОБУЧЕНИЕ';
    } else {
      dom.startBtn.textContent = 'ОТКРЫТЬ ХОЛОДИЛЬНИК (СТАРТ)';
    }
  };
  if (dom.modeTutorialBtn) dom.modeTutorialBtn.addEventListener('click', () => selectModeUI('tutorial'));
  dom.modeClassicBtn.addEventListener('click', () => selectModeUI('classic'));
  dom.modeHardcoreBtn.addEventListener('click', () => selectModeUI('hardcore'));

  // Меню, рестарт, копирование, альбом, правила
  dom.startBtn.addEventListener('click', () => {
    sound.unlock();
    sound.playPssh(false);
    startGame();
  });
  dom.restartBtn.addEventListener('click', () => {
    sound.unlock();
    sound.playPssh(false);
    startGame();
  });
  dom.toMenuBtn.addEventListener('click', () => {
    sound.unlock();
    sound.playClick();
    if (state.pvp && state.pvp.active) {
      leavePvpRoom();
    }
    state.phase = 'start';
    setEndScreenMode(false);
    dom.endScreen.classList.remove('visible');
    dom.startScreen.classList.add('visible');
    refreshRecordsUI();
  });
  dom.shareBtn.addEventListener('click', copyScorecard);

  if (dom.startRulesBtn) dom.startRulesBtn.addEventListener('click', openRulesModal);
  if (dom.closeRulesBtn) dom.closeRulesBtn.addEventListener('click', closeRulesModal);
  if (dom.rulesOkBtn) dom.rulesOkBtn.addEventListener('click', closeRulesModal);

  if (dom.versionBtn) dom.versionBtn.addEventListener('click', openChangelogModal);
  if (dom.closeChangelogBtn) dom.closeChangelogBtn.addEventListener('click', closeChangelogModal);
  if (dom.changelogOkBtn) dom.changelogOkBtn.addEventListener('click', closeChangelogModal);

  if (dom.startLeaderboardBtn) {
    dom.startLeaderboardBtn.addEventListener('click', () => {
      openLeaderboardModal(state.selectedMode === 'hardcore' ? 'hardcore' : 'classic');
    });
  }
  if (dom.endLeaderboardBtn) {
    dom.endLeaderboardBtn.addEventListener('click', () => {
      const modeToOpen = state.mode && state.mode.id === 'hardcore' ? 'hardcore' : 'classic';
      openLeaderboardModal(modeToOpen);
    });
  }

  dom.startAlbumBtn.addEventListener('click', openAlbumModal);
  dom.endAlbumBtn.addEventListener('click', openAlbumModal);
  dom.closeAlbumBtn.addEventListener('click', closeAlbumModal);
  dom.albumOkBtn.addEventListener('click', closeAlbumModal);
}

function setupKeyboardControls() {
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') {
      if (e.code === 'Escape') document.activeElement.blur();
      return;
    }

    const isSpace = e.code === 'Space' || e.key === ' ';

    if (e.repeat) {
      if (isSpace && state.phase === 'playing') {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }

    if (e.code === 'Escape') {
      if (state.pvp && state.pvp.isTvSpectator) {
        leavePvpRoom(true);
        return;
      }
      if (state.shopOpen) {
        closeShopModal();
        return;
      }
      if (dom.pvpVoteModal && dom.pvpVoteModal.classList.contains('open')) {
        leavePvpRoom();
        return;
      }
      if (dom.pvpModal && dom.pvpModal.classList.contains('open')) {
        closePvpModal();
        if (state.phase !== 'playing') {
          leavePvpRoom();
        }
        return;
      }
      if (dom.playerProfileModal && dom.playerProfileModal.classList.contains('open')) {
        closePlayerProfileModal();
        return;
      }
      closeChangelogModal();
      closeAlbumModal();
      closeRulesModal();
      closeLeaderboardModal();
      return;
    }

    if (state.phase !== 'playing') return;
    if (state.pvp && state.pvp.spectating) return;

    // В модальных ивентах ловим Space и цифры 1–3 для интерактивных действий (и старта гайда)
    if (state.ev.active) {
      if (isSpace) {
        e.preventDefault();
        e.stopPropagation();
        if (state.ev.tutPaused) {
          dismissEventTutorial();
          return;
        }
        if (state.ev.type === 'cap') {
          handleCapTap();
        } else if (state.ev.type === 'bag') {
          handleBagTap();
        } else if (state.ev.type === 'fridge_beep') {
          handleFridgeSlam();
        } else if (state.ev.type === 'dad') {
          setEventHold(true);
        } else if (state.ev.type === 'quiet') {
          setEventHold(true);
        } else if (state.ev.type === 'toilet' && state.ev.toiletPhase === 1) {
          setEventHold(true);
        }
      } else if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
        e.preventDefault();
        const idx = parseInt(e.code.replace('Digit', ''), 10);
        handleEventDigitKey(idx);
      }
      return;
    }

    if (isSpace) {
      e.preventDefault();
      e.stopPropagation();
      startDrinking('keyboard');
    } else if (e.code === 'KeyH' || e.code === 'KeyE') {
      e.preventDefault();
      eatHrumka();
    } else if (e.code === 'KeyF') {
      e.preventDefault();
      const b = state.bottles[state.activeDrink];
      if (b && b.frozenTaps > 0) {
        startDrinking('keyboard');
      } else {
        toggleFreezer();
      }
    } else if (e.code === 'KeyB') {
      e.preventDefault();
      startVentingBurp();
    } else if (e.code === 'KeyT') {
      e.preventDefault();
      triggerToiletEvent();
    } else if (e.code === 'KeyQ') {
      e.preventDefault();
      triggerQuietEvent();
    } else if (e.code === 'KeyX') {
      e.preventDefault();
      shakeActiveBottle();
    } else if (e.code === 'KeyS') {
      e.preventDefault();
      if (state.shopOpen) closeShopModal();
      else openShopModal();
    } else if (['Digit1', 'Digit2', 'Digit3', 'Digit4'].includes(e.code)) {
      e.preventDefault();
      const idx = parseInt(e.code.replace('Digit', ''), 10) - 1;
      if (DRINK_KEYS[idx]) {
        selectDrink(DRINK_KEYS[idx]);
      }
    }
  }, { capture: true });

  window.addEventListener('keyup', (e) => {
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') {
      if (e.code === 'Escape') document.activeElement.blur();
      return;
    }

    const isSpace = e.code === 'Space' || e.key === ' ';

    if (isSpace) {
      if (state.phase !== 'playing' && !state.isDrinking) return;
      e.preventDefault();
      e.stopPropagation();
      if (state.pvp && state.pvp.spectating) return;
      if (state.ev.active) {
        if (state.ev.tutPaused) return;
        if (state.ev.type === 'dad' || state.ev.type === 'quiet' || (state.ev.type === 'toilet' && state.ev.toiletPhase === 1)) {
          setEventHold(false);
        }
        return;
      }
      if (state.isDrinking && state.activePointerId === 'keyboard') {
        stopDrinking(true);
      }
    } else if (e.code === 'KeyB') {
      e.preventDefault();
      stopVentingBurp();
    }
  }, { capture: true });
}

function init() {
  initDom();
  initCanvas(dom.fxCanvas);
  initSvgBubbles(dom.svgBubbles);

  initNotifications({
    dom,
    showToast,
    addScore,
    rng: pvpRandom
  });

  initEvents({
    dom,
    showToast,
    addNoise,
    stopDrinking,
    stopVentingBurp,
    closeShopModal,
    endGame,
    pushPhoneNotif,
    addScore,
    refreshGoldenZoneWidths,
    rng: pvpRandom,
    onPvpAttack: pvpSendAttack,
    onPvpParry: pvpTryParry
  });

  initTutorial({
    dom,
    showToast
  });

  initShop({
    dom,
    showToast,
    addNoise,
    stopDrinking,
    stopVentingBurp,
    applyBottleVisuals,
    notifyTutorialAction,
    rollAllGoldenZones,
    onPvpAttack: pvpSendAttack
  });

  initPvp({
    dom,
    showToast,
    showActBanner,
    addNoise,
    openNightEvent,
    refreshGoldenZoneWidths,
    stopDrinking,
    stopVentingBurp,
    getPlayerIdentity,
    getPlayerAuth: () => {
      const guest = getGuestProfile();
      return {
        signedIn: accountState.signedIn,
        token: accountState.token,
        nickname: accountState.nickname,
        guestId: guest.guestId,
        guestNickname: guest.nickname
      };
    },
    saveGuestNickname,
    startPvpGame,
    onPvpMatchEnded: endPvpMatch,
    onPvpRenderCompare: () => renderPvpCompareBox(),
    onPvpOpponentLeft: (reason) => {
      endPvpMatch('win', reason || 'opponent_left', null, state.pvp.opponent.finalScore ?? state.pvp.opponent.score);
    }
  });

  initLeaderboard({
    dom,
    showToast
  });
  detectKaplaoAccount().finally(() => {
    checkUrlRoomInvite();
  });

  bindEvents();
  setupKeyboardControls();
  refreshRecordsUI();
  refreshVersionBadgeUI();

  // Синхронизация иконки звука при загрузке
  dom.muteBtn.textContent = sound.muted ? '🔇' : '🔊';

  requestAnimationFrame(loop);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

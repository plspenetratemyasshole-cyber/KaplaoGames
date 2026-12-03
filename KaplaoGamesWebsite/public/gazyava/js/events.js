/* ==========================================================================
   НОЧНЫЕ МИНИ-ИВЕНТЫ: ТАЙМИНГ СКИЛЛ-ЧЕЛЛЕНДЖИ (ПАТЧ 4.0)
   ========================================================================== */
import { state } from './state.js';
import { sound } from './audio.js';
import { logRunEvent } from './runlog.js';

let dom = null;
let showToast = () => {};
let addNoise = () => {};
let stopDrinking = () => {};
let stopVentingBurp = () => {};
let closeShopModal = () => {};
let endGame = () => {};
let pushPhoneNotif = () => {};
let addScore = (pts) => pts;
let refreshGoldenZoneWidths = () => {};
let rng = Math.random;
let onPvpAttack = () => {};
let onPvpParry = () => {};
let evTutHighlightTimer = null;
let evFeedbackTimer = null;
let evCardShakeTimer = null;

export const EVENT_TUTORIAL_GUIDES = {
  cap: {
    title: '🍾 КАК ОТКРУТИТЬ КРЫШКУ',
    bullets: [
      '🎯 Белая стрелка бегает по шкале — жми «КРУТИТЬ» (или SPACE) ТОЛЬКО когда она внутри зелёной полосатой зоны.',
      '✅ В Обучении нужно 2 точных поворота (в Классике 3, в Хардкоре 4).',
      '💥 Промах = резкий ПШШШ (+16 шума). Идеально без промахов = +300 очков и +2 🪙!'
    ],
    tip: '🎓 Жми КРУТИТЬ (SPACE) строго внутри зелёной полосы!'
  },
  dad: {
    title: '🔦 КАК ПЕРЕЖИТЬ ЗАХОД БАТИ',
    bullets: [
      '🟡 ЖЁЛТЫЙ («Приготовься»): Батя идёт на кухню — готовь палец, можно зажать заранее.',
      '🔴 КРАСНЫЙ («🔦 БАТЯ СМОТРИТ»): ЗАЖМИ И ДЕРЖИ кнопку или SPACE, чтобы притвориться спящим!',
      '🩵 ГОЛУБОЙ («😮💨 ОТВЕРНУЛСЯ»): ОТПУСТИ кнопку хоть на миг, чтобы выдохнуть и не закашляться! И НИКОГДА не жми кнопку с кириком!'
    ],
    tip: '🎓 Жёлтый = готовься • Красный = ЗАЖМИ • Голубой = ОТПУСТИ выдохнуть!'
  },
  bag: {
    title: '🥨 КАК УСМИРИТЬ ШУРШАЩИЙ ПАКЕТ',
    bullets: [
      '⚡ Бегунок здесь двигается быстрее обычного — лови момент, когда он в зелёной зоне!',
      '🎯 Жми «ПРИЖАТЬ» (или SPACE), чтобы тихо смять пакет нужное число раз.',
      '💥 Мимо зоны = +14 шума, истечёт время = +28 шума на всю кухню!'
    ],
    tip: '🎓 Лови быструю стрелку (SPACE) в зелёной зоне!'
  },
  fridge_beep: {
    title: '❄️ КАК ЗАКРЫТЬ ПИЩАЩИЙ ХОЛОДИЛЬНИК',
    bullets: [
      '🚨 Дверца холодильника осталась приоткрытой и пищит на всю квартиру!',
      '🎯 Нажми «ПРИХЛОПНУТЬ ДВЕРЦУ» (или SPACE) ровно в зелёной зоне.',
      '💥 Промах добавит +24 шума, а истечение таймера — сразу +30 шума!'
    ],
    tip: '🎓 Один точный щелчок (SPACE) в зелёной зоне закроет дверцу!'
  },
  toilet: {
    title: '🚽 СТЕЛС-ПОХОД В ТУАЛЕТ (2 ФАЗЫ)',
    bullets: [
      '🪵 Фаза 1: ЗАЖМИ «КРАСТЬСЯ» (или SPACE), чтобы сбрасывать клапан, и ОТПУСКАЙ, когда стрелка проходит КРАСНЫЕ скрипучие доски (+12 шума!).',
      '🌊 Фаза 2 (Дилемма смыва): «Смыть» даст +350 очков и +2 🪙, но добавит ~32 шума. «Не смывать» = 0 шума, но -450 очков и позор!'
    ],
    tip: '🎓 Зажимай только на чистых досках — отпускай на КРАСНЫХ!',
    tipPhase2: '🎓 Дилемма: «Смыть» = +350 очков и +2 🪙 (шумно!) • «Не смывать» = 0 шума (-450 очков).'
  },
  quiet: {
    title: '🤫 БАЛАНСИР ТИШИНЫ (РЫБАЛКА)',
    bullets: [
      '⚖️ У бегунка есть инерция! ЗАЖМИ кнопку (или SPACE) — тянет ВПРАВО; ОТПУСТИ — катится ВЛЕВО.',
      '🟢 Удерживай бегунок внутри плавающей зелёной зоны до 100% прогресса.',
      '🎁 Победа сбросит -32% шума и принесёт +150 очков + 1 🪙!'
    ],
    tip: '🎓 Делай короткие нажатия (тапы), чтобы мягко удерживать бегунок в зелёной зоне!'
  },
  raid: {
    title: '🔦 НОЧНОЙ РЕЙД К ХОЛОДИЛЬНИКУ',
    bullets: [
      '🎁 Бесплатный бонус посреди ночи — никаких ловушек и штрафов!',
      '⚡ Выбери за 10с одну из 3 наград: Крио-сброс (2°C и 100% газа), Мега-кирики (0% сахара + комбо-окно) или Копилку (+4 🪙).'
    ],
    tip: '🎓 Выбирай бонус, который спасёт тебя прямо сейчас!'
  }
};

function isHardcoreMode() {
  return Boolean(state.mode && (state.mode.id === 'hardcore' || state.mode.isHardcore));
}

function getScoreMultiplier() {
  let mult = 1.0;
  if (state.energyTurboTimer > 0) mult *= 1.5;
  if (isHardcoreMode()) mult *= 1.2;
  return Number(mult.toFixed(2));
}

const evDurSec = () => Number((state.ev.elapsedSec || 0).toFixed(2));

function recordEventCompletion(isPerfect = false) {
  state.totalEvents = (state.totalEvents || 0) + 1;
  if (isPerfect) {
    state.perfectEvents = (state.perfectEvents || 0) + 1;
  }
}

export function initEvents(deps) {
  dom = deps.dom;
  showToast = deps.showToast || (() => {});
  addNoise = deps.addNoise || (() => {});
  stopDrinking = deps.stopDrinking || (() => {});
  stopVentingBurp = deps.stopVentingBurp || (() => {});
  closeShopModal = deps.closeShopModal || (() => {});
  endGame = deps.endGame || (() => {});
  pushPhoneNotif = deps.pushPhoneNotif || (() => {});
  addScore = deps.addScore || ((pts) => { state.score += pts; return pts; });
  refreshGoldenZoneWidths = deps.refreshGoldenZoneWidths || (() => {});
  rng = deps.rng || Math.random;
  onPvpAttack = deps.onPvpAttack || (() => {});
  onPvpParry = deps.onPvpParry || (() => {});

  if (dom && dom.evTutStartBtn) {
    dom.evTutStartBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dismissEventTutorial();
    });
  }
}

function getDiff() {
  if (isHardcoreMode()) return { spd: 1.32, zoneDelta: -4, hitsDelta: 1 };
  if (state.mode.id === 'tutorial') return { spd: 0.74, zoneDelta: 6, hitsDelta: -1 };
  return { spd: 1.0, zoneDelta: 0, hitsDelta: 0 };
}

function getQuietConfig() {
  if (state.mode.id === 'tutorial') {
    return { timeLeft: 11.5, zoneW: 26, fillRate: 74, decayRate: 4, zoneSpeed: 22, zoneSmooth: 2.8, noiseDrop: 32, cd: 18 };
  }
  if (isHardcoreMode()) {
    return { timeLeft: 9.0, zoneW: 17, fillRate: 58, decayRate: 8, zoneSpeed: 33, zoneSmooth: 3.4, noiseDrop: 24, cd: 28 };
  }
  return { timeLeft: 9.5, zoneW: 20, fillRate: 64, decayRate: 6, zoneSpeed: 27, zoneSmooth: 3.1, noiseDrop: 30, cd: 22 };
}

function getDadTimings() {
  if (isHardcoreMode()) {
    return {
      needed: 3,
      prepareDur: 0.85,
      peekDur: 1.25,
      passDur: 1.15,
      peekGrace: 0.28,
      passGrace: 0.62
    };
  }
  if (state.mode.id === 'tutorial') {
    return {
      needed: 1,
      prepareDur: 1.25,
      peekDur: 1.45,
      passDur: 1.4,
      peekGrace: 0.45,
      passGrace: 0.85
    };
  }
  return {
    needed: 2,
    prepareDur: 1.0,
    peekDur: 1.45,
    passDur: 1.35,
    peekGrace: 0.35,
    passGrace: 0.72
  };
}

function positionSweetZone(startPct, widthPct) {
  if (!dom || !dom.evSweetZone) return;
  dom.evSweetZone.style.left = `${startPct}%`;
  dom.evSweetZone.style.width = `${widthPct}%`;
  dom.evSweetZone.classList.add('show');
}

function removeDangerZones() {
  if (!dom || !dom.evBarWrap) return;
  const oldZones = dom.evBarWrap.querySelectorAll('.ev-danger-zone');
  oldZones.forEach((el) => el.remove());
}

function hideEventFeedback() {
  if (evFeedbackTimer) {
    clearTimeout(evFeedbackTimer);
    evFeedbackTimer = null;
  }
  if (evCardShakeTimer) {
    clearTimeout(evCardShakeTimer);
    evCardShakeTimer = null;
  }
  if (dom && dom.evFeedback) {
    dom.evFeedback.style.display = 'none';
    dom.evFeedback.textContent = '';
    dom.evFeedback.className = 'ev-feedback';
  }
  if (dom && dom.eventCard) {
    dom.eventCard.classList.remove('ev-card-miss');
  }
}

function showEventFeedback(text, isHit) {
  if (!dom || !dom.evFeedback) return;
  if (evFeedbackTimer) clearTimeout(evFeedbackTimer);
  dom.evFeedback.textContent = text;
  dom.evFeedback.className = 'ev-feedback ' + (isHit ? 'is-hit' : 'is-miss');
  dom.evFeedback.style.display = 'inline-block';
  evFeedbackTimer = setTimeout(() => {
    if (dom && dom.evFeedback) dom.evFeedback.style.display = 'none';
    evFeedbackTimer = null;
  }, 950);

  if (!isHit && dom.eventCard) {
    if (evCardShakeTimer) clearTimeout(evCardShakeTimer);
    dom.eventCard.classList.remove('ev-card-miss');
    void dom.eventCard.offsetWidth;
    dom.eventCard.classList.add('ev-card-miss');
    evCardShakeTimer = setTimeout(() => {
      if (dom && dom.eventCard) dom.eventCard.classList.remove('ev-card-miss');
      evCardShakeTimer = null;
    }, 300);
  }
}

function flashEventBtn(btnEl) {
  if (!btnEl) return;
  btnEl.classList.remove('ev-key-press');
  void btnEl.offsetWidth;
  btnEl.classList.add('ev-key-press');
  if (btnEl._keyPressTimer) clearTimeout(btnEl._keyPressTimer);
  btnEl._keyPressTimer = setTimeout(() => {
    btnEl.classList.remove('ev-key-press');
    btnEl._keyPressTimer = null;
  }, 110);
}

export function triggerNextNightEvent() {
  stopDrinking(false);
  stopVentingBurp();
  if (state.freezerActive) {
    state.freezerActive = false;
    sound.stopFreezerHum();
  }

  // В Обучении доступны все 4 ночных ивента с 1-го Акта, иначе — Холодильник с Акта 3
  const pool = (state.mode.id === 'tutorial' || state.currentAct >= 3)
    ? ['cap', 'dad', 'bag', 'fridge_beep']
    : ['cap', 'dad', 'bag'];

  const pick = pool[state.eventIdx % pool.length];
  state.eventIdx++;
  openNightEvent(pick);
}

export function openNightEvent(type) {
  if (state.shopOpen) {
    closeShopModal();
  }
  if (document.activeElement && typeof document.activeElement.blur === 'function') {
    document.activeElement.blur();
  }
  const ev = state.ev;
  const diff = getDiff();

  ev.active = true;
  ev.type = type;
  ev.progress = 0;
  ev.elapsedSec = 0;
  ev.inputLockTimer = 0.22;
  logRunEvent('event_start', { evType: type });
  ev.pressure = 0;
  ev.misses = 0;
  ev.cursor = 10;
  ev.dir = 1;
  ev.angle = 0;
  ev.stepTick = 0;
  ev.fridgeBeepTick = 0;
  ev.holdingSleep = false;
  ev.holdingToilet = false;
  ev.holdingQuiet = false;
  ev.toiletPhase = 1;
  ev.dadPhase = 'prepare';
  ev.dadTimer = 0;
  ev.dadCycle = 0;
  ev.caughtInPhase = false;
  ev.breathedInPass = false;
  ev.creakCooldown = 0;
  ev.initialBladder = state.bladder;

  dom.eventCard.className = 'event-card' + (type === 'dad' || type === 'fridge_beep' ? ' danger-card' : '');
  dom.evBarWrap.style.display = 'block';
  dom.evTimer.style.display = 'block';
  dom.evBody.innerHTML = '';
  dom.evBarFill.style.background = '';
  hideEventFeedback();
  removeDangerZones();

  const cursorEl = document.getElementById('evCursor');
  if (cursorEl) {
    cursorEl.style.display = 'block';
    cursorEl.style.left = `${ev.cursor}%`;
  }

  if (type === 'cap') {
    ev.needed = isHardcoreMode() ? 4 : (state.mode.id === 'tutorial' ? 2 : 3);
    ev.timeLeft = isHardcoreMode() ? 8.5 : (state.mode.id === 'tutorial' ? 12.0 : 9.5);
    ev.zoneWidth = Math.max(12, 22 + diff.zoneDelta);
    ev.zoneStart = Math.round(18 + rng() * (68 - ev.zoneWidth));
    positionSweetZone(ev.zoneStart, ev.zoneWidth);

    dom.evTag.textContent = '⚠️ ТОЧНЫЙ ПОВОРОТ';
    dom.evTitle.textContent = 'ГРОМКАЯ КРЫШКА (ПШШШ)';
    dom.evDesc.innerHTML = `Крути ровно когда бегунок в зелёной зоне! <b>${ev.needed} точных поворота</b> без резкого ПШШШ.`;
    dom.evBarLabel.textContent = '🎯 ТАЙМИНГ ПОВОРОТА';
    dom.evBarFill.style.width = `${ev.cursor}%`;
    dom.evBarPct.textContent = `${Math.round(ev.cursor)}%`;
    dom.evTimer.textContent = `Осталось: ${ev.timeLeft.toFixed(1)} сек`;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'evActionBtn';
    btn.className = 'ev-round-btn ev-cap-btn';
    btn.innerHTML = `<span id="evCnt" style="font-size:1.3rem;">0 / ${ev.needed}</span><span style="font-size:0.62rem;">КРУТИТЬ (SPACE)</span>`;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      handleCapTap();
    });
    dom.evBody.appendChild(btn);

  } else if (type === 'dad') {
    const t = getDadTimings();
    ev.needed = t.needed;
    ev.dadCycle = 0;
    ev.dadPhase = 'prepare';
    ev.dadTimer = 0;
    ev.caughtInPhase = false;
    ev.breathedInPass = false;
    ev.timeLeft = t.prepareDur + ev.needed * t.peekDur + Math.max(0, ev.needed - 1) * t.passDur;

    if (dom.evSweetZone) dom.evSweetZone.classList.remove('show');
    if (cursorEl) cursorEl.style.display = 'none';

    dom.evTag.textContent = '👣 ШАГИ В КОРИДОРЕ';
    dom.evTitle.textContent = 'БАТЯ ИДЁТ НА КУХНЮ!';
    dom.evDesc.innerHTML = 'Когда Батя <b>СМОТРИТ 🔦</b> — зажми кнопку. Когда <b>ОТВЕРНУЛСЯ 😮💨</b> — отпусти хотя бы на миг, чтобы выдохнуть!';
    dom.evBarLabel.textContent = `ЗАХОД 1 / ${ev.needed}`;
    dom.evBarPct.textContent = 'ГОТОВЬ ПАЛЕЦ!';
    dom.evBarFill.style.width = '0%';
    dom.evBarFill.style.background = '#fbbf24';
    dom.evTimer.textContent = `Осталось пережить: ${ev.timeLeft.toFixed(1)} сек`;

    const cueEl = document.createElement('div');
    cueEl.id = 'evDadCue';
    cueEl.className = 'ev-dad-cue cue-prepare';
    cueEl.textContent = '👣 ШАГИ ПРИБЛИЖАЮТСЯ... ПРИГОТОВЬСЯ ЗАЖАТЬ!';

    const sleepBtn = document.createElement('button');
    sleepBtn.type = 'button';
    sleepBtn.id = 'evSleepBtn';
    sleepBtn.className = 'ev-sleep-btn';
    sleepBtn.textContent = '🛌 ЗАЖАТЬ: ПРИТВОРИТЬСЯ СПЯЩИМ (SPACE)';

    sleepBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { sleepBtn.setPointerCapture(e.pointerId); } catch (err) {}
      sound.unlock();
      setEventHold(true);
    });

    const releaseSleep = () => {
      setEventHold(false);
    };
    sleepBtn.addEventListener('pointerup', releaseSleep);
    sleepBtn.addEventListener('pointercancel', releaseSleep);

    dom.evBody.appendChild(cueEl);
    dom.evBody.appendChild(sleepBtn);
    if (!(state.pvp && state.pvp.active && state.pvp.isRanked)) {
      const baitBtn = document.createElement('button');
      baitBtn.type = 'button';
      baitBtn.className = 'btn-secondary';
      baitBtn.style.marginBottom = '8px';
      baitBtn.style.fontSize = '0.72rem';
      baitBtn.textContent = '🥨 Схрумать кирик назло (НЕ ЖМИ!)';
      baitBtn.addEventListener('click', () => {
        sound.unlock();
        sound.playCrunch();
        const evDur = evDurSec();
        closeEventModal();
        showToast('💥 БАТЯ ВКЛЮЧИЛ СВЕТ: «ВАСЬ, КАКОГО ЧЁРТА?!»', 'danger');
        recordEventCompletion(false);
        logRunEvent('event_end', { evType: 'dad', outcome: 'bait', misses: ev.misses + 1, basePts: 0, mult: 1, pts: 0, caps: 0, evDur });
        endGame('woke_building');
      });
      dom.evBody.appendChild(baitBtn);
    }
    sound.playFootstep();

  } else if (type === 'bag') {
    ev.needed = isHardcoreMode() ? 4 : (state.mode.id === 'tutorial' ? 2 : 3);
    ev.timeLeft = isHardcoreMode() ? 7.5 : (state.mode.id === 'tutorial' ? 11.0 : 8.5);
    ev.zoneWidth = Math.max(12, 20 + diff.zoneDelta);
    ev.zoneStart = Math.round(18 + rng() * (68 - ev.zoneWidth));
    positionSweetZone(ev.zoneStart, ev.zoneWidth);

    dom.evTag.textContent = '🥨 ШУРШАЩИЙ ПАКЕТ';
    dom.evTitle.textContent = 'ПАКЕТ ХРУМКИ ШУРШИТ!';
    dom.evDesc.innerHTML = `Жми «Прижать», когда стрелка в зелёной зоне! <b>${ev.needed} тихих прижатий</b>.`;
    dom.evBarLabel.textContent = '🎯 ТАЙМИНГ ТИШИНЫ';
    dom.evBarFill.style.width = `${ev.cursor}%`;
    dom.evBarPct.textContent = `${Math.round(ev.cursor)}%`;
    dom.evTimer.textContent = `Взрыв шума через: ${ev.timeLeft.toFixed(1)} сек`;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'evBagBtn';
    btn.className = 'ev-round-btn ev-bag-btn';
    btn.innerHTML = `<span id="evCnt" style="font-size:1.3rem;">0 / ${ev.needed}</span><span style="font-size:0.58rem;">ПРИЖАТЬ (SPACE)</span>`;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      handleBagTap();
    });
    dom.evBody.appendChild(btn);
    sound.playCrunch();

  } else if (type === 'fridge_beep') {
    ev.needed = isHardcoreMode() ? 2 : 1;
    ev.timeLeft = isHardcoreMode() ? 6.5 : (state.mode.id === 'tutorial' ? 8.0 : 6.0);
    ev.zoneWidth = Math.max(12, 20 + diff.zoneDelta);
    ev.zoneStart = 40;
    positionSweetZone(ev.zoneStart, ev.zoneWidth);

    dom.evTag.textContent = '❄️ ТРЕВОГА ХОЛОДИЛЬНИКА';
    dom.evTitle.textContent = 'ХОЛОДИЛЬНИК ПИЩИТ! (ПИП-ПИП)';
    dom.evDesc.innerHTML = `Прихлопни дверцу ровно в зелёной зоне! Нужно успехов: <b>${ev.needed}</b>.`;
    dom.evBarLabel.textContent = '🎯 ТАЙМИНГ ПРИХЛОПЫВАНИЯ';
    dom.evBarFill.style.width = `${ev.cursor}%`;
    dom.evBarPct.textContent = `${Math.round(ev.cursor)}%`;
    dom.evTimer.textContent = `Пищит! Осталось: ${ev.timeLeft.toFixed(1)} сек`;

    const slamBtn = document.createElement('button');
    slamBtn.type = 'button';
    slamBtn.id = 'evFridgeBtn';
    slamBtn.className = 'btn-primary';
    slamBtn.style.marginTop = '10px';
    slamBtn.style.fontSize = '0.92rem';
    slamBtn.textContent = '🚪 ПРИХЛОПНУТЬ ДВЕРЦУ (SPACE)';
    slamBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      handleFridgeSlam();
    });
    dom.evBody.appendChild(slamBtn);

    sound.playFridgeBeep();

  } else if (type === 'toilet') {
    ev.timeLeft = isHardcoreMode() ? 10.5 : (state.mode.id === 'tutorial' ? 14.0 : 12.0);
    ev.toiletPhase = 1;
    if (state.mode.id === 'tutorial') {
      ev.creakZones = [{ s: 28, w: 7 }, { s: 68, w: 7 }];
    } else if (isHardcoreMode()) {
      ev.creakZones = [{ s: 26, w: 11 }, { s: 66, w: 11 }];
    } else {
      ev.creakZones = [{ s: 27, w: 9 }, { s: 67, w: 9 }];
    }
    ev.progress = 0;

    if (dom.evSweetZone) dom.evSweetZone.classList.remove('show');
    dom.evTag.textContent = '🚽 СТЕПЕНЬ КЛАПАНА';
    dom.evTitle.textContent = 'СТЕЛС-ПОХОД В ТУАЛЕТ';
    dom.evDesc.innerHTML = 'Зажимай кнопку на безопасных участках и <b>ОТПУСКАЙ</b>, пока стрелка в красных скрипучих досках!';
    dom.evBarLabel.textContent = '🫀 СБРОС КЛАПАНА';
    dom.evBarPct.textContent = '0%';
    dom.evBarFill.style.width = '0%';
    dom.evTimer.textContent = `Время на стелс: ${ev.timeLeft.toFixed(1)} сек`;

    renderToiletPhase1();

  } else if (type === 'raid') {
    ev.timeLeft = 10.0;
    dom.evTag.textContent = '🔦 НОЧНОЙ РЕЙД • СХРОН';
    dom.evTitle.textContent = 'ВАСЬ ДОБРАЛСЯ ДО НИЖНЕЙ ПОЛКИ';
    dom.evDesc.innerHTML = 'Пока все спят, залутай один мощный бонус. Выбирай быстрее!';
    dom.evBarWrap.style.display = 'none';
    dom.evTimer.textContent = `Холодильник закроется через: ${ev.timeLeft.toFixed(1)} сек`;

    const opt1 = document.createElement('button');
    opt1.type = 'button';
    opt1.className = 'ev-choice-btn';
    opt1.innerHTML = `
      <span class="ev-choice-emoji">🧊</span>
      <span><b>Экстренный крио-сброс</b>
        <span class="ev-choice-sub">Все бутылки 2°C, 100% газов, лёд расколот, -18% шума</span>
      </span>`;
    opt1.addEventListener('click', () => {
      sound.unlock();
      sound.playIceShatter();
      Object.keys(state.bottles).forEach((k) => {
        if (k === 'flat') return;
        state.bottles[k].temp = 2;
        state.bottles[k].frozenTaps = 0;
        if (state.bottles[k].carb !== undefined) state.bottles[k].carb = 100;
      });
      state.noise = Math.max(0, state.noise - 18);
      logRunEvent('raid_pick', { choice: 'cryo', basePts: 0, mult: 1, pts: 0, caps: 0, evDur: evDurSec() });
      closeEventModal();
      showToast('🧊 ЭКСТРЕННЫЙ КРИО-СБРОС! 2°C, 100% ГАЗА, -18% ШУМА!', 'vhs');
    });

    const opt2 = document.createElement('button');
    opt2.type = 'button';
    opt2.className = 'ev-choice-btn';
    opt2.innerHTML = `
      <span class="ev-choice-emoji">🥨</span>
      <span><b>Мега-пачка кириков</b>
        <span class="ev-choice-sub">Сахарный долг 0%, окно комбо 5.0с, +200 очков</span>
      </span>`;
    opt2.addEventListener('click', () => {
      sound.unlock();
      sound.playCrunch();
      state.sugarDebt = 0;
      if (state.sugarCrash) {
        state.sugarCrash = false;
        state.sugarCrashTick = 0;
        logRunEvent('sugar_crash_end', { sugar: 0 });
        refreshGoldenZoneWidths();
      }
      state.comboWindowTimer = 5.0;
      const mult = getScoreMultiplier();
      const gained = addScore(200);
      logRunEvent('raid_pick', { choice: 'kiriki', basePts: 200, mult, pts: gained, caps: 0, evDur: evDurSec() });
      closeEventModal();
      showToast('🥨 МЕГА-ПАЧКА КИРИКОВ! САХАР 0%, КОМБО-ОКНО 5с, +200!', 'crunch');
    });

    const opt3 = document.createElement('button');
    opt3.type = 'button';
    opt3.className = 'ev-choice-btn';
    opt3.innerHTML = `
      <span class="ev-choice-emoji">🪙</span>
      <span><b>Копилка в прихожей</b>
        <span class="ev-choice-sub">+4 крышечки для Схрона и -12% шума</span>
      </span>`;
    opt3.addEventListener('click', () => {
      sound.unlock();
      sound.playBuy();
      state.caps += 4;
      state.totalCapsEarned += 4;
      state.noise = Math.max(0, state.noise - 12);
      logRunEvent('raid_pick', { choice: 'piggybank', basePts: 0, mult: 1, pts: 0, caps: 4, evDur: evDurSec() });
      closeEventModal();
      showToast('🪙 КОПИЛКА ОБЧИЩЕНА! +4 КРЫШЕЧКИ, ШУМ -12%!', 'gold');
    });

    dom.evBody.appendChild(opt1);
    dom.evBody.appendChild(opt2);
    dom.evBody.appendChild(opt3);

  } else if (type === 'quiet') {
    const cfg = getQuietConfig();
    ev.timeLeft = cfg.timeLeft;
    ev.holdingQuiet = false;
    ev.quietPos = 45;
    ev.quietVel = 0;
    ev.quietZonePos = 40;
    ev.quietZoneVel = 0;
    ev.quietZoneTarget = 65;
    ev.quietZoneW = cfg.zoneW;
    ev.quietZoneRetarget = 1.2 + rng() * 0.8;
    ev.quietTick = 0;

    if (dom.evSweetZone) dom.evSweetZone.classList.remove('show');
    if (cursorEl) cursorEl.style.display = 'none';

    dom.evTag.textContent = '🤫 СТЕЛС-БАЛАНСИР';
    dom.evTitle.textContent = 'БАЛАНСИР ТИШИНЫ';
    dom.evDesc.innerHTML = 'Удержи бегунок в зелёной зоне! <b>Зажми</b> — тянет вправо, <b>отпусти</b> — тянет влево.';
    dom.evBarLabel.textContent = '🤫 ПРОГРЕСС ТИШИНЫ';
    dom.evBarPct.textContent = '0%';
    dom.evBarFill.style.width = '0%';
    dom.evBarFill.style.background = '#38f2ff';
    dom.evTimer.textContent = `Осталось: ${ev.timeLeft.toFixed(1)} сек`;

    const track = document.createElement('div');
    track.className = 'ev-quiet-track';

    const zoneEl = document.createElement('div');
    zoneEl.id = 'evQuietZone';
    zoneEl.className = 'ev-quiet-zone';
    zoneEl.style.left = `${ev.quietZonePos}%`;
    zoneEl.style.width = `${ev.quietZoneW}%`;

    const needleEl = document.createElement('div');
    needleEl.id = 'evQuietNeedle';
    needleEl.className = 'ev-quiet-needle in-zone';
    needleEl.style.left = `${ev.quietPos}%`;

    track.appendChild(zoneEl);
    track.appendChild(needleEl);

    const holdBtn = document.createElement('button');
    holdBtn.type = 'button';
    holdBtn.id = 'evQuietBtn';
    holdBtn.className = 'ev-sleep-btn';
    holdBtn.textContent = '🤫 ЗАЖМИ: ВПРАВО • ОТПУСТИ: ВЛЕВО (SPACE)';

    holdBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { holdBtn.setPointerCapture(e.pointerId); } catch (err) {}
      sound.unlock();
      setEventHold(true);
    });
    const onReleaseQuiet = () => {
      setEventHold(false);
    };
    holdBtn.addEventListener('pointerup', onReleaseQuiet);
    holdBtn.addEventListener('pointercancel', onReleaseQuiet);

    const abortBtn = document.createElement('button');
    abortBtn.type = 'button';
    abortBtn.className = 'btn-secondary ev-quiet-abort';
    abortBtn.textContent = '✕ Бросить попытку (+5 шума)';
    abortBtn.addEventListener('click', () => {
      sound.unlock();
      state.quietCdTimer = 10;
      const evDur = evDurSec();
      closeEventModal();
      recordEventCompletion(false);
      logRunEvent('event_end', { evType: 'quiet', outcome: 'abort', misses: 1, basePts: 0, mult: 1, pts: 0, caps: 0, evDur });
      addNoise(5);
      if (state.phase !== 'playing') return;
      sound.playClick();
      showToast('🤫 БРОСИЛ НА ПОЛПУТИ (+5 ШУМА)', 'roast');
    });

    dom.evBody.appendChild(track);
    dom.evBody.appendChild(holdBtn);
    dom.evBody.appendChild(abortBtn);
  }

  if (evTutHighlightTimer) {
    clearTimeout(evTutHighlightTimer);
    evTutHighlightTimer = null;
  }
  ev.tutPaused = false;
  if (dom.evTutOverlay) dom.evTutOverlay.style.display = 'none';
  if (dom.evTutTip) {
    dom.evTutTip.style.display = 'none';
    dom.evTutTip.textContent = '';
  }

  const guide = EVENT_TUTORIAL_GUIDES[type];
  const isTutActive = Boolean(state.tutorial && state.tutorial.enabled && !state.tutorial.disabledAll);
  if (isTutActive && guide && !state.tutorial.seenEvents.includes(type)) {
    state.tutorial.seenEvents.push(type);
    ev.tutPaused = true;
    if (dom.evTutTitle) dom.evTutTitle.textContent = guide.title;
    if (dom.evTutBullets) {
      dom.evTutBullets.innerHTML = '';
      guide.bullets.forEach((line) => {
        const li = document.createElement('li');
        li.textContent = line;
        dom.evTutBullets.appendChild(li);
      });
    }
    if (dom.evTutOverlay) {
      dom.evTutOverlay.style.display = 'flex';
      if (dom.eventCard) dom.eventCard.classList.add('has-tut-overlay');
    }
  } else if (isTutActive && guide && guide.tip && dom.evTutTip) {
    dom.evTutTip.textContent = guide.tip;
    dom.evTutTip.style.display = 'block';
  }

  dom.eventModal.classList.add('open');
}

export function dismissEventTutorial() {
  if (!state.ev.active || !state.ev.tutPaused) return;
  if (document.activeElement && typeof document.activeElement.blur === 'function') {
    document.activeElement.blur();
  }
  state.ev.tutPaused = false;
  state.ev.inputLockTimer = 0.18;
  if (dom && dom.evTutOverlay) dom.evTutOverlay.style.display = 'none';
  if (dom && dom.eventCard) dom.eventCard.classList.remove('has-tut-overlay');

  const guide = EVENT_TUTORIAL_GUIDES[state.ev.type];
  const isTutActive = Boolean(state.tutorial && state.tutorial.enabled && !state.tutorial.disabledAll);
  if (isTutActive && dom && dom.evTutTip && guide && guide.tip) {
    dom.evTutTip.textContent = guide.tip;
    dom.evTutTip.style.display = 'block';
  }

  sound.unlock();
  sound.playClick();

  if (dom && dom.evBody) {
    const primaryBtn = dom.evBody.querySelector(
      '#evActionBtn, #evSleepBtn, #evToiletBtn, #evQuietBtn, .ev-bag-btn, .btn-primary, .ev-choice-btn'
    );
    if (primaryBtn) {
      if (evTutHighlightTimer) clearTimeout(evTutHighlightTimer);
      primaryBtn.classList.add('tut-highlight');
      evTutHighlightTimer = setTimeout(() => {
        primaryBtn.classList.remove('tut-highlight');
        evTutHighlightTimer = null;
      }, 1800);
    }
  }
}

function renderToiletPhase1() {
  dom.evBody.innerHTML = '';
  removeDangerZones();

  // Добавляем две красные опасные зоны скрипа
  state.ev.creakZones.forEach((z) => {
    const danger = document.createElement('div');
    danger.className = 'ev-danger-zone';
    danger.style.left = `${z.s}%`;
    danger.style.width = `${z.w}%`;
    dom.evBarWrap.querySelector('.ev-bar-track').appendChild(danger);
  });

  const sneakBtn = document.createElement('button');
  sneakBtn.type = 'button';
  sneakBtn.id = 'evToiletBtn';
  sneakBtn.className = 'ev-sleep-btn';
  sneakBtn.textContent = '🦶 ЗАЖМИ: КРАСТЬСЯ (ОТПУСКАЙ НА КРАСНОМ)';

  sneakBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { sneakBtn.setPointerCapture(e.pointerId); } catch (err) {}
    sound.unlock();
    setEventHold(true);
  });

  const onReleaseSneak = () => {
    setEventHold(false);
  };

  sneakBtn.addEventListener('pointerup', onReleaseSneak);
  sneakBtn.addEventListener('pointercancel', onReleaseSneak);

  dom.evBody.appendChild(sneakBtn);
}

export function setEventHold(holding) {
  if (holding && state.ev.tutPaused) return;
  if (state.ev.type === 'dad') {
    state.ev.holdingSleep = holding;
    if (!holding && state.ev.dadPhase === 'pass') {
      state.ev.breathedInPass = true;
    }
    const btn = document.getElementById('evSleepBtn');
    if (btn) {
      btn.classList.toggle('holding', holding);
      btn.textContent = holding
        ? '😴 ПРИТВОРЯЕМСЯ СПЯЩИМ...'
        : '🛌 ЗАЖАТЬ: ПРИТВОРИТЬСЯ СПЯЩИМ (SPACE)';
    }
  } else if (state.ev.type === 'toilet' && state.ev.toiletPhase === 1) {
    state.ev.holdingToilet = holding;
    const btn = document.getElementById('evToiletBtn');
    if (btn) {
      btn.classList.toggle('holding', holding);
      btn.textContent = holding
        ? '🤫 КРАДЁМСЯ... КЛАПАН СБРАСЫВАЕТСЯ...'
        : '🦶 ЗАЖМИ: КРАСТЬСЯ (ОТПУСКАЙ НА КРАСНОМ)';
    }
  } else if (state.ev.type === 'quiet') {
    state.ev.holdingQuiet = holding;
    const btn = document.getElementById('evQuietBtn');
    if (btn) {
      btn.classList.toggle('holding', holding);
    }
  }
}

function renderToiletPhase2() {
  state.ev.toiletPhase = 2;
  setEventHold(false);
  removeDangerZones();
  dom.evBarWrap.style.display = 'none';
  dom.evTimer.style.display = 'none';
  dom.evTitle.textContent = 'ДИЛЕММА СМЫВА В 4 УТРА';
  dom.evDesc.innerHTML = 'Клапан пуст! Но теперь главный вопрос: <b>смывать со звуком турбины или позорно сбежать?</b>';
  if (state.tutorial && state.tutorial.enabled && !state.tutorial.disabledAll && dom && dom.evTutTip) {
    dom.evTutTip.textContent = EVENT_TUTORIAL_GUIDES.toilet.tipPhase2;
    dom.evTutTip.style.display = 'block';
  }
  dom.evBody.innerHTML = '';

  const socksLvl = (state.upgrades && state.upgrades.socks) || 0;
  const socksMult = socksLvl >= 3 ? 0.50 : (socksLvl === 2 ? 0.65 : (socksLvl === 1 ? 0.80 : 1.0));
  const flushDelta = 32 * (state.mode.noiseGainMult || 1) * socksMult;
  const noisePreview = Math.round(flushDelta);
  const curNoiseDisp = state.noise >= 100 ? 100 : Math.floor(state.noise);
  const isLethalFlush = (state.noise + flushDelta) >= 100;

  const flushBtn = document.createElement('button');
  flushBtn.type = 'button';
  flushBtn.className = isLethalFlush ? 'ev-choice-btn ev-choice-lethal' : 'ev-choice-btn';
  flushBtn.innerHTML = isLethalFlush
    ? `
      <span class="ev-choice-emoji">☠️</span>
      <span><b>СМЫТЬ — РАЗБУДИШЬ ДОМ!</b>
        <span class="ev-choice-sub">Шум ${curNoiseDisp}% + ${noisePreview}% → 100% (СМЕРТЬ!) • +350 оч., +2 🪙</span>
      </span>`
    : `
      <span class="ev-choice-emoji">🌊</span>
      <span><b>СМЫТЬ КАК ЧЕЛОВЕК</b>
        <span class="ev-choice-sub">+${noisePreview} Шума (звук Боинга), +350 очков, +2 🪙</span>
      </span>`;
  flushBtn.addEventListener('click', () => {
    sound.unlock();
    sound.playFlush();
    addNoise(32);
    if (state.phase !== 'playing') return;
    const mult = getScoreMultiplier();
    const gained = addScore(350);
    state.caps += 2;
    state.totalCapsEarned += 2;
    recordEventCompletion(state.ev.misses === 0);
    logRunEvent('toilet_flush', { basePts: 350, mult, pts: gained, caps: 2, evDur: evDurSec() });
    closeEventModal();
    showToast('🌊 БОИНГ ПОШЁЛ НА ВЗЛЁТ! СОВЕСТЬ ЧИСТА (+350, +2 🪙)', 'info');
    onPvpAttack('toilet_boom', false, true);
  });

  const shameBtn = document.createElement('button');
  shameBtn.type = 'button';
  shameBtn.className = 'ev-choice-btn';
  shameBtn.innerHTML = `
    <span class="ev-choice-emoji">🥷</span>
    <span><b>НЕ СМЫВАТЬ (СТЕЛС-ПОЗОР)</b>
      <span class="ev-choice-sub">0 Шума, -450 очков совести, стыд на весь стояк</span>
    </span>`;
  shameBtn.addEventListener('click', () => {
    sound.unlock();
    sound.playClick();
    state.score = Math.max(0, state.score - 450);
    state.unflushedCount = (state.unflushedCount || 0) + 1;
    recordEventCompletion(false);
    logRunEvent('toilet_shame', { scorePenalty: -450, unflushedCount: state.unflushedCount, evDur: evDurSec() });
    closeEventModal();
    pushPhoneNotif('Совесть-бот', '🚽', 'Вась, ты серьёзно НЕ СМЫЛ?! Позор на весь стояк!');
    showToast('🥷 СТЕЛС-ПОЗОР! СОВЕСТЬ МИНУСОВАЛА 450 ОЧКОВ', 'roast');
  });

  dom.evBody.appendChild(flushBtn);
  dom.evBody.appendChild(shameBtn);
}

export function handleCapTap() {
  sound.unlock();
  const ev = state.ev;
  if (!ev.active || ev.type !== 'cap' || ev.tutPaused || ev.inputLockTimer > 0) return;

  const btn = document.getElementById('evActionBtn');
  flashEventBtn(btn);

  const inSweet = ev.cursor >= ev.zoneStart && ev.cursor <= (ev.zoneStart + ev.zoneWidth);
  const diff = getDiff();

  if (inSweet) {
    ev.progress++;
    logRunEvent('event_hit', { evType: 'cap', progress: ev.progress, needed: ev.needed, evT: evDurSec() });
    sound.playPssh(false);
    ev.angle += 75;
    if (btn) btn.style.transform = `rotate(${ev.angle}deg)`;
    const cntEl = document.getElementById('evCnt');
    if (cntEl) cntEl.textContent = `${ev.progress} / ${ev.needed}`;

    // Перекатываем зелёную зону
    ev.zoneWidth = Math.max(12, 22 + diff.zoneDelta);
    ev.zoneStart = Math.round(18 + rng() * (68 - ev.zoneWidth));
    positionSweetZone(ev.zoneStart, ev.zoneWidth);

    if (ev.progress >= ev.needed) {
      const evDur = evDurSec();
      closeEventModal();
      const mult = getScoreMultiplier();
      if (ev.misses === 0) {
        const gained = addScore(300);
        state.caps += 2;
        state.totalCapsEarned += 2;
        recordEventCompletion(true);
        logRunEvent('event_end', { evType: 'cap', outcome: 'perfect', misses: 0, basePts: 300, mult, pts: gained, caps: 2, evDur });
        showToast('🤫 ИДЕАЛЬНО ТИХО! (+300, +2 🪙)', 'info');
      } else {
        const gained = addScore(100);
        state.caps += 1;
        state.totalCapsEarned += 1;
        recordEventCompletion(false);
        logRunEvent('event_end', { evType: 'cap', outcome: 'clear', misses: ev.misses, basePts: 100, mult, pts: gained, caps: 1, evDur });
        showToast('🤫 КРЫШКА ОТКРУЧЕНА (+100, +1 🪙)', 'info');
      }
    } else {
      showEventFeedback(`🎯 ТОЧНО! ${ev.progress}/${ev.needed}`, true);
    }
  } else {
    ev.misses++;
    logRunEvent('event_miss', { evType: 'cap', misses: ev.misses, noiseAdded: 16, evT: evDurSec() });
    sound.playPssh(true);
    addNoise(16);
    if (state.phase !== 'playing') return;
    showEventFeedback('💥 МИМО! +16 ШУМА', false);
    showToast('ПШШШ!! МИМО ЗОНЫ! +16 ШУМА', 'danger');
  }
}

export function handleBagTap() {
  sound.unlock();
  const ev = state.ev;
  if (!ev.active || ev.type !== 'bag' || ev.tutPaused || ev.inputLockTimer > 0) return;

  const btn = document.getElementById('evBagBtn') || (dom && dom.evBody && dom.evBody.querySelector('.ev-bag-btn'));
  flashEventBtn(btn);

  const inSweet = ev.cursor >= ev.zoneStart && ev.cursor <= (ev.zoneStart + ev.zoneWidth);
  const diff = getDiff();

  if (inSweet) {
    ev.progress++;
    logRunEvent('event_hit', { evType: 'bag', progress: ev.progress, needed: ev.needed, evT: evDurSec() });
    sound.playClick();
    const cntEl = document.getElementById('evCnt');
    if (cntEl) cntEl.textContent = `${ev.progress} / ${ev.needed}`;

    // Перекатываем зону
    ev.zoneWidth = Math.max(12, 20 + diff.zoneDelta);
    ev.zoneStart = Math.round(18 + rng() * (68 - ev.zoneWidth));
    positionSweetZone(ev.zoneStart, ev.zoneWidth);

    if (ev.progress >= ev.needed) {
      const evDur = evDurSec();
      closeEventModal();
      const mult = getScoreMultiplier();
      if (ev.misses === 0) {
        const gained = addScore(300);
        state.caps += 2;
        state.totalCapsEarned += 2;
        recordEventCompletion(true);
        logRunEvent('event_end', { evType: 'bag', outcome: 'perfect', misses: 0, basePts: 300, mult, pts: gained, caps: 2, evDur });
        showToast('🤫 ИДЕАЛЬНО ТИХО! (+300, +2 🪙)', 'crunch');
      } else {
        const gained = addScore(100);
        state.caps += 1;
        state.totalCapsEarned += 1;
        recordEventCompletion(false);
        logRunEvent('event_end', { evType: 'bag', outcome: 'clear', misses: ev.misses, basePts: 100, mult, pts: gained, caps: 1, evDur });
        showToast('🤫 ПАКЕТ ПРИЖАТ (+100, +1 🪙)', 'crunch');
      }
    } else {
      showEventFeedback(`🎯 ТОЧНО! ${ev.progress}/${ev.needed}`, true);
    }
  } else {
    ev.misses++;
    logRunEvent('event_miss', { evType: 'bag', misses: ev.misses, noiseAdded: 14, evT: evDurSec() });
    sound.playCrunch();
    addNoise(14);
    if (state.phase !== 'playing') return;
    showEventFeedback('💥 МИМО! +14 ШУМА', false);
    showToast('📢 ПАКЕТ ТРЕСНУЛ! +14 ШУМА', 'danger');
  }
}

export function handleFridgeSlam() {
  sound.unlock();
  const ev = state.ev;
  if (!ev.active || ev.type !== 'fridge_beep' || ev.tutPaused || ev.inputLockTimer > 0) return;

  const btn = document.getElementById('evFridgeBtn');
  flashEventBtn(btn);

  const inSweet = ev.cursor >= ev.zoneStart && ev.cursor <= (ev.zoneStart + ev.zoneWidth);

  if (inSweet) {
    ev.progress++;
    logRunEvent('event_hit', { evType: 'fridge_beep', progress: ev.progress, needed: ev.needed, evT: evDurSec() });
    sound.playClick();
    if (ev.progress >= ev.needed) {
      const evDur = evDurSec();
      closeEventModal();
      const mult = getScoreMultiplier();
      if (ev.misses === 0) {
        const gained = addScore(300);
        state.caps += 2;
        state.totalCapsEarned += 2;
        recordEventCompletion(true);
        logRunEvent('event_end', { evType: 'fridge_beep', outcome: 'perfect', misses: 0, basePts: 300, mult, pts: gained, caps: 2, evDur });
        showToast('🤫 ДВЕРЦА ЩЁЛКНУЛА БЕЗ ЗВУКА! (+300, +2 🪙)', 'info');
      } else {
        const gained = addScore(100);
        state.caps += 1;
        state.totalCapsEarned += 1;
        recordEventCompletion(false);
        logRunEvent('event_end', { evType: 'fridge_beep', outcome: 'clear', misses: ev.misses, basePts: 100, mult, pts: gained, caps: 1, evDur });
        showToast('🚪 ДВЕРЦА ЗАКРЫТА (+100, +1 🪙)', 'info');
      }
    } else {
      // Для Hardcore (нужно 2 попадания)
      const diff = getDiff();
      ev.zoneStart = Math.round(25 + rng() * 45);
      positionSweetZone(ev.zoneStart, ev.zoneWidth);
      showEventFeedback(`🎯 ТОЧНО! ${ev.progress}/${ev.needed}`, true);
      showToast('🎯 ПЕРВЫЙ ЩЕЛЧОК! ЕЩЁ ОДИН!', 'info');
    }
  } else {
    ev.misses++;
    logRunEvent('event_miss', { evType: 'fridge_beep', misses: ev.misses, noiseAdded: 24, evT: evDurSec() });
    addNoise(24);
    if (state.phase !== 'playing') return;
    sound.playFootstep();
    showEventFeedback('💥 МИМО! +24 ШУМА', false);
    showToast('💥 ХЛОПНУЛ ДВЕРЦОЙ! +24 ШУМА', 'danger');
    if (!isHardcoreMode()) {
      const evDur = evDurSec();
      closeEventModal();
      recordEventCompletion(false);
      logRunEvent('event_end', { evType: 'fridge_beep', outcome: 'timeout', misses: ev.misses, basePts: 0, mult: 1, pts: 0, caps: 0, evDur });
    }
  }
}

export function handleEventDigitKey(digit) {
  const ev = state.ev;
  if (!ev.active || ev.tutPaused || ev.inputLockTimer > 0) return;
  if (ev.type !== 'raid' && !(ev.type === 'toilet' && ev.toiletPhase === 2)) return;
  if (!dom || !dom.evBody) return;
  const choices = dom.evBody.querySelectorAll('.ev-choice-btn');
  const idx = digit - 1;
  if (idx >= 0 && idx < choices.length) {
    choices[idx].click();
  }
}

export function closeEventModal() {
  state.ev.active = false;
  state.ev.type = null;
  state.ev.elapsedSec = 0;
  state.ev.tutPaused = false;
  state.ev.inputLockTimer = 0;
  state.ev.holdingSleep = false;
  state.ev.holdingToilet = false;
  state.ev.holdingQuiet = false;
  hideEventFeedback();
  if (evTutHighlightTimer) {
    clearTimeout(evTutHighlightTimer);
    evTutHighlightTimer = null;
  }
  if (dom && dom.evTutOverlay) dom.evTutOverlay.style.display = 'none';
  if (dom && dom.eventCard) dom.eventCard.classList.remove('has-tut-overlay');
  if (dom && dom.evTutTip) {
    dom.evTutTip.style.display = 'none';
    dom.evTutTip.textContent = '';
  }
  removeDangerZones();
  if (dom && dom.evBarFill) dom.evBarFill.style.background = '';
  if (dom && dom.evSweetZone) dom.evSweetZone.classList.remove('show');
  const cursorEl = document.getElementById('evCursor');
  if (cursorEl) cursorEl.style.display = 'none';
  if (dom && dom.eventModal) dom.eventModal.classList.remove('open');
}

export function updateActiveEvent(dt) {
  const ev = state.ev;
  if (ev.tutPaused) return;
  ev.elapsedSec = (ev.elapsedSec || 0) + dt;
  if (ev.inputLockTimer > 0) {
    ev.inputLockTimer = Math.max(0, ev.inputLockTimer - dt);
    return;
  }
  const diff = getDiff();
  ev.timeLeft -= dt;

  const cursorEl = document.getElementById('evCursor');

  if (ev.type === 'cap') {
    const spd = (88 + ev.progress * 20) * diff.spd;
    ev.cursor += ev.dir * spd * dt;
    if (ev.cursor >= 100) { ev.cursor = 100; ev.dir = -1; }
    else if (ev.cursor <= 0) { ev.cursor = 0; ev.dir = 1; }

    if (cursorEl) cursorEl.style.left = `${ev.cursor}%`;
    dom.evBarFill.style.width = `${ev.cursor}%`;
    dom.evBarPct.textContent = `${Math.round(ev.cursor)}%`;
    dom.evTimer.textContent = `Осталось: ${Math.max(0, ev.timeLeft).toFixed(1)} сек`;

    if (ev.timeLeft <= 0) {
      sound.playPssh(true);
      const evDur = evDurSec();
      closeEventModal();
      recordEventCompletion(false);
      logRunEvent('event_end', { evType: 'cap', outcome: 'timeout', misses: ev.misses, basePts: 0, mult: 1, pts: 0, caps: 0, evDur });
      addNoise(24);
      if (state.phase !== 'playing') return;
      showToast('НЕ УСПЕЛ ОТКРУТИТЬ! КРЫШКА БАХНУЛА! +24 ШУМА', 'danger');
    }

  } else if (ev.type === 'dad') {
    const t = getDadTimings();
    ev.dadTimer += dt;

    if (ev.dadPhase === 'prepare' || ev.dadPhase === 'pass') {
      ev.stepTick += dt;
      if (ev.stepTick >= 0.55) {
        ev.stepTick = 0;
        sound.playFootstep();
      }
    } else {
      ev.stepTick = 0;
    }

    const cueEl = document.getElementById('evDadCue');

    if (ev.dadPhase === 'prepare') {
      dom.evTag.textContent = '👣 ПРИГОТОВЬСЯ...';
      dom.evBarPct.textContent = ev.holdingSleep ? 'ГОТОВ 😴' : 'ГОТОВЬ ПАЛЕЦ!';
      dom.evBarFill.style.width = `${Math.min(100, (ev.dadTimer / t.prepareDur) * 100)}%`;
      dom.evBarFill.style.background = '#fbbf24';

      if (cueEl) {
        cueEl.className = 'ev-dad-cue cue-prepare';
        cueEl.textContent = ev.holdingSleep
          ? '✅ ТЫ УЖЕ ЗАМЕР — ДЕРЖИ!'
          : '👣 БАТЯ ПОДХОДИТ... ПРИГОТОВЬСЯ ЗАЖАТЬ!';
      }

      if (ev.dadTimer >= t.prepareDur) {
        ev.dadPhase = 'peek';
        ev.dadTimer -= t.prepareDur;
        ev.caughtInPhase = false;
        sound.playClick();
      }
    } else if (ev.dadPhase === 'peek') {
      dom.evTag.textContent = '🔦 БАТЯ СМОТРИТ — ДЕРЖИ!';
      dom.evBarPct.textContent = ev.holdingSleep ? 'ТИХО 😴' : 'ЗАЖИМАЙ!';
      dom.evBarFill.style.width = `${Math.min(100, (ev.dadTimer / t.peekDur) * 100)}%`;
      dom.evBarFill.style.background = ev.holdingSleep ? '#10b981' : '#ef4444';

      if (cueEl) {
        cueEl.className = 'ev-dad-cue ' + (ev.holdingSleep ? 'cue-safe' : 'cue-danger');
        cueEl.textContent = ev.holdingSleep
          ? '😴 ТИХО... НЕ ОТПУСКАЙ!'
          : '🔦 БАТЯ СВЕТИТ! ЗАЖМИ КНОПКУ!';
      }

      if (!ev.holdingSleep && ev.dadTimer > t.peekGrace && !ev.caughtInPhase) {
        ev.caughtInPhase = true;
        ev.misses++;
        logRunEvent('event_miss', { evType: 'dad', reason: 'move_in_peek', misses: ev.misses, noiseAdded: 16, evT: evDurSec() });
        addNoise(16);
        if (state.phase !== 'playing') return;
        sound.playFootstep();
        showToast('💥 ЗАШЕВЕЛИЛСЯ ПОД ФОНАРИКОМ! +16 ШУМА', 'danger');
      }

      if (ev.dadTimer >= t.peekDur) {
        ev.dadCycle++;
        if (ev.dadCycle >= ev.needed) {
          const evDur = evDurSec();
          closeEventModal();
          const mult = getScoreMultiplier();
          if (ev.misses === 0) {
            const gained = addScore(300);
            state.caps += 2;
            state.totalCapsEarned += 2;
            state.noise = Math.max(0, state.noise - 12);
            recordEventCompletion(true);
            logRunEvent('event_end', { evType: 'dad', outcome: 'perfect', misses: 0, basePts: 300, mult, pts: gained, caps: 2, evDur });
            showToast('🥷 ИДЕАЛЬНЫЙ СТЕЛС ОТ БАТИ! (+300, +2 🪙, -12 ШУМА)', 'info');
          } else {
            const gained = addScore(120);
            state.caps += 1;
            state.totalCapsEarned += 1;
            recordEventCompletion(false);
            logRunEvent('event_end', { evType: 'dad', outcome: 'clear', misses: ev.misses, basePts: 120, mult, pts: gained, caps: 1, evDur });
            showToast('😮💨 ПРОНЕСЛО! БАТЯ УШЁЛ СПАТЬ (+120, +1 🪙)', 'info');
          }
          return;
        } else {
          ev.dadPhase = 'pass';
          ev.dadTimer -= t.peekDur;
          ev.caughtInPhase = false;
          ev.breathedInPass = !ev.holdingSleep;
        }
      }
    } else if (ev.dadPhase === 'pass') {
      if (!ev.holdingSleep) {
        ev.breathedInPass = true;
      }

      dom.evTag.textContent = ev.breathedInPass ? '✅ ВЫДОХНУЛ — ГОТОВЬСЯ!' : '🟢 ОТПУСТИ И ВЫДОХНИ!';
      dom.evBarPct.textContent = ev.breathedInPass ? 'ГОТОВ 😮💨' : 'ОТПУСКАЙ!';
      dom.evBarFill.style.width = `${Math.min(100, (ev.dadTimer / t.passDur) * 100)}%`;
      dom.evBarFill.style.background = ev.breathedInPass ? '#38f2ff' : '#f59e0b';

      if (cueEl) {
        if (!ev.breathedInPass) {
          cueEl.className = 'ev-dad-cue cue-breathe';
          cueEl.textContent = '😮💨 БАТЯ ОТВЕРНУЛСЯ — ОТПУСТИ КНОПКУ!';
        } else {
          cueEl.className = 'ev-dad-cue cue-prepare';
          cueEl.textContent = ev.holdingSleep
            ? '✅ ВЫДОХНУЛ И УЖЕ ГОТОВ!'
            : '✅ ВЫДОХНУЛ! ЩАС ОПЯТЬ ПОСМОТРИТ...';
        }
      }

      if (!ev.breathedInPass && ev.holdingSleep && ev.dadTimer > t.passGrace && !ev.caughtInPhase) {
        ev.caughtInPhase = true;
        ev.misses++;
        logRunEvent('event_miss', { evType: 'dad', reason: 'choke_in_pass', misses: ev.misses, noiseAdded: 16, evT: evDurSec() });
        addNoise(16);
        if (state.phase !== 'playing') return;
        sound.playCoughStun();
        showToast('😮💨 ЗАДОХНУЛСЯ И КАШЛЯНУЛ! +16 ШУМА', 'danger');
      }

      if (ev.dadTimer >= t.passDur) {
        ev.dadPhase = 'peek';
        ev.dadTimer -= t.passDur;
        ev.caughtInPhase = false;
        dom.evBarLabel.textContent = `ЗАХОД ${ev.dadCycle + 1} / ${ev.needed}`;
        sound.playClick();
      }
    }

    let remSec = 0;
    if (ev.dadPhase === 'prepare') {
      remSec = (t.prepareDur - ev.dadTimer) + ev.needed * t.peekDur + Math.max(0, ev.needed - 1) * t.passDur;
    } else if (ev.dadPhase === 'peek') {
      remSec = (t.peekDur - ev.dadTimer) + Math.max(0, ev.needed - ev.dadCycle - 1) * (t.passDur + t.peekDur);
    } else if (ev.dadPhase === 'pass') {
      remSec = (t.passDur - ev.dadTimer) + (ev.needed - ev.dadCycle) * t.peekDur + Math.max(0, ev.needed - ev.dadCycle - 1) * t.passDur;
    }
    dom.evTimer.textContent = `Осталось пережить: ${Math.max(0, remSec).toFixed(1)} сек`;

  } else if (ev.type === 'bag') {
    const spd = (105 + ev.progress * 18) * diff.spd;
    ev.cursor += ev.dir * spd * dt;
    if (ev.cursor >= 100) { ev.cursor = 100; ev.dir = -1; }
    else if (ev.cursor <= 0) { ev.cursor = 0; ev.dir = 1; }

    if (cursorEl) cursorEl.style.left = `${ev.cursor}%`;
    dom.evBarFill.style.width = `${ev.cursor}%`;
    dom.evBarPct.textContent = `${Math.round(ev.cursor)}%`;
    dom.evTimer.textContent = `Взрыв шума через: ${Math.max(0, ev.timeLeft).toFixed(1)} сек`;

    if (ev.timeLeft <= 0) {
      sound.playCrunch();
      const evDur = evDurSec();
      closeEventModal();
      recordEventCompletion(false);
      logRunEvent('event_end', { evType: 'bag', outcome: 'timeout', misses: ev.misses, basePts: 0, mult: 1, pts: 0, caps: 0, evDur });
      addNoise(28);
      if (state.phase !== 'playing') return;
      showToast('📢 ПАКЕТ ТРЕСНУЛ НА ВСЮ КВАРТИРУ! +28 ШУМА', 'danger');
    }

  } else if (ev.type === 'fridge_beep') {
    const spd = (115 + (state.currentAct - 1) * 10 + ev.progress * 28) * diff.spd;
    ev.cursor += ev.dir * spd * dt;
    if (ev.cursor >= 100) { ev.cursor = 100; ev.dir = -1; }
    else if (ev.cursor <= 0) { ev.cursor = 0; ev.dir = 1; }

    if (cursorEl) cursorEl.style.left = `${ev.cursor}%`;
    dom.evBarFill.style.width = `${ev.cursor}%`;
    dom.evBarPct.textContent = `${Math.round(ev.cursor)}%`;

    ev.fridgeBeepTick += dt;
    if (ev.fridgeBeepTick >= 0.65) {
      ev.fridgeBeepTick = 0;
      sound.playFridgeBeep();
    }

    dom.evTimer.textContent = `Пищит! Осталось: ${Math.max(0, ev.timeLeft).toFixed(1)} сек`;
    if (ev.timeLeft <= 0) {
      sound.playFridgeBeep();
      const evDur = evDurSec();
      closeEventModal();
      recordEventCompletion(false);
      logRunEvent('event_end', { evType: 'fridge_beep', outcome: 'timeout', misses: ev.misses, basePts: 0, mult: 1, pts: 0, caps: 0, evDur });
      addNoise(30);
      if (state.phase !== 'playing') return;
      showToast('🚨 ХОЛОДИЛЬНИК РАЗБУДИЛ ВСЕХ ПИСКОМ! +30 ШУМА', 'danger');
    }

  } else if (ev.type === 'toilet') {
    if (ev.toiletPhase === 1) {
      const spd = 54 * diff.spd;
      ev.cursor += ev.dir * spd * dt;
      if (ev.cursor >= 100) { ev.cursor = 100; ev.dir = -1; }
      else if (ev.cursor <= 0) { ev.cursor = 0; ev.dir = 1; }

      if (cursorEl) cursorEl.style.left = `${ev.cursor}%`;

      if (ev.creakCooldown > 0) ev.creakCooldown -= dt;

      if (ev.holdingToilet) {
        ev.progress = Math.min(100, ev.progress + 48 * dt);
        const ratio = Math.max(0, 1 - ev.progress / 100);
        state.bladder = ev.initialBladder * ratio;

        ev.stepTick += dt;
        if (ev.stepTick >= 0.28) {
          ev.stepTick = 0;
          sound.playClick();
        }

        // Проверяем нахождение на опасных красных досках
        const inDanger = ev.creakZones.some((z) => ev.cursor >= z.s && ev.cursor <= (z.s + z.w));
        if (inDanger && ev.creakCooldown <= 0) {
          ev.creakCooldown = 0.75;
          ev.misses++;
          logRunEvent('event_miss', { evType: 'toilet', misses: ev.misses, noiseAdded: 12, evT: evDurSec() });
          addNoise(12);
          if (state.phase !== 'playing') return;
          sound.playFootstep();
          showToast('🪵 НАСТУПИЛ НА СКРИПУЧУЮ ДОСКУ! +12 ШУМА', 'danger');
        }
      }

      dom.evBarPct.textContent = `${Math.round(ev.progress)}%`;
      dom.evBarFill.style.width = `${ev.progress}%`;
      dom.evTimer.textContent = `Время на стелс: ${Math.max(0, ev.timeLeft).toFixed(1)} сек`;

      if (ev.progress >= 100) {
        state.bladder = 0;
        renderToiletPhase2();
      } else if (ev.timeLeft <= 0) {
        const evDur = evDurSec();
        closeEventModal();
        recordEventCompletion(false);
        logRunEvent('event_end', { evType: 'toilet', outcome: 'timeout', misses: ev.misses, basePts: 0, mult: 1, pts: 0, caps: 0, evDur });
        addNoise(18);
        if (state.phase !== 'playing') return;
        showToast('🚽 ВАСЬ ПОТОРОПИЛСЯ И ШУМНО ВЫБЕЖАЛ ИЗ ТУАЛЕТА! +18 ШУМА', 'danger');
      }
    }
  } else if (ev.type === 'raid') {
    dom.evTimer.textContent = `Холодильник закроется через: ${Math.max(0, ev.timeLeft).toFixed(1)} сек`;
    if (ev.timeLeft <= 0) {
      const evDur = evDurSec();
      closeEventModal();
      logRunEvent('event_end', { evType: 'raid', outcome: 'timeout', misses: 0, basePts: 0, mult: 1, pts: 0, caps: 0, evDur });
      showToast('ХОЛОДИЛЬНИК ЗАКРЫЛСЯ — НИЧЕГО НЕ ВЗЯЛ!', 'roast');
    }
  } else if (ev.type === 'quiet') {
    const cfg = getQuietConfig();
    const accel = ev.holdingQuiet ? 145 : -135;
    ev.quietVel = (ev.quietVel + accel * dt) * Math.pow(0.65, dt);
    ev.quietVel = Math.max(-84, Math.min(84, ev.quietVel));
    ev.quietPos += ev.quietVel * dt;

    if (ev.quietPos <= 0) {
      ev.quietPos = 0;
      ev.quietVel = Math.max(0, -ev.quietVel * 0.28);
    } else if (ev.quietPos >= 100) {
      ev.quietPos = 100;
      ev.quietVel = Math.min(0, -ev.quietVel * 0.28);
    }

    const maxLeft = Math.max(4, 96 - ev.quietZoneW);
    ev.quietZoneRetarget -= dt;
    if (ev.quietZoneRetarget <= 0 || Math.abs(ev.quietZoneTarget - ev.quietZonePos) < 4) {
      let nextTarget = 4 + rng() * (maxLeft - 4);
      for (let tries = 0; tries < 8; tries++) {
        if (Math.abs(nextTarget - ev.quietZonePos) >= 18) break;
        nextTarget = 4 + rng() * (maxLeft - 4);
      }
      if (Math.abs(nextTarget - ev.quietZonePos) < 18) {
        nextTarget = ev.quietZonePos < 48 ? maxLeft : 4;
      }
      ev.quietZoneTarget = Math.max(4, Math.min(maxLeft, nextTarget));
      ev.quietZoneRetarget = 1.25 + rng() * 1.15;
    }

    const dz = ev.quietZoneTarget - ev.quietZonePos;
    const desiredVel = Math.max(-cfg.zoneSpeed, Math.min(cfg.zoneSpeed, dz * 1.9));
    ev.quietZoneVel = (ev.quietZoneVel || 0) + (desiredVel - (ev.quietZoneVel || 0)) * Math.min(1, dt * cfg.zoneSmooth);
    ev.quietZonePos += ev.quietZoneVel * dt;

    if (ev.quietZonePos <= 4) {
      ev.quietZonePos = 4;
      ev.quietZoneVel = Math.abs(ev.quietZoneVel) * 0.35;
    } else if (ev.quietZonePos >= maxLeft) {
      ev.quietZonePos = maxLeft;
      ev.quietZoneVel = -Math.abs(ev.quietZoneVel) * 0.35;
    }

    const inZone = ev.quietPos >= ev.quietZonePos && ev.quietPos <= (ev.quietZonePos + ev.quietZoneW);
    if (inZone) {
      ev.progress = Math.min(100, ev.progress + cfg.fillRate * dt);
      ev.quietTick += dt;
      if (ev.quietTick >= 0.35) {
        ev.quietTick = 0;
        sound.playClick();
      }
    } else {
      ev.progress = Math.max(0, ev.progress - cfg.decayRate * dt);
    }

    const zoneEl = document.getElementById('evQuietZone');
    const needleEl = document.getElementById('evQuietNeedle');
    if (zoneEl) {
      zoneEl.style.left = `${ev.quietZonePos}%`;
      zoneEl.style.width = `${ev.quietZoneW}%`;
    }
    if (needleEl) {
      needleEl.style.left = `${ev.quietPos}%`;
      needleEl.classList.toggle('in-zone', inZone);
    }

    dom.evBarFill.style.width = `${ev.progress}%`;
    dom.evBarFill.style.background = inZone
      ? 'linear-gradient(90deg, #10b981, #34d399, #a3e635)'
      : 'linear-gradient(90deg, #38f2ff, #0ea5e9)';
    dom.evBarPct.textContent = `${Math.round(ev.progress)}%`;
    dom.evTimer.textContent = `Осталось: ${Math.max(0, ev.timeLeft).toFixed(1)} сек`;

    if (ev.progress >= 100) {
      state.quietCdTimer = cfg.cd;
      state.noise = Math.max(0, state.noise - cfg.noiseDrop);
      const evDur = evDurSec();
      closeEventModal();
      const mult = getScoreMultiplier();
      const gained = addScore(150);
      state.caps += 1;
      state.totalCapsEarned += 1;
      recordEventCompletion(true);
      logRunEvent('event_end', {
        evType: 'quiet',
        outcome: 'clear',
        misses: 0,
        basePts: 150,
        mult,
        pts: gained,
        caps: 1,
        noiseDrop: cfg.noiseDrop,
        evDur
      });
      sound.playAscension(false);
      showToast(`🤫 КУХНЯ СТИХЛА! -${cfg.noiseDrop}% ШУМА (+${gained}, +1 🪙)`, 'vhs');
      onPvpParry('quiet');
    } else if (ev.timeLeft <= 0) {
      state.quietCdTimer = 16;
      const evDur = evDurSec();
      closeEventModal();
      recordEventCompletion(false);
      logRunEvent('event_end', {
        evType: 'quiet',
        outcome: 'timeout',
        misses: 1,
        basePts: 0,
        mult: 1,
        pts: 0,
        caps: 0,
        evDur
      });
      addNoise(10);
      if (state.phase !== 'playing') return;
      sound.playFootstep();
      showToast('💥 ЗАДЕЛ КРУЖКУ В ТЕМНОТЕ! +10 ШУМА', 'danger');
    }
  }
}

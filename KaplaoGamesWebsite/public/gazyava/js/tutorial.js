/* ==========================================================================
   ИНТЕРАКТИВНОЕ ОБУЧЕНИЕ 2.0 («🎓 ОБУЧЕНИЕ») — ПРОЖЕКТОР, СЛОУ-МО И КУРС (TIER 3)
   ========================================================================== */
import { DRINKS } from './config.js';
import { state } from './state.js';
import { sound } from './audio.js';

let dom = null;
let showToast = () => {};
let tutVisualsVisible = false;

export const TUTORIAL_STEPS = [
  {
    id: 'gold_sip',
    targetSelector: '#bottleZone',
    actionId: 'golden_sip',
    pointerText: '👆 ЗАЖМИ И ОТПУСТИ',
    timeScale: 0.22,
    drinkingTimeScale: 0.62,
    title: '✨ ЗОЛОТАЯ ЗОНА',
    text: 'Зажми бутылку и отпусти, когда шкала «Газы в нос» дойдёт до жёлтой полосы (она двигается!). Заморозишь сушняк на 2с, получишь очки и 🪙, газы упадут в 0%, а у бутылки включится КД.',
    trigger: () => state.realElapsed >= 1.5
  },
  {
    id: 'drinks',
    targetSelector: '#drinkDock',
    actionId: 'drink_switch',
    pointerText: '👇 СМЕНИ НАПИТОК',
    timeScale: 0.25,
    title: '🏪 4 НАПИТКА И СВОЙ КД',
    text: 'КД у каждой бутылки свой — меняй напитки в Ларьке! Кола — база (+сахар). Минералка — 0 сахара, но шум и газы. Энергос — x1.5 очки и турбо-часы, но следи за Пульсом ❤️ (на 210 BPM улетишь в Астрал!). Выдохшаяся — 0 шума, но почти не спасает.',
    trigger: () => (state.tutorial.completed.includes('gold_sip') || state.realElapsed >= 14) && !state.tutorial.hasSwitchedDrink
  },
  {
    id: 'hrumka',
    targetSelector: '#hrumkaBtn',
    actionId: 'hrumka',
    pointerText: '👇 ХРУМКНИ!',
    timeScale: 0.24,
    title: '🥨 САХАРНЫЙ ДОЛГ И ХРУМКА',
    text: 'Сахар ускоряет сушняк, а на 100% вызовет Сахарный краш! Тапни Хрумку: она срежет -32% сахара и откроет на 4.5с оранжевое окно ИМБА-КОМБО (цена — +15 шума).',
    trigger: () => state.sugarDebt >= 22
  },
  {
    id: 'combo_sip',
    targetSelector: '#bottleZone',
    actionId: 'golden_sip',
    pointerText: '⚡ ЛОВИ ЗОЛОТО!',
    urgent: true,
    timeScale: 0.22,
    drinkingTimeScale: 0.62,
    title: '⚡ ИМБА-КОМБО!',
    text: 'Пока горит оранжевая полоса Хрумки — поймай Золотой глоток! Получишь ИМБА-КОМБО: сразу +250 очков и +3 🪙!',
    trigger: () => state.comboWindowTimer > 1.2 && state.combos === 0 && state.tutorial.completed.includes('hrumka'),
    cancelIf: () => state.comboWindowTimer <= 0
  },
  {
    id: 'freezer',
    targetSelector: '#freezerBtn',
    actionId: 'freezer',
    pointerText: '👇 ОСТУДИ!',
    timeScale: 0.24,
    title: '❄️ МОРОЗИЛКА И ТЕМПЕРАТУРА',
    text: 'Тёплая газява хуже сбивает сушняк и сужает Золотую зону! Включи Морозилку, чтобы остудить бутылку, и выключи до 0°C — иначе она превратится в ледяную глыбу!',
    trigger: () => {
      const b = state.bottles[state.activeDrink];
      return Boolean(b && b.temp >= 11.5 && b.frozenTaps === 0);
    }
  },
  {
    id: 'ice_break',
    targetSelector: '#bottleZone',
    actionId: 'ice_break',
    pointerText: '👇 ТАПАЙ x3!',
    urgent: true,
    timeScale: 0.24,
    title: '🧊 ЛЕДЯНАЯ ГЛЫБА!',
    text: 'Передержал в морозилке! Быстро тапни по бутылке 3 раза, чтобы расколоть лёд (каждый удар добавляет +9 шума).',
    trigger: () => {
      const b = state.bottles[state.activeDrink];
      return Boolean(b && b.frozenTaps > 0);
    },
    cancelIf: () => {
      const b = state.bottles[state.activeDrink];
      return !b || b.frozenTaps <= 0;
    }
  },
  {
    id: 'shop',
    targetSelector: '#shopBtn',
    actionId: 'shop',
    pointerText: '👇 ОТКРОЙ СХРОН',
    timeScale: 0.25,
    title: '🛒 НОЧНОЙ СХРОН',
    text: 'Есть крышечки 🪙! В Схроне лежат постоянные апгрейды на всю ночь (Шерстяные носки, Орлиный глаз, Инсулиновый щит, Крио-термос и др.) + Мятная жвачка!',
    trigger: () => state.caps >= 5 && state.realElapsed >= 14
  },
  {
    id: 'burp',
    targetSelector: '#burpBtn',
    actionId: 'burp_vent',
    pointerText: '👇 ЗАЖМИ ПОДУШКУ',
    timeScale: 0.24,
    title: '💨 ГАЗЫ РАСПИРАЮТ',
    text: 'Зажми «В подушку», чтобы тихо стравить газ! Если дойдёт до 100%, бахнет Мега-отрыжка (+45 шума на всю девятиэтажку!).',
    trigger: () => state.burp >= 42
  },
  {
    id: 'quiet',
    targetSelector: '#quietBtn',
    actionId: 'quiet',
    pointerText: '👇 СБЕЙ ШУМ!',
    timeScale: 0.24,
    title: '🤫 БАЛАНСИР ТИШИНЫ (Q)',
    text: 'Шум растёт! Нажми «🤫 -ШУМ» (или Q), чтобы запустить мини-игру: удержи бегунок в зелёной зоне и сбрось -32% шума (+150 очков и +1 🪙).',
    trigger: () => state.noise >= 36 && state.quietCdTimer <= 0
  },
  {
    id: 'shake',
    targetSelector: '#shakeBtn',
    actionId: 'shake',
    pointerText: '👇 ВСТРЯХНИ!',
    timeScale: 0.24,
    title: '🫧 ГАЗЯВА ВЫДЫХАЕТСЯ',
    text: 'Пузырьки уходят! Тапни «Встряхнуть», чтобы вернуть +28% газов (осторожно: следующие 4.5с пена пойдёт быстрее!).',
    trigger: () => {
      const d = DRINKS[state.activeDrink];
      const b = state.bottles[state.activeDrink];
      const el = typeof document !== 'undefined' ? document.getElementById('shakeBtn') : null;
      return Boolean(
        d && d.canAscend && b && b.carb <= 66 && b.frozenTaps === 0 && !state.freezerActive &&
        el && el.classList.contains('visible')
      );
    },
    cancelIf: () => {
      const d = DRINKS[state.activeDrink];
      const b = state.bottles[state.activeDrink];
      return !d || !d.canAscend || !b || b.carb >= 70 || b.frozenTaps > 0 || state.freezerActive;
    }
  },
  {
    id: 'toilet',
    targetSelector: '#toiletBtn',
    actionId: 'toilet',
    pointerText: '👇 В ТУАЛЕТ!',
    timeScale: 0.24,
    title: '🚽 КЛАПАН ПОЛНЫЙ',
    text: 'При полном клапане (75%+) начинают дрожать руки и дрейфует Золотая зона! Сгоняй в туалет по стелсу, пока не сорвало.',
    trigger: () => state.bladder >= 42
  },
  {
    id: 'sugar_crash',
    targetSelector: '#hrumkaBtn',
    actionId: 'hrumka',
    pointerText: '🚨 СБЕЙ КРАШ!',
    urgent: true,
    timeScale: 0.22,
    title: '🍬 САХАРНЫЙ КРАШ (100%)!',
    text: 'Сладкие напитки ослабли и больше не морозят сушняк на Золоте, а пульс и шум растут каждые 4с! Срочно сбей сахар Хрумкой до ≤75% или перейди на Минералку!',
    trigger: () => Boolean(state.sugarCrash),
    cancelIf: () => !state.sugarCrash
  }
];

function hideSpotlightOnly() {
  if (dom) {
    if (dom.tutSpotlightRing) {
      dom.tutSpotlightRing.style.display = 'none';
      dom.tutSpotlightRing.classList.remove('is-holding-hide');
    }
    if (dom.tutPointerBadge) {
      dom.tutPointerBadge.style.display = 'none';
      dom.tutPointerBadge.classList.remove('is-holding-hide');
    }
  }
}

export function hideTutorialVisuals() {
  if (!tutVisualsVisible) return;
  tutVisualsVisible = false;
  if (dom) {
    if (dom.tutCoach) {
      dom.tutCoach.style.display = 'none';
      dom.tutCoach.classList.remove('is-holding-dim');
    }
    if (dom.tutSpotlightRing) {
      dom.tutSpotlightRing.style.display = 'none';
      dom.tutSpotlightRing.classList.remove('is-holding-hide');
    }
    if (dom.tutPointerBadge) {
      dom.tutPointerBadge.style.display = 'none';
      dom.tutPointerBadge.classList.remove('is-holding-hide');
    }
  }
  document.querySelectorAll('.tut-highlight').forEach((el) => {
    el.classList.remove('tut-highlight');
  });
}

function syncSpotlightPosition() {
  const step = state.tutorial.activeStep;
  if (!step || !dom) return false;

  const targetEl = document.querySelector(step.targetSelector);
  if (!targetEl) {
    hideSpotlightOnly();
    return false;
  }

  const rect = targetEl.getBoundingClientRect();
  if (rect.width < 4 || rect.height < 4) {
    hideSpotlightOnly();
    return false;
  }

  if (!targetEl.classList.contains('tut-highlight')) {
    document.querySelectorAll('.tut-highlight').forEach((el) => el.classList.remove('tut-highlight'));
    targetEl.classList.add('tut-highlight');
  }

  const isHoldingGoldenSip = Boolean(step.actionId === 'golden_sip' && state.isDrinking);
  tutVisualsVisible = true;

  if (dom.tutSpotlightRing) {
    const pad = 4;
    dom.tutSpotlightRing.style.display = 'block';
    dom.tutSpotlightRing.style.left = `${Math.max(0, rect.left - pad)}px`;
    dom.tutSpotlightRing.style.top = `${Math.max(0, rect.top - pad)}px`;
    dom.tutSpotlightRing.style.width = `${rect.width + pad * 2}px`;
    dom.tutSpotlightRing.style.height = `${rect.height + pad * 2}px`;
    dom.tutSpotlightRing.classList.toggle('is-holding-hide', isHoldingGoldenSip);
  }

  if (dom.tutPointerBadge) {
    const placedAbove = rect.top > 56;
    const rawCx = rect.left + rect.width / 2;
    const clampedCx = Math.max(64, Math.min(window.innerWidth - 64, rawCx));
    const badgeTop = placedAbove ? (rect.top - 32) : (rect.bottom + 8);

    let label = step.pointerText || '👇 ЖМИ!';
    if (!placedAbove && label.startsWith('👇')) {
      label = '👆' + label.slice(2);
    }

    dom.tutPointerBadge.textContent = label;
    dom.tutPointerBadge.style.display = 'block';
    dom.tutPointerBadge.style.left = `${clampedCx}px`;
    dom.tutPointerBadge.style.top = `${Math.max(4, Math.min(window.innerHeight - 30, badgeTop))}px`;
    dom.tutPointerBadge.classList.toggle('is-holding-hide', isHoldingGoldenSip);
  }

  if (dom.tutCoach) {
    dom.tutCoach.style.display = 'block';
    const targetCenterY = rect.top + rect.height / 2;
    const placeBottom = step.actionId === 'golden_sip' || targetCenterY < window.innerHeight * 0.48;
    dom.tutCoach.classList.toggle('pos-bottom', placeBottom);
    dom.tutCoach.classList.toggle('pos-top', !placeBottom);
    dom.tutCoach.classList.toggle('is-holding-dim', isHoldingGoldenSip);
  }

  return true;
}

export function initTutorial(deps) {
  dom = deps.dom;
  showToast = deps.showToast || (() => {});

  if (dom.tutCoachSkip) {
    dom.tutCoachSkip.addEventListener('click', (e) => {
      e.stopPropagation();
      skipActiveTutorialStep();
    });
  }
  if (dom.tutCoachNext) {
    dom.tutCoachNext.addEventListener('click', (e) => {
      e.stopPropagation();
      skipActiveTutorialStep();
    });
  }
  if (dom.tutCoachDisableAll) {
    dom.tutCoachDisableAll.addEventListener('click', (e) => {
      e.stopPropagation();
      disableAllTutorialSteps();
    });
  }
}

export function resetTutorial() {
  state.tutorial.enabled = true;
  state.tutorial.disabledAll = false;
  state.tutorial.activeStep = null;
  state.tutorial.completed = [];
  state.tutorial.seenEvents = [];
  state.tutorial.cooldown = 0.8;
  state.tutorial.elapsedSinceHint = 0;
  state.tutorial.hasSwitchedDrink = false;
  state.timeScale = 1.0;

  hideTutorialVisuals();
}

function activateStep(step) {
  state.tutorial.activeStep = step;
  state.tutorial.elapsedSinceHint = 0;

  if (dom && dom.tutCoach) {
    if (dom.tutCoachTitle) dom.tutCoachTitle.textContent = step.title;
    if (dom.tutCoachText) dom.tutCoachText.textContent = step.text;
    if (dom.tutCoachProgress) {
      const idx = TUTORIAL_STEPS.indexOf(step);
      dom.tutCoachProgress.textContent = `Шаг ${Math.max(1, idx + 1)}/${TUTORIAL_STEPS.length}`;
    }
    dom.tutCoach.style.display = 'block';
    tutVisualsVisible = true;
  }

  document.querySelectorAll('.tut-highlight').forEach((el) => {
    el.classList.remove('tut-highlight');
  });

  const targetEl = document.querySelector(step.targetSelector);
  if (targetEl) {
    targetEl.classList.add('tut-highlight');
    tutVisualsVisible = true;
  }

  syncSpotlightPosition();
}

function completeStep(stepId, showSuccessToast = true) {
  if (!state.tutorial.completed.includes(stepId)) {
    state.tutorial.completed.push(stepId);
  }
  state.tutorial.activeStep = null;
  state.tutorial.cooldown = stepId === 'hrumka' ? 0.35 : 3.2;
  state.tutorial.elapsedSinceHint = 0;

  hideTutorialVisuals();

  if (showSuccessToast) {
    sound.unlock();
    sound.playClick();
    showToast('✅ ПОНЯЛ, ВАСЬ!', 'vhs');
  }
}

function dismissTemporaryStep() {
  state.tutorial.activeStep = null;
  state.tutorial.cooldown = 1.0;
  state.tutorial.elapsedSinceHint = 0;
  hideTutorialVisuals();
}

export function skipActiveTutorialStep() {
  if (!state.tutorial.activeStep) return;
  const stepId = state.tutorial.activeStep.id;
  completeStep(stepId, false);
  sound.unlock();
  sound.playClick();
}

export function disableAllTutorialSteps() {
  state.tutorial.disabledAll = true;
  state.tutorial.enabled = false;
  state.tutorial.activeStep = null;
  state.tutorial.elapsedSinceHint = 0;
  state.timeScale = 1.0;
  hideTutorialVisuals();
  sound.unlock();
  sound.playClick();
  showToast('🎓 ОБУЧЕНИЕ ОТКЛЮЧЕНО НА ЭТУ НОЧЬ', 'info');
}

export function notifyTutorialAction(actionId) {
  if (!state.tutorial.enabled || state.tutorial.disabledAll || !state.tutorial.activeStep) return;
  if (state.tutorial.activeStep.actionId === actionId) {
    completeStep(state.tutorial.activeStep.id, true);
  }
}

export function updateTutorial(dtReal) {
  if (state.phase !== 'playing' || !state.tutorial.enabled || state.tutorial.disabledAll) {
    hideTutorialVisuals();
    if (state.phase === 'playing' && state.timeScale < 1.0) {
      state.timeScale += (1.0 - state.timeScale) * Math.min(1, dtReal * 7.5);
      if (Math.abs(state.timeScale - 1.0) < 0.01) state.timeScale = 1.0;
    }
    return;
  }

  if (state.ev.active || state.shopOpen) {
    hideTutorialVisuals();
    state.timeScale = 1.0;
    return;
  }

  if (state.tutorial.activeStep) {
    const step = state.tutorial.activeStep;

    if (step.cancelIf && step.cancelIf()) {
      dismissTemporaryStep();
      return;
    }

    state.tutorial.elapsedSinceHint += dtReal;
    const synced = syncSpotlightPosition();

    // Если временная цель пропала с экрана, не рисуем 0x0 прожектор и мягко закрываем шаг
    if (!synced && step.cancelIf && state.tutorial.elapsedSinceHint > 0.2) {
      dismissTemporaryStep();
      return;
    }

    const baseScale = step.timeScale || 0.24;
    const targetScale = (step.actionId === 'golden_sip' && state.isDrinking)
      ? (step.drinkingTimeScale || 0.62)
      : baseScale;
    state.timeScale += (targetScale - state.timeScale) * Math.min(1, dtReal * 7.5);

    // Запасной авто-выход для первого шага, если игрок долго стоит без действий
    if (step.id === 'gold_sip' && !state.isDrinking && state.tutorial.elapsedSinceHint >= 26) {
      completeStep(step.id, false);
      return;
    }
  } else {
    if (state.timeScale < 1.0) {
      state.timeScale += (1.0 - state.timeScale) * Math.min(1, dtReal * 7.5);
      if (Math.abs(state.timeScale - 1.0) < 0.01) {
        state.timeScale = 1.0;
      }
    }

    if (state.tutorial.cooldown > 0) {
      state.tutorial.cooldown = Math.max(0, state.tutorial.cooldown - dtReal);
    }

    for (let i = 0; i < TUTORIAL_STEPS.length; i++) {
      const s = TUTORIAL_STEPS[i];
      if (state.tutorial.completed.includes(s.id)) continue;
      if (state.tutorial.cooldown > 0 && (!s.urgent || state.tutorial.cooldown > 2.8)) continue;
      if (s.trigger()) {
        activateStep(s);
        break;
      }
    }
  }
}

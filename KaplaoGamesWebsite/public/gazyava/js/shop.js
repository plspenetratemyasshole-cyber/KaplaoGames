/* ==========================================================================
   МАГАЗИН НОЧНОГО СХРОНА (TIER 3: ПОСТОЯННЫЕ АПГРЕЙДЫ И ЖВАЧКА ПАТЧА 4.0)
   ========================================================================== */
import { SHOP_ITEMS, PVP_SHOP_ITEMS, DRINKS } from './config.js';
import { state } from './state.js';
import { sound } from './audio.js';
import { spawnParticles } from './particles.js';
import { logRunEvent } from './runlog.js';

let dom = null;
let showToast = () => {};
let addNoise = () => {};
let stopDrinking = () => {};
let stopVentingBurp = () => {};
let applyBottleVisuals = () => {};
let notifyTutorialAction = () => {};
let rollAllGoldenZones = () => {};
let onPvpAttack = () => {};

function blurActiveButton() {
  if (document.activeElement && document.activeElement.tagName === 'BUTTON') {
    document.activeElement.blur();
  }
}

function getActiveShopItems() {
  if (state.pvp && state.pvp.active && state.pvp.variant === 'dirty' && state.pvp.opponent && state.pvp.opponent.alive) {
    return [...PVP_SHOP_ITEMS, ...SHOP_ITEMS];
  }
  return SHOP_ITEMS;
}

function getShopItemCost(item, lvl = 0) {
  let cost = item.consumable ? item.costs[0] : item.costs[lvl];
  if (item.pvpOnly && state.pvpPerk === 'saboteur') {
    cost = Math.max(1, cost - 1);
  }
  return cost;
}

export function initShop(deps) {
  dom = deps.dom;
  showToast = deps.showToast || (() => {});
  addNoise = deps.addNoise || (() => {});
  stopDrinking = deps.stopDrinking || (() => {});
  stopVentingBurp = deps.stopVentingBurp || (() => {});
  applyBottleVisuals = deps.applyBottleVisuals || (() => {});
  notifyTutorialAction = deps.notifyTutorialAction || (() => {});
  rollAllGoldenZones = deps.rollAllGoldenZones || deps.rollNextGoldenZone || (() => {});
  onPvpAttack = deps.onPvpAttack || (() => {});

  if (dom.shopBtn) {
    dom.shopBtn.addEventListener('click', openShopModal);
  }
  if (dom.closeShopBtn) {
    dom.closeShopBtn.addEventListener('click', closeShopModal);
  }
  if (dom.shopOkBtn) {
    dom.shopOkBtn.addEventListener('click', closeShopModal);
  }
}

export function canAffordAnyItem() {
  return getActiveShopItems().some((item) => {
    if (item.consumable) {
      return state.caps >= getShopItemCost(item, 0);
    }
    const lvl = (state.upgrades && state.upgrades[item.id]) || 0;
    if (lvl >= item.maxLevel) return false;
    const cost = getShopItemCost(item, lvl);
    return state.caps >= cost;
  });
}

export function openShopModal() {
  blurActiveButton();
  if (state.phase !== 'playing' || state.ev.active || (state.pvp && state.pvp.spectating)) return;
  sound.unlock();
  sound.playClick();

  state.shopOpen = true;
  notifyTutorialAction('shop');
  logRunEvent('shop_open', { caps: state.caps });

  // Безопасная остановка всех активных действий
  stopDrinking(false);
  stopVentingBurp();
  if (state.freezerActive) {
    state.freezerActive = false;
    sound.stopFreezerHum();
  }

  renderShopItems();
  dom.shopModal.classList.add('open');
}

export function closeShopModal() {
  if (!state.shopOpen) return;
  blurActiveButton();
  sound.unlock();
  sound.playClick();
  logRunEvent('shop_close', { caps: state.caps });
  state.shopOpen = false;
  dom.shopModal.classList.remove('open');
}

export function renderShopItems() {
  if (!dom || !dom.shopList) return;

  if (dom.shopCapsVal) {
    dom.shopCapsVal.textContent = String(state.caps);
  }

  dom.shopList.innerHTML = '';

  getActiveShopItems().forEach((item) => {
    let lvlBadge = '';
    let cost = 0;
    let isMaxed = false;
    let canBuy = false;
    let btnText = '';

    if (item.pvpOnly) {
      lvlBadge = '⚔️ ПАКОСТЬ';
      cost = getShopItemCost(item, 0);
      canBuy = state.caps >= cost;
      btnText = `${cost} 🪙`;
    } else if (item.consumable) {
      lvlBadge = 'РАЗОВАЯ';
      cost = getShopItemCost(item, 0);
      canBuy = state.caps >= cost;
      btnText = `${cost} 🪙`;
    } else {
      const lvl = (state.upgrades && state.upgrades[item.id]) || 0;
      isMaxed = lvl >= item.maxLevel;
      if (isMaxed) {
        lvlBadge = '✅ МАКС';
        canBuy = false;
        btnText = 'МАКС';
      } else {
        lvlBadge = item.maxLevel === 1 ? `Ур. ${lvl}/1` : `Ур. ${lvl}/${item.maxLevel}`;
        cost = getShopItemCost(item, lvl);
        canBuy = state.caps >= cost;
        btnText = `${cost} 🪙`;
      }
    }

    const card = document.createElement('div');
    card.className = `shop-item ${isMaxed ? 'locked' : (canBuy ? 'affordable' : 'locked')}${item.pvpOnly ? ' pvp-sabotage' : ''}`;
    const badgeClass = item.pvpOnly ? 'stat-pill pvp-badge-pill' : 'stat-pill';

    card.innerHTML = `
      <div class="shop-item-left">
        <span class="shop-item-emoji">${item.emoji}</span>
        <div class="shop-item-info">
          <div class="shop-item-name">${item.name} <span class="${badgeClass}" style="display:inline-block; font-size:0.56rem; padding:1px 5px; margin-left:4px;">${lvlBadge}</span></div>
          <div class="shop-item-desc">${item.desc}</div>
        </div>
      </div>
      <button class="shop-buy-btn ${isMaxed ? 'disabled' : (canBuy ? 'active' : 'disabled')}" type="button" data-id="${item.id}" ${isMaxed ? 'disabled' : ''}>
        ${btnText}
      </button>
    `;

    const btn = card.querySelector('.shop-buy-btn');
    if (!isMaxed) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        buyShopItem(item.id);
      });
    }

    dom.shopList.appendChild(card);
  });
}

export function buyShopItem(itemId) {
  if (state.phase !== 'playing' || (state.pvp && state.pvp.spectating)) return;
  const item = getActiveShopItems().find((it) => it.id === itemId);
  if (!item) return;

  let cost = 0;
  let lvl = 0;

  if (item.consumable) {
    cost = getShopItemCost(item, 0);
  } else {
    lvl = (state.upgrades && state.upgrades[item.id]) || 0;
    if (lvl >= item.maxLevel) {
      showToast('УЖЕ МАКСИМАЛЬНЫЙ УРОВЕНЬ, ВАСЬ!', 'info');
      return;
    }
    cost = getShopItemCost(item, lvl);
  }

  if (state.caps < cost) {
    sound.unlock();
    sound.playSadTrombone();
    showToast('🪙 НЕ ХВАТАЕТ КРЫШЕЧЕК, ВАСЬ!', 'danger');
    return;
  }

  state.caps -= cost;
  state.shopPurchases = (state.shopPurchases || 0) + 1;
  sound.unlock();
  sound.playBuy();

  const b = state.bottles[state.activeDrink];
  const d = DRINKS[state.activeDrink];
  const rect = dom.bottleWrap ? dom.bottleWrap.getBoundingClientRect() : null;
  const cx = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
  const cy = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;

  if (item.id === 'socks') {
    const newLvl = (state.upgrades.socks || 0) + 1;
    state.upgrades.socks = newLvl;
    const noisePct = newLvl >= 3 ? 50 : (newLvl === 2 ? 35 : 20);
    const decayPct = newLvl >= 3 ? 40 : (newLvl === 2 ? 28 : 15);
    spawnParticles('crumb', cx, cy, 14);
    showToast(`🔇 ШЕРСТЯНЫЕ НОСКИ УР.${newLvl}! ШУМ -${noisePct}%, ЗАТУХАНИЕ +${decayPct}%!`, 'vhs');
  } else if (item.id === 'eagle') {
    state.upgrades.eagle = (state.upgrades.eagle || 0) + 1;
    rollAllGoldenZones();
    spawnParticles('gold', cx, cy, 18);
    showToast(`🎯 ОРЛИНЫЙ ГЛАЗ УР.${state.upgrades.eagle}! ЗОЛОТАЯ ЗОНА РАСШИРЕНА!`, 'gold');
  } else if (item.id === 'insulin') {
    const newLvl = (state.upgrades.insulin || 0) + 1;
    state.upgrades.insulin = newLvl;
    const drop = newLvl === 1 ? 35 : 50;
    state.sugarDebt = Math.max(0, state.sugarDebt - drop);
    if (state.sugarCrash && state.sugarDebt <= 75) {
      state.sugarCrash = false;
      state.sugarCrashTick = 0;
      logRunEvent('sugar_crash_end', { sugar: Math.round(state.sugarDebt) });
      rollAllGoldenZones();
    }
    spawnParticles('gold', cx, cy, 16);
    showToast(`🛡️ ИНСУЛИНОВЫЙ ЩИТ УР.${newLvl}! ДОЛГ -${drop}%, САХАР СРЕЗАН!`, 'vhs');
  } else if (item.id === 'camel') {
    state.upgrades.camel = 1;
    state.bladder = 0;
    spawnParticles('ice', cx, cy, 16);
    showToast('🐪 ВЕРБЛЮЖИЙ КЛАПАН! БАК 0%, НАПОЛНЕНИЕ -75%!', 'info');
  } else if (item.id === 'thermos') {
    state.upgrades.thermos = 1;
    Object.keys(state.bottles).forEach((k) => {
      if (k === 'flat') return;
      state.bottles[k].temp = 3;
      state.bottles[k].frozenTaps = 0;
      state.bottles[k].carb = 100;
    });
    spawnParticles('ice', cx, cy, 20);
    showToast('🧊 КРИО-ТЕРМОС! 3°C, 100% ГАЗОВ, МЕДЛЕННЫЙ НАГРЕВ!', 'info');
  } else if (item.id === 'crunch_master') {
    state.upgrades.crunch_master = (state.upgrades.crunch_master || 0) + 1;
    spawnParticles('crumb', cx, cy, 18);
    showToast(`🥨 ХРУСТ-МАСТЕР УР.${state.upgrades.crunch_master}! ТИХИЙ ХРУСТ И МОЩНОЕ КОМБО!`, 'crunch');
  } else if (item.id === 'cardio') {
    state.upgrades.cardio = (state.upgrades.cardio || 0) + 1;
    spawnParticles('gold', cx, cy, 16);
    showToast(`❤️ КАРДИО-ВАЛИДОЛ УР.${state.upgrades.cardio}! ПУЛЬС ПОД КОНТРОЛЕМ!`, 'vhs');
  } else if (item.id === 'mint') {
    state.mintTimer = 10.0;
    state.dragonBreathCharges = (state.dragonBreathCharges || 0) + 1;
    spawnParticles('dragon', cx, cy, 24);
    showToast('🍬 МЯТА ЗАМОРОЗИЛА СУШНЯК НА 10с! ЗАРЯЖЕН ДРАКОН (+320, +3 🪙)!', 'gold');
  } else if (item.id === 'pvp_heat') {
    spawnParticles('gold', cx, cy, 18);
    onPvpAttack('heat_wave', false, true);
  } else if (item.id === 'pvp_fridge') {
    spawnParticles('ice', cx, cy, 18);
    onPvpAttack('fridge_sabotage', false, true);
  }

  logRunEvent('shop_buy', {
    item: item.id,
    level: item.consumable ? 1 : state.upgrades[item.id],
    cost,
    capsAfter: state.caps
  });

  applyBottleVisuals();
  renderShopItems();
}

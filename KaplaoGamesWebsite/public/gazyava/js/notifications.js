/* ==========================================================================
   ФЕЙКОВЫЕ НОЧНЫЕ PUSH-УВЕДОМЛЕНИЯ ВАСЯ (TIER 3)
   ========================================================================== */
import { PHONE_NOTIFICATIONS } from './config.js';
import { sound } from './audio.js';
import { state } from './state.js';
import { logRunEvent } from './runlog.js';

let dom = null;
let showToast = () => {};
let addScore = (pts) => pts;
let rng = Math.random;
let notifTimeout = null;
let notifIdx = 0;

export function initNotifications(deps) {
  dom = deps.dom;
  showToast = deps.showToast || (() => {});
  addScore = deps.addScore || ((pts) => { state.score += pts; return pts; });
  rng = deps.rng || Math.random;

  if (dom.phonePush) {
    dom.phonePush.addEventListener('click', () => {
      dismissNotification(true);
    });
  }
}

export function pushPhoneNotif(sender, appIcon, text) {
  if (!dom || !dom.phonePush) return;
  sound.unlock();
  sound.playPhonePing();

  if (notifTimeout) {
    clearTimeout(notifTimeout);
    notifTimeout = null;
  }

  if (dom.pushIcon) dom.pushIcon.textContent = appIcon || '💬';
  if (dom.pushSender) dom.pushSender.textContent = sender || 'Неизвестный';
  if (dom.pushText) dom.pushText.textContent = text || '...';

  dom.phonePush.classList.add('visible');

  notifTimeout = setTimeout(() => {
    dismissNotification(false);
  }, 4600);
}

export function dismissNotification(byUser = false) {
  if (!dom || !dom.phonePush) return;
  if (notifTimeout) {
    clearTimeout(notifTimeout);
    notifTimeout = null;
  }

  dom.phonePush.classList.remove('visible');

  if (byUser && state.phase === 'playing' && !(state.pvp && state.pvp.spectating)) {
    sound.unlock();
    sound.playClick();
    let mult = 1.0;
    if (state.energyTurboTimer > 0) mult *= 1.5;
    if (Boolean(state.mode && (state.mode.id === 'hardcore' || state.mode.isHardcore))) mult *= 1.2;
    mult = Number(mult.toFixed(2));
    const gained = addScore(15);
    logRunEvent('push_dismiss', { basePts: 15, mult, pts: gained });
    showToast(`📱 СМАХНУЛ УВЕДОМЛЕНИЕ (+${gained} ОЧКОВ)`, 'info');
  }
}

export function updateNotifications(dt) {
  if (state.phase !== 'playing' || state.ev.active || state.shopOpen || (state.pvp && state.pvp.spectating)) return;

  state.lastNotifTimer += dt;
  if (state.lastNotifTimer >= state.nextNotifAt) {
    state.lastNotifTimer = 0;
    state.nextNotifAt = 24 + rng() * 14; // каждые 24..38 секунд

    const pool = PHONE_NOTIFICATIONS;
    const item = pool[notifIdx % pool.length];
    notifIdx++;

    pushPhoneNotif(item.sender, item.icon, item.text);
  }
}

/* ==========================================================================
   ОБНОВЛЕНИЕ DOM, РЕКОРДЫ, ТОСТЫ, АЛЬБОМ И КАРТОЧКА РЕЗУЛЬТАТА (ПАТЧ 4.0)
   ========================================================================== */
import { DRINKS, ENDINGS, HRUMKA_FLAVORS, ACTS, GAME_VERSION, CHANGELOG, PVP_PERKS } from './config.js';
import { records, loadLastSeenVersion, saveLastSeenVersion } from './storage.js';
import { sound } from './audio.js';
import { svgBubbleNodes } from './particles.js';
import { state, formatGameTime, getCurrentAct } from './state.js';
import { canAffordAnyItem } from './shop.js';

export const dom = {};
let lastBuffHtml = '';

export function initDom() {
  Object.assign(dom, {
    app: document.getElementById('app'),
    fxCanvas: document.getElementById('fxCanvas'),
    fxDesert: document.getElementById('fxDesert'),
    fxAscension: document.getElementById('fxAscension'),
    fxHeartbeat: document.getElementById('fxHeartbeat'),
    fxStun: document.getElementById('fxStun'),
    stunFill: document.getElementById('stunFill'),
    fxBlackout: document.getElementById('fxBlackout'),
    fxDawn: document.getElementById('fxDawn'),
    fxSugarCrash: document.getElementById('fxSugarCrash'),
    toastLayer: document.getElementById('toastLayer'),
    copyBanner: document.getElementById('copyBanner'),
    actBanner: document.getElementById('actBanner'),

    // Phone push notification
    phonePush: document.getElementById('phonePush'),
    pushIcon: document.getElementById('pushIcon'),
    pushSender: document.getElementById('pushSender'),
    pushText: document.getElementById('pushText'),

    clockVal: document.getElementById('clockVal'),
    clockMeta: document.getElementById('clockMeta'),
    scorePill: document.getElementById('scorePill'),
    pulsePill: document.getElementById('pulsePill'),
    capsPill: document.getElementById('capsPill'),
    progressCounters: document.getElementById('progressCounters'),
    shopBtn: document.getElementById('shopBtn'),
    shopBadge: document.getElementById('shopBadge'),
    muteBtn: document.getElementById('muteBtn'),
    nightBarFill: document.getElementById('nightBarFill'),
    memeTicker: document.getElementById('memeTicker'),
    pvpOppBar: document.getElementById('pvpOppBar'),
    pvpOppNick: document.getElementById('pvpOppNick'),
    pvpOppThirst: document.getElementById('pvpOppThirst'),
    pvpOppNoise: document.getElementById('pvpOppNoise'),
    pvpOppScore: document.getElementById('pvpOppScore'),
    pvpOppStatus: document.getElementById('pvpOppStatus'),
    pvpChaseText: document.getElementById('pvpChaseText'),
    pvpAttackAlert: document.getElementById('pvpAttackAlert'),
    eventRadar: document.getElementById('eventRadar'),
    pvpSpectatorPanel: document.getElementById('pvpSpectatorPanel'),
    specOppNick: document.getElementById('specOppNick'),
    specChaseText: document.getElementById('specChaseText'),
    specChaseFill: document.getElementById('specChaseFill'),
    specOppClock: document.getElementById('specOppClock'),
    specOppDrink: document.getElementById('specOppDrink'),
    specOppStatus: document.getElementById('specOppStatus'),
    specOppThirst: document.getElementById('specOppThirst'),
    specOppNoise: document.getElementById('specOppNoise'),
    specOppSugarChip: document.getElementById('specOppSugarChip'),
    specOppSugar: document.getElementById('specOppSugar'),
    specOppPulseChip: document.getElementById('specOppPulseChip'),
    specOppPulse: document.getElementById('specOppPulse'),
    pvpSurrenderBtn: document.getElementById('pvpSurrenderBtn'),

    // Шкалы
    thirstVal: document.getElementById('thirstVal'),
    thirstFill: document.getElementById('thirstFill'),
    thirstFreezeTag: document.getElementById('thirstFreezeTag'),
    fizzVal: document.getElementById('fizzVal'),
    fizzFill: document.getElementById('fizzFill'),
    goldTag: document.getElementById('goldTag'),
    goldenZone: document.getElementById('goldenZone'),
    goldenCore: document.getElementById('goldenCore'),
    goldenLabel: document.getElementById('goldenLabel'),
    sugarVal: document.getElementById('sugarVal'),
    sugarFill: document.getElementById('sugarFill'),
    sugarTitle: document.getElementById('sugarTitle'),
    noiseVal: document.getElementById('noiseVal'),
    noiseFill: document.getElementById('noiseFill'),
    carbVal: document.getElementById('carbVal'),
    carbFill: document.getElementById('carbFill'),

    // Арена и бутылка
    bottleZone: document.getElementById('bottleZone'),
    bottleWrap: document.getElementById('bottleWrap'),
    holdHint: document.getElementById('holdHint'),
    quietBtn: document.getElementById('quietBtn'),
    tempPill: document.getElementById('tempPill'),
    shakeBtn: document.getElementById('shakeBtn'),
    coldMeterFill: document.getElementById('coldMeterFill'),
    fridgeAura: document.getElementById('fridgeAura'),
    coldAura: document.getElementById('coldAura'),
    frostCoat: document.getElementById('frostCoat'),
    condensation: document.getElementById('condensation'),
    heatWaves: document.getElementById('heatWaves'),
    iceBlock: document.getElementById('iceBlock'),
    iceLabel: document.getElementById('iceLabel'),
    iceCrack1: document.getElementById('iceCrack1'),
    iceCrack2: document.getElementById('iceCrack2'),

    liqTop: document.getElementById('liqTop'),
    liqBot: document.getElementById('liqBot'),
    liquidWave: document.getElementById('liquidWave'),
    liquidFoam: document.getElementById('liquidFoam'),
    labelRect: document.getElementById('labelRect'),
    capRect: document.getElementById('capRect'),
    labelTitle: document.getElementById('labelTitle'),
    labelSub: document.getElementById('labelSub'),
    svgBubbles: document.getElementById('svgBubbles'),
    activeDrinkName: document.getElementById('activeDrinkName'),

    // Боковые кнопки
    hrumkaBtn: document.getElementById('hrumkaBtn'),
    hrumkaFlavor: document.getElementById('hrumkaFlavor'),
    comboMeterFill: document.getElementById('comboMeterFill'),
    burpBtn: document.getElementById('burpBtn'),
    burpVal: document.getElementById('burpVal'),
    burpMeterFill: document.getElementById('burpMeterFill'),
    freezerBtn: document.getElementById('freezerBtn'),
    freezerSub: document.getElementById('freezerSub'),
    toiletBtn: document.getElementById('toiletBtn'),
    toiletVal: document.getElementById('toiletVal'),
    toiletMeterFill: document.getElementById('toiletMeterFill'),
    buffsRow: document.getElementById('buffsRow'),

    drinkDock: document.getElementById('drinkDock'),
    drinkCards: Array.from(document.querySelectorAll('.drink-card')),
    energyCard: document.querySelector('.drink-card[data-drink="energy"]'),

    // Ивенты
    eventModal: document.getElementById('eventModal'),
    eventCard: document.getElementById('eventCard'),
    evTutOverlay: document.getElementById('evTutOverlay'),
    evTutTitle: document.getElementById('evTutTitle'),
    evTutBullets: document.getElementById('evTutBullets'),
    evTutStartBtn: document.getElementById('evTutStartBtn'),
    evTutTip: document.getElementById('evTutTip'),
    evTag: document.getElementById('evTag'),
    evTitle: document.getElementById('evTitle'),
    evDesc: document.getElementById('evDesc'),
    evTimer: document.getElementById('evTimer'),
    evBarWrap: document.getElementById('evBarWrap'),
    evBarLabel: document.getElementById('evBarLabel'),
    evBarPct: document.getElementById('evBarPct'),
    evBarFill: document.getElementById('evBarFill'),
    evFeedback: document.getElementById('evFeedback'),
    evBody: document.getElementById('evBody'),
    evSweetZone: document.getElementById('evSweetZone'),
    evCursor: document.getElementById('evCursor'),

    // Магазин
    shopModal: document.getElementById('shopModal'),
    shopCapsVal: document.getElementById('shopCapsVal'),
    shopList: document.getElementById('shopList'),
    closeShopBtn: document.getElementById('closeShopBtn'),
    shopOkBtn: document.getElementById('shopOkBtn'),

    // Стартовый экран
    startScreen: document.getElementById('startScreen'),
    versionBtn: document.getElementById('versionBtn'),
    versionLabel: document.getElementById('versionLabel'),
    versionNewDot: document.getElementById('versionNewDot'),
    accountBar: document.getElementById('accountBar'),
    modeTutorialBtn: document.getElementById('modeTutorialBtn'),
    modeClassicBtn: document.getElementById('modeClassicBtn'),
    modeHardcoreBtn: document.getElementById('modeHardcoreBtn'),
    startBtn: document.getElementById('startBtn'),
    startPvpBtn: document.getElementById('startPvpBtn'),
    startLeaderboardBtn: document.getElementById('startLeaderboardBtn'),
    startRulesBtn: document.getElementById('startRulesBtn'),
    startAlbumBtn: document.getElementById('startAlbumBtn'),
    hcTrophyBanner: document.getElementById('hcTrophyBanner'),
    recScore: document.getElementById('recScore'),
    recTime: document.getElementById('recTime'),
    recHrumkas: document.getElementById('recHrumkas'),
    recEndings: document.getElementById('recEndings'),

    // Тренер обучения
    tutSpotlightRing: document.getElementById('tutSpotlightRing'),
    tutPointerBadge: document.getElementById('tutPointerBadge'),
    tutCoach: document.getElementById('tutCoach'),
    tutCoachTitle: document.getElementById('tutCoachTitle'),
    tutCoachProgress: document.getElementById('tutCoachProgress'),
    tutCoachText: document.getElementById('tutCoachText'),
    tutCoachSkip: document.getElementById('tutCoachSkip'),
    tutCoachNext: document.getElementById('tutCoachNext'),
    tutCoachDisableAll: document.getElementById('tutCoachDisableAll'),

    // Экран победы/поражения
    endScreen: document.getElementById('endScreen'),
    endEmoji: document.getElementById('endEmoji'),
    endBadge: document.getElementById('endBadge'),
    endRankBadge: document.getElementById('endRankBadge'),
    endTitle: document.getElementById('endTitle'),
    endDesc: document.getElementById('endDesc'),
    endClock: document.getElementById('endClock'),
    endScore: document.getElementById('endScore'),
    endSips: document.getElementById('endSips'),
    endCombos: document.getElementById('endCombos'),
    endLbBox: document.getElementById('endLbBox'),
    endLbStatus: document.getElementById('endLbStatus'),
    endLbSubmitBox: document.getElementById('endLbSubmitBox'),
    guestNickInput: document.getElementById('guestNickInput'),
    guestSubmitBtn: document.getElementById('guestSubmitBtn'),
    endLeaderboardBtn: document.getElementById('endLeaderboardBtn'),
    endMedalsRow: document.getElementById('endMedalsRow'),
    pvpSeriesBanner: document.getElementById('pvpSeriesBanner'),
    pvpCompareBox: document.getElementById('pvpCompareBox'),
    pvpEloResultBox: document.getElementById('pvpEloResultBox'),
    pvpRematchStatus: document.getElementById('pvpRematchStatus'),
    pvpRematchBtn: document.getElementById('pvpRematchBtn'),
    restartBtn: document.getElementById('restartBtn'),
    shareBtn: document.getElementById('shareBtn'),
    endAlbumBtn: document.getElementById('endAlbumBtn'),
    toMenuBtn: document.getElementById('toMenuBtn'),

    // Топ игроков и Профиль статистики
    leaderboardModal: document.getElementById('leaderboardModal'),
    closeLbBtn: document.getElementById('closeLbBtn'),
    lbOkBtn: document.getElementById('lbOkBtn'),
    lbMyStatsBtn: document.getElementById('lbMyStatsBtn'),
    lbTabClassic: document.getElementById('lbTabClassic'),
    lbTabHardcore: document.getElementById('lbTabHardcore'),
    lbTabRanked: document.getElementById('lbTabRanked'),
    lbList: document.getElementById('lbList'),
    lbMyRankBar: document.getElementById('lbMyRankBar'),
    playerProfileModal: document.getElementById('playerProfileModal'),
    closeProfileBtn: document.getElementById('closeProfileBtn'),
    profileOkBtn: document.getElementById('profileOkBtn'),
    profileBody: document.getElementById('profileBody'),
    profileNick: document.getElementById('profileNick'),
    profileVerifiedBadge: document.getElementById('profileVerifiedBadge'),
    profileLeagueLine: document.getElementById('profileLeagueLine'),
    profilePeakLine: document.getElementById('profilePeakLine'),
    profileRankedMain: document.getElementById('profileRankedMain'),
    profileRankedSub: document.getElementById('profileRankedSub'),
    profileUnrankedMain: document.getElementById('profileUnrankedMain'),
    profileUnrankedSub: document.getElementById('profileUnrankedSub'),
    profileClassicMain: document.getElementById('profileClassicMain'),
    profileClassicSub: document.getElementById('profileClassicSub'),
    profileHardcoreMain: document.getElementById('profileHardcoreMain'),
    profileHardcoreSub: document.getElementById('profileHardcoreSub'),
    profileHistoryList: document.getElementById('profileHistoryList'),
    profileStatusMsg: document.getElementById('profileStatusMsg'),

    // Альбом
    albumModal: document.getElementById('albumModal'),
    albumTitle: document.getElementById('albumTitle'),
    albumList: document.getElementById('albumList'),
    closeAlbumBtn: document.getElementById('closeAlbumBtn'),
    albumOkBtn: document.getElementById('albumOkBtn'),

    // Модалка правил и истории обновлений
    rulesModal: document.getElementById('rulesModal'),
    closeRulesBtn: document.getElementById('closeRulesBtn'),
    rulesOkBtn: document.getElementById('rulesOkBtn'),
    changelogModal: document.getElementById('changelogModal'),
    changelogList: document.getElementById('changelogList'),
    closeChangelogBtn: document.getElementById('closeChangelogBtn'),
    changelogOkBtn: document.getElementById('changelogOkBtn'),

    // Модалка PvP дуэли, 2-этапное голосование и отсчёт
    pvpModal: document.getElementById('pvpModal'),
    closePvpBtn: document.getElementById('closePvpBtn'),
    pvpEntryView: document.getElementById('pvpEntryView'),
    pvpQuickView: document.getElementById('pvpQuickView'),
    pvpRoomView: document.getElementById('pvpRoomView'),
    pvpRankedCard: document.getElementById('pvpRankedCard'),
    pvpRankedRankBadge: document.getElementById('pvpRankedRankBadge'),
    pvpRankedSub: document.getElementById('pvpRankedSub'),
    pvpGuestNickWrap: document.getElementById('pvpGuestNickWrap'),
    pvpGuestNickInput: document.getElementById('pvpGuestNickInput'),
    pvpRankedBtn: document.getElementById('pvpRankedBtn'),
    pvpQuickSpinner: document.getElementById('pvpQuickSpinner'),
    pvpQuickText: document.getElementById('pvpQuickText'),
    pvpCreateBtn: document.getElementById('pvpCreateBtn'),
    pvpQuickBtn: document.getElementById('pvpQuickBtn'),
    pvpRoomInput: document.getElementById('pvpRoomInput'),
    pvpJoinBtn: document.getElementById('pvpJoinBtn'),
    pvpCancelQuickBtn: document.getElementById('pvpCancelQuickBtn'),
    pvpRoomCodeVal: document.getElementById('pvpRoomCodeVal'),
    pvpCopyLinkBtn: document.getElementById('pvpCopyLinkBtn'),
    pvpCopyWatchLinkBtn: document.getElementById('pvpCopyWatchLinkBtn'),
    pvpSeriesRow: document.getElementById('pvpSeriesRow'),
    pvpSeriesBtns: Array.from(document.querySelectorAll('.pvp-series-btn')),
    pvpSpectatorCountBadge: document.getElementById('pvpSpectatorCountBadge'),
    pvpSlots: document.getElementById('pvpSlots'),
    pvpReadyBtn: document.getElementById('pvpReadyBtn'),
    pvpLeaveBtn: document.getElementById('pvpLeaveBtn'),
    pvpStatusMsg: document.getElementById('pvpStatusMsg'),
    pvpWinLoss: document.getElementById('pvpWinLoss'),
    pvpVoteModal: document.getElementById('pvpVoteModal'),
    closePvpVoteBtn: document.getElementById('closePvpVoteBtn'),
    pvpVoteStage: document.getElementById('pvpVoteStage'),
    pvpVoteSub: document.getElementById('pvpVoteSub'),
    pvpVoteTimer: document.getElementById('pvpVoteTimer'),
    pvpVoteGrid: document.getElementById('pvpVoteGrid'),
    pvpPerkGrid: document.getElementById('pvpPerkGrid'),
    pvpVoteOptA: document.getElementById('pvpVoteOptA'),
    pvpVoteOptAEmoji: document.getElementById('pvpVoteOptAEmoji'),
    pvpVoteOptATitle: document.getElementById('pvpVoteOptATitle'),
    pvpVoteOptADesc: document.getElementById('pvpVoteOptADesc'),
    pvpVoteBadgesA: document.getElementById('pvpVoteBadgesA'),
    pvpVoteOptB: document.getElementById('pvpVoteOptB'),
    pvpVoteOptBEmoji: document.getElementById('pvpVoteOptBEmoji'),
    pvpVoteOptBTitle: document.getElementById('pvpVoteOptBTitle'),
    pvpVoteOptBDesc: document.getElementById('pvpVoteOptBDesc'),
    pvpVoteBadgesB: document.getElementById('pvpVoteBadgesB'),
    pvpCoinArena: document.getElementById('pvpCoinArena'),
    pvpCoinDisc: document.getElementById('pvpCoinDisc'),
    pvpCoinFaceA: document.getElementById('pvpCoinFaceA'),
    pvpCoinFaceB: document.getElementById('pvpCoinFaceB'),
    pvpVoteResult: document.getElementById('pvpVoteResult'),
    pvpCountdown: document.getElementById('pvpCountdown'),
    pvpCountdownNum: document.getElementById('pvpCountdownNum'),
    pvpCountdownSub: document.getElementById('pvpCountdownSub'),
    pvpTvOverlay: document.getElementById('pvpTvOverlay'),
    tvRoomTitle: document.getElementById('tvRoomTitle'),
    tvMetaBadge: document.getElementById('tvMetaBadge'),
    tvViewerCount: document.getElementById('tvViewerCount'),
    tvExitBtn: document.getElementById('tvExitBtn'),
    tvSplitGrid: document.getElementById('tvSplitGrid'),
    tvFeedList: document.getElementById('tvFeedList'),

    tapWaterBtn: document.getElementById('tapWaterBtn')
  });
  return dom;
}

let toastTimeout = null;
export function showToast(text, style = 'info') {
  if (!dom.toastLayer) return;
  dom.toastLayer.innerHTML = '';
  if (toastTimeout) clearTimeout(toastTimeout);
  const el = document.createElement('div');
  el.className = `toast toast-${style}`;
  el.textContent = text;
  dom.toastLayer.appendChild(el);
  toastTimeout = setTimeout(() => {
    if (el.parentNode) el.parentNode.removeChild(el);
  }, 1400);
}

let actBannerTimeout = null;
export function showActBanner(text) {
  if (!dom.actBanner) return;
  if (actBannerTimeout) clearTimeout(actBannerTimeout);
  dom.actBanner.textContent = text;
  dom.actBanner.classList.add('visible');
  actBannerTimeout = setTimeout(() => {
    if (dom.actBanner) dom.actBanner.classList.remove('visible');
  }, 2300);
}

export function openRulesModal() {
  sound.unlock();
  sound.playClick();
  if (dom.rulesModal) dom.rulesModal.classList.add('open');
}

export function closeRulesModal() {
  if (dom.rulesModal) dom.rulesModal.classList.remove('open');
}

export function refreshVersionBadgeUI() {
  if (dom.versionLabel) dom.versionLabel.textContent = `v${GAME_VERSION}`;
  if (dom.versionNewDot) {
    dom.versionNewDot.classList.toggle('show', loadLastSeenVersion() !== GAME_VERSION);
  }
}

export function openChangelogModal() {
  sound.unlock();
  sound.playClick();

  if (dom.changelogList) {
    dom.changelogList.innerHTML = '';
    CHANGELOG.forEach((entry, index) => {
      const card = document.createElement('div');
      card.className = 'changelog-entry' + (index === 0 ? ' is-latest' : '');

      const head = document.createElement('div');
      head.className = 'changelog-head';

      const headLeft = document.createElement('div');
      headLeft.className = 'changelog-head-left';

      const verEl = document.createElement('span');
      verEl.className = 'changelog-ver';
      verEl.textContent = `v${entry.version}`;

      const dateEl = document.createElement('span');
      dateEl.className = 'changelog-date';
      dateEl.textContent = entry.date;

      headLeft.appendChild(verEl);
      headLeft.appendChild(dateEl);

      const badgeEl = document.createElement('span');
      let badgeVariant = '';
      if (entry.badge === 'НОВОЕ') badgeVariant = ' badge-new';
      else if (entry.badge === 'МУЛЬТИПЛЕЕР') badgeVariant = ' badge-pvp';
      else if (entry.badge === 'КРУПНЫЙ ПАТЧ') badgeVariant = ' badge-major';
      else if (entry.badge === 'КИБЕРСПОРТ') badgeVariant = ' badge-esports';
      badgeEl.className = `changelog-badge${badgeVariant}`;
      badgeEl.textContent = entry.badge;

      head.appendChild(headLeft);
      head.appendChild(badgeEl);

      const titleEl = document.createElement('div');
      titleEl.className = 'changelog-title';
      titleEl.textContent = entry.title;

      const ul = document.createElement('ul');
      ul.className = 'changelog-bullets';
      (entry.items || []).forEach((itemText) => {
        const li = document.createElement('li');
        li.textContent = itemText;
        ul.appendChild(li);
      });

      card.appendChild(head);
      card.appendChild(titleEl);
      card.appendChild(ul);
      dom.changelogList.appendChild(card);
    });
  }

  saveLastSeenVersion(GAME_VERSION);
  refreshVersionBadgeUI();
  if (dom.changelogModal) dom.changelogModal.classList.add('open');
}

export function closeChangelogModal() {
  if (dom.changelogModal) dom.changelogModal.classList.remove('open');
}

export function refreshRecordsUI() {
  const count = records.endings.length;
  const total = Object.keys(ENDINGS).length;
  if (dom.recScore) dom.recScore.textContent = String(records.bestScore);
  if (dom.recTime) dom.recTime.textContent = `${Math.round(records.bestTimeSec)}с`;
  if (dom.recHrumkas) dom.recHrumkas.textContent = String(records.totalHrumkas);
  if (dom.recEndings) dom.recEndings.textContent = `${count}/${total}`;
  if (dom.startAlbumBtn) dom.startAlbumBtn.textContent = `📖 КОНЦОВКИ (${count}/${total})`;
  if (dom.endAlbumBtn) dom.endAlbumBtn.textContent = `📖 АЛЬБОМ КОНЦОВОК (${count}/${total})`;
  if (dom.hcTrophyBanner) dom.hcTrophyBanner.classList.toggle('show', records.hardcoreCleared);
  if (dom.modeTutorialBtn) {
    const isCleared = Boolean(records.tutorialCleared);
    const titleEl = dom.modeTutorialBtn.querySelector('.mode-name');
    if (titleEl) {
      titleEl.textContent = `🎓 ОБУЧЕНИЕ${isCleared ? ' ✓' : ''}`;
    }
  }
}

export function openAlbumModal() {
  sound.unlock();
  sound.playClick();
  const allEndings = Object.values(ENDINGS);
  const normalEndings = allEndings.filter((e) => e.category === 'normal');
  const secretEndings = allEndings.filter((e) => e.category === 'secret');

  const unlockedNormal = normalEndings.filter((e) => records.endings.includes(e.id)).length;
  const unlockedSecret = secretEndings.filter((e) => records.endings.includes(e.id)).length;
  const totalUnlocked = records.endings.length;
  const totalCount = allEndings.length;

  dom.albumTitle.textContent = `📖 КОНЦОВКИ: ${totalUnlocked}/${totalCount}`;
  dom.albumList.innerHTML = '';

  // 1. Обычные концовки
  const normalHead = document.createElement('div');
  normalHead.className = 'album-section-header';
  normalHead.textContent = `🏆 ОБЫЧНЫЕ КОНЦОВКИ (${unlockedNormal}/${normalEndings.length})`;
  dom.albumList.appendChild(normalHead);

  normalEndings.forEach((e) => {
    const isOpen = records.endings.includes(e.id);
    const row = document.createElement('div');
    row.className = 'album-item' + (isOpen ? ' unlocked' : '');
    row.innerHTML = `
      <div class="album-emoji">${isOpen ? e.emoji : '🔒'}</div>
      <div>
        <div class="album-name">${isOpen ? e.title : '??? (Скрыто)'}</div>
        <div class="album-hint">${isOpen ? e.desc : e.hint}</div>
      </div>
    `;
    dom.albumList.appendChild(row);
  });

  // 2. Секретные концовки (СПОЙЛЕРЫ СКРЫТЫ!)
  const secretHead = document.createElement('div');
  secretHead.className = 'album-section-header secret-header';
  secretHead.textContent = `🕵️ СЕКРЕТНЫЕ КОНЦОВКИ (${unlockedSecret}/${secretEndings.length})`;
  dom.albumList.appendChild(secretHead);

  secretEndings.forEach((e) => {
    const isOpen = records.endings.includes(e.id);
    const row = document.createElement('div');
    row.className = 'album-item secret' + (isOpen ? ' unlocked' : '');
    row.innerHTML = `
      <div class="album-emoji">${isOpen ? e.emoji : '🔒'}</div>
      <div>
        <div class="album-name">${isOpen ? e.title : '??? (Секрет)'}</div>
        <div class="album-hint">${isOpen ? e.desc : 'Секретная концовка. Условие скрыто — экспериментируй, Вась!'}</div>
      </div>
    `;
    dom.albumList.appendChild(row);
  });

  dom.albumModal.classList.add('open');
}

export function closeAlbumModal() {
  dom.albumModal.classList.remove('open');
}

export function applyBottleVisuals() {
  const d = DRINKS[state.activeDrink];
  if (!d) return;
  dom.liqTop.setAttribute('stop-color', d.colors.top);
  dom.liqBot.setAttribute('stop-color', d.colors.bot);
  dom.labelRect.setAttribute('fill', d.colors.label);
  dom.capRect.setAttribute('fill', d.colors.cap);
  dom.labelTitle.textContent = d.label;
  dom.labelSub.textContent = d.sub;
  dom.labelSub.setAttribute('fill', d.colors.sub);
  dom.activeDrinkName.textContent = d.name;

  dom.drinkCards.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.drink === state.activeDrink);
  });
}

export function updateHUD(nowSec, dt = 0.016) {
  const b = state.bottles[state.activeDrink] || { temp: 4, carb: 100, shakeFoamTimer: 0, frozenTaps: 0, liquidLevel: 0.85 };
  const d = DRINKS[state.activeDrink];
  const act = getCurrentAct(state.nightProgress, state.mode);
  const isPvp = Boolean(state.pvp && state.pvp.active);
  const isHC = Boolean(state.mode && (state.mode.id === 'hardcore' || state.mode.isHardcore));
  const isSpectating = Boolean(isPvp && state.pvp.spectating);

  // Часы и мета акта (учёт PvP овертайма и Хардкора)
  if (isPvp && state.pvp.overtime) {
    dom.clockVal.textContent = isHC ? '08:00+' : '07:00+';
    dom.clockVal.classList.add('turbo');
    dom.clockMeta.innerHTML = `<span class="hc-tag">🔥 OT x${state.pvp.overtimeLevel}</span><br>ДУЭЛЬ`;
  } else {
    dom.clockVal.textContent = formatGameTime(state.nightProgress, state.mode);
    dom.clockVal.classList.toggle('turbo', state.energyTurboTimer > 0 && !isSpectating);

    const actTag = act ? act.shortTag : 'АКТ I';
    dom.clockMeta.innerHTML = isHC
      ? `<span class="hc-tag">${actTag}</span><br>ДО 08:00`
      : `${actTag}<br>ДО 07:00`;
  }

  // Переключение #memeTicker <-> #pvpOppBar (и баннер Погони за счётом)
  if (dom.memeTicker) dom.memeTicker.style.display = isPvp ? 'none' : 'block';
  if (dom.pvpOppBar) {
    dom.pvpOppBar.style.display = isPvp ? 'flex' : 'none';
    if (isPvp) {
      const opp = state.pvp.opponent;
      const chaseTarget = Math.round(state.pvp.chaseTargetScore || 0);
      if (chaseTarget > 0 && !isSpectating) {
        const mySc = Math.round(state.score);
        const rem = Math.max(0, chaseTarget - mySc);
        dom.pvpOppBar.classList.add('chase');
        dom.pvpOppBar.classList.remove('danger');
        if (dom.pvpChaseText) {
          dom.pvpChaseText.style.display = 'inline';
          dom.pvpChaseText.textContent = `🎯 ДОГНАТЬ: ${mySc} / ${chaseTarget} (ещё ${rem})`;
        }
      } else {
        dom.pvpOppBar.classList.remove('chase');
        if (dom.pvpChaseText) dom.pvpChaseText.style.display = 'none';
        const statusIcons = {
          chill: '🧊',
          drink: '🥤',
          stun: '😭',
          crash: '🍬',
          ice: '❄️',
          toilet: '🚽',
          event: '⚠️',
          ko: '💀'
        };
        if (dom.pvpOppNick) dom.pvpOppNick.textContent = (opp.nick || 'Соперник') + (opp.verified ? ' ✓' : '');
        if (dom.pvpOppThirst) dom.pvpOppThirst.textContent = `🏜️ ${Math.round(opp.thirst)}%`;
        if (dom.pvpOppNoise) dom.pvpOppNoise.textContent = `🔊 ${Math.round(opp.noise)}%`;
        if (dom.pvpOppScore) dom.pvpOppScore.textContent = `🏆 ${Math.round(opp.score)}`;
        if (dom.pvpOppStatus) dom.pvpOppStatus.textContent = statusIcons[opp.status] || '🧊';
        dom.pvpOppBar.classList.toggle('danger', opp.thirst >= 80 || opp.noise >= 80);
      }
    }
  }

  dom.nightBarFill.style.width = `${Math.min(100, (state.nightProgress / state.mode.durationSec) * 100)}%`;
  const displayedScore = isSpectating && state.pvp.myFinalScore !== null ? state.pvp.myFinalScore : state.score;
  dom.scorePill.textContent = `🏆 ${Math.round(displayedScore)}`;
  dom.scorePill.classList.toggle('is-turbo', state.energyTurboTimer > 0 && !isSpectating);
  const energyCard = dom.energyCard || (dom.drinkCards && dom.drinkCards.find((btn) => btn.dataset.drink === 'energy'));
  if (energyCard) {
    energyCard.classList.toggle('adrenaline-lit', state.energyTurboTimer > 0 && !isSpectating);
  }
  if (dom.capsPill) dom.capsPill.textContent = `🪙 ${state.caps}`;

  // Живой режим наблюдателя (Spectator Mode)
  if (dom.pvpSpectatorPanel) {
    if (isSpectating) {
      const opp = state.pvp.opponent;
      const myFinal = Math.round(state.pvp.myFinalScore ?? state.score);
      const oppSc = Math.round(opp.score || 0);
      const rem = Math.max(0, myFinal - oppSc);
      const chasePct = myFinal > 0 ? Math.min(100, Math.max(0, (oppSc / myFinal) * 100)) : 100;

      const drinkLabels = {
        cola: '🥤 Кола',
        mineral: '🫧 Минер.',
        energy: '⚡ Энерг.',
        flat: '🫠 Выдох.'
      };
      const statusLabels = {
        chill: '🧊 Ждёт',
        drink: '🥤 Пьёт',
        stun: '😭 Оглушён',
        crash: '🍬 Краш!',
        ice: '❄️ Во льду',
        toilet: '🚽 В туалете',
        event: '⚠️ Ивент',
        ko: '💀 Нокаут'
      };

      dom.pvpSpectatorPanel.style.display = 'flex';
      if (dom.app) dom.app.classList.add('pvp-spectating');
      if (dom.specOppNick) {
        dom.specOppNick.textContent = (opp.nick || 'Соперник') + (opp.verified ? ' ✓' : '');
      }
      if (dom.specChaseText) {
        dom.specChaseText.textContent = `🎯 Цель соперника: ${oppSc} / ${myFinal} (ещё ${rem} оч.)`;
      }
      if (dom.specChaseFill) {
        dom.specChaseFill.style.width = `${chasePct}%`;
      }
      if (dom.specOppClock) {
        const oppGt = opp.gt || (isHC ? '02:00' : '03:17');
        dom.specOppClock.textContent = opp.overtime
          ? `🔥 ${oppGt}${opp.otLvl ? ` OT×${opp.otLvl}` : ''}`
          : `⏰ ${oppGt}`;
      }
      if (dom.specOppDrink) {
        dom.specOppDrink.textContent = drinkLabels[opp.drink] || '🥤 Кола';
      }
      if (dom.specOppStatus) {
        dom.specOppStatus.textContent = statusLabels[opp.status] || '🧊 Ждёт';
      }
      if (dom.specOppThirst) dom.specOppThirst.textContent = `🏜️ ${Math.round(opp.thirst || 0)}%`;
      if (dom.specOppNoise) dom.specOppNoise.textContent = `🔊 ${Math.round(opp.noise || 0)}%`;
      if (dom.specOppSugar) dom.specOppSugar.textContent = `🍬 ${Math.round(opp.sugar || 0)}%`;
      if (dom.specOppSugarChip) dom.specOppSugarChip.classList.toggle('is-crash', Boolean(opp.crash));

      const oppPulse = Math.round(opp.pulse || 72);
      if (dom.specOppPulse) dom.specOppPulse.textContent = `❤️ ${oppPulse}`;
      if (dom.specOppPulseChip) {
        dom.specOppPulseChip.classList.toggle('is-warn', oppPulse >= 135 && oppPulse < 175);
        dom.specOppPulseChip.classList.toggle('is-danger', oppPulse >= 175);
      }

      if (dom.pvpAttackAlert) dom.pvpAttackAlert.style.display = 'none';
      if (dom.eventRadar) dom.eventRadar.style.display = 'none';
      if (dom.tapWaterBtn) dom.tapWaterBtn.classList.remove('visible');
      if (dom.shopBadge) dom.shopBadge.classList.remove('show');
      if (dom.fxDesert) dom.fxDesert.style.opacity = '0';
      if (dom.fxAscension) dom.fxAscension.classList.remove('active');
      if (dom.fxHeartbeat) dom.fxHeartbeat.classList.remove('active');
      if (dom.fxStun) dom.fxStun.classList.remove('active');
      if (dom.fxSugarCrash) dom.fxSugarCrash.classList.remove('active');
      if (dom.fxBlackout) dom.fxBlackout.classList.remove('active');
      if (dom.fxDawn) dom.fxDawn.classList.remove('active');
      return;
    } else {
      dom.pvpSpectatorPanel.style.display = 'none';
      if (dom.app) dom.app.classList.remove('pvp-spectating');
    }
  }

  // Предупреждение о входящей пакости в PvP и 4-секундный радар событий
  const hasAlert = Boolean(isPvp && state.pvp.incoming && state.pvp.incoming.length > 0 && !isSpectating);
  if (dom.pvpAttackAlert) {
    if (hasAlert) {
      const a = state.pvp.incoming[0];
      const prefix = a.charged ? '⚡ УСИЛЕННАЯ: ' : '⚠️ ';
      dom.pvpAttackAlert.textContent = `${prefix}${a.emoji} ${a.label} (${Math.max(0, a.timer).toFixed(1)}с) • ЗОЛОТО!`;
      dom.pvpAttackAlert.classList.toggle('is-charged', Boolean(a.charged));
      dom.pvpAttackAlert.style.display = 'block';
    } else {
      dom.pvpAttackAlert.style.display = 'none';
    }
  }

  if (dom.eventRadar) {
    if (state.phase === 'playing' && !state.ev.active && !isSpectating && state.stunTimer <= 0) {
      const speed = state.energyTurboTimer > 0 ? 2.2 : 1.0;
      const raidRem = !state.raidTriggered ? (state.mode.raidAt - state.nightProgress) / speed : Infinity;
      const evRem = state.nightProgress < state.mode.durationSec - 10 ? (state.nextEventAt - state.realElapsed) : Infinity;

      if (raidRem > 0 && raidRem <= 4.0 && raidRem <= evRem) {
        dom.eventRadar.textContent = `📡 СКОРО: 🔦 НОЧНОЙ РЕЙД (${Math.ceil(raidRem)}с)`;
        dom.eventRadar.className = 'event-radar is-raid' + (hasAlert ? ' under-alert' : '');
        dom.eventRadar.style.display = 'block';
      } else if (evRem > 0 && evRem <= 4.0) {
        const pool = (state.mode.id === 'tutorial' || state.currentAct >= 3)
          ? ['cap', 'dad', 'bag', 'fridge_beep']
          : ['cap', 'dad', 'bag'];
        const nextType = pool[state.eventIdx % pool.length];
        const radarNames = {
          cap: '🍾 ГРОМКАЯ КРЫШКА',
          dad: '🔦 ЗАХОД БАТИ',
          bag: '🥨 ПАКЕТ ХРУМКИ',
          fridge_beep: '❄️ ПИСК ХОЛОДИЛЬНИКА'
        };
        dom.eventRadar.textContent = `📡 СКОРО: ${radarNames[nextType] || '⚠️ СОБЫТИЕ'} (${Math.ceil(evRem)}с)`;
        dom.eventRadar.className = 'event-radar' + (hasAlert ? ' under-alert' : '');
        dom.eventRadar.style.display = 'block';
      } else {
        dom.eventRadar.style.display = 'none';
      }
    } else {
      dom.eventRadar.style.display = 'none';
    }
  }

  // Пульс BPM
  if (dom.pulsePill) {
    const p = Math.round(state.pulse);
    dom.pulsePill.textContent = `❤️ ${p}`;
    dom.pulsePill.classList.toggle('pulse-warn', p >= 135 && p < 175);
    dom.pulsePill.classList.toggle('pulse-danger', p >= 175);
  }

  // Компактные счетчики прогресса в доке
  if (dom.progressCounters) {
    dom.progressCounters.textContent = `✨ ${state.goldenSips}/8 • 🥨 ${state.combos}/5`;
  }

  // Бейдж доступности покупки в магазине
  const canBuyAny = canAffordAnyItem();
  if (dom.shopBadge) dom.shopBadge.classList.toggle('show', canBuyAny);

  // Шкалы
  const tPct = Math.min(100, Math.max(0, state.thirst));
  const dispThirst = tPct >= 100 ? 100 : Math.floor(tPct);
  dom.thirstVal.textContent = `${dispThirst}%`;
  dom.thirstFill.style.width = `${tPct}%`;
  const isThirstFrozen = state.ascensionTimer > 0 || state.mintTimer > 0;
  dom.thirstFill.classList.toggle('frozen', isThirstFrozen);
  dom.thirstFreezeTag.classList.toggle('show', isThirstFrozen);

  const fPct = Math.min(100, Math.max(0, state.fizz));
  const coreRatio = state.pvpPerk === 'sniper' ? 0.32 : 0.25;
  const coreW = b.goldZoneWidth * coreRatio;
  const coreStart = b.goldZoneStart + (b.goldZoneWidth - coreW) / 2;
  const inGold = state.isDrinking && b.goldCdTimer <= 0 &&
    state.fizz >= b.goldZoneStart && state.fizz <= (b.goldZoneStart + b.goldZoneWidth) &&
    d.canAscend && b.temp <= 18.5 && b.carb >= 25;
  const inCrit = inGold && state.fizz >= coreStart && state.fizz <= (coreStart + coreW);
  dom.fizzVal.textContent = `${Math.round(fPct)}%`;
  dom.fizzFill.style.width = `${fPct}%`;
  dom.fizzFill.classList.toggle('in-gold', inGold);
  dom.goldTag.textContent = inCrit ? '💎 ИДЕАЛЬНО!' : 'ОТПУСКАЙ, ВАСЬ!';
  dom.goldTag.classList.toggle('show', inGold);

  // Динамическая золотая зона, ядро крита и перезарядка
  if (dom.goldenZone && dom.goldenLabel) {
    if (b.goldCdTimer > 0 || !d.canAscend) {
      dom.goldenZone.style.display = 'none';
      dom.goldenLabel.style.left = '50%';
      dom.goldenLabel.textContent = !d.canAscend ? 'НЕТ ГАЗОВ' : `⏳ КД ${b.goldCdTimer.toFixed(1)}с`;
    } else {
      dom.goldenZone.style.display = 'block';
      dom.goldenZone.style.left = `${b.goldZoneStart}%`;
      dom.goldenZone.style.width = `${b.goldZoneWidth}%`;
      if (dom.goldenCore) {
        dom.goldenCore.style.left = `${((1 - coreRatio) * 50).toFixed(1)}%`;
        dom.goldenCore.style.width = `${(coreRatio * 100).toFixed(1)}%`;
        dom.goldenCore.classList.toggle('lit', inCrit);
      }
      dom.goldenLabel.style.left = `${b.goldZoneStart + b.goldZoneWidth / 2}%`;
      dom.goldenLabel.textContent = 'ЗОЛОТО';
    }
  }

  dom.sugarVal.textContent = `${Math.round(state.sugarDebt)}%`;
  dom.sugarFill.style.width = `${Math.min(100, state.sugarDebt)}%`;
  dom.sugarFill.classList.toggle('crashed', Boolean(state.sugarCrash));
  if (dom.sugarTitle) {
    dom.sugarTitle.textContent = state.sugarCrash ? '🍬 КРАШ!' : '🍬 САХАР';
    dom.sugarTitle.classList.toggle('sugar-title-crash', Boolean(state.sugarCrash));
  }

  const dispNoise = state.noise >= 100 ? 100 : Math.floor(Math.max(0, state.noise));
  dom.noiseVal.textContent = `${dispNoise}%`;
  dom.noiseFill.style.width = `${Math.min(100, state.noise)}%`;

  // Шкала газации активной бутылки
  if (dom.carbVal && dom.carbFill) {
    const carbVal = Math.round(Math.min(100, Math.max(0, b.carb)));
    dom.carbVal.textContent = `${carbVal}%`;
    dom.carbFill.style.width = `${carbVal}%`;
    dom.carbFill.classList.toggle('low', carbVal < 25);
  }

  // Хрумка и таймер комбо-окна
  dom.hrumkaBtn.classList.toggle('combo-lit', state.comboWindowTimer > 0);
  const crunchLvl = (state.upgrades && state.upgrades.crunch_master) || 0;
  const comboMax = crunchLvl >= 2 ? 7.5 : (crunchLvl === 1 ? 6.0 : 4.5);
  dom.comboMeterFill.style.width = `${Math.min(100, Math.max(0, (state.comboWindowTimer / comboMax) * 100))}%`;

  // Морозилка и индикатор холода (0°C = 100% холод, 24°C = 0% холод)
  const coldPct = Math.max(0, Math.min(100, ((24 - b.temp) / 24) * 100));
  dom.coldMeterFill.style.width = `${coldPct}%`;
  dom.freezerBtn.classList.toggle('active', state.freezerActive);
  dom.freezerBtn.classList.toggle('urgent', !state.freezerActive && b.temp > 16 && b.frozenTaps === 0);
  dom.freezerSub.textContent = state.freezerActive
    ? 'МОРОЗИТ! (Жми)'
    : (b.temp > 15 ? 'НАГРЕЛАСЬ! Жми' : 'Выкл • Остудить');

  // Кнопка «В подушку» (Отрыжка)
  if (dom.burpVal && dom.burpMeterFill) {
    const burpPct = Math.min(100, Math.max(0, state.burp));
    const burpRound = Math.round(burpPct);
    dom.burpVal.textContent = state.isVentingBurp
      ? `ТРАВИМ • ${burpRound}%`
      : (burpPct >= 25 ? `ЗАЖМИ • ${burpRound}%` : `${burpRound}% ГАЗ`);
    dom.burpMeterFill.style.width = `${burpPct}%`;
    dom.burpBtn.classList.toggle('urgent', burpPct > 65);
    dom.burpBtn.classList.toggle('danger', burpPct > 82);
    dom.burpBtn.classList.toggle('venting', state.isVentingBurp);
  }

  // Кнопка «Туалет» (Клапан)
  if (dom.toiletVal && dom.toiletMeterFill) {
    const bldPct = Math.min(100, Math.max(0, state.bladder));
    dom.toiletVal.textContent = `${Math.round(bldPct)}%`;
    dom.toiletMeterFill.style.width = `${bldPct}%`;
    dom.toiletBtn.classList.toggle('urgent', bldPct > 70);
    dom.toiletBtn.classList.toggle('danger', bldPct > 85);
  }

  // Плашка температуры и кнопка встряхивания
  if (b.frozenTaps > 0) {
    dom.tempPill.className = 'temp-pill frozen';
    dom.tempPill.textContent = `🧊 ЛЁД (${b.frozenTaps}x)`;
  } else if (state.freezerActive) {
    dom.tempPill.className = 'temp-pill frozen';
    dom.tempPill.textContent = `❄️ МОРОЗИМ ${Math.round(b.temp)}°C`;
  } else if (b.temp <= 10) {
    dom.tempPill.className = 'temp-pill cold';
    dom.tempPill.textContent = `❄️ ${Math.round(b.temp)}°C`;
  } else if (b.temp <= 18) {
    dom.tempPill.className = 'temp-pill warm';
    dom.tempPill.textContent = `💧 ${Math.round(b.temp)}°C`;
  } else {
    dom.tempPill.className = 'temp-pill hot';
    dom.tempPill.textContent = `🥵 ${Math.round(b.temp)}°C`;
  }

  // Кнопка «Встряхнуть» (появляется при carb < 70 у газировок)
  if (dom.shakeBtn) {
    const canShake = d.canAscend && b.carb < 70 && b.frozenTaps === 0 && !state.freezerActive;
    dom.shakeBtn.classList.toggle('visible', canShake);
  }

  // Угловые бейджи на 4 кнопках напитков
  Object.keys(state.bottles).forEach((k) => {
    const el = document.getElementById(`corner-${k}`);
    if (!el) return;
    if (k === 'energy') {
      if (state.pulse >= 175) el.textContent = '💀210!';
      else if (state.pulse >= 140) el.textContent = '⚠️ПУЛЬС';
      else el.textContent = 'x1.5⚡';
    } else {
      el.textContent = state.bottles[k].frozenTaps > 0 ? '🧊' : `${Math.round(state.bottles[k].temp)}°`;
    }
  });

  // Бейджи перезарядки золотой зоны для 3 газированных напитков
  ['cola', 'mineral', 'energy'].forEach((k) => {
    const cdEl = document.getElementById(`cd-${k}`);
    if (!cdEl) return;
    const bk = state.bottles[k];
    if (bk && bk.goldCdTimer > 0) {
      cdEl.textContent = `⏳${bk.goldCdTimer.toFixed(0)}с`;
      cdEl.className = 'drink-cd cooling';
    } else {
      cdEl.textContent = '✨';
      cdEl.className = 'drink-cd ready';
    }
  });

  // Активные баффы в строке баффов
  if (dom.buffsRow) {
    let buffHtml = '';
    // Тактический перк и серия золотых глотков (Патч 9.0)
    if (isPvp && state.pvpPerk && PVP_PERKS[state.pvpPerk]) {
      const pk = PVP_PERKS[state.pvpPerk];
      buffHtml += `<span class="buff-pill buff-perk">${pk.emoji} ${pk.title}</span>`;
    }
    if ((state.goldStreak || 0) >= 2) {
      const streakMult = Number((1.0 + Math.min(5, Math.max(0, state.goldStreak - 1)) * 0.1).toFixed(2));
      buffHtml += `<span class="buff-pill buff-streak">🔥 x${streakMult.toFixed(1)} (${state.goldStreak})</span>`;
    }
    // Постоянные апгрейды
    if (state.upgrades) {
      if (state.upgrades.socks >= 1) buffHtml += `<span class="buff-pill buff-upgrade">🔇${state.upgrades.socks}</span>`;
      if (state.upgrades.eagle >= 1) buffHtml += `<span class="buff-pill buff-upgrade">🎯${state.upgrades.eagle}</span>`;
      if (state.upgrades.insulin >= 1) buffHtml += `<span class="buff-pill buff-upgrade">🛡️${state.upgrades.insulin}</span>`;
      if (state.upgrades.camel >= 1) buffHtml += '<span class="buff-pill buff-upgrade">🐪</span>';
      if (state.upgrades.thermos >= 1) buffHtml += '<span class="buff-pill buff-upgrade">🧊</span>';
      if (state.upgrades.crunch_master >= 1) buffHtml += `<span class="buff-pill buff-upgrade">🥨${state.upgrades.crunch_master}</span>`;
      if (state.upgrades.cardio >= 1) buffHtml += `<span class="buff-pill buff-upgrade">❤️${state.upgrades.cardio}</span>`;
    }
    // Временные баффы
    if (state.energyTurboTimer > 0) {
      buffHtml += `<span class="buff-pill buff-adrenaline">⚡ АДРЕНАЛИН x1.5 (${state.energyTurboTimer.toFixed(1)}с)</span>`;
    }
    if (state.mintTimer > 0) {
      buffHtml += `<span class="buff-pill buff-mint">🍬 МЯТА ${state.mintTimer.toFixed(0)}с</span>`;
    }
    if (state.dragonBreathCharges > 0) {
      buffHtml += `<span class="buff-pill buff-dragon">🐉 ДРАКОН x${state.dragonBreathCharges}</span>`;
    }
    if (b.shakeFoamTimer > 0) {
      buffHtml += `<span class="buff-pill buff-foam">🫧 ПЕНА ${b.shakeFoamTimer.toFixed(0)}с</span>`;
    }
    if (isPvp && state.pvp.narrowZoneTimer > 0) {
      buffHtml += `<span class="buff-pill buff-debuff">📞 ЗОНА -5% (${state.pvp.narrowZoneTimer.toFixed(0)}с)</span>`;
    }
    if (buffHtml !== lastBuffHtml) {
      lastBuffHtml = buffHtml;
      dom.buffsRow.innerHTML = buffHtml;
    }
    dom.buffsRow.classList.toggle('is-empty', !buffHtml);
  }

  // Контекстная подсказка под бутылкой
  if (b.frozenTaps > 0) {
    dom.holdHint.textContent = `🧊 ТАПАЙ (${b.frozenTaps}), РАЗБЕЙ ЛЁД!`;
    dom.holdHint.className = 'hold-hint ice';
  } else if (state.freezerActive) {
    dom.holdHint.textContent = '❄️ МОРОЗИТ — ВЫКЛЮЧИ ДО 0°C!';
    dom.holdHint.className = 'hold-hint ice';
  } else if (state.stunTimer > 0) {
    dom.holdHint.textContent = '😭 ОТДЫШИСЬ! ГАЗЫ В НОСУ!';
    dom.holdHint.className = 'hold-hint';
  } else if (inGold) {
    dom.holdHint.textContent = state.comboWindowTimer > 0
      ? '⚡ ОТПУСКАЙ — ИМБА-КОМБО! ⚡'
      : (state.dragonBreathCharges > 0 ? '🐉 ОТПУСКАЙ — ДРАКОН! 🐉' : '✨ ОТПУСКАЙ — ВОЗНЕСЕНИЕ! ✨');
    dom.holdHint.className = state.comboWindowTimer > 0 ? 'hold-hint combo' : 'hold-hint gold';
  } else if (state.noise >= 80 && state.quietCdTimer <= 0 && !state.isDrinking) {
    dom.holdHint.textContent = '🔊 ШУМ ОПАСНЫЙ — ЖМИ 🤫 -ШУМ (Q)!';
    dom.holdHint.className = 'hold-hint crash';
  } else if (state.sugarCrash && d.sugarAdd > 0 && !inGold) {
    dom.holdHint.textContent = '🍬 КРАШ! ХРУМКУ ИЛИ МИНЕРАЛКУ!';
    dom.holdHint.className = 'hold-hint crash';
  } else if (b.goldCdTimer > 0 && state.isDrinking) {
    dom.holdHint.textContent = `⏳ КД ЗОЛОТА (${b.goldCdTimer.toFixed(1)}с)...`;
    dom.holdHint.className = 'hold-hint';
  } else if (state.comboWindowTimer > 0) {
    dom.holdHint.textContent = `🥨 КОМБО ${state.comboWindowTimer.toFixed(1)}с — ЛОВИ ЗОЛОТО!`;
    dom.holdHint.className = 'hold-hint combo';
  } else if (b.carb < 25 && d.canAscend) {
    dom.holdHint.textContent = '🫠 НЕТ ГАЗА! ВСТРЯХНИ БУТЫЛКУ';
    dom.holdHint.className = 'hold-hint';
  } else if (state.isDrinking) {
    dom.holdHint.textContent = 'ТЯНИ ДО ЗОЛОТОЙ ЗОНЫ...';
    dom.holdHint.className = 'hold-hint';
  } else {
    dom.holdHint.textContent = 'ЗАЖМИ БУТЫЛКУ, ВАСЬ!';
    dom.holdHint.className = 'hold-hint';
  }

  // Кнопка «🤫 -ШУМ» (Балансир тишины)
  if (dom.quietBtn) {
    if (state.quietCdTimer > 0) {
      dom.quietBtn.textContent = `🤫 ${Math.ceil(state.quietCdTimer)}с`;
      dom.quietBtn.className = 'quiet-pill-btn disabled';
    } else if (state.noise < 20) {
      dom.quietBtn.textContent = '🤫 ТИХО';
      dom.quietBtn.className = 'quiet-pill-btn disabled';
    } else {
      dom.quietBtn.textContent = state.noise >= 70 ? '🚨 -ШУМ' : '🤫 -ШУМ';
      dom.quietBtn.className = state.noise >= 60 ? 'quiet-pill-btn urgent' : 'quiet-pill-btn';
    }
  }

  // Унылая кнопка воды из-под крана при Сушняке > 68% (отключена в ранговом PvP)
  const isRankedPvp = Boolean(state.pvp && state.pvp.active && state.pvp.isRanked);
  dom.tapWaterBtn.classList.toggle('visible', state.phase === 'playing' && state.thirst > 68 && !state.ev.active && !isRankedPvp);

  // Экранные визуальные эффекты
  const desertOp = state.thirst > 75 && state.ascensionTimer <= 0
    ? Math.min(1, Math.max(0, (state.thirst - 75) / 23))
    : 0;
  dom.fxDesert.style.opacity = desertOp.toFixed(2);
  dom.fxAscension.classList.toggle('active', state.ascensionGlowTimer > 0);
  dom.fxHeartbeat.classList.toggle('active', state.energyTurboTimer > 0);
  dom.fxStun.classList.toggle('active', state.stunTimer > 0);
  if (dom.fxSugarCrash) dom.fxSugarCrash.classList.toggle('active', Boolean(state.sugarCrash) && state.phase === 'playing');
  if (state.stunTimer > 0) dom.stunFill.style.width = `${(state.stunTimer / 2.5) * 100}%`;

  // Оверлеи Актов 3 и 4: Блэкаут и Рассвет
  if (dom.fxBlackout) dom.fxBlackout.classList.toggle('active', act.index === 3 && state.phase === 'playing');
  if (dom.fxDawn) dom.fxDawn.classList.toggle('active', act.index === 4 && state.phase === 'playing');

  // Многослойная аура холодильника
  dom.fridgeAura.classList.toggle('ascend', state.ascensionGlowTimer > 0);
  dom.fridgeAura.classList.toggle('combo-window', state.comboWindowTimer > 0 && state.ascensionGlowTimer <= 0);
  dom.fridgeAura.classList.toggle('dragon-buff', state.dragonBreathCharges > 0);

  dom.app.classList.toggle('state-flat', state.flatTimer > 0);
  dom.app.classList.toggle('state-stun', state.stunTimer > 0);
  dom.app.classList.toggle('state-slowmo', state.timeScale < 0.8 && state.phase === 'playing');
  dom.app.classList.toggle('act-blackout', act.index === 3 && state.phase === 'playing');
  dom.app.classList.toggle('state-dry-tremor', (state.thirst > 84 || state.bladder >= 98) && state.stunTimer <= 0 && state.ascensionTimer <= 0);

  // Анимация самой SVG-бутылки
  if (state.isDrinking && b.frozenTaps === 0) {
    const amp = 1.2 + (state.fizz / 100) * 6.5;
    const dx = (Math.random() - 0.5) * amp;
    const dy = (Math.random() - 0.5) * amp;
    const rot = -6 + (Math.random() - 0.5) * amp * 0.8;
    dom.bottleWrap.style.transform = `translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px) rotate(${rot.toFixed(1)}deg)`;
  } else if (state.freezerActive) {
    const sh = (Math.random() - 0.5) * 2.2;
    dom.bottleWrap.style.transform = `translate(${sh.toFixed(1)}px, 0px) scale(0.96)`;
  } else if (b.frozenTaps === 0) {
    dom.bottleWrap.style.transform = `translateY(${(Math.sin(nowSec * 2.4) * 3.2).toFixed(1)}px)`;
  }

  // Волна жидкости и пена
  const topY = 235 - b.liquidLevel * 155;
  const wAmp = state.isDrinking ? 7.5 : 3;
  const wOff = Math.sin(nowSec * (state.isDrinking ? 14 : 4)) * wAmp;
  dom.liquidWave.setAttribute('d', `M20,${topY.toFixed(1)} Q70,${(topY + wOff).toFixed(1)} 120,${topY.toFixed(1)} L120,260 L20,260 Z`);
  dom.liquidFoam.setAttribute('d', `M20,${topY.toFixed(1)} Q70,${(topY + wOff).toFixed(1)} 120,${topY.toFixed(1)} L120,${(topY + 7).toFixed(1)} Q70,${(topY + wOff + 7).toFixed(1)} 20,${(topY + 7).toFixed(1)} Z`);

  // Пузырьки внутри напитка (с учётом dt для 120Hz дисплеев)
  const noBubbles = state.activeDrink === 'flat' || b.carb < 15;
  const bMult = noBubbles ? 0.08 : (state.isDrinking ? 2.8 : (b.shakeFoamTimer > 0 ? 2.2 : 1.0));
  for (let i = 0; i < svgBubbleNodes.length; i++) {
    const nb = svgBubbleNodes[i];
    nb.y -= nb.spd * bMult * dt;
    if (nb.y < topY + 6) {
      nb.y = 244;
      nb.x = 38 + Math.random() * 64;
    }
    nb.el.setAttribute('cx', (nb.x + Math.sin(nowSec * 4 + nb.ph) * 2.4).toFixed(1));
    nb.el.setAttribute('cy', nb.y.toFixed(1));
    nb.el.setAttribute('opacity', noBubbles ? '0.06' : (state.isDrinking ? '0.82' : '0.46'));
  }

  // Конденсат, иней, волны жара и ледяная глыба
  dom.coldAura.setAttribute('opacity', b.temp <= 10 ? '0.55' : '0.06');
  dom.condensation.setAttribute('opacity', b.temp <= 10 ? '0.85' : '0.1');
  const frostOp = state.freezerActive ? Math.max(0, Math.min(0.75, (10 - b.temp) / 10)) : 0;
  dom.frostCoat.setAttribute('opacity', frostOp.toFixed(2));
  dom.heatWaves.setAttribute('opacity', b.temp >= 17 ? (0.45 + Math.sin(nowSec * 8) * 0.35).toFixed(2) : '0');

  if (b.frozenTaps > 0) {
    dom.iceBlock.setAttribute('opacity', '1');
    dom.iceLabel.textContent = `🧊 ТАП x${b.frozenTaps}`;
    dom.iceCrack1.setAttribute('opacity', b.frozenTaps <= 2 ? '1' : '0');
    dom.iceCrack2.setAttribute('opacity', b.frozenTaps <= 1 ? '1' : '0');
  } else {
    dom.iceBlock.setAttribute('opacity', '0');
  }
}

let copyBannerTimeout = null;

// Карточка результата с информацией Патча 4.0 / 7.0
export function copyScorecard() {
  sound.unlock();
  sound.playClick();

  let text = '';
  if (state.pvp && state.pvp.result) {
    const res = state.pvp.result;
    const isWin = res.outcome === 'win';
    const isDraw = res.outcome === 'draw';
    const isHC = Boolean(state.mode && (state.mode.id === 'hardcore' || state.mode.isHardcore));
    const diffLabel = state.pvp.difficulty === 'hardcore' ? '🔥 Хардкор' : '🌙 Классика';
    const variantLabel = state.pvp.variant === 'dirty' ? '⚔️ Грязная дуэль' : '🧊 Чистый забег';
    const oppNick = (state.pvp.opponent && state.pvp.opponent.nick) || 'Соперник';
    const myScore = (state.pvp.spectating && state.pvp.myFinalScore !== null)
      ? Math.round(state.pvp.myFinalScore)
      : Math.round(state.score);
    const oppScore = Math.round(res.oppScore || 0);
    const clockStr = state.pvp.overtime
      ? (isHC ? '08:00+' : '07:00+')
      : formatGameTime(state.nightProgress, state.mode);
    const outcomeLine = isWin ? '🏆 Победа' : (isDraw ? '🤝 Ничья' : '💀 Поражение');
    text = [
      '⚔️ 03:17. ДУЭЛЬ 1v1',
      `${outcomeLine} vs ${oppNick}`,
      `🎮 Режим: ${diffLabel} • ${variantLabel}`,
      `📊 Счёт: ${myScore} — ${oppScore}`,
      `⏰ Время: ${clockStr}`,
      `⚔️ Пакостей: ${state.pvp.attacksSent || 0} | 🛡️ Парирований: ${state.pvp.parries || 0}`,
      `✨ Золотых глотков: ${state.goldenSips} | 🥨 Комбо: ${state.combos}`,
      'kaplao.ru/gazyava'
    ].join('\n');
  } else {
    if (!state.lastResult) return;
    const r = state.lastResult;
    text = [
      '03:17. ПРОТОКОЛ ГАЗЯВА',
      `🏅 Ранг: ${r.rank || 'C'}`,
      `🏆 Очки: ${r.score}`,
      `🎮 Режим: ${r.modeName}`,
      `🏁 Концовка: ${r.endingTitle}`,
      `🎭 Достигнут: ${r.actName}`,
      `⏰ Время: ${r.clockStr}`,
      `✨ Золотых глотков: ${r.goldenSips} | 🥨 Комбо: ${r.combos}`,
      `🪙 Крышечек: ${r.capsEarned}`,
      `📖 Открыто концовок: ${r.unlocked}/${r.total}`,
      'kaplao.ru/gazyava'
    ].join('\n');
  }

  const showCopied = () => {
    if (copyBannerTimeout) clearTimeout(copyBannerTimeout);
    dom.copyBanner.classList.add('show');
    copyBannerTimeout = setTimeout(() => dom.copyBanner.classList.remove('show'), 2200);
  };

  const fallbackCopy = () => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, text.length);
      document.execCommand('copy');
      document.body.removeChild(ta);
      showCopied();
    } catch (err) {
      showToast('НЕ ВЫШЛО СКОПИРОВАТЬ — СДЕЛАЙ СКРИН, ВАСЬ!', 'info');
    }
  };

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(showCopied).catch(fallbackCopy);
  } else {
    fallbackCopy();
  }
}

export function renderEndMedals({ endingId = 'dawn_win', isWin = false, reasonCode = null } = {}) {
  if (!dom || !dom.endMedalsRow) return;
  dom.endMedalsRow.textContent = '';

  const medals = [];
  if ((state.critSips || 0) >= 4) {
    medals.push({ text: '💎 СНАЙПЕР', cls: 'medal-crit' });
  }
  if ((state.bestGoldStreak || 0) >= 5) {
    medals.push({ text: '🔥 МАШИНА', cls: 'medal-streak' });
  }
  if (state.pvp && state.pvp.active && (state.pvp.parries || 0) >= 3) {
    medals.push({ text: '🛡️ СТЕНА', cls: 'medal-wall' });
  }
  if ((state.peakPulse || 0) >= 190 && endingId !== 'energy_astral') {
    medals.push({ text: '⚡ ПСИХ', cls: 'medal-pulse' });
  }
  if (reasonCode === 'chase_complete' || reasonCode === 'opponent_failed_chase') {
    medals.push({ text: '🏆 КАМБЭК', cls: 'medal-comeback' });
  }
  if ((state.maxNoiseReached || 0) <= 50 && (isWin || (state.realElapsed || 0) >= 60)) {
    medals.push({ text: '🥷 ПРИЗРАК', cls: 'medal-ghost' });
  }

  const topMedals = medals.slice(0, 4);
  if (topMedals.length === 0) {
    dom.endMedalsRow.style.display = 'none';
    return;
  }

  topMedals.forEach((m) => {
    const chip = document.createElement('span');
    chip.className = `end-medal-chip ${m.cls}`;
    chip.textContent = m.text;
    dom.endMedalsRow.appendChild(chip);
  });
  dom.endMedalsRow.style.display = 'flex';
}

export function renderPvpSeriesBanner() {
  if (!dom || !dom.pvpSeriesBanner) return;
  if (!state.pvp || !state.pvp.active || state.pvp.isRanked || (state.pvp.seriesBestOf || 1) <= 1) {
    dom.pvpSeriesBanner.style.display = 'none';
    return;
  }

  const bestOf = state.pvp.seriesBestOf || 1;
  const winsNeeded = Math.ceil(bestOf / 2);
  const myW = state.pvp.seriesMyWins || 0;
  const oppW = state.pvp.seriesOppWins || 0;

  dom.pvpSeriesBanner.className = 'pvp-series-banner';
  if (myW >= winsNeeded) {
    dom.pvpSeriesBanner.classList.add('is-champion');
    dom.pvpSeriesBanner.textContent = `👑 ЧЕМПИОН СЕРИИ BO${bestOf}! (${myW} — ${oppW})`;
  } else if (oppW >= winsNeeded) {
    dom.pvpSeriesBanner.classList.add('is-lost');
    dom.pvpSeriesBanner.textContent = `💀 СЕРИЯ BO${bestOf} ПРОИГРАНА (${myW} — ${oppW})`;
  } else {
    dom.pvpSeriesBanner.classList.add('is-ongoing');
    dom.pvpSeriesBanner.textContent = `🏆 СЕРИЯ BO${bestOf}: ${myW} — ${oppW} (до ${winsNeeded} побед)`;
  }
  dom.pvpSeriesBanner.style.display = 'block';
}

export function renderPvpCompareBox() {
  if (!dom || !dom.pvpCompareBox) return;
  if (!state.pvp || !state.pvp.active) {
    dom.pvpCompareBox.style.display = 'none';
    return;
  }

  const box = dom.pvpCompareBox;
  box.textContent = '';
  box.style.display = 'block';

  const opp = state.pvp.oppSummary;
  const oppNick = (state.pvp.opponent && state.pvp.opponent.nick) || 'Соперник';
  const myPerkObj = state.pvpPerk ? PVP_PERKS[state.pvpPerk] : null;
  const oppPerkId = (opp && opp.perk) || (state.pvp.opponent && state.pvp.opponent.perk) || state.pvp.oppPerk;
  const oppPerkObj = oppPerkId ? PVP_PERKS[oppPerkId] : null;

  const head = document.createElement('div');
  head.className = 'pvp-cmp-row is-head';

  const hLeft = document.createElement('span');
  hLeft.className = 'pvp-cmp-val left';
  hLeft.textContent = myPerkObj ? `${myPerkObj.emoji} Ты` : 'Ты';

  const hMid = document.createElement('span');
  hMid.className = 'pvp-cmp-label';
  hMid.textContent = 'СВОДКА ДУЭЛИ';

  const hRight = document.createElement('span');
  hRight.className = 'pvp-cmp-val right';
  hRight.textContent = oppPerkObj ? `${oppNick} ${oppPerkObj.emoji}` : oppNick;

  head.appendChild(hLeft);
  head.appendChild(hMid);
  head.appendChild(hRight);
  box.appendChild(head);

  const streakMultFor = (st) => Number((1.0 + Math.min(5, Math.max(0, (st || 0) - 1)) * 0.1).toFixed(2));
  const myCrits = state.critSips || 0;
  const myGold = state.goldenSips || 0;
  const myBestStreak = state.bestGoldStreak || 0;
  const myStreakMult = streakMultFor(myBestStreak);
  const myPerf = state.perfectEvents || 0;
  const myTot = state.totalEvents || 0;
  const myAtk = state.pvp.attacksSent || 0;
  const myPar = state.pvp.parries || 0;

  const oppCrits = opp ? (Number(opp.crits) || 0) : (state.pvp.opponent ? (Number(state.pvp.opponent.crits) || 0) : null);
  const oppGold = opp ? (Number(opp.goldSips) || 0) : null;
  const oppBestStreak = opp ? (Number(opp.bestStreak) || 0) : null;
  const oppStreakMult = oppBestStreak != null ? streakMultFor(oppBestStreak) : null;
  const oppPerf = opp ? (Number(opp.perfectEvents) || 0) : null;
  const oppTot = opp ? (Number(opp.totalEvents) || 0) : null;
  const oppAtk = opp ? (Number(opp.attacksSent) || 0) : null;
  const oppPar = opp ? (Number(opp.parries) || 0) : null;

  const addCompareRow = (label, leftText, rightText, leftNum, rightNum) => {
    const row = document.createElement('div');
    row.className = 'pvp-cmp-row';

    const lEl = document.createElement('span');
    lEl.className = 'pvp-cmp-val left';
    lEl.textContent = leftText;

    const mEl = document.createElement('span');
    mEl.className = 'pvp-cmp-label';
    mEl.textContent = label;

    const rEl = document.createElement('span');
    rEl.className = 'pvp-cmp-val right';
    rEl.textContent = rightText;

    if (leftNum != null && rightNum != null && leftNum !== rightNum) {
      if (leftNum > rightNum) lEl.classList.add('is-better');
      else rEl.classList.add('is-better');
    }

    row.appendChild(lEl);
    row.appendChild(mEl);
    row.appendChild(rEl);
    box.appendChild(row);
  };

  addCompareRow(
    '💎 Криты',
    `${myCrits} / ${myGold}`,
    opp ? `${oppCrits} / ${oppGold}` : (oppCrits != null ? `${oppCrits} / …` : '—'),
    myCrits,
    oppCrits
  );
  addCompareRow(
    '🔥 Лучший стрик',
    `x${myStreakMult.toFixed(1)} (${myBestStreak})`,
    oppBestStreak != null ? `x${oppStreakMult.toFixed(1)} (${oppBestStreak})` : '—',
    myBestStreak,
    oppBestStreak
  );
  addCompareRow(
    '🎯 Ивенты без ош.',
    `${myPerf}/${myTot}`,
    opp ? `${oppPerf}/${oppTot}` : '—',
    myTot > 0 ? myPerf / myTot : null,
    opp && oppTot > 0 ? oppPerf / oppTot : null
  );
  addCompareRow(
    '⚔️ Атаки / 🛡️ Пар.',
    `${myAtk} / ${myPar}`,
    opp ? `${oppAtk} / ${oppPar}` : '—',
    myAtk + myPar,
    opp ? oppAtk + oppPar : null
  );

  if (state.pvp.isRanked || state.pvp.myEffortPct != null || state.pvp.oppEffortPct != null) {
    const myEff = state.pvp.myEffortPct;
    const oppEff = state.pvp.oppEffortPct;
    addCompareRow(
      '📊 КПД Вася',
      myEff != null ? `${myEff}%` : '⏳',
      oppEff != null ? `${oppEff}%` : '⏳',
      myEff,
      oppEff
    );
  }
}

/* ==========================================================================
   КОНТРОЛЛЕР 1v1 PVP ДУЭЛИ (TIER 3: SUPABASE REALTIME BROADCAST + PRESENCE)
   ========================================================================== */
import { PVP_ATTACK_META, PVP_LEAGUES, PVP_PERKS, DRINKS } from './config.js';
import { records } from './storage.js';
import { sound } from './audio.js';
import { state, formatGameTime } from './state.js';
import { RealtimeSocket, fetchPvpConfig } from './pvp-net.js';
import { freezeRunLog } from './runlog.js';
import { spawnParticles } from './particles.js';

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const VOTE_STAGE_CONFIG = {
  1: {
    stageLabel: 'ЭТАП 1/3 • СЛОЖНОСТЬ',
    defaultChoice: 'classic',
    optA: {
      value: 'classic',
      emoji: '🌙',
      title: 'КЛАССИКА',
      desc: '03:17→07:00 • 3 мин • Стандарт',
      shortLabel: '🌙 КЛАССИКА'
    },
    optB: {
      value: 'hardcore',
      emoji: '🔥',
      title: 'ХАРДКОР',
      desc: '02:00→08:00 • 3.5 мин • x1.2 очки',
      shortLabel: '🔥 ХАРДКОР'
    }
  },
  2: {
    stageLabel: 'ЭТАП 2/3 • ФОРМАТ',
    defaultChoice: 'dirty',
    optA: {
      value: 'dirty',
      emoji: '⚔️',
      title: 'ГРЯЗНАЯ ДУЭЛЬ',
      desc: 'С пакостями и парированием',
      shortLabel: '⚔️ ГРЯЗНАЯ ДУЭЛЬ'
    },
    optB: {
      value: 'clean',
      emoji: '🧊',
      title: 'ЧИСТЫЙ ЗАБЕГ',
      desc: 'Без атак, чистый скилл',
      shortLabel: '🧊 ЧИСТЫЙ ЗАБЕГ'
    }
  }
};

let dom = null;
let showToast = () => {};
let showActBanner = () => {};
let addNoise = () => {};
let openNightEvent = () => {};
let refreshGoldenZoneWidths = () => {};
let stopDrinking = () => {};
let stopVentingBurp = () => {};
let getPlayerIdentity = () => ({ id: '', nick: 'Вась', verified: false });
let getPlayerAuth = () => ({ signedIn: false, token: '', nickname: '', guestId: '', guestNickname: '' });
let saveGuestNicknameCb = (n) => n;
let startPvpGame = () => {};
let onPvpMatchEnded = () => {};
let onPvpRenderCompare = () => {};
let onPvpOpponentLeft = () => {};

// Deterministic mulberry32 PRNG
let rngFunc = null;
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function reseedPvpRng(seed) {
  rngFunc = mulberry32(Number(seed) || 1);
  syncAccum = 0;
  specPingAccum = 0;
  pvpMatchElapsed = 0;
  attackSeq = 0;
}

export function pvpRandom() {
  if (state.pvp && state.pvp.active && typeof rngFunc === 'function') {
    return rngFunc();
  }
  return Math.random();
}

// Runtime lobby / network state
let socket = null;
let roomChannel = null;
let matchChannel = null;

let lobbyView = 'entry'; // 'entry' | 'quick' | 'room' | 'match'
let myJoinedAt = 0;
let myReady = false;
let myRematchReady = false;
let oppRematchReady = false;
let startingMatch = false;
let countdownTimer = null;
let countdownEndTimeout = null;
let syncAccum = 0;
let specPingAccum = 0;
let pvpMatchElapsed = 0;
let attackSeq = 0;
let currentPresenceList = [];

// Ranked matchmaking & match settlement runtime state
let rankedSearching = false;
let rankedPollTimer = null;
let rankedSearchSeq = 0;
let rankedMatchJoinTimeout = null;
let rankedSubmitSeq = 0;

// 2-Stage 50/50 Pre-Match Voting + Stage 3 Tactical Perk Draft state
let votingActive = false;
let voteMatchSeed = 0;
let voteCoinSeed = 0;
let voteStage = 1;
let voteTimeLeft = 7.0;
let voteResolving = false;
let voteResolvedDifficulty = 'classic';
let voteResolvedVariant = 'dirty';
let voteMyPicks = { 1: null, 2: null };
let voteOppPicks = { 1: null, 2: null };
let myDraftPerk = null;
let oppDraftPerk = null;
let voteTickInterval = null;
let voteRouletteTimeout = null;
let votePhaseTimeout1 = null;
let votePhaseTimeout2 = null;
let voteStartRetryTimeout = null;

// Газява-ТВ (Live Spectator Split-Screen) runtime state
let tvPlayers = [null, null];
let tvFeed = [];
let tvViewerCount = 0;
let tvMeta = { bestOf: 1, round: 1, difficulty: 'classic', variant: 'dirty', phaseText: '⏳ Ожидание игроков...' };
let tvColRefs = null;

// Animated ELO bar timers
let eloAnimRafId = null;
let eloAnimTimeouts = [];

function generateRoomCode() {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += ROOM_ALPHABET.charAt(Math.floor(Math.random() * ROOM_ALPHABET.length));
  }
  return code;
}

function normalizeRoomCode(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4);
}

function setStatusMsg(text, isError = false) {
  if (!dom || !dom.pvpStatusMsg) return;
  dom.pvpStatusMsg.textContent = text || '';
  dom.pvpStatusMsg.classList.toggle('error', Boolean(isError));
}

function updateLobbyViews() {
  if (!dom) return;
  if (dom.pvpEntryView) dom.pvpEntryView.style.display = lobbyView === 'entry' ? 'block' : 'none';
  if (dom.pvpQuickView) dom.pvpQuickView.style.display = lobbyView === 'quick' ? 'block' : 'none';
  if (dom.pvpRoomView) dom.pvpRoomView.style.display = lobbyView === 'room' ? 'block' : 'none';

  if (dom.pvpWinLoss) {
    const w = records.pvpWins || 0;
    const l = records.pvpLosses || 0;
    dom.pvpWinLoss.textContent = `⚔️ Дуэли: ${w} побед • ${l} поражений`;
  }
}

function renderPlayerSlots(players) {
  if (!dom || !dom.pvpSlots) return;
  dom.pvpSlots.innerHTML = '';

  for (let i = 0; i < 2; i++) {
    const p = players[i] || null;
    const slot = document.createElement('div');
    slot.className = 'pvp-slot' + (p ? ' occupied' : ' empty') + (p && p.ready ? ' ready' : '');

    const left = document.createElement('div');
    left.className = 'pvp-slot-left';

    const roleTag = document.createElement('span');
    roleTag.className = 'pvp-slot-role';
    roleTag.textContent = i === 0 ? '👑 ХОСТ' : '⚔️ ГОСТЬ';

    const nickEl = document.createElement('span');
    nickEl.className = 'pvp-slot-nick';
    if (p) {
      const isMe = p.playerId === state.pvp.myId;
      nickEl.textContent = (p.nick || 'Вась') + (p.verified ? ' ✓' : '') + (isMe ? ' (Ты)' : '');
    } else {
      nickEl.textContent = 'Ожидание соперника...';
    }

    left.appendChild(roleTag);
    left.appendChild(nickEl);

    const badge = document.createElement('span');
    badge.className = 'pvp-slot-badge' + (p && p.ready ? ' is-ready' : '');
    badge.textContent = p ? (p.ready ? '✅ ГОТОВ' : '⏳ НЕ ГОТОВ') : '—';

    slot.appendChild(left);
    slot.appendChild(badge);
    dom.pvpSlots.appendChild(slot);
  }
}

function updateReadyButtonUI() {
  if (!dom || !dom.pvpReadyBtn) return;
  dom.pvpReadyBtn.classList.toggle('is-ready', myReady);
  dom.pvpReadyBtn.textContent = myReady ? '⏳ ОТМЕНИТЬ ГОТОВНОСТЬ' : '✅ ГОТОВ К ДУЭЛИ';
}

function clearRoomQueryParam() {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('room') || url.searchParams.has('watch')) {
      url.searchParams.delete('room');
      url.searchParams.delete('watch');
      const nextUrl = url.pathname + (url.searchParams.toString() ? `?${url.searchParams.toString()}` : '') + url.hash;
      window.history.replaceState({}, '', nextUrl);
    }
  } catch (err) {}
}

function isSeriesOngoing() {
  if (!state.pvp || state.pvp.isRanked) return false;
  const bestOf = state.pvp.seriesBestOf || 1;
  if (bestOf <= 1) return false;
  const winsNeeded = Math.ceil(bestOf / 2);
  return (state.pvp.seriesMyWins || 0) < winsNeeded && (state.pvp.seriesOppWins || 0) < winsNeeded;
}

function renderSeriesControls() {
  if (!dom || !dom.pvpSeriesRow) return;
  const showSeries = !state.pvp.isRanked && !state.pvp.isTvSpectator && lobbyView === 'room';
  dom.pvpSeriesRow.style.display = showSeries ? 'flex' : 'none';
  if (!showSeries) return;

  const activeBo = state.pvp.seriesBestOf || 1;
  const isHost = state.pvp.role === 'host';
  if (Array.isArray(dom.pvpSeriesBtns)) {
    dom.pvpSeriesBtns.forEach((btn) => {
      const bo = Number(btn.dataset.bo) || 1;
      btn.classList.toggle('active', bo === activeBo);
      btn.disabled = !isHost;
    });
  }
}

async function ensureConnectedSocket() {
  const cfg = await fetchPvpConfig();
  if (!cfg || !cfg.enabled || !cfg.wsUrl) {
    setStatusMsg('⚠️ Мультиплеер временно не настроен на сервере.', true);
    return null;
  }

  if (socket && socket.isOpen()) {
    return socket;
  }

  socket = new RealtimeSocket();
  socket.onDisconnect = () => {
    if (state.pvp.active && state.phase === 'playing') {
      onPvpMatchEnded('lose', 'self_disconnect', null, state.pvp.opponent.finalScore ?? state.pvp.opponent.score);
      return;
    }
    if (votingActive || startingMatch) {
      abortVoting();
      if (countdownTimer) {
        clearInterval(countdownTimer);
        countdownTimer = null;
      }
      if (countdownEndTimeout) {
        clearTimeout(countdownEndTimeout);
        countdownEndTimeout = null;
      }
      if (dom && dom.pvpCountdown) dom.pvpCountdown.style.display = 'none';
      startingMatch = false;
      myReady = false;
      updateReadyButtonUI();
      roomChannel = null;
      matchChannel = null;
      lobbyView = 'entry';
      updateLobbyViews();
      if (dom && dom.startScreen) dom.startScreen.classList.add('visible');
      if (dom && dom.pvpModal) dom.pvpModal.classList.add('open');
      setStatusMsg('⚠️ Соединение с сервером дуэлей прервалось.', true);
      return;
    }
    if (state.pvp.isTvSpectator) {
      roomChannel = null;
      tvMeta.phaseText = '⚠️ Эфир прервался (нет связи)';
      renderTvOverlay();
      pushTvFeed('⚠️ Соединение с сервером эфира прервалось.', 'ko');
      return;
    }
    if (roomChannel || matchChannel) {
      roomChannel = null;
      matchChannel = null;
      lobbyView = 'entry';
      updateLobbyViews();
      setStatusMsg('⚠️ Соединение с сервером дуэлей прервалось.', true);
    }
  };

  setStatusMsg('📡 Подключение к серверу дуэлей...');
  try {
    await socket.connect(cfg.wsUrl, cfg.apiKey);
    setStatusMsg('');
    return socket;
  } catch (err) {
    setStatusMsg('⚠️ Не удалось подключиться к серверу дуэлей.', true);
    return null;
  }
}

function refreshMyIdentity() {
  const idObj = getPlayerIdentity();
  state.pvp.myId = idObj.id;
  state.pvp.myNick = idObj.nick || 'Вась';
  state.pvp.myVerified = Boolean(idObj.verified);
}

function buildMyPresenceMeta(extra = {}) {
  if (state.pvp.isTvSpectator) {
    return {
      playerId: state.pvp.myId,
      nick: state.pvp.myNick,
      role: 'spectator',
      joinedAt: myJoinedAt,
      ...extra
    };
  }
  const meta = {
    playerId: state.pvp.myId,
    nick: state.pvp.myNick,
    verified: state.pvp.myVerified,
    role: 'player',
    joinedAt: myJoinedAt,
    ready: myReady,
    ...extra
  };
  if (!state.pvp.isRanked && state.pvp.role === 'host') {
    meta.seriesBestOf = state.pvp.seriesBestOf || 1;
  }
  return meta;
}

function clearVoteTimers() {
  if (voteTickInterval) {
    clearInterval(voteTickInterval);
    voteTickInterval = null;
  }
  if (voteRouletteTimeout) {
    clearTimeout(voteRouletteTimeout);
    voteRouletteTimeout = null;
  }
  if (votePhaseTimeout1) {
    clearTimeout(votePhaseTimeout1);
    votePhaseTimeout1 = null;
  }
  if (votePhaseTimeout2) {
    clearTimeout(votePhaseTimeout2);
    votePhaseTimeout2 = null;
  }
  if (voteStartRetryTimeout) {
    clearTimeout(voteStartRetryTimeout);
    voteStartRetryTimeout = null;
  }
}

function resetVoteButtonClasses() {
  if (!dom) return;
  [dom.pvpVoteOptA, dom.pvpVoteOptB].forEach((btn) => {
    if (!btn) return;
    btn.classList.remove('vote-selected', 'vote-winner', 'vote-winner-pop', 'vote-loser', 'vote-roulette');
    btn.disabled = false;
  });
}

function resetCoinArena() {
  if (!dom) return;
  if (dom.pvpCoinArena) dom.pvpCoinArena.style.display = 'none';
  if (dom.pvpCoinDisc) {
    dom.pvpCoinDisc.classList.remove('coin-locked');
    dom.pvpCoinDisc.style.transition = 'none';
    dom.pvpCoinDisc.style.transform = 'rotateY(0deg)';
  }
}

function abortVoting() {
  clearVoteTimers();
  votingActive = false;
  voteResolving = false;
  voteMyPicks = { 1: null, 2: null };
  voteOppPicks = { 1: null, 2: null };
  myDraftPerk = null;
  oppDraftPerk = null;
  resetVoteButtonClasses();
  resetCoinArena();
  if (dom) {
    if (dom.pvpVoteGrid) dom.pvpVoteGrid.style.display = 'grid';
    if (dom.pvpPerkGrid) {
      dom.pvpPerkGrid.style.display = 'none';
      dom.pvpPerkGrid.textContent = '';
    }
    if (dom.pvpVoteSub) dom.pvpVoteSub.textContent = 'Голосуйте оба! При ничьей решает монетка 50/50 🎲';
    if (dom.pvpVoteBadgesA) dom.pvpVoteBadgesA.textContent = '';
    if (dom.pvpVoteBadgesB) dom.pvpVoteBadgesB.textContent = '';
    if (dom.pvpVoteResult) {
      dom.pvpVoteResult.textContent = '';
      dom.pvpVoteResult.className = 'pvp-vote-result';
    }
    if (dom.pvpVoteModal) dom.pvpVoteModal.classList.remove('open');
  }
}

function renderVoteBadges() {
  if (!dom) return;
  const cfg = VOTE_STAGE_CONFIG[voteStage];
  if (!cfg) return;

  const appendBadge = (container, label, isMe) => {
    if (!container) return;
    const badge = document.createElement('span');
    badge.className = 'pvp-vote-badge' + (isMe ? ' is-me' : ' is-opp');
    badge.textContent = label;
    container.appendChild(badge);
  };

  if (dom.pvpVoteBadgesA) dom.pvpVoteBadgesA.innerHTML = '';
  if (dom.pvpVoteBadgesB) dom.pvpVoteBadgesB.innerHTML = '';

  const myPick = voteMyPicks[voteStage];
  const oppPick = voteOppPicks[voteStage];
  const myLabel = `${state.pvp.myNick || 'Вась'} (Ты)`;
  const oppLabel = state.pvp.opponent.nick || 'Соперник';

  if (myPick === cfg.optA.value) appendBadge(dom.pvpVoteBadgesA, myLabel, true);
  else if (myPick === cfg.optB.value) appendBadge(dom.pvpVoteBadgesB, myLabel, true);

  if (oppPick === cfg.optA.value) appendBadge(dom.pvpVoteBadgesA, oppLabel, false);
  else if (oppPick === cfg.optB.value) appendBadge(dom.pvpVoteBadgesB, oppLabel, false);
}

function advanceAfterVoteStage(stage) {
  if (!votingActive) return;
  if (stage === 1) {
    enterVoteStage(2);
    return;
  }
  if (stage === 2) {
    enterPerkDraftStage(voteResolvedVariant);
    return;
  }
  const seed = voteMatchSeed;
  const difficulty = voteResolvedDifficulty;
  const variant = voteResolvedVariant;
  abortVoting();
  state.pvp.difficulty = difficulty;
  state.pvp.variant = variant;
  runStartCountdown(seed, difficulty, variant, 3000);
}

function renderPerkDraftBadges() {
  if (!dom || !dom.pvpPerkGrid) return;
  const myLabel = `${state.pvp.myNick || 'Вась'} (Ты)`;
  const oppLabel = state.pvp.opponent.nick || 'Соперник';

  const btns = dom.pvpPerkGrid.querySelectorAll('.pvp-perk-btn');
  btns.forEach((btn) => {
    const perkId = btn.dataset.perk;
    btn.classList.toggle('perk-selected', myDraftPerk === perkId);
    const badgesWrap = btn.querySelector('.pvp-vote-badges');
    if (!badgesWrap) return;
    badgesWrap.textContent = '';
    if (myDraftPerk === perkId) {
      const b = document.createElement('span');
      b.className = 'pvp-vote-badge is-me';
      b.textContent = myLabel;
      badgesWrap.appendChild(b);
    }
    if (oppDraftPerk === perkId) {
      const b = document.createElement('span');
      b.className = 'pvp-vote-badge is-opp';
      b.textContent = oppLabel;
      badgesWrap.appendChild(b);
    }
  });
}

function submitPerkPick(perkId) {
  if (!votingActive || voteResolving || voteStage !== 3) return;
  const perk = PVP_PERKS[perkId];
  if (!perk || !perk.modes.includes(voteResolvedVariant)) return;
  if (myDraftPerk === perkId) return;

  sound.unlock();
  sound.playClick();
  myDraftPerk = perkId;
  renderPerkDraftBadges();

  if (roomChannel) {
    roomChannel.broadcast({
      kind: 'perk_pick',
      senderId: state.pvp.myId,
      perk: perkId
    });
  }

  if (dom && dom.pvpVoteResult && !voteResolving) {
    dom.pvpVoteResult.textContent = `🃏 Выбрано: ${perk.emoji} ${perk.title} (можно сменить до 0с)`;
  }
}

function resolvePerkDraft() {
  if (!votingActive || voteResolving || voteStage !== 3) return;
  voteResolving = true;
  clearVoteTimers();

  const finalMy = myDraftPerk && PVP_PERKS[myDraftPerk]?.modes.includes(voteResolvedVariant)
    ? myDraftPerk
    : 'stealth';
  const finalOpp = oppDraftPerk && PVP_PERKS[oppDraftPerk]?.modes.includes(voteResolvedVariant)
    ? oppDraftPerk
    : 'stealth';

  myDraftPerk = finalMy;
  oppDraftPerk = finalOpp;
  state.pvp.myPerk = finalMy;
  state.pvp.oppPerk = finalOpp;
  state.pvp.opponent.perk = finalOpp;

  if (dom && dom.pvpPerkGrid) {
    const btns = dom.pvpPerkGrid.querySelectorAll('.pvp-perk-btn');
    btns.forEach((btn) => {
      btn.disabled = true;
      btn.classList.toggle('perk-locked', btn.dataset.perk === finalMy);
    });
  }
  renderPerkDraftBadges();

  const myObj = PVP_PERKS[finalMy];
  const oppObj = PVP_PERKS[finalOpp];
  if (dom && dom.pvpVoteResult) {
    dom.pvpVoteResult.textContent = `🃏 Ты: ${myObj.emoji} ${myObj.title} • Соперник: ${oppObj.emoji} ${oppObj.title}`;
    dom.pvpVoteResult.className = 'pvp-vote-result locked';
  }
  sound.unlock();
  sound.playBuy();

  const seed = voteMatchSeed;
  const difficulty = voteResolvedDifficulty;
  const variant = voteResolvedVariant;
  votePhaseTimeout1 = setTimeout(() => {
    if (!votingActive) return;
    abortVoting();
    state.pvp.difficulty = difficulty;
    state.pvp.variant = variant;
    runStartCountdown(seed, difficulty, variant, 3000);
  }, 600);
}

function enterPerkDraftStage(variant) {
  clearVoteTimers();
  voteStage = 3;
  voteResolving = false;
  voteTimeLeft = 5.0;
  myDraftPerk = null;
  if (oppDraftPerk && !PVP_PERKS[oppDraftPerk]?.modes.includes(variant)) {
    oppDraftPerk = null;
  }

  resetCoinArena();
  if (dom) {
    if (dom.pvpVoteGrid) dom.pvpVoteGrid.style.display = 'none';
    if (dom.pvpVoteStage) dom.pvpVoteStage.textContent = 'ЭТАП 3/3 • ТАКТИЧЕСКИЙ ПЕРК';
    if (dom.pvpVoteSub) dom.pvpVoteSub.textContent = 'Выбери тактический перк на ночь (можно менять до 0с)';
    if (dom.pvpVoteTimer) {
      dom.pvpVoteTimer.textContent = '5с';
      dom.pvpVoteTimer.classList.remove('urgent');
    }
    if (dom.pvpVoteResult) {
      dom.pvpVoteResult.textContent = 'Выбери перк (по умолчанию: 🥷 Тихоня)';
      dom.pvpVoteResult.className = 'pvp-vote-result';
    }
    if (dom.pvpPerkGrid) {
      dom.pvpPerkGrid.textContent = '';
      dom.pvpPerkGrid.style.display = 'grid';

      const available = Object.values(PVP_PERKS).filter((p) => p.modes.includes(variant));
      available.forEach((p) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pvp-perk-btn';
        btn.dataset.perk = p.id;

        const em = document.createElement('span');
        em.className = 'pvp-perk-emoji';
        em.textContent = p.emoji;

        const ttl = document.createElement('span');
        ttl.className = 'pvp-perk-title';
        ttl.textContent = p.title;

        const dsc = document.createElement('span');
        dsc.className = 'pvp-perk-desc';
        dsc.textContent = p.desc;

        const badges = document.createElement('div');
        badges.className = 'pvp-vote-badges';

        btn.appendChild(em);
        btn.appendChild(ttl);
        btn.appendChild(dsc);
        btn.appendChild(badges);
        btn.addEventListener('click', () => submitPerkPick(p.id));
        dom.pvpPerkGrid.appendChild(btn);
      });
      renderPerkDraftBadges();
    }
  }

  voteTickInterval = setInterval(() => {
    if (!votingActive || voteResolving) return;
    voteTimeLeft = Math.max(0, voteTimeLeft - 0.1);
    if (dom && dom.pvpVoteTimer) {
      dom.pvpVoteTimer.textContent = `${Math.max(0, Math.ceil(voteTimeLeft))}с`;
      dom.pvpVoteTimer.classList.toggle('urgent', voteTimeLeft <= 2.0);
    }
    if (voteTimeLeft <= 0) {
      resolvePerkDraft();
    }
  }, 100);
}

function resolveVoteStage(stage) {
  if (!votingActive || voteResolving || voteStage !== stage) return;
  voteResolving = true;
  clearVoteTimers();

  const cfg = VOTE_STAGE_CONFIG[stage];
  const myVote = voteMyPicks[stage] || cfg.defaultChoice;
  const oppVote = voteOppPicks[stage] || cfg.defaultChoice;
  voteMyPicks[stage] = myVote;
  voteOppPicks[stage] = oppVote;

  if (dom) {
    if (dom.pvpVoteOptA) {
      dom.pvpVoteOptA.disabled = true;
      dom.pvpVoteOptA.classList.remove('vote-selected');
    }
    if (dom.pvpVoteOptB) {
      dom.pvpVoteOptB.disabled = true;
      dom.pvpVoteOptB.classList.remove('vote-selected');
    }
  }
  renderVoteBadges();

  const applyWinnerVisuals = (winnerValue) => {
    const isA = winnerValue === cfg.optA.value;
    if (dom && dom.pvpVoteOptA) {
      dom.pvpVoteOptA.classList.remove('vote-roulette');
      dom.pvpVoteOptA.classList.add(isA ? 'vote-winner' : 'vote-loser');
      if (isA) dom.pvpVoteOptA.classList.add('vote-winner-pop');
    }
    if (dom && dom.pvpVoteOptB) {
      dom.pvpVoteOptB.classList.remove('vote-roulette');
      dom.pvpVoteOptB.classList.add(!isA ? 'vote-winner' : 'vote-loser');
      if (!isA) dom.pvpVoteOptB.classList.add('vote-winner-pop');
    }
    return isA ? dom?.pvpVoteOptA : dom?.pvpVoteOptB;
  };

  const burstOnWinButton = (btn, count) => {
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      spawnParticles('gold', rect.left + rect.width / 2, rect.top + rect.height / 2, count);
    }
  };

  if (myVote === oppVote) {
    const winner = myVote;
    const winnerOpt = winner === cfg.optA.value ? cfg.optA : cfg.optB;
    if (stage === 1) voteResolvedDifficulty = winner;
    else voteResolvedVariant = winner;

    const winBtn = applyWinnerVisuals(winner);
    if (dom && dom.pvpVoteResult) {
      dom.pvpVoteResult.textContent = `✅ ЕДИНОГЛАСНО: ${winnerOpt.shortLabel}`;
      dom.pvpVoteResult.className = 'pvp-vote-result unanimous';
    }
    sound.unlock();
    sound.playAscension(false);
    burstOnWinButton(winBtn, 12);

    votePhaseTimeout1 = setTimeout(() => {
      advanceAfterVoteStage(stage);
    }, 950);
    return;
  }

  // Deterministic 50/50 coin flip identical on both clients
  const flipVal = mulberry32((voteCoinSeed ^ (stage * 2654435761)) >>> 0)();
  const winner = flipVal < 0.5 ? cfg.optA.value : cfg.optB.value;
  const winnerOpt = winner === cfg.optA.value ? cfg.optA : cfg.optB;
  const targetSide = winner === cfg.optA.value ? 0 : 1;
  if (stage === 1) voteResolvedDifficulty = winner;
  else voteResolvedVariant = winner;

  if (dom) {
    if (dom.pvpCoinArena) dom.pvpCoinArena.style.display = 'flex';
    if (dom.pvpCoinFaceA) dom.pvpCoinFaceA.textContent = cfg.optA.emoji;
    if (dom.pvpCoinFaceB) dom.pvpCoinFaceB.textContent = cfg.optB.emoji;
    if (dom.pvpVoteResult) {
      dom.pvpVoteResult.textContent = '🎲 50/50 МОНЕТКА...';
      dom.pvpVoteResult.className = 'pvp-vote-result coinflip';
    }
  }

  const delays = [55, 60, 68, 76, 86, 98, 112, 130, 152, 178, 210, 250, 295, 340];
  const startSide = (targetSide + (delays.length - 1)) % 2;
  let coinDeg = startSide === 0 ? 180 : 0;

  if (dom && dom.pvpCoinDisc) {
    dom.pvpCoinDisc.classList.remove('coin-locked');
    dom.pvpCoinDisc.style.transition = 'none';
    dom.pvpCoinDisc.style.transform = `rotateY(${coinDeg}deg)`;
    void dom.pvpCoinDisc.offsetWidth;
  }

  const runFlipStep = (i) => {
    if (!votingActive) return;
    const side = (startSide + i) % 2;
    coinDeg += 180;

    if (dom && dom.pvpCoinDisc) {
      dom.pvpCoinDisc.style.transition = `transform ${Math.max(45, delays[i] - 8)}ms cubic-bezier(0.22, 0.85, 0.36, 1)`;
      dom.pvpCoinDisc.style.transform = `rotateY(${coinDeg}deg)`;
    }
    if (dom && dom.pvpVoteOptA) dom.pvpVoteOptA.classList.toggle('vote-roulette', side === 0);
    if (dom && dom.pvpVoteOptB) dom.pvpVoteOptB.classList.toggle('vote-roulette', side === 1);

    sound.unlock();
    sound.playRouletteTick(i, delays.length);

    if (i < delays.length - 1) {
      voteRouletteTimeout = setTimeout(() => runFlipStep(i + 1), delays[i]);
      return;
    }

    votePhaseTimeout1 = setTimeout(() => {
      if (!votingActive) return;
      const winBtn = applyWinnerVisuals(winner);
      if (dom && dom.pvpCoinDisc) {
        dom.pvpCoinDisc.classList.add('coin-locked');
        dom.pvpCoinDisc.style.transition = 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.22s ease, filter 0.22s ease';
        dom.pvpCoinDisc.style.transform = `rotateY(${coinDeg}deg) scale(1.12)`;
      }
      if (dom && dom.pvpVoteResult) {
        dom.pvpVoteResult.textContent = `🎲 ВЫПАЛО: ${winnerOpt.shortLabel}`;
        dom.pvpVoteResult.className = 'pvp-vote-result locked';
      }
      sound.unlock();
      sound.playAscension(false);
      burstOnWinButton(winBtn, 24);

      votePhaseTimeout2 = setTimeout(() => {
        advanceAfterVoteStage(stage);
      }, 1150);
    }, delays[i]);
  };

  runFlipStep(0);
}

function enterVoteStage(stage) {
  clearVoteTimers();
  voteStage = stage;
  voteResolving = false;
  voteTimeLeft = 7.0;

  const cfg = VOTE_STAGE_CONFIG[stage];
  if (!cfg) return;

  resetVoteButtonClasses();
  resetCoinArena();
  if (dom) {
    if (dom.pvpVoteGrid) dom.pvpVoteGrid.style.display = 'grid';
    if (dom.pvpPerkGrid) {
      dom.pvpPerkGrid.style.display = 'none';
      dom.pvpPerkGrid.textContent = '';
    }
    if (dom.pvpVoteSub) dom.pvpVoteSub.textContent = 'Голосуйте оба! При ничьей решает монетка 50/50 🎲';
    if (dom.pvpVoteStage) dom.pvpVoteStage.textContent = cfg.stageLabel;
    if (dom.pvpVoteTimer) {
      dom.pvpVoteTimer.textContent = '7с';
      dom.pvpVoteTimer.classList.remove('urgent');
    }
    if (dom.pvpVoteOptAEmoji) dom.pvpVoteOptAEmoji.textContent = cfg.optA.emoji;
    if (dom.pvpVoteOptATitle) dom.pvpVoteOptATitle.textContent = cfg.optA.title;
    if (dom.pvpVoteOptADesc) dom.pvpVoteOptADesc.textContent = cfg.optA.desc;

    if (dom.pvpVoteOptBEmoji) dom.pvpVoteOptBEmoji.textContent = cfg.optB.emoji;
    if (dom.pvpVoteOptBTitle) dom.pvpVoteOptBTitle.textContent = cfg.optB.title;
    if (dom.pvpVoteOptBDesc) dom.pvpVoteOptBDesc.textContent = cfg.optB.desc;

    if (dom.pvpVoteResult) {
      dom.pvpVoteResult.textContent = 'Выбери вариант — можно поменять до 0с';
      dom.pvpVoteResult.className = 'pvp-vote-result';
    }
  }

  renderVoteBadges();

  voteTickInterval = setInterval(() => {
    if (!votingActive || voteResolving) return;
    voteTimeLeft = Math.max(0, voteTimeLeft - 0.1);
    if (dom && dom.pvpVoteTimer) {
      dom.pvpVoteTimer.textContent = `${Math.max(0, Math.ceil(voteTimeLeft))}с`;
      dom.pvpVoteTimer.classList.toggle('urgent', voteTimeLeft <= 2.5);
    }
    if (voteTimeLeft <= 0) {
      resolveVoteStage(stage);
    }
  }, 100);
}

function submitVotePick(choice) {
  if (!votingActive || voteResolving) return;
  const cfg = VOTE_STAGE_CONFIG[voteStage];
  if (!cfg) return;
  if (choice !== cfg.optA.value && choice !== cfg.optB.value) return;
  if (voteMyPicks[voteStage] === choice) return;

  sound.unlock();
  sound.playClick();

  voteMyPicks[voteStage] = choice;
  if (dom) {
    if (dom.pvpVoteOptA) {
      dom.pvpVoteOptA.classList.toggle('vote-selected', choice === cfg.optA.value);
    }
    if (dom.pvpVoteOptB) {
      dom.pvpVoteOptB.classList.toggle('vote-selected', choice === cfg.optB.value);
    }
  }
  renderVoteBadges();

  if (roomChannel) {
    roomChannel.broadcast({
      kind: 'vote_pick',
      senderId: state.pvp.myId,
      stage: voteStage,
      choice
    });
  }

  if (dom && dom.pvpVoteResult && !voteResolving) {
    if (voteMyPicks[voteStage] && voteOppPicks[voteStage]) {
      dom.pvpVoteResult.textContent = '⏳ Оба выбрали! Можно сменить до конца таймера...';
    } else {
      dom.pvpVoteResult.textContent = '✅ Голос учтён — можно поменять до 0с';
    }
  }
}

function startVoting(seed, voteSeed) {
  abortVoting();
  cancelEloAnimation();
  if (countdownTimer) {
    clearInterval(countdownTimer);
    countdownTimer = null;
  }
  if (countdownEndTimeout) {
    clearTimeout(countdownEndTimeout);
    countdownEndTimeout = null;
  }
  if (dom && dom.pvpCountdown) dom.pvpCountdown.style.display = 'none';

  votingActive = true;
  startingMatch = true;
  voteMatchSeed = Number(seed) || 1;
  voteCoinSeed = Number(voteSeed) || 1;
  state.pvp.seed = voteMatchSeed;
  state.pvp.voteSeed = voteCoinSeed;
  state.pvp.myPerk = null;
  state.pvp.oppPerk = null;
  voteResolvedDifficulty = 'classic';
  voteResolvedVariant = 'dirty';

  if (!state.pvp.isRanked && (state.pvp.seriesBestOf || 1) > 1) {
    const winsNeeded = Math.ceil(state.pvp.seriesBestOf / 2);
    if ((state.pvp.seriesMyWins || 0) >= winsNeeded || (state.pvp.seriesOppWins || 0) >= winsNeeded) {
      state.pvp.seriesMyWins = 0;
      state.pvp.seriesOppWins = 0;
      state.pvp.seriesRound = 1;
    } else if (state.pvp.active && state.phase === 'ended') {
      state.pvp.seriesRound = (state.pvp.seriesRound || 1) + 1;
    }
  }

  myReady = false;
  myRematchReady = false;
  oppRematchReady = false;
  updateReadyButtonUI();
  if (roomChannel) {
    roomChannel.track(buildMyPresenceMeta({ ready: false }));
  }

  closePvpModal();
  if (dom && dom.endScreen) dom.endScreen.classList.remove('visible');
  if (dom && dom.startScreen) dom.startScreen.classList.remove('visible');
  if (dom && dom.pvpVoteModal) dom.pvpVoteModal.classList.add('open');

  enterVoteStage(1);
}

function triggerHostVoteStart() {
  if (!roomChannel || votingActive) return;
  const seed = state.pvp.isRanked && state.pvp.seed
    ? Number(state.pvp.seed)
    : Math.floor(Math.random() * 2147483646) + 1;
  const voteSeed = state.pvp.isRanked && state.pvp.voteSeed
    ? Number(state.pvp.voteSeed)
    : Math.floor(Math.random() * 2147483646) + 1;
  roomChannel.broadcast({
    kind: 'vote_start',
    senderId: state.pvp.myId,
    seed,
    voteSeed
  });
  startVoting(seed, voteSeed);
  voteStartRetryTimeout = setTimeout(() => {
    voteStartRetryTimeout = null;
    if (roomChannel && votingActive && voteStage === 1 && !voteOppPicks[1]) {
      roomChannel.broadcast({
        kind: 'vote_start',
        senderId: state.pvp.myId,
        seed,
        voteSeed
      });
    }
  }, 350);
}

function runStartCountdown(seed, difficulty, variant, countdownMs = 3000) {
  cancelEloAnimation();
  if (countdownTimer) {
    clearInterval(countdownTimer);
    countdownTimer = null;
  }
  if (countdownEndTimeout) {
    clearTimeout(countdownEndTimeout);
    countdownEndTimeout = null;
  }

  const resolvedDiff = difficulty === 'hardcore' ? 'hardcore' : 'classic';
  const resolvedVar = variant === 'clean' ? 'clean' : 'dirty';

  lobbyView = 'match';
  myReady = false;
  myRematchReady = false;
  oppRematchReady = false;
  updateReadyButtonUI();
  if (roomChannel) {
    roomChannel.track(buildMyPresenceMeta({ ready: false }));
  }

  closePvpModal();
  if (dom && dom.pvpVoteModal) dom.pvpVoteModal.classList.remove('open');
  if (dom && dom.endScreen) dom.endScreen.classList.remove('visible');
  if (dom && dom.startScreen) dom.startScreen.classList.remove('visible');

  const overlay = dom ? dom.pvpCountdown : null;
  const numEl = dom ? dom.pvpCountdownNum : null;
  const subEl = dom ? dom.pvpCountdownSub : null;

  if (overlay) overlay.style.display = 'flex';
  if (subEl) {
    const diffLabel = resolvedDiff === 'hardcore' ? '🔥 ХАРДКОР' : '🌙 КЛАССИКА';
    const varLabel = resolvedVar === 'dirty' ? '⚔️ ГРЯЗНАЯ ДУЭЛЬ' : '🧊 ЧИСТЫЙ ЗАБЕГ';
    subEl.textContent = `${diffLabel} • ${varLabel} vs ${state.pvp.opponent.nick}`;
  }

  const steps = Math.max(1, Math.round((countdownMs || 3000) / 1000));
  let left = steps;

  const showStep = () => {
    if (left > 0) {
      if (numEl) numEl.textContent = String(left);
      sound.unlock();
      sound.playClick();
      left--;
    } else {
      if (numEl) numEl.textContent = resolvedDiff === 'hardcore' ? '02:00!' : '03:17!';
      sound.unlock();
      sound.playPssh(false);
      clearInterval(countdownTimer);
      countdownTimer = null;
      countdownEndTimeout = setTimeout(() => {
        countdownEndTimeout = null;
        if (overlay) overlay.style.display = 'none';
        startingMatch = false;
        myReady = false;
        myRematchReady = false;
        oppRematchReady = false;
        updateReadyButtonUI();
        startPvpGame(seed, resolvedDiff, resolvedVar);
      }, 420);
    }
  };

  showStep();
  countdownTimer = setInterval(showStep, 850);
}

function makeTvPlayerSnapshot(presenceObj = null) {
  return {
    id: presenceObj ? presenceObj.playerId : '',
    nick: presenceObj ? (presenceObj.nick || 'Игрок') : 'Ожидание...',
    verified: Boolean(presenceObj && presenceObj.verified),
    ready: Boolean(presenceObj && presenceObj.ready),
    perk: null,
    score: 0,
    thirst: 34,
    noise: 0,
    sugar: 0,
    pulse: 72,
    act: 1,
    gt: '03:17',
    drink: 'cola',
    crash: false,
    overtime: false,
    otLvl: 0,
    status: 'chill',
    alive: true,
    streak: 0,
    crits: 0,
    wins: 0
  };
}

function pushTvFeed(text, style = 'info') {
  if (!text) return;
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  tvFeed.unshift({ time: `${hh}:${mm}:${ss}`, text: String(text), style });
  if (tvFeed.length > 6) tvFeed.length = 6;
  renderTvOverlay();
}

function ensureTvColRefs() {
  if (!dom || !dom.tvSplitGrid) return null;
  if (tvColRefs && dom.tvSplitGrid.children.length === 2) return tvColRefs;

  dom.tvSplitGrid.textContent = '';
  const buildCol = (slotIdx) => {
    const col = document.createElement('div');
    col.className = 'tv-player-col';

    const head = document.createElement('div');
    head.className = 'tv-p-head';

    const slotTag = document.createElement('span');
    slotTag.className = 'tv-p-slot';
    slotTag.textContent = slotIdx === 0 ? 'P1' : 'P2';

    const nickEl = document.createElement('span');
    nickEl.className = 'tv-p-nick';
    nickEl.textContent = 'Ожидание...';

    const aliveEl = document.createElement('span');
    aliveEl.className = 'tv-p-alive';
    aliveEl.textContent = '⏳';

    head.appendChild(slotTag);
    head.appendChild(nickEl);
    head.appendChild(aliveEl);

    const subRow = document.createElement('div');
    subRow.className = 'tv-p-subrow';

    const perkEl = document.createElement('span');
    perkEl.className = 'tv-p-perk';
    perkEl.textContent = '—';

    const winsEl = document.createElement('span');
    winsEl.className = 'tv-p-wins';
    winsEl.textContent = '';

    subRow.appendChild(perkEl);
    subRow.appendChild(winsEl);

    const scoreRow = document.createElement('div');
    scoreRow.className = 'tv-p-score-row';

    const scoreEl = document.createElement('div');
    scoreEl.className = 'tv-p-score';
    scoreEl.textContent = '🏆 0';

    const clockEl = document.createElement('div');
    clockEl.className = 'tv-p-clock';
    clockEl.textContent = '⏰ 03:17';

    scoreRow.appendChild(scoreEl);
    scoreRow.appendChild(clockEl);

    const stateRow = document.createElement('div');
    stateRow.className = 'tv-p-state-row';

    const drinkEl = document.createElement('span');
    drinkEl.className = 'tv-p-chip';
    drinkEl.textContent = '🥤 Кола';

    const statusEl = document.createElement('span');
    statusEl.className = 'tv-p-chip';
    statusEl.textContent = '🧊 Ждёт';

    stateRow.appendChild(drinkEl);
    stateRow.appendChild(statusEl);

    const mkBar = (labelText, barClass) => {
      const wrap = document.createElement('div');
      wrap.className = 'tv-bar-item';
      const top = document.createElement('div');
      top.className = 'tv-bar-top';
      const lEl = document.createElement('span');
      lEl.textContent = labelText;
      const vEl = document.createElement('span');
      vEl.textContent = '0%';
      top.appendChild(lEl);
      top.appendChild(vEl);

      const track = document.createElement('div');
      track.className = 'tv-bar-track';
      const fill = document.createElement('div');
      fill.className = `tv-bar-fill ${barClass}`;
      fill.style.width = '0%';
      track.appendChild(fill);

      wrap.appendChild(top);
      wrap.appendChild(track);
      return { wrap, vEl, fill };
    };

    const thirstBar = mkBar('🏜️ Сушняк', 'fill-thirst');
    const noiseBar = mkBar('🔊 Шум', 'fill-noise');
    const sugarBar = mkBar('🍬 Сахар', 'fill-sugar');

    const foot = document.createElement('div');
    foot.className = 'tv-p-foot';

    const pulseEl = document.createElement('span');
    pulseEl.className = 'tv-p-foot-pill';
    pulseEl.textContent = '❤️ 72';

    const streakEl = document.createElement('span');
    streakEl.className = 'tv-p-foot-pill';
    streakEl.textContent = '🔥 x1.0';

    const critsEl = document.createElement('span');
    critsEl.className = 'tv-p-foot-pill';
    critsEl.textContent = '💎 0';

    foot.appendChild(pulseEl);
    foot.appendChild(streakEl);
    foot.appendChild(critsEl);

    col.appendChild(head);
    col.appendChild(subRow);
    col.appendChild(scoreRow);
    col.appendChild(stateRow);
    col.appendChild(thirstBar.wrap);
    col.appendChild(noiseBar.wrap);
    col.appendChild(sugarBar.wrap);
    col.appendChild(foot);
    dom.tvSplitGrid.appendChild(col);

    return {
      col,
      nickEl,
      aliveEl,
      perkEl,
      winsEl,
      scoreEl,
      clockEl,
      drinkEl,
      statusEl,
      thirstValEl: thirstBar.vEl,
      thirstFillEl: thirstBar.fill,
      noiseValEl: noiseBar.vEl,
      noiseFillEl: noiseBar.fill,
      sugarValEl: sugarBar.vEl,
      sugarFillEl: sugarBar.fill,
      pulseEl,
      streakEl,
      critsEl
    };
  };

  tvColRefs = [buildCol(0), buildCol(1)];
  return tvColRefs;
}

function renderTvOverlay() {
  if (!state.pvp.isTvSpectator || !dom || !dom.pvpTvOverlay) return;
  const cols = ensureTvColRefs();
  if (!cols) return;

  if (dom.tvRoomTitle) {
    dom.tvRoomTitle.textContent = `📺 ГАЗЯВА-ТВ • КОМНАТА ${state.pvp.roomCode || '----'}`;
  }
  if (dom.tvViewerCount) {
    dom.tvViewerCount.textContent = `👁️ ${Math.max(1, tvViewerCount)}`;
  }
  if (dom.tvMetaBadge) {
    const diffTxt = tvMeta.difficulty === 'hardcore' ? '🔥 Хард' : '🌙 Клас';
    const varTxt = tvMeta.variant === 'clean' ? '🧊 Чист' : '⚔️ Грязь';
    const boTxt = tvMeta.bestOf > 1
      ? `BO${tvMeta.bestOf} (${tvPlayers[0]?.wins || 0}—${tvPlayers[1]?.wins || 0}) • `
      : '';
    dom.tvMetaBadge.textContent = `${boTxt}${diffTxt} • ${varTxt} • ${tvMeta.phaseText}`;
  }

  const drinkLabels = { cola: '🥤 Кола', mineral: '🫧 Минер.', energy: '⚡ Энерг.', flat: '🫠 Выдох.' };
  const statusLabels = {
    chill: '🧊 Ждёт',
    drink: '🥤 Пьёт',
    stun: '😭 Стан',
    crash: '🍬 Краш',
    ice: '❄️ Лёд',
    toilet: '🚽 Туалет',
    event: '⚠️ Ивент',
    ko: '💀 КО'
  };

  for (let i = 0; i < 2; i++) {
    const p = tvPlayers[i];
    const ref = cols[i];
    if (!p || !p.id) {
      ref.col.classList.add('is-empty');
      ref.col.classList.remove('is-ko');
      ref.nickEl.textContent = 'Ожидание игрока...';
      ref.aliveEl.textContent = '⏳';
      ref.perkEl.textContent = '—';
      ref.winsEl.textContent = '';
      ref.scoreEl.textContent = '🏆 0';
      ref.clockEl.textContent = '⏰ 03:17';
      ref.drinkEl.textContent = '🥤 —';
      ref.statusEl.textContent = '⏳ Ждёт';
      ref.thirstValEl.textContent = '0%';
      ref.thirstFillEl.style.width = '0%';
      ref.noiseValEl.textContent = '0%';
      ref.noiseFillEl.style.width = '0%';
      ref.sugarValEl.textContent = '0%';
      ref.sugarFillEl.style.width = '0%';
      ref.pulseEl.textContent = '❤️ 72';
      ref.streakEl.textContent = '🔥 x1.0';
      ref.critsEl.textContent = '💎 0';
      continue;
    }

    ref.col.classList.remove('is-empty');
    ref.col.classList.toggle('is-ko', !p.alive);
    ref.nickEl.textContent = `${p.nick || 'Игрок'}${p.verified ? ' ✓' : ''}`;
    ref.aliveEl.textContent = p.alive ? '🟢 В ИГРЕ' : '💀 КО';
    const perkObj = p.perk ? PVP_PERKS[p.perk] : null;
    ref.perkEl.textContent = perkObj ? `${perkObj.emoji} ${perkObj.title}` : '🃏 Перк: —';
    ref.winsEl.textContent = tvMeta.bestOf > 1 ? `🏆 ${p.wins || 0}` : '';

    ref.scoreEl.textContent = `🏆 ${Math.round(p.score || 0)}`;
    ref.clockEl.textContent = p.overtime
      ? `🔥 ${p.gt || '07:00+'} OT×${p.otLvl || 1}`
      : `⏰ ${p.gt || '03:17'} • А${p.act || 1}`;
    ref.drinkEl.textContent = drinkLabels[p.drink] || '🥤 Кола';
    ref.statusEl.textContent = statusLabels[p.status] || '🧊 Ждёт';

    const th = Math.min(100, Math.max(0, Math.round(p.thirst || 0)));
    const ns = Math.min(100, Math.max(0, Math.round(p.noise || 0)));
    const sg = Math.min(100, Math.max(0, Math.round(p.sugar || 0)));
    ref.thirstValEl.textContent = `${th}%`;
    ref.thirstFillEl.style.width = `${th}%`;
    ref.noiseValEl.textContent = `${ns}%`;
    ref.noiseFillEl.style.width = `${ns}%`;
    ref.sugarValEl.textContent = `${sg}%`;
    ref.sugarFillEl.style.width = `${sg}%`;

    const st = Number(p.streak) || 0;
    const sMult = Number((1.0 + Math.min(5, Math.max(0, st - 1)) * 0.1).toFixed(2));
    ref.pulseEl.textContent = `❤️ ${Math.round(p.pulse || 72)}`;
    ref.streakEl.textContent = `🔥 x${sMult.toFixed(1)}${st >= 2 ? ` (${st})` : ''}`;
    ref.critsEl.textContent = `💎 ${Number(p.crits) || 0}`;
  }

  if (dom.tvFeedList) {
    dom.tvFeedList.textContent = '';
    if (tvFeed.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'tv-feed-item';
      empty.textContent = '📡 Ожидание событий матча...';
      dom.tvFeedList.appendChild(empty);
    } else {
      tvFeed.forEach((ev) => {
        const row = document.createElement('div');
        row.className = `tv-feed-item style-${ev.style || 'info'}`;
        const tSpan = document.createElement('span');
        tSpan.className = 'tv-feed-time';
        tSpan.textContent = ev.time;
        const mSpan = document.createElement('span');
        mSpan.className = 'tv-feed-text';
        mSpan.textContent = ev.text;
        row.appendChild(tSpan);
        row.appendChild(mSpan);
        dom.tvFeedList.appendChild(row);
      });
    }
  }
}

function updateTvPresence(players, spectators) {
  tvViewerCount = spectators.length;
  for (let i = 0; i < 2; i++) {
    const p = players[i] || null;
    if (!p) {
      tvPlayers[i] = null;
    } else if (tvPlayers[i] && tvPlayers[i].id === p.playerId) {
      tvPlayers[i].nick = p.nick || tvPlayers[i].nick;
      tvPlayers[i].verified = Boolean(p.verified);
      tvPlayers[i].ready = Boolean(p.ready);
    } else {
      tvPlayers[i] = makeTvPlayerSnapshot(p);
    }
  }
  if (players[0] && players[0].seriesBestOf) {
    tvMeta.bestOf = Number(players[0].seriesBestOf) || 1;
  }
  renderTvOverlay();
}

function findTvPlayerBySenderId(senderId) {
  if (!senderId) return null;
  let slot = tvPlayers.find((p) => p && p.id === senderId);
  if (!slot) {
    const freeIdx = tvPlayers.findIndex((p) => !p || !p.id);
    if (freeIdx >= 0) {
      tvPlayers[freeIdx] = makeTvPlayerSnapshot({ playerId: senderId, nick: `Игрок ${freeIdx + 1}` });
      slot = tvPlayers[freeIdx];
    }
  }
  return slot;
}

function handleTvRoomMessage(msg) {
  if (!msg || typeof msg !== 'object') return;
  const sender = msg.senderId ? findTvPlayerBySenderId(msg.senderId) : null;
  const senderNick = sender ? sender.nick : 'Игрок';

  if (msg.kind === 'state' && sender) {
    sender.thirst = Number(msg.th) || 0;
    sender.noise = Number(msg.ns) || 0;
    sender.score = Number(msg.sc) || 0;
    sender.sugar = Number(msg.sg) || 0;
    sender.pulse = Number(msg.pl) || 72;
    sender.act = Number(msg.act) || 1;
    if (typeof msg.gt === 'string') sender.gt = msg.gt;
    if (typeof msg.drink === 'string') sender.drink = msg.drink;
    sender.crash = Boolean(msg.crash);
    sender.overtime = Boolean(msg.overtime);
    sender.otLvl = Number(msg.otLvl) || 0;
    sender.status = String(msg.status || 'chill');
    sender.alive = msg.alive !== false;
    sender.streak = Number(msg.streak) || 0;
    sender.crits = Number(msg.crits) || 0;
    if (msg.perk) sender.perk = String(msg.perk);
    if (msg.wins !== undefined) sender.wins = Number(msg.wins) || 0;
    if (msg.bo) tvMeta.bestOf = Number(msg.bo) || 1;
    if (msg.round) tvMeta.round = Number(msg.round) || 1;
    if (msg.diff) tvMeta.difficulty = msg.diff === 'hardcore' ? 'hardcore' : 'classic';
    if (msg.var) tvMeta.variant = msg.var === 'clean' ? 'clean' : 'dirty';
    tvMeta.phaseText = '🔴 В ЭФИРЕ';
    renderTvOverlay();
    return;
  }

  if (msg.kind === 'vote_start' || msg.kind === 'match_vote_start') {
    tvPlayers.forEach((p) => {
      if (!p) return;
      p.score = 0;
      p.thirst = 34;
      p.noise = 0;
      p.sugar = 0;
      p.pulse = 72;
      p.act = 1;
      p.alive = true;
      p.status = 'chill';
      p.streak = 0;
      p.crits = 0;
      p.perk = null;
    });
    tvMeta.phaseText = '🎲 Голосование';
    pushTvFeed('🎲 Игроки выбирают режим и перки...', 'info');
    return;
  }

  if (msg.kind === 'perk_pick' && sender && PVP_PERKS[msg.perk]) {
    sender.perk = msg.perk;
    renderTvOverlay();
    return;
  }

  if (msg.kind === 'series_cfg') {
    const bo = Number(msg.bestOf);
    if ([1, 3, 5].includes(bo)) {
      tvMeta.bestOf = bo;
      renderTvOverlay();
    }
    return;
  }

  if (msg.kind === 'tv_event') {
    pushTvFeed(msg.text, msg.style || 'info');
    return;
  }

  if (msg.kind === 'attack') {
    const meta = PVP_ATTACK_META[msg.attackKind];
    if (meta && !msg.reflected) {
      pushTvFeed(`⚔️ ${senderNick} отправил: ${meta.emoji} ${meta.label}`, 'attack');
    }
    return;
  }

  if (msg.kind === 'player_down' && sender) {
    const finalScore = Math.round(Number(msg.finalScore) || sender.score || 0);
    sender.alive = false;
    sender.status = 'ko';
    sender.score = finalScore;
    pushTvFeed(`💀 ${senderNick} упал на ${finalScore} оч. — ПОГОНЯ!`, 'ko');
    return;
  }

  if ((msg.kind === 'ko' || msg.kind === 'final_ko') && sender) {
    const sc = Math.round(Number(msg.score) || sender.score || 0);
    sender.alive = false;
    sender.status = 'ko';
    sender.score = sc;
    tvMeta.phaseText = '🏁 Раунд завершён';
    pushTvFeed(`💀 ${senderNick} выбыл (${sc} оч.)!`, 'ko');
    return;
  }

  if (msg.kind === 'chase_win' && sender) {
    const sc = Math.round(Number(msg.score) || sender.score || 0);
    sender.score = sc;
    tvMeta.phaseText = '🏆 Победа в погоне!';
    pushTvFeed(`🔥 ${senderNick} догнал планку (${sc} оч.) и вырвал победу!`, 'win');
    return;
  }

  if (msg.kind === 'surrender' && sender) {
    sender.alive = false;
    sender.status = 'ko';
    tvMeta.phaseText = '🏳️ Сдача';
    pushTvFeed(`🏳️ ${senderNick} сдался!`, 'ko');
    return;
  }

  if (msg.kind === 'instant_win' && sender) {
    const sc = Math.round(Number(msg.score) || sender.score || 0);
    sender.score = sc;
    tvMeta.phaseText = '🐉 Мгновенная победа!';
    pushTvFeed(`🐉 ${senderNick} выбил 3x Дыхание Дракона!`, 'win');
    return;
  }

  if (msg.kind === 'match_summary' && sender) {
    sender.score = Math.round(Number(msg.score) || sender.score || 0);
    sender.crits = Number(msg.crits) || sender.crits;
    if (msg.perk) sender.perk = String(msg.perk);
    if (msg.wins !== undefined) sender.wins = Number(msg.wins) || 0;
    renderTvOverlay();
  }
}

function handleRoomPresence(rawList) {
  const players = rawList
    .filter((p) => p && p.playerId && p.role !== 'spectator')
    .slice()
    .sort((a, b) => {
      const ja = Number(a.joinedAt) || 0;
      const jb = Number(b.joinedAt) || 0;
      if (ja !== jb) return ja - jb;
      return String(a.playerId).localeCompare(String(b.playerId));
    });
  const spectators = rawList.filter((p) => p && p.playerId && p.role === 'spectator');

  currentPresenceList = players;

  if (state.pvp.isTvSpectator) {
    updateTvPresence(players, spectators);
    return;
  }

  // Enforce 2-player room cap strictly on players (spectators never occupy player slots)
  const myIndex = players.findIndex((p) => p.playerId === state.pvp.myId);
  if (players.length >= 3 && myIndex >= 2) {
    leavePvpRoom(false);
    lobbyView = 'entry';
    updateLobbyViews();
    setStatusMsg('⚠️ Комната уже занята (2/2)!', true);
    return;
  }

  const capped = players.slice(0, 2);
  const hostPlayer = capped[0] || null;
  const oppPlayer = capped.find((p) => p.playerId !== state.pvp.myId) || null;

  const prevRole = state.pvp.role;
  state.pvp.role = (hostPlayer && hostPlayer.playerId === state.pvp.myId) ? 'host' : 'guest';

  if (!state.pvp.isRanked) {
    if (state.pvp.role === 'guest' && hostPlayer && [1, 3, 5].includes(Number(hostPlayer.seriesBestOf))) {
      state.pvp.seriesBestOf = Number(hostPlayer.seriesBestOf);
    } else if (prevRole === 'guest' && state.pvp.role === 'host' && roomChannel && lobbyView === 'room') {
      roomChannel.track(buildMyPresenceMeta());
    }
  }

  if (dom && dom.pvpSpectatorCountBadge) {
    if (spectators.length > 0 && lobbyView === 'room') {
      dom.pvpSpectatorCountBadge.textContent = `👁️ Зрителей на Газява-ТВ: ${spectators.length}`;
      dom.pvpSpectatorCountBadge.style.display = 'inline-block';
    } else {
      dom.pvpSpectatorCountBadge.style.display = 'none';
    }
  }

  if (oppPlayer) {
    if (rankedMatchJoinTimeout) {
      clearTimeout(rankedMatchJoinTimeout);
      rankedMatchJoinTimeout = null;
    }
    state.pvp.opponent.id = oppPlayer.playerId;
    state.pvp.opponent.nick = oppPlayer.nick || 'Соперник';
    state.pvp.opponent.verified = Boolean(oppPlayer.verified);
  } else {
    state.pvp.opponent.id = '';
    state.pvp.opponent.nick = 'Соперник';
    state.pvp.opponent.verified = false;
    oppRematchReady = false;

    if (votingActive || startingMatch) {
      const wasVoting = votingActive;
      abortVoting();
      if (countdownTimer) {
        clearInterval(countdownTimer);
        countdownTimer = null;
      }
      if (countdownEndTimeout) {
        clearTimeout(countdownEndTimeout);
        countdownEndTimeout = null;
      }
      if (dom && dom.pvpCountdown) dom.pvpCountdown.style.display = 'none';
      startingMatch = false;
      myReady = false;
      updateReadyButtonUI();
      lobbyView = 'room';
      renderPlayerSlots(capped);
      renderSeriesControls();
      updateLobbyViews();
      if (dom && dom.startScreen && state.phase !== 'playing') dom.startScreen.classList.add('visible');
      if (dom && dom.pvpModal) dom.pvpModal.classList.add('open');
      const leaveMsg = wasVoting
        ? '🚪 Соперник отключился во время голосования.'
        : '🚪 Соперник вышел во время отсчёта.';
      setStatusMsg(leaveMsg, true);
      showToast(leaveMsg, 'danger');
      return;
    }

    if (state.pvp.active && state.phase === 'playing') {
      state.pvp.opponent.alive = false;
      onPvpOpponentLeft('opponent_left');
      return;
    }

    if (state.phase === 'ended' && state.pvp.active && dom && dom.pvpRematchStatus) {
      dom.pvpRematchStatus.textContent = '🚪 Соперник покинул комнату';
      if (dom.pvpRematchBtn) dom.pvpRematchBtn.disabled = true;
    }
  }

  if (lobbyView === 'room') {
    renderPlayerSlots(capped);
    renderSeriesControls();
    updateLobbyViews();
    if (!oppPlayer) {
      setStatusMsg(
        state.pvp.isRanked
          ? '🏆 Соперник найден! Подключаем к арене...'
          : '⏳ Поделись кодом или ссылкой с другом...'
      );
    } else if (capped.length === 2 && capped[0].ready && capped[1].ready) {
      setStatusMsg('🔥 Оба готовы! Запуск голосования...');
    } else {
      setStatusMsg('⚔️ Соперник в комнате! Нажми «ГОТОВ К ДУЭЛИ».');
    }
  }

  // Host triggers 3-stage voting+draft when both are ready
  if (
    lobbyView === 'room' &&
    dom &&
    dom.pvpModal &&
    dom.pvpModal.classList.contains('open') &&
    state.pvp.role === 'host' &&
    capped.length === 2 &&
    capped[0].ready &&
    capped[1].ready &&
    !startingMatch &&
    !votingActive &&
    state.phase !== 'playing'
  ) {
    triggerHostVoteStart();
  }
}

function handleRoomMessage(msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.senderId && msg.senderId === state.pvp.myId) return;

  if (state.pvp.isTvSpectator) {
    handleTvRoomMessage(msg);
    return;
  }

  if (msg.kind === 'series_cfg') {
    if (!state.pvp.isRanked) {
      const bo = Number(msg.bestOf);
      if ([1, 3, 5].includes(bo)) {
        state.pvp.seriesBestOf = bo;
        state.pvp.seriesRound = 1;
        state.pvp.seriesMyWins = 0;
        state.pvp.seriesOppWins = 0;
        renderSeriesControls();
      }
    }
    return;
  }

  if (msg.kind === 'perk_pick') {
    const perkId = String(msg.perk || '');
    if (!PVP_PERKS[perkId]) return;
    oppDraftPerk = perkId;
    if (votingActive && voteStage === 3 && !voteResolving) {
      renderPerkDraftBadges();
    }
    return;
  }

  if (msg.kind === 'match_summary') {
    state.pvp.oppSummary = msg;
    if (msg.perk) state.pvp.opponent.perk = String(msg.perk);
    if (state.phase === 'ended' && state.pvp.active) {
      onPvpRenderCompare();
    }
    return;
  }

  if (msg.kind === 'vote_start' || msg.kind === 'match_vote_start') {
    if (votingActive) return;
    const seed = Number(msg.seed) || 1;
    const voteSeed = Number(msg.voteSeed) || 1;
    startVoting(seed, voteSeed);
    return;
  }

  if (msg.kind === 'vote_pick') {
    const st = Number(msg.stage);
    const cfg = VOTE_STAGE_CONFIG[st];
    if (!cfg) return;
    const ch = String(msg.choice || '');
    if (ch !== cfg.optA.value && ch !== cfg.optB.value) return;

    if (!votingActive) {
      if (!startingMatch && state.pvp.isRanked && state.pvp.seed && state.pvp.voteSeed && state.phase !== 'playing') {
        startVoting(state.pvp.seed, state.pvp.voteSeed);
      } else {
        return;
      }
    }

    voteOppPicks[st] = ch;
    if (voteStage === st && !voteResolving) {
      renderVoteBadges();
      if (voteMyPicks[st] && dom && dom.pvpVoteResult) {
        dom.pvpVoteResult.textContent = '⏳ Оба выбрали! Можно сменить до конца таймера...';
      }
    }
    return;
  }

  if (msg.kind === 'match_start') {
    if (startingMatch && !votingActive) return;
    abortVoting();
    startingMatch = true;
    const seed = Number(msg.seed) || 1;
    const diff = msg.difficulty === 'hardcore' ? 'hardcore' : 'classic';
    const variant = msg.variant === 'clean' ? 'clean' : 'dirty';
    state.pvp.difficulty = diff;
    state.pvp.variant = variant;
    runStartCountdown(seed, diff, variant, Number(msg.countdownMs) || 3000);
    return;
  }

  if (msg.kind === 'state') {
    if (!state.pvp.active || state.phase !== 'playing') return;
    if (!state.pvp.opponent.alive) return;
    state.pvp.opponent.thirst = Number(msg.th) || 0;
    state.pvp.opponent.noise = Number(msg.ns) || 0;
    state.pvp.opponent.score = Number(msg.sc) || 0;
    state.pvp.opponent.sugar = Number(msg.sg) || 0;
    state.pvp.opponent.pulse = Number(msg.pl) || 72;
    state.pvp.opponent.act = Number(msg.act) || 1;
    if (typeof msg.gt === 'string') state.pvp.opponent.gt = msg.gt;
    if (typeof msg.drink === 'string') state.pvp.opponent.drink = msg.drink;
    state.pvp.opponent.crash = Boolean(msg.crash);
    state.pvp.opponent.overtime = Boolean(msg.overtime);
    state.pvp.opponent.otLvl = Number(msg.otLvl) || 0;
    state.pvp.opponent.status = String(msg.status || 'chill');
    state.pvp.opponent.alive = msg.alive !== false;
    state.pvp.opponent.streak = Number(msg.streak) || 0;
    state.pvp.opponent.crits = Number(msg.crits) || 0;
    if (msg.perk) state.pvp.opponent.perk = String(msg.perk);
    state.pvp.opponent.lastSeenAt = Date.now();
    return;
  }

  if (msg.kind === 'spec_ping') {
    if (!state.pvp.active || state.phase !== 'playing') return;
    state.pvp.opponent.lastSeenAt = Date.now();
    return;
  }

  if (msg.kind === 'attack') {
    if (!state.pvp.active || state.phase !== 'playing' || state.pvp.variant !== 'dirty' || state.pvp.spectating) return;
    const meta = PVP_ATTACK_META[msg.attackKind];
    if (!meta) return;

    if (state.pvp.incoming.length >= 3) {
      state.pvp.incoming.shift();
    }
    state.pvp.incoming.push({
      id: msg.attackId || `inc_${Date.now()}`,
      kind: msg.attackKind,
      label: meta.label,
      emoji: meta.emoji,
      timer: msg.charged ? 1.8 : (msg.fast ? 2.0 : 2.5),
      reflected: Boolean(msg.reflected),
      charged: Boolean(msg.charged)
    });
    sound.playPhonePing();
    return;
  }

  if (msg.kind === 'player_down') {
    if (!state.pvp.active || state.phase !== 'playing') return;
    const oppFinal = Math.round(Number(msg.finalScore) || 0);
    const oppEnding = msg.endingId || 'kuraga';
    state.pvp.opponent.alive = false;
    state.pvp.opponent.status = 'ko';
    state.pvp.opponent.finalScore = oppFinal;
    state.pvp.opponent.endingId = oppEnding;
    state.pvp.opponent.score = oppFinal;
    state.pvp.opponent.lastSeenAt = Date.now();
    state.pvp.incoming = [];

    if (state.pvp.spectating) {
      const mySc = Math.round(state.pvp.myFinalScore ?? state.score);
      if (mySc > oppFinal) {
        onPvpMatchEnded('win', 'opponent_failed_chase', oppEnding, oppFinal);
      } else if (mySc < oppFinal) {
        onPvpMatchEnded('lose', 'failed_chase', state.pvp.myKoEndingId || 'kuraga', oppFinal);
      } else {
        onPvpMatchEnded('draw', 'draw', oppEnding, oppFinal);
      }
      return;
    }

    const mySc = Math.round(state.score);
    if (mySc >= oppFinal) {
      pvpNotifyChaseWin(mySc);
      onPvpMatchEnded('win', 'opponent_ko', oppEnding, oppFinal);
      return;
    }

    state.pvp.chaseTargetScore = oppFinal;
    sound.playActChime(4);
    showActBanner(`🔥 СОПЕРНИК УПАЛ НА ${oppFinal} ОЧ.! ДОБЕРИ ОЧКИ ДЛЯ ПОБЕДЫ!`);
    return;
  }

  if (msg.kind === 'ko') {
    if (!state.pvp.active || state.phase !== 'playing') return;
    const oppSc = Math.round(Number(msg.score) || state.pvp.opponent.score || 0);
    const oppEnding = msg.endingId || 'kuraga';
    state.pvp.opponent.alive = false;
    state.pvp.opponent.status = 'ko';
    state.pvp.opponent.endingId = oppEnding;
    state.pvp.opponent.score = oppSc;
    state.pvp.opponent.finalScore = oppSc;
    state.pvp.incoming = [];

    if (state.pvp.spectating) {
      const mySc = Math.round(state.pvp.myFinalScore ?? state.score);
      if (mySc > oppSc) {
        onPvpMatchEnded('win', 'opponent_failed_chase', oppEnding, oppSc);
      } else if (mySc < oppSc) {
        onPvpMatchEnded('lose', 'failed_chase', state.pvp.myKoEndingId || 'kuraga', oppSc);
      } else {
        onPvpMatchEnded('draw', 'draw', oppEnding, oppSc);
      }
      return;
    }

    onPvpMatchEnded('win', 'opponent_ko', oppEnding, oppSc);
    return;
  }

  if (msg.kind === 'chase_win') {
    if (!state.pvp.active || state.phase !== 'playing') return;
    const oppSc = Math.round(Number(msg.score) || state.pvp.opponent.score || 0);
    state.pvp.opponent.score = oppSc;
    onPvpMatchEnded('lose', 'opponent_chased', state.pvp.myKoEndingId, oppSc);
    return;
  }

  if (msg.kind === 'final_ko') {
    if (!state.pvp.active || state.phase !== 'playing') return;
    const oppSc = Math.round(Number(msg.score) || state.pvp.opponent.score || 0);
    const oppEnding = msg.endingId || 'kuraga';
    state.pvp.opponent.alive = false;
    state.pvp.opponent.status = 'ko';
    state.pvp.opponent.endingId = oppEnding;
    state.pvp.opponent.score = oppSc;
    state.pvp.opponent.finalScore = oppSc;
    onPvpMatchEnded('win', 'opponent_failed_chase', oppEnding, oppSc);
    return;
  }

  if (msg.kind === 'surrender') {
    if (!state.pvp.active || state.phase !== 'playing') return;
    const oppSc = Math.round(state.pvp.opponent.finalScore ?? state.pvp.opponent.score ?? 0);
    onPvpMatchEnded('win', 'opponent_surrender', null, oppSc);
    return;
  }

  if (msg.kind === 'instant_win') {
    if (!state.pvp.active || state.phase !== 'playing') return;
    state.pvp.opponent.endingId = msg.endingId || 'dragon_breath';
    state.pvp.opponent.score = Number(msg.score) || state.pvp.opponent.score;
    onPvpMatchEnded('lose', 'opponent_dragon', msg.endingId || 'dragon_breath', state.pvp.opponent.score);
    return;
  }

  if (msg.kind === 'rematch') {
    if (msg.ready) {
      oppRematchReady = true;
      if (dom && dom.pvpRematchStatus) {
        dom.pvpRematchStatus.textContent = myRematchReady
          ? '🔥 Оба согласны! Запуск голосования...'
          : (isSeriesOngoing()
            ? '⚔️ Соперник готов к следующему раунду!'
            : '⚔️ Соперник хочет реванш!');
      }
      if (myRematchReady && oppRematchReady && state.pvp.role === 'host' && !startingMatch && !votingActive) {
        triggerHostVoteStart();
      }
    }
  }
}

function clearRankedTimers() {
  if (rankedPollTimer) {
    clearInterval(rankedPollTimer);
    rankedPollTimer = null;
  }
  if (rankedMatchJoinTimeout) {
    clearTimeout(rankedMatchJoinTimeout);
    rankedMatchJoinTimeout = null;
  }
}

async function refreshRankedEntryCard() {
  if (!dom) return;
  const auth = getPlayerAuth();
  const hasSavedNick = auth.signedIn || (auth.guestNickname && auth.guestNickname.trim().length >= 2);

  if (dom.pvpGuestNickWrap) {
    dom.pvpGuestNickWrap.style.display = hasSavedNick ? 'none' : 'block';
    if (!hasSavedNick && dom.pvpGuestNickInput) {
      dom.pvpGuestNickInput.value = auth.guestNickname || '';
    }
  }

  try {
    const headers = {};
    if (auth.signedIn && auth.token) {
      headers['Authorization'] = `Bearer ${auth.token}`;
    }
    const nick = auth.signedIn ? auth.nickname : (auth.guestNickname || '');
    const url = `/api/gazyava/profile?me=1&guestId=${encodeURIComponent(auth.guestId || '')}${nick ? `&nickname=${encodeURIComponent(nick)}` : ''}`;
    const res = await fetch(url, { headers, cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data || !data.profile) return;

    const p = data.profile;
    const lg = p.league || { emoji: '🎯', title: 'Калибровка' };
    if (dom.pvpRankedRankBadge) {
      dom.pvpRankedRankBadge.textContent =
        (p.placementsDone || 0) < 3
          ? `🎯 Калибровка ${p.placementsDone || 0}/3`
          : `${lg.emoji} ${lg.title} • ${p.elo} ELO`;
    }
    if (dom.pvpRankedSub) {
      dom.pvpRankedSub.textContent =
        (p.placementsDone || 0) < 3
          ? '3 калибровочных боя до открытия лиги и таблицы ELO'
          : `⚔️ ${p.rankedWins || 0}W/${p.rankedLosses || 0}L (${p.rankedWinrate || 0}%) • Пик: ${p.peakElo ?? p.elo} ELO`;
    }
  } catch (err) {}
}

async function joinRoomByCode(rawCode, rankedInfo = null) {
  const code = normalizeRoomCode(rawCode);
  if (code.length !== 4) {
    setStatusMsg('⚠️ Код комнаты должен состоять из 4 символов!', true);
    return;
  }

  const sock = await ensureConnectedSocket();
  if (!sock) return;

  if (matchChannel) {
    matchChannel.leave();
    matchChannel = null;
  }
  if (roomChannel) {
    roomChannel.leave();
    roomChannel = null;
  }
  clearRankedTimers();

  refreshMyIdentity();
  myJoinedAt = Date.now();
  myReady = Boolean(rankedInfo);
  myRematchReady = false;
  oppRematchReady = false;
  startingMatch = false;
  currentPresenceList = [];
  updateReadyButtonUI();

  state.pvp.isTvSpectator = false;
  state.pvp.myPerk = null;
  state.pvp.oppPerk = null;
  state.pvp.seriesBestOf = 1;
  state.pvp.seriesRound = 1;
  state.pvp.seriesMyWins = 0;
  state.pvp.seriesOppWins = 0;
  state.pvp.oppSummary = null;
  state.pvp.myEffortPct = null;
  state.pvp.oppEffortPct = null;

  if (rankedInfo) {
    state.pvp.isRanked = true;
    state.pvp.matchId = rankedInfo.matchId;
    state.pvp.matchToken = rankedInfo.matchToken;
    state.pvp.seed = Number(rankedInfo.seed) || 1;
    state.pvp.voteSeed = Number(rankedInfo.voteSeed) || 1;
    state.pvp.myPlacementsBefore = Number(rankedInfo.myPlacementsDone) || 0;
    if (rankedInfo.opponent) {
      state.pvp.opponent.nick = rankedInfo.opponent.nickname || 'Соперник';
      state.pvp.opponent.verified = Boolean(rankedInfo.opponent.isVerifiedAccount);
    }
  } else {
    state.pvp.isRanked = false;
    state.pvp.matchId = null;
    state.pvp.matchToken = null;
    state.pvp.myPlacementsBefore = 0;
  }

  if (dom && dom.pvpCopyLinkBtn) dom.pvpCopyLinkBtn.style.display = rankedInfo ? 'none' : 'block';
  if (dom && dom.pvpCopyWatchLinkBtn) dom.pvpCopyWatchLinkBtn.style.display = rankedInfo ? 'none' : 'block';
  if (dom && dom.pvpReadyBtn) dom.pvpReadyBtn.style.display = rankedInfo ? 'none' : 'block';
  if (dom && dom.pvpSpectatorCountBadge) dom.pvpSpectatorCountBadge.style.display = 'none';

  state.pvp.roomCode = code;
  lobbyView = 'room';
  if (dom && dom.pvpRoomCodeVal) dom.pvpRoomCodeVal.textContent = code;
  updateLobbyViews();
  renderSeriesControls();
  renderPlayerSlots([{ playerId: state.pvp.myId, nick: state.pvp.myNick, verified: state.pvp.myVerified, ready: myReady }]);
  setStatusMsg(rankedInfo ? '🏆 Соперник найден! Подключаем к арене...' : '⏳ Входим в комнату...');

  if (rankedInfo) {
    rankedMatchJoinTimeout = setTimeout(() => {
      rankedMatchJoinTimeout = null;
      if (state.pvp.isRanked && !votingActive && !startingMatch && state.phase !== 'playing') {
        leavePvpRoom();
        if (dom && dom.pvpModal) dom.pvpModal.classList.add('open');
        setStatusMsg('⚠️ Соперник не успел подключиться к арене. Попробуй снова!', true);
      }
    }, 12000);
  }

  roomChannel = sock.joinChannel(`realtime:gazyava-pvp-${code}`, state.pvp.myId, {
    onPresence: handleRoomPresence,
    onMessage: handleRoomMessage,
    onJoin: () => {
      if (roomChannel) {
        roomChannel.track(buildMyPresenceMeta());
      }
    },
    onError: () => {
      setStatusMsg('⚠️ Не удалось войти в комнату.', true);
    }
  });
}

function setSeriesBestOf(bestOf) {
  const bo = Number(bestOf);
  if (![1, 3, 5].includes(bo)) return;
  if (!roomChannel || state.pvp.isRanked || state.pvp.isTvSpectator || state.pvp.role !== 'host') return;
  if (votingActive || startingMatch || state.phase === 'playing') return;

  sound.unlock();
  sound.playClick();
  state.pvp.seriesBestOf = bo;
  state.pvp.seriesRound = 1;
  state.pvp.seriesMyWins = 0;
  state.pvp.seriesOppWins = 0;
  renderSeriesControls();

  roomChannel.track(buildMyPresenceMeta());
  roomChannel.broadcast({
    kind: 'series_cfg',
    senderId: state.pvp.myId,
    bestOf: bo
  });
}

async function joinRoomAsTvSpectator(rawCode) {
  const code = normalizeRoomCode(rawCode);
  if (code.length !== 4) return;

  if (matchChannel) {
    matchChannel.leave();
    matchChannel = null;
  }
  if (roomChannel) {
    roomChannel.leave();
    roomChannel = null;
  }
  clearRankedTimers();

  refreshMyIdentity();
  myJoinedAt = Date.now();
  myReady = false;
  startingMatch = false;

  state.pvp.isTvSpectator = true;
  state.pvp.isRanked = false;
  state.pvp.active = false;
  state.pvp.roomCode = code;

  tvPlayers = [null, null];
  tvFeed = [];
  tvViewerCount = 1;
  tvMeta = {
    bestOf: 1,
    round: 1,
    difficulty: 'classic',
    variant: 'dirty',
    phaseText: `⏳ Подключение к эфиру ${code}...`
  };
  tvColRefs = null;

  closePvpModal();
  if (dom && dom.pvpTvOverlay) {
    dom.pvpTvOverlay.style.display = 'flex';
  }
  renderTvOverlay();
  pushTvFeed(`📺 Подключаемся к комнате ${code}...`, 'info');

  const sock = await ensureConnectedSocket();
  if (!sock) {
    tvMeta.phaseText = '⚠️ Нет связи с сервером эфира';
    renderTvOverlay();
    return;
  }

  roomChannel = sock.joinChannel(`realtime:gazyava-pvp-${code}`, state.pvp.myId, {
    onPresence: handleRoomPresence,
    onMessage: handleRoomMessage,
    onJoin: () => {
      if (roomChannel) {
        roomChannel.track(buildMyPresenceMeta());
      }
      tvMeta.phaseText = '⏳ Ожидание игроков...';
      renderTvOverlay();
      pushTvFeed(`📡 В эфире Газява-ТВ (${code})`, 'info');
    },
    onError: () => {
      tvMeta.phaseText = '⚠️ Ошибка подключения к комнате';
      renderTvOverlay();
      pushTvFeed('⚠️ Не удалось подключиться к комнате.', 'ko');
    }
  });
}

function leaveTvSpectator() {
  sound.unlock();
  sound.playClick();
  leavePvpRoom(true);
}

async function startRankedQueue() {
  const auth = getPlayerAuth();
  let nick = auth.signedIn ? auth.nickname : (auth.guestNickname || '').trim();

  if (!auth.signedIn && nick.length < 2) {
    const inputVal = dom && dom.pvpGuestNickInput ? dom.pvpGuestNickInput.value.trim() : '';
    if (inputVal.length < 2 || inputVal.length > 20) {
      setStatusMsg('⚠️ Введи ник (от 2 до 20 символов) для рейтинга!', true);
      if (dom && dom.pvpGuestNickInput) dom.pvpGuestNickInput.focus();
      return;
    }
    nick = saveGuestNicknameCb(inputVal);
    if (dom && dom.pvpGuestNickWrap) dom.pvpGuestNickWrap.style.display = 'none';
  }

  const sock = await ensureConnectedSocket();
  if (!sock) return;

  if (roomChannel) {
    roomChannel.leave();
    roomChannel = null;
  }
  if (matchChannel) {
    matchChannel.leave();
    matchChannel = null;
  }
  clearRankedTimers();

  const seq = ++rankedSearchSeq;
  rankedSearching = true;
  lobbyView = 'quick';
  updateLobbyViews();
  if (dom && dom.pvpQuickSpinner) dom.pvpQuickSpinner.textContent = '🏆';
  if (dom && dom.pvpQuickText) dom.pvpQuickText.textContent = 'Ищем соперника для ранговой дуэли (ELO)...';
  setStatusMsg('');

  const callQueue = async (action) => {
    const headers = { 'Content-Type': 'application/json' };
    if (auth.signedIn && auth.token) {
      headers['Authorization'] = `Bearer ${auth.token}`;
    }
    const body = { action };
    if (!auth.signedIn) {
      body.guestId = auth.guestId;
      body.nickname = nick;
    }
    const res = await fetch('/api/gazyava/pvp/ranked-queue', {
      method: 'POST',
      headers,
      body: JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  };

  try {
    const first = await callQueue('join');
    if (seq !== rankedSearchSeq || !rankedSearching) return;

    if (!first.ok || !first.data.ok) {
      rankedSearching = false;
      lobbyView = 'entry';
      updateLobbyViews();
      setStatusMsg(`⚠️ ${(first.data && first.data.error) || 'Не удалось войти в ранговую очередь.'}`, true);
      return;
    }

    if (first.data.matched) {
      rankedSearching = false;
      joinRoomByCode(first.data.roomCode, first.data);
      return;
    }

    rankedPollTimer = setInterval(async () => {
      if (seq !== rankedSearchSeq || !rankedSearching) {
        clearRankedTimers();
        return;
      }
      try {
        const pollRes = await callQueue('poll');
        if (seq !== rankedSearchSeq || !rankedSearching) return;
        if (!pollRes.ok) {
          clearRankedTimers();
          rankedSearching = false;
          lobbyView = 'entry';
          updateLobbyViews();
          setStatusMsg(`⚠️ ${(pollRes.data && pollRes.data.error) || 'Ошибка поиска матча.'}`, true);
          return;
        }
        if (pollRes.data && pollRes.data.matched) {
          clearRankedTimers();
          rankedSearching = false;
          joinRoomByCode(pollRes.data.roomCode, pollRes.data);
        }
      } catch (err) {}
    }, 1200);
  } catch (err) {
    if (seq !== rankedSearchSeq) return;
    rankedSearching = false;
    lobbyView = 'entry';
    updateLobbyViews();
    setStatusMsg('⚠️ Ошибка связи с сервером ранговой очереди.', true);
  }
}

async function startQuickMatch() {
  const sock = await ensureConnectedSocket();
  if (!sock) return;

  if (roomChannel) {
    roomChannel.leave();
    roomChannel = null;
  }
  if (matchChannel) {
    matchChannel.leave();
    matchChannel = null;
  }
  clearRankedTimers();
  rankedSearching = false;

  refreshMyIdentity();
  myJoinedAt = Date.now();
  let matched = false;

  lobbyView = 'quick';
  updateLobbyViews();
  if (dom && dom.pvpQuickSpinner) dom.pvpQuickSpinner.textContent = '⚡';
  if (dom && dom.pvpQuickText) dom.pvpQuickText.textContent = 'Ищем второго Вася в ночной кухне...';
  setStatusMsg('⚡ Ищем соперника в сети...');

  matchChannel = sock.joinChannel('realtime:gazyava-pvp-matchmaking', state.pvp.myId, {
    onPresence: (list) => {
      if (matched || !matchChannel) return;
      const candidates = list
        .filter((p) => p && p.playerId)
        .sort((a, b) => String(a.playerId).localeCompare(String(b.playerId)));

      if (candidates.length >= 2 && candidates.some((p) => p.playerId === state.pvp.myId)) {
        const p0 = candidates[0];
        const p1 = candidates[1];
        if (p0.playerId === state.pvp.myId) {
          matched = true;
          const roomCode = generateRoomCode();
          const chRef = matchChannel;
          const payload = {
            kind: 'match_found',
            a: p0.playerId,
            b: p1.playerId,
            roomCode
          };
          chRef.broadcast(payload);
          setTimeout(() => {
            if (matchChannel !== chRef) return;
            chRef.broadcast(payload);
          }, 120);
          setTimeout(() => {
            if (matchChannel !== chRef) return;
            chRef.leave();
            matchChannel = null;
            joinRoomByCode(roomCode);
          }, 280);
        }
      }
    },
    onMessage: (msg) => {
      if (matched || !msg || msg.kind !== 'match_found') return;
      if (msg.a === state.pvp.myId || msg.b === state.pvp.myId) {
        matched = true;
        if (matchChannel) {
          matchChannel.leave();
          matchChannel = null;
        }
        joinRoomByCode(msg.roomCode);
      }
    },
    onJoin: () => {
      if (matchChannel && !matched) {
        matchChannel.track({
          playerId: state.pvp.myId,
          nick: state.pvp.myNick,
          verified: state.pvp.myVerified,
          joinedAt: myJoinedAt
        });
      }
    }
  });
}

function cancelQuickMatch() {
  rankedSearchSeq++;
  clearRankedTimers();
  if (rankedSearching) {
    rankedSearching = false;
    const auth = getPlayerAuth();
    const headers = { 'Content-Type': 'application/json' };
    if (auth.signedIn && auth.token) {
      headers['Authorization'] = `Bearer ${auth.token}`;
    }
    const body = { action: 'cancel' };
    if (!auth.signedIn && auth.guestId) body.guestId = auth.guestId;
    fetch('/api/gazyava/pvp/ranked-queue', {
      method: 'POST',
      headers,
      body: JSON.stringify(body)
    }).catch(() => {});
  }
  if (matchChannel) {
    matchChannel.leave();
    matchChannel = null;
  }
  lobbyView = 'entry';
  updateLobbyViews();
  setStatusMsg('');
}

export function leavePvpRoom(shouldCloseSocket = true) {
  rankedSearchSeq++;
  clearRankedTimers();
  if (rankedSearching) {
    rankedSearching = false;
    const auth = getPlayerAuth();
    const headers = { 'Content-Type': 'application/json' };
    if (auth.signedIn && auth.token) {
      headers['Authorization'] = `Bearer ${auth.token}`;
    }
    const body = { action: 'cancel' };
    if (!auth.signedIn && auth.guestId) body.guestId = auth.guestId;
    fetch('/api/gazyava/pvp/ranked-queue', {
      method: 'POST',
      headers,
      body: JSON.stringify(body)
    }).catch(() => {});
  }
  abortVoting();
  cancelEloAnimation();
  if (countdownTimer) {
    clearInterval(countdownTimer);
    countdownTimer = null;
  }
  if (countdownEndTimeout) {
    clearTimeout(countdownEndTimeout);
    countdownEndTimeout = null;
  }
  if (dom && dom.pvpCountdown) {
    dom.pvpCountdown.style.display = 'none';
  }
  if (dom && dom.pvpTvOverlay) {
    dom.pvpTvOverlay.style.display = 'none';
  }
  if (dom && dom.pvpSpectatorPanel) {
    dom.pvpSpectatorPanel.style.display = 'none';
  }
  if (dom && dom.app) {
    dom.app.classList.remove('pvp-spectating');
  }
  if (matchChannel) {
    matchChannel.leave();
    matchChannel = null;
  }
  if (roomChannel) {
    roomChannel.leave();
    roomChannel = null;
  }
  if (shouldCloseSocket && socket) {
    socket.close();
    socket = null;
  }

  state.pvp.active = false;
  state.pvp.isRanked = false;
  state.pvp.isTvSpectator = false;
  state.pvp.matchId = null;
  state.pvp.matchToken = null;
  state.pvp.myPlacementsBefore = 0;
  state.pvp.roomCode = null;
  state.pvp.difficulty = 'classic';
  state.pvp.variant = 'dirty';
  state.pvp.myPerk = null;
  state.pvp.oppPerk = null;
  state.pvp.seriesBestOf = 1;
  state.pvp.seriesRound = 1;
  state.pvp.seriesMyWins = 0;
  state.pvp.seriesOppWins = 0;
  state.pvp.oppSummary = null;
  state.pvp.myEffortPct = null;
  state.pvp.oppEffortPct = null;
  state.pvp.chargedParries = 0;
  state.pvp.opponent.streak = 0;
  state.pvp.opponent.crits = 0;
  state.pvp.opponent.perk = null;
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
  state.pvp.result = null;
  tvPlayers = [null, null];
  tvFeed = [];
  tvViewerCount = 0;
  tvColRefs = null;
  syncAccum = 0;
  specPingAccum = 0;
  pvpMatchElapsed = 0;
  myReady = false;
  myRematchReady = false;
  oppRematchReady = false;
  startingMatch = false;
  lobbyView = 'entry';
  if (dom && dom.pvpCopyLinkBtn) dom.pvpCopyLinkBtn.style.display = 'block';
  if (dom && dom.pvpCopyWatchLinkBtn) dom.pvpCopyWatchLinkBtn.style.display = 'block';
  if (dom && dom.pvpReadyBtn) dom.pvpReadyBtn.style.display = 'block';
  if (dom && dom.pvpSeriesRow) dom.pvpSeriesRow.style.display = 'none';
  if (dom && dom.pvpSpectatorCountBadge) dom.pvpSpectatorCountBadge.style.display = 'none';
  updateReadyButtonUI();
  updateLobbyViews();
  clearRoomQueryParam();
  if (!dom || !dom.endScreen || !dom.endScreen.classList.contains('visible')) {
    if (state.phase === 'ended') state.phase = 'start';
    if (dom && dom.startScreen && state.phase !== 'playing') {
      dom.startScreen.classList.add('visible');
    }
  }
}

export function openPvpModal() {
  sound.unlock();
  sound.playClick();
  refreshMyIdentity();
  if (!roomChannel && !matchChannel && !rankedSearching) {
    lobbyView = 'entry';
  }
  updateLobbyViews();
  refreshRankedEntryCard();
  setStatusMsg('');
  if (dom && dom.pvpModal) {
    dom.pvpModal.classList.add('open');
  }
}

export function closePvpModal() {
  if (dom && dom.pvpModal) {
    dom.pvpModal.classList.remove('open');
  }
}

export function checkUrlRoomInvite() {
  try {
    const params = new URLSearchParams(window.location.search);
    const rawRoom = params.get('room');
    if (!rawRoom) return;
    const code = normalizeRoomCode(rawRoom);
    const isWatch = params.get('watch') === '1' || params.get('tv') === '1';
    if (code.length === 4) {
      if (isWatch) {
        joinRoomAsTvSpectator(code);
      } else {
        openPvpModal();
        joinRoomByCode(code);
      }
    }
  } catch (err) {}
}

export function requestPvpRematch() {
  if (state.pvp && state.pvp.isRanked) {
    sound.unlock();
    sound.playClick();
    leavePvpRoom();
    if (dom && dom.endScreen) dom.endScreen.classList.remove('visible');
    openPvpModal();
    startRankedQueue();
    return;
  }
  if (!roomChannel) return;
  sound.unlock();
  sound.playClick();
  myRematchReady = true;

  if (dom && dom.pvpRematchBtn) {
    dom.pvpRematchBtn.disabled = true;
  }
  if (dom && dom.pvpRematchStatus) {
    dom.pvpRematchStatus.textContent = oppRematchReady
      ? '🔥 Оба согласны! Запуск голосования...'
      : (isSeriesOngoing()
        ? '⏳ Ждём готовности соперника к следующему раунду...'
        : '⏳ Ждём согласия соперника...');
  }

  roomChannel.broadcast({
    kind: 'rematch',
    senderId: state.pvp.myId,
    ready: true
  });

  if (oppRematchReady && state.pvp.role === 'host' && !startingMatch && !votingActive) {
    triggerHostVoteStart();
  }
}

function cancelEloAnimation() {
  if (eloAnimRafId !== null) {
    cancelAnimationFrame(eloAnimRafId);
    eloAnimRafId = null;
  }
  if (eloAnimTimeouts.length > 0) {
    eloAnimTimeouts.forEach((id) => clearTimeout(id));
    eloAnimTimeouts = [];
  }
}

function scheduleEloTimeout(fn, ms) {
  const id = setTimeout(() => {
    eloAnimTimeouts = eloAnimTimeouts.filter((t) => t !== id);
    fn();
  }, ms);
  eloAnimTimeouts.push(id);
  return id;
}

function easeOutCubic(t) {
  const u = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - u, 3);
}

function getLeagueBoundsForElo(elo) {
  const safeElo = Math.max(0, Number(elo) || 0);
  let idx = PVP_LEAGUES.findIndex(
    (lg) => safeElo >= lg.min && (lg.max === null || safeElo < lg.max)
  );
  if (idx < 0) idx = PVP_LEAGUES.length - 1;
  const league = PVP_LEAGUES[idx];
  const nextLeague = idx + 1 < PVP_LEAGUES.length ? PVP_LEAGUES[idx + 1] : null;
  return { league, nextLeague, index: idx };
}

function pctInLeague(elo, league) {
  if (!league || league.max === null) return 100;
  const span = Math.max(1, league.max - league.min);
  const raw = ((Number(elo) - league.min) / span) * 100;
  return Math.max(0, Math.min(100, raw));
}

function makeEloTicker(isGain, intervalMs) {
  let lastTickAt = 0;
  return () => {
    const now = performance.now();
    if (now - lastTickAt >= intervalMs) {
      lastTickAt = now;
      sound.unlock();
      sound.playEloTick(isGain);
    }
  };
}

function isEloBoxVisible() {
  return Boolean(
    dom &&
    dom.pvpEloResultBox &&
    dom.endScreen &&
    dom.endScreen.classList.contains('visible')
  );
}

function runEloTween({ durationMs, onFrame, onDone }) {
  if (eloAnimRafId !== null) {
    cancelAnimationFrame(eloAnimRafId);
    eloAnimRafId = null;
  }
  const startAt = performance.now();
  const dur = Math.max(1, Number(durationMs) || 1);

  const step = (now) => {
    if (!isEloBoxVisible()) {
      cancelEloAnimation();
      return;
    }
    const progress = Math.min(1, Math.max(0, (now - startAt) / dur));
    const eased = easeOutCubic(progress);
    onFrame(eased, progress);
    if (progress < 1) {
      eloAnimRafId = requestAnimationFrame(step);
    } else {
      eloAnimRafId = null;
      if (onDone) onDone();
    }
  };
  eloAnimRafId = requestAnimationFrame(step);
}

function renderEloResultBox(res) {
  cancelEloAnimation();
  state.pvp.myEffortPct = res.myEffortPct != null ? Number(res.myEffortPct) : null;
  state.pvp.oppEffortPct = res.oppEffortPct != null ? Number(res.oppEffortPct) : null;
  if (state.phase === 'ended' && state.pvp.active) {
    onPvpRenderCompare();
  }
  if (!dom || !dom.pvpEloResultBox) return;
  const box = dom.pvpEloResultBox;
  box.textContent = '';
  box.style.display = 'block';
  box.className = 'pvp-elo-result-box';

  const flags = Array.isArray(res.flags) ? res.flags : [];
  const delta = Number(res.myEloDelta) || 0;
  const rawBefore = Number(res.myEloBefore);
  const eloBefore = (res.myEloBefore !== undefined && res.myEloBefore !== null && Number.isFinite(rawBefore)) ? rawBefore : 1200;
  const rawAfter = Number(res.myEloAfter);
  const eloAfter = (res.myEloAfter !== undefined && res.myEloAfter !== null && Number.isFinite(rawAfter)) ? rawAfter : 1200;
  const placementsDone = Math.max(0, Number(res.myPlacementsDone) || 0);
  const isWinner = Boolean(res.myRole && res.winnerRole && res.myRole === res.winnerRole);
  const isVoid = res.status === 'void' || flags.includes('alternating_input_alt') || flags.includes('winner_audit_sus');

  let reasonText = '';
  if (isVoid) {
    reasonText = '⚠️ Матч аннулирован (+0 ELO)';
  } else if (flags.includes('low_effort_loser') && isWinner) {
    reasonText = '⚠️ +0 ELO (Соперник не сопротивлялся)';
  } else if (flags.includes('elo_gap_zero') && delta === 0) {
    reasonText = isWinner
      ? '🛡️ +0 ELO (Большая разница рейтингов)'
      : '🛡️ -0 ELO (Большая разница рейтингов)';
  } else if (flags.includes('pair_cap_24h') && delta === 0) {
    reasonText = '⏳ +0 ELO (Дневной лимит против этого соперника)';
  } else if (flags.includes('fresh_alt_farm') && delta === 0) {
    reasonText = '⚠️ +0 ELO (Ограничение рейтинга)';
  }

  const appendSubLine = (txt) => {
    if (!txt) return;
    const sub = document.createElement('div');
    sub.className = 'pvp-elo-sub';
    sub.textContent = txt;
    box.appendChild(sub);
  };

  // Case A: Calibration in progress (< 3 placements)
  if (placementsDone < 3) {
    const prevPlacements = Math.min(placementsDone, Math.max(0, Number(state.pvp.myPlacementsBefore) || 0));
    if (isVoid || (flags.includes('low_effort_loser') && isWinner)) {
      box.classList.add('is-warn');
    } else if (delta > 0) {
      box.classList.add('is-gain');
    } else if (delta < 0) {
      box.classList.add('is-loss');
    }

    const head = document.createElement('div');
    head.className = 'elo-bar-head';

    const leftBadge = document.createElement('div');
    leftBadge.className = 'elo-league-badge';
    leftBadge.textContent = '🎯 КАЛИБРОВКА';

    const numWrap = document.createElement('div');
    numWrap.className = 'elo-num-wrap';
    const calPill = document.createElement('span');
    calPill.className = 'elo-delta-pill ' + (placementsDone > prevPlacements ? 'is-gain' : 'is-zero');
    calPill.textContent = `${placementsDone}/3`;
    numWrap.appendChild(calPill);

    head.appendChild(leftBadge);
    head.appendChild(numWrap);
    box.appendChild(head);

    const calTrack = document.createElement('div');
    calTrack.className = 'elo-cal-track';
    const fillingSegs = [];
    for (let i = 0; i < 3; i++) {
      const seg = document.createElement('div');
      seg.className = 'elo-cal-seg';
      const fill = document.createElement('div');
      fill.className = 'elo-cal-fill';
      seg.appendChild(fill);
      if (i < prevPlacements) {
        seg.classList.add('done');
      } else if (i < placementsDone) {
        seg.classList.add('filling');
        fillingSegs.push(seg);
      }
      calTrack.appendChild(seg);
    }
    box.appendChild(calTrack);

    if (fillingSegs.length > 0) {
      scheduleEloTimeout(() => {
        if (!isEloBoxVisible()) return;
        sound.unlock();
        sound.playBuy();
        fillingSegs.forEach((seg) => {
          const fill = seg.querySelector('.elo-cal-fill');
          if (fill) fill.style.width = '100%';
        });
        scheduleEloTimeout(() => {
          if (!isEloBoxVisible()) return;
          fillingSegs.forEach((seg) => seg.classList.add('done'));
        }, 650);
      }, 180);
    }

    if (isVoid) {
      appendSubLine('⚠️ Матч аннулирован');
    } else if (flags.includes('low_effort_loser') && isWinner) {
      appendSubLine('⚠️ Соперник не сопротивлялся — слот калибровки сохранён');
    } else if (delta !== 0) {
      const sign = delta >= 0 ? '+' : '';
      appendSubLine(`Матч засчитан (${sign}${delta} скрытого ELO) • Осталось ${3 - placementsDone}`);
    } else {
      appendSubLine(`Матч засчитан • Осталось ${3 - placementsDone}`);
    }
    if (res.cooldownSec && res.cooldownSec > 0) {
      appendSubLine(`⏳ Пауза рейтинга: ${res.cooldownSec} сек.`);
    }
    return;
  }

  // Case B: Ranked ELO Progress Bar (placementsDone >= 3)
  const justCalibrated = (Number(state.pvp.myPlacementsBefore) || 0) < 3 && placementsDone >= 3 && !isVoid;
  const beforeBounds = getLeagueBoundsForElo(eloBefore);
  const afterBounds = getLeagueBoundsForElo(eloAfter);

  const banner = document.createElement('div');
  banner.className = 'elo-banner';
  banner.style.display = 'none';
  box.appendChild(banner);

  const head = document.createElement('div');
  head.className = 'elo-bar-head';

  const leagueBadge = document.createElement('div');
  leagueBadge.id = 'eloLeagueBadge';
  leagueBadge.className = 'elo-league-badge';

  const numWrap = document.createElement('div');
  numWrap.className = 'elo-num-wrap';

  const numVal = document.createElement('span');
  numVal.id = 'eloNumVal';
  numVal.className = 'elo-num-val';

  const deltaPill = document.createElement('span');
  deltaPill.className = 'elo-delta-pill ' + (delta > 0 ? 'is-gain' : (delta < 0 ? 'is-loss' : 'is-zero'));
  deltaPill.textContent = delta > 0 ? `+${delta}` : (delta < 0 ? String(delta) : '0');

  numWrap.appendChild(numVal);
  numWrap.appendChild(deltaPill);
  head.appendChild(leagueBadge);
  head.appendChild(numWrap);
  box.appendChild(head);

  const track = document.createElement('div');
  track.className = 'elo-bar-track';

  const baseBar = document.createElement('div');
  baseBar.className = 'elo-bar-base';

  const deltaBar = document.createElement('div');
  deltaBar.className = 'elo-bar-delta';

  const shine = document.createElement('div');
  shine.className = 'elo-bar-shine';

  track.appendChild(baseBar);
  track.appendChild(deltaBar);
  track.appendChild(shine);
  box.appendChild(track);

  const boundsRow = document.createElement('div');
  boundsRow.className = 'elo-bar-bounds';
  const boundLeft = document.createElement('span');
  const boundRight = document.createElement('span');
  boundsRow.appendChild(boundLeft);
  boundsRow.appendChild(boundRight);
  box.appendChild(boundsRow);

  if (reasonText) appendSubLine(reasonText);
  if (res.cooldownSec && res.cooldownSec > 0) {
    appendSubLine(`⏳ Пауза рейтинга: ${res.cooldownSec} сек.`);
  }

  const applyLeagueUI = (boundsObj) => {
    leagueBadge.textContent = `${boundsObj.league.emoji} ${boundsObj.league.title}`;
    leagueBadge.style.borderColor = boundsObj.league.color;
    boundLeft.textContent = `${boundsObj.league.min} ELO`;
    boundRight.textContent = boundsObj.nextLeague
      ? `${boundsObj.nextLeague.emoji} ${boundsObj.nextLeague.min} ELO`
      : '👑 МАКС. ЛИГА (4000+)';
  };

  const burstGoldOnBox = (count) => {
    const rect = box.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      spawnParticles('gold', rect.left + rect.width / 2, rect.top + rect.height / 2, count);
    }
  };

  // Zero delta or void match: render immediately
  if (delta === 0 || isVoid) {
    if (isVoid || reasonText) box.classList.add('is-warn');
    track.classList.add('is-zero-pulse');
    applyLeagueUI(afterBounds);
    numVal.textContent = String(eloAfter);
    baseBar.style.width = `${pctInLeague(eloAfter, afterBounds.league).toFixed(2)}%`;
    deltaBar.style.display = 'none';
    return;
  }

  if (delta > 0) box.classList.add('is-gain');
  else box.classList.add('is-loss');

  // Just finished 3rd placement match
  if (justCalibrated) {
    banner.style.display = 'block';
    banner.className = 'elo-banner is-rank-up';
    banner.textContent = '🎉 КАЛИБРОВКА ЗАВЕРШЕНА!';
    applyLeagueUI(afterBounds);

    const targetPct = pctInLeague(eloAfter, afterBounds.league);
    numVal.textContent = '1200';
    baseBar.style.width = '0%';
    deltaBar.className = 'elo-bar-delta ' + (delta >= 0 ? 'is-gain' : 'is-loss');
    deltaBar.style.left = '0%';
    deltaBar.style.width = '0%';

    const tick = makeEloTicker(delta >= 0, 85);
    runEloTween({
      durationMs: 1100,
      onFrame: (eased) => {
        const curElo = Math.round(1200 + (eloAfter - 1200) * eased);
        const curPct = targetPct * eased;
        numVal.textContent = String(curElo);
        baseBar.style.width = `${curPct.toFixed(2)}%`;
        tick();
      },
      onDone: () => {
        numVal.textContent = String(eloAfter);
        baseBar.style.width = `${targetPct.toFixed(2)}%`;
        baseBar.classList.add('merge-glow');
        box.classList.add('rank-up-flash');
        sound.unlock();
        sound.playVictoryFanfare();
        burstGoldOnBox(26);
      }
    });
    return;
  }

  const beforePct = pctInLeague(eloBefore, beforeBounds.league);
  const afterPct = pctInLeague(eloAfter, afterBounds.league);
  applyLeagueUI(beforeBounds);
  numVal.textContent = String(eloBefore);
  baseBar.style.width = `${beforePct.toFixed(2)}%`;
  deltaBar.className = 'elo-bar-delta ' + (delta > 0 ? 'is-gain' : 'is-loss');
  deltaBar.style.left = `${beforePct.toFixed(2)}%`;
  deltaBar.style.width = '0%';

  // Same League Gain / Loss
  if (beforeBounds.league.id === afterBounds.league.id) {
    const isGain = delta > 0;
    const tick = makeEloTicker(isGain, isGain ? 85 : 95);
    scheduleEloTimeout(() => {
      runEloTween({
        durationMs: 1050,
        onFrame: (eased) => {
          const curElo = Math.round(eloBefore + (eloAfter - eloBefore) * eased);
          const curPct = beforePct + (afterPct - beforePct) * eased;
          numVal.textContent = String(curElo);
          if (isGain) {
            baseBar.style.width = `${beforePct.toFixed(2)}%`;
            deltaBar.style.left = `${beforePct.toFixed(2)}%`;
            deltaBar.style.width = `${Math.max(0, curPct - beforePct).toFixed(2)}%`;
          } else {
            baseBar.style.width = `${curPct.toFixed(2)}%`;
            deltaBar.style.left = `${curPct.toFixed(2)}%`;
            deltaBar.style.width = `${Math.max(0, beforePct - curPct).toFixed(2)}%`;
          }
          tick();
        },
        onDone: () => {
          numVal.textContent = String(eloAfter);
          baseBar.style.width = `${afterPct.toFixed(2)}%`;
          if (isGain) {
            baseBar.classList.add('merge-glow');
            deltaBar.style.transition = 'opacity 0.28s ease';
            deltaBar.style.opacity = '0';
          } else {
            deltaBar.style.left = `${afterPct.toFixed(2)}%`;
            deltaBar.style.transition = 'width 0.35s ease-out';
            deltaBar.style.width = '0%';
          }
        }
      });
    }, 240);
    return;
  }

  // Rank UP (2-phase)
  if (afterBounds.league.min > beforeBounds.league.min) {
    const threshElo = beforeBounds.league.max !== null ? beforeBounds.league.max : afterBounds.league.min;
    const tick = makeEloTicker(true, 85);
    scheduleEloTimeout(() => {
      runEloTween({
        durationMs: 550,
        onFrame: (eased) => {
          const curElo = Math.round(eloBefore + (threshElo - eloBefore) * eased);
          const curPct = beforePct + (100 - beforePct) * eased;
          numVal.textContent = String(curElo);
          deltaBar.style.left = `${beforePct.toFixed(2)}%`;
          deltaBar.style.width = `${Math.max(0, curPct - beforePct).toFixed(2)}%`;
          tick();
        },
        onDone: () => {
          numVal.textContent = String(threshElo);
          baseBar.style.width = '100%';
          deltaBar.style.width = '0%';

          box.classList.add('rank-up-flash');
          banner.style.display = 'block';
          banner.className = 'elo-banner is-rank-up';
          banner.textContent = `🎉 ПОВЫШЕНИЕ: ${afterBounds.league.emoji} ${afterBounds.league.title}!`;
          applyLeagueUI(afterBounds);
          baseBar.style.width = '0%';
          deltaBar.style.left = '0%';
          deltaBar.style.width = '0%';
          sound.unlock();
          sound.playAscension(true);
          burstGoldOnBox(28);

          scheduleEloTimeout(() => {
            runEloTween({
              durationMs: 680,
              onFrame: (eased) => {
                const curElo = Math.round(threshElo + (eloAfter - threshElo) * eased);
                const curPct = afterPct * eased;
                numVal.textContent = String(curElo);
                deltaBar.style.left = '0%';
                deltaBar.style.width = `${curPct.toFixed(2)}%`;
                tick();
              },
              onDone: () => {
                numVal.textContent = String(eloAfter);
                baseBar.style.width = `${afterPct.toFixed(2)}%`;
                baseBar.classList.add('merge-glow');
                deltaBar.style.width = '0%';
              }
            });
          }, 320);
        }
      });
    }, 220);
    return;
  }

  // Rank DOWN (2-phase)
  const threshElo = beforeBounds.league.min;
  const tick = makeEloTicker(false, 95);
  scheduleEloTimeout(() => {
    runEloTween({
      durationMs: 550,
      onFrame: (eased) => {
        const curElo = Math.round(eloBefore + (threshElo - eloBefore) * eased);
        const curPct = beforePct * (1 - eased);
        numVal.textContent = String(curElo);
        baseBar.style.width = `${curPct.toFixed(2)}%`;
        deltaBar.style.left = `${curPct.toFixed(2)}%`;
        deltaBar.style.width = `${Math.max(0, beforePct - curPct).toFixed(2)}%`;
        tick();
      },
      onDone: () => {
        numVal.textContent = String(threshElo);
        baseBar.style.width = '0%';
        deltaBar.style.width = '0%';

        box.classList.add('rank-down-flash');
        banner.style.display = 'block';
        banner.className = 'elo-banner is-rank-down';
        banner.textContent = `⬇️ ПОНИЖЕНИЕ: ${afterBounds.league.emoji} ${afterBounds.league.title}`;
        applyLeagueUI(afterBounds);
        baseBar.style.width = '100%';
        deltaBar.style.left = '100%';
        deltaBar.style.width = '0%';
        sound.unlock();
        sound.playSadTrombone();

        scheduleEloTimeout(() => {
          runEloTween({
            durationMs: 680,
            onFrame: (eased) => {
              const curElo = Math.round(threshElo + (eloAfter - threshElo) * eased);
              const curPct = 100 + (afterPct - 100) * eased;
              numVal.textContent = String(curElo);
              baseBar.style.width = `${curPct.toFixed(2)}%`;
              deltaBar.style.left = `${curPct.toFixed(2)}%`;
              deltaBar.style.width = `${Math.max(0, 100 - curPct).toFixed(2)}%`;
              tick();
            },
            onDone: () => {
              numVal.textContent = String(eloAfter);
              baseBar.style.width = `${afterPct.toFixed(2)}%`;
              deltaBar.style.left = `${afterPct.toFixed(2)}%`;
              deltaBar.style.transition = 'width 0.35s ease-out';
              deltaBar.style.width = '0%';
            }
          });
        }, 280);
      }
    });
  }, 220);
}

export async function pvpSubmitMatchEnd(params) {
  cancelEloAnimation();
  const auth = getPlayerAuth();
  const headers = { 'Content-Type': 'application/json' };
  if (auth.signedIn && auth.token) {
    headers['Authorization'] = `Bearer ${auth.token}`;
  }

  const nickToSend = auth.signedIn
    ? auth.nickname
    : (auth.guestNickname && auth.guestNickname.trim().length >= 2 ? auth.guestNickname : state.pvp.myNick || 'Вась');

  if (!params.isRanked) {
    if (dom && dom.pvpEloResultBox) dom.pvpEloResultBox.style.display = 'none';
    if (!params.roomCode || !params.seed) return;
    fetch('/api/gazyava/pvp/finish', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        isRanked: false,
        roomCode: params.roomCode,
        seed: params.seed,
        difficulty: params.difficulty,
        variant: params.variant,
        outcome: params.outcome,
        reasonCode: params.reasonCode,
        score: params.score,
        endingId: params.endingId,
        durationSec: params.durationSec,
        goldenSips: params.goldenSips || 0,
        combos: params.combos || 0,
        shopPurchases: params.shopPurchases || 0,
        unflushedCount: params.unflushedCount || 0,
        runLog: params.runLog,
        guestId: auth.signedIn ? undefined : auth.guestId,
        nickname: auth.signedIn ? undefined : nickToSend
      })
    }).catch(() => {});
    return;
  }

  const seq = ++rankedSubmitSeq;
  if (dom && dom.pvpEloResultBox) {
    dom.pvpEloResultBox.style.display = 'block';
    dom.pvpEloResultBox.className = 'pvp-elo-result-box';
    dom.pvpEloResultBox.textContent = '⏳ Подсчёт рейтинга ELO и проверка лога...';
  }

  try {
    const res = await fetch('/api/gazyava/pvp/finish', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        isRanked: true,
        matchToken: params.matchToken,
        difficulty: params.difficulty,
        variant: params.variant,
        outcome: params.outcome,
        reasonCode: params.reasonCode,
        score: params.score,
        endingId: params.endingId,
        durationSec: params.durationSec,
        goldenSips: params.goldenSips || 0,
        combos: params.combos || 0,
        shopPurchases: params.shopPurchases || 0,
        unflushedCount: params.unflushedCount || 0,
        runLog: params.runLog,
        guestId: auth.signedIn ? undefined : auth.guestId,
        nickname: auth.signedIn ? undefined : nickToSend
      })
    });
    const data = await res.json().catch(() => ({}));
    if (seq !== rankedSubmitSeq) return;

    if (!res.ok) {
      if (dom && dom.pvpEloResultBox) {
        dom.pvpEloResultBox.className = 'pvp-elo-result-box is-warn';
        dom.pvpEloResultBox.textContent = `⚠️ ${(data && data.error) || 'Не удалось рассчитать ELO'}`;
      }
      return;
    }

    if (data && data.settled) {
      renderEloResultBox(data);
      return;
    }

    // Poll until peer finishes or >7s server timeout settles
    const matchId = data.matchId || params.matchId;
    for (let attempt = 0; attempt < 9; attempt++) {
      await new Promise((r) => setTimeout(r, 1200));
      if (seq !== rankedSubmitSeq || state.phase !== 'ended') return;

      const pollHeaders = {};
      if (auth.signedIn && auth.token) {
        pollHeaders['Authorization'] = `Bearer ${auth.token}`;
      }
      const qUrl = `/api/gazyava/pvp/finish?matchId=${encodeURIComponent(matchId)}${!auth.signedIn && auth.guestId ? `&guestId=${encodeURIComponent(auth.guestId)}` : ''}${params.matchToken ? `&matchToken=${encodeURIComponent(params.matchToken)}` : ''}`;
      const pRes = await fetch(qUrl, { headers: pollHeaders, cache: 'no-store' });
      const pData = await pRes.json().catch(() => ({}));
      if (seq !== rankedSubmitSeq) return;
      if (pRes.ok && pData && pData.settled) {
        renderEloResultBox(pData);
        return;
      }
    }

    if (dom && dom.pvpEloResultBox) {
      dom.pvpEloResultBox.className = 'pvp-elo-result-box is-warn';
      dom.pvpEloResultBox.textContent = '⏳ Итоги матча обрабатываются — проверь профиль чуть позже!';
    }
  } catch (err) {
    if (seq !== rankedSubmitSeq) return;
    if (dom && dom.pvpEloResultBox) {
      dom.pvpEloResultBox.className = 'pvp-elo-result-box is-warn';
      dom.pvpEloResultBox.textContent = '⚠️ Ошибка связи при расчёте ELO.';
    }
  }
}

export function pvpBroadcastTvEvent(text, style = 'info') {
  if (!state.pvp.active || !roomChannel || !text) return;
  roomChannel.broadcast({
    kind: 'tv_event',
    senderId: state.pvp.myId,
    text: String(text),
    style: style || 'info'
  });
}

export function pvpBroadcastMatchSummary(finalScore) {
  if (!state.pvp.active || !roomChannel) return;
  roomChannel.broadcast({
    kind: 'match_summary',
    senderId: state.pvp.myId,
    score: Math.round(finalScore ?? state.score ?? 0),
    crits: state.critSips || 0,
    goldSips: state.goldenSips || 0,
    bestStreak: state.bestGoldStreak || 0,
    peakPulse: Math.round(state.peakPulse || state.pulse || 72),
    perfectEvents: state.perfectEvents || 0,
    totalEvents: state.totalEvents || 0,
    parries: state.pvp.parries || 0,
    chargedParries: state.pvp.chargedParries || 0,
    attacksSent: state.pvp.attacksSent || 0,
    perk: state.pvp.myPerk || state.pvpPerk || null,
    wins: state.pvp.seriesMyWins || 0
  });
}

export function pvpSendAttack(kind, reflected = false, showOwnToast = true, charged = false) {
  if (!state.pvp.active || state.pvp.variant !== 'dirty' || state.phase !== 'playing' || state.pvp.spectating || !state.pvp.opponent.alive) return;
  const meta = PVP_ATTACK_META[kind];
  if (!meta || !roomChannel) return;

  const isFast = !reflected && state.pvp.myPerk === 'saboteur';
  attackSeq++;
  const attackId = `${state.pvp.myId}_${attackSeq}`;
  roomChannel.broadcast({
    kind: 'attack',
    senderId: state.pvp.myId,
    attackId,
    attackKind: kind,
    reflected: Boolean(reflected),
    fast: Boolean(isFast),
    charged: Boolean(charged)
  });

  if (!reflected) {
    state.pvp.attacksSent++;
    if (showOwnToast) {
      showToast(`⚔️ ОТПРАВИЛ ПАКОСТЬ: ${meta.emoji} ${meta.label}`, 'combo');
    }
  }
}

export function pvpTryParry(source, isCrit = false) {
  if (!state.pvp.active || state.phase !== 'playing') return false;
  if (!state.pvp.incoming || state.pvp.incoming.length === 0) return false;

  let idx = -1;
  if (source === 'quiet') {
    idx = state.pvp.incoming.findIndex((it) =>
      it.kind === 'noise_combo' || it.kind === 'toilet_boom' || it.kind === 'fridge_sabotage'
    );
  } else {
    idx = 0;
  }

  if (idx < 0) return false;

  const [item] = state.pvp.incoming.splice(idx, 1);
  state.pvp.parries++;

  const meta = PVP_ATTACK_META[item.kind];
  if (!item.reflected && source === 'gold' && meta && meta.reflectKind) {
    if (isCrit) {
      state.pvp.chargedParries = (state.pvp.chargedParries || 0) + 1;
      pvpSendAttack(meta.reflectKind, true, false, true);
      showToast('💎⚡ КРИТ-ПАРИРОВАНИЕ! УСИЛЕННАЯ ОТВЕТКА!', 'gold');
      pvpBroadcastTvEvent(`💎⚡ ${state.pvp.myNick} выдал КРИТ-ПАРИРОВАНИЕ!`, 'parry');
    } else {
      pvpSendAttack(meta.reflectKind, true, false, false);
      showToast('🛡️ ПАРИРОВАЛ! ОТЛЕТЕЛО СОПЕРНИКУ!', 'gold');
      pvpBroadcastTvEvent(`🛡️ ${state.pvp.myNick} парировал пакость!`, 'parry');
    }
  } else {
    showToast('🛡️ ПАКОСТЬ ОТБИТА!', 'vhs');
    pvpBroadcastTvEvent(`🛡️ ${state.pvp.myNick} отбил пакость!`, 'parry');
  }
  return true;
}

function applyIncomingAttack(item) {
  const meta = PVP_ATTACK_META[item.kind];
  if (!meta) return;
  const charged = Boolean(item.charged);
  const chargeTag = charged ? '⚡ УСИЛЕННАЯ! ' : '';

  if (item.kind === 'noise_combo' || item.kind === 'toilet_boom') {
    const noiseVal = charged ? Math.round((meta.noise || 0) * 1.5) : (meta.noise || 0);
    addNoise(noiseVal);
    if (state.phase !== 'playing') return;
    showToast(`${chargeTag}⚔️ ${meta.emoji} ПРИЛЕТЕЛО: ${meta.label}!`, 'danger');
  } else if (item.kind === 'narrow_zone') {
    const dur = charged ? Number(((meta.dur || 6.0) * 1.4).toFixed(1)) : (meta.dur || 6.0);
    state.pvp.narrowZoneTimer = Math.max(state.pvp.narrowZoneTimer, dur);
    refreshGoldenZoneWidths();
    showToast(`${chargeTag}📞 ФЕЙК-ЗВОНОК ОТ БАТИ! ЗОЛОТАЯ ЗОНА СУЖЕНА!`, 'danger');
  } else if (item.kind === 'frost_bite') {
    const targetKey = state.activeDrink !== 'flat' ? state.activeDrink : 'cola';
    if (targetKey === state.activeDrink) {
      stopDrinking(false);
    }
    const b = state.bottles[targetKey];
    const taps = charged ? 3 : (meta.taps || 2);
    if (b) {
      b.frozenTaps = Math.max(b.frozenTaps, taps);
      b.carb = Math.max(0, b.carb - (meta.carbDrop || 20));
    }
    if (state.freezerActive) {
      state.freezerActive = false;
      sound.stopFreezerHum();
    }
    sound.playIceShatter();
    showToast(`${chargeTag}🧊 СОПЕРНИК ЗАМОРОЗИЛ ТВОЮ БУТЫЛКУ (${taps} тапа)!`, 'danger');
  } else if (item.kind === 'heat_wave') {
    const tempAdd = charged ? 10 : (meta.tempAdd || 7);
    Object.keys(state.bottles).forEach((k) => {
      if (k === 'flat') return;
      const bk = state.bottles[k];
      if (bk && bk.frozenTaps === 0) {
        bk.temp = Math.min(24, bk.temp + tempAdd);
      }
    });
    showToast(`${chargeTag}🔥 БАТАРЕЯ ШПАРИТ! БУТЫЛКИ НАГРЕЛИСЬ (+${tempAdd}°C)!`, 'danger');
  } else if (item.kind === 'fridge_sabotage') {
    if (!state.ev.active && !state.shopOpen && state.stunTimer <= 0) {
      stopDrinking(false);
      stopVentingBurp();
      if (state.freezerActive) {
        state.freezerActive = false;
        sound.stopFreezerHum();
      }
      openNightEvent('fridge_beep');
    } else {
      const fbNoise = charged ? Math.round((meta.noiseFallback || 18) * 1.5) : (meta.noiseFallback || 18);
      addNoise(fbNoise);
      if (state.phase !== 'playing') return;
      showToast(`${chargeTag}🚪 СОПЕРНИК ПРИОТКРЫЛ ХОЛОДИЛЬНИК (+${fbNoise} ШУМА)!`, 'danger');
    }
  }
}

function getLocalPvpStatus() {
  if (state.phase === 'ended') return 'ko';
  if (state.ev.active) return state.ev.type === 'toilet' ? 'toilet' : 'event';
  if (state.stunTimer > 0) return 'stun';
  if (state.sugarCrash) return 'crash';
  const b = state.bottles[state.activeDrink];
  if (b && b.frozenTaps > 0) return 'ice';
  if (state.isDrinking) return 'drink';
  return 'chill';
}

export function updatePvpMatch(dt) {
  if (!state.pvp.active || state.phase !== 'playing') return;

  pvpMatchElapsed += dt;

  if (!state.pvp.spectating) {
    // Narrow golden zone debuff timer
    if (state.pvp.narrowZoneTimer > 0) {
      const prev = state.pvp.narrowZoneTimer;
      state.pvp.narrowZoneTimer = Math.max(0, prev - dt);
      if (prev > 0 && state.pvp.narrowZoneTimer === 0) {
        refreshGoldenZoneWidths();
      }
    }

    // Incoming attack queue countdown
    if (state.pvp.incoming.length > 0) {
      for (let i = state.pvp.incoming.length - 1; i >= 0; i--) {
        state.pvp.incoming[i].timer -= dt;
        if (state.pvp.incoming[i].timer <= 0) {
          const [triggered] = state.pvp.incoming.splice(i, 1);
          applyIncomingAttack(triggered);
          if (state.phase !== 'playing') return;
        }
      }
    }
  }

  // Disconnect watchdog (after 4s grace from match start)
  if (pvpMatchElapsed > 4) {
    const lastSeen = state.pvp.opponent.lastSeenAt || 0;
    if (Date.now() - lastSeen > 8500) {
      state.pvp.opponent.alive = false;
      onPvpOpponentLeft('timeout');
      return;
    }
  }

  if (state.pvp.spectating) {
    specPingAccum += dt;
    if (specPingAccum >= 2.0) {
      specPingAccum = 0;
      if (roomChannel) {
        roomChannel.broadcast({
          kind: 'spec_ping',
          senderId: state.pvp.myId
        });
      }
    }
    return;
  }

  // Periodic expanded telemetry broadcast every 250ms
  syncAccum += dt;
  if (syncAccum >= 0.25) {
    syncAccum = 0;
    if (roomChannel) {
      const isHC = Boolean(state.mode && (state.mode.id === 'hardcore' || state.mode.isHardcore));
      const gtStr = state.pvp.overtime
        ? (isHC ? '08:00+' : '07:00+')
        : formatGameTime(state.nightProgress, state.mode);
      roomChannel.broadcast({
        kind: 'state',
        senderId: state.pvp.myId,
        th: Math.round(state.thirst),
        ns: Math.round(state.noise),
        sc: Math.round(state.score),
        sg: Math.round(state.sugarDebt),
        pl: Math.round(state.pulse),
        act: state.currentAct || 1,
        gt: gtStr,
        drink: state.activeDrink || 'cola',
        crash: Boolean(state.sugarCrash),
        status: getLocalPvpStatus(),
        alive: true,
        overtime: Boolean(state.pvp.overtime),
        otLvl: state.pvp.overtimeLevel || 0,
        streak: state.goldStreak || 0,
        crits: state.critSips || 0,
        perk: state.pvpPerk || null,
        diff: isHC ? 'hardcore' : 'classic',
        var: state.pvp.variant || 'dirty',
        bo: state.pvp.seriesBestOf || 1,
        round: state.pvp.seriesRound || 1,
        wins: state.pvp.seriesMyWins || 0
      });
    }
  }
}

export function pvpFreezeLocalRunLog(endingId, myFinalScore) {
  const snapshot = freezeRunLog({
    endingId: endingId || 'kuraga',
    isWin: false,
    finalScore: Math.round(myFinalScore ?? state.score ?? 0),
    pvp: true,
    spectated: true
  });
  state.pvp.frozenRunLog = snapshot;
  return snapshot;
}

export function pvpNotifyLocalKO(endingId, finalScore) {
  if (!state.pvp.active || !roomChannel) return;
  roomChannel.broadcast({
    kind: 'ko',
    senderId: state.pvp.myId,
    endingId: endingId || 'kuraga',
    score: Math.round(finalScore ?? state.score),
    durationSec: Math.round(state.realElapsed)
  });
}

export function pvpNotifyPlayerDown(endingId, finalScore) {
  if (!state.pvp.active || !roomChannel) return;
  roomChannel.broadcast({
    kind: 'player_down',
    senderId: state.pvp.myId,
    endingId: endingId || 'kuraga',
    finalScore: Math.round(finalScore ?? state.score),
    durationSec: Math.round(state.realElapsed)
  });
}

export function pvpNotifyFinalKO(endingId, finalScore) {
  if (!state.pvp.active || !roomChannel) return;
  roomChannel.broadcast({
    kind: 'final_ko',
    senderId: state.pvp.myId,
    endingId: endingId || 'kuraga',
    score: Math.round(finalScore ?? state.score),
    durationSec: Math.round(state.realElapsed)
  });
}

export function pvpNotifyChaseWin(score) {
  if (!state.pvp.active || !roomChannel) return;
  roomChannel.broadcast({
    kind: 'chase_win',
    senderId: state.pvp.myId,
    score: Math.round(score ?? state.score)
  });
}

export function pvpSurrender() {
  if (!state.pvp.active || !state.pvp.spectating || state.phase !== 'playing') return;
  sound.unlock();
  sound.playClick();
  if (roomChannel) {
    roomChannel.broadcast({
      kind: 'surrender',
      senderId: state.pvp.myId
    });
  }
  const oppSc = Math.round(state.pvp.opponent.finalScore ?? state.pvp.opponent.score ?? 0);
  onPvpMatchEnded('lose', 'local_surrender', state.pvp.myKoEndingId, oppSc);
}

export function pvpNotifyInstantWin(endingId) {
  if (!state.pvp.active || !roomChannel) return;
  roomChannel.broadcast({
    kind: 'instant_win',
    senderId: state.pvp.myId,
    endingId: endingId || 'dragon_breath',
    score: Math.round(state.score)
  });
}

function copyLinkWithFeedback(link, btnEl) {
  const onCopied = () => {
    sound.unlock();
    sound.playClick();
    if (btnEl) {
      const old = btnEl.dataset.origText || btnEl.textContent;
      if (!btnEl.dataset.origText) btnEl.dataset.origText = old;
      btnEl.textContent = '✅ ССЫЛКА СКОПИРОВАНА!';
      setTimeout(() => {
        if (btnEl && btnEl.dataset.origText) {
          btnEl.textContent = btnEl.dataset.origText;
        }
      }, 1800);
    }
  };

  const fallbackCopy = () => {
    try {
      const ta = document.createElement('textarea');
      ta.value = link;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      document.body.appendChild(ta);
      ta.focus({ preventScroll: true });
      ta.select();
      ta.setSelectionRange(0, link.length);
      document.execCommand('copy');
      document.body.removeChild(ta);
      onCopied();
    } catch (err) {
      setStatusMsg(`Ссылка: ${link}`);
    }
  };

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(link).then(onCopied).catch(fallbackCopy);
  } else {
    fallbackCopy();
  }
}

function copyInviteLink() {
  const code = state.pvp.roomCode;
  if (!code) return;
  const link = `${window.location.origin}/gazyava?room=${code}`;
  copyLinkWithFeedback(link, dom ? dom.pvpCopyLinkBtn : null);
}

function copyWatchLink() {
  const code = state.pvp.roomCode;
  if (!code) return;
  const link = `${window.location.origin}/gazyava?room=${code}&watch=1`;
  copyLinkWithFeedback(link, dom ? dom.pvpCopyWatchLinkBtn : null);
}

export function initPvp(deps) {
  dom = deps.dom;
  showToast = deps.showToast || (() => {});
  showActBanner = deps.showActBanner || (() => {});
  addNoise = deps.addNoise || (() => {});
  openNightEvent = deps.openNightEvent || (() => {});
  refreshGoldenZoneWidths = deps.refreshGoldenZoneWidths || (() => {});
  stopDrinking = deps.stopDrinking || (() => {});
  stopVentingBurp = deps.stopVentingBurp || (() => {});
  getPlayerIdentity = deps.getPlayerIdentity || (() => ({ id: '', nick: 'Вась', verified: false }));
  getPlayerAuth = deps.getPlayerAuth || (() => ({ signedIn: false, token: '', nickname: '', guestId: '', guestNickname: '' }));
  saveGuestNicknameCb = deps.saveGuestNickname || ((n) => n);
  startPvpGame = deps.startPvpGame || (() => {});
  onPvpMatchEnded = deps.onPvpMatchEnded || (() => {});
  onPvpRenderCompare = deps.onPvpRenderCompare || (() => {});
  onPvpOpponentLeft = deps.onPvpOpponentLeft || (() => {});

  if (dom.startPvpBtn) {
    dom.startPvpBtn.addEventListener('click', openPvpModal);
  }
  if (dom.pvpRankedBtn) {
    dom.pvpRankedBtn.addEventListener('click', () => {
      sound.unlock();
      sound.playClick();
      startRankedQueue();
    });
  }
  if (dom.pvpGuestNickInput) {
    dom.pvpGuestNickInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (dom.pvpRankedBtn) dom.pvpRankedBtn.click();
      }
    });
  }
  if (dom.closePvpBtn) {
    dom.closePvpBtn.addEventListener('click', () => {
      sound.unlock();
      sound.playClick();
      closePvpModal();
      if (state.phase !== 'playing') {
        leavePvpRoom();
      }
    });
  }
  if (dom.closePvpVoteBtn) {
    dom.closePvpVoteBtn.addEventListener('click', () => {
      sound.unlock();
      sound.playClick();
      leavePvpRoom();
    });
  }
  if (dom.pvpVoteOptA) {
    dom.pvpVoteOptA.addEventListener('click', () => {
      const cfg = VOTE_STAGE_CONFIG[voteStage];
      if (cfg) submitVotePick(cfg.optA.value);
    });
  }
  if (dom.pvpVoteOptB) {
    dom.pvpVoteOptB.addEventListener('click', () => {
      const cfg = VOTE_STAGE_CONFIG[voteStage];
      if (cfg) submitVotePick(cfg.optB.value);
    });
  }
  if (dom.pvpSurrenderBtn) {
    dom.pvpSurrenderBtn.addEventListener('click', pvpSurrender);
  }
  if (dom.pvpCreateBtn) {
    dom.pvpCreateBtn.addEventListener('click', () => {
      sound.unlock();
      sound.playClick();
      joinRoomByCode(generateRoomCode());
    });
  }
  if (dom.pvpJoinBtn) {
    dom.pvpJoinBtn.addEventListener('click', () => {
      sound.unlock();
      sound.playClick();
      const val = dom.pvpRoomInput ? dom.pvpRoomInput.value : '';
      joinRoomByCode(val);
    });
  }
  if (dom.pvpRoomInput) {
    dom.pvpRoomInput.addEventListener('input', () => {
      dom.pvpRoomInput.value = normalizeRoomCode(dom.pvpRoomInput.value);
    });
    dom.pvpRoomInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (dom.pvpJoinBtn) dom.pvpJoinBtn.click();
      }
    });
  }
  if (dom.pvpQuickBtn) {
    dom.pvpQuickBtn.addEventListener('click', () => {
      sound.unlock();
      sound.playClick();
      startQuickMatch();
    });
  }
  if (dom.pvpCancelQuickBtn) {
    dom.pvpCancelQuickBtn.addEventListener('click', () => {
      sound.unlock();
      sound.playClick();
      cancelQuickMatch();
    });
  }
  if (dom.pvpCopyLinkBtn) {
    dom.pvpCopyLinkBtn.addEventListener('click', copyInviteLink);
  }
  if (dom.pvpCopyWatchLinkBtn) {
    dom.pvpCopyWatchLinkBtn.addEventListener('click', copyWatchLink);
  }
  if (Array.isArray(dom.pvpSeriesBtns)) {
    dom.pvpSeriesBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        setSeriesBestOf(Number(btn.dataset.bo) || 1);
      });
    });
  }
  if (dom.tvExitBtn) {
    dom.tvExitBtn.addEventListener('click', leaveTvSpectator);
  }
  if (dom.pvpReadyBtn) {
    dom.pvpReadyBtn.addEventListener('click', () => {
      sound.unlock();
      sound.playClick();
      if (!roomChannel) return;
      myReady = !myReady;
      updateReadyButtonUI();
      updateLobbyViews();
      roomChannel.track(buildMyPresenceMeta());
    });
  }
  if (dom.pvpLeaveBtn) {
    dom.pvpLeaveBtn.addEventListener('click', () => {
      sound.unlock();
      sound.playClick();
      leavePvpRoom();
    });
  }
  if (dom.pvpRematchBtn) {
    dom.pvpRematchBtn.addEventListener('click', requestPvpRematch);
  }

  updateLobbyViews();
}

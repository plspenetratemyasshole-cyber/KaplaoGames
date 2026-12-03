/* ==========================================================================
   ГЛОБАЛЬНАЯ ТАБЛИЦА РЕКОРДОВ, СИНХРОНИЗАЦИЯ С SUPABASE И АККАУНТОМ KAPLAO
   (ПАТЧ 5.0: БЕЗОПАСНЫЙ РЕНДЕР ТЕКСТА, БЕЗ INNERHTML ДЛЯ НИКОВ)
   ========================================================================== */
import { records } from './storage.js';
import { sound } from './audio.js';
import { state } from './state.js';

let dom = null;
let showToast = null;
let currentModalMode = 'classic';
let lastRunResult = null;
let isSubmitting = false;
let currentRunId = null;
let pendingLogOnlyPromise = null;
let runSessionSeq = 0;

export let accountState = {
  signedIn: false,
  nickname: '',
  token: ''
};

function generateGuestId() {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let str = 'g_';
  for (let i = 0; i < 18; i++) {
    str += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return str;
}

export function getGuestProfile() {
  let guestId = '';
  let nickname = '';
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      guestId = window.localStorage.getItem('gazyava_guest_id') || '';
      if (!guestId || !/^[a-zA-Z0-9_-]{6,48}$/.test(guestId)) {
        guestId = generateGuestId();
        window.localStorage.setItem('gazyava_guest_id', guestId);
      }
      nickname = window.localStorage.getItem('gazyava_guest_name') || '';
    }
  } catch (e) {
    if (!guestId) guestId = generateGuestId();
  }
  return { guestId, nickname };
}

export function saveGuestNickname(nick) {
  const sanitized = (nick || '')
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem('gazyava_guest_name', sanitized);
    }
  } catch (e) {}
  updateAccountBarUI();
  return sanitized;
}

export function updateAccountBarUI() {
  if (!dom || !dom.accountBar) return;
  dom.accountBar.innerHTML = '';
  dom.accountBar.classList.add('is-clickable');
  dom.accountBar.title = 'Нажми, чтобы открыть свою статистику';

  if (accountState.signedIn) {
    const iconSpan = document.createElement('span');
    iconSpan.className = 'acc-icon';
    iconSpan.textContent = '👤 ';

    const labelSpan = document.createElement('span');
    labelSpan.className = 'acc-name';
    labelSpan.textContent = `Kaplao: ${accountState.nickname}`;

    const badgeSpan = document.createElement('span');
    badgeSpan.className = 'acc-verified-badge';
    badgeSpan.textContent = ' ✓';
    badgeSpan.title = 'Верифицированный аккаунт Kaplao';

    const statsHint = document.createElement('span');
    statsHint.style.opacity = '0.75';
    statsHint.style.fontSize = '0.68rem';
    statsHint.textContent = ' • 📊 Стата';

    dom.accountBar.appendChild(iconSpan);
    dom.accountBar.appendChild(labelSpan);
    dom.accountBar.appendChild(badgeSpan);
    dom.accountBar.appendChild(statsHint);
  } else {
    const profile = getGuestProfile();
    const iconSpan = document.createElement('span');
    iconSpan.className = 'acc-icon';
    iconSpan.textContent = '👤 ';
    dom.accountBar.appendChild(iconSpan);

    const nameSpan = document.createElement('span');
    nameSpan.className = 'acc-name';
    if (profile.nickname) {
      nameSpan.textContent = `Гость: ${profile.nickname} • `;
    } else {
      nameSpan.textContent = 'Гость • ';
    }
    dom.accountBar.appendChild(nameSpan);

    const loginLink = document.createElement('a');
    loginLink.href = '/login';
    loginLink.className = 'acc-link';
    loginLink.textContent = 'Войти в Kaplao';
    dom.accountBar.appendChild(loginLink);

    const statsHint = document.createElement('span');
    statsHint.style.opacity = '0.75';
    statsHint.style.fontSize = '0.68rem';
    statsHint.textContent = ' • 📊';
    dom.accountBar.appendChild(statsHint);
  }
}

export async function detectKaplaoAccount() {
  let token = '';
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      token = window.localStorage.getItem('kaplao.account.token') || '';
    }
  } catch (e) {}

  if (!token) {
    accountState = { signedIn: false, nickname: '', token: '' };
    updateAccountBarUI();
    return accountState;
  }

  try {
    const res = await fetch('/api/me', {
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      accountState = {
        signedIn: true,
        nickname: data.nickname || 'Игрок',
        token
      };
    } else {
      accountState = { signedIn: false, nickname: '', token: '' };
    }
  } catch (e) {
    accountState = { signedIn: false, nickname: '', token: '' };
  }

  updateAccountBarUI();
  return accountState;
}

export function sendRunLogOnly(result) {
  if (!result) return Promise.resolve();
  const seq = runSessionSeq;
  const promise = (async () => {
    try {
      const profile = getGuestProfile();
      const payload = {
        mode: result.mode || 'classic',
        score: result.score || 0,
        durationSec: result.durationSec || 0,
        goldenSips: result.goldenSips || 0,
        combos: result.combos || 0,
        maxNoise: result.maxNoise || 0,
        shopPurchases: result.shopPurchases || 0,
        unflushedCount: result.unflushedCount || 0,
        endingId: result.endingId || 'dawn_win',
        endingTitle: result.endingTitle || '',
        runLog: result.runLog || null,
        logOnly: true
      };

      if (currentRunId) {
        payload.runId = currentRunId;
      }

      if (!accountState.signedIn) {
        payload.guestId = profile.guestId;
        payload.nickname = profile.nickname || 'Гость (без ника)';
      }

      const headers = { 'Content-Type': 'application/json' };
      if (accountState.signedIn && accountState.token) {
        headers['Authorization'] = `Bearer ${accountState.token}`;
      }

      const res = await fetch('/api/gazyava/leaderboard', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      });

      const data = await res.json().catch(() => ({}));
      if (seq === runSessionSeq && res.ok && data.ok && data.runId && !currentRunId) {
        currentRunId = data.runId;
      }
    } catch (e) {
      // Fail silently in background without breaking gameplay
    } finally {
      if (pendingLogOnlyPromise === promise) {
        pendingLogOnlyPromise = null;
      }
    }
  })();

  pendingLogOnlyPromise = promise;
  return promise;
}

export async function submitScoreToServer(result, overrideNick = null) {
  if (!result || isSubmitting) return;
  const seq = runSessionSeq;
  const profile = getGuestProfile();

  const nickToUse =
    overrideNick || (accountState.signedIn ? accountState.nickname : profile.nickname) || 'Вась';

  if (dom.endLbStatus) {
    dom.endLbStatus.textContent = '📡 Отправка рекорда в мировой топ...';
  }

  isSubmitting = true;
  if (dom.guestSubmitBtn) dom.guestSubmitBtn.disabled = true;

  try {
    if (pendingLogOnlyPromise) {
      await pendingLogOnlyPromise;
      if (seq !== runSessionSeq) return;
    }

    const payload = {
      mode: result.mode,
      score: result.score,
      durationSec: result.durationSec,
      goldenSips: result.goldenSips || 0,
      combos: result.combos || 0,
      maxNoise: result.maxNoise || 0,
      shopPurchases: result.shopPurchases || 0,
      unflushedCount: result.unflushedCount || 0,
      endingId: result.endingId || 'dawn_win',
      endingTitle: result.endingTitle || '',
      runLog: result.runLog || null
    };

    if (currentRunId) {
      payload.runId = currentRunId;
    }

    if (!accountState.signedIn) {
      payload.guestId = profile.guestId;
      payload.nickname = nickToUse;
    }

    const headers = { 'Content-Type': 'application/json' };
    if (accountState.signedIn && accountState.token) {
      headers['Authorization'] = `Bearer ${accountState.token}`;
    }

    const res = await fetch('/api/gazyava/leaderboard', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    });
    if (seq !== runSessionSeq) return;

    const data = await res.json().catch(() => ({}));
    if (seq !== runSessionSeq) return;

    if (!res.ok) {
      if (dom.endLbStatus) {
        dom.endLbStatus.textContent = `⚠️ ${data.error || 'Не удалось отправить рекорд'}`;
      }
      return;
    }

    if (data.runId) {
      currentRunId = data.runId;
    }

    if (dom.endLbSubmitBox) dom.endLbSubmitBox.style.display = 'none';

    const modeLabel = result.mode === 'hardcore' ? 'Хардкор' : 'Классика';

    if (dom.endLbStatus) {
      dom.endLbStatus.innerHTML = '';
      const textSpan = document.createElement('span');
      if (data.improved) {
        textSpan.textContent = `🌍 НОВЫЙ РЕКОРД! Ты #${data.position} в мире (${modeLabel})!`;
      } else {
        const bestScore = data.entry ? Number(data.entry.score).toLocaleString('ru-RU') : result.score;
        textSpan.textContent = `🌍 Отправлено! Лучшее место: #${data.position} (${bestScore} оч.)`;
      }
      dom.endLbStatus.appendChild(textSpan);

      // If guest, show a tiny button to rename
      if (!accountState.signedIn) {
        const changeNickBtn = document.createElement('button');
        changeNickBtn.type = 'button';
        changeNickBtn.className = 'btn-lb-change-nick';
        changeNickBtn.textContent = '✏️ Сменить ник';
        changeNickBtn.addEventListener('click', () => {
          sound.unlock();
          sound.playClick();
          if (dom.endLbSubmitBox) {
            dom.endLbSubmitBox.style.display = 'flex';
            if (dom.guestNickInput) {
              dom.guestNickInput.value = getGuestProfile().nickname;
              dom.guestNickInput.focus();
            }
          }
        });
        dom.endLbStatus.appendChild(changeNickBtn);
      }
    }
  } catch (err) {
    if (seq !== runSessionSeq) return;
    if (dom.endLbStatus) {
      dom.endLbStatus.textContent = '⚠️ Ошибка связи с сервером топа.';
    }
  } finally {
    if (seq === runSessionSeq) {
      isSubmitting = false;
      if (dom.guestSubmitBtn) dom.guestSubmitBtn.disabled = false;
    }
  }
}

export function handleRunFinished(lastResult) {
  runSessionSeq++;
  lastRunResult = lastResult;
  currentRunId = null;
  pendingLogOnlyPromise = null;
  isSubmitting = false;
  if (!dom) return;
  if (dom.guestSubmitBtn) dom.guestSubmitBtn.disabled = false;

  if (dom.endLbSubmitBox) dom.endLbSubmitBox.style.display = 'none';

  // If tutorial or invalid:
  if (lastResult.mode === 'tutorial') {
    if (dom.endLbStatus) {
      dom.endLbStatus.textContent = '🎓 Обучение не идёт в глобальный топ.';
    }
    sendRunLogOnly(lastResult);
    return;
  } else if (lastResult.durationSec < 8 || lastResult.score < 1) {
    if (dom.endLbStatus) {
      dom.endLbStatus.textContent = '⏱️ Слишком короткий забег (нужно 8+ сек) для топа.';
    }
    sendRunLogOnly(lastResult);
    return;
  }

  const profile = getGuestProfile();

  if (accountState.signedIn || (profile.nickname && profile.nickname.length >= 2)) {
    // Auto-submit score to server
    submitScoreToServer(lastResult);
  } else {
    // Guest without nickname yet
    if (dom.endLbStatus) {
      dom.endLbStatus.textContent = '🏆 Введи ник для глобального топа:';
    }
    if (dom.endLbSubmitBox) {
      dom.endLbSubmitBox.style.display = 'flex';
      if (dom.guestNickInput) {
        dom.guestNickInput.value = '';
      }
    }
    sendRunLogOnly(lastResult);
  }
}

let profileLoadSeq = 0;

export async function openPlayerProfileModal(target = 'me') {
  if (!dom || !dom.playerProfileModal) return;
  sound.unlock();
  sound.playClick();

  const seq = ++profileLoadSeq;
  if (dom.profileBody) dom.profileBody.style.display = 'none';
  if (dom.profileStatusMsg) {
    dom.profileStatusMsg.textContent = '⏳ Загрузка профиля игрока...';
    dom.profileStatusMsg.style.display = 'block';
  }
  dom.playerProfileModal.classList.add('open');

  try {
    const guest = getGuestProfile();
    const headers = {};
    if (accountState.signedIn && accountState.token) {
      headers['Authorization'] = `Bearer ${accountState.token}`;
    }

    let url = '';
    if (target === 'me') {
      const nick = accountState.signedIn ? accountState.nickname : guest.nickname;
      url = `/api/gazyava/profile?me=1&guestId=${encodeURIComponent(guest.guestId)}${nick ? `&nickname=${encodeURIComponent(nick)}` : ''}`;
    } else {
      url = `/api/gazyava/profile?profileId=${encodeURIComponent(target)}`;
    }

    const res = await fetch(url, { headers, cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (seq !== profileLoadSeq) return;

    if (!res.ok || !data || !data.profile) {
      if (dom.profileStatusMsg) {
        dom.profileStatusMsg.textContent = `⚠️ ${(data && data.error) || 'Профиль не найден.'}`;
        dom.profileStatusMsg.style.display = 'block';
      }
      return;
    }

    const p = data.profile;
    if (dom.profileNick) dom.profileNick.textContent = p.nickname || 'Вась';
    if (dom.profileVerifiedBadge) {
      dom.profileVerifiedBadge.style.display = p.isVerifiedAccount ? 'inline' : 'none';
    }
    if (dom.profileLeagueLine) {
      const lg = p.league || { emoji: '🎯', title: 'Калибровка' };
      if ((p.placementsDone || 0) < 3) {
        dom.profileLeagueLine.textContent = `🎯 Калибровка ${p.placementsDone || 0}/3`;
      } else {
        dom.profileLeagueLine.textContent = `${lg.emoji} ${lg.title} • ${p.elo} ELO`;
      }
    }
    if (dom.profilePeakLine) {
      dom.profilePeakLine.textContent =
        (p.placementsDone || 0) < 3
          ? 'Сыграй 3 калибровочных боя для открытия лиги'
          : `Пик ELO: ${p.peakElo ?? p.elo}`;
    }

    if (dom.profileRankedMain) {
      dom.profileRankedMain.textContent = `${p.rankedWins || 0}W / ${p.rankedLosses || 0}L`;
    }
    if (dom.profileRankedSub) {
      dom.profileRankedSub.textContent = `Винрейт: ${p.rankedWinrate || 0}%`;
    }
    if (dom.profileUnrankedMain) {
      dom.profileUnrankedMain.textContent = `${p.unrankedWins || 0}W / ${p.unrankedLosses || 0}L`;
    }
    if (dom.profileUnrankedSub) {
      dom.profileUnrankedSub.textContent = `Винрейт: ${p.unrankedWinrate || 0}%`;
    }

    if (dom.profileClassicMain) {
      dom.profileClassicMain.textContent = p.classicBest
        ? Number(p.classicBest.score).toLocaleString('ru-RU')
        : '—';
    }
    if (dom.profileClassicSub) {
      dom.profileClassicSub.textContent = p.classicBest
        ? `Ранг: ${p.classicBest.rank}`
        : 'Нет рекорда';
    }
    if (dom.profileHardcoreMain) {
      dom.profileHardcoreMain.textContent = p.hardcoreBest
        ? Number(p.hardcoreBest.score).toLocaleString('ru-RU')
        : '—';
    }
    if (dom.profileHardcoreSub) {
      dom.profileHardcoreSub.textContent = p.hardcoreBest
        ? `Ранг: ${p.hardcoreBest.rank}`
        : 'Нет рекорда';
    }

    if (dom.profileHistoryList) {
      dom.profileHistoryList.innerHTML = '';
      const matches = Array.isArray(p.recentMatches) ? p.recentMatches : [];
      if (matches.length === 0) {
        const emptyEl = document.createElement('div');
        emptyEl.className = 'profile-hist-empty';
        emptyEl.textContent = 'Пока нет завершённых дуэлей';
        dom.profileHistoryList.appendChild(emptyEl);
      } else {
        matches.forEach((m) => {
          const row = document.createElement('div');
          row.className = 'profile-hist-row';

          const resCode = m.result === 'W' || m.result === 'L' || m.result === 'D' || m.result === 'V' ? m.result : 'D';
          const resPill = document.createElement('span');
          resPill.className = `profile-hist-res res-${resCode.toLowerCase()}`;
          resPill.textContent = resCode;

          const info = document.createElement('div');
          info.className = 'profile-hist-info';

          const topLine = document.createElement('div');
          topLine.className = 'profile-hist-top';

          const modeEl = document.createElement('span');
          modeEl.className = 'profile-hist-mode';
          const diffIcon = m.difficulty === 'hardcore' ? '🔥' : '🌙';
          modeEl.textContent = m.isRanked ? `🏆 ELO ${diffIcon}` : `🎮 Обычн. ${diffIcon}`;

          const vsEl = document.createElement('span');
          vsEl.className = 'profile-hist-vs';
          vsEl.textContent = ' vs ';

          topLine.appendChild(modeEl);
          topLine.appendChild(vsEl);

          if (m.oppProfileId) {
            const oppBtn = document.createElement('button');
            oppBtn.type = 'button';
            oppBtn.className = 'profile-hist-opp';
            oppBtn.textContent = m.oppNick || 'Соперник';
            oppBtn.title = 'Открыть профиль соперника';
            oppBtn.addEventListener('click', () => {
              openPlayerProfileModal(m.oppProfileId);
            });
            topLine.appendChild(oppBtn);
          } else {
            const oppSpan = document.createElement('span');
            oppSpan.className = 'profile-hist-opp-text';
            oppSpan.textContent = m.oppNick || 'Соперник';
            topLine.appendChild(oppSpan);
          }

          const scoreLine = document.createElement('div');
          scoreLine.className = 'profile-hist-score';
          scoreLine.textContent = `${Number(m.myScore || 0).toLocaleString('ru-RU')} — ${Number(m.oppScore || 0).toLocaleString('ru-RU')}`;

          info.appendChild(topLine);
          info.appendChild(scoreLine);

          const rightBadge = document.createElement('span');
          if (m.isRanked) {
            const d = Number(m.eloDelta) || 0;
            rightBadge.className = 'profile-hist-elo ' + (d > 0 ? 'pos' : (d < 0 ? 'neg' : 'zero'));
            rightBadge.textContent = (d > 0 ? `+${d}` : String(d)) + ' ELO';
          } else {
            rightBadge.className = 'profile-hist-elo unranked';
            rightBadge.textContent = m.variant === 'clean' ? '🧊 Чист.' : '⚔️ Грязь';
          }

          row.appendChild(resPill);
          row.appendChild(info);
          row.appendChild(rightBadge);
          dom.profileHistoryList.appendChild(row);
        });
      }
    }

    if (dom.profileStatusMsg) dom.profileStatusMsg.style.display = 'none';
    if (dom.profileBody) dom.profileBody.style.display = 'flex';
  } catch (err) {
    if (seq !== profileLoadSeq) return;
    if (dom.profileStatusMsg) {
      dom.profileStatusMsg.textContent = '⚠️ Ошибка загрузки профиля.';
      dom.profileStatusMsg.style.display = 'block';
    }
  }
}

export function closePlayerProfileModal() {
  if (dom && dom.playerProfileModal) {
    dom.playerProfileModal.classList.remove('open');
  }
}

export async function fetchAndRenderLeaderboard(mode = 'classic') {
  currentModalMode = mode;
  if (!dom || !dom.lbList) return;

  // Update tabs (3 tabs: classic | hardcore | ranked)
  if (dom.lbTabClassic) dom.lbTabClassic.classList.toggle('active', mode === 'classic');
  if (dom.lbTabHardcore) dom.lbTabHardcore.classList.toggle('active', mode === 'hardcore');
  if (dom.lbTabRanked) dom.lbTabRanked.classList.toggle('active', mode === 'ranked');

  // Clear list and show loader
  dom.lbList.innerHTML = '';
  const loaderEl = document.createElement('div');
  loaderEl.className = 'lb-loading-state';
  loaderEl.textContent =
    mode === 'ranked' ? '⏳ Загрузка рейтинга ELO...' : '⏳ Загрузка топа лучших Васей...';
  dom.lbList.appendChild(loaderEl);

  if (dom.lbMyRankBar) {
    dom.lbMyRankBar.textContent = 'Загрузка твоего места...';
  }

  try {
    const profile = getGuestProfile();
    const guestParam = profile.guestId ? `&guestId=${encodeURIComponent(profile.guestId)}` : '';
    const headers = {};
    if (accountState.signedIn && accountState.token) {
      headers['Authorization'] = `Bearer ${accountState.token}`;
    }

    const endpoint =
      mode === 'ranked'
        ? `/api/gazyava/pvp/leaderboard?limit=50${guestParam}`
        : `/api/gazyava/leaderboard?mode=${mode}&limit=50${guestParam}`;

    const res = await fetch(endpoint, { headers, cache: 'no-store' });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      dom.lbList.innerHTML = '';
      const errEl = document.createElement('div');
      errEl.className = 'lb-empty-state';
      errEl.textContent = `⚠️ ${data.error || 'Не удалось загрузить таблицу топа.'}`;
      dom.lbList.appendChild(errEl);
      if (dom.lbMyRankBar) dom.lbMyRankBar.textContent = '';
      return;
    }

    dom.lbList.innerHTML = '';

    const entries = Array.isArray(data.entries) ? data.entries : [];
    if (entries.length === 0) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'lb-empty-state';
      emptyEl.textContent =
        mode === 'ranked'
          ? 'Пока нет откалиброванных игроков — сыграй 3 ранговые дуэли!'
          : 'Пока пусто — стань первым Васем в топе!';
      dom.lbList.appendChild(emptyEl);
    } else {
      entries.forEach((item) => {
        const row = document.createElement('div');
        row.className = 'lb-row';
        if (item.position === 1) row.classList.add('top-1');
        else if (item.position === 2) row.classList.add('top-2');
        else if (item.position === 3) row.classList.add('top-3');

        if (
          data.myEntry &&
          ((item.id && data.myEntry.id === item.id) ||
            (item.profileId && data.myEntry.profileId === item.profileId))
        ) {
          row.classList.add('is-me');
        }

        if (item.profileId) {
          row.title = 'Нажми, чтобы открыть профиль игрока';
          row.addEventListener('click', () => {
            openPlayerProfileModal(item.profileId);
          });
        }

        // Rank / Pos
        const posEl = document.createElement('div');
        posEl.className = 'lb-pos';
        if (item.position === 1) posEl.textContent = '🥇 1';
        else if (item.position === 2) posEl.textContent = '🥈 2';
        else if (item.position === 3) posEl.textContent = '🥉 3';
        else posEl.textContent = `#${item.position}`;

        // Player Info
        const infoEl = document.createElement('div');
        infoEl.className = 'lb-player-col';

        const nickWrap = document.createElement('div');
        nickWrap.className = 'lb-nick-wrap';

        const nickEl = document.createElement('span');
        nickEl.className = 'lb-nick';
        nickEl.textContent = item.nickname || 'Вась';
        nickWrap.appendChild(nickEl);

        if (item.isVerifiedAccount) {
          const badge = document.createElement('span');
          badge.className = 'lb-verified-badge';
          badge.textContent = ' ✓';
          badge.title = 'Верифицированный аккаунт Kaplao';
          nickWrap.appendChild(badge);
        }
        infoEl.appendChild(nickWrap);

        const subEl = document.createElement('div');
        subEl.className = 'lb-ending-title';
        if (mode === 'ranked') {
          const lg = item.league || { emoji: '⚔️', title: 'Игрок' };
          subEl.textContent = `${lg.emoji} ${lg.title} • ${item.rankedWins || 0}W/${item.rankedLosses || 0}L (${item.rankedWinrate || 0}%)`;
        } else {
          subEl.textContent = item.endingTitle || 'Концовка';
        }
        infoEl.appendChild(subEl);

        // Score / ELO column
        const scoreCol = document.createElement('div');
        scoreCol.className = 'lb-score-col';

        if (mode === 'ranked') {
          const eloEl = document.createElement('span');
          eloEl.className = 'lb-score-val';
          eloEl.textContent = `${Number(item.elo || 1200)} ELO`;
          scoreCol.appendChild(eloEl);

          const peakBadge = document.createElement('span');
          peakBadge.className = 'lb-rank-badge rank-a';
          peakBadge.textContent = `Пик ${item.peakElo ?? item.elo}`;
          scoreCol.appendChild(peakBadge);
        } else {
          const scoreEl = document.createElement('span');
          scoreEl.className = 'lb-score-val';
          scoreEl.textContent = Number(item.score).toLocaleString('ru-RU');
          scoreCol.appendChild(scoreEl);

          const rankBadge = document.createElement('span');
          const rankCls = `rank-${String(item.rank).toLowerCase().replace('+', '-plus')}`;
          rankBadge.className = `lb-rank-badge ${rankCls}`;
          rankBadge.textContent = item.rank || 'C';
          scoreCol.appendChild(rankBadge);
        }

        row.appendChild(posEl);
        row.appendChild(infoEl);
        row.appendChild(scoreCol);

        dom.lbList.appendChild(row);
      });
    }

    // Rank bar
    if (dom.lbMyRankBar) {
      if (mode === 'ranked') {
        if (data.myEntry && data.myEntry.position != null) {
          const lg = data.myEntry.league || { emoji: '⚔️', title: '' };
          dom.lbMyRankBar.textContent = `Твоё место: #${data.myEntry.position} • ${data.myEntry.elo} ELO (${lg.emoji} ${lg.title})`;
        } else if (data.myEntry) {
          dom.lbMyRankBar.textContent = `🎯 Калибровка: ${data.myEntry.placementsDone || 0}/3 боёв до открытия ELO`;
        } else {
          dom.lbMyRankBar.textContent = 'Сыграй 3 калибровочных боя в ⚔️ Ранговой дуэли!';
        }
      } else {
        if (data.myEntry) {
          dom.lbMyRankBar.textContent = `Твоё место: #${data.myEntry.position} • ${Number(data.myEntry.score).toLocaleString('ru-RU')} очков (${data.myEntry.rank})`;
        } else {
          dom.lbMyRankBar.textContent = 'Твоего рекорда пока нет в этом режиме. Сыграй ночь, Вась!';
        }
      }
    }
  } catch (err) {
    dom.lbList.innerHTML = '';
    const errEl = document.createElement('div');
    errEl.className = 'lb-empty-state';
    errEl.textContent = '⚠️ Ошибка при подключении к серверу топа.';
    dom.lbList.appendChild(errEl);
    if (dom.lbMyRankBar) dom.lbMyRankBar.textContent = '';
  }
}

export function openLeaderboardModal(initialMode = 'classic') {
  sound.unlock();
  sound.playClick();
  if (dom.leaderboardModal) {
    dom.leaderboardModal.classList.add('open');
  }
  fetchAndRenderLeaderboard(initialMode);
}

export function closeLeaderboardModal() {
  if (dom.leaderboardModal) {
    dom.leaderboardModal.classList.remove('open');
  }
}

export function initLeaderboard(deps) {
  dom = deps.dom;
  showToast = deps.showToast;

  // Bind tab clicks
  if (dom.lbTabClassic) {
    dom.lbTabClassic.addEventListener('click', () => {
      sound.unlock();
      sound.playClick();
      fetchAndRenderLeaderboard('classic');
    });
  }
  if (dom.lbTabHardcore) {
    dom.lbTabHardcore.addEventListener('click', () => {
      sound.unlock();
      sound.playClick();
      fetchAndRenderLeaderboard('hardcore');
    });
  }
  if (dom.lbTabRanked) {
    dom.lbTabRanked.addEventListener('click', () => {
      sound.unlock();
      sound.playClick();
      fetchAndRenderLeaderboard('ranked');
    });
  }

  if (dom.lbMyStatsBtn) {
    dom.lbMyStatsBtn.addEventListener('click', () => {
      openPlayerProfileModal('me');
    });
  }

  if (dom.accountBar) {
    dom.accountBar.addEventListener('click', (e) => {
      if (e.target && e.target.closest('a')) return;
      openPlayerProfileModal('me');
    });
  }

  if (dom.closeProfileBtn) {
    dom.closeProfileBtn.addEventListener('click', () => {
      sound.unlock();
      sound.playClick();
      closePlayerProfileModal();
    });
  }
  if (dom.profileOkBtn) {
    dom.profileOkBtn.addEventListener('click', () => {
      sound.unlock();
      sound.playClick();
      closePlayerProfileModal();
    });
  }

  // Bind close buttons
  if (dom.closeLbBtn) {
    dom.closeLbBtn.addEventListener('click', () => {
      sound.unlock();
      sound.playClick();
      closeLeaderboardModal();
    });
  }
  if (dom.lbOkBtn) {
    dom.lbOkBtn.addEventListener('click', () => {
      sound.unlock();
      sound.playClick();
      closeLeaderboardModal();
    });
  }

  // Bind guest submit button on end screen
  if (dom.guestSubmitBtn) {
    dom.guestSubmitBtn.addEventListener('click', () => {
      sound.unlock();
      sound.playClick();
      const val = dom.guestNickInput ? dom.guestNickInput.value.trim() : '';
      if (val.length < 2 || val.length > 20) {
        if (dom.endLbStatus) {
          dom.endLbStatus.textContent = '⚠️ Ник должен быть от 2 до 20 символов!';
        }
        if (dom.guestNickInput) {
          dom.guestNickInput.focus();
        }
        return;
      }
      const saved = saveGuestNickname(val);
      if (lastRunResult) {
        submitScoreToServer(lastRunResult, saved);
      }
    });
  }

  if (dom.guestNickInput) {
    dom.guestNickInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (dom.guestSubmitBtn) dom.guestSubmitBtn.click();
      }
    });
  }

  // Ensure guest ID exists
  getGuestProfile();
}

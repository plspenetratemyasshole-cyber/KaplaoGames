/* ==========================================================================
   ХРАНИЛИЩЕ РЕКОРДОВ И КОНЦОВОК (100% ЗАЩИЩЕННЫЙ TRY/CATCH ДЛЯ SANDBOX)
   ========================================================================== */
import { STORAGE_KEY } from './config.js';

const SOUND_STORAGE_KEY = 'gazyava_v2_sound_muted';
const SEEN_VERSION_KEY = 'gazyava_v2_seen_version';

export function getDefaultRecords() {
  return {
    scoreSchemaVersion: 4,
    bestScore: 0,
    bestTimeSec: 0,
    totalGoldenSips: 0,
    totalHrumkas: 0,
    totalCaps: 0,
    hardcoreCleared: false,
    tutorialCleared: false,
    pvpWins: 0,
    pvpLosses: 0,
    endings: []
  };
}

export function loadRecords() {
  try {
    const raw = typeof window !== 'undefined' && window.localStorage ? window.localStorage.getItem(STORAGE_KEY) : null;
    if (!raw) return getDefaultRecords();
    const parsed = JSON.parse(raw);

    const endings = Array.isArray(parsed.endings) ? parsed.endings : [];
    const hardcoreCleared = Boolean(parsed.hardcoreCleared);
    const tutorialCleared = Boolean(parsed.tutorialCleared);
    const pvpWins = Number(parsed.pvpWins) || 0;
    const pvpLosses = Number(parsed.pvpLosses) || 0;
    const totalGoldenSips = Number(parsed.totalGoldenSips) || 0;
    const totalHrumkas = Number(parsed.totalHrumkas) || 0;
    const totalCaps = Number(parsed.totalCaps) || 0;
    const bestTimeSec = Number(parsed.bestTimeSec) || 0;

    // Мягкая миграция очков под Патч 4.0
    if (Number(parsed.scoreSchemaVersion) !== 4) {
      const migrated = {
        scoreSchemaVersion: 4,
        bestScore: 0,
        bestTimeSec,
        totalGoldenSips,
        totalHrumkas,
        totalCaps,
        hardcoreCleared,
        tutorialCleared,
        pvpWins,
        pvpLosses,
        endings
      };
      saveRecords(migrated);
      return migrated;
    }

    return {
      scoreSchemaVersion: 4,
      bestScore: Number(parsed.bestScore) || 0,
      bestTimeSec,
      totalGoldenSips,
      totalHrumkas,
      totalCaps,
      hardcoreCleared,
      tutorialCleared,
      pvpWins,
      pvpLosses,
      endings
    };
  } catch (err) {
    return getDefaultRecords();
  }
}

export const records = loadRecords();

export function saveRecords(rec = records) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(rec));
    }
  } catch (err) {
    // В изолированной песочнице храним в памяти текущей сессии
  }
}

export function loadMuteSetting() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const val = window.localStorage.getItem(SOUND_STORAGE_KEY);
      return val === 'true';
    }
  } catch (err) {}
  return false;
}

export function saveMuteSetting(muted) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SOUND_STORAGE_KEY, String(Boolean(muted)));
    }
  } catch (err) {}
}

export function loadLastSeenVersion() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(SEEN_VERSION_KEY) || '';
    }
  } catch (err) {}
  return '';
}

export function saveLastSeenVersion(ver) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SEEN_VERSION_KEY, String(ver || ''));
    }
  } catch (err) {}
}

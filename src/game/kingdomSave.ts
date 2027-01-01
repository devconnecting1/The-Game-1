import {
  applyOfflineAfkProgress,
  deserializeKingdomSave,
  serializeKingdomSave,
  type AfkProgressReport,
  type KingdomState,
} from './kingdomState';

export const KINGDOM_SAVE_KEY = 'kingshot_kingdom_save_v1';

export interface LoadedKingdomResult {
  state: KingdomState;
  afkReport: AfkProgressReport | null;
  loadedFromSave: boolean;
}

/** Saves the player's kingdom state + timestamp to localStorage safely. */
export function saveKingdomToStorage(state: KingdomState, savedAt = Date.now()): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const payload = serializeKingdomSave(state, savedAt);
    window.localStorage.setItem(KINGDOM_SAVE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota / privacy mode errors gracefully
  }
}

/** Loads saved kingdom state and applies up to 12 hours of AFK progress. */
export function loadKingdomFromStorage(
  fallback: KingdomState,
  nowMs = Date.now()
): LoadedKingdomResult {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { state: fallback, afkReport: null, loadedFromSave: false };
    }
    const rawStr = window.localStorage.getItem(KINGDOM_SAVE_KEY);
    if (!rawStr) {
      return { state: fallback, afkReport: null, loadedFromSave: false };
    }
    const parsed = deserializeKingdomSave(JSON.parse(rawStr));
    if (!parsed) {
      return { state: fallback, afkReport: null, loadedFromSave: false };
    }
    const afkReport = applyOfflineAfkProgress(parsed.state, parsed.savedAt, nowMs);
    return {
      state: afkReport.state,
      afkReport:
        afkReport.elapsedSeconds >= 15 || afkReport.completedPlots.length > 0 ? afkReport : null,
      loadedFromSave: true,
    };
  } catch {
    return { state: fallback, afkReport: null, loadedFromSave: false };
  }
}

/** Clears the localStorage kingdom save (used on explicit reset). */
export function clearKingdomStorage(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(KINGDOM_SAVE_KEY);
  } catch {
    // Ignore storage access errors
  }
}

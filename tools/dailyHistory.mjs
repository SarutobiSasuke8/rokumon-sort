/* Daily Rack multi-day history. Local results only; no board or solution data. */
export const DAILY_HISTORY_KEY = 'rokumon-sort:daily-history:v1';
export const DAILY_HISTORY_LIMIT = 400;

export function createDailyHistory(getStorage, getNow, enabled) {
  function today() {
    return new Date(getNow()).toISOString().slice(0, 10);
  }
  function validDay(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const stamp = Date.parse(value + 'T00:00:00Z');
    return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === value;
  }
  function clean(entry, current) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
    if (!validDay(entry.dayId) || entry.dayId > current) return null;
    if (typeof entry.cleared !== 'boolean') return null;
    if (!Number.isInteger(entry.moves) || entry.moves < 0) return null;
    if (entry.par !== null && (!Number.isInteger(entry.par) || entry.par < 1)) return null;
    return { dayId: entry.dayId, cleared: entry.cleared, moves: entry.moves, par: entry.par };
  }
  function better(a, b) {
    if (!a) return b;
    if (a.cleared !== b.cleared) {
      const chosen = b.cleared ? b : a;
      const other = b.cleared ? a : b;
      return { ...chosen, par: chosen.par === null ? other.par : chosen.par };
    }
    const chosen = b.moves < a.moves ? b : a;
    const other = chosen === a ? b : a;
    return { ...chosen, par: chosen.par === null ? other.par : chosen.par };
  }
  function normalise(entries, current) {
    const days = new Map();
    for (const raw of entries) {
      const entry = clean(raw, current);
      if (entry) days.set(entry.dayId, better(days.get(entry.dayId), entry));
    }
    return Array.from(days.values())
      .sort((a, b) => a.dayId < b.dayId ? -1 : a.dayId > b.dayId ? 1 : 0)
      .slice(-DAILY_HISTORY_LIMIT);
  }
  function load() {
    const storage = getStorage();
    const raw = storage.getItem(DAILY_HISTORY_KEY);
    let entries = [];
    try {
      const data = JSON.parse(raw);
      if (data && typeof data === 'object' && !Array.isArray(data) && data.v === 1 && Array.isArray(data.days)) {
        entries = data.days;
      }
    } catch (e) { /* corrupt JSON: start fresh */ }
    return { storage, raw, days: normalise(entries, today()) };
  }
  function read() {
    if (!enabled) return [];
    try { return load().days; } catch (e) { return []; }
  }
  function include(entries, entry) {
    try { return normalise(entries.concat([entry]), today()); } catch (e) { return []; }
  }
  function record(entry) {
    if (!enabled) return false;
    try {
      const current = today();
      const next = clean(entry, current);
      if (!next) return false;
      // If storage cannot be read, leave it alone rather than overwriting it.
      const loaded = load();
      const serialised = JSON.stringify({ v: 1, days: normalise(loaded.days.concat([next]), current) });
      if (serialised !== loaded.raw) loaded.storage.setItem(DAILY_HISTORY_KEY, serialised);
      return true;
    } catch (e) { return false; }
  }
  return { read, record, include };
}

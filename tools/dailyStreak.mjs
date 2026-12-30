const DAY_MS = 86_400_000;
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseDayId(value) {
  if (typeof value !== 'string') return null;
  const m = DAY_RE.exec(value);
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) {
    return null;
  }
  return { id: value, ms: date.getTime() };
}

function prevDayId(dayId) {
  const date = new Date(parseDayId(dayId).ms - DAY_MS);
  const y = String(date.getUTCFullYear()).padStart(4, '0');
  const mo = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${d}`;
}

function invalid(message) {
  throw new TypeError(message);
}

function validateEntry(entry) {
  if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
    invalid('history entry must be an object');
  }
  const parsed = parseDayId(entry.dayId);
  if (!parsed) invalid(`invalid dayId: ${entry.dayId}`);
  if (typeof entry.cleared !== 'boolean') invalid('cleared must be a boolean');
  if (!Number.isInteger(entry.moves) || entry.moves < 0) invalid('moves must be an integer >= 0');
  if (entry.par !== null && (!Number.isInteger(entry.par) || entry.par < 1)) {
    invalid('par must be an integer >= 1 or null');
  }
  return parsed;
}

function streakEndingOn(clearedSet, endId) {
  let count = 0;
  for (let cursor = endId; clearedSet.has(cursor); cursor = prevDayId(cursor)) count += 1;
  return count;
}

export function summariseStreak(history, todayId) {
  const today = parseDayId(todayId);
  if (!today) invalid(`invalid todayId: ${todayId}`);
  if (!Array.isArray(history)) invalid('history must be an array');

  const days = new Map();
  for (const entry of history) {
    const parsed = validateEntry(entry);
    if (parsed.ms > today.ms) {
      throw new RangeError(`history entry ${parsed.id} is after todayId ${today.id}`);
    }
    let rec = days.get(parsed.id);
    if (!rec) {
      rec = { cleared: false, bestMoves: null, bestPar: null };
      days.set(parsed.id, rec);
    }
    if (entry.cleared && (!rec.cleared || entry.moves < rec.bestMoves)) {
      rec.cleared = true;
      rec.bestMoves = entry.moves;
      rec.bestPar = entry.par;
    }
  }

  const clearedIds = [];
  let parDays = 0;
  for (const [id, rec] of days) {
    if (!rec.cleared) continue;
    clearedIds.push(id);
    if (rec.bestPar !== null && rec.bestMoves <= rec.bestPar) parDays += 1;
  }
  clearedIds.sort();

  const clearedSet = new Set(clearedIds);
  let bestStreak = 0, run = 0, prevMs = null;
  for (const id of clearedIds) {
    const ms = parseDayId(id).ms;
    run = prevMs !== null && ms === prevMs + DAY_MS ? run + 1 : 1;
    if (run > bestStreak) bestStreak = run;
    prevMs = ms;
  }

  return Object.freeze({
    currentStreak: clearedSet.has(today.id)
      ? streakEndingOn(clearedSet, today.id)
      : streakEndingOn(clearedSet, prevDayId(today.id)),
    bestStreak,
    clearedDays: clearedIds.length,
    playedDays: days.size,
    parDays,
    lastClearedId: clearedIds.length === 0 ? null : clearedIds[clearedIds.length - 1],
  });
}

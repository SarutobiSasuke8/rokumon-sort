// Ported from Grok Build VPS result lingxi-gbv-20261231-01.
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseDateId(id) {
  if (typeof id !== 'string') return null;
  const m = DATE_RE.exec(id);
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt;
}

function ymd(dt) {
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function requireDateId(id) {
  const dt = parseDateId(id);
  if (!dt) throw new TypeError('invalid date');
  return dt;
}

function requireInt(value, min, max) {
  if (!Number.isInteger(value) || value < min || (max !== undefined && value > max)) throw new TypeError('invalid integer');
}

function requirePar(par) {
  if (par !== null) requireInt(par, 1);
}

function requireEntry(entry, todayId, minMoves, allowToday, needCleared) {
  if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) throw new TypeError('invalid entry');
  requireDateId(entry.dayId);
  requireInt(entry.moves, minMoves);
  requirePar(entry.par);
  if (needCleared && typeof entry.cleared !== 'boolean') throw new TypeError('invalid cleared');
  if (entry.dayId > todayId || (!allowToday && entry.dayId === todayId)) throw new RangeError('entry date out of range');
}

function requireCommon(todayId, days, practice) {
  requireDateId(todayId);
  requireInt(days, 1, 30);
  if (!Array.isArray(practice)) throw new TypeError('invalid practice');
  for (const entry of practice) requireEntry(entry, todayId, 1, false, false);
}

function windowIds(todayId, days) {
  const start = requireDateId(todayId);
  const ids = [];
  for (let offset = 1; offset <= days; offset += 1) {
    const dt = new Date(start.getTime());
    dt.setUTCDate(dt.getUTCDate() - offset);
    ids.push(ymd(dt));
  }
  return ids;
}

function clip(entry) {
  return { dayId: entry.dayId, moves: entry.moves, par: entry.par };
}

function groupByDay(entries, allowed) {
  const grouped = new Map();
  for (const entry of entries) {
    if (!allowed.has(entry.dayId)) continue;
    const list = grouped.get(entry.dayId);
    if (list) list.push(entry);
    else grouped.set(entry.dayId, [entry]);
  }
  return grouped;
}

function onPar(entries) {
  return entries.some((e) => e.par !== null && e.moves <= e.par);
}

export function buildDailyArchive({ todayId, days, history, practice }) {
  requireCommon(todayId, days, practice);
  if (!Array.isArray(history)) throw new TypeError('invalid history');
  for (const entry of history) requireEntry(entry, todayId, 0, true, true);
  const ids = windowIds(todayId, days);
  const allowed = new Set(ids);
  const hist = groupByDay(history, allowed);
  const prac = groupByDay(practice, allowed);
  return ids.map((dayId) => {
    const dayHist = hist.get(dayId) || [];
    const dayPrac = prac.get(dayId) || [];
    const cleared = dayHist.filter((e) => e.cleared === true);
    const status = cleared.length ? 'cleared' : dayHist.length ? 'attempted' : 'missed';
    return {
      dayId,
      status,
      bestOfficialMoves: cleared.length ? Math.min(...cleared.map((e) => e.moves)) : null,
      bestPracticeMoves: dayPrac.length ? Math.min(...dayPrac.map((e) => e.moves)) : null,
      practiceOnly: status !== 'cleared' && dayPrac.length > 0,
      onPar: onPar(cleared) || onPar(dayPrac),
    };
  });
}

export function recordDailyPractice({ todayId, days, practice, result }) {
  requireCommon(todayId, days, practice);
  requireEntry(result, todayId, 1, false, false);
  const ids = windowIds(todayId, days);
  const allowed = new Set(ids);
  if (!allowed.has(result.dayId)) throw new RangeError('result outside window');
  const best = new Map();
  for (const entry of practice) {
    if (!allowed.has(entry.dayId)) continue;
    const current = best.get(entry.dayId);
    if (!current || entry.moves < current.moves) best.set(entry.dayId, clip(entry));
  }
  const existing = best.get(result.dayId);
  if (!existing || result.moves < existing.moves) best.set(result.dayId, clip(result));
  return [...ids].reverse().filter((id) => best.has(id)).map((id) => best.get(id));
}

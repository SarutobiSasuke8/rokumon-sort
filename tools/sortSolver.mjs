/** Pure colour-sort solver. Operates only on function arguments. */

export function validateLevel(level) {
  const errors = [];
  if (level === null || typeof level !== 'object' || Array.isArray(level))
    return { ok: false, errors: [{ type: 'not-object' }] };
  const { capacity, tubes } = level;
  if (!Number.isInteger(capacity) || capacity < 1) errors.push({ type: 'capacity' });
  if (!Array.isArray(tubes)) return { ok: false, errors: [...errors, { type: 'tubes' }] };
  const counts = Object.create(null);
  tubes.forEach((t, i) => {
    if (!Array.isArray(t)) { errors.push({ type: 'overfull', tube: i }); return; }
    if (Number.isInteger(capacity) && t.length > capacity)
      errors.push({ type: 'overfull', tube: i });
    for (const c of t) counts[c] = (counts[c] || 0) + 1;
  });
  if (Number.isInteger(capacity) && capacity > 0)
    for (const colour of Object.keys(counts))
      if (counts[colour] % capacity)
        errors.push({ type: 'colour-count', colour });
  return { ok: errors.length === 0, errors };
}

function topRun(tube) {
  const n = tube.length;
  if (!n) return { colour: null, count: 0 };
  const colour = tube[n - 1];
  let count = 1;
  while (count < n && tube[n - 1 - count] === colour) count++;
  return { colour, count };
}

const uniform = (t) => t.length > 0 && t.every((c) => c === t[0]);
const complete = (t, cap) => t.length === cap && uniform(t);
const solved = (state, cap) => state.every((t) => !t.length || complete(t, cap));
const canon = (state) => state.map((t) => t.join(',')).sort().join(';');

export function legalMoves(state, capacity) {
  const moves = [];
  const n = state.length;
  for (let from = 0; from < n; from++) {
    const src = state[from];
    if (!src.length || complete(src, capacity)) continue;
    const { colour, count } = topRun(src);
    const whole = count === src.length;
    for (let to = 0; to < n; to++) {
      if (from === to) continue;
      const dst = state[to];
      const room = capacity - dst.length;
      if (room < 1) continue;
      if (dst.length && dst[dst.length - 1] !== colour) continue;
      if (whole && dst.length === 0) continue;
      moves.push({ from, to, amount: Math.min(count, room) });
    }
  }
  return moves;
}

function pour(state, { from, to, amount }) {
  const next = state.map((t) => t.slice());
  next[to].push(...next[from].splice(next[from].length - amount, amount));
  return next;
}

export function solve(level, { maxStates = 200000 } = {}) {
  const v = validateLevel(level);
  if (!v.ok) return { solvable: false, reason: 'invalid', explored: 0 };
  const { capacity, tubes } = level;
  const start = tubes.map((t) => t.slice());
  if (solved(start, capacity))
    return { solvable: true, minMoves: 0, moves: [], explored: 1 };
  const seen = new Set([canon(start)]);
  const q = [{ state: start, moves: [] }];
  let explored = 1;
  for (let i = 0; i < q.length; i++) {
    const { state, moves } = q[i];
    for (const m of legalMoves(state, capacity)) {
      const next = pour(state, m);
      const k = canon(next);
      if (seen.has(k)) continue;
      seen.add(k);
      explored++;
      const path = [...moves, m];
      if (solved(next, capacity))
        return { solvable: true, minMoves: path.length, moves: path, explored };
      if (explored >= maxStates) return { solvable: false, reason: 'state-cap', explored };
      q.push({ state: next, moves: path });
    }
  }
  return { solvable: false, reason: 'exhausted', explored };
}

export function rampReport(levels) {
  const rows = levels.map((level, index) => {
    const r = solve(level);
    return {
      index,
      solvable: r.solvable,
      minMoves: r.minMoves ?? null,
      explored: r.explored,
      reason: r.solvable ? 'ok' : r.reason,
    };
  });
  const nonMonotonic = [];
  let prev = null;
  for (const row of rows) {
    if (!row.solvable) continue;
    if (prev !== null && prev.minMoves - row.minMoves > 2) nonMonotonic.push(row.index);
    prev = row;
  }
  return { rows, nonMonotonic };
}

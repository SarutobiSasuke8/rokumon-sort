export function mulberry32(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function canonicalKey(tubes) {
  return tubes.map((t) => t.join(',')).sort().join('|');
}

function clone(tubes) {
  return tubes.map((t) => t.slice());
}

function solved(tubes, cap) {
  return tubes.every((t) => !t.length || (t.length === cap && t.every((c) => c === t[0])));
}

function reverseMoves(tubes, cap, last) {
  const moves = [];
  for (let i = 0; i < tubes.length; i++) {
    if (tubes[i].length < 2) continue;
    for (let j = 0; j < tubes.length; j++) {
      if (i === j || tubes[j].length >= cap) continue;
      if (last && last[0] === j && last[1] === i) continue;
      moves.push([i, j]);
    }
  }
  return moves;
}

export function generateLevel({ seed, colors = 4, capacity = 4, emptyTubes = 2, scrambleSteps = 12 }) {
  const rng = mulberry32(seed);
  const tubes = [];
  for (let i = 0; i < colors; i++) tubes.push(Array(capacity).fill(i));
  for (let i = 0; i < emptyTubes; i++) tubes.push([]);
  let last = null;
  let stepsApplied = 0;
  while (stepsApplied < scrambleSteps || solved(tubes, capacity)) {
    let moves = reverseMoves(tubes, capacity, last);
    if (!moves.length) {
      last = null;
      moves = reverseMoves(tubes, capacity, last);
    }
    if (!moves.length || stepsApplied > scrambleSteps + 32) break;
    const [from, to] = moves[(rng() * moves.length) | 0];
    tubes[to].push(tubes[from].pop());
    last = [from, to];
    stepsApplied++;
  }
  return { seed, schemaVersion: 1, capacity, tubes: clone(tubes), stepsApplied };
}

function topRun(tube) {
  if (!tube.length) return [null, 0];
  const color = tube[tube.length - 1];
  let n = 1;
  for (let i = tube.length - 2; i >= 0 && tube[i] === color; i--) n++;
  return [color, n];
}

function pour(tubes, from, to, cap) {
  const src = tubes[from];
  const dst = tubes[to];
  const [color, size] = topRun(src);
  if (color === null || (src.length === cap && size === cap)) return null;
  const space = cap - dst.length;
  if (space <= 0) return null;
  if (dst.length && dst[dst.length - 1] !== color) return null;
  if (!dst.length && src.every((c) => c === src[0])) return null;
  const next = clone(tubes);
  const n = Math.min(size, space);
  for (let k = 0; k < n; k++) next[to].push(next[from].pop());
  return next;
}

export function verifySolvable(tubes, { capacity = 4, maxNodes = 20000 } = {}) {
  const start = clone(tubes);
  if (solved(start, capacity)) {
    return { solvable: true, minMoves: 0, nodesVisited: 1, exhaustedBudget: false };
  }
  const seen = new Set([canonicalKey(start)]);
  const q = [start];
  const dist = [0];
  let qi = 0;
  let nodesVisited = 0;
  while (qi < q.length) {
    const cur = q[qi];
    const d = dist[qi++];
    nodesVisited++;
    if (nodesVisited >= maxNodes) {
      return { solvable: false, minMoves: null, nodesVisited, exhaustedBudget: true };
    }
    for (let i = 0; i < cur.length; i++) {
      for (let j = 0; j < cur.length; j++) {
        if (i === j) continue;
        const next = pour(cur, i, j, capacity);
        if (!next) continue;
        const key = canonicalKey(next);
        if (seen.has(key)) continue;
        seen.add(key);
        if (solved(next, capacity)) {
          return { solvable: true, minMoves: d + 1, nodesVisited: nodesVisited + 1, exhaustedBudget: false };
        }
        q.push(next);
        dist.push(d + 1);
      }
    }
  }
  return { solvable: false, minMoves: null, nodesVisited, exhaustedBudget: false };
}

export function gradeDifficulty(solveResult) {
  if (!solveResult.solvable) return 'unsolvable';
  if (solveResult.minMoves <= 6) return 'easy';
  if (solveResult.minMoves <= 12) return 'medium';
  return 'hard';
}

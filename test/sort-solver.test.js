'use strict';
const { before, test } = require('node:test');
const assert = require('node:assert/strict');

let validateLevel, legalMoves, solve, rampReport;
before(async () => {
  ({ validateLevel, legalMoves, solve, rampReport } = await import('../tools/sortSolver.mjs'));
});

const done = (t, cap) => !t.length || (t.length === cap && t.every((c) => c === t[0]));
function replay(tubes, moves, cap) {
  const s = tubes.map((t) => t.slice());
  for (const m of moves) {
    assert.ok(legalMoves(s, cap).some((x) => x.from === m.from && x.to === m.to && x.amount === m.amount));
    s[m.to].push(...s[m.from].splice(s[m.from].length - m.amount, m.amount));
  }
  assert.ok(s.every((t) => done(t, cap)));
}

test('already-solved level has minMoves 0', () => {
  const level = { capacity: 2, tubes: [['a', 'a'], ['b', 'b'], []] };
  const r = solve(level);
  assert.equal(r.solvable, true);
  assert.equal(r.minMoves, 0);
  assert.deepEqual(r.moves, []);
});

test('1-move level', () => {
  const level = { capacity: 2, tubes: [['a'], ['a'], []] };
  const r = solve(level);
  assert.equal(r.solvable, true);
  assert.equal(r.minMoves, 1);
  replay(level.tubes, r.moves, 2);
});

test('2-colour 4-tube hand-checked minimum is 3', () => {
  // Hand check: [A,B] [B,A] [] [] cannot finish in 1 (tops differ, empties only
  // relocate a run). After one pour, e.g. 0→2 → [A] [B,A] [B] [], two further
  // pours (1→0 then 1→2) complete both colours. Symmetric 3-move paths exist;
  // no 2-move sequence yields two complete tubes.
  const level = { capacity: 2, tubes: [['A', 'B'], ['B', 'A'], [], []] };
  const r = solve(level);
  assert.equal(r.solvable, true);
  assert.equal(r.minMoves, 3);
  assert.equal(r.moves.length, 3);
  replay(level.tubes, r.moves, 2);
});

test('provably unsolvable full mixed tubes return exhausted', () => {
  const level = { capacity: 3, tubes: [['A', 'A', 'B'], ['B', 'B', 'A']] };
  const r = solve(level);
  assert.equal(r.solvable, false);
  assert.equal(r.reason, 'exhausted');
  assert.ok(r.explored >= 1);
});

test('validateLevel flags colour-count and overfull; non-object does not throw', () => {
  const r = validateLevel({ capacity: 2, tubes: [['a', 'a', 'a'], ['b']] });
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.type === 'overfull' && e.tube === 0));
  assert.ok(r.errors.some((e) => e.type === 'colour-count' && e.colour === 'a'));
  assert.ok(r.errors.some((e) => e.type === 'colour-count' && e.colour === 'b'));
  assert.equal(validateLevel(null).ok, false);
  assert.equal(validateLevel(5).ok, false);
  assert.equal(validateLevel('x').ok, false);
});

test('maxStates 10 on a harder level returns state-cap', () => {
  const level = {
    capacity: 4,
    tubes: [['a', 'b', 'c', 'a'], ['b', 'c', 'a', 'b'], ['c', 'a', 'b', 'c'], [], []],
  };
  const r = solve(level, { maxStates: 10 });
  assert.equal(r.solvable, false);
  assert.equal(r.reason, 'state-cap');
  assert.ok(r.explored >= 10);
});

test('rampReport flags a difficulty dip of more than 2', () => {
  const levels = [
    { capacity: 2, tubes: [['A', 'B'], ['B', 'A'], [], []] },
    { capacity: 2, tubes: [['A', 'A'], ['B', 'B'], []] },
  ];
  const report = rampReport(levels);
  assert.equal(report.rows.length, 2);
  assert.equal(report.rows[0].solvable, true);
  assert.equal(report.rows[0].minMoves, 3);
  assert.equal(report.rows[1].solvable, true);
  assert.equal(report.rows[1].minMoves, 0);
  assert.deepEqual(report.nonMonotonic, [1]);
});

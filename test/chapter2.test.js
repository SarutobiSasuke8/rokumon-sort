'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const { INDEX, loadCore } = require('./load-core');
const solutions = require('./fixtures/chapter2-solutions.json');
const core = loadCore();

test('five hand-built Chapter 2 gates have distinct racks and replayable optimal pars', () => {
  assert.ok(fs.statSync(INDEX).size < 262144);
  assert.deepEqual(Array.from(core.CHAPTER_LEVELS, gate => gate.id), [21, 22, 23, 24, 25]);
  const key = tubes => tubes.map(tube => tube.join('')).sort().join('|');
  const existing = new Set(core.LEVELS.map(gate => key(gate.tubes)));
  for (const [index, gate] of core.CHAPTER_LEVELS.entries()) {
    assert.ok(core.isValidRack(gate.tubes), gate.name);
    assert.ok(!core.isSolved(gate.tubes), gate.name);
    assert.ok(core.legalMoves(gate.tubes).length > 0, gate.name);
    assert.ok(!existing.has(key(gate.tubes)), gate.name);
    existing.add(key(gate.tubes));
    assert.equal(core.countColors(gate.tubes), [4, 5, 6, 6, 7][index]);
    assert.equal(gate.tubes.filter(tube => !tube.length).length, [2, 2, 1, 2, 2][index]);
    assert.equal(gate.reveal, [4, 4, 4, 2, 1][index]);
    const solution = solutions[gate.id];
    const verified = core.replaySolution(gate.tubes, solution.map(([from, to, amount]) => ({ from, to, amount })));
    assert.ok(verified, gate.name);
    assert.equal(solution.length, gate.par, gate.name);
    const shortest = core.solve(gate.tubes, 250000);
    assert.equal(shortest.status, 'solved', gate.name);
    assert.equal(shortest.moves.length, gate.par, gate.name);
  }
});

test('chapter progress requires consecutive clears and rejects malformed sessions', () => {
  const best = { moves: 10, stars: 3, score: 100 };
  const invalid = { v: 1, best: { 21: best, 23: best }, session: { id: 24 } };
  assert.deepEqual(Object.keys(core.sanitizeChapter(invalid, false).best), []);
  assert.deepEqual(Object.keys(core.sanitizeChapter(invalid, true).best), ['21']);
  assert.equal(core.sanitizeChapter(invalid, true).session, null);
  assert.equal(core.sanitizeChapter(null, true).session, null);
});

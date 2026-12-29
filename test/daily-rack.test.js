'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { loadCore, readIndex, INDEX } = require('./load-core.js');

const core = loadCore();
const solver = import('../tools/sortSolver.mjs');
const day = 86400000;

test('the offline worker uses the same solver source as the Node tool', () => {
  const tool = fs.readFileSync(path.join(__dirname, '../tools/sortSolver.mjs'), 'utf8').replace(/\r\n/g, '\n');
  const html = readIndex().replace(/\r\n/g, '\n');
  const [, inline] = html.match(/<script id="rs-daily-solver" type="text\/plain">\n([\s\S]*?)<\/script>/);
  assert.equal(inline, tool.replace(/^export function /gm, 'function '));
  assert.ok(fs.statSync(INDEX).size <= 262144);
});

test('32 UTC days select deterministic, distinct and replayable racks', async () => {
  const { solve } = await solver;
  const racks = new Set();
  for (let i = 0; i < 32; i++) {
    const time = Date.UTC(2026, 11, 29) + i * day;
    const date = core.utcDate(time);
    const rack = core.generateDailyRack(date, solve);
    assert.deepEqual(rack, core.generateDailyRack(date, solve), date);
    assert.equal(core.isSolved(rack.tubes), false, date);
    assert.equal(core.replaySolution(rack.tubes, rack.solution), true, date);
    assert.equal(rack.par, rack.solution.length, date);
    assert.equal(rack.reveal, [1, 2, 3].includes(new Date(time).getUTCDay()) ? 4 : 2);
    if (rack.parProven) {
      const exact = solve({ capacity: core.CAPACITY, tubes: rack.tubes });
      assert.equal(exact.minMoves, rack.par, date);
    }
    racks.add(JSON.stringify(rack.tubes));
  }
  assert.ok(racks.size >= 28, racks.size);
  assert.equal(core.utcDate(Date.parse('2026-12-29T23:59:59Z')), '2026-12-29');
  assert.equal(core.utcDate(Date.parse('2026-12-30T00:00:00Z')), '2026-12-30');
  const distant = core.generateDailyRack('2099-01-01', solve);
  assert.ok(core.replaySolution(distant.tubes, distant.solution));
});

test('a solver budget cap uses the first rack and its constructive solution', () => {
  const candidates = [];
  const rack = core.generateDailyRack('2026-12-29', (level, { maxStates }) => {
    assert.equal(level.capacity, 4);
    assert.equal(typeof level.tubes.flat()[0], 'number');
    assert.equal(maxStates, 24000);
    candidates.push(level.tubes);
    return { solvable: false, reason: 'state-cap' };
  });
  assert.equal(candidates.length, 5);
  assert.deepEqual(rack.tubes, candidates[0]);
  assert.equal(rack.parProven, false);
  assert.equal(rack.par, rack.solution.length);
  assert.ok(core.replaySolution(rack.tubes, rack.solution));
  assert.equal(core.sanitizeDailyProgress({ tubes: rack.tubes, hints: 3, moves: 0, won: true }, rack.tubes), null);
});

test('ported solver cross-checks the ramp on stages 14, 15 and 30', async (t) => {
  const { solve } = await solver;
  const capped = [];
  for (const stage of [14, 15, 30]) {
    for (let seed = 1; seed <= 8; seed++) {
      const rack = core.generateRack(stage, core.mulberry32(seed), true);
      const result = solve({ capacity: core.CAPACITY, tubes: rack.tubes });
      if (result.reason === 'state-cap') {
        capped.push({ stage, seed, explored: result.explored, gamePar: rack.par, proven: rack.parProven });
        assert.ok(core.replaySolution(rack.tubes, rack.solution));
        continue;
      }
      assert.equal(result.solvable, true, JSON.stringify({ stage, seed, result }));
      assert.ok(core.replaySolution(rack.tubes, result.moves), `${stage}/${seed}`);
      if (rack.parProven) assert.equal(result.minMoves, rack.par, `${stage}/${seed}`);
    }
  }
  t.diagnostic('Solver state caps: ' + JSON.stringify(capped));
});

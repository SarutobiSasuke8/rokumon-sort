import assert from 'node:assert/strict';
import loader from '../test/load-core.js';
import { canonicalKey, gradeDifficulty, verifySolvable } from './sortLevelGen.mjs';

const core = loader.loadCore();
const reference = new Map();
const seeds = Array.from({ length: 32 }, (_, index) => index + 1);
const result = [];

for (let stage = 14; stage <= 30; stage++) {
  for (const ramp of [false, true]) {
    const moves = [];
    const grades = { easy: 0, medium: 0, hard: 0 };
    for (const seed of seeds) {
      const rack = core.generateRack(stage, core.mulberry32(seed), ramp);
      assert.equal(core.isSolved(rack.tubes), false);
      const key = canonicalKey(rack.tubes);
      if (!reference.has(key)) {
        reference.set(key, verifySolvable(rack.tubes, { capacity: core.CAPACITY, maxNodes: 20_000 }));
      }
      const check = reference.get(key);
      assert.equal(check.solvable, true, `Stage ${stage}, seed ${seed}, ramp ${ramp}`);
      assert.equal(check.minMoves, rack.par);
      moves.push(check.minMoves);
      grades[gradeDifficulty(check)]++;
    }
    moves.sort((a, b) => a - b);
    result.push({ stage, ramp, median: moves[15], p90: moves[28], ...grades });
  }
}
process.stdout.write(JSON.stringify(result, null, 2) + '\n');

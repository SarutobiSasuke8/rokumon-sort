'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadCore } = require('./load-core.js');

const core = loadCore();
const rackAt = (stage, seed, ramp) => core.generateRack(stage, core.mulberry32(seed), ramp);

test('the default uses the original curve and the ramp starts after stage 14', () => {
  for (const stage of [1, 14, 15, 30]) {
    assert.deepEqual(rackAt(stage, 19), rackAt(stage, 19, false));
  }
  assert.deepEqual(rackAt(14, 19, true), rackAt(14, 19, false));
  assert.notDeepEqual(rackAt(30, 19, true), rackAt(30, 19, false));
});

test('the flagged late racks are deterministic and have legal solutions', () => {
  for (const stage of [15, 19, 23, 27, 30]) {
    for (let seed = 1; seed <= 32; seed++) {
      const rack = rackAt(stage, seed, true);
      assert.deepEqual(rack, rackAt(stage, seed, true));
      assert.equal(core.isSolved(rack.tubes), false);
      let tubes = rack.tubes;
      for (const move of rack.solution) {
        assert.ok(core.legalMoves(tubes).some((legal) =>
          legal.from === move.from && legal.to === move.to && legal.amount === move.amount));
        tubes = core.applyPour(tubes, move);
      }
      assert.equal(core.isSolved(tubes), true);
    }
  }
});

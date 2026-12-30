// Ported from the Grok Build VPS result note; only the import lines are adapted to CommonJS for this repo's test layout.
'use strict'; // CommonJS tests are not strict by default; ESM sources are.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { formatDailyShare } = require('../tools/dailyRackShare.mjs');

const day = "2026-12-29";

test("cleared in 18 with par 16", () => {
  assert.equal(
    formatDailyShare({ dayId: day, moves: 18, par: 16, cleared: true }),
    "Rokumon Sort Daily 2026-12-29: cleared in 18 moves (par 16).",
  );
});

test("cleared on par appends Perfect", () => {
  assert.equal(
    formatDailyShare({ dayId: day, moves: 16, par: 16, cleared: true }),
    "Rokumon Sort Daily 2026-12-29: cleared in 16 moves (par 16). Perfect.",
  );
});

test("cleared with par null omits the par clause", () => {
  const text = formatDailyShare({ dayId: day, moves: 18, par: null, cleared: true });
  assert.equal(text, "Rokumon Sort Daily 2026-12-29: cleared in 18 moves.");
  assert.equal(text.includes("par"), false);
  assert.equal(text.includes("Perfect"), false);
});

test("not cleared says not cleared yet", () => {
  assert.equal(
    formatDailyShare({ dayId: day, moves: 16, par: 16, cleared: false }),
    "Rokumon Sort Daily 2026-12-29: not cleared yet.",
  );
});

test("invalid dates, moves, par and cleared throw TypeError", () => {
  const samples = [
    { dayId: "2026-02-30", moves: 1, par: 1, cleared: true },
    { dayId: "29-12-2026", moves: 1, par: 1, cleared: true },
    { dayId: day, moves: -1, par: 1, cleared: true },
    { dayId: day, moves: 1.5, par: 1, cleared: true },
    { dayId: day, moves: 1, par: 0, cleared: true },
    { dayId: day, moves: 1, par: 1, cleared: "yes" },
  ];
  for (const input of samples) {
    assert.throws(() => formatDailyShare(input), TypeError);
  }
});

test("missing fields throw TypeError", () => {
  assert.throws(() => formatDailyShare({ moves: 1, par: 1, cleared: true }), TypeError);
  assert.throws(() => formatDailyShare({ dayId: day, par: 1, cleared: true }), TypeError);
  assert.throws(() => formatDailyShare({ dayId: day, moves: 1, cleared: true }), TypeError);
  assert.throws(() => formatDailyShare({ dayId: day, moves: 1, par: 1 }), TypeError);
  assert.throws(() => formatDailyShare(null), TypeError);
});

test("frozen input is not mutated", () => {
  const input = Object.freeze({ dayId: day, moves: 18, par: 16, cleared: true });
  const before = { dayId: input.dayId, moves: input.moves, par: input.par, cleared: input.cleared };
  const text = formatDailyShare(input);
  assert.deepEqual(input, before);
  assert.equal(Object.isFrozen(input), true);
  assert.equal(text, "Rokumon Sort Daily 2026-12-29: cleared in 18 moves (par 16).");
});

test("output contains no newline", () => {
  const samples = [
    { dayId: day, moves: 18, par: 16, cleared: true },
    { dayId: day, moves: 16, par: 16, cleared: true },
    { dayId: day, moves: 4, par: null, cleared: true },
    { dayId: day, moves: 4, par: 9, cleared: false },
  ];
  for (const input of samples) {
    const text = formatDailyShare(input);
    assert.equal(typeof text, "string");
    assert.equal(/[\r\n]/.test(text), false);
  }
});

test("leap days and impossible civil dates", () => {
  assert.equal(
    formatDailyShare({ dayId: "2024-02-29", moves: 3, par: 5, cleared: true }),
    "Rokumon Sort Daily 2024-02-29: cleared in 3 moves (par 5).",
  );
  assert.equal(
    formatDailyShare({ dayId: "2000-02-29", moves: 2, par: 2, cleared: true }),
    "Rokumon Sort Daily 2000-02-29: cleared in 2 moves (par 2). Perfect.",
  );
  for (const dayId of ["2026-02-29", "1900-02-29", "2026-04-31", "2026-00-10", "2026-01-00"]) {
    assert.throws(
      () => formatDailyShare({ dayId, moves: 1, par: 1, cleared: true }),
      TypeError,
    );
  }
});

test("board secrets are not copied into the share line", () => {
  const input = Object.freeze({
    dayId: day,
    moves: 9,
    par: 9,
    cleared: true,
    tubes: ["red", "blue"],
    solution: ["pour 1 2"],
    hints: ["empty the last tube"],
  });
  const text = formatDailyShare(input);
  assert.equal(text, "Rokumon Sort Daily 2026-12-29: cleared in 9 moves (par 9). Perfect.");
  for (const secret of ["blue", "pour 1 2", "empty the last tube"]) {
    assert.equal(text.includes(secret), false);
  }
  assert.deepEqual(
    { tubes: input.tubes, solution: input.solution, hints: input.hints },
    { tubes: ["red", "blue"], solution: ["pour 1 2"], hints: ["empty the last tube"] },
  );
});

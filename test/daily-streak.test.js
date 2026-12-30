// Ported from the Grok Build VPS result note; only the import lines are adapted to CommonJS for this repo's test layout.
'use strict'; // CommonJS tests are not strict by default; ESM sources are.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { summariseStreak } = require('../tools/dailyStreak.mjs');

const e = (dayId, cleared, moves, par) => ({ dayId, cleared, moves, par });
const zeros = {
  currentStreak: 0, bestStreak: 0, clearedDays: 0, playedDays: 0, parDays: 0, lastClearedId: null,
};

test('1 empty history gives all zeros and null', () => {
  assert.deepEqual(summariseStreak([], '2026-12-30'), zeros);
});

test('2 three consecutive clears ending today: current 3, best 3', () => {
  const history = [e('2026-12-30', true, 9, 12), e('2026-12-28', true, 11, 12), e('2026-12-29', true, 10, 12)];
  assert.deepEqual(summariseStreak(history, '2026-12-30'), {
    currentStreak: 3, bestStreak: 3, clearedDays: 3, playedDays: 3, parDays: 3, lastClearedId: '2026-12-30',
  });
});

test('3 streak stays alive through an uncleared today, dies after that day ends', () => {
  const history = [e('2026-12-28', true, 8, 10), e('2026-12-29', true, 8, 10), e('2026-12-30', true, 8, 10)];
  const throughToday = summariseStreak(history, '2026-12-31');
  assert.equal(throughToday.currentStreak, 3);
  assert.equal(throughToday.bestStreak, 3);
  assert.equal(throughToday.lastClearedId, '2026-12-30');
  const afterGap = summariseStreak(history, '2027-01-01');
  assert.equal(afterGap.currentStreak, 0);
  assert.equal(afterGap.bestStreak, 3);
});

test('4 a gap day resets current but keeps best', () => {
  const history = [
    e('2026-12-25', true, 7, 10), e('2026-12-26', true, 7, 10), e('2026-12-27', true, 7, 10),
    e('2026-12-29', true, 7, 10), e('2026-12-30', true, 7, 10),
  ];
  const result = summariseStreak(history, '2026-12-30');
  assert.equal(result.currentStreak, 2);
  assert.equal(result.bestStreak, 3);
  assert.equal(result.clearedDays, 5);
  assert.equal(result.lastClearedId, '2026-12-30');
});

test('5 cross-year and leap-day runs count consecutive UTC days', () => {
  const yearEnd = [e('2026-12-31', true, 5, 8), e('2027-01-01', true, 5, 8), e('2027-01-02', true, 5, 8)];
  const yearResult = summariseStreak(yearEnd, '2027-01-02');
  assert.equal(yearResult.currentStreak, 3);
  assert.equal(yearResult.bestStreak, 3);
  const leap = [e('2028-02-28', true, 6, 9), e('2028-02-29', true, 6, 9), e('2028-03-01', true, 6, 9)];
  const leapResult = summariseStreak(leap, '2028-03-01');
  assert.equal(leapResult.currentStreak, 3);
  assert.equal(leapResult.bestStreak, 3);
});

test('6 several entries on one day count once; best clear decides par', () => {
  const history = [e('2026-12-30', false, 40, 18), e('2026-12-30', true, 20, 18), e('2026-12-30', true, 17, 18)];
  assert.deepEqual(summariseStreak(history, '2026-12-30'), {
    currentStreak: 1, bestStreak: 1, clearedDays: 1, playedDays: 1, parDays: 1, lastClearedId: '2026-12-30',
  });
});

test('7 played-but-not-cleared days count in playedDays only', () => {
  const result = summariseStreak([e('2026-12-29', false, 30, 12), e('2026-12-30', true, 10, 12)], '2026-12-30');
  assert.equal(result.playedDays, 2);
  assert.equal(result.clearedDays, 1);
  assert.equal(result.parDays, 1);
  assert.equal(result.currentStreak, 1);
  assert.equal(result.bestStreak, 1);
  assert.equal(result.lastClearedId, '2026-12-30');
});

test('8 future entry is RangeError; impossible dates and bad fields are TypeError', () => {
  assert.throws(() => summariseStreak([e('2026-12-31', true, 4, 8)], '2026-12-30'), RangeError);
  assert.throws(() => summariseStreak([e('2026-02-30', true, 4, 8)], '2026-12-30'), TypeError);
  assert.throws(() => summariseStreak([e('2026-12-30', true, -1, 8)], '2026-12-30'), TypeError);
  assert.throws(() => summariseStreak([e('2026-12-30', true, 4, 0)], '2026-12-30'), TypeError);
  assert.throws(() => summariseStreak([e('2026-12-30', 'yes', 4, 8)], '2026-12-30'), TypeError);
  assert.throws(() => summariseStreak('nope', '2026-12-30'), TypeError);
  assert.throws(() => summariseStreak([], '2026-02-30'), TypeError);
});

test('9 frozen input is not mutated and the result is frozen', () => {
  const history = Object.freeze([
    Object.freeze(e('2026-12-29', true, 11, 12)),
    Object.freeze(e('2026-12-30', true, 9, 12)),
  ]);
  const snapshot = JSON.stringify(history);
  const result = summariseStreak(history, '2026-12-30');
  assert.equal(JSON.stringify(history), snapshot);
  assert.ok(Object.isFrozen(result));
  assert.throws(() => { result.currentStreak = 99; }, TypeError);
  assert.equal(result.currentStreak, 2);
});

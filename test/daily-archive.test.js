// Ported from Grok Build VPS result lingxi-gbv-20261231-01.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDailyArchive, recordDailyPractice } from '../tools/dailyArchive.mjs';

const missed = (dayId) => ({
  dayId, status: 'missed', bestOfficialMoves: null, bestPracticeMoves: null, practiceOnly: false, onPar: false,
});
const base = (over = {}) => ({ todayId: '2027-01-02', days: 3, history: [], practice: [], ...over });
const rec = (over) => recordDailyPractice({ todayId: '2027-01-02', days: 3, ...over });
const h = (dayId, cleared, moves, par) => ({ dayId, cleared, moves, par });
const p = (dayId, moves, par) => ({ dayId, moves, par });

test('1 empty window is newest-first missed days', () => {
  assert.deepEqual(buildDailyArchive(base()), [missed('2027-01-01'), missed('2026-12-31'), missed('2026-12-30')]);
});

test('2 leap-year window includes 2028-02-29', () => {
  const out = buildDailyArchive(base({ todayId: '2028-03-01', days: 2 }));
  assert.deepEqual(out.map((row) => row.dayId), ['2028-02-29', '2028-02-28']);
  assert.deepEqual(out, [missed('2028-02-29'), missed('2028-02-28')]);
});

test('3 uncleared plus clears 12 and 10 with par 10', () => {
  const y = '2027-01-01';
  const out = buildDailyArchive(base({ history: [h(y, false, 20, 10), h(y, true, 12, 10), h(y, true, 10, 10)] }));
  assert.deepEqual(out[0], {
    dayId: y, status: 'cleared', bestOfficialMoves: 10, bestPracticeMoves: null, practiceOnly: false, onPar: true,
  });
  const attempted = buildDailyArchive(base({ days: 1, history: [h(y, false, 8, 10)] }));
  assert.equal(attempted[0].status, 'attempted');
  assert.equal(attempted[0].bestOfficialMoves, null);
  assert.equal(attempted[0].onPar, false);
});

test('4 missed yesterday with practice is practiceOnly and not on par', () => {
  const out = buildDailyArchive(base({ practice: [p('2027-01-01', 14, 11)] }));
  assert.equal(out[0].status, 'missed');
  assert.equal(out[0].bestPracticeMoves, 14);
  assert.equal(out[0].practiceOnly, true);
  assert.equal(out[0].onPar, false);
  const nullPar = buildDailyArchive(base({ practice: [p('2027-01-01', 4, null)] }));
  assert.equal(nullPar[0].practiceOnly, true);
  assert.equal(nullPar[0].onPar, false);
});

test('5 record keeps fewest moves and existing on a tie', () => {
  const day = '2027-01-01';
  assert.deepEqual(rec({ practice: [p(day, 11, 10)], result: p(day, 9, 10) }), [p(day, 9, 10)]);
  const existing = [p(day, 9, 10)];
  assert.deepEqual(rec({ practice: existing, result: p(day, 9, 12) }), [p(day, 9, 10)]);
  assert.deepEqual(rec({ practice: existing, result: p(day, 12, 10) }), [p(day, 9, 10)]);
});

test('6 recording drops practice outside the window, oldest first', () => {
  assert.deepEqual(
    rec({ practice: [p('2026-12-29', 3, 5), p('2026-12-31', 7, 8)], result: p('2027-01-01', 6, 8) }),
    [p('2026-12-31', 7, 8), p('2027-01-01', 6, 8)],
  );
});

test('7 recording today, tomorrow or a pre-window day is RangeError', () => {
  assert.throws(() => rec({ practice: [], result: p('2027-01-02', 5, 8) }), RangeError);
  assert.throws(() => rec({ practice: [], result: p('2027-01-03', 5, 8) }), RangeError);
  assert.throws(() => rec({ practice: [], result: p('2026-12-29', 5, 8) }), RangeError);
  assert.throws(() => buildDailyArchive(base({ history: [h('2027-01-03', false, 1, null)] })), RangeError);
  assert.throws(() => buildDailyArchive(base({ practice: [p('2027-01-02', 5, 8)] })), RangeError);
});

test('8 invalid types and impossible dates are TypeError', () => {
  assert.throws(() => buildDailyArchive(base({ todayId: '2026-02-30' })), TypeError);
  assert.throws(() => buildDailyArchive(base({ days: 0 })), TypeError);
  assert.throws(() => buildDailyArchive(base({ days: 31 })), TypeError);
  assert.throws(() => buildDailyArchive(base({ history: [h('2027-01-01', true, -1, 10)] })), TypeError);
  assert.throws(() => buildDailyArchive(base({ history: {} })), TypeError);
});

test('9 frozen inputs stay unchanged and extra fields stay off output', () => {
  const history = Object.freeze([Object.freeze({ ...h('2027-01-01', true, 10, 10), solution: 'secret', pigments: [1] })]);
  const practice = Object.freeze([Object.freeze({ ...p('2026-12-31', 8, 9), solution: 'nope' })]);
  const historySnap = structuredClone(history);
  const practiceSnap = structuredClone(practice);
  const out = buildDailyArchive(Object.freeze(base({ history, practice })));
  assert.deepEqual(history, historySnap);
  assert.deepEqual(practice, practiceSnap);
  assert.equal(out[0].status, 'cleared');
  assert.equal(out[1].bestPracticeMoves, 8);
  assert.ok(!('solution' in out[0]) && !('pigments' in out[0]));
  assert.deepEqual(Object.keys(out[0]).sort(), ['bestOfficialMoves', 'bestPracticeMoves', 'dayId', 'onPar', 'practiceOnly', 'status']);
  const recorded = rec({ practice, result: Object.freeze({ ...p('2027-01-01', 5, 8), solution: 'x' }) });
  assert.deepEqual(practice, practiceSnap);
  assert.deepEqual(recorded, [p('2026-12-31', 8, 9), p('2027-01-01', 5, 8)]);
  assert.ok(!('solution' in recorded[0]));
});

test('10 older-than-window dates are valid and omitted', () => {
  const out = buildDailyArchive(base({
    history: [h('2026-12-29', true, 4, 5), h('2027-01-02', true, 2, 5)],
    practice: [p('2026-12-28', 3, 5)],
  }));
  assert.deepEqual(out, [missed('2027-01-01'), missed('2026-12-31'), missed('2026-12-30')]);
});

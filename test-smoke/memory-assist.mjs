import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { loadCore } from '../test/load-core.js';
import { solve } from '../tools/sortSolver.mjs';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const core = loadCore(html);
const evidence = fileURLToPath(new URL('./evidence/memory-assist/', import.meta.url));
const origin = 'http://sort.test';
const key = 'rokumon-sort:memory-assist:v1';
const dailyKey = 'rokumon-sort-daily-v1';
const historyKey = 'rokumon-sort:daily-history:v1';
const game = '#f';
const clock = new Date('2026-12-31T12:00:00Z');
const toggleLabel = 'Keep revealed pigment visible';
const gate = core.LEVELS[12];
const save = { ...core.defaultSave(), unlocked: 13, seenHelp: true, sound: false };
const solution = (tubes) => {
  const result = solve({ capacity: core.CAPACITY, tubes }, { maxStates: 2000000 });
  assert.ok(result.moves?.length ?? result.solution?.length ?? result.path?.length);
  return result.moves ?? result.solution ?? result.path;
};
const undoable = core.legalPour(gate.tubes, 4, 5);
const cover = core.legalPour(core.applyPour(gate.tubes, undoable), 7, 4);
assert.ok(undoable);
const browser = await chromium.launch();
await mkdir(evidence, { recursive: true });

async function contextFor(query, seed, { phone = false, clip = false, blocked = false } = {}) {
  const viewport = phone ? { width: 390, height: 844 } : { width: 1280, height: 800 };
  const context = await browser.newContext({
    viewport, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce',
    ...(clip ? { recordVideo: { dir: evidence, size: viewport } } : {})
  });
  const errors = [];
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/index.html') return route.fulfill({ contentType: 'text/html', body: html });
    if (url.pathname === '/frame.html') return route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><style>body{margin:0}iframe{display:block;width:100vw;height:100dvh;border:0}</style>' +
        '<script>window.received=[];addEventListener("message",e=>received.push(e.data));</script>' +
        '<iframe id="f" src="/index.html' + url.search + '"></iframe>',
    });
    if (url.pathname === '/hub-bridge.js') return route.fulfill({ contentType: 'text/javascript', body: '/* direct bridge */' });
    if (url.pathname === '/seed') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
    return route.abort();
  });
  if (blocked) await context.addInitScript(() => {
    for (const name of ['getItem', 'setItem', 'removeItem']) {
      const original = Storage.prototype[name];
      Storage.prototype[name] = function (key, ...args) {
        if (key === 'rokumon-sort:memory-assist:v1') throw new DOMException('Blocked', 'SecurityError');
        return original.call(this, key, ...args);
      };
    }
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.setFixedTime(clock);
  await page.goto(origin + '/seed');
  await page.evaluate(values => {
    for (const [k,v] of Object.entries(values)) localStorage.setItem(k, JSON.stringify(v));
  }, { [core.SAVE_KEY]: save, ...seed });
  await page.goto(origin + '/frame.html' + query);
  const frame = page.frameLocator(game);
  const press = async locator => phone ? locator.tap() : locator.click();
  const rack = frame.locator('.rs-vial');
  const move = async (mv, count) => {
    await press(rack.nth(mv.from));
    await press(rack.nth(mv.to));
    await frame.locator('[data-moves]').filter({ hasText: new RegExp('^' + count + '$') }).waitFor();
  };
  const action = (name) => frame.locator('[data-act="' + name + '"]').first();
  const pause = async () => press(action('pause'));
  const toggle = () => frame.getByRole('button', { name: toggleLabel, exact: true });
  const clickToggle = async () => {
    if (phone) await toggle().tap();
    else { await toggle().focus(); await page.keyboard.press('Space'); }
  };
  const storage = () => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
  const hidden = (i) => rack.nth(i).locator('.rs-layer.is-hidden').count();
  const close = async () => { assert.deepEqual(errors, []); await context.close(); };
  return { page, context, frame, press, rack, move, action, pause, toggle, clickToggle, storage, hidden, close };
}

try {
  assert.ok(Buffer.byteLength(html) < 262144);
  const ordinary = await contextFor('', {});
  await ordinary.press(ordinary.action('campaign'));
  await ordinary.press(ordinary.frame.locator('[data-fk=gate-13]'));
  await ordinary.pause();
  assert.equal(await ordinary.toggle().count(), 0);
  assert.equal((await ordinary.storage())[key], undefined);
  await ordinary.close();

  for (const phone of [false, true]) {
    const s = await contextFor('?memory=1', {}, { phone, clip: phone });
    const label = phone ? 'phone' : 'desktop';
    await s.press(s.action('campaign'));
    await s.press(s.frame.locator('[data-fk=gate-13]'));
    const initial = await s.hidden(undoable.from);
    assert.equal(initial, gate.tubes[undoable.from].length - 1);
    await s.pause();
    assert.equal(await s.toggle().getAttribute('aria-pressed'), 'false');
    await s.clickToggle();
    await s.press(s.action('resume'));
    await s.move(undoable, 1);
    await s.move(cover, 2);
    assert.equal(await s.hidden(undoable.from), initial - 1);
    assert.equal((await s.rack.nth(undoable.from).getAttribute('aria-label')).match(/hidden pigment/g).length, initial - 1);
    await s.page.screenshot({path:join(evidence, label + '-revealed.png')});
    await s.page.reload();
    await s.rack.first().waitFor();
    assert.equal(await s.hidden(undoable.from), initial - 1);
    await s.press(s.action('undo'));
    assert.equal(await s.frame.locator('[data-moves]').innerText(), '1');
    await s.press(s.action('undo'));
    assert.equal(await s.frame.locator('[data-moves]').innerText(), '0');
    assert.equal(await s.hidden(undoable.from), initial - 1);
    await s.pause();
    await s.clickToggle();
    await s.press(s.action('resume'));
    assert.equal(await s.hidden(undoable.from), initial);
    const moves = solution(gate.tubes);
    for (const [i, move] of moves.entries()) await s.move(move, i + 1);
    await s.frame.getByRole('heading', { name: 'Assisted clear' }).waitFor();
    await s.page.screenshot({path:join(evidence, label + '-assisted-clear.png')});
    const storage = await s.storage();
    assert.equal(JSON.parse(storage[core.SAVE_KEY]).unlocked, 14);
    assert.deepEqual(JSON.parse(storage[core.SAVE_KEY]).best, {});
    assert.equal(JSON.parse(storage[key]).best['campaign-13'], moves.length);
    assert.equal((await s.page.evaluate(() => received)).some(event => event.type === 'hub:score'), false);
    await s.press(s.action('replay'));
    assert.equal(await s.hidden(undoable.from), initial);
    assert.equal(JSON.parse((await s.storage())[key]).attempt.assisted, false);
    const video = s.page.video();
    await s.close();
    if (video) {
      await video.saveAs(join(evidence, 'phone-memory-assist.webm'));
      await video.delete();
    }
    console.log(label + ': reveals, accessible masking, keyboard/touch, undo, reload and assisted clear verified');
  }

  const corrupt = await contextFor('?memory=1', {
    [key]: { v: 1, enabled: true, best: {}, attempt: { id: 'campaign-13', moves: 0, ids: [], undo: [], seen: [] } },
    [core.SESSION_KEY]: { v: 1, kind: 'campaign', id: 13, tubes: gate.tubes, moves: 0, hints: 3, undo: [] },
  });
  await corrupt.rack.first().waitFor();
  await corrupt.pause();
  assert.equal(await corrupt.toggle().getAttribute('aria-pressed'), 'false');
  assert.equal(JSON.parse((await corrupt.storage())[core.SAVE_KEY]).unlocked, 13);
  await corrupt.close();

  const blocked = await contextFor('?memory=1', {}, { blocked: true });
  await blocked.press(blocked.action('campaign'));
  await blocked.press(blocked.frame.locator('[data-fk=gate-13]'));
  await blocked.pause();
  await blocked.clickToggle();
  await blocked.press(blocked.action('resume'));
  await blocked.move(undoable, 1);
  await blocked.move(cover, 2);
  assert.equal(await blocked.hidden(undoable.from), gate.tubes[undoable.from].length - 2);
  await blocked.close();

  const nightSeed = 42, stage = 5, stageBase = 400;
  const nightRack = core.generateRack(stage, core.mulberry32(core.endlessSeed(nightSeed, stage)), false);
  const night = await contextFor('?memory=1', {
    [core.SESSION_KEY]: { v: 1, kind:'endless', stage, score:stageBase, stageBase, seed:nightSeed, startedAt:42, tubes:null },
  });
  await night.rack.first().waitFor();
  await night.pause();
  await night.clickToggle();
  await night.press(night.action('resume'));
  for (const [i, move] of solution(nightRack.tubes).entries()) await night.move(move, i + 1);
  await night.frame.getByRole('heading', { name:'Assisted clear' }).waitFor();
  assert.equal(JSON.parse((await night.storage())[core.SESSION_KEY]).score, stageBase);
  assert.equal(JSON.parse((await night.storage())[core.SESSION_KEY]).stage, stage + 1);
  await night.close();


  const chapterSeed = { ...save, unlocked: 20, best: { 20: { moves: 30, stars: 2, score: 1000 } } };
  const practiceBest = { moves: 12, stars: 3, score: 1500 };
  const chapter = await contextFor('?memory=1&chapter2=1', {
    [core.SAVE_KEY]: chapterSeed,
    [core.CHAPTER_KEY]: { v: 1, best: { 21: practiceBest, 22: practiceBest, 23: practiceBest }, session: null },
  });
  const fixtures = JSON.parse(await readFile(new URL('../test/fixtures/chapter2-solutions.json', import.meta.url), 'utf8'));
  await chapter.press(chapter.action('campaign'));
  await chapter.press(chapter.frame.locator('[data-fk=gate-24]'));
  await chapter.pause();
  await chapter.clickToggle();
  await chapter.press(chapter.action('resume'));
  for (const [i, [from, to]] of fixtures[24].entries()) await chapter.move({ from, to }, i + 1);
  await chapter.frame.getByRole('heading', { name: 'Assisted clear' }).waitFor();
  const chapterSaved = await chapter.storage();
  assert.equal(JSON.parse(chapterSaved[core.CHAPTER_KEY]).unlocked, 25);
  assert.equal(JSON.parse(chapterSaved[core.CHAPTER_KEY]).best[24], undefined);
  assert.equal(JSON.parse(chapterSaved[key]).best['chapter2-24'], fixtures[24].length);
  await chapter.press(chapter.action('next'));
  await chapter.pause();
  await chapter.clickToggle();
  await chapter.press(chapter.frame.locator('[data-fk=p-restart]'));
  await chapter.rack.first().waitFor();
  assert.equal(JSON.parse((await chapter.storage())[key]).attempt.assisted, false);
  for (const [i, [from, to]] of fixtures[25].entries()) await chapter.move({ from, to }, i + 1);
  await chapter.frame.getByRole('dialog').getByRole('heading', { name: 'Last Ember' }).waitFor();
  await chapter.page.reload();
  await chapter.press(chapter.action('campaign'));
  assert.equal(await chapter.frame.locator('[data-fk=gate-25]').isEnabled(), true);
  assert.equal(JSON.parse((await chapter.storage())[core.CHAPTER_KEY]).best[25].moves, fixtures[25].length);
  await chapter.close();
  console.log('Chapter 2 assisted unlock, reset and later unassisted result verified');

  const dailyRack = core.generateDailyRack('2026-12-31', solve);
  const daily = await contextFor('?memory=1&daily=1&share=1&streak=1', {
    [historyKey]: { v: 1, days: [{ dayId:'2026-12-30', cleared:true, moves:12, par:12 }] },
  });
  await daily.press(daily.action('daily'));
  await daily.rack.first().waitFor();
  const before = await daily.storage();
  await daily.pause();
  await daily.clickToggle();
  await daily.press(daily.action('resume'));
  await daily.move(dailyRack.solution[0], 1);
  await daily.page.reload();
  await daily.rack.first().waitFor();
  assert.equal(await daily.frame.locator('[data-moves]').innerText(), '1');
  for (const [i, move] of dailyRack.solution.entries()) if (i > 0) await daily.move(move, i + 1);
  await daily.frame.getByRole('heading', { name:'Assisted clear' }).waitFor();
  const after = await daily.storage();
  assert.equal(after[historyKey], before[historyKey]);
  assert.equal(after[dailyKey], before[dailyKey]);
  assert.equal(await daily.frame.locator('[data-daily-share], [data-daily-streak]').count(), 0);
  assert.equal(JSON.parse(after[key]).best['daily-2026-12-31'], dailyRack.par);
  await daily.close();
  console.log('Default, corrupt and blocked storage, Night Pour score, Daily Rack reload and official-result isolation verified');
} finally { await browser.close(); }

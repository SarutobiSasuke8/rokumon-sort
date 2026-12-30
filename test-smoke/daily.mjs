import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { loadCore } from '../test/load-core.js';
import { solve } from '../tools/sortSolver.mjs';

const origin = 'http://sort.test';
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const core = loadCore(html);
const key = 'rokumon-sort-daily-v1';
const legacy = Object.fromEntries([core.SAVE_KEY, core.SESSION_KEY, core.SAVE_KEY + '-ramp', core.SESSION_KEY + '-ramp']
  .map((name, i) => [name, JSON.stringify({ fixture: i })]));
const evidence = process.env.SORT_SMOKE_EVIDENCE;
if (evidence) await mkdir(evidence, { recursive: true });

const browser = await chromium.launch();
const beforeMidnight = new Date('2026-12-29T23:59:59Z');
const afterMidnight = new Date('2026-12-30T00:00:00Z');
const dailyUrl = origin + '/index.html?daily=1';
const rack = core.generateDailyRack('2026-12-29', solve);

const SDK_FIXTURE = '(function () {' +
  'function send(m) { window.parent.postMessage(m, window.location.origin); }' +
  'window.Hub = {' +
  'ready: function () { send({ type: "hub:ready", version: 1 }); },' +
  'score: function (score) { send({ type: "hub:score", score: score }); },' +
  'gameOver: function (score, durationMs) { send({ type: "hub:gameover", score: score, durationMs: durationMs }); },' +
  'event: function (name, data) { send({ type: "hub:event", version: 1, name: name, data: data }); }' +
  '};' +
  '})();';

async function fixture(touch, blocked = false) {
  const size = touch ? { width: 320, height: 568 } : { width: 1280, height: 800 };
  const context = await browser.newContext({
    viewport: size, isMobile: touch, hasTouch: touch, reducedMotion: 'reduce',
    ...(evidence && !touch && !blocked ? { recordVideo: { dir: evidence, size } } : {}),
  });
  const errors = [];
  const foreign = [];
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin && url.pathname === '/index.html') return route.fulfill({ contentType: 'text/html', body: html });
    if (url.origin === origin && url.pathname === '/frame.html') return route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">' +
        '<style>body{margin:0}iframe{display:block;width:100vw;height:100dvh;border:0}</style>' +
        '<script>window.got=[];addEventListener("message",e=>{if(e.origin===location.origin)got.push(e.data)})</script>' +
        '<iframe title="Sort" src="/index.html?daily=1"></iframe>',
    });
    if (url.origin === origin && url.pathname === '/hub-bridge.js' && route.request().frame() !== page.mainFrame()) return route.fulfill({
      contentType: 'application/javascript',
      body: SDK_FIXTURE,
    });
    if (url.origin === origin && url.pathname === '/seed.html') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
    foreign.push(url.href);
    return route.abort();
  });
  if (blocked) {
    await context.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Storage denied', 'SecurityError'); } });
    });
  }
  const page = await context.newPage();
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.clock.setFixedTime(beforeMidnight);

  async function close(name) {
    const video = page.video();
    await context.close();
    if (video && name) {
      await video.saveAs(join(evidence, name + '.webm'));
      await video.delete();
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(foreign, []);
  }
  return { page, close };
}

async function press(locator, touch) {
  if (touch) await locator.tap();
  else await locator.click();
}

async function selectVial(page, frame, vial, touch) {
  const button = frame.locator('.rs-vial[data-i="' + vial + '"]');
  if (touch) await button.tap();
  else await page.keyboard.press(String((vial + 1) % 10));
}

async function pour(page, frame, { from, to }, touch, count) {
  await selectVial(page, frame, from, touch);
  await selectVial(page, frame, to, touch);
  await frame.locator('[data-moves]').filter({ hasText: new RegExp('^' + count + '$') }).waitFor();
}

try {
  const { page: off, close: closeOff } = await fixture(false, true);
  await off.goto(origin + '/index.html');
  assert.equal(await off.getByRole('button', { name: 'Daily Rack' }).count(), 0);
  await closeOff();

  for (const [name, touch] of [['desktop', false], ['phone', true]]) {
    const { page, close } = await fixture(touch);
    await page.goto(origin + '/seed.html');
    await page.evaluate(({ old, key }) => {
      for (const [k, value] of Object.entries(old)) localStorage.setItem(k, value);
      localStorage.setItem(key, 'invalid daily JSON');
    }, { old: legacy, key });
    await page.goto(origin + '/frame.html');
    const frame = page.frameLocator('iframe[title="Sort"]');
    await press(frame.getByRole('button', { name: 'Daily Rack', exact: true }), touch);
    await frame.getByText('2026-12-29 UTC', { exact: false }).first().waitFor();
    assert.deepEqual(await frame.locator('body').evaluate(() => window.__rokumon.tubes), JSON.parse(JSON.stringify(rack.tubes)));
    assert.ok(await frame.locator('.rs-board-wrap').evaluate((board) =>
      board.scrollHeight <= board.clientHeight + 1 &&
      [...board.querySelectorAll('.rs-vial')].every((vial) => vial.getBoundingClientRect().width >= 44)));
    if (evidence) await page.screenshot({ path: join(evidence, name + '-rack.png') });

    await pour(page, frame, rack.solution[0], touch, 1);
    await page.clock.setFixedTime(afterMidnight);
    await page.reload();
    await frame.getByText('2026-12-29 UTC', { exact: false }).first().waitFor();
    assert.equal(await frame.locator('[data-moves]').innerText(), '1');
    await press(frame.getByRole('button', { name: 'Restart' }), touch);
    assert.equal(await frame.locator('[data-moves]').innerText(), '0');
    for (const [i, move] of rack.solution.entries()) await pour(page, frame, move, touch, i + 1);
    await frame.getByRole('heading', { name: 'Daily Rack sealed' }).waitFor();
    if (evidence) await page.screenshot({ path: join(evidence, name + '-clear.png') });

    await page.reload();
    await frame.getByRole('heading', { name: 'Daily Rack sealed' }).waitFor();
    const stored = await page.evaluate(({ old, key }) => ({
      legacy: Object.fromEntries(Object.keys(old).map((k) => [k, localStorage.getItem(k)])),
      daily: JSON.parse(localStorage.getItem(key)), messages: window.got,
    }), { old: legacy, key });
    assert.deepEqual(stored.legacy, legacy);
    assert.ok(stored.daily.progress.won);
    assert.equal(stored.daily.date, '2026-12-29');
    assert.equal(stored.daily.bestMoves, rack.solution.length);
    assert.ok(stored.messages.some((m) => m.type === 'hub:ready'));
    assert.deepEqual(stored.messages.filter((m) => m.type !== 'hub:ready'), []);
    await press(frame.getByRole('button', { name: 'Back to title' }), touch);
    await press(frame.getByRole('button', { name: 'Daily Rack', exact: true }), touch);
    await frame.locator('.rs-titles').getByText('2026-12-30 UTC', { exact: false }).waitFor();
    console.log(name + ': full clear, restart, reload, midnight rollover and isolated saves');
    await close(name + '-daily-clear');
  }

  const { page, close } = await fixture(false, true);
  await page.goto(dailyUrl);
  await page.getByRole('button', { name: 'Daily Rack', exact: true }).click();
  await page.locator('.rs-vial').first().waitFor();
  await pour(page, page, rack.solution[0], false, 1);
  console.log('Blocked storage: Daily Rack opens and accepts play');
  await close();
} finally {
  await browser.close();
}

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const { INDEX, loadCore } = require('../test/load-core');
const core = loadCore();
const solutions = require('../test/fixtures/chapter2-solutions.json');
const game = 'http://rokumon.test/index.html';
const preview = game + '?chapter2=1';
const html = fs.readFileSync(INDEX, 'utf8');
const evidence = process.env.SORT_CHAPTER_EVIDENCE;
const complete = { moves: 14, stars: 3, score: 100 };
const save = { version: 1, unlocked: 20, best: { 20: complete }, endlessBest: 4, sound: false, seenHelp: true };
const otherKeys = ['rokumon-sort-v1-ramp', 'rokumon-sort-session-v1-ramp', 'rokumon-sort-daily-v1'];
const gate = (page, id) => page.locator('[data-act=gate][data-i="' + id + '"]');
const storage = (page, key) => page.evaluate(key => localStorage.getItem(key), key);
const chapter = async page => JSON.parse(await storage(page, core.CHAPTER_KEY));
const click = (page, action) => page.locator('[data-act="' + action + '"]').click();
const assertPhase = (page, phase) => page.waitForFunction(phase => window.__rokumon.screen === phase, phase);

async function move(page, [from, to], touch) {
  for (const vial of [from, to]) {
    const button = page.locator('.rs-vial[data-i="' + vial + '"]');
    if (touch) await button.tap();
    else await button.click();
  }
  await page.waitForFunction(() => !window.__rokumon.busy);
}

async function clear(page, id, touch) {
  for (const step of solutions[id]) await move(page, step, touch);
  await page.getByRole('dialog').waitFor();
  assert.match(await page.getByRole('dialog').innerText(), /3 of 3 seals/);
}

async function screenshot(page, file) {
  if (evidence) await page.screenshot({ path: path.join(evidence, file), fullPage: true });
}

if (evidence) fs.mkdirSync(evidence, { recursive: true });
const browser = await chromium.launch();
try {
  for (const touch of [false, true]) {
    const viewport = touch ? { width: 390, height: 844 } : { width: 1280, height: 800 };
    const label = touch ? 'phone' : 'desktop';
    const context = await browser.newContext({
      hasTouch: touch, isMobile: touch, viewport, reducedMotion: 'reduce',
      ...(touch && evidence ? { recordVideo: { dir: evidence, size: viewport } } : {}),
    });
    try {
      await context.route('**/*', route => {
        if (route.request().url().split('?')[0] === game) return route.fulfill({ contentType: 'text/html', body: html });
        return route.abort();
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(game);
      const put = (key, value) => page.evaluate(([k, v]) => localStorage.setItem(k, v), [key, value]);
      const unfinished = JSON.stringify({ ...save, best: {} });
      await put(core.SAVE_KEY, unfinished);
      for (const key of otherKeys) await put(key, 'fixture bytes ' + key);
      await page.reload();
      await click(page, 'campaign');
      assert.equal(await gate(page, 21).count(), 0);
      assert.equal(await storage(page, core.SAVE_KEY), unfinished);
      await page.goto(preview);
      await click(page, 'campaign');
      assert.equal(await gate(page, 21).isDisabled(), true);
      assert.equal(await gate(page, 22).isDisabled(), true);
      if (!touch) {
        await gate(page, 20).click();
        const gate20 = core.solve(core.LEVELS.at(-1).tubes, 250000);
        for (const { from, to } of gate20.moves) await move(page, [from, to], false);
        assert.equal(await page.getByRole('button', { name: 'Next gate' }).isVisible(), true);
        await click(page, 'next');
        await page.getByRole('heading', { name: 'Afterglow' }).waitFor();
        await click(page, 'back');
        assert.equal(await gate(page, 21).isEnabled(), true);
      }
      const classicBytes = JSON.stringify(save, null, 2);
      await put(core.SAVE_KEY, classicBytes);
      await put(core.CHAPTER_KEY, 'bad json');
      await page.reload();
      await click(page, 'campaign');
      assert.equal(await gate(page, 21).isEnabled(), true);
      await screenshot(page, label + '-chapter-selection.png');
      if (touch) await gate(page, 21).tap();
      else await gate(page, 21).click();
      await screenshot(page, label + '-gate-21.png');
      await clear(page, 21, touch);
      await screenshot(page, label + '-gate-clear.png');
      await click(page, 'next');
      await page.reload();
      await page.getByRole('heading', { name: 'Amber Weave' }).waitFor();
      assert.equal((await chapter(page)).session.id, 22);
      assert.equal((await chapter(page)).best[21].stars, 3);

      const sessionBytes = await storage(page, core.CHAPTER_KEY);
      await page.goto(game);
      await assertPhase(page, 'menu');
      await click(page, 'campaign');
      assert.equal(await gate(page, 21).count(), 0);
      assert.equal(await storage(page, core.CHAPTER_KEY), sessionBytes);
      assert.equal(await storage(page, core.SAVE_KEY), classicBytes);
      await page.goto(preview);
      await page.getByRole('heading', { name: 'Amber Weave' }).waitFor();
      if (!touch) {
        await clear(page, 22, touch);
        await click(page, 'next');
        const before = await page.evaluate(() => window.__rokumon.tubes);
        await move(page, solutions[23][0], touch);
        const changed = await page.evaluate(() => window.__rokumon.tubes);
        assert.notDeepEqual(changed, before);
        await page.reload();
        assert.deepEqual(await page.evaluate(() => window.__rokumon.tubes), changed);
        await click(page, 'undo');
        assert.deepEqual(await page.evaluate(() => window.__rokumon.tubes), before);
        for (const id of [23, 24, 25]) {
          await clear(page, id, touch);
          if (id !== 25) await click(page, 'next');
        }
        assert.equal(await page.getByRole('button', { name: 'Next gate' }).count(), 0);
        const best = (await chapter(page)).best;
        await click(page, 'replay');
        await clear(page, 25, touch);
        assert.deepEqual((await chapter(page)).best, best);
        await page.getByRole('button', { name: 'Back to title' }).click();
        await assertPhase(page, 'menu');
        await click(page, 'campaign');
        assert.equal(await page.getByText('15 / 15 seals').isVisible(), true);
      }
      for (const key of otherKeys) assert.equal(await storage(page, key), 'fixture bytes ' + key);
      assert.equal(await storage(page, core.SAVE_KEY), classicBytes);
      assert.deepEqual(errors, []);
      console.log('ok ' + label + ' Chapter 2 play, isolation, reload and gate progression');
      const video = page.video();
      if (video) {
        await page.close();
        await video.saveAs(path.join(evidence, 'phone-gate-21-clear.webm'));
      }
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}

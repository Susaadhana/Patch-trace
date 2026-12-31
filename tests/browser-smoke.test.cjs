const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2'
};

let server;
let browser;
let baseUrl;

test('browser boots, completes a five-puzzle round, retries, shares, and navigates', async () => {
  server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const filename = path.resolve(ROOT, relative);
    if (filename !== ROOT && !filename.startsWith(ROOT + path.sep)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    fs.readFile(filename, (error, bytes) => {
      if (error) { res.writeHead(404).end('Not found'); return; }
      res.writeHead(200, { 'content-type': TYPES[path.extname(filename)] || 'application/octet-stream' });
      res.end(bytes);
    });
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}/`;

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await page.emulateMedia({ reducedMotion: 'reduce' });

  const runtimeErrors = [];
  page.on('pageerror', error => runtimeErrors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') runtimeErrors.push(message.text());
  });

  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  assert.equal(await page.locator('#info > div').count(), 4, 'home stats should render');
  assert.equal(await page.locator('.nav .sound').getAttribute('aria-pressed'), 'true', 'sound control should initialize');

  await page.locator('#play').click();
  assert.equal(await page.locator('#warmup').evaluate(dialog => dialog.open), true, 'first play should show the tutorial');
  await page.locator('#warm-skip').click();

  const waitForPuzzle = async () => {
    await page.waitForFunction(() =>
      document.querySelectorAll('#cards .card').length === 4 &&
      document.querySelectorAll('#rows .row').length > 0 &&
      document.querySelector('#count')?.textContent
    );
    await page.waitForFunction(() => {
      const el = document.querySelector('#probe');
      return el && !el.textContent.includes('Connecting');
    });
  };

  const inspectOptions = async () => page.evaluate(() => {
    const rows = [...document.querySelectorAll('#rows .row')].map(row => ({
      input: row.dataset.input.split('').map(Number),
      output: row.dataset.output.split('').map(Number)
    }));
    const options = [...document.querySelectorAll('#cards .card')].map(card => ({
      steps: card.dataset.steps.split(','),
      disabled: card.disabled
    }));
    const fits = options.map((option, index) => ({
      ...option,
      index,
      valid: rows.every(row => window.PT.same(window.PT.apply(option.steps, row.input), row.output))
    }));
    return { rows, options: fits, valid: fits.filter(option => option.valid) };
  });

  const selectAndRun = async (option, level) => {
    const card = page.locator('#cards .card').nth(option.index);
    const isDisabled = await card.isDisabled();
    const states = await page.locator('#cards .card').evaluateAll(cards =>
      cards.map((element, index) => ({ index, name: element.innerText, disabled: element.disabled, steps: element.dataset.steps }))
    );
    assert.equal(isDisabled, false, `level ${level}, option ${option.index} should be available; cards=${JSON.stringify(states)}`);
    await card.click();
    const runButton = page.locator('#acts [data-act="run"]');
    assert.equal(await runButton.isEnabled(), true, 'RUN DIAGNOSTIC should be enabled for any selected patch');
    await runButton.click();
  };

  for (let level = 1; level <= 5; level++) {
    await waitForPuzzle();
    let state = await inspectOptions();

    if (level === 5) {
      await page.locator('#acts [data-act="hint"]').click();
      assert.match(await page.locator('#say').textContent(), /Some bit values are flipped/,
        'the XOR-mask hint must not claim that values are only moved');
    }

    if (level === 1) {
      assert.equal(state.valid.length, 1, 'the first puzzle should have one solution');
      const wrong = state.options.find(option => !option.valid);
      assert.ok(wrong, 'there should be an incorrect patch to test');
      await selectAndRun(wrong, level);
      await page.waitForFunction(() =>
        document.querySelector('.say.bad')?.textContent.includes('Not this one') &&
        [...document.querySelectorAll('#cards .card')].some(card => !card.disabled)
      );
      state = await inspectOptions();
      assert.equal(state.valid.length, 1, 'wrong answer feedback must preserve the puzzle');
    }

    let probes = 0;
    while (state.valid.length > 1 && probes < 3) {
      const suggest = page.locator('#suggest-probe');
      assert.equal(await suggest.isVisible(), true, `level ${level} should offer an informative probe`);
      assert.doesNotMatch(await suggest.textContent(), /[01]{4,}/, 'the suggested signal must not be given away for free');
      const hintsLeft = async () => Number((await page.locator('#acts [data-act="hint"]').textContent()).match(/\d/)[0]);
      const hintsBefore = await hintsLeft();
      await suggest.click();
      assert.equal(await hintsLeft(), hintsBefore - 1, 'a suggested probe should cost one hint');
      assert.equal(await suggest.isVisible(), false, 'the same suggestion must not be charged twice');
      const before = await page.locator('#rows .row').count();
      const probeButton = page.locator('#probe');
      assert.equal(await probeButton.isEnabled(), true, 'suggested input should enable SEND PROBE');
      await probeButton.click();
      await page.waitForFunction(count => document.querySelectorAll('#rows .row').length > count, before);
      state = await inspectOptions();
      probes++;
    }

    assert.equal(state.valid.length, 1, `level ${level} must become uniquely solvable from its evidence`);
    if (level >= 3) {
      assert.match(await page.locator('#benchnote').textContent(), /One patch fits the evidence/,
        'the advanced-level status should use correct singular wording');
    }
    await selectAndRun(state.valid[0], level);
    await page.waitForFunction(() => !!document.querySelector('#acts [data-act="next"]'));
    await page.locator('#acts [data-act="next"]').click();
  }

  assert.equal(await page.locator('#v-results').isVisible(), true, 'a complete five-puzzle round should reach results');
  assert.match(await page.locator('#r-lead').textContent(), /five|glitches|caught|signal/i);

  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.locator('#copy').click();
  await page.waitForFunction(() => document.querySelector('#copy')?.textContent === 'COPIED');
  const shareText = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(shareText.includes('PATCH//TRACE'));
  assert.ok(shareText.includes('PATCH//TRACE'));

  // Same-hash results links must still navigate.
  await page.evaluate(() => history.replaceState({}, '', location.pathname + '#leaderboard'));
  await page.locator('#v-results a[href="#leaderboard"]').click();
  assert.equal(await page.locator('#v-leaderboard').isVisible(), true, 'VIEW LEADERBOARD should work when its hash is already active');

  await page.evaluate(() => history.replaceState({}, '', location.pathname + '#practice'));
  await page.locator('.nav nav a[href="#practice"]').click();
  assert.equal(await page.locator('#v-practice').isVisible(), true, 'Practice Mode should work when its hash is already active');
  assert.match(await page.locator('.lvl[data-level="5"] small').textContent(), /XOR mask combined/);

  await page.evaluate(() => history.replaceState({}, '', location.pathname + '#how-to-play'));
  await page.locator('.nav nav a[href="#how-to-play"]').click();
  assert.equal(await page.locator('#v-how-to-play').isVisible(), true, 'How to Play should open from a same-hash navigation');
  assert.equal(await page.locator('#v-how-to-play .mid').first().textContent(), 'The seven transformations');
  assert.equal(await page.locator('#ops .op').count(), 7);

  await page.evaluate(() => history.replaceState({}, '', location.pathname + '#home'));
  await page.locator('.nav .logo').click();
  assert.equal(await page.locator('#v-home').isVisible(), true, 'Home should work when its hash is already active');
  const spacing = await page.locator('.pitch .tagline-intro').evaluate(el => ({
    introBottom: parseFloat(getComputedStyle(el).marginBottom),
    buttonTop: parseFloat(getComputedStyle(document.querySelector('.pitch .cta')).marginTop)
  }));
  assert.ok(spacing.introBottom >= 20 && spacing.buttonTop >= 18, 'home copy should have breathing room before the primary buttons');

  // An unfinished daily round must not consume the ranked attempt.
  await page.locator('.nav nav [data-act="daily"]').click();
  await waitForPuzzle();
  const attemptKey = await page.evaluate(() => window.PT.daily().key);
  let stored = await page.evaluate(() => JSON.parse(localStorage.getItem('patchtrace.v1')));
  assert.ok(!stored.dailyAttempts.includes(attemptKey), 'starting a daily round must not permanently claim the attempt');
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.nav nav [data-act="daily"]').click();
  await waitForPuzzle();
  stored = await page.evaluate(() => JSON.parse(localStorage.getItem('patchtrace.v1')));
  assert.ok(!stored.dailyAttempts.includes(attemptKey), 'refreshing an unfinished daily round must preserve eligibility');
  // Quit must end the round and close the pause dialog even when #home is already active.
  await page.evaluate(() => history.replaceState({}, '', location.pathname + '#home'));
  await page.locator('#pause').click();
  await page.locator('#menu [data-act="quit"]').click();
  assert.equal(await page.locator('#menu').evaluate(dialog => dialog.open), false, 'quit to home must close the pause menu');
  assert.equal(await page.locator('#v-home').isVisible(), true, 'quit to home must navigate away from the round');
  const storedAfterQuit = await page.evaluate(() => JSON.parse(localStorage.getItem('patchtrace.v1')));
  assert.ok(!storedAfterQuit.dailyAttempts.includes(attemptKey), 'quitting an unfinished daily must not consume the attempt');

  assert.deepEqual(runtimeErrors, [], 'the browser must have no JavaScript runtime or console errors');
  await context.close();
});

test.after(async () => {
  if (browser) await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
});

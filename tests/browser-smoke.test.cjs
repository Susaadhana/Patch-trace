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
      await suggest.click();
      const before = await page.locator('#rows .row').count();
      const probeButton = page.locator('#probe');
      assert.equal(await probeButton.isEnabled(), true, 'suggested input should enable SEND PROBE');
      await probeButton.click();
      await page.waitForFunction(count => document.querySelectorAll('#rows .row').length > count, before);
      state = await inspectOptions();
      probes++;
    }

    assert.equal(state.valid.length, 1, `level ${level} must become uniquely solvable from its evidence`);
    await selectAndRun(state.valid[0], level);
    await page.waitForFunction(() => !!document.querySelector('#acts [data-act="next"]'));
    await page.locator('#acts [data-act="next"]').click();
  }

  assert.equal(await page.locator('#v-results').isVisible(), true, 'a complete five-puzzle round should reach results');
  assert.match(await page.locator('#r-lead').textContent(), /five|glitches|caught|signal/i);

  // Same-hash results links must still navigate.
  await page.evaluate(() => history.replaceState({}, '', location.pathname + '#leaderboard'));
  await page.locator('#v-results a[href="#leaderboard"]').click();
  assert.equal(await page.locator('#v-leaderboard').isVisible(), true, 'VIEW LEADERBOARD should work when its hash is already active');

  // The daily lock is stored before play, independent of the chosen alias.
  await page.locator('.nav nav [data-act="daily"]').click();
  await waitForPuzzle();
  const attemptKey = await page.evaluate(() => window.PT.daily().key);
  let stored = await page.evaluate(() => JSON.parse(localStorage.getItem('patchtrace.v1')));
  assert.ok(stored.dailyAttempts.includes(attemptKey), 'starting Daily Glitch should persist its one-attempt claim');
  await page.evaluate(() => {
    const value = JSON.parse(localStorage.getItem('patchtrace.v1'));
    value.name = 'ALIAS-SWAP';
    localStorage.setItem('patchtrace.v1', JSON.stringify(value));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.nav nav [data-act="daily"]').click();
  await page.waitForFunction(() => document.querySelector('#toast')?.classList.contains('on'));
  assert.match(await page.locator('#toast').textContent(), /first run today|replay/i, 'changing nickname or restarting must not grant another ranked daily attempt');

  assert.deepEqual(runtimeErrors, [], 'the browser must have no JavaScript runtime or console errors');
  await context.close();
});

test.after(async () => {
  if (browser) await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
});

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
global.window = global;
require('../js/engine.js');
require('../js/art.js');
const PT = globalThis.PT;

test('all seven primitive transformations preserve unique bit destinations', () => {
  assert.equal(Object.keys(PT.PRIMS).length, 7);
  for (const n of [4, 6, 8]) {
    for (const [id, primitive] of Object.entries(PT.PRIMS)) {
      const destinations = Array.from({ length: n }, (_, i) => primitive.map(i, n));
      assert.equal(new Set(destinations).size, n, `${id} should map every bit to a unique position for ${n} bits`);
      assert.deepEqual([...destinations].sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i));
    }
  }
});

test('swap-halves exchanges the first and second half of a signal', () => {
  assert.deepEqual(PT.apply(['half'], [1, 0, 0, 1]), [0, 1, 1, 0]);
  assert.deepEqual(PT.apply(['half'], [1, 0, 1, 1, 0, 0]), [1, 0, 0, 1, 0, 1]);
});

test('XOR mask flips alternating positions without moving bits', () => {
  assert.deepEqual(PT.apply(['msk'], [1, 0, 0, 1]), [0, 0, 1, 1]);
  assert.deepEqual(PT.apply(['msk'], [0, 1, 1, 0, 0, 1]), [1, 1, 0, 0, 1, 1]);
  assert.deepEqual(PT.apply(['rev', 'msk'], [1, 0, 0, 0]), [1, 0, 1, 1]);
});

test('daily challenge key and number are deterministic and timezone independent', () => {
  const lateUtc = PT.daily(new Date('2026-12-31T23:59:59Z'));
  const nextUtc = PT.daily(new Date('2027-01-01T00:00:00Z'));
  assert.deepEqual({ key: lateUtc.key, number: lateUtc.number }, { key: '2026-12-31', number: 2 });
  assert.deepEqual({ key: nextUtc.key, number: nextUtc.number }, { key: '2027-01-01', number: 3 });
});

test('daily puzzle rounds are reproducible from the same seed', () => {
  const a = PT.makeRound('daily 2026-12-31');
  const b = PT.makeRound('daily 2026-12-31');
  assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
});

test('rounds have four distinct patches and every puzzle becomes uniquely solvable', () => {
  const seeds = [
    'daily 2026-12-31', 'smoke-a', 'smoke-b',
    ...Array.from({ length: 100 }, (_, i) => `stress-${i}`)
  ];
  for (const seed of seeds) {
    const round = PT.makeRound(seed);
    assert.equal(round.length, 5);
    for (const puzzle of round) {
      assert.equal(puzzle.options.length, 4, `${seed}: level ${puzzle.level} has four options`);
      const signatures = puzzle.options.map(option => PT.signature(option.steps, puzzle.bits));
      assert.equal(new Set(signatures).size, 4, `${seed}: level ${puzzle.level} options are distinct`);
      assert.ok(puzzle.traces.every(trace => PT.same(PT.apply(puzzle.answer.steps, trace.input), trace.output)));

      const fits = evidence => puzzle.options.filter(option =>
        evidence.every(trace => PT.same(PT.apply(option.steps, trace.input), trace.output))
      );
      const initiallyValid = fits(puzzle.traces);
      assert.ok(initiallyValid.some(option => option.id === puzzle.answer.id));
      if (puzzle.level <= 2) {
        assert.equal(initiallyValid.length, 1, `${seed}: beginner level ${puzzle.level} should be solvable from the visible clues`);
        assert.equal(puzzle.probePlan.length, 0);
      } else {
        assert.ok(initiallyValid.length > 1, `${seed}: advanced level ${puzzle.level} should require investigation`);
        assert.ok(puzzle.probePlan.length >= 1 && puzzle.probePlan.length <= 3);
        assert.equal(puzzle.minProbes, puzzle.probePlan.length);
        const evidence = [...puzzle.traces];
        for (const input of puzzle.probePlan) {
          evidence.push({ input, output: PT.apply(puzzle.answer.steps, input) });
          const remaining = fits(evidence);
          assert.ok(remaining.some(option => option.id === puzzle.answer.id));
        }
        const finalOptions = fits(evidence);
        assert.equal(finalOptions.length, 1, `${seed}: level ${puzzle.level} should be uniquely solvable after its planned probes`);
        assert.equal(finalOptions[0].id, puzzle.answer.id);
      }
    }
  }
});

test('the first system only offers single transformations', () => {
  for (let i = 0; i < 500; i++) {
    const seed = `first-${i}`;
    for (const puzzle of [PT.makeRound(seed)[0], ...PT.makeRound(seed, 1)]) {
      assert.ok(puzzle.options.every(option => option.steps.length === 1), `${seed}: level 1 must not offer combined patches`);
    }
  }
});

test('scoring applies difficulty, time, streak and costs with a floor', () => {
  const quick = PT.score({ level: 5, secondsLeft: 10, wrong: 0, hints: 0, streak: 3 });
  assert.equal(quick.base, 350);
  assert.equal(quick.time, 20);
  assert.equal(quick.streak, 50);
  assert.equal(quick.total, 420);
  const penalized = PT.score({ level: 1, secondsLeft: 0, wrong: 3, hints: 3, streak: 0 });
  assert.equal(penalized.total, PT.RULES.minimum);
});

test('XOR wire diagrams mark exactly the lanes whose values are flipped', () => {
  const xorSvg = global.Art.wires(['msk'], 4, 120, 64, 5);
  const flipSvg = global.Art.wires(['not'], 4, 120, 64, 5);
  assert.equal(xorSvg.split('<circle').length - 1, 2);
  assert.equal(flipSvg.split('<circle').length - 1, 4);
});

test('offline cache clones the response before opening the asynchronous cache', () => {
  const worker = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  const cloneAt = worker.indexOf('const copy = response.clone();');
  const openAt = worker.indexOf('caches.open(CACHE).then(cache => cache.put(event.request, copy))');
  assert.ok(cloneAt >= 0 && openAt > cloneAt, 'clone must happen before the asynchronous caches.open call');
});

test('UI copy describes seven transformations and the XOR practice level accurately', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
  assert.match(html, /The seven transformations/);
  assert.match(app, /An XOR mask combined with another rule, 8 bits/);
  assert.ok(app.includes('function useSuggestedProbe('));
  assert.match(app, /suggest: useSuggestedProbe/);
});

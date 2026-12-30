const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/engine.js');
const PT = globalThis.PT;

test('the six primitive transformations are bijections for every supported signal size', () => {
  assert.equal(Object.keys(PT.PRIMS).length, 6);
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

test('generated rounds contain five four-choice puzzles with one provably correct patch', () => {
  const seeds = ['daily 2026-12-31', 'smoke-a', 'smoke-b', ...Array.from({ length: 10 }, (_, i) => `stress-${i}`)];
  for (const seed of seeds) {
    const round = PT.makeRound(seed);
    assert.equal(round.length, 5);
    for (const puzzle of round) {
      assert.equal(puzzle.options.length, 4, `${seed}: level ${puzzle.level} should have four choices`);
      const signatures = puzzle.options.map(option => PT.signature(option.steps, puzzle.bits));
      assert.equal(new Set(signatures).size, 4, `${seed}: level ${puzzle.level} should not repeat choices`);
      assert.ok(puzzle.traces.every(trace => PT.same(PT.apply(puzzle.answer.steps, trace.input), trace.output)));
      const validOptions = puzzle.options.filter(option => puzzle.traces.every(trace => PT.same(PT.apply(option.steps, trace.input), trace.output)));
      assert.equal(validOptions.length, 1, `${seed}: level ${puzzle.level} should have exactly one valid answer`);
      assert.equal(validOptions[0].id, puzzle.answer.id);
      const firstTraceFits = puzzle.options.filter(option => PT.same(PT.apply(option.steps, puzzle.traces[0].input), puzzle.traces[0].output));
      assert.ok(firstTraceFits.length > 1, `${seed}: level ${puzzle.level} first trace should leave a plausible decoy`);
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

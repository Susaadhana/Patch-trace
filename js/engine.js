/* PATCH//TRACE puzzle engine. Pure logic, no DOM. Exposes window.PT.
   A transformation is a list of steps. Each step moves bits (map) and may flip them (inv). */
(() => {
  const PRIMS = {
    rev: { name: 'Reverse',      desc: 'Reads the signal back to front', short: 'reverse it', map: (i, n) => n - 1 - i },
    rol: { name: 'Rotate left',  desc: 'Every bit moves one place left, first wraps to last', short: 'rotate it left', map: (i, n) => (i - 1 + n) % n },
    ror: { name: 'Rotate right', desc: 'Every bit moves one place right, last wraps to first', short: 'rotate it right', map: (i, n) => (i + 1) % n },
    swp: { name: 'Swap pairs',   desc: 'Neighbours trade places, two by two', short: 'swap its pairs', map: i => i ^ 1 },
    not:  { name: 'Flip bits',   desc: 'Every 0 becomes 1, every 1 becomes 0', short: 'flip its bits', map: i => i, inv: true },
    half: { name: 'Swap halves', desc: 'The first half trades places with the second half', short: 'swap its halves', map: (i, n) => (i + n / 2) % n },
  };

  /* One entry per puzzle in a round. Tune difficulty here. */
  const LEVELS = [
    { system: 'Door lock',    glitch: 'Nib',  bits: 4, rows: 3, answer: 'single', decoyCombos: 0, seconds: 60 },
    { system: 'Tram signal',  glitch: 'Tuft', bits: 6, rows: 3, answer: 'single', decoyCombos: 0, seconds: 75 },
    { system: 'Weather buoy', glitch: 'Fizz', bits: 6, rows: 3, answer: 'single', decoyCombos: 2, seconds: 90 },
    { system: 'Radio mast',   glitch: 'Mox',  bits: 6, rows: 3, answer: 'flip',   decoyCombos: 2, seconds: 105 },
    { system: 'Satellite',    glitch: 'Grub', bits: 8, rows: 4, answer: 'combo',  decoyCombos: 2, seconds: 120 },
  ];

  const RULES = { tries: 3, hints: 3, probes: 3, hintCost: 40, wrongCost: 50, streakBonus: 25, perSecond: 2, minimum: 50 };
  const basePoints = level => 100 + 50 * level;

  /* Where does each input bit end up, and is it flipped? */
  function route(steps, n) {
    return Array.from({ length: n }, (_, i) => {
      let at = i, inv = false;
      for (const s of steps) { at = PRIMS[s].map(at, n); if (PRIMS[s].inv) inv = !inv; }
      return { at, inv };
    });
  }
  function apply(steps, bits) {
    const out = [];
    route(steps, bits.length).forEach((r, i) => { out[r.at] = r.inv ? 1 - bits[i] : bits[i]; });
    return out;
  }
  const signature = (steps, n) => route(steps, n).map(r => r.at + (r.inv ? '!' : '')).join();

  function describe(steps) {
    return steps.length === 1
      ? { id: steps[0], steps, name: PRIMS[steps[0]].name, desc: PRIMS[steps[0]].desc }
      : { id: steps.join('+'), steps, combo: true,
          name: steps.map(s => PRIMS[s].name).join(' + '),
          desc: 'Combined: ' + steps.map(s => PRIMS[s].short).join(', then ') };
  }
  const singles = () => Object.keys(PRIMS).map(k => describe([k]));
  function combos(n) {
    const seen = new Set(singles().map(o => signature(o.steps, n)));
    seen.add(signature([], n));
    const out = [];
    for (const a of ['rev', 'rol', 'ror', 'swp', 'half']) for (const b of Object.keys(PRIMS)) {
      if (a === b) continue;
      const sig = signature([a, b], n);
      if (!seen.has(sig)) { seen.add(sig); out.push(describe([a, b])); }
    }
    return out;
  }

  function seeded(text) {
    let h = 2166136261;
    for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return () => {
      h = (h + 0x6D2B79F5) | 0;
      let t = Math.imul(h ^ (h >>> 15), 1 | h);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(list, rand) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const same = (a, b) => a.join('') === b.join('');

  function makePuzzle(level, rand, used = new Set()) {
    const cfg = LEVELS[level - 1], n = cfg.bits;
    const one = singles(), two = combos(n);
    const pool = cfg.answer === 'single' ? one : cfg.answer === 'flip' ? two.filter(o => o.steps.includes('not')) : two;
    const fresh = pool.filter(o => !used.has(o.id));
    const answer = shuffle(fresh.length ? fresh : pool, rand)[0];
    used.add(answer.id);

    /* Decoys that share a step with the answer come first, so they are tempting. */
    const near = list => {
      const l = shuffle(list.filter(o => o.id !== answer.id), rand), kin = o => o.steps.some(s => answer.steps.includes(s));
      return [...l.filter(kin), ...l.filter(o => !kin(o))];
    };
    const options = shuffle([answer, ...near(two).slice(0, cfg.decoyCombos), ...near(one).slice(0, 3 - cfg.decoyCombos)], rand);
    const decoys = options.filter(o => o !== answer);

    /*
     * Build traces from the finite signal space instead of hoping random samples
     * produce a useful set. The first trace must leave at least one decoy plausible;
     * the remaining traces must collectively eliminate every decoy.
     */
    const candidates = [];
    for (let mask = 1; mask < (1 << n) - 1; mask++) {
      const input = Array.from({ length: n }, (_, i) => (mask >> (n - 1 - i)) & 1);
      const output = apply(answer.steps, input);
      candidates.push({ input, output, fits: decoys.filter(d => same(apply(d.steps, input), output)) });
    }
    const tracePool = shuffle(candidates, rand).sort((a, b) => b.fits.length - a.fits.length);
    let selected = null;
    for (const first of tracePool.filter(candidate => candidate.fits.length > 0)) {
      const rows = [first], usedInputs = new Set([first.input.join('')]);
      const remaining = new Set(first.fits);
      while (remaining.size && rows.length < cfg.rows) {
        const next = tracePool
          .filter(candidate => !usedInputs.has(candidate.input.join('')))
          .map(candidate => ({ candidate, eliminates: [...remaining].filter(decoy => !candidate.fits.includes(decoy)).length }))
          .sort((a, b) => b.eliminates - a.eliminates)[0];
        if (!next || next.eliminates === 0) break;
        rows.push(next.candidate);
        usedInputs.add(next.candidate.input.join(''));
        for (const decoy of [...remaining]) if (!next.candidate.fits.includes(decoy)) remaining.delete(decoy);
      }
      if (remaining.size) continue;
      for (const candidate of tracePool) {
        if (rows.length >= cfg.rows) break;
        const key = candidate.input.join('');
        if (!usedInputs.has(key)) { rows.push(candidate); usedInputs.add(key); }
      }
      selected = rows;
      break;
    }
    if (!selected || selected.length !== cfg.rows) throw new Error(`Could not construct an unambiguous trace set for level ${level}`);
    return { level, ...cfg, options, answer, traces: selected.map(({ input, output }) => ({ input, output })) };
  }

  function makeRound(seed, level = 0) {
    const rand = seeded(seed), used = new Set();
    return Array.from({ length: 5 }, (_, i) => makePuzzle(level || i + 1, rand, used));
  }

  function score({ level, secondsLeft, wrong, hints, streak }) {
    const parts = {
      base: basePoints(level),
      time: Math.floor(secondsLeft) * RULES.perSecond,
      streak: Math.max(0, streak - 1) * RULES.streakBonus,
      cost: wrong * RULES.wrongCost + hints * RULES.hintCost,
    };
    parts.total = Math.max(RULES.minimum, parts.base + parts.time + parts.streak - parts.cost);
    return parts;
  }

  /* UTC keeps the daily puzzle identical for players in every timezone. */
  const FIRST_DAY = Date.UTC(2026, 11, 30);
  function daily(now = new Date()) {
    const y = now.getUTCFullYear(), m = now.getUTCMonth(), d = now.getUTCDate();
    const p = x => String(x).padStart(2, '0');
    return {
      key: `${y}-${p(m + 1)}-${p(d)}`,
      number: Math.max(1, Math.floor((Date.UTC(y, m, d) - FIRST_DAY) / 864e5) + 1),
    };
  }

  globalThis.PT = { PRIMS, LEVELS, RULES, basePoints, route, apply, signature, describe, singles, combos, makePuzzle, makeRound, score, daily, same };
})();

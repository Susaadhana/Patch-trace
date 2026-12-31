/* PATCH//TRACE puzzle engine. Pure logic, no DOM. Exposes window.PT.
   A transformation is a list of steps. Each step moves bits and may flip them. */
(() => {
  const PRIMS = {
    rev:  { name: 'Reverse', desc: 'Reads the signal back to front', short: 'reverse it', map: (i, n) => n - 1 - i },
    rol:  { name: 'Rotate left', desc: 'Every bit moves one place left, first wraps to last', short: 'rotate it left', map: (i, n) => (i - 1 + n) % n },
    ror:  { name: 'Rotate right', desc: 'Every bit moves one place right, last wraps to first', short: 'rotate it right', map: (i, n) => (i + 1) % n },
    swp:  { name: 'Swap pairs', desc: 'Neighbours trade places, two by two', short: 'swap its pairs', map: i => i ^ 1 },
    not:  { name: 'Flip bits', desc: 'Every 0 becomes 1 and every 1 becomes 0', short: 'flip its bits', map: i => i, inv: true },
    half: { name: 'Swap halves', desc: 'The first half trades places with the second half', short: 'swap its halves', map: (i, n) => (i + n / 2) % n },
    msk:  { name: 'XOR mask 1010…', desc: 'XORs the signal with an alternating 1010… mask', short: 'XOR it with 1010…', map: i => i, flip: i => i % 2 === 0 },
  };

  /* One entry per puzzle in a round. Harder levels deliberately reveal less. */
  const LEVELS = [
    { system: 'Door lock',    glitch: 'Nib',  bits: 4, rows: 3, minProbes: 0, answer: 'single', decoyCombos: 0, seconds: 60 },
    { system: 'Tram signal',  glitch: 'Tuft', bits: 6, rows: 3, minProbes: 0, answer: 'single', decoyCombos: 0, seconds: 75 },
    { system: 'Weather buoy', glitch: 'Fizz', bits: 6, rows: 2, minProbes: 1, answer: 'single', decoyCombos: 2, seconds: 90 },
    { system: 'Radio mast',   glitch: 'Mox',  bits: 6, rows: 2, minProbes: 1, answer: 'flip',   decoyCombos: 2, seconds: 105 },
    { system: 'Satellite',    glitch: 'Grub', bits: 8, rows: 1, minProbes: 2, answer: 'mask',   decoyCombos: 2, seconds: 120 },
  ];

  const RULES = { tries: 3, hints: 3, probes: 3, hintCost: 40, wrongCost: 50, streakBonus: 25, perSecond: 2, minimum: 50 };
  const basePoints = level => 100 + 50 * level;

  /* Track each bit's destination and whether its value has been flipped. */
  function route(steps, n) {
    return Array.from({ length: n }, (_, i) => {
      let at = i, inv = false;
      for (const s of steps) {
        const primitive = PRIMS[s];
        if (primitive.inv || (primitive.flip && primitive.flip(at, n))) inv = !inv;
        at = primitive.map(at, n);
      }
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
    for (const a of ['rev', 'rol', 'ror', 'swp', 'half', 'msk']) for (const b of Object.keys(PRIMS)) {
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
    const allSingles = singles(), allCombos = combos(n);
    const one = level === 5 ? allSingles : allSingles.filter(o => !o.steps.includes('msk'));
    const two = level === 5 ? allCombos : allCombos.filter(o => !o.steps.includes('msk'));
    const pool = cfg.answer === 'single' ? one
      : cfg.answer === 'flip' ? two.filter(o => o.steps.includes('not'))
      : cfg.answer === 'mask' ? allCombos.filter(o => o.steps.includes('msk'))
      : two;
    const fresh = pool.filter(o => !used.has(o.id));
    const answer = shuffle(fresh.length ? fresh : pool, rand)[0];
    used.add(answer.id);

    /*
     * Decoys must be genuinely plausible: each has at least one signal input
     * on which it agrees with the answer. This guarantees an ambiguous starter
     * trace can be constructed even for the XOR-mask finale.
     */
    const signalSpace = [];
    for (let mask = 1; mask < (1 << n) - 1; mask++) {
      signalSpace.push(Array.from({ length: n }, (_, i) => (mask >> (n - 1 - i)) & 1));
    }
    /* The first system only offers single moves, so new players never meet a
       combined patch before they have solved a simple one. */
    const allOptions = (level === 1 ? one : [...two, ...one]).filter((option, index, list) =>
      list.findIndex(other => signature(other.steps, n) === signature(option.steps, n)) === index
    );
    const plausible = allOptions.filter(option => option.id !== answer.id &&
      signalSpace.some(input => same(apply(option.steps, input), apply(answer.steps, input)))
    );
    const near = list => {
      const l = shuffle(list, rand), kin = o => o.steps.some(s => answer.steps.includes(s));
      return [...l.filter(kin), ...l.filter(o => !kin(o))];
    };
    const preferred = near(plausible);
    const options = shuffle([answer, ...preferred.slice(0, 3)], rand);
    if (options.length !== 4) throw new Error('Could not create four plausible patches for level ' + level);
    const decoys = options.filter(o => o !== answer);

    /* Candidate probes are non-uniform signals. A probe reports the real output. */
    const candidates = [];
    for (let mask = 1; mask < (1 << n) - 1; mask++) {
      const input = Array.from({ length: n }, (_, i) => (mask >> (n - 1 - i)) & 1);
      const output = apply(answer.steps, input);
      candidates.push({ input, output, fits: decoys.filter(d => same(apply(d.steps, input), output)) });
    }
    const tracePool = shuffle(candidates, rand).sort((a, b) => b.fits.length - a.fits.length);
    let selected = null;

    if (cfg.minProbes > 0) {
      /*
       * Advanced levels show only clues that narrow the field but never solve it.
       * The remaining plausible decoy(s) make at least one real probe necessary.
       */
      const rows = [], usedInputs = new Set();
      let remaining = new Set(decoys);
      while (rows.length < cfg.rows) {
        const choices = tracePool
          .filter(candidate => !usedInputs.has(candidate.input.join('')))
          .map(candidate => ({ candidate, stillFits: [...remaining].filter(decoy => candidate.fits.includes(decoy)) }))
          .filter(choice => choice.stillFits.length > 0)
          .sort((a, b) => a.stillFits.length - b.stillFits.length);
        if (!choices.length) break;
        const bestCount = choices[0].stillFits.length;
        const best = choices.filter(choice => choice.stillFits.length === bestCount);
        const choice = best[Math.floor(rand() * best.length)];
        rows.push(choice.candidate);
        usedInputs.add(choice.candidate.input.join(''));
        remaining = new Set(choice.stillFits);
      }
      selected = rows;
    } else {
      /*
       * Beginner levels show enough traces to prove one answer. The first clue
       * still keeps a decoy plausible, teaching players to compare examples.
       */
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
    }
    if (!selected || !selected.length) throw new Error('Could not construct traces for level ' + level);

    const traces = selected.map(({ input, output }) => ({ input, output }));
    const stillPossible = decoys.filter(option => traces.every(trace =>
      same(apply(option.steps, trace.input), trace.output)
    ));

    /* Find a short, deterministic set of player-chosen signals that separates
       the answer from every remaining decoy. There are at most three decoys. */
    const probeMasks = new Map();
    for (let mask = 1; mask < (1 << n) - 1; mask++) {
      const input = Array.from({ length: n }, (_, i) => (mask >> (n - 1 - i)) & 1);
      const output = apply(answer.steps, input);
      let coverage = 0;
      stillPossible.forEach((decoy, i) => {
        if (!same(apply(decoy.steps, input), output)) coverage |= (1 << i);
      });
      if (coverage && !probeMasks.has(coverage)) probeMasks.set(coverage, input);
    }
    const full = (1 << stillPossible.length) - 1;
    let probePlan = [];
    if (full) {
      const groups = [...probeMasks.entries()];
      outer: for (let count = 1; count <= Math.min(3, stillPossible.length); count++) {
        const chosen = [];
        function search(at, covered) {
          if (chosen.length === count) {
            if (covered === full) { probePlan = chosen.map(entry => entry[1]); return true; }
            return false;
          }
          for (let i = at; i < groups.length; i++) {
            chosen.push(groups[i]);
            if (search(i + 1, covered | groups[i][0])) return true;
            chosen.pop();
          }
          return false;
        }
        if (search(0, 0)) break outer;
      }
    }
    if (cfg.minProbes > 0 && !probePlan.length) {
      throw new Error('Could not create an informative probe for level ' + level);
    }
    if (cfg.minProbes > 0 && !probePlan.length) {
      throw new Error('Could not find an informative probe sequence for level ' + level);
    }
    /* The minimum is the number of real, information-bearing probes needed
       to remove every remaining decoy, never a padded or redundant count. */
    const minProbes = cfg.minProbes > 0 ? probePlan.length : 0;
    return { level, ...cfg, minProbes, options, answer, traces, probePlan };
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
      key: y + '-' + p(m + 1) + '-' + p(d),
      number: Math.max(1, Math.floor((Date.UTC(y, m, d) - FIRST_DAY) / 864e5) + 1),
    };
  }

  globalThis.PT = { PRIMS, LEVELS, RULES, basePoints, route, apply, signature, describe, singles, combos, makePuzzle, makeRound, score, daily, same };
})();

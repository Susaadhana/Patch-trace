/* Tiny synth: every sound is generated, so there are no audio files to load. */
(() => {
  let ctx, on = true;
  const note = (f, at = 0, len = .12, type = 'triangle', vol = .09, to = f) => {
    if (!on) return;
    try {
      ctx ??= new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
      o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + len);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len);
    } catch {}
  };
  const run = (list, gap, ...rest) => list.forEach((f, i) => note(f, i * gap, ...rest));
  window.Sound = {
    set on(v) { on = v; }, get on() { return on; },
    tap: () => note(520, 0, .05, 'square', .03),
    pick: () => run([440, 660], .05, .08),
    start: () => run([220, 330, 440, 660], .06, .14),
    probe: () => { note(300, 0, .25, 'sawtooth', .04, 900); note(700, .35, .2, 'triangle', .07, 420); },
    ok: i => note(520 * 1.125 ** i, 0, .12),
    win: () => run([523, 659, 784, 1047, 1319], .07, .22),
    wrong: () => run([260, 205], .12, .2, 'triangle', .1),
    hint: () => run([880, 740], .09, .15, 'sine', .07),
    tick: () => note(900, 0, .04, 'sine', .05),
    lost: () => run([392, 330, 262], .14, .25),
    end: () => run([392, 523, 659, 784, 659, 784, 1047], .1, .28),
  };
})();

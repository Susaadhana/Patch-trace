/* PATCH//TRACE interface: views, round flow, animation, local records. */
{
const $ = id => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion:reduce)');
const wait = ms => new Promise(r => setTimeout(r, still.matches ? Math.min(ms, 60) : ms));
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const fmt = n => Math.round(n).toLocaleString('en');
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const { LEVELS, RULES } = PT;

/* ---------- Local records ---------- */
const KEY = 'patchtrace.v1';
const store = { name: '', sound: true, best: 0, runs: [], tutorialSeen: false };
try { Object.assign(store, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch {}
if (!Array.isArray(store.runs)) store.runs = [];
if (!Array.isArray(store.dailyAttempts)) store.dailyAttempts = [];
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch {} };
const DAILY_SAVE = 'patchtrace.daily.inprogress';
function persistDaily() {
  if (!round || round.mode !== 'daily' || !P || P.phase === 'done' || !round.ranked) return;
  try { localStorage.setItem(DAILY_SAVE, JSON.stringify({ day: round.day.key, round, puzzle: { ...P, out: [...P.out] } })); } catch {}
}
function clearDailySave() { try { localStorage.removeItem(DAILY_SAVE); } catch {} }
function readDailySave(day) { try { const s = JSON.parse(localStorage.getItem(DAILY_SAVE) || 'null'); return s?.day === day ? s : null; } catch { return null; } }
const me = () => store.name || 'Player 1';
const dailyRun = () => store.runs.find(r => r.mode === 'daily' && r.day === PT.daily().key);
const hasDailyAttempt = day => store.dailyAttempts.includes(day) ||
  store.runs.some(r => r.mode === 'daily' && r.day === day);
const rank = (a, b) => b.score - a.score || b.acc - a.acc || a.time - b.time;

/* ---------- Particles ---------- */
const fx = $('fx'), g = fx.getContext('2d'), sparks = [];
let motes = [], fxOn = false;
function sizeFx() {
  const d = Math.min(devicePixelRatio || 1, 2);
  fx.width = innerWidth * d; fx.height = innerHeight * d; g.setTransform(d, 0, 0, d, 0, 0);
  motes = still.matches ? [] : Array.from({ length: Math.min(34, innerWidth / 34) }, () => ({ x: Math.random() * innerWidth, y: Math.random() * innerHeight, s: 1.5 + Math.random() * 2.5, v: 4 + Math.random() * 10 }));
}
function burst(x, y, n = 60, colors = ['#c4ff3e', '#3ce7ff', '#a68bff', '#f1f4ff'], power = 420) {
  if (still.matches) return;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 7, v = power * (.25 + Math.random() * .75);
    sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 160, s: 4 + Math.random() * 7, c: colors[i % colors.length], t: 0, l: .7 + Math.random() * .8 });
  }
}
let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (document.hidden) return;
  if (sparks.length || motes.length || fxOn) {
    g.clearRect(0, 0, innerWidth, innerHeight);
    g.fillStyle = '#6f86ff55';
    for (const m of motes) { m.y -= m.v * dt; if (m.y < -5) m.y = innerHeight + 5; g.fillRect(m.x, m.y, m.s, m.s); }
    for (let i = sparks.length; i--;) {
      const p = sparks[i]; p.t += dt; if (p.t > p.l) { sparks.splice(i, 1); continue; }
      p.vy += 700 * dt; p.vx *= .985; p.x += p.vx * dt; p.y += p.vy * dt;
      g.globalAlpha = Math.min(1, (p.l - p.t) * 3); g.fillStyle = p.c; g.fillRect(p.x, p.y, p.s, p.s);
    }
    g.globalAlpha = 1; fxOn = sparks.length > 0;
  }
  if (view === 'home') drawBoard(now, dt);
}
addEventListener('resize', sizeFx);

/* ---------- Home board ---------- */
$('board').innerHTML = Art.board();
const boardEl = $('board'), scope = $('scope');
const ins = [...boardEl.querySelectorAll('.ins path')], outs = [...boardEl.querySelectorAll('.outs .base')];
const tokens = [];
for (let i = 0; i < 14; i++) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'g'), inbound = i < 4;
  const path = inbound ? ins[i % 3] : outs[i % 5];
  el.setAttribute('class', inbound ? 'i' : 'o');
  el.innerHTML = '<rect x="-14" y="-14" width="28" height="28" rx="7"/><text y="6"></text>';
  $('bits').append(el);
  const k = { el, path, inbound, len: path.getTotalLength(), t: (i * .37) % 1, sp: inbound ? .24 : .42 + (i % 3) * .06, txt: el.lastChild };
  k.txt.textContent = i % 2; tokens.push(k);
}
const charged = () => document.body.classList.contains('charge');
let scopeAt = 0;
function drawBoard(now, dt) {
  if (still.matches) dt = 0;
  for (const k of tokens) {
    k.t += k.sp * dt; if (k.t > 1) { k.t = 0; k.txt.textContent = Math.random() < .5 ? 0 : 1; }
    const p = k.path.getPointAtLength(k.t * k.len), j = !k.inbound && !charged() && Math.random() < .12 ? (Math.random() - .5) * 14 : 0;
    k.el.setAttribute('transform', `translate(${p.x + j} ${p.y})`);
  }
  if (now - scopeAt > (charged() ? 60 : 110) && !(still.matches && scopeAt)) {
    scopeAt = now; const pts = []; let up = false;
    for (let x = 224; x < 376; x += 19) {
      up = charged() ? Math.floor((x + now / 12) / 38) % 2 : Math.random() < .5;
      const y = (up ? 332 : 352) + (charged() ? 0 : (Math.random() - .5) * 10);
      pts.push(`${x},${y}`, `${x + 19},${y}`);
    }
    scope.setAttribute('points', pts.join(' '));
  }
}
const lookAt = e => document.querySelectorAll('.view:not([hidden]) .glitch').forEach(s => {
  const r = s.getBoundingClientRect(), dx = e.clientX - r.x - r.width / 2, dy = e.clientY - r.y - r.height / 2, d = Math.hypot(dx, dy) || 1, m = Math.min(1, d / 60) * .5;
  s.querySelectorAll('.pupil').forEach(p => p.style.transform = `translate(${dx / d * m}px,${dy / d * m}px)`);
});
addEventListener('pointermove', lookAt, { passive: true });
/* The board calms down and turns lime while PLAY NOW is under your finger. */
for (const [on, off] of [['pointerenter', 'pointerleave'], ['focus', 'blur']]) {
  $('play').addEventListener(on, () => document.body.classList.add('charge'));
  $('play').addEventListener(off, () => document.body.classList.remove('charge'));
}
let poked = 0;
function poke() {
  poked++; Sound.probe(); $('chipbug').innerHTML = Art.bug(poked);
  const r = $('chip').getBoundingClientRect(); burst(r.x + r.width / 2, r.y + r.height / 2, 24, ['#ff7a66', '#a68bff'], 260);
  if (!still.matches) $('chipbug').firstChild.animate([{ transform: 'scale(.6,1.3)' }, { transform: 'scale(1.25,.8)' }, { transform: 'none' }], 350);
}
$('chip').addEventListener('click', poke);
$('chip').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); poke(); } });

function renderHome() {
  const d = PT.daily(), run = dailyRun(), attempted = hasDailyAttempt(d.key), inProgress = !!readDailySave(d.key);
  const secs = LEVELS.reduce((s, l) => s + l.seconds, 0);
  $('info').innerHTML = [
    ['Daily challenge', `#${d.number}`, run ? `<span class="done">Restored today: ${fmt(run.score)} points</span>` : attempted ? '<span class="done">Attempt completed today</span>' : inProgress ? '<span class="live">Challenge in progress · resume available</span>' : '<span class="live">Not played yet today</span>'],
    ['Puzzles', '5', 'They get harder'],
    ['Time budget', clock(secs), 'Across all five traces'],
    ['Personal best', store.best ? fmt(store.best) : 'None yet', store.best ? 'Can you top it?' : 'Set one this round'],
  ].map(([a, b, c]) => `<div><dt>${a}</dt><dd>${b}<small>${c}</small></dd></div>`).join('');
}

/* ---------- Views ---------- */
const MENU = { home: renderHome, practice: renderPractice, leaderboard: renderRanks, 'how-to-play': renderHow };
let view = 'home', round = null, P = null;
function show(name) {
  view = name; document.body.dataset.view = name; document.body.classList.remove('charge');
  document.querySelectorAll('.view').forEach(v => v.hidden = v.id !== 'v-' + name);
  document.querySelectorAll('.nav nav a').forEach(a => a.hash === '#' + name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  scrollTo(0, 0); MENU[name]?.();
}
function go() {
  const name = location.hash.slice(1) || 'home';
  if (name === 'main') return;
  round = null; if ($('menu').open) $('menu').close();
  show(MENU[name] ? name : 'home');
}
addEventListener('hashchange', go);
const goHash = name => {
  if (location.hash === '#' + name) go();
  else location.hash = name;
};
/* Same-hash links do not fire hashchange. Make results navigation work even
   when a round was launched from the destination page. */
document.addEventListener('click', e => {
  const link = e.target.closest('a[href^="#"]');
  if (!link || link.hash !== location.hash) return;
  const target = link.hash.slice(1);
  if (MENU[target]) { e.preventDefault(); show(target); }
});

function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2600); }
function drawSound() {
  Sound.on = store.sound;
  const b = document.querySelector('.nav .sound'); b.innerHTML = store.sound ? Art.ui.on : Art.ui.off; b.setAttribute('aria-pressed', store.sound);
  $('menu-sound').textContent = store.sound ? 'Sound: on' : 'Sound: off';
}
const bitBtn = (b, i, extra = '') => `<button class="bit ${b ? 'one' : ''}" data-i="${i}" aria-label="Bit ${i + 1}: ${b}" aria-pressed="${b ? 'true' : 'false'}" ${extra}>${b}</button>`;

/* ---------- Practice, leaderboard, how to play ---------- */
function renderPractice() {
  const about = ['One transformation, 4 bits', 'One transformation, 6 bits', 'One transformation, with combined decoys', 'A combination that includes a flip', 'An XOR mask combined with another rule, 8 bits'];
  $('levels').innerHTML = LEVELS.map((l, i) => `<button class="lvl" data-level="${i + 1}">${Art.bug(i)}<b>${l.system}</b><small>${about[i]}</small><em>Practice level ${i + 1}</em></button>`).join('');
}
$('levels').addEventListener('click', e => { const b = e.target.closest('.lvl'); if (b) launchRound('practice', +b.dataset.level); });

let tab = 'daily';
function renderRanks() {
  $('nick').value = store.name;
  document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === tab));
  const day = PT.daily().key;
  const runs = store.runs.filter(r => tab === 'daily' ? r.mode === 'daily' && r.day === day : r.mode === 'play').sort(rank).slice(0, 20);
  const mine = runs.findIndex(r => r.name === me());
  if (!runs.length) {
    $('ranks').innerHTML = `<div class="empty">${Art.bug(2)}<h3>${tab === 'daily' ? 'Nobody has restored today’s signal' : 'No rounds on record'}</h3><p>${tab === 'daily' ? 'Finish today’s challenge and first place here is yours. Use this device’s daily board to compare scores.' : 'Finish a PLAY NOW round and it will be ranked here.'}</p><button class="key" data-act="${tab === 'daily' ? 'daily' : 'play'}">${tab === 'daily' ? 'DAILY CHALLENGE' : 'PLAY NOW'}</button></div>`;
    return;
  }
  const look = [['#c4ff3e', 250, 0], ['#3ce7ff', 216, 1], ['#a68bff', 190, 2]];
  const pod = i => {
    const r = runs[i], [c, h, b] = look[i], st = `style="--c:${c};--h:${h}px"`;
    return r ? `<div class="pod ${i === mine ? 'me' : ''}" ${st}>${Art.bug(b)}<strong>${i + 1}</strong><b>${esc(r.name)}</b><span>${fmt(r.score)}</span><small>${r.acc}% in ${clock(r.time)}</small></div>`
      : `<div class="pod none" ${st}><strong>${i + 1}</strong><small>Open spot</small></div>`;
  };
  $('ranks').innerHTML = `<p class="pos">${mine < 0 ? `${esc(me())} has no score here yet.` : `<b>${esc(me())}</b>, you are in position <b>${mine + 1}</b> of ${runs.length} on this device.`}</p>
    <div class="podium">${pod(1)}${pod(0)}${pod(2)}</div>
    <table><thead><tr><th>#</th><th>Player</th><th>Score</th><th>Accuracy</th><th>Time</th></tr></thead><tbody>${runs.map((r, i) => `<tr class="${i === mine ? 'me' : ''}"><td>${i + 1}</td><td><b>${esc(r.name)}</b></td><td><b>${fmt(r.score)}</b></td><td>${r.acc}%</td><td>${clock(r.time)}</td></tr>`).join('')}</tbody></table>`;
}
document.querySelector('.tabs').addEventListener('click', e => { const t = e.target.dataset.tab; if (t) { tab = t; Sound.tap(); renderRanks(); } });
document.querySelector('.tabs').addEventListener('keydown', e => { if (/Arrow(Left|Right)/.test(e.key)) { tab = tab === 'daily' ? 'play' : 'daily'; renderRanks(); $('tab-' + tab).focus(); } });
$('nick').addEventListener('change', e => { store.name = e.target.value.trim(); save(); renderRanks(); toast(`Playing as ${me()}`); });

const demoBits = [1, 0, 0, 0];
function renderHow() {
  $('demo').style.setProperty('--n', 4);
  $('demo').innerHTML = demoBits.map((b, i) => bitBtn(b, i)).join('');
  $('ops').innerHTML = PT.singles()
    .map(o => `<div class="op"><b>${o.name}</b>${Art.icon(o.steps)}<span class="res">${PT.apply(o.steps, demoBits).join('')}</span><small>${o.desc}</small></div>`).join('');
  $('rules').innerHTML = [`Each repair is worth ${PT.basePoints(1)} to ${PT.basePoints(5)} points, rising with difficulty.`, `Every second left adds ${RULES.perSecond} points.`, `First-try repairs build a streak: +${RULES.streakBonus} more each time.`, `A wrong patch costs ${RULES.wrongCost}, a hint costs ${RULES.hintCost}. A repair always earns at least ${RULES.minimum}.`, 'If time or tries run out, the answer is shown and you move on.', 'Your first daily run of the day is the one that ranks.', 'Advanced levels hide clues until you probe. The final system introduces an alternating XOR mask.'].map(t => `<li>${t}</li>`).join('');
}
$('demo').addEventListener('click', e => { const i = e.target.dataset.i; if (i !== undefined) { demoBits[i] ^= 1; Sound.tap(); renderHow(); $('demo').children[i].focus(); } });

/* ---------- First-play interactive warm-up ---------- */
let warmupTimer = null, warmupSeconds = 20, warmupSolved = false;
function beginWarmupClock() {
  clearInterval(warmupTimer);
  warmupSeconds = 20; warmupSolved = false;
  $('warm-clock').textContent = '00:20';
  $('warm-feedback').textContent = 'Input 1000 became 0111. Which operation explains it?';
  $('warm-continue').disabled = true;
  document.querySelectorAll('[data-warm-step]').forEach(b => { b.disabled = false; b.classList.remove('chosen','correct'); });
  warmupTimer = setInterval(() => {
    if (warmupSolved) return;
    warmupSeconds--;
    $('warm-clock').textContent = '00:' + String(Math.max(0,warmupSeconds)).padStart(2,'0');
    if (warmupSeconds <= 0) {
      clearInterval(warmupTimer);
      $('warm-feedback').textContent = 'Time. The answer is Flip bits: every 1 becomes 0 and every 0 becomes 1.';
      $('warm-continue').disabled = false;
      warmupSolved = true;
    }
  }, 1000);
}
function chooseWarmup(step, button) {
  if (warmupSolved) return;
  document.querySelectorAll('[data-warm-step]').forEach(b => b.classList.remove('chosen','correct'));
  button.classList.add('chosen');
  if (step === 'not') {
    warmupSolved = true; clearInterval(warmupTimer);
    button.classList.add('correct');
    $('warm-feedback').textContent = 'Exactly! Flip bits changes every 1 to 0 and every 0 to 1. You are ready for the real traces.';
    $('warm-continue').disabled = false;
    Sound.ok(0);
  } else {
    $('warm-feedback').textContent = step === 'rev'
      ? 'Not quite. Reversing 1000 gives 0001. Compare each output bit with its input.'
      : 'Not quite. Swapping pairs gives 0100. The target is 0111.';
    Sound.wrong();
  }
}
function closeWarmupAndStart() {
  clearInterval(warmupTimer);
  store.tutorialSeen = true; save();
  const mode = $('warmup').dataset.mode || 'play';
  const level = Number($('warmup').dataset.level || 0);
  $('warmup').close();
  startRound(mode, level);
}
document.querySelectorAll('[data-warm-step]').forEach(button => button.addEventListener('click', () => chooseWarmup(button.dataset.warmStep, button)));
$('warm-continue').addEventListener('click', closeWarmupAndStart);
$('warm-skip').addEventListener('click', closeWarmupAndStart);
$('warmup').addEventListener('cancel', () => clearInterval(warmupTimer));

/* ---------- Round ---------- */
/* round is the whole game, P is the state of the current trace */
function launchRound(mode, level = 0) {
  if (store.tutorialSeen) return startRound(mode, level);
  $('warmup').dataset.mode = mode;
  $('warmup').dataset.level = String(level);
  $('warmup').showModal();
  beginWarmupClock();
}
function startRound(mode, level = 0) {
  const d = PT.daily(), saved = mode === 'daily' ? readDailySave(d.key) : null;
  if (saved) { round = saved.round; P = { ...saved.puzzle, out: new Set(saved.puzzle.out) }; if ($('menu').open) $('menu').close(); Sound.start(); show('play'); $('score').textContent = round.score; loadTrace(P); toast('Daily challenge resumed'); return; }
  const seed = mode === 'daily' ? 'daily ' + d.key : 'r' + Math.random() + Date.now();
  const alreadyAttempted = mode === 'daily' && hasDailyAttempt(d.key);
  const ranked = mode === 'play' || (mode === 'daily' && !alreadyAttempted);
  round = { mode, level, day: d, puzzles: PT.makeRound(seed, level), i: 0, score: 0, streak: 0, best: 0, runs: 0, time: 0, log: [], ranked };
  if ($('menu').open) $('menu').close();
  Sound.start(); show('play'); $('score').textContent = 0;
  if (mode === 'daily' && !round.ranked) toast('Replay: your first run today is the one that ranks');
  loadTrace();
}
const alive = p => round && P === p; /* async steps stop if the player left */

async function loadTrace(saved = null) {
  const puz = round.puzzles[round.i], n = puz.bits;
  const p = P = saved ? { ...saved, out: new Set(saved.out) } : { ...puz, n, steps: puz.answer.steps, phase: 'load', left: puz.seconds, used: 0, wrong: 0, hints: 0, clues: 0, probes: round.mode === 'practice' ? Infinity : RULES.probes, sel: -1, out: new Set(), log: [], input: [], known: null, on: -1 };
  $('mode').textContent = `Level ${p.level}, ${{ play: 'quick round', daily: 'daily #' + round.day.number, practice: 'practice' }[round.mode]}`;
  $('system').textContent = p.system;
  $('count').textContent = `0${round.i + 1}/05`;
  $('segs').innerHTML = [0, 1, 2, 3, 4].map(i => `<li class="${i < round.i ? (round.log[i].ok ? 'win' : 'loss') : i === round.i ? 'now' : ''}"></li>`).join('');
  $('streak').textContent = round.streak; $('strk').classList.toggle('hot', round.streak > 1);
  drawClock();
  $('rows').style.setProperty('--n', n); $('rig').style.setProperty('--n', n); $('rows').className = 'rows' + (n < 6 ? ' short' : '');
  $('rows').innerHTML = '<div class="skel"></div>'.repeat(p.rows);
  const bugI = p.level - 1; $('box').className = 'box'; $('bug').innerHTML = Art.bug(bugI); $('pulses').innerHTML = '';
  $('cards').innerHTML = p.options.map((o, i) => `<button class="card" role="radio" aria-checked="false" data-c="${i}" data-steps="${o.steps.join(',')}"><kbd>${i + 1}</kbd>${Art.icon(o.steps)}<b>${o.name}</b><small>${o.desc}</small></button>`).join('');
  drawWires([]); setInput(p.input?.length ? p.input : p.traces[0].input, p.known || null);
  $('bin').querySelectorAll('button').forEach(b => b.disabled = true);
  say(`<b>Connecting to the ${p.system.toLowerCase()}</b><span>${p.glitch} is somewhere in there.</span>`); drawActs(); scrollTo(0, 0);
  await wait(saved ? 0 : 650); if (!alive(p)) return;
  if (saved) {
    p.phase = 'solve'; const shown = p.on >= 0 ? evidence()[p.on] : null;
    if (shown) { setInput(shown.input, shown.output); drawRows(); } else { setInput(p.input, p.known); drawRows(); }
    document.querySelectorAll('.card').forEach((card, i) => { card.disabled = p.out.has(i); card.setAttribute('aria-checked', String(p.sel === i)); });
    if (p.sel >= 0) { $('box').className = 'box loaded'; drawWires(p.options[p.sel].steps, true); }
  } else { p.phase = 'solve'; pickRow(0); }
  if (p.minProbes > 0) {
    say(`<b>Investigation required</b><span>More than one patch fits. Tap the input bits to build a signal, then send a probe.</span>`, 'tip');
  } else {
    say(`<b>${p.glitch} is scrambling this signal</b><span>Compare the traces, or change the input bits and send a probe.</span>`);
  }
  drawActs(); persistDaily();
}
const evidence = () => [...P.traces, ...P.log];
function compatibleOptions() {
  return P.options.filter((option, index) => !P.out.has(index) && evidence().every(trace =>
    PT.same(PT.apply(option.steps, trace.input), trace.output)
  ));
}
function canRunPatch(index) {
  if (index < 0) return false;
  const viable = compatibleOptions();
  return viable.length === 1 && viable[0] === P.options[index];
}
function drawRows(marks = {}) {
  const cells = a => a.map(b => `<u class="${b ? 'one' : ''}">${b}</u>`).join('');
  const short = P.n < 6 && innerWidth <= 640;
  $('rows').innerHTML = evidence().map((t, i) => {
    const pr = i >= P.traces.length, tag = pr ? 'Probe' : `Trace ${i + 1}`;
    return `<button class="row ${pr ? 'probe' : ''} ${i === P.on ? 'on' : ''} ${marks[i] || ''}" data-r="${i}" data-input="${t.input.join('')}" data-output="${t.output.join('')}" aria-label="${tag}: input ${t.input.join('')}, output ${t.output.join('')}"><div>${short ? 'In' : 'Input'}${cells(t.input)}</div><div class="o">${short ? 'Out' : 'Output'}${cells(t.output)}</div></button>`;
  }).join('') + (P.log.length || P.phase === 'done' ? '' : '<p class="slot">Results from your probes are pinned here, next to the traces.</p>');
}
function setInput(input, output, cls) {
  P.input = [...input]; P.known = output;
  $('bin').innerHTML = P.input.map((b, i) => bitBtn(b, i)).join('');
  setOut(output, cls);
}
function setOut(output, cls = () => '') {
  $('bout').innerHTML = P.input.map((_, i) => output ? `<div class="bit ${output[i] ? 'one' : ''} ${cls(i)}">${output[i]}</div>` : '<div class="bit none">?</div>').join('');
  drawProbe();
}
function pickRow(i) { P.on = i; const t = evidence()[i]; setInput(t.input, t.output); drawRows(); $('benchnote').textContent = i < P.traces.length ? `Showing trace ${i + 1}` : 'Showing your probe'; }
function suggestedProbe() {
  const used = new Set(evidence().map(t => t.input.join('')));
  const viable = compatibleOptions();
  let best = null, bestEliminated = -1;
  for (let mask = 1; mask < (1 << P.n) - 1; mask++) {
    const input = Array.from({ length: P.n }, (_, i) => (mask >> (P.n - 1 - i)) & 1);
    const key = input.join('');
    if (used.has(key)) continue;
    const target = PT.apply(P.steps, input);
    const eliminated = viable.filter(option => !PT.same(PT.apply(option.steps, input), target)).length;
    if (eliminated > bestEliminated) { best = input; bestEliminated = eliminated; }
  }
  return best && bestEliminated > 0 ? { input: best, eliminated: bestEliminated } : null;
}
function useSuggestedProbe() {
  if (!P || P.phase !== 'solve' || P.hints >= RULES.hints) return;
  const suggestion = suggestedProbe();
  if (!suggestion) {
    toast('No useful fresh signal is available');
    return;
  }
  P.hints++; P.on = -1;
  setInput(suggestion.input, null);
  drawRows(); drawActs();
  say(`<b>Test signal loaded</b><span>Send this probe and compare the result with each patch. Costs ${RULES.hintCost} points if you solve it.</span>`, 'tip');
  $('benchnote').textContent = `Suggested signal should eliminate ${suggestion.eliminated} remaining patch${suggestion.eliminated === 1 ? '' : 'es'}.`;
  persistDaily(); Sound.hint();
  $('probe').focus({ preventScroll: true });
}
function drawProbe() {
  const b = $('probe'), suggest = $('suggest-probe');
  const left = P.probes === Infinity ? 'unlimited' : `${P.probes} left`;
  b.disabled = P.phase !== 'solve' || !!P.known || !P.probes;
  b.textContent = P.phase === 'done' ? 'Module repaired' : !P.probes ? 'No probes left' : P.known ? `Change a bit to probe (${left})` : `SEND PROBE (${left})`;
  if (P.phase === 'done' && !P.ok) b.textContent = 'Module revealed';
  if (suggest) {
    /* Choosing a probe is the puzzle, so being handed one costs a hint. */
    const idea = P.phase === 'solve' && P.probes && P.hints < RULES.hints ? suggestedProbe() : null;
    const loaded = idea && !P.known && PT.same(idea.input, P.input);
    suggest.hidden = !idea || loaded;
    suggest.disabled = suggest.hidden;
    suggest.textContent = 'PICK A PROBE FOR ME (1 HINT)';
  }
}
const stub = 28;
function drawWires(steps, lit = false) {
  const b = $('box'), w = b.clientWidth || 500, h = b.clientHeight || 260, s = $('wires');
  s.setAttribute('viewBox', `0 0 ${w} ${h}`);
  P.wire = steps;
  s.innerHTML = steps.length ? `<g class="${lit ? 'lit' : ''}">${Art.wires(steps, P.n, w, h, stub + 14)}</g>`
    : Array.from({ length: P.n }, (_, i) => { const x = (i + .5) * w / P.n; return `<path d="M${x} 0V${stub + 6}M${x} ${h}V${h - stub - 14}"/>`; }).join('');
}
const boxSize = new ResizeObserver(() => { if (view === 'play' && P?.wire) drawWires(P.wire, P.wire.length > 0); });
boxSize.observe($('box'));

function pulse(el, frames, ms, delay = 0) { return el.animate(frames, { duration: still.matches ? 1 : ms, delay: still.matches ? 0 : delay, easing: 'linear', fill: 'both' }).finished.catch(() => {}); }
const dot = (b, c) => { const i = document.createElement('i'); i.className = b ? '' : 'zero'; i.style.setProperty('--c', c); $('pulses').append(i); return i; };
/* Bits visibly travel along the wires that are currently drawn. */
async function flow(input, steps, ms, color) {
  const h = $('box').clientHeight, w = $('box').clientWidth, r = PT.route(steps, P.n);
  await Promise.all([...$('wires').querySelectorAll('path[data-i]')].map((path, i) => {
    const len = path.getTotalLength(), el = dot(input[i], color), fr = [];
    for (let k = 0; k <= 20; k++) { const p = path.getPointAtLength(len * k / 20); fr.push({ left: p.x / w * 100 + '%', top: p.y / h * 100 + '%' }); }
    if (r[i].inv) setTimeout(() => el.classList.toggle('zero'), still.matches ? 0 : ms * .55);
    return pulse(el, fr, ms);
  }));
  $('pulses').innerHTML = '';
}
async function probe() {
  const p = P; if (p.phase !== 'solve' || p.known || !p.probes) return;
  const input = [...p.input], output = PT.apply(p.steps, input);
  const before = compatibleOptions();
  const after = before.filter(option => PT.same(PT.apply(option.steps, input), output));
  if (before.length > 1 && after.length === before.length) {
    say('<b>No new clue in that signal</b><span>Try a different input pattern. This probe was not spent.</span>', 'tip');
    return;
  }
  p.phase = 'busy'; p.probes--; Sound.probe(); drawProbe(); drawActs();
  const x = i => (i + .5) / p.n * 100 + '%';
  $('box').classList.add('busy');
  await Promise.all(input.map((b, i) => pulse(dot(b, '#3ce7ff'), [{ left: x(i), top: 0 }, { left: x(i), top: '20%', opacity: 1 }, { left: '50%', top: '50%', opacity: 0 }], 380)));
  await wait(260); if (!alive(p)) return;
  $('pulses').innerHTML = '';
  await Promise.all(output.map((b, i) => pulse(dot(b, '#a68bff'), [{ left: '50%', top: '50%', opacity: 0 }, { left: x(i), top: '80%', opacity: 1 }, { left: x(i), top: '100%' }], 380)));
  if (!alive(p)) return;
  $('pulses').innerHTML = ''; $('box').classList.remove('busy');
  p.log.push({ input, output }); p.phase = 'solve'; pickRow(evidence().length - 1); drawActs(); persistDaily();
  const viable = compatibleOptions().length;
  say(`<b>Probe recorded</b><span>${viable === 1 ? 'Only one patch now matches every trace. Select it and run the diagnostic.' : viable + ' patches still fit. Change the signal and probe again.'}</span>`, 'tip');
  drawProbe();
  if (p.left <= 0 && round.mode !== 'practice') lose('Time ran out');
}

function say(html, cls = '') { const s = $('say'); s.className = 'say'; void s.offsetWidth; s.className = 'say ' + cls; s.innerHTML = html; }
function drawActs() {
  if (P.phase === 'done') { $('acts').innerHTML = `<button class="key wide lime" data-act="next">${round.i < 4 ? 'NEXT TRACE' : 'SEE RESULTS'}</button>`; return; }
  const live = P.phase === 'solve', left = RULES.hints - P.hints;
  $('acts').innerHTML = `<button class="key ghost" data-act="hint" ${live && left ? '' : 'disabled'}>REQUEST HINT (${left})</button><button class="key" data-act="run" ${live && P.sel >= 0 ? '' : 'disabled'}>RUN DIAGNOSTIC</button>`;
  if (live && P.minProbes > 0) {
    const viable = compatibleOptions().length;
    $('benchnote').textContent = viable === 1
      ? 'One patch fits the evidence'
      : `${viable} patches still fit`;
  }
}
function choose(i) {
  if (P.phase !== 'solve' || P.out.has(i) || !P.options[i]) return;
  P.sel = i; persistDaily(); Sound.pick();
  document.querySelectorAll('.card').forEach((c, k) => c.setAttribute('aria-checked', k === i));
  $('box').className = 'box loaded'; drawWires(P.options[i].steps, true); drawActs();
  say(`<b>${P.options[i].name} is loaded</b><span>Follow its wires against the traces, then run the diagnostic.</span>`, 'tip');
}
const triesLeft = () => RULES.tries - P.wrong;

async function run() {
  const p = P; if (p.phase !== 'solve' || p.sel < 0) return;
  p.phase = 'run'; drawActs(); drawProbe();
  const opt = p.options[p.sel], marks = {};
  document.querySelectorAll('.card').forEach(c => c.disabled = true);
  if (innerWidth <= 640) $('rig').scrollIntoView({ block: 'center', behavior: still.matches ? 'auto' : 'smooth' });
  say(`<b>Running ${opt.name}</b><span>Testing it against every known trace.</span>`, 'tip');
  const known = evidence();
  for (let i = 0; i < known.length; i++) {
    const t = known[i], got = PT.apply(opt.steps, t.input);
    const label = i < p.traces.length ? `Trace ${i + 1}` : `Probe ${i - p.traces.length + 1}`;
    p.on = i; setInput(t.input, null); drawRows(marks); $('benchnote').textContent = `Testing ${label.toLowerCase()}`;
    await flow(t.input, opt.steps, 520, '#a68bff'); if (!alive(p)) return;
    const good = PT.same(got, t.output);
    marks[i] = good ? 'pass' : 'fail'; setOut(got, k => got[k] === t.output[k] ? 'ok' : 'bad'); drawRows(marks);
    if (!good) return miss(opt, t, got, i, marks, label);
    Sound.ok(i); await wait(300); if (!alive(p)) return;
  }
  const remaining = compatibleOptions();
  if (remaining.length > 1) {
    p.phase = 'solve';
    document.querySelectorAll('.card').forEach((c, k) => { c.disabled = p.out.has(k); });
    $('box').className = 'box'; drawWires([]);
    say(`<b>This patch fits so far</b><span>${remaining.length} patches still explain the evidence. Send another probe to distinguish them.</span>`, 'tip');
    drawActs(); drawProbe();
    return;
  }
  if (remaining.length !== 1 || remaining[0] !== opt) {
    p.phase = 'solve';
    document.querySelectorAll('.card').forEach((c, k) => { c.disabled = p.out.has(k); });
    say('<b>Not enough evidence yet</b><span>Send another probe before making the final repair.</span>', 'tip');
    drawActs(); drawProbe();
    return;
  }
  solve(opt);
}
async function miss(opt, t, got, i, marks, label = `Trace ${i + 1}`) {
  const p = P; round.runs++; Sound.wrong(); p.wrong++; p.out.add(p.sel); p.sel = -1; round.streak = 0;
  $('streak').textContent = 0; $('strk').classList.remove('hot');
  $('box').classList.add('laugh');
  if (!triesLeft()) { await wait(900); if (alive(p)) lose('Out of tries'); return; }
  say(`<b>Not this one, but useful</b><span>${opt.name} turns ${t.input.join('')} into ${got.join('')}. ${label} came out as ${t.output.join('')}. ${triesLeft()} ${triesLeft() === 1 ? 'try' : 'tries'} left.</span>`, 'bad');
  await wait(1100); if (!alive(p)) return;
  document.querySelectorAll('.card').forEach((c, k) => { c.disabled = p.out.has(k); c.setAttribute('aria-checked', false); });
  $('box').className = 'box'; drawWires([]); p.phase = 'solve'; pickRow(i); drawRows({ [i]: 'fail' }); drawActs();
}
async function solve(opt) {
  const p = P; round.runs++; p.ok = true; p.phase = 'done'; Sound.win();
  if (!p.wrong) round.streak++; round.best = Math.max(round.best, round.streak);
  const pts = PT.score({ level: p.level, secondsLeft: round.mode === 'practice' ? 0 : p.left, wrong: p.wrong, hints: p.hints, streak: round.streak });
  const from = round.score; round.score += pts.total; finish(pts.total);
  $('segs').children[round.i].className = 'win';
  const box = $('box'), r = box.getBoundingClientRect(), cx = r.x + r.width / 2, cy = r.y + r.height / 2;
  drawWires(p.steps, true); box.className = 'box open fixed';
  document.querySelectorAll('.card')[p.sel].classList.add('right');
  burst(cx, cy, 90); floatText(`+${pts.total}`, cx, cy);
  count($('score'), from, round.score); $('streak').textContent = round.streak; $('strk').classList.toggle('hot', round.streak > 1);
  for (const id of ['score', 'streak']) { $(id).parentNode.classList.remove('bump'); void $(id).offsetWidth; $(id).parentNode.classList.add('bump'); }
  const bits = [`${pts.base} for the repair`]; if (pts.time) bits.push(`${pts.time} for speed`); if (pts.streak) bits.push(`${pts.streak} for your streak`); if (pts.cost) bits.push(`minus ${pts.cost} for ${[p.wrong && 'wrong patches', p.hints && 'hints'].filter(Boolean).join(' and ')}`);
  say(`<b>Signal repaired: +${pts.total}</b><span>${bits.join(', ')}.</span>`, 'good');
  $('benchnote').textContent = `${opt.name} was the answer`; drawActs(); drawProbe(); lockBits(); focusNext();
  await wait(350); const last = p.traces.at(-1);
  if (alive(p)) await flow(last.input, p.steps, 1000, '#c4ff3e');
}
function lose(why) {
  const p = P; p.ok = false; p.phase = 'done'; round.streak = 0; finish(0); Sound.lost();
  $('streak').textContent = 0; $('strk').classList.remove('hot'); $('segs').children[round.i].className = 'loss';
  $('box').className = 'box open shown'; drawWires(p.steps, true);
  document.querySelectorAll('.card').forEach((c, i) => { c.disabled = true; c.setAttribute('aria-checked', false); if (p.options[i] === p.answer) c.classList.add('right'); });
  p.on = 0; setInput(p.traces[0].input, p.traces[0].output); drawRows();
  $('benchnote').textContent = 'How the signal really travelled';
  say(`<b>${why}. ${p.glitch} got away</b><span>It was ${p.answer.name}. The module is open so you can see how. Next one is yours.</span>`, 'bad'); drawActs(); lockBits(); focusNext();
}
const lockBits = () => $('bin').querySelectorAll('button').forEach(b => b.disabled = true);
const focusNext = () => document.querySelector('[data-act=next]').focus({ preventScroll: true });
function finish(points) { round.time += P.used; round.log.push({ ok: P.ok, points, level: P.level }); }

function hint() {
  const p = P; if (p.phase !== 'solve' || p.hints >= RULES.hints) return;
  p.hints++; p.clues = (p.clues ?? p.hints - 1) + 1; persistDaily(); Sound.hint(); drawActs(); drawProbe();
  const r = PT.route(p.steps, p.n), cost = `<span>Costs ${RULES.hintCost} points if you solve it.</span>`;
  if (p.clues === 1) {
    const flipsValues = p.steps.some(step => PT.PRIMS[step].inv || PT.PRIMS[step].flip);
    say(flipsValues
      ? `<b>Some bit values are flipped</b><span>Compare the 0s and 1s as well as their positions. ${RULES.hintCost} points spent.</span>`
      : `<b>No bit values are flipped</b><span>The module only moves positions. Each output keeps the same number of 1s. ${RULES.hintCost} points spent.</span>`, 'tip');
  }
  else if (p.clues === 2) {
    say(`<b>The first input bit lands in position ${r[0].at + 1}</b>${cost}`, 'tip');
    $('bin').children[0].classList.add('mark'); $('bout').children[r[0].at].classList.add('mark');
  } else {
    const k = p.options.findIndex((o, i) => o !== p.answer && !p.out.has(i));
    if (k < 0) { p.hints--; p.clues--; drawActs(); drawProbe(); say('<b>Only one patch is left</b><span>No hint spent. Run it.</span>', 'tip'); return; }
    p.out.add(k); document.querySelectorAll('.card')[k].disabled = true;
    if (p.sel === k) { p.sel = -1; document.querySelectorAll('.card')[k].setAttribute('aria-checked', false); $('box').className = 'box'; drawWires([]); drawActs(); }
    say(`<b>It is not ${p.options[k].name}</b>${cost}`, 'tip');
  }
}
function next() { if (P.phase !== 'done') return; if (round.i < 4) { round.i++; Sound.tap(); loadTrace(); } else results(); }

/* Clock: runs only while the player is thinking, never during animations or pause. */
let beat = performance.now(), ticked = 0;
setInterval(() => {
  const now = performance.now(), dt = Math.min(.5, (now - beat) / 1000); beat = now;
  if (view !== 'play' || !round || P.phase !== 'solve' || $('menu').open) return;
  P.used += dt; if (round.mode === 'practice') return drawClock();
  P.left = Math.max(0, P.left - dt); drawClock();
  if (round.mode === 'daily' && Math.floor(P.used) !== ticked) { ticked = Math.floor(P.used); persistDaily(); }
  const s = Math.ceil(P.left); if (s <= 10 && s && s !== ticked) { ticked = s; Sound.tick(); }
  if (!P.left) lose('Time ran out');
}, 100);
function drawClock() {
  const practice = round.mode === 'practice';
  $('clock').textContent = practice ? clock(P.used) : clock(Math.ceil(P.left));
  $('fuse').style.transform = practice ? 'none' : `scaleX(${P.left / P.seconds})`;
  $('time').classList.toggle('low', !practice && P.left <= 10 && P.phase === 'solve');
}
function pause() { if (view === 'play' && !$('menu').open) { $('menu').showModal(); $('v-play').style.visibility = 'hidden'; } }
$('menu').addEventListener('close', () => { $('v-play').style.visibility = ''; });
document.addEventListener('visibilitychange', () => { if (document.hidden && view === 'play' && P?.phase !== 'done') pause(); });

function count(el, from, to, ms = 900) {
  if (still.matches) { el.textContent = fmt(to); return; }
  const t0 = performance.now(), id = el.countId = {};
  (function step(t) { if (el.countId !== id) return; const k = Math.min(1, Math.max(0, (t - t0) / ms)); el.textContent = fmt(from + (to - from) * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(step); })(t0);
}
function floatText(text, x, y) {
  const el = document.createElement('div'); el.className = 'gain'; el.textContent = text; el.style.left = x + 'px'; el.style.top = y + 'px'; document.body.append(el);
  if (still.matches) { setTimeout(() => el.remove(), 1200); return; }
  el.animate([{ transform: 'translate(-50%,-50%) scale(.3)', opacity: 0 }, { transform: 'translate(-50%,-60%) scale(1.15)', opacity: 1, offset: .2 }, { transform: 'translate(-50%,-70%) scale(1)', opacity: 1, offset: .7 }, { transform: 'translate(-50%,-160%)', opacity: 0 }], 1500).onfinish = () => el.remove();
}

/* ---------- Results ---------- */
let lastRound = null;
function results() {
  const r = lastRound = round, wins = r.log.filter(l => l.ok).length, prev = store.best;
  r.acc = Math.round(wins / Math.max(r.runs, 1) * 100);
  if (r.mode !== 'practice' && r.ranked) {
    if (r.mode === 'daily') {
      store.dailyAttempts.push(r.day.key);
      store.dailyAttempts = [...new Set(store.dailyAttempts)].slice(-60);
    }
    store.runs.push({ name: me(), mode: r.mode, day: r.day.key, score: r.score, acc: r.acc, time: Math.round(r.time) });
    store.runs = store.runs.sort(rank).filter((x, i, all) => x.day === r.day.key || all.slice(0, i).filter(y => y.mode === x.mode).length < 50);
    store.best = Math.max(prev, r.score); save();
  }
  if (r.mode === 'daily') clearDailySave();
  round = null; show('results');
  const all = wins === 5;
  $('r-title').textContent = wins >= 3 ? 'SYSTEM RESTORED!' : 'SIGNAL STILL SHAKY';
  $('r-lead').textContent = all ? 'All five glitches are in jars. Nothing is scrambled any more.' : wins >= 3 ? `${wins} glitches caught, ${5 - wins} still loose. The signal is holding.` : wins ? `${wins} of 5 glitches caught. Practice Mode has no clock if you want to study the rest.` : 'The glitches won this one. Practice Mode has no clock, and How to Play shows what each patch does.';
  $('r-line').className = 'line' + (wins ? '' : ' broken');
  $('r-line').innerHTML = r.log.map((l, i) => { const lv = LEVELS[l.level - 1]; return `<div class="stop ${l.ok ? 'win' : ''}" style="--i:${i}">${Art.system(l.level - 1)}<div class="jar">${l.ok ? Art.bug(l.level - 1) : ''}</div><span><b>${l.ok ? '+' + l.points : 'Escaped'}</b>${r.level ? 'Trace ' + (i + 1) : lv.system}</span></div>`; }).join('');
  count($('r-score'), 0, r.score, 1500);
  $('r-best').textContent = r.mode === 'practice' ? 'Practice round, not recorded' : !r.ranked ? 'Daily replay, not ranked' : !prev ? 'Your first personal best' : r.score > prev ? `New personal best, up ${fmt(r.score - prev)}` : r.score === prev ? 'Matches your personal best' : `${fmt(prev - r.score)} short of your best, ${fmt(prev)}`;
  $('r-stats').innerHTML = [['Correct answers', `${wins}/5`], ['Accuracy', `${r.acc}%`], ['Completion time', clock(r.time)], ['Best streak', r.best]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
  $('copy').textContent = 'COPY RESULT';
  if (wins) { Sound.end(); const c = () => burst(innerWidth * (.2 + Math.random() * .6), innerHeight * .3, 70, undefined, 560); c(); if (wins >= 3) { setTimeout(c, 450); setTimeout(c, 950); } } else Sound.lost();
}
function copy() {
  const r = lastRound; if (!r) return;
  const modeLabel = { daily: 'DAILY GLITCH #' + r.day.number, play: 'QUICK ROUND', practice: 'PRACTICE LEVEL ' + r.level }[r.mode];
  const grid = r.log.map(l => l.ok ? '🟩' : '⬛').join('');
  const gameUrl = location.href.split('#')[0];
  const text = `PATCH//TRACE | ${modeLabel}\n${grid}\nScore: ${fmt(r.score)} points • Accuracy: ${r.acc}% • Time: ${clock(r.time)}\nCan you beat my signal score?\nPlay: ${gameUrl}`;
  const ok = () => { $('copy').textContent = 'COPIED'; toast('Result copied'); };
  const old = () => { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); const done = document.execCommand('copy'); t.remove(); done ? ok() : toast('Copying is blocked in this browser'); };
  navigator.clipboard?.writeText ? navigator.clipboard.writeText(text).then(ok, old) : old();
}

/* ---------- Input ---------- */
const ACT = {
  play: () => launchRound('play'), daily: () => launchRound('daily'), again: () => startRound(lastRound?.mode || 'play', lastRound?.level),
  suggest: useSuggestedProbe,
  sound: () => { store.sound = !store.sound; save(); drawSound(); Sound.tap(); },
  pause, resume: () => $('menu').close(), restart: () => { if (round?.mode === 'daily') { toast('Daily progress is saved. Resume it instead.'); $('menu').close(); } else startRound(round.mode, round.level); }, quit: () => { persistDaily(); goHash('home'); },
  probe, run, hint, next, copy,
};
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) ACT[b.dataset.act](); });
$('bin').addEventListener('click', e => {
  const i = e.target.dataset.i; if (i === undefined || P.phase !== 'solve') return;
  const a = [...P.input]; a[i] ^= 1; Sound.tap(); P.on = -1; persistDaily();
  const seen = evidence().findIndex(t => PT.same(t.input, a));
  if (seen >= 0) pickRow(seen); else { setInput(a, null); drawRows(); $('benchnote').textContent = 'Your own signal'; }
  $('bin').children[i].focus({ preventScroll: true });
});
$('rows').addEventListener('click', e => { const b = e.target.closest('.row'); if (b && P.phase === 'solve') { Sound.tap(); pickRow(+b.dataset.r); $('rows').children[b.dataset.r].focus({ preventScroll: true }); } });
$('cards').addEventListener('click', e => { const b = e.target.closest('.card'); if (b) choose(+b.dataset.c); });
document.addEventListener('keydown', e => {
  if (e.target.matches('input') || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'm') return ACT.sound();
  if (view !== 'play' || $('menu').open) return;
  if (k >= '1' && k <= '4') choose(k - 1);
  else if (k === 'h') hint();
  else if (k === 'p' || k === 'escape') { e.preventDefault(); pause(); }
  else if (k === 'enter' && (!e.target.closest('button') || e.target.closest('.card'))) { e.preventDefault(); P.phase === 'done' ? next() : run(); }
});

/* ---------- Start ---------- */
$('pause').innerHTML = Art.ui.pause;
drawSound(); sizeFx(); go(); requestAnimationFrame(frame);
/* Offline play on GitHub Pages. Skipped when embedded or opened as a file. */
if (self === top && location.protocol === 'https:' && 'serviceWorker' in navigator && /github\.io$/.test(location.hostname)) navigator.serviceWorker.register('sw.js').catch(() => {});
}

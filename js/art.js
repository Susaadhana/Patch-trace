/* All artwork is drawn in code: glitch creatures, wiring diagrams, system icons, circuit board. */
(() => {
  /* A glitch is a slab of signal cut into strips that have slipped sideways, with odd eyes and a torn-out plug for a tail.
     strips: [x, width] from top to bottom. eyes: [x, y, radius]. */
  const BUGS = [
    { c: '#ff7a66', d: '#d9503f', strips: [[1.4, 8], [2.4, 9], [1, 9.4], [2.8, 8.4], [1.4, 9]], eyes: [[4.6, 3.9, 1.7], [8.4, 4.3, 1]], mouth: 'M4.4 7.3h3.6', tail: 'M9 9.2q3 .2 2.6-2.4' },
    { c: '#b79bff', d: '#8a68e8', strips: [[3.4, 7], [1.8, 8], [2.6, 8.6], [1.2, 8.4], [2.2, 8]], eyes: [[6.2, 4.4, 2.1]], mouth: 'M4.6 8q1.6 1 3.2 0', tail: 'M2 9.6q-3 0-2-3' },
    { c: '#ff8fc4', d: '#e0609f', strips: [[2, 8], [1, 10], [2.2, 9.4], [.6, 9], [3, 5]], eyes: [[3.6, 4, 1.2], [6.4, 3.6, 1.2], [9, 4.2, .8]], mouth: 'M4 6.9q2 1.6 4 0', tail: 'M7.6 9.6q3.4 1 4-1.6' },
    { c: '#ffb079', d: '#e8854a', strips: [[3, 3], [2.4, 7], [3.4, 7], [2, 8], [3.4, 6]], eyes: [[4.8, 4.2, 1.1], [8, 3.8, 1.8]], mouth: 'M4.6 7.2l1 .8 1-.8 1 .8 1-.8', tail: 'M4 1q-2.6-2.4-3.6.4' },
    { c: '#5fd6e8', d: '#2f9fbd', strips: [[1.6, 7], [.6, 11], [1.8, 10], [0, 10], [1.4, 10]], eyes: [[3.8, 4, 1.4], [8, 4, 1.9]], mouth: 'M3.8 7.6h4.6M5 7.6v1M7 7.6v1', tail: 'M10 9.4q2.8-.4 2-3' },
  ];
  function bug(i, cls = '') {
    const b = BUGS[i % 5], strip = ([x, w], y, dx = 0) => `<rect x="${x + dx}" y="${y * 2}" width="${w}" height="2.15" rx=".7"/>`;
    return `<svg class="glitch ${cls}" viewBox="-1.5 -1.5 15 13">
      <g class="tear a" fill="#3ce7ff">${b.strips.map((s, y) => strip(s, y, y % 2 ? -.8 : .8)).join('')}</g>
      <path class="tail" stroke="${b.d}" d="${b.tail}"/>
      ${b.strips.map((s, y) => `<g class="cut" style="--y:${y}" fill="${y % 2 ? b.d : b.c}">${strip(s, y)}</g>`).join('')}
      <g class="eyes">${b.eyes.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/><circle class="pupil" cx="${x}" cy="${y}" r="${r * .5}" fill="#0a1036"/>`).join('')}</g>
      <path class="mouth" d="${b.mouth}"/></svg>`;
  }

  /* Wires follow bits from their start position to where they land, coloured by start position. */
  const hue = (i, n) => `hsl(${187 + 78 * i / (n - 1)} 100% ${64 + 8 * i / (n - 1)}%)`;
  function wires(steps, n, w, h, pad = 0) {
    const X = i => (i + .5) * w / n, stages = steps.length, sh = (h - 2 * pad) / stages;
    let svg = '';
    for (let i = 0; i < n; i++) {
      let at = i, d = `M${X(i)} 0V${pad}`, dots = '';
      steps.forEach((s, k) => {
        const p = PT.PRIMS[s], to = p.map(at, n), y = pad + k * sh, m = sh / 2;
        d += `C${X(at)} ${y + m} ${X(to)} ${y + m} ${X(to)} ${y + sh}`;
        if (p.inv || (p.flip && p.flip(at, n))) dots += `<circle cx="${X(at)}" cy="${y + m}" r="${Math.min(w / n / 4, 8)}"/>`;
        at = to;
      });
      svg += `<g style="color:${hue(i, n)}"><path data-i="${i}" d="${d}V${h}"/>${dots}</g>`;
    }
    return svg;
  }
  const icon = steps => `<svg class="wire" viewBox="0 0 120 64" aria-hidden="true">${wires(steps, 4, 120, 64, 5)}</svg>`;

  const SYS = [
    '<path d="M8 14V9a6 6 0 0 1 12 0v5M5 14h18v11H5zM14 18v3"/>',
    '<path d="M9 3h10v18H9zM14 21v5M10 26h8"/><circle cx="14" cy="8" r="2"/><circle cx="14" cy="15" r="2"/>',
    '<path d="M8 18l3-9h6l3 9zM14 9V3M14 4l6 2-6 2M4 18h20l-3 6H7zM2 27q3-2 6 0t6 0 6 0 6 0"/>',
    '<path d="M14 9L8 26M14 9l6 17M10 20h8M12 15h4M9 11a6 6 0 0 1 0-7M19 11a6 6 0 0 0 0-7"/><circle cx="14" cy="7" r="1.5"/>',
    '<path d="M11 11h6v6h-6zM2 11h6v6H2zM20 11h6v6h-6zM8 14h3M17 14h3M14 17v4M10 21a5 5 0 0 0 8 0M14 11V7"/>',
  ];
  const system = i => `<svg class="sys" viewBox="0 0 28 29" aria-hidden="true">${SYS[i]}</svg>`;

  function board() {
    const ins = ['M-60 252H205', 'M-60 280H205', 'M-60 308H205'];
    const outs = ['M240 185V150L180 90H160', 'M345 185V120L382 83', 'M395 245H480L510 215H530', 'M395 325H425L508 408', 'M255 375V424L228 451'];
    const nodes = [[122, 90], [416, 62], [566, 215], [532, 440], [202, 484]];
    const faint = ['M205 215H120L60 155V-20', 'M395 205H450L500 155V40L540 0', 'M300 185V60L260 20V-20', 'M205 345H110L50 405V560', 'M330 375V470L380 520V570', 'M395 285H640', 'M285 375V540', 'M395 355H410L460 480V570', 'M640 330H560L520 290H395', 'M640 110H610L590 90V0', 'M0 80H60M0 450H90L130 410'];
    const pins = Array.from({ length: 7 }, (_, i) => { const p = 212 + i * 22.6; return `M${p} 178v-9M${p} 382v9M198 ${p - 20}h-9M402 ${p - 20}h9`; }).join('');
    return `<svg viewBox="0 0 640 560" role="group" aria-label="A circuit board with a glitch creature corrupting signals sent to five systems">
      <g class="faint">${faint.map(d => `<path d="${d}"/>`).join('')}</g>
      <g class="vias">${[[60, 155], [500, 155], [260, 20], [50, 405], [380, 520], [460, 480], [590, 90], [130, 410], [520, 290]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5"/>`).join('')}</g>
      <g class="ins">${ins.map(d => `<path d="${d}"/>`).join('')}</g>
      <g class="outs">${outs.map(d => `<path class="base" d="${d}"/><path class="flow" d="${d}"/>`).join('')}</g>
      <g id="bits"></g>
      ${nodes.map(([x, y], i) => `<g class="node" transform="translate(${x - 36} ${y - 36})"><rect y="5" width="72" height="72" rx="14" class="sh"/><rect width="72" height="72" rx="14"/><svg x="15" y="14" width="42" height="43" viewBox="0 0 28 29">${SYS[i]}</svg><text x="36" y="97">${PT.LEVELS[i].system}</text></g>`).join('')}
      <path class="pins" d="${pins}"/>
      <g class="chip" id="chip" role="button" tabindex="0" aria-label="Poke the glitch"><rect class="sh" x="198" y="188" width="204" height="204" rx="20"/><rect x="198" y="178" width="204" height="204" rx="20"/><rect class="screen" x="214" y="194" width="172" height="172" rx="10"/><polyline class="scope" id="scope"/><svg id="chipbug" x="232" y="196" width="136" height="124" overflow="visible">${bug(0)}</svg></g>
    </svg>`;
  }
  const ui = {
    pause: '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>',
    on: '<svg viewBox="0 0 24 24"><path d="M4 10v4h4l5 4V6L8 10zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"/></svg>',
    off: '<svg viewBox="0 0 24 24"><path d="M4 10v4h4l5 4V6L8 10zM17 10l4 4M21 10l-4 4"/></svg>',
  };
  window.Art = { bug, wires, icon, system, board, ui };
})();

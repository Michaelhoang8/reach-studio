const $ = (id) => document.getElementById(id);
const COLORS = { red: '#ef3e4a', orange: '#ff7f1f', green: '#2fae57', blue: '#1f8fe0', violet: '#8a4fd8', black: '#2b2a4c' };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, INK = '#2b2a4c';
const ring = (x, y, rx, ry, from = 0, to = 2 * Math.PI, n = 40) => Array.from({ length: n + 1 }, (_, i) => { const a = from + ((to - from) * i) / n; return [x + rx * Math.cos(a), y + ry * Math.sin(a)]; });
const S = (color, points) => ({ color, points });
const SHOWS = {
  house: () => [S('black', [[0.3, 0.85], [0.3, 0.45], [0.66, 0.45], [0.66, 0.85], [0.3, 0.85]]), S('red', [[0.25, 0.47], [0.48, 0.17], [0.71, 0.47]]), S('blue', [[0.43, 0.85], [0.43, 0.63], [0.53, 0.63], [0.53, 0.85]]), S('orange', ring(0.85, 0.2, 0.065, 0.092)), ...[0, 1, 2, 3, 4].map((k) => S('orange', [[0.85 + 0.085 * Math.cos(1.4 + k * 0.62), 0.2 + 0.12 * Math.sin(1.4 + k * 0.62)], [0.85 + 0.12 * Math.cos(1.4 + k * 0.62), 0.2 + 0.17 * Math.sin(1.4 + k * 0.62)]])), S('green', [[0.05, 0.86], ...Array.from({ length: 18 }, (_, i) => [0.08 + i * 0.05, i % 2 ? 0.86 : 0.91]), [0.95, 0.86]])],
  cat: () => [S('orange', [...ring(0.5, 0.55, 0.2, 0.27, -2.25, 4.03)]), S('orange', [[0.375, 0.34], [0.35, 0.13], [0.45, 0.285]]), S('orange', [[0.55, 0.285], [0.65, 0.13], [0.625, 0.34]]), S('green', ring(0.43, 0.5, 0.027, 0.046)), S('green', ring(0.57, 0.5, 0.027, 0.046)), S('red', [[0.48, 0.62], [0.52, 0.62], [0.5, 0.655], [0.48, 0.62]]), S('black', [...ring(0.465, 0.66, 0.035, 0.05, 0, Math.PI, 14).reverse(), ...ring(0.535, 0.66, 0.035, 0.05, Math.PI, 0, 14)]), ...[-1, 1].flatMap((d) => [-0.04, 0, 0.04].map((y) => S('black', [[0.5 + d * 0.1, 0.63 + y * 0.6], [0.5 + d * 0.29, 0.61 + y * 1.8]])))],
  star: () => [S('violet', Array.from({ length: 6 }, (_, i) => [0.5 + 0.3 * Math.cos(-Math.PI / 2 + i * 0.8 * Math.PI), 0.53 + 0.424 * Math.sin(-Math.PI / 2 + i * 0.8 * Math.PI)]))],
  swirl: () => [S('blue', Array.from({ length: 260 }, (_, i) => { const a = i * 0.13, r = 0.0088 * a; return [0.5 + r * Math.cos(a), 0.5 + r * 1.414 * Math.sin(a)]; }))],
};
let art = SHOWS.house(), color = 'red', start = ways(hold(spot([0.5, 0.5])))[5], steps = [], who = [], now = 0, frame = 0, turnView = -0.42, tiltView = 0.5;

// Title in fridge magnets.
$('title').innerHTML = 'Draw me something'.split(' ').map((word, w) => `<span>${[...word].map((c, i) => `<i style="color:${['#ef3e4a', '#1f8fe0', '#2fae57', '#ff7f1f', '#8a4fd8'][(i * 2 + w * 3) % 5]};transform:rotate(${Math.round(Math.sin(i * 3.1 + w * 2) * 9)}deg) translateY(${Math.round(Math.cos(i * 2.3 + w) * 4)}px)">${c}</i>`).join('')}</span>`).join(' ');

function crayonLine(c, points, ink, wide) {
  c.strokeStyle = ink; c.lineWidth = wide; c.lineCap = c.lineJoin = 'round'; c.beginPath();
  points.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](...p)); if (points.length === 1) c.lineTo(points[0][0] + 0.1, points[0][1]);
  c.stroke();
}
function sheet() {
  const c = $('paper').getContext('2d'); c.clearRect(0, 0, 1050, 742);
  for (const s of art) crayonLine(c, s.points.map(([u, v]) => [u * 1050, v * 742]), COLORS[s.color], 13);
}

// A small camera. Points are metres, out come pixels and how far away they are.
function camera(w, h, turn, tilt, look, zoom) {
  const ct = Math.cos(turn), st = Math.sin(turn), cl = Math.cos(tilt), sl = Math.sin(tilt);
  return ([x, y, z]) => {
    const a = x - look[0], b = y - look[1], e = z - look[2], side = -st * a + ct * b, deep = ct * a + st * b;
    const up = e * cl - deep * sl, far = 2.6 - (deep * cl + e * sl), k = (zoom * 2.6) / far;
    return [w / 2 + side * k, h / 2 - up * k, far, k];
  };
}
const PARTS = [[0, 1, 0.062], [1, 2, 0.06], [2, 3, 0.052], [3, 4, 0.05], [4, 5, 0.043], [5, 6, 0.041], [6, 7, 0.04], [7, 8, 0.036]];
function arm(c, w, h, q, ink, see, extra = () => {}) {
  const quad = (points, fill, edge) => { c.beginPath(); points.map((p) => see(p)).forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](p[0], p[1])); c.closePath(); c.fillStyle = fill; c.fill(); if (edge) { c.strokeStyle = edge; c.lineWidth = w / 420; c.stroke(); } };
  c.fillStyle = '#d9f1ea'; c.fillRect(0, 0, w, h);
  quad([[-0.32, -0.55, 0], [0.78, -0.55, 0], [0.78, 0.55, 0], [-0.32, 0.55, 0]], '#f3b37a', INK);
  quad([[0, 0], [1, 0], [1, 1], [0, 1]].map((p) => spot(p)), '#ffffff', '#c98a50');
  extra();
  const b = bones(q), flat = see([0, 0, 0])[3];
  c.lineCap = c.lineJoin = 'round'; c.globalAlpha = 0.17; c.strokeStyle = INK;
  c.beginPath(); b.slice(0, 9).forEach((p, i) => { const [x, y] = see([p[0] + p[2] * 0.25, p[1] - p[2] * 0.12, 0]); c[i ? 'lineTo' : 'moveTo'](x, y); }); c.lineWidth = 0.075 * flat; c.stroke(); c.globalAlpha = 1;
  const parts = PARTS.map(([i, j, r]) => { const p = see(b[i]), s = see(b[j]); return { p, s, far: (p[2] + s[2]) / 2, wide: r * 2 * ((p[3] + s[3]) / 2) }; });
  const tipAt = see(b[9]), wrist = see(b[8]);
  parts.push({ p: wrist, s: tipAt, far: (wrist[2] + tipAt[2]) / 2 - 0.02, wide: 0.022 * tipAt[3], ink });
  for (const { p, s, wide, ink: own } of parts.sort((x, y) => y.far - x.far)) {
    const bar = (width, paint, dx = 0) => { c.strokeStyle = paint; c.lineWidth = width; c.beginPath(); c.moveTo(p[0] + dx, p[1] + dx); c.lineTo(s[0] + dx, s[1] + dx); c.stroke(); };
    bar(wide + w / 170, INK); bar(wide, own || '#eef3fa'); bar(wide * 0.3, own ? '#ffffff66' : '#ffffff', -wide * 0.18);
    if (!own) for (const e of [p, s]) { c.beginPath(); c.arc(e[0], e[1], wide * 0.36, 0, 7); c.fillStyle = '#1f8fe0'; c.fill(); }
  }
}
function robot() {
  const c = $('robot').getContext('2d'), see = camera(1050, 832, turnView, tiltView, [0.27, 0, 0.22], 1000);
  let k = 0; while (k < steps.length - 1 && steps[k + 1].t <= now) k++;
  const a = steps[k], b = steps[k + 1], part = b && b.t > a.t ? (now - a.t) / (b.t - a.t) : 0;
  const q = !a ? start : b ? a.q.map((v, i) => v + (b.q[i] - v) * part) : a.q;
  arm(c, 1050, 832, q, COLORS[who[Math.min(k + 1, who.length - 1)]] || COLORS[color], see, () => {
    let line = [], ink = null;
    const done = () => { if (line.length > 1) crayonLine(c, line, ink, 7); line = []; };
    for (let i = 1; i <= k; i++) { if (steps[i].down) { if (!line.length) { ink = COLORS[who[i]]; line.push(see(steps[i - 1].p)); } line.push(see(steps[i].p)); } else done(); }
    if (b?.down) { if (!line.length) { ink = COLORS[who[k + 1]]; line.push(see(a.p)); } line.push(see(tip(q))); }
    done();
  });
}
function plan() {
  steps = perform(art.map((s) => s.points), start); who = [];
  // Which crayon each step belongs to: a new stroke begins when the tip has just come down.
  let n = -1, was = 0; for (const s of steps) { if (s.down && !was) n++; was = s.down; who.push(art[Math.max(0, was ? n : Math.min(n + 1, art.length - 1))]?.color); }
  const s = sums(steps), busy = Math.max(...s.turned), most = s.turned.indexOf(busy);
  const names = ['base', 'shoulder', 'elbow', 'first wrist', 'second wrist', 'last wrist'];
  $('facts').innerHTML = steps.length ? [[`${s.seconds.toFixed(1)} s`, 'to draw it'], [`${(s.drawn * 100).toFixed(0)} cm`, 'of crayon on paper'], [steps.length.toLocaleString('en-CA'), 'spots where it worked out all six joints'], [`${Math.round(busy).toLocaleString('en-CA')}°`, `turned by its ${names[most]}, the busiest joint`]].map(([b, t]) => `<div><b>${b}</b>${t}</div>`).join('') : '<div>Draw something first.</div>';
}
function go() {
  cancelAnimationFrame(frame); plan(); if (!steps.length) { robot(); return; }
  const end = steps.at(-1).t; if (still) { now = end; return robot(); }
  const began = performance.now(), fast = Math.max(1, end / 14);
  const tick = (t) => { now = Math.min(end, ((t - began) / 1000) * fast); robot(); if (now < end) frame = requestAnimationFrame(tick); };
  frame = requestAnimationFrame(tick);
}
function rest() { cancelAnimationFrame(frame); plan(); now = 0; robot(); }

// Drawing by hand.
let stroke = null;
const where = (e, el) => { const b = el.getBoundingClientRect(); return [Math.min(0.99, Math.max(0.01, (e.clientX - b.left) / b.width)), Math.min(0.99, Math.max(0.01, (e.clientY - b.top) / b.height))]; };
$('paper').onpointerdown = (e) => { $('paper').setPointerCapture(e.pointerId); stroke = S(color, [where(e, $('paper'))]); art.push(stroke); sheet(); };
$('paper').onpointermove = (e) => { if (!stroke) return; const p = where(e, $('paper')), l = stroke.points.at(-1); if (Math.hypot(p[0] - l[0], (p[1] - l[1]) * 0.7) > 0.006) { stroke.points.push(p); sheet(); } };
$('paper').onpointerup = $('paper').onpointercancel = () => { if (stroke) { stroke = null; rest(); } };
$('crayons').innerHTML = Object.entries(COLORS).map(([k, v]) => `<button class="crayon" data-color="${k}" style="--c:${v}" aria-label="${k} crayon" aria-pressed="${k === color}"></button>`).join('');
$('crayons').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; color = b.dataset.color; document.querySelectorAll('.crayon').forEach((x) => x.setAttribute('aria-pressed', x === b)); };
document.querySelectorAll('[data-show]').forEach((b) => { b.onclick = () => { art = SHOWS[b.dataset.show](); sheet(); go(); }; });
$('undo').onclick = () => { art.pop(); sheet(); rest(); };
$('clear').onclick = () => { art = []; sheet(); rest(); };
$('go').onclick = go;
$('end').onclick = () => { cancelAnimationFrame(frame); plan(); now = steps.at(-1)?.t || 0; robot(); };
$('save').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([program(art.map((s) => s.points))], { type: 'text/plain' })); a.download = 'drawing.script'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
let spin = null;
$('robot').onpointerdown = (e) => { spin = [e.clientX, e.clientY, turnView, tiltView]; $('robot').setPointerCapture(e.pointerId); };
$('robot').onpointermove = (e) => { if (!spin) return; turnView = spin[2] - (e.clientX - spin[0]) / 180; tiltView = Math.min(1.5, Math.max(0.05, spin[3] + (e.clientY - spin[1]) / 220)); robot(); };
$('robot').onpointerup = $('robot').onpointercancel = () => { spin = null; };

// Two dots and two ways between them.
let dots = [[0.08, 0.16], [0.92, 0.86]], held = -1;
function bendy() {
  const c = $('bend').getContext('2d'), at = ([u, v]) => [u * 1050, v * 742], back = ([x, y]) => at([0.5 + (y - PAPER.y) / PAPER.wide, 0.5 + (x - PAPER.x) / PAPER.tall]);
  const s = shortcut(dots[0], dots[1], start); c.clearRect(0, 0, 1050, 742);
  crayonLine(c, dots.map(at), COLORS.blue, 11); crayonLine(c, s.trail.map(back), COLORS.red, 11);
  for (const d of dots) { const [x, y] = at(d); c.beginPath(); c.arc(x, y, 27, 0, 7); c.fillStyle = INK; c.fill(); c.beginPath(); c.arc(x, y, 12, 0, 7); c.fillStyle = '#fff'; c.fill(); }
  const side = s.sideways * 100, up = s.highest * 100;
  $('off').textContent = side < 0.15 ? 'Between these two dots it happens to come out straight.' : `Between these two dots it swings ${side.toFixed(1)} cm wide${up > 0.25 ? `, and lifts ${up.toFixed(1)} cm off the paper` : ''}.`;
}
const bend = $('bend');
bend.onpointerdown = (e) => { const p = where(e, bend); held = +(Math.hypot(p[0] - dots[1][0], p[1] - dots[1][1]) < Math.hypot(p[0] - dots[0][0], p[1] - dots[0][1])); bend.setPointerCapture(e.pointerId); dots[held] = p; bendy(); };
bend.onpointermove = (e) => { if (held >= 0) { dots[held] = where(e, bend); bendy(); } };
bend.onpointerup = bend.onpointercancel = () => { held = -1; };
bend.onkeydown = (e) => { const m = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }[e.key]; if (m) { e.preventDefault(); dots[1] = dots[1].map((v, i) => Math.min(0.99, Math.max(0.01, v + m[i]))); bendy(); } };

// The eight poses.
const poses = ways(hold(spot([0.5, 0.5])));
$('eight').innerHTML = poses.map((q, i) => { const bad = lowest(q) < 0.02; return `<button data-pose="${i}" class="${bad ? 'bad' : ''}" aria-pressed="${i === 5}"${bad ? ' disabled' : ''}><canvas width="520" height="430"></canvas>${bad ? 'Elbow through the table' : `Way ${poses.slice(0, i + 1).filter((p) => lowest(p) >= 0.02).length}`}</button>`; }).join('');
document.querySelectorAll('#eight button').forEach((b, i) => {
  const c = b.querySelector('canvas').getContext('2d'), bad = lowest(poses[i]) < 0.02;
  arm(c, 520, 430, poses[i], COLORS.red, camera(520, 430, -0.62, bad ? 0.12 : 0.3, [0.26, 0, bad ? 0.1 : 0.22], 430));
  b.onclick = () => { start = poses[i]; document.querySelectorAll('#eight button').forEach((x) => x.setAttribute('aria-pressed', x === b)); bendy(); go(); $('robot').scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' }); };
});
sheet(); plan(); robot(); bendy(); if (!still) setTimeout(go, 500);
window.pen = { at: (part) => { cancelAnimationFrame(frame); now = part * steps.at(-1).t; robot(); }, show: (k) => { art = SHOWS[k](); sheet(); plan(); }, dots: (a) => { dots = a; bendy(); } };

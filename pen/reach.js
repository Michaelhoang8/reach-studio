// Where the joints have to go so a crayon follows a line. No page code in here.
import { MODEL, fk, multiply } from '../arm.js';

export const CRAYON = 0.12; // metres from the wrist plate to the tip
export const PAPER = { x: 0.46, y: 0, wide: 0.42, tall: 0.297 }; // A3 lying in front of the robot
export const LIFT = 0.03;
export const TOP = { joint: Math.PI, pen: 0.25, push: 0.6 }; // rad/s, m/s, m/s²

export const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
export const near = (a, b) => b + wrap(a - b);

function link(i, t) {
  const c = Math.cos(t), s = Math.sin(t), ca = Math.cos(MODEL.alpha[i]), sa = Math.sin(MODEL.alpha[i]), a = MODEL.a[i];
  return [c, -s * ca, s * sa, a * c, s, c * ca, -c * sa, a * s, 0, sa, ca, MODEL.d[i], 0, 0, 0, 1];
}
export function undo(m) {
  const [a, b, c, x, d, e, f, y, g, h, i, z] = m;
  return [a, d, g, -(a * x + d * y + g * z), b, e, h, -(b * x + e * y + h * z), c, f, i, -(c * x + f * y + i * z), 0, 0, 0, 1];
}

// The wrist plate for a crayon tip at a spot, pointing straight down.
export function hold([x, y, z]) { return [0, 1, 0, x, 1, 0, 0, y, 0, 0, -1, z + CRAYON, 0, 0, 0, 1]; }
export function tip(q) { const m = fk(q).matrix; return [m[3] + CRAYON * m[2], m[7] + CRAYON * m[6], m[11] + CRAYON * m[10]]; }

// Every way the arm can reach a pose: up to two shoulders, two wrists and two elbows.
export function ways(pose) {
  const [a2, a3] = [MODEL.a[1], MODEL.a[2]], [, , , d4, , d6] = MODEL.d, out = [];
  const p = [pose[3], pose[7], pose[11]], wx = p[0] - d6 * pose[2], wy = p[1] - d6 * pose[6], flat = Math.hypot(wx, wy);
  if (flat < d4) return out;
  for (const side of [1, -1]) {
    const t1 = Math.atan2(wy, wx) + side * Math.acos(d4 / flat) + Math.PI / 2, s1 = Math.sin(t1), c1 = Math.cos(t1);
    const c5 = (p[0] * s1 - p[1] * c1 - d4) / d6;
    if (Math.abs(c5) > 1 + 1e-9) continue;
    for (const flip of [1, -1]) {
      const t5 = flip * Math.acos(Math.max(-1, Math.min(1, c5))), s5 = Math.sin(t5);
      if (Math.abs(s5) < 1e-6) continue; // the last joint can be anywhere, so there is no single answer
      const t6 = Math.atan2(-(pose[1] * s1 - pose[5] * c1) / s5, (pose[0] * s1 - pose[4] * c1) / s5);
      const wrist = multiply(multiply(undo(link(0, t1)), pose), undo(multiply(link(4, t5), link(5, t6))));
      const k = multiply(wrist, undo(link(3, 0))), x = k[3], y = k[7], c3 = (x * x + y * y - a2 * a2 - a3 * a3) / (2 * a2 * a3);
      if (Math.abs(c3) > 1) continue;
      for (const bend of [1, -1]) {
        const t3 = bend * Math.acos(c3), t2 = Math.atan2(y, x) - Math.atan2(a3 * Math.sin(t3), a2 + a3 * Math.cos(t3));
        const last = multiply(undo(multiply(link(1, t2), link(2, t3))), wrist);
        out.push([t1, t2, t3, Math.atan2(last[4], last[0]), t5, t6].map(wrap));
      }
    }
  }
  return out;
}

// The way that needs the least turning from where the arm is now.
export function closest(pose, from) {
  let best = null, least = Infinity;
  for (const way of ways(pose)) {
    const q = way.map((a, i) => near(a, from[i])), turn = Math.max(...q.map((a, i) => Math.abs(a - from[i])));
    if (turn < least) { least = turn; best = q; }
  }
  return best;
}

// The arm's corners, for drawing it and for checking it stays off the table.
export function bones(q) {
  const m = fk(q).frames, at = (k) => [m[k][3], m[k][7], m[k][11]], out = (k) => [m[k][2], m[k][6], m[k][10]], move = (p, d, by) => p.map((v, i) => v + d[i] * by);
  const s = at(1), side = out(1);
  return [[0, 0, 0], s, move(s, side, 0.138), move(at(2), side, 0.138), move(at(2), side, 0.007), move(at(3), side, 0.007), at(4), at(5), at(6), tip(q)];
}
export const lowest = (q) => Math.min(...bones(q).slice(1, 9).map((p) => p[2]));

// Paper is measured from 0 to 1, left to right and top to bottom, for someone facing the robot.
export const spot = ([u, v], z = 0) => [PAPER.x + (v - 0.5) * PAPER.tall, PAPER.y + (u - 0.5) * PAPER.wide, z];

function straight(a, b, gap = 0.002) {
  const far = Math.hypot(...a.map((v, i) => b[i] - v)), n = Math.max(1, Math.ceil(far / gap));
  return Array.from({ length: n }, (_, k) => a.map((v, i) => v + ((b[i] - v) * (k + 1)) / n));
}

// Turn strokes on paper into a timed list of joint angles.
export function perform(strokes, start) {
  const path = [];
  let at = null;
  for (const stroke of strokes) {
    if (!stroke.length) continue;
    const spots = stroke.map((p) => spot(p)), above = spot(stroke[0], LIFT);
    path.push(...(at ? straight(at, above).map((p) => [p, 0]) : [[above, 0]]), ...straight(above, spots[0]).map((p) => [p, 0]));
    for (let i = 1; i < spots.length; i++) path.push(...straight(spots[i - 1], spots[i]).map((p) => [p, 1]));
    at = spot(stroke.at(-1), LIFT); path.push(...straight(spots.at(-1), at).map((p) => [p, 0]));
  }
  let q = start;
  const steps = path.map(([p, down]) => { q = closest(hold(p), q); if (!q) throw Error('Out of reach'); return { p, down, q }; });
  // The fastest the tip may go at each step, then make sure it can speed up and slow down in time.
  const gap = steps.map((s, i) => (i ? Math.hypot(...s.p.map((v, k) => v - steps[i - 1].p[k])) : 0));
  const top = steps.map((s, i) => {
    if (!i || i === steps.length - 1 || steps[i + 1].down !== s.down) return 0;
    const turn = Math.max(...s.q.map((a, k) => Math.abs(a - steps[i - 1].q[k]))), a = s.p.map((v, k) => v - steps[i - 1].p[k]), b = steps[i + 1].p.map((v, k) => v - s.p[k]);
    const bend = a.reduce((t, v, k) => t + v * b[k], 0) / (gap[i] * gap[i + 1] || 1);
    return Math.min(TOP.pen * Math.max(0.05, bend), gap[i] ? (TOP.joint * gap[i]) / turn : TOP.pen);
  });
  for (let i = 1; i < steps.length; i++) top[i] = Math.min(top[i], Math.sqrt(top[i - 1] ** 2 + 2 * TOP.push * gap[i]));
  for (let i = steps.length - 2; i >= 0; i--) top[i] = Math.min(top[i], Math.sqrt(top[i + 1] ** 2 + 2 * TOP.push * gap[i + 1]));
  let t = 0;
  steps.forEach((s, i) => { if (i) t += gap[i] ? (2 * gap[i]) / Math.max(1e-3, top[i] + top[i - 1]) : 0; s.t = t; });
  return steps;
}

export function sums(steps) {
  const turned = [0, 0, 0, 0, 0, 0];
  let drawn = 0, miss = 0;
  steps.forEach((s, i) => {
    miss = Math.max(miss, Math.hypot(...tip(s.q).map((v, k) => v - s.p[k])));
    if (!i) return;
    s.q.forEach((a, k) => { turned[k] += Math.abs(a - steps[i - 1].q[k]); });
    if (s.down) drawn += Math.hypot(...s.p.map((v, k) => v - steps[i - 1].p[k]));
  });
  return { seconds: steps.at(-1)?.t || 0, drawn, miss, turned: turned.map((a) => (a * 180) / Math.PI) };
}

// Two ways from one spot to another: turn every joint evenly, or keep the tip on the line.
export function shortcut(a, b, from, n = 60) {
  const qa = closest(hold(spot(a)), from), qb = closest(hold(spot(b)), qa), A = spot(a), B = spot(b), d = B.map((v, i) => v - A[i]), far = Math.hypot(...d);
  const trail = Array.from({ length: n + 1 }, (_, i) => tip(qa.map((v, k) => v + ((qb[k] - v) * i) / n)));
  const off = trail.map((p) => { const r = p.map((v, i) => v - A[i]), along = r.reduce((s, v, i) => s + v * d[i], 0) / (far || 1); return [along, Math.hypot(r[0] - (d[0] * along) / far, r[1] - (d[1] * along) / far), p[2]]; });
  return { qa, qb, trail, off, sideways: Math.max(...off.map((o) => o[1])), deepest: Math.min(...off.map((o) => o[2])), highest: Math.max(...off.map((o) => o[2])) };
}

// The same drawing as a program the real arm's controller reads.
export function program(strokes) {
  const f = (v) => v.toFixed(5), pose = (p) => `p[${f(p[0])}, ${f(p[1])}, ${f(p[2])}, 2.22144, 2.22144, 0]`, first = strokes.find((s) => s.length);
  const lines = ['# Hold the crayon 12 cm below the wrist plate. Paper is A3, flat, 46 cm in front of the base.', '# Try it in a simulator and at low speed first.', 'def draw():', `  set_tcp(p[0, 0, ${CRAYON}, 0, 0, 0])`];
  if (first) lines.push(`  movej(${pose(spot(first[0], LIFT))}, a=0.6, v=0.5)`);
  for (const s of strokes) {
    if (!s.length) continue;
    lines.push(`  movel(${pose(spot(s[0], LIFT))}, a=0.6, v=0.25)`, `  movel(${pose(spot(s[0]))}, a=0.6, v=0.05)`);
    for (let i = 1; i < s.length; i++) lines.push(`  movep(${pose(spot(s[i]))}, a=0.6, v=0.1, r=0.0005)`);
    lines.push(`  movel(${pose(spot(s.at(-1), LIFT))}, a=0.6, v=0.25)`);
  }
  return [...lines, 'end', 'draw()', ''].join('\n');
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fk, jacobian, matrixPose, solveIK } from '../arm.js';
import { page } from './build.mjs';
import { closest, hold, LIFT, lowest, perform, program, shortcut, spot, sums, tip, TOP, ways } from './reach.js';

const middle = hold(spot([0.5, 0.5])), start = ways(middle)[5];
const near = (a, b, by) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);
const zig = [[[0.1, 0.1], [0.9, 0.2], [0.15, 0.6], [0.85, 0.9]], [[0.5, 0.1], [0.5, 0.9]]];

test('all eight ways really hold the crayon there, and all differ', () => {
  const all = ways(middle);
  assert.equal(all.length, 8);
  for (const q of all) fk(q).matrix.forEach((v, i) => near(v, middle[i], 1e-12));
  assert.equal(new Set(all.map((q) => q.map((a) => a.toFixed(3)).join())).size, 8);
  assert.equal(all.filter((q) => lowest(q) > 0.02).length, 4);
});

test('random poses are found again among the exact answers', () => {
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647) * 2 * Math.PI - Math.PI; };
  for (let n = 0; n < 400; n++) {
    const q = Array.from({ length: 6 }, random);
    if (Math.abs(Math.sin(q[4])) < 0.05 || Math.abs(Math.sin(q[2])) < 0.05) continue;
    const back = closest(fk(q).matrix, q);
    back.forEach((a, i) => near(a, q[i], 1e-6));
  }
});

test('it agrees with the solver that guesses and improves', () => {
  const from = start.map((a) => a + 0.05), target = hold(spot([0.6, 0.4])), exact = closest(target, from);
  const { xyz, rpy } = matrixPose(target), guessed = solveIK({ xyz, rpy, seed: from });
  assert.equal(guessed.status, 'converged');
  guessed.q.forEach((a, i) => near(a, exact[i], 1e-3));
});

test('a drawing stays on its line, inside every speed limit, and never jumps', () => {
  const steps = perform(zig, start), total = sums(steps);
  assert.ok(total.miss < 1e-12);
  for (let i = 1; i < steps.length; i++) {
    const dt = steps[i].t - steps[i - 1].t, far = Math.hypot(...steps[i].p.map((v, k) => v - steps[i - 1].p[k]));
    assert.ok(dt > 0 && far / dt <= TOP.pen * 1.001);
    steps[i].q.forEach((a, k) => { assert.ok(Math.abs(a - steps[i - 1].q[k]) < 0.05); assert.ok(Math.abs(a - steps[i - 1].q[k]) / dt < TOP.joint * 1.05); });
    if (steps[i].down) near(steps[i].p[2], 0, 1e-12);
  }
  near(steps.at(-1).p[2], LIFT, 1e-12);
});

test('every corner of the paper can be reached from each pose that clears the table', () => {
  for (const from of ways(middle).filter((q) => lowest(q) > 0.02)) {
    const steps = perform([[[0.01, 0.01], [0.99, 0.01], [0.99, 0.99], [0.01, 0.99], [0.01, 0.01]]], from);
    for (const s of steps) assert.ok(lowest(s.q) > 0.01);
  }
});

test('turning every joint evenly starts and ends right but bulges in between', () => {
  const s = shortcut([0.08, 0.16], [0.92, 0.86], start), a = spot([0.08, 0.16]), b = spot([0.92, 0.86]);
  tip(s.qa).forEach((v, i) => near(v, a[i], 1e-9)); tip(s.qb).forEach((v, i) => near(v, b[i], 1e-9));
  near(s.sideways, 0.047, 0.001);
});

test('small moves match the slope the Jacobian predicts', () => {
  const j = jacobian(start), nudge = 1e-6;
  for (let k = 0; k < 6; k++) {
    const q = start.map((a, i) => a + (i === k ? nudge : 0)), a = fk(start).position, b = fk(q).position;
    for (let r = 0; r < 3; r++) near((b[r] - a[r]) / nudge, j[r][k], 1e-5);
  }
});

test('the saved program lifts between strokes and has one move per point', () => {
  const text = program(zig), poses = text.match(/p\[[^\]]+\]/g);
  assert.match(text, /^def draw\(\):$/m); assert.match(text, /\nend\ndraw\(\)\n$/);
  assert.equal(text.match(/movep/g).length, 4);
  assert.equal(poses.length, 1 + 1 + 6 + 4);
  assert.ok(!/NaN|undefined/.test(text) && !/NaN|undefined/.test(program([])));
});

test('the committed page is current', () => {
  assert.equal(readFileSync(new URL('index.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n'), page());
});

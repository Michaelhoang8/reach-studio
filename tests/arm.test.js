import test from "node:test";
import assert from "node:assert/strict";
import {
  HOME,
  DEFAULT_LIMITS,
  fk,
  jacobian,
  matrixPose,
  poseMatrix,
  rotationError,
  solveIK,
  norm,
  validateJoints,
} from "../arm.js";
import {
  planStudy,
  defaultStudy,
  sampleSegment,
  stateAt,
  segmentDistance,
  validateStudy,
} from "../motion.js";
const close = (a, b, t = 1e-9) =>
  assert.ok(Math.abs(a - b) < t, `${a} differs from ${b}`);
let state = 41;
const random = () =>
  (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32;

test("nominal zero pose has independently summed offsets and orthogonal orientation", () => {
  const k = fk([0, 0, 0, 0, 0, 0]);
  [-0.8172, -0.2329, 0.0628].forEach((v, i) => close(k.position[i], v));
  close(k.matrix[0], 1);
  close(k.matrix[6], -1);
  close(k.matrix[9], 1);
});
test("Jacobian matches central position and world angular derivatives for 80 joint poses", () => {
  for (let k = 0; k < 80; k++) {
    const q = HOME.map(() => 5 * (random() - 0.5)),
      j = jacobian(q),
      base = fk(q).matrix,
      h = 1e-6;
    for (let c = 0; c < 6; c++) {
      const plus = [...q],
        minus = [...q];
      plus[c] += h;
      minus[c] -= h;
      const a = fk(plus).matrix,
        b = fk(minus).matrix;
      [3, 7, 11].forEach((index, r) =>
        close((a[index] - b[index]) / (2 * h), j[r][c], 1e-8),
      );
      const derivative = Array.from({ length: 9 }, (_, i) => {
        const r = Math.floor(i / 3),
          col = i % 3;
        let sum = 0;
        for (let t = 0; t < 3; t++)
          sum += ((a[r * 4 + t] - b[r * 4 + t]) * base[col * 4 + t]) / (2 * h);
        return sum;
      });
      [derivative[7], derivative[2], derivative[3]].forEach((v, r) =>
        close(v, j[r + 3][c], 1e-8),
      );
    }
  }
});
test("orientation logarithm handles zero, tiny and near-pi rotations without losing sign", () => {
  const origin = poseMatrix([0, 0, 0], [0, 0, 0]);
  for (const angle of [
    0,
    1e-10,
    0.4,
    Math.PI - 1e-7,
    -Math.PI + 1e-7,
    Math.PI,
  ]) {
    const target = poseMatrix([0, 0, 0], [angle, 0, 0]),
      error = rotationError(target, origin);
    close(Math.abs(error[0]), Math.abs(angle), 1e-7);
    close(error[1], 0);
    close(error[2], 0);
    if (Math.abs(angle) < Math.PI - 1e-8)
      assert.equal(Math.sign(error[0]), Math.sign(angle));
  }
});
test("RPY conversion preserves the rotation at gimbal lock and ordinary poses", () => {
  for (const rpy of [
    [0.4, 0.3, -0.8],
    [0.7, Math.PI / 2, 0.3],
    [-0.2, -Math.PI / 2, 1.4],
  ]) {
    const m = poseMatrix([0.1, 0.2, 0.3], rpy),
      p = matrixPose(m),
      restored = poseMatrix(p.xyz, p.rpy);
    m.forEach((v, i) => close(v, restored[i], 1e-8));
  }
});
test("six-axis inverse solution meets both pose tolerances with decreasing weighted residual", () => {
  const target = matrixPose(fk([0.45, -1.2, 1.5, -1.8, -1.2, 0.4]).matrix),
    result = solveIK({ ...target });
  assert.equal(result.status, "converged");
  assert.ok(result.positionError < 1e-4);
  assert.ok(result.orientationError < 1e-3);
  result.trace.forEach((s, i) => {
    validateJoints(s.q);
    if (i) assert.ok(s.cost < result.trace[i - 1].cost);
  });
});
test("local IK behavior is measured on 200 deterministic reachable nearby poses", () => {
  let converged = 0;
  for (let i = 0; i < 200; i++) {
    const truth = HOME.map(() => 4 * (random() - 0.5)),
      seed = truth.map((x) => x + 0.15 * (random() - 0.5));
    const target = matrixPose(fk(truth).matrix),
      result = solveIK({ ...target, seed });
    if (result.status === "converged") {
      converged++;
      assert.ok(result.positionError < 1e-4 && result.orientationError < 1e-3);
    }
    result.trace.forEach((s) => validateJoints(s.q));
  }
  assert.ok(converged >= 190, `Only ${converged}/200 converged`);
});
test("locked intervals, unreachable targets and finite-budget outcomes remain explicit", () => {
  const locked = HOME.map((x) => [x, x]);
  const target = { xyz: [2, 0, 0], rpy: [0, 0, 0] },
    result = solveIK({ ...target, limits: locked });
  assert.equal(result.status, "stationary");
  assert.deepEqual(result.q, HOME);
  assert.ok(result.positionError > 1);
  const limited = solveIK({ ...target, iterations: 1 });
  assert.equal(limited.status, "iteration-limit");
  assert.equal(limited.trace.length, 2);
});
test("invalid joint, target, limit and iteration contracts fail before solving", () => {
  for (const q of [[0], Array(6), [0, 0, 0, 0, NaN, 0], [0, 0, 0, 0, "0", 0]])
    assert.throws(() => fk(q));
  assert.throws(() =>
    solveIK({ xyz: [0, 0, 0], rpy: [0, 0, 0], iterations: 1.5 }),
  );
  assert.throws(() => solveIK({ xyz: [Infinity, 0, 0], rpy: [0, 0, 0] }));
  assert.throws(() =>
    validateJoints(
      HOME,
      DEFAULT_LIMITS.map(() => [1, -1]),
    ),
  );
});
test("quintic endpoint derivatives and analytic extrema obey chosen limits", () => {
  const plan = planStudy(defaultStudy());
  for (const segment of plan.segments) {
    const first = sampleSegment(segment.from, segment.to, 0, segment.duration),
      last = sampleSegment(
        segment.from,
        segment.to,
        segment.duration,
        segment.duration,
      );
    assert.deepEqual(first.q, segment.from);
    last.q.forEach((v, i) => close(v, segment.to[i]));
    for (const endpoint of [first, last])
      for (const value of [...endpoint.velocity, ...endpoint.acceleration])
        close(value, 0);
    assert.ok(segment.peakSpeed <= plan.study.speed + 1e-12);
    assert.ok(segment.peakAcceleration <= plan.study.acceleration + 1e-12);
  }
  for (const sample of plan.samples) {
    assert.ok(Math.max(...sample.velocity.map(Math.abs)) <= 0.6 + 1e-12);
    assert.ok(Math.max(...sample.acceleration.map(Math.abs)) <= 1.2 + 1e-12);
  }
  assert.deepEqual(stateAt(plan, 0).q, plan.study.waypoints[0]);
  stateAt(plan, plan.duration).q.forEach((v, i) =>
    close(v, plan.study.waypoints.at(-1)[i]),
  );
});
test("sampled sphere overlap is explicit and disabled checks stay null", () => {
  close(segmentDistance([0.5, 1, 0], [0, 0, 0], [1, 0, 0]), 1);
  close(segmentDistance([2, 0, 0], [0, 0, 0], [1, 0, 0]), 1);
  const study = defaultStudy();
  assert.equal(planStudy(study).minClearance, null);
  study.obstacle = { enabled: true, center: [0, 0, 0], radius: 0.1 };
  const plan = planStudy(study);
  assert.equal(plan.status, "sampled-overlap");
  close(plan.minClearance, -0.135);
});
test("study imports are owned, bounded and reject coercion and unknown fields", () => {
  const original = defaultStudy(),
    copy = validateStudy(original);
  original.waypoints[0][0] = 1;
  assert.equal(copy.waypoints[0][0], 0);
  for (const bad of [
    { ...defaultStudy(), speed: "1" },
    { ...defaultStudy(), acceleration: 0 },
    { ...defaultStudy(), extra: true },
    { ...defaultStudy(), waypoints: [HOME] },
    {
      ...defaultStudy(),
      obstacle: { enabled: true, center: [0, 0, 0], radius: NaN },
    },
  ])
    assert.throws(() => validateStudy(bad));
});
test("single-pose drafts persist independently while planning still needs two poses", () => {
  const draft = { ...defaultStudy(), waypoints: [[...HOME]] };
  assert.equal(validateStudy(draft, true).waypoints.length, 1);
  assert.throws(() => planStudy(draft));
  const changed = defaultStudy();
  changed.waypoints[0][0] = 2;
  changed.limits[0][0] = 0;
  changed.obstacle.center[0] = 1;
  assert.equal(defaultStudy().waypoints[0][0], 0);
  assert.equal(defaultStudy().limits[0][0], -2 * Math.PI);
  assert.equal(defaultStudy().obstacle.center[0], -0.43);
});
test("disabled geometric evaluation and invalid replay times cannot imply clearance", () => {
  const plan = planStudy(defaultStudy());
  assert.equal(plan.status, "not-evaluated");
  assert.throws(() => stateAt(plan, NaN));
  assert.throws(() => sampleSegment(HOME, HOME, 0, 0));
});

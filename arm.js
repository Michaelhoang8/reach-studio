// Standard-DH nominal UR5e, in metres and radians. See model/provenance.json.
export const MODEL = Object.freeze({
  a: [0, -0.425, -0.3922, 0, 0, 0],
  d: [0.1625, 0, 0, 0.1333, 0.0997, 0.0996],
  alpha: [Math.PI / 2, 0, 0, Math.PI / 2, -Math.PI / 2, 0],
});
export const HOME = [
  0,
  -Math.PI / 2,
  Math.PI / 2,
  -Math.PI / 2,
  -Math.PI / 2,
  0,
];
export const DEFAULT_LIMITS = Array.from({ length: 6 }, () => [
  -2 * Math.PI,
  2 * Math.PI,
]);
export const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
export const sub = (a, b) => a.map((x, i) => x - b[i]);
export const norm = (a) => Math.hypot(...a);
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const identity = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export const position = (m) => [m[3], m[7], m[11]];
export function multiply(a, b) {
  return Array.from({ length: 16 }, (_, i) => {
    const r = i >> 2,
      c = i % 4;
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[r * 4 + k] * b[k * 4 + c];
    return s;
  });
}
export function finiteVector(v, n, label) {
  if (
    !Array.isArray(v) ||
    v.length !== n ||
    Array.from(v).some((x) => typeof x !== "number" || !Number.isFinite(x))
  )
    throw Error(`${label} requires ${n} finite numbers.`);
  return v;
}
export function validateJoints(q, limits = DEFAULT_LIMITS) {
  finiteVector(q, 6, "Joint pose");
  if (!Array.isArray(limits) || limits.length !== 6)
    throw Error("Six joint intervals are required.");
  limits.forEach((pair, i) => {
    finiteVector(pair, 2, "Joint limit");
    if (pair[0] > pair[1] || pair[0] < -2 * Math.PI || pair[1] > 2 * Math.PI)
      throw Error("Joint intervals must be ordered within ±360 degrees.");
    if (q[i] < pair[0] - 1e-12 || q[i] > pair[1] + 1e-12)
      throw Error(`Joint ${i + 1} is outside its interval.`);
  });
  return q;
}
export function fk(q) {
  finiteVector(q, 6, "Joint pose");
  let t = identity();
  const frames = [t],
    origins = [],
    axes = [],
    segments = [];
  for (let i = 0; i < 6; i++) {
    const c = Math.cos(q[i]),
      s = Math.sin(q[i]),
      ca = Math.cos(MODEL.alpha[i]),
      sa = Math.sin(MODEL.alpha[i]);
    origins.push(position(t));
    axes.push([t[2], t[6], t[10]]);
    const offset = multiply(t, [
      c,
      -s,
      0,
      0,
      s,
      c,
      0,
      0,
      0,
      0,
      1,
      MODEL.d[i],
      0,
      0,
      0,
      1,
    ]);
    t = multiply(t, [
      c,
      -s * ca,
      s * sa,
      MODEL.a[i] * c,
      s,
      c * ca,
      -c * sa,
      MODEL.a[i] * s,
      0,
      sa,
      ca,
      MODEL.d[i],
      0,
      0,
      0,
      1,
    ]);
    segments.push(
      [origins[i], position(offset)],
      [position(offset), position(t)],
    );
    frames.push(t);
  }
  return { matrix: t, frames, origins, axes, segments, position: position(t) };
}
export function jacobian(q) {
  const k = fk(q),
    j = Array.from({ length: 6 }, () => []);
  for (let c = 0; c < 6; c++) {
    const col = [
      ...cross(k.axes[c], sub(k.position, k.origins[c])),
      ...k.axes[c],
    ];
    col.forEach((value, r) => j[r].push(value));
  }
  return j;
}
export function poseMatrix(xyz, rpy) {
  finiteVector(xyz, 3, "Position");
  finiteVector(rpy, 3, "Orientation");
  if (
    xyz.some((x) => Math.abs(x) > 3) ||
    rpy.some((x) => Math.abs(x) > 2 * Math.PI)
  )
    throw Error("Target exceeds the bounded study range.");
  const [r, p, y] = rpy,
    cr = Math.cos(r),
    sr = Math.sin(r),
    cp = Math.cos(p),
    sp = Math.sin(p),
    cy = Math.cos(y),
    sy = Math.sin(y);
  return [
    cy * cp,
    cy * sp * sr - sy * cr,
    cy * sp * cr + sy * sr,
    xyz[0],
    sy * cp,
    sy * sp * sr + cy * cr,
    sy * sp * cr - cy * sr,
    xyz[1],
    -sp,
    cp * sr,
    cp * cr,
    xyz[2],
    0,
    0,
    0,
    1,
  ];
}
export function matrixPose(t) {
  const pitch = Math.asin(Math.max(-1, Math.min(1, -t[8])));
  const regular = Math.abs(Math.cos(pitch)) > 1e-8;
  return {
    xyz: position(t),
    rpy: [
      regular ? Math.atan2(t[9], t[10]) : 0,
      pitch,
      regular ? Math.atan2(t[4], t[0]) : Math.atan2(-t[1], t[5]),
    ],
  };
}
// World-frame logarithm of target rotation times current rotation transpose.
export function rotationError(target, current) {
  const r = Array.from({ length: 9 }, (_, i) => {
    const row = Math.floor(i / 3),
      col = i % 3;
    return (
      target[row * 4] * current[col * 4] +
      target[row * 4 + 1] * current[col * 4 + 1] +
      target[row * 4 + 2] * current[col * 4 + 2]
    );
  });
  const angle = Math.acos(
    Math.max(-1, Math.min(1, (r[0] + r[4] + r[8] - 1) / 2)),
  );
  const skew = [r[7] - r[5], r[2] - r[6], r[3] - r[1]];
  if (angle < 1e-7) return skew.map((x) => x / 2);
  if (Math.PI - angle < 1e-5) {
    const diagonal = [r[0], r[4], r[8]],
      idx = diagonal.indexOf(Math.max(...diagonal));
    const axis = [0, 0, 0];
    axis[idx] = Math.sqrt(Math.max(0, (diagonal[idx] + 1) / 2));
    for (let j = 0; j < 3; j++)
      if (j !== idx)
        axis[j] = (r[idx * 3 + j] + r[j * 3 + idx]) / (4 * axis[idx]);
    if (dot(axis, skew) < 0) axis.forEach((_, i) => (axis[i] *= -1));
    return axis.map((x) => (x * angle) / norm(axis));
  }
  return skew.map((x) => (x * angle) / (2 * Math.sin(angle)));
}
export function residual(target, q) {
  const current = fk(q).matrix,
    p = sub(position(target), position(current)),
    r = rotationError(target, current);
  return {
    position: norm(p),
    angle: norm(r),
    weighted: [...p, ...r.map((x) => x * 0.2)],
  };
}
export function linearSolve(matrix, b) {
  const a = matrix.map((row, i) => [...row, b[i]]),
    n = b.length;
  for (let k = 0; k < n; k++) {
    let pivot = k;
    for (let r = k + 1; r < n; r++)
      if (Math.abs(a[r][k]) > Math.abs(a[pivot][k])) pivot = r;
    if (Math.abs(a[pivot][k]) < 1e-15) throw Error("Singular linear system.");
    [a[k], a[pivot]] = [a[pivot], a[k]];
    const scale = a[k][k];
    for (let c = k; c <= n; c++) a[k][c] /= scale;
    for (let r = 0; r < n; r++)
      if (r !== k) {
        const factor = a[r][k];
        for (let c = k; c <= n; c++) a[r][c] -= factor * a[k][c];
      }
  }
  return a.map((row) => row[n]);
}
export function singularValues(j) {
  const a = j.map((row) => j.map((other) => dot(row, other))),
    n = a.length;
  for (let iteration = 0; iteration < 150; iteration++) {
    let p = 0,
      q = 1,
      big = 0;
    for (let r = 0; r < n; r++)
      for (let c = r + 1; c < n; c++)
        if (Math.abs(a[r][c]) > big) {
          big = Math.abs(a[r][c]);
          p = r;
          q = c;
        }
    if (big < 1e-14) break;
    const theta = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]),
      c = Math.cos(theta),
      s = Math.sin(theta);
    const pp = a[p][p],
      qq = a[q][q],
      pq = a[p][q];
    for (let k = 0; k < n; k++)
      if (k !== p && k !== q) {
        const kp = a[k][p],
          kq = a[k][q];
        a[k][p] = a[p][k] = c * kp - s * kq;
        a[k][q] = a[q][k] = s * kp + c * kq;
      }
    a[p][p] = c * c * pp - 2 * s * c * pq + s * s * qq;
    a[q][q] = s * s * pp + 2 * s * c * pq + c * c * qq;
    a[p][q] = a[q][p] = 0;
  }
  return a
    .map((row, i) => Math.sqrt(Math.max(0, row[i])))
    .sort((a, b) => b - a);
}
export function solveIK({
  xyz,
  rpy,
  seed = HOME,
  limits = DEFAULT_LIMITS,
  iterations = 250,
}) {
  validateJoints(seed, limits);
  const target = poseMatrix(xyz, rpy);
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > 500)
    throw Error("Iteration budget must be 1–500.");
  let q = [...seed],
    trace = [],
    status = "iteration-limit";
  for (let step = 0; step <= iterations; step++) {
    const error = residual(target, q);
    trace.push({
      step,
      q: [...q],
      position: error.position,
      angle: error.angle,
      cost: dot(error.weighted, error.weighted),
    });
    if (error.position < 1e-4 && error.angle < 1e-3) {
      status = "converged";
      break;
    }
    if (step === iterations) break;
    const j = jacobian(q).map((row, i) =>
      row.map((x, c) =>
        limits[c][0] === limits[c][1] ? 0 : x * (i < 3 ? 1 : 0.2),
      ),
    );
    let accepted = false;
    for (const damping of [0.003, 0.01, 0.03, 0.1, 0.3]) {
      const a = j.map((row, r) =>
        j.map(
          (other, c) => dot(row, other) + (r === c ? damping * damping : 0),
        ),
      );
      const v = linearSolve(a, error.weighted),
        delta = seed.map((_, c) =>
          j.reduce((sum, row, r) => sum + row[c] * v[r], 0),
        );
      const length = norm(delta),
        scale = Math.min(1, 0.25 / (length || 1));
      for (let backtrack = 0; backtrack < 10; backtrack++) {
        const trial = q.map((value, i) =>
          Math.max(
            limits[i][0],
            Math.min(limits[i][1], value + delta[i] * scale * 2 ** -backtrack),
          ),
        );
        const next = residual(target, trial);
        if (
          dot(next.weighted, next.weighted) <
          dot(error.weighted, error.weighted) - 1e-16
        ) {
          q = trial;
          accepted = true;
          break;
        }
      }
      if (accepted) break;
    }
    if (!accepted) {
      status = "stationary";
      break;
    }
  }
  const final = trace.at(-1),
    sigma = singularValues(
      jacobian(q).map((row, r) => row.map((x) => x * (r < 3 ? 1 : 0.2))),
    );
  return {
    status,
    q,
    trace,
    positionError: final.position,
    orientationError: final.angle,
    singularValues: sigma,
    condition: sigma.at(-1) > 1e-10 ? sigma[0] / sigma.at(-1) : null,
    target: { xyz, rpy },
    seed: [...seed],
    limits,
  };
}

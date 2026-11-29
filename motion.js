import {
  HOME,
  DEFAULT_LIMITS,
  fk,
  validateJoints,
  finiteVector,
  dot,
  sub,
  norm,
} from "./arm.js";

export const DEFAULT_OBSTACLE = {
  center: [-0.43, -0.3, 0.35],
  radius: 0.12,
  enabled: false,
};
export function segmentDistance(point, a, b) {
  const ab = sub(b, a),
    den = dot(ab, ab),
    t = den ? Math.max(0, Math.min(1, dot(sub(point, a), ab) / den)) : 0;
  return norm(
    sub(
      point,
      a.map((v, i) => v + t * ab[i]),
    ),
  );
}
export function clearance(q, obstacle) {
  if (!obstacle.enabled) return null;
  return (
    Math.min(
      ...fk(q).segments.map(([a, b]) => segmentDistance(obstacle.center, a, b)),
    ) -
    obstacle.radius -
    0.035
  );
}
export function validateStudy(input, allowDraft = false) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw Error("A study object is required.");
  const allowed = [
    "format",
    "waypoints",
    "speed",
    "acceleration",
    "obstacle",
    "limits",
  ];
  if (
    Object.keys(input).some((key) => !allowed.includes(key)) ||
    input.format !== "reach-study/v2"
  )
    throw Error("Unsupported study format or fields.");
  const {
    waypoints,
    speed,
    acceleration,
    limits = DEFAULT_LIMITS,
    obstacle = DEFAULT_OBSTACLE,
  } = input;
  if (
    !Array.isArray(waypoints) ||
    waypoints.length < (allowDraft ? 1 : 2) ||
    waypoints.length > 16
  )
    throw Error("A motion study needs 2–16 joint poses.");
  waypoints.forEach((q) => validateJoints(q, limits));
  if (
    typeof speed !== "number" ||
    !Number.isFinite(speed) ||
    speed < 0.1 ||
    speed > 2
  )
    throw Error("Study speed must be 0.1–2 rad/s.");
  if (
    typeof acceleration !== "number" ||
    !Number.isFinite(acceleration) ||
    acceleration < 0.1 ||
    acceleration > 4
  )
    throw Error("Study acceleration must be 0.1–4 rad/s².");
  if (
    !obstacle ||
    typeof obstacle !== "object" ||
    Object.keys(obstacle).some(
      (k) => !["enabled", "center", "radius"].includes(k),
    )
  )
    throw Error("Invalid keep-out shape.");
  finiteVector(obstacle.center, 3, "Sphere center");
  if (
    typeof obstacle.enabled !== "boolean" ||
    typeof obstacle.radius !== "number" ||
    !Number.isFinite(obstacle.radius) ||
    obstacle.radius < 0.02 ||
    obstacle.radius > 0.5 ||
    obstacle.center.some((x) => Math.abs(x) > 2)
  )
    throw Error("Invalid keep-out bounds.");
  return {
    format: "reach-study/v2",
    waypoints: waypoints.map((q) => [...q]),
    speed,
    acceleration,
    limits: limits.map((p) => [...p]),
    obstacle: { ...obstacle, center: [...obstacle.center] },
  };
}
export function sampleSegment(from, to, time, duration) {
  if (!Number.isFinite(time) || !Number.isFinite(duration) || duration <= 0)
    throw Error("Segment time and positive duration must be finite.");
  const u = Math.max(0, Math.min(1, time / duration)),
    s = 10 * u ** 3 - 15 * u ** 4 + 6 * u ** 5;
  const ds = (30 * u ** 2 - 60 * u ** 3 + 30 * u ** 4) / duration,
    dds = (60 * u - 180 * u ** 2 + 120 * u ** 3) / duration ** 2;
  return {
    q: from.map((v, i) => v + (to[i] - v) * s),
    velocity: from.map((v, i) => (to[i] - v) * ds),
    acceleration: from.map((v, i) => (to[i] - v) * dds),
  };
}
export function planStudy(input) {
  const study = validateStudy(input),
    segments = [],
    samples = [];
  let time = 0,
    minClearance = Infinity;
  for (let i = 1; i < study.waypoints.length; i++) {
    const from = study.waypoints[i - 1],
      to = study.waypoints[i],
      delta = to.map((v, j) => v - from[j]),
      distance = Math.max(...delta.map(Math.abs));
    const duration = Math.max(
      0.25,
      (1.875 * distance) / study.speed,
      Math.sqrt(((10 / Math.sqrt(3)) * distance) / study.acceleration),
    );
    const count = Math.max(25, Math.ceil(duration * 100));
    if (count > 15000 || samples.length + count + (i === 1 ? 1 : 0) > 100000)
      throw Error("Motion study exceeds its bounded sample budget.");
    const segment = {
      index: i - 1,
      start: time,
      duration,
      from,
      to,
      peakSpeed: (1.875 * distance) / duration,
      peakAcceleration: ((10 / Math.sqrt(3)) * distance) / duration ** 2,
    };
    segments.push(segment);
    for (let k = i === 1 ? 0 : 1; k <= count; k++) {
      const t = (duration * k) / count,
        state = sampleSegment(from, to, t, duration),
        gap = clearance(state.q, study.obstacle);
      if (gap !== null) minClearance = Math.min(minClearance, gap);
      samples.push({
        time: time + t,
        segment: i - 1,
        ...state,
        clearance: gap,
      });
    }
    time += duration;
  }
  return {
    study,
    segments,
    samples,
    duration: time,
    minClearance: minClearance === Infinity ? null : minClearance,
    status:
      minClearance === Infinity
        ? "not-evaluated"
        : minClearance < 0
          ? "sampled-overlap"
          : "sampled-clear",
    sampling:
      "At least 100 Hz, with endpoints; approximate 35 mm link capsules versus one sphere. No continuous or self-collision guarantee.",
  };
}
export function stateAt(plan, time) {
  if (!Number.isFinite(time)) throw Error("Replay time must be finite.");
  const t = Math.max(0, Math.min(plan.duration, time)),
    segment =
      plan.segments.find((s) => t <= s.start + s.duration) ||
      plan.segments.at(-1);
  return {
    ...sampleSegment(
      segment.from,
      segment.to,
      t - segment.start,
      segment.duration,
    ),
    time: t,
    segment: segment.index,
  };
}
export function defaultStudy() {
  return {
    format: "reach-study/v2",
    waypoints: [
      [...HOME],
      [0.45, -1.2, 1.5, -1.8, -1.2, 0.4],
      [-0.35, -1.7, 1.9, -1.5, -1.8, -0.4],
    ],
    speed: 0.6,
    acceleration: 1.2,
    limits: DEFAULT_LIMITS.map((pair) => [...pair]),
    obstacle: { ...DEFAULT_OBSTACLE, center: [...DEFAULT_OBSTACLE.center] },
  };
}

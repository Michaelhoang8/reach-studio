"""Independent screw-axis reference with a complete, fail-closed fixture contract."""

from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import json
import math
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SOURCE_FILES = ("arm.js", "motion.js", "scripts/reference-fixture.mjs")
METHOD = {
    "model": "ur5e-nominal-dh",
    "kinematics": "standard-dh",
    "solver": "weighted-dls",
    "trajectory": "quintic-stop-at-waypoints",
    "sample_hz": 100,
}
HOME = [0, -math.pi / 2, math.pi / 2, -math.pi / 2, -math.pi / 2, 0]
WAYPOINTS = [
    HOME,
    [0.45, -1.2, 1.5, -1.8, -1.2, 0.4],
    [-0.35, -1.7, 1.9, -1.5, -1.8, -0.4],
]
LIMITS = [[-2 * math.pi, 2 * math.pi] for _ in range(6)]
SAMPLING = (
    "At least 100 Hz, with endpoints; approximate 35 mm link capsules versus one sphere. "
    "No continuous or self-collision guarantee."
)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def strict_load(text):
    def reject_constant(value):
        raise ValueError(f"Non-finite JSON number: {value}")

    def unique_object(pairs):
        result = {}
        for key, value in pairs:
            require(key not in result, f"Duplicate JSON key: {key}")
            result[key] = value
        return result

    return json.loads(
        text, parse_constant=reject_constant, object_pairs_hook=unique_object
    )


def source_hashes(root=ROOT):
    # Matches the producer's explicit UTF-8/LF source-byte policy on Windows.
    return {
        name: hashlib.sha256(
            (root / name).read_bytes().replace(b"\r\n", b"\n")
        ).hexdigest()
        for name in SOURCE_FILES
    }


def finite_tree(value):
    if isinstance(value, float):
        require(math.isfinite(value), "Non-finite fixture value")
    elif isinstance(value, dict):
        for item in value.values():
            finite_tree(item)
    elif isinstance(value, list):
        for item in value:
            finite_tree(item)


def number(value, name):
    require(
        type(value) in (int, float) and math.isfinite(value),
        f"Invalid finite number: {name}",
    )
    return value


def array(value, shape, name):
    require(isinstance(value, list) and len(value) == shape[0], f"Wrong shape: {name}")
    if len(shape) > 1:
        for item in value:
            array(item, shape[1:], name)
    else:
        for item in value:
            number(item, name)
    return np.array(value, dtype=float)


def near(actual, expected, tolerance, name):
    error = float(np.max(np.abs(np.asarray(actual) - np.asarray(expected))))
    require(math.isfinite(error) and error <= tolerance, f"{name} mismatch: {error}")
    return error


def skew(v):
    x, y, z = v
    return np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])


def exponential(w, origin, angle):
    cross = skew(w)
    rotation = np.eye(3) + np.sin(angle) * cross + (1 - np.cos(angle)) * cross @ cross
    out = np.eye(4)
    out[:3, :3] = rotation
    out[:3, 3] = origin - rotation @ origin
    return out


def reference(q):
    # Manufacturer offsets expressed as zero-configuration base-frame screws.
    # This imports neither application matrices nor its DH/Jacobian routines.
    origins = [
        [0, 0, 0],
        [0, 0, 0.1625],
        [-0.425, 0, 0.1625],
        [-0.8172, 0, 0.1625],
        [-0.8172, -0.1333, 0.1625],
        [-0.8172, -0.1333, 0.0628],
    ]
    axes = [[0, 0, 1], [0, -1, 0], [0, -1, 0], [0, -1, 0], [0, 0, -1], [0, -1, 0]]
    rest = np.array(
        [[1, 0, 0, -0.8172], [0, 0, -1, -0.2329], [0, 1, 0, 0.0628], [0, 0, 0, 1]]
    )
    result = np.eye(4)
    for angle, axis, origin in zip(q, axes, origins, strict=True):
        result = result @ exponential(np.array(axis), np.array(origin), angle)
    return result @ rest


def reference_jacobian(q):
    pose = reference(q)
    columns = []
    for joint in range(6):
        delta = np.zeros(6)
        delta[joint] = 1e-6
        derivative = (reference(q + delta) - reference(q - delta)) / 2e-6
        omega = derivative[:3, :3] @ pose[:3, :3].T
        columns.append([*derivative[:3, 3], omega[2, 1], omega[0, 2], omega[1, 0]])
    return np.array(columns).T


def rotation_from_rpy(rpy):
    axes = np.eye(3)
    return (
        exponential(axes[2], np.zeros(3), rpy[2])
        @ exponential(axes[1], np.zeros(3), rpy[1])
        @ exponential(axes[0], np.zeros(3), rpy[0])
    )[:3, :3]


def seeded_poses():
    state = 773
    poses = []
    for _ in range(500):
        q = []
        for _ in range(6):
            state = (state * 1664525 + 1013904223) & 0xFFFFFFFF
            q.append(2 * math.pi * (2 * (state / 2**32) - 1))
        poses.append(q)
    return poses


def expected_segments():
    segments, times = [], []
    start = 0.0
    for index, (left, right) in enumerate(zip(WAYPOINTS, WAYPOINTS[1:])):
        distance = max(abs(b - a) for a, b in zip(left, right, strict=True))
        duration = max(
            0.25,
            1.875 * distance / 0.6,
            math.sqrt((10 / math.sqrt(3)) * distance / 1.2),
        )
        count = max(25, math.ceil(duration * 100))
        segments.append(
            {
                "index": index,
                "start": start,
                "duration": duration,
                "from": left,
                "to": right,
                "peakSpeed": 1.875 * distance / duration,
                "peakAcceleration": (10 / math.sqrt(3)) * distance / duration**2,
            }
        )
        times.extend(
            (index, start + duration * k / count)
            for k in range(0 if index == 0 else 1, count + 1)
        )
        start += duration
    return segments, times, start


def verify(data, expected_hashes):
    require(isinstance(data, dict), "Fixture object required")
    finite_tree(data)
    require(data.get("format") == "reach-reference/v1", "Wrong fixture format")
    require(
        type(data.get("seed")) is int and data["seed"] == 773, "Wrong generation seed"
    )
    require(data.get("method") == METHOD, "Wrong method metadata")
    require(
        type(data["method"]["sample_hz"]) is int,
        "Sampling frequency must be an integer",
    )
    require(
        set(expected_hashes) == set(SOURCE_FILES),
        "Incomplete expected source inventory",
    )
    require(
        data.get("source_sha256") == expected_hashes,
        "Source hashes do not match reviewed files",
    )
    cases = data.get("cases")
    require(
        isinstance(cases, list) and len(cases) == 500,
        "Exactly 500 seeded cases required",
    )
    for case, expected_q in zip(cases, seeded_poses(), strict=True):
        array(case["q"], (6,), "case joints")
        require(case["q"] == expected_q, "Seeded pose values/order changed")
        array(case["matrix"], (16,), "forward matrix")
        array(case["jacobian"], (6, 6), "Jacobian")
        array(case["singularValues"], (6,), "singular values")

    solutions = data.get("solutions")
    require(
        isinstance(solutions, list) and len(solutions) == 3,
        "Exactly three known inverse cases required",
    )
    for solution, truth in zip(solutions, WAYPOINTS, strict=True):
        require(
            solution["status"] == "converged", "Known inverse case did not converge"
        )
        q = array(solution["q"], (6,), "solution joints")
        require(np.all(np.abs(q) <= 2 * math.pi), "Solution exceeds joint limits")
        array(solution["seed"], (6,), "solution seed")
        require(
            solution["seed"] == HOME and solution["limits"] == LIMITS,
            "Changed solver seed/limits",
        )
        xyz = array(solution["target"]["xyz"], (3,), "target position")
        rpy = array(solution["target"]["rpy"], (3,), "target orientation")
        known, solved = reference(truth), reference(q)
        near(xyz, known[:3, 3], 1e-12, "Known target position")
        rotation = rotation_from_rpy(rpy)
        near(rotation, known[:3, :3], 1e-12, "Known target orientation")
        position_error = float(np.linalg.norm(solved[:3, 3] - xyz))
        relative = rotation @ solved[:3, :3].T
        angle_error = math.acos(float(np.clip((np.trace(relative) - 1) / 2, -1, 1)))
        require(
            position_error < 1e-4 and angle_error < 1e-3,
            "Independent inverse residual failed",
        )
        near(
            number(solution["positionError"], "position residual"),
            position_error,
            1e-10,
            "Reported position residual",
        )
        near(
            number(solution["orientationError"], "orientation residual"),
            angle_error,
            3e-8,
            "Reported orientation residual",
        )
        reported_sigma = array(
            solution["singularValues"], (6,), "solution singular values"
        )
        weighted = reference_jacobian(q) * np.array([1, 1, 1, 0.2, 0.2, 0.2])[:, None]
        sigma = np.linalg.svd(weighted, compute_uv=False)
        near(reported_sigma, sigma, 1e-7, "Solution singular values")
        near(
            number(solution["condition"], "condition ratio"),
            sigma[0] / sigma[-1],
            1e-6,
            "Condition ratio",
        )
        trace = solution["trace"]
        require(
            isinstance(trace, list) and 1 <= len(trace) <= 301,
            "Incomplete or oversized solve trace",
        )
        require(
            trace[0]["q"] == HOME and trace[-1]["q"] == solution["q"],
            "Trace endpoints changed",
        )
        for index, step in enumerate(trace):
            require(
                type(step["step"]) is int and step["step"] == index,
                "Wrong solver step order",
            )
            trace_q = array(step["q"], (6,), "trace joints")
            require(
                np.all(np.abs(trace_q) <= 2 * math.pi), "Trace outside joint limits"
            )
            for field in ("position", "angle", "cost"):
                require(number(step[field], field) >= 0, "Negative solver residual")
            trace_pose = reference(trace_q)
            trace_position = np.linalg.norm(trace_pose[:3, 3] - xyz)
            trace_relative = rotation @ trace_pose[:3, :3].T
            trace_angle = math.acos(
                float(np.clip((np.trace(trace_relative) - 1) / 2, -1, 1))
            )
            near(step["position"], trace_position, 1e-10, "Trace position residual")
            near(step["angle"], trace_angle, 3e-8, "Trace orientation residual")
            near(
                step["cost"],
                trace_position**2 + 0.04 * trace_angle**2,
                1e-10,
                "Trace weighted cost",
            )

    plan = data["plan"]
    array(plan["study"]["waypoints"], (3, 6), "study waypoints")
    array(plan["study"]["limits"], (6, 2), "study joint limits")
    array(plan["study"]["obstacle"]["center"], (3,), "obstacle center")
    require(
        type(plan["study"]["obstacle"]["enabled"]) is bool,
        "Obstacle flag must be boolean",
    )
    require(
        plan["study"]
        == {
            "format": "reach-study/v2",
            "waypoints": WAYPOINTS,
            "speed": 0.6,
            "acceleration": 1.2,
            "limits": LIMITS,
            "obstacle": {
                "enabled": False,
                "center": [-0.43, -0.3, 0.35],
                "radius": 0.12,
            },
        },
        "Default study contract changed",
    )
    require(
        plan["status"] == "not-evaluated" and plan["minClearance"] is None,
        "Disabled collision check misreported",
    )
    require(plan["sampling"] == SAMPLING, "Sampling method metadata changed")
    segments, times, duration = expected_segments()
    require(
        isinstance(plan["segments"], list) and len(plan["segments"]) == 2,
        "Exactly two segments required",
    )
    near(number(plan["duration"], "duration"), duration, 1e-12, "Total duration")
    for actual, expected in zip(plan["segments"], segments, strict=True):
        require(
            type(actual["index"]) is int and actual["index"] == expected["index"],
            "Segment index mismatch",
        )
        for key in ("from", "to"):
            array(actual[key], (6,), key)
            require(actual[key] == expected[key], "Changed segment endpoints")
        for key in ("start", "duration", "peakSpeed", "peakAcceleration"):
            near(number(actual[key], key), expected[key], 1e-12, key)
    require(
        isinstance(plan["samples"], list) and len(plan["samples"]) == len(times),
        "Incomplete sample grid",
    )
    for sample, (index, time) in zip(plan["samples"], times, strict=True):
        require(
            type(sample["segment"]) is int and sample["segment"] == index,
            "Wrong sample segment",
        )
        near(
            number(sample["time"], "sample time"), time, 1e-12, "Exact sample time grid"
        )
        require(sample["clearance"] is None, "Disabled sample clearance must be null")
        for field in ("q", "velocity", "acceleration"):
            array(sample[field], (6,), field)

    errors = {"fk": 0.0, "jacobian": 0.0, "singular_values": 0.0, "trajectory": 0.0}
    for case in cases:
        q = np.array(case["q"])
        errors["fk"] = max(
            errors["fk"],
            near(np.array(case["matrix"]).reshape(4, 4), reference(q), 1e-7, "FK"),
        )
        jacobian = reference_jacobian(q)
        errors["jacobian"] = max(
            errors["jacobian"], near(case["jacobian"], jacobian, 1e-7, "Jacobian")
        )
        errors["singular_values"] = max(
            errors["singular_values"],
            near(
                case["singularValues"],
                np.linalg.svd(jacobian, compute_uv=False),
                1e-7,
                "Singular values",
            ),
        )
    blend = np.polynomial.Polynomial([0, 0, 0, 10, -15, 6])
    for sample, (index, time) in zip(plan["samples"], times, strict=True):
        segment = segments[index]
        duration = segment["duration"]
        u = (time - segment["start"]) / duration
        delta = np.array(segment["to"]) - segment["from"]
        expected = {
            "q": np.array(segment["from"]) + delta * blend(u),
            "velocity": delta * blend.deriv()(u) / duration,
            "acceleration": delta * blend.deriv(2)(u) / duration**2,
        }
        for field, values in expected.items():
            errors["trajectory"] = max(
                errors["trajectory"], near(sample[field], values, 1e-7, field)
            )
    return {
        "poses": len(cases),
        "inverse_cases": len(solutions),
        "trajectory_samples": len(times),
        "max_absolute_errors": errors,
    }


def main():
    fixture = ROOT / "evidence/numerical-fixture.json"
    raw = fixture.read_bytes()
    require(len(raw) <= 16_000_000, "Fixture exceeds the 16 MB review limit")
    data = strict_load(raw.decode("utf-8"))
    summary = verify(data, source_hashes())
    result = {
        "verified_at_utc": datetime.now(timezone.utc).isoformat(),
        "status": "passed",
        **summary,
        "reference": "Product of screw-axis exponentials; NumPy central derivatives/SVD; polynomial derivative evaluation",
        "fixture_sha256": hashlib.sha256(raw).hexdigest(),
        "source_sha256": source_hashes(),
        "source_hash_policy": "UTF-8 source bytes normalized from CRLF to LF",
        "contract": "Exact seed 773, all 500 inputs, three known target poses, complete default 399-sample grid and finite bounded fields",
        "boundary": "Independent nominal mathematical model, not calibrated robot measurements or continuous collision validation.",
    }
    (ROOT / "evidence/independent-reference.json").write_text(
        json.dumps(result, indent=2) + "\n", encoding="utf-8", newline="\n"
    )
    print(json.dumps(result))


if __name__ == "__main__":
    main()

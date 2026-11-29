# Numerical contract

## Geometry

Six revolute joints use standard DH: Rz(q) Tz(d) Tx(a) Rx(alpha). The exact arrays are in [model/provenance.json](../model/provenance.json). Rotation matrices are row-major; Cartesian vectors and rotation errors are expressed in the fixed base frame. Joint values are radians internally. Inputs display degrees and metres. The flange is frame 6, with no TCP offset.

For each joint, the geometric Jacobian has translational column z × (p_flange − p_joint) and angular column z. The orientation residual is log(R_target R_current^T), with small-angle and near-pi handling. Roll/pitch/yaw inputs use Rz(yaw) Ry(pitch) Rx(roll).

## Inverse solve

The weighted residual is [position_metres, 0.2 * rotation_radians]. The rotational Jacobian rows carry the same 0.2 m/rad weight. Each update solves J^T(JJ^T + lambda²I)^−1e, trying damping values 0.003, 0.01, 0.03, 0.1, 0.3, restricting the Euclidean norm of each joint-update vector to 0.25 rad and backtracking within supplied joint intervals. Accepted updates strictly reduce weighted squared error.

Convergence requires position error below 0.0001 m and orientation error below 0.001 rad. Defaults permit 250 updates; the public solver accepts 1–500. Joint intervals are bounded by ±2π and may lock a joint. A stationary or iteration-limited result is local and does not prove global infeasibility. Weighted singular values and condition ratios are diagnostics in this convention, not calibrated physical accuracy.

## Motion

The joint displacement between waypoints is dq*s(u), with s(u)=10u³−15u⁴+6u⁵ and u=t/T. Both endpoint velocities and accelerations are zero. Duration is the maximum of 0.25 s, 1.875*max|dq|/v_limit and sqrt((10/sqrt(3))*max|dq|/a_limit). These follow analytic extrema of the first two derivatives. The interpolant is monotonic per joint, so bounded waypoint intervals remain bounded.

Study limits: 2–16 waypoints for planning, 1–16 for a saved draft; speed 0.1–2 rad/s; acceleration 0.1–4 rad/s². Retained samples are spaced no farther than 0.01 s apart, including every segment endpoint. Generation rejects more than 15,000 intervals per segment or 100,000 total samples. Replay evaluates the polynomial at the selected time.

## Approximate obstacle measurement

Each DH link segment is treated as a capsule of radius 0.035 m. Clearance is the minimum point-to-segment distance from the sphere centre, minus sphere radius and capsule radius. Only sampled poses are evaluated. Disabled checking is explicitly not-evaluated with null clearance. A negative minimum is sampled-overlap. A nonnegative sampled result is not continuous-motion certification. This is not self-collision detection or vendor collision geometry.

## Independent verification

The Python oracle derives zero-configuration screw axes and applies the product of exponentials. It independently computes central-difference Jacobians, NumPy SVD and polynomial derivatives. The retained fixture contract requires exactly 500 seed 773 poses, three known target inverse solutions and every default trajectory sample. It rejects missing/duplicated/reordered inputs, non-finite numbers, incomplete traces, stale method/source hashes and malformed outputs.

Fourteen mutation tests check the verifier itself. Source hashes use UTF-8 with CRLF normalized to LF; source data and exported browser artifacts retain exact bytes. [evidence/independent-reference.json](../evidence/independent-reference.json) records actual errors and timestamps. Peer review adds rotation-log, RPY, inverse-solve and dense motion-bound checks.

No physical measurements, hardware calibration, dynamics, contact, controller timing or latency benchmarks are claimed.

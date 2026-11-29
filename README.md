# Reach Studio

A six-axis kinematics and motion workbench. Set a Cartesian flange pose, inspect a damped inverse-kinematics solve, assemble joint waypoints, and replay a time-scaled trajectory in an original 3D workcell.

![Actual converged six-axis pose](docs/screenshots/solve.jpg)

The dark plum workcell uses locally bundled Archivo typography. Orbit the model, switch to front or top view, and export the rendered workcell. The console shows position and orientation residuals; the sequence view exposes joint curves and sampled keep-out measurements.

## Run

```sh
python run.py --port 8000
```

Open <http://127.0.0.1:8000/>. Python 3.10+ serves allowlisted static assets on loopback. Calculations run in a browser module worker; the bundled Three.js renderer needs WebGL 2. There are no runtime package downloads, remote APIs, accounts or hardware connections.

1. Choose **Reach**, then **Solve pose**. The rounded preset converges from home in five updates, with approximately 0.002908 mm position residual and 0.000102 degrees orientation residual.
2. Use **Add solved pose to sequence** or **Load example**. Calculate the trajectory and scrub or play its joint motion.
3. Enable **Show keep-out sphere** and calculate again. The default sequence intersects the illustrative sphere; the interface reports the sampled overlap rather than calling the motion safe.
4. Download evidence JSON, the complete trajectory CSV, or the model image. Open a study or evidence file to recompute its inputs locally.
5. Try **Outside range**. The local solver reports its outcome and residual; it does not claim a global infeasibility proof.

The default three-pose motion lasts about 3.97 seconds and retains 399 samples. Limits are 0.6 rad/s and 1.2 rad/s². Every waypoint is a full stop. Valid study drafts persist in this browser; changes to waypoints, limits or planning settings invalidate the trajectory and its exports.

## In practice

These are unedited captures of the running application, not UI mockups. [Capture manifest and browser checks](docs/screenshots/manifest.json).

![Trajectory and joint curves](docs/screenshots/trajectory.jpg)

| Sampled keep-out overlap                                              | Outside-range local solve                                              |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| ![Keep-out sphere and sampled overlap](docs/screenshots/keep-out.jpg) | ![Nonconverged outside-range target](docs/screenshots/unreachable.jpg) |

[3D workcell](docs/screenshots/workcell.jpg) · [Narrow-screen layout](docs/screenshots/mobile.jpg) · [Downloaded execution evidence](evidence/browser-evidence.json)

## Model and numerical scope

The standard-DH dimensions come from the manufacturer's [published UR5e table](https://www.universal-robots.com/articles/ur/application-installation/dh-parameters-for-calculations-of-kinematics-and-dynamics/). The model uses metres and radians, a fixed base and frame 6 flange; there is no tool offset or individual-arm calibration. Exact parameters and retrieval notes are in [model/provenance.json](model/provenance.json).

The solver uses a geometric 6×6 Jacobian, SO(3) orientation error, weighted damped least squares, bounded joint updates and backtracking. The motion planner uses quintic interpolation with analytic velocity and acceleration limits. [Numerical contract](docs/NUMERICS.md) explains tolerances, units, bounds and independent verification.

Procedural meshes and 35 mm link capsules are illustrative. The optional sphere test examines discrete samples; it does not establish continuous clearance, self-collision avoidance, torque feasibility or hardware safety. No robot command is produced. Joint intervals and speed limits are software study settings, not a manufacturer's operating specification.

## Job context

This independent project practices manipulator kinematics, Cartesian control and inspectable constrained motion highlighted in Mecka's [Robotics Engineer, Teleoperation role](https://jobs.ashbyhq.com/mecka.ai/56efc767-c6b0-479c-91b8-cccc124a762f), directly verified on 2026-11-29. The role lists Toronto GTA and New York, and requires real hardware experience. This repository demonstrates software methods; it does not represent employer work or satisfy that hardware experience requirement. [Source and mapping](docs/job-source.json).

## Verify

Verification requires Node 22+ and Python 3.11+; CI uses Python 3.13.

```sh
npm test
npm run check
python -m pip install numpy==2.3.5
node scripts/reference-fixture.mjs
python scripts/verify_reference.py
python -m unittest discover -s tests -v
```

20 JavaScript tests cover the original planar engine and the new six-axis model, inverse solves, singularities, locked joints, motion bounds and sampled clearance. 15 Python tests include a static-server boundary check and 14 fixture-contract mutations. The independent NumPy verifier evaluates 500 seeded poses, three inverse solutions and the complete 399-sample default trajectory, using product-of-exponentials geometry rather than importing the application's DH implementation.

Recorded maximum absolute discrepancies are approximately 6.66e-16 for forward transforms, 3.67e-10 for finite-difference Jacobians, 4.03e-10 for singular values and 4.55e-15 for trajectory derivatives. These measure agreement with an independent nominal mathematical model, not physical robot accuracy. [Reference report](evidence/independent-reference.json) · [Peer review](evidence/peer-review.json).

`python scripts/validate.py` runs the full check sequence and retains command logs and source hashes. CI runs it on Ubuntu 24.04 with Node 22/24 and on Windows with Node 24, using Python 3.13 and NumPy 2.3.5. [Verification scope and retained evidence](docs/VALIDATION.md).

To rebuild the checked-in graphics bundle:

```sh
npm ci
npm run vendor
```

Three.js 0.187.0 and esbuild 0.28.2 are pinned. [Third-party licenses](docs/DEPENDENCIES.md). No dependency installation is required to use the checked-in app.

## Project structure

- `arm.js`: nominal geometry, Jacobian, orientation math and inverse solver.
- `motion.js`: study validation, trajectory generation and sampled keep-out measurements.
- `scene.js`: procedural Three.js workcell; `app.js`: input, replay and export coordination.
- `worker.js`: isolated bounded numerical requests.
- `scripts/verify_reference.py`: independent numerical oracle and strict fixture contract.
- `legacy/`: the original planar CCD tool, retained with its [documentation](docs/legacy-README.md) and tests.

[Architecture](docs/ARCHITECTURE.md) · [Interview notes](docs/INTERVIEW.md)

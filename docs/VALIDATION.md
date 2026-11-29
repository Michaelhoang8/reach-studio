# Verification record

Run the complete local/CI check sequence after installing the pinned reference dependency:

```sh
python -m pip install numpy==2.3.5
python scripts/validate.py
```

The script runs 20 Node tests, JavaScript syntax checks, fixture generation, the independent numerical verifier and 15 Python tests. It stops after a failed command, retains stdout/stderr logs under `evidence/checks/`, and records exit codes and normalized source hashes in [report.json](../evidence/checks/report.json). A source change during the checks makes the report fail. Hashes normalize CRLF to LF consistently with the fixture producer; original browser exports and image hashes use exact file bytes.

The Node suite preserves the planar engine tests and exercises the six-axis model, inverse-solve outcomes, joint bounds, draft ownership, quintic limits and sampled clearance. Fourteen Python mutation tests challenge the independent fixture verifier: deleted or duplicated cases, wrong seeded inputs, non-finite/coerced values, altered orientation, false residuals, incomplete samples, wrong time grids and stale source/method metadata must fail. The remaining Python test makes actual HTTP requests for the new renderer, font, worker and legacy routes, and checks denied dependency/internal paths, duplicate Host headers, CSP, response sizes and HEAD behavior.

The independent [reference report](../evidence/independent-reference.json) covers all 500 seeded poses, three known inverse targets and the complete 399-sample default trajectory. The reference uses base-frame screw exponentials, central finite differences, NumPy SVD and polynomial differentiation. It does not import the JavaScript DH chain. Agreement is evidence of nominal mathematical correctness, not physical robot calibration or continuous collision safety. The separate [numerical peer review](../evidence/peer-review.json) records additional rotation and motion checks.

CI uses Ubuntu 24.04 with Node 22 and 24, plus Windows with Node 24. Python is 3.13 and NumPy is pinned to 2.3.5. CI regenerates fixtures before verifying them and uploads reports and command logs. No browser or hardware test is implied by that workflow.

The [actual browser review](screenshots/manifest.json) separately records six running-app captures, native study-file import, draft restoration, exported JSON/CSV checks, a narrow viewport and the observed solve/replay/error states. The final heading/count copy changes are explicitly distinguished from the captured versions. No local recording is claimed.

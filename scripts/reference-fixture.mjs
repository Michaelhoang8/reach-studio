import { writeFileSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  fk,
  jacobian,
  singularValues,
  HOME,
  matrixPose,
  solveIK,
} from "../arm.js";
import { defaultStudy, planStudy } from "../motion.js";
let state = 773;
const random = () =>
  (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32;
const poses = Array.from({ length: 500 }, () =>
  HOME.map(() => 2 * Math.PI * (2 * random() - 1)),
);
const cases = poses.map((q) => ({
  q,
  matrix: fk(q).matrix,
  jacobian: jacobian(q),
  singularValues: singularValues(jacobian(q)),
}));
const solutions = [
  HOME,
  [0.45, -1.2, 1.5, -1.8, -1.2, 0.4],
  [-0.35, -1.7, 1.9, -1.5, -1.8, -0.4],
].map((q) => solveIK({ ...matrixPose(fk(q).matrix) }));
writeFileSync(
  "evidence/numerical-fixture.json",
  JSON.stringify(
    {
      format: "reach-reference/v1",
      seed: 773,
      method: {
        model: "ur5e-nominal-dh",
        kinematics: "standard-dh",
        solver: "weighted-dls",
        trajectory: "quintic-stop-at-waypoints",
        sample_hz: 100,
      },
      source_sha256: Object.fromEntries(
        ["arm.js", "motion.js", "scripts/reference-fixture.mjs"].map((name) => [
          name,
          createHash("sha256")
            .update(readFileSync(name).toString("utf8").replace(/\r\n/g, "\n"))
            .digest("hex"),
        ]),
      ),
      cases,
      solutions,
      plan: planStudy(defaultStudy()),
    },
    null,
    2,
  ) + "\n",
);
console.log(
  "Retained 500 poses, 3 inverse solutions and complete motion samples.",
);

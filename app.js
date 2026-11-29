import {
  HOME,
  DEFAULT_LIMITS,
  fk,
  matrixPose,
  poseMatrix,
  validateJoints,
} from "./arm.js";
import { defaultStudy, validateStudy, stateAt } from "./motion.js";
import { createScene } from "./scene.js";

const $ = (id) => document.getElementById(id),
  degrees = (x) => (x * 180) / Math.PI,
  radians = (x) => (x * Math.PI) / 180;
const colors = [
  "#f3a081",
  "#d5bc7a",
  "#7bc5c3",
  "#cb9bd8",
  "#9db5ed",
  "#cab9a8",
];
let q = [...HOME],
  study = defaultStudy(),
  solution = null,
  plan = null,
  worker = null,
  generation = 0,
  playing = false,
  playStart = 0,
  playOffset = 0;
let scene;
try {
  scene = createScene($("viewport"));
} catch (error) {
  $("graphics-error").hidden = false;
  $("graphics-error").textContent =
    "WebGL 2 is unavailable. Numerical calculations remain usable; the 3D view needs a browser with WebGL 2.";
  $("image").disabled = true;
}
function setStatus(message) {
  $("status").textContent = message;
}
function stopPlayback() {
  playing = false;
  $("play").textContent = "▶";
  $("play").setAttribute("aria-label", "Play motion replay");
}
function stopCalculation() {
  generation++;
  worker?.terminate();
  worker = null;
  $("cancel").hidden = true;
  $("solve").disabled = false;
  $("plan").disabled = false;
  $("calculation-state").textContent = "READY";
}
function invalidateSolution() {
  stopCalculation();
  solution = null;
  $("add-pose").disabled = true;
  $("position-error").innerHTML = "—<small>mm</small>";
  $("orientation-error").textContent = "—";
  $("solver-outcome").textContent = "Target or seed changed";
  $("solver-trace").replaceChildren();
  $("solver-detail").replaceChildren();
}
function invalidatePlan() {
  stopCalculation();
  stopPlayback();
  plan = null;
  $("motion-results").hidden = true;
  $("export").disabled = true;
  scene?.setTrail([]);
}
function showPose(values, label = "Joint pose") {
  q = [...values];
  const k = fk(q);
  scene?.setPose(q);
  $("coordinates").textContent = k.position
    .map((x) => x.toFixed(4))
    .join(" / ");
  $("pose-label").textContent = label;
  document.querySelectorAll("[data-joint]").forEach((input) => {
    const i = Number(input.dataset.joint);
    input.value = degrees(q[i]);
    $("joint-" + i).value = degrees(q[i]).toFixed(1) + "°";
  });
}
function targetInputs() {
  const form = $("target-form");
  return {
    xyz: ["x", "y", "z"].map((name) => Number(form.elements[name].value)),
    rpy: ["roll", "pitch", "yaw"].map((name) =>
      radians(Number(form.elements[name].value)),
    ),
  };
}
function fillTarget(pose) {
  const form = $("target-form");
  ["x", "y", "z"].forEach(
    (name, i) => (form.elements[name].value = pose.xyz[i].toFixed(5)),
  );
  ["roll", "pitch", "yaw"].forEach(
    (name, i) => (form.elements[name].value = degrees(pose.rpy[i]).toFixed(4)),
  );
  scene?.setTarget(poseMatrix(targetInputs().xyz, targetInputs().rpy));
}
function readLimits() {
  return Array.from({ length: 6 }, (_, i) => [
    radians(Number($("min-" + i).value)),
    radians(Number($("max-" + i).value)),
  ]);
}
function syncLimits() {
  study.limits.forEach((limit, i) => {
    $("min-" + i).value = degrees(limit[0]);
    $("max-" + i).value = degrees(limit[1]);
  });
}
function saveDraft() {
  try {
    study = validateStudy(readStudy(), true);
  } catch {
    setStatus(
      "Some draft settings are invalid. The last valid draft remains saved.",
    );
    return;
  }
  try {
    localStorage.setItem("reach-study-v2", JSON.stringify(study));
  } catch {
    setStatus(
      "Study is usable, but browser storage is unavailable. Export evidence to keep it.",
    );
  }
}
function waypoints() {
  $("waypoint-count").textContent =
    `${study.waypoints.length} ${study.waypoints.length === 1 ? "POSE" : "POSES"}`;
  $("waypoints").innerHTML = study.waypoints
    .map(
      (values, i) =>
        `<article class="waypoint"><span>${String(i + 1).padStart(2, "0")}</span><strong>${i === 0 ? "Start pose" : "Waypoint " + i}</strong><code>${values
          .slice(0, 3)
          .map((x) => degrees(x).toFixed(1) + "°")
          .join(" / ")}<br>${values
          .slice(3)
          .map((x) => degrees(x).toFixed(1) + "°")
          .join(
            " / ",
          )}</code>${study.waypoints.length > 1 ? `<button data-remove="${i}" aria-label="Remove pose ${i + 1}">×</button>` : ""}</article>`,
    )
    .join("");
  document.querySelectorAll("[data-remove]").forEach(
    (button) =>
      (button.onclick = () => {
        invalidatePlan();
        study.waypoints.splice(Number(button.dataset.remove), 1);
        waypoints();
        saveDraft();
        setStatus("Sequence changed. Calculate its trajectory.");
      }),
  );
}
function calculate(kind, input) {
  stopCalculation();
  stopPlayback();
  $("error").textContent = "";
  const id = generation,
    current = new Worker("./worker.js", { type: "module" });
  worker = current;
  $("cancel").hidden = false;
  $("solve").disabled = $("plan").disabled = true;
  $("calculation-state").textContent =
    kind === "solve" ? "SOLVING" : "PLANNING";
  current.onmessage = ({ data }) => {
    if (worker !== current || data.id !== generation) return;
    current.terminate();
    worker = null;
    $("cancel").hidden = true;
    $("solve").disabled = $("plan").disabled = false;
    $("calculation-state").textContent = "READY";
    if (data.error) {
      $("error").textContent = data.error;
      setStatus("Calculation rejected. Inputs remain editable.");
      return;
    }
    if (kind === "solve") renderSolution(data.result);
    else renderPlan(data.result);
  };
  current.onerror = () => {
    if (worker !== current) return;
    stopCalculation();
    $("error").textContent =
      "The calculation worker failed. Inputs are retained; try again.";
  };
  current.postMessage({ id, kind, input });
}
function renderSolution(result) {
  solution = result;
  showPose(result.q, "Solver result");
  $("position-error").innerHTML =
    (result.positionError * 1000).toPrecision(4) + "<small>mm</small>";
  $("orientation-error").textContent =
    degrees(result.orientationError).toPrecision(3) + "° orientation";
  $("solver-outcome").textContent =
    result.status === "converged"
      ? "Reached tolerance"
      : result.status === "stationary"
        ? "Local stationary point"
        : "Iteration limit";
  const values = result.trace.map((s) => Math.log10(Math.max(s.cost, 1e-18))),
    hi = Math.max(...values),
    lo = Math.min(...values),
    points = values
      .map(
        (v, i) =>
          `${4 + (i * 272) / Math.max(1, values.length - 1)},${40 - (36 * (v - lo)) / (hi - lo || 1)}`,
      )
      .join(" ");
  $("solver-trace").innerHTML =
    `<path d="M4 40H276" stroke="#654a52"/><polyline points="${points}" stroke="#edb59c" stroke-width="1.5" fill="none"/>`;
  $("solver-detail").innerHTML =
    `<dt>Updates</dt><dd>${result.trace.length - 1}</dd><dt>Weighted σ min</dt><dd>${result.singularValues.at(-1).toExponential(3)}</dd><dt>Condition ratio</dt><dd>${result.condition === null ? "Singular" : result.condition.toFixed(2)}</dd><dt>Orientation weight</dt><dd>0.2 m/rad</dd>`;
  $("add-pose").disabled =
    result.status !== "converged" || study.waypoints.length >= 16;
  setStatus(
    result.status === "converged"
      ? `Converged in ${result.trace.length - 1} updates. Add the pose to build a motion sequence.`
      : "Local result only. Failure to converge does not prove the target is impossible.",
  );
}
function renderPlan(result) {
  plan = result;
  study = result.study;
  saveDraft();
  $("motion-results").hidden = false;
  $("export").disabled = false;
  $("duration").textContent = plan.duration.toFixed(2) + " s";
  const all = plan.samples.flatMap((s) => s.q.map(degrees)),
    lo = Math.floor(Math.min(...all) / 30) * 30,
    hi = Math.ceil(Math.max(...all) / 30) * 30,
    range = hi - lo || 60;
  let svg = "";
  for (let i = 0; i <= 4; i++) {
    const value = lo + (range * i) / 4,
      y = 160 - i * 35;
    svg += `<path d="M40 ${y}H1090" stroke="#494050"/><text x="30" y="${y + 3}" text-anchor="end" font-size="9" fill="#c6b7bf">${value.toFixed(0)}</text>`;
  }
  for (let joint = 0; joint < 6; joint++) {
    const stride = Math.max(1, Math.floor(plan.samples.length / 1200));
    const subset = plan.samples.filter((_, i) => i % stride === 0);
    if (subset.at(-1) !== plan.samples.at(-1)) subset.push(plan.samples.at(-1));
    const points = subset
      .map(
        (s) =>
          `${40 + (1050 * s.time) / plan.duration},${160 - (140 * (degrees(s.q[joint]) - lo)) / range}`,
      )
      .join(" ");
    svg += `<polyline fill="none" stroke="${colors[joint]}" stroke-width="1.8" points="${points}"/>`;
  }
  svg +=
    '<path id="playhead" d="M40 12V167" stroke="#f0d2cd" stroke-dasharray="3 3"/>';
  $("trajectory").innerHTML = svg;
  $("plan-verdict").className =
    plan.status === "sampled-overlap" ? "overlap" : "";
  $("plan-verdict").textContent =
    plan.minClearance === null
      ? "Keep-out check disabled"
      : `${plan.status === "sampled-overlap" ? "SAMPLED OVERLAP" : "Sampled clearance"} · ${(plan.minClearance * 1000).toFixed(1)} mm`;
  $("peak-values").textContent =
    `Peak ${Math.max(...plan.segments.map((s) => s.peakSpeed)).toFixed(3)} rad/s · ${Math.max(...plan.segments.map((s) => s.peakAcceleration)).toFixed(3)} rad/s²`;
  scene?.setTrail(
    plan.samples
      .filter(
        (_, i) => i % Math.max(1, Math.floor(plan.samples.length / 500)) === 0,
      )
      .map((s) => fk(s.q).position),
  );
  $("scrub").value = 0;
  inspectTime(0);
  setStatus(
    `Trajectory calculated: ${plan.samples.length.toLocaleString()} samples. ${plan.minClearance === null ? "No keep-out check requested." : "Clearance is sampled, not a continuous guarantee."}`,
  );
}
function inspectTime(time) {
  if (!plan) return;
  const state = stateAt(plan, time);
  showPose(state.q, "Replay / " + time.toFixed(2) + " s");
  $("time").textContent = time.toFixed(2) + " s";
  $("scrub").value = (1000 * time) / plan.duration;
  const x = 40 + (1050 * time) / plan.duration;
  $("playhead").setAttribute("d", `M${x} 12V167`);
}
function animation(now) {
  if (!playing || !plan) return;
  const time = Math.min(plan.duration, playOffset + (now - playStart) / 1000);
  inspectTime(time);
  if (time >= plan.duration) stopPlayback();
  else requestAnimationFrame(animation);
}
function download(name, content, type = "application/json") {
  const blob = new Blob([content], { type }),
    url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function readStudy() {
  return {
    format: "reach-study/v2",
    waypoints: study.waypoints,
    speed: Number($("speed").value),
    acceleration: Number($("acceleration").value),
    obstacle: { ...study.obstacle, enabled: $("obstacle").checked },
    limits: readLimits(),
  };
}
function applyStudy(next) {
  study = next;
  $("speed").value = study.speed;
  $("acceleration").value = study.acceleration;
  $("obstacle").checked = study.obstacle.enabled;
  syncLimits();
  waypoints();
  scene?.setObstacle(study.obstacle);
  showPose(study.waypoints[0]);
  saveDraft();
}

$("joint-controls").innerHTML = HOME.map(
  (_, i) =>
    `<label class="joint-row">J${i + 1}<input data-joint="${i}" type="range" min="-360" max="360" step=".1" aria-label="Joint ${i + 1} angle"><output id="joint-${i}"></output></label>`,
).join("");
$("joint-limits").innerHTML = HOME.map(
  (_, i) =>
    `<label class="limit-row">J${i + 1}<input type="number" id="min-${i}" min="-360" max="360" step="any" aria-label="Joint ${i + 1} minimum"><input type="number" id="max-${i}" min="-360" max="360" step="any" aria-label="Joint ${i + 1} maximum"></label>`,
).join("");
$("joint-legend").innerHTML = colors
  .map((color, i) => `<span><i class="joint-color-${i}"></i>J${i + 1}</span>`)
  .join("");
document.querySelectorAll("[data-joint]").forEach(
  (input) =>
    (input.oninput = () => {
      invalidateSolution();
      stopPlayback();
      const next = [...q];
      next[Number(input.dataset.joint)] = radians(Number(input.value));
      showPose(next, "Manual preview");
    }),
);
document.querySelectorAll(".limit-row input").forEach(
  (input) =>
    (input.oninput = () => {
      invalidateSolution();
      invalidatePlan();
      saveDraft();
    }),
);
document.querySelectorAll("[data-view]").forEach(
  (button) =>
    (button.onclick = () => {
      scene?.view(button.dataset.view);
      document
        .querySelectorAll("[data-view]")
        .forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
    }),
);
for (const name of ["target", "joints"])
  $(name + "-tab").onclick = () => {
    for (const tab of ["target", "joints"]) {
      $(tab + "-tab").setAttribute("aria-selected", String(tab === name));
      $(tab + "-panel").hidden = tab !== name;
    }
  };
$("home").onclick = () => {
  invalidateSolution();
  stopPlayback();
  showPose(HOME);
};
$("target-form").oninput = () => {
  invalidateSolution();
  try {
    const target = targetInputs();
    scene?.setTarget(poseMatrix(target.xyz, target.rpy));
  } catch {}
};
document.querySelectorAll("[data-target]").forEach(
  (button) =>
    (button.onclick = () => {
      invalidateSolution();
      const key = button.dataset.target,
        target =
          key === "outside"
            ? { xyz: [1.8, 0, 0.5], rpy: [0, 0, 0] }
            : matrixPose(
                fk(
                  key === "reach"
                    ? [0.45, -1.2, 1.5, -1.8, -1.2, 0.4]
                    : [-0.35, -1.7, 1.9, -1.5, -1.8, -0.4],
                ).matrix,
              );
      fillTarget(target);
      setStatus(
        "Target selected. Solve from the currently displayed joint pose.",
      );
    }),
);
$("target-form").onsubmit = (event) => {
  event.preventDefault();
  invalidateSolution();
  try {
    const limits = readLimits();
    validateJoints(q, limits);
    calculate("solve", { ...targetInputs(), seed: [...q], limits });
  } catch (error) {
    $("error").textContent = error.message;
  }
};
$("add-pose").onclick = () => {
  if (!solution || solution.status !== "converged") return;
  invalidatePlan();
  study.waypoints.push([...solution.q]);
  waypoints();
  saveDraft();
  $("add-pose").disabled = study.waypoints.length >= 16;
  setStatus("Solved pose added. Recalculate the trajectory.");
};
$("plan").onclick = () => {
  invalidatePlan();
  calculate("plan", readStudy());
};
for (const id of ["speed", "acceleration", "obstacle"])
  $(id).oninput = () => {
    invalidatePlan();
    scene?.setObstacle({ ...study.obstacle, enabled: $("obstacle").checked });
    saveDraft();
  };
$("demo").onclick = () => {
  invalidateSolution();
  invalidatePlan();
  applyStudy(defaultStudy());
  calculate("plan", readStudy());
};
$("clear").onclick = () => {
  invalidatePlan();
  study.waypoints = [[...HOME]];
  waypoints();
  saveDraft();
  setStatus("Sequence reset. Solve and add another pose.");
};
$("scrub").oninput = () => {
  stopPlayback();
  if (plan) inspectTime((plan.duration * Number($("scrub").value)) / 1000);
};
$("play").onclick = () => {
  if (!plan) return;
  if (playing) {
    stopPlayback();
    return;
  }
  playOffset = (plan.duration * Number($("scrub").value)) / 1000;
  if (playOffset >= plan.duration) playOffset = 0;
  playStart = performance.now();
  playing = true;
  $("play").textContent = "Ⅱ";
  $("play").setAttribute("aria-label", "Pause motion replay");
  requestAnimationFrame(animation);
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopPlayback();
});
$("cancel").onclick = () => {
  stopCalculation();
  setStatus("Calculation cancelled. Inputs are retained.");
};
$("export").onclick = async () => {
  if (!plan) return;
  const captured = structuredClone({
    format: "reach-evidence/v2",
    model: "ur5e-nominal-dh",
    study: plan.study,
    plan,
    solution,
    scope:
      "Software-only nominal model; not a hardware command or safety certificate.",
  });
  const bytes = new TextEncoder().encode(JSON.stringify(captured.study));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  captured.study_sha256 = Array.from(new Uint8Array(hash), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
  download("reach-evidence.json", JSON.stringify(captured, null, 2));
};
$("csv").onclick = () => {
  if (!plan) return;
  const header = [
    "time_s",
    "segment",
    ...HOME.map((_, i) => `q${i + 1}_rad`),
    ...HOME.map((_, i) => `v${i + 1}_rad_s`),
    ...HOME.map((_, i) => `a${i + 1}_rad_s2`),
    "sampled_clearance_m",
  ];
  download(
    "reach-trajectory.csv",
    [
      header.join(","),
      ...plan.samples.map((s) =>
        [
          s.time,
          s.segment,
          ...s.q,
          ...s.velocity,
          ...s.acceleration,
          s.clearance ?? "",
        ].join(","),
      ),
    ].join("\n"),
    "text/csv",
  );
};
$("image").onclick = () => {
  if (!scene) return;
  const a = document.createElement("a");
  a.href = scene.image();
  a.download = "reach-model.png";
  a.click();
};
$("open").onclick = () => $("file").click();
$("file").onchange = async () => {
  const file = $("file").files[0];
  if (!file) return;
  stopCalculation();
  const ticket = generation;
  try {
    if (file.size > 2_000_000) throw Error("Study file limit is 2 MB.");
    const text = await file.text();
    if (ticket !== generation) return;
    const value = JSON.parse(text),
      next = validateStudy(
        value.format === "reach-evidence/v2" ? value.study : value,
        true,
      );
    invalidateSolution();
    invalidatePlan();
    applyStudy(next);
    if (next.waypoints.length >= 2) {
      calculate("plan", next);
      setStatus("Imported inputs; recalculating the result locally.");
    } else
      setStatus(
        "Imported one-pose draft. Add another pose to calculate a trajectory.",
      );
  } catch (error) {
    if (ticket === generation) $("error").textContent = error.message;
  } finally {
    $("file").value = "";
  }
};
try {
  const stored = localStorage.getItem("reach-study-v2");
  if (stored) study = validateStudy(JSON.parse(stored), true);
} catch {
  setStatus("Saved draft could not be restored. The example is loaded.");
}
applyStudy(study);
fillTarget(matrixPose(fk([0.45, -1.2, 1.5, -1.8, -1.2, 0.4]).matrix));

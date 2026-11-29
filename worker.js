import { solveIK } from "./arm.js";
import { planStudy } from "./motion.js";
self.onmessage = ({ data }) => {
  try {
    if (data.kind !== "solve" && data.kind !== "plan")
      throw Error("Unknown calculation.");
    const result =
      data.kind === "solve" ? solveIK(data.input) : planStudy(data.input);
    self.postMessage({ id: data.id, kind: data.kind, result });
  } catch (error) {
    self.postMessage({ id: data.id, error: error.message });
  }
};

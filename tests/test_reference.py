"""Negative controls for the independent verifier, not application reimplementation tests."""

import copy
from pathlib import Path
import unittest

from scripts import verify_reference as reference


class ReferenceContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fixture = reference.strict_load(
            (
                Path(__file__).resolve().parents[1] / "evidence/numerical-fixture.json"
            ).read_text(encoding="utf-8")
        )
        cls.hashes = reference.source_hashes()

    def rejects(self, mutate, match):
        data = copy.deepcopy(self.fixture)
        mutate(data)
        with self.assertRaisesRegex(ValueError, match):
            reference.verify(data, self.hashes)

    def test_complete_retained_fixture_passes_independent_math(self):
        result = reference.verify(self.fixture, self.hashes)
        self.assertEqual(
            (result["poses"], result["inverse_cases"], result["trajectory_samples"]),
            (500, 3, 399),
        )
        self.assertTrue(
            all(error < 1e-7 for error in result["max_absolute_errors"].values())
        )

    def test_deleted_inverse_cases_cannot_pass_vacuously(self):
        self.rejects(lambda d: d.update(solutions=[]), "three known inverse")
        self.rejects(lambda d: d.pop("solutions"), "three known inverse")

    def test_partial_or_duplicated_pose_population_fails(self):
        self.rejects(lambda d: d["cases"].pop(), "500 seeded")
        self.rejects(lambda d: d["cases"].__setitem__(1, d["cases"][0]), "Seeded pose")

    def test_seed_and_exact_input_generation_are_enforced(self):
        self.rejects(lambda d: d.update(seed=774), "seed")
        self.rejects(lambda d: d["cases"][0]["q"].__setitem__(0, 0), "Seeded pose")

    def test_nonfinite_values_fail_before_max_can_hide_nan(self):
        for value in (float("nan"), float("inf"), -float("inf")):
            with self.subTest(value=value):
                self.rejects(
                    lambda d: d["cases"][0]["matrix"].__setitem__(0, value),
                    "Non-finite",
                )
                self.rejects(
                    lambda d: d["plan"]["samples"][0]["velocity"].__setitem__(0, value),
                    "Non-finite",
                )

    def test_wrong_shapes_and_numeric_coercion_fail(self):
        self.rejects(lambda d: d["cases"][0]["jacobian"].pop(), "shape")
        self.rejects(
            lambda d: d["cases"][0]["singularValues"].__setitem__(0, "1"),
            "finite number",
        )
        self.rejects(
            lambda d: d["cases"][0]["matrix"].__setitem__(0, True), "finite number"
        )

    def test_orientation_cannot_be_replaced_by_position_only_success(self):
        self.rejects(
            lambda d: d["solutions"][1]["target"]["rpy"].__setitem__(0, 0),
            "target orientation",
        )
        self.rejects(
            lambda d: d["solutions"][1]["q"].__setitem__(5, 1), "inverse residual"
        )

    def test_partial_trace_or_false_residual_is_rejected(self):
        self.rejects(lambda d: d["solutions"][1].update(trace=[]), "solve trace")
        self.rejects(
            lambda d: d["solutions"][1].update(positionError=0.5), "position residual"
        )

    def test_partial_sample_grid_does_not_pass_a_loose_minimum(self):
        self.rejects(lambda d: d["plan"]["samples"].pop(), "sample grid")
        self.rejects(
            lambda d: d["plan"]["samples"].__setitem__(1, d["plan"]["samples"][0]),
            "time grid",
        )

    def test_time_segment_and_duration_boundaries_are_exact(self):
        self.rejects(lambda d: d["plan"]["samples"][10].update(time=-1), "time grid")
        self.rejects(
            lambda d: d["plan"]["samples"][10].update(segment=1), "sample segment"
        )
        self.rejects(
            lambda d: d["plan"]["segments"][0].update(duration=3), "duration mismatch"
        )

    def test_method_and_source_metadata_cannot_be_substituted(self):
        self.rejects(
            lambda d: d["method"].update(trajectory="linear"), "method metadata"
        )
        self.rejects(
            lambda d: d["source_sha256"].update({"arm.js": "0" * 64}), "Source hashes"
        )
        self.rejects(lambda d: d["source_sha256"].pop("motion.js"), "Source hashes")

    def test_disabled_collision_check_cannot_claim_clearance(self):
        self.rejects(
            lambda d: d["plan"].update(status="sampled-clear"), "Disabled collision"
        )
        self.rejects(
            lambda d: d["plan"]["samples"][0].update(clearance=0.1), "must be null"
        )

    def test_finite_wrong_numerical_outputs_are_not_only_shape_checked(self):
        self.rejects(
            lambda d: d["cases"][0]["matrix"].__setitem__(0, 0.5), "FK mismatch"
        )
        self.rejects(
            lambda d: d["plan"]["samples"][0]["velocity"].__setitem__(0, 0.5),
            "velocity mismatch",
        )

    def test_json_rejects_duplicate_keys_and_nonstandard_numbers(self):
        for text in ('{"seed":773,"seed":774}', '{"value":NaN}', '{"value":Infinity}'):
            with self.subTest(text=text), self.assertRaises(ValueError):
                reference.strict_load(text)


if __name__ == "__main__":
    unittest.main()

import unittest
from types import SimpleNamespace

from evaluation.evaluation_harness import evaluate, is_reviewed, jaccard_agreement


class EvaluationHarnessTests(unittest.TestCase):
    def test_jaccard_agreement_handles_equal_and_empty_labels(self):
        labels = [("deadline", "confirmed")]
        self.assertEqual(jaccard_agreement(labels, labels), 1)
        self.assertEqual(jaccard_agreement([], []), 1)
        self.assertEqual(jaccard_agreement(labels, []), 0)

    def test_unreviewed_cases_are_not_run_or_reported_as_measured(self):
        report = evaluate(
            [{"id": "pending", "request": "A test request", "review_status": "needs_review"}],
            3,
            lambda _request: self.fail("unreviewed data must not be sent to analysis"),
        )
        self.assertEqual(report["pending_review_ids"], ["pending"])
        self.assertIsNone(report["mean_human_label_agreement"])

    def test_review_gate_requires_reviewer_stamp_and_valid_labels(self):
        complete = {
            "review_status": "reviewed",
            "reviewer": "A/B",
            "reviewed_at": "2026-01-01T00:00:00Z",
            "gold_labels": [{"category": "deadline", "status": "unclear"}],
        }
        self.assertTrue(is_reviewed(complete))
        self.assertFalse(is_reviewed({**complete, "reviewer": ""}))
        self.assertFalse(is_reviewed({
            **complete,
            "gold_labels": [{"category": "not-a-category", "status": "unclear"}],
        }))

    def test_repeated_disagreements_and_failures_are_recorded(self):
        entry = {
            "id": "reviewed",
            "request": "A test request",
            "review_status": "reviewed",
            "reviewer": "reviewers A/B",
            "reviewed_at": "2026-01-01T00:00:00Z",
            "gold_labels": [{"category": "deadline", "status": "unclear"}],
            "review_notes": "Vague date phrase",
        }
        outputs = iter([
            SimpleNamespace(requirements=[SimpleNamespace(category="deadline", status="unclear")]),
            SimpleNamespace(requirements=[SimpleNamespace(category="deadline", status="confirmed")]),
            RuntimeError("provider unavailable"),
        ])

        def fake_analyze(_request):
            output = next(outputs)
            if isinstance(output, Exception):
                raise output
            return output

        report = evaluate([entry], 3, fake_analyze)
        self.assertEqual(report["reviewed_size"], 1)
        self.assertEqual(len(report["failures"]), 1)
        self.assertEqual(report["failures"][0]["run"], 3)
        self.assertEqual(report["disagreements"][0]["id"], "reviewed")
        self.assertEqual(report["items"][0]["repeat_agreement"], 0)
        self.assertEqual(report["items"][0]["human_label_agreement"], 0.5)


if __name__ == "__main__":
    unittest.main()

# Analysis evaluation

The five requests in `benchmark.json` cover explicit/absent scope, vague language, content responsibilities, acceptance criteria, budget, constraints, and unclear dates. Their labels intentionally start as `needs_review`; the example cases are not a human-reviewed gold set yet.

## Review the cases

Have two reviewers independently label each request. For every request, list the distinct `(category, status)` findings that should be present, using the categories and statuses from `schemas.py`. Review the original text only; do not infer common features. Resolve label disagreements with a third review, then update:

- `review_status` to `reviewed`
- `reviewer` to the agreed reviewer names/initials
- `reviewed_at` to an ISO-8601 timestamp
- `gold_labels` to objects such as `{"category": "deadline", "status": "unclear"}`
- `review_notes` with adjudication rationale or known edge cases

Do not mark an example reviewed until this process is complete.

## Run repeated evaluations

From `backend`:

```powershell
python -m evaluation.evaluation_harness --repeat 3
```

The harness runs only reviewed cases, saves `results.json`, reports pairwise Jaccard repeat agreement and model-to-human label agreement, and records individual failures and disagreements. If there are no reviewed cases, it reports that no human agreement was measured and lists cases awaiting review. Keep the report private if requests contain client information.

These are agreement measures, not proof of classification accuracy. Inspect the disagreements and failures before changing the rubric. Compare results across a sufficiently representative and adjudicated set before making claims; five examples are only a pilot.

## Provisional clarity rubric

- **0 — Not stated:** The request contains no information about this dimension.
- **1 — Mentioned but underspecified:** The topic is present, but a material value, boundary, or verification condition is missing (for example, “launch soon”).
- **2 — Concrete enough to verify:** The request gives a sufficiently specific value or scope (for example, a calendar date, named deliverable, or observable acceptance condition).

Keep the score out of claims about project success. Revisit this rubric only after reviewer adjudication and analysis of the disagreements; document the rationale with the resulting evaluation report.

import argparse
import json
import sys
from itertools import combinations
from pathlib import Path
from statistics import mean

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

CATEGORIES = (
    "project_type", "deliverable", "feature", "deadline", "budget",
    "constraint", "responsibility", "style", "content",
    "acceptance_criteria", "other",
)
STATUSES = ("confirmed", "unclear", "missing")


def canonical_labels(analysis):
    requirements = getattr(analysis, "requirements", None)
    if requirements is None and isinstance(analysis, dict):
        requirements = analysis.get("requirements", [])
    return sorted({
        (getattr(item, "category", None) or item.get("category"),
         getattr(item, "status", None) or item.get("status"))
        for item in (requirements or [])
    })


def jaccard_agreement(left, right):
    left_set, right_set = set(left), set(right)
    union = left_set | right_set
    return len(left_set & right_set) / len(union) if union else 1.0


def is_reviewed(entry):
    labels = entry.get("gold_labels", [])
    return (
        entry.get("review_status") == "reviewed"
        and bool(entry.get("reviewer", "").strip())
        and bool(entry.get("reviewed_at", "").strip())
        and bool(labels)
        and all(
            isinstance(label, dict)
            and label.get("category") in CATEGORIES
            and label.get("status") in STATUSES
            for label in labels
        )
    )


def evaluate(entries, repeat_count, analyze):
    if repeat_count < 2:
        raise ValueError("repeat_count must be at least 2 to measure repeatability.")
    reviewed = [entry for entry in entries if is_reviewed(entry)]
    pending = [entry["id"] for entry in entries if not is_reviewed(entry)]
    report = {
        "repeat_count": repeat_count,
        "benchmark_size": len(entries),
        "reviewed_size": len(reviewed),
        "pending_review_ids": pending,
        "items": [],
        "failures": [],
        "disagreements": [],
        "mean_repeat_agreement": None,
        "mean_human_label_agreement": None,
        "interpretation": (
            "Label agreement is not a measure of truth or accuracy. Review disagreements and failure cases before "
            "changing scoring guidance; no human agreement is reported for unreviewed cases."
        ),
    }

    for entry in reviewed:
        predictions = []
        for run_number in range(1, repeat_count + 1):
            try:
                predictions.append(canonical_labels(analyze(entry["request"])))
            except Exception as exc:
                report["failures"].append({
                    "id": entry["id"],
                    "run": run_number,
                    "error_type": type(exc).__name__,
                    "message": "Analysis call failed; inspect backend logs for diagnostic details.",
                })
                predictions.append(None)

        valid = [labels for labels in predictions if labels is not None]
        gold = sorted({
            (label["category"], label["status"])
            for label in entry["gold_labels"]
        })
        repeat_scores = [
            jaccard_agreement(left, right)
            for left, right in combinations(valid, 2)
        ]
        human_scores = [jaccard_agreement(gold, labels) for labels in valid]
        item = {
            "id": entry["id"],
            "reviewer": entry["reviewer"],
            "repeat_agreement": mean(repeat_scores) if repeat_scores else None,
            "human_label_agreement": mean(human_scores) if human_scores else None,
            "failed_runs": repeat_count - len(valid),
            "labels_by_run": predictions,
        }
        report["items"].append(item)

        has_variation = len({tuple(labels) for labels in valid}) > 1
        disagrees_with_human = any(score < 1 for score in human_scores)
        if has_variation or disagrees_with_human:
            report["disagreements"].append({
                "id": entry["id"],
                "human_labels": gold,
                "labels_by_run": predictions,
                "notes": entry.get("review_notes", ""),
            })

    repeat_means = [item["repeat_agreement"] for item in report["items"] if item["repeat_agreement"] is not None]
    human_means = [item["human_label_agreement"] for item in report["items"] if item["human_label_agreement"] is not None]
    if reviewed:
        report["mean_repeat_agreement"] = mean(repeat_means) if repeat_means else None
        report["mean_human_label_agreement"] = mean(human_means) if human_means else None
    report["scoring_guidance_refinement_ready"] = bool(reviewed) and bool(report["disagreements"] or report["failures"])
    return report


def main():
    parser = argparse.ArgumentParser(description="Repeated analysis evaluation against human-reviewed labels.")
    parser.add_argument("--benchmark", type=Path, default=Path(__file__).with_name("benchmark.json"))
    parser.add_argument("--repeat", type=int, default=3)
    parser.add_argument("--output", type=Path, default=Path(__file__).with_name("results.json"))
    args = parser.parse_args()
    entries = json.loads(args.benchmark.read_text(encoding="utf-8"))
    from ai_engine import analyze_request

    report = evaluate(entries, args.repeat, lambda request: analyze_request(request, []))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()

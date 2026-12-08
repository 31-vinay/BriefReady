import re
from schemas import AnalysisResult, ClarityDimension

REQUIRED_DIMENSIONS = [
    "Deliverables", "Features", "Content and responsibilities", "Timeline", "Acceptance criteria"
]


def _normalise(value: str) -> str:
    return re.sub(r"\s+", " ", value or "").strip().casefold()


def validate_evidence(original_text: str, result: AnalysisResult) -> AnalysisResult:
    """Evidence must be present in the original request; never trust an unsupported quote."""
    source = _normalise(original_text)
    for item in result.requirements:
        if item.status == "missing":
            item.evidence = None
            continue
        if not item.evidence or _normalise(item.evidence) not in source:
            item.status = "unclear"
            item.evidence = None
            item.reason = (
                "The model did not provide a verifiable exact quote from the original request. "
                "Review this item before treating it as confirmed."
            )
    # Rebuild dimensions deterministically and clamp scores.
    by_name = {d.name.casefold(): d for d in result.clarity_dimensions}
    dimensions = []
    for name in REQUIRED_DIMENSIONS:
        item = by_name.get(name.casefold())
        if item is None:
            dimensions.append({"name": name, "score": 0, "assessment": "Not established in the request.", "evidence": None})
        else:
            item.score = max(0, min(2, int(item.score)))
            if item.evidence and _normalise(item.evidence) not in source:
                item.evidence = None
                item.score = min(item.score, 1)
                item.assessment += " Evidence could not be verified against the original request."
            dimensions.append(item.model_dump())
    result.clarity_dimensions = [ClarityDimension.model_validate(x) for x in dimensions]
    return result


def calculate_clarity_score(result: AnalysisResult) -> int:
    total = sum(max(0, min(2, d.score)) for d in result.clarity_dimensions)
    return round((total / 10) * 100)

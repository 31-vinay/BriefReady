from typing import Literal, Optional
from pydantic import BaseModel, Field

Status = Literal["confirmed", "unclear", "missing"]
Category = Literal[
    "project_type", "deliverable", "feature", "deadline", "budget",
    "constraint", "responsibility", "style", "content", "acceptance_criteria", "other"
]

class Requirement(BaseModel):
    id: str = Field(description="Stable short identifier such as R1")
    label: str
    category: Category
    status: Status
    evidence: Optional[str] = Field(default=None, description="Exact contiguous quote from the original request; null for missing")
    interpretation: str
    reason: str

class ClarityDimension(BaseModel):
    name: str
    score: int = Field(ge=0, le=2)
    assessment: str
    evidence: Optional[str] = None

class ProjectBrief(BaseModel):
    project_type: str
    objective: str
    deliverables: list[str]
    features: list[str]
    content_responsibilities: str
    deadline: str
    budget: str
    constraints: list[str]
    acceptance_criteria: str
    open_decisions: list[str]

class AnalysisResult(BaseModel):
    summary: str
    requirements: list[Requirement]
    vague_terms: list[str]
    missing_topics: list[str]
    clarification_questions: list[str]
    clarity_dimensions: list[ClarityDimension]
    brief: ProjectBrief

class AnalyzeRequest(BaseModel):
    request_text: str = Field(min_length=15, max_length=12000)
    developer_suggestions: list[str] = Field(default_factory=list)

class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    context: Optional[dict] = None

class SubmissionCreate(BaseModel):
    client_name: str = Field(default='Anonymous client', max_length=100)
    prompt: str = Field(min_length=15, max_length=12000)

class SubmissionUpdate(BaseModel):
    status: Optional[Literal['submitted', 'analysed', 'needs_info', 'ready']] = None
    analysis: Optional[dict] = None
    brief: Optional[dict] = None
    developer_notes: Optional[list[str]] = None
    clarification_questions: Optional[list[str]] = None

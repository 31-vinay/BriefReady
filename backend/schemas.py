from typing import Literal, Optional
from pydantic import BaseModel, EmailStr, Field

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

class ClientRegistration(BaseModel):
    email: EmailStr
    name: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=8, max_length=128)

class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    workspace: Literal["client", "developer"]

class SubmissionCreate(BaseModel):
    prompt: str = Field(min_length=15, max_length=12000)

class PrototypeChange(BaseModel):
    id: str = Field(min_length=1, max_length=80)
    text: str = Field(min_length=1, max_length=180)

class SubmissionPrototype(BaseModel):
    generated: bool = False
    changes: list[PrototypeChange] = Field(default_factory=list, max_length=50)

class PrototypeFeedbackCreate(BaseModel):
    message: str = Field(min_length=1, max_length=2000)

class SubmissionUpdate(BaseModel):
    status: Optional[Literal['submitted', 'analysed', 'needs_info', 'ready', 'closed', 'reopened']] = None
    analysis: Optional[dict] = None
    brief: Optional[dict] = None
    developer_notes: Optional[list[str]] = None
    clarification_questions: Optional[list[str]] = None
    prototype: Optional[SubmissionPrototype] = None

class ClientSubmissionStatusUpdate(BaseModel):
    status: Literal['approved', 'reopened']

class ClientAnswer(BaseModel):
    question: str = Field(min_length=1, max_length=1000)
    answer: str = Field(min_length=1, max_length=4000)

class ClientAnswersUpdate(BaseModel):
    answers: list[ClientAnswer] = Field(min_length=1, max_length=50)

BriefField = Literal[
    "project_type", "objective", "deliverables", "features",
    "content_responsibilities", "deadline", "budget", "constraints",
    "acceptance_criteria", "open_decisions",
]

class ProposedChangeCreate(BaseModel):
    question: str = Field(min_length=1, max_length=1000)
    field: BriefField
    proposed_value: str = Field(min_length=1, max_length=4000)
    source_status: Literal["confirmed", "unclear", "missing"] = "unclear"
    proposed_status: Literal["confirmed", "unclear"] = "confirmed"

class ProposedChangeReview(BaseModel):
    decision: Literal["accepted", "edited", "rejected"]
    edited_value: Optional[str] = Field(default=None, max_length=4000)

class SuggestionCommentCreate(BaseModel):
    suggestion: str = Field(min_length=1, max_length=2000)
    message: str = Field(min_length=1, max_length=2000)
    reply_to: Optional[str] = Field(default=None, min_length=1, max_length=80)

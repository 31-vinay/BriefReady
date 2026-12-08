import os
from google import genai
from google.genai import types
from dotenv import load_dotenv
from schemas import AnalysisResult

load_dotenv()

API_KEY = os.getenv("GEMINI_API_KEY")
MODEL = os.getenv("GEMINI_MODEL", "gemini-3.8-flash")
client = genai.Client(api_key=API_KEY) if API_KEY else None

SYSTEM_INSTRUCTIONS = """
You are BriefReady, an AI requirements analyst for freelancers and small development teams.
Your job is to organise what the client actually said, not silently decide what they meant.

Rules:
- Preserve the distinction between CONFIRMED (explicit and sufficiently specific), UNCLEAR (mentioned but underspecified), and MISSING (not mentioned).
- Never infer a requirement merely because it is common for that project type.
- For confirmed and unclear requirements, evidence must be an exact contiguous quote copied from the original request. Never paraphrase evidence.
- For missing requirements, evidence must be null. Missing means absent, not ambiguous.
- Extract project type, deliverables, features, deadlines, budget, constraints, content/data responsibilities, dependencies and acceptance criteria when present.
- Treat words such as modern, clean, professional, simple, fast, user-friendly and ASAP as vague unless the request defines them.
- The brief must use only confirmed details. Put unresolved information in open_decisions or use 'To be confirmed'.
- Create concise, prioritised clarification questions from unclear and missing information.
- Clarity dimensions must be exactly: Deliverables, Features, Content and responsibilities, Timeline, Acceptance criteria. Score each 0 (not stated), 1 (mentioned but unclear), or 2 (sufficiently specified).
- A high clarity score is not a prediction of project success.
- Do not create technical implementation details that the client did not request. Developer suggestions, if supplied, must remain separate from client-confirmed requirements.
"""


def analyze_request(request_text: str, developer_suggestions: list[str]) -> AnalysisResult:
    if client is None:
        raise RuntimeError("Gemini API key is not configured. Add GEMINI_API_KEY to backend/.env.")
    prompt = f"""Analyse this client request for BriefReady.

ORIGINAL CLIENT REQUEST (treat as source of truth):
---
{request_text}
---

DEVELOPER SUGGESTIONS (separate from client-confirmed requirements):
{developer_suggestions or 'None provided'}

Return the structured analysis. Do not include developer suggestions as confirmed client requirements."""
    response = client.models.generate_content(
        model=MODEL,
        contents=prompt,
        config=types.GenerateContentConfig(
            system_instruction=SYSTEM_INSTRUCTIONS,
            response_mime_type="application/json",
            response_schema=AnalysisResult,
            temperature=0.2,
        ),
    )
    if not response.text:
        raise RuntimeError("Gemini returned an empty response. Please try again.")
    return AnalysisResult.model_validate_json(response.text)


def answer_followup(message: str, context: dict | None = None) -> str:
    if client is None:
        raise RuntimeError("Gemini API key is not configured. Add GEMINI_API_KEY to backend/.env.")
    prompt = f"""You are BriefReady, a conversational project-requirements analyst. Be concise and helpful.
Keep client-stated facts separate from developer suggestions. Do not invent requirements.
Current analysis context: {context or 'No analysis yet'}
User message: {message}"""
    response = client.models.generate_content(model=MODEL, contents=prompt)
    return response.text or "I couldn't generate a response. Please try again."

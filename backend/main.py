import os
import sqlite3
import json
import uuid
from datetime import datetime, timezone
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from schemas import AnalyzeRequest, ChatRequest, SubmissionCreate, SubmissionUpdate
from ai_engine import analyze_request, answer_followup
from validators import validate_evidence, calculate_clarity_score

load_dotenv()
app = FastAPI(title="BriefReady API", version="0.1.0")
allowed_origins = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")
    if origin.strip()
]

DB_PATH = Path(__file__).resolve().parent / 'briefready.db'

def submission_db():
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    return connection

def init_submission_db():
    with submission_db() as connection:
        connection.execute('''
            CREATE TABLE IF NOT EXISTS submissions (
                id TEXT PRIMARY KEY,
                client_name TEXT NOT NULL,
                prompt TEXT NOT NULL,
                status TEXT NOT NULL,
                analysis TEXT,
                brief TEXT,
                developer_notes TEXT NOT NULL,
                clarification_questions TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        ''')

init_submission_db()

def submission_to_dict(row):
    return {
        'id': row['id'],
        'client_name': row['client_name'],
        'prompt': row['prompt'],
        'status': row['status'],
        'analysis': json.loads(row['analysis']) if row['analysis'] else None,
        'brief': json.loads(row['brief']) if row['brief'] else None,
        'developer_notes': json.loads(row['developer_notes']),
        'clarification_questions': json.loads(row['clarification_questions']),
        'created_at': row['created_at'],
        'updated_at': row['updated_at'],
    }
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
def home():
    return {"app": "BriefReady", "status": "running"}

@app.get("/api/health")
def health():
    return {"status": "healthy"}

@app.post("/api/analyze")
def analyze(payload: AnalyzeRequest):
    try:
        result = analyze_request(payload.request_text, payload.developer_suggestions)
        result = validate_evidence(payload.request_text, result)
        data = result.model_dump()
        data["clarity_score"] = calculate_clarity_score(result)
        data["original_request"] = payload.request_text
        data["developer_suggestions"] = payload.developer_suggestions
        return data
    except Exception as exc:
        # Keep internal credentials and provider details out of client responses.
        print(f"Analysis error: {exc}")
        raise HTTPException(status_code=502, detail=str(exc) if "API key" in str(exc) else "Analysis failed. Check your Gemini API key, model availability and backend logs.")

@app.post("/api/submissions")
def create_submission(payload: SubmissionCreate):
    submission_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    with submission_db() as connection:
        connection.execute('''
            INSERT INTO submissions
            (id, client_name, prompt, status, analysis, brief, developer_notes, clarification_questions, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ''', (submission_id, payload.client_name, payload.prompt, 'submitted', None, None, '[]', '[]', now, now))
    with submission_db() as connection:
        row = connection.execute('SELECT * FROM submissions WHERE id = ?', (submission_id,)).fetchone()
    return submission_to_dict(row)

@app.get("/api/submissions")
def list_submissions():
    with submission_db() as connection:
        rows = connection.execute('SELECT * FROM submissions ORDER BY updated_at DESC').fetchall()
    return [submission_to_dict(row) for row in rows]

@app.patch("/api/submissions/{submission_id}")
def update_submission(submission_id: str, payload: SubmissionUpdate):
    fields = []
    values = []
    if payload.status is not None:
        fields.append('status = ?'); values.append(payload.status)
    if payload.analysis is not None:
        fields.append('analysis = ?'); values.append(json.dumps(payload.analysis))
    if payload.brief is not None:
        fields.append('brief = ?'); values.append(json.dumps(payload.brief))
    if payload.developer_notes is not None:
        fields.append('developer_notes = ?'); values.append(json.dumps(payload.developer_notes))
    if payload.clarification_questions is not None:
        fields.append('clarification_questions = ?'); values.append(json.dumps(payload.clarification_questions))
    if not fields:
        raise HTTPException(status_code=400, detail='No submission fields provided.')
    fields.append('updated_at = ?'); values.append(datetime.now(timezone.utc).isoformat())
    values.append(submission_id)
    with submission_db() as connection:
        cursor = connection.execute(f"UPDATE submissions SET {', '.join(fields)} WHERE id = ?", values)
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail='Submission not found.')
        row = connection.execute('SELECT * FROM submissions WHERE id = ?', (submission_id,)).fetchone()
    return submission_to_dict(row)

@app.post("/api/chat")
def chat(payload: ChatRequest):
    try:
        return {"reply": answer_followup(payload.message, payload.context)}
    except Exception as exc:
        print(f"Chat error: {exc}")
        raise HTTPException(status_code=502, detail="BriefReady could not respond. Check your Gemini API configuration.")

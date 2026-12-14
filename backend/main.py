import os
import sqlite3
import json
import uuid
import base64
import hashlib
import hmac
import secrets
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import ValidationError

from schemas import (
    AnalyzeRequest, ChatRequest, ClientAnswersUpdate, ClientRegistration,
    ClientSubmissionStatusUpdate, LoginRequest, ProposedChangeCreate,
    ProposedChangeReview, PrototypeFeedbackCreate, SubmissionCreate,
    SubmissionUpdate, SuggestionCommentCreate,
)
from ai_engine import AnalysisError, analyze_request, answer_followup
from validators import validate_evidence, calculate_clarity_score

load_dotenv(Path(__file__).resolve().with_name(".env.auth"))
load_dotenv()
app = FastAPI(title="BriefReady API", version="0.1.0")
allowed_origins = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")
    if origin.strip()
]

DB_PATH = Path(os.getenv("BRIEFREADY_DB_PATH", Path(__file__).resolve().parent / 'briefready.db'))
SESSION_TTL_HOURS = 12
PASSWORD_SCRYPT_N = 2 ** 14
LOGIN_ATTEMPT_LIMIT = 10
LOGIN_ATTEMPT_WINDOW = timedelta(minutes=15)
LOGIN_BLOCK_DURATION = timedelta(minutes=15)
bearer_scheme = HTTPBearer(auto_error=False)

@contextmanager
def submission_db():
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute('PRAGMA foreign_keys = ON')
    try:
        with connection:
            yield connection
    finally:
        connection.close()

def init_submission_db():
    with submission_db() as connection:
        connection.execute('''
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                email TEXT NOT NULL COLLATE NOCASE UNIQUE,
                name TEXT NOT NULL DEFAULT '',
                role TEXT NOT NULL CHECK (role IN ('client', 'developer')),
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
        ''')
        user_columns = {
            row['name'] for row in connection.execute('PRAGMA table_info(users)')
        }
        if 'name' not in user_columns:
            connection.execute("ALTER TABLE users ADD COLUMN name TEXT NOT NULL DEFAULT ''")
        connection.execute('''
            CREATE TABLE IF NOT EXISTS auth_sessions (
                token_hash TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                expires_at TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
        ''')
        connection.execute('''
            CREATE TABLE IF NOT EXISTS auth_login_attempts (
                attempt_key TEXT PRIMARY KEY,
                attempts INTEGER NOT NULL,
                window_started_at TEXT NOT NULL,
                blocked_until TEXT
            )
        ''')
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
                client_answers TEXT NOT NULL DEFAULT '[]',
                prototype TEXT,
                prototype_feedback TEXT NOT NULL DEFAULT '[]',
                proposed_changes TEXT NOT NULL DEFAULT '[]',
                suggestion_comments TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        ''')
        submission_columns = {
            row['name'] for row in connection.execute('PRAGMA table_info(submissions)')
        }
        if 'client_user_id' not in submission_columns:
            connection.execute('''
                ALTER TABLE submissions
                ADD COLUMN client_user_id TEXT REFERENCES users(id)
            ''')
        if 'client_answers' not in submission_columns:
            connection.execute("ALTER TABLE submissions ADD COLUMN client_answers TEXT NOT NULL DEFAULT '[]'")
        if 'prototype' not in submission_columns:
            connection.execute('ALTER TABLE submissions ADD COLUMN prototype TEXT')
        if 'prototype_feedback' not in submission_columns:
            connection.execute("ALTER TABLE submissions ADD COLUMN prototype_feedback TEXT NOT NULL DEFAULT '[]'")
        if 'proposed_changes' not in submission_columns:
            connection.execute("ALTER TABLE submissions ADD COLUMN proposed_changes TEXT NOT NULL DEFAULT '[]'")
        if 'suggestion_comments' not in submission_columns:
            connection.execute("ALTER TABLE submissions ADD COLUMN suggestion_comments TEXT NOT NULL DEFAULT '[]'")
        connection.execute('''
            CREATE INDEX IF NOT EXISTS idx_submissions_client_user_id
            ON submissions(client_user_id)
        ''')

init_submission_db()

def hash_password(password):
    salt = secrets.token_bytes(16)
    password_hash = hashlib.scrypt(
        password.encode('utf-8'),
        salt=salt,
        n=PASSWORD_SCRYPT_N,
        r=8,
        p=1,
        dklen=64,
    )
    return 'scrypt${}${}'.format(
        base64.urlsafe_b64encode(salt).decode('ascii'),
        base64.urlsafe_b64encode(password_hash).decode('ascii'),
    )

def verify_password(password, encoded_hash):
    try:
        scheme, encoded_salt, encoded_expected = encoded_hash.split('$')
        if scheme != 'scrypt':
            return False
        salt = base64.urlsafe_b64decode(encoded_salt.encode('ascii'))
        expected = base64.urlsafe_b64decode(encoded_expected.encode('ascii'))
        actual = hashlib.scrypt(
            password.encode('utf-8'),
            salt=salt,
            n=PASSWORD_SCRYPT_N,
            r=8,
            p=1,
            dklen=len(expected),
        )
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(actual, expected)

def configure_developer_account():
    email = os.getenv('DEVELOPER_EMAIL', '').strip()
    password = os.getenv('DEVELOPER_PASSWORD', '')
    if not email and not password:
        return
    if not email or not password:
        raise RuntimeError('Set both DEVELOPER_EMAIL and DEVELOPER_PASSWORD to configure the developer login.')
    try:
        credentials = LoginRequest(email=email, password=password, workspace='developer')
    except ValidationError as exc:
        raise RuntimeError('DEVELOPER_EMAIL or DEVELOPER_PASSWORD is invalid.') from exc
    email = str(credentials.email).lower()
    password_hash = hash_password(password)
    now = datetime.now(timezone.utc).isoformat()
    with submission_db() as connection:
        existing = connection.execute(
            'SELECT id, role, password_hash FROM users WHERE email = ?',
            (email,),
        ).fetchone()
        if existing and existing['role'] != 'developer':
            raise RuntimeError('The configured developer email is already registered as a client.')
        if existing:
            if not verify_password(password, existing['password_hash']):
                connection.execute(
                    'UPDATE users SET password_hash = ? WHERE id = ?',
                    (password_hash, existing['id']),
                )
                connection.execute('DELETE FROM auth_sessions WHERE user_id = ?', (existing['id'],))
        else:
            connection.execute(
                'INSERT INTO users (id, email, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?)',
                (str(uuid.uuid4()), email, 'developer', password_hash, now),
            )
        connection.execute('''
            DELETE FROM auth_sessions
            WHERE user_id IN (
                SELECT id FROM users
                WHERE role = 'developer' AND email != ? COLLATE NOCASE
            )
        ''', (email,))

configure_developer_account()

def create_auth_session(user_id):
    token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(token.encode('utf-8')).hexdigest()
    now = datetime.now(timezone.utc)
    expires_at = (now + timedelta(hours=SESSION_TTL_HOURS)).isoformat()
    with submission_db() as connection:
        connection.execute('DELETE FROM auth_sessions WHERE expires_at <= ?', (now.isoformat(),))
        connection.execute(
            'INSERT INTO auth_sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
            (token_hash, user_id, expires_at, now.isoformat()),
        )
    return token

def login_attempt_key(client_ip, email):
    return hashlib.sha256(f'{client_ip}\0{email}'.encode('utf-8')).hexdigest()

def get_login_block(attempt_key, now):
    with submission_db() as connection:
        row = connection.execute(
            'SELECT blocked_until, window_started_at FROM auth_login_attempts WHERE attempt_key = ?',
            (attempt_key,),
        ).fetchone()
        if row is None:
            return None
        if datetime.fromisoformat(row['window_started_at']) <= now - LOGIN_ATTEMPT_WINDOW:
            connection.execute('DELETE FROM auth_login_attempts WHERE attempt_key = ?', (attempt_key,))
            return None
        if row['blocked_until']:
            blocked_until = datetime.fromisoformat(row['blocked_until'])
            if blocked_until > now:
                return blocked_until
            connection.execute('DELETE FROM auth_login_attempts WHERE attempt_key = ?', (attempt_key,))
    return None

def record_login_failure(attempt_key, now):
    with submission_db() as connection:
        row = connection.execute(
            'SELECT attempts, window_started_at FROM auth_login_attempts WHERE attempt_key = ?',
            (attempt_key,),
        ).fetchone()
        if row is None or datetime.fromisoformat(row['window_started_at']) <= now - LOGIN_ATTEMPT_WINDOW:
            connection.execute(
                'INSERT OR REPLACE INTO auth_login_attempts (attempt_key, attempts, window_started_at, blocked_until) VALUES (?, ?, ?, NULL)',
                (attempt_key, 1, now.isoformat()),
            )
            return
        attempts = row['attempts'] + 1
        blocked_until = (now + LOGIN_BLOCK_DURATION).isoformat() if attempts >= LOGIN_ATTEMPT_LIMIT else None
        connection.execute(
            'UPDATE auth_login_attempts SET attempts = ?, blocked_until = ? WHERE attempt_key = ?',
            (attempts, blocked_until, attempt_key),
        )

def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
):
    if credentials is None or credentials.scheme.lower() != 'bearer':
        raise HTTPException(status_code=401, detail='Sign in to continue.', headers={'WWW-Authenticate': 'Bearer'})
    token_hash = hashlib.sha256(credentials.credentials.encode('utf-8')).hexdigest()
    now = datetime.now(timezone.utc).isoformat()
    with submission_db() as connection:
        row = connection.execute('''
            SELECT users.id, users.email, users.name, users.role, auth_sessions.token_hash
            FROM auth_sessions
            JOIN users ON users.id = auth_sessions.user_id
            WHERE auth_sessions.token_hash = ? AND auth_sessions.expires_at > ?
        ''', (token_hash, now)).fetchone()
        configured_developer_email = os.getenv('DEVELOPER_EMAIL', '').strip().lower()
        if row and row['role'] == 'developer' and (
            not configured_developer_email
            or not os.getenv('DEVELOPER_PASSWORD')
            or row['email'].lower() != configured_developer_email
        ):
            row = None
        if row is None:
            connection.execute('DELETE FROM auth_sessions WHERE token_hash = ?', (token_hash,))
    if row is None:
        raise HTTPException(status_code=401, detail='Your session has expired. Sign in again.', headers={'WWW-Authenticate': 'Bearer'})
    return dict(row)

def require_developer(user=Depends(get_current_user)):
    if user['role'] != 'developer':
        raise HTTPException(status_code=403, detail='Developer access is required.')
    return user

def public_user(user):
    return {'id': user['id'], 'email': user['email'], 'name': user.get('name') or '', 'role': user['role']}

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
        'client_answers': json.loads(row['client_answers']),
        'prototype': json.loads(row['prototype']) if row['prototype'] else None,
        'prototype_feedback': json.loads(row['prototype_feedback']),
        'proposed_changes': json.loads(row['proposed_changes']),
        'suggestion_comments': json.loads(row['suggestion_comments']),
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

@app.post("/api/auth/register", status_code=201)
def register_client(payload: ClientRegistration):
    user_id = str(uuid.uuid4())
    email = str(payload.email).strip().lower()
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail='Please enter your name.')
    now = datetime.now(timezone.utc).isoformat()
    try:
        with submission_db() as connection:
            connection.execute(
                'INSERT INTO users (id, email, name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)',
                (user_id, email, name, 'client', hash_password(payload.password), now),
            )
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail='An account with this email already exists.') from exc
    user = {'id': user_id, 'email': email, 'name': name, 'role': 'client'}
    return {'token': create_auth_session(user_id), 'user': user}

@app.post("/api/auth/login")
def login(payload: LoginRequest, request: Request):
    email = str(payload.email).strip().lower()
    now = datetime.now(timezone.utc)
    client_ip = request.client.host if request.client else 'unknown'
    attempt_key = login_attempt_key(client_ip, email)
    blocked_until = get_login_block(attempt_key, now)
    if blocked_until:
        retry_after = max(1, int((blocked_until - now).total_seconds()))
        raise HTTPException(
            status_code=429,
            detail='Too many sign-in attempts. Try again later.',
            headers={'Retry-After': str(retry_after)},
        )
    with submission_db() as connection:
        row = connection.execute(
            'SELECT id, email, name, role, password_hash FROM users WHERE email = ?',
            (email,),
        ).fetchone()
    configured_developer_email = os.getenv('DEVELOPER_EMAIL', '').strip().lower()
    developer_not_configured = payload.workspace == 'developer' and (
        not configured_developer_email
        or not os.getenv('DEVELOPER_PASSWORD')
        or email != configured_developer_email
    )
    if (
        developer_not_configured
        or row is None
        or row['role'] != payload.workspace
        or not verify_password(payload.password, row['password_hash'])
    ):
        record_login_failure(attempt_key, now)
        raise HTTPException(status_code=401, detail='Email or password is incorrect for this sign-in.')
    with submission_db() as connection:
        connection.execute('DELETE FROM auth_login_attempts WHERE attempt_key = ?', (attempt_key,))
    user = {'id': row['id'], 'email': row['email'], 'name': row['name'], 'role': row['role']}
    return {'token': create_auth_session(user['id']), 'user': user}

@app.get("/api/auth/me")
def get_auth_user(user=Depends(get_current_user)):
    return public_user(user)

@app.post("/api/auth/logout", status_code=204)
def logout(user=Depends(get_current_user)):
    with submission_db() as connection:
        connection.execute('DELETE FROM auth_sessions WHERE token_hash = ?', (user['token_hash'],))

@app.post("/api/analyze")
def analyze(payload: AnalyzeRequest, user=Depends(require_developer)):
    try:
        result = analyze_request(payload.request_text, payload.developer_suggestions)
        result = validate_evidence(payload.request_text, result)
        data = result.model_dump()
        data["clarity_score"] = calculate_clarity_score(result)
        data["original_request"] = payload.request_text
        data["developer_suggestions"] = payload.developer_suggestions
        return data
    except AnalysisError as exc:
        print(f"Analysis error: {type(exc).__name__}")
        raise HTTPException(status_code=502, detail=str(exc))
    except Exception as exc:
        print(f"Analysis error: {type(exc).__name__}")
        raise HTTPException(status_code=502, detail="Analysis failed. Check your Gemini API key, model availability and backend logs.")

@app.post("/api/submissions")
def create_submission(payload: SubmissionCreate, user=Depends(get_current_user)):
    if user['role'] != 'client':
        raise HTTPException(status_code=403, detail='Only client accounts can submit project ideas.')
    submission_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    with submission_db() as connection:
        connection.execute('''
            INSERT INTO submissions
            (id, client_user_id, client_name, prompt, status, analysis, brief, developer_notes, clarification_questions, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ''', (submission_id, user['id'], user['name'] or user['email'], payload.prompt, 'submitted', None, None, '[]', '[]', now, now))
    with submission_db() as connection:
        row = connection.execute('SELECT * FROM submissions WHERE id = ?', (submission_id,)).fetchone()
    return submission_to_dict(row)

@app.get("/api/submissions")
def list_submissions(user=Depends(get_current_user)):
    with submission_db() as connection:
        if user['role'] == 'developer':
            rows = connection.execute('SELECT * FROM submissions ORDER BY updated_at DESC').fetchall()
        else:
            rows = connection.execute(
                'SELECT * FROM submissions WHERE client_user_id = ? ORDER BY updated_at DESC',
                (user['id'],),
            ).fetchall()
    return [submission_to_dict(row) for row in rows]

@app.patch("/api/submissions/{submission_id}")
def update_submission(submission_id: str, payload: SubmissionUpdate, user=Depends(require_developer)):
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
    if payload.prototype is not None:
        fields.append('prototype = ?'); values.append(payload.prototype.model_dump_json())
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

@app.patch("/api/submissions/{submission_id}/client-status")
def update_client_submission_status(submission_id: str, payload: ClientSubmissionStatusUpdate, user=Depends(get_current_user)):
    if user['role'] != 'client':
        raise HTTPException(status_code=403, detail='Only client accounts can approve or reopen their tickets.')
    with submission_db() as connection:
        row = connection.execute(
            'SELECT client_user_id, status, analysis FROM submissions WHERE id = ?',
            (submission_id,),
        ).fetchone()
        if row is None or row['client_user_id'] != user['id']:
            raise HTTPException(status_code=404, detail='Submission not found.')
        if payload.status == 'approved' and not row['analysis']:
            raise HTTPException(status_code=409, detail='A developer response is required before approving this ticket.')
        if payload.status == 'reopened' and row['status'] not in ('approved', 'closed'):
            raise HTTPException(status_code=409, detail='Only an approved or closed ticket can be reopened.')
        connection.execute(
            'UPDATE submissions SET status = ?, updated_at = ? WHERE id = ?',
            (payload.status, datetime.now(timezone.utc).isoformat(), submission_id),
        )
        updated = connection.execute('SELECT * FROM submissions WHERE id = ?', (submission_id,)).fetchone()
    return submission_to_dict(updated)

@app.post('/api/submissions/{submission_id}/prototype-feedback')
def create_prototype_feedback(submission_id: str, payload: PrototypeFeedbackCreate, user=Depends(get_current_user)):
    if user['role'] != 'client':
        raise HTTPException(status_code=403, detail='Only client accounts can leave prototype feedback.')
    with submission_db() as connection:
        row = connection.execute(
            'SELECT client_user_id, prototype_feedback FROM submissions WHERE id = ?',
            (submission_id,),
        ).fetchone()
        if row is None or row['client_user_id'] != user['id']:
            raise HTTPException(status_code=404, detail='Submission not found.')
        feedback = json.loads(row['prototype_feedback'])
        feedback.append({
            'id': str(uuid.uuid4()),
            'author': user['name'] or user['email'],
            'message': payload.message.strip(),
            'created_at': datetime.now(timezone.utc).isoformat(),
        })
        connection.execute(
            'UPDATE submissions SET prototype_feedback = ?, updated_at = ? WHERE id = ?',
            (json.dumps(feedback), datetime.now(timezone.utc).isoformat(), submission_id),
        )
        updated = connection.execute('SELECT * FROM submissions WHERE id = ?', (submission_id,)).fetchone()
    return submission_to_dict(updated)

@app.patch("/api/submissions/{submission_id}/answers")
def update_client_answers(submission_id: str, payload: ClientAnswersUpdate, user=Depends(get_current_user)):
    if user['role'] != 'client':
        raise HTTPException(status_code=403, detail='Only client accounts can answer project questions.')
    with submission_db() as connection:
        row = connection.execute(
            'SELECT client_user_id, clarification_questions FROM submissions WHERE id = ?',
            (submission_id,),
        ).fetchone()
        if row is None or row['client_user_id'] != user['id']:
            raise HTTPException(status_code=404, detail='Submission not found.')
        questions = [
            question.strip()
            for question in json.loads(row['clarification_questions'])
            if isinstance(question, str) and question.strip()
        ]
        answers = [
            {'question': answer.question.strip(), 'answer': answer.answer.strip()}
            for answer in payload.answers
        ]
        if not questions:
            raise HTTPException(status_code=409, detail='There are no developer questions to answer yet.')
        if any(not answer['answer'] for answer in answers):
            raise HTTPException(status_code=422, detail='Please provide an answer to every question.')
        if len(answers) != len(questions) or any(
            answer['question'] != question
            for answer, question in zip(answers, questions)
        ):
            raise HTTPException(status_code=409, detail='The developer questions have changed. Refresh and try again.')
        connection.execute(
            'UPDATE submissions SET client_answers = ?, updated_at = ? WHERE id = ?',
            (json.dumps(answers), datetime.now(timezone.utc).isoformat(), submission_id),
        )
        updated = connection.execute(
            'SELECT * FROM submissions WHERE id = ?',
            (submission_id,),
        ).fetchone()
    return submission_to_dict(updated)

BRIEF_FIELD_LABELS = {
    'project_type': 'Project type',
    'objective': 'Objective',
    'deliverables': 'Deliverables',
    'features': 'Features',
    'content_responsibilities': 'Content & responsibilities',
    'deadline': 'Deadline',
    'budget': 'Budget',
    'constraints': 'Constraints',
    'acceptance_criteria': 'Acceptance criteria',
    'open_decisions': 'Open decisions',
}
BRIEF_LIST_FIELDS = {'deliverables', 'features', 'constraints', 'open_decisions'}

@app.post("/api/submissions/{submission_id}/proposed-changes", status_code=201)
def create_proposed_change(
    submission_id: str,
    payload: ProposedChangeCreate,
    user=Depends(require_developer),
):
    now = datetime.now(timezone.utc).isoformat()
    with submission_db() as connection:
        row = connection.execute(
            'SELECT client_answers, analysis, brief, proposed_changes FROM submissions WHERE id = ?',
            (submission_id,),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail='Submission not found.')
        answer = next(
            (item for item in json.loads(row['client_answers']) if item.get('question') == payload.question),
            None,
        )
        if answer is None:
            raise HTTPException(status_code=409, detail='That client answer is no longer available. Refresh the submission.')
        brief = json.loads(row['brief']) if row['brief'] else {}
        if not brief and row['analysis']:
            brief = json.loads(row['analysis']).get('brief') or {}
        current_value = brief.get(payload.field)
        if isinstance(current_value, list):
            current_value = '\n'.join(str(item) for item in current_value)
        change = {
            'id': str(uuid.uuid4()),
            'question': payload.question,
            'source_answer': answer['answer'],
            'field': payload.field,
            'field_label': BRIEF_FIELD_LABELS[payload.field],
            'source_status': payload.source_status,
            'proposed_status': payload.proposed_status,
            'original_value': current_value or 'To be confirmed',
            'proposed_value': payload.proposed_value.strip(),
            'status': 'pending',
            'created_at': now,
            'created_by': user['id'],
            'reviewed_at': None,
        }
        changes = json.loads(row['proposed_changes'])
        changes.append(change)
        connection.execute(
            'UPDATE submissions SET proposed_changes = ?, updated_at = ? WHERE id = ?',
            (json.dumps(changes), now, submission_id),
        )
        updated = connection.execute('SELECT * FROM submissions WHERE id = ?', (submission_id,)).fetchone()
    return submission_to_dict(updated)

@app.patch("/api/submissions/{submission_id}/proposed-changes/{change_id}")
def review_proposed_change(
    submission_id: str,
    change_id: str,
    payload: ProposedChangeReview,
    user=Depends(require_developer),
):
    now = datetime.now(timezone.utc).isoformat()
    with submission_db() as connection:
        row = connection.execute(
            'SELECT proposed_changes, analysis, brief FROM submissions WHERE id = ?',
            (submission_id,),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail='Submission not found.')
        changes = json.loads(row['proposed_changes'])
        change = next((item for item in changes if item['id'] == change_id), None)
        if change is None:
            raise HTTPException(status_code=404, detail='Proposed change not found.')
        if change['status'] != 'pending':
            raise HTTPException(status_code=409, detail='This proposed change has already been reviewed.')
        if payload.decision == 'edited' and not (payload.edited_value or '').strip():
            raise HTTPException(status_code=422, detail='Enter the edited value before applying this change.')

        brief = json.loads(row['brief']) if row['brief'] else {}
        if not brief and row['analysis']:
            brief = json.loads(row['analysis']).get('brief') or {}
        if payload.decision in ('accepted', 'edited'):
            value = payload.edited_value.strip() if payload.decision == 'edited' else change['proposed_value']
            if change['field'] in BRIEF_LIST_FIELDS:
                previous = brief.get(change['field'])
                existing_values = previous if isinstance(previous, list) else []
                new_values = [line.strip() for line in value.splitlines() if line.strip()]
                brief_value = list(dict.fromkeys([*existing_values, *new_values]))
            else:
                brief_value = value
            brief[change['field']] = brief_value
            change['applied_value'] = brief_value
        change['status'] = payload.decision
        change['reviewed_at'] = now
        change['reviewed_by'] = user['id']
        connection.execute(
            'UPDATE submissions SET proposed_changes = ?, brief = ?, updated_at = ? WHERE id = ?',
            (json.dumps(changes), json.dumps(brief) if payload.decision != 'rejected' else row['brief'], now, submission_id),
        )
        updated = connection.execute('SELECT * FROM submissions WHERE id = ?', (submission_id,)).fetchone()
    return submission_to_dict(updated)

@app.post("/api/submissions/{submission_id}/suggestion-comments", status_code=201)
def create_suggestion_comment(
    submission_id: str,
    payload: SuggestionCommentCreate,
    user=Depends(get_current_user),
):
    now = datetime.now(timezone.utc).isoformat()
    with submission_db() as connection:
        row = connection.execute(
            'SELECT client_user_id, developer_notes, suggestion_comments FROM submissions WHERE id = ?',
            (submission_id,),
        ).fetchone()
        if row is None or (user['role'] == 'client' and row['client_user_id'] != user['id']):
            raise HTTPException(status_code=404, detail='Submission not found.')
        if user['role'] not in ('client', 'developer'):
            raise HTTPException(status_code=403, detail='Access denied.')
        if payload.suggestion not in json.loads(row['developer_notes']):
            raise HTTPException(status_code=404, detail='Developer suggestion not found.')
        comments = json.loads(row['suggestion_comments'])
        parent = None
        if payload.reply_to:
            parent = next((item for item in comments if item['id'] == payload.reply_to), None)
            if parent is None or parent['suggestion'] != payload.suggestion:
                raise HTTPException(status_code=404, detail='Reply target not found in this suggestion thread.')
        comments.append({
            'id': str(uuid.uuid4()),
            'suggestion': payload.suggestion,
            'parent_id': payload.reply_to,
            'author': user['name'] or user['email'],
            'role': user['role'],
            'message': payload.message.strip(),
            'created_at': now,
        })
        connection.execute(
            'UPDATE submissions SET suggestion_comments = ?, updated_at = ? WHERE id = ?',
            (json.dumps(comments), now, submission_id),
        )
        updated = connection.execute('SELECT * FROM submissions WHERE id = ?', (submission_id,)).fetchone()
    return submission_to_dict(updated)

@app.post("/api/chat")
def chat(payload: ChatRequest, user=Depends(require_developer)):
    try:
        return {"reply": answer_followup(payload.message, payload.context)}
    except Exception as exc:
        print(f"Chat error: {exc}")
        raise HTTPException(status_code=502, detail="BriefReady could not respond. Check your Gemini API configuration.")

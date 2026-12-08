# BriefReady

BriefReady is a conversational AI requirements analyst for freelancers and small development teams. It turns informal client requests into evidence-backed requirements, clarification questions and an editable project brief.

## Stack
- Frontend: React 18 + Vite
- Backend: Python + FastAPI
- AI: Google Gemini API using `google-genai`
- Validation: Pydantic + Python evidence checks

## Run locally on Windows

### 1. Backend terminal

```powershell
cd backend
python -m venv venv
venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Open `backend/.env` and add your Google AI Studio API key:

```env
GEMINI_API_KEY=your_google_ai_studio_key
GEMINI_MODEL=gemini-2.5-flash
```

Use a model ID that is currently available in your Google AI Studio project. Keep `.env` private; never put the key in frontend code or commit it to Git.

Start FastAPI:

```powershell
uvicorn main:app --reload
```

Check `http://127.0.0.1:8000/` and API docs at `http://127.0.0.1:8000/docs`.

### 2. Frontend terminal

Open a second terminal at the project root:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173/`.

## Frontend features
- Conversational BriefReady analyst interface
- Sample client request to try the workflow
- Request analysis through `POST /api/analyze`
- Follow-up conversation through `POST /api/chat`
- Confirmed / Unclear / Missing requirement cards
- Clickable evidence highlights in the original request
- Project Clarity Score and five-dimension breakdown
- Separate developer suggestions
- Editable project brief and clarification questions
- Copy brief, copy questions and download a text brief
- Local browser persistence for the current workspace
- Responsive desktop and mobile layout

## API configuration
By default the frontend calls `http://127.0.0.1:8000`. To change it, create `frontend/.env` from `.env.example` and set `VITE_API_URL` to your backend URL, then restart Vite.

## Current MVP limitations
- Chat and brief data are saved in the current browser only.
- Client review links, shared collaboration, authentication and server-side persistence are not included yet.
- AI findings and the generated brief are drafts; review them before sharing or approving project scope.

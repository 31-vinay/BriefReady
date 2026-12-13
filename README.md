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

Set `DEVELOPER_EMAIL` and `DEVELOPER_PASSWORD` in `backend/.env` or the ignored local `backend/.env.auth` file. Developer accounts are provisioned from this server-side configuration; there is no developer sign-up route. The temporary local developer credentials are configured in `backend/.env.auth`, which is excluded from Git. For deployment, provide both values as protected environment variables.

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
- Email/password sign-in for clients and developers
- Client account registration; developer accounts are provisioned by an administrator
- Role-protected developer tools and client-owned submissions
- Editable project brief and clarification questions
- Copy brief, copy questions and download a text brief
- Local browser persistence for the current workspace
- Responsive desktop and mobile layout

## API configuration
By default the frontend calls `http://127.0.0.1:8000`. To change it, create `frontend/.env` from `.env.example` and set `VITE_API_URL` to your backend URL, then restart Vite.

## Deploy for a hackathon demo

One simple setup is to host the frontend on Vercel and the FastAPI backend on Render, both connected to this GitHub repository.

1. **Deploy the backend on Render.** Create a Web Service for the repository with the root directory `backend`, build command `pip install -r requirements.txt`, and start command `uvicorn main:app --host 0.0.0.0 --port $PORT`. Add these environment variables in Render:
   - `GEMINI_API_KEY`: your rotated Google AI Studio key
   - `GEMINI_MODEL`: a model available to your API key
   - `CORS_ORIGINS`: `http://localhost:5173` plus your Vercel app's exact origin, comma-separated
   - `DEVELOPER_EMAIL` and `DEVELOPER_PASSWORD`: the administrator-provisioned developer login
2. **Deploy the frontend on Vercel.** Import the same repository, set the root directory to `frontend`, and add `VITE_API_URL` with the Render backend URL (for example, `https://your-service.onrender.com`). Deploy or redeploy after setting the variable.
3. Once Vercel gives you the public app URL, add that exact origin to Render's `CORS_ORIGINS` and redeploy the backend. Test the Vercel URL in a private/incognito window, including running an AI analysis.
4. Submit the GitHub repository URL and the Vercel app URL in the judges' form. Optionally include the Render `/api/health` URL as a backend health check, not as the main demo link.

**Availability and data:** Render's free web services sleep after 15 minutes without traffic and can take about a minute to wake when the next judge opens the app. A free service's local SQLite file is not durable across restarts, so submissions stored there can be lost. For a live judging window, use an always-on backend plan and persistent storage (or move submissions to a managed database); otherwise ask judges to allow a cold start and treat backend submissions as temporary. The current workspace and history are also stored in each visitor's browser.

## Current MVP limitations
- Chat and brief data are saved in the current browser only.
- Client review links, email verification, password recovery and shared collaboration are not included yet. Client submissions are stored in the backend's SQLite database and are visible only to their owner and the developer.
- AI findings and the generated brief are drafts; review them before sharing or approving project scope.

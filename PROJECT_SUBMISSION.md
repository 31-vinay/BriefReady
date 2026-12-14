# BriefReady — Project Features and Technology Stack

## Project overview

BriefReady is an AI-assisted requirements analyst for freelancers and small development teams. It helps turn an informal client request into a clearer, evidence-backed project brief, identify unresolved details, and prepare questions before development begins.

The app has two authenticated workspace roles: **Client** and **Developer**. Client accounts can be registered with an email and password. Developer credentials are provisioned through server-side configuration; there is no public developer registration.

## Features for clients

- **Create an account or sign in:** Register a client account with an email and password, or sign in to an existing account.
- **Submit a project idea:** Describe the project in free-form text. The app requires at least 15 characters before submission.
- **Review prompt history:** See submissions owned by the signed-in client account, including their current status and submission date.
- **Answer clarification questions:** Send answers to the developer. Each answer remains a proposal and does not change the project brief automatically.
- **Review proposed brief updates:** See which brief field a developer proposal affects, the before/after clarity status, the source answer, and whether the developer has accepted, edited, or rejected it.
- **Discuss suggestions:** Comment and reply in a thread attached to each developer suggestion.
- **Read developer feedback:** View developer suggestions and clarification questions attached to a submission.
- **Refresh updates:** Manually retrieve the latest submission status and feedback from the backend.

## Features for developers

- **Review client submissions:** Browse the client inbox, see the sender name, request text, and status, then open a submission for review.
- **Sign in with administrator-provisioned credentials:** Developer accounts are created from server configuration and cannot be registered through the client-facing form.
- **Analyze requests with AI:** Generate a structured analysis of a client request using the configured Google Gemini model.
- **Separate confirmed, unclear, and missing requirements:** Each extracted item includes its category and explanation. The analysis distinguishes information the client stated from details that are vague or absent.
- **Check evidence against the original request:** Confirmed and unclear findings can include a quote from the request. The backend checks that evidence against the original text; unsupported evidence is not treated as confirmed.
- **Inspect source evidence:** Select a finding or highlighted passage to see the associated explanation and interpretation.
- **Review vague terms and missing topics:** Surface ambiguous wording and areas that need more information.
- **Measure project clarity:** View an overall clarity score and a breakdown across deliverables, features, content and responsibilities, timeline, and acceptance criteria.
- **Prepare an editable project brief:** Review and update project type, objective, deliverables, features, responsibilities, deadline, budget, constraints, acceptance criteria, and open decisions.
- **Manage clarification questions:** Edit, add, or remove questions to use when following up with the client.
- **Map client answers to the brief:** Choose the affected brief field and create a proposal with its source answer and clarity change.
- **Review proposed changes:** Accept, edit, or reject each proposal; accepted or edited values update the brief, while rejected or pending proposals do not.
- **Discuss developer suggestions:** Collaborate with the client through per-suggestion comment and reply threads.
- **Track deliverables:** Use a checklist for deliverables and features, with source quotes, confirmed or unresolved status, and completion checkboxes for confirmed items.
- **Add developer suggestions separately:** Record technical suggestions or proposed deliverables without presenting them as client-confirmed requirements. Suggestions are also shown as developer feedback on the client submission.
- **Continue the conversation:** Ask follow-up questions about the request and its analysis through the AI chat.
- **Save submission review work:** Analysis, brief, clarification questions, client answers, proposed changes, suggestion comments, developer notes, and status are stored with the submission in the backend database.
- **Keep a local analysis workspace:** The current workspace and up to 25 recent analysis-history entries are saved in the developer's browser.
- **Export the brief:** Copy the brief, copy clarification questions, or download them together as a text file.

## Shared interface features

- Sign out of the current account.
- Start a new analysis and try sample project requests.
- Use a responsive interface designed for desktop and smaller screens.
- See loading, success, and error messages for common actions.

## Technology stack

| Area | Technologies |
| --- | --- |
| Frontend | React 18, JavaScript/JSX, Vite |
| UI icons | lucide-react |
| Styling | CSS |
| Backend/API | Python, FastAPI, Uvicorn |
| Request and response validation | Pydantic |
| AI analysis and chat | Google Gemini API, accessed with the `google-genai` Python SDK |
| Database | SQLite |
| Authentication | Salted scrypt password hashes and expiring server-side sessions |
| Configuration | Environment variables loaded with `python-dotenv` |
| Browser-side persistence | Web Storage API (`sessionStorage` for auth token, `localStorage` scoped by account for workspace data) |
| Frontend/backend communication | JSON over HTTP using the Fetch API |

## Main API capabilities

- `POST /api/auth/register` — create a client account and start a session.
- `POST /api/auth/login` — authenticate an existing client or administrator-provisioned developer account.
- `GET /api/auth/me` — retrieve the current authenticated account.
- `POST /api/auth/logout` — revoke the current session.
- `POST /api/analyze` — analyze a client request and return requirements, a draft brief, clarification questions, and clarity information.
- `POST /api/chat` — answer a follow-up message using the supplied project context.
- `POST /api/submissions` — create a client submission.
- `GET /api/submissions` — retrieve all submissions for the developer or only the signed-in client's submissions.
- `PATCH /api/submissions/{submission_id}` — update a submission's status, analysis, brief, notes, or questions.
- `POST /api/submissions/{submission_id}/proposed-changes` — create a field-level proposal tied to an existing client answer.
- `PATCH /api/submissions/{submission_id}/proposed-changes/{change_id}` — accept, edit, or reject a proposal.
- `POST /api/submissions/{submission_id}/suggestion-comments` — comment on or reply to a developer suggestion.
- `GET /api/health` — check backend health.

## Current scope and limitations

- Email verification and password recovery are not included. Configure developer email and password through protected server environment variables; never commit production credentials.
- Developer API operations and client submission ownership are enforced by the backend. Password hashes and sessions are stored in SQLite; browser auth tokens are held in session storage.
- The developer's analysis history and working workspace are stored in that browser, scoped to the signed-in account. Client submissions and developer feedback are stored by the backend in SQLite.
- The evaluation benchmark contains five representative draft cases, but their labels still require independent human review and adjudication. No measured model-to-human agreement or accuracy claim is available yet.
- AI output and the generated brief are drafts. Developers should review findings and confirm project scope with the client before relying on them.
- SQLite persistence depends on the hosting environment. On platforms with temporary local storage, submissions may be lost when the service restarts unless persistent storage is configured.

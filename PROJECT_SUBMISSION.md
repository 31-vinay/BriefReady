# BriefReady — Project Features and Technology Stack

## Project overview

BriefReady is an AI-assisted requirements analyst for freelancers and small development teams. It helps turn an informal client request into a clearer, evidence-backed project brief, identify unresolved details, and prepare questions before development begins.

The app has two workspace roles: **Client** and **Developer**. The role switch changes the workspace shown in the same application; it is not an authentication or access-control system.

## Features for clients

- **Submit a project idea:** Enter a name and describe the project in free-form text. The app requires at least 15 characters before submission.
- **Review prompt history:** See submissions associated with the entered name, including their current status and submission date.
- **Read developer feedback:** View developer suggestions and clarification questions attached to a submission.
- **Refresh updates:** Manually retrieve the latest submission status and feedback from the backend.
- **Resume by name:** The client name is retained in the current browser to make it easier to find matching submissions later.

## Features for developers

- **Review client submissions:** Browse the client inbox, see the sender name, request text, and status, then open a submission for review.
- **Analyze requests with AI:** Generate a structured analysis of a client request using the configured Google Gemini model.
- **Separate confirmed, unclear, and missing requirements:** Each extracted item includes its category and explanation. The analysis distinguishes information the client stated from details that are vague or absent.
- **Check evidence against the original request:** Confirmed and unclear findings can include a quote from the request. The backend checks that evidence against the original text; unsupported evidence is not treated as confirmed.
- **Inspect source evidence:** Select a finding or highlighted passage to see the associated explanation and interpretation.
- **Review vague terms and missing topics:** Surface ambiguous wording and areas that need more information.
- **Measure project clarity:** View an overall clarity score and a breakdown across deliverables, features, content and responsibilities, timeline, and acceptance criteria.
- **Prepare an editable project brief:** Review and update project type, objective, deliverables, features, responsibilities, deadline, budget, constraints, acceptance criteria, and open decisions.
- **Manage clarification questions:** Edit, add, or remove questions to use when following up with the client.
- **Track deliverables:** Use a checklist for deliverables and features, with source quotes, confirmed or unresolved status, and completion checkboxes for confirmed items.
- **Add developer suggestions separately:** Record technical suggestions or proposed deliverables without presenting them as client-confirmed requirements. Suggestions are also shown as developer feedback on the client submission.
- **Continue the conversation:** Ask follow-up questions about the request and its analysis through the AI chat.
- **Save submission review work:** Analysis, brief, clarification questions, developer notes, and submission status are stored with the submission in the backend database.
- **Keep a local analysis workspace:** The current workspace and up to 25 recent analysis-history entries are saved in the developer's browser.
- **Export the brief:** Copy the brief, copy clarification questions, or download them together as a text file.

## Shared interface features

- Switch between Client and Developer workspaces.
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
| Configuration | Environment variables loaded with `python-dotenv` |
| Browser-side persistence | Web Storage API (`localStorage`) |
| Frontend/backend communication | JSON over HTTP using the Fetch API |

## Main API capabilities

- `POST /api/analyze` — analyze a client request and return requirements, a draft brief, clarification questions, and clarity information.
- `POST /api/chat` — answer a follow-up message using the supplied project context.
- `POST /api/submissions` — create a client submission.
- `GET /api/submissions` — retrieve submissions for the inbox and client history.
- `PATCH /api/submissions/{submission_id}` — update a submission's status, analysis, brief, notes, or questions.
- `GET /api/health` — check backend health.

## Current scope and limitations

- The app does not include sign-in, authentication, or role-based access control. The Client/Developer switch is for choosing a workspace view, not restricting access.
- Client history is matched by the entered name, not by a verified account. A name is not a secure identity or privacy boundary.
- The developer's analysis history and working workspace are stored in that browser. Client submissions and developer feedback are stored by the backend in SQLite.
- The client view shows developer suggestions and clarification questions, but does not provide a built-in mechanism for clients to answer those questions or collaborate in real time.
- AI output and the generated brief are drafts. Developers should review findings and confirm project scope with the client before relying on them.
- SQLite persistence depends on the hosting environment. On platforms with temporary local storage, submissions may be lost when the service restarts unless persistent storage is configured.

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  PanelLeftClose,
  PanelRightOpen,
  Plus,
  Sparkles,
  LayoutList,
  Menu,
  MessageSquareText,
  ArrowUp,
  RefreshCw,
  X,
  CircleHelp,
} from 'lucide-react';
import './App.css';

const API_BASE = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000';
const STORAGE_KEY = 'briefready-workspace-v2';
const HISTORY_KEY = 'briefready-history-v1';
const CLIENT_NAME_KEY = 'briefready-client-name-v1';
const STARTER_REQUEST = 'We want a modern website with a booking feature. We need it ASAP. We will send the content later. The site should feel clean and professional with a gallery.';

async function getJson(path) {
  const response = await fetch(`${API_BASE}${path}`).catch(() => null);
  if (!response) throw new Error('Cannot reach the BriefReady backend. Make sure FastAPI is running at http://127.0.0.1:8000.');
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || `Request failed (${response.status}).`);
  return data;
}

async function patchJson(path, body) {
  const response = await fetch(`${API_BASE}${path}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => null);
  if (!response) throw new Error('Cannot reach the BriefReady backend. Make sure FastAPI is running at http://127.0.0.1:8000.');
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || `Request failed (${response.status}).`);
  return data;
}

async function postJson(path, body) {
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Cannot reach the BriefReady backend. Make sure FastAPI is running at http://127.0.0.1:8000.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || `Request failed (${response.status}).`);
  return data;
}

function App() {
  const [requestText, setRequestText] = useState('');
  const [messages, setMessages] = useState([]);
  const [analysis, setAnalysis] = useState(null);
  const [brief, setBrief] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [developerSuggestions, setDeveloperSuggestions] = useState([]);
  const [suggestion, setSuggestion] = useState('');
  const [followup, setFollowup] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeFinding, setActiveFinding] = useState(null);
  const [editingBrief, setEditingBrief] = useState(false);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth > 760);
  const [history, setHistory] = useState([]);
  const [activeHistoryId, setActiveHistoryId] = useState(null);
  const [roleMode, setRoleMode] = useState('developer');
  const [clientName, setClientName] = useState(() => {
    try { return localStorage.getItem(CLIENT_NAME_KEY) || ''; } catch { return ''; }
  });
  const [clientPrompt, setClientPrompt] = useState('');
  const [submissions, setSubmissions] = useState([]);
  const [selectedSubmissionId, setSelectedSubmissionId] = useState(null);
  const [submissionLoading, setSubmissionLoading] = useState(false);
  const [refreshingSubmissions, setRefreshingSubmissions] = useState(false);
  const [refreshStatus, setRefreshStatus] = useState('');
  const hydrated = useRef(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved) {
        setRequestText(saved.requestText || '');
        setMessages(saved.messages || []);
        setAnalysis(saved.analysis || null);
        setBrief(saved.brief || saved.analysis?.brief || null);
        setQuestions(saved.questions || saved.analysis?.clarification_questions || []);
        setDeveloperSuggestions(saved.developerSuggestions || []);
        setActiveHistoryId(saved.activeHistoryId || null);
      }
      const savedHistory = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
      if (Array.isArray(savedHistory)) setHistory(savedHistory);
      hydrated.current = true;
    } catch {
      localStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  useEffect(() => {
    if (!hydrated.current) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ requestText, messages, analysis, brief, questions, developerSuggestions, activeHistoryId }));
    } catch { /* Storage may be unavailable or full; the current session still works. */ }
  }, [requestText, messages, analysis, brief, questions, developerSuggestions, activeHistoryId]);

  useEffect(() => {
    getJson('/api/submissions').then(setSubmissions).catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    try {
      if (clientName.trim()) localStorage.setItem(CLIENT_NAME_KEY, clientName.trim());
      else localStorage.removeItem(CLIENT_NAME_KEY);
    } catch { /* The client name is only a convenience for finding this browser's submissions. */ }
  }, [clientName]);

  useEffect(() => {
    if (!selectedSubmissionId || roleMode !== 'developer') return;
    const timeout = window.setTimeout(() => {
      patchJson(`/api/submissions/${selectedSubmissionId}`, {
        brief,
        clarification_questions: questions,
      }).then((updated) => {
        setSubmissions((old) => old.map((item) => item.id === updated.id ? updated : item));
      }).catch(() => {});
    }, 700);
    return () => window.clearTimeout(timeout);
  }, [brief, questions, selectedSubmissionId, roleMode]);

  useEffect(() => {
    if (!hydrated.current || (!analysis && messages.length === 0)) return;
    const id = activeHistoryId || `analysis-${Date.now()}`;
    if (!activeHistoryId) setActiveHistoryId(id);
    setHistory((old) => {
      const snapshot = { id, updatedAt: Date.now(), requestText, messages, analysis, brief, questions, developerSuggestions };
      const next = [snapshot, ...old.filter((item) => item.id !== id)].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 25);
      try { localStorage.setItem(HISTORY_KEY, JSON.stringify(next)); } catch { /* Keep history for the current session. */ }
      return next;
    });
  }, [requestText, messages, analysis, brief, questions, developerSuggestions]);

  const title = useMemo(() => {
    const first = messages.find((item) => item.role === 'user');
    if (!first) return 'New analysis';
    return first.content.replace(/\s+/g, ' ').slice(0, 38) + (first.content.length > 38 ? '…' : '');
  }, [messages]);

  const resetWorkspace = () => {
    setRequestText(''); setMessages([]); setAnalysis(null); setBrief(null); setQuestions([]);
    setDeveloperSuggestions([]); setSuggestion(''); setFollowup(''); setError('');
    setActiveFinding(null); setEditingBrief(false); setShowBreakdown(false); setActiveHistoryId(null);
    localStorage.removeItem(STORAGE_KEY);
  };

  const openHistoryItem = (item) => {
    setRequestText(item.requestText || '');
    setMessages(item.messages || []);
    setAnalysis(item.analysis || null);
    setBrief(item.brief || item.analysis?.brief || null);
    setQuestions(item.questions || item.analysis?.clarification_questions || []);
    setDeveloperSuggestions(item.developerSuggestions || []);
    setActiveHistoryId(item.id);
    setSuggestion(''); setFollowup(''); setError(''); setActiveFinding(null);
    setEditingBrief(false); setShowBreakdown(false);
    if (window.innerWidth <= 760) setSidebarOpen(false);
  };

  const refreshSubmissions = async () => {
    if (refreshingSubmissions) return;
    setRefreshingSubmissions(true);
    setRefreshStatus('Refreshing updates…');
    try {
      setSubmissions(await getJson('/api/submissions'));
      setError('');
      setRefreshStatus('Updated just now');
    } catch (err) {
      setError(err.message);
      setRefreshStatus('Refresh failed');
    } finally {
      setRefreshingSubmissions(false);
    }
  };

  const submitClientPrompt = async () => {
    const prompt = clientPrompt.trim();
    if (prompt.length < 15 || submissionLoading) return;
    setSubmissionLoading(true);
    setError('');
    try {
      const created = await postJson('/api/submissions', {
        client_name: clientName.trim() || 'Anonymous client',
        prompt,
      });
      setSubmissions((old) => [created, ...old]);
      setClientPrompt('');
      setError('Your idea was submitted to the developer.');
      window.setTimeout(() => setError((old) => old === 'Your idea was submitted to the developer.' ? '' : old), 2600);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmissionLoading(false);
    }
  };

  const openSubmission = (item) => {
    setSelectedSubmissionId(item.id);
    setRequestText(item.prompt);
    setMessages(item.analysis ? [{ role: 'user', content: item.prompt }, { role: 'assistant', content: 'This client idea is ready for developer review.' }] : []);
    setAnalysis(item.analysis || null);
    setBrief(item.brief || item.analysis?.brief || null);
    setQuestions(item.clarification_questions?.length ? item.clarification_questions : item.analysis?.clarification_questions || []);
    setDeveloperSuggestions([]);
    setError('');
    setActiveFinding(null);
    setEditingBrief(false);
    setShowBreakdown(false);
  };

  const saveDeveloperNote = async (note) => {
    if (!selectedSubmissionId || !note.trim()) return;
    const item = submissions.find((submission) => submission.id === selectedSubmissionId);
    const nextNotes = [...(item?.developer_notes || []), note.trim()];
    const updated = await patchJson(`/api/submissions/${selectedSubmissionId}`, {
      status: 'needs_info',
      developer_notes: nextNotes,
      clarification_questions: questions,
      brief,
    });
    setSubmissions((old) => old.map((submission) => submission.id === updated.id ? updated : submission));
  };

  const deleteHistoryItem = (event, id) => {
    event.stopPropagation();
    setHistory((old) => {
      const next = old.filter((item) => item.id !== id);
      try { localStorage.setItem(HISTORY_KEY, JSON.stringify(next)); } catch { /* Keep history for the current session. */ }
      return next;
    });
    if (activeHistoryId === id) resetWorkspace();
  };

  const runAnalysis = async (text, suggestions = developerSuggestions, includeUserMessage = true, submissionId = selectedSubmissionId) => {
    const cleanText = text.trim();
    if (cleanText.length < 15) {
      setError('Please enter at least 15 characters so BriefReady has enough context to analyse.');
      return;
    }
    setLoading(true); setError(''); setRequestText(cleanText);
    if (includeUserMessage) setMessages((old) => [...old, { role: 'user', content: cleanText }]);
    try {
      const result = await postJson('/api/analyze', { request_text: cleanText, developer_suggestions: suggestions });
      setAnalysis(result);
      setBrief((old) => ({ ...(result.brief || {}), ...(old?.deliverables_checklist ? { deliverables_checklist: old.deliverables_checklist } : {}) }));
      setQuestions(result.clarification_questions || []);
      if (roleMode === 'developer' && submissionId) {
        const updated = await patchJson(`/api/submissions/${submissionId}`, {
          status: 'analysed',
          analysis: result,
          brief: result.brief,
          clarification_questions: result.clarification_questions || [],
        });
        setSubmissions((old) => old.map((item) => item.id === updated.id ? updated : item).sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at)));
      }
      const counts = (result.requirements || []).reduce((acc, item) => ({ ...acc, [item.status]: (acc[item.status] || 0) + 1 }), {});
      setMessages((old) => [...old, { role: 'assistant', content: `I've reviewed the request. I found ${counts.confirmed || 0} confirmed, ${counts.unclear || 0} unclear and ${counts.missing || 0} missing items. The evidence and editable brief are ready below.` }]);
    } catch (err) {
      setError(err.message);
      setMessages((old) => [...old, { role: 'assistant', content: `I couldn't complete the analysis. ${err.message}` }]);
    } finally { setLoading(false); }
  };

  const submitRequest = () => {
    if (loading || analysis) return;
    runAnalysis(requestText);
  };

  const sendFollowup = async () => {
    const text = followup.trim();
    if (!text || loading) return;
    setMessages((old) => [...old, { role: 'user', content: text }]);
    setFollowup(''); setLoading(true); setError('');
    try {
      const result = await postJson('/api/chat', {
        message: text,
        context: { original_request: analysis?.original_request || requestText, analysis, developer_suggestions: developerSuggestions, brief, questions },
      });
      setMessages((old) => [...old, { role: 'assistant', content: result.reply || 'I could not generate a response.' }]);
    } catch (err) {
      setError(err.message);
      setMessages((old) => [...old, { role: 'assistant', content: `I couldn't respond. ${err.message}` }]);
    } finally { setLoading(false); }
  };

  const addDeveloperSuggestion = async () => {
    const value = suggestion.trim();
    if (!value || !analysis || loading) return;
    const next = [...developerSuggestions, value];
    setDeveloperSuggestions(next); setSuggestion('');
    setMessages((old) => [...old, { role: 'user', content: `Developer suggestion: ${value}` }]);
    await saveDeveloperNote(value);
    await runAnalysis(analysis.original_request || requestText, next, false);
  };

  const updateBriefField = (key, value) => setBrief((old) => ({ ...old, [key]: value }));
  const copyText = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      setError('Copied to clipboard.');
      window.setTimeout(() => setError((old) => old === 'Copied to clipboard.' ? '' : old), 2200);
    } catch { setError('Clipboard access was blocked by the browser. Select and copy the text manually.'); }
  };

  const briefText = () => {
    if (!brief) return '';
    const list = (values) => (values || []).map((value) => `- ${value}`).join('\n') || '- To be confirmed';
    return `PROJECT BRIEF\n\nProject type: ${brief.project_type || 'To be confirmed'}\nObjective: ${brief.objective || 'To be confirmed'}\n\nDeliverables:\n${list(brief.deliverables)}\n\nFeatures:\n${list(brief.features)}\n\nContent & responsibilities: ${brief.content_responsibilities || 'To be confirmed'}\nDeadline: ${brief.deadline || 'To be confirmed'}\nBudget: ${brief.budget || 'To be confirmed'}\n\nConstraints:\n${list(brief.constraints)}\n\nAcceptance criteria: ${brief.acceptance_criteria || 'To be confirmed'}\n\nOpen decisions:\n${list(brief.open_decisions)}`;
  };
  const questionsText = questions.map((question, index) => `${index + 1}. ${question}`).join('\n');
  const downloadBrief = () => {
    const content = `${briefText()}\n\nCLARIFICATION QUESTIONS\n${questionsText}`;
    const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'BriefReady-project-brief.txt'; anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? '' : 'sidebar--closed'}`}>
        <div className="brand"><div className="brand-icon">B</div>{sidebarOpen && <div><strong>BriefReady</strong><small>PROJECT CLARITY AI</small></div>}</div>
        <button className="new-analysis" onClick={resetWorkspace} aria-label="Start a new analysis"><Plus size={17} />{sidebarOpen && 'New analysis'}</button>
        {sidebarOpen && <div className="side-caption">WORKSPACE</div>}
        <button className="nav-item nav-item--active" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="AI analyst"><Sparkles size={16} />{sidebarOpen && 'AI analyst'}</button>
        <button className="nav-item" onClick={() => document.getElementById('analysis-output')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} aria-label="Analysis and brief"><LayoutList size={16} />{sidebarOpen && 'Analysis & brief'}</button>
        {sidebarOpen && roleMode === 'developer' && (
          <section className="inbox-section">
            <div className="history-heading"><span>CLIENT INBOX</span><b>{submissions.length}</b></div>
            <div className="inbox-list">
              {submissions.length === 0 ? <p className="history-empty">No client ideas received yet.</p> : submissions.map((item) => (
                <button key={item.id} className={`inbox-item ${selectedSubmissionId === item.id ? 'inbox-item--active' : ''}`} onClick={() => openSubmission(item)}>
                  <span className="inbox-name">{item.client_name}</span>
                  <span className="inbox-prompt">{item.prompt}</span>
                  <small>{item.status.replace('_', ' ')}</small>
                </button>
              ))}
            </div>
          </section>
        )}
        <div className="sidebar-bottom">
          <div className="workspace-user"><div className="user-avatar">U</div>{sidebarOpen && <div><b>Your workspace</b><small>Saved in this browser</small></div>}</div>
          <button className="nav-item" onClick={() => setSidebarOpen((value) => !value)} aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}>{sidebarOpen ? <PanelLeftClose size={16} /> : <PanelRightOpen size={16} />}{sidebarOpen && 'Collapse sidebar'}</button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-title"><button className="mobile-toggle" onClick={() => setSidebarOpen((value) => !value)} aria-label="Toggle sidebar" aria-expanded={sidebarOpen}><Menu size={18} /></button><span>Workspace</span><i>/</i><b>{title}</b></div>
          <div className="topbar-actions">
            <div className="role-switch" aria-label="Choose workspace role">
              <button className={roleMode === 'client' ? 'role-switch--active' : ''} onClick={() => { setRoleMode('client'); setError(''); refreshSubmissions(); }}>Client</button>
              <button className={roleMode === 'developer' ? 'role-switch--active' : ''} onClick={() => { setRoleMode('developer'); setError(''); refreshSubmissions(); }}>Developer</button>
            </div>
            <div className="topbar-status"><span className="status-dot" /> Gemini-powered analyst <span className="top-user">U</span></div>
          </div>
        </header>

        {roleMode === 'client' ? (
          <ClientWorkspace
            clientName={clientName}
            setClientName={setClientName}
            clientPrompt={clientPrompt}
            setClientPrompt={setClientPrompt}
            submitClientPrompt={submitClientPrompt}
            submissionLoading={submissionLoading}
            submissions={submissions}
            refreshSubmissions={refreshSubmissions}
            refreshingSubmissions={refreshingSubmissions}
            refreshStatus={refreshStatus}
            error={error}
            setError={setError}
          />
        ) : (
        <>
        <section className="conversation-scroll">
          <div className="conversation-inner">
            {messages.length === 0 ? (
              <div className="welcome-screen">
                <div className="welcome-symbol" aria-hidden="true"><Sparkles size={30} /></div>
                <div className="eyebrow">YOUR AI REQUIREMENTS ANALYST</div>
                <h1>Make every project<br /><span>clear from the start.</span></h1>
                <p>Paste what your client asked for. I'll separate confirmed requirements from unclear details and help you ask the right questions before development begins.</p>
                <div className="suggestion-cards">
                  <button onClick={() => setRequestText(STARTER_REQUEST)}><span className="suggestion-icon"><LayoutList size={17} /></span><b>Try a sample request</b><small>Use a website project example</small></button>
                  <button onClick={() => setRequestText('We need an e-commerce website with product pages and online payments. The design should be simple. We hope to launch soon.')}><span className="suggestion-icon suggestion-icon--gold"><CircleHelp size={17} /></span><b>Explore missing details</b><small>See how vague requests are analysed</small></button>
                </div>
              </div>
            ) : (
              <div className="message-list">
                {messages.map((message, index) => (
                  <article className={`chat-message chat-message--${message.role}`} key={`${index}-${message.role}`}>
                    {message.role === 'assistant' && <div className="assistant-avatar" aria-hidden="true"><Sparkles size={15} /></div>}
                    <div className="message-content"><div className="message-name">{message.role === 'assistant' ? 'BriefReady' : 'You'}</div><div className="message-bubble">{message.content}</div></div>
                  </article>
                ))}
                {loading && <div className="loading-line"><span className="spinner" /> {analysis ? 'BriefReady is thinking…' : 'Analysing the client request…'}</div>}
                {analysis && <AnalysisWorkspace analysis={analysis} brief={brief} setBrief={setBrief} questions={questions} setQuestions={setQuestions} editingBrief={editingBrief} setEditingBrief={setEditingBrief} showBreakdown={showBreakdown} setShowBreakdown={setShowBreakdown} activeFinding={activeFinding} setActiveFinding={setActiveFinding} briefText={briefText} questionsText={questionsText} copyText={copyText} downloadBrief={downloadBrief} />}
              </div>
            )}
          </div>
        </section>

        <footer className="composer-area">
          {error && <div className={`notice ${error.startsWith('Copied') ? 'notice--success' : ''}`} role="status">{error}<button onClick={() => setError('')} aria-label="Dismiss notification"><X size={15} /></button></div>}
          {analysis && <div className="developer-box"><div className="developer-heading"><b>Developer input</b><span>Separate from client-confirmed requirements</span></div><div className="developer-row"><input value={suggestion} onChange={(event) => setSuggestion(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && addDeveloperSuggestion()} placeholder="Add a technical suggestion or proposed deliverable…" /><button onClick={addDeveloperSuggestion} disabled={!suggestion.trim() || loading}>Add suggestion</button></div>{developerSuggestions.length > 0 && <div className="suggestion-tags">{developerSuggestions.map((item, index) => <span key={index}>{item}</span>)}</div>}</div>}
          {!analysis ? (
            <div className="composer"><textarea value={requestText} onChange={(event) => setRequestText(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); submitRequest(); } }} placeholder="Paste your client's project request here…" rows={3} /><div className="composer-bottom"><small>Original wording is preserved for evidence checking · Shift + Enter for a new line</small><button onClick={submitRequest} disabled={loading || requestText.trim().length < 15}>{loading ? 'Analysing…' : 'Analyse request'} <ArrowUp size={16} /></button></div></div>
          ) : (
            <div className="composer composer--followup"><textarea value={followup} onChange={(event) => setFollowup(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); sendFollowup(); } }} placeholder="Ask BriefReady to explain a finding or refine the brief…" rows={2} /><div className="composer-bottom"><small>Ask a follow-up about this project</small><button onClick={sendFollowup} disabled={loading || !followup.trim()}><span>Send</span><ArrowUp size={16} /></button></div></div>
          )}
        </footer>
        </>
        )}
      </main>
    </div>
  );
}

function ClientWorkspace({ clientName, setClientName, clientPrompt, setClientPrompt, submitClientPrompt, submissionLoading, submissions, refreshSubmissions, refreshingSubmissions, refreshStatus, error, setError }) {
  const ownSubmissions = submissions
    .filter((item) => item.client_name === (clientName.trim() || 'Anonymous client'))
    .sort((left, right) => new Date(right.created_at) - new Date(left.created_at));
  return (
    <section className="client-workspace">
      <div className="client-workspace-inner">
        <div className="client-heading">
          <div><span className="eyebrow">CLIENT WORKSPACE</span><h1>Share your project idea</h1><p>Submit the brief as you see it. A developer can ask questions and add suggestions that remain visible here.</p></div>
          <div className="client-refresh-control">
            <button className="client-refresh" onClick={refreshSubmissions} type="button" disabled={refreshingSubmissions}>
              <RefreshCw size={14} className={refreshingSubmissions ? 'client-refresh-icon--spinning' : ''} />
              {refreshingSubmissions ? 'Refreshing…' : 'Refresh updates'}
            </button>
            <span className={`client-refresh-status ${refreshStatus === 'Refresh failed' ? 'client-refresh-status--error' : ''}`} role="status" aria-live="polite">{refreshStatus}</span>
          </div>
        </div>
        <div className="client-grid">
          <div className="client-composer-card">
            <label><span>Your name</span><input value={clientName} onChange={(event) => setClientName(event.target.value)} placeholder="Use the name from prior submissions" /></label>
            <label><span>Project idea or prompt</span><textarea value={clientPrompt} onChange={(event) => setClientPrompt(event.target.value)} placeholder="Describe what you want, who it is for, and what matters most…" rows={8} /></label>
            {error && <div className="client-notice" role="status">{error}<button onClick={() => setError('')} aria-label="Dismiss"><X size={14} /></button></div>}
            <button className="client-submit" onClick={submitClientPrompt} disabled={submissionLoading || clientPrompt.trim().length < 15}><ArrowUp size={17} />{submissionLoading ? 'Submitting…' : 'Submit to developer'}</button>
          </div>
          <aside className="client-updates">
            <div className="client-updates-heading"><b>Prompt history</b><span>{ownSubmissions.length}</span></div>
            {ownSubmissions.length === 0 ? <p className="client-empty">{clientName.trim() ? 'Your submitted prompts and developer feedback will appear here.' : 'Enter the same client name used for prior submissions to see their history and feedback.'}</p> : ownSubmissions.map((item) => (
              <article className="client-submission" key={item.id}>
                <div className="client-submission-top"><b>{item.status.replace('_', ' ')}</b><small>Submitted {new Date(item.created_at || item.updated_at).toLocaleDateString()}</small></div>
                <p className="client-prompt">{item.prompt}</p>
                {item.developer_notes?.length > 0 && <div className="client-feedback"><span>Developer suggestions</span>{item.developer_notes.map((note, index) => <p key={index}>{note}</p>)}</div>}
                {item.clarification_questions?.length > 0 && <div className="client-feedback client-feedback--questions"><span>Developer questions</span>{item.clarification_questions.map((question, index) => <p key={index}>{question}</p>)}</div>}
              </article>
            ))}
          </aside>
        </div>
      </div>
    </section>
  );
}

function HighlightedRequest({ text, requirements, activeFinding, setActiveFinding }) {
  const matches = useMemo(() => {
    const source = (text || '').toLocaleLowerCase();
    const found = [];
    (requirements || []).forEach((item) => {
      if (!item.evidence || item.status === 'missing') return;
      const needle = item.evidence.toLocaleLowerCase();
      let position = 0;
      while (position < source.length) {
        const start = source.indexOf(needle, position);
        if (start < 0) break;
        found.push({ start, end: start + item.evidence.length, item });
        position = start + Math.max(1, needle.length);
      }
    });
    return found.sort((a, b) => a.start - b.start || b.end - a.end);
  }, [text, requirements]);
  const chunks = [];
  let cursor = 0;
  matches.forEach((match, index) => {
    if (match.start < cursor) return;
    if (match.start > cursor) chunks.push(text.slice(cursor, match.start));
    chunks.push(<mark key={`${match.item.id}-${index}`} className={`evidence-mark evidence-mark--${match.item.status} ${activeFinding === match.item.id ? 'evidence-mark--active' : ''}`} onClick={() => setActiveFinding(match.item.id)}>{text.slice(match.start, match.end)}</mark>);
    cursor = match.end;
  });
  if (cursor < (text || '').length) chunks.push((text || '').slice(cursor));
  return <div className="original-request-text">{chunks}</div>;
}

function buildDeliverablesChecklist(analysis) {
  const relevantRequirements = (analysis.requirements || []).filter((item) => ['deliverable', 'feature'].includes(item.category));
  if (relevantRequirements.length === 0) {
    return [{ id: 'unresolved-deliverable-feature', text: 'To be confirmed', source_quote: 'To be confirmed', confirmed: false, checked: false }];
  }
  return relevantRequirements.map((item, index) => ({
    id: `analysis-${item.id || index}`,
    text: item.status === 'confirmed' ? item.label : 'To be confirmed',
    source_quote: item.evidence || 'To be confirmed',
    confirmed: item.status === 'confirmed',
    checked: false,
  }));
}

function AnalysisWorkspace({ analysis, brief, setBrief, questions, setQuestions, editingBrief, setEditingBrief, showBreakdown, setShowBreakdown, activeFinding, setActiveFinding, briefText, questionsText, copyText, downloadBrief }) {
  const requirements = analysis.requirements || [];
  const counts = requirements.reduce((acc, item) => ({ ...acc, [item.status]: (acc[item.status] || 0) + 1 }), {});
  const dimensions = analysis.clarity_dimensions || [];
  const active = requirements.find((item) => item.id === activeFinding);
  const updateList = (key, value) => setBrief((old) => ({ ...old, [key]: value.split('\n').filter((line) => line.trim()) }));
  const fields = [
    ['project_type', 'Project type'], ['objective', 'Objective'], ['content_responsibilities', 'Content & responsibilities'],
    ['deadline', 'Deadline'], ['budget', 'Budget'], ['acceptance_criteria', 'Definition of done'],
  ];
  const checklist = Array.isArray(brief?.deliverables_checklist) ? brief.deliverables_checklist : buildDeliverablesChecklist(analysis);
  const updateChecklist = (nextChecklist) => setBrief((old) => ({ ...(old || {}), deliverables_checklist: nextChecklist }));
  return (
    <section className="analysis-workspace" id="analysis-output">
      <div className="analysis-heading"><div><span className="eyebrow">ANALYSIS COMPLETE</span><h2>Here's what I found</h2><p>{analysis.summary}</p></div><div className="clarity-score"><strong>{analysis.clarity_score ?? 0}</strong><span>/ 100<br />Clarity</span></div></div>
      <div className="status-summary"><span className="summary-confirmed">● {counts.confirmed || 0} Confirmed</span><span className="summary-unclear">● {counts.unclear || 0} Unclear</span><span className="summary-missing">● {counts.missing || 0} Missing</span></div>
      <div className="analysis-grid">
        <section className="panel panel-original"><div className="panel-heading"><span>01</span><div><h3>Original request</h3><small>Select a highlight to inspect its finding</small></div></div><HighlightedRequest text={analysis.original_request || ''} requirements={requirements} activeFinding={activeFinding} setActiveFinding={setActiveFinding} /><div className="legend"><span><i className="legend-confirmed" />Confirmed</span><span><i className="legend-unclear" />Unclear</span><span><i className="legend-missing" />Missing (no quote)</span></div></section>
        <section className="panel panel-findings"><div className="panel-heading"><span>02</span><div><h3>Findings</h3><small>{requirements.length} extracted items</small></div></div><div className="finding-list">{requirements.map((item) => <button key={item.id} className={`finding-card finding-card--${item.status} ${activeFinding === item.id ? 'finding-card--active' : ''}`} onClick={() => setActiveFinding(activeFinding === item.id ? null : item.id)}><div className="finding-status">{item.status}</div>{item.evidence && <blockquote>“{item.evidence}”</blockquote>}<b>{item.label}</b><p>{item.reason}</p></button>)}</div>{active && <div className="finding-detail"><b>{active.label}</b><p>{active.interpretation}</p></div>}{analysis.vague_terms?.length > 0 && <div className="vague-terms"><b>Vague wording</b><p>{analysis.vague_terms.join(' · ')}</p></div>}</section>
        <section className="panel panel-brief"><div className="panel-heading"><span>03</span><div><h3>Project brief</h3><small>Editable working draft</small></div></div>{brief && <div className="brief-fields">{fields.map(([key, label]) => <label key={key}><span>{label}</span>{editingBrief ? <textarea rows={key === 'objective' || key === 'acceptance_criteria' ? 3 : 2} value={brief[key] || ''} onChange={(event) => setBrief((old) => ({ ...old, [key]: event.target.value }))} /> : <div className="brief-value">{brief[key] || 'To be confirmed'}</div>}</label>)}{['features', 'deliverables', 'constraints', 'open_decisions'].map((key) => <label key={key}><span>{key.replaceAll('_', ' ')}</span>{editingBrief ? <textarea rows={3} value={(brief[key] || []).join('\n')} onChange={(event) => updateList(key, event.target.value)} /> : <div className="brief-value">{(brief[key] || []).join(', ') || 'To be confirmed'}</div>}</label>)}</div>}
          <button className="link-button" onClick={() => setEditingBrief((value) => !value)}>{editingBrief ? '✓ Finish editing' : '✎ Edit brief'}</button>
          <div className="question-section"><div className="question-heading"><b>Clarification questions</b><span>{questions.length}</span></div>{questions.map((question, index) => <div className="question-row" key={index}><span>{index + 1}.</span><textarea rows={2} value={question} onChange={(event) => setQuestions((old) => old.map((item, i) => i === index ? event.target.value : item))} /><button title="Remove question" onClick={() => setQuestions((old) => old.filter((_, i) => i !== index))}>×</button></div>)}<button className="link-button" onClick={() => setQuestions((old) => [...old, ''])}>＋ Add question</button></div>
          <div className="brief-actions"><button className="button-primary" onClick={() => copyText(briefText())}>Copy brief</button><button className="button-secondary" onClick={() => copyText(questionsText())}>Copy questions</button><button className="button-secondary" onClick={downloadBrief}>Download</button></div>
        </section>
      </div>
      <section className="panel deliverables-checklist">
        <div className="checklist-heading">
          <div><h3>Deliverables checklist</h3><span>Confirmed items include their source quote. Unresolved items remain “To be confirmed”.</span></div>
          <button type="button" className="checklist-add" onClick={() => updateChecklist([...checklist, { id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, text: 'To be confirmed', source_quote: 'To be confirmed', confirmed: false, checked: false }])}><Plus size={15} /> Add item</button>
        </div>
        <div className="checklist-items">
          {checklist.map((item) => (
            <div className={`checklist-item ${item.checked ? 'checklist-item--checked' : ''}`} key={item.id}>
              <input type="checkbox" aria-label={`Complete ${item.text}`} checked={Boolean(item.checked)} disabled={!item.confirmed} onChange={(event) => updateChecklist(checklist.map((entry) => entry.id === item.id ? { ...entry, checked: event.target.checked } : entry))} />
              <div className="checklist-item-fields">
                <label><span>Deliverable or feature</span><input aria-label="Deliverable or feature" value={item.confirmed ? item.text : 'To be confirmed'} readOnly={!item.confirmed} onChange={(event) => updateChecklist(checklist.map((entry) => entry.id === item.id ? { ...entry, text: event.target.value } : entry))} /></label>
                <label><span>Source quote</span><input aria-label="Source quote" value={item.source_quote || 'To be confirmed'} onChange={(event) => updateChecklist(checklist.map((entry) => entry.id === item.id ? { ...entry, source_quote: event.target.value } : entry))} /></label>
              </div>
              <select aria-label="Deliverable status" value={item.confirmed ? 'confirmed' : 'unresolved'} onChange={(event) => updateChecklist(checklist.map((entry) => entry.id === item.id ? { ...entry, confirmed: event.target.value === 'confirmed', text: event.target.value === 'confirmed' ? (entry.text === 'To be confirmed' ? '' : entry.text) : 'To be confirmed', checked: event.target.value === 'confirmed' ? entry.checked : false } : entry))}>
                <option value="confirmed">Confirmed</option>
                <option value="unresolved">To be confirmed</option>
              </select>
              <button type="button" className="checklist-delete" title="Delete item" aria-label="Delete checklist item" onClick={() => updateChecklist(checklist.filter((entry) => entry.id !== item.id))}><X size={16} /></button>
            </div>
          ))}
        </div>
      </section>
      <button className="breakdown-toggle" onClick={() => setShowBreakdown((value) => !value)}>{showBreakdown ? 'Hide' : 'Show'} Project Clarity Score breakdown <span>{showBreakdown ? '−' : '+'}</span></button>
      {showBreakdown && <div className="dimension-list">{dimensions.map((dimension) => <div className="dimension-row" key={dimension.name}><div><b>{dimension.name}</b><strong>{dimension.score}/2</strong></div><p>{dimension.assessment}</p>{dimension.evidence && <small>Evidence: “{dimension.evidence}”</small>}</div>)}</div>}
    </section>
  );
}

export default App;

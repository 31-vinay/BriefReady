import { useEffect, useMemo, useRef, useState } from 'react';
import {
  PanelLeftClose,
  PanelRightOpen,
  Plus,
  Sparkles,
  LayoutList,
  Menu,
  ArrowUp,
  RefreshCw,
  X,
  CircleHelp,
  LogOut,
} from 'lucide-react';
import AuthPage from './components/AuthPage.jsx';
import WebsiteMockup from './components/WebsiteMockup';
import { clearAuthToken, getCurrentUser, getJson, patchJson, postJson, signOut } from './services/api.js';
import { estimateProjectCost, formatEstimateAmount } from './services/projectEstimate.js';
import './App.css';

const STORAGE_KEY = 'briefready-workspace-v2';
const HISTORY_KEY = 'briefready-history-v1';
const STARTER_REQUEST = 'We want a modern website with a booking feature. We need it ASAP. We will send the content later. The site should feel clean and professional with a gallery.';

function App() {
  const [requestText, setRequestText] = useState('');
  const [messages, setMessages] = useState([]);
  const [analysis, setAnalysis] = useState(null);
  const [brief, setBrief] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [developerSuggestions, setDeveloperSuggestions] = useState([]);
  const [mockupChanges, setMockupChanges] = useState([]);
  const [mockupGenerated, setMockupGenerated] = useState(false);
  const [suggestion, setSuggestion] = useState('');
  const [followup, setFollowup] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeFinding, setActiveFinding] = useState(null);
  const [editingBrief, setEditingBrief] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth > 760);
  const [history, setHistory] = useState([]);
  const [activeHistoryId, setActiveHistoryId] = useState(null);
  const [roleMode, setRoleMode] = useState('client');
  const [authUser, setAuthUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [clientPrompt, setClientPrompt] = useState('');
  const [creatingClientPrompt, setCreatingClientPrompt] = useState(true);
  const [submissions, setSubmissions] = useState([]);
  const [selectedClientSubmissionId, setSelectedClientSubmissionId] = useState(null);
  const [savingClientAnswers, setSavingClientAnswers] = useState(false);
  const [savingPrototypeFeedback, setSavingPrototypeFeedback] = useState(false);
  const clientViewTouched = useRef(false);
  const [selectedSubmissionId, setSelectedSubmissionId] = useState(null);
  const [submissionLoading, setSubmissionLoading] = useState(false);
  const [refreshingSubmissions, setRefreshingSubmissions] = useState(false);
  const [refreshStatus, setRefreshStatus] = useState('');
  const [hydratedUserId, setHydratedUserId] = useState(null);

  useEffect(() => {
    let active = true;
    getCurrentUser()
      .then((user) => {
        if (!active || !user) return;
        setAuthUser(user);
        setRoleMode(user.role);
      })
      .catch((authError) => {
        if (authError.status !== 401) setError(authError.message);
      })
      .finally(() => { if (active) setAuthReady(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const expireSession = (event) => {
      setAuthUser(null);
      setSubmissions([]);
      setError(event.detail || 'Your session expired. Please sign in again.');
    };
    window.addEventListener('briefready-auth-expired', expireSession);
    return () => window.removeEventListener('briefready-auth-expired', expireSession);
  }, []);

  useEffect(() => {
    if (!authUser) {
      setHydratedUserId(null);
      return;
    }

    const userStorageKey = `${STORAGE_KEY}:${authUser.id}`;
    const userHistoryKey = `${HISTORY_KEY}:${authUser.id}`;
    setRequestText('');
    setMessages([]);
    setAnalysis(null);
    setBrief(null);
    setQuestions([]);
    setDeveloperSuggestions([]);
    setMockupChanges([]);
    setMockupGenerated(false);
    setActiveHistoryId(null);
    setHistory([]);
    try {
      const saved = JSON.parse(localStorage.getItem(userStorageKey) || 'null');
      if (saved) {
        setRequestText(saved.requestText || '');
        setMessages(saved.messages || []);
        setAnalysis(saved.analysis || null);
        setBrief(saved.brief || saved.analysis?.brief || null);
        setQuestions(saved.questions || saved.analysis?.clarification_questions || []);
        setDeveloperSuggestions(saved.developerSuggestions || []);
        setMockupChanges(saved.mockupChanges || []);
        setMockupGenerated(Boolean(saved.mockupGenerated));
        setActiveHistoryId(saved.activeHistoryId || null);
      }
      const savedHistory = JSON.parse(localStorage.getItem(userHistoryKey) || '[]');
      if (Array.isArray(savedHistory)) setHistory(savedHistory);
    } catch {
      try { localStorage.removeItem(userStorageKey); } catch { /* Storage may be unavailable. */ }
    }
    setHydratedUserId(authUser.id);
  }, [authUser?.id]);

  useEffect(() => {
    if (!authUser || hydratedUserId !== authUser.id) return;
    try {
      localStorage.setItem(`${STORAGE_KEY}:${authUser.id}`, JSON.stringify({ requestText, messages, analysis, brief, questions, developerSuggestions, mockupChanges, mockupGenerated, activeHistoryId }));
    } catch { /* Storage may be unavailable or full; the current session still works. */ }
  }, [authUser?.id, hydratedUserId, requestText, messages, analysis, brief, questions, developerSuggestions, mockupChanges, mockupGenerated, activeHistoryId]);

  useEffect(() => {
    if (!authUser) return;
    let active = true;
    getJson('/api/submissions')
      .then((items) => {
        if (!active) return;
        setSubmissions(items);
        if (authUser.role === 'client' && !clientViewTouched.current) {
          setSelectedClientSubmissionId(items[0]?.id || null);
          setCreatingClientPrompt(items.length === 0);
        }
      })
      .catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [authUser?.id]);

  useEffect(() => {
    if (!selectedSubmissionId || roleMode !== 'developer') return;
    const timeout = window.setTimeout(() => {
      patchJson(`/api/submissions/${selectedSubmissionId}`, {
        brief,
        clarification_questions: questions,
        prototype: { changes: mockupChanges, generated: mockupGenerated },
      }).then((updated) => {
        setSubmissions((old) => old.map((item) => item.id === updated.id ? updated : item));
      }).catch(() => {});
    }, 700);
    return () => window.clearTimeout(timeout);
  }, [brief, questions, mockupChanges, mockupGenerated, selectedSubmissionId, roleMode]);

  useEffect(() => {
    if (!authUser || hydratedUserId !== authUser.id || (!analysis && messages.length === 0)) return;
    const id = activeHistoryId || `analysis-${Date.now()}`;
    if (!activeHistoryId) setActiveHistoryId(id);
    setHistory((old) => {
      const snapshot = { id, updatedAt: Date.now(), requestText, messages, analysis, brief, questions, developerSuggestions, mockupChanges, mockupGenerated };
      const next = [snapshot, ...old.filter((item) => item.id !== id)].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 25);
      try { localStorage.setItem(`${HISTORY_KEY}:${authUser.id}`, JSON.stringify(next)); } catch { /* Keep history for the current session. */ }
      return next;
    });
  }, [authUser?.id, hydratedUserId, requestText, messages, analysis, brief, questions, developerSuggestions, mockupChanges, mockupGenerated]);

  const title = useMemo(() => {
    const first = messages.find((item) => item.role === 'user');
    if (!first) return 'New analysis';
    return first.content.replace(/\s+/g, ' ').slice(0, 38) + (first.content.length > 38 ? '…' : '');
  }, [messages]);

  const handleAuthenticated = (user) => {
    setError('');
    setSubmissions([]);
    setSelectedSubmissionId(null);
    setSelectedClientSubmissionId(null);
    setSavingPrototypeFeedback(false);
    clientViewTouched.current = false;
    setCreatingClientPrompt(user.role === 'client');
    setRefreshStatus('');
    setRoleMode(user.role);
    setAuthUser(user);
  };

  const handleLogout = async () => {
    let logoutError = '';
    try {
      await signOut();
    } catch (err) {
      logoutError = err.message;
    } finally {
      setAuthUser(null);
      setSubmissions([]);
      setSelectedSubmissionId(null);
      setSelectedClientSubmissionId(null);
      setError(logoutError);
    }
  };

  const resetWorkspace = () => {
    setRequestText(''); setMessages([]); setAnalysis(null); setBrief(null); setQuestions([]);
    setDeveloperSuggestions([]); setSuggestion(''); setFollowup(''); setError('');
    setMockupChanges([]); setMockupGenerated(false);
    setActiveFinding(null); setEditingBrief(false); setActiveHistoryId(null);
    if (authUser) localStorage.removeItem(`${STORAGE_KEY}:${authUser.id}`);
  };

  const handleHome = async () => {
    if (roleMode === 'developer') {
      if (selectedSubmissionId) {
        try {
          const updated = await patchJson(`/api/submissions/${selectedSubmissionId}`, {
            brief,
            clarification_questions: questions,
          });
          setSubmissions((old) => old.map((item) => item.id === updated.id ? updated : item));
        } catch (err) {
          setError(err.message);
          return;
        }
      }
      resetWorkspace();
      setSelectedSubmissionId(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    document.querySelector('.client-workspace')?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openHistoryItem = (item) => {
    setRequestText(item.requestText || '');
    setMessages(item.messages || []);
    setAnalysis(item.analysis || null);
    setBrief(item.brief || item.analysis?.brief || null);
    setQuestions(item.questions || item.analysis?.clarification_questions || []);
    setDeveloperSuggestions(item.developerSuggestions || []);
    setMockupChanges(item.mockupChanges || []);
    setMockupGenerated(Boolean(item.mockupGenerated));
    setActiveHistoryId(item.id);
    setSuggestion(''); setFollowup(''); setError(''); setActiveFinding(null);
    setEditingBrief(false);
    if (window.innerWidth <= 760) setSidebarOpen(false);
  };

  const refreshSubmissions = async () => {
    if (refreshingSubmissions) return;
    setRefreshingSubmissions(true);
    setRefreshStatus('Refreshing updates…');
    try {
      const items = await getJson('/api/submissions');
      setSubmissions(items);
      if (roleMode === 'client' && !creatingClientPrompt
        && !items.some((item) => item.id === selectedClientSubmissionId)) {
        setSelectedClientSubmissionId(items[0]?.id || null);
        if (items.length === 0) setCreatingClientPrompt(true);
      }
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
      const created = await postJson('/api/submissions', { prompt });
      setSubmissions((old) => [created, ...old]);
      setClientPrompt('');
      setSelectedClientSubmissionId(created.id);
      clientViewTouched.current = true;
      setCreatingClientPrompt(false);
      setError('Your idea was submitted to the developer.');
      window.setTimeout(() => setError((old) => old === 'Your idea was submitted to the developer.' ? '' : old), 2600);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmissionLoading(false);
    }
  };

  const saveClientAnswers = async (submissionId, answers) => {
    if (savingClientAnswers) return;
    setSavingClientAnswers(true);
    setError('');
    try {
      const updated = await patchJson(`/api/submissions/${submissionId}/answers`, { answers });
      setSubmissions((old) => old.map((item) => item.id === updated.id ? updated : item));
      setError('Your answers were sent to the developer.');
      window.setTimeout(() => setError((old) => old === 'Your answers were sent to the developer.' ? '' : old), 3000);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingClientAnswers(false);
    }
  };

  const createProposedChange = async (submissionId, proposal) => {
    try {
      const updated = await postJson(`/api/submissions/${submissionId}/proposed-changes`, proposal);
      setSubmissions((old) => old.map((item) => item.id === updated.id ? updated : item));
      setError('Proposed change sent for developer review.');
    } catch (err) {
      setError(err.message);
    }
  };

  const reviewProposedChange = async (submissionId, changeId, decision, editedValue) => {
    try {
      const updated = await patchJson(`/api/submissions/${submissionId}/proposed-changes/${changeId}`, {
        decision,
        edited_value: editedValue,
      });
      setSubmissions((old) => old.map((item) => item.id === updated.id ? updated : item));
      if (updated.brief) setBrief(updated.brief);
      setError(decision === 'rejected' ? 'Proposal rejected.' : 'Proposal applied to the project brief.');
    } catch (err) {
      setError(err.message);
    }
  };

  const addSuggestionComment = async (submissionId, suggestionText, message, replyTo) => {
    try {
      const updated = await postJson(`/api/submissions/${submissionId}/suggestion-comments`, {
        suggestion: suggestionText,
        message,
        reply_to: replyTo || null,
      });
      setSubmissions((old) => old.map((item) => item.id === updated.id ? updated : item));
    } catch (err) {
      setError(err.message);
    }
  };

  const savePrototypeFeedback = async (submissionId, message) => {
    if (savingPrototypeFeedback) return;
    setSavingPrototypeFeedback(true);
    setError('');
    try {
      const updated = await postJson(`/api/submissions/${submissionId}/prototype-feedback`, { message });
      setSubmissions((old) => old.map((item) => item.id === updated.id ? updated : item));
      setError('Your prototype feedback was sent to the developer.');
      window.setTimeout(() => setError((old) => old === 'Your prototype feedback was sent to the developer.' ? '' : old), 3000);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingPrototypeFeedback(false);
    }
  };

  const updateClientTicketStatus = async (submissionId, status) => {
    try {
      const updated = await patchJson(`/api/submissions/${submissionId}/client-status`, { status });
      setSubmissions((old) => old.map((item) => item.id === updated.id ? updated : item));
      setError(status === 'approved' ? 'You approved this developer response.' : 'This ticket has been reopened.');
    } catch (err) {
      setError(err.message);
    }
  };

  const closeDeveloperTicket = async () => {
    if (!selectedSubmissionId) return;
    try {
      const updated = await patchJson(`/api/submissions/${selectedSubmissionId}`, { status: 'closed' });
      setSubmissions((old) => old.map((item) => item.id === updated.id ? updated : item));
      setError('Ticket closed.');
    } catch (err) {
      setError(err.message);
    }
  };

  const startNewClientPrompt = () => {
    clientViewTouched.current = true;
    setClientPrompt('');
    setSelectedClientSubmissionId(null);
    setCreatingClientPrompt(true);
    setError('');
    if (window.innerWidth <= 760) setSidebarOpen(false);
  };

  const selectClientSubmission = (item) => {
    clientViewTouched.current = true;
    setSelectedClientSubmissionId(item.id);
    setCreatingClientPrompt(false);
    setError('');
    if (window.innerWidth <= 760) setSidebarOpen(false);
  };

  const openSubmission = (item) => {
    setSelectedSubmissionId(item.id);
    setRequestText(item.prompt);
    setMessages(item.analysis ? [{ role: 'user', content: item.prompt }, { role: 'assistant', content: 'This client idea is ready for developer review.' }] : []);
    setAnalysis(item.analysis || null);
    setBrief(item.brief || item.analysis?.brief || null);
    setQuestions(item.clarification_questions?.length ? item.clarification_questions : item.analysis?.clarification_questions || []);
    setDeveloperSuggestions([]);
    setMockupChanges(item.prototype?.changes || []);
    setMockupGenerated(Boolean(item.prototype?.generated));
    setError('');
    setActiveFinding(null);
    setEditingBrief(false);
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
      if (authUser) {
        try { localStorage.setItem(`${HISTORY_KEY}:${authUser.id}`, JSON.stringify(next)); } catch { /* Keep history for the current session. */ }
      }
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
      setMockupChanges([]); setMockupGenerated(false);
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
    const estimate = analysis ? estimateProjectCost(analysis, brief) : null;
    const estimateText = estimate
      ? `\nIndicative build cost: ${formatEstimateAmount(estimate.low)} – ${formatEstimateAmount(estimate.high)}\n\nEstimated cost breakdown:\n${estimate.breakdown.map((item) => `- ${item.label}: ${formatEstimateAmount(item.low)} – ${formatEstimateAmount(item.high)}`).join('\n')}\n`
      : '';
    return `PROJECT BRIEF\n\nProject type: ${brief.project_type || 'To be confirmed'}\nObjective: ${brief.objective || 'To be confirmed'}${estimateText}\n\nDeliverables:\n${list(brief.deliverables)}\n\nFeatures:\n${list(brief.features)}\n\nContent & responsibilities: ${brief.content_responsibilities || 'To be confirmed'}\nDeadline: ${brief.deadline || 'To be confirmed'}\nBudget: ${brief.budget || 'To be confirmed'}\n\nConstraints:\n${list(brief.constraints)}\n\nAcceptance criteria: ${brief.acceptance_criteria || 'To be confirmed'}\n\nOpen decisions:\n${list(brief.open_decisions)}`;
  };
  const questionsText = questions.map((question, index) => `${index + 1}. ${question}`).join('\n');
  const downloadBrief = () => {
    const content = `${briefText()}\n\nCLARIFICATION QUESTIONS\n${questionsText}`;
    const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'BriefReady-project-brief.txt'; anchor.click();
    URL.revokeObjectURL(url);
  };

  if (!authReady || (authUser && hydratedUserId !== authUser.id)) {
    return <main className="auth-page"><p className="auth-loading">Checking your sign-in…</p></main>;
  }
  if (!authUser) {
    return <AuthPage onAuthenticated={handleAuthenticated} notice={error} clearNotice={() => setError('')} />;
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? '' : 'sidebar--closed'}`}>
        <button type="button" className="brand" onClick={handleHome} aria-label="Go to home">
          <img className="brand-icon" src="/briefready-mark.png" alt="" />
          {sidebarOpen && <div><strong>BriefReady</strong><small>PROJECT CLARITY AI</small></div>}
        </button>
        {roleMode === 'developer' && <button className="new-analysis" onClick={resetWorkspace} aria-label="Start a new analysis"><Plus size={17} />{sidebarOpen && 'New analysis'}</button>}
        {roleMode === 'client' && <button className="new-analysis" onClick={startNewClientPrompt} aria-label="Start a new prompt"><Plus size={17} />{sidebarOpen && 'New prompt'}</button>}
        {sidebarOpen && roleMode === 'client' && (
          <section className="inbox-section client-prompt-list">
            <div className="history-heading"><span>YOUR PROMPTS</span><b>{submissions.length}</b></div>
            <div className="inbox-list">
              {submissions.length === 0
                ? <p className="history-empty">Your submitted prompts will appear here.</p>
                : [...submissions]
                  .sort((left, right) => new Date(right.created_at) - new Date(left.created_at))
                  .map((item) => (
                    <button
                      key={item.id}
                      className={`inbox-item ${selectedClientSubmissionId === item.id ? 'inbox-item--active' : ''}`}
                      onClick={() => selectClientSubmission(item)}
                      aria-pressed={selectedClientSubmissionId === item.id && !creatingClientPrompt}
                    >
                      <span className="inbox-name">{item.status.replace('_', ' ')}</span>
                      <span className="inbox-prompt">{item.prompt}</span>
                      <small>{new Date(item.created_at || item.updated_at).toLocaleDateString()}</small>
                    </button>
                  ))}
            </div>
          </section>
        )}
        {sidebarOpen && roleMode === 'developer' && <div className="side-caption">WORKSPACE</div>}
        {roleMode === 'developer' && <button className="nav-item nav-item--active" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="AI analyst"><Sparkles size={16} />{sidebarOpen && 'AI analyst'}</button>}
        {roleMode === 'developer' && <button className="nav-item" onClick={() => document.getElementById('analysis-output')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} aria-label="Analysis and brief"><LayoutList size={16} />{sidebarOpen && 'Analysis & brief'}</button>}
        {sidebarOpen && roleMode === 'developer' && (
          <section className="inbox-section">
            <div className="history-heading"><span>CLIENT INBOX</span><button type="button" className="inbox-refresh-button" onClick={refreshSubmissions} disabled={refreshingSubmissions} aria-label="Refresh client inbox" title="Refresh client inbox"><RefreshCw size={12} className={refreshingSubmissions ? 'client-refresh-icon--spinning' : ''} /></button><b>{submissions.length}</b></div>
            <div className="inbox-list">
              {submissions.length === 0 ? <p className="history-empty">No client ideas received yet.</p> : submissions.map((item) => (
                <button key={item.id} className={`inbox-item ${selectedSubmissionId === item.id ? 'inbox-item--active' : ''}`} onClick={() => openSubmission(item)}>
                  <span className="inbox-name">{item.client_name}</span>
                  <span className="inbox-prompt">{item.prompt}</span>
                  <small className={item.status === 'reopened' ? 'inbox-item-status--reopened' : ''}>{item.status === 'reopened' ? 'Reopened by client · Needs attention' : item.status.replace('_', ' ')}</small>
                </button>
              ))}
            </div>
          </section>
        )}
        <div className="sidebar-bottom">
          <div className="workspace-user"><div className="user-avatar">{(authUser.name || authUser.email)[0].toUpperCase()}</div>{sidebarOpen && <div><b>{authUser.name || `${roleMode === 'developer' ? 'Developer' : 'Client'} workspace`}</b><small>{authUser.email}</small></div>}</div>
          <button className="nav-item" onClick={() => setSidebarOpen((value) => !value)} aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}>{sidebarOpen ? <PanelLeftClose size={16} /> : <PanelRightOpen size={16} />}{sidebarOpen && 'Collapse sidebar'}</button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-title"><button className="mobile-toggle" onClick={() => setSidebarOpen((value) => !value)} aria-label="Toggle sidebar" aria-expanded={sidebarOpen}><Menu size={18} /></button><span>Workspace</span><i>/</i><b>{roleMode === 'client' ? 'Client workspace' : title}</b></div>
          <div className="topbar-actions">
            <div className="topbar-status"><span className="status-dot" /> Gemini-powered analyst</div>
            <div className="authenticated-user"><span>{authUser.name || authUser.email}</span><button onClick={handleLogout}><LogOut size={15} />Sign out</button></div>
          </div>
        </header>

        {roleMode === 'client' ? (
          <ClientWorkspace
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
            creatingPrompt={creatingClientPrompt}
            selectedSubmission={submissions.find((item) => item.id === selectedClientSubmissionId) || null}
            saveClientAnswers={saveClientAnswers}
            savingClientAnswers={savingClientAnswers}
            savePrototypeFeedback={savePrototypeFeedback}
            savingPrototypeFeedback={savingPrototypeFeedback}
            updateTicketStatus={updateClientTicketStatus}
            addSuggestionComment={(suggestionText, message, replyTo) => addSuggestionComment(selectedClientSubmissionId, suggestionText, message, replyTo)}
          />
        ) : (
        <>
        <section className="conversation-scroll">
          <div className="conversation-inner">
            {submissions.find((item) => item.id === selectedSubmissionId) && (
              <div className="developer-ticket-actions">
                <div><b>Ticket status</b><span>{submissions.find((item) => item.id === selectedSubmissionId).status.replace('_', ' ')}</span></div>
                {submissions.find((item) => item.id === selectedSubmissionId).status === 'approved' && (
                  <TwoStepConfirmButton
                    key={selectedSubmissionId}
                    className="ticket-action-button"
                    initialLabel="Accept and close ticket"
                    firstQuestion="Accept this ticket and mark it closed?"
                    secondQuestion="Confirm closure. The client can reopen it later."
                    confirmLabel="Close ticket"
                    onConfirm={closeDeveloperTicket}
                  />
                )}
              </div>
            )}
            {submissions.find((item) => item.id === selectedSubmissionId)?.status === 'reopened' && (
              <div className="developer-reopen-notice" role="status">
                <RefreshCw size={17} />
                <div><b>Client reopened this ticket</b><span>Review the latest client updates and follow up.</span></div>
              </div>
            )}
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
                {analysis && <AnalysisWorkspace analysis={analysis} brief={brief} setBrief={setBrief} questions={questions} setQuestions={setQuestions} clientAnswers={submissions.find((item) => item.id === selectedSubmissionId)?.client_answers || []} proposedChanges={submissions.find((item) => item.id === selectedSubmissionId)?.proposed_changes || []} suggestionComments={submissions.find((item) => item.id === selectedSubmissionId)?.suggestion_comments || []} developerSuggestions={submissions.find((item) => item.id === selectedSubmissionId)?.developer_notes || developerSuggestions} createProposedChange={selectedSubmissionId ? (proposal) => createProposedChange(selectedSubmissionId, proposal) : null} reviewProposedChange={selectedSubmissionId ? (changeId, decision, editedValue) => reviewProposedChange(selectedSubmissionId, changeId, decision, editedValue) : null} addSuggestionComment={selectedSubmissionId ? (suggestionText, message, replyTo) => addSuggestionComment(selectedSubmissionId, suggestionText, message, replyTo) : null} prototypeFeedback={submissions.find((item) => item.id === selectedSubmissionId)?.prototype_feedback || []} editingBrief={editingBrief} setEditingBrief={setEditingBrief} activeFinding={activeFinding} setActiveFinding={setActiveFinding} briefText={briefText} questionsText={questionsText} copyText={copyText} downloadBrief={downloadBrief} mockupChanges={mockupChanges} setMockupChanges={setMockupChanges} mockupGenerated={mockupGenerated} setMockupGenerated={setMockupGenerated} />}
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

function ClientWorkspace({ clientPrompt, setClientPrompt, submitClientPrompt, submissionLoading, selectedSubmission, creatingPrompt, refreshSubmissions, refreshingSubmissions, refreshStatus, error, setError, saveClientAnswers, savingClientAnswers, savePrototypeFeedback, savingPrototypeFeedback, updateTicketStatus, addSuggestionComment }) {
  const questions = (selectedSubmission?.clarification_questions || []).filter((question) => typeof question === 'string' && question.trim());
  const [answers, setAnswers] = useState([]);
  const hasSavedAnswers = questions.length > 0 && questions.every((question) =>
    selectedSubmission?.client_answers?.some((answer) => answer.question === question && typeof answer.answer === 'string' && answer.answer.trim())
  );

  useEffect(() => {
    const savedAnswers = selectedSubmission?.client_answers || [];
    setAnswers(questions.map((question) =>
      savedAnswers.find((answer) => answer.question === question)?.answer || ''
    ));
  }, [selectedSubmission?.id, selectedSubmission?.clarification_questions, selectedSubmission?.client_answers]);

  const submitAnswers = (event) => {
    event.preventDefault();
    const responses = questions.map((question, index) => ({
      question,
      answer: (answers[index] || '').trim(),
    }));
    if (responses.some((response) => !response.answer)) {
      setError('Please answer every developer question before sending.');
      return;
    }
    saveClientAnswers(selectedSubmission.id, responses);
  };

  return (
    <section className="client-workspace">
      <div className="client-workspace-inner">
        <div className="client-heading">
          <div><span className="eyebrow">CLIENT WORKSPACE</span><h1>{creatingPrompt ? 'Share a new project idea' : 'Project request'}</h1><p>{creatingPrompt ? 'Describe your project for the developer. After submission, you can find it in Your prompts.' : 'Review your submitted prompt, estimated cost, and developer questions.'}</p></div>
          <div className="client-refresh-control">
            <button className="client-refresh" onClick={refreshSubmissions} type="button" disabled={refreshingSubmissions}>
              <RefreshCw size={14} className={refreshingSubmissions ? 'client-refresh-icon--spinning' : ''} />
              {refreshingSubmissions ? 'Refreshing…' : 'Refresh updates'}
            </button>
            <span className={`client-refresh-status ${refreshStatus === 'Refresh failed' ? 'client-refresh-status--error' : ''}`} role="status" aria-live="polite">{refreshStatus}</span>
          </div>
        </div>
        {error && <div className={`client-notice ${error.startsWith('Your idea was submitted') || error.startsWith('Your answers were sent') ? '' : 'client-notice--error'}`} role="status">{error}<button onClick={() => setError('')} aria-label="Dismiss"><X size={14} /></button></div>}
        {creatingPrompt ? (
          <div className="client-compose-layout">
            <div className="client-composer-card">
              <label><span>Project idea or prompt</span><textarea value={clientPrompt} onChange={(event) => setClientPrompt(event.target.value)} placeholder="Describe what you want, who it is for, and what matters most…" rows={8} /></label>
              <TwoStepConfirmButton
                className="client-submit"
                initialLabel={submissionLoading ? 'Submitting…' : 'Submit to developer'}
                firstQuestion="Send this project prompt to your developer?"
                secondQuestion="Confirm submission. This creates a new ticket."
                confirmLabel={submissionLoading ? 'Submitting…' : 'Confirm submission'}
                onConfirm={submitClientPrompt}
                disabled={submissionLoading || clientPrompt.trim().length < 15}
                icon={<ArrowUp size={17} />}
              />
            </div>
          </div>
        ) : selectedSubmission ? (
          <div className="client-detail-grid">
            <div className="client-project-main">
              <article className="client-request-card">
                <div className="client-submission-top">
                  <b>{selectedSubmission.status.replace('_', ' ')}</b>
                  <small>Submitted {new Date(selectedSubmission.created_at || selectedSubmission.updated_at).toLocaleDateString()}</small>
                </div>
                {selectedSubmission.analysis && (
                  <div className="client-ticket-actions">
                    {['approved', 'closed'].includes(selectedSubmission.status) ? (
                      <TwoStepConfirmButton
                        key={`${selectedSubmission.id}-reopen`}
                        className="ticket-action-button ticket-action-button--secondary"
                        initialLabel="Reopen ticket"
                        firstQuestion="Would you like to reopen this ticket?"
                        secondQuestion="Confirm reopening. The developer will see it as active again."
                        confirmLabel="Reopen ticket"
                        onConfirm={() => updateTicketStatus(selectedSubmission.id, 'reopened')}
                      />
                    ) : (
                      <TwoStepConfirmButton
                        key={`${selectedSubmission.id}-approve`}
                        className="ticket-action-button"
                        initialLabel="Approve answer"
                        firstQuestion="Are you satisfied with the developer response?"
                        secondQuestion="Confirm approval. The developer can then close the ticket."
                        confirmLabel="Approve answer"
                        onConfirm={() => updateTicketStatus(selectedSubmission.id, 'approved')}
                        disabled={selectedSubmission.status === 'approved'}
                      />
                    )}
                  </div>
                )}
                <h2>Your project prompt</h2>
                <p className="client-prompt">{selectedSubmission.prompt}</p>
                {selectedSubmission.developer_notes?.length > 0 && (
                  <div className="client-feedback">
                    <span>Developer suggestions</span>
                    {selectedSubmission.developer_notes.map((note, index) => (
                      <SuggestionThread
                        key={`${index}-${note}`}
                        suggestion={note}
                        comments={selectedSubmission.suggestion_comments || []}
                        onSubmit={(message, replyTo) => addSuggestionComment(note, message, replyTo)}
                      />
                    ))}
                  </div>
                )}
                {(selectedSubmission.proposed_changes || []).length > 0 && (
                  <section className="client-proposals">
                    <h3>Proposed brief updates</h3>
                    <p>These are suggestions based on your answers. They do not update your brief until reviewed by the developer.</p>
                    {selectedSubmission.proposed_changes.map((change) => (
                      <article key={change.id}>
                        <b>{change.field_label}: {change.source_status} → {change.proposed_status}</b>
                        <p>{change.original_value} → {change.status === 'accepted' || change.status === 'edited' ? change.applied_value : change.proposed_value}</p>
                        <p>Based on your answer to: {change.question}</p>
                        <small>Your answer: “{change.source_answer}”</small>
                        <span className={`proposal-status proposal-status--${change.status}`}>{change.status}</span>
                      </article>
                    ))}
                  </section>
                )}
              </article>
              {selectedSubmission.analysis
                ? <ProjectEstimate analysis={selectedSubmission.analysis} brief={selectedSubmission.brief || selectedSubmission.analysis.brief} />
                : <div className="client-estimate-pending"><b>Cost estimate</b><p>A cost estimate will appear here after a developer reviews your project scope.</p></div>}
            </div>
            <div className="client-project-updates">
              <section className="client-feedback client-feedback--questions">
                <span>Questions from your developer</span>
                {questions.length > 0 ? (
                  <form className="client-answers-form" onSubmit={submitAnswers}>
                    {questions.map((question, index) => (
                      <label key={`${index}-${question}`}>
                        <span>{index + 1}. {question}</span>
                        <textarea
                          rows={3}
                          value={answers[index] || ''}
                          onChange={(event) => setAnswers((old) => old.map((answer, answerIndex) => answerIndex === index ? event.target.value : answer))}
                          placeholder="Type your answer…"
                          maxLength={4000}
                          required
                        />
                      </label>
                    ))}
                    <button className="client-submit" type="submit" disabled={savingClientAnswers || answers.length !== questions.length || answers.some((answer) => !answer.trim())}>
                      {savingClientAnswers ? 'Sending answers…' : hasSavedAnswers ? 'Update answers' : 'Send answers to developer'}
                    </button>
                    {hasSavedAnswers && <small className="client-answer-saved">Your answers have been shared with the developer.</small>}
                  </form>
                ) : <p>{selectedSubmission.analysis ? 'No follow-up questions yet.' : 'Questions will appear here after your developer reviews this request.'}</p>}
              </section>
            </div>
            {selectedSubmission.analysis && selectedSubmission.prototype?.generated && (
              <div className="client-prototype-fullwidth">
                <WebsiteMockup
                  analysis={selectedSubmission.analysis}
                  changes={selectedSubmission.prototype.changes || []}
                  generated
                  audience="client"
                  feedback={selectedSubmission.prototype_feedback || []}
                  onFeedback={(message) => savePrototypeFeedback(selectedSubmission.id, message)}
                  savingFeedback={savingPrototypeFeedback}
                />
              </div>
            )}
          </div>
        ) : (
          <div className="client-empty-state">
            <p>No prompts yet. Start by sharing your project idea.</p>
          </div>
        )}
      </div>
    </section>
  );
}

function SuggestionThread({ suggestion, comments, onSubmit }) {
  const [message, setMessage] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const [sending, setSending] = useState(false);
  const thread = comments.filter((item) => item.suggestion === suggestion);
  const roots = thread.filter((item) => !item.parent_id);
  const send = async (event) => {
    event.preventDefault();
    const text = message.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await onSubmit(text, replyTo);
      setMessage('');
      setReplyTo(null);
    } finally {
      setSending(false);
    }
  };
  return (
    <article className="suggestion-thread">
      <p>{suggestion}</p>
      {roots.map((root) => (
        <div className="suggestion-comment" key={root.id}>
          <div className="suggestion-comment-entry">
            <b>{root.author}</b><small>{root.role}</small><p>{root.message}</p>
            <button type="button" onClick={() => setReplyTo(root.id)}>Reply</button>
          </div>
          {thread.filter((item) => item.parent_id === root.id).map((reply) => (
            <div className="suggestion-comment-entry suggestion-comment-entry--reply" key={reply.id}>
              <b>{reply.author}</b><small>{reply.role}</small><p>{reply.message}</p>
            </div>
          ))}
        </div>
      ))}
      <form className="suggestion-reply-form" onSubmit={send}>
        {replyTo && <small>Replying in this thread <button type="button" onClick={() => setReplyTo(null)}>Cancel</button></small>}
        <textarea value={message} onChange={(event) => setMessage(event.target.value)} maxLength={2000} rows={2} placeholder="Comment or reply…" aria-label={`Comment on ${suggestion}`} />
        <button type="submit" disabled={sending || !message.trim()}>{sending ? 'Sending…' : replyTo ? 'Send reply' : 'Add comment'}</button>
      </form>
    </article>
  );
}

function TwoStepConfirmButton({ className, initialLabel, firstQuestion, secondQuestion, confirmLabel, onConfirm, disabled = false, icon = null }) {
  const [step, setStep] = useState(0);
  const [processing, setProcessing] = useState(false);
  const advance = async () => {
    if (step < 2) {
      setStep((current) => current + 1);
      return;
    }
    setProcessing(true);
    try {
      await onConfirm();
    } finally {
      setProcessing(false);
      setStep(0);
    }
  };

  return (
    <div className="two-step-confirm">
      {step > 0 && <span role="status">{step === 1 ? firstQuestion : secondQuestion}</span>}
      <div className="two-step-confirm-controls">
        <button type="button" className={className} onClick={advance} disabled={disabled || processing}>
          {processing ? 'Saving…' : step === 0 ? <>{icon}{initialLabel}</> : step === 1 ? 'Continue' : confirmLabel}
        </button>
        {step > 0 && <button type="button" className="two-step-cancel" onClick={() => setStep(0)}>Cancel</button>}
      </div>
    </div>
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

function ProjectEstimate({ analysis, brief, compact = false }) {
  const estimate = estimateProjectCost(analysis, brief);
  return (
    <div className={`project-estimate ${compact ? 'project-estimate--compact' : ''}`}>
      <span>Estimated project cost</span>
      <strong>{formatEstimateAmount(estimate.low)} – {formatEstimateAmount(estimate.high)}</strong>
      <div className="project-estimate-breakdown" aria-label="Cost breakdown">
        {estimate.breakdown.map((item) => (
          <div key={item.label}>
            <span>{item.label}</span>
            <strong>{formatEstimateAmount(item.low)} – {formatEstimateAmount(item.high)}</strong>
          </div>
        ))}
      </div>
      <small>Indicative estimate only. Domain, hosting, paid services, and ongoing maintenance are separate. Final cost depends on the confirmed scope.</small>
    </div>
  );
}

function ProposedChangeEditor({ answer, brief, proposals, onCreate, onReview }) {
  const fieldOptions = [
    ['deadline', 'Deadline'],
    ['budget', 'Budget'],
    ['project_type', 'Project type'],
    ['objective', 'Objective'],
    ['deliverables', 'Deliverables'],
    ['features', 'Features'],
    ['content_responsibilities', 'Content & responsibilities'],
    ['constraints', 'Constraints'],
    ['acceptance_criteria', 'Acceptance criteria'],
    ['open_decisions', 'Open decisions'],
  ];
  const [field, setField] = useState('deadline');
  const [value, setValue] = useState(answer.answer);
  const [sourceStatus, setSourceStatus] = useState('unclear');
  const [proposedStatus, setProposedStatus] = useState('confirmed');
  const [saving, setSaving] = useState(false);
  const sourceValue = brief?.[field];
  const original = Array.isArray(sourceValue) ? sourceValue.join(', ') : sourceValue || 'To be confirmed';
  return (
    <div className="proposal-editor">
      <label>
        <span>Which brief field could this answer affect?</span>
        <select value={field} onChange={(event) => setField(event.target.value)}>
          {fieldOptions.map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select>
      </label>
      <p className="proposal-preview"><b>{fieldOptions.find(([key]) => key === field)?.[1]}:</b> {original} → {value || 'Enter a proposed value'}</p>
      <div className="proposal-status-fields">
        <label><span>Current clarity</span><select value={sourceStatus} onChange={(event) => setSourceStatus(event.target.value)}><option value="missing">Missing</option><option value="unclear">Unclear</option><option value="confirmed">Confirmed</option></select></label>
        <label><span>After review</span><select value={proposedStatus} onChange={(event) => setProposedStatus(event.target.value)}><option value="unclear">Unclear</option><option value="confirmed">Confirmed</option></select></label>
      </div>
      <label>
        <span>Proposed value (review before applying)</span>
        <textarea rows={2} value={value} onChange={(event) => setValue(event.target.value)} maxLength={4000} />
      </label>
      <button
        type="button"
        disabled={saving || !value.trim()}
        onClick={async () => {
          setSaving(true);
          try {
            await onCreate({
              question: answer.question,
              field,
              proposed_value: value.trim(),
              source_status: sourceStatus,
              proposed_status: proposedStatus,
            });
          } finally {
            setSaving(false);
          }
        }}
      >
        {saving ? 'Saving proposal…' : 'Send for developer review'}
      </button>
      {proposals.map((proposal) => (
        <ProposalReview key={proposal.id} proposal={proposal} onReview={onReview} />
      ))}
    </div>
  );
}

function ProposalReview({ proposal, onReview }) {
  const [saving, setSaving] = useState(false);
  const [editValue, setEditValue] = useState(proposal.proposed_value);
  const review = async (decision, editedValue) => {
    setSaving(true);
    try {
      await onReview(proposal.id, decision, editedValue);
    } finally {
      setSaving(false);
    }
  };
  return (
    <article className="proposal-review">
      <b>{proposal.field_label}: {proposal.source_status} → {proposal.proposed_status}</b>
      <span>{proposal.original_value} → {proposal.proposed_value}</span>
      <small>Based on your answer: “{proposal.source_answer}”</small>
      <span className={`proposal-status proposal-status--${proposal.status}`}>{proposal.status}</span>
      {proposal.status === 'pending' && (
        <div className="proposal-review-controls">
          <label><span>Edit the value before applying</span><textarea rows={2} value={editValue} onChange={(event) => setEditValue(event.target.value)} maxLength={4000} /></label>
          <button type="button" disabled={saving} onClick={() => review('accepted')}>Accept</button>
          <button type="button" disabled={saving || !editValue.trim()} onClick={() => review('edited', editValue.trim())}>Edit & apply</button>
          <button type="button" disabled={saving} onClick={() => review('rejected')}>Reject</button>
        </div>
      )}
      {proposal.status === 'edited' && <small>Applied value: {proposal.applied_value}</small>}
    </article>
  );
}

function AnalysisWorkspace({ analysis, brief, setBrief, questions, setQuestions, clientAnswers, proposedChanges, suggestionComments, developerSuggestions, createProposedChange, reviewProposedChange, addSuggestionComment, prototypeFeedback, editingBrief, setEditingBrief, activeFinding, setActiveFinding, briefText, questionsText, copyText, downloadBrief, mockupChanges, setMockupChanges, mockupGenerated, setMockupGenerated }) {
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
        <div className="analysis-left-stack">
          <section className="panel panel-original"><div className="panel-heading"><span>01</span><div><h3>Original request</h3><small>Select a highlight to inspect its finding</small></div></div><HighlightedRequest text={analysis.original_request || ''} requirements={requirements} activeFinding={activeFinding} setActiveFinding={setActiveFinding} /><div className="legend"><span><i className="legend-confirmed" />Confirmed</span><span><i className="legend-unclear" />Unclear</span><span><i className="legend-missing" />Missing (no quote)</span></div></section>
          <section className="panel panel-findings"><div className="panel-heading"><span>02</span><div><h3>Findings</h3><small>{requirements.length} extracted items</small></div></div><div className="finding-list">{requirements.map((item) => <button key={item.id} className={`finding-card finding-card--${item.status} ${activeFinding === item.id ? 'finding-card--active' : ''}`} onClick={() => setActiveFinding(activeFinding === item.id ? null : item.id)}><div className="finding-status">{item.status}</div>{item.evidence && <blockquote>“{item.evidence}”</blockquote>}<b>{item.label}</b><p>{item.reason}</p></button>)}</div>{active && <div className="finding-detail"><b>{active.label}</b><p>{active.interpretation}</p></div>}{analysis.vague_terms?.length > 0 && <div className="vague-terms"><b>Vague wording</b><p>{analysis.vague_terms.join(' · ')}</p></div>}</section>
        </div>
        <section className="panel panel-brief">
          <div className="panel-heading"><span>03</span><div><h3>Project brief</h3><small>Editable working draft</small></div></div>
          <ProjectEstimate analysis={analysis} brief={brief} compact />
          {brief && (
            <div className="brief-fields">
              {fields.map(([key, label]) => (
                <label key={key}>
                  <span>{label}</span>
                  {editingBrief
                    ? <textarea rows={key === 'objective' || key === 'acceptance_criteria' ? 3 : 2} value={brief[key] || ''} onChange={(event) => setBrief((old) => ({ ...old, [key]: event.target.value }))} />
                    : <div className="brief-value">{brief[key] || 'To be confirmed'}</div>}
                </label>
              ))}
              {['features', 'deliverables', 'constraints', 'open_decisions'].map((key) => (
                <label key={key}>
                  <span>{key.replaceAll('_', ' ')}</span>
                  {editingBrief
                    ? <textarea rows={3} value={(brief[key] || []).join('\n')} onChange={(event) => updateList(key, event.target.value)} />
                    : <div className="brief-value">{(brief[key] || []).join(', ') || 'To be confirmed'}</div>}
                </label>
              ))}
            </div>
          )}
          <button className="link-button" onClick={() => setEditingBrief((value) => !value)}>{editingBrief ? '✓ Finish editing' : '✎ Edit brief'}</button>
          <div className="question-section"><div className="question-heading"><b>Clarification questions</b><span>{questions.length}</span></div>{questions.map((question, index) => <div className="question-row" key={index}><span>{index + 1}.</span><textarea rows={2} value={question} onChange={(event) => setQuestions((old) => old.map((item, i) => i === index ? event.target.value : item))} /><button title="Remove question" onClick={() => setQuestions((old) => old.filter((_, i) => i !== index))}>×</button></div>)}<button className="link-button" onClick={() => setQuestions((old) => [...old, ''])}>＋ Add question</button></div>
          {clientAnswers.length > 0 && (
            <section className="client-answers-box">
              <h4>Client answers</h4>
              {clientAnswers.map((item, index) => (
                <div className="client-answer-item" key={`${index}-${item.question}`}>
                  <b>{item.question}</b>
                  <p>{item.answer}</p>
                  {createProposedChange && (
                    <ProposedChangeEditor
                      answer={item}
                      brief={brief}
                      proposals={proposedChanges.filter((change) => change.question === item.question)}
                      onCreate={createProposedChange}
                      onReview={reviewProposedChange}
                    />
                  )}
                </div>
              ))}
            </section>
          )}
          {developerSuggestions.length > 0 && addSuggestionComment && (
            <section className="suggestion-threads">
              <h4>Suggestion discussions</h4>
              {developerSuggestions.map((item) => (
                <SuggestionThread
                  key={item}
                  suggestion={item}
                  comments={suggestionComments}
                  onSubmit={(message, replyTo) => addSuggestionComment(item, message, replyTo)}
                />
              ))}
            </section>
          )}
          <div className="brief-actions"><button className="button-primary" onClick={() => copyText(briefText())}>Copy brief</button><button className="button-secondary" onClick={() => copyText(questionsText())}>Copy questions</button><button className="button-secondary" onClick={downloadBrief}>Download</button></div>
        </section>
        <div className="dimension-list">{dimensions.map((dimension) => <div className="dimension-row" key={dimension.name}><div><b>{dimension.name}</b><strong>{dimension.score}/2</strong></div><p>{dimension.assessment}</p>{dimension.evidence && <small>Evidence: “{dimension.evidence}”</small>}</div>)}</div>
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
      <WebsiteMockup analysis={analysis} changes={mockupChanges} onChangesChange={setMockupChanges} generated={mockupGenerated} onGeneratedChange={setMockupGenerated} feedback={prototypeFeedback} />
    </section>
  );
}

export default App;

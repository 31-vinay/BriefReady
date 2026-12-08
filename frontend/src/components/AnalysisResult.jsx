import { useMemo, useState } from 'react';
import { CheckCircle2, CircleHelp, CircleX, Copy, FileText, MessageCircleQuestion, Pencil, Download, ChevronDown, ChevronUp, Target } from 'lucide-react';

const STATUS = {
  confirmed: { label: 'Confirmed', icon: CheckCircle2, className: 'confirmed' },
  unclear: { label: 'Unclear', icon: CircleHelp, className: 'unclear' },
  missing: { label: 'Missing', icon: CircleX, className: 'missing' },
};

function HighlightedRequest({ text, requirements, activeId, onSelect }) {
  const matches = useMemo(() => {
    const found = [];
    requirements.forEach((item) => {
      if (!item.evidence || item.status === 'missing') return;
      const source = text.toLowerCase();
      const needle = item.evidence.toLowerCase();
      let from = 0;
      while (from < source.length) {
        const index = source.indexOf(needle, from);
        if (index === -1) break;
        found.push({ start: index, end: index + item.evidence.length, item });
        from = index + item.evidence.length;
      }
    });
    return found.sort((a, b) => a.start - b.start || b.end - a.end);
  }, [text, requirements]);

  const parts = [];
  let cursor = 0;
  matches.forEach((match, index) => {
    if (match.start < cursor) return;
    if (match.start > cursor) parts.push(text.slice(cursor, match.start));
    parts.push(
      <mark key={`${match.item.id}-${index}`} className={`evidence-mark ${match.item.status} ${activeId === match.item.id ? 'selected' : ''}`} onClick={() => onSelect(match.item.id)} title={`View finding: ${match.item.label}`}>
        {text.slice(match.start, match.end)}
      </mark>
    );
    cursor = match.end;
  });
  if (cursor < text.length) parts.push(text.slice(cursor));
  return <div className="original-text">{parts}</div>;
}

function FindingCard({ item, active, onClick }) {
  const meta = STATUS[item.status] || STATUS.unclear;
  const Icon = meta.icon;
  return (
    <button className={`finding-card ${meta.className} ${active ? 'active' : ''}`} onClick={onClick}>
      <div className="finding-heading"><span><Icon size={15} /> {meta.label}</span><small>{item.category.replaceAll('_', ' ')}</small></div>
      {item.evidence && <div className="finding-quote">“{item.evidence}”</div>}
      <div className="finding-label">{item.label}</div>
      <p>{item.reason}</p>
    </button>
  );
}

export default function AnalysisResult({ analysis, onUpdateBrief }) {
  const [activeId, setActiveId] = useState(null);
  const [showDetails, setShowDetails] = useState(false);
  const [brief, setBrief] = useState(analysis.brief);
  const [questions, setQuestions] = useState(analysis.clarification_questions || []);
  const [editing, setEditing] = useState(false);
  const activeItem = analysis.requirements.find((item) => item.id === activeId);

  const copy = async (value) => {
    await navigator.clipboard.writeText(value);
  };
  const briefText = `PROJECT BRIEF\n\nProject type: ${brief.project_type}\nObjective: ${brief.objective}\n\nDeliverables:\n${brief.deliverables.map(x => `• ${x}`).join('\n')}\n\nFeatures:\n${brief.features.map(x => `• ${x}`).join('\n')}\n\nContent & responsibilities: ${brief.content_responsibilities}\nDeadline: ${brief.deadline}\nBudget: ${brief.budget}\nConstraints: ${brief.constraints.join(', ')}\nAcceptance criteria: ${brief.acceptance_criteria}\nOpen decisions: ${brief.open_decisions.join('; ')}`;
  const questionsText = questions.map((q, i) => `${i + 1}. ${q}`).join('\n');

  const updateField = (key, value) => {
    const next = { ...brief, [key]: value };
    setBrief(next);
    onUpdateBrief?.(next);
  };

  const fields = [
    ['project_type', 'Project type'], ['objective', 'Objective'],
    ['content_responsibilities', 'Content & responsibilities'], ['deadline', 'Deadline'],
    ['budget', 'Budget'], ['acceptance_criteria', 'Definition of done'],
  ];

  return (
    <section className="analysis-wrap">
      <div className="analysis-topline"><div><span className="eyebrow">ANALYSIS COMPLETE</span><h3>Here's what I found</h3><p>{analysis.summary}</p></div><div className="score-chip"><Target size={17}/><strong>{analysis.clarity_score}%</strong><span>clarity</span></div></div>
      <div className="analysis-grid">
        <section className="result-panel original-panel">
          <div className="panel-title"><span>01</span><div><h4>Original request</h4><small>Click a highlight to inspect its finding</small></div></div>
          <HighlightedRequest text={analysis.original_request} requirements={analysis.requirements} activeId={activeId} onSelect={setActiveId}/>
          <div className="legend"><span><i className="legend-dot confirmed"/> Confirmed</span><span><i className="legend-dot unclear"/> Unclear</span><span><i className="legend-dot missing"/> Missing: no quote</span></div>
        </section>
        <section className="result-panel findings-panel">
          <div className="panel-title"><span>02</span><div><h4>Findings</h4><small>{analysis.requirements.length} extracted items</small></div></div>
          <div className="findings-list">
            {analysis.requirements.map(item => <FindingCard key={item.id} item={item} active={activeId === item.id} onClick={() => setActiveId(activeId === item.id ? null : item.id)}/>)}
          </div>
          {activeItem && <div className="selected-explanation"><strong>{activeItem.label}</strong><p>{activeItem.interpretation}</p></div>}
          <button className="text-button" onClick={() => setShowDetails(!showDetails)}>{showDetails ? 'Hide' : 'Show'} clarity breakdown {showDetails ? <ChevronUp size={15}/> : <ChevronDown size={15}/>}</button>
          {showDetails && <div className="clarity-list">{analysis.clarity_dimensions.map(d => <div key={d.name}><div><b>{d.name}</b><span>{d.score}/2</span></div><p>{d.assessment}</p></div>)}</div>}
        </section>
        <section className="result-panel brief-panel">
          <div className="panel-title"><span>03</span><div><h4>Project brief</h4><small>Editable draft</small></div></div>
          <div className="brief-fields">
            {fields.map(([key, label]) => <label key={key}><span>{label}</span>{editing ? <textarea rows={key === 'objective' || key === 'acceptance_criteria' ? 3 : 2} value={brief[key] || ''} onChange={e => updateField(key, e.target.value)}/> : <div className="brief-value">{brief[key] || 'To be confirmed'}</div>}</label>)}
            <label><span>Features</span>{editing ? <textarea rows={3} value={brief.features.join('\n')} onChange={e => updateField('features', e.target.value.split('\n'))}/> : <div className="brief-value">{brief.features.join(', ') || 'To be confirmed'}</div>}</label>
            <label><span>Deliverables</span>{editing ? <textarea rows={3} value={brief.deliverables.join('\n')} onChange={e => updateField('deliverables', e.target.value.split('\n'))}/> : <div className="brief-value">{brief.deliverables.join(', ') || 'To be confirmed'}</div>}</label>
            <label><span>Open decisions</span>{editing ? <textarea rows={3} value={brief.open_decisions.join('\n')} onChange={e => updateField('open_decisions', e.target.value.split('\n'))}/> : <div className="brief-value unresolved">{brief.open_decisions.join('; ') || 'None identified'}</div>}</label>
          </div>
          <button className="text-button edit-button" onClick={() => setEditing(!editing)}><Pencil size={14}/>{editing ? 'Finish editing' : 'Edit brief'}</button>
          <div className="question-editor"><div className="question-title"><MessageCircleQuestion size={16}/><b>Clarification questions</b></div>{questions.map((q, i) => <textarea key={i} rows={2} value={q} onChange={e => setQuestions(old => old.map((v, j) => j === i ? e.target.value : v))}/>)}<button className="text-button" onClick={() => setQuestions(old => [...old, ''])}>+ Add question</button></div>
          <div className="brief-actions"><button className="primary-action" onClick={() => copy(briefText)}><Copy size={15}/> Copy brief</button><button className="secondary-action" onClick={() => copy(questionsText)}><Copy size={15}/> Copy questions</button><button className="secondary-action" onClick={() => { const blob = new Blob([briefText + '\n\nCLARIFICATION QUESTIONS\n' + questionsText], {type:'text/plain'}); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'BriefReady-project-brief.txt'; a.click(); URL.revokeObjectURL(url); }}><Download size={15}/> Download</button></div>
        </section>
      </div>
    </section>
  );
}

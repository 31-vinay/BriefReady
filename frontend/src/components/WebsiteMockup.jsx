import { useState } from 'react';
import { Monitor, Smartphone, Printer, RefreshCw, Plus, X, Eye, Wrench, ChevronLeft, ChevronRight, Send } from 'lucide-react';
import './WebsiteMockup.css';

const PAGE_WORDS = /\b(homepage|home page|landing page|about page|contact page|\w+ page)\b/i;

function MockupRequirement({ item }) {
  const confirmed = item.status === 'confirmed';
  const label = confirmed ? item.label : 'To be confirmed';
  const detail = confirmed
    ? 'Visual treatment and content layout are not specified.'
    : item.status === 'unclear'
      ? `Mentioned, but not specific enough: ${item.label}`
      : `No ${item.category.replaceAll('_', ' ')} was specified.`;

  return (
    <article className={`mockup-block ${confirmed ? 'mockup-block--confirmed' : 'mockup-block--unresolved'}`}>
      <div className="mockup-block-heading">
        <div><span className="mockup-block-kicker">{confirmed ? 'Requested section' : 'Unresolved'}</span><h5>{label}</h5></div>
        <span className={`mockup-status mockup-status--${item.status}`}>{confirmed ? 'Confirmed' : item.status}</span>
      </div>
      <div className="mockup-block-body">
        <span className="mockup-placeholder-line mockup-placeholder-line--wide" />
        <span className="mockup-placeholder-line" />
        <p>{detail}</p>
        {confirmed && <FeatureInteraction label={item.label} />}
      </div>
      {confirmed && item.evidence && <blockquote className="mockup-evidence">“{item.evidence}”</blockquote>}
    </article>
  );
}

function FeatureInteraction({ label, proposal = false }) {
  const [active, setActive] = useState(false);
  const [demoComplete, setDemoComplete] = useState(false);
  const [galleryIndex, setGalleryIndex] = useState(1);
  const normalized = label.toLowerCase();
  const isGallery = /gallery|photos?|images?/.test(normalized);
  const isBooking = /booking|appointment|reservation|schedule/.test(normalized);
  const prefix = proposal ? 'Proposal demo' : 'Interactive demo';

  if (isGallery) {
    return (
      <div className="mockup-feature-demo">
        <div className="mockup-demo-gallery">
          <button type="button" onClick={() => setGalleryIndex((index) => index === 1 ? 3 : index - 1)} aria-label="Previous gallery placeholder"><ChevronLeft size={15} /></button>
          <span>Image placeholder {galleryIndex}<small>Gallery size and images · To be confirmed</small></span>
          <button type="button" onClick={() => setGalleryIndex((index) => index === 3 ? 1 : index + 1)} aria-label="Next gallery placeholder"><ChevronRight size={15} /></button>
        </div>
        <small>{prefix} · Placeholder only</small>
      </div>
    );
  }

  if (isBooking) {
    return (
      <div className="mockup-feature-demo">
        <button type="button" className="mockup-demo-action" onClick={() => { setActive((value) => !value); setDemoComplete(false); }}>{active ? 'Close booking demo' : 'Try booking demo'}</button>
        {active && <div className="mockup-booking-demo"><b>Booking flow · To be confirmed</b><span>Availability, required details, and booking rules have not been specified.</span>{demoComplete ? <strong className="mockup-demo-complete">Demo only. No booking was sent or saved.</strong> : <button type="button" onClick={() => setDemoComplete(true)}>Simulate complete</button>}</div>}
      </div>
    );
  }

  return (
    <div className="mockup-feature-demo">
      <button type="button" className="mockup-demo-action" onClick={() => setActive((value) => !value)}>{active ? 'Close demo' : 'Explore interaction'}</button>
      {active && <p className="mockup-generic-demo">Interaction details for “{label}” · To be confirmed.</p>}
      <small>{prefix} · No real data is submitted</small>
    </div>
  );
}

export default function WebsiteMockup({ analysis, changes = [], onChangesChange, generated, onGeneratedChange, audience = 'developer', feedback = [], onFeedback, savingFeedback = false }) {
  const [changeRequest, setChangeRequest] = useState('');
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [viewport, setViewport] = useState('desktop');
  const [previewAudience, setPreviewAudience] = useState('developer');
  const [activePage, setActivePage] = useState('');
  const requirements = (analysis.requirements || []).filter((item) => ['feature', 'deliverable'].includes(item.category));
  const pages = requirements.filter((item) => PAGE_WORDS.test(item.label));
  const sections = requirements.filter((item) => !PAGE_WORDS.test(item.label));
  const confirmedSections = sections.filter((item) => item.status === 'confirmed');
  const unresolvedSections = sections.filter((item) => item.status !== 'confirmed');
  const confirmedPages = pages.filter((item) => item.status === 'confirmed');
  const unresolvedPages = pages.filter((item) => item.status !== 'confirmed');
  const clientView = audience === 'client' || previewAudience === 'client';
  const selectedPage = confirmedPages.find((page) => page.label === activePage) || confirmedPages[0];

  const addChange = (event) => {
    event.preventDefault();
    const text = changeRequest.trim();
    if (!text) return;
    onChangesChange([...changes, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, text }]);
    setChangeRequest('');
    onGeneratedChange(false);
  };

  const removeChange = (id) => {
    onChangesChange(changes.filter((change) => change.id !== id));
    onGeneratedChange(false);
  };

  const submitFeedback = async (event) => {
    event.preventDefault();
    const message = feedbackMessage.trim();
    if (!message || !onFeedback) return;
    await onFeedback(message);
    setFeedbackMessage('');
  };

  return (
    <section className="panel website-mockup" aria-labelledby="website-mockup-title">
      <div className="mockup-panel-heading">
        <div className="panel-heading"><span>04</span><div><h3 id="website-mockup-title">Visual website mockup</h3><small>Requirement-grounded wireframe</small></div></div>
        <span className="mockup-draft-label">Illustrative draft · Not an agreed design</span>
      </div>
      <p className="mockup-intro">Only extracted pages and sections appear as requested. Unresolved layout and content stay marked for confirmation.</p>

      {audience === 'developer' && <div className="mockup-audience-switch" role="group" aria-label="Prototype audience">
        <button type="button" className={!clientView ? 'is-active' : ''} onClick={() => setPreviewAudience('developer')}><Wrench size={14} />Developer</button>
        <button type="button" className={clientView ? 'is-active' : ''} onClick={() => setPreviewAudience('client')}><Eye size={14} />Client preview</button>
      </div>}

      {audience === 'developer' && !clientView && <form className="mockup-change-form" onSubmit={addChange}>
        <label htmlFor="mockup-change">Request a mockup change</label>
        <div><input id="mockup-change" value={changeRequest} onChange={(event) => setChangeRequest(event.target.value)} placeholder="For example: add a gallery section" maxLength={180} /><button type="submit" disabled={!changeRequest.trim()}><Plus size={15} />Add proposal</button></div>
        {changes.length > 0 && <ul className="mockup-change-list">{changes.map((change) => <li key={change.id}><span><b>Developer proposal</b>{change.text}</span><button type="button" onClick={() => removeChange(change.id)} aria-label={`Remove proposal: ${change.text}`} title="Remove proposal"><X size={15} /></button></li>)}</ul>}
      </form>}

      <div className="mockup-toolbar">
        <span>{clientView ? 'Client preview · Demo interactions are simulated' : generated ? 'Preview generated from the current requirements' : 'Generate a preview to review the requested structure'}</span>
        <div className="mockup-toolbar-actions">
          {generated && <div className="mockup-viewport-switch" aria-label="Preview size">
            <button type="button" className={viewport === 'desktop' ? 'is-active' : ''} onClick={() => setViewport('desktop')} aria-label="Desktop preview" title="Desktop preview"><Monitor size={15} /></button>
            <button type="button" className={viewport === 'mobile' ? 'is-active' : ''} onClick={() => setViewport('mobile')} aria-label="Mobile preview" title="Mobile preview"><Smartphone size={15} /></button>
          </div>}
          {generated && <button className="mockup-print-button" type="button" onClick={() => window.print()}><Printer size={15} />Print / Save PDF</button>}
          {audience === 'developer' && !clientView && <button className="mockup-generate-button" type="button" onClick={() => onGeneratedChange(true)}><RefreshCw size={15} />{generated ? 'Regenerate preview' : 'Generate preview'}</button>}
        </div>
      </div>

      {generated ? <div className={`mockup-preview mockup-preview--${viewport}`}>
        <div className="mockup-browser-bar"><span /><span /><span /><b>Illustrative website wireframe</b></div>
        <div className="mockup-site-header">
          <strong>Project name <small>To be confirmed</small></strong>
          <nav aria-label="Requested pages">{confirmedPages.length ? confirmedPages.map((page) => <button type="button" key={page.id} className={page.label === selectedPage?.label ? 'is-active' : ''} onClick={() => setActivePage(page.label)}>{page.label}</button>) : <span className="mockup-nav-placeholder">Navigation · To be confirmed</span>}</nav>
        </div>
        <div className="mockup-canvas">
          <div className="mockup-page-heading">
            <span className="mockup-page-eyebrow">PAGE STRUCTURE</span>
            <h4>{selectedPage?.label || 'To be confirmed'}</h4>
            <p>{selectedPage ? 'This page name was found in the request. Page content and layout remain open.' : 'No page names were confirmed in the request.'}</p>
          </div>
          {unresolvedPages.map((item) => <MockupRequirement key={item.id} item={item} />)}
          {confirmedSections.length > 0 && <div className="mockup-section-label"><span>Requested sections</span><small>Page placement and order to be confirmed</small></div>}
          {confirmedSections.map((item) => <MockupRequirement key={item.id} item={item} />)}
          {unresolvedSections.map((item) => <MockupRequirement key={item.id} item={item} />)}
          {requirements.length === 0 ? <div className="mockup-empty-placeholder"><b>To be confirmed</b><span>No page, feature, or deliverable was specific enough to place in the preview.</span></div> : sections.length === 0 && changes.length === 0 ? <div className="mockup-empty-placeholder"><b>Sections and layout · To be confirmed</b><span>No sections were specified for the requested page structure.</span></div> : null}
          {changes.map((change) => <article className="mockup-block mockup-block--proposal" key={change.id}><div className="mockup-block-heading"><div><span className="mockup-block-kicker">Developer proposal · Not client-confirmed</span><h5>{change.text}</h5></div><span className="mockup-status mockup-status--proposal">Proposal</span></div><div className="mockup-block-body"><span className="mockup-placeholder-line mockup-placeholder-line--wide" /><span className="mockup-placeholder-line" /><p>Details and approval to be confirmed with the client.</p><FeatureInteraction label={change.text} proposal /></div></article>)}
          {unresolvedPages.length === 0 && confirmedPages.length === 0 && sections.length > 0 && <div className="mockup-empty-placeholder"><b>Page structure · To be confirmed</b><span>Sections are shown without assigning them to an invented page.</span></div>}
        </div>
        <div className="mockup-site-footer">Illustrative draft · All unconfirmed design decisions are placeholders</div>
      </div> : <div className="mockup-generate-empty"><span><Monitor size={19} /></span><p>The preview will show requested structure only. It will not choose a visual style, page order, or content that the client has not specified.</p></div>}

      {audience === 'client' && generated && <section className="mockup-feedback-panel">
        <div><h4>Share feedback with your developer</h4><p>Tell them what you’d like changed in this illustrative prototype.</p></div>
        <form onSubmit={submitFeedback}><textarea id="prototype-feedback" aria-label="Prototype feedback" value={feedbackMessage} onChange={(event) => setFeedbackMessage(event.target.value)} rows={3} maxLength={2000} placeholder="For example: move the gallery below the introduction…" /><button type="submit" disabled={!feedbackMessage.trim() || savingFeedback}><Send size={14} />{savingFeedback ? 'Sending…' : 'Send feedback'}</button></form>
        {feedback.length > 0 && <div className="mockup-feedback-list"><b>Your feedback</b>{feedback.map((item) => <article key={item.id}><p>{item.message}</p><small>{new Date(item.created_at).toLocaleString()}</small></article>)}</div>}
      </section>}
      {audience === 'developer' && !clientView && feedback.length > 0 && <section className="mockup-feedback-panel mockup-feedback-panel--developer"><h4>Client feedback</h4>{feedback.map((item) => <article key={item.id}><b>{item.author}</b><p>{item.message}</p><small>{new Date(item.created_at).toLocaleString()}</small></article>)}</section>}
    </section>
  );
}
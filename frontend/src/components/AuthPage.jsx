import { useState } from 'react';
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, MessageSquareText, Sparkles, UserRound } from 'lucide-react';
import { registerClient, signIn } from '../services/api.js';
import './AuthPage.css';

export default function AuthPage({ onAuthenticated, notice, clearNotice }) {
  const [workspace, setWorkspace] = useState('client');
  const [clientOption, setClientOption] = useState('existing');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const isRegistration = workspace === 'client' && clientOption === 'new';

  const chooseWorkspace = (nextWorkspace) => {
    setWorkspace(nextWorkspace);
    setPassword('');
    setShowPassword(false);
    setConfirmPassword('');
    setFormError('');
    clearNotice();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    if (isRegistration && password !== confirmPassword) {
      setFormError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const user = isRegistration
        ? await registerClient(name.trim(), email.trim(), password)
        : await signIn(email.trim(), password, workspace);
      onAuthenticated(user);
    } catch (error) {
      setFormError(error.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-page">
      <div className={`auth-layout${workspace === 'client' ? ' auth-layout--client' : ''}`}>
        <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand">
          <img className="auth-brand-logo" src="/briefready-mark.png" alt="" />
          <div><strong>BriefReady</strong><small>PROJECT CLARITY AI</small></div>
        </div>

        <div className="auth-heading">
          <span className="auth-eyebrow">WELCOME TO BRIEFREADY</span>
          <h1 id="auth-title">{isRegistration ? 'Create your client account' : `Sign in as ${workspace}`}</h1>
          <p>Use your email and password to continue.</p>
        </div>

        <div className="auth-workspace-switch" role="group" aria-label="Account type">
          <button type="button" className={workspace === 'client' ? 'auth-workspace--active' : ''} onClick={() => chooseWorkspace('client')} aria-pressed={workspace === 'client'}>
            <MessageSquareText size={17} /> Client
          </button>
          <button type="button" className={workspace === 'developer' ? 'auth-workspace--active' : ''} onClick={() => chooseWorkspace('developer')} aria-pressed={workspace === 'developer'}>
            <Sparkles size={17} /> Developer
          </button>
        </div>

        {workspace === 'client' && (
          <div className="auth-client-options" role="group" aria-label="Client account option">
            <button type="button" className={clientOption === 'existing' ? 'auth-client-option--active' : ''} onClick={() => { setClientOption('existing'); setFormError(''); }} aria-pressed={clientOption === 'existing'}>Existing user</button>
            <button type="button" className={clientOption === 'new' ? 'auth-client-option--active' : ''} onClick={() => { setClientOption('new'); setFormError(''); }} aria-pressed={clientOption === 'new'}>New user</button>
          </div>
        )}

        <form className="auth-form" onSubmit={handleSubmit}>
          {isRegistration && (
            <>
              <label htmlFor="auth-name">Your name</label>
              <div className="auth-input-wrap">
                <UserRound size={17} aria-hidden="true" />
                <input id="auth-name" type="text" name="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Enter your name" autoComplete="name" maxLength={80} required />
              </div>
            </>
          )}

          <label htmlFor="auth-email">Email address</label>
          <div className="auth-input-wrap">
            <Mail size={17} aria-hidden="true" />
            <input id="auth-email" type="email" name="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" maxLength={254} required />
          </div>

          <label htmlFor="auth-password">Password</label>
          <div className="auth-input-wrap">
            <LockKeyhole size={17} aria-hidden="true" />
            <input id="auth-password" type={showPassword ? 'text' : 'password'} name="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" autoComplete={isRegistration ? 'new-password' : 'current-password'} minLength={8} maxLength={128} required />
            <button className="auth-password-toggle" type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}>
              {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
            </button>
          </div>

          {isRegistration && (
            <>
              <label htmlFor="auth-confirm-password">Confirm password</label>
              <div className="auth-input-wrap">
                <LockKeyhole size={17} aria-hidden="true" />
                <input id="auth-confirm-password" type="password" name="confirm-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Enter your password again" autoComplete="new-password" minLength={8} maxLength={128} required />
              </div>
            </>
          )}

          {(formError || notice) && <div className="auth-error" role="alert">{formError || notice}</div>}
          <button className="auth-submit" type="submit" disabled={submitting}>
            {submitting ? 'Please wait…' : isRegistration ? 'Create client account' : 'Sign in'}
            {!submitting && <ArrowRight size={17} />}
          </button>
        </form>

        {workspace === 'developer' && (
          <aside className="auth-test-credentials" aria-label="Developer test credentials">
            <strong>Test environment credentials</strong>
            <span><b>Test ID:</b> test@gmail.com</span>
            <span><b>Password:</b> test@123</span>
            <small>These credentials work only when the backend is configured with the test account.</small>
          </aside>
        )}

        <p className="auth-help">
          {workspace === 'developer'
            ? 'Developer accounts are created by the administrator. Contact your administrator if you need access.'
            : isRegistration
              ? 'Your account is for the Client workspace.'
              : 'New to BriefReady? Choose “New user” to create a client account.'}
        </p>
        </section>
        {workspace === 'client' && (
          <aside className="auth-create-account-guide" aria-label="Example details for a new client account">
            <span className="auth-eyebrow">NEW CLIENT ACCOUNT</span>
            <h2>Create a new user</h2>
            <p>Select <strong>New user</strong> and enter these test details:</p>
            <dl>
              <div><dt>Name</dt><dd>test</dd></div>
              <div><dt>ID</dt><dd>test1@gmail.com</dd></div>
              <div><dt>Password</dt><dd>test@123</dd></div>
              <div><dt>Confirm password</dt><dd>test@123</dd></div>
            </dl>
          </aside>
        )}
      </div>
    </main>
  );
}

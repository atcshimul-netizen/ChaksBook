import { FormEvent, useEffect, useState } from 'react';
import { Coffee, Users, ShieldCheck, Mail, LockKeyhole, UserRound, ArrowLeft, CheckCircle2 } from 'lucide-react';

type User = {
  id: number;
  displayName: string;
  email: string;
  accountStatus: 'pending' | 'active' | 'suspended' | 'banned';
  role: 'member' | 'moderator' | 'admin';
  emailVerified: boolean;
};

const API = '/api/auth';

export default function App() {
  const [mode, setMode] = useState<'login' | 'register' | 'verify' | 'account'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  const verificationToken = new URLSearchParams(window.location.search).get('token');

  useEffect(() => {
    if (window.location.pathname === '/verify-email' && verificationToken) {
      setMode('verify');
      setBusy(true);
      fetch(`${API}/verify-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: verificationToken })
      })
        .then(async response => {
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || 'যাচাই করা যায়নি।');
          setMessage(data.message);
          window.history.replaceState({}, '', '/verify-email');
        })
        .catch(err => setError(err.message))
        .finally(() => setBusy(false));
      return;
    }

    fetch(`${API}/me`, { credentials: 'include' })
      .then(async response => {
        if (!response.ok) return;
        const data = await response.json();
        setUser(data.user);
        setMode('account');
      })
      .catch(() => undefined);
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const endpoint = mode === 'register' ? 'register' : 'login';
      const body = mode === 'register'
        ? { displayName: name, email, password }
        : { email, password };
      const response = await fetch(`${API}/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'অনুরোধটি সম্পন্ন করা যায়নি।');
      if (mode === 'register') {
        setMessage(data.message);
        setPassword('');
      } else {
        setUser(data.user);
        setMode('account');
        setMessage(data.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'একটি সমস্যা হয়েছে।');
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    try {
      await fetch(`${API}/logout`, { method: 'POST', credentials: 'include' });
      setUser(null);
      setMode('login');
      setMessage('আপনি লগআউট করেছেন।');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <header className="topbar">
        <a className="brand" href="/" aria-label="ChaksBook home">
          <span className="brand-mark"><Coffee size={21} strokeWidth={2.4} /></span>
          <span>ChaksBook</span>
        </a>
        <span className="topbar-note">চা-খোর কল্যাণ সমিতি</span>
      </header>

      <section className="auth-shell">
        <div className="auth-intro">
          <div className="eyebrow"><span className="status-dot" /> THE CHAKOSH COMMUNITY</div>
          <h1>চা-খোরদের নিজস্ব <span>ঠিকানা।</span></h1>
          <p>চাকস-এর নিজস্ব অনলাইন কমিউনিটিতে যোগ দিন। পরিচিত মানুষ, আড্ডা আর চায়ের গল্প—সবকিছু এক জায়গায়।</p>
          <div className="feature-row">
            <div className="feature"><Users size={17} /><span>একটি কমিউনিটি</span></div>
            <div className="feature"><ShieldCheck size={17} /><span>মডারেটেড পরিবেশ</span></div>
          </div>
        </div>

        <section className="auth-card">
          {mode === 'verify' ? (
            <div className="auth-result">
              <span className="result-icon"><Mail size={23} /></span>
              <h2>ইমেইল যাচাই</h2>
              {busy && <p>আপনার ইমেইল যাচাই করা হচ্ছে…</p>}
              {message && <p className="success-message">{message}</p>}
              {error && <p className="error-message">{error}</p>}
              <button className="primary-button" onClick={() => { setMode('login'); setError(''); setMessage(''); window.history.replaceState({}, '', '/'); }}>লগইন পেজে যান</button>
            </div>
          ) : mode === 'account' && user ? (
            <div className="auth-result">
              <span className="result-icon"><CheckCircle2 size={24} /></span>
              <h2>স্বাগতম, {user.displayName}</h2>
              <p>{user.email}</p>
              <div className="status-panel">
                <strong>{user.accountStatus === 'active' ? 'সদস্যপদ অনুমোদিত' : 'সদস্যপদ অনুমোদনের অপেক্ষায়'}</strong>
                <span>{user.accountStatus === 'active' ? 'আপনি ChaksBook-এর সদস্য।' : 'আপনার ইমেইল যাচাই সম্পন্ন। অ্যাডমিন অনুমোদন দিলে আপনি পোস্ট ও মন্তব্য করতে পারবেন।'}</span>
              </div>
              <button className="primary-button" onClick={logout} disabled={busy}>লগআউট</button>
            </div>
          ) : (
            <>
              <div className="auth-tabs">
                <button className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setError(''); setMessage(''); }}>লগইন</button>
                <button className={mode === 'register' ? 'active' : ''} onClick={() => { setMode('register'); setError(''); setMessage(''); }}>নতুন অ্যাকাউন্ট</button>
              </div>
              <h2>{mode === 'register' ? 'ChaksBook-এ যোগ দিন' : 'আপনার অ্যাকাউন্টে লগইন করুন'}</h2>
              <p className="form-subtitle">{mode === 'register' ? 'অ্যাকাউন্ট তৈরি করে ইমেইল যাচাইয়ের অনুরোধ পাঠান।' : 'চাকস কমিউনিটিতে ফিরে আসুন।'}</p>
              <form onSubmit={submit}>
                {mode === 'register' && (
                  <label className="field">
                    <span>আপনার নাম</span>
                    <div className="input-wrap"><UserRound size={18} /><input value={name} onChange={e => setName(e.target.value)} placeholder="নাম লিখুন" minLength={2} maxLength={80} required autoComplete="name" /></div>
                  </label>
                )}
                <label className="field">
                  <span>ইমেইল ঠিকানা</span>
                  <div className="input-wrap"><Mail size={18} /><input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@example.com" required autoComplete="email" /></div>
                </label>
                <label className="field">
                  <span>পাসওয়ার্ড</span>
                  <div className="input-wrap"><LockKeyhole size={18} /><input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder={mode === 'register' ? 'কমপক্ষে ১০ অক্ষর' : 'পাসওয়ার্ড লিখুন'} minLength={mode === 'register' ? 10 : 1} required autoComplete={mode === 'register' ? 'new-password' : 'current-password'} /></div>
                </label>
                {error && <p className="error-message" role="alert">{error}</p>}
                {message && <p className="success-message" role="status">{message}</p>}
                <button className="primary-button" type="submit" disabled={busy}>{busy ? 'অপেক্ষা করুন…' : mode === 'register' ? 'অ্যাকাউন্ট তৈরি করুন' : 'লগইন'}</button>
              </form>
              <p className="form-footnote">ইমেইল যাচাই এবং অ্যাডমিনের সদস্যপদ অনুমোদন ছাড়া পোস্ট বা মন্তব্য করা যাবে না।</p>
            </>
          )}
        </section>
      </section>
      <footer>চা-খোর কল্যাণ সমিতি (চাকস) <span>·</span> ChaksBook</footer>
    </main>
  );
}

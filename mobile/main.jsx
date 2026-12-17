import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { SUPABASE_URL, SUPABASE_API_KEY } from '../config.js';
import { minimumVersion } from './version.mjs';

const site = 'https://kotoholo.vercel.app/';
const native = isTauri();
if (native) {
  const call = (action, payload = {}) => invoke('mobile_action', { action, payload });
  window.kotoAndroid = {
    site,
    appVersion: () => call('appVersion'),
    downloadUpdate: minimum => call('downloadUpdate', { minimum }),
    downloadProgress: () => call('downloadProgress'),
    installUpdate: minimum => call('installUpdate', { minimum }),
    notesShown: () => call('notesShown'),
    session: () => call('session'),
    token: async () => (await call('token')).token ?? null,
    signIn: () => call('signIn'),
    signOut: () => call('signOut'),
    haptic: () => call('haptic'),
    takeInvite: () => call('takeInvite'),
    pay: (url) => call('pay', { url }),
    shareInvite: (url, title) => call('shareInvite', { url, title }),
    async savePng(url, filename) {
      const blob = await (await fetch(url)).blob();
      const reader = new FileReader();
      const data = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
      return call('savePng', { filename, data });
    },
  };
}

const validToken = /^[A-Za-z0-9_-]{24,64}$/;
function inviteToken(url) {
  if (url.origin !== new URL(site).origin) return null;
  const match = /^\/join\/([^/]+)\/?$/.exec(url.pathname) ||
    (url.pathname === '/' && /^#\/t\/([^/]+)\/?$/.exec(url.hash));
  return match && validToken.test(match[1]) ? match[1] : null;
}

function App() {
  const dialog = useRef(null);
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    const receiveInvite = async () => {
      try {
        const { token } = await window.kotoAndroid.takeInvite();
        if (typeof token !== 'string' || !validToken.test(token)) return;
        if (dialog.current?.open) dialog.current.close();
        document.getElementById('sheet')?.close();
        location.hash = `/t/${token}`;
      } catch {
        // The in-app invite dialog also accepts pasted links.
      }
    };
    if (native) {
      window.addEventListener('koto-invite', receiveInvite);
      void receiveInvite();
    }
    import('/assets/js/app.js').catch(() => setLoadError(true));
    return () => window.removeEventListener('koto-invite', receiveInvite);
  }, []);

  function openInvite(event) {
    event.preventDefault();
    try {
      const token = inviteToken(new URL(link.trim()));
      if (!token) throw new Error('Invalid invite');
      dialog.current.close();
      location.hash = `/t/${token}`;
      setLink('');
    } catch {
      setError('Paste a Koto Holo group invite link.');
    }
  }

  return <>
    <header className="mobile-toolbar">
      <button className="text-btn" onClick={() => { setError(''); dialog.current.showModal(); }}>Open group invite</button>
    </header>
    <main className="desk">
      <article id="app" className="receipt" aria-label="Koto Holo">
        {loadError && <p className="block" role="alert">Could not start Koto Holo. Close the app and try again.</p>}
      </article>
    </main>
    <div className="toast" id="toast" role="status" aria-live="polite" />
    <dialog className="sheet" id="sheet" aria-label="Group options" />
    <dialog className="mobile-invite" ref={dialog} aria-labelledby="invite-title">
      <h2 id="invite-title" className="h2">Open group invite</h2>
      <form className="form" onSubmit={openInvite} noValidate>
        <label className="field">
          <span className="field-label">Invite link</span>
          <input className="field-input" type="url" value={link} onChange={event => setLink(event.target.value)} />
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="plate" type="submit">Open group</button>
        <button className="text-btn" type="button" onClick={() => dialog.current.close()}>Cancel</button>
      </form>
    </dialog>
  </>;
}

function UpdateControls({ minimum }) {
  const [stage, setStage] = useState('idle');
  const [percent, setPercent] = useState(-1);
  const [message, setMessage] = useState('');
  const downloading = stage === 'downloading';
  const ready = stage === 'ready';

  useEffect(() => {
    if (!downloading) return;
    const timer = setInterval(async () => {
      try { setPercent((await window.kotoAndroid.downloadProgress()).percent); } catch {}
    }, 400);
    return () => clearInterval(timer);
  }, [downloading]);

  async function update() {
    setMessage('');
    try {
      if (!ready) {
        setPercent(-1);
        setStage('downloading');
        await window.kotoAndroid.downloadUpdate(minimum);
        setStage('ready');
        return;
      }
      setStage('installing');
      const { settings } = await window.kotoAndroid.installUpdate(minimum);
      setStage('ready');
      setMessage(settings
        ? 'Allow installs from Koto Holo in Android settings, then return and tap Install update.'
        : 'Confirm the update in Android. If you cancelled, tap Install update to try again.');
    } catch {
      setStage('idle');
      setMessage(ready ? 'Could not open the installer. Download the update again.'
        : 'Could not download or verify the update. Check your connection and try again.');
    }
  }

  return <>
    <p>{ready ? 'Your update is verified and ready to install.' : 'Update Koto Holo to continue.'}</p>
    {downloading && <progress aria-label="Download progress" max="100" value={percent < 0 ? undefined : percent} />}
    <button className="plate" disabled={downloading || stage === 'installing'} onClick={update}>
      {downloading ? (percent >= 0 ? 'Downloading ' + percent + '%' : 'Downloading...')
        : ready ? 'Install update' : stage === 'installing' ? 'Opening installer...' : 'Download update'}
    </button>
    {message && <p role="status">{message}</p>}
  </>;
}

const releaseNotes = {
  '1.0.3': [
    'Download future updates right here in Koto Holo and follow their progress.',
    'The app checks the signature before you install an update.',
  ],
};

function WhatsNew({ version, close }) {
  useEffect(() => { void window.kotoAndroid.notesShown().catch(() => {}); }, []);
  return <main className="desk version-gate">
    <article className="receipt">
      <span className="field-label">Koto Holo {version} installed</span>
      <h1 className="h2">What’s new</h1>
      {releaseNotes[version].map(note => <p key={note}>{note}</p>)}
      <button className="plate" onClick={close}>Continue</button>
    </article>
  </main>;
}

function VersionGate() {
  const [status, setStatus] = useState('checking');
  const [installed, setInstalled] = useState('');
  const [minimum, setMinimum] = useState(0);
  const [showNotes, setShowNotes] = useState(false);
  const busy = useRef(false);
  const started = useRef(false);

  async function refresh() {
    if (busy.current) return;
    busy.current = true;
    try {
      const version = await window.kotoAndroid.appVersion();
      setInstalled(version.name);
      const requiredCode = await minimumVersion(SUPABASE_URL, SUPABASE_API_KEY);
      setMinimum(requiredCode);
      if (version.code < requiredCode) {
        // Discard any open payment sheets and app listeners before locking.
        if (started.current) return location.reload();
        setStatus('required');
      } else {
        if (!started.current) setShowNotes(version.upgraded === true && !!releaseNotes[version.name]?.length);
        started.current = true;
        setStatus('ready');
      }
    } catch {
      // Never dismiss an existing block on a network failure.
      setStatus(previous => previous === 'checking' ? 'offline' : previous);
    } finally {
      busy.current = false;
    }
  }

  useEffect(() => {
    const resume = () => { if (!document.hidden) void refresh(); };
    void refresh();
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', resume);
    const timer = setInterval(resume, 300000);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', resume);
    };
  }, []);

  if (status === 'ready') return showNotes ? <WhatsNew version={installed} close={() => setShowNotes(false)} /> : <App />;
  const required = status === 'required';
  return <main className="desk version-gate">
    <article className="receipt" role="status">
      <span className="field-label">Koto Holo {installed}</span>
      <h1 className="h2">{required ? 'Update required' : status === 'offline' ? 'Unable to check for updates' : 'Checking for updates…'}</h1>
      {required && <UpdateControls key={minimum} minimum={minimum} />}
      {status === 'offline' && <p>Check your internet connection and try again.</p>}
      {status !== 'checking' && <button className="text-btn" onClick={refresh}>Check again</button>}
    </article>
  </main>;
}

createRoot(document.getElementById('mobile-root')).render(native ? <VersionGate /> : <App />);

import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { invoke, isTauri } from '@tauri-apps/api/core';

const site = 'https://kotoholo.vercel.app/';
const native = isTauri();
if (native) {
  const call = (action, payload = {}) => invoke('mobile_action', { action, payload });
  window.kotoAndroid = {
    site,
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

createRoot(document.getElementById('mobile-root')).render(<App />);

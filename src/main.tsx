import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import LiveApp from './LiveApp';
import './style.css';

const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

function Root() {
  const [live, setLive] = React.useState(!local);
  const [status, setStatus] = React.useState<'checking'|'ready'|'offline'>(local ? 'ready' : 'checking');
  React.useEffect(() => {
    if (local || status !== 'checking') return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    fetch('/api/health', { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        if (!response.ok || !window.isSecureContext || (await response.json()).mode !== 'hosted-prototype')
          throw Error();
        setStatus('ready');
      })
      .catch(() => { if (active) setStatus('offline'); })
      .finally(() => clearTimeout(timer));
    let active = true;
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [status]);
  return <>
    <div className="mode-switch"><span>VEIL ROOM LAB</span>
      <button aria-pressed={!live} onClick={() => setLive(false)}>Fictional demo</button>
      <button aria-pressed={live} onClick={() => setLive(true)}>{local ? 'Local full stack' : 'Live chat'}</button>
    </div>
    {!live ? <App/> : status === 'ready' ? <LiveApp/> :
      <div className="local-entry" role="status">
        {status === 'checking' ? <h1>Connecting to Veil Room…</h1> : <>
          <h1>Live chat is unavailable.</h1>
          <p>Check your connection or try the fictional demo. Live chat needs the HTTPS server.</p>
          <button className="primary" onClick={() => setStatus('checking')}>Try again</button>
        </>}
      </div>}
  </>;
}
createRoot(document.getElementById('root')!).render(<React.StrictMode><Root /></React.StrictMode>);

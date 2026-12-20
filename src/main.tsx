import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import LiveApp from './LiveApp';
import './style.css';
function Root() {
  const [mode,setMode] = React.useState<'demo'|'local'>('demo');
  const local = ['localhost','127.0.0.1','[::1]'].includes(location.hostname);
  return <><div className="mode-switch"><span>VEIL ROOM LAB</span><button aria-pressed={mode==='demo'} onClick={()=>setMode('demo')}>Fictional demo</button><button aria-pressed={mode==='local'} onClick={()=>setMode('local')}>Local full stack</button></div>{mode==='demo'?<App/>:local?<LiveApp/>:<div className="local-entry"><h1>Run the full stack locally.</h1><p>This hosted preview contains only fictional demo interactions. The portable project includes the React frontend, Node API, SQLite database, and live WebSocket transport.</p><p>Open the project folder in VS Code, run <code>npm install</code>, then <code>npm run dev</code>. Open the local URL printed in the terminal and choose “Local full stack”.</p><button className="primary" onClick={()=>setMode('demo')}>Back to the fictional demo</button></div>}</>;
}
createRoot(document.getElementById('root')!).render(<React.StrictMode><Root /></React.StrictMode>);

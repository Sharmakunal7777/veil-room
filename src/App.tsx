import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Aperture, Plus, LogOut, MessageCircle, Shield, Copy, Check, X, Send, Reply, Flag, Ban, Clock, DoorOpen, SlidersHorizontal, Sparkles, ChevronLeft } from 'lucide-react';
import { SAMPLE, phraseError, findRoom, canChat, messageError } from './model.mjs';

type Message = { id: string; guest: string; body: string; time: string; reply?: string };
type Request = { guest: string; status: 'pending' | 'accepted' | 'declined'; incoming: boolean };
type Room = { id: string; phrase: string; expires: number; label: string; messages: Message[]; requests: Request[]; blocked: string[] };
const makeMessage = (guest: string, body: string, reply?: string): Message => ({ id: crypto.randomUUID(), guest, body, reply, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) });
const seed = (): Room => ({ id: 'sample', phrase: SAMPLE, expires: Date.now() + 86400000, label: 'Guest 08', blocked: [], requests: [{ guest: 'Guest 03', status: 'pending', incoming: true }], messages: [makeMessage('Guest 03', 'A little space to think out loud. Welcome to the room. 🌿'), makeMessage('Guest 12', 'I’m putting together a small study session. What’s one thing you want to understand better this week?'), makeMessage('Guest 03', 'For me, it’s how a message gets from one browser to another. Starting with the basics.') ] });

export default function App() {
  const [rooms, setRooms] = useState<Room[]>(() => [seed()]);
  const [session, setSession] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [view, setView] = useState<'room' | 'requests' | 'private'>('room');
  const [peer, setPeer] = useState('');
  const [privateMessages, setPrivateMessages] = useState<Record<string, Message[]>>({});
  const [modal, setModal] = useState<'enter' | 'create' | 'info' | 'controls' | 'report' | null>(null);
  const [phrase, setPhrase] = useState('');
  const [hours, setHours] = useState('24');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [draft, setDraft] = useState('');
  const [reply, setReply] = useState<Message | null>(null);
  const [report, setReport] = useState<Message | null>(null);
  const [reason, setReason] = useState('Harassment or bullying');
  const [unavailable, setUnavailable] = useState(false);
  const [now, setNow] = useState(Date.now());
  const bottom = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const room = rooms.find(r => r.id === active);
  const expired = !!room && room.expires <= now;
  const pending = room?.requests.filter(r => r.status === 'pending' && !room.blocked.includes(r.guest)).length ?? 0;
  const privateKey = `${active}:${peer}`;
  const privateAllowed = !!room && canChat(room.requests.find(r => r.guest === peer)?.status, room.blocked.includes(peer), expired);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { if (modal) dialog.current?.showModal(); else dialog.current?.close(); }, [modal]);
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [room?.messages.length, privateMessages, view]);
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(''), 4500); return () => clearTimeout(t); }, [notice]);
  const update = (fn: (r: Room) => Room) => setRooms(rs => rs.map(r => r.id === active ? fn(r) : r));
  const open = (m: typeof modal) => { setError(''); setPhrase(''); setModal(m); };
  const enter = (r: Room) => { setSession(true); setActive(r.id); setView('room'); setModal(null); setDraft(''); setReply(null); setError(''); };
  const notify = (s: string) => setNotice(s);
  const copy = async (s: string) => { try { await navigator.clipboard.writeText(s); notify('Room phrase copied.'); } catch { notify('Copy unavailable. Select the full phrase and copy it manually.'); } };
  function roomSubmit(e: FormEvent) {
    e.preventDefault();
    if (unavailable) return setError('Demo connection unavailable. Turn it back on in Demo controls.');
    const invalid = phraseError(phrase); if (invalid) return setError(invalid);
    if (modal === 'enter') { const result = findRoom(rooms, phrase); if (result.error) setError(result.error); else enter(result.room!); }
    else { if (rooms.some(r => r.phrase === phrase)) return setError('That exact phrase is already in use. Choose another.');
      const r: Room = { id: crypto.randomUUID(), phrase, expires: Date.now() + Number(hours) * 3600000, label: `Guest ${String(10 + rooms.length * 7).padStart(2, '0')}`, messages: [], requests: [], blocked: [] }; setRooms(rs => [...rs, r]); enter(r); }
  }
  function send(e: FormEvent) {
    e.preventDefault(); if (!room || expired || (view === 'private' && !privateAllowed)) return;
    if (unavailable) return setError('Message not sent. Your draft is kept here. Reconnect in Demo controls and retry.');
    const invalid = messageError(draft); if (invalid) return setError(invalid);
    const message = makeMessage(room.label, draft.trim(), reply ? `${reply.guest}: ${reply.body}` : undefined);
    if (view === 'private') setPrivateMessages(p => ({ ...p, [privateKey]: [...(p[privateKey] ?? []), message] }));
    else update(r => ({ ...r, messages: [...r.messages, message] }));
    setDraft(''); setReply(null); setError('');
  }
  function request(guest: string) {
    if (!room || expired || room.blocked.includes(guest)) return;
    const existing = room.requests.find(r => r.guest === guest);
    if (existing?.status === 'accepted') { setPeer(guest); setView('private'); setDraft(''); setReply(null); return; }
    if (existing) { setView('requests'); return; }
    update(r => ({ ...r, requests: [...r.requests, { guest, status: 'pending', incoming: false }] })); notify('Request pending. No private messages can be sent yet.'); setView('requests');
  }
  function decide(guest: string, status: Request['status']) {
    if (expired || room?.blocked.includes(guest)) return;
    update(r => ({ ...r, requests: r.requests.map(q => q.guest === guest ? { ...q, status } : q) }));
    notify(status === 'accepted' ? 'Request accepted. Private chat is available.' : 'Request declined. Private chat stays closed.');
  }
  function block(guest: string) { update(r => ({ ...r, blocked: [...r.blocked, guest], requests: r.requests.filter(q => q.guest !== guest) })); setPrivateMessages(p => { const next = { ...p }; delete next[`${active}:${guest}`]; return next; }); notify(`${guest} blocked in this local demo. Manage blocks in Demo controls.`); }
  const messages = (view === 'private' ? privateMessages[privateKey] ?? [] : room?.messages ?? []).filter(m => !room?.blocked.includes(m.guest));
  const reset = () => { setRooms([seed()]); setPrivateMessages({}); setSession(false); setActive(null); setModal(null); setUnavailable(false); setDraft(''); setReply(null); setError(''); notify('Demo reset. All local messages and choices cleared.'); };

  return <div className="app">
    <aside className="sidebar">
      <a className="brand" href="#" onClick={e => { e.preventDefault(); setActive(null); }}><span className="brand-icon"><Aperture size={27}/></span>veil room<span className="brand-dot">.</span></a>
      <div className="side-intro">A little less identity.<br/>A little more conversation.</div>
      <button className="primary wide" onClick={() => open('create')}><Plus size={18}/> Create a room</button>
      <button className="outline wide" onClick={() => open('enter')}><DoorOpen size={18}/> Enter with a phrase</button>
      <div className="side-label">YOUR SESSION <span>{session ? '01' : '00'}</span></div>
      {room ? <button className="room-nav" onClick={() => { setView('room'); setReply(null); setDraft(''); }}><span className="nav-symbol">#</span><span><strong>This room</strong><small>{expired ? 'Expired' : 'Temporary · unlisted'}</small></span></button> : <p className="side-empty">Your room appears here after you enter. There’s no public directory.</p>}
      {room && <button className={`nav-button ${view === 'requests' ? 'selected' : ''}`} onClick={() => setView('requests')}><MessageCircle size={18}/> Private requests <span className="count">{pending}</span></button>}
      <div className="sidebar-bottom"><div className="principle"><Shield size={19}/><p>Conversations by choice.<br/><span>Anyone with a phrase can enter.</span></p></div><button className="nav-button" onClick={() => open('info')}><Shield size={17}/> About this demo</button><button className="nav-button" onClick={() => open('controls')}><SlidersHorizontal size={17}/> Demo controls</button><div className="session"><span className="guest-icon">{room ? room.label.slice(-2) : '—'}</span><div><strong>{room?.label ?? 'Demo visitor'}</strong><small>{session ? 'Simulated session' : 'No account needed to try'}</small></div>{session && <button className="icon-button" aria-label="End simulated session" onClick={reset}><LogOut size={18}/></button>}</div></div>
    </aside>
    <main>
      <div className="demo-banner"><span><span className="demo-tag">DEMO</span> Fictional people. Local interactions.</span><button onClick={() => open('info')}>How it works</button></div>
      {!room ? <div className="welcome">
        <div className="eyebrow"><span/> A SPACE WITHOUT THE SPOTLIGHT</div><h1>Come for the<br/>conversation.<br/><em>Leave the labels.</em></h1>
        <p className="welcome-copy">A shared phrase opens a small, unlisted room.<br className="desktop-break"/> No profiles to perform. Just something to say.</p>
        <div className="welcome-actions"><button className="primary" onClick={() => open('enter')}><DoorOpen size={18}/> Enter a room</button><button className="text-button" onClick={() => open('create')}>Or create your own <Plus size={17}/></button></div>
        <div className="sample-card"><div className="sample-top"><span className="eyebrow">YOUR FIRST CONVERSATION</span><span className="pill">Fictional sample</span></div><h2>A room is waiting to be tried.</h2><p>Copy this complete phrase, then enter it exactly.</p><div className="phrase-box"><span>{SAMPLE}</span><button className="icon-button" aria-label="Copy sample room phrase" onClick={() => copy(SAMPLE)}><Copy size={18}/></button></div><div className="sample-foot"><span><Clock size={14}/> A fresh 24-hour demo room</span><button onClick={() => { open('enter'); setPhrase(SAMPLE); }}>Try this phrase</button></div></div>
        <div className="welcome-footer"><span>No phone or email</span><span>Room-specific guest labels</span><span>Private chat by consent</span></div>
        <div className="orb-art" aria-hidden="true"><div/><div/><div/><span>room for<br/><em>a real thought.</em></span></div>
      </div> : <div className="room-layout">
        <section className="conversation">
          <header className="room-header"><div><div className="eyebrow">{view === 'private' ? 'CONSENT ACCEPTED · LOCAL DEMO' : 'UNLISTED ROOM · FICTIONAL DEMO'}</div><h1>{view === 'requests' ? 'Conversations by choice' : view === 'private' ? `You & ${peer}` : 'A little room to connect.'}</h1><div className="room-sub">{view === 'room' ? <><span className="room-phrase">{room.phrase}</span><button className="icon-button" aria-label="Copy current room phrase" onClick={() => copy(room.phrase)}><Copy size={15}/></button></> : <button className="back" onClick={() => { setView('room'); setDraft(''); setReply(null); }}><ChevronLeft size={16}/> Back to room</button>}</div></div><button className="leave" onClick={() => { setActive(null); setDraft(''); setReply(null); }}>Leave room <LogOut size={16}/></button></header>
          {expired ? <div className="empty-state"><Clock size={40}/><h2>This room’s time is up.</h2><p>Messages and private chats are no longer available.<br/>Start fresh with a new room phrase.</p><button className="primary" onClick={() => open('create')}>Create a new room</button></div> : view === 'requests' ? <div className="requests"><div className="section-note"><Shield size={20}/><p>A request is just an invitation. Private messaging opens only after acceptance. You can decline without explanation.</p></div>{room.requests.filter(q => !room.blocked.includes(q.guest)).length === 0 && <div className="empty-state"><MessageCircle size={36}/><h2>No requests here.</h2><p>Use a fictional guest’s message to request a conversation.</p></div>}{room.requests.filter(q => !room.blocked.includes(q.guest)).map(q => <article className="request-card" key={q.guest}><span className="avatar">{q.guest.slice(-2)}</span><div><h3>{q.guest}</h3><p>{q.incoming ? 'Fictional incoming invitation' : 'Your outgoing demo invitation'}</p><span className={`status ${q.status}`}>{q.status}</span></div><div className="request-actions">{q.status === 'pending' && <>{!q.incoming && <small>Simulate the recipient’s decision:</small>}<button className="primary" onClick={() => decide(q.guest, 'accepted')}><Check size={16}/> {q.incoming ? 'Accept' : 'Simulate accept'}</button><button className="outline" onClick={() => decide(q.guest, 'declined')}>Decline</button></>}{q.status === 'accepted' && <button className="primary" onClick={() => { setPeer(q.guest); setView('private'); setDraft(''); setReply(null); }}>Open chat</button>}<button className="text-button danger" onClick={() => block(q.guest)}>Block</button></div></article>)}</div> : view === 'private' && !privateAllowed ? <div className="empty-state"><Shield size={40}/><h2>This chat is closed.</h2><p>Both consent and an active, unblocked room are required.</p></div> : <>
            <div className="messages"><div className="chat-start"><span><Aperture size={23}/></span><h2>{view === 'private' ? 'An invitation, accepted.' : 'Different guests. Shared space.'}</h2><p>{view === 'private' ? 'Only your local demo messages appear here.' : 'Guest labels belong to this room. All other guests below are fictional.'}</p></div><div className="date-divider"><span>THIS DEMO SESSION</span></div>{messages.length === 0 && <div className="empty-chat">A quiet start. Write the first message.</div>}{messages.map(m => <article className={`message ${m.guest === room.label ? 'mine' : ''}`} key={m.id}><span className="avatar">{m.guest.slice(-2)}</span><div className="message-content"><div className="message-meta"><strong>{m.guest}</strong>{m.guest === room.label ? <span className="you">you</span> : <span>fictional</span>}<time>{m.time}</time></div><div className="bubble">{m.reply && <blockquote>{m.reply}</blockquote>}<p>{m.body}</p></div><div className="message-actions"><button onClick={() => setReply(m)}><Reply size={13}/> Reply</button>{m.guest !== room.label && <><button onClick={() => request(m.guest)}><MessageCircle size={13}/> Private chat</button><button onClick={() => block(m.guest)}><Ban size={13}/> Block</button><button onClick={() => { setReport(m); open('report'); }}><Flag size={13}/> Report</button></>}</div></div></article>)}<div ref={bottom}/></div>
            <form className="composer" onSubmit={send}>{reply && <div className="reply-preview"><span>Replying to {reply.guest}: {reply.body.slice(0, 90)}</span><button type="button" className="icon-button" aria-label="Cancel reply" onClick={() => setReply(null)}><X size={16}/></button></div>}{error && <p className="error" role="alert">{error}</p>}<div className="compose-row"><textarea aria-label="Message" placeholder={view === 'private' ? `Message ${peer}…` : 'A thought, a question, a hello…'} value={draft} maxLength={2000} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(e); } }}/><button className="send" aria-label="Send message" disabled={!draft.trim()}><Send size={20}/></button></div><div className="composer-caption"><span>Visible only in this browser session · not encrypted</span><span>{draft.length}/2000</span></div></form></>}
        </section>
        <aside className="room-details"><div className="detail-title">IN THIS ROOM <Aperture size={19}/></div><div className="expiry"><Clock size={20}/><div><strong>{expired ? 'Room expired' : `${Math.max(1, Math.ceil((room.expires - now) / 3600000))} hours remaining`}</strong><small>Temporary by design</small></div></div><h3>Your identity here</h3><div className="identity-card"><span className="avatar">{room.label.slice(-2)}</span><div><strong>{room.label}</strong><small>Only for this room</small></div></div><p className="detail-copy">A different room gives you a different guest label. No account names or profile photos.</p><hr/><h3>A little room etiquette</h3><ul className="etiquette"><li>Be curious. Be considerate.</li><li>Keep personal details personal.</li><li>An invitation is never an obligation.</li></ul><div className="request-teaser"><MessageCircle size={22}/><h3>Your choice to connect.</h3><p>{pending ? `${pending} private request${pending === 1 ? '' : 's'} to review.` : 'Private conversations start with an accepted request.'}</p><button onClick={() => setView('requests')}>View requests <span>{pending}</span></button></div><div className="detail-disclaimer"><Sparkles size={16}/> This is a fictional demo, not a secure messenger. Refreshing clears everything.</div></aside>
      </div>}
    </main>
    <dialog ref={dialog} onCancel={() => setModal(null)} onClick={e => { if (e.target === dialog.current) setModal(null); }}><div className="modal-inner"><button className="modal-close icon-button" aria-label="Close dialog" onClick={() => setModal(null)}><X size={22}/></button>
      {(modal === 'enter' || modal === 'create') && <><div className="modal-symbol"><DoorOpen/></div><h2>{modal === 'enter' ? 'One phrase. One room.' : 'Make room for a conversation.'}</h2><p>{modal === 'enter' ? 'Enter the complete room phrase. Capitalization and spacing must match exactly.' : 'Choose a phrase and a lifetime. Anyone who knows the phrase can enter without approval.'}</p><form onSubmit={roomSubmit}><label htmlFor="phrase">Complete room phrase</label><input id="phrase" autoComplete="off" autoFocus value={phrase} onChange={e => setPhrase(e.target.value)} maxLength={80} placeholder="Type the exact phrase"/>{modal === 'create' && <><button type="button" className="text-button generate" onClick={() => setPhrase(`quiet lanterns ${crypto.randomUUID().slice(0, 8)} beneath stars`)}><Sparkles size={16}/> Generate a phrase</button><label htmlFor="expiry">Room expires after</label><select id="expiry" value={hours} onChange={e => setHours(e.target.value)}><option value="1">1 hour</option><option value="24">24 hours</option><option value="168">7 days</option></select></>}{error && <p className="error" role="alert">{error}</p>}<button className="primary wide">{modal === 'enter' ? 'Enter room' : 'Create room'}</button></form><small className="modal-foot">Simulated session. No password, phone number, or email collected. Refreshing clears the demo.</small></>}
      {modal === 'info' && <><div className="modal-symbol"><Shield/></div><h2>A demo with clear boundaries.</h2><p>Veil Room explores unlisted rooms and conversations by consent. All other guests are fictional. Messages and choices live in this page’s memory and disappear when you refresh or reset.</p><p>This is not live multi-user chat. There is no real authentication, server, moderation service, or end-to-end encryption. Don’t enter personal or sensitive information.</p><p>Room phrases are exact and case-sensitive. Knowing a phrase permits entry; it is not proof of identity or a cryptographic key. Blocking hides a fictional guest locally, not a room-wide ban.</p><button className="primary wide" onClick={() => setModal(null)}>Got it</button></>}
      {modal === 'controls' && <><div className="modal-symbol"><SlidersHorizontal/></div><h2>Try the edge cases.</h2><p>These controls simulate demo conditions. They don’t affect a server or other people.</p><button className="outline wide" onClick={() => setUnavailable(v => !v)}>{unavailable ? 'Restore demo connection' : 'Simulate unavailable connection'}</button>{room && <><button className="outline wide" disabled={expired} onClick={() => { update(r => ({ ...r, expires: Date.now() - 1 })); setNow(Date.now()); setModal(null); }}>Expire this room now</button>{!expired && <button className="outline wide" onClick={() => { update(r => ({ ...r, messages: [...r.messages, makeMessage('Guest 21', 'This is an explicitly simulated message. What are you working on?')] })); setModal(null); }}>Add a fictional guest message</button>}<h3>Blocked guests</h3>{room.blocked.length === 0 ? <p>No guests blocked.</p> : room.blocked.map(g => <div className="blocked-row" key={g}><span>{g}</span><button onClick={() => update(r => ({ ...r, blocked: r.blocked.filter(b => b !== g) }))}>Unblock</button></div>)}</>}<button className="text-button danger" onClick={reset}>Reset demo and clear everything</button></>}
      {modal === 'report' && report && <><div className="modal-symbol"><Flag/></div><h2>Preview a report.</h2><p>This is a reporting mockup. Nothing is submitted or stored, and no moderator will receive it.</p><blockquote>{report.guest}: {report.body}</blockquote><label htmlFor="reason">Reason</label><select id="reason" value={reason} onChange={e => setReason(e.target.value)}><option>Harassment or bullying</option><option>Sharing personal information</option><option>Spam or unwanted contact</option><option>Other concern</option></select><button className="primary wide" onClick={() => { setModal(null); notify('Report preview complete. Nothing was sent or saved.'); }}>Finish report preview</button></>}
    </div></dialog>
    {notice && <div className="toast" role="status"><Check size={18}/>{notice}</div>}
  </div>;
}

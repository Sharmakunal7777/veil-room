import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Aperture, DoorOpen, Plus, LogOut, Send, Copy, MessageCircle, Shield, Reply, Ban, Flag, X } from 'lucide-react';
import {prepare,readChat} from './device.mjs';
import {seal} from './envelope.mjs';
import Recovery from './Recovery';

type Message = { id:string; body:string; guest:string; created:number; mine:boolean; reply_id:string|null };
type Room = { id:string; expires:number; label:string };
type State = Room & { directory:Record<string, {box:string;verify:string}>; pins:Record<string,string>; messages:Message[]; members:{guest:string;blocked:boolean}[]; requests:{guest:string;status:string;incoming:boolean}[] };
async function api(path:string, body?:unknown) { const r=await fetch('/api'+path,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}); const text=await r.text(); let data;try{data=JSON.parse(text);}catch{throw new Error('Server unavailable. Check your connection and retry.');} if(!r.ok)throw new Error(data.error||'Request failed.'); return data; }
export default function LiveApp(){
 const [auth,setAuth]=useState(false),[signup,setSignup]=useState(true),[username,setUsername]=useState(''),[password,setPassword]=useState('');
 const [rooms,setRooms]=useState<Room[]>([]),[room,setRoom]=useState<State|null>(null),[roomId,setRoomId]=useState('');
 const [phrase,setPhrase]=useState(''),[create,setCreate]=useState(false),[hours,setHours]=useState('24'),[joining,setJoining]=useState(false);
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[draft,setDraft]=useState('');
 const [view,setView]=useState<'room'|'requests'|'private'>('room'),[peer,setPeer]=useState(''),[privateMessages,setPrivateMessages]=useState<Message[]>([]),[reply,setReply]=useState<Message|null>(null);
 const [connection,setConnection]=useState('Connecting'),[now,setNow]=useState(Date.now()),[phrases,setPhrases]=useState<Record<string,string>>({});
 const [report,setReport]=useState<Message|null>(null),[reason,setReason]=useState('Harassment or bullying');
 const generation=useRef(0);
 const currentDevice=useRef<Awaited<ReturnType<typeof prepare>> | null>(null);
 const lastSend=useRef<{id:string;body:string;peer:string;room:string;replyId:string|null;plain:string}|null>(null), bottom=useRef<HTMLDivElement>(null), reportDialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{if(report)reportDialog.current?.showModal();else reportDialog.current?.close();},[report]);
 const list=useCallback(async()=>{setRooms(await api('/rooms'));},[]);
 const refresh=useCallback(async()=>{
   if(!roomId)return;
   const attempt=++generation.current;
   try {
     const state: State=await api('/rooms/'+roomId+'/state');
     const device=await prepare(state,api);
     state.pins=device.pins;
     state.messages=await readChat(device,state,state.messages);
     const allowed=state.requests.some(q=>q.guest===peer && q.status==='accepted');
     let privateRows: Message[]=[];
     if(view==='private' && allowed) {
       const rows=await api('/rooms/'+roomId+'/private/'+encodeURIComponent(peer));
       privateRows=await readChat(device,state,rows,peer);
     }
     if(attempt!==generation.current)return;
     currentDevice.current=device;
     setRoom(state);
     setPrivateMessages(privateRows);
     if(view==='private' && !allowed) {
       setView('requests');
       setDraft('');
       setReply(null);
       setNotice('Private chat closed. Consent or access changed.');
     }
   } catch(e) {
     if(attempt!==generation.current)return;
     currentDevice.current=null;
     setError((e as Error).message);
     setRoom(null);
     setPrivateMessages([]);
   }
 },[roomId,view,peer]);
 useEffect(()=>{api('/me').then(()=>{setAuth(true);list().catch(()=>{});}).catch(()=>{});},[list]);
 useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(t);},[]);
 useEffect(()=>{if(!auth||!roomId)return;
   if(location.hostname.endsWith('.vercel.app')){
     let stopped=false, pending=false;
     setConnection('Auto-refresh · 5s');
     const update=async()=>{
       if(stopped||pending||document.hidden)return;
       pending=true;
       try {await refresh()} finally {pending=false}
     };
     void update();
     const interval=setInterval(update,5000);
     document.addEventListener('visibilitychange',update);
     return ()=>{stopped=true;generation.current++;clearInterval(interval);document.removeEventListener('visibilitychange',update)};
   }
   void refresh();let disposed=false;let socket:WebSocket;let retry:ReturnType<typeof setTimeout>;const connect=()=>{setConnection('Connecting');socket=new WebSocket(`${location.protocol==='https:'?'wss':'ws'}://${location.host}/live?room=${encodeURIComponent(roomId)}`);socket.onopen=()=>{setConnection('Live connection');void refresh();};socket.onmessage=()=>refresh();socket.onclose=()=>{if(!disposed){setConnection('Reconnecting…');retry=setTimeout(connect,3000);}};socket.onerror=()=>socket.close();};connect();return()=>{disposed=true;generation.current++;clearTimeout(retry);socket?.close();};},[auth,roomId,refresh]);
 useEffect(()=>{bottom.current?.scrollIntoView({block:'nearest'});},[room?.messages.length,privateMessages.length]);
 const run=async(fn:()=>Promise<void>)=>{setBusy(true);setError('');try{await fn();}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 async function login(e:FormEvent){e.preventDefault();await run(async()=>{await api(signup?'/signup':'/login',{username,password});setPassword('');setUsername('');setAuth(true);await list();});}
 function select(id:string){generation.current++;currentDevice.current=null;setPrivateMessages([]);lastSend.current=null;setRoomId(id);setRoom(null);setView('room');setDraft('');setReply(null);setPeer('');setJoining(false);setError('');setNotice('');}
 async function join(e:FormEvent){e.preventDefault();await run(async()=>{const r=await api('/rooms',{phrase,create,hours:Number(hours)});setPhrases(p=>({...p,[r.id]:phrase}));setPhrase('');await list();select(r.id);});}
 const action=(suffix:string,body:unknown)=>run(async()=>{await api(`/rooms/${roomId}/${suffix}`,body);await refresh();});
 async function send(e:FormEvent) {
   e.preventDefault();
   const device=currentDevice.current;
   if(!draft.trim() || !room || !device || busy)return;
   await run(async()=>{
     const target=view==='private'?peer:'';
     const replyId=reply?.id??null;
     const plain=draft.trim();
     const old=lastSend.current;
     if(!old || old.plain!==plain || old.peer!==target || old.room!==roomId || old.replyId!==replyId) {
       const id=crypto.randomUUID();
       const body=await seal(device,room,id,plain,target,replyId);
       lastSend.current={id,body,room:roomId,peer:target,replyId,plain};
     }
     const packet=lastSend.current!;
     try {
       await api('/rooms/'+roomId+'/messages',{id:packet.id,body:packet.body,peer:target,replyId});
     } catch(e) {
       if((e as Error).message.includes('changed membership')) {
         lastSend.current=null;
         await refresh();
       }
       throw e;
     }
     lastSend.current=null;
     if(currentDevice.current?.publicKeys.box!==device.publicKeys.box)return;
     setDraft('');
     setReply(null);
     await refresh();
   });
 }
 const expired=!!room&&room.expires<=now;
 const messages=view==='private'?privateMessages:room?.messages??[];
 const pending=room?.requests.filter(q=>q.status==='pending').length??0;
 return <div className="app live-app"><aside className="sidebar"><a className="brand" href="#" onClick={e=>{e.preventDefault();setRoomId('');setRoom(null);}}><Aperture size={27}/>veil room.</a><div className="side-intro">Live chat prototype.<br/>Real transport. Test data only.</div>{auth&&<><button className="primary wide" onClick={()=>{setJoining(true);setCreate(true);setError('');}}><Plus size={18}/>Create a room</button><button className="outline wide" onClick={()=>{setJoining(true);setCreate(false);setError('');}}><DoorOpen size={18}/>Enter with a phrase</button><div className="side-label">YOUR JOINED ROOMS</div><div className="joined-rooms">{rooms.map((r,i)=><button className="room-nav" key={r.id} onClick={()=>select(r.id)}><span className="nav-symbol">#</span><span><strong>{phrases[r.id]??`Joined room ${i+1}`}</strong><small>{r.label}</small></span></button>)}</div></>}<div className="sidebar-bottom"><div className="principle"><Shield size={20}/><p>Test accounts only.<br/>End-to-end encrypted text.</p></div>{auth&&<button className="nav-button" onClick={()=>run(async()=>{await api('/logout',{});generation.current++;currentDevice.current=null;lastSend.current=null;setPhrases({});setPhrase('');setReply(null);setPeer('');setView('room');setAuth(false);setRoom(null);setRoomId('');setRooms([]);setPrivateMessages([]);setDraft('');})}><LogOut size={18}/>Sign out</button>}</div></aside>
 <main><div className="demo-banner"><span><span className="demo-tag">LIVE PROTOTYPE</span> Encrypted chat · one browser profile per room</span></div>{error&&<div className="live-notice error" role="alert">{error}<button aria-label="Dismiss error" onClick={()=>setError('')}><X size={16}/></button></div>}{notice&&<div className="live-notice" role="status">{notice}<button aria-label="Dismiss notice" onClick={()=>setNotice('')}><X size={16}/></button></div>}
 {!auth?<div className="local-entry"><div className="eyebrow">YOUR PRIVATE ACCOUNT HANDLE</div><h1>{signup?'A place to start.':'Welcome back.'}</h1><p>This mode connects to the server and saves data in SQLite. Use a made-up username and a new test-only password. No phone number or email.</p><form onSubmit={login}><label htmlFor="username">Private username</label><input id="username" autoComplete="username" minLength={3} maxLength={24} pattern="[a-zA-Z0-9_]+" required value={username} onChange={e=>setUsername(e.target.value)}/><label htmlFor="password">Test password (12–128 characters)</label><input id="password" type="password" autoComplete={signup?'new-password':'current-password'} minLength={12} maxLength={128} required value={password} onChange={e=>setPassword(e.target.value)}/><p className="detail-copy">Your username stays private. Passwords are hashed on the server. Save a recovery code in the panel below after signing in. Without a saved code, a forgotten password cannot be recovered.</p><button disabled={busy} className="primary wide">{signup?'Create test account':'Sign in'}</button></form><button className="text-button" onClick={()=>{setSignup(v=>!v);setPassword('');setError('');}}>{signup?'Already have a test account? Sign in':'Create a test account'}</button><p className="detail-copy">{location.hostname.endsWith(".vercel.app") ? "You are connected to the hosted demo. Active rooms refresh every five seconds." : "No extensions required."} Open a second browser profile to test live conversations with another test account.</p></div>:joining||!roomId?<div className="local-entry"><div className="eyebrow">EXACT PHRASE ENTRY · NO ROOM DIRECTORY</div><h1>{create?'Make a little room.':'Find your shared space.'}</h1><p>{create?'Anyone with the phrase can enter. The creator has no ongoing admin privileges.':'Use the complete phrase, including matching capitalization and spaces. Only your already-joined rooms appear in the sidebar.'}</p><div className="tab-buttons"><button aria-pressed={!create} onClick={()=>setCreate(false)}>Enter a room</button><button aria-pressed={create} onClick={()=>setCreate(true)}>Create a room</button></div><form onSubmit={join}><label htmlFor="live-phrase">Complete room phrase</label><input id="live-phrase" required minLength={12} maxLength={80} autoComplete="off" value={phrase} onChange={e=>setPhrase(e.target.value)}/>{create&&<><button type="button" className="text-button" onClick={()=>setPhrase(`silent orchard ${crypto.randomUUID().slice(0,12)}`)}>Generate a phrase</button><label htmlFor="live-expiry">Room lifetime</label><select id="live-expiry" value={hours} onChange={e=>setHours(e.target.value)}><option value="1">1 hour</option><option value="24">24 hours</option><option value="168">7 days</option></select></>}<button disabled={busy} className="primary wide">{create?'Create room':'Enter room'}</button></form><p className="detail-copy">The database keeps a hash of the phrase, not the original phrase. Remember or privately share it before refreshing. This is lookup protection, not encryption.</p></div>:!room?<div className="empty-state"><h2>{error?'Room unavailable':'Opening your room…'}</h2><button className="outline" onClick={()=>run(refresh)}>Retry</button><button className="text-button" onClick={()=>{setRoomId('');setJoining(true);}}>Enter another room</button></div>:<div className="room-layout"><section className="conversation"><header className="room-header"><div><div className="eyebrow">{connection.toUpperCase()} · {room.label.toUpperCase()}</div><h1>{view==='requests'?'Conversations by choice':view==='private'?`You & ${peer}`:'A little room to connect.'}</h1><div className="room-sub">{phrases[roomId]??'Joined room · phrase is not stored in the browser'}{phrases[roomId]&&<button aria-label="Copy room phrase" className="icon-button" onClick={()=>run(async()=>{await navigator.clipboard.writeText(phrases[roomId]);setNotice('Phrase copied.');})}><Copy size={15}/></button>}</div><details className="fingerprints"><summary>Verify encryption keys</summary>
 <p>Compare these codes in person. Each guest should confirm their own code and the guest list. Clearing this browser’s site data loses your keys.</p>
 {[room.label,...room.members.map(m=>m.guest)].map(name=><p key={name}><strong>{name}{name===room.label?' (you)':''}</strong><br/><code>{room.pins[name]??'Waiting for key'}</code></p>)}</details><div className="live-tabs"><button onClick={()=>{setView('room');setReply(null);setDraft('');}}>Room chat</button><button onClick={()=>{setView('requests');setReply(null);setDraft('');}}>Private requests ({pending})</button></div></div><button className="leave" onClick={()=>run(async()=>{await api(`/rooms/${roomId}/leave`,{});generation.current++;currentDevice.current=null;lastSend.current=null;setRoomId('');setRoom(null);setPrivateMessages([]);setDraft('');setReply(null);setView('room');setPeer('');await list();})}>Leave room <LogOut size={16}/></button></header>
 {expired?<div className="empty-state"><h2>This room has expired.</h2><p>The server denies further reads and writes.</p></div>:view==='requests'?<div className="requests"><p className="section-note">Only the recipient can accept or decline a request. No private messages are available before acceptance.</p>{room.requests.length===0&&<div className="empty-chat">No private requests yet.</div>}{room.requests.map(q=><article className="request-card" key={q.guest}><span className="avatar">{q.guest.slice(-2)}</span><div><h3>{q.guest}</h3><p>{q.incoming?'Incoming request':'Outgoing request'}</p><span className={'status '+q.status}>{q.status}</span></div><div className="request-actions">{q.status==='pending'&&q.incoming&&<><button className="primary" disabled={busy} onClick={()=>action('requests/decision',{guest:q.guest,status:'accepted'})}>Accept</button><button className="outline" disabled={busy} onClick={()=>action('requests/decision',{guest:q.guest,status:'declined'})}>Decline</button></>}{q.status==='pending'&&!q.incoming&&<small>Waiting for the other account to decide.</small>}{q.status==='accepted'&&<button className="primary" onClick={()=>{setPeer(q.guest);setView('private');setPrivateMessages([]);setDraft('');setReply(null);}}>Open private chat</button>}<button className="text-button danger" disabled={busy} onClick={()=>action('block',{guest:q.guest})}>Block</button></div></article>)}</div>:<><div className="messages"><div className="chat-start"><span><Aperture size={23}/></span><h2>{view==='private'?'An invitation, accepted.':'A new conversation starts here.'}</h2><p>Real messages between test accounts. Compare key fingerprints with other guests through a trusted channel.</p></div>{messages.length===0&&<div className="empty-chat">No messages yet. Open another browser profile to join.</div>}{messages.map(m=><article className={`message ${m.mine?'mine':''}`} key={m.id}><span className="avatar">{m.guest.slice(-2)}</span><div className="message-content"><div className="message-meta"><strong>{m.guest}</strong>{m.mine&&<span>you</span>}<time>{new Date(m.created).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</time></div><div className="bubble">{m.reply_id&&<blockquote>{messages.find(x=>x.id===m.reply_id)?.body??'Earlier message no longer in view'}</blockquote>}<p>{m.body}</p></div><div className="message-actions"><button onClick={()=>setReply(m)}><Reply size={13}/>Reply</button>{!m.mine&&<><button disabled={busy} onClick={()=>action('requests',{guest:m.guest})}><MessageCircle size={13}/>Request private chat</button><button disabled={busy} onClick={()=>action('block',{guest:m.guest})}><Ban size={13}/>Block</button><button onClick={()=>setReport(m)}><Flag size={13}/>Report</button></>}</div></div></article>)}<div ref={bottom}/></div><form className="composer" onSubmit={send}>{reply&&<div className="reply-preview"><span>Reply to {reply.guest}: {reply.body.slice(0,70)}</span><button type="button" aria-label="Cancel reply" onClick={()=>setReply(null)}><X size={16}/></button></div>}<div className="compose-row"><textarea aria-label="Message" placeholder="A thought, a question, a hello…" maxLength={2000} value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();if(!busy)send(e);}}}/><button className="send" aria-label="Send message" disabled={busy||!draft.trim()}><Send size={20}/></button></div><div className="composer-caption"><span>End-to-end encrypted</span><span>{draft.length}/2000</span></div></form></>}
 </section><aside className="room-details"><div className="detail-title">IN THIS ROOM <Aperture size={18}/></div><div className="expiry"><strong>{expired?'Expired':`${Math.ceil((room.expires-now)/3600000)} hours remaining`}</strong></div><h3>You are {room.label}</h3><p className="detail-copy">Room-specific labels. No usernames are returned in room responses.</p><h3>Other room members</h3>{room.members.length===0&&<p className="detail-copy">Just you for now.</p>}{room.members.map(m=><div className="member-row" key={m.guest}><span>{m.guest}</span><button disabled={busy||expired} onClick={()=>action(m.blocked?'block':'requests',m.blocked?{guest:m.guest,unblock:true}:{guest:m.guest})}>{m.blocked?'Unblock':'Invite'}</button></div>)}<p className="detail-copy">Blocking hides their room messages for you and closes private requests across rooms. It is not a room-wide ban.</p><div className="detail-disclaimer"><Shield size={16}/>Test with fictional content. Report reasons and room membership are visible to the server.</div></aside></div>}
 {auth&&room&&<div className="mobile-members"><details><summary>Room members & blocked guests</summary>{room.members.map(m=><div className="member-row" key={m.guest}><span>{m.guest}</span><button disabled={busy||expired} onClick={()=>action(m.blocked?'block':'requests',m.blocked?{guest:m.guest,unblock:true}:{guest:m.guest})}>{m.blocked?'Unblock':'Invite'}</button></div>)}</details></div>}
 <dialog ref={reportDialog} aria-labelledby="report-title" onCancel={()=>setReport(null)}>{report&&<div className="report-form"><button className="icon-button" aria-label="Close report" onClick={()=>setReport(null)}><X/></button><h2 id="report-title">Save a report</h2><p>This stores a report in the server database. No moderator is connected or notified.</p><blockquote>{report.body}</blockquote><label htmlFor="local-reason">Reason</label><select id="local-reason" value={reason} onChange={e=>setReason(e.target.value)}><option>Harassment or bullying</option><option>Personal information</option><option>Spam or unwanted contact</option></select><button className="primary wide" disabled={busy} onClick={()=>run(async()=>{const result=await api(`/rooms/${roomId}/reports`,{messageId:report.id,reason});setReport(null);setNotice(result.note);})}>Save report</button></div>}</dialog>
 <Recovery key={String(auth)} authenticated={auth}/></main></div>;
}

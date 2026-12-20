import { hosting, allowed } from './hosting.mjs';
import {validDevice,validPacket} from './packets.mjs';
import express from 'express';
import { WebSocketServer } from 'ws';
import initSqlJs from 'sql.js';
import { randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { mkdirSync, readFileSync, existsSync, writeFileSync, renameSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { phraseError } from '../src/model.mjs';
import { purgeExpiredContent } from './retention.mjs';
import { installRecovery, issueRecovery, resetWithRecovery } from './recovery.mjs';

const config = hosting(process.env);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const databasePath = resolve(process.env.DB_PATH || resolve(root, 'data/veil-room.sqlite'));
mkdirSync(dirname(databasePath), { recursive: true });
const SQL = await initSqlJs();
const db = existsSync(databasePath) ? new SQL.Database(readFileSync(databasePath)) : new SQL.Database();
db.run(`PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, phrase_hash TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS members(room_id TEXT REFERENCES rooms(id), user_id TEXT REFERENCES users(id),label TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(room_id,user_id));
CREATE TABLE IF NOT EXISTS device_keys(room TEXT,label TEXT,box TEXT,signing TEXT,PRIMARY KEY(room,label));
CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY,room_id TEXT REFERENCES rooms(id),sender TEXT REFERENCES users(id),recipient TEXT,body TEXT NOT NULL,reply_id TEXT,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS requests(room_id TEXT REFERENCES rooms(id),sender TEXT REFERENCES users(id),target TEXT REFERENCES users(id),status TEXT NOT NULL,PRIMARY KEY(room_id,sender,target));
CREATE TABLE IF NOT EXISTS blocks(owner TEXT REFERENCES users(id),target TEXT REFERENCES users(id),PRIMARY KEY(owner,target));
CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY,owner TEXT REFERENCES users(id),message_id TEXT,reason TEXT,created INTEGER);
CREATE INDEX IF NOT EXISTS messages_room ON messages(room_id,created);`);
const save = () => { writeFileSync(databasePath + '.tmp', db.export()); renameSync(databasePath + '.tmp', databasePath); };
installRecovery(db);
purgeExpiredContent(db);
save();
const all = (sql, params = []) => { const stmt = db.prepare(sql); try { stmt.bind(params); const rows = []; while (stmt.step()) rows.push(stmt.getAsObject()); return rows; } finally { stmt.free(); } };
const one = (sql, params) => all(sql, params)[0];
const hash = value => createHash('sha256').update(value).digest('hex');
const fail = (res, code, error) => res.status(code).json({ error });
const cookieToken = req => (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith('veil_session='))?.slice(13);
const userFor = req => { const token = cookieToken(req); return token ? one('SELECT users.id FROM sessions JOIN users ON users.id=sessions.user_id WHERE token=? AND expires>?', [hash(token), Date.now()]) : null; };
const blocked = (a, b) => !!one('SELECT 1 FROM blocks WHERE (owner=? AND target=?) OR (owner=? AND target=?)', [a,b,b,a]);
const accepted = (room,a,b) => !!one("SELECT 1 FROM requests WHERE room_id=? AND status='accepted' AND ((sender=? AND target=?) OR (sender=? AND target=?))", [room,a,b,b,a]);
const app = express(); app.disable('x-powered-by');
app.use((req,res,next) => {
  const write = !['GET','HEAD'].includes(req.method);
  if (!allowed(config,req,write && config.hosted)) return fail(res,403,'Origin rejected.');
  if (config.hosted) {
    res.setHeader('Strict-Transport-Security','max-age=86400');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' wss://" + config.authority + "; frame-ancestors 'none'; base-uri 'none'; object-src 'none'");
    if (write && !req.is('application/json')) return fail(res,415,'JSON required.');
  }
  req.clientAddress = (config.hosted && req.headers['x-real-ip']) || req.socket.remoteAddress;
  next();
});
app.use(express.json({ limit: '32kb' }));
app.use((req,res,next) => { res.setHeader('X-Content-Type-Options','nosniff'); res.setHeader('Referrer-Policy','no-referrer'); if (req.path.startsWith('/api')) res.setHeader('Cache-Control','no-store'); next(); });
const buckets = new Map();
function rate(key, limit, window = 60000) { const now = Date.now(); const b = buckets.get(key); if (!b || b.until < now) { buckets.set(key, { n: 1, until: now + window }); return true; } return ++b.n <= limit; }
setInterval(() => { for (const [k,v] of buckets) if (v.until < Date.now()) buckets.delete(k); purgeExpiredContent(db); save(); },60000).unref();
app.get('/api/health', (_,res) => res.json({ mode:config.hosted?'hosted-prototype':'local-prototype', database:'sqlite', encryption:'client-envelope-v1' }));
function establish(res,id) { const token=randomBytes(32).toString('hex'); db.run('INSERT INTO sessions VALUES(?,?,?)',[hash(token),id,Date.now()+86400000]); save(); res.setHeader('Set-Cookie',`veil_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400${config.cookie}`); res.json({ authenticated:true }); }
for (const action of ['signup','login']) app.post(`/api/${action}`,(req,res) => {
  if (!rate('auth:'+req.clientAddress,20)) return fail(res,429,'Too many account attempts. Wait one minute.');
  const { username, password } = req.body;
  if (typeof username !== 'string' || !/^[a-zA-Z0-9_]{3,24}$/.test(username) || typeof password !== 'string' || password.length < 12 || password.length > 128) return fail(res,400,'Use a 3–24 character username (letters, digits, underscore) and a 12–128 character test password.');
  const normalized=username.toLowerCase(); const user=one('SELECT * FROM users WHERE username=?',[normalized]);
  if (action==='signup') { if(user) return fail(res,409,'That username is unavailable.'); const id=randomUUID(), salt=randomBytes(16).toString('hex'); db.run('INSERT INTO users VALUES(?,?,?,?)',[id,normalized,salt,scryptSync(password,salt,64).toString('hex')]); return establish(res,id); }
  const candidate=scryptSync(password,user?.salt || 'dummy-salt',64); if(!user || !timingSafeEqual(candidate,Buffer.from(user.hash,'hex'))) return fail(res,401,'Username or password is incorrect.'); establish(res,user.id);
});
app.post('/api/recover',(req,res)=>{if(!rate('recover:'+req.clientAddress,5))return fail(res,429,'Too many recovery attempts. Wait one minute.');if(!resetWithRecovery(db,req.body.username,req.body.code,req.body.password))return fail(res,400,'Recovery failed. Check your username, code, and new password length.');save();res.json({ok:true});});
app.post('/api/logout',(req,res) => { const token=cookieToken(req); if(token) db.run('DELETE FROM sessions WHERE token=?',[hash(token)]); save(); res.setHeader('Set-Cookie','veil_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'+config.cookie); res.json({ok:true}); });
app.use('/api',(req,res,next) => { const user=userFor(req); if(!user) return fail(res,401,'Sign in to continue.'); req.user=user.id; next(); });
app.get('/api/me',(req,res)=>res.json({authenticated:true}));
app.post('/api/recovery-code',(req,res)=>{if(!rate('recovery-code:'+req.user,5))return fail(res,429,'Too many attempts. Wait one minute.');const code=issueRecovery(db,req.user,req.body.password);if(!code)return fail(res,403,'Current password is incorrect.');save();res.json({code});});
function access(req,res,next) { const room=one('SELECT * FROM rooms WHERE id=?',[req.params.id]); const member=one('SELECT * FROM members WHERE room_id=? AND user_id=? AND active=1',[req.params.id,req.user]); if(!room || !member) return fail(res,403,'Room access denied.'); if(room.expires<=Date.now()) return fail(res,410,'This room has expired.'); req.room=room; req.member=member; next(); }
app.get('/api/rooms',(req,res)=>res.json(all('SELECT rooms.id,rooms.expires,members.label FROM rooms JOIN members ON members.room_id=rooms.id WHERE members.user_id=? AND members.active=1 AND rooms.expires>?',[req.user,Date.now()])));
function admit(res,room,user) { let member=one('SELECT * FROM members WHERE room_id=? AND user_id=?',[room.id,user]); if(!member) { const n=one('SELECT COUNT(*) AS n FROM members WHERE room_id=?',[room.id]).n+1; db.run('INSERT INTO members VALUES(?,?,?,1)',[room.id,user,`Guest ${String(n).padStart(2,'0')}`]); member={label:`Guest ${String(n).padStart(2,'0')}`}; } else db.run('UPDATE members SET active=1 WHERE room_id=? AND user_id=?',[room.id,user]); save(); res.json({id:room.id,expires:room.expires,label:member.label}); }
app.post('/api/rooms',(req,res)=>{ if(!rate('join:'+req.user,10))return fail(res,429,'Too many room attempts. Wait one minute.'); const {phrase,hours,create}=req.body; if(typeof phrase!=='string' || phraseError(phrase))return fail(res,400,typeof phrase==='string'?phraseError(phrase):'A complete phrase is required.'); let room=one('SELECT * FROM rooms WHERE phrase_hash=?',[hash(phrase)]); if(create){if(room)return fail(res,409,'Phrase unavailable. Choose another.'); if(![1,24,168].includes(hours))return fail(res,400,'Choose a supported expiry.'); room={id:randomUUID(),expires:Date.now()+hours*3600000}; db.run('INSERT INTO rooms VALUES(?,?,?)',[room.id,hash(phrase),room.expires]);} else if(!room || room.expires<=Date.now())return fail(res,404,'Room unavailable. Check the exact phrase or ask for a new one.'); const member=one('SELECT 1 FROM members WHERE room_id=? AND user_id=? AND active=1',[room.id,req.user]); if(!member && one('SELECT COUNT(*) AS n FROM members WHERE room_id=? AND active=1',[room.id]).n>=20)return fail(res,409,'This room is full.'); admit(res,room,req.user); });
app.use('/api/rooms/:id',access);
const peerId=(room,label)=>one('SELECT user_id FROM members WHERE room_id=? AND label=? AND active=1',[room,label])?.user_id;
function directory(room) {
  const rows = all('SELECT label,box,signing FROM device_keys WHERE room=?',[room]);
  return Object.fromEntries(rows.map(row => [row.label,{box:row.box,verify:row.signing}]));
}
app.post('/api/rooms/:id/keys',(req,res) => {
  const {label,box,verify} = req.body;
  if (label !== req.member.label || !validDevice(box,verify)) return fail(res,400,'Invalid device key.');
  const previous = directory(req.room.id)[label];
  if (previous && (previous.box !== box || previous.verify !== verify)) {
    return fail(res,409,'This room is already linked to another browser profile.');
  }
  if (!previous) {
    db.run('INSERT INTO device_keys VALUES(?,?,?,?)',[req.room.id,label,box,verify]);
    save();
    broadcast(req.room.id);
  }
  res.json({ok:true});
});
function visibleMessages(room,user,peer){ const viewer=one('SELECT label FROM members WHERE room_id=? AND user_id=?',[room,user]).label; const params=peer?[room,user,peer,peer,user]:[room]; return all(`SELECT messages.id,messages.body,messages.reply_id,messages.created,members.label AS guest,messages.sender FROM messages JOIN members ON members.room_id=messages.room_id AND members.user_id=messages.sender WHERE messages.room_id=? AND ${peer?'((sender=? AND recipient=?) OR (sender=? AND recipient=?))':'recipient IS NULL'} ORDER BY created DESC LIMIT 200`,params).reverse().filter(m=>!one('SELECT 1 FROM blocks WHERE owner=? AND target=?',[user,m.sender])).filter(m=>{
  try {
    const packet = JSON.parse(m.body);

    return packet.v === 1 && !!packet.keys?.[viewer] && !!packet.signature;
  } catch { return false; }
}).map(({sender,...m})=>({...m,mine:sender===user})); }
app.get('/api/rooms/:id/state',(req,res)=>{ const id=req.params.id; const members=all('SELECT label,user_id FROM members WHERE room_id=? AND active=1',[id]); const requests=all('SELECT * FROM requests WHERE room_id=? AND (sender=? OR target=?)',[id,req.user,req.user]).filter(q=>!blocked(q.sender,q.target)).map(q=>({guest:members.find(m=>m.user_id===(q.sender===req.user?q.target:q.sender))?.label,status:q.status,incoming:q.target===req.user})).filter(q=>q.guest); res.json({id,directory:directory(id),expires:req.room.expires,label:req.member.label,messages:visibleMessages(id,req.user),members:members.filter(m=>m.user_id!==req.user).map(m=>({guest:m.label,blocked:!!one('SELECT 1 FROM blocks WHERE owner=? AND target=?',[req.user,m.user_id])})),requests}); });
app.get('/api/rooms/:id/private/:label',(req,res)=>{const peer=peerId(req.params.id,req.params.label);if(!peer||blocked(req.user,peer)||!accepted(req.params.id,req.user,peer))return fail(res,403,'Private chat requires accepted consent.');res.json(visibleMessages(req.params.id,req.user,peer));});
app.post('/api/rooms/:id/messages',(req,res)=>{ const {body,peer,replyId,id}=req.body; if(typeof body!=='string')return fail(res,400,'Encrypted packet required.'); if(typeof id!=='string'||!/^[0-9a-f-]{36}$/.test(id))return fail(res,400,'A message ID is required.'); const recipient=peer?peerId(req.params.id,peer):null; if(peer&&(!recipient||blocked(req.user,recipient)||!accepted(req.params.id,req.user,recipient)))return fail(res,403,'Private chat requires accepted consent.'); const previous=one('SELECT * FROM messages WHERE id=?',[id]); if(previous){if(previous.sender!==req.user||previous.room_id!==req.params.id||previous.recipient!==recipient||previous.body!==body || previous.reply_id!==(replyId??null))return fail(res,409,'Message ID conflict.');return res.json({ok:true,id});}
  const active = all('SELECT label FROM members WHERE room_id=? AND active=1',[req.room.id]).map(row=>row.label);
  if (!validPacket(req,directory(req.room.id),active)) return fail(res,400,'Invalid encrypted message or changed membership. Refresh the room and retry.');
  if(!rate('send:'+req.user,30))return fail(res,429,'Sending too quickly. Wait one minute.'); if(replyId&&!visibleMessages(req.params.id,req.user,recipient).some(m=>m.id===replyId))return fail(res,400,'Reply is not in this conversation.'); db.run('INSERT INTO messages VALUES(?,?,?,?,?,?,?)',[id,req.params.id,req.user,recipient,body.trim(),replyId||null,Date.now()]);save();broadcast(req.params.id);res.json({ok:true,id}); });
app.post('/api/rooms/:id/requests',(req,res)=>{ const peer=peerId(req.params.id,req.body.guest); if(!peer||peer===req.user||blocked(req.user,peer))return fail(res,403,'Request unavailable.'); if(!rate('request:'+req.user,5))return fail(res,429,'Too many requests. Wait one minute.'); if(one('SELECT 1 FROM requests WHERE room_id=? AND ((sender=? AND target=?) OR (sender=? AND target=?))',[req.params.id,req.user,peer,peer,req.user]))return fail(res,409,'A request already exists.');db.run('INSERT INTO requests VALUES(?,?,?,?)',[req.params.id,req.user,peer,'pending']);save();broadcast(req.params.id);res.json({ok:true});});
app.post('/api/rooms/:id/requests/decision',(req,res)=>{const peer=peerId(req.params.id,req.body.guest);if(!peer||blocked(req.user,peer)||!['accepted','declined'].includes(req.body.status))return fail(res,400,'Invalid request decision.');const q=one("SELECT 1 FROM requests WHERE room_id=? AND sender=? AND target=? AND status='pending'",[req.params.id,peer,req.user]);if(!q)return fail(res,403,'Only the recipient can decide a pending request.');db.run('UPDATE requests SET status=? WHERE room_id=? AND sender=? AND target=?',[req.body.status,req.params.id,peer,req.user]);save();broadcast(req.params.id);res.json({ok:true});});
app.post('/api/rooms/:id/block',(req,res)=>{const peer=peerId(req.params.id,req.body.guest);if(!peer||peer===req.user)return fail(res,400,'Guest unavailable.');if(req.body.unblock)db.run('DELETE FROM blocks WHERE owner=? AND target=?',[req.user,peer]);else{db.run('INSERT OR IGNORE INTO blocks VALUES(?,?)',[req.user,peer]);db.run('DELETE FROM requests WHERE (sender=? AND target=?) OR (sender=? AND target=?)',[req.user,peer,peer,req.user]);}save();broadcast(req.params.id);res.json({ok:true});});
app.post('/api/rooms/:id/reports',(req,res)=>{const m=one('SELECT * FROM messages WHERE id=? AND room_id=?',[req.body.messageId,req.params.id]);if(!m||m.sender===req.user||(m.recipient&&m.recipient!==req.user))return fail(res,403,'Message unavailable for reporting.');if(typeof req.body.reason!=='string'||req.body.reason.length<3||req.body.reason.length>500)return fail(res,400,'Use a reason between 3 and 500 characters.');if(!rate('report:'+req.user,5))return fail(res,429,'Too many reports. Wait one minute.');db.run('INSERT INTO reports VALUES(?,?,?,?,?)',[randomUUID(),req.user,m.id,req.body.reason,Date.now()]);save();res.json({ok:true,note:'Saved to the server database. No moderation service is connected.'});});
app.post('/api/rooms/:id/leave',(req,res)=>{db.run('UPDATE members SET active=0 WHERE room_id=? AND user_id=?',[req.params.id,req.user]);save();broadcast(req.params.id);res.json({ok:true});});
app.use('/api',(_,res)=>fail(res,404,'Endpoint not found.'));
app.use(express.static(resolve(root,'dist')));
app.get('*',(_,res)=>res.sendFile(resolve(root,'dist/index.html')));
app.use((err,req,res,next)=>{ if(res.headersSent)return next(err); fail(res,err.status===400?400:500,err.status===400?'Invalid request body.':'Server error. Retry your request.'); });
const server=app.listen(Number(process.env.PORT||3001),config.host,()=>console.log(config.hosted ? 'Veil Room hosted server: '+config.origin : 'Veil Room local server: http://127.0.0.1:'+(process.env.PORT||3001)));
const wss=new WebSocketServer({noServer:true,maxPayload:1024});
server.on('upgrade',(req,socket,head)=>{let url;try{url=new URL(req.url,'http://localhost');}catch{socket.destroy();return;} const user=userFor(req), id=url.searchParams.get('room'); if(url.pathname!=='/live'||!user||!allowed(config,req,true)||!one('SELECT 1 FROM rooms JOIN members ON rooms.id=members.room_id WHERE rooms.id=? AND members.user_id=? AND members.active=1 AND rooms.expires>?',[id,user.id,Date.now()])){socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');socket.destroy();return;}wss.handleUpgrade(req,socket,head,ws=>{ws.room=id;ws.req=req;wss.emit('connection',ws,req);});});
function broadcast(room){for(const ws of wss.clients)if(ws.room===room&&ws.readyState===1){const user=userFor(ws.req);if(!user||!one('SELECT 1 FROM rooms JOIN members ON rooms.id=members.room_id WHERE rooms.id=? AND members.user_id=? AND members.active=1 AND rooms.expires>?',[room,user.id,Date.now()]))ws.close();else ws.send(JSON.stringify({type:'refresh'}));}}
// Notifications contain no message bodies; every refresh rechecks authorization.
setInterval(()=>{for(const room of new Set([...wss.clients].map(ws=>ws.room)))broadcast(room);},15000).unref();
function stop(){for(const ws of wss.clients)ws.terminate();wss.close();server.close(()=>{save();db.close();process.exit(0);});}
process.on('SIGINT',stop);process.on('SIGTERM',stop);


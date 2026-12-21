import {createChat} from './chat.mjs';
import { hosting, allowed } from './hosting.mjs';
import express from 'express';
import { WebSocketServer } from 'ws';
import initSqlJs from 'sql.js';
import { mkdirSync, readFileSync, existsSync, writeFileSync, renameSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const config = hosting(process.env);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const databasePath = resolve(process.env.DB_PATH || resolve(root, 'data/veil-room.sqlite'));
mkdirSync(dirname(databasePath), { recursive: true });
const SQL = await initSqlJs();
const db = existsSync(databasePath) ? new SQL.Database(readFileSync(databasePath)) : new SQL.Database();
const save = () => { writeFileSync(databasePath + '.tmp', db.export()); renameSync(databasePath + '.tmp', databasePath); };
const {app,userFor,one}=createChat({db,config,save,broadcast});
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


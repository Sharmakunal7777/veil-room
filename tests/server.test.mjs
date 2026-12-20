import {generateDevice,seal,unseal} from '../src/envelope.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {WebSocket} from 'ws';
import initSqlJs from 'sql.js';

for (const hosted of [false,true]) test((hosted?'HTTPS proxy':'local')+' full-stack authorization and persistence', {timeout:60000}, async t=>{
 const temp=await mkdtemp(join(tmpdir(),'veil-room-test-'));const dbPath=join(temp,'test.sqlite');const port=31000+Math.floor(Math.random()*15000),base=`http://127.0.0.1:${port}`;let server,ws;
 const publicOrigin=hosted?base.replace('http:', 'https:'):base;
 const proxyHeaders=hosted?{'X-Forwarded-Proto':'https'}:{};
 async function start(){server=spawn(process.execPath,['server/index.mjs'],{cwd:resolve('.'),env:{...process.env,IP:'127.0.0.1',PUBLIC_ORIGIN:hosted?publicOrigin:'',PORT:String(port),DB_PATH:dbPath},stdio:['ignore','pipe','pipe']});let output='';server.stderr.on('data',x=>output+=x);await new Promise((ok,no)=>{const timer=setTimeout(()=>no(new Error('Server startup timeout: '+output)),10000);server.stdout.on('data',x=>{if(String(x).includes(hosted?'hosted server':'local server')){clearTimeout(timer);ok();}});server.once('exit',code=>{clearTimeout(timer);no(new Error(`Server exited ${code}: ${output}`));});});}
 async function stop(){if(server&&server.exitCode===null){const done=once(server,'exit');server.kill();await done;}}
 async function call(path,body,cookie='',origin){const response=await fetch(base+'/api'+path,{method:body===undefined?'GET':'POST',headers:{...proxyHeaders,...(hosted?{Origin:publicOrigin}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...(cookie?{Cookie:cookie}:{}),...(origin?{Origin:origin}:{})},body:body===undefined?undefined:JSON.stringify(body)});if(hosted && response.headers.has('set-cookie')) assert.match(response.headers.get('set-cookie'),/; Secure/);return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};}
 try{await start();
 if(hosted) await t.test('HTTPS required, no missing write origin, correct API mode',async()=>{
   assert.equal((await fetch(base+'/api/health')).status,403);
   assert.equal((await call('/health')).data.mode,'hosted-prototype');
   assert.equal((await fetch(base+'/api/signup',{method:'POST',headers:proxyHeaders})).status,403);
 });
 let a,b,c,room,guestA,guestB,privateId;
 await t.test('accounts require no email and sessions reject anonymous access',async()=>{assert.equal((await call('/rooms')).status,401);a=(await call('/signup',{username:'test_alpha',password:'test-only-password-alpha'})).cookie;b=(await call('/signup',{username:'test_beta',password:'test-only-password-beta'})).cookie;c=(await call('/signup',{username:'test_gamma',password:'test-only-password-gamma'})).cookie;assert.ok(a&&b&&c);assert.equal((await call('/login',{username:'test_alpha',password:'wrong-test-password'})).status,401);assert.equal((await call('/signup',{username:'TEST_ALPHA',password:'different-test-password'})).status,409);});
 await t.test('exact phrase join and membership boundaries',async()=>{room=(await call('/rooms',{phrase:'a shared test room phrase',hours:24,create:true},a)).data;guestA=room.label;assert.equal((await call('/rooms',{phrase:'A shared test room phrase',create:false},b)).status,404);const join=await call('/rooms',{phrase:'a shared test room phrase',create:false},b);assert.equal(join.status,200);guestB=join.data.label;assert.notEqual(guestA,guestB);assert.equal((await call(`/rooms/${room.id}/state`,undefined,c)).status,403);assert.equal((await call(`/rooms/${room.id}/messages`,{id:randomUUID(),body:'unauthorized'},c)).status,403);});
 const alice=await generateDevice(), bob=await generateDevice();
 const baseRoom='/rooms/'+room.id;
 const stateFor=async cookie=>(await call(baseRoom+'/state',undefined,cookie)).data;
 await t.test('device registration, key continuity and plaintext rejection',async()=>{
   for(const [cookie,label,device] of [[a,guestA,alice],[b,guestB,bob]]) {
     assert.equal((await call(baseRoom+'/keys',{label,...device.publicKeys},cookie)).status,200);
   }
   assert.equal((await call(baseRoom+'/keys',{label:guestA,...bob.publicKeys},a)).status,409);
   assert.equal((await call(baseRoom+'/messages',{id:randomUUID(),body:'plaintext'},a)).status,400);
   const id=randomUUID();
   const packet=JSON.parse(await seal(alice,await stateFor(a),id,'test'));
   packet.signature=packet.signature.replace(/^./,x=>x==='A'?'B':'A');
   assert.equal((await call(baseRoom+'/messages',{id,body:JSON.stringify(packet)},a)).status,400);
 });
 await t.test('WebSocket authentication and real-time delivery',async()=>{const denied=new WebSocket(base.replace('http','ws')+'/live?room='+room.id,{headers:proxyHeaders,origin:publicOrigin});await new Promise((ok,no)=>{denied.on('unexpected-response',(_,res)=>{assert.equal(res.statusCode,403);res.resume();denied.terminate();ok();});denied.on('open',()=>no(new Error('Unauthorized socket opened')));denied.on('error',()=>{});});ws=new WebSocket(base.replace('http','ws')+'/live?room='+room.id,{headers:{...proxyHeaders,Cookie:b},origin:publicOrigin});await once(ws,'open');const update=once(ws,'message');const id=randomUUID();assert.equal((await call(`/rooms/${room.id}/messages`,{id,body:await seal(alice,await stateFor(a),id,'hello live room')},a)).status,200);assert.equal(JSON.parse(String((await update)[0])).type,'refresh');const state=(await call(`/rooms/${room.id}/state`,undefined,b)).data;assert.ok(!JSON.stringify(state).includes('hello live room'));assert.equal(await unseal(bob,state,state.messages[0]),'hello live room');assert.equal(await unseal(alice,await stateFor(a),state.messages[0]),'hello live room');assert.equal(JSON.stringify(state).includes('test_alpha'),false);assert.equal(JSON.stringify(state).includes('user_id'),false);});
 await t.test('replies and retry are idempotent; writes enforce origin and length',async()=>{const state=(await call(`/rooms/${room.id}/state`,undefined,a)).data;const id=randomUUID(),body={id,body:await seal(alice,state,id,'a reply','',state.messages[0].id),replyId:state.messages[0].id};await call(`/rooms/${room.id}/messages`,body,a);await call(`/rooms/${room.id}/messages`,body,a);const after=(await call(`/rooms/${room.id}/state`,undefined,b)).data;assert.equal(after.messages.length,2);assert.equal(after.messages[1].reply_id,state.messages[0].id);assert.equal((await call(`/rooms/${room.id}/messages`,{id:randomUUID(),body:'x'.repeat(2001)},a)).status,400);assert.equal((await call(`/rooms/${room.id}/messages`,{id:randomUUID(),body:'csrf'},a,'https://evil.invalid')).status,403);});
 await t.test('pending DM cannot be read or sent; only recipient accepts',async()=>{assert.equal((await call(`/rooms/${room.id}/requests`,{guest:guestB},a)).status,200);assert.equal((await call(`/rooms/${room.id}/private/${encodeURIComponent(guestB)}`,undefined,a)).status,403);assert.equal((await call(`/rooms/${room.id}/messages`,{id:randomUUID(),body:'not allowed',peer:guestB},a)).status,403);assert.equal((await call(`/rooms/${room.id}/requests/decision`,{guest:guestB,status:'accepted'},a)).status,403);assert.equal((await call(`/rooms/${room.id}/requests/decision`,{guest:guestA,status:'accepted'},b)).status,200);privateId=randomUUID();assert.equal((await call(`/rooms/${room.id}/messages`,{id:privateId,body:await seal(alice,await stateFor(a),privateId,'private test message',guestB),peer:guestB},a)).status,200);const row=(await call(baseRoom+'/private/'+encodeURIComponent(guestA),undefined,b)).data[0];
 assert.equal(await unseal(bob,await stateFor(b),row,guestA),'private test message');
 const bState=await stateFor(b); await assert.rejects(()=>unseal(bob,bState,row));
 const stored=await readFile(dbPath);
 for(const value of ['hello live room','a reply','private test message'])assert.ok(!stored.includes(Buffer.from(value)));assert.equal((await call(`/rooms/${room.id}/state`,undefined,b)).data.messages.length,2);});
 await t.test('membership changes reject stale sends and limit history', async()=>{
   const before=await stateFor(a);
   const id=randomUUID();
   const stale=await seal(alice,before,id,'stale roster');
   const join=await call('/rooms',{phrase:'a shared test room phrase',create:false},c);
   const third=await generateDevice();
   const label=join.data.label;
   assert.equal((await call(baseRoom+'/keys',{label,...third.publicKeys},c)).status,200);
   assert.equal((await call(baseRoom+'/messages',{id,body:stale},a)).status,400);
   const current=await stateFor(c);
   assert.deepEqual(current.messages,[]);
   await assert.rejects(()=>unseal(third,current,before.messages[0]));
   const joined=await stateFor(a);
   const roomText=await seal(alice,joined,id,'three guests');
   assert.equal((await call(baseRoom+'/messages',{id,body:roomText},a)).status,200);
   const received=(await stateFor(c)).messages[0];
   assert.equal(await unseal(third,current,received),'three guests');
   const privatePacket=await seal(alice,joined,randomUUID(),'for two',guestB);
   assert.deepEqual(Object.keys(JSON.parse(privatePacket).keys).sort(),[guestA,guestB].sort());
   assert.equal((await call(baseRoom+'/private/'+encodeURIComponent(guestA),undefined,c)).status,403);
   await call(baseRoom+'/leave',{},c);
   const nextId=randomUUID();
   const next=await seal(alice,await stateFor(a),nextId,'after departure');
   assert.equal((await call(baseRoom+'/messages',{id:nextId,body:next},a)).status,200);
   const last=(await stateFor(b)).messages.at(-1);
   assert.equal(await unseal(bob,await stateFor(b),last),'after departure');
   await assert.rejects(()=>unseal(third,current,last));
 });
 await t.test('blocking revokes DM access and reports persist locally',async()=>{assert.equal((await call(`/rooms/${room.id}/reports`,{messageId:privateId,reason:'Local test report'},b)).status,200);assert.equal((await call(`/rooms/${room.id}/block`,{guest:guestA},b)).status,200);assert.equal((await call(`/rooms/${room.id}/private/${encodeURIComponent(guestB)}`,undefined,a)).status,403);assert.equal((await call(`/rooms/${room.id}/requests`,{guest:guestB},a)).status,403);assert.equal((await call(`/rooms/${room.id}/state`,undefined,b)).data.messages.length,0);assert.equal((await call(`/rooms/${room.id}/block`,{guest:guestA,unblock:true},b)).status,200);assert.equal((await call(`/rooms/${room.id}/private/${encodeURIComponent(guestB)}`,undefined,a)).status,403);});
 await t.test('declined invitations keep private access closed',async()=>{assert.equal((await call(`/rooms/${room.id}/requests`,{guest:guestB},a)).status,200);assert.equal((await call(`/rooms/${room.id}/requests/decision`,{guest:guestA,status:'declined'},b)).status,200);assert.equal((await call(`/rooms/${room.id}/private/${encodeURIComponent(guestB)}`,undefined,a)).status,403);assert.equal((await call(`/rooms/${room.id}/messages`,{id:randomUUID(),body:'after decline',peer:guestB},a)).status,403);});
 await t.test('leaving denies access; account and message data survive restart',async()=>{await call(`/rooms/${room.id}/leave`,{},b);assert.equal((await call(`/rooms/${room.id}/state`,undefined,b)).status,403);ws.terminate();await stop();await start();assert.equal((await stateFor(a)).messages.length,4);const login=await call('/login',{username:'test_beta',password:'test-only-password-beta'});assert.equal(login.status,200);b=login.cookie;assert.equal((await call('/rooms',{phrase:'a shared test room phrase',create:false},b)).status,200);});
 await t.test('expiry denies reads, writes, and re-entry; passwords are not plaintext',async()=>{await stop();const SQL=await initSqlJs();const db=new SQL.Database(await readFile(dbPath));const user=db.exec('SELECT * FROM users')[0];assert.equal(JSON.stringify(user).includes('test-only-password-alpha'),false);assert.equal(db.exec('SELECT COUNT(*) FROM reports')[0].values[0][0],1);db.run('UPDATE rooms SET expires=? WHERE id=?',[Date.now()-1,room.id]);await writeFile(dbPath,db.export());db.close();await start();assert.equal((await call(`/rooms/${room.id}/state`,undefined,a)).status,410);assert.equal((await call(`/rooms/${room.id}/messages`,{id:randomUUID(),body:'expired'},a)).status,410);assert.equal((await call('/rooms',{phrase:'a shared test room phrase',create:false},a)).status,404);await call('/logout',{},a);assert.equal((await call('/rooms',undefined,a)).status,401);});
 }finally{ws?.terminate();await stop();await rm(temp,{recursive:true,force:true});}
});

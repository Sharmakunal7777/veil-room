import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'vite';
import {WebSocket} from 'ws';

test('Vite frontend proxy supports same-origin account writes and live upgrades',{timeout:30000},async()=>{
 const temp=await mkdtemp(join(tmpdir(),'veil-proxy-test-'));const port=16000+Math.floor(Math.random()*5000);let web,ws;
 const server=spawn(process.execPath,['server/index.mjs'],{env:{...process.env,PORT:String(port),DB_PATH:join(temp,'test.sqlite')},stdio:['ignore','pipe','pipe']});
 try {await new Promise((ok,no)=>{server.stdout.on('data',x=>{if(String(x).includes('local server'))ok();});server.once('exit',()=>no(new Error('API failed to start')));});
 web=await createServer({server:{host:'127.0.0.1',port:0,proxy:{'/api':{target:`http://127.0.0.1:${port}`,changeOrigin:false},'/live':{target:`ws://127.0.0.1:${port}`,ws:true,changeOrigin:false}}},logLevel:'silent'});await web.listen();const base=`http://127.0.0.1:${web.httpServer.address().port}`;
 assert.equal((await fetch(base)).status,200);
 const signup=await fetch(base+'/api/signup',{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({username:'proxy_tester',password:'local-only-proxy-test-password'})});assert.equal(signup.status,200);const cookie=signup.headers.get('set-cookie').split(';')[0];
 const response=await fetch(base+'/api/rooms',{method:'POST',headers:{'Content-Type':'application/json',Origin:base,Cookie:cookie},body:JSON.stringify({phrase:'local proxy room phrase',hours:1,create:true})});assert.equal(response.status,200);const room=await response.json();
 ws=new WebSocket(base.replace('http','ws')+'/live?room='+room.id,{headers:{Cookie:cookie},origin:base});await once(ws,'open');assert.equal(ws.readyState,1);
 }finally{ws?.terminate();await web?.close();const done=once(server,'exit');server.kill();await done;await rm(temp,{recursive:true,force:true});}
});

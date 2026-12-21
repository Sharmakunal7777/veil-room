import {get, put, BlobPreconditionFailedError} from '@vercel/blob';
import initSqlJs from 'sql.js';
import {readFileSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createChat} from '../server/chat.mjs';

const database = 'veil/state.bin';
const sql = initSqlJs({wasmBinary:readFileSync('node_modules/sql.js/dist/sql-wasm.wasm')});
const buckets = new Map();

export default async function handle(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  const fail = (status,error) => {
    res.removeHeader('Set-Cookie');
    res.statusCode = status;
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({error}));
  };
  const {host,origin}=req.headers;
  const url = new URL(req.url,'https://localhost');
  const endpoint = url.searchParams.get('endpoint') || url.pathname.slice(5);
  if (!host || !host.endsWith('.vercel.app') ||
      req.headers['x-forwarded-proto']!=='https' ||
      ((origin || req.method!=='GET') && origin!=='https://'+host))
    return fail(403,'Origin rejected.');
  if(!['GET','POST'].includes(req.method) || !/^[a-z0-9_\-/% .]+$/i.test(endpoint) || endpoint.includes('..'))
    return fail(400,'Invalid request.');
  if(req.method==='POST' && (!req.headers['content-type']?.startsWith('application/json') ||
      !req.body || Buffer.byteLength(JSON.stringify(req.body))>32768))
    return fail(400,'Expected a small JSON request.');
  req.url='/api/'+endpoint.replaceAll(' ','%20');
  let db;
  try {
    const SQL = await sql;
    const latest = await get(database,{access:'private',useCache:false});
    const etag = latest?.blob.etag.replace(/^W\//,'');
    db = latest ? new SQL.Database(gunzipSync(Buffer.from(await new Response(latest.stream).arrayBuffer()))) : new SQL.Database();
    let dirty=false;
    const config={hosted:true,origin:'https://'+host,authority:host,cookie:'; Secure'};
    const {app}=createChat({db,config,buckets,save:()=>{dirty=true},broadcast:()=>{},cloud:true});
    // Hold the response until the conditional write is durable.
    const value=await new Promise((resolve,reject)=>{
      res.json = value => {resolve(value);return res};
      app(req,res,err=>reject(err||new Error('Route missing')));
    });
    if(dirty && res.statusCode < 400){
      const bytes = gzipSync(db.export());
      if(bytes.byteLength>8000000)return fail(507,'Classroom storage limit reached.');
      await put(database,bytes,{access:'private',contentType:'application/octet-stream',allowOverwrite:!!etag,addRandomSuffix:false,...(etag?{ifMatch:etag}:{})});
    }
    res.setHeader('Content-Type','application/json; charset=utf-8');
    res.end(JSON.stringify(value));
  }catch(error){
    if(error instanceof BlobPreconditionFailedError)return fail(409,'Room changed. Please retry.');
    console.error('Veil storage or request error',error.name);
    return fail(503,'The chat service is unavailable. Please try again.');
  }finally{db?.close()}
}

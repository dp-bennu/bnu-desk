import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {submit,reopen,access} from '../lib/central/service.ts';
import {sheetSchema} from '../lib/central/model.ts';
import {seal,unseal} from '../lib/central/google.ts';
import {runJobs} from '../lib/central/jobs.ts';
import {renderFinalSheet} from '../lib/central/template.js';
const sqlite=new DatabaseSync(':memory:');
for(const path of fs.readdirSync('drizzle').filter(p=>p.endsWith('.sql')).sort())sqlite.exec(fs.readFileSync('drizzle/'+path,'utf8').replaceAll('--> statement-breakpoint',''));
const db={
 prepare(sql){return {args:[],bind(...args){this.args=args;return this},
  async first(){return sqlite.prepare(sql).get(...this.args)||null},
  async all(){return {results:sqlite.prepare(sql).all(...this.args)}},
  async run(){const r=sqlite.prepare(sql).run(...this.args);return {meta:{changes:Number(r.changes)}}},
  sync(){const r=sqlite.prepare(sql).run(...this.args);return {meta:{changes:Number(r.changes)}}}
 }},
 async batch(statements){sqlite.exec('BEGIN IMMEDIATE');try{const result=statements.map(s=>s.sync());sqlite.exec('COMMIT');return result}catch(e){sqlite.exec('ROLLBACK');throw e}}
};
sqlite.prepare("INSERT INTO account_plans VALUES('owner','user',?)").run(Date.now()+86400000);
const owner={userId:'owner',email:'owner@test.com',emailVerified:true};
const staff={userId:'staff',email:'staff@test.com',emailVerified:true};
const other={userId:'other',email:'other@test.com',emailVerified:true};
const tournament={version:1,title:'Giải kiểm thử',divisions:[{id:'d',name:'U18',teams:[{id:'a',name:'A'},{id:'b',name:'B'}],
 matches:[{id:'m1',a:'a',b:'b',stage:'group',score:null},{id:'m2',a:'a',b:'b',stage:'group',score:null}]}]};
sqlite.prepare('INSERT INTO tournaments VALUES(?,?,?,?,?,?)').run('tour','owner','Test',JSON.stringify(tournament),1,'now');
sqlite.prepare('INSERT INTO sheet_assignments VALUES(?,?,?,?,?,?)').run('assignment','tour','d','m1',staff.email,owner.userId);
const data=sheetSchema.parse({teamA:{name:'spoof',fouls:0,players:[]},teamB:{name:'spoof',fouls:0,players:[]},regScoreA:21,regScoreB:10});
const body=(match='m1',version=0,finalize=false)=>({tour:'tour',div:'d',match,expectedVersion:version,requestId:crypto.randomUUID(),finalize,data:structuredClone(data)});
await assert.rejects(()=>submit(db,other,body()),/phân công/);
await assert.rejects(()=>submit(db,{...staff,emailVerified:false},body()),/phân công/);
await assert.rejects(()=>submit(db,staff,body('m2')),/không được/);
await assert.rejects(()=>submit(db,staff,body('m1',0,true)),/thư mục/);
const draft=body();const first=await submit(db,staff,draft);assert.equal(first.version,1);
assert.equal(JSON.parse(sqlite.prepare('SELECT data FROM tournaments').get().data).divisions[0].matches[0].score,null);
assert.equal(sqlite.prepare('SELECT COUNT(*) c FROM drive_jobs').get().c,0);
assert.equal((await submit(db,staff,draft)).replayed,true);
await assert.rejects(()=>submit(db,staff,body()),/người khác/);
const env={DB:db,TOKEN_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64'),GOOGLE_CLIENT_ID:'id',GOOGLE_CLIENT_SECRET:'secret',CF_ACCOUNT_ID:'account',CF_BROWSER_TOKEN:'cf'};
const encrypted=await seal(env,'refresh','tour:owner');assert.notEqual(encrypted,'refresh');
assert.equal(await unseal(env,encrypted,'tour:owner'),'refresh');
await assert.rejects(()=>unseal(env,encrypted,'other:owner'));
sqlite.prepare('INSERT INTO drive_connections VALUES(?,?,?,?,?,?)').run('tour','owner',encrypted,'folder','Biên bản','now');
const [a,b]=await Promise.all([submit(db,staff,body('m1',1,true)),submit(db,owner,body('m2',0,true))]);
assert.equal(a.finalized,true);assert.equal(b.finalized,true);
const saved=JSON.parse(sqlite.prepare('SELECT data FROM tournaments').get().data);
assert.deepEqual(saved.divisions[0].matches.map(m=>m.score),[[21,10],[21,10]],'Different matches merge instead of overwriting');
assert.equal(sqlite.prepare('SELECT COUNT(*) c FROM drive_jobs').get().c,2);
await assert.rejects(()=>submit(db,staff,body('m1',2,true)),/đã chốt/);
await assert.rejects(()=>reopen(db,staff,'tour','d','m1'),/Chỉ BTC/);
await reopen(db,owner,'tour','d','m1');
assert.equal(sqlite.prepare("SELECT version FROM central_sheets WHERE match='m1'").get().version,3);
await submit(db,staff,body('m1',3,true));
assert.equal(sqlite.prepare('SELECT COUNT(*) c FROM drive_jobs').get().c,3,'Re-finalization preserves history as a new version');
const html=renderFinalSheet({...data,tournament:'<img src=x onerror=alert(1)>'});
assert.ok(html.includes('&lt;img'));assert.ok(!html.includes('<img src=x'));
const calls=[];let counter=0;const remoteFiles=new Set();let loseReply=true;
globalThis.fetch=async(url,options={})=>{
 calls.push([url,options]);
 if(url==='https://oauth2.googleapis.com/token')return Response.json({access_token:'access'});
 if(url.includes('generateIds'))return Response.json({ids:['file-'+(++counter)]});
 if(url.includes('browser-rendering/pdf')){
  const request=JSON.parse(options.body);assert.ok(!('url' in request));assert.equal(request.pdfOptions.format,'a4');
  return new Response('%PDF-1.4\ntest',{headers:{'Content-Type':'application/pdf'}});
 }
 if(url.includes('upload/drive/v3/files')){
  const content=await options.body.text();const id=JSON.parse(content.split('\r\n\r\n')[1].split('\r\n')[0]).id;
  if(remoteFiles.has(id))return new Response('',{status:409});remoteFiles.add(id);
  if(loseReply){loseReply=false;throw Error('lost reply')}
  return Response.json({id});
 }
 if(url.includes('/drive/v3/files/file-'))return Response.json({parents:['folder'],size:'100'});
 throw Error('Unexpected URL '+url);
};
await runJobs(env);
assert.equal(remoteFiles.size,3);
assert.equal(sqlite.prepare("SELECT COUNT(*) c FROM drive_jobs WHERE status='saved'").get().c,2);
sqlite.exec("UPDATE drive_jobs SET next_attempt=0 WHERE status='pending'");
await runJobs(env);
assert.equal(remoteFiles.size,3,'Retry does not duplicate a Drive file');
assert.equal(sqlite.prepare("SELECT COUNT(*) c FROM drive_jobs WHERE status='saved'").get().c,3);
const originalFetch=globalThis.fetch;
await reopen(db,owner,'tour','d','m1');await submit(db,staff,body('m1',5,true));
await Promise.all([runJobs(env),runJobs(env)]);
assert.equal(remoteFiles.size,4,'Concurrent workers claim each job once');
assert.equal(sqlite.prepare("SELECT COUNT(*) c FROM drive_jobs WHERE status='saved'").get().c,4);
console.log('PASS: verified-email assignment, ownership, drafts, CAS concurrency, duplicate requests, reopen/history, encrypted tokens, trusted PDF template, persistent retries and worker leases.');

// A free owner can finalize without a Drive folder; no cloud file is queued.
sqlite.prepare("UPDATE account_plans SET paid_until=0 WHERE user_id='owner'").run();
await reopen(db,owner,'tour','d','m2');
const freeVersion=sqlite.prepare("SELECT version FROM central_sheets WHERE match='m2'").get().version;
const beforeJobs=sqlite.prepare('SELECT COUNT(*) n FROM drive_jobs').get().n;
const freeRequest=body('m2',freeVersion,true);
const localResult=await submit(db,owner,freeRequest);
assert.equal(localResult.storage,'local');assert.equal(localResult.job,null);
assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM drive_jobs').get().n,beforeJobs);
assert.equal((await submit(db,owner,freeRequest)).storage,'local','Retry preserves local destination');
console.log('PASS free finalization and retry without Drive upload');

import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {DatabaseSync} from 'node:sqlite';
import * as permissions from '../lib/central/permissions.ts';
import * as service from '../lib/central/service.ts';
import * as model from '../lib/central/model.ts';
import * as google from '../lib/central/google.ts';
const sqlite=new DatabaseSync(':memory:');
for(const path of fs.readdirSync('drizzle').filter(p=>p.endsWith('.sql')).sort())sqlite.exec(fs.readFileSync('drizzle/'+path,'utf8'));
const db={prepare(sql){return {args:[],bind(...args){this.args=args;return this},
 async first(){return sqlite.prepare(sql).get(...this.args)||null},
 async all(){return {results:sqlite.prepare(sql).all(...this.args)}},
 async run(){return this.sync()},sync(){return {meta:{changes:Number(sqlite.prepare(sql).run(...this.args).changes)}}}
 }},async batch(list){sqlite.exec('BEGIN');try{const results=list.map(s=>s.sync());sqlite.exec('COMMIT');return results}catch(e){sqlite.exec('ROLLBACK');throw e}}};
const env={DB:db,GOOGLE_CLIENT_ID:'client',GOOGLE_CLIENT_SECRET:'secret',TOKEN_ENCRYPTION_KEY:Buffer.alloc(32,8).toString('base64'),PUBLIC_ORIGIN:'https://dtr.test',JOB_RUNNER_SECRET:'runner-secret'};
let user={userId:'owner',email:'owner@test.com',emailVerified:true};
sqlite.prepare('INSERT INTO tournaments VALUES(?,?,?,?,?,?)').run('tour','owner','Test',JSON.stringify({divisions:[]}),1,'now');
function load(path,deps){
 const code=ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const module={exports:{}};
 vm.runInNewContext(code,{exports:module.exports,module,require:n=>{if(n in deps)return deps[n];throw Error(n)},Response,URL,URLSearchParams,TextEncoder,crypto,console});
 return module.exports;
}
const shared=load('app/api/shared.ts',{'../provider-auth':{getProviderUser:async()=>user},'cloudflare:workers':{env}});
let ran=0;
const api=load('app/api/central/[...path]/route.ts',{
 'cloudflare:workers':{env},'../../shared':shared,
 '../../../../lib/central/permissions':permissions,
 '../../../../lib/central/service':service,'../../../../lib/central/model':model,
 '../../../../lib/central/google':google,'../../../../lib/central/jobs':{runJobs:async()=>ran++}
});
const req=(path,body,headers={})=>new Request('https://dtr.test/api/central/'+path,{
 method:body?'POST':'GET',headers:{origin:'https://dtr.test','x-dtr-request':'1','content-type':'application/json',...headers},
 ...(body?{body:JSON.stringify(body)}:{})
});
assert.equal((await api.POST(req('connect',{tour:'tour'},{origin:'https://evil.test'}))).status,403);
user=null;assert.equal((await api.GET(req('status?tour=tour'))).status,401);
user={userId:'other'};assert.equal((await api.POST(req('connect',{tour:'tour'}))).status,403);
user={userId:'owner'};
assert.equal((await api.POST(req('connect',{tour:'tour'}))).status,403,'Free owner cannot use Drive');
sqlite.prepare("INSERT INTO account_plans VALUES('owner','admin',0)").run();
const connected=await api.POST(req('connect',{tour:'tour'}));
assert.equal(connected.status,200,await connected.clone().text());
const result=await connected.json(),authUrl=new URL(result.url);
assert.equal(authUrl.hostname,'accounts.google.com');
assert.equal(authUrl.searchParams.get('access_type'),'offline');
assert.equal(authUrl.searchParams.get('code_challenge_method'),'S256');
assert.equal(authUrl.searchParams.get('redirect_uri'),'https://dtr.test/api/central/callback');
const cookie=connected.headers.get('set-cookie').split(';')[0],state=authUrl.searchParams.get('state');
assert.equal((await api.GET(req('callback?code=test&state='+state))).status,403,'Missing browser cookie rejected');
const fetchBefore=globalThis.fetch;
globalThis.fetch=async()=>Response.json({refresh_token:'offline-secret',access_token:'access',scope:'https://www.googleapis.com/auth/drive.file'});
const callback=await api.GET(req('callback?code=test&state='+state,null,{cookie}));
assert.equal(callback.status,303);
assert.equal(callback.headers.get('location'),'https://dtr.test/?driveConnected=1#/giai/tour');
const connection=sqlite.prepare('SELECT * FROM drive_connections').get();
assert.ok(!connection.token.includes('offline-secret'),'Refresh token encrypted');
assert.equal(await google.unseal(env,connection.token,'tour:owner'),'offline-secret');
assert.equal((await api.GET(req('callback?code=test&state='+state,null,{cookie}))).status,403,'OAuth state one-use');
const status=await (await api.GET(req('status?tour=tour'))).json();
assert.ok(!JSON.stringify(status).includes(connection.token),'Status cannot expose refresh token');
assert.equal((await api.POST(req('runner',{}))).status,403);
assert.equal((await api.POST(req('runner',{}, {authorization:'Bearer runner-secret'}))).status,200);
assert.equal(ran,1);
globalThis.fetch=fetchBefore;
console.log('PASS: API authentication, CSRF, owner-only OAuth, PKCE, browser-bound state, callback replay rejection, token redaction, protected scheduler.');

// Codes grant tournament-scoped operations and rotate/revoke previous memberships.
const team=load('app/api/team/route.ts',{'../shared':shared,'../../../lib/central/permissions':permissions,'../../../lib/central/google':google});
user={userId:'owner',email:'owner@test.com',emailVerified:true};
sqlite.prepare('UPDATE tournaments SET data=? WHERE id=?').run(JSON.stringify({divisions:[{id:'d',matches:[{id:'m'}]}]}),'tour');
const codeResponse=await api.POST(req('code',{tour:'tour'}));assert.equal(codeResponse.status,200);
const {code}=await codeResponse.json();
user={userId:'ctv',email:'ctv@test.com',emailVerified:true};
assert.equal((await team.POST(req('join',{action:'join',code}))).status,200);
assert.equal((await service.access(db,user,'tour')).assignments.length,1);
assert.equal((await api.POST(req('code',{tour:'tour'}))).status,403);
assert.equal((await api.POST(req('connect',{tour:'tour'}))).status,403);
assert.equal((await team.POST(req('plan',{action:'plan',userId:'supabase:00000000-0000-0000-0000-000000000000',paidUntil:Date.now()+86400000}))).status,403);
const live={scoreA:1,scoreB:0,foulsA:0,foulsB:0,secondsLeft:600,shotClockSec:12};
assert.equal((await api.POST(req('live',{tour:'tour',div:'d',match:'m',revision:0,data:live}))).status,200);
assert.equal((await api.POST(req('live',{tour:'tour',div:'d',match:'m',revision:0,data:live}))).status,409,'Concurrent stale scoreboard rejected');
assert.equal((await api.POST(req('live',{tour:'tour',div:'d',match:'other',revision:0,data:live}))).status,403);
user={userId:'owner',emailVerified:true};
assert.equal((await api.POST(req('code',{tour:'tour',revoke:true}))).status,200);
user={userId:'ctv',email:'ctv@test.com',emailVerified:true};
await assert.rejects(()=>service.access(db,user,'tour'),/phân công/);
assert.equal((await api.GET(req('live?tour=tour&div=d&match=m'))).status,403);
assert.equal((await team.POST(req('join',{action:'join',code}))).status,403);
for(let i=0;i<10;i++)await team.POST(req('join',{action:'join',code:'bad'}));
assert.equal((await team.POST(req('join',{action:'join',code:'bad'}))).status,429);
console.log('PASS paid gates, CTV codes, revocation, rate limit, scoped live scores and concurrent edits');

// Bootstrap requires both the hosting-configured email and provider verification.
sqlite.prepare('DELETE FROM account_plans').run();
await permissions.bootstrapAdmin(db,{userId:'attacker',email:'owner@test.com',emailVerified:false},'owner@test.com');
await permissions.bootstrapAdmin(db,{userId:'attacker',email:'other@test.com',emailVerified:true},'owner@test.com');
assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM account_plans').get().n,0);
await permissions.bootstrapAdmin(db,{userId:'trusted',email:'owner@test.com',emailVerified:true},'owner@test.com');
assert.equal((await permissions.entitlement(db,'trusted')).admin,true);
await permissions.bootstrapAdmin(db,{userId:'another',email:'owner@test.com',emailVerified:true},'owner@test.com');
assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM account_plans').get().n,1);
console.log('PASS deployment admin bootstrap requires verified identity and only bootstraps once');

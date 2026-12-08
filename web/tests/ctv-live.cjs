const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const tasks=[],values=new Map(),calls=[],warnings=[];
let reply={revision:4,data:{tournamentId:'tour',divId:'div',matchId:'m',scoreA:4,baskets:[]}},fail=false;
const context={TEST_MODE:false,cloudUser:{id:'ctv'},tournamentId:'tour',sbState:{},
 localStorage:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)},
 scoreboardMatchKey:(d,m,t)=>[t,d,m].join('/'),scoreJournalKey:(d,m)=>[d,m].join('/'),
 URLSearchParams,setInterval:f=>tasks.push(f),clearInterval(){},toast:m=>warnings.push(m),document:{getElementById:()=>null},
 isLiveDisplayRoute:()=>false,isScoresheetRoute:()=>false,
 api:async(p,o)=>{calls.push([p,o]);if(fail)throw Error('xung đột');return o?{revision:5}:reply}};
vm.createContext(context);vm.runInContext(fs.readFileSync('public/central-drive.js','utf8').split('const CTVLive=')[1].replace(/^/, 'const CTVLive=' )+';globalThis.bridge=CTVLive;',context);
(async()=>{
 await context.bridge.prepare('div','m');assert.equal(JSON.parse(values.get('tour/div/m')).scoreA,4);
 context.bridge.send({tournamentId:'tour',divId:'div',matchId:'other',scoreA:99});await tasks[0]();assert.equal(calls.length,1);
 context.bridge.send({tournamentId:'tour',divId:'div',matchId:'m',scoreA:5});
 context.bridge.send({tournamentId:'tour',divId:'div',matchId:'m',scoreA:6});await tasks[0]();
 const sent=JSON.parse(calls[1][1].body);assert.equal(sent.revision,4);assert.equal(sent.data.scoreA,6);
 fail=true;context.bridge.send({tournamentId:'tour',divId:'div',matchId:'m',scoreA:7});await tasks[0]();
 const count=calls.length;context.bridge.send({tournamentId:'tour',divId:'div',matchId:'m',scoreA:8});await tasks[0]();assert.equal(calls.length,count);assert.equal(warnings.length,1);
 assert.equal(context.sbState.timerRunning,false);
 console.log('PASS CTV relay: restore, match isolation, batched writes, revision and stop on conflict');
})().catch(e=>{console.error(e);process.exit(1)});

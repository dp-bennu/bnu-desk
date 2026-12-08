const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const nodes=new Map();const node=s=>{if(!nodes.has(s))nodes.set(s,{value:'',style:{},innerHTML:'',textContent:'',open:false,showModal(){this.open=true},close(){this.open=false},insertAdjacentHTML(_,v){this.innerHTML=v+this.innerHTML}});return nodes.get(s)};
const location={href:'https://dtr.test/',origin:'https://dtr.test',pathname:'/',hash:''};
const change=u=>{const p=new URL(u,location.href);Object.assign(location,{href:p.href,pathname:p.pathname,hash:p.hash})};
let stored=new Map(),server=new Map(),writes=0,fail=false;
const ctx=vm.createContext({console,URL,Date,JSON,Promise,crypto:require('node:crypto').webcrypto,TextEncoder,TextDecoder,setTimeout:()=>0,confirm:()=>true,location,history:{pushState:(_,__,u)=>change(u),replaceState:(_,__,u)=>change(u)},localStorage:{getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v)},sessionStorage:{getItem:()=>null},window:{addEventListener(){}},document:{querySelector:node,querySelectorAll:()=>[]},fetch:async(path,opt={})=>{
 if(fail)return {ok:false,json:async()=>({error:'Không có quyền truy cập'})};
 if(path==='/api/tournaments'&&opt.method==='POST'){const body=JSON.parse(opt.body);const data={version:1,title:body.title,privacy:body.privacy,venue:body.venue,divisions:[],tasks:[]};server.set('g-test',{data,revision:1});return {ok:true,json:async()=>({id:'g-test',data:structuredClone(data),revision:1})}}
 if(path==='/api/tournaments')return {ok:true,json:async()=>({tournaments:[...server].map(([id,v])=>({id,title:v.data.title}))})};
 const id=path.split('/').pop(),v=server.get(id);if(!v)return {ok:false,json:async()=>({error:'Không tìm thấy giải'})};
 if(opt.method==='PUT'){const b=JSON.parse(opt.body);assert.equal(b.revision,v.revision);v.data=b.data;v.revision++;writes++;}
 return {ok:true,json:async()=>({data:structuredClone(v.data),revision:v.revision,isOwner:true})};
}});
vm.runInContext(fs.readFileSync('public/engine.js','utf8'),ctx);
vm.runInContext(fs.readFileSync('public/app.js','utf8').replace('const TEST_MODE=true','const TEST_MODE=false').replace(/bootCloud\(\);\s*$/,''),ctx);
const run=s=>vm.runInContext(s,ctx);
(async()=>{
 run("cloudUser={name:'BTC A',id:'alice'};cloudReady=true;cloudLoading=false;render()");
 assert.match(node('#content').innerHTML,/Giải đấu của tôi/);assert.doesNotMatch(node('#content').innerHTML,/Hà Nội 2026/);
 node('#newTournamentName').value='Giải thực tế';node('#newTournamentVenue').value='Đan Phượng';node('#newTournamentPrivacy').value='private';await run('createTournament()');
 assert.equal(run('tournamentId'),'g-test');assert.equal(run('isOwner'),true);assert.match(node('#modalContent').innerHTML,/Thêm nội dung/);
 run("state.divisions=[{id:'open',name:'Nội dung tùy chọn',date:'2026-10-20',groupCount:2,slots:4,mode:'group',confirmed:true,teams:[],matches:[]}];selected='open'");
 for(let i=1;i<=8;i++){node('#tname').value='Đội '+i;node('#tcaptain').value='Lãnh đội '+i;run("submitTeam('')")}
 await run('saveQueue');assert.equal(server.get('g-test').data.divisions[0].teams.length,8);
 node('#groupCount').value='2';node('#slots').value='4';node('#mode').value='group';node('#confirmed').value='1';run('drawGroups();createFixtures()');await run('saveQueue');assert.equal(run('d().matches.length'),12);
 node('#sdate').value='2026-10-20';node('#stime').value='08:00';node('#sduration').value='20';node('#scourts').value='2';node('#srest').value='20';run('autoSchedule()');await run('saveQueue');assert.equal(run('d().matches.filter(m=>m.time).length'),12);
 run("state.title='Đổi tên đã lưu'");await run('save()');run("state.title='Bản chưa tải'");await run('loadTournamentRoute()');assert.equal(run('state.title'),'Đổi tên đã lưu');
 for(const p of ['overview','teams','groups','schedule','results','bracket','settings']){run(`go('${p}')`);assert.ok(node('#content').innerHTML.length>30)}
 run('ownerAuthorized=false;isOwner=false;toggleRole()');assert.equal(run('isOwner'),false);
 stored.set('btc_tournament_g-missing',JSON.stringify({title:'Local leak',divisions:[]}));change('https://dtr.test/#/giai/g-missing');fail=true;await run('loadTournamentRoute()');assert.equal(run('missingTournament'),true);assert.equal(run('isOwner'),false);assert.doesNotMatch(node('#content').innerHTML,/Local leak/);
 assert.ok(writes>=10);console.log('PASS: dashboard, create, custom division, 8 teams, fixtures, scheduling, queued persistence, reload, all screens, no role escalation/local fallback');
})().catch(e=>{console.error(e);process.exit(1)});

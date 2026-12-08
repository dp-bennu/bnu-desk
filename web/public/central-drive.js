/* Central online flow: CTV credentials authorize only assigned matches. */
const CentralDrive = (() => {
 let panel, refreshTimer, sending = false;
 const canWrite=(div,match)=>isOwner||(typeof isCTV!=='undefined'&&Boolean(isCTV))||(cloudAssignments||[]).some(a=>a.div===div&&a.match===match);
 const request=(path,body)=>api('/api/central/'+path,body?{method:'POST',body:JSON.stringify(body)}:{});
 const key=(tour,div,match)=>'dtr-central-pending:'+JSON.stringify([cloudUser?.id,tour,div,match]);
 const text=(message)=>{const el=document.getElementById('scoresheetDriveStatus');if(el)el.textContent=message;toast(message)};
 async function downloadLocal(div=scoresheetActiveDivId,match=scoresheetActiveMatchId,data=null){
  const m=state.divisions.find(d=>d.id===div)?.matches.find(m=>m.id===match);
  if(!data){if(!m?.centralFinalized)throw Error('Chốt biên bản trước khi tải.');data=m.scoresheet;}
  const blob=await ScoresheetDrive.pdf(generateScoresheetHtml(div,match,false,data,{isFinished:true,hasFifthPlayer:data.hasFifthPlayer}));
  const fileName=(typeof getScoresheetFileName==='function')?getScoresheetFileName(div,match,data):('Bien-ban-'+state.title+'-'+match).replace(/[\\/:*?"<>|]/g,'-')+'.pdf';
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=fileName;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
 }
 async function save(div,match,finalize){
  if(sending)return;
  if(!canWrite(div,match))return text('Bạn chưa được phân công trận này.');
  const tour=tournamentId,m=state.divisions.find(d=>d.id===div)?.matches.find(m=>m.id===match);
  if(!m)return;
  if(finalize&&!confirm(cloudStorage==='drive'?'Chốt biên bản và gửi về Lưu trữ biên bản của BTC?':'Chốt biên bản và tải PDF về máy này?'))return;
  const current=collectScoresheetFormData();
  const storageKey=key(tour,div,match);
  // Persist request identity and data before sending; manual retry replays the same submission.
  let pending;
  try{pending=JSON.parse(localStorage.getItem(storageKey)||'null')}catch{}
  if(pending&&!confirm('Có bản gửi trước chưa xác nhận. Gửi lại đúng bản đó để kiểm tra trạng thái?'))return;
  const body=pending||{tour,div,match,expectedVersion:m.centralVersion||0,requestId:crypto.randomUUID(),finalize,data:current};
  try{localStorage.setItem(storageKey,JSON.stringify(body))}catch{return text('Không giữ được bản chờ trên máy. Hãy xuất bản sao trước khi gửi.')}
  sending=true;pendingSaves++;text('Đang gửi biên bản về máy chủ…');
  try{
   const result=await request('submit',body);
   localStorage.removeItem(storageKey);
   m.centralVersion=result.version;m.centralFinalized=result.finalized;
   if(result.finalized){m.scoresheet={...body.data,isFinished:true};delete m.scoresheetDraft;
    const ot=body.data.otScoreA!==''&&body.data.otScoreA!=null;
    m.score=[Number(ot?body.data.otScoreA:body.data.regScoreA),Number(ot?body.data.otScoreB:body.data.regScoreB)];
   }else m.scoresheetDraft={...body.data,isFinished:false};
   if(tournamentId===tour){
    try{const latest=await api('/api/tournaments/'+encodeURIComponent(tour));
     state=latest.data;cloudRevision=latest.revision;cloudAssignments=latest.assignments||[];
    }catch{ /* Keep the old tournament revision so a later whole-state write conflicts safely. */ }
   }
   if(tournamentId===tour&&scoresheetActiveDivId===div&&scoresheetActiveMatchId===match){
    scoresheetIsFinished=result.finalized;refreshScoresheetRealtimePreview();
   }
   text(result.finalized?(result.storage==='drive'?'Máy chủ đã nhận biên bản · Đang chờ lưu Drive.':'Đã chốt biên bản · Đang tạo PDF để tải về máy.'):'Đã lưu nháp trên máy chủ.');
   if(result.finalized&&result.storage==='local'){
    try{await downloadLocal(div,match,body.data);text('Đã chốt biên bản và gửi lệnh tải PDF. Kiểm tra thư mục tải xuống.');}
    catch(e){text('Biên bản đã chốt nhưng chưa tải được PDF: '+e.message+' Dùng nút Tải PDF về máy để thử lại.');}
   }
  }catch(e){
   text('Chưa xác nhận đã gửi: '+e.message+' Bản gửi vẫn được giữ trên máy.');
  }finally{sending=false;pendingSaves--;}
 }
 function discardPending(){
  const k=key(tournamentId,scoresheetActiveDivId,scoresheetActiveMatchId);
  if(confirm('Bỏ yêu cầu chờ trên máy và tải bản hiện tại từ máy chủ? Các chỉnh sửa chưa gửi sẽ không được giữ.')){
   localStorage.removeItem(k);loadTournamentRoute();
  }
 }
 async function open(){
  if(!cloudUser)return authDialog();
  panel?.remove();clearInterval(refreshTimer);
  panel=document.createElement('div');panel.className='drive-settings-overlay';
  panel.innerHTML='<section class="drive-settings-panel" role="dialog" aria-modal="true"><h2>Lưu trữ biên bản & CTV</h2><div id="centralConfig"></div><div id="centralJobs"></div><button id="centralClose">Đóng</button><p id="centralMessage" role="status"></p></section>';
  document.body.appendChild(panel);
  const close=()=>{panel.remove();clearInterval(refreshTimer)};
  document.getElementById('centralClose').onclick=close;
  panel.onclick=e=>{if(e.target===panel)close()};
  await refresh();
  refreshTimer=setInterval(()=>{if(panel?.isConnected)refresh(false).catch(error);else clearInterval(refreshTimer)},10000);
 }
 function error(e){const el=document.getElementById('centralMessage');if(el)el.textContent=e.message||String(e);}
 function action(fn){return ()=>Promise.resolve().then(fn).catch(error)}
 async function refresh(config=true){
  const info=await request('status?tour='+encodeURIComponent(tournamentId));
  if(!panel?.isConnected)return;
  if(config){
   const root=document.getElementById('centralConfig');
   const options=state.divisions.flatMap(d=>d.matches.map(m=>'<option value="'+esc(JSON.stringify([d.id,m.id]))+'">'+esc(d.name+' · '+(d.teams.find(t=>t.id===m.a)?.name||'?')+' – '+(d.teams.find(t=>t.id===m.b)?.name||'?'))+'</option>')).join('');
   root.innerHTML=(!info.driveAllowed?'<p><strong>Gói miễn phí:</strong> biên bản PDF được tải về máy của người chốt. Drive dành cho admin và chủ giải có gói trả phí.</p>':'')+'<p>Nơi lưu chung: <strong>'+esc(info.folderName||'Chưa chọn thư mục')+'</strong></p>'+
    (!info.configured?'<p>Máy chủ chưa cấu hình Google OAuth. Chủ web cần hoàn thành bước triển khai.</p>':'')+
    (!info.rendererConfigured?'<p>Dịch vụ PDF máy chủ chưa được cấu hình.</p>':'')+
    (info.owner?'<div class="drive-settings-actions"><button id="centralConnect" '+(!info.driveAllowed?'disabled':'')+'>Kết nối Drive của BTC</button><button id="centralFolder" '+(!info.driveAllowed?'disabled':'')+'>Chọn thư mục chung</button></div>'+
     '<h3>Mã truy cập CTV</h3><p>CTV đăng nhập, chọn Nhập mã CTV và dán mã. Mã dùng cho toàn bộ trận của giải này. Đổi hoặc thu hồi mã sẽ ngắt quyền đã cấp bằng mã cũ.</p><button id="centralCode">Tạo / đổi mã CTV</button><button id="centralRevoke">Thu hồi mã CTV</button><p id="centralCodeResult" role="status"></p><h3>Phân công CTV theo email</h3><p>CTV tạo tài khoản, xác nhận email rồi mở cùng đường dẫn giải. Không cần tài khoản Google của BTC.</p>'+
     '<label>Trận đấu<select id="centralMatch">'+options+'</select></label><label>Email CTV<input id="centralEmail" type="email"></label><button id="centralAssign">Phân công</button><button id="centralReopen">Mở lại biên bản trận đã chọn</button>'+
     '<div id="centralAssignments">'+info.assignments.map((a,i)=>'<p>'+esc(a.email+' · '+a.div+' / '+a.match)+' <button data-remove="'+i+'">Thu hồi</button></p>').join('')+'</div>':'<p>Bạn được ghi biên bản các trận BTC đã phân công.</p>');
   if(info.owner){
    document.getElementById('centralCode').onclick=action(async()=>{
     if(!confirm('Tạo mã mới và thu hồi quyền vào bằng mã cũ?'))return;
     const r=await request('code',{tour:tournamentId});
     document.getElementById('centralCodeResult').textContent='Gửi mã này cho CTV: '+r.code;
    });
    document.getElementById('centralRevoke').onclick=action(async()=>{
     if(!confirm('Thu hồi quyền của tất cả CTV đã vào bằng mã?'))return;
     await request('code',{tour:tournamentId,revoke:true});await refresh();
    });
    document.getElementById('centralConnect').onclick=action(async()=>{const r=await request('connect',{tour:tournamentId});location.href=r.url});
    document.getElementById('centralFolder').onclick=action(chooseFolder);
    document.getElementById('centralAssign').onclick=action(async()=>{
     const [div,match]=JSON.parse(document.getElementById('centralMatch').value);
     await request('assign',{tour:tournamentId,div,match,email:document.getElementById('centralEmail').value});await refresh();
    });
    root.querySelectorAll('[data-remove]').forEach(btn=>btn.onclick=action(async()=>{
     const a=info.assignments[Number(btn.dataset.remove)];
     await request('assign',{tour:tournamentId,...a,remove:true});await refresh();
    }));
    document.getElementById('centralReopen').onclick=action(async()=>{
     const [div,match]=JSON.parse(document.getElementById('centralMatch').value);
     if(!confirm('Mở lại biên bản để chỉnh sửa? PDF cũ vẫn được giữ trong lịch sử.'))return;
     await request('reopen',{tour:tournamentId,div,match});await refresh();
    });
   }
  }
  const labels={pending:'Đang chờ tải lên',working:'Đang tạo PDF / lưu Drive',saved:'Đã lưu Drive',failed:'Lưu Drive thất bại'};
  document.getElementById('centralJobs').innerHTML='<h3>Biên bản đã gửi</h3>'+info.jobs.map((j,i)=>{
   const ids=j.sheet_id.split('/'),d=state.divisions.find(d=>d.id===ids[1]),m=d?.matches.find(m=>m.id===ids[2]);
   const name=m?(d.teams.find(t=>t.id===m.a)?.name||'?')+' – '+(d.teams.find(t=>t.id===m.b)?.name||'?'):j.sheet_id;
   return '<p><strong>'+esc(name)+'</strong> · v'+j.version+' · '+esc(labels[j.status]||j.status)+
    (j.error?'<br>'+esc(j.error):'')+(j.status==='saved'?' <button data-pdf="'+i+'">Xem PDF</button>':info.owner&&['failed','pending'].includes(j.status)?' <button data-retry="'+i+'">Thử lại</button>':'')+'</p>';
  }).join('')||'<p>Chưa có biên bản đã chốt.</p>';
  panel.querySelectorAll('[data-retry]').forEach(btn=>btn.onclick=action(async()=>{await request('retry',{tour:tournamentId,job:info.jobs[Number(btn.dataset.retry)].id});await refresh(false)}));
  panel.querySelectorAll('[data-pdf]').forEach(btn=>btn.onclick=action(async()=>{
   const response=await fetch('/api/central/pdf?tour='+encodeURIComponent(tournamentId)+'&job='+encodeURIComponent(info.jobs[Number(btn.dataset.pdf)].id),
    {headers:{Authorization:'Bearer '+providerToken}});
   if(!response.ok)throw Error('Không tải được PDF. BTC cần kiểm tra kết nối Drive.');
   const url=URL.createObjectURL(await response.blob()),a=document.createElement('a');a.href=url;a.download='bien-ban.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
  }));
 }
 async function chooseFolder(){
  const cfg=await request('picker',{tour:tournamentId});
  if(!globalThis.gapi)await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://apis.google.com/js/api.js';s.onload=resolve;s.onerror=()=>reject(Error('Không tải được Google Picker'));document.head.appendChild(s)});
  await new Promise((resolve,reject)=>gapi.load('picker',{callback:resolve,onerror:()=>reject(Error('Google Picker bị lỗi')),timeout:15000,ontimeout:()=>reject(Error('Google Picker hết thời gian chờ'))}));
  const view=new google.picker.DocsView(google.picker.ViewId.FOLDERS).setIncludeFolders(true).setSelectFolderEnabled(true).setMimeTypes('application/vnd.google-apps.folder');
  new google.picker.PickerBuilder().setDeveloperKey(cfg.key).setAppId(cfg.project).setOAuthToken(cfg.token).setOrigin(location.origin).addView(view)
   .setCallback(result=>{if(result.action===google.picker.Action.PICKED)action(async()=>{await request('folder',{tour:tournamentId,folder:result.docs[0].id});await refresh()})()}).build().setVisible(true);
 }
 return {open,save,canWrite,discardPending,downloadLocal};
})();

// Cross-device relay. One writer per match is protected by server revision checks.
const CTVLive=(()=>{
 let active=null,revision=0,pending=null,busy=false,blocked=false,polling=false,lastRead='';
 const path=(t,d,m)=>'live?'+new URLSearchParams(d&&m?{tour:t,div:d,match:m}:{tour:t});
 function cache(data,force=false){
  if(!data)return false;
  const dId=data.divId,mId=data.matchId,tId=data.tournamentId||tournamentId;
  if(!dId||!mId)return false;
  const matchKey=scoreboardMatchKey(dId,mId,tId);
  if(!force&&typeof localStorage!=='undefined'){
   try{
    const existing=JSON.parse(localStorage.getItem(matchKey)||'null');
    if(existing&&existing.timestamp&&data.timestamp&&existing.timestamp>data.timestamp){
     return false;
    }
   }catch(_){}
  }
  localStorage.setItem(matchKey,JSON.stringify(data));
  try{localStorage.setItem('fiba3x3_live_state',JSON.stringify(data));}catch(_){}
  if(tId===tournamentId&&Array.isArray(data.baskets)){
   if(data.baskets.length===0&&(Number(data.scoreA||0)>0||Number(data.scoreB||0)>0)&&!force){
    try{
     const curJ=JSON.parse(localStorage.getItem(scoreJournalKey(dId,mId))||'[]');
     if(Array.isArray(curJ)&&curJ.length>0)return true;
    }catch(_){}
   }
   localStorage.setItem(scoreJournalKey(dId,mId),JSON.stringify(data.baskets));
  }
  return true;
 }
 async function prepare(div,match){
  if(pending&&!busy&&!blocked)await flush();
  if(busy||pending)throw Error('Đang gửi điểm trận trước. Chờ một chút rồi mở lại.');
  const r=await api('/api/central/'+path(tournamentId,div,match));
  if(r.data)cache(r.data,true);
  else {localStorage.removeItem(scoreboardMatchKey(div,match,tournamentId));localStorage.removeItem(scoreJournalKey(div,match));}
  active=[tournamentId,div,match].join('/');revision=r.revision;blocked=false;
 }
 function send(data){if(blocked||active!==[data.tournamentId,data.divId,data.matchId].join('/'))return;pending=data;}
 async function flush(){
  if(busy||!pending||blocked)return;
  busy=true;const data=pending;pending=null;
  try{const r=await api('/api/central/live',{method:'POST',body:JSON.stringify({tour:data.tournamentId,div:data.divId,match:data.matchId,revision,data})});revision=r.revision;}
  catch(e){
   blocked=true;pending=null;
   clearInterval(sbState.timerInterval);clearInterval(sbState.shotClockInterval);clearInterval(sbState.timeoutInterval);
   sbState.timerRunning=false;sbState.shotClockRunning=false;
   toast('Điểm chưa được xác nhận trên máy chủ: '+e.message+' Đóng và mở lại bảng điểm để kiểm tra trước khi tiếp tục.');
   const host=document.getElementById('liveScoreboard');
   if(host){const warning=document.createElement('p');warning.setAttribute('role','alert');warning.style.cssText='position:fixed;top:0;left:0;right:0;z-index:99999;background:#9b1c1c;color:white;padding:16px';warning.textContent='ĐÃ DỪNG ĐỒNG BỘ: '+e.message+' Đóng và mở lại bảng điểm để nhận dữ liệu máy chủ.';host.prepend(warning);}
  }finally{busy=false;}
 }
 async function poll(){
  if(polling)return;
  const sbHost=document.getElementById('liveScoreboard');
  if(sbHost&&sbHost.style.display==='flex')return;
  const display=isLiveDisplayRoute();
  if(!display&&!isScoresheetRoute())return;
  if(!display&&!cloudUser)return;
  const p=display?getLiveDisplayTarget():{tournamentId,divId:scoresheetActiveDivId,matchId:scoresheetActiveMatchId,pinned:true};
  if(!p?.tournamentId)return;
  if((!display||p.pinned)&&(!p.divId||!p.matchId))return;
  polling=true;
  try{
   const reqDiv=(display&&!p.pinned)?'':p.divId;
   const reqMatch=(display&&!p.pinned)?'':p.matchId;
   const r=await api('/api/central/'+path(p.tournamentId,reqDiv,reqMatch));
   const actualDiv=r.data?.divId||p.divId||'';
   const actualMatch=r.data?.matchId||p.matchId||'';
   const signature=[p.tournamentId,actualDiv,actualMatch,r.revision,r.data?.timestamp||0].join('/');
   if(r.data&&signature!==lastRead){
    lastRead=signature;
    r.data.tournamentId=r.data.tournamentId||p.tournamentId;
    r.data.divId=actualDiv;
    r.data.matchId=actualMatch;
    if(cache(r.data)){
     updateLiveDisplayDOM(r.data);
     updateScoresheetLiveHUD(r.data);
    }
   }
  }catch(e){if(lastRead!=='error'){lastRead='error';if(!display)toast('Chưa nhận được điểm online: '+e.message)}}finally{polling=false;}
 }
 setInterval(flush,300);setInterval(poll,1000);
 return {prepare,send};
})();

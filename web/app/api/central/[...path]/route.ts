import {entitlement,requireDrive} from '../../../../lib/central/permissions';
import {env} from 'cloudflare:workers';
import {auth,json,readBody,sanitizeApiError,handleCorsPreflight} from '../../shared';
import {access,submit,reopen} from '../../../../lib/central/service';
import {liveSchema,identifier,normalizeEmail,sheetKey,assigned,HttpError} from '../../../../lib/central/model';
import {configured,origin,seal,sha,b64,tokenRequest,accessToken,drive,hashPassword,type CentralEnv} from '../../../../lib/central/google';
import {runJobs} from '../../../../lib/central/jobs';
export const dynamic='force-dynamic';
const E=env as CentralEnv;
const db=()=>env.DB!;
const route=(req:Request)=>new URL(req.url).pathname.split('/api/central/')[1]||'';
const cookie=(req:Request)=>req.headers.get('cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith('dtr_drive_oauth='))?.slice(16)||'';
async function handle(req:Request){
 const path=route(req),url=new URL(req.url);
 if(path==='runner'){
  if(req.method!=='POST'||!E.JOB_RUNNER_SECRET||req.headers.get('authorization')!=='Bearer '+E.JOB_RUNNER_SECRET)return json({error:'Không có quyền.'},403);
  await runJobs(E);return json({ok:true});
 }
 if(path==='callback'){
  const state=url.searchParams.get('state')||'';
  const oauth=await db().prepare('SELECT * FROM drive_oauth WHERE id=? AND expires>?').bind(state,Date.now()).first<any>();
  if(!oauth||!cookie(req)||await sha(cookie(req))!==oauth.cookie_hash)throw new HttpError('Phiên kết nối Google không hợp lệ hoặc hết hạn.',403);
  const consumed=await db().prepare('DELETE FROM drive_oauth WHERE id=? RETURNING id').bind(state).first();
  if(!consumed)throw new HttpError('Phiên kết nối đã được sử dụng.',403);
  if(url.searchParams.has('error'))throw new HttpError('Bạn đã hủy kết nối Google.');
  const code=url.searchParams.get('code');if(!code)throw new HttpError('Thiếu mã kết nối Google.');
  const result=await tokenRequest(E,{grant_type:'authorization_code',code,code_verifier:oauth.verifier,redirect_uri:origin(E)+'/api/central/callback'});
  if(!result.refresh_token)throw new HttpError('Google chưa cấp quyền lưu nền. Kết nối lại và đồng ý cấp quyền.');
  if(!String(result.scope||'').split(' ').includes('https://www.googleapis.com/auth/drive.file'))throw new HttpError('Chưa cấp quyền Google Drive.');
  const stillOwner=await db().prepare('SELECT id FROM tournaments WHERE id=? AND owner=?').bind(oauth.tour,oauth.owner).first();
  if(!stillOwner)throw new HttpError('Bạn không còn là chủ giải.',403);
  await requireDrive(db(),oauth.owner);
  const encrypted=await seal(E,result.refresh_token,oauth.tour+':'+oauth.owner);
  // A changed account must choose its destination explicitly; old jobs remain pinned to their original folder.
  await db().prepare("INSERT INTO drive_connections(tour,owner,token,folder,folder_name,updated_at) VALUES(?,?,?,'','',?) ON CONFLICT(tour) DO UPDATE SET owner=excluded.owner,token=excluded.token,folder='',folder_name='',updated_at=excluded.updated_at")
   .bind(oauth.tour,oauth.owner,encrypted,new Date().toISOString()).run();
  return new Response(null,{status:303,headers:{Location:origin(E)+'/?driveConnected=1#/giai/'+oauth.tour,'Set-Cookie':'dtr_drive_oauth=; Path=/api/central/callback; HttpOnly; SameSite=Lax; Max-Age=0','Cache-Control':'no-store'}});
 }
 if(path==='live'&&req.method==='GET'){
  const tour=identifier.parse(url.searchParams.get('tour')||'');
  const divParam=url.searchParams.get('div')||'',matchParam=url.searchParams.get('match')||'';
  const previous=(divParam&&matchParam)
   ?await db().prepare('SELECT * FROM live_match_state WHERE tour=? AND div=? AND match=?').bind(tour,identifier.parse(divParam),identifier.parse(matchParam)).first<any>()
   :await db().prepare('SELECT * FROM live_match_state WHERE tour=? ORDER BY updated_at DESC LIMIT 1').bind(tour).first<any>();
  return json({data:previous?JSON.parse(previous.data):null,revision:previous?.revision||0});
 }
 if(path==='rtmp-relay'){
  if((req.headers.get('Upgrade')||'').toLowerCase()!=='websocket')return json({error:'Yêu cầu kết nối WebSocket cho luồng RTMP/RTMPS.'},426);
  const a=await auth(req);
  let allowed=false;
  if(!a.error&&a.user){
   const ent=await entitlement(db(),a.user.userId);
   if(ent.driveAllowed)allowed=true;
  }
  if(!allowed){
   const tourParam=url.searchParams.get('tour')||'';
   if(tourParam){
    const tourRow=await db().prepare('SELECT owner FROM tournaments WHERE id=?').bind(tourParam).first<{owner:string}>();
    if(tourRow&&(await entitlement(db(),tourRow.owner)).driveAllowed&&!a.error&&a.user){allowed=true;}
   }
  }
  if(!allowed)return json({error:'Chức năng Livestream không dành cho tài khoản Miễn phí. Vui lòng nâng cấp Gói Trả phí (Pro).'},403);
  const rawRtmpUrl=String(url.searchParams.get('rtmpUrl')||'').trim();
  const m=/^(rtmps?):\/\/([^/:?#]+)(?::(\d+))?\/([^?#]*)/i.exec(rawRtmpUrl);
  if(!m)return json({error:'Địa chỉ máy chủ phát trực tiếp phải bắt đầu bằng rtmps:// hoặc rtmp://.'},400);
  const scheme=m[1].toLowerCase(),hostname=m[2].toLowerCase(),isTls=scheme==='rtmps',port=m[3]?parseInt(m[3],10):(isTls?443:1935);
  if(!Number.isInteger(port)||port<1||port>65535||hostname==='localhost'||hostname.endsWith('.local')||hostname.endsWith('.internal')||/^127\./.test(hostname)||/^10\./.test(hostname)||/^192\.168\./.test(hostname)||/^169\.254\./.test(hostname)||/^172\.(1[6-9]|2\d|3[01])\./.test(hostname)||/^0\./.test(hostname)||hostname.includes(':')){
   return json({error:'Máy chủ RTMP/RTMPS không hợp lệ hoặc không được phép.'},400);
  }
  const pair=new (globalThis as any).WebSocketPair();
  const clientWs=pair[0],serverWs=pair[1];
  serverWs.accept();
  try{serverWs.binaryType='arraybuffer';}catch{}
  const pendingChunks:Uint8Array[]=[];
  let writer:any=null,tcpSocket:any=null,closed=false,writeChain:Promise<void>=Promise.resolve();
  const safeSendJson=(obj:any)=>{if(closed)return;try{serverWs.send(JSON.stringify(obj));}catch{}};
  const enqueueWrite=(bytes:Uint8Array)=>{
   if(closed||!bytes||bytes.byteLength===0)return;
   if(!writer){if(pendingChunks.length<256)pendingChunks.push(bytes);return;}
   writeChain=writeChain.then(async()=>{
    if(closed||!writer)return;
    try{await writer.write(bytes);}catch(err:any){safeSendJson({type:'relay_error',message:String(err?.message||'RTMP write failed')});closed=true;try{serverWs.close(1011,'RTMP write error');}catch{}}
   });
  };
  serverWs.addEventListener('message',(ev:any)=>{
   if(closed)return;
   const d=ev.data;
   if(typeof d==='string'){try{const msg=JSON.parse(d);if(msg&&msg.type==='relay_ping')safeSendJson({type:'relay_pong',ts:msg.ts||Date.now()});}catch{}return;}
   if(d instanceof ArrayBuffer){enqueueWrite(new Uint8Array(d));return;}
   if(ArrayBuffer.isView(d)){enqueueWrite(new Uint8Array(d.buffer,d.byteOffset,d.byteLength));return;}
   if(d&&typeof d.arrayBuffer==='function'){
    writeChain=writeChain.then(async()=>{
     if(closed)return;
     try{const ab=await d.arrayBuffer();if(closed||ab.byteLength===0)return;const u8=new Uint8Array(ab);if(!writer){if(pendingChunks.length<256)pendingChunks.push(u8);}else{await writer.write(u8);}}
     catch(err:any){safeSendJson({type:'relay_error',message:String(err?.message||'RTMP binary read failed')});closed=true;try{serverWs.close(1011,'RTMP read error');}catch{}}
    });
   }
  });
  serverWs.addEventListener('close',()=>{closed=true;try{if(writer)writer.releaseLock();}catch{}try{if(tcpSocket)tcpSocket.close();}catch{}});
  (async()=>{
   try{
    const socketsMod:any=await import('cloudflare:sockets');
    tcpSocket=socketsMod.connect({hostname,port},{secureTransport:isTls?'on':'off',allowHalfOpen:false});
    await tcpSocket.opened;
    if(closed)return;
    writer=tcpSocket.writable.getWriter();
    safeSendJson({type:'relay_connected',hostname,port,isTls});
    while(pendingChunks.length>0&&!closed){enqueueWrite(pendingChunks.shift()!);}
    const reader=tcpSocket.readable.getReader();
    while(!closed){const {done,value}=await reader.read();if(done)break;if(value&&value.byteLength>0)serverWs.send(value);}
   }catch(err:any){const reason=String(err?.message||err||'Không kết nối được tới máy chủ RTMP/RTMPS');safeSendJson({type:'relay_error',message:reason});closed=true;try{serverWs.close(1011,reason.slice(0,120));}catch{}}
   finally{closed=true;try{if(tcpSocket)tcpSocket.close();}catch{}try{serverWs.close();}catch{}}
  })();
  return new Response(null,{status:101,webSocket:clientWs} as any);
 }
 const authorization=await auth(req,req.method!=='GET');
 if(authorization.error)return authorization.error;
 const user=authorization.user!;
 if(path==='submit'&&req.method==='POST')return json(await submit(db(),user,await readBody(req)));
 const body=req.method==='GET'?Object.fromEntries(url.searchParams):await readBody(req);
 const tour=identifier.parse(body.tour);
 const rights=await access(db(),user,tour);
 if(path==='status'&&req.method==='GET'){
  const connection=await db().prepare('SELECT folder,folder_name FROM drive_connections WHERE tour=?').bind(tour).first<any>();
  const sheets=(await db().prepare('SELECT id,div,match,version,finalized,updated_at FROM central_sheets WHERE tour=?').bind(tour).all<any>()).results;
  const jobs=(await db().prepare('SELECT id,sheet_id,version,status,error,file_id,created_at FROM drive_jobs WHERE tour=? ORDER BY created_at DESC LIMIT 200').bind(tour).all<any>()).results;
  const assignments=rights.owner?(await db().prepare('SELECT div,match,email FROM sheet_assignments WHERE tour=?').bind(tour).all<any>()).results:rights.assignments;
  return json({owner:rights.owner,configured:configured(E),rendererConfigured:!!(E.CF_ACCOUNT_ID&&E.CF_BROWSER_TOKEN),
   driveAllowed:(await entitlement(db(),rights.row.owner)).driveAllowed,connected:!!connection,folderName:connection?.folder_name||'',assignments,
   sheets:sheets.filter(s=>rights.owner||assigned(assignments,s.div,s.match)),
   jobs:jobs.filter(j=>rights.owner||assignments.some(a=>j.sheet_id===sheetKey(tour,a.div,a.match)))});
 }
 if(path==='sheet'&&req.method==='GET'){
  const div=identifier.parse(body.div),match=identifier.parse(body.match);
  if(!rights.owner&&!assigned(rights.assignments,div,match))throw new HttpError('Chưa được phân công.',403);
  const row=await db().prepare('SELECT data,version,finalized FROM central_sheets WHERE id=?').bind(sheetKey(tour,div,match)).first<any>();
  return json(row?{data:JSON.parse(row.data),version:row.version,finalized:!!row.finalized}:{version:0,finalized:false,data:null});
 }
 if(path==='pdf'&&req.method==='GET'){
  const job=await db().prepare("SELECT * FROM drive_jobs WHERE id=? AND tour=? AND status='saved'").bind(String(body.job),tour).first<any>();
  if(!job||(!rights.owner&&!rights.assignments.some(a=>sheetKey(tour,a.div,a.match)===job.sheet_id)))throw new HttpError('Không có quyền xem biên bản.',403);
  const conn=await db().prepare('SELECT * FROM drive_connections WHERE tour=?').bind(tour).first<any>();
  const res=await drive(await accessToken(E,conn),'drive/v3/files/'+encodeURIComponent(job.file_id)+'?alt=media&supportsAllDrives=true');
  return new Response(res.body,{headers:{'Content-Type':'application/pdf','Content-Disposition':'inline; filename="bien-ban.pdf"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }
 if(path==='live'){
  const div=identifier.parse(body.div),match=identifier.parse(body.match);
  if(!rights.owner&&!assigned(rights.assignments,div,match))throw new HttpError('Chưa được phân công.',403);
  if(!JSON.parse(rights.row.data).divisions.some((d:any)=>d.id===div&&d.matches.some((m:any)=>m.id===match)))throw new HttpError('Trận không tồn tại.',404);
  const previous=await db().prepare('SELECT * FROM live_match_state WHERE tour=? AND div=? AND match=?').bind(tour,div,match).first<any>();
  if(req.method==='GET')return json({data:previous?JSON.parse(previous.data):null,revision:previous?.revision||0});
  const locked=await db().prepare('SELECT finalized FROM central_sheets WHERE id=?').bind(sheetKey(tour,div,match)).first<any>();
  if(locked?.finalized)throw new HttpError('Biên bản đã chốt. BTC cần mở lại.',409);
  if(!Number.isInteger(body.revision)||body.revision<0)throw new HttpError('Phiên bản không hợp lệ.');
  const data:any=liveSchema.parse(body.data);
  if(!data||typeof data!=='object'||Array.isArray(data)||JSON.stringify(data).length>100000)throw new HttpError('Dữ liệu bảng điểm không hợp lệ.');
  for(const field of ['scoreA','scoreB','foulsA','foulsB','secondsLeft','shotClockSec'])if(typeof data[field]!=='number'||!Number.isFinite(data[field])||data[field]<0||data[field]>86400)throw new HttpError('Điểm hoặc đồng hồ không hợp lệ.');
  data.tournamentId=tour;data.divId=div;data.matchId=match;data.timestamp=Date.now();
  const result=await db().prepare(`INSERT INTO live_match_state(tour,div,match,data,revision,updated_at) SELECT ?,?,?,?,1,? WHERE ?=0 ON CONFLICT(tour,div,match) DO NOTHING`).bind(tour,div,match,JSON.stringify(data),Date.now(),body.revision).run();
  if(result.meta.changes)return json({revision:1});
  const updated=await db().prepare('UPDATE live_match_state SET data=?,revision=revision+1,updated_at=? WHERE tour=? AND div=? AND match=? AND revision=?').bind(JSON.stringify(data),Date.now(),tour,div,match,body.revision).run();
  if(!updated.meta.changes)throw new HttpError('Có người khác đang bấm điểm trận này. Tải lại để nhận bảng điểm mới nhất.',409);
  return json({revision:body.revision+1});
 }
 if(!rights.owner)throw new HttpError('Chỉ BTC được thay đổi cấu hình.',403);
 if(['connect','picker','folder','retry'].includes(path))await requireDrive(db(),user.userId);
 if(path==='code'&&req.method==='POST'){
  if(body.revoke){await db().prepare('UPDATE ctv_codes SET enabled=0,generation=generation+1 WHERE tour=?').bind(tour).run();return json({ok:true});}
  const code=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();
  await db().prepare('INSERT INTO ctv_codes(tour,code_hash,generation,enabled) VALUES(?,?,1,1) ON CONFLICT(tour) DO UPDATE SET code_hash=excluded.code_hash,generation=generation+1,enabled=1').bind(tour,await hashPassword(code)).run();
  return json({code:code.match(/.{4}/g)!.join('-')});
 }
 if(path==='connect'&&req.method==='POST'){
  if(!configured(E))throw new HttpError('Chủ web cần cấu hình Google OAuth và khóa mã hóa trên máy chủ.',503);
  const id=crypto.randomUUID(),verifier=b64(crypto.getRandomValues(new Uint8Array(32))),browser=b64(crypto.getRandomValues(new Uint8Array(32)));
  await db().batch([db().prepare('DELETE FROM drive_oauth WHERE expires<?').bind(Date.now()),
   db().prepare('INSERT INTO drive_oauth(id,tour,owner,verifier,cookie_hash,expires) VALUES(?,?,?,?,?,?)').bind(id,tour,user.userId,verifier,await sha(browser),Date.now()+600000)]);
  const params=new URLSearchParams({client_id:E.GOOGLE_CLIENT_ID!,redirect_uri:origin(E)+'/api/central/callback',response_type:'code',
   scope:'https://www.googleapis.com/auth/drive.file',access_type:'offline',prompt:'consent select_account',state:id,code_challenge:await sha(verifier),code_challenge_method:'S256'});
  const response=json({url:'https://accounts.google.com/o/oauth2/v2/auth?'+params});
  response.headers.set('Set-Cookie','dtr_drive_oauth='+browser+'; HttpOnly; SameSite=Lax; Path=/api/central/callback; Max-Age=600'+(url.protocol==='https:'?'; Secure':''));
  return response;
 }
 if(path==='picker'&&req.method==='POST'){
  if(!E.GOOGLE_API_KEY||!E.GOOGLE_PROJECT_NUMBER)throw new HttpError('Chưa cấu hình Google Picker trên máy chủ.',503);
  const conn=await db().prepare('SELECT * FROM drive_connections WHERE tour=?').bind(tour).first<any>();
  if(!conn)throw new HttpError('Kết nối Google Drive trước.');
  // Only BTC receives a short-lived access token to choose the shared destination; refresh tokens never leave the server.
  return json({token:await accessToken(E,conn),key:E.GOOGLE_API_KEY,project:E.GOOGLE_PROJECT_NUMBER});
 }
 if(path==='folder'&&req.method==='POST'){
  const folder=String(body.folder||'');if(!/^[\w-]{10,200}$/.test(folder))throw new HttpError('Mã thư mục không hợp lệ.');
  const conn=await db().prepare('SELECT * FROM drive_connections WHERE tour=?').bind(tour).first<any>();
  if(!conn)throw new HttpError('Kết nối Google Drive trước.');
  const info=await (await drive(await accessToken(E,conn),'drive/v3/files/'+folder+'?fields=id,name,mimeType,trashed,capabilities(canAddChildren)&supportsAllDrives=true')).json() as any;
  if(info.trashed||info.mimeType!=='application/vnd.google-apps.folder'||!info.capabilities?.canAddChildren)throw new HttpError('Không có quyền ghi vào thư mục.');
  await db().prepare('UPDATE drive_connections SET folder=?,folder_name=?,updated_at=? WHERE tour=? AND owner=?').bind(folder,info.name,new Date().toISOString(),tour,user.userId).run();
  return json({ok:true,name:info.name});
 }
 if(path==='assign'&&req.method==='POST'){
  const div=identifier.parse(body.div),match=identifier.parse(body.match),email=normalizeEmail(String(body.email||''));
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)throw new HttpError('Email không hợp lệ.');
  const data=JSON.parse(rights.row.data);
  if(!data.divisions.some((d:any)=>d.id===div&&d.matches.some((m:any)=>m.id===match)))throw new HttpError('Trận không tồn tại.');
  const id=await sha([tour,div,match,email].join('/'));
  if(body.remove)await db().prepare('DELETE FROM sheet_assignments WHERE id=?').bind(id).run();
  else await db().prepare('INSERT OR IGNORE INTO sheet_assignments(id,tour,div,match,email,created_by) VALUES(?,?,?,?,?,?)').bind(id,tour,div,match,email,user.userId).run();
  return json({ok:true});
 }
 if(path==='reopen'&&req.method==='POST')return json(await reopen(db(),user,tour,identifier.parse(body.div),identifier.parse(body.match)));
 if(path==='retry'&&req.method==='POST'){
  await db().prepare("UPDATE drive_jobs SET status='pending',attempts=0,next_attempt=0,error='' WHERE tour=? AND id=? AND status IN ('failed','pending')")
   .bind(tour,String(body.job||'')).run();return json({ok:true});
 }
 throw new HttpError('Không có chức năng này.',404);
}
export async function GET(req:Request){try{return await handle(req)}catch(e:any){return sanitizeApiError(e)}}
export const POST=GET;
export async function OPTIONS(req:Request){return handleCorsPreflight(req);}

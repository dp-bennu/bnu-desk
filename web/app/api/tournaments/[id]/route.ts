import {auth,getOptionalUser,getDB,json,readBody,validState,handleCorsPreflight} from '../../shared';
import {staffAssignments,entitlement} from '../../../../lib/central/permissions';
export const dynamic='force-dynamic';
export async function OPTIONS(req:Request){return handleCorsPreflight(req);}
const getId=(req:Request)=>{const segs=new URL(req.url).pathname.split('/').filter(Boolean);return segs[segs.length-1]||'';};
export async function GET(req:Request){
 const id=getId(req);
 if(!id||!/^[a-zA-Z0-9-]{1,80}$/.test(id))return json({error:'Mã giải không hợp lệ.'},400);
 const db=getDB(),user=await getOptionalUser(req);
 const row=await db.prepare('SELECT owner,data,revision FROM tournaments WHERE id=?').bind(id).first<{owner:string,data:string,revision:number}>();
 if(!row)return json({error:'Không tìm thấy giải hoặc giải chưa được công khai.'},404);
 let data:any;
 try{data=JSON.parse(row.data)}catch{return json({error:'Dữ liệu giải đấu không hợp lệ.'},500)}
 const isOwner=Boolean(user&&user.userId===row.owner);
 const assignments=await staffAssignments(db,user,id,data);
 const storage=(await entitlement(db,row.owner)).driveAllowed?'drive':'local';
 const central=(await db.prepare('SELECT div,match,version,finalized,data FROM central_sheets WHERE tour=?').bind(id).all<any>()).results;
 for(const record of central){
  const m=data.divisions?.find((d:any)=>d.id===record.div)?.matches?.find((m:any)=>m.id===record.match);
  if(m){m.centralVersion=record.version;m.centralFinalized=!!record.finalized;
   if(!record.finalized)m.scoresheetDraft={...JSON.parse(record.data),isFinished:false};
  }
 }

 if(!isOwner&&!assignments.length&&!['public','unlisted'].includes(data.privacy))return json({error:'Không tìm thấy giải hoặc giải chưa được công khai.'},404);
  if(isOwner)return json({data,revision:row.revision,isOwner,storage,assignments:[]});
 if(assignments.length){
  const sanitized={version:data.version,title:data.title,venue:data.venue,tournamentId:id,privacy:data.privacy,sport:data.sport,tasks:[],divisions:data.divisions.map((d:any)=>({...d,
   teams:d.teams.map((t:any)=>({id:t.id,name:t.name,group:t.group,players:assignments.some((a:any)=>a.div===d.id&&d.matches.some((m:any)=>m.id===a.match&&(m.a===t.id||m.b===t.id)))?t.players:undefined})),
   matches:d.matches.map((m:any)=>{const allowed=assignments.some((a:any)=>a.div===d.id&&a.match===m.id);
    const {scoresheet,scoresheetDraft,...rest}=m;return allowed?m:rest;})}))};
  return json({data:sanitized,revision:row.revision,isOwner:false,storage,assignments});
 }
 // Only competition data is exposed to spectators; never registration/contact/settings data.
 const divs=Array.isArray(data.divisions)?data.divisions:[];
 const visible={version:data.version||1,title:data.title||'',venue:data.venue||'',description:data.description||'',tournamentId:id,privacy:data.privacy||'public',sport:data.sport||'basketball_3x3',format:data.format||'two_stage',stageType:data.stageType||'two_stage',holdThirdPlaceMatch:Boolean(data.holdThirdPlaceMatch),divisions:divs.map((d:any)=>({id:d?.id||'',name:d?.name||'',date:d?.date||'',groupCount:d?.groupCount||1,slots:d?.slots||8,mode:d?.mode,confirmed:d?.confirmed,qualified:Array.isArray(d?.qualified)?d.qualified:[],seeds:Array.isArray(d?.seeds)?d.seeds:[],teams:(Array.isArray(d?.teams)?d.teams:[]).map((t:any)=>({id:t?.id||'',name:t?.name||'',group:t?.group||''})),matches:(Array.isArray(d?.matches)?d.matches:[]).map((m:any)=>({id:m?.id||'',a:m?.a||'',b:m?.b||'',stage:m?.stage||'group',round:m?.round||1,group:m?.group||'',score:m?.score,court:m?.court,time:m?.time,forfeit:m?.forfeit,aFrom:m?.aFrom,bFrom:m?.bFrom,aFromLoser:m?.aFromLoser,bFromLoser:m?.bFromLoser,isBronze:m?.isBronze}))})),tasks:[]};
 return json({data:visible,revision:row.revision,isOwner:false});
}
export async function PUT(req:Request){const id=getId(req);if(!id||!/^[a-zA-Z0-9-]{1,80}$/.test(id))return json({error:'Mã giải không hợp lệ.'},400);const a=await auth(req,true);if(a.error)return a.error;let body:any;try{body=await readBody(req);validState(body.data);if(!Number.isInteger(body.revision)||body.revision<1||body.revision>1000000000)throw Error()}catch(e){return json({error:e instanceof Error?e.message:'Dữ liệu không hợp lệ.'},400)}body.data.tournamentId=id;
 const locked=(await a.db!.prepare('SELECT div,match,data FROM central_sheets WHERE tour=? AND finalized=1').bind(id).all<any>()).results;
 for(const record of locked){
  const m=body.data.divisions.find((d:any)=>d.id===record.div)?.matches.find((m:any)=>m.id===record.match);
  const sheet=JSON.parse(record.data),ot=sheet.otScoreA!==''&&sheet.otScoreA!=null;
  const score=ot?[Number(sheet.otScoreA),Number(sheet.otScoreB)]:[Number(sheet.regScoreA),Number(sheet.regScoreB)];
  if(!m||JSON.stringify(m.score)!==JSON.stringify(score)||JSON.stringify(m.scoresheet)!==record.data)
   return json({error:'Biên bản đã chốt được bảo vệ. BTC cần mở lại trận trong Lưu trữ biên bản & CTV trước khi thay đổi hoặc xóa.'},409);
 }

 const r=await a.db!.prepare('UPDATE tournaments SET title=?,data=?,revision=revision+1,updated_at=? WHERE id=? AND owner=? AND revision=?').bind(body.data.title,JSON.stringify(body.data),new Date().toISOString(),id,a.user!.userId,body.revision).run();if(!r.meta.changes){const owned=await a.db!.prepare('SELECT id FROM tournaments WHERE id=? AND owner=?').bind(id,a.user!.userId).first();return owned?json({error:'Giải đã được cập nhật ở cửa sổ khác. Xuất bản sao hiện tại rồi tải lại để tránh ghi đè.'},409):json({error:'Không tìm thấy giải hoặc không có quyền sửa.'},404)}return json({revision:body.revision+1})}
export async function DELETE(req:Request){
 const id=getId(req);
 if(!id||!/^[a-zA-Z0-9-]{1,80}$/.test(id))return json({error:'Mã giải không hợp lệ.'},400,req);
 const a=await auth(req,true);if(a.error)return a.error;
 const db=a.db!;
 const row=await db.prepare('SELECT id,owner,title,data FROM tournaments WHERE id=?').bind(id).first<{id:string,owner:string,title:string,data:string}>();
 if(!row)return json({error:'Giải đấu không tồn tại.'},404,req);
 const ent=await entitlement(db,a.user!.userId);
 if(row.owner!==a.user!.userId&&!ent.admin)return json({error:'Bạn không có quyền xóa giải đấu này.'},403,req);
 try{
  const conn=await db.prepare('SELECT * FROM drive_connections WHERE tour=?').bind(id).first<any>();
  const jobs=(await db.prepare("SELECT DISTINCT file_id FROM drive_jobs WHERE tour=? AND file_id!=''").bind(id).all<any>()).results;
  if(conn?.token&&jobs.length){
   const [{accessToken,drive},{env}]=await Promise.all([import('../../../../lib/central/google'),import('cloudflare:workers')]);
   const tok=await accessToken(env as any,conn);
   for(const j of jobs){
    try{await drive(tok,'drive/v3/files/'+encodeURIComponent(j.file_id)+'?supportsAllDrives=true',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({trashed:true})});}catch{}
   }
  }
 }catch{}
 for(const sql of [
  'DELETE FROM tournaments WHERE id=?',
  'DELETE FROM ctv_codes WHERE tour=?',
  'DELETE FROM ctv_members WHERE tour=?',
  'DELETE FROM central_sheets WHERE tour=?',
  'DELETE FROM live_match_state WHERE tour=?',
  'DELETE FROM drive_connections WHERE tour=?',
  'DELETE FROM drive_jobs WHERE tour=?',
  'DELETE FROM drive_oauth WHERE tour=?',
  'DELETE FROM sheet_assignments WHERE tour=?'
 ]){
  try{await db.prepare(sql).bind(id).run();}catch{}
 }
 return json({ok:true},200,req);
}

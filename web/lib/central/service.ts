import {submissionSchema,finalTotals,sheetKey,normalizeEmail,assigned,HttpError} from './model.ts';
import {entitlement,staffAssignments} from './permissions.ts';
import Engine from './engine.js';
export async function access(db:D1Database,user:any,tour:string){
 const row=await db.prepare('SELECT * FROM tournaments WHERE id=?').bind(tour).first<any>();
 if(!row)throw new HttpError('Không tìm thấy giải.',404);
 const owner=row.owner===user.userId;
 const assignments=owner?[]:await staffAssignments(db,user,tour,JSON.parse(row.data));
 if(!owner&&!assignments.length)throw new HttpError('Bạn chưa được phân công trong giải này.',403);
 return {row,owner,assignments};
}
export async function submit(db:D1Database,user:any,input:unknown){
 const body=submissionSchema.parse(input),key=sheetKey(body.tour,body.div,body.match);
 const a=await access(db,user,body.tour);
 if(!a.owner&&!assigned(a.assignments,body.div,body.match))throw new HttpError('Bạn không được ghi biên bản trận này.',403);
 const replay=await db.prepare('SELECT * FROM sheet_history WHERE request_id=?').bind(body.requestId).first<any>();
 if(replay){
  if(replay.actor!==user.userId||replay.sheet_id!==key)throw new HttpError('Mã yêu cầu đã được sử dụng.',409);
  return {version:replay.version,finalized:!!replay.finalized,storage:(await db.prepare('SELECT id FROM drive_jobs WHERE id=?').bind(body.requestId).first())?'drive':'local',replayed:true};
 }
 for(let attempt=0;attempt<4;attempt++){
  const row=attempt?await db.prepare('SELECT * FROM tournaments WHERE id=?').bind(body.tour).first<any>():a.row;
  const state=JSON.parse(row.data),div=state.divisions.find((d:any)=>d.id===body.div),match=div?.matches.find((m:any)=>m.id===body.match);
  if(!match||!match.a||!match.b)throw new HttpError('Trận chưa đủ hai đội hoặc đã bị xóa.',400);
  const previous=await db.prepare('SELECT * FROM central_sheets WHERE id=?').bind(key).first<any>();
  if((previous?.version||0)!==body.expectedVersion)throw new HttpError('Biên bản đã được người khác cập nhật. Tải lại trước khi gửi.',409);
  if(previous?.finalized)throw new HttpError('Biên bản đã chốt. BTC phải mở lại trước khi chỉnh sửa.',409);
  const data=body.data;
  data.isFinished=body.finalize;
  data.tournament=state.title;data.division=div.name;
  data.teamA.name=div.teams.find((t:any)=>t.id===match.a)?.name||'Đội A';
  data.teamB.name=div.teams.find((t:any)=>t.id===match.b)?.name||'Đội B';
  if(body.finalize){
   const totals=finalTotals(data);
   // Reopening group results after knockouts have begun requires an explicit bracket review.
   if(match.stage==='group'&&match.score&&JSON.stringify(match.score)!==JSON.stringify(totals)&&div.matches.some((m:any)=>m.stage==='ko'&&m.score))
    throw new HttpError('BTC cần xử lý kết quả vòng loại trực tiếp trước khi thay đổi kết quả vòng bảng.',409);
   match.score=totals;match.scoresheet=data;delete match.scoresheetDraft;match.forfeit='';
   Engine.advance(div);
  }else match.scoresheetDraft=data;
  const now=new Date().toISOString(),version=body.expectedVersion+1,serialized=JSON.stringify(data);
  const driveAllowed=(await entitlement(db,row.owner)).driveAllowed;
  const connection=body.finalize&&driveAllowed?await db.prepare('SELECT * FROM drive_connections WHERE tour=? AND owner=?').bind(body.tour,row.owner).first<any>():null;
  if(body.finalize&&driveAllowed&&!connection?.folder)throw new HttpError('BTC chưa cấu hình thư mục Lưu trữ biên bản. Bạn vẫn có thể lưu nháp.',409);
  const statements=[
   db.prepare(`INSERT INTO central_sheets(id,tour,div,match,version,data,finalized,actor,request_id,updated_at)
    SELECT ?,?,?,?,?,?,?,?,?,? WHERE (SELECT revision FROM tournaments WHERE id=?)=?
    AND (EXISTS(SELECT 1 FROM tournaments WHERE id=? AND owner=?) OR EXISTS(SELECT 1 FROM sheet_assignments WHERE tour=? AND div=? AND match=? AND email=?) OR EXISTS(SELECT 1 FROM ctv_members cm JOIN ctv_codes cc ON cm.tour=cc.tour AND cm.generation=cc.generation WHERE cm.tour=? AND cm.user_id=? AND cc.enabled=1))
    ON CONFLICT(id) DO UPDATE SET version=excluded.version,data=excluded.data,finalized=excluded.finalized,actor=excluded.actor,request_id=excluded.request_id,updated_at=excluded.updated_at WHERE central_sheets.version=?`)
    .bind(key,body.tour,body.div,body.match,version,serialized,Number(body.finalize),user.userId,body.requestId,now,body.tour,row.revision,body.tour,user.userId,body.tour,body.div,body.match,user.emailVerified?normalizeEmail(user.email||''):'',body.tour,user.emailVerified?user.userId:'',body.expectedVersion),
   db.prepare(`INSERT INTO sheet_history(request_id,sheet_id,version,actor,data,finalized,created_at)
    SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM central_sheets WHERE id=? AND request_id=?)`)
    .bind(body.requestId,key,version,user.userId,serialized,Number(body.finalize),now,key,body.requestId),
   db.prepare('UPDATE tournaments SET data=?,revision=revision+1,updated_at=? WHERE id=? AND revision=? AND EXISTS(SELECT 1 FROM central_sheets WHERE id=? AND request_id=?)')
    .bind(JSON.stringify(state),now,body.tour,row.revision,key,body.requestId)
  ];
  if(body.finalize&&driveAllowed)statements.push(db.prepare(`INSERT INTO drive_jobs(id,tour,sheet_id,version,data,status,folder,owner,created_at)
   SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM central_sheets WHERE id=? AND request_id=?)`)
   .bind(body.requestId,body.tour,key,version,serialized,'pending',connection.folder,row.owner,now,key,body.requestId));
  let results;
  try { results=await db.batch(statements); }
  catch(e){
   const done=await db.prepare('SELECT * FROM sheet_history WHERE request_id=?').bind(body.requestId).first<any>();
   if(done&&done.actor===user.userId&&done.sheet_id===key)return {version:done.version,finalized:!!done.finalized,storage:(await db.prepare('SELECT id FROM drive_jobs WHERE id=?').bind(body.requestId).first())?'drive':'local',replayed:true};
   throw e;
  }
  if(results[0].meta.changes)return {version,finalized:body.finalize,revision:row.revision+1,storage:driveAllowed?'drive':'local',job:body.finalize&&driveAllowed?body.requestId:null};
 }
 throw new HttpError('Giải đang được cập nhật ở máy khác. Bấm gửi lại.',409);
}
export async function reopen(db:D1Database,user:any,tour:string,div:string,match:string){
 const a=await access(db,user,tour);if(!a.owner)throw new HttpError('Chỉ BTC được mở lại.',403);
 const id=sheetKey(tour,div,match),request=crypto.randomUUID(),now=new Date().toISOString();
 await db.batch([
  db.prepare('UPDATE central_sheets SET finalized=0,version=version+1,request_id=?,actor=?,updated_at=? WHERE id=? AND finalized=1').bind(request,user.userId,now,id),
  db.prepare('INSERT INTO sheet_history(request_id,sheet_id,version,actor,data,finalized,created_at) SELECT ?,id,version,?,data,0,? FROM central_sheets WHERE id=? AND request_id=?')
   .bind(request,user.userId,now,id,request)
 ]);
 return {ok:true};
}

import {auth,json,readBody,handleCorsPreflight} from '../shared';
import {entitlement} from '../../../lib/central/permissions';
import {sha,verifyPassword,hashPassword} from '../../../lib/central/google';
export const dynamic='force-dynamic';
export async function OPTIONS(req:Request){return handleCorsPreflight(req);}
export async function POST(req:Request){
 const a=await auth(req,true);if(a.error)return a.error;
 const db=a.db!,user=a.user!;
 try{
  const body=await readBody(req);
  if(body.action==='plan'){
   if(!(await entitlement(db,user.userId)).admin)return json({error:'Chỉ admin hệ thống được cấp gói.'},403);
   if(typeof body.userId!=='string'||!/^supabase:[a-f0-9-]{36}$/.test(body.userId)||!Number.isSafeInteger(body.paidUntil)||body.paidUntil<0)return json({error:'ID tài khoản hoặc hạn gói không hợp lệ.'},400);
   // This endpoint can grant/revoke paid access, never admin privileges.
   await db.prepare("INSERT INTO account_plans(user_id,role,paid_until) VALUES(?,'user',?) ON CONFLICT(user_id) DO UPDATE SET paid_until=excluded.paid_until").bind(body.userId,body.paidUntil).run();
   return json({ok:true});
  }
  if(body.action!=='join')return json({error:'Không có chức năng này.'},404);
  if(!user.emailVerified)return json({error:'Xác nhận email trước khi nhập mã CTV.'},403);
  const now=Date.now();
  const attempt=await db.prepare(`INSERT INTO ctv_attempts(user_id,window_start,attempts) VALUES(?,?,1) ON CONFLICT(user_id) DO UPDATE SET window_start=CASE WHEN window_start<? THEN excluded.window_start ELSE window_start END, attempts=CASE WHEN window_start<? THEN 1 ELSE attempts+1 END RETURNING attempts`).bind(user.userId,now,now-900000,now-900000).first<any>();
  if(attempt.attempts>10)return json({error:'Đã thử quá nhiều lần. Chờ 15 phút rồi nhập lại.'},429);
  const code=String(body.code||'').trim().toUpperCase().replaceAll('-','');
  if(!/^[A-F0-9]{32}$/.test(code))return json({error:'Mã CTV không hợp lệ hoặc đã bị thu hồi.'},403);
  const activeCodes=(await db.prepare('SELECT tour,code_hash,generation FROM ctv_codes WHERE enabled=1').all<any>()).results||[];
  let row:any=null;
  for(const c of activeCodes){
   if(await verifyPassword(code,c.code_hash)){
    row=c;
    if(!c.code_hash.startsWith('$2')){
     try{await db.prepare('UPDATE ctv_codes SET code_hash=? WHERE tour=? AND generation=?').bind(await hashPassword(code),c.tour,c.generation).run()}catch{}
    }
    break;
   }
  }
  if(!row)return json({error:'Mã CTV không hợp lệ hoặc đã bị thu hồi.'},403);
  await db.prepare('INSERT INTO ctv_members(tour,user_id,generation) SELECT tour,?,generation FROM ctv_codes WHERE tour=? AND generation=? AND enabled=1 ON CONFLICT(tour,user_id) DO UPDATE SET generation=excluded.generation').bind(user.userId,row.tour,row.generation).run();
  return json({tour:row.tour});
 }catch{return json({error:'Không xử lý được yêu cầu. Kiểm tra dữ liệu và thử lại.'},400)}
}

import {HttpError} from './model.ts';
export async function entitlement(db:D1Database,userId:string){
 const row=await db.prepare('SELECT role,paid_until FROM account_plans WHERE user_id=?').bind(userId).first<any>();
 const admin=row?.role==='admin',paid=Number(row?.paid_until||0)>Date.now();
 return {admin,paid,driveAllowed:admin||paid,paidUntil:row?.paid_until||0};
}
export async function requireDrive(db:D1Database,userId:string){
 if(!(await entitlement(db,userId)).driveAllowed)throw new HttpError('Lưu Drive chỉ dành cho admin hoặc chủ giải có gói trả phí còn hạn.',403);
}
export async function staffAssignments(db:D1Database,user:any,tour:string,data:any):Promise<Array<{div:string,match:string}>>{
 if(!user?.emailVerified)return [];
 const member=await db.prepare('SELECT 1 FROM ctv_members m JOIN ctv_codes c ON c.tour=m.tour AND c.generation=m.generation WHERE m.tour=? AND m.user_id=? AND c.enabled=1').bind(tour,user.userId).first();
 if(member)return data.divisions.flatMap((d:any)=>d.matches.map((m:any)=>({div:d.id,match:m.id})));
 return (await db.prepare('SELECT div,match FROM sheet_assignments WHERE tour=? AND email=?').bind(tour,user.email.trim().toLowerCase()).all<any>()).results;
}

// Deployment-only bootstrap: the email is set by the hosting account owner, never by a client.
export async function bootstrapAdmin(db:D1Database,user:any,trustedEmail?:string){
 if(!trustedEmail||!user?.emailVerified||typeof user.email!=='string'||user.email.trim().toLowerCase()!==trustedEmail.trim().toLowerCase())return;
 await db.prepare("INSERT INTO account_plans(user_id,role,paid_until) SELECT ?,'admin',0 WHERE NOT EXISTS(SELECT 1 FROM account_plans WHERE role='admin') ON CONFLICT(user_id) DO UPDATE SET role='admin'").bind(user.userId).run();
}

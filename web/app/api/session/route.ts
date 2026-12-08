import {authConfig,getProviderUser,revokeToken} from '../../provider-auth';
import {env} from 'cloudflare:workers';
import {entitlement,bootstrapAdmin} from '../../../lib/central/permissions';
import {json,readBody,handleCorsPreflight} from '../shared';
import {getClientIp,checkLoginRateLimit,recordFailedLogin,resetLoginRateLimit} from '../../../lib/rate-limiter';
export const dynamic='force-dynamic';
export async function OPTIONS(req:Request){return handleCorsPreflight(req);}
export async function GET(req:Request){
 try{
  const config=authConfig();
  if(!config)return json({configured:false,user:null});
  const u=await getProviderUser(req);
  if(u)await bootstrapAdmin(env.DB!,u,env.BOOTSTRAP_ADMIN_EMAIL);
  return json({configured:true,config,user:u?{id:u.userId,name:u.displayName,...await entitlement(env.DB!,u.userId)}:null});
 }catch(e){
  return json({configured:false,error:'Cấu hình xác thực không hợp lệ hoặc máy chủ gặp sự cố.'},500);
 }
}

export async function POST(req:Request){
 try{
  const body=await readBody(req) as any;
  const ip=getClientIp(req);
  const email=typeof body?.email==='string'?body.email.trim():undefined;
  if(email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
   return json({error:'Định dạng email không hợp lệ.'},400);
  }

  if(body?.action==='check-rate-limit'){
   const check=checkLoginRateLimit(ip,email);
   if(check.locked){
    return json({error:`Quá nhiều lần thử đăng nhập thất bại. Vui lòng thử lại sau ${Math.ceil(check.retryAfterSeconds/60)} phút.`,locked:true,retryAfter:check.retryAfterSeconds},429);
   }
   return json({ok:true,locked:false,attemptsLeft:check.attemptsLeft});
  }

  if(body?.action==='record-failed-attempt'){
   const result=recordFailedLogin(ip,email);
   if(result.locked){
    return json({error:`Đã thử đăng nhập sai quá 5 lần. Tài khoản bị tạm khóa 15 phút để bảo vệ an toàn.`,locked:true,retryAfter:result.retryAfterSeconds},429);
   }
   return json({ok:true,locked:false,attemptsLeft:result.attemptsLeft});
  }

  if(body?.action==='reset-rate-limit'){
   resetLoginRateLimit(ip,email);
   return json({ok:true});
  }

  if(body?.action==='logout'){
   const token=req.headers.get('authorization');
   if(token?.startsWith('Bearer '))revokeToken(token);
   return json({ok:true});
  }

  return json({error:'Hành động không hợp lệ.'},400);
 }catch{
  return json({error:'Không xử lý được yêu cầu.'},400);
 }
}

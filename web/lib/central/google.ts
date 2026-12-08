export type CentralEnv=Cloudflare.Env & {
 GOOGLE_CLIENT_ID?:string;GOOGLE_CLIENT_SECRET?:string;GOOGLE_API_KEY?:string;GOOGLE_PROJECT_NUMBER?:string;
 TOKEN_ENCRYPTION_KEY?:string;PUBLIC_ORIGIN?:string;CF_ACCOUNT_ID?:string;CF_BROWSER_TOKEN?:string;JOB_RUNNER_SECRET?:string;
};
export const b64=(data:Uint8Array)=>btoa(String.fromCharCode(...data)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export const bytes=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
export const sha=async(s:string)=>b64(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))));
export {hashPassword,verifyPassword,validatePasswordStrength} from '../auth-security.ts';
export async function seal(env:CentralEnv,value:string,context:string){
 if(!env.TOKEN_ENCRYPTION_KEY)throw Error('Chưa cấu hình khóa mã hóa máy chủ.');
 const key=await crypto.subtle.importKey('raw',bytes(env.TOKEN_ENCRYPTION_KEY),'AES-GCM',false,['encrypt']);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const result=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(context)},key,new TextEncoder().encode(value));
 return b64(iv)+'.'+b64(new Uint8Array(result));
}
export async function unseal(env:CentralEnv,value:string,context:string){
 const [iv,data]=value.split('.');
 const key=await crypto.subtle.importKey('raw',bytes(env.TOKEN_ENCRYPTION_KEY!),'AES-GCM',false,['decrypt']);
 return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(iv),additionalData:new TextEncoder().encode(context)},key,bytes(data)));
}
export function origin(env:CentralEnv){
 if(!env.PUBLIC_ORIGIN)throw Error('Chưa cấu hình PUBLIC_ORIGIN.');
 const url=new URL(env.PUBLIC_ORIGIN);
 if(url.origin!==env.PUBLIC_ORIGIN||!(url.protocol==='https:'||['localhost','127.0.0.1'].includes(url.hostname)))throw Error('PUBLIC_ORIGIN không hợp lệ.');
 return url.origin;
}
export function configured(env:CentralEnv){return !!(env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET&&env.TOKEN_ENCRYPTION_KEY&&env.PUBLIC_ORIGIN)}
export async function tokenRequest(env:CentralEnv,params:Record<string,string>){
 const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
 body:new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID!,client_secret:env.GOOGLE_CLIENT_SECRET!,...params}),signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw Error('Google không cấp quyền. BTC cần kết nối lại Drive.');
 return await response.json() as any;
}
export async function accessToken(env:CentralEnv,connection:any){
 const refresh=await unseal(env,connection.token,connection.tour+':'+connection.owner);
 const result=await tokenRequest(env,{grant_type:'refresh_token',refresh_token:refresh});
 return result.access_token as string;
}
export async function drive(token:string,path:string,options:RequestInit={}){
 const r=await fetch('https://www.googleapis.com/'+path,{...options,headers:{...options.headers,Authorization:'Bearer '+token},signal:AbortSignal.timeout(45000)});
 if(!r.ok){const error:any=new Error('Google Drive trả lỗi '+r.status+'. Kiểm tra quyền thư mục, dung lượng hoặc kết nối lại.');error.status=r.status;throw error}
 return r;
}

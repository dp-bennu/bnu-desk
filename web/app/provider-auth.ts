import {env} from 'cloudflare:workers';
const tokenCache = new Map<string, { user: any; expires: number }>();

export function isServiceRoleKey(key: string): boolean {
 if (!key) return false;
 const lower = key.toLowerCase();
 if (lower.includes('service_role') || lower.startsWith('sbp_') || lower.startsWith('secret_')) return true;
 try {
  const parts = key.split('.');
  if (parts.length === 3) {
   const payloadStr = atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'));
   const payload = JSON.parse(payloadStr);
   if (payload && (payload.role === 'service_role' || payload.role === 'supabase_admin')) {
    return true;
   }
  }
 } catch {}
 return false;
}

export function authConfig(){
 const url=env.SUPABASE_URL,key=env.SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)return null;
 if(isServiceRoleKey(key))throw Error('SUPABASE_PUBLISHABLE_KEY must not be a service_role or admin key');
 const parsed=new URL(url);
 if(parsed.protocol!=='https:')throw Error('HTTPS required');
 return {url:parsed.origin,key};
}
export function revokeToken(token: string): void {
 if (!token) return;
 const key = token.startsWith('Bearer ') ? token : 'Bearer ' + token;
 tokenCache.delete(key);
}

export async function getProviderUser(req:Request){
 const config=authConfig();
 if(!config)return null;
 const token=req.headers.get('authorization');
 if(!token?.startsWith('Bearer '))return null;
 const now=Date.now();

 // Verify JWT payload expiration (Session must expire when JWT expires)
 const jwt = token.slice(7).trim();
 let tokenExpMs = 0;
 try {
  const parts = jwt.split('.');
  if (parts.length === 3) {
   const payloadStr = atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'));
   const payload = JSON.parse(payloadStr);
   if (typeof payload?.exp === 'number') {
    tokenExpMs = payload.exp * 1000;
    if (tokenExpMs <= now) {
     tokenCache.delete(token);
     return null;
    }
   }
  }
 } catch {
  return null;
 }

 const cached=tokenCache.get(token);
 if(cached&&cached.expires>now)return cached.user;

 const response=await fetch(config.url+'/auth/v1/user',{headers:{apikey:config.key,Authorization:token}});
 if(!response.ok)return null;
 const u=await response.json() as any;
 const user=typeof u.id==='string'?{userId:'supabase:'+u.id,displayName:u.user_metadata?.full_name||u.email||'Người dùng',email:u.email,emailVerified:Boolean(u.email_confirmed_at)}:null;
 if(user){
  if(tokenCache.size>500){
   for(const [k,v] of tokenCache.entries()){
    if(v.expires<=now)tokenCache.delete(k);
   }
  }
  // Ensure cached TTL never outlives the token's exp claim
  const cacheTtl = tokenExpMs > 0 ? Math.min(60_000, Math.max(0, tokenExpMs - now)) : 60_000;
  tokenCache.set(token,{user,expires:now+cacheTtl});
 }
 return user;
}

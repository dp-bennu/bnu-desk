import {getProviderUser} from '../provider-auth';
import {env} from 'cloudflare:workers';

const ALLOWED_ORIGIN_SET = new Set<string>([]);

export function isAllowedOrigin(origin: string | null, reqUrl: string): boolean {
  if (!origin || typeof origin !== 'string') return false;
  try {
    const u = new URL(origin);
    if (ALLOWED_ORIGIN_SET.has(u.origin)) return true;
    if (u.origin === new URL(reqUrl).origin) return true;
    if ((env as any)?.PUBLIC_ORIGIN && u.origin === (env as any).PUBLIC_ORIGIN) return true;
    if ((u.hostname === 'localhost' || u.hostname === '127.0.0.1') && (u.protocol === 'http:' || u.protocol === 'https:')) return true;
  } catch {}
  return false;
}

export function getCorsHeaders(req?: Request): Record<string, string> {
  if (!req) return {};
  const origin = req.headers.get('origin');
  if (origin && isAllowedOrigin(origin, req.url)) {
    return {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-dtr-request',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
    };
  }
  return { 'Vary': 'Origin' };
}

export function handleCorsPreflight(req: Request): Response {
  const origin = req.headers.get('origin');
  if (origin && isAllowedOrigin(origin, req.url)) {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-dtr-request',
        'Access-Control-Max-Age': '86400',
        'Vary': 'Origin',
      },
    });
  }
  return Response.json({ error: 'CORS policy: Nguồn truy cập (Origin) không được phép.' }, { status: 403, headers: { 'Vary': 'Origin' } });
}

export const json = (data: unknown, status = 200, req?: Request) => Response.json(data, {
  status,
  headers: {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options':'nosniff',
    'Referrer-Policy':'strict-origin-when-cross-origin',
    ...getCorsHeaders(req),
  },
});

export async function auth(req:Request,write=false){
 const user=await getProviderUser(req);if(!user)return {error:json({error:'Hãy đăng nhập để tiếp tục.'},401,req)};
 if(write){
  const origin=req.headers.get('origin');
  if(!origin||!isAllowedOrigin(origin,req.url)||req.headers.get('x-dtr-request')!=='1')return {error:json({error:'Yêu cầu không hợp lệ.'},403,req)};
 }
 return {user,db:env.DB!};
}
export async function getOptionalUser(req:Request){try{return await getProviderUser(req)}catch{return null}}
export const getDB=()=>env.DB!;
export async function readBody(req:Request){const cl=req.headers.get('content-length');if(cl&&parseInt(cl,10)>2000000)throw Error('Dữ liệu quá lớn (tối đa 2 MB mỗi giải).');const raw=await req.text();if(new TextEncoder().encode(raw).length>2000000)throw Error('Dữ liệu quá lớn (tối đa 2 MB mỗi giải).');return JSON.parse(raw)}
export function sanitizeText(v: unknown, maxLen = 100): string {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, maxLen);
}
export function validState(s:any){
 if(!s||![1,2].includes(s.version)||typeof s.title!=='string'||!s.title.trim()||s.title.length>120||!Array.isArray(s.divisions)||s.divisions.length>100)throw Error('Dữ liệu giải không hợp lệ.');
 s.title=sanitizeText(s.title,120);if(!s.title)throw Error('Tên giải không hợp lệ.');
 if(s.venue!==undefined){if(typeof s.venue!=='string'||s.venue.length>250)throw Error('Địa điểm không hợp lệ.');s.venue=sanitizeText(s.venue,250);}
 if(s.description!==undefined){if(typeof s.description!=='string'||s.description.length>3000)throw Error('Giới thiệu không hợp lệ.');s.description=sanitizeText(s.description,3000);}
 if(s.privacy!==undefined&&!['private','public','unlisted'].includes(s.privacy))throw Error('Chế độ xem không hợp lệ.');
 if(s.enableLivestream!==undefined&&typeof s.enableLivestream!=='boolean')throw Error('Tùy chọn livestream không hợp lệ.');
 if(s.livestreamConfig!==undefined&&s.livestreamConfig!==null){
  if(typeof s.livestreamConfig!=='object'||Array.isArray(s.livestreamConfig)||JSON.stringify(s.livestreamConfig).length>4000)throw Error('Cấu hình livestream không hợp lệ.');
  const lc=s.livestreamConfig;
  if(lc.resolution!==undefined&&!['720p','1080p'].includes(lc.resolution))throw Error('Độ phân giải livestream không hợp lệ.');
  if(lc.overlayStyle!==undefined&&!['broadcast_pro','fiba_bar','corner_card'].includes(lc.overlayStyle))throw Error('Giao diện bảng điểm livestream không hợp lệ.');
  if(lc.overlayPos!==undefined&&!['bottom','top','top-left','top-right'].includes(lc.overlayPos))throw Error('Vị trí bảng điểm livestream không hợp lệ.');
  if(lc.replaySeconds!==undefined&&(!Number.isFinite(lc.replaySeconds)||lc.replaySeconds<5||lc.replaySeconds>20))throw Error('Thời lượng replay phải từ 5 đến 20 giây.');
  if(lc.bitrateKbps!==undefined&&(!Number.isFinite(lc.bitrateKbps)||lc.bitrateKbps<500||lc.bitrateKbps>12000))throw Error('Bitrate livestream không hợp lệ.');
  if(lc.streamPlatform!==undefined&&!['facebook','youtube','custom'].includes(lc.streamPlatform))throw Error('Nền tảng livestream không hợp lệ.');
  if(lc.rtmpServerUrl!==undefined){if(typeof lc.rtmpServerUrl!=='string'||lc.rtmpServerUrl.length>500)throw Error('Địa chỉ máy chủ RTMP không hợp lệ.');lc.rtmpServerUrl=lc.rtmpServerUrl.trim();}
  if(lc.whipUrl!==undefined){if(typeof lc.whipUrl!=='string'||lc.whipUrl.length>500)throw Error('Đường dẫn phát không hợp lệ.');lc.whipUrl=lc.whipUrl.trim();}
  delete lc.streamKey;
  if(lc.brandTag!==undefined){lc.brandTag=sanitizeText(lc.brandTag,80);}
  if(lc.teamAColor!==undefined&&(typeof lc.teamAColor!=='string'||!/^#[0-9a-fA-F]{6}$/.test(lc.teamAColor)))lc.teamAColor='#0d3b66';
  if(lc.teamBColor!==undefined&&(typeof lc.teamBColor!=='string'||!/^#[0-9a-fA-F]{6}$/.test(lc.teamBColor)))lc.teamBColor='#b91c1c';
 }
 if(s.tasks!==undefined){if(!Array.isArray(s.tasks)||s.tasks.length>200)throw Error('Danh sách công việc không hợp lệ.');for(const task of s.tasks){if(!task||typeof task!=='object'||typeof task.text!=='string'||task.text.length>300)throw Error('Nhiệm vụ không hợp lệ.');task.text=sanitizeText(task.text,300);}}
 const ids=new Set();for(const d of s.divisions){if(!d||typeof d.id!=='string'||!/^[a-zA-Z0-9-]{1,80}$/.test(d.id)||ids.has(d.id)||typeof d.name!=='string'||!d.name.trim()||d.name.length>100||!/^\d{4}-\d{2}-\d{2}$/.test(d.date)||!Array.isArray(d.teams)||!Array.isArray(d.matches)||d.teams.length>1000||d.matches.length>10000||!Number.isInteger(d.groupCount)||d.groupCount<1||d.groupCount>26||![2,4,8,16,32].includes(d.slots))throw Error('Nội dung không hợp lệ.');d.name=sanitizeText(d.name,100);if(!d.name)throw Error('Tên nội dung không hợp lệ.');if(d.seeds!==undefined&&d.seeds!==null&&(!Array.isArray(d.seeds)||d.seeds.length>1000||d.seeds.some((id:any)=>typeof id!=='string'||id.length>80)))throw Error('Hạt giống không hợp lệ.');if(d.qualified!==undefined&&d.qualified!==null&&(!Array.isArray(d.qualified)||d.qualified.length>1000||d.qualified.some((id:any)=>typeof id!=='string'||id.length>80)))throw Error('Danh sách vượt qua vòng bảng không hợp lệ.');ids.add(d.id);
 const teams=new Set();for(const t of d.teams){if(!t||typeof t.id!=='string'||!/^[a-zA-Z0-9-]{1,80}$/.test(t.id)||teams.has(t.id)||typeof t.name!=='string'||t.name.length>100||typeof t.group!=='string'||!/^$|^[A-Z]$/.test(t.group)||(t.captain!==undefined&&(typeof t.captain!=='string'||t.captain.length>100)))throw Error('Đội không hợp lệ.');t.name=sanitizeText(t.name,100);if(t.captain!==undefined)t.captain=sanitizeText(t.captain,100);if(t.players!==undefined&&t.players!==null){if(!Array.isArray(t.players)||t.players.length>30)throw Error('Danh sách cầu thủ không hợp lệ.');const jerseys=new Set();for(const p of t.players){if(!p||typeof p!=='object'||(p.name!==undefined&&(typeof p.name!=='string'||p.name.length>100))||(p.no!==undefined&&(typeof p.no!=='string'||!/^\d{0,3}$/.test(p.no))))throw Error('Thông tin cầu thủ không hợp lệ.');if(typeof p.name==='string')p.name=sanitizeText(p.name,100);if(p.no){if(jerseys.has(p.no))throw Error('Số áo bị trùng trong đội.');jerseys.add(p.no);}}}teams.add(t.id)}
 const matches=new Set();for(const m of d.matches){if(!m||typeof m.id!=='string'||!/^[a-zA-Z0-9-]{1,80}$/.test(m.id)||matches.has(m.id)||!['group','ko','playin'].includes(m.stage)||(m.a&&!teams.has(m.a))||(m.b&&!teams.has(m.b))||(m.score&&(!Array.isArray(m.score)||m.score.length!==2||m.score.some((x:any)=>!Number.isInteger(x)||x<0||x>999)||m.score[0]===m.score[1])))throw Error('Trận không hợp lệ.');if(m.time!==undefined&&m.time!==null&&m.time!==''&&(typeof m.time!=='string'||m.time.length>50||isNaN(Date.parse(m.time))))throw Error('Thời gian trận đấu không hợp lệ.');if(m.court!==undefined&&m.court!==null&&(!Number.isInteger(m.court)||m.court<1||m.court>50))throw Error('Sân thi đấu không hợp lệ.');if(m.scoresheet!==undefined&&m.scoresheet!==null&&(!['string','object'].includes(typeof m.scoresheet)||Array.isArray(m.scoresheet)||JSON.stringify(m.scoresheet).length>100000))throw Error('Dữ liệu biên bản không hợp lệ.');matches.add(m.id)}
 }return s;
}

export function sanitizeApiError(err: unknown, fallbackMessage = 'Đã có sự cố xảy ra. Vui lòng thử lại sau.', fallbackStatus = 500) {
  if (err && typeof err === 'object') {
    const e = err as any;
    if (e.name === 'ZodError') return json({error: 'Dữ liệu không hợp lệ.'}, 400);
    const status = Number.isInteger(e.status) && e.status >= 400 && e.status <= 599 ? e.status : fallbackStatus;
    const msg = typeof e.message === 'string' ? e.message : '';
    // Block SQL keywords, schema internals, stack traces, file paths, driver details
    const isSensitive = /(?:SELECT|INSERT|UPDATE|DELETE|FROM|WHERE|JOIN|UNION|sqlite|D1|syntax error|table\s+|column\s+|at\s+[\w/\\.]+|TypeError|ReferenceError|SyntaxError|\.ts|\.js|\/Users|\/home)/i.test(msg);
    if (!isSensitive && msg && msg.length < 250 && e.status && e.status < 500) {
      return json({error: msg}, status);
    }
    return json({error: fallbackMessage}, status >= 500 ? status : 500);
  }
  return json({error: fallbackMessage}, fallbackStatus);
}

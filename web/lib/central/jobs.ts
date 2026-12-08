import {requireDrive} from './permissions.ts';
import {accessToken,drive,type CentralEnv} from './google.ts';
import {renderFinalSheet} from './template.js';
export async function runJobs(env:CentralEnv,limit=3){
 const db=env.DB;if(!db)return;
 const now=Date.now();
 const rows=await db.prepare("SELECT * FROM drive_jobs WHERE (status='pending' AND next_attempt<=?) OR (status='working' AND lease_until<?) ORDER BY created_at LIMIT ?").bind(now,now,limit).all<any>();
 for(const original of rows.results){
  const lease=crypto.randomUUID();
  const lock=await db.prepare("UPDATE drive_jobs SET status='working',lease_id=?,lease_until=?,attempts=attempts+1 WHERE id=? AND ((status='pending' AND next_attempt<=?) OR (status='working' AND lease_until<?))")
   .bind(lease,Date.now()+300000,original.id,Date.now(),Date.now()).run();
  if(!lock.meta.changes)continue;
  const job={...original,attempts:original.attempts+1};
  try{
   await requireDrive(db,job.owner);
   if(!env.CF_ACCOUNT_ID||!env.CF_BROWSER_TOKEN)throw Error('Chưa cấu hình dịch vụ tạo PDF trên máy chủ.');
   const connection=await db.prepare('SELECT * FROM drive_connections WHERE tour=? AND owner=?').bind(job.tour,job.owner).first<any>();
   if(!connection)throw Error('BTC cần kết nối Google Drive.');
   const token=await accessToken(env,connection);
   if(!job.file_id){
    const ids=await (await drive(token,'drive/v3/files/generateIds?count=1&space=drive&type=files')).json() as any;
    job.file_id=ids.ids[0];
    const result=await db.prepare('UPDATE drive_jobs SET file_id=? WHERE id=? AND lease_id=?').bind(job.file_id,job.id,lease).run();
    if(!result.meta.changes)continue;
   }
   const data=JSON.parse(job.data);
   // Only the trusted server template is rendered; clients cannot submit arbitrary HTML/URLs.
   let html=renderFinalSheet(data);
   html=html.replace('</head>','<style>@page{size:A4;margin:0}html,body{margin:0!important;padding:0!important;width:210mm!important}.sheet-container{margin:8mm auto!important;transform:none!important}</style></head>');
   const fit = "document.fonts.ready.then(()=>{const p=document.querySelector('.sheet-container')||document.querySelector('.fiba5x5-page');if(p&&p.classList.contains('sheet-container')){p.style.zoom='1';p.style.zoom=String(Math.min(1,Math.floor((279*96/25.4)/Math.max(1,p.scrollHeight)*1000)/1000));}document.body.dataset.pdfReady='1';})";
   const rendered=await fetch('https://api.cloudflare.com/client/v4/accounts/'+encodeURIComponent(env.CF_ACCOUNT_ID)+'/browser-rendering/pdf',{
    method:'POST',headers:{Authorization:'Bearer '+env.CF_BROWSER_TOKEN,'Content-Type':'application/json'},
    body:JSON.stringify({html,addScriptTag:[{content:fit}],waitForSelector:{selector:'body[data-pdf-ready]'},rejectRequestPattern:['^https?://'],pdfOptions:{format:'a4',printBackground:true,displayHeaderFooter:false}}),signal:AbortSignal.timeout(60000)});
   if(!rendered.ok)throw Error('Dịch vụ tạo PDF trả lỗi '+rendered.status+'.');
   const pdf=await rendered.arrayBuffer();
   if(new TextDecoder().decode(pdf.slice(0,5))!=='%PDF-'||pdf.byteLength>15000000)throw Error('PDF tạo ra không hợp lệ.');
   const rawNo=String(data.matchNo||'').trim().replace(/^trận\s*#?\s*/i,'').replace(/^#+\s*/,'');
   const name=(`[Trận ${rawNo||'1'}] Biên bản_${data.teamA?.name||'Doi A'} vs ${data.teamB?.name||'Doi B'}${data.division?'_'+data.division:''}`).replace(/[\\/:*?"<>|\x00-\x1f]/g,'-').replace(/\s+/g,' ').trim().slice(0,200)+'.pdf';
   const boundary='dtr'+crypto.randomUUID().replace(/-/g,'');
   const body=new Blob(['--'+boundary+'\r\nContent-Type: application/json\r\n\r\n',JSON.stringify({id:job.file_id,name,mimeType:'application/pdf',parents:[job.folder]}),
    '\r\n--'+boundary+'\r\nContent-Type: application/pdf\r\n\r\n',pdf,'\r\n--'+boundary+'--\r\n']);
   try{await drive(token,'upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body})}
   catch(e:any){if(e.status!==409)throw e; /* This immutable job already uploaded successfully before a lost response. */
    const existing=await (await drive(token,'drive/v3/files/'+encodeURIComponent(job.file_id)+'?fields=id,parents,size&supportsAllDrives=true')).json() as any;
    if(!existing.parents?.includes(job.folder)||Number(existing.size)<=0)throw Error('Mã tệp tồn tại nhưng nơi lưu không khớp. BTC cần kiểm tra.');
   }
   await db.prepare("UPDATE drive_jobs SET status='saved',error='',lease_until=0 WHERE id=? AND lease_id=?").bind(job.id,lease).run();
  }catch(e:any){
   const status=job.attempts>=5?'failed':'pending';
   await db.prepare("UPDATE drive_jobs SET status=?,error=?,next_attempt=?,lease_until=0 WHERE id=? AND lease_id=?")
    .bind(status,String(e.message||'Lỗi tải lên Drive').slice(0,350),Date.now()+Math.min(3600000,30000*2**job.attempts),job.id,lease).run();
  }
 }
}

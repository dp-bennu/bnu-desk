const fs = require('fs'), vm = require('vm'), assert = require('node:assert/strict');
const {webcrypto} = require('node:crypto');
const memory = new Map();
const notices = {textContent:''};
const source = fs.readFileSync('public/scoresheet-drive.js','utf8');
const ctx = vm.createContext({
  URL, Blob, TextEncoder, Uint8Array, atob, crypto:webcrypto, Date, Promise, AbortSignal,
  isOwner:true, localStorage:{getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)},
  document:{getElementById:()=>notices}, navigator:{},
});
// Keep OAuth/PDF rendering external in unit tests; exercise real queue/upload state machine.
vm.runInContext(source.replace('const blob = await pdf(job.html);', "const blob = new Blob(['%PDF-test'],{type:'application/pdf'});"),ctx);
const run = s => vm.runInContext(s,ctx);
const set = (key,val) => memory.set('dtr-drive-v1:'+key,JSON.stringify(val));
const snapshot = {tour:'t',div:'d',match:'m',data:{tournament:'Giải',division:'U18',matchNo:'1',teamA:{name:'A'},teamB:{name:'B'}},html:'<p>Final</p>'};
ctx.snapshot = snapshot;
(async () => {
  assert.equal(run("ScoresheetDrive.parseLink('https://drive.google.com/drive/u/0/folders/folder123456789?usp=sharing').id"),'folder123456789');
  assert.equal(run("ScoresheetDrive.parseLink('https://drive.google.com/file/d/file123456789/view').kind"),'file');
  assert.equal(run("ScoresheetDrive.parseLink('https://drive.google.com/open?id=file123456789').id"),'file123456789');
  for (const link of ['https://drive.google.com.evil.test/file/d/file123456789', 'javascript:alert(1)', 'https://drive.google.com/file/d/a'])
    assert.throws(()=>run('ScoresheetDrive.parseLink('+JSON.stringify(link)+')'));
  assert.equal(run('ScoresheetDrive.enqueue(snapshot)'),false,'Disabled configuration never uploads');
  set('destination:t',{enabled:true,folderId:'folder',account:'account'});
  run('ScoresheetDrive.enqueue(snapshot)');
  assert.equal(JSON.parse(memory.get('dtr-drive-v1:jobs')).length,1);
  await run("ScoresheetDrive.drain('t')");
  assert.equal(JSON.parse(memory.get('dtr-drive-v1:jobs'))[0].status,'error','Expired token keeps queued document');
  assert.match(notices.textContent,/Chưa lưu Drive/);
  run('ScoresheetDrive.enqueue(snapshot)');
  assert.equal(JSON.parse(memory.get('dtr-drive-v1:jobs')).length,1,'Re-finalization replaces the pending snapshot');
  // Inject session state within the closure for mocked Google API testing.
  const online = source.replace("let token = '', expires = 0, account = '', busy = false, dialog;",
    "let token = 'test-token', expires = Date.now()+3600000, account = 'account', busy = false, dialog;")
    .replace('const blob = await pdf(job.html);',"const blob = new Blob(['%PDF-test'],{type:'application/pdf'});")
    .replace('const ScoresheetDrive =','const OnlineDrive =');
  let requests = [], failUpload = true;
  ctx.fetch = async (url,opt) => {
    requests.push([url,opt]);
    if(url.includes('generateIds')) return {ok:true,status:200,json:async()=>({ids:['file-1']})};
    if(failUpload) {failUpload=false; throw new Error('Network lost');}
    if(opt.method==='POST') return {ok:false,status:409};
    return {ok:true,status:200,json:async()=>({id:'file-1'})};
  };
  vm.runInContext(online,ctx);
  await run("OnlineDrive.drain('t')");
  let job = JSON.parse(memory.get('dtr-drive-v1:jobs'))[0];
  assert.equal(job.fileId,'file-1');assert.equal(job.status,'error');
  await run("OnlineDrive.drain('t')");
  job = JSON.parse(memory.get('dtr-drive-v1:jobs'))[0];
  assert.equal(job.status,'saved');assert.equal(job.html,'');
  assert.equal(requests.filter(([url])=>url.includes('generateIds')).length,1,'Network retry uses same generated file ID');
  assert.ok(requests.some(([url,opt])=>url.includes('file-1')&&opt.method==='PATCH'),'409 updates the original upload');
  run('OnlineDrive.enqueue(snapshot)');
  await run("OnlineDrive.drain('t')");
  assert.equal(requests.at(-1)[1].method,'PATCH','Re-finalization updates the existing PDF');
  set('match-destination:'+JSON.stringify(['t','d','m']),{enabled:true,fileId:'existing-pdf-123',folderName:'Existing.pdf',account:'account'});
  run('OnlineDrive.enqueue(snapshot)');
  await run("OnlineDrive.drain('t')");
  assert.ok(requests.at(-1)[0].includes('/existing-pdf-123?'),'PDF link updates that exact existing file');
  assert.equal(requests.at(-1)[1].method,'PATCH');
  const body = await requests.at(-1)[1].body.text();
  assert.ok(body.includes('Existing.pdf'),'Existing file name preserved');
  assert.ok(!body.includes('"parents"'),'Existing PDF is not moved');
  ctx.other = {...snapshot, match:'other'};
  run('OnlineDrive.enqueue(other)');
  const otherJob = JSON.parse(memory.get('dtr-drive-v1:jobs')).find(j=>j.match==='other');
  assert.equal(otherJob.folderId,'folder','Other matches retain the tournament folder');
  assert.equal(otherJob.fileId,undefined,'Other matches do not overwrite the linked PDF');
  assert.ok(![...memory.values()].join('').includes('test-token'),'OAuth token never persisted');
  // PDF xref entries point to actual object offsets, single A4 page.
  const blob = run('ScoresheetDrive.imagePdf(new Uint8Array([255,216,255,217]), 1500, 2200)');
  const text = new TextDecoder('latin1').decode(await blob.arrayBuffer());
  assert.match(text,/\/Count 1/);assert.match(text,/MediaBox \[0 0 595.28 841.89\]/);
  const xref = Number(text.match(/startxref\n(\d+)/)[1]);
  assert.equal(text.slice(xref,xref+4),'xref');

  // Verify cleanupTournament trashes client Drive files and purges only the deleted tournament's keys
  set('destination:other', {enabled:true, folderId:'other-folder', account:'account'});
  ctx.otherTourSnap = {...snapshot, tour:'other', match:'m9'};
  run("OnlineDrive.enqueue(otherTourSnap)");
  const patchRequestsBefore = requests.length;
  await run("OnlineDrive.cleanupTournament('t')");
  const cleanupPatches = requests.slice(patchRequestsBefore).filter(([url, opt]) => opt?.method === 'PATCH' && url.includes('trashed') === false && url.includes('supportsAllDrives=true'));
  assert.ok(cleanupPatches.some(([url, opt]) => url.includes('file-1') && String(opt.body).includes('"trashed":true')), 'cleanupTournament must trash uploaded Drive file when token is active');
  const remainingJobs = JSON.parse(memory.get('dtr-drive-v1:jobs'));
  assert.equal(remainingJobs.filter(j => j.tour === 't').length, 0, 'Deleted tournament jobs removed');
  assert.equal(remainingJobs.filter(j => j.tour === 'other').length, 1, 'Other tournament jobs preserved');

  console.log('PASS: disabled/pending/retry, lost upload response, file reuse, token isolation, one-page A4 PDF, and cleanupTournament.');
})().catch(e=>{console.error(e);process.exitCode=1;});

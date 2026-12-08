/* Google Drive export. Public OAuth configuration only; tokens stay in memory. */
const ScoresheetDrive = (() => {
  const prefix = 'dtr-drive-v1:';
  let token = '', expires = 0, account = '', busy = false, dialog;
  const scripts = new Map();
  const read = (key, fallback) => {
    try { return JSON.parse(localStorage.getItem(prefix + key)) || fallback; } catch { return fallback; }
  };
  const write = (key, value) => localStorage.setItem(prefix + key, JSON.stringify(value));
  const config = () => read('config', {});
  const destinationKey = (tour, div, match) => 'match-destination:' + JSON.stringify([tour, div, match]);
  const destination = (tour, div, match) => (div && match ? read(destinationKey(tour, div, match), null) : null) || read('destination:' + tour, {});
  function parseLink(value) {
    let url;
    try { url = new URL(value.trim()); } catch { throw new Error('Hãy dán link thư mục hoặc file PDF trên Google Drive.'); }
    if (url.protocol !== 'https:' || !['drive.google.com','docs.google.com'].includes(url.hostname) || url.username || url.password)
      throw new Error('Chỉ nhận link HTTPS từ drive.google.com hoặc docs.google.com.');
    const folder = url.pathname.match(/\/folders\/([\w-]+)/);
    const file = url.pathname.match(/\/d\/([\w-]+)/);
    const id = folder?.[1] || file?.[1] || url.searchParams.get('id');
    if (!id || !/^[\w-]{10,}$/.test(id)) throw new Error('Link Drive không chứa mã tệp hoặc thư mục hợp lệ.');
    return {id, kind:folder?'folder':'file', resourceKey:url.searchParams.get('resourcekey') || '', link:url.href};
  }
  const resourceHeaders = target => target?.resourceKey ? {'X-Goog-Drive-Resource-Keys':target.id+'/'+target.resourceKey} : {};

  const jobs = () => read('jobs', []);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function script(src) {
    if (!scripts.has(src)) scripts.set(src, new Promise((resolve, reject) => {
      const el = document.createElement('script');
      const timeout = setTimeout(() => { el.remove(); scripts.delete(src); reject(new Error('Không tải được thư viện. Kiểm tra Internet rồi thử lại.')); }, 20000);
      el.src = src; el.onload = () => { clearTimeout(timeout); resolve(); };
      el.onerror = () => { clearTimeout(timeout); scripts.delete(src); el.remove(); reject(new Error('Không tải được thư viện Google/PDF.')); };
      document.head.appendChild(el);
    }));
    return scripts.get(src);
  }
  function status(message) {
    const el = document.getElementById('driveExportStatus');
    if (el) el.textContent = message;
    const inline = document.getElementById('scoresheetDriveStatus');
    if (inline) inline.textContent = message;
  }
  function validToken() { return token && Date.now() < expires; }
  async function api(path, options = {}) {
    if (!validToken()) throw new Error('Cần kết nối lại Google Drive rồi bấm Thử lại.');
    const response = await fetch('https://www.googleapis.com/' + path, {
      ...options, headers: { ...options.headers, Authorization: 'Bearer ' + token },
      signal: AbortSignal.timeout(60000)
    });
    if (!response.ok) {
      if (response.status === 401) { token = ''; expires = 0; }
      const err = new Error(response.status === 401 ? 'Phiên Google hết hạn. Hãy kết nối lại rồi Thử lại.' :
        response.status === 403 ? 'Không có quyền ghi vào thư mục hoặc Drive hết dung lượng. Kiểm tra tài khoản/thư mục.' :
        'Google Drive trả lỗi ' + response.status + '. Biên bản vẫn được giữ để thử lại.');
      err.status = response.status;
      throw err;
    }
    return response.status === 204 ? {} : response.json();
  }
  function saveConfig() {
    const next = {
      clientId: document.getElementById('driveClientId').value.trim(),
      apiKey: document.getElementById('driveApiKey').value.trim(),
      project: document.getElementById('driveProject').value.trim()
    };
    if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(next.clientId) ||
        !next.apiKey || !/^\d+$/.test(next.project)) {
      const setup = document.getElementById('driveAdvanced'); if (setup) setup.open = true;
      throw new Error('Web chưa được chủ web cấu hình kết nối Google. Cần thiết lập một lần trong phần nâng cao; chỉ dán link chưa cấp được quyền ghi.');
    }
    if (config().clientId !== next.clientId) { token = ''; account = ''; expires = 0; }
    write('config', next);
    return next;
  }
  async function connect() {
    if (!isOwner) return;
    const cfg = saveConfig();
    await script('https://accounts.google.com/gsi/client');
    status('Đang kết nối Google…');
    await new Promise((resolve, reject) => {
      const client = google.accounts.oauth2.initTokenClient({
        client_id: cfg.clientId, scope: 'https://www.googleapis.com/auth/drive.file',
        callback: result => {
          if (result.error || !result.access_token) return reject(new Error('Bạn chưa cấp quyền Google Drive.'));
          if (!google.accounts.oauth2.hasGrantedAllScopes(result, 'https://www.googleapis.com/auth/drive.file')) return reject(new Error('Cần quyền lưu tệp đã chọn trên Drive.'));
          token = result.access_token; expires = Date.now() + (Number(result.expires_in) - 60) * 1000; resolve();
        },
        error_callback: () => reject(new Error('Cửa sổ Google bị đóng hoặc chặn. Bấm Kết nối để thử lại.'))
      });
      client.requestAccessToken({prompt: 'select_account'});
    });
    const info = await api('drive/v3/about?fields=user(emailAddress,permissionId)');
    account = info.user.permissionId;
    status('Đã kết nối: ' + info.user.emailAddress + '. Chọn thư mục để bật tự lưu.');
  }
  async function acceptTarget(tour, div, match, target) {
    const file = await api('drive/v3/files/' + encodeURIComponent(target.id) +
      '?fields=id,name,mimeType,trashed,capabilities(canAddChildren,canEdit)&supportsAllDrives=true',
      {headers:resourceHeaders(target)});
    if (file.trashed) throw new Error('Tệp hoặc thư mục đã ở trong thùng rác.');
    const folder = file.mimeType === 'application/vnd.google-apps.folder';
    if (!folder && file.mimeType !== 'application/pdf') throw new Error('Hãy dùng link thư mục Drive hoặc file PDF. Google Docs/Sheets không thể nhận bản PDF thay thế.');
    if (folder ? !file.capabilities?.canAddChildren : !file.capabilities?.canEdit)
      throw new Error('Tài khoản Google đang kết nối chưa có quyền chỉnh sửa nơi lưu này.');
    if (!folder && (!div || !match)) throw new Error('Chọn trận trong ô Cấu hình cho trước khi dùng link file PDF.');
    if (!folder) {
      const binding = read('binding:' + file.id, null);
      if (binding && binding !== JSON.stringify([tour,div,match]))
        throw new Error('File PDF này đã được dùng cho trận khác trên máy này. Hãy chọn file riêng hoặc dùng thư mục.');
      if (!confirm('Dùng file "' + file.name + '" cho trận đã chọn? Khi chốt, nội dung PDF này sẽ được thay bằng biên bản của trận.')) return false;
      write('binding:' + file.id, JSON.stringify([tour,div,match]));
    }
    const dest = {folderId:folder?file.id:null, fileId:folder?null:file.id, folderName:file.name,
      account, enabled:true, resourceKey:target.resourceKey, link:target.link ||
        ('https://drive.google.com/' + (folder?'drive/folders/':'file/d/') + file.id)};
    if (folder) {
      write('destination:' + tour, dest);
      if (div && match) localStorage.removeItem(prefix + destinationKey(tour,div,match));
    } else write(destinationKey(tour,div,match), dest);
    document.getElementById('driveFolderName').textContent = file.name + (folder?' · cả giải':' · trận đang mở');
    document.getElementById('driveLink').value = dest.link;
    document.getElementById('driveEnabled').checked = true;
    status('Đã bật tự lưu: ' + file.name);
    return true;
  }
  async function choose(tour, div, match, target = null) {
    if (!isOwner) return;
    if (!validToken()) await connect();
    const cfg = config();
    await script('https://apis.google.com/js/api.js');
    await new Promise((resolve, reject) => gapi.load('picker', {callback:resolve, onerror: () => reject(new Error('Không tải được bộ chọn Drive.')), timeout:15000, ontimeout: () => reject(new Error('Google phản hồi quá lâu.'))}));
    const view = new google.picker.DocsView(google.picker.ViewId.DOCS)
      .setIncludeFolders(true).setSelectFolderEnabled(true)
      .setMimeTypes('application/vnd.google-apps.folder,application/pdf');
    if (target) view.setFileIds(target.id);
    status(target ? 'Xác nhận đúng mục trong cửa sổ Google để cấp quyền lưu.' : 'Chọn thư mục hoặc PDF trên Drive.');
    new google.picker.PickerBuilder().setDeveloperKey(cfg.apiKey).setAppId(cfg.project)
      .setOAuthToken(token).setOrigin(location.origin).addView(view)
      .setCallback(async result => {
        if (result.action !== google.picker.Action.PICKED) return;
        try {
          const picked = result.docs[0];
          if (target && picked.id !== target.id) throw new Error('Mục đã chọn khác link đã dán. Hãy chọn đúng mục hoặc sửa lại link.');
          await acceptTarget(tour, div, match, target || {id:picked.id, resourceKey:picked.resourceKey || ''});
        } catch (e) { status(e.message); }
      }).build().setVisible(true);
  }
  async function useLink(tour, div, match) {
    if (!isOwner) return;
    const target = parseLink(document.getElementById('driveLink').value);
    if (!validToken()) await connect();
    try { await acceptTarget(tour, div, match, target); }
    catch (e) {
      if (![403,404].includes(e.status)) throw e;
      // drive.file grants access only after selection; never request full-Drive scope.
      await choose(tour, div, match, target);
    }
  }
  // Multi-page or single JPEG image on A4 PDF pages; byte offsets calculated after encoding.
  function imagePdf(pagesOrJpeg, width, height) {
    const pages = Array.isArray(pagesOrJpeg) ? pagesOrJpeg : [{ jpeg: pagesOrJpeg, width, height }];
    const N = pages.length;
    const enc = new TextEncoder(), chunks = [], offsets = [0]; let length = 0;
    const add = x => { const b = typeof x === 'string' ? enc.encode(x) : x; chunks.push(b); length += b.length; };
    const object = (n, body) => { offsets[n] = length; add(n + ' 0 obj\n'); add(body); add('\nendobj\n'); };
    add('%PDF-1.4\n');
    object(1, '<< /Type /Catalog /Pages 2 0 R >>');
    const kids = Array.from({length: N}, (_, i) => (3 + i * 3) + ' 0 R').join(' ');
    object(2, '<< /Type /Pages /Kids [' + kids + '] /Count ' + N + ' >>');
    for (let i = 0; i < N; i++) {
      const k = i + 1;
      const pageObj = 3 + i * 3;
      const imgObj = pageObj + 1;
      const contObj = pageObj + 2;
      const p = pages[i];
      const bytes = typeof p.jpeg === 'string' ? Uint8Array.from(atob(p.jpeg.split(',')[1]), c => c.charCodeAt(0)) : p.jpeg;
      object(pageObj, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im' + k + ' ' + imgObj + ' 0 R >> >> /Contents ' + contObj + ' 0 R >>');
      offsets[imgObj] = length;
      add(imgObj + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + p.width + ' /Height ' + p.height +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + bytes.length + ' >>\nstream\n');
      add(bytes); add('\nendstream\nendobj\n');
      const scale = Math.min(538.58 / p.width, 785.19 / p.height);
      const w = p.width * scale, h = p.height * scale;
      const content = 'q\n' + w.toFixed(3) + ' 0 0 ' + h.toFixed(3) + ' ' + ((595.28-w)/2).toFixed(3) + ' ' + (813.54-h).toFixed(3) + ' cm\n/Im' + k + ' Do\nQ\n';
      object(contObj, '<< /Length ' + enc.encode(content).length + ' >>\nstream\n' + content + 'endstream');
    }
    const total = 2 + N * 3;
    const xref = length;
    add('xref\n0 ' + (total + 1) + '\n0000000000 65535 f \n');
    for (let i = 1; i <= total; i++) add(String(offsets[i]).padStart(10, '0') + ' 00000 n \n');
    add('trailer\n<< /Size ' + (total + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF');
    return new Blob(chunks, {type:'application/pdf'});
  }
  async function pdf(html) {
    await script('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js');
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox','allow-same-origin');
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:900px;height:3500px;border:0;';
    try {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Không dựng được bản PDF.')), 15000);
        frame.onload = () => { clearTimeout(timer); resolve(); };
        frame.srcdoc = html; document.body.appendChild(frame);
      });
      const doc = frame.contentDocument;
      await doc.fonts.ready;
      const targets = doc.querySelectorAll('.sheet-container');
      if (!targets.length) throw new Error('Không tìm thấy nội dung biên bản.');
      const renderedPages = [];
      for (const target of targets) {
        target.style.zoom = '1'; target.style.transform = 'none'; target.style.margin = '0 auto';
        // Canvas renderers do not reliably paint inline SVG; retain closing strokes as images.
        await Promise.all([...target.querySelectorAll('svg')].map(svg => new Promise((resolve, reject) => {
          const img = doc.createElement('img'), box = svg.getBoundingClientRect();
          img.className = svg.getAttribute('class') || '';
          img.style.cssText = 'position:absolute;left:-1px;top:-1px;width:' + box.width + 'px;height:' + box.height + 'px;max-width:none;z-index:5;';
          const clone = svg.cloneNode(true); clone.setAttribute('xmlns','http://www.w3.org/2000/svg');
          clone.setAttribute('width', box.width); clone.setAttribute('height', box.height);
          clone.querySelectorAll('line').forEach(line => { line.setAttribute('stroke','#0033aa'); line.setAttribute('stroke-width','2.5'); line.setAttribute('vector-effect','non-scaling-stroke'); });
          img.onload = resolve; img.onerror = () => reject(new Error('Không dựng được nét gạch biên bản.'));
          img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(clone));
          svg.replaceWith(img);
        })));
        const canvas = await html2canvas(target, {scale:2, backgroundColor:'#ffffff', logging:false, useCORS:true, windowWidth:900});
        renderedPages.push({
          jpeg: canvas.toDataURL('image/jpeg', 0.96),
          width: canvas.width,
          height: canvas.height
        });
      }
      return imagePdf(renderedPages);
    } finally { frame.remove(); }
  }
  function update(job) {
    const list = jobs(), index = list.findIndex(x => x.key === job.key);
    if (index >= 0 && list[index].revision !== job.revision) return; // A newer finalization must not be overwritten.
    if (index < 0) list.push(job); else list[index] = job;
    write('jobs', list);
  }
  function enqueue({tour, div, match, data, html}) {
    const dest = destination(tour, div, match);
    if (!dest.enabled || (!dest.folderId && !dest.fileId)) return false;
    const key = JSON.stringify([tour,div,match,dest.account,dest.fileId || dest.folderId]);
    const previous = jobs().find(j => j.key === key);
    const rawNo = String(data.matchNo || '').trim().replace(/^trận\s*#?\s*/i, '').replace(/^#+\s*/, '');
    const fallbackName = (`[Trận ${rawNo || '1'}] Biên bản_${data.teamA?.name || 'Doi A'} vs ${data.teamB?.name || 'Doi B'}${data.division ? '_' + data.division : ''}`)
      .replace(/[\\/:*?"<>|\x00-\x1f]/g,'-').replace(/\s+/g,' ').trim().slice(0,180) + '.pdf';
    const name = (typeof getScoresheetFileName === 'function') ? getScoresheetFileName(div, match, data) : fallbackName;
    const job = {key, tour, div, match, folderId:dest.folderId, account:dest.account,
      name, html, targetName:dest.fileId ? dest.folderName : null, resourceKey:dest.resourceKey, resourceId:dest.fileId || dest.folderId,
      fileId:dest.fileId || previous?.fileId, uploaded:!!dest.fileId || previous?.uploaded || false,
      revision:crypto.randomUUID(), status:'pending', updatedAt:Date.now()};
    const list = jobs().filter(j => j.key !== key); list.push(job); write('jobs',list);
    status('Biên bản đã chốt · Đang chờ lưu Google Drive.');
    return true;
  }
  async function upload(job) {
    if (job.account !== account) throw new Error('Tài khoản Google hiện tại khác tài khoản đã chọn thư mục. Kết nối đúng tài khoản để Thử lại.');
    const known = read('file:' + job.key, {});
    job.fileId = known.id || job.fileId;
    job.uploaded = known.uploaded || job.uploaded;
    const blob = await pdf(job.html);
    if (!job.fileId) {
      const ids = await api('drive/v3/files/generateIds?count=1&space=drive&type=files');
      job.fileId = ids.ids[0]; write('file:' + job.key, {id:job.fileId, uploaded:false}); update(job); // Persist ID before sending bytes, so retries cannot create duplicates.
    }
    const boundary = 'dtr_' + crypto.randomUUID().replace(/-/g,'');
    const metadata = {name:job.targetName || job.name, mimeType:'application/pdf'};
    if (!job.uploaded) { metadata.id = job.fileId; metadata.parents = [job.folderId]; }
    const body = new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n', JSON.stringify(metadata),
      '\r\n--'+boundary+'\r\nContent-Type: application/pdf\r\n\r\n',blob,'\r\n--'+boundary+'--\r\n']);
    const path = 'upload/drive/v3/files' + (job.uploaded ? '/'+encodeURIComponent(job.fileId) : '') +
      '?uploadType=multipart&supportsAllDrives=true&fields=id';
    try { await api(path, {method:job.uploaded?'PATCH':'POST',headers:{...resourceHeaders({id:job.resourceId || job.fileId,resourceKey:job.resourceKey}),'Content-Type':'multipart/related; boundary='+boundary},body}); }
    catch (e) {
      if (e.status !== 409 || job.uploaded) throw e;
      // A previous create succeeded but its response was lost. Replace that same file.
      await api('upload/drive/v3/files/'+encodeURIComponent(job.fileId)+'?uploadType=media&supportsAllDrives=true&fields=id',
        {method:'PATCH',headers:{...resourceHeaders({id:job.resourceId || job.fileId,resourceKey:job.resourceKey}),'Content-Type':'application/pdf'},body:blob});
    }
    write('file:' + job.key, {id:job.fileId, uploaded:true});
    job.uploaded = true; job.status = 'saved'; job.error = ''; job.html = ''; update(job);
  }
  async function drain(tour) {
    if (busy || !isOwner) return;
    busy = true;
    try {
      const list = jobs().filter(j => j.tour === tour && j.status !== 'saved');
      for (const job of list) {
        try {
          if (!validToken()) throw new Error('Cần kết nối Google Drive rồi bấm Thử lại. Biên bản đang chờ trên máy này.');
          status('Đang tải lên: ' + job.name);
          const perform = async () => {
            const current = jobs().find(j => j.key === job.key);
            if (current?.status === 'saved' || current?.revision !== job.revision) return;
            await upload(job);
          };
          if (globalThis.navigator?.locks) await navigator.locks.request('dtr-drive:' + job.key, perform);
          else await perform();
          status('Đã lưu Google Drive: ' + job.name);
        } catch (e) { job.status = 'error'; job.error = e.message; update(job); status('Chưa lưu Drive: ' + e.message); }
      }
    } finally { busy = false; }
    if (jobs().some(j => j.tour === tour && j.status === 'pending')) return drain(tour);
  }
  function open(tour, div = null, match = null) {
    if (!isOwner) return;
    dialog?.remove();
    const cfg = config(), dest = destination(tour, div, match);
    const matchOptions = (state.divisions || []).flatMap(d => (d.matches || []).map(m => {
      const teamName = id => d.teams?.find(t => t.id === id)?.name || 'Chưa xác định';
      return '<option value="' + escape(JSON.stringify([d.id,m.id])) + '"' +
        (d.id === div && m.id === match ? ' selected' : '') + '>' +
        escape(d.name + ' · ' + teamName(m.a) + ' – ' + teamName(m.b)) + '</option>';
    })).join('');
    dialog = document.createElement('div');
    dialog.className = 'drive-settings-overlay';
    dialog.innerHTML = '<section class="drive-settings-panel" role="dialog" aria-modal="true" aria-label="Google Drive">' +
      '<h2>Lưu biên bản vào Google Drive</h2><p>Dán link có quyền chỉnh sửa, kết nối Google rồi xác nhận nơi lưu. Web sẽ tự lưu PDF khi bạn chốt biên bản.</p>' +
      '<label>Cấu hình cho<select id="driveMatchScope"><option value="">Toàn giải · thư mục lưu biên bản</option>'+matchOptions+'</select></label>' +
      '<p>Để cập nhật một file PDF có sẵn, hãy chọn trận tương ứng ở trên.</p>' +
      '<label>Link thư mục hoặc file PDF<input id="driveLink" type="url" value="'+escape(dest.link || (dest.folderId?'https://drive.google.com/drive/folders/'+dest.folderId:''))+'" placeholder="https://drive.google.com/drive/folders/…"></label>' +
      '<p><strong>Link thư mục:</strong> lưu mỗi trận thành một PDF riêng. <strong>Link file PDF:</strong> cập nhật nội dung file đó cho trận đã chọn.</p>' +
      '<div class="drive-settings-actions"><button id="driveUseLink">Dùng link này để tự lưu</button><button id="driveChoose">Chọn từ Drive</button></div>' +
      '<p>Google có thể yêu cầu bạn xác nhận tệp/thư mục một lần để cấp quyền cho web.</p>' +
      '<details id="driveAdvanced"><summary>Nâng cao · thiết lập kết nối cho chủ web</summary>' +
      '<p>Trong Google Cloud: bật Google Drive API và Google Picker API; tạo OAuth Client loại Web application. Thêm origin <code>'+escape(location.origin)+'</code> vào Authorized JavaScript origins. Cấu hình màn hình đồng ý và tài khoản thử nghiệm nếu ứng dụng đang ở chế độ Testing.</p>' +
      '<label>OAuth Client ID<input id="driveClientId" value="'+escape(cfg.clientId)+'" placeholder="…apps.googleusercontent.com"></label>' +
      '<label>API key (giới hạn referrer theo địa chỉ web và chỉ cho Google Picker API)<input id="driveApiKey" value="'+escape(cfg.apiKey)+'"></label>' +
      '<label>Google Cloud Project number<input id="driveProject" value="'+escape(cfg.project)+'"></label>' +
      '<p>Không nhập Client secret. Cả ba giá trị phải thuộc cùng dự án Google Cloud.</p></details>' +
      '<div class="drive-settings-actions"><button id="driveConnect">Kết nối / đổi tài khoản Google</button><button id="driveDisconnect">Ngắt kết nối</button></div>' +
      '<p>Nơi lưu: <strong id="driveFolderName">'+escape(dest.folderName || 'Chưa chọn')+'</strong></p>' +
      '<label><input id="driveEnabled" type="checkbox" '+(dest.enabled?'checked':'')+'> Tự lưu khi chốt biên bản</label>' +
      '<p id="driveExportStatus" role="status">'+(validToken()?'Đã kết nối trong phiên này.':'Chưa kết nối Google trong phiên này.')+'</p>' +
      '<p>Khi hết phiên Google hoặc mất mạng, biên bản chờ được giữ trên máy này. Kết nối lại và bấm Thử lại. Đóng tab sẽ tạm dừng việc tải lên.</p>' +
      '<div id="driveJobList"></div><div class="drive-settings-actions"><button id="driveRetry">Thử lại các biên bản chưa lưu</button><button id="driveClose">Đóng</button></div></section>';
    document.body.appendChild(dialog);
    const action = fn => () => Promise.resolve().then(fn).catch(e => status(e.message));
    document.getElementById('driveMatchScope').onchange = event => {
      const ids = event.target.value ? JSON.parse(event.target.value) : [null,null];
      open(tour, ids[0], ids[1]);
    };
    document.getElementById('driveConnect').onclick = action(connect);
    document.getElementById('driveChoose').onclick = action(() => choose(tour, div, match));
    document.getElementById('driveUseLink').onclick = action(() => useLink(tour, div, match));
    document.getElementById('driveEnabled').onchange = action(() => {
      const d = destination(tour, div, match), checked = document.getElementById('driveEnabled').checked;
      if (checked && !d.folderId && !d.fileId) { document.getElementById('driveEnabled').checked=false; throw new Error('Chọn thư mục trước khi bật tự lưu.'); }
      write(d.fileId ? destinationKey(tour,div,match) : 'destination:'+tour, {...d, enabled:checked});
      status(checked?'Đã bật tự lưu.':'Đã tắt tự lưu cho các lần chốt tiếp theo.');
    });
    document.getElementById('driveDisconnect').onclick = () => { token=''; expires=0; account=''; status('Đã ngắt kết nối. Biên bản tiếp theo sẽ được giữ chờ nếu vẫn bật tự lưu.'); };
    document.getElementById('driveRetry').onclick = action(async () => { await drain(tour); renderJobs(tour); });
    document.getElementById('driveClose').onclick = () => dialog.remove();
    dialog.onclick = e => { if(e.target === dialog) dialog.remove(); };
    renderJobs(tour);
    script('https://accounts.google.com/gsi/client').catch(e => status(e.message));
  }
  function renderJobs(tour) {
    const el = document.getElementById('driveJobList'); if (!el) return;
    el.innerHTML = jobs().filter(j => j.tour === tour).map(j => '<p>'+escape(j.name)+' — '+
      (j.status==='saved'?'<a href="https://drive.google.com/file/d/'+encodeURIComponent(j.fileId)+'/view" target="_blank" rel="noopener noreferrer">Đã lưu · Mở PDF</a>':
        escape(j.error || 'Đang chờ tải lên'))+'</p>').join('') || '<p>Chưa có biên bản trong danh sách tải lên.</p>';
  }
  async function cleanupTournament(tour) {
    if (!tour) return;
    const tourJobs = jobs().filter(j => j.tour === tour);
    const fileIdSet = new Set(tourJobs.map(j => j.fileId).filter(Boolean));
    const dest = destination(tour, null, null);
    if (dest?.fileId) fileIdSet.add(dest.fileId);

    const keysToRemove = [];
    if (typeof localStorage !== 'undefined' && typeof localStorage.length === 'number' && typeof localStorage.key === 'function') {
      const tourPrefix = '[' + JSON.stringify(tour) + ',';
      const matchPrefix = prefix + 'match-destination:' + tourPrefix;
      const filePrefix = prefix + 'file:' + tourPrefix;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (k === prefix + 'destination:' + tour || k.startsWith(matchPrefix) || k.startsWith(filePrefix)) {
          keysToRemove.push(k);
          try {
            const val = JSON.parse(localStorage.getItem(k) || 'null');
            if (val?.fileId) fileIdSet.add(val.fileId);
            if (val?.id) fileIdSet.add(val.id);
          } catch {}
        }
      }
    }

    if (validToken() && fileIdSet.size > 0) {
      for (const fid of fileIdSet) {
        try {
          await api('drive/v3/files/' + encodeURIComponent(fid) + '?supportsAllDrives=true', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ trashed: true })
          });
        } catch {}
      }
    }

    const remainingJobs = jobs().filter(j => j.tour !== tour);
    if (remainingJobs.length !== jobs().length) {
      write('jobs', remainingJobs);
    }
    if (typeof localStorage !== 'undefined' && typeof localStorage.removeItem === 'function') {
      try { localStorage.removeItem(prefix + 'destination:' + tour); } catch {}
      for (const k of keysToRemove) {
        try { localStorage.removeItem(k); } catch {}
      }
    }
  }
  return {open, enqueue, drain, imagePdf, parseLink, pdf, cleanupTournament};
})();

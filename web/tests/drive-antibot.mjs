import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const workerSrc = fs.readFileSync('ops/_worker.js', 'utf8')
  .replace(/import\s*\{\s*connect\s*\}\s*from\s*'cloudflare:sockets';/, 'const connect = () => { throw new Error("not used in unit test"); };')
  .replace(/export\s+default\s+/, 'const __workerExport = ');

const workerCtx = {
  URL, Request, Response, Headers, URLSearchParams, TextEncoder, TextDecoder, AbortSignal,
  crypto: webcrypto, atob, btoa, fetch: (...args) => globalThis.fetch(...args),
  console, setTimeout, clearTimeout, Date
};
vm.runInNewContext(workerSrc + '\n;this.__workerExport = __workerExport;', workerCtx);
const worker = workerCtx.__workerExport;

const sqlite = new DatabaseSync(':memory:');
const db = {
  prepare(sql) {
    return {
      args: [],
      bind(...args) {
        this.args = args;
        return this;
      },
      async first() {
        return sqlite.prepare(sql).get(...this.args) || null;
      },
      async all() {
        return { results: sqlite.prepare(sql).all(...this.args) };
      },
      async run() {
        return this.sync();
      },
      sync() {
        const res = sqlite.prepare(sql).run(...this.args);
        return { meta: { changes: Number(res.changes) } };
      }
    };
  },
  async exec(sql) {
    sqlite.exec(sql);
  },
  async batch(statements) {
    sqlite.exec('BEGIN');
    try {
      const results = statements.map((s) => s.sync());
      sqlite.exec('COMMIT');
      return results;
    } catch (e) {
      sqlite.exec('ROLLBACK');
      throw e;
    }
  }
};

const env = { DB: db, ASSETS: { fetch: async () => new Response('ok') } };

const req = (path, method = 'GET', body = null, cookie = '') =>
  new Request('https://btcgiaidau.id.vn' + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(cookie ? { cookie } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });

const fetchLog = [];
let fetchMode = 'redirect_ok';

globalThis.fetch = async (url, options = {}) => {
  const u = String(url);
  const m = String(options.method || 'GET').toUpperCase();
  fetchLog.push({ url: u, method: m, options, body: options.body ? String(options.body) : '' });

  // Google OAuth token exchange / refresh
  if (u === 'https://oauth2.googleapis.com/token') {
    const bodyStr = String(options.body || '');
    if (bodyStr.includes('grant_type=authorization_code')) {
      return new Response(JSON.stringify({
        access_token: 'access-tok-1',
        refresh_token: 'refresh-tok-secret-999',
        token_type: 'Bearer',
        expires_in: 3600
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({
      access_token: 'access-tok-refreshed',
      token_type: 'Bearer',
      expires_in: 3600
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }

  // Google Userinfo
  if (u === 'https://www.googleapis.com/oauth2/v2/userinfo') {
    return new Response(JSON.stringify({ email: 'admin-drive@gmail.com' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  // Google Drive API v3 list / create / permissions / patch
  if (u.startsWith('https://www.googleapis.com/drive/v3/files')) {
    if (m === 'GET' && u.includes('q=')) {
      return new Response(JSON.stringify({ files: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    if (m === 'GET') {
      const idPart = u.split('/files/')[1].split('?')[0];
      return new Response(JSON.stringify({
        id: idPart,
        name: idPart === 'root_folder_oauth_1' ? 'BTC GIAI DAU - BIÊN BẢN CÁC GIẢI' : 'Giải Test OAuth Drive',
        trashed: false,
        webViewLink: `https://drive.google.com/drive/folders/${idPart}`
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (m === 'POST' && u.endsWith('/permissions?supportsAllDrives=true')) {
      return new Response(JSON.stringify({ id: 'perm-anyone', role: 'reader', type: 'anyone' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    if (m === 'POST') {
      const meta = JSON.parse(String(options.body || '{}'));
      const isRoot = meta.name === 'BTC GIAI DAU - BIÊN BẢN CÁC GIẢI';
      const fid = isRoot ? 'root_folder_oauth_1' : 'tour_folder_oauth_2';
      return new Response(JSON.stringify({
        id: fid,
        name: meta.name,
        webViewLink: `https://drive.google.com/drive/folders/${fid}`
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (m === 'PATCH') {
      return new Response(JSON.stringify({ id: 'trashed', trashed: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }
  }

  // Google Drive API v3 multipart upload
  if (u.startsWith('https://www.googleapis.com/upload/drive/v3/files')) {
    return new Response(JSON.stringify({
      id: 'pdf_oauth_file_777',
      name: '[Trận 01] Biên bản.pdf',
      webViewLink: 'https://drive.google.com/file/d/pdf_oauth_file_777/view'
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }

  // Simulated Apps Script Webhook behaviors
  if (u.startsWith('https://script.google.com/macros/s/')) {
    if (fetchMode === 'redirect_ok') {
      return new Response('', {
        status: 302,
        headers: { Location: 'https://script.googleusercontent.com/macros/echo?user_content_key=xyz123' }
      });
    }
    if (fetchMode === 'bot_sorry_html') {
      return new Response('<html><title>Sorry...</title><div class="g-recaptcha">Detected unusual traffic</div></html>', {
        status: 429,
        headers: { 'Content-Type': 'text/html' }
      });
    }
    if (fetchMode === 'login_required') {
      return new Response('<html><a href="https://accounts.google.com/ServiceLogin">Sign in - Google Accounts</a></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' }
      });
    }
  }

  if (u.startsWith('https://script.googleusercontent.com/macros/echo')) {
    assert.equal(m, 'GET', 'Redirect to script.googleusercontent.com must use GET');
    return new Response(JSON.stringify({
      status: 'success',
      folderId: 'webhook_folder_99',
      folderUrl: 'https://drive.google.com/drive/folders/webhook_folder_99',
      folderName: 'Giải Test Anti-Bot'
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }

  throw new Error('Unexpected fetch in test: ' + m + ' ' + u);
};

async function run() {
  // 1. Initialize schema + login Super Admin
  await worker.fetch(req('/api/session'), env, {});
  const loginRes = await worker.fetch(req('/api/auth/login', 'POST', {
    email: 'admin1@btcgiaidau.id.vn',
    password: 'BtcAdmin@2026!#1'
  }), env, {});
  assert.equal(loginRes.status, 200);
  const adminCookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];
  assert.ok(adminCookie.includes('dtr_session='), 'Admin session cookie required');

  // Create two tournaments
  const t1Res = await worker.fetch(req('/api/tournaments', 'POST', { title: 'Test Anti-Bot', sport: 'basketball_3x3' }, adminCookie), env, {});
  assert.equal(t1Res.status, 201);
  const t1 = await t1Res.json();

  const t2Res = await worker.fetch(req('/api/tournaments', 'POST', { title: 'Test OAuth Drive', sport: 'basketball_3x3' }, adminCookie), env, {});
  assert.equal(t2Res.status, 201);
  const t2 = await t2Res.json();

  // 2. Test Apps Script Webhook fallback with manual 302 -> GET redirect & NO dummy pdfBase64
  const saveHookRes = await worker.fetch(req('/api/admin/drive-config', 'POST', {
    webhookUrl: 'https://script.google.com/macros/s/AKfycbTEST123/exec'
  }, adminCookie), env, {});
  assert.equal(saveHookRes.status, 200);

  fetchLog.length = 0;
  fetchMode = 'redirect_ok';
  const initFolderRes = await worker.fetch(req(`/api/tournaments/${t1.id}/drive-folder`, 'POST', null, adminCookie), env, {});
  assert.equal(initFolderRes.status, 200);
  const initFolderBody = await initFolderRes.json();
  assert.equal(initFolderBody.mode, 'webhook');
  assert.equal(initFolderBody.folderId, 'webhook_folder_99');

  const scriptPost = fetchLog.find((c) => c.url.includes('script.google.com/macros/s/'));
  assert.ok(scriptPost, 'Must call Apps Script webhook');
  const sentPayload = JSON.parse(scriptPost.body);
  assert.equal(sentPayload.action, 'initFolder');
  assert.equal(sentPayload.pdfBase64, undefined, 'Must NOT upload dummy MINIMAL_PDF_BASE64 on initFolder');
  assert.equal(scriptPost.options.redirect, 'manual', 'Must follow redirects manually');

  // 3. Test Google anti-bot CAPTCHA detection -> botBlocked: true
  fetchMode = 'bot_sorry_html';
  const botRes = await worker.fetch(req('/api/drive/proxy', 'POST', {
    webhookUrl: 'https://script.google.com/macros/s/AKfycbCUSTOM/exec',
    tourId: t1.id,
    payload: { action: 'upload', fileName: 'match.pdf', pdfBase64: 'JVBERi0x' }
  }, adminCookie), env, {});
  assert.equal(botRes.status, 429);
  const botBody = await botRes.json();
  assert.equal(botBody.botBlocked, true, 'CAPTCHA/sorry page must set botBlocked=true');

  // 4. Test Google login redirect detection -> authBlocked: true
  fetchMode = 'login_required';
  const authRes = await worker.fetch(req('/api/drive/proxy', 'POST', {
    webhookUrl: 'https://script.google.com/macros/s/AKfycbCUSTOM/exec',
    tourId: t1.id,
    payload: { action: 'upload', fileName: 'match.pdf', pdfBase64: 'JVBERi0x' }
  }, adminCookie), env, {});
  assert.equal(authRes.status, 403);
  const authBody = await authRes.json();
  assert.equal(authBody.authBlocked, true);

  // 5. Test Central Drive OAuth 2.0 (Google Drive API v3) complete flow
  const startRes = await worker.fetch(req('/api/admin/drive-oauth/start', 'POST', {
    clientId: '1234567890-abcdefg.apps.googleusercontent.com',
    clientSecret: 'GOCSPX-super-secret-value-123'
  }, adminCookie), env, {});
  assert.equal(startRes.status, 200);
  const startBody = await startRes.json();
  assert.ok(startBody.authUrl.includes('accounts.google.com/o/oauth2/v2/auth'));
  assert.ok(startBody.authUrl.includes('drive.file'));
  const authUrlObj = new URL(startBody.authUrl);
  const oauthState = authUrlObj.searchParams.get('state');
  assert.ok(oauthState);

  const cbRes = await worker.fetch(req(`/api/admin/drive-oauth/callback?code=authcode1&state=${encodeURIComponent(oauthState)}`, 'GET', null, adminCookie), env, {});
  assert.equal(cbRes.status, 302);
  assert.equal(cbRes.headers.get('location'), 'https://btcgiaidau.id.vn/?adminDriveConnected=1');

  // Check GET /api/admin/drive-config never leaks clientSecret or refreshToken
  const cfgRes = await worker.fetch(req('/api/admin/drive-config', 'GET', null, adminCookie), env, {});
  assert.equal(cfgRes.status, 200);
  const cfgText = await cfgRes.text();
  assert.ok(!cfgText.includes('GOCSPX-super-secret-value-123'), 'clientSecret must NEVER leak to API response');
  assert.ok(!cfgText.includes('refresh-tok-secret-999'), 'refreshToken must NEVER leak to API response');
  const cfgBody = JSON.parse(cfgText);
  assert.equal(cfgBody.mode, 'oauth');
  assert.equal(cfgBody.oauth.connected, true);
  assert.equal(cfgBody.oauth.email, 'admin-drive@gmail.com');

  // Test OAuth-first folder creation (bypasses Apps Script!)
  fetchLog.length = 0;
  const oauthFolderRes = await worker.fetch(req(`/api/tournaments/${t2.id}/drive-folder`, 'POST', null, adminCookie), env, {});
  assert.equal(oauthFolderRes.status, 200);
  const oauthFolderBody = await oauthFolderRes.json();
  assert.equal(oauthFolderBody.mode, 'oauth');
  assert.equal(oauthFolderBody.folderId, 'tour_folder_oauth_2');
  assert.ok(!fetchLog.some((c) => c.url.includes('script.google.com')), 'OAuth mode must bypass script.google.com completely');
  assert.ok(fetchLog.some((c) => c.url.includes('/permissions')), 'Folder should be shared once upon creation');

  // Test OAuth-first PDF upload via /api/drive/proxy
  fetchLog.length = 0;
  const uploadRes = await worker.fetch(req('/api/drive/proxy', 'POST', {
    webhookUrl: 'central',
    tourId: t2.id,
    payload: {
      action: 'upload',
      fileName: '[Trận 01] Biên bản.pdf',
      pdfBase64: 'JVBERi0xLjQK'
    }
  }, adminCookie), env, {});
  assert.equal(uploadRes.status, 200);
  const uploadBody = await uploadRes.json();
  assert.equal(uploadBody.status, 'success');
  assert.equal(uploadBody.mode, 'oauth');
  assert.equal(uploadBody.fileId, 'pdf_oauth_file_777');
  const multipartCall = fetchLog.find((c) => c.url.startsWith('https://www.googleapis.com/upload/drive/v3/files'));
  assert.ok(multipartCall, 'Must upload PDF via Drive API v3 multipart');
  assert.ok(multipartCall.body.includes('Content-Transfer-Encoding: base64'));
  assert.ok(!fetchLog.some((c) => c.url.includes('/permissions')), 'Individual PDF uploads must NOT spam /permissions');

  // Test delete tournament trashes OAuth folder
  fetchLog.length = 0;
  const delRes = await worker.fetch(req(`/api/tournaments/${t2.id}`, 'DELETE', null, adminCookie), env, {});
  assert.equal(delRes.status, 200);
  const delBody = await delRes.json();
  assert.equal(delBody.driveCleanup.trashedFolder, true);
  assert.ok(fetchLog.some((c) => c.method === 'PATCH' && c.url.includes('tour_folder_oauth_2')));

  // Test disconnect
  const discRes = await worker.fetch(req('/api/admin/drive-oauth/disconnect', 'POST', {}, adminCookie), env, {});
  assert.equal(discRes.status, 200);
  const cfgAfter = await (await worker.fetch(req('/api/admin/drive-config', 'GET', null, adminCookie), env, {})).json();
  assert.equal(cfgAfter.oauth.connected, false);

  console.log('✓ All Drive anti-bot & Google Drive API v3 (OAuth 2.0) tests passed!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

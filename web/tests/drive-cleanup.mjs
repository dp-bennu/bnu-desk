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

// Also verify drive_connections & drive_jobs cleanup when those tables exist
sqlite.exec(`
  CREATE TABLE IF NOT EXISTS drive_connections (tour TEXT PRIMARY KEY, owner TEXT, token TEXT, folder TEXT, folder_name TEXT, updated_at TEXT);
  CREATE TABLE IF NOT EXISTS drive_jobs (id TEXT PRIMARY KEY, tour TEXT, sheet_id TEXT, version INTEGER, data TEXT, status TEXT, file_id TEXT, created_at TEXT);
  CREATE TABLE IF NOT EXISTS drive_oauth (id TEXT PRIMARY KEY, tour TEXT);
  CREATE TABLE IF NOT EXISTS sheet_assignments (id TEXT PRIMARY KEY, tour TEXT);
`);

const env = { DB: db, ASSETS: { fetch: async () => new Response('ok') } };
const webhookCalls = [];
let webhookShouldFail = false;

globalThis.fetch = async (url, options = {}) => {
  webhookCalls.push({ url: String(url), options, body: options.body ? JSON.parse(options.body) : null });
  if (webhookShouldFail) throw new Error('Simulated Drive outage');
  return new Response(JSON.stringify({
    status: 'success',
    action: 'deleteFolder',
    deletedFiles: 2,
    trashedFolder: true
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
};

const req = (path, method = 'GET', body = null, cookie = '') =>
  new Request('https://btcgiaidau.id.vn' + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(cookie ? { cookie } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });

async function run() {
  // 1. Seed schema via session request
  const initRes = await worker.fetch(req('/api/session'), env, {});
  assert.equal(initRes.status, 200);

  // Set central_drive_webhook
  const webhookUrl = 'https://script.google.com/macros/s/AKfycbTestWebhook123/exec';
  sqlite.prepare("INSERT INTO system_config (key, value, updated_at) VALUES ('central_drive_webhook', ?, ?)").run(webhookUrl, 'now');

  // Create owner + session + admin session
  const now = new Date().toISOString();
  const shaHex = (s) => [...new Uint8Array(webcrypto.subtle ? [] : [])];
  const hashTok = async (t) => Array.from(new Uint8Array(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))).map(b => b.toString(16).padStart(2, '0')).join('');
  sqlite.prepare("INSERT INTO users (id, name, email, password_hash, salt, role, plan, paid_until, created_at) VALUES ('usr_owner', 'BTC Test', 'owner@test.com', 'h', 's', 'user', 'paid', ?, ?)").run(Date.now() + 86400000, now);
  sqlite.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, 'usr_owner', ?, ?)").run(await hashTok('tok_owner'), Date.now() + 86400000, now);
  sqlite.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, 'usr_admin1', ?, ?)").run(await hashTok('tok_admin'), Date.now() + 86400000, now);

  // 2. Test DELETE /api/tournaments/:id clears Drive archive via central webhook + DB tables
  const tourId = 'g-drive-del-1';
  const tourData = {
    version: 1,
    tournamentId: tourId,
    title: 'Giai Test Drive 2026',
    driveFolderId: '1AbCdEfGhIjKlMnOpQr',
    driveFolderUrl: 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQr',
    driveFolderName: 'Giải Giai Test Drive 2026',
    driveJobs: [{ id: 'j1', name: 'T1.pdf', fileUrl: 'https://drive.google.com/file/d/1FileInJobAAAAAAAA/view' }],
    divisions: [{
      id: 'd1',
      matches: [{ id: 'm1', driveUrl: 'https://drive.google.com/file/d/1MatchFileBBBBBBB/view' }]
    }]
  };
  sqlite.prepare('INSERT INTO tournaments (id, owner, title, data, revision, updated_at) VALUES (?, ?, ?, ?, 1, ?)').run(tourId, 'usr_owner', tourData.title, JSON.stringify(tourData), now);
  sqlite.prepare('INSERT INTO ctv_codes (tour, code, code_hash, generation, enabled, created_at) VALUES (?, ?, ?, 1, 1, ?)').run(tourId, 'CTV12345', 'hash123', now);
  sqlite.prepare('INSERT INTO central_sheets (id, tour, div, match, version, data, finalized, actor, request_id, updated_at) VALUES (?, ?, ?, ?, 1, ?, 1, ?, ?, ?)').run('s1', tourId, 'd1', 'm1', '{}', 'BTC', 'r1', now);
  sqlite.prepare('INSERT INTO drive_jobs (id, tour, sheet_id, version, data, status, file_id, created_at) VALUES (?, ?, ?, 1, ?, ?, ?, ?)').run('dj1', tourId, 's1', '{}', 'saved', '1DbJobFileCCCCCCC', now);

  const delRes = await worker.fetch(req('/api/tournaments/' + tourId, 'DELETE', null, 'dtr_session=tok_owner'), env, {});
  assert.equal(delRes.status, 200);
  const delJson = await delRes.json();
  assert.equal(delJson.ok, true);
  assert.equal(delJson.driveCleanup.webhookCalled, true);
  assert.equal(delJson.driveCleanup.webhookOk, true);
  assert.equal(delJson.driveCleanup.trashedFolder, true);
  assert.equal(delJson.driveCleanup.deletedFiles, 2);

  assert.equal(webhookCalls.length, 1);
  assert.equal(webhookCalls[0].url, webhookUrl);
  assert.equal(webhookCalls[0].body.action, 'deleteFolder');
  assert.equal(webhookCalls[0].body.folderId, '1AbCdEfGhIjKlMnOpQr');
  assert.deepEqual(
    webhookCalls[0].body.fileIds.sort(),
    ['1DbJobFileCCCCCCC', '1FileInJobAAAAAAAA', '1MatchFileBBBBBBB'].sort(),
    'All archive file IDs from matches, driveJobs, and D1 drive_jobs must be sent for deletion'
  );
  assert.equal(sqlite.prepare('SELECT COUNT(*) c FROM tournaments WHERE id=?').get(tourId).c, 0);
  assert.equal(sqlite.prepare('SELECT COUNT(*) c FROM ctv_codes WHERE tour=?').get(tourId).c, 0);
  assert.equal(sqlite.prepare('SELECT COUNT(*) c FROM central_sheets WHERE tour=?').get(tourId).c, 0);
  assert.equal(sqlite.prepare('SELECT COUNT(*) c FROM drive_jobs WHERE tour=?').get(tourId).c, 0);

  // 3. Test resilience when Drive webhook fails/errors — tournament must still be permanently deleted in DB
  const tourIdFail = 'g-drive-del-2';
  sqlite.prepare('INSERT INTO tournaments (id, owner, title, data, revision, updated_at) VALUES (?, ?, ?, ?, 1, ?)').run(tourIdFail, 'usr_owner', 'Giai FailSafe', JSON.stringify({ ...tourData, tournamentId: tourIdFail }), now);
  webhookShouldFail = true;
  const delFailRes = await worker.fetch(req('/api/tournaments/' + tourIdFail, 'DELETE', null, 'dtr_session=tok_owner'), env, {});
  assert.equal(delFailRes.status, 200);
  assert.equal(sqlite.prepare('SELECT COUNT(*) c FROM tournaments WHERE id=?').get(tourIdFail).c, 0, 'DB tournament must still delete even if Drive webhook is unreachable');

  // 4. Test POST /api/admin/delete-user cascade also deletes tournament Drive archives
  webhookShouldFail = false;
  const tourUserDel = 'g-drive-user-del';
  sqlite.prepare('INSERT INTO tournaments (id, owner, title, data, revision, updated_at) VALUES (?, ?, ?, ?, 1, ?)').run(tourUserDel, 'usr_owner', 'Giai User Cascade', JSON.stringify({ ...tourData, tournamentId: tourUserDel, driveFolderId: '1UserCascadeFolderID' }), now);
  const beforeCalls = webhookCalls.length;
  const adminDelRes = await worker.fetch(req('/api/admin/delete-user', 'POST', { userId: 'usr_owner' }, 'dtr_session=tok_admin'), env, {});
  assert.equal(adminDelRes.status, 200);
  assert.equal(webhookCalls.length, beforeCalls + 1);
  assert.equal(webhookCalls.at(-1).body.action, 'deleteFolder');
  assert.equal(webhookCalls.at(-1).body.folderId, '1UserCascadeFolderID');
  assert.equal(sqlite.prepare('SELECT COUNT(*) c FROM tournaments WHERE id=?').get(tourUserDel).c, 0);

  // 5. Verify Google Apps Script template doPost('deleteFolder') actually trashes folder & files without creating folders
  const appJs = fs.readFileSync('public/app.js', 'utf8');
  const gasStart = appJs.indexOf('function getGoogleAppsScriptTemplate()');
  const gasEnd = appJs.indexOf('\nfunction copyAppsScriptCode()');
  assert.ok(gasStart >= 0 && gasEnd > gasStart, 'getGoogleAppsScriptTemplate must exist');
  const gasCtx = {};
  vm.runInNewContext(appJs.slice(gasStart, gasEnd), gasCtx);
  const gasCode = gasCtx.getGoogleAppsScriptTemplate();

  const trashedItems = [];
  let createdFolderCount = 0;
  const makeIter = (arr) => {
    let idx = 0;
    return { hasNext: () => idx < arr.length, next: () => arr[idx++] };
  };
  const fakeFolder = {
    getFiles: () => makeIter([
      { isTrashed: () => false, setTrashed: (v) => { if (v) trashedItems.push('folder-file-1'); } },
      { isTrashed: () => false, setTrashed: (v) => { if (v) trashedItems.push('folder-file-2'); } }
    ]),
    isTrashed: () => false,
    setTrashed: (v) => { if (v) trashedItems.push('folder-self'); }
  };
  const gasSandbox = {
    DriveApp: {
      getFolderById: (id) => (id === '1AbCdEfGhIjKlMnOpQr' ? fakeFolder : null),
      getFoldersByName: () => makeIter([]),
      createFolder: () => { createdFolderCount++; return fakeFolder; },
      getFileById: (fid) => ({ isTrashed: () => false, setTrashed: (v) => { if (v) trashedItems.push('explicit-' + fid); } })
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (txt) => ({ setMimeType: () => txt })
    },
    Utilities: {}
  };
  vm.runInNewContext(gasCode, gasSandbox);
  const gasOut = JSON.parse(gasSandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'deleteFolder',
        folderId: '1AbCdEfGhIjKlMnOpQr',
        folderName: 'Giải Test',
        fileIds: ['1ExtraFile']
      })
    }
  }));
  assert.equal(gasOut.status, 'success');
  assert.equal(gasOut.trashedFolder, true);
  assert.equal(gasOut.deletedFiles, 3);
  assert.equal(createdFolderCount, 0, 'deleteFolder must never create any new folder on Drive');
  assert.deepEqual(trashedItems.sort(), ['explicit-1ExtraFile', 'folder-file-1', 'folder-file-2', 'folder-self'].sort());

  console.log('PASS: Worker DELETE /api/tournaments/:id, admin/delete-user cascade, webhook failsafe, and Apps Script deleteFolder verified!');
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});

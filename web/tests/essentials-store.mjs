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
      bind(...args) { this.args = args; return this; },
      async first() { return sqlite.prepare(sql).get(...this.args) || null; },
      async all() { return { results: sqlite.prepare(sql).all(...this.args) }; },
      async run() { return this.sync(); },
      sync() {
        const res = sqlite.prepare(sql).run(...this.args);
        return { meta: { changes: Number(res.changes) } };
      }
    };
  },
  async exec(sql) { sqlite.exec(sql); },
  async batch(statements) {
    sqlite.exec('BEGIN');
    try {
      const results = statements.map(s => s.sync());
      sqlite.exec('COMMIT');
      return results;
    } catch (e) { sqlite.exec('ROLLBACK'); throw e; }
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

async function run() {
  await worker.fetch(req('/api/session'), env, {});
  const hashTok = async (t) => Array.from(new Uint8Array(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))).map(b => b.toString(16).padStart(2, '0')).join('');
  const now = new Date().toISOString();
  sqlite.prepare("INSERT INTO users (id, name, email, password_hash, salt, role, plan, paid_until, created_at) VALUES ('usr_regular', 'BTC Regular', 'btc@test.com', 'h', 's', 'user', 'free', 0, ?)").run(now);
  sqlite.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, 'usr_regular', ?, ?)").run(await hashTok('tok_user'), Date.now() + 86400000, now);
  sqlite.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, 'usr_admin1', ?, ?)").run(await hashTok('tok_admin'), Date.now() + 86400000, now);

  // 1. Initial public GET returns items: null cleanly
  const pub0 = await (await worker.fetch(req('/api/essentials'), env, {})).json();
  assert.equal(pub0.ok, true);
  assert.equal(pub0.items, null);

  // 2. Non-admin cannot modify essentials (403)
  const denied = await worker.fetch(req('/api/admin/essentials', 'POST', { items: [] }, 'dtr_session=tok_user'), env, {});
  assert.equal(denied.status, 403);

  // 3. Super Admin XSS link & SVG data URI rejection
  const badLink = await worker.fetch(req('/api/admin/essentials', 'POST', {
    items: [{ name: 'Bóng XSS', linkUrl: 'javascript:alert(1)' }]
  }, 'dtr_session=tok_admin'), env, {});
  assert.equal(badLink.status, 400);
  const badSvg = await worker.fetch(req('/api/admin/essentials', 'POST', {
    items: [{ name: 'Bóng SVG XSS', imageUrl: 'data:image/svg+xml;base64,PHN2Zy8+' }]
  }, 'dtr_session=tok_admin'), env, {});
  assert.equal(badSvg.status, 400);

  // 4. Super Admin saves custom basketball (with uploaded raster image data URL) & affiliate items
  const samplePngDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const saveRes = await worker.fetch(req('/api/admin/essentials', 'POST', {
    items: [
      {
        id: 'ball-bennu-3x3',
        name: 'Bóng rổ Bennu Pro 3x3',
        category: 'ball',
        badge: 'NGUỒN RIÊNG',
        priceText: '650.000đ',
        sourceLabel: 'Kho Bennu Đan Phượng',
        ctaLabel: 'Nhắn Zalo đặt sỉ',
        desc: 'Bóng thi đấu chính thức của giải.',
        imageUrl: samplePngDataUrl,
        linkUrl: 'https://shopee.vn/bong-ro-3x3-bennu',
        contactFanpage: true,
        featured: true,
        active: true
      },
      {
        id: 'whistle-fox40',
        name: 'Còi trọng tài Fox 40 Classic',
        category: 'equipment',
        badge: 'AFFILIATE',
        priceText: '190.000đ',
        sourceLabel: 'Shopee Affiliate',
        desc: 'Âm chuẩn sân thi đấu.',
        linkUrl: 'https://shope.ee/fox40',
        contactFanpage: false,
        active: false
      }
    ]
  }, 'dtr_session=tok_admin'), env, {});
  assert.equal(saveRes.status, 200);
  const saveJson = await saveRes.json();
  assert.equal(saveJson.ok, true);
  assert.equal(saveJson.items.length, 2);
  assert.equal(saveJson.items[0].imageUrl, samplePngDataUrl);
  assert.equal(saveJson.items[0].ctaLabel, 'Nhắn Zalo đặt sỉ');
  assert.equal(saveJson.items[0].contactFanpage, true);
  assert.equal(saveJson.items[1].active, false);

  // 5. Public GET returns the saved items & uploaded image for all users
  const pub1 = await (await worker.fetch(req('/api/essentials'), env, {})).json();
  assert.equal(pub1.items.length, 2);
  assert.equal(pub1.items[0].name, 'Bóng rổ Bennu Pro 3x3');
  assert.equal(pub1.items[0].imageUrl, samplePngDataUrl);
  assert.equal(pub1.items[0].linkUrl, 'https://shopee.vn/bong-ro-3x3-bennu');

  // 6. Click tracking counts valid item IDs and ignores unknown IDs
  await worker.fetch(req('/api/essentials/click', 'POST', { id: 'ball-bennu-3x3' }), env, {});
  await worker.fetch(req('/api/essentials/click', 'POST', { id: 'ball-bennu-3x3' }), env, {});
  await worker.fetch(req('/api/essentials/click', 'POST', { id: 'nonexistent-id' }), env, {});

  const adminGetRes = await worker.fetch(req('/api/admin/essentials', 'GET', null, 'dtr_session=tok_admin'), env, {});
  assert.match(adminGetRes.headers.get('cache-control') || '', /no-store/);
  const adminGet = await adminGetRes.json();
  assert.equal(adminGet.clicks['ball-bennu-3x3'], 2);
  assert.equal(adminGet.clicks['nonexistent-id'], undefined);

  // 7. Direct web order endpoint is removed (404)
  const removedOrderRes = await worker.fetch(req('/api/essentials/order', 'POST', {}), env, {});
  assert.equal(removedOrderRes.status, 404);

  // 8. Verify frontend HTML shell, CSP img-src & app.js integration
  const deskHtml = fs.readFileSync('app/desk-html.ts', 'utf8');
  assert.ok(deskHtml.includes('sideEssentialSlot'), 'app/desk-html.ts must contain #sideEssentialSlot in left sidebar');
  assert.ok(fs.readFileSync('public/_headers', 'utf8').includes("img-src 'self' data: blob: https:;"));
  assert.ok(fs.readFileSync('app/route.ts', 'utf8').includes("img-src 'self' data: blob: https:;"));

  console.log('PASS: Essentials public API, click tracking, Fanpage contact mode, Super Admin auth & XSS guards, CSP, and D1 persistence verified!');
}

run().catch(err => {
  console.error(err);
  process.exitCode = 1;
});

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const projDir = path.resolve(root, '..');
const pagesDist = path.join(root, 'pages-dist');
const distPages = path.join(projDir, 'dist-pages');
const cfPagesDeploy = path.join(projDir, 'cloudflare-pages-deploy');

console.log('1. Đang đồng bộ server scoresheet template...');
const tmplResult = spawnSync(process.execPath, [path.join(root, 'scripts/generate-server-scoresheet.mjs')], { stdio: 'inherit' });
if (tmplResult.status !== 0) {
  throw new Error('Lỗi khi chạy generate-server-scoresheet.mjs');
}

console.log('2. Đang bundle giao diện độc lập mới nhất...');
const bundleResult = spawnSync(process.execPath, [path.join(root, 'scripts/bundle-all.mjs')], { stdio: 'inherit' });
if (bundleResult.status !== 0) {
  throw new Error('Lỗi khi chạy bundle-all.mjs');
}

for (const policyFile of ['privacy-policy.html', 'terms-of-service.html', 'cookie-policy.html', 'refund-policy.html', 'logo.png']) {
  const pSrc = path.join(root, 'public', policyFile);
  if (fs.existsSync(pSrc)) {
    fs.copyFileSync(pSrc, path.join(projDir, policyFile));
  }
}

function packageDir(targetDir) {
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(targetDir, { recursive: true });

  // 1. Copy all public static assets (images, manifest, css, js, policies)
  const publicDir = path.join(root, 'public');
  if (fs.existsSync(publicDir)) {
    fs.cpSync(publicDir, targetDir, { recursive: true });
  }

  // 2. Copy freshly bundled standalone HTMLs from project root
  const htmlFiles = [
    'index.html',
    'scoresheet.html',
    'scoreboard.html',
    'bam-diem.html',
    'chieu-diem.html',
    'DTR-Tournament-Desk.html',
    'bien-ban-fiba-5x5.html'
  ];
  for (const file of htmlFiles) {
    const src = path.join(projDir, file);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(targetDir, file));
    }
  }

  // 3. Copy Native Cloudflare Pages Worker and config from ops/
  const opsDir = path.join(root, 'ops');
  fs.copyFileSync(path.join(opsDir, '_worker.js'), path.join(targetDir, '_worker.js'));
  fs.copyFileSync(path.join(opsDir, '_routes.json'), path.join(targetDir, '_routes.json'));
  fs.copyFileSync(path.join(opsDir, '_redirects'), path.join(targetDir, '_redirects'));

  // 4. Ensure _headers is present
  const headersSrc = path.join(publicDir, '_headers');
  if (fs.existsSync(headersSrc)) {
    fs.copyFileSync(headersSrc, path.join(targetDir, '_headers'));
  }
}

console.log('2. Đang đóng gói Cloudflare Pages vào pages-dist...');
packageDir(pagesDist);

console.log('3. Đang đồng bộ dist-pages và cloudflare-pages-deploy...');
packageDir(distPages);
packageDir(cfPagesDeploy);

console.log('✓ Đã đóng gói Cloudflare Pages thành công với đầy đủ Native Worker API (Đăng nhập, D1 DB, Bấm điểm, Biên bản).');

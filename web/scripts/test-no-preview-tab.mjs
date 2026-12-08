import { chromium } from 'playwright';
import http from 'http';
import fs from 'fs';
import path from 'path';

const PORT = 8097;
const ROOT_DIR = path.resolve('..');

const MIME = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.json': 'application/json'
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  if (url.pathname.startsWith('/api/')) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, isOwner: true, isCTV: true, revision: 1, data: null, assignments: [] }));
    return;
  }
  let filePath = path.join(ROOT_DIR, url.pathname === '/' ? 'index.html' : url.pathname);
  if (!fs.existsSync(filePath)) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const ext = path.extname(filePath);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, async () => {
  const browser = await chromium.launch({ headless: true });

  const testState = {
    id: 'tour-mobile-test',
    title: 'GIẢI ĐẤU THỬ NGHIỆM',
    sport: 'basketball_3x3',
    divisions: [
      {
        id: 'div-1',
        name: 'Hạng A',
        sport: 'basketball_3x3',
        teams: [
          { id: 't1', name: 'QÙQWF', players: [{ name: 'V. BARSE', no: '12' }] },
          { id: 't2', name: 'ÁD', players: [{ name: 'J. BUCETA', no: '7' }] }
        ],
        matches: [
          { id: 'm1', matchNo: 1, stage: 'group', group: 'A', a: 't1', b: 't2', score: [14, 12], court: 'Sân 1', status: 'in_progress', scoresheet: { teamA: { name: 'QÙQWF', fouls: 4, timeouts: 0, players: [] }, teamB: { name: 'ÁD', fouls: 5, timeouts: 1, players: [] }, history: [] } }
        ]
      }
    ]
  };

  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(400);

    await page.evaluate((ts) => {
      window.setTestTournamentState(ts, true);
      window.openScoresheetScreen('div-1', 'm1', 'info');
    }, testState);
    await page.waitForTimeout(500);

    const tabsInfo = await page.evaluate(() => {
      const tabs = Array.from(document.querySelectorAll('.scoresheet-tabs .scoresheet-tab-btn')).map(b => b.textContent.trim());
      const hasPreviewTab = Boolean(document.getElementById('tabBtn_preview'));
      const hasPreviewPanel = Boolean(document.getElementById('scoresheetTabContent_preview'));
      return { tabs, hasPreviewTab, hasPreviewPanel };
    });
    console.log('Scoresheet tabs:', tabsInfo);

    await page.screenshot({ path: '/Users/lecminh/.gemini/antigravity/brain/ade0fc2d-ce1f-4d8f-9842-af5874c86281/verify_tabs_no_preview.png' });
    console.log('Saved verify_tabs_no_preview.png');
  } finally {
    await browser.close();
    server.close();
  }
});

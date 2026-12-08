import { chromium } from 'playwright';
import http from 'http';
import fs from 'fs';
import path from 'path';

const PORT = 8093;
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
          { id: 't1', name: 'QÙQWF', players: [{ name: 'V. BARSE', no: '12' }, { name: 'P. HANT', no: '9' }, { name: 'M. LE', no: '89' }, { name: 'K. DO', no: '80' }, { name: 'S. NGUYEN', no: '1' }] },
          { id: 't2', name: 'ÁD', players: [{ name: 'J. BUCETA', no: '7' }, { name: 'A. VAQUERA', no: '10' }, { name: 'T. TRAN', no: '23' }, { name: 'B. PHAM', no: '30' }] }
        ],
        matches: [
          {
            id: 'm1',
            matchNo: 1,
            stage: 'group',
            group: 'A',
            a: 't1',
            b: 't2',
            score: [14, 12],
            court: 'Sân 1',
            status: 'in_progress',
            scoresheet: {
              teamA: { name: 'QÙQWF', fouls: 4, timeouts: 0, players: [{ name: 'V. BARSE', no: '12', inGame: true }, { name: 'P. HANT', no: '9', inGame: true }, { name: 'M. LE', no: '89', inGame: true }, { name: 'K. DO', no: '80', inGame: true }] },
              teamB: { name: 'ÁD', fouls: 5, timeouts: 1, players: [{ name: 'J. BUCETA', no: '7', inGame: true }, { name: 'A. VAQUERA', no: '10', inGame: true }, { name: 'T. TRAN', no: '23', inGame: true }, { name: 'B. PHAM', no: '30', inGame: true }] },
              history: []
            }
          }
        ]
      }
    ]
  };

  try {
    const context = await browser.newContext({
      viewport: { width: 844, height: 390 },
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/604.1',
      isMobile: true,
      hasTouch: true
    });
    const page = await context.newPage();

    await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(400);

    await page.evaluate((ts) => {
      window.setTestTournamentState(ts, true);
      window.openScoresheetScreen('div-1', 'm1', 'fastpad');
    }, testState);
    await page.waitForSelector('.fiba-fast-pad', { timeout: 8000 });

    // Open toolbar and click "Chia đôi"
    await page.click('#btnToggleScoresheetToolbar');
    await page.waitForTimeout(300);
    await page.click('button[data-mode="split"]');
    await page.waitForTimeout(400);

    // In split mode on mobile: check control pane width (should be ~828px full width!)
    const splitMetrics = await page.evaluate(() => {
      const ws = document.querySelector('.scoresheet-workstation');
      const pane = document.querySelector('.scoresheet-control-pane');
      const preview = document.querySelector('.scoresheet-live-preview-pane');
      return {
        hasModeSplit: ws.classList.contains('mode-split'),
        controlWidth: Math.round(pane.getBoundingClientRect().width),
        previewWidth: Math.round(preview.getBoundingClientRect().width),
        previewTop: Math.round(preview.getBoundingClientRect().top),
        controlTop: Math.round(pane.getBoundingClientRect().top)
      };
    });
    console.log('Split mode metrics on mobile:', splitMetrics);

    const screenshotPath = '/Users/lecminh/.gemini/antigravity/brain/ade0fc2d-ce1f-4d8f-9842-af5874c86281/verify_landscape_split_stacked.png';
    await page.screenshot({ path: screenshotPath });
    console.log(`Saved screenshot to: ${screenshotPath}`);

    await context.close();
  } finally {
    await browser.close();
    server.close();
  }
});

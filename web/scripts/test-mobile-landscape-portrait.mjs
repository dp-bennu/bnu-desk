import { chromium } from 'playwright';
import path from 'path';
import http from 'http';
import fs from 'fs';

const ARTIFACT_DIR = '/Users/lecminh/.gemini/antigravity/brain/ade0fc2d-ce1f-4d8f-9842-af5874c86281';

const MIME = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.json': 'application/json'
};

async function startServer() {
  const root = path.resolve('..');
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1:4581');
    if (url.pathname.startsWith('/api/')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, isOwner: true, isCTV: true, revision: 1, data: null, assignments: [] }));
      return;
    }
    let filePath = path.join(root, url.pathname === '/' ? 'index.html' : url.pathname);
    if (!fs.existsSync(filePath)) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });

  await new Promise(resolve => server.listen(4581, '127.0.0.1', resolve));
  return server;
}

async function run() {
  const server = await startServer();
  const browser = await chromium.launch({ headless: true });

  const testState3x3 = {
    id: 'tour-3x3-test',
    title: 'GIẢI BÓNG RỔ 3X3 HÀ NỘI 2026',
    sport: 'basketball_3x3',
    divisions: [
      {
        id: 'div-3x3',
        name: 'Hạng A 3x3',
        sport: 'basketball_3x3',
        teams: [
          { id: 't1', name: 'QỪQWF BC', players: [{ name: 'V. BARSE', no: '12' }, { name: 'P. HANT', no: '9' }, { name: 'M. LE', no: '89' }, { name: 'K. DO', no: '80' }, { name: 'S. NGUYEN', no: '1' }] },
          { id: 't2', name: 'ÁD BC', players: [{ name: 'J. BUCETA', no: '7' }, { name: 'A. VAQUERA', no: '10' }, { name: 'T. TRAN', no: '23' }, { name: 'B. PHAM', no: '30' }] }
        ],
        matches: [
          {
            id: 'm1',
            matchNo: 1,
            a: 't1',
            b: 't2',
            sport: 'basketball_3x3',
            round: 1,
            stage: 'group'
          }
        ]
      }
    ]
  };

  const testState5x5 = {
    id: 'tour-5x5-test',
    title: 'GIẢI BÓNG RỔ 5X5 VĐQG 2026',
    sport: 'basketball_5x5',
    divisions: [
      {
        id: 'div-5x5',
        name: 'Vô địch Quốc gia 5x5',
        sport: 'basketball_5x5',
        teams: [
          { id: 't1', name: 'SAIGON HEAT', players: [{ name: 'D. THAI', no: '0' }, { name: 'T. WAALE', no: '2' }, { name: 'V. BARSE', no: '4' }, { name: 'P. HANT', no: '5' }, { name: 'C. TRAN', no: '7' }, { name: 'M. LE', no: '11' }, { name: 'H. NGUYEN', no: '12' }, { name: 'K. DO', no: '21' }, { name: 'B. VO', no: '23' }] },
          { id: 't2', name: 'HANOI BUFFALOES', players: [{ name: 'D. DINH', no: '1' }, { name: 'T. CONG', no: '3' }, { name: 'J. BUCETA', no: '7' }, { name: 'A. VAQUERA', no: '10' }, { name: 'Q. NGUYEN', no: '14' }, { name: 'T. TRAN', no: '15' }, { name: 'B. PHAM', no: '24' }, { name: 'L. HOANG', no: '32' }] }
        ],
        matches: [
          {
            id: 'm1',
            matchNo: 1,
            a: 't1',
            b: 't2',
            sport: 'basketball_5x5',
            round: 1,
            stage: 'group'
          }
        ]
      }
    ]
  };

  // 1. Landscape 3x3 (844 x 390)
  const pageLandscape = await browser.newPage({
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true
  });

  await pageLandscape.goto('http://127.0.0.1:4581/');
  await pageLandscape.waitForTimeout(400);

  await pageLandscape.evaluate(async (state) => {
    window.setTestTournamentState(state, true);
    window.openScoresheetScreen('div-3x3', 'm1', 'fastpad');
  }, testState3x3);
  await pageLandscape.waitForTimeout(500);

  const lsCheck = await pageLandscape.evaluate(() => {
    const tl = document.querySelector('.scoresheet-top-left').getBoundingClientRect();
    const hud = document.querySelector('.scoresheet-live-hud').getBoundingClientRect();
    const liveTag = document.querySelector('#hudLiveTag');
    const chipLabel = document.querySelector('.player-chip-btn.btn-chip-none .chip-none-label').textContent.trim();
    return {
      sameRow: Math.abs(tl.top - hud.top) < 15,
      hudRight: hud.left > tl.left,
      hasLiveTag: liveTag !== null,
      chipLabel
    };
  });
  console.log('[LANDSCAPE 3X3 CHECK]', lsCheck);

  await pageLandscape.screenshot({ path: path.join(ARTIFACT_DIR, 'final_landscape_3x3.png') });
  console.log('✓ Captured final_landscape_3x3.png');

  // 2. Landscape 5x5 (844 x 390)
  await pageLandscape.evaluate(async (state) => {
    window.setTestTournamentState(state, true);
    window.openScoresheetScreen('div-5x5', 'm1', 'fastpad');
  }, testState5x5);
  await pageLandscape.waitForTimeout(500);

  await pageLandscape.screenshot({ path: path.join(ARTIFACT_DIR, 'final_landscape_5x5.png') });
  console.log('✓ Captured final_landscape_5x5.png');

  // 3. Portrait 3x3 Single Team (390 x 844)
  const pagePortrait = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true
  });

  await pagePortrait.goto('http://127.0.0.1:4581/');
  await pagePortrait.waitForTimeout(400);

  await pagePortrait.evaluate(async (state) => {
    window.setTestTournamentState(state, true);
    window.openScoresheetScreen('div-3x3', 'm1', 'fastpad');
  }, testState3x3);
  await pagePortrait.waitForTimeout(500);

  await pagePortrait.screenshot({ path: path.join(ARTIFACT_DIR, 'final_portrait_3x3_single.png') });
  console.log('✓ Captured final_portrait_3x3_single.png');

  // 4. Portrait 3x3 Both Teams (390 x 844)
  await pagePortrait.evaluate(() => {
    window.setScoresheetMobileActiveTeam('both');
  });
  await pagePortrait.waitForTimeout(400);
  await pagePortrait.screenshot({ path: path.join(ARTIFACT_DIR, 'final_portrait_3x3_both.png') });
  console.log('✓ Captured final_portrait_3x3_both.png');

  // 5. Portrait 5x5 Both Teams (390 x 844)
  await pagePortrait.evaluate(async (state) => {
    window.setTestTournamentState(state, true);
    window.openScoresheetScreen('div-5x5', 'm1', 'fastpad');
    window.setScoresheetMobileActiveTeam('both');
  }, testState5x5);
  await pagePortrait.waitForTimeout(500);
  await pagePortrait.screenshot({ path: path.join(ARTIFACT_DIR, 'final_portrait_5x5_both.png') });
  console.log('✓ Captured final_portrait_5x5_both.png');

  await browser.close();
  await new Promise(res => server.close(res));
}

run().catch(console.error);

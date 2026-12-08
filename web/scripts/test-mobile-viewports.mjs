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
    const url = new URL(req.url, 'http://127.0.0.1:4567');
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

  await new Promise(resolve => server.listen(4567, '127.0.0.1', resolve));
  return server;
}

async function main() {
  const server = await startServer();
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true
  });
  const page = await context.newPage();
  page.on('console', msg => console.log('PAGE LOG:', msg.text()));
  page.on('pageerror', err => console.log('PAGE ERROR:', err.message));

  await page.goto('http://127.0.0.1:4567/');
  await page.waitForTimeout(500);

  // Setup state and load tournament
  const res = await page.evaluate(async () => {
    const testState = {
      id: 'tour-mobile-test',
      title: 'GIẢI BÓNG RỔ TOÀN QUỐC 2026',
      sport: 'basketball_5x5',
      divisions: [
        {
          id: 'div-1',
          name: 'Hạng A 5x5',
          sport: 'basketball_5x5',
          teams: [
            { id: 't1', name: 'GLOBAL BC', players: [{ name: 'V. BARSE', no: '4' }, { name: 'P. HANT', no: '5' }] },
            { id: 't2', name: 'GRACIA BC', players: [{ name: 'J. BUCETA', no: '3' }, { name: 'A. VAQUERA', no: '4' }] }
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
    if (typeof window.setTestTournamentState === 'function') {
      window.setTestTournamentState(testState, true);
    }
    console.log('Calling openLiveScoreboard...');
    await window.openLiveScoreboard('div-1', 'm1');
    const sb = document.getElementById('liveScoreboard');
    return { sbDisplay: sb ? sb.style.display : 'none', sbHtmlLen: sb ? sb.innerHTML.length : 0 };
  });
  console.log('Evaluate result:', res);
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'mobile_scoreboard_initial.png') });
  console.log('✓ Captured mobile_scoreboard_initial.png');

  // Now open Scoresheet Fastpad
  await page.evaluate(() => {
    window.closeLiveScoreboard();
    window.openScoresheetScreen('div-1', 'm1', 'fastpad');
  });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'mobile_scoresheet_fastpad.png') });
  console.log('✓ Captured mobile_scoresheet_fastpad.png');

  // Switch to Team B tab
  await page.evaluate(() => {
    window.setScoresheetMobileActiveTeam('B');
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'mobile_scoresheet_team_b.png') });
  console.log('✓ Captured mobile_scoresheet_team_b.png');

  // Switch to 'sheet' view mode on mobile
  await page.evaluate(() => {
    window.setScoresheetMobileViewMode('sheet');
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'mobile_scoresheet_sheet.png') });
  console.log('✓ Captured mobile_scoresheet_sheet.png');

  // Switch to 'split' view mode on mobile
  await page.evaluate(() => {
    window.setScoresheetMobileViewMode('split');
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'mobile_scoresheet_split.png') });
  console.log('✓ Captured mobile_scoresheet_split.png');

  await browser.close();
  await new Promise(resolve => server.close(resolve));
}

main().catch(console.error);

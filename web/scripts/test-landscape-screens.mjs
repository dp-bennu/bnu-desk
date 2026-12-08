import { chromium } from 'playwright';
import http from 'http';
import fs from 'fs';
import path from 'path';

const PORT = 8096;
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
  console.log(`Server listening on port ${PORT}`);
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
      viewport: { width: 844, height: 390 }, // iPhone Landscape
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/604.1',
      isMobile: true,
      hasTouch: true
    });
    const page = await context.newPage();

    // 1. Home / Login Page in Landscape
    await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(500);

    // Open login modal
    await page.evaluate(() => {
      if (typeof window.authDialog === 'function') {
        window.authDialog();
      }
    });
    await page.waitForTimeout(400);

    const loginModalVis = await page.evaluate(() => {
      const modal = document.getElementById('modal');
      return modal && modal.open;
    });
    console.log('Login modal open in landscape:', loginModalVis);

    const scLogin = '/Users/lecminh/.gemini/antigravity/brain/ade0fc2d-ce1f-4d8f-9842-af5874c86281/verify_login_modal_landscape.png';
    await page.screenshot({ path: scLogin });
    console.log(`Saved login modal screenshot to: ${scLogin}`);

    // Close modal
    await page.evaluate(() => {
      if (typeof window.closeModal === 'function') window.closeModal();
    });
    await page.waitForTimeout(200);

    // 2. Web Bấm Điểm (Scoreboard) in Landscape
    await page.evaluate((ts) => {
      window.setTestTournamentState(ts, true);
      window.openLiveScoreboard('div-1', 'm1');
    }, testState);
    await page.waitForTimeout(500);

    const scoreboardState = await page.evaluate(() => {
      const sb = document.getElementById('liveScoreboard');
      const scr = document.getElementById('scoresheetScreen');
      return {
        scoreboardDisplay: sb ? window.getComputedStyle(sb).display : null,
        scoresheetDisplay: scr ? window.getComputedStyle(scr).display : null,
        arenaVisible: document.querySelector('.scoreboard-arena') ? window.getComputedStyle(document.querySelector('.scoreboard-arena')).display !== 'none' : false
      };
    });
    console.log('Scoreboard state in landscape:', scoreboardState);

    const scScoreboard = '/Users/lecminh/.gemini/antigravity/brain/ade0fc2d-ce1f-4d8f-9842-af5874c86281/verify_scoreboard_landscape.png';
    await page.screenshot({ path: scScoreboard });
    console.log(`Saved scoreboard screenshot to: ${scScoreboard}`);

    // Close scoreboard back to admin desk
    await page.evaluate(() => {
      if (typeof window.closeLiveScoreboard === 'function') window.closeLiveScoreboard();
    });
    await page.waitForTimeout(300);

    const adminDeskVis = await page.evaluate(() => {
      const sb = document.getElementById('liveScoreboard');
      const scr = document.getElementById('scoresheetScreen');
      const main = document.querySelector('main');
      return {
        scoreboardDisplay: sb ? window.getComputedStyle(sb).display : null,
        scoresheetDisplay: scr ? window.getComputedStyle(scr).display : null,
        mainVisible: main ? window.getComputedStyle(main).display !== 'none' : false
      };
    });
    console.log('Admin desk state after closing scoreboard:', adminDeskVis);

    const scDesk = '/Users/lecminh/.gemini/antigravity/brain/ade0fc2d-ce1f-4d8f-9842-af5874c86281/verify_admin_desk_landscape.png';
    await page.screenshot({ path: scDesk });
    console.log(`Saved admin desk screenshot to: ${scDesk}`);

    // 3. Web Biên Bản (Scoresheet) in Landscape
    await page.evaluate(() => {
      window.openScoresheetScreen('div-1', 'm1', 'fastpad');
    });
    await page.waitForTimeout(500);

    const scoresheetState = await page.evaluate(() => {
      const sb = document.getElementById('liveScoreboard');
      const scr = document.getElementById('scoresheetScreen');
      return {
        scoreboardDisplay: sb ? window.getComputedStyle(sb).display : null,
        scoresheetDisplay: scr ? window.getComputedStyle(scr).display : null,
        consoleVisible: document.querySelector('.fiba-fast-pad') ? window.getComputedStyle(document.querySelector('.fiba-fast-pad')).display !== 'none' : false
      };
    });
    console.log('Scoresheet state in landscape:', scoresheetState);

    const scScoresheet = '/Users/lecminh/.gemini/antigravity/brain/ade0fc2d-ce1f-4d8f-9842-af5874c86281/verify_scoresheet_landscape_clean.png';
    await page.screenshot({ path: scScoresheet });
    console.log(`Saved scoresheet screenshot to: ${scScoresheet}`);

    await context.close();
  } catch (err) {
    console.error('Error during test:', err);
  } finally {
    await browser.close();
    server.close();
  }
});

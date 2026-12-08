import { chromium } from 'playwright';
import http from 'http';
import fs from 'fs';
import path from 'path';

const PORT = 8092;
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
  console.log(`Server listening at http://127.0.0.1:${PORT}`);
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
    // 1. Phone Landscape (844 x 390 - typical iPhone / modern smartphone)
    const context = await browser.newContext({
      viewport: { width: 844, height: 390 },
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/604.1',
      isMobile: true,
      hasTouch: true
    });
    const page = await context.newPage();

    await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(400);

    // Inject state and open Scoresheet
    await page.evaluate((ts) => {
      window.setTestTournamentState(ts, true);
      window.openScoresheetScreen('div-1', 'm1', 'fastpad');
    }, testState);
    await page.waitForSelector('.fiba-fast-pad', { timeout: 8000 });
    await page.waitForTimeout(500);

    // 1. Verify bottom bar is NOT visible/displayed
    const bottomBarVisible = await page.evaluate(() => {
      const bar = document.querySelector('.scoresheet-screen-bottom-bar');
      if (!bar) return false;
      const style = window.getComputedStyle(bar);
      return style.display !== 'none';
    });
    console.log(`Bottom bar visible: ${bottomBarVisible} (Expected: false)`);

    // 2. Check control pane width
    const paneWidth = await page.evaluate(() => {
      const pane = document.querySelector('.scoresheet-control-pane');
      return pane ? Math.round(pane.getBoundingClientRect().width) : 0;
    });
    console.log(`Control pane width in landscape: ${paneWidth}px (Expected ~836-844px)`);

    // 3. Check Team A card width
    const cardAWidth = await page.evaluate(() => {
      const card = document.querySelector('.fiba-dual-console .team-a-card');
      return card ? Math.round(card.getBoundingClientRect().width) : 0;
    });
    console.log(`Team A card width: ${cardAWidth}px (Expected ~410-418px)`);

    // 4. Check score button text and width
    const undoBtnInfo = await page.evaluate(() => {
      const undoBtn = document.querySelector('.team-a-card .fiba-score-btn.btn-undo-score');
      if (!undoBtn) return null;
      const rect = undoBtn.getBoundingClientRect();
      const textEl = undoBtn.querySelector('.btn-text');
      return {
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        text: textEl ? textEl.textContent.trim() : undoBtn.textContent.trim()
      };
    });
    console.log('Undo button info:', undoBtnInfo);

    // Screenshot 1: Landscape Dual Console
    const screenshotPath1 = '/Users/lecminh/.gemini/antigravity/brain/ade0fc2d-ce1f-4d8f-9842-af5874c86281/verify_landscape_console_100w.png';
    await page.screenshot({ path: screenshotPath1 });
    console.log(`Saved screenshot 1 to: ${screenshotPath1}`);

    // Click "Chức năng" to open actions popdown
    await page.click('#btnToggleScoresheetToolbar');
    await page.waitForTimeout(400);

    // Verify popdown items
    const toolbarInfo = await page.evaluate(() => {
      const popdown = document.getElementById('scoresheetTopRightActions');
      if (!popdown) return null;
      const rect = popdown.getBoundingClientRect();
      const buttons = Array.from(popdown.querySelectorAll('button, a')).map(b => b.textContent.trim().replace(/\s+/g, ' '));
      return {
        visible: window.getComputedStyle(popdown).display !== 'none',
        width: Math.round(rect.width),
        buttons
      };
    });
    console.log('Toolbar Popdown Info:', toolbarInfo);

    // Screenshot 2: Toolbar Popdown open
    const screenshotPath2 = '/Users/lecminh/.gemini/antigravity/brain/ade0fc2d-ce1f-4d8f-9842-af5874c86281/verify_landscape_toolbar_menu.png';
    await page.screenshot({ path: screenshotPath2 });
    console.log(`Saved screenshot 2 to: ${screenshotPath2}`);

    // Switch to "Tờ biên bản"
    await page.click('button[data-mode="sheet"]');
    await page.waitForTimeout(400);

    const sheetModeActive = await page.evaluate(() => {
      const ws = document.querySelector('.scoresheet-workstation');
      const pane = document.querySelector('.scoresheet-live-preview-pane');
      return {
        hasModeSheet: ws ? ws.classList.contains('mode-sheet') : false,
        previewVisible: pane ? window.getComputedStyle(pane).display !== 'none' : false,
        controlVisible: document.querySelector('.scoresheet-control-pane') ? window.getComputedStyle(document.querySelector('.scoresheet-control-pane')).display !== 'none' : false
      };
    });
    console.log('Sheet mode state:', sheetModeActive);

    // Screenshot 3: Sheet mode
    const screenshotPath3 = '/Users/lecminh/.gemini/antigravity/brain/ade0fc2d-ce1f-4d8f-9842-af5874c86281/verify_landscape_sheet_mode.png';
    await page.screenshot({ path: screenshotPath3 });
    console.log(`Saved screenshot 3 to: ${screenshotPath3}`);

    await context.close();
  } catch (err) {
    console.error('Error during test:', err);
    process.exit(1);
  } finally {
    await browser.close();
    server.close();
  }
});

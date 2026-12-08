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
    const url = new URL(req.url, 'http://127.0.0.1:4599');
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

  await new Promise(resolve => server.listen(4599, '127.0.0.1', resolve));
  return server;
}

async function run() {
  const server = await startServer();
  const browser = await chromium.launch({ headless: true });

  const testState = {
    id: 'tour-rotate-test',
    title: 'GIẢI ĐẤU THỬ NGHIỆM',
    sport: 'basketball_3x3',
    divisions: [
      {
        id: 'div-1',
        name: 'Hạng A',
        sport: 'basketball_3x3',
        teams: [
          { id: 't1', name: 'QÙQWF BC', players: [{ name: 'V. BARSE', no: '12' }, { name: 'P. HANT', no: '9' }, { name: 'M. LE', no: '89' }, { name: 'K. DO', no: '80' }, { name: 'S. NGUYEN', no: '1' }] },
          { id: 't2', name: 'ÁD BC', players: [{ name: 'J. BUCETA', no: '7' }, { name: 'A. VAQUERA', no: '10' }, { name: 'T. TRAN', no: '23' }, { name: 'B. PHAM', no: '30' }] }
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
              teamA: { name: 'QÙQWF BC', fouls: 4, timeouts: 0, players: [{ name: 'V. BARSE', no: '12', inGame: true }, { name: 'P. HANT', no: '9', inGame: true }, { name: 'M. LE', no: '89', inGame: true }, { name: 'K. DO', no: '80', inGame: true }] },
              teamB: { name: 'ÁD BC', fouls: 5, timeouts: 1, players: [{ name: 'J. BUCETA', no: '7', inGame: true }, { name: 'A. VAQUERA', no: '10', inGame: true }, { name: 'T. TRAN', no: '23', inGame: true }, { name: 'B. PHAM', no: '30', inGame: true }] },
              runningScore: { 1: { a: { scored: true, no: '12', type: 'slash' }, b: { scored: false } } }
            }
          }
        ]
      }
    ]
  };

  try {
    // 1. TEST SCORESHEET IN PORTRAIT (390 x 844)
    console.log('Testing Scoresheet in Portrait (390 x 844)...');
    const portraitContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true
    });
    const portraitPage = await portraitContext.newPage();
    await portraitPage.goto('http://127.0.0.1:4599/');
    await portraitPage.waitForTimeout(300);

    await portraitPage.evaluate((state) => {
      window.setTestTournamentState(state, true);
      window.openScoresheetScreen('div-1', 'm1', 'fastpad');
    }, testState);

    await portraitPage.waitForSelector('#scoresheetRotatePrompt', { timeout: 8000 });

    const isPromptVisible = await portraitPage.$eval('#scoresheetRotatePrompt', el => {
      const style = window.getComputedStyle(el);
      return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
    });
    console.log('Scoresheet Portrait Prompt Visible:', isPromptVisible);
    if (!isPromptVisible) throw new Error('Scoresheet Rotate Prompt should be visible in portrait');

    // Verify "Tiếp tục xem dọc" button is REMOVED
    const hasDismissBtn = await portraitPage.$eval('#scoresheetRotatePrompt', el => {
      return Boolean(el.querySelector('.btn-dismiss-rotate'));
    });
    console.log('Has dismiss button in portrait prompt:', hasDismissBtn);
    if (hasDismissBtn) throw new Error('Dismiss button should be completely removed!');

    await portraitPage.screenshot({ path: path.join(ARTIFACT_DIR, 'test_scoresheet_portrait_prompt.png') });
    console.log('Saved test_scoresheet_portrait_prompt.png');

    // 2. TEST SCORESHEET IN LANDSCAPE (844 x 390)
    console.log('Testing Scoresheet in Landscape (844 x 390)...');
    const landscapeContext = await browser.newContext({
      viewport: { width: 844, height: 390 },
      isMobile: true,
      hasTouch: true
    });
    const landscapePage = await landscapeContext.newPage();
    await landscapePage.goto('http://127.0.0.1:4599/');
    await landscapePage.waitForTimeout(300);

    await landscapePage.evaluate((state) => {
      window.setTestTournamentState(state, true);
      window.openScoresheetScreen('div-1', 'm1', 'fastpad');
    }, testState);

    await landscapePage.waitForSelector('.fiba-fast-pad', { timeout: 8000 });

    const isPromptHiddenLandscape = await landscapePage.$eval('#scoresheetRotatePrompt', el => {
      const style = window.getComputedStyle(el);
      return style.display === 'none';
    });
    console.log('Scoresheet Landscape Prompt Automatically Hidden:', isPromptHiddenLandscape);
    if (!isPromptHiddenLandscape) throw new Error('Scoresheet Rotate Prompt should be hidden in landscape');

    // Verify button + VĐV 5 size
    const p5BtnMetrics = await landscapePage.$eval('#btnToggleP5A', el => {
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      return {
        height: rect.height,
        fontSize: style.fontSize,
        text: el.textContent.trim()
      };
    });
    console.log('P5 button metrics (compact):', p5BtnMetrics);
    if (p5BtnMetrics.height > 25) throw new Error(`P5 button too tall: ${p5BtnMetrics.height}px`);

    // Verify score button size (bigger)
    const scoreBtnMetrics = await landscapePage.$eval('.fiba-score-btn', el => {
      const rect = el.getBoundingClientRect();
      const symbolStyle = window.getComputedStyle(el.querySelector('.btn-symbol'));
      return {
        height: rect.height,
        symbolSize: symbolStyle.fontSize
      };
    });
    console.log('Score button metrics (bigger):', scoreBtnMetrics);
    if (scoreBtnMetrics.height < 45) throw new Error(`Score button too small: ${scoreBtnMetrics.height}px`);

    // Verify lower tabs ARE present and can be reached by scrolling
    const tabsMetrics = await landscapePage.$eval('.scoresheet-tabs', el => {
      const style = window.getComputedStyle(el);
      return {
        display: style.display,
        visibility: style.visibility
      };
    });
    console.log('Lower tabs visibility in landscape:', tabsMetrics);
    if (tabsMetrics.display === 'none') throw new Error('Tabs should not be hidden in landscape!');

    // Screenshot at top (Bàn điều khiển)
    await landscapePage.screenshot({ path: path.join(ARTIFACT_DIR, 'test_landscape_console_top.png') });
    console.log('Saved test_landscape_console_top.png');

    // Scroll down to configuration tabs and take screenshot
    await landscapePage.evaluate(() => {
      const screen = document.querySelector('.scoresheet-screen');
      screen.scrollTo({ top: 400, behavior: 'instant' });
    });
    await landscapePage.waitForTimeout(200);

    await landscapePage.screenshot({ path: path.join(ARTIFACT_DIR, 'test_landscape_scrolled_config.png') });
    console.log('Saved test_landscape_scrolled_config.png');

    console.log('ALL VERIFICATION CHECKS PASSED SUCCESSFULLY!');
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});

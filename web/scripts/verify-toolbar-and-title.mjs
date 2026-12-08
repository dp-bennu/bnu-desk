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
    const url = new URL(req.url, 'http://127.0.0.1:4582');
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

  await new Promise(resolve => server.listen(4582, '127.0.0.1', resolve));
  return server;
}

async function run() {
  const server = await startServer();
  const browser = await chromium.launch({ headless: true });

  const testState = {
    id: 'tour-toolbar-test',
    title: 'GIẢI BÓNG RỔ VÔ ĐỊCH 2026',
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
            teamAId: 't1',
            teamBId: 't2',
            round: 'Vòng 1',
            status: 'in_progress',
            scoresheet: {
              data: {
                teamA: { name: 'QÙQWF BC', points: 0, fouls: 0, timeouts: 0 },
                teamB: { name: 'ÁD BC', points: 0, fouls: 0, timeouts: 0 },
                runningScore: []
              }
            }
          }
        ]
      }
    ]
  };

  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto('http://127.0.0.1:4582/');
    await page.waitForTimeout(300);

    await page.evaluate((state) => {
      localStorage.setItem('scoresheet_toolbar_expanded', 'false');
      window.setTestTournamentState(state, true);
      window.openScoresheetScreen('div-1', 'm1', 'fastpad');
    }, testState);

    await page.waitForTimeout(500);

    // 1. Check title text
    const titleText = await page.evaluate(() => {
      const el = document.querySelector('.fiba-pad-title');
      return el ? el.textContent.trim() : null;
    });
    console.log(`[CHECK 1] fiba-pad-title: "${titleText}"`);
    if (titleText !== 'BÀN ĐIỀU KHIỂN') {
      throw new Error(`Expected "BÀN ĐIỀU KHIỂN", got "${titleText}"`);
    }

    // 2. Check no LIVE 0MS anywhere
    const live0msCount = await page.evaluate(() => {
      const allText = document.body.innerText;
      return (allText.match(/LIVE 0MS/gi) || []).length;
    });
    console.log(`[CHECK 2] LIVE 0MS count on page: ${live0msCount}`);
    if (live0msCount !== 0) {
      throw new Error(`Found ${live0msCount} occurrences of LIVE 0MS!`);
    }

    // 3. Check toolbar collapse & expand behavior
    const isInitiallyCollapsed = await page.evaluate(() => {
      const bar = document.getElementById('scoresheetTopRightActions');
      const style = window.getComputedStyle(bar);
      return style.display === 'none';
    });
    console.log(`[CHECK 3A] Actions bar initially hidden: ${isInitiallyCollapsed}`);
    if (!isInitiallyCollapsed) {
      throw new Error('Actions bar should be initially hidden (display: none)!');
    }

    // Click "Chức năng" button to expand
    console.log('Clicking #btnToggleScoresheetToolbar to expand...');
    await page.click('#btnToggleScoresheetToolbar');
    await page.waitForTimeout(100);

    const isExpanded = await page.evaluate(() => {
      const bar = document.getElementById('scoresheetTopRightActions');
      const style = window.getComputedStyle(bar);
      const btn = document.getElementById('btnToggleScoresheetToolbar');
      return style.display !== 'none' && btn.textContent.trim() === 'Thu gọn';
    });
    console.log(`[CHECK 3B] Actions bar expanded after click: ${isExpanded}`);
    if (!isExpanded) {
      throw new Error('Actions bar should be visible after clicking "Chức năng"!');
    }

    // Verify Image 1 cleanup:
    const barContent = await page.evaluate(() => {
      const bar = document.getElementById('scoresheetTopRightActions');
      const hasBTC = bar.innerText.includes('Ban tổ chức');
      const hasReload = bar.innerText.includes('Tải lại dữ liệu');
      const hasCollapse = bar.querySelector('.btn-collapse-actions') !== null;
      const dropdownBtn = document.getElementById('scoresheetPrintDropdown');
      return {
        hasBTC,
        hasReload,
        hasCollapse,
        hasDropdown: dropdownBtn !== null,
        dropdownText: dropdownBtn ? dropdownBtn.innerText.trim() : null
      };
    });
    console.log('[CHECK 3C] Bar content check:', barContent);
    if (barContent.hasBTC) throw new Error('Found "Ban tổ chức" in toolbar!');
    if (barContent.hasReload) throw new Error('Found "Tải lại dữ liệu" in toolbar!');
    if (barContent.hasCollapse) throw new Error('Found redundant "Thu gọn" in toolbar!');
    if (!barContent.hasDropdown) throw new Error('Print dropdown not found in toolbar!');

    // Test print dropdown toggle
    await page.click('.btn-print-dropdown-trigger');
    await page.waitForTimeout(100);
    const menuOpen = await page.evaluate(() => {
      const menu = document.getElementById('scoresheetPrintMenu');
      return menu && menu.classList.contains('show');
    });
    console.log('[CHECK 3D] Print dropdown menu opened:', menuOpen);
    if (!menuOpen) throw new Error('Print dropdown did not open on click!');

    // Close dropdown
    await page.evaluate(() => window.closeScoresheetPrintMenu());

    // Click top "Thu gọn" button to collapse
    console.log('Clicking #btnToggleScoresheetToolbar to collapse...');
    await page.click('#btnToggleScoresheetToolbar');
    await page.waitForTimeout(100);

    const isCollapsedAgain = await page.evaluate(() => {
      const bar = document.getElementById('scoresheetTopRightActions');
      const style = window.getComputedStyle(bar);
      const btn = document.getElementById('btnToggleScoresheetToolbar');
      return style.display === 'none' && btn.textContent.trim() === 'Chức năng';
    });
    console.log(`[CHECK 3E] Actions bar collapsed after clicking top Thu gọn: ${isCollapsedAgain}`);
    if (!isCollapsedAgain) {
      throw new Error('Actions bar should be hidden after clicking top "Thu gọn"!');
    }

    // Check Image 2 & 3 cleanups:
    const headerChecks = await page.evaluate(() => {
      const padToggle = document.querySelector('.fiba-pad-header .scoresheet-view-mode-toggle');
      const previewToolbar = document.querySelector('.scoresheet-preview-toolbar');
      const previewTitle = previewToolbar ? previewToolbar.querySelector('span').textContent.trim() : '';
      const previewToggle = previewToolbar ? previewToolbar.querySelector('.scoresheet-view-mode-toggle') : null;
      const actionsToggle = document.querySelector('#scoresheetTopRightActions .scoresheet-view-mode-toggle');
      const hudLiveSync = document.querySelector('.scoresheet-live-hud #hudLiveTag');
      const hasLayoutSel = previewToolbar && previewToolbar.querySelector('.scoresheet-layout-selector') !== null;
      const hasZoom = previewToolbar && previewToolbar.querySelector('.scoresheet-zoom-controls') !== null;
      return {
        padHasViewToggle: padToggle !== null,
        previewTitle,
        previewHasViewToggle: previewToggle !== null,
        actionsHasViewToggle: actionsToggle !== null,
        hudHasLiveSync: hudLiveSync !== null,
        hasLayoutSel,
        hasZoom
      };
    });
    console.log('[CHECK 3F] Header checks:', headerChecks);
    if (headerChecks.padHasViewToggle) throw new Error('Pad header still has view mode toggle!');
    if (headerChecks.previewHasViewToggle) throw new Error('Preview header still has view mode toggle!');
    if (headerChecks.previewTitle !== 'BẢN IN BIÊN BẢN') throw new Error(`Expected title "BẢN IN BIÊN BẢN", got "${headerChecks.previewTitle}"`);
    if (!headerChecks.actionsHasViewToggle) throw new Error('Action dropdown does not contain view mode toggle!');
    if (headerChecks.hudHasLiveSync) throw new Error('HUD still has LIVE SYNC tag!');
    if (!headerChecks.hasLayoutSel || !headerChecks.hasZoom) throw new Error('Preview toolbar is missing layout selector or zoom controls!');

    // Check chip button label: should be "--", not "-- Không chọn"
    const chipNoneLabel = await page.evaluate(() => {
      const el = document.querySelector('.player-chip-btn.btn-chip-none .chip-none-label');
      return el ? el.textContent.trim() : null;
    });
    console.log(`[CHECK 3G] Chip none label: "${chipNoneLabel}"`);
    if (chipNoneLabel !== '--') {
      throw new Error(`Expected chip label "--", got "${chipNoneLabel}"`);
    }

    // Check all buttons have no (...)
    const parenButtons = await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('.fiba-score-btn, .console-extra-btn'));
      return btns.map(b => b.innerText.trim()).filter(txt => /\([^)]*\)/.test(txt));
    });
    console.log(`[CHECK 3H] Buttons with parentheses:`, parenButtons);
    if (parenButtons.length > 0) {
      throw new Error(`Found buttons with parentheses: ${parenButtons.join(', ')}`);
    }

    // Check scoring button tap color (not white)
    const btnCircleColorBefore = await page.evaluate(() => {
      const btn = document.querySelector('.btn-point-circle');
      return window.getComputedStyle(btn).backgroundColor;
    });
    // Click button to simulate touch/click
    await page.click('.btn-point-circle');
    const btnCircleColorAfter = await page.evaluate(() => {
      const btn = document.querySelector('.btn-point-circle');
      return window.getComputedStyle(btn).backgroundColor;
    });
    console.log(`[CHECK 3I] Point circle color before: ${btnCircleColorBefore}, after click: ${btnCircleColorAfter}`);
    if (btnCircleColorAfter === 'rgb(248, 250, 252)' || btnCircleColorAfter === 'rgb(255, 255, 255)') {
      throw new Error(`Button turned white on click: ${btnCircleColorAfter}`);
    }

    // Check HUD Centering and Action Bar left/right split
    await page.click('#btnToggleScoresheetToolbar'); // Expand toolbar
    await page.waitForTimeout(100);

    const alignmentCheck = await page.evaluate(() => {
      const hud = document.querySelector('.scoresheet-live-hud').getBoundingClientRect();
      const status = document.querySelector('.scoresheet-top-status').getBoundingClientRect();
      const left = document.querySelector('.scoresheet-top-left').getBoundingClientRect();

      const bar = document.querySelector('#scoresheetTopRightActions').getBoundingClientRect();
      const actLeft = document.querySelector('.scoresheet-actions-left').getBoundingClientRect();
      const actRight = document.querySelector('.scoresheet-actions-right').getBoundingClientRect();

      const hudCenter = (hud.left + hud.right) / 2;
      const screenCenter = window.innerWidth / 2;
      const centerOffset = Math.abs(hudCenter - screenCenter);

      return {
        centerOffset,
        isHudCentered: centerOffset < 40,
        isStatusRight: status.right > hud.right,
        actionsLeftFlush: actLeft.left - bar.left < 25,
        actionsRightFlush: bar.right - actRight.right < 25,
        actionsRightAfterLeft: actRight.left > actLeft.right
      };
    });
    console.log('[CHECK 3J] Alignment check:', alignmentCheck);
    if (!alignmentCheck.isHudCentered) {
      throw new Error(`HUD not centered! Center offset is ${alignmentCheck.centerOffset}px`);
    }
    if (!alignmentCheck.isStatusRight) {
      throw new Error('Status/Chức năng not to the right of HUD!');
    }
    if (!alignmentCheck.actionsRightAfterLeft) {
      throw new Error('Action bar right section should be to the right of left section!');
    }
    if (!alignmentCheck.actionsRightFlush) {
      throw new Error('Action bar right section ("Chia đôi...") should be flush right!');
    }

    // 4. Check button styles
    const styles = await page.evaluate(() => {
      const toggleBtn = document.getElementById('btnToggleScoresheetToolbar');
      const modeBtn = document.querySelector('.scoresheet-view-mode-toggle button');
      const csToggle = window.getComputedStyle(toggleBtn);
      const csMode = window.getComputedStyle(modeBtn);
      return {
        toggleBg: csToggle.backgroundColor,
        toggleColor: csToggle.color,
        toggleBoxShadow: csToggle.boxShadow,
        modeBg: csMode.backgroundColor,
        modeColor: csMode.color,
        modeBoxShadow: csMode.boxShadow
      };
    });
    console.log('[CHECK 4] Styles:', styles);
    // Ensure toggle is dark (#0d2847 = rgb(13, 40, 71)), not white rgb(255, 255, 255)
    if (styles.toggleBg === 'rgb(255, 255, 255)') {
      throw new Error('hud-toggle-toolbar-btn rendered with white background!');
    }

    // Take screenshot of desktop
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'desktop_toolbar_verified.png'), fullPage: false });
    console.log('Desktop screenshot saved.');

    // Also test 5x5 mode
    testState.sport = 'basketball_5x5';
    testState.divisions[0].sport = 'basketball_5x5';
    testState.divisions[0].matches[0].sport = 'basketball_5x5';
    testState.divisions[0].matches[0].scoresheet.data.teamA.foulsQ1 = 0;
    await page.evaluate((state) => {
      window.setTestTournamentState(state, true);
      window.openScoresheetScreen('div-1', 'm1', 'fastpad');
    }, testState);
    await page.waitForTimeout(300);

    const title5x5 = await page.evaluate(() => {
      const el = document.querySelector('.fiba-pad-title');
      return el ? el.textContent.trim() : null;
    });
    console.log(`[CHECK 5] fiba-pad-title in 5x5: "${title5x5}"`);
    if (title5x5 !== 'BÀN ĐIỀU KHIỂN') {
      throw new Error(`Expected 5x5 title "BÀN ĐIỀU KHIỂN", got "${title5x5}"`);
    }

    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'desktop_5x5_verified.png'), fullPage: false });
    console.log('5x5 screenshot saved.');

    console.log('\n=== ALL VERIFICATION CHECKS PASSED PERFECTLY (100%) ===\n');
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch(err => {
  console.error('VERIFICATION FAILED:', err);
  process.exit(1);
});

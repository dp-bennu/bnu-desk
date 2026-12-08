import { chromium } from 'playwright';
import path from 'path';
import fs from 'fs';

const ARTIFACT_DIR = '/Users/lecminh/.gemini/antigravity/brain/ade0fc2d-ce1f-4d8f-9842-af5874c86281';

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1400, height: 950 } });
  const page = await context.newPage();

  // Load the bundled app
  await page.goto('file://' + path.resolve('../index.html'));
  await page.waitForTimeout(500);

  // 1. Setup Scoreboard in 5x5 mode and display it directly
  await page.evaluate(() => {
    window.sbState.sport = 'basketball_5x5';
    window.sbState.currentQuarter = 1;
    window.sbState.teamAName = 'GLOBAL BC';
    window.sbState.teamBName = 'CLUB GRACIA BASKET';
    window.sbState.scoreA = 0;
    window.sbState.scoreB = 0;
    window.sbState.secondsLeft = 600;
    window.sbState.shotClockSec = 24;
    window.sbState.timerRunning = false;
    window.sbState.foulsA = 0;
    window.sbState.foulsB = 0;

    const sbEl = document.getElementById('liveScoreboard');
    if (sbEl) sbEl.style.display = 'flex';
    window.renderLiveScoreboard();
  });
  await page.waitForTimeout(400);

  const sbSection = page.locator('#liveScoreboard');
  await sbSection.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_5x5_scoreboard_quarter_box.png') });
  console.log('✓ Captured Scoreboard Quarter Box screenshot');

  // Test advancing quarter from Scoreboard: Q1 -> Q2
  await page.evaluate(() => {
    window.sbState.scoreA = 23;
    window.sbState.scoreB = 18;
    window.advanceScoreboardQuarter(2, 23, 18);
  });
  await page.waitForTimeout(400);
  await sbSection.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_5x5_scoreboard_q2_advanced.png') });
  console.log('✓ Captured Scoreboard Q2 Advanced screenshot');

  // 2. Render Standalone 5x5 Sheet HTML into a page to test exact A4 paper appearance with ink & quarter end
  const a4Page = await context.newPage();
  const htmlContent = await page.evaluate(() => {
    return window.generateScoresheet5x5Html(
      null,
      null,
      false,
      {
        tournament: 'GIẢI VÔ ĐỊCH BÓNG RỔ 5X5 TP HÀ NỘI 2026',
        date: '04/11/2026',
        time: '19:30',
        court: 'Sân 1',
        matchNo: 'Trận 01',
        ref1: 'Nguyễn Văn A',
        ref2: 'Trần Văn B',
        ref3: 'Lê Văn C',
        scorer: 'Phạm Thị D',
        timer: 'Hoàng Văn E',
        shotClock: 'Đỗ Văn F',
        teamA: {
          name: 'GLOBAL BC',
          timeouts: { h1_1: true },
          foulsByQuarter: { q1: 4, q2: 2 },
          coach: { name: 'LOOR, A.', fouls: ['B', ''] },
          players: [
            { name: 'BARSE, V.', no: '4', inState: 'starter', isStarter: true, fouls: ['P', 'P2'] },
            { name: 'HANT, P.', no: '5', inState: 'starter', isStarter: true, fouls: ['P'] },
            { name: 'RUSH, V.', no: '6', inState: 'starter', isStarter: true, fouls: [] },
            { name: 'NANCE, P.', no: '7', inState: 'starter', isStarter: true, fouls: ['P'] },
            { name: 'KING, C.', no: '8', inState: 'starter', isStarter: true, fouls: [] },
            { name: 'GARCIA, J.', no: '9', inState: 'x', isStarter: false, fouls: ['T'] },
            { name: 'CANUT, P.', no: '10', inState: 'x', isStarter: false, fouls: [] }
          ]
        },
        teamB: {
          name: 'CLUB GRACIA BASKET',
          timeouts: { h1_1: true },
          foulsByQuarter: { q1: 3, q2: 1 },
          coach: { name: 'AURICH, B.', fouls: ['B', ''] },
          players: [
            { name: 'BUCETA, J.M.', no: '3', inState: 'starter', isStarter: true, fouls: ['P'] },
            { name: 'VAQUERA, A.', no: '4', inState: 'starter', isStarter: true, fouls: ['P', 'P'] },
            { name: 'ARTES, D.', no: '6', inState: 'starter', isStarter: true, fouls: [] },
            { name: 'URQUIJO, J.', no: '7', inState: 'starter', isStarter: true, fouls: ['P'] },
            { name: 'GARCIA, A.', no: '8', inState: 'starter', isStarter: true, fouls: [] },
            { name: 'SERRAT, A.', no: '9', inState: 'x', isStarter: false, fouls: ['P'] },
            { name: 'PADROS, A.', no: '10', inState: '', isStarter: false, fouls: [] }
          ]
        },
        quarterEndScores: {
          1: { a: 23, b: 18 }
        },
        quarterScores: {
          q1A: 23,
          q1B: 18,
          q2A: '',
          q2B: ''
        },
        regScoreA: 23,
        regScoreB: 18,
        runningScore: {
          1: { team: 'B', no: '3', type: 'dot' },
          2: { team: 'B', no: '3', type: 'dot' },
          3: { team: 'A', no: '4', type: 'three' },
          4: { team: 'A', no: '5', type: 'slash' },
          5: { team: 'A', no: '5', type: 'slash' },
          6: { team: 'B', no: '4', type: 'slash' },
          7: { team: 'B', no: '4', type: 'slash' },
          18: { team: 'B', no: '7', type: 'slash' },
          23: { team: 'A', no: '8', type: 'slash' }
        }
      },
      { interactive: false, isGameStarted: true }
    );
  });

  await a4Page.setContent(htmlContent);
  await a4Page.waitForTimeout(400);
  const sheetEl = a4Page.locator('#sheetScoresheet5x5');
  await sheetEl.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_5x5_scoresheet_a4_paper.png') });
  console.log('✓ Captured Scoresheet A4 Paper preview screenshot');

  await browser.close();
  console.log('All visual verification screenshots generated successfully!');
}

main().catch(err => {
  console.error('Error running visual verification:', err);
  process.exit(1);
});

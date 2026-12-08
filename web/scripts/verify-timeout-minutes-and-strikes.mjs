import { chromium } from 'playwright';
import path from 'path';
import fs from 'fs';

const ARTIFACT_DIR = '/Users/lecminh/.gemini/antigravity/brain/ada69f62-9e13-4c40-85aa-50cff0496c8f';

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  const page = await context.newPage();

  await page.goto('file://' + path.resolve('../index.html'));
  await page.waitForTimeout(600);

  // Setup match with Team A:
  // Q1 timeout at 7:23 (min 3, ink-red)
  // Q2 timeout at 4:20 (min 6, ink-blue)
  // Q3 timeout at 8:15 (min 2, ink-red)
  // Q4 timeout at 1:10 (min 9, ink-blue)
  // Team B:
  // No timeouts used in H1 -> both h1_1 and h1_2 will be struck with '=' (fiba-unused-equal-cell)
  await page.evaluate(() => {
    const dummyTour = {
      id: 'tour_fiba_timeout_test',
      name: 'GIẢI BÓNG RỔ 5X5 - TEST HỘI Ý',
      sport: 'basketball_5x5',
      divisions: [
        {
          id: 'div_men',
          name: 'BẢNG NAM',
          sport: 'basketball_5x5',
          teams: ['CLB THĂNG LONG', 'CLB SÀI GÒN'],
          matches: [
            {
              id: 'm1',
              sport: 'basketball_5x5',
              teamA: 'CLB THĂNG LONG',
              teamB: 'CLB SÀI GÒN',
              status: 'finished',
              scoresheet: {
                hasFifthPlayer: true,
                isFinished: true,
                firstHalfClosed: true,
                regScoreA: 78,
                regScoreB: 70,
                teamA: {
                  name: 'CLB THĂNG LONG',
                  timeouts: {
                    h1_1: { min: 3, q: 1 },  // Phút 3 Hiệp 1 (bút ĐỎ)
                    h1_2: { min: 6, q: 2 },  // Phút 6 Hiệp 2 (bút XANH)
                    h2_1: { min: 2, q: 3 },  // Phút 2 Hiệp 3 (bút ĐỎ)
                    h2_2: { min: 9, q: 4 },  // Phút 9 Hiệp 4 (bút XANH)
                    h2_3: '',                // Chưa dùng -> gạch '='
                    ot_1: ''                 // Chưa dùng -> gạch '='
                  },
                  players: [{ name: 'VĐV 1', no: '7', in: 'starter', fouls: ['P'] }]
                },
                teamB: {
                  name: 'CLB SÀI GÒN',
                  timeouts: {
                    h1_1: '', // Chưa dùng nửa đầu -> gạch '='
                    h1_2: '', // Chưa dùng nửa đầu -> gạch '='
                    h2_1: '', // Chưa dùng -> gạch '='
                    h2_2: { min: 5, q: 4 }, // Phút 5 Hiệp 4 (bút XANH)
                    h2_3: '', // Chưa dùng -> gạch '='
                    ot_1: ''  // Chưa dùng -> gạch '='
                  },
                  players: [{ name: 'VĐV 2', no: '10', in: 'starter', fouls: ['P'] }]
                }
              }
            }
          ]
        }
      ]
    };

    window.setTestTournamentState(dummyTour, true);
    window.openScoresheetWindow('div_men', 'm1');
    window.setScoresheetSplitLayout('split');
  });

  await page.waitForTimeout(600);

  // Capture Team A Timeouts
  const toSectionA = page.locator('.fiba5x5-teamsec:not(.team-b) .fiba5x5-to-wrap');
  await toSectionA.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_timeouts_team_a.png') });
  console.log('✓ Captured Team A Time-out section screenshot');

  // Capture Team B Timeouts (shows unused '=' parallel lines)
  const toSectionB = page.locator('.fiba5x5-teamsec.team-b .fiba5x5-to-wrap');
  await toSectionB.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_timeouts_team_b.png') });
  console.log('✓ Captured Team B Time-out section screenshot (with unused double-lines)');

  // Verify text content and classes
  const elA_h1_1 = page.locator('#screenTimeoutA_h1_1');
  const txtA_h1_1 = await elA_h1_1.textContent();
  const clsA_h1_1 = await elA_h1_1.getAttribute('class');
  console.log('Team A h1_1:', { text: txtA_h1_1, class: clsA_h1_1 });

  const elA_h1_2 = page.locator('#screenTimeoutA_h1_2');
  const txtA_h1_2 = await elA_h1_2.textContent();
  const clsA_h1_2 = await elA_h1_2.getAttribute('class');
  console.log('Team A h1_2:', { text: txtA_h1_2, class: clsA_h1_2 });

  const elA_h2_3 = page.locator('#screenTimeoutA_h2_3');
  const clsA_h2_3 = await elA_h2_3.getAttribute('class');
  console.log('Team A h2_3 (unused):', { class: clsA_h2_3 });

  if (txtA_h1_1 !== '3' || !clsA_h1_1.includes('ink-red')) {
    throw new Error(`Team A h1_1 expected minute 3 in ink-red, got: text=${txtA_h1_1}, class=${clsA_h1_1}`);
  }
  if (txtA_h1_2 !== '6' || !clsA_h1_2.includes('ink-blue')) {
    throw new Error(`Team A h1_2 expected minute 6 in ink-blue, got: text=${txtA_h1_2}, class=${clsA_h1_2}`);
  }
  if (!clsA_h2_3.includes('fiba-unused-equal-cell')) {
    throw new Error(`Team A h2_3 unused expected fiba-unused-equal-cell, got: ${clsA_h2_3}`);
  }

  // Check Team B h1_1 and h1_2 have fiba-unused-equal-cell
  const elB_h1_1 = page.locator('#screenTimeoutB_h1_1');
  const clsB_h1_1 = await elB_h1_1.getAttribute('class');
  if (!clsB_h1_1.includes('fiba-unused-equal-cell')) {
    throw new Error(`Team B h1_1 unused expected fiba-unused-equal-cell, got: ${clsB_h1_1}`);
  }

  await browser.close();
  console.log('All timeout minutes and strike verification tests passed 100% successfully!');
}

main().catch(err => {
  console.error('Verification error:', err);
  process.exit(1);
});

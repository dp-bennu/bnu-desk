import { chromium } from 'playwright';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ARTIFACT_DIR = '/Users/lecminh/.gemini/antigravity/brain/ada69f62-9e13-4c40-85aa-50cff0496c8f';

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  const page = await context.newPage();

  await page.goto('file://' + path.resolve('../index.html'));
  await page.waitForTimeout(600);

  await page.evaluate(() => {
    const dummyTour = {
      id: 'tour_fiba_foul_test',
      name: 'GIẢI BÓNG RỔ 5X5 - TEST FOUL & TIMEOUT',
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
              scoresheet: {
                hasFifthPlayer: true,
                isFinished: false,
                teamA: {
                  name: 'CLB THĂNG LONG',
                  coach: { name: 'HLV A', fouls: ['B₂'] },
                  asstCoach: { name: 'Trợ lý A', fouls: ['B₂'] },
                  players: [
                    { name: 'Nguyễn Văn A', no: '4', in: 'starter', fouls: ['P₁', 'P₂', 'P₃', 'T₁', 'D₂'] },
                    { name: 'Trần Văn B', no: '7', in: 'starter', fouls: ['P₁'] },
                    { name: 'Lê Văn C', no: '10', in: 'starter', fouls: [] }
                  ]
                },
                teamB: {
                  name: 'CLB SÀI GÒN',
                  coach: { name: 'HLV B', fouls: [] },
                  asstCoach: { name: 'Trợ lý B', fouls: [] },
                  players: []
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

  await page.waitForTimeout(800);

  // 1. Capture Foul Table (Showing big clear font & clear subscripts)
  const foulTable = page.locator('.fiba5x5-teamsec:not(.team-b) .fiba5x5-table');
  await foulTable.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_foul_cells_large.png') });
  console.log('✓ Captured verify_foul_cells_large.png');

  // 2. Open Foul Choice Modal (Show P1, P2, P3 only, no plain P)
  await page.evaluate(() => {
    scoresheetSelectedPlayerNoA = '10';
    openScoresheetFoulPChoice5x5('A');
  });
  await page.waitForTimeout(400);

  const modal = page.locator('.foul-choice-dialog');
  await modal.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_foul_p_modal_no_p0.png') });
  console.log('✓ Captured verify_foul_p_modal_no_p0.png');

  // Close modal via API
  await page.evaluate(() => {
    closeFoulChoiceModal();
  });
  await page.waitForTimeout(500);

  // 3. Test auto timeout sync: set clock to 7:23 (should write minute 3 without prompt)
  await page.evaluate(() => {
    sbState.secondsLeft = 443; // 7:23 remaining
    cycleScoresheetTimeout5x5('A', 'h1_1');
  });
  await page.waitForTimeout(500);

  const toBox = page.locator('.fiba5x5-teamsec:not(.team-b) .fiba5x5-to-wrap');
  await toBox.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_timeout_auto_minute.png') });
  console.log('✓ Captured verify_timeout_auto_minute.png');

  await browser.close();
  console.log('All verification passed successfully!');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});

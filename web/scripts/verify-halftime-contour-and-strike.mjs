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

  // Setup match exactly matching user's image media_1793991676597_632a24f8.png
  await page.evaluate(() => {
    const dummyTour = {
      id: 'tour_fiba_test',
      name: 'GIẢI ĐẤU BÓNG RỔ 5X5',
      sport: 'basketball_5x5',
      divisions: [
        {
          id: 'div_men',
          name: 'BẢNG NAM',
          sport: 'basketball_5x5',
          teams: ['CLB HÀ NỘI', 'CLB SÀI GÒN'],
          matches: [
            {
              id: 'm1',
              sport: 'basketball_5x5',
              teamA: 'CLB HÀ NỘI',
              teamB: 'CLB SÀI GÒN',
              status: 'ongoing',
              scoresheet: {
                hasFifthPlayer: true,
                firstHalfClosed: true,
                firstHalfFouls: {
                  A: [1, 2, 4, 3, 2, 1, 0, 0, 0, 0, 0, 0]
                },
                teamA: {
                  name: 'CLB HÀ NỘI',
                  coach: { name: 'NGUYỄN VĂN A', fouls: ['C₂'] },
                  asstCoach: { name: 'TRẦN THỊ B', fouls: ['B₂'] },
                  players: [
                    { name: 'NGUYỄN VĂN A', no: '4', in: 'starter', fouls: ['P₂'] },
                    { name: 'TRẦN VĂN B', no: '5', in: 'starter', fouls: ['P', 'P₂'] },
                    { name: 'LÊ VĂN C', no: '7', in: 'starter', fouls: ['P₂', 'U₂', 'P', 'P₁'] },
                    { name: 'PHẠM VĂN D', no: '9', in: 'starter', fouls: ['T₁', 'U₂', 'GD'] },
                    { name: 'HOÀNG VĂN E', no: '11', in: 'starter', fouls: ['P', 'U₁'] },
                    { name: 'ĐỖ VĂN F', no: '15', in: 'starter', fouls: ['P₁'] },
                    { name: 'VŨ VĂN G', no: '23', in: '', fouls: [] }
                  ]
                },
                teamB: {
                  name: 'CLB SÀI GÒN',
                  coach: 'HLV TRẦN VĂN B',
                  players: [
                    { name: 'VĐV 1', no: '1', in: 'starter', fouls: ['P'] }
                  ]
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

  // 1. Capture Halftime Contour (Hiệp 3, trước khi chốt trận)
  const rosterTableA = page.locator('.fiba5x5-teamsec.team-a .fiba5x5-table, .fiba5x5-teamsec:not(.team-b) .fiba5x5-table').first();
  await rosterTableA.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_halftime_contour.png') });
  console.log('✓ Captured Halftime Contour screenshot (Hiệp 1, 2)');

  // 2. Finish match and capture Unused Foul Strike (Chốt hết trận)
  await page.evaluate(() => {
    // Set match as finished
    window.scoresheetIsFinished = true;
    window.refreshScoresheetRealtimePreview();
  });
  await page.waitForTimeout(400);

  await rosterTableA.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_finished_foul_strikes.png') });
  console.log('✓ Captured Finished Foul Strikes screenshot (Gạch ngang ô trống)');

  // Also take a cropped screenshot focusing specifically on the foul columns (cols 1..5)
  const foulTableSnippet = page.locator('.fiba5x5-teamsec.team-a .fiba5x5-table, .fiba5x5-teamsec:not(.team-b) .fiba5x5-table').first();
  await foulTableSnippet.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_foul_full_table.png') });
  console.log('✓ Captured Full Foul Table screenshot');

  await browser.close();
  console.log('Halftime contour and strike verification completed successfully!');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});

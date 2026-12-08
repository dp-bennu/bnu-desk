import { chromium } from 'playwright';
import path from 'path';
import fs from 'fs';

const ARTIFACT_DIR = '/Users/lecminh/.gemini/antigravity/brain/ada69f62-9e13-4c40-85aa-50cff0496c8f';

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1400, height: 950 } });
  const page = await context.newPage();

  // Load the bundled app
  await page.goto('file://' + path.resolve('../index.html'));
  await page.waitForTimeout(600);

  // Setup state with 5x5 tournament & match
  await page.evaluate(() => {
    const dummyTour = {
      id: 'tour_fiba_test',
      name: 'GIẢI BÓNG RỔ 5X5 TOÀN QUỐC',
      sport: 'basketball_5x5',
      settings: { sport: 'basketball_5x5' },
      divisions: [
        {
          id: 'div_men',
          name: 'BẢNG NAM',
          sport: 'basketball_5x5',
          teams: ['ĐỘI VÀNG (A)', 'ĐỘI XANH (B)'],
          matches: [
            {
              id: 'm1',
              sport: 'basketball_5x5',
              teamA: 'ĐỘI VÀNG (A)',
              teamB: 'ĐỘI XANH (B)',
              status: 'ongoing',
              round: 'Vòng 1',
              scoresheetData: {
                hasFifthPlayer: true,
                teamA: {
                  name: 'ĐỘI VÀNG (A)',
                  coach: 'HLV NGUYỄN VĂN A',
                  players: [
                    { name: 'TRẦN VĂN MINH', no: '7', in: 'x', fouls: ['P', 'P₁', 'P₂'] },
                    { name: 'LÊ HOÀNG NAM', no: '10', in: 'x_circled', fouls: ['T₁', 'P₃'] },
                    { name: 'PHẠM VĂN ĐỨC', no: '23', in: 'x', fouls: ['U', 'D₂'] }
                  ]
                },
                teamB: {
                  name: 'ĐỘI XANH (B)',
                  coach: 'HLV TRẦN VĂN B',
                  players: [
                    { name: 'NGUYỄN VĂN BẮC', no: '4', in: 'x', fouls: ['P₂'] },
                    { name: 'ĐỖ QUANG HUY', no: '11', in: 'x_circled', fouls: ['P₁'] }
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

  // Take screenshot of dual console buttons
  const consoleArea = page.locator('.fiba-dual-console');
  await consoleArea.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_5x5_console_buttons.png') });
  console.log('✓ Captured dual console buttons screenshot');

  // Open Foul P Choice modal for Team A (first select player #7)
  await page.evaluate(() => {
    window.setScoresheetSelectedPlayer('A', '7');
    window.openScoresheetFoulPChoice5x5('A');
  });
  await page.waitForTimeout(400);

  const modalEl = page.locator('#scoresheetFoulChoiceModal');
  await modalEl.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_foul_p_modal.png') });
  console.log('✓ Captured Foul P Choice modal screenshot');

  // Close modal
  await page.evaluate(() => {
    window.closeFoulChoiceModal();
  });
  await page.waitForTimeout(200);

  // Open Coach Foul Choice modal for Team A
  await page.evaluate(() => {
    window.openScoresheetCoachFoulChoice5x5('A');
  });
  await page.waitForTimeout(300);

  await modalEl.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_coach_foul_modal.png') });
  console.log('✓ Captured Coach Foul Choice modal screenshot');

  // Select C₂ on coach modal
  await page.evaluate(() => {
    const btn = document.querySelector('.foul-choice-card-btn[data-code="C₂"]');
    if (btn) btn.click();
  });
  await page.waitForTimeout(400);

  // Take screenshot of the scoresheet preview showing player fouls and coach fouls
  const scoresheetHolder = page.locator('#scoresheetSheetHolder');
  if (await scoresheetHolder.count() > 0) {
    await scoresheetHolder.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_scoresheet_fouls_table.png') });
    console.log('✓ Captured Scoresheet fouls table screenshot');
  } else {
    const workstation = page.locator('#scoresheetWorkstation');
    await workstation.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_scoresheet_fouls_table.png') });
    console.log('✓ Captured Scoresheet workstation screenshot');
  }

  await browser.close();
  console.log('Visual verification complete!');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});

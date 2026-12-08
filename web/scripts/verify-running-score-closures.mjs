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

  // Setup match with Team A: 76, Team B: 72 matching user's image media_1793992473111_1e7ee1c2.png
  await page.evaluate(() => {
    // Generate running scores up to 76 for A and 72 for B
    const runningScore = {};
    // Simulate some scoring items
    for (let pt = 1; pt <= 76; pt++) {
      if (pt <= 76) {
        runningScore[pt] = {
          ...(runningScore[pt] || {}),
          a: { scored: true, no: (pt === 76 ? '11' : '8'), type: (pt === 76 ? 'circle' : 'slash'), quarter: pt <= 20 ? 'q1' : (pt <= 40 ? 'q2' : (pt <= 60 ? 'q3' : 'q4')) }
        };
      }
    }
    for (let pt = 1; pt <= 72; pt++) {
      runningScore[pt] = {
        ...(runningScore[pt] || {}),
        b: { scored: true, no: (pt === 72 ? '6' : '10'), type: (pt === 72 ? 'circle' : 'slash'), quarter: pt <= 18 ? 'q1' : (pt <= 36 ? 'q2' : (pt <= 54 ? 'q3' : 'q4')) }
      };
    }

    const dummyTour = {
      id: 'tour_fiba_closure_test',
      name: 'GIẢI VÔ ĐỊCH BÓNG RỔ 5X5',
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
              status: 'finished',
              scoresheet: {
                hasFifthPlayer: true,
                isFinished: true,
                regScoreA: 76,
                regScoreB: 72,
                otScoreA: '',
                otScoreB: '',
                runningScore: runningScore,
                quarterScores: { q1A: 20, q1B: 18, q2A: 20, q2B: 18, q3A: 20, q3B: 18, q4A: 16, q4B: 18 },
                quarterEndScores: {
                  1: { a: 20, b: 18 },
                  2: { a: 40, b: 36 },
                  3: { a: 60, b: 54 },
                  4: { a: 76, b: 72 }
                },
                teamA: {
                  name: 'CLB HÀ NỘI',
                  coach: { name: 'NGUYỄN VĂN A', fouls: ['C₂'] },
                  asstCoach: { name: 'TRẦN THỊ B', fouls: ['B₂'] },
                  players: [
                    { name: 'VĐV 11', no: '11', in: 'starter', fouls: ['P₂', 'P'] }
                  ]
                },
                teamB: {
                  name: 'CLB SÀI GÒN',
                  coach: { name: 'LÊ VĂN C', fouls: [] },
                  asstCoach: { name: 'HOÀNG VĂN D', fouls: [] },
                  players: [
                    { name: 'VĐV 6', no: '6', in: 'starter', fouls: ['P₁'] }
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

  // Capture the running score matrix (Right column of FIBA scoresheet)
  const matrixWrap = page.locator('.fiba5x5-right');
  await matrixWrap.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_running_score_matrix.png') });
  console.log('✓ Captured Running Score Matrix screenshot');

  // Capture Block 2 (points 47-92)
  const block2 = page.locator('.fiba5x5-matrixwrap .fiba5x5-block').nth(1);
  await block2.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_running_score_block2.png') });
  console.log('✓ Captured Block 2 (47-92) screenshot');

  // Capture Block 3 (points 93-138)
  const block3 = page.locator('.fiba5x5-matrixwrap .fiba5x5-block').nth(2);
  await block3.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_running_score_block3.png') });
  console.log('✓ Captured Block 3 (93-138) screenshot');

  // Capture close-up of rows 70-82 in Block 2
  const closeUpSnippet = page.locator('#screenRunCellA_70').locator('xpath=ancestor::tbody');
  // Just capture block 2 again or bounding box of rows 70-82
  const row70 = await page.locator('#screenRunCellA_70').boundingBox();
  const row82 = await page.locator('#screenRunCellA_82').boundingBox();
  if (row70 && row82) {
    const block2Box = await block2.boundingBox();
    if (block2Box) {
      await page.screenshot({
        path: path.join(ARTIFACT_DIR, 'verify_rows_70_82_closeup.png'),
        clip: {
          x: block2Box.x,
          y: row70.y - 10,
          width: block2Box.width,
          height: (row82.y + row82.height) - row70.y + 20
        }
      });
      console.log('✓ Captured Rows 70-82 close-up screenshot');
    }
  }

  // Also verify classes in DOM
  const doubleLineA = await page.locator('#screenRunCellA_76.fiba5x5-final-score-a').count();
  const doubleLineJerseyA = await page.locator('#screenRunJerseyCellA_76.fiba5x5-final-score-a').count();
  const doubleLineB = await page.locator('#screenRunCellB_72.fiba5x5-final-score-b').count();
  const doubleLineJerseyB = await page.locator('#screenRunJerseyCellB_72.fiba5x5-final-score-b').count();
  const svgClosures = await page.locator('.fiba5x5-block-closure').count();

  console.log({
    doubleLineA,
    doubleLineJerseyA,
    doubleLineB,
    doubleLineJerseyB,
    svgClosures
  });

  if (doubleLineA !== 1 || doubleLineJerseyA !== 1 || doubleLineB !== 1 || doubleLineJerseyB !== 1 || svgClosures !== 2) {
    throw new Error(`DOM check failed: unexpected counts: A=${doubleLineA}, jerseyA=${doubleLineJerseyA}, B=${doubleLineB}, jerseyB=${doubleLineJerseyB}, svgClosures=${svgClosures}`);
  }

  await browser.close();
  console.log('All visual verification tests completed successfully!');
}

main().catch(err => {
  console.error('Error during verification:', err);
  process.exit(1);
});

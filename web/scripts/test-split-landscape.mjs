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
    const url = new URL(req.url, 'http://127.0.0.1:4598');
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

  await new Promise(resolve => server.listen(4598, '127.0.0.1', resolve));
  return server;
}

const testState = {
  id: 'tour-test-split',
  title: 'GIẢI ĐẤU TEST CHIA ĐÔI',
  sport: 'basketball_3x3',
  divisions: [
    {
      id: 'div-1',
      name: 'Hạng A',
      sport: 'basketball_3x3',
      teams: [
        { id: 't1', name: 'qewds', players: [{ name: 'A. One', no: '12' }, { name: 'B. Two', no: '13' }, { name: 'C. Three', no: '8' }, { name: 'D. Four', no: '7' }, { name: 'E. Five', no: '0' }] },
        { id: 't2', name: 'qưd', players: [{ name: 'F. Six', no: '12' }, { name: 'G. Seven', no: '9' }, { name: 'H. Eight', no: '89' }, { name: 'I. Nine', no: '80' }, { name: 'K. Ten', no: '1' }] }
      ],
      matches: [
        {
          id: 'm1',
          matchNo: 1,
          stage: 'group',
          group: 'A',
          a: 't1',
          b: 't2',
          score: [2, 2],
          court: 'Sân 1',
          status: 'in_progress',
          scoresheet: {
            teamA: { name: 'qewds', fouls: 0, timeouts: 0, players: [{ name: 'A. One', no: '12', inGame: true }, { name: 'B. Two', no: '13', inGame: true }, { name: 'C. Three', no: '8', inGame: true }, { name: 'D. Four', no: '7', inGame: true }, { name: 'E. Five', no: '0', inGame: true }] },
            teamB: { name: 'qưd', fouls: 0, timeouts: 0, players: [{ name: 'F. Six', no: '12', inGame: true }, { name: 'G. Seven', no: '9', inGame: true }, { name: 'H. Eight', no: '89', inGame: true }, { name: 'I. Nine', no: '80', inGame: true }, { name: 'K. Ten', no: '1', inGame: true }] },
            runningScore: {
              1: { a: { scored: true, no: '12', type: 'slash' }, b: { scored: false } },
              2: { a: { scored: true, no: '13', type: 'slash' }, b: { scored: true, no: '89', type: 'circle' } }
            }
          }
        }
      ]
    }
  ]
};

async function run() {
  const server = await startServer();
  const browser = await chromium.launch({ headless: true });

  try {
    // 1. User's exact resolution: 1024x879 (Foldable landscape / tablet)
    console.log('Testing 1024x879 landscape split...');
    const ctx1 = await browser.newContext({
      viewport: { width: 1024, height: 879 },
      isMobile: true,
      hasTouch: true
    });
    const page1 = await ctx1.newPage();
    await page1.goto('http://127.0.0.1:4598/');
    await page1.waitForTimeout(400);

    await page1.evaluate((state) => {
      window.setTestTournamentState(state, true);
      window.openScoresheetScreen('div-1', 'm1', 'fastpad');
      window.setScoresheetMobileViewMode('split');
    }, testState);
    await page1.waitForTimeout(600);

    await page1.screenshot({ path: path.join(ARTIFACT_DIR, 'current_split_1024x879.png') });
    console.log('Saved current_split_1024x879.png');

    // 2. Phone landscape: 844x390
    console.log('Testing 844x390 phone landscape split...');
    const ctx2 = await browser.newContext({
      viewport: { width: 844, height: 390 },
      isMobile: true,
      hasTouch: true
    });
    const page2 = await ctx2.newPage();
    await page2.goto('http://127.0.0.1:4598/');
    await page2.waitForTimeout(400);

    await page2.evaluate((state) => {
      window.setTestTournamentState(state, true);
      window.openScoresheetScreen('div-1', 'm1', 'fastpad');
      window.setScoresheetMobileViewMode('split');
    }, testState);
    await page2.waitForTimeout(600);

    await page2.screenshot({ path: path.join(ARTIFACT_DIR, 'current_split_844x390.png') });
    console.log('Saved current_split_844x390.png');
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch(console.error);

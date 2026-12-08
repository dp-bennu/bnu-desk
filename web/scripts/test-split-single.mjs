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
    const url = new URL(req.url, 'http://127.0.0.1:4597');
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

  await new Promise(resolve => server.listen(4597, '127.0.0.1', resolve));
  return server;
}

const testState = {
  id: 'tour-test-split-single',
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
            runningScore: { 1: { a: { scored: true, no: '12', type: 'slash' }, b: { scored: false } } }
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
    const ctx = await browser.newContext({
      viewport: { width: 1024, height: 879 },
      isMobile: true,
      hasTouch: true
    });
    const page = await ctx.newPage();
    await page.goto('http://127.0.0.1:4597/');
    await page.waitForTimeout(400);

    await page.evaluate((state) => {
      window.setTestTournamentState(state, true);
      window.openScoresheetScreen('div-1', 'm1', 'fastpad');
      window.setScoresheetMobileViewMode('split');
      window.setScoresheetMobileActiveTeam('A');
    }, testState);
    await page.waitForTimeout(600);

    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'test_split_team_a_single.png') });
    console.log('Saved test_split_team_a_single.png');
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch(console.error);

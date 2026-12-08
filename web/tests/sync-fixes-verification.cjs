/**
 * Verification test suite for the 4 synchronized scoreboard & scoresheet fixes:
 * 1. 3-point & 2-point basket synchronization with pre-selected jersey (or pending banner retention)
 * 2. 5x5 FIBA conventions on running score (3pt: skip intermediate, slash + circled jersey; 2pt: skip intermediate, slash; 1pt: dot)
 * 3. Accurate timeout minute calculation from live game clock (e.g. 7:35 -> minute 3; 4:20 -> minute 6)
 * 4. Clock and preview sync jitter prevention (stale packet dropping)
 * 5. Quarter 1 ink color preservation (red ink for points 1..12 in Q1)
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appJs = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');

function createTestEnv() {
  const elements = new Map();
  const storage = new Map();

  function makeEl(id, tagName = 'div') {
    const el = {
      id,
      tagName: tagName.toUpperCase(),
      value: '',
      checked: false,
      textContent: '',
      innerHTML: '',
      className: '',
      style: {},
      dataset: {},
      classList: {
        _classes: new Set(),
        add(...cls) { cls.forEach(c => this._classes.add(c)); el.className = Array.from(this._classes).join(' '); },
        remove(...cls) { cls.forEach(c => this._classes.delete(c)); el.className = Array.from(this._classes).join(' '); },
        contains(c) { return this._classes.has(c); },
        toggle(c, force) {
          if (force !== undefined) {
            if (force) this.add(c); else this.remove(c);
          } else {
            if (this.contains(c)) this.remove(c); else this.add(c);
          }
        }
      },
      closest() { return null; },
      querySelectorAll() { return []; },
      querySelector() { return null; },
      setAttribute(k, v) { el.dataset[k] = v; },
      getAttribute(k) { return el.dataset[k]; }
    };
    elements.set(id, el);
    return el;
  }

  const document = {
    getElementById(id) {
      if (elements.has(id)) return elements.get(id);
      return makeEl(id);
    },
    querySelectorAll() { return []; },
    querySelector() { return null; },
    createElement(tag) { return makeEl('gen_' + Math.random(), tag); },
    activeElement: null
  };

  const window = {
    document,
    localStorage: {
      getItem(k) { return storage.get(k) || null; },
      setItem(k, v) { storage.set(k, String(v)); },
      removeItem(k) { storage.delete(k); }
    },
    sessionStorage: {
      getItem() { return null; },
      setItem() {}
    },
    location: { href: 'https://dtr.test/', origin: 'https://dtr.test', pathname: '/', hash: '#/bien-ban' },
    history: { pushState() {}, replaceState() {} },
    navigator: { clipboard: { writeText: async () => {} } },
    alert() {},
    confirm() { return true; },
    toast() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() { return true; },
    crypto: { randomUUID: () => 'uuid_' + Math.random().toString(36).slice(2, 9) }
  };

  const context = vm.createContext({
    ...window,
    window,
    document,
    history: window.history,
    localStorage: window.localStorage,
    sessionStorage: window.sessionStorage,
    location: window.location,
    console: { ...console },
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {}
  });

  vm.runInContext(appJs.replace(/bootCloud\(\);\s*$/, ''), context);
  const run = code => vm.runInContext(code, context);
  return { context, elements, storage, makeEl, run };
}

console.log('Testing Scoresheet & Scoreboard Synchronization Bug Fixes...\n');

// TEST 1: Accurate Timeout Minute Calculation
{
  const { context, run } = createTestEnv();
  console.log('--- Test 1: Timeout Minute from Game Clock ---');

  // Case A: Clock at 7:35 in 10-minute quarter (Q1) -> elapsed 2:25 (145s) -> minute 3
  context.document.getElementById('hudGameClock').textContent = '7:35';
  const minA = run('getScoresheetGameClockMinute5x5(1)');
  assert.equal(minA, 3, `Expected minute 3 for clock 7:35, got ${minA}`);
  console.log('✓ Clock 7:35 correctly calculated as minute 3 (elapsed 2:25)');

  // Case B: Clock at 4:20 in 10-minute quarter (Q2) -> elapsed 5:40 (340s) -> minute 6
  context.document.getElementById('hudGameClock').textContent = '4:20';
  const minB = run('getScoresheetGameClockMinute5x5(2)');
  assert.equal(minB, 6, `Expected minute 6 for clock 4:20, got ${minB}`);
  console.log('✓ Clock 4:20 correctly calculated as minute 6 (elapsed 5:40)');

  // Case C: Clock at 0:05 in Q4 -> elapsed 9:55 (595s) -> minute 10
  context.document.getElementById('hudGameClock').textContent = '0:05';
  const minC = run('getScoresheetGameClockMinute5x5(4)');
  assert.equal(minC, 10, `Expected minute 10 for clock 0:05, got ${minC}`);
  console.log('✓ Clock 0:05 correctly calculated as minute 10');
}

// TEST 2: Quarter 1 Ink Color Preservation (Points 1..12 stay RED INK)
{
  const { context, run } = createTestEnv();
  console.log('\n--- Test 2: Q1 Ink Color Preservation ---');

  // In Q1, with score 12 - 6, points 10, 11, 12 must NOT be treated as Overtime (blue).
  // They must be rendered in Red Ink (ink-red)
  const scoresheetData = {
    sport: 'basketball_5x5',
    currentQuarter: 1,
    quarterScores: { q1A: '12', q1B: '6' },
    quarterEndScores: {}, // Q1 not closed yet
    runningScore: {}
  };
  for (let pt = 1; pt <= 12; pt++) {
    scoresheetData.runningScore[pt] = {
      a: { scored: true, no: pt === 12 ? '3' : '10', type: pt === 12 ? 'three' : 'slash' },
      b: { scored: pt <= 6, no: pt <= 6 ? '7' : '', type: 'slash' }
    };
  }

  context.testData = scoresheetData;
  const html = run("generateScoresheet5x5Html(null, null, false, testData, { interactive: false })");

  // Point 12 cell for Team A must have ink-red, NOT ink-blue
  const p12Match = html.match(/screenRunCellA_12[^>]*>([\s\S]*?)<\/td>/);
  assert.ok(p12Match, 'Cell for point 12 must be present');
  assert.ok(p12Match[1].includes('ink-red'), `Point 12 in Q1 must have ink-red class, got: ${p12Match[1]}`);
  assert.ok(!p12Match[1].includes('ink-blue'), `Point 12 in Q1 must NOT have ink-blue class!`);

  // Circled jersey cell for point 12 must also be ink-red
  const j12Match = html.match(/screenRunJerseyCellA_12[^>]*>([\s\S]*?)<\/td>/);
  assert.ok(j12Match, 'Jersey cell for point 12 must be present');
  assert.ok(j12Match[1].includes('fiba5x5-circled-no'), '3P basket must have circled jersey');
  assert.ok(j12Match[1].includes('ink-red'), 'Circled jersey for point 12 must have ink-red');
  console.log('✓ Points 1..12 in Q1 successfully preserved as ink-red (no overtime leak)');
}

// TEST 3: 3-Point Basket Synchronization with Pre-selected Jersey
{
  const { context, run } = createTestEnv();
  console.log('\n--- Test 3: 3-Point Sync with Pre-selected Jersey ---');

  run(`
    tournamentId = 'tour_5x5';
    scoresheetActiveDivId = 'div_5x5';
    scoresheetActiveMatchId = 'm_01';
    scoresheetActiveSport = 'basketball_5x5';
    scoresheetActiveQuarter = 'q1';
    scoresheetSelectedPlayerNoA = '3';
    scoresheetSelectedTeam = 'A';
  `);

  // Scoreboard sends a 3-point basket for Team A (from score 9 to 12)
  const basketId = 'b_3pt_1';
  context.livePayload = {
    tournamentId: 'tour_5x5',
    divId: 'div_5x5',
    matchId: 'm_01',
    sport: 'basketball_5x5',
    scoreA: 12,
    scoreB: 6,
    baskets: [
      { id: basketId, team: 'A', start: 10, end: 12, quarter: 'q1' }
    ],
    timestamp: Date.now()
  };

  run("applyBasketJournal(livePayload)");

  // 1. Jersey #3 should be automatically assigned to the basket without needing manual prompt
  const jKey = run("scoreJournalKey('div_5x5', 'm_01') + ':jerseys'");
  const jerseys = JSON.parse(context.localStorage.getItem(jKey) || '{}');
  assert.equal(jerseys[basketId], '3', `Basket ${basketId} should be assigned jersey 3, got: ${jerseys[basketId]}`);
  console.log('✓ Pre-selected jersey #3 was auto-assigned to incoming 3P basket');

  // 2. FIBA 5x5 conventions:
  // Points 10 and 11 should be skipped (unchecked, no jersey)
  assert.equal(context.document.getElementById('sheetRunScoredA_10').checked, false, 'Pt 10 should be skipped');
  assert.equal(context.document.getElementById('sheetRunScoredA_11').checked, false, 'Pt 11 should be skipped');
  assert.equal(context.document.getElementById('sheetRunScoredA_12').checked, true, 'Pt 12 should be scored');
  assert.equal(context.document.getElementById('sheetRunNoA_12').value, '3', 'Pt 12 should have jersey 3');
  assert.equal(context.document.getElementById('sheetRunTypeA_12').value, 'three', 'Pt 12 should be markType three');

  // Jersey cell on screen must have circled jersey markup
  const jerseyCell12 = context.document.getElementById('screenRunJerseyCellA_12');
  assert.ok(jerseyCell12.classList.contains('is-three'), 'Jersey cell 12 should have is-three class');
  assert.ok(jerseyCell12.innerHTML.includes('fiba5x5-circled-no'), 'Jersey cell 12 should render circled number');
  assert.ok(jerseyCell12.innerHTML.includes('3'), 'Jersey cell 12 should contain jersey 3');
  console.log('✓ Intermediate points 10, 11 skipped and point 12 formatted with slash + circled jersey');
}

// TEST 4: No Pre-selection -> Pending Basket Retained (Not wiped by poll)
{
  const { context, run } = createTestEnv();
  console.log('\n--- Test 4: Pending Basket Retention without Pre-selected Jersey ---');

  run(`
    tournamentId = 'tour_5x5';
    scoresheetActiveDivId = 'div_5x5';
    scoresheetActiveMatchId = 'm_02';
    scoresheetActiveSport = 'basketball_5x5';
    scoresheetActiveQuarter = 'q1';
    scoresheetSelectedPlayerNoA = '';
    scoresheetSelectedPlayerNoB = '';
  `);

  const basketId = 'b_3pt_2';
  context.livePayload2 = {
    tournamentId: 'tour_5x5',
    divId: 'div_5x5',
    matchId: 'm_02',
    sport: 'basketball_5x5',
    scoreA: 3,
    scoreB: 0,
    baskets: [
      { id: basketId, team: 'A', start: 1, end: 3, quarter: 'q1' }
    ],
    timestamp: Date.now()
  };

  run("applyBasketJournal(livePayload2)");

  // Must have 1 pending basket
  const pendingCount = run("scoresheetPendingBaskets.length");
  assert.equal(pendingCount, 1, 'Should have 1 pending basket awaiting jersey selection');
  console.log('✓ Pending basket correctly created when no jersey pre-selected');

  // Now operator clicks player chip #7 to resolve pending basket
  context.playerNo = '7';
  const assigned = run("assignPendingBasket(playerNo, 'A')");
  assert.equal(assigned, true, 'assignPendingBasket should return true');
  assert.equal(run("scoresheetPendingBaskets.length"), 0, 'Pending baskets should now be resolved');
  assert.equal(context.document.getElementById('sheetRunNoA_3').value, '7', 'Sheet point 3 should have jersey 7');
  console.log('✓ Clicking player chip #7 successfully resolved pending basket and assigned jersey to sheet');
}

// TEST 5: Clock and Preview Jitter Guard (Stale Packet Dropping)
{
  const { context, run } = createTestEnv();
  console.log('\n--- Test 5: Clock Jitter Guard (Stale Packet Dropping) ---');

  run(`
    tournamentId = 'tour_5x5';
    scoresheetActiveDivId = 'div_5x5';
    scoresheetActiveMatchId = 'm_03';
  `);

  // Simulate screen element
  context.document.getElementById('scoresheetScreen').style.display = 'block';

  // Newer packet at T = 2000ms with clock 7:30 (450s)
  context.newPayload = {
    tournamentId: 'tour_5x5',
    divId: 'div_5x5',
    matchId: 'm_03',
    secondsLeft: 450,
    timestamp: 2000
  };
  run("updateScoresheetLiveHUD(newPayload)");
  assert.equal(context.document.getElementById('hudGameClock').textContent, '7:30');

  // Stale packet from network polling delayed at T = 1000ms with clock 7:35 (455s)
  context.stalePayload = {
    tournamentId: 'tour_5x5',
    divId: 'div_5x5',
    matchId: 'm_03',
    secondsLeft: 455,
    timestamp: 1000
  };
  run("updateScoresheetLiveHUD(stalePayload)");
  // Must NOT jump back to 7:35!
  assert.equal(context.document.getElementById('hudGameClock').textContent, '7:30', 'Clock must remain 7:30 and drop stale packet 7:35');
  console.log('✓ Stale network packet dropped, clock jitter prevented');
}

console.log('\nAll 5 synchronization and FIBA scoresheet tests passed successfully! 🎉');

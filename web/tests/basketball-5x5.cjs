const fs = require('fs');
const vm = require('vm');
const assert = require('node:assert/strict');

const nodes = new Map();
const node = s => {
  if (!nodes.has(s)) {
    nodes.set(s, {
      id: s.replace(/^#/, ''),
      value: '',
      style: {},
      dataset: {},
      innerHTML: '',
      get textContent() { return this._textContent || ''; },
      set textContent(value) { this._textContent = String(value ?? ''); },
      open: false,
      listeners: {},
      classList: {
        classes: new Set(),
        add(c) { this.classes.add(c); },
        remove(c) { this.classes.delete(c); },
        toggle(c) { if (this.classes.has(c)) { this.classes.delete(c); return false; } else { this.classes.add(c); return true; } },
        contains(c) { return this.classes.has(c); }
      },
      addEventListener(evt, fn) {
        if (!this.listeners[evt]) this.listeners[evt] = [];
        this.listeners[evt].push(fn);
      },
      dispatchEvent(evt, data = {}) {
        const fns = this.listeners[evt] || [];
        for (const fn of fns) fn({ target: this, ...data });
      },
      getBoundingClientRect() {
        return { left: 100, right: 700, top: 100, bottom: 500, width: 600, height: 400 };
      },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      closest(selector) {
        return node('#mock_' + this.id + '_' + selector);
      },
      showModal() { this.open = true; },
      close() { this.open = false; },
      insertAdjacentHTML(pos, html) {
        if (pos === 'afterbegin') this.innerHTML = html + this.innerHTML;
        else this.innerHTML += html;
      }
    });
  }
  return nodes.get(s);
};

const storageMap = new Map();
const location = { href: 'http://localhost/', origin: 'http://localhost', hostname: 'localhost', pathname: '/', hash: '' };
const ctx = vm.createContext({
  console,
  URL,
  URLSearchParams,
  Date,
  JSON,
  Promise,
  crypto: require('node:crypto').webcrypto,
  TextEncoder,
  TextDecoder,
  setTimeout: () => 0,
  clearTimeout: () => {},
  setInterval: () => 0,
  clearInterval: () => {},
  confirm: () => true,
  location,
  history: { pushState: () => {}, replaceState: () => {} },
  localStorage: {
    getItem: k => storageMap.has(k) ? storageMap.get(k) : null,
    setItem: (k, v) => storageMap.set(k, String(v)),
    removeItem: k => storageMap.delete(k)
  },
  sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  window: { addEventListener() {}, open: () => ({ document: { open(){}, write(){}, close(){} }, focus(){}, print(){}, addEventListener(){} }) },
  document: {
    querySelector: node,
    querySelectorAll: () => [],
    getElementById: id => node('#' + id),
    createElement: tag => node('#el_' + Math.random().toString(36).slice(2)),
    body: node('#body')
  }
});

vm.runInContext(fs.readFileSync('public/engine.js', 'utf8'), ctx);
vm.runInContext(fs.readFileSync('public/app.js', 'utf8').replace(/bootCloud\(\);\s*$/, ''), ctx);

const run = s => vm.runInContext(s, ctx);

console.log('Testing Official FIBA 5x5 Basketball System...');

// 1. Setup 5x5 tournament state
run(`
  cloudUser = { id: 'btc-owner', name: 'Ban Tổ Chức' };
  isOwner = true;
  tournamentId = 'tour-5x5-test';
  state = {
    id: tournamentId,
    title: 'Giải Vô Địch Bóng Rổ 5x5 FIBA',
    sport: 'basketball_5x5',
    divisions: [
      {
        id: 'div-5x5-men',
        name: 'Nam 5x5',
        sport: 'basketball_5x5',
        teams: [
          {
            id: 't-global-bc',
            name: 'GLOBAL BC',
            players: [
              { name: 'BARSE, V.', no: '4', in: true },
              { name: 'HANT, P.', no: '5', in: true },
              { name: 'RUSH, V.', no: '6', in: true },
              { name: 'NANCE, P.', no: '7', in: true },
              { name: 'KING, C.', no: '8', in: true },
              { name: 'GARCIA, J.', no: '9', in: false },
              { name: 'CANUT, P.', no: '10', in: false },
              { name: 'WONG, D.', no: '11', in: false },
              { name: 'SMITH, P.', no: '12', in: false },
              { name: 'MONTA, P.', no: '15', in: false },
              { name: 'NGUYEN, A.', no: '18', in: false },
              { name: 'TRAN, B.', no: '23', in: false }
            ]
          },
          {
            id: 't-gracia-basket',
            name: 'CLUB GRACIA BASKET',
            players: [
              { name: 'BUCETA, J.M.', no: '3', in: true },
              { name: 'VAQUERA, A.', no: '4', in: true },
              { name: 'ARTES, D.', no: '6', in: true },
              { name: 'URQUIJO, J.', no: '7', in: true },
              { name: 'GARCIA, A.', no: '8', in: true },
              { name: 'SERRAT, A.', no: '9', in: false },
              { name: 'PADROS, A.', no: '10', in: false },
              { name: 'CASTRO, R.', no: '11', in: false },
              { name: 'MITCAS, D.', no: '14', in: false },
              { name: 'LE, C.', no: '20', in: false },
              { name: 'PHAM, D.', no: '25', in: false }
            ]
          }
        ],
        matches: [
          {
            id: 'match-5x5-01',
            matchNo: 25,
            a: 't-global-bc',
            b: 't-gracia-basket',
            sport: 'basketball_5x5',
            round: 1,
            stage: 'group',
            group: 'A'
          }
        ]
      }
    ]
  };
`);

// 2. Test getScoresheetData for 5x5
run(`
  divObj = state.divisions[0];
  matchObj = divObj.matches[0];
  sData = getScoresheetData(matchObj, divObj);

  if (sData.sport !== 'basketball_5x5') throw new Error('Sport must be basketball_5x5, got ' + sData.sport);
  if (sData.teamA.players.length !== 15) throw new Error('Team A players length must be 15, got ' + sData.teamA.players.length);
  if (sData.teamB.players.length !== 15) throw new Error('Team B players length must be 15, got ' + sData.teamB.players.length);
  if (sData.teamA.players[0].name !== 'BARSE, V.') throw new Error('Player 1 name mismatch: ' + sData.teamA.players[0].name);
  if (sData.teamA.players[0].no !== '4') throw new Error('Player 1 jersey mismatch: ' + sData.teamA.players[0].no);
  if (sData.teamA.players[0].isStarter !== true) throw new Error('Player 1 must be starter');
  if (sData.teamA.players[5].isStarter !== false) throw new Error('Player 6 must not be starter');
  console.log('✓ getScoresheetData 5x5 normalization passed (15 players, starters and subs)');
`);

// 3. Test generateScoresheet5x5Html (Clean title & interactive features)
run(`
  sData = getScoresheetData(matchObj, divObj);
  html5x5 = generateScoresheet5x5Html(divObj.id, matchObj.id, false, sData, {}, divObj, matchObj);

  if (html5x5.includes('BIÊN BẢN GHI ĐIỂM')) throw new Error('BIÊN BẢN GHI ĐIỂM should be removed as requested');
  if (html5x5.includes('GIẢI BÓNG RỔ')) throw new Error('GIẢI BÓNG RỔ prefix should be removed as requested');
  if (!html5x5.includes('Giải đấu Bóng rổ 5x5') && !html5x5.includes(sData.tournament)) throw new Error('Missing tournament title');
  if (!html5x5.includes('GLOBAL BC') || !html5x5.includes('CLUB GRACIA BASKET')) throw new Error('Missing team names');
  if (!html5x5.includes('BARSE, V.')) throw new Error('Missing player name');
  if (!html5x5.includes('ĐIỂM GHI')) throw new Error('Missing ĐIỂM GHI header');
  if (!html5x5.includes('Lỗi đồng đội')) throw new Error('Missing team fouls');
  if (!html5x5.includes('starter-ring') && !html5x5.includes('fiba5x5-in-starter')) throw new Error('Missing starter mark (x khoanh tròn)');

  // Test interactive mode
  html5x5Interactive = generateScoresheet5x5Html(divObj.id, matchObj.id, false, sData, { interactive: true }, divObj, matchObj);
  if (!html5x5Interactive.includes('screenRunCellA_1')) throw new Error('Missing interactive running score cells');
  if (!html5x5Interactive.includes('screenPlayerFoulA_0_1')) throw new Error('Missing interactive player foul inputs');
  if (!html5x5Interactive.includes('screenPlayerInA_0')) throw new Error('Missing interactive player in toggle');
  if (!html5x5Interactive.includes('screenTimeoutA_h1_1')) throw new Error('Missing interactive timeout buttons');
  if (!html5x5Interactive.includes('screenFoulBoxA_q1_1')) throw new Error('Missing interactive quarter foul buttons');
  if (!html5x5Interactive.includes('screenTournament')) throw new Error('Missing interactive tournament input');

  // Verify reduced bold weights: no font-weight: 900
  if (html5x5.includes('font-weight: 900') || html5x5.includes('font-weight:900')) {
    throw new Error('5x5 Scoresheet still contains excessive font-weight: 900!');
  }

  // Verify min 9 and max 15 roster count bounds
  const htmlRoster9 = generateScoresheet5x5Html(divObj.id, matchObj.id, false, sData, { rosterCountA: 9, rosterCountB: 9 });
  const countRosterRowsA9 = (htmlRoster9.match(/class="fiba5x5-name"/g) || []).length / 2; // Team A & B
  if (countRosterRowsA9 < 9) throw new Error('Roster row count must be at least 9');

  const htmlRoster15 = generateScoresheet5x5Html(divObj.id, matchObj.id, false, sData, { rosterCountA: 15, rosterCountB: 15 });
  const countRosterRowsA15 = (htmlRoster15.match(/class="fiba5x5-name"/g) || []).length / 2;
  if (countRosterRowsA15 !== 15) throw new Error('Roster row count must support up to 15, got: ' + countRosterRowsA15);

  console.log('✓ generateScoresheet5x5Html generates valid FIBA A4 scoresheet markup with interactive controls, clean typography (no font-weight: 900) and 9-15 roster range');
`);

// 3b. Test 5x5 scoring methods (1-point dot, 2-point slash, 3-point slash with circled jersey & ink colors)
run(`
  const testRunning = {
    1: { team: 'B', no: '6', type: 'dot' },
    2: { team: 'B', no: '6', type: 'dot' },
    3: { team: 'A', no: '6', type: 'three' },
    5: { team: 'A', no: '11', type: 'slash' },
    6: { team: 'A', no: '11', type: 'dot' }
  };
  const sDataScored = { ...sData, runningScore: testRunning };
  const htmlScored = generateScoresheet5x5Html(divObj.id, matchObj.id, false, sDataScored, { interactive: false }, divObj, matchObj);
  if (!htmlScored.includes('fiba5x5-dot')) throw new Error('Missing fiba5x5-dot for 1-point free throws');
  if (!htmlScored.includes('fiba5x5-slash')) throw new Error('Missing fiba5x5-slash for 2-point / 3-point baskets');
  // Verify point numbers are preserved inside slash: pt 5 must be in <span class="fiba5x5-slash ...">5</span>
  if (!htmlScored.includes('>5</span>')) throw new Error('Point number must be retained inside fiba5x5-slash, not replaced by /');
  if (!htmlScored.includes('fiba5x5-circled-no')) throw new Error('Missing fiba5x5-circled-no for 3-point basket jerseys');
  if (!htmlScored.includes('ink-red')) throw new Error('Missing ink-red for Q1 scoring');
  if (!htmlScored.includes('fiba5x5-circled-no')) throw new Error('Missing fiba5x5-circled-no for 3-point basket jerseys');
  if (!htmlScored.includes('ink-red')) throw new Error('Missing ink-red for Q1 scoring');

  const htmlScoredInteractive = generateScoresheet5x5Html(divObj.id, matchObj.id, false, sDataScored, { interactive: true }, divObj, matchObj);
  if (!htmlScoredInteractive.includes('fiba5x5-circled-no') && !htmlScoredInteractive.includes('is-three')) throw new Error('Missing 3-point circled jersey mark');
  if (!htmlScoredInteractive.includes('is-three')) throw new Error('Missing is-three class on 3-point jersey cell');
  console.log('✓ 5x5 Scoring methods verified: 1pt (dot), 2pt (slash), 3pt (slash + circled jersey), red ink for Q1');
`);

// 4. Test Live Scoreboard 5x5 initialization and rules
run(`
  openLiveScoreboard(divObj.id, matchObj.id);

  if (sbState.sport !== 'basketball_5x5') throw new Error('sbState.sport must be basketball_5x5');
  if (sbState.shotClockSec !== 24) throw new Error('sbState.shotClockSec must be 24 for 5x5, got ' + sbState.shotClockSec);
  if (sbState.secondsLeft !== 600) throw new Error('sbState.secondsLeft must be 600');
  if (sbState.currentQuarter !== 1) throw new Error('sbState.currentQuarter must be 1');

  // Verify dedicated Quarter Badge box instead of Q1..OT buttons
  const sbHtml = document.getElementById('liveScoreboard').innerHTML;
  if (!sbHtml.includes('scoreboard-quarter-badge-5x5')) throw new Error('Missing scoreboard-quarter-badge-5x5');
  if (!sbHtml.includes('CHỐT &amp; CHUYỂN HIỆP')) throw new Error('Missing quarter action tag');

  // Test scoring +3 (3-point field goal outside arc)
  addScoreA(3);
  if (sbState.scoreA !== 3) throw new Error('sbState.scoreA must be 3, got ' + sbState.scoreA);

  // Test that reaching 21 points DOES NOT trigger sudden death in 5x5
  addScoreA(20); // total 23
  if (sbState.scoreA !== 23) throw new Error('sbState.scoreA must be 23');
  if (sbState.matchFinished) throw new Error('5x5 must NOT end at 21 points!');
  console.log('✓ 5x5 Scoreboard scoring passed (+3 pts, no 21-point sudden death)');

  // Test quarter advance with score closing
  advanceScoreboardQuarter(2, 23, 0);
  if (sbState.currentQuarter !== 2) throw new Error('currentQuarter must be 2');
  if (sbState.shotClockSec !== 24) throw new Error('shotClockSec must be reset to 24 on quarter switch');
  if (sbState.quarterEndScores[1].a !== 23) throw new Error('Quarter 1 end score for Team A must be 23');
  if (sbState.quarterScores.q1A !== 23) throw new Error('Quarter 1 score for Team A must be 23');
  if (sbState.foulsA !== 0) throw new Error('Team fouls in Q2 must reset to 0');
  console.log('✓ 5x5 Quarter Advance and Scoresheet auto-closing passed');

  // Test shot clock resets (24s and 14s offensive rebound)
  resetShotClock(14);
  if (sbState.shotClockSec !== 14) throw new Error('Shot clock reset to 14 failed');
  resetShotClock(24);
  if (sbState.shotClockSec !== 24) throw new Error('Shot clock reset to 24 failed');
  console.log('✓ 5x5 Quarters and 24s/14s Shot Clock resets passed');

  // Test team fouls per quarter
  addFoulA(1);
  addFoulA(1);
  addFoulA(1);
  addFoulA(1);
  if (sbState.foulsA !== 4) throw new Error('foulsA in Q2 must be 4');
  let meta4 = foulMeta(sbState.foulsA);
  if (!meta4.badge.includes('CẬN PHẠT')) throw new Error('4 fouls must be warning');
  addFoulA(1); // 5th foul
  if (sbState.foulsA !== 5) throw new Error('foulsA in Q2 must be 5');
  let meta5 = foulMeta(sbState.foulsA);
  if (!meta5.badge.includes('PHẠT 2 NÉM')) throw new Error('5th foul in 5x5 quarter must trigger penalty free throws');
  console.log('✓ 5x5 Quarter Team fouls passed (penalty on 5th team foul)');

  // 5. Test Cumulative Running Score Continuation Across Quarters & "Vào sân" sync
  openScoresheetScreen(divObj.id, matchObj.id);
  scoresheetActiveSport = 'basketball_5x5';
  scoresheetActiveQuarter = 'q1';

  // Mark 26 points for Team B in Q1
  for (let p = 1; p <= 26; p++) {
    const chk = document.getElementById('sheetRunScoredB_' + p);
    if (chk) chk.checked = true;
  }
  document.getElementById('sheetRegScoreB').value = '26';

  // Chốt & Chuyển sang Hiệp 2 (Q2)
  closeScoresheetQuarter(1, 2, 0, 26);
  if (scoresheetActiveQuarter !== 'q2') throw new Error('Active quarter must be q2');
  if (scoresheetTotal('B') !== 26) throw new Error('Cumulative score in Q2 must remain 26, got ' + scoresheetTotal('B'));
  if (getHighestScoredPoint5x5('B') !== 26) throw new Error('Highest scored point for Team B must be 26');

  // Record 2 points in Q2 for Team B
  recordScoresheetPoint('B', 'slash', '10');
  if (scoresheetTotal('B') !== 28) throw new Error('Cumulative score after +2 in Q2 must be 28, got ' + scoresheetTotal('B'));
  const chk28 = document.getElementById('sheetRunScoredB_28');
  if (!chk28 || !chk28.checked) throw new Error('Point 28 must be scored for Team B');

  // Verify "Vào sân" checkbox in left panel handles check/uncheck and syncs to preview
  // 1) Substitute player (row 9, index 8): check "Vào sân"
  const chkInB8 = document.getElementById('sheetPlayerInB_8');
  if (chkInB8) {
    chkInB8.checked = true;
    handleScoresheetPlayerInCheck('B', 8);
    const hiddenB8 = document.getElementById('screenPlayerInValB_8');
    if (hiddenB8.value !== 'x') throw new Error('Substitute player inState must be x, got ' + hiddenB8.value);
  }

  // 2) Starter player (row 1, index 0): uncheck "Vào sân"
  const chkInA0 = document.getElementById('sheetPlayerInA_0');
  if (chkInA0) {
    chkInA0.checked = false;
    handleScoresheetPlayerInCheck('A', 0);
    const hiddenA0 = document.getElementById('screenPlayerInValA_0');
    if (hiddenA0.value !== '') throw new Error('Unchecked starter inState must be empty, got ' + hiddenA0.value);
  }

  // 3) Cycle click on scoresheet cell: from empty -> x -> starter -> empty
  cycleScoresheetPlayerIn5x5('A', 0);
  const hiddenAfterCycle = document.getElementById('screenPlayerInValA_0');
  if (hiddenAfterCycle.value !== 'x') throw new Error('Cycle from empty must produce x, got ' + hiddenAfterCycle.value);
  if (!document.getElementById('sheetPlayerInA_0').checked) throw new Error('Left panel checkbox must sync to checked');

  console.log('✓ 5x5 Cumulative Running Score continuation across quarters and "Vào sân" sync passed 100%');

  // Verify resetEntireScoresheet resets all 5x5 personal fouls, team quarter fouls, coach fouls & timeouts
  document.getElementById('sheetPlayerFoulA_4_1').value = 'P2';
  document.getElementById('screenPlayerFoulA_4_1').value = 'P2';
  document.getElementById('sheetPlayerFoulA_4_2').value = 'P2';
  document.getElementById('screenPlayerFoulA_4_2').value = 'P2';
  document.getElementById('sheetFoulsA_q1').value = '4';
  document.getElementById('screenFoulsA_q1').value = '4';
  const boxFoul = document.getElementById('screenFoulBoxA_q1_4');
  if (boxFoul) { boxFoul.className = 'marked ink-red'; boxFoul.textContent = 'X'; }
  document.getElementById('sheetCoachFoulA_1').value = 'C';
  document.getElementById('sheetTimeoutA_h1_1').checked = true;

  resetEntireScoresheet('div-5x5', 'm-01');

  if (document.getElementById('sheetPlayerFoulA_4_1').value !== '') throw new Error('sheetPlayerFoulA_4_1 must be empty after reset');
  if (document.getElementById('screenPlayerFoulA_4_1').value !== '') throw new Error('screenPlayerFoulA_4_1 must be empty after reset');
  if (document.getElementById('sheetFoulsA_q1').value !== '0') throw new Error('sheetFoulsA_q1 must be 0 after reset');
  if (boxFoul && boxFoul.textContent === 'X') throw new Error('screenFoulBoxA_q1_4 must be reset to number, not X');
  if (document.getElementById('sheetCoachFoulA_1').value !== '') throw new Error('sheetCoachFoulA_1 must be empty after reset');
  if (document.getElementById('sheetTimeoutA_h1_1').checked) throw new Error('sheetTimeoutA_h1_1 must be unchecked after reset');
  if (scoresheetActiveQuarter !== 'q1') throw new Error('Active quarter must be q1 after reset');

  console.log('✓ 5x5 resetEntireScoresheet thoroughly clears personal fouls, team quarter fouls, coach fouls and timeouts 100%');

  // Verify clean score buttons without annotations (+1, +2, +3, -1)
  renderLiveScoreboard();
  const arenaHtml = document.getElementById('liveScoreboard')?.innerHTML || '';
  if (arenaHtml.includes('<small>Ném phạt')) throw new Error('Score buttons must not contain annotations');
  if (!arenaHtml.includes('>+1</button>') || !arenaHtml.includes('>+2</button>') || !arenaHtml.includes('>+3</button>')) {
    throw new Error('Score buttons must be clean +1, +2, +3');
  }

  // Verify Preview HUD displays quarter number (only number)
  setScoreboardQuarter(1);
  const hudQEl = document.getElementById('sbHudQuarter');
  if (!hudQEl || hudQEl.textContent !== '1') throw new Error('Scoreboard Preview HUD must display quarter number 1, got ' + hudQEl?.textContent);

  // Verify Tab Màn chiếu (Live Display Screen) displays quarter number (only number)
  renderLiveDisplayScreen();
  const ldQEl = document.getElementById('ldQuarter');
  if (!ldQEl || ldQEl.textContent !== '1') throw new Error('Live display screen must display quarter number 1, got ' + ldQEl?.textContent);

  // Advance quarter to Q2 and check both displays update with "2"
  setScoreboardQuarter(2);
  if (document.getElementById('sbHudQuarter').textContent !== '2') throw new Error('Scoreboard Preview HUD must update to 2');
  updateLiveDisplayDOM({ currentQuarter: 2, isOT: false, scoreA: 0, scoreB: 0, foulsA: 0, foulsB: 0, secondsLeft: 600, shotClockSec: 24 });
  if (document.getElementById('ldQuarter').textContent !== '2') throw new Error('Live display screen must update to 2');

  console.log('✓ Quarter number display on Preview HUD and Tab Màn chiếu (only number) verified 100%');

  // Verify real-time bidirectional synchronization of Time, Fouls, and Scores between Scoreboard and Scoresheet in 5x5 mode
  scoresheetActiveDivId = 'div-5x5-men';
  scoresheetActiveMatchId = 'match-5x5-01';
  resetEntireScoresheet('div-5x5-men', 'match-5x5-01');
  openLiveScoreboard('div-5x5-men', 'match-5x5-01');
  scoresheetAutoSyncEnabled = true;
  scoresheetLiveSignature = '';
  scoresheetLiveTotals = {};
  scoresheetLiveFouls = {};
  const scScreen = document.getElementById('scoresheetScreen');
  if (scScreen) scScreen.style.display = 'block';
  document.getElementById('sheetPlayerNoB_0').value = '10';
  document.getElementById('screenPlayerNoB_0').value = '10';

  // 1) Scoreboard -> Scoresheet: +2 and +3 baskets preserve skipped points and mark slash/three
  addScoreA(2); // pts 1..2 -> pt1 skipped, pt2 slash
  addScoreA(3); // pts 3..5 -> pt3, pt4 skipped, pt5 three
  if (String(document.getElementById('sheetRegScoreA').value) !== '5') {
    throw new Error('5x5 Scoreboard +2,+3 must sync sheetRegScoreA=5, got ' + document.getElementById('sheetRegScoreA').value);
  }
  if (document.getElementById('sheetRunScoredA_1').checked) {
    throw new Error('5x5 Scoreboard +2 must leave intermediate point 1 unchecked on scoresheet');
  }
  if (!document.getElementById('sheetRunScoredA_2').checked || document.getElementById('sheetRunTypeA_2').value !== 'slash') {
    throw new Error('5x5 Scoreboard +2 must mark point 2 as slash');
  }
  if (document.getElementById('sheetRunScoredA_3').checked || document.getElementById('sheetRunScoredA_4').checked) {
    throw new Error('5x5 Scoreboard +3 must leave intermediate points 3 and 4 unchecked on scoresheet');
  }
  if (!document.getElementById('sheetRunScoredA_5').checked || document.getElementById('sheetRunTypeA_5').value !== 'three') {
    throw new Error('5x5 Scoreboard +3 must mark point 5 as three');
  }

  // 2) Scoreboard -> Scoresheet: Team fouls in Q1 sync to sheetFoulsA_q1, screenFoulsA_q1, and screenFoulBoxA_q1_1..2
  addFoulA(1);
  addFoulA(1);
  if (String(document.getElementById('sheetFoulsA_q1').value) !== '2') {
    throw new Error('5x5 Scoreboard addFoulA must sync sheetFoulsA_q1=2, got ' + document.getElementById('sheetFoulsA_q1').value);
  }
  if (!document.getElementById('screenFoulBoxA_q1_2').classList.contains('marked')) {
    throw new Error('5x5 Scoreboard addFoulA must mark screenFoulBoxA_q1_2');
  }

  // 3) Scoresheet -> Scoreboard: Recording foul & points on scoresheet syncs back to sbState and scoreboard DOM
  recordScoresheetFoul5x5('B', 'P₂', '10');
  if (sbState.foulsB !== 1 || sbState.quarterFoulsB[1] !== 1) {
    throw new Error('5x5 Scoresheet recordScoresheetFoul5x5 must sync to sbState.foulsB=1, got ' + sbState.foulsB);
  }
  recordScoresheetPoint('B', 'three', '10');
  if (sbState.scoreB !== 3) {
    throw new Error('5x5 Scoresheet recordScoresheetPoint(+3) must sync to sbState.scoreB=3, got ' + sbState.scoreB);
  }
  undoScoresheetPoint('B');
  if (sbState.scoreB !== 0) {
    throw new Error('5x5 Scoresheet undoScoresheetPoint must sync back to sbState.scoreB=0, got ' + sbState.scoreB);
  }

  // 4) Time & Shot Clock in 5x5 Overtime (5:00 countdown and 24s shot clock blanking < 24s)
  sbState.secondsLeft = 18;
  sbState.shotClockSec = 14;
  broadcastScoreboardState();
  if (document.getElementById('hudShotClock').textContent !== '—') {
    throw new Error('5x5 hudShotClock must blank when game clock < 24s, got ' + document.getElementById('hudShotClock').textContent);
  }
  advanceScoreboardQuarter(5, 0, 0);
  if (document.getElementById('hudQuarter').textContent !== 'OT') {
    throw new Error('5x5 OT hudQuarter must show OT');
  }
  if (document.getElementById('hudGameClock').textContent !== '5:00') {
    throw new Error('5x5 OT hudGameClock must show 5:00 countdown (not OT +2), got ' + document.getElementById('hudGameClock').textContent);
  }
  if (document.getElementById('sbClockDigits').textContent !== '05:00') {
    throw new Error('5x5 OT sbClockDigits must show 05:00 countdown, got ' + document.getElementById('sbClockDigits').textContent);
  }

  console.log('✓ 5x5 Real-time bidirectional sync of Time, Fouls, and Scores verified 100%');
`);

// 12. Test 5x5 Tournament Creation, Dynamic UI Labels & Standings Rules
run(`
  // 1) Test resetTournament modal markup does NOT disable 5x5
  resetTournament();
  const modalHtml = $('#modalContent').innerHTML;
  if (!modalHtml.includes('value="basketball_5x5">Bóng rổ 5x5<') || modalHtml.includes('value="basketball_5x5" disabled')) {
    throw new Error('resetTournament must allow selecting basketball_5x5 without disabled attribute');
  }

  // 2) Test openMatchSelectDialog dynamic badge (5X5 vs 3X3)
  state.sport = 'basketball_5x5';
  openMatchSelectDialog('scoresheet');
  const modalHtml5 = $('#modalContent').innerHTML;
  if (!modalHtml5.includes('BIÊN BẢN THI ĐẤU 5X5')) {
    throw new Error('openMatchSelectDialog must display BIÊN BẢN THI ĐẤU 5X5 when state.sport is basketball_5x5');
  }

  state.sport = 'basketball_3x3';
  openMatchSelectDialog('scoresheet');
  const modalHtml3 = $('#modalContent').innerHTML;
  if (!modalHtml3.includes('BIÊN BẢN THI ĐẤU 3X3')) {
    throw new Error('openMatchSelectDialog must display BIÊN BẢN THI ĐẤU 3X3 when state.sport is basketball_3x3');
  }
  state.sport = 'basketball_5x5';

  // 3) Test FIBA 5x5 Standings: 2 pts win, 1 pt loss, tie-breaking by point_diff when H2H split
  const div5x5 = {
    sport: 'basketball_5x5',
    teams: [
      { id: 'team-a', name: 'Team Alpha', group: 'A' },
      { id: 'team-b', name: 'Team Beta', group: 'A' }
    ],
    matches: [
      // Leg 1: Team Alpha beats Team Beta by 5 pts (80 - 75)
      { id: 'm1', a: 'team-a', b: 'team-b', stage: 'group', score: [80, 75] },
      // Leg 2: Team Beta beats Team Alpha by 20 pts (95 - 75)
      { id: 'm2', a: 'team-b', b: 'team-a', stage: 'group', score: [95, 75] }
    ]
  };

  const standings = Engine.standings(div5x5);
  // Both teams have 1 win, 1 loss -> 3 pts each (Win=2, Loss=1)
  if (standings[0].pts !== 3 || standings[1].pts !== 3) {
    throw new Error('FIBA 5x5 standings must give 2 pts for win and 1 pt for loss (total 3 each)');
  }
  // H2H is split (1 win each, h2h score = 0).
  // tb2 for 5x5 is point_diff: Team Beta (+15) beats Team Alpha (-15)
  if (standings[0].id !== 'team-b') {
    throw new Error('Team Beta must be 1st due to point_diff +15, got ' + standings[0].name);
  }
  if (standings[1].id !== 'team-a') {
    throw new Error('Team Alpha must be 2nd due to point_diff -15, got ' + standings[1].name);
  }

  // 4) Test commitDivisions in 5x5 tournament initializes 5x5 presets
  divisionDraft = [{ id: 'div-new-5x5', name: 'Nam VĐQG 5x5', date: '2026-11-25' }];
  commitDivisions();
  const createdDiv = state.divisions.find(d => d.id === 'div-new-5x5');
  if (!createdDiv) throw new Error('commitDivisions must create new division');
  if (createdDiv.sport !== 'basketball_5x5') throw new Error('New division must have sport basketball_5x5');
  if (createdDiv.rankBy !== 'custom_points') throw new Error('New 5x5 division must rankBy custom_points');
  if (createdDiv.tieBreak2 !== 'point_diff') throw new Error('New 5x5 division must tieBreak2 point_diff');

  // 5) Test schedule() in 5x5 mode removes auto-schedule button
  state.sport = 'basketball_5x5';
  const sched5x5Html = schedule();
  if (sched5x5Html.includes('Xếp lịch tự động')) {
    throw new Error('5x5 schedule view must NOT include auto-schedule button');
  }
  if (!sched5x5Html.includes('Bóng rổ 5x5:') || !sched5x5Html.includes('thủ công')) {
    throw new Error('5x5 schedule view must display manual scheduling tip');
  }

  // 6) Test scheduleDialog() & autoSchedule() guards in 5x5 mode
  let lastToast = '';
  const origToast = toast;
  toast = msg => { lastToast = msg; };
  scheduleDialog();
  if (!lastToast.includes('Bóng rổ 5x5 không áp dụng xếp lịch tự động')) {
    throw new Error('scheduleDialog() must toast block message in 5x5 mode');
  }
  lastToast = '';
  autoSchedule();
  if (!lastToast.includes('Bóng rổ 5x5 không áp dụng tính năng xếp lịch tự động')) {
    throw new Error('autoSchedule() must toast block message in 5x5 mode');
  }
  toast = origToast;

  // 7) Verify 3x3 mode STILL preserves auto-schedule button and lacks 5x5 round scheduler
  state.sport = 'basketball_3x3';
  const sched3x3Html = schedule();
  if (!sched3x3Html.includes('Xếp lịch tự động')) {
    throw new Error('3x3 schedule view must preserve auto-schedule button');
  }
  if (sched3x3Html.includes('Xếp lịch theo Vòng')) {
    throw new Error('3x3 schedule view must NOT include 5x5 round scheduler button');
  }
  state.sport = 'basketball_5x5';

  // 8) Test 5x5 schedule view presents openRoundScheduler5x5
  const sched5x5Updated = schedule();
  if (!sched5x5Updated.includes('openRoundScheduler5x5()') || !sched5x5Updated.includes('Xếp lịch theo Vòng')) {
    throw new Error('5x5 schedule view must include "Xếp lịch theo Vòng" button calling openRoundScheduler5x5()');
  }

  // 9) Test openRoundScheduler5x5() modal rendering and default values
  // Setup a test division with multiple rounds and matches
  const roundTestDiv = {
    id: 'div-rs-5x5',
    name: 'Giải Vô Địch 5x5 Cúp Mùa Đông',
    sport: 'basketball_5x5',
    date: '2026-12-01',
    teams: [
      { id: 't1', name: 'Saigon Heat 5x5' },
      { id: 't2', name: 'Hanoi Buffaloes 5x5' },
      { id: 't3', name: 'Danang Dragons 5x5' },
      { id: 't4', name: 'Cantho Catfish 5x5' }
    ],
    matches: [
      { id: 'm-r1-1', a: 't1', b: 't2', stage: 'group', round: 1, group: 'A' },
      { id: 'm-r1-2', a: 't3', b: 't4', stage: 'group', round: 1, group: 'A' },
      { id: 'm-r2-1', a: 't1', b: 't3', stage: 'group', round: 2, group: 'A' },
      { id: 'm-r2-2', a: 't2', b: 't4', stage: 'group', round: 2, group: 'A' }
    ]
  };
  state.divisions.push(roundTestDiv);
  isOwner = true;

  openRoundScheduler5x5('div-rs-5x5', 'group_1');
  const modalContent = $('#modalContent').innerHTML;
  if (!modalContent.includes('Xếp lịch theo Vòng đấu (Bóng rổ 5x5)')) {
    throw new Error('openRoundScheduler5x5 must render modal heading');
  }
  const previewContent = $('#rsPreview').innerHTML;
  if (!previewContent.includes('Saigon Heat 5x5') || !previewContent.includes('Danang Dragons 5x5')) {
    throw new Error('openRoundScheduler5x5 preview must list round 1 matches');
  }

  // Check form inputs
  const rsDate = $('#rsDate');
  const rsStartTime = $('#rsStartTime');
  const rsInterval = $('#rsInterval');
  const rsCourt = $('#rsCourt');
  if (!rsDate || !rsStartTime || !rsInterval || !rsCourt) {
    throw new Error('Round scheduler form inputs must be present in DOM');
  }
  if (rsInterval.value !== '90') {
    throw new Error('Default interval for 5x5 round scheduler must be 90 minutes');
  }

  // 10) Test updateRoundSchedulerPreview5x5()
  rsStartTime.value = '17:30';
  rsInterval.value = '100';
  rsCourt.value = 'Sân CIS';
  updateRoundSchedulerPreview5x5();
  const updatedPreview = $('#rsPreview').innerHTML;
  if (!updatedPreview.includes('17:30 - 19:10') || !updatedPreview.includes('19:10 - 20:50')) {
    throw new Error('updateRoundSchedulerPreview5x5 must correctly compute sequential times with 100m interval');
  }
  if (!updatedPreview.includes('Sân CIS')) {
    throw new Error('updateRoundSchedulerPreview5x5 must reflect updated court name');
  }

  // 11) Test applyRoundSchedule5x5()
  rsDate.value = '2026-12-10';
  applyRoundSchedule5x5();

  const m1 = roundTestDiv.matches.find(m => m.id === 'm-r1-1');
  const m2 = roundTestDiv.matches.find(m => m.id === 'm-r1-2');
  if (!m1.time || !m2.time) {
    throw new Error('applyRoundSchedule5x5 must set time for matches in round');
  }
  if (m1.court !== 'Sân CIS' || m2.court !== 'Sân CIS') {
    throw new Error('applyRoundSchedule5x5 must set court for matches in round');
  }

  const m1Time = new Date(m1.time);
  const m2Time = new Date(m2.time);
  const diffMinutes = Math.round((m2Time.getTime() - m1Time.getTime()) / 60000);
  if (diffMinutes !== 100) {
    throw new Error('Match 2 must start exactly 100 minutes after Match 1, got ' + diffMinutes);
  }

  // Matches in Round 2 must remain unscheduled
  const m3 = roundTestDiv.matches.find(m => m.id === 'm-r2-1');
  if (m3.time) {
    throw new Error('Round 2 matches should not have been affected when scheduling Round 1');
  }

  // 12) Test editTime() helper in 5x5 mode includes link to round scheduler
  editTime('div-rs-5x5', 'm-r2-1');
  const editTimeHtml = $('#modalContent').innerHTML;
  if (!editTimeHtml.includes('xếp lịch cho cả Vòng này') || !editTimeHtml.includes('openRoundScheduler5x5')) {
    throw new Error('editTime modal in 5x5 mode must suggest jumping to openRoundScheduler5x5');
  }

  console.log('✓ 5x5 Batch Round Scheduler (openRoundScheduler5x5 & applyRoundSchedule5x5) passed 100%');

  // 13) Test Cross-Group Classification with Unified Single Ranking Frame
  const multiGroupDiv = {
    id: 'div-fiba-d5',
    name: 'Giải 5x5 Liên Bảng',
    sport: 'basketball_5x5',
    groupCount: 2,
    stageType: 'two_stage',
    rankBy: 'match_wins',
    tieBreak1: 'point_diff',
    tieBreak2: 'points_scored',
    tieBreak3: 'none',
    teams: [
      { id: 'tA1', name: 'Đội A1', group: 'A' },
      { id: 'tA2', name: 'Đội A2', group: 'A' },
      { id: 'tA3', name: 'Đội A3', group: 'A' },
      { id: 'tB1', name: 'Đội B1', group: 'B' },
      { id: 'tB2', name: 'Đội B2', group: 'B' },
      { id: 'tB3', name: 'Đội B3', group: 'B' }
    ],
    matches: [
      // Bảng A:
      { id: 'mA1', a: 'tA1', b: 'tA2', stage: 'group', group: 'A', score: ['80', '60'] },
      { id: 'mA2', a: 'tA1', b: 'tA3', stage: 'group', group: 'A', score: ['75', '65'] },
      { id: 'mA3', a: 'tA2', b: 'tA3', stage: 'group', group: 'A', score: ['70', '65'] },

      // Bảng B:
      { id: 'mB1', a: 'tB1', b: 'tB2', stage: 'group', group: 'B', score: ['95', '60'] },
      { id: 'mB2', a: 'tB1', b: 'tB3', stage: 'group', group: 'B', score: ['85', '70'] },
      { id: 'mB3', a: 'tB2', b: 'tB3', stage: 'group', group: 'B', score: ['65', '60'] }
    ]
  };
  state.divisions.push(multiGroupDiv);

  // Check UI rendering in renderRankingAndTieBreakSettings (single frame only, no seed, no crossGroupRankBy)
  const rankingUiHtml = renderRankingAndTieBreakSettings(multiGroupDiv);
  if (rankingUiHtml.includes('id="crossGroupRankBy"') || rankingUiHtml.includes('id="crossGroupTieBreak1"')) {
    throw new Error('Ranking settings must be merged into a single frame (no separate crossGroup selectors)');
  }
  if (rankingUiHtml.includes('value="seed"') || rankingUiHtml.includes('Hạt giống ban đầu')) {
    throw new Error('Ranking settings must NOT include Hạt giống ban đầu (seed)');
  }
  if (!rankingUiHtml.includes('Nếu tất cả các đội trong tất cả các bảng đã thi đấu số trận bằng nhau, các đội có cùng thứ hạng trong mỗi bảng sẽ được xếp chung vào một nhóm')) {
    throw new Error('Ranking settings must include cross-group ranking note for 5x5 multi-group tournament');
  }

  // Check Engine.crossGroupStandings calculation
  let categories = Engine.crossGroupStandings(multiGroupDiv);
  if (categories.length !== 3) {
    throw new Error('Must produce 3 rank categories for 3-team groups, got ' + categories.length);
  }

  // Category 1: Hạng 1 các bảng (tA1 and tB1, both 2 wins)
  // tB1 has diff +50 vs tA1 diff +30 -> tB1 must be #1, tA1 #2
  const cat1 = categories[0];
  if (cat1.teams[0].id !== 'tB1' || cat1.teams[1].id !== 'tA1') {
    throw new Error('Category 1 must rank tB1 (+50) over tA1 (+30), got ' + cat1.teams[0].name + ' first');
  }
  if (cat1.teams[0].overallSeed !== 1 || cat1.teams[1].overallSeed !== 2) {
    throw new Error('Overall seeds must be 1 and 2 for 1st place group teams');
  }

  // Category 2: Hạng 2 các bảng (tA2 and tB2, both 1 win)
  // tA2 has diff -15 vs tB2 diff -30 -> tA2 must be #1 in category 2
  const cat2 = categories[1];
  if (cat2.teams[0].id !== 'tA2' || cat2.teams[1].id !== 'tB2') {
    throw new Error('Category 2 must rank tA2 (-15) over tB2 (-30), got ' + cat2.teams[0].name + ' first');
  }
  if (cat2.teams[0].overallSeed !== 3 || cat2.teams[1].overallSeed !== 4) {
    throw new Error('Overall seeds must be 3 and 4 for 2nd place group teams');
  }

  // 14) Test Criteria Customization (Tùy chỉnh thứ tự tiêu chí trên khung duy nhất)
  multiGroupDiv.rankBy = 'point_diff';
  multiGroupDiv.tieBreak1 = 'points_scored';
  let catReordered = Engine.crossGroupStandings(multiGroupDiv);
  if (catReordered[0].teams[0].id !== 'tB1') {
    throw new Error('Cross-group standings must respect customized criteria');
  }

  // 15) Verify 3x3 mode does NOT show 5x5 cross-group note
  state.sport = 'basketball_3x3';
  const ranking3x3Html = renderRankingAndTieBreakSettings({ sport: 'basketball_3x3', groupCount: 2 });
  if (ranking3x3Html.includes('các đội có cùng thứ hạng trong mỗi bảng sẽ được xếp chung vào một nhóm')) {
    throw new Error('3x3 mode must NOT include 5x5 cross-group note');
  }
  state.sport = 'basketball_5x5';

  console.log('✓ Cross-Group Classification & Unified Ranking Criteria passed 100%');
`);

console.log('All FIBA 5x5 Basketball tests passed 100% successfully!');



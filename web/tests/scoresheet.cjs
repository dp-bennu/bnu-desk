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
        add(...args) { for (const c of args) if (c) this.classes.add(c); },
        remove(...args) { for (const c of args) if (c) this.classes.delete(c); },
        toggle(c, force) {
          if (force !== undefined) {
            if (force) { this.classes.add(c); return true; }
            else { this.classes.delete(c); return false; }
          }
          if (this.classes.has(c)) { this.classes.delete(c); return false; } else { this.classes.add(c); return true; }
        },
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
      querySelector(selector) {
        if (selector === '.modal-close, .close') {
          return this.innerHTML.includes('modal-close') || this.innerHTML.includes('close') ? { tagName: 'BUTTON' } : null;
        }
        return null;
      },
      querySelectorAll() { return []; },
      closest(selector) {
        if (!this._closestMap) this._closestMap = {};
        if (!this._closestMap[selector]) {
          this._closestMap[selector] = node('#mock_' + this.id + '_' + selector);
        }
        return this._closestMap[selector];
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

const location = { href: 'https://dtr.test/', origin: 'https://dtr.test', pathname: '/', hash: '' };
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
  confirm: () => true,
  location,
  history: { pushState: () => {}, replaceState: () => {} },
  localStorage: { getItem: () => null, setItem: () => {} },
  sessionStorage: { getItem: () => null },
  window: { addEventListener() {}, open: () => ({ document: { open(){}, write(){}, close(){} }, focus(){}, print(){}, addEventListener(){} }) },
  document: {
    querySelector: node,
    querySelectorAll: () => [],
    getElementById: id => node('#' + id)
  }
});

vm.runInContext(fs.readFileSync('public/engine.js', 'utf8'), ctx);
vm.runInContext(fs.readFileSync('public/app.js', 'utf8').replace(/bootCloud\(\);\s*$/, ''), ctx);

const run = s => vm.runInContext(s, ctx);
let testNow = Date.now();
ctx.Date = class extends Date { static now() { return testNow; } };
function passScoreGrace() { testNow += 1500; run('updateScoreCheckWarnings()'); }


console.log('Testing Official FIBA 3x3 Scoresheet System...');

// Setup test tournament state
run(`
  cloudUser = { id: 'btc-owner', name: 'Ban Tổ Chức' };
  isOwner = true;
  ownerAuthorized = true;
  cloudReady = true;
  cloudLoading = false;
  tournamentId = 'tour-3x3';
  state = {
    id: 'tour-3x3',
    title: 'Giải Bóng Rổ 3x3 Vô Địch Mở Rộng 2026',
    venue: 'Nhà thi đấu TDTT Hà Nội',
    divisions: [
      {
        id: 'div-3x3',
        name: 'Nam Pro 3x3',
        sport: 'basketball_3x3',
        format: 'two_stage_group',
        stageType: 'two_stage',
        slots: 4,
        teams: [
          { id: 't1', name: 'Hà Nội Buffaloes 3x3', group: 'A' },
          { id: 't2', name: 'Thang Long Warriors 3x3', group: 'A' },
          { id: 't3', name: 'Saigon Heat 3x3', group: 'B' },
          { id: 't4', name: 'Danang Dragons 3x3', group: 'B' }
        ],
        matches: [
          {
            id: 'm-01',
            stage: 'group',
            group: 'A',
            a: 't1',
            b: 't2',
            court: 1,
            time: '2026-10-25T08:30:00Z',
            score: null
          }
        ]
      }
    ]
  };
  selected = 'div-3x3';
`);

// Test 1: getScoresheetData populates defaults from tournament, division and match
const data1 = run(`getScoresheetData(state.divisions[0].matches[0], state.divisions[0])`);
assert.equal(data1.tournament, 'Giải Bóng Rổ 3x3 Vô Địch Mở Rộng 2026');
assert.equal(data1.division, 'Nam Pro 3x3');
assert.equal(data1.teamA.name, 'Hà Nội Buffaloes 3x3');
assert.equal(data1.teamB.name, 'Thang Long Warriors 3x3');
assert.equal(data1.court, 'Sân 1');
assert.equal(data1.matchNo, 'm-01');
assert.equal(data1.teamA.players.length, 4, 'Must have 4 players for Team A');
assert.equal(data1.teamB.players.length, 4, 'Must have 4 players for Team B');

// Test 2: generateScoresheetHtml produces full A4 layout with required sections
const sheetHtml = run(`generateScoresheetHtml('div-3x3', 'm-01', false)`);
assert.match(sheetHtml, /@page\s*\{\s*size:\s*A4 portrait;\s*margin:\s*0;\s*\}/, 'Must define standard A4 portrait page');
assert.match(sheetHtml, /class="sheet-container"/, 'Must have sheet-container');
assert.match(sheetHtml, /<h1 class="scoresheet-tournament-title">Giải Bóng Rổ 3x3 Vô Địch Mở Rộng 2026<\/h1>/, 'Header uses the tournament name');
assert.doesNotMatch(sheetHtml, /FEDERATION INTERNATIONALE|class="fiba-3x3-emblem"/, 'Old federation titles and logo are removed');
assert.match(sheetHtml, /class="top-teams"/, 'Must have top-teams row');
assert.match(sheetHtml, /Hà Nội Buffaloes 3x3/, 'Must include Team A name');
assert.match(sheetHtml, /Thang Long Warriors 3x3/, 'Must include Team B name');
assert.match(sheetHtml, /class="info-grid"/, 'Must have 3-col info-grid');
assert.match(sheetHtml, /Giải đấu/, 'Must have Tournament info');
assert.match(sheetHtml, /Trọng tài #1/, 'Must have Referee #1');
assert.match(sheetHtml, /#2/, 'Must have Referee #2');
assert.match(sheetHtml, /Nội dung/, 'Must have Division');
assert.match(sheetHtml, /Trận số/, 'Must have Match number');
assert.match(sheetHtml, /class="timeout-fouls"/, 'Must have timeout and fouls box');
assert.match(sheetHtml, /Hội ý/, 'Must have Timeout 30s');
assert.match(sheetHtml, /Lỗi đồng đội/, 'Must have Team fouls');
assert.match(sheetHtml, /✌️/, 'Must have 7-9 foul penalty symbol');
assert.match(sheetHtml, /✌️🏀/, 'Must have 10+ foul penalty symbol');
assert.match(sheetHtml, /Vận động viên/, 'Must have players table');
assert.match(sheetHtml, /Lỗi phản tinh thần<br>thể thao/, 'Must have unsportsmanlike foul columns');
assert.match(sheetHtml, /Thư ký/, 'Must have scorer official');
assert.match(sheetHtml, /Bấm giờ 12 giây/, 'Must have 12s shot-clock official');
assert.match(sheetHtml, /Diễn biến điểm số/, 'Must have running score title');
assert.match(sheetHtml, /class="score-subtable"/, 'Must have 2 running score sub-tables (1-12 and 13-23)');
assert.match(sheetHtml, /Tỉ số/, 'Must have final scores');
assert.match(sheetHtml, /sau thời gian chính thức/, 'Must have regular time score');
assert.match(sheetHtml, /sau hiệp phụ/, 'Must have overtime score');
assert.match(sheetHtml, /Chữ ký Trọng tài/, 'Must have referee signature box');
assert.match(sheetHtml, /Yêu cầu khiếu nại trận đấu:/, 'Must have protest box');

// Test 3: Blank scoresheet mode generates empty lines for printing
const blankHtml = run(`generateScoresheetHtml('div-3x3', 'm-01', true)`);
assert.match(blankHtml, /class="line-fill"><\/div>/, 'Blank mode must generate empty line-fills');
assert.doesNotMatch(blankHtml, /Hà Nội Buffaloes 3x3/, 'Blank mode must not output team names in line-fills');
assert.doesNotMatch(blankHtml, /class="foul-cell marked"/, 'Blank mode must not mark fouls');
assert.doesNotMatch(blankHtml, /class="score-marked"/, 'Blank mode must not mark scores');

// Test 4: Open scoresheet dedicated screen (not a popup modal)
run(`openScoresheetScreen('div-3x3', 'm-01')`);
const modal = node('#modal');
assert.equal(modal.open, false, 'Modal should NOT be open - scoresheet is rendered in dedicated screen');
const scoresheetScreen = node('#scoresheetScreen');
assert.equal(scoresheetScreen.style.display, 'flex', 'Dedicated scoresheet screen must be visible');
assert.equal(node('.layout').style.display, 'none', 'Desk layout must be hidden when scoresheet screen is active');

const screenContent = scoresheetScreen.innerHTML;
assert.match(screenContent, /BIÊN BẢN CHUẨN FIBA 3X3/, 'Scoresheet screen must have FIBA 3x3 badge');
assert.match(screenContent, /Thông tin & Đội hình/, 'Scoresheet screen must have tab 1');
assert.match(screenContent, /Diễn biến điểm số \(1 - 23\)/, 'Scoresheet screen must have tab 2');
assert.match(screenContent, /Nhật ký trận đấu/, 'Scoresheet screen must have tab 3');
assert.doesNotMatch(screenContent, /tabBtn_preview/, 'Tab 4 preview was removed per user request');
assert.match(screenContent, /sheetRef1/, 'Screen must have Ref 1 input');
assert.match(screenContent, /sheetShotClock/, 'Screen must have 12s shot clock input');
assert.match(screenContent, /sheetTimeoutA/, 'Screen must have Team A timeout checkbox');
assert.match(screenContent, /sheetFoulsA/, 'Screen must have Team A fouls input');
assert.match(screenContent, /sheetPlayerNameA_0/, 'Screen must have Team A player 1 input');
assert.match(screenContent, /sheetPlayerNoA_0/, 'Screen must have Team A player 1 jersey input');
assert.match(screenContent, /sheetUnsportA_0_1/, 'Screen must have Team A unsport 1 checkbox');

// Test 5: Tab switching on dedicated screen
run(`switchScoresheetTab('running', 'div-3x3', 'm-01')`);
assert.equal(node('#scoresheetTabContent_running').style.display, 'block', 'Running score tab must be visible');
assert.equal(node('#scoresheetTabContent_info').style.display, 'none', 'Info tab must be hidden');

// Test 6: Save filled scoresheet and sync match score
node('#sheetRegScoreA').value = '21';
node('#sheetRegScoreB').value = '17';
node('#sheetPlayerNameA_0').value = 'Nguyễn Văn A';
node('#sheetPlayerNoA_0').value = '23';
node('#sheetPlayerNameA_1').value = 'Trần Văn B';
node('#sheetPlayerNoA_1').value = '7';
node('#sheetFoulsA').value = '8';
node('#sheetTimeoutA').checked = true;
node('#sheetRef1').value = 'Trọng tài FIBA';
node('#sheetScorer').value = 'Thư ký bàn';

run(`saveScoresheetFromScreen('div-3x3', 'm-01', true)`);
const savedMatch = run(`state.divisions[0].matches.find(m => m.id === 'm-01')`);
assert.equal(savedMatch.score[0], 21, 'Match score A must sync to 21');
assert.equal(savedMatch.score[1], 17, 'Match score B must sync to 17');
assert.ok(savedMatch.scoresheet, 'm.scoresheet must be persisted');
assert.equal(savedMatch.scoresheet.ref1, 'Trọng tài FIBA');
assert.equal(savedMatch.scoresheet.teamA.fouls, 8);
assert.equal(savedMatch.scoresheet.teamA.timeout, true);
assert.equal(savedMatch.scoresheet.teamA.players[0].name, 'Nguyễn Văn A');
assert.equal(savedMatch.scoresheet.teamA.players[0].no, '23');

// Test 7: Team player roster cache in division
const teamA = run(`state.divisions[0].teams.find(t => t.id === 't1')`);
assert.ok(teamA.players, 'Team roster should be cached on team object');
assert.equal(teamA.players[0].name, 'Nguyễn Văn A');

// Test 8: Verify launcher buttons in scoreDialog, schedule, results (no modal popup, direct screen launch)
run(`scoreDialog('div-3x3', 'm-01')`);
const scoreDialogHtml = node('#modalContent').innerHTML;
assert.match(scoreDialogHtml, /btn-scoresheet-launcher/, 'scoreDialog must contain scoresheet launcher button');
assert.match(scoreDialogHtml, /openScoresheetScreen\('div-3x3','m-01'\)/, 'Launcher button must call openScoresheetScreen');

run(`go('schedule')`);
const schedHtml = node('#content').innerHTML;
assert.match(schedHtml, /openScoresheetScreen\('div-3x3','m-01'\)/, 'Schedule must contain scoresheet button');

run(`go('results')`);
const resultsHtml = node('#content').innerHTML;
assert.match(resultsHtml, /openScoresheetScreen\('div-3x3','m-01'\)/, 'Results must contain scoresheet button');

// Test 9: Print scoresheet function returns HTML string
const printResult = run(`printScoresheet('div-3x3', 'm-01', false)`);
assert.match(printResult, /Nguyễn Văn A/, 'Filled print output must contain player name');
assert.match(printResult, /21/, 'Filled print output must contain final score 21');

// Test 10: Standalone route detection & URL generation
location.hash = '#/bien-ban?div=div-3x3&match=m-01';
assert.equal(run(`isScoresheetRoute()`), true, 'Route #/bien-ban must be recognized as scoresheet route');
const routeParams = run(`getScoresheetRouteParams()`);
assert.equal(routeParams.divId, 'div-3x3');
assert.equal(routeParams.matchId, 'm-01');
const generatedUrl = run(`getScoresheetUrl('div-3x3', 'm-01')`);
assert.match(generatedUrl, /#\/bien-ban\?.*div=div-3x3.*match=m-01/);

// Test 11: Dedicated Scoresheet Screen Rendering (renderScoresheetScreen)
run(`renderScoresheetScreen('div-3x3', 'm-01')`);
const scScreen = node('#scoresheetScreen');
assert.equal(scScreen.style.display, 'flex', 'Scoresheet screen must be visible');
assert.equal(node('.layout').style.display, 'none', 'Desk layout must be hidden when scoresheet screen is active');
assert.match(scScreen.innerHTML, /scoresheet-screen-top-bar/, 'Must render sticky top control bar');
assert.match(scScreen.innerHTML, /scoresheet-live-hud/, 'Must render Live Scoreboard HUD preview');
// 5th player is now auto-detected from team roster (5 VĐV tự động)
assert.match(scScreen.innerHTML, /scoresheet-match-selector-wrap/, 'Must render match selector dropdown');
assert.match(scScreen.innerHTML, /scoresheet-match-selector-wrap/, 'Must render match selector dropdown');
assert.match(scScreen.innerHTML, /scoresheet-screen-canvas/, 'Must render A4 canvas');
assert.match(scScreen.innerHTML, /scoresheet-layout-selector/, 'Must render workspace layout ratio selector');
assert.match(scScreen.innerHTML, /split-50-50/, 'Must default to balanced 50:50 workstation split');

run(`setScoresheetSplitLayout('40-60')`);
assert.equal(run(`scoresheetSplitRatio`), '40-60', 'Split ratio should switch to 40-60');
run(`setScoresheetSplitLayout('50-50')`);
assert.equal(run(`scoresheetSplitRatio`), '50-50', 'Split ratio should switch back to 50-50');

// Test 12: Real-time Live HUD Preview & Auto-Sync
run(`
  scoresheetLiveTotals = { A: 21, B: 21 };
  updateScoresheetLiveHUD({
    tournamentId, divId: 'div-3x3',
    matchId: 'm-01',
    teamAName: 'Team Golden Star',
    teamBName: 'Team Red Dragon',
    scoreA: 19,
    scoreB: 15,
    foulsA: 8,
    foulsB: 6,
    secondsLeft: 125,
    shotClockSec: 7,
    isOT: false
  })
`);
assert.equal(node('#hudScoreA').textContent, '19', 'Live HUD score A must be 19');
assert.equal(node('#hudScoreB').textContent, '15', 'Live HUD score B must be 15');
assert.equal(node('#hudGameClock').textContent, '2:05', 'Live HUD game clock must be 2:05 (125s)');
assert.equal(node('#hudShotClock').textContent, '7', 'Live HUD shot clock must be 7s');
assert.equal(node('#screenRegScoreA').value, 19, 'Scoresheet input A must auto-sync to 19');
assert.equal(node('#screenRegScoreB').value, 15, 'Scoresheet input B must auto-sync to 15');
assert.equal(node('#screenRunCellA_19').classList.contains('score-marked'), true, 'Running score 19 for Team A must be marked');

// Test 13: 5th Player Option (3 starters + 2 substitutes)
assert.equal(node('#scoresheetSheetHolder').classList.contains('has-5-players'), false, 'Default should be 4 players');
run(`toggleScoresheetFifthPlayer(true)`);
assert.equal(node('#scoresheetSheetHolder').classList.contains('has-5-players'), true, 'Holder must have .has-5-players class');
assert.match(node('#scoresheetSheetHolder').innerHTML, /screenPlayerNameA_4/, 'Player 5 input must be rendered on sheet');

// Test 14: Match Navigation across Tournament Matches
const matchList = run(`getScoresheetMatchList()`);
assert.ok(matchList.length >= 1, 'Match list should contain matches');
assert.equal(matchList[0].matchId, 'm-01');

// Test 15: Interactive Inline Controls on A4 Scoresheet
run(`setScoresheetInlineFouls('A', 8)`);
assert.equal(node('#screenFoulCellA_8').classList.contains('marked'), true, 'Foul cell 8 Team A must be marked');
run(`toggleScoresheetInlineTimeout('A')`);
assert.equal(node('#screenTimeoutSqA').classList.contains('marked'), true, 'Timeout Team A must be marked');
run(`toggleScoresheetRunningPoint('A', 20)`);
assert.equal(node('#screenRunCellA_20').classList.contains('score-marked'), true, 'Point 20 Team A must be marked');

// Save from screen updates match state
run(`saveScoresheetFromScreen('div-3x3', 'm-01', true)`);
const updatedMatch = run(`state.divisions[0].matches.find(m => m.id === 'm-01')`);
assert.equal(updatedMatch.scoresheet.teamA.fouls, 8, 'Saved fouls on match must be 8');

// Test 17: FIBA 3x3 Fast Pad Workstation & Real-time Scoring Operations
run(`openScoresheetScreen('div-3x3', 'm-01')`);
node('#sheetRegScoreA').value = '0';
node('#screenRegScoreA').value = '0';
node('#sheetFoulsA').value = '0';
node('#screenFoulsA').value = '0';
node('#sheetRegScoreB').value = '0';
node('#screenRegScoreB').value = '0';
node('#sheetFoulsB').value = '0';
node('#screenFoulsB').value = '0';
run(`setScoresheetSelectedTeam('A')`);
assert.equal(run(`scoresheetSelectedTeam`), 'A', 'Team A must be selected');

run(`setScoresheetSelectedPlayer('23')`);
assert.equal(run(`scoresheetSelectedPlayerNo`), '23', 'Player 23 must be selected');

// Record 1-pt regular basket (slash /)
run(`recordScoresheetPoint('A', 'slash')`);
assert.equal(node('#sheetRegScoreA').value, 1, 'Score Team A should be 1');
assert.equal(node('#sheetRunScoredA_1').checked, true, 'Point 1 Team A should be scored');
assert.equal(node('#sheetRunNoA_1').value, '23', 'Point 1 jersey should be 23');

// Record 1-pt free throw (dot ●) with player 7
run(`recordScoresheetPoint('A', 'dot', '7')`);
assert.equal(node('#sheetRegScoreA').value, 2, 'Score Team A should be 2');
assert.equal(node('#sheetRunScoredA_2').checked, true, 'Point 2 Team A should be scored');
assert.equal(node('#sheetRunTypeA_2').value, 'dot', 'Point 2 mark type should be dot');
assert.equal(node('#sheetRunNoA_2').value, '7', 'Point 2 jersey should be 7');

// Record 2-pt outside arc basket (circle O) with player 10
run(`recordScoresheetPoint('A', 'circle', '10')`);
assert.equal(node('#sheetRegScoreA').value, 4, 'Score Team A should be 4');
assert.equal(node('#sheetRunScoredA_3').checked, false, 'Point 3 Team A should be skipped (unchecked)');
assert.equal(node('#sheetRunNoA_3').value, '', 'Point 3 (n-1) jersey should be empty');
assert.equal(node('#sheetRunScoredA_4').checked, true, 'Point 4 Team A should be scored');
assert.equal(node('#sheetRunTypeA_4').value, 'circle', 'Point 4 (n) mark type should be circle');
assert.equal(node('#sheetRunNoA_4').value, '10', 'Point 4 jersey should be 10');

// Undo 2-pt shot
run(`undoScoresheetPoint()`);
assert.equal(node('#sheetRegScoreA').value, 2, 'Score Team A should be undone back to 2');
assert.equal(node('#sheetRunScoredA_3').checked, false, 'Point 3 should be unchecked after undo');
assert.equal(node('#sheetRunScoredA_4').checked, false, 'Point 4 should be unchecked after undo');

// Test Dual Console: Team B direct scoring without switching tabs
run(`setScoresheetSelectedPlayer('12', 'B')`);
assert.equal(run(`scoresheetSelectedPlayerNoB`), '12', 'Team B player 12 must be selected');

run(`recordScoresheetPoint('B', 'slash')`);
assert.equal(node('#sheetRegScoreB').value, 1, 'Score Team B should be 1');
assert.equal(node('#sheetRunScoredB_1').checked, true, 'Point 1 Team B should be scored');
assert.equal(node('#sheetRunNoB_1').value, '12', 'Point 1 jersey for Team B should be 12');

run(`recordScoresheetPoint('B', 'circle', '5')`);
assert.equal(node('#sheetRegScoreB').value, 3, 'Score Team B should be 3');
assert.equal(node('#sheetRunScoredB_2').checked, false, 'Point 2 Team B should be skipped (unchecked)');
assert.equal(node('#sheetRunNoB_2').value, '', 'Point 2 jersey should be empty');
assert.equal(node('#sheetRunScoredB_3').checked, true, 'Point 3 Team B should be scored');
assert.equal(node('#sheetRunTypeB_3').value, 'circle', 'Point 3 Team B mark type should be circle');
assert.equal(node('#sheetRunNoB_3').value, '5', 'Point 3 jersey for Team B should be 5');

run(`undoScoresheetPoint('B')`);
assert.equal(node('#sheetRegScoreB').value, 1, 'Team B score should be undone back to 1');

run(`addScoresheetFoul('B', 1)`);
assert.equal(node('#sheetFoulsB').value, 1, 'Team B fouls should be 1');

// Team fouls and Unsportsmanlike foul
run(`addScoresheetFoul('A', 1)`);
assert.equal(node('#sheetFoulsA').value, 1, 'Team A fouls should be 1');
run(`recordScoresheetUnsport('A')`);
assert.equal(node('#sheetFoulsA').value, 3, 'Unsport foul should count 2 fouls (skip 1, mark circled X)');

// Finish match
run(`finishScoresheetMatch()`);
assert.equal(run(`scoresheetIsFinished`), true, 'scoresheetIsFinished should be true after finishing');

// Test: Two-way sync and full name & jersey entry between Control Panel (sheet) and Preview Canvas (screen)
node('#sheetPlayerNameA_0').value = 'Lê Găng';
node('#sheetPlayerNoA_0').value = '69';
node('#screenPlayerNameA_0').value = 'j'; // stale value in preview
node('#screenPlayerNoA_0').value = '6';  // stale value in preview

const collected = run(`collectScoresheetFormData()`);
assert.equal(collected.teamA.players[0].name, 'Lê Găng', 'Collected player name must come from sheet input and be full');
assert.equal(collected.teamA.players[0].no, '69', 'Collected player jersey must come from sheet input and be 69');

// Test syncScoresheetInputToForm from sheet to screen
run(`syncScoresheetInputToForm(document.getElementById('sheetPlayerNameA_0'))`);
assert.equal(node('#screenPlayerNameA_0').value, 'Lê Găng', 'Screen input must sync with sheet input');

// Test syncScoresheetInputToForm from screen to sheet
node('#screenPlayerNameB_0').value = 'Nguyễn Văn Baro';
run(`syncScoresheetInputToForm(document.getElementById('screenPlayerNameB_0'))`);
assert.equal(node('#sheetPlayerNameB_0').value, 'Nguyễn Văn Baro', 'Sheet input must sync when user types on screen');

// Test real-time strikethrough (gạch ngang) removal/addition on scoresheet row
const rowB2 = node('#screenPlayerNameB_2').closest('tr');
// Empty row should have player-unused-strike initially
node('#screenPlayerNameB_2').value = '';
node('#screenPlayerNoB_2').value = '';
run(`syncScoresheetInputToForm(document.getElementById('screenPlayerNameB_2'))`);
assert.equal(rowB2.classList.contains('player-unused-strike'), true, 'Empty player row must have player-unused-strike');

// Typing player name immediately removes player-unused-strike with 0ms delay
node('#screenPlayerNameB_2').value = 'Phạm Văn Ba';
run(`syncScoresheetInputToForm(document.getElementById('screenPlayerNameB_2'))`);
assert.equal(rowB2.classList.contains('player-unused-strike'), false, 'Typing name must immediately remove player-unused-strike');

// Clearing name restores player-unused-strike immediately
node('#screenPlayerNameB_2').value = '';
run(`syncScoresheetInputToForm(document.getElementById('screenPlayerNameB_2'))`);
assert.equal(rowB2.classList.contains('player-unused-strike'), true, 'Clearing name must immediately restore player-unused-strike');

// Typing jersey number also removes player-unused-strike immediately
node('#screenPlayerNoB_2').value = '77';
run(`syncScoresheetInputToForm(document.getElementById('screenPlayerNoB_2'))`);
assert.equal(rowB2.classList.contains('player-unused-strike'), false, 'Typing jersey number must immediately remove player-unused-strike');

// Close scoresheet screen
run(`closeScoresheetScreen()`);
assert.equal(node('#scoresheetScreen').style.display, 'none', 'Scoresheet screen must be hidden after close');
assert.equal(node('.layout').style.display, '', 'Desk layout must be restored');
const headerRightHtml = node('#headerRight').innerHTML;
assert.match(headerRightHtml, /openMatchSelectDialog\(['"]scoresheet['"]\)|openScoresheetWindow/, 'Header right must have button to launch scoresheet');

console.log('PASS: Official FIBA 3x3 Scoresheet System verified 100%!');

const journalStorage = new Map();
ctx.localStorage.getItem = key => journalStorage.get(key) || null;
ctx.localStorage.setItem = (key, value) => journalStorage.set(key, value);
run(`tournamentId = 'sync-test'; scoresheetActiveDivId = 'div-3x3'; scoresheetActiveMatchId = 'm-01';
 sbState.divId = 'div-3x3'; sbState.matchId = 'm-01';
 scoreboardBaskets('A', 0, 2); scoreboardBaskets('A', 2, 3);
 scoresheetLiveSignature = ''; scoresheetLiveTotals = {};
 document.getElementById('sheetRegScoreA').value = 0;
 document.getElementById('sheetRegScoreB').value = 0;
 for (let pt = 1; pt <= 23; pt++) { document.getElementById('sheetRunNoA_' + pt).value = ''; document.getElementById('sheetRunScoredA_' + pt).checked = false; }
 globalThis.syncPayload = { tournamentId, divId: 'div-3x3', matchId: 'm-01', scoreA: 3, scoreB: 0,
 baskets: readScoreJournal('div-3x3', 'm-01') };
 applyLiveScoreToScoresheetInputs(syncPayload);
 applyLiveScoreToScoresheetInputs(syncPayload);`);
assert.equal(run('scoresheetPendingBaskets.length'), 2);
run(`setScoresheetSelectedPlayer('0', 'A')`);
assert.equal(node('#sheetRunNoA_1').value, '');
assert.equal(node('#sheetRunNoA_2').value, '0');
assert.equal(node('#sheetRunTypeA_2').value, 'circle');
assert.equal(Number(node('#sheetRegScoreA').value), 3);
run(`setScoresheetSelectedPlayer('0', 'A')`);
assert.equal(node('#sheetRunNoA_3').value, '0');
assert.equal(run('scoresheetPendingBaskets.length'), 0);
run(`scoresheetLiveSignature = ''; applyLiveScoreToScoresheetInputs(syncPayload)`);
assert.equal(run('scoresheetPendingBaskets.length'), 0);
run(`applyLiveScoreToScoresheetInputs({...syncPayload, matchId: 'other', scoreA: 10})`);
assert.equal(Number(node('#sheetRegScoreA').value), 3);
run(`scoreboardBaskets('A', 3, 2); applyLiveScoreToScoresheetInputs({...syncPayload, scoreA: 2, baskets: readScoreJournal('div-3x3', 'm-01')})`);
assert.equal(node('#sheetRunNoA_3').value, '');
assert.equal(node('#sheetRunScoredA_3').checked, false);
console.log('PASS: basket queue, +2, jersey #0, duplicate delivery, match isolation and correction.');

// Scoresheet-first baskets survive lagging clock/foul broadcasts.
run(`scoresheetLiveSignature = ''; scoresheetLiveTotals = { A: 2, B: 0 };
 recordScoresheetPoint('A', 'circle', '12');
 applyLiveScoreToScoresheetInputs({...syncPayload, scoreA: 2, foulsA: 1, baskets: readScoreJournal('div-3x3', 'm-01')});`);
assert.equal(node('#sheetRunNoA_3').value, '');
assert.equal(node('#sheetRunNoA_4').value, '12');
assert.equal(Number(node('#sheetRegScoreA').value), 4);
run(`scoreboardBaskets('A', 2, 4);
 applyLiveScoreToScoresheetInputs({...syncPayload, scoreA: 4, baskets: readScoreJournal('div-3x3', 'm-01')});`);
assert.equal(node('#sheetRunNoA_3').value, '');
assert.equal(node('#sheetRunNoA_4').value, '12');
assert.equal(node('#sheetRunTypeA_4').value, 'circle');
assert.equal(run('scoresheetPendingBaskets.length'), 0);
run(`recordScoresheetPoint('A', 'dot', '0'); scoreboardBaskets('A', 4, 5);
 applyLiveScoreToScoresheetInputs({...syncPayload, scoreA: 5, baskets: readScoreJournal('div-3x3', 'm-01')});`);
assert.equal(node('#sheetRunNoA_5').value, '0');
assert.equal(node('#sheetRunTypeA_5').value, 'dot');
assert.equal(run('scoresheetPendingBaskets.length'), 0);
console.log('PASS: scoresheet-first baskets, lagging broadcasts, +2 and free-throw marks preserved.');

// Both operator pages compare only the same tournament/division/match.
run(`localStorage.setItem('fiba3x3_live_state', JSON.stringify({tournamentId, divId: 'div-3x3', matchId: 'm-01', scoreA: 4, scoreB: 0}));
 document.getElementById('scoresheetScreen').style.display = 'flex';
 observeScoresheetBoard({tournamentId,divId:'div-3x3',matchId:'m-01',scoreA:4,scoreB:0});
 document.getElementById('sheetRegScoreA').value = 5;
 document.getElementById('sheetRegScoreB').value = 0;
 publishScoresheetCheck();`);
passScoreGrace();
assert.equal(node('#scoresheetScoreCheck').hidden, false);
assert.equal(node('#scoreboardScoreCheck').hidden, false);
assert.match(node('#scoreboardScoreCheck').textContent, /Bảng điểm: A 4 – 0 B · Biên bản: A 5 – 0 B/);
run(`localStorage.setItem('fiba3x3_live_state', JSON.stringify({tournamentId, divId: 'div-3x3', matchId: 'm-01', scoreA: 5, scoreB: 0})); updateScoreCheckWarnings();`);
assert.equal(node('#scoresheetScoreCheck').hidden, true);
assert.equal(node('#scoreboardScoreCheck').hidden, true);
run(`localStorage.setItem('fiba3x3_live_state', JSON.stringify({tournamentId: 'other', divId: 'div-3x3', matchId: 'm-01', scoreA: 99, scoreB: 0})); updateScoreCheckWarnings();`);
assert.equal(node('#scoresheetScoreCheck').hidden, true);
assert.equal(node('#scoreboardScoreCheck').hidden, true);
console.log('PASS: both cross-check banners show mismatch, clear on agreement and isolate tournaments.');

// Test clearScoresheetPoints and resetEntireScoresheet functionality & terminology
assert.equal(typeof run('clearScoresheetPoints'), 'function', 'clearScoresheetPoints must be defined');
assert.equal(typeof run('resetEntireScoresheet'), 'function', 'resetEntireScoresheet must be defined');
assert.equal(run('clearRunningScore'), run('clearScoresheetPoints'), 'clearRunningScore should alias clearScoresheetPoints');
assert.equal(run('autoFillRunningScore'), run('autoFillScoresheetPoints'), 'autoFillRunningScore should alias autoFillScoresheetPoints');

// Setup match state with scores, fouls, timeouts, and PTTT
run(`
  document.getElementById('sheetRegScoreA').value = 15;
  document.getElementById('sheetRegScoreB').value = 12;
  document.getElementById('sheetRunScoredA_1').checked = true;
  document.getElementById('sheetRunNoA_1').value = '7';
  document.getElementById('sheetRunTypeA_1').value = 'slash';
  document.getElementById('sheetRunScoredB_1').checked = true;
  document.getElementById('sheetRunNoB_1').value = '10';
  document.getElementById('sheetRunTypeB_1').value = 'circle';
  scoresheetPendingBaskets = [{ team: 'A', value: 1 }];
  clearScoresheetPoints('div-3x3', 'm-01');
`);
assert.equal(Number(node('#sheetRegScoreA').value), 0, 'sheetRegScoreA must be 0 after clearScoresheetPoints');
assert.equal(Number(node('#sheetRegScoreB').value), 0, 'sheetRegScoreB must be 0 after clearScoresheetPoints');
assert.equal(node('#sheetRunScoredA_1').checked, false, 'Running score checkbox A1 must be unchecked');
assert.equal(node('#sheetRunNoA_1').value, '', 'Running score jersey A1 must be empty');
assert.equal(node('#sheetRunScoredB_1').checked, false, 'Running score checkbox B1 must be unchecked');
assert.equal(node('#sheetRunNoB_1').value, '', 'Running score jersey B1 must be empty');
assert.equal(run('scoresheetPendingBaskets.length'), 0, 'Pending baskets must be cleared');

// Test resetEntireScoresheet
run(`
  document.getElementById('sheetRegScoreA').value = 10;
  document.getElementById('sheetFoulsA').value = 7;
  document.getElementById('sheetFoulsB').value = 5;
  document.getElementById('sheetTimeoutA').checked = true;
  document.getElementById('sheetTimeoutB').checked = true;
  document.getElementById('sheetUnsportA_0_1').checked = true;
  document.getElementById('sheetUnsportB_1_2').checked = true;
  scoresheetIsFinished = true;
  resetEntireScoresheet('div-3x3', 'm-01');
`);
assert.equal(Number(node('#sheetRegScoreA').value), 0, 'Scores must be 0 after resetEntireScoresheet');
assert.equal(Number(node('#sheetFoulsA').value), 0, 'Fouls A must be reset to 0');
assert.equal(Number(node('#sheetFoulsB').value), 0, 'Fouls B must be reset to 0');
assert.equal(node('#sheetTimeoutA').checked, false, 'Timeout A must be unchecked');
assert.equal(node('#sheetTimeoutB').checked, false, 'Timeout B must be unchecked');
assert.equal(node('#sheetUnsportA_0_1').checked, false, 'PTTT1 A_0 must be unchecked');
assert.equal(node('#sheetUnsportB_1_2').checked, false, 'PTTT2 B_1 must be unchecked');
assert.equal(run('scoresheetIsFinished'), false, 'scoresheetIsFinished must be false');

// Verify UI terminology in renderScoresheetScreen
run(`renderScoresheetScreen('div-3x3', 'm-01')`);
const screenHtml = node('#scoresheetScreen').innerHTML;
assert.match(screenHtml, /scoresheetAutoSync/, 'UI must expose automatic score synchronization');
assert.match(screenHtml, /Xoá điểm/, 'UI must have 🔄 Xoá điểm action button');
assert.match(screenHtml, /Xoá toàn bộ biên bản/, 'UI must have 🗑️ Xoá toàn bộ biên bản button');
assert.match(screenHtml, /\+1 ĐIỂM/, 'UI must use +1 ĐIỂM');

console.log('PASS: clearScoresheetPoints, resetEntireScoresheet and scoring terminology verified 100%!');

// Test Dedicated Scoresheet Match Journal (Nhật ký trận đấu riêng ở web biên bản)
assert.match(screenHtml, /scoresheet-mini-log-bar/, 'UI must have mini log ticker in console card');
assert.match(screenHtml, /tabBtn_log/, 'UI must have Tab 3 for dedicated Match Journal');
assert.match(screenHtml, /scoresheetTabContent_log/, 'UI must have scoresheetTabContent_log sub-panel');
assert.match(screenHtml, /copyScoresheetLog\(\)/, 'UI must have copyScoresheetLog button');
assert.match(screenHtml, /clearScoresheetLog\(\)/, 'UI must have clearScoresheetLog button');
assert.match(screenHtml, /btnLogFilter_all/, 'UI must have filter buttons for log');

// Test logging functionality
run(`
  scoresheetActiveDivId = 'div-3x3';
  scoresheetActiveMatchId = 'm-01';
  clearScoresheetLog();
  logScoresheetEvent('score_a', 'Hà Nội Buffaloes 3x3: +1 điểm trong vạch (Ghi /) · VĐV #23', { team: 'A', badge: '/ +1 ghi điểm' });
`);
let sLog = run(`readScoresheetLog('div-3x3', 'm-01')`);
assert.equal(sLog.length, 1, 'Scoresheet game log must have 1 event');
assert.equal(sLog[0].team, 'A', 'Event team must be A');
assert.match(sLog[0].text, /Hà Nội Buffaloes 3x3/, 'Event text must record team name');

// Test point recording generates log
run(`recordScoresheetPoint('A', 'circle', '23')`);
sLog = run(`readScoresheetLog('div-3x3', 'm-01')`);
assert.equal(sLog.length, 2, 'Scoresheet game log must have 2 events after recordScoresheetPoint');
assert.match(sLog[0].badge, /◯ \+2 ngoài vạch/, 'Event badge must record 2-point basket');

// Test foul recording generates log
run(`addScoresheetFoul('A', 1)`);
sLog = run(`readScoresheetLog('div-3x3', 'm-01')`);
assert.equal(sLog.length, 3, 'Scoresheet game log must have 3 events after foul');
assert.match(sLog[0].badge, /⚠️ Lỗi/, 'Event badge must record foul');

// Test timeout recording generates log
run(`toggleScoresheetInlineTimeout('A')`);
sLog = run(`readScoresheetLog('div-3x3', 'm-01')`);
assert.equal(sLog.length, 4, 'Scoresheet game log must have 4 events after timeout');
assert.match(sLog[0].badge, /⏱️ Hội ý 30s/, 'Event badge must record timeout');

// Test switchScoresheetTab('log')
run(`switchScoresheetTab('log')`);
assert.equal(run(`scoresheetActiveTab`), 'log', 'scoresheetActiveTab must switch to log');
assert.equal(node('#scoresheetTabContent_log').style.display, 'block', 'scoresheetTabContent_log must be visible');

// Test clearScoresheetLog()
run(`clearScoresheetLog()`);
sLog = run(`readScoresheetLog('div-3x3', 'm-01')`);
assert.equal(sLog.length, 0, 'Scoresheet game log must be empty after clearScoresheetLog');

console.log('PASS: Dedicated Scoresheet Match Journal verified 100%!');


// Two concurrent matches must not toggle another match's warning on each clock tick.
run(`tournamentId = 'parallel-test'; scoresheetActiveDivId = 'div-3x3'; scoresheetActiveMatchId = 'm-01';
 sbState.divId = 'div-3x3'; sbState.matchId = 'm-01';
 globalThis.boardOne = {tournamentId, divId: 'div-3x3', matchId: 'm-01', scoreA: 5, scoreB: 2};
 globalThis.boardTwo = {...boardOne, matchId: 'm-02', scoreA: 10, scoreB: 9};
 localStorage.setItem(scoreboardMatchKey('div-3x3', 'm-01'), JSON.stringify(boardOne));
 localStorage.setItem(scoreboardMatchKey('div-3x3', 'm-02'), JSON.stringify(boardTwo));
 localStorage.setItem(scoresheetCheckKey('div-3x3', 'm-01'), JSON.stringify({...boardOne, scoreA: 6}));
 updateScoreCheckWarnings();`);
passScoreGrace();
assert.equal(node('#scoreboardScoreCheck').hidden, false);
const stableWarning = node('#scoreboardScoreCheck').textContent;
let warningWrites = 0;
const banner = node('#scoreboardScoreCheck');
let bannerText = banner.textContent, bannerHidden = banner.hidden;
Object.defineProperty(banner, 'textContent', { configurable: true, get: () => bannerText, set: v => { warningWrites++; bannerText = v; } });
Object.defineProperty(banner, 'hidden', { configurable: true, get: () => bannerHidden, set: v => { warningWrites++; bannerHidden = v; } });
run(`for (let i = 0; i < 20; i++) {
 localStorage.setItem('fiba3x3_live_state', JSON.stringify(i % 2 ? boardOne : boardTwo));
 updateScoreCheckWarnings();
}`);
assert.equal(banner.textContent, stableWarning);
assert.equal(banner.hidden, false);
assert.equal(warningWrites, 0, 'Unrelated match ticks must not mutate the warning DOM');
run(`localStorage.setItem(scoreboardMatchKey('div-3x3', 'm-01'), JSON.stringify({...boardOne, scoreA: 6})); updateScoreCheckWarnings();`);
assert.equal(banner.hidden, true);
run(`localStorage.setItem('fiba3x3_live_state', JSON.stringify(boardTwo)); updateScoreCheckWarnings();`);
assert.equal(banner.hidden, true);
console.log('PASS: concurrent matches keep warnings stable; matching score resolves only its own warning.');

// Fast synchronization must never show a transient alert, including queued callbacks.
const warningTimers = new Map();
let nextWarningTimer = 1;
ctx.setTimeout = fn => { const id = nextWarningTimer++; warningTimers.set(id, fn); return id; };
ctx.clearTimeout = id => warningTimers.delete(id);
run(`localStorage.setItem(scoreboardMatchKey('div-3x3', 'm-01'), JSON.stringify(boardOne)); updateScoreCheckWarnings();`);
assert.equal(banner.hidden, true, 'Mismatch starts hidden during synchronization');
testNow += 200;
run(`localStorage.setItem(scoreboardMatchKey('div-3x3', 'm-01'), JSON.stringify({...boardOne, scoreA: 6})); updateScoreCheckWarnings();`);
assert.equal(banner.hidden, true);
assert.equal(warningTimers.size, 0, 'Resolved mismatch cancels pending alerts');
run(`localStorage.setItem(scoreboardMatchKey('div-3x3', 'm-01'), JSON.stringify(boardOne)); updateScoreCheckWarnings();`);
testNow += 1499;
run('updateScoreCheckWarnings()');
assert.equal(banner.hidden, true);
testNow += 1;
for (const fn of [...warningTimers.values()]) fn();
warningTimers.clear();
assert.equal(banner.hidden, false, 'Persistent mismatch is shown without further score events');
run(`localStorage.setItem(scoreboardMatchKey('div-3x3', 'm-01'), JSON.stringify({...boardOne, scoreA: 6})); updateScoreCheckWarnings();`);
assert.equal(banner.hidden, true);
console.log('PASS: transient alerts suppressed; persistent mismatch appears after 1.5 seconds.');

// F01: restore per-match state; restored clocks pause for the operator.
ctx.clearInterval=()=>{};ctx.setInterval=()=>123;
run(`tournamentId='fix-regression';scoresheetActiveMatchId=null;
 state.divisions=[{id:'fix',name:'Fix',teams:[{id:'a',name:'A'},{id:'b',name:'B'}],matches:[
 {id:'live',stage:'group',group:'A',a:'a',b:'b',score:null},{id:'other',stage:'group',group:'A',a:'a',b:'b',score:null}]}];
 openLiveScoreboard('fix','live');sbState.scoreA=8;sbState.scoreB=6;sbState.foulsA=7;sbState.secondsLeft=123;
 sbState.shotClockSec=5;sbState.timeoutsA=0;sbState.timerRunning=true;sbState.shotClockRunning=true;
 broadcastScoreboardState();openLiveScoreboard('fix','live');`);
for(const [field,value] of Object.entries({scoreA:8,scoreB:6,foulsA:7,secondsLeft:123,shotClockSec:5,timeoutsA:0,timerRunning:false,shotClockRunning:false})) assert.equal(run('sbState.'+field),value,field);
run(`openLiveScoreboard('fix','other')`);assert.equal(run('sbState.scoreA'),0);
run(`openLiveScoreboard('fix','live')`);assert.equal(run('sbState.scoreA'),8);
// F02: Single universal livestream link (#/chieu-diem?tour=...) automatically follows active match switches, while pinned links stay isolated.
assert.match(run('getLiveDisplayUrl()'),/tour=fix-regression/);
assert.doesNotMatch(run('getLiveDisplayUrl()'),/match=/);
assert.match(run('getLiveDisplayUrl({ pinMatch: true })'),/match=live/);
run(`location.hash='#/chieu-diem?tour=fix-regression';
 updateLiveDisplayDOM({tournamentId,divId:'fix',matchId:'live',scoreA:8,scoreB:6,teamAName:'A'});`);
assert.equal(node('#ldScoreA').textContent,'8');assert.equal(node('#ldTeamAName').textContent,'A');
run(`updateLiveDisplayDOM({tournamentId,divId:'fix',matchId:'other',scoreA:19,scoreB:17,teamAName:'OTHER'});`);
assert.equal(node('#ldScoreA').textContent,'19');assert.equal(node('#ldTeamAName').textContent,'OTHER');
run(`updateLiveDisplayDOM({tournamentId:'different',divId:'fix',matchId:'live',scoreA:99,teamAName:'DIFF'});`);
assert.equal(node('#ldScoreA').textContent,'19');assert.equal(node('#ldTeamAName').textContent,'OTHER');
run(`location.hash='#/chieu-diem?tour=fix-regression&div=fix&match=live';
 updateLiveDisplayDOM({tournamentId,divId:'fix',matchId:'live',scoreA:8,scoreB:6,teamAName:'A'});
 updateLiveDisplayDOM({tournamentId,divId:'fix',matchId:'other',scoreA:19,scoreB:17,teamAName:'OTHER'});`);
assert.equal(node('#ldScoreA').textContent,'8');assert.equal(node('#ldTeamAName').textContent,'A');
run(`updateLiveDisplayDOM({tournamentId:'different',divId:'fix',matchId:'live',scoreA:99})`);
assert.equal(node('#ldScoreA').textContent,'8');
// F03: cumulative overtime points, undo and final marks preserve regulation.
run(`location.hash='#/bien-ban';scoresheetActiveDivId='fix';scoresheetActiveMatchId='live';
 scoresheetHistory=[];scoresheetLiveSignature='';scoresheetLiveTotals={};
 document.getElementById('sheetRegScoreA').value=10;document.getElementById('sheetRegScoreB').value=10;
 document.getElementById('sheetOtScoreA').value=11;document.getElementById('sheetOtScoreB').value=10;
 sbState.isOT=true;sbState.otBaseScoreA=10;sbState.otBaseScoreB=10;sbState.otTargetScoreA=12;sbState.otTargetScoreB=12;
 sbState.timeoutsA=1;sbState.timeoutsB=1;document.getElementById('sheetTimeoutA').checked=false;document.getElementById('sheetTimeoutB').checked=false;
 sbState.scoreA=11;sbState.scoreB=10;broadcastScoreboardState();recordScoresheetPoint('A','slash','7');`);
assert.equal(Number(node('#sheetRegScoreA').value),10);assert.equal(Number(node('#sheetOtScoreA').value),12);
assert.equal(node('#sheetRunNoA_12').value,'7');
run(`undoScoresheetPoint('A')`);
assert.equal(Number(node('#sheetOtScoreA').value),11);assert.equal(Number(node('#sheetRegScoreA').value),10);
run(`recordScoresheetPoint('B','circle','0');finishScoresheetMatch();`);
assert.equal(Number(node('#sheetOtScoreB').value),12);assert.equal(Number(node('#sheetRegScoreB').value),10);
assert.equal(node('#sheetRunNoB_12').value,'0');assert.equal(node('#sheetRunTypeB_12').value,'circle');
assert.equal(run('scoresheetIsFinished'),true);
const overtimePrint=run(`generateScoresheetHtml('fix','live',false,collectScoresheetFormData(),{interactive:true,isFinished:true})`);
assert.match(overtimePrint,/id="screenRunCellB_12"[^>]*score-final-underline|score-final-underline[^>]*id="screenRunCellB_12"/);
assert.match(overtimePrint,/id="screenTimeoutSqA"[^>]*class="[^"]*fiba-unused-equal-cell[^"]*"/);
assert.doesNotMatch(overtimePrint,/id="screenTimeoutSqA"[^>]*>[^<]*=[^<]*<\/div>/);
assert.match(overtimePrint,/class="[^"]*fiba-unused-equal-cell[^"]*">\s*<input[^>]*id="screenUnsport/);
run(`openLiveScoreboard('fix','live')`);
assert.equal(run('sbState.scoreA'),11);assert.equal(run('sbState.scoreB'),12); // Newly finalized result supersedes the older live snapshot.
console.log('PASS: F01 restore; F02 isolated projections; F03 overtime entries, undo, jersey and final print.');

// F04: drafts (including tied scores) never publish standings or advance teams.
run(`scoresheetActiveDivId='fix';scoresheetActiveMatchId='live';isOwner=true;
 state.divisions[0].matches[0].score=null;delete state.divisions[0].matches[0].scoresheet;
 document.getElementById('sheetOtScoreA').value='';document.getElementById('sheetOtScoreB').value='';
 document.getElementById('sheetRegScoreA').value=0;document.getElementById('sheetRegScoreB').value=0;
 saveScoresheetFromScreen('fix','live');`);
assert.equal(run('state.divisions[0].matches[0].score'),null);
assert.equal(run('state.divisions[0].matches[0].scoresheetDraft.regScoreA'),0);
run(`document.getElementById('sheetRegScoreA').value=5;document.getElementById('sheetRegScoreB').value=3;saveScoresheetFromScreen('fix','live');`);
assert.equal(run('state.divisions[0].matches[0].score'),null);
assert.equal(Number(run('getScoresheetData(state.divisions[0].matches[0],state.divisions[0]).regScoreA')),5);
run(`saveScoresheetFromScreen('fix','live',true)`);
assert.equal(run('state.divisions[0].matches[0].score[0]'),5);
assert.equal(run('state.divisions[0].matches[0].scoresheet.isFinished'),true);
assert.equal(run('state.divisions[0].matches[0].scoresheetDraft'),undefined);
run(`document.getElementById('sheetRegScoreA').value=6;saveScoresheetFromScreen('fix','live');`);
assert.equal(run('state.divisions[0].matches[0].score[0]'),5,'New draft preserves the published result');
assert.equal(run('state.divisions[0].matches[0].scoresheet.regScoreA'),5);

// F05: reject/accept invalidation atomically, and do not delete KO for unchanged scores.
run(`state.divisions[0].matches.push({id:'old-ko',stage:'ko',round:1,a:'a',b:'b',score:[21,10]});
 sbState.divId='fix';sbState.matchId='live';sbState.scoreA=7;sbState.scoreB=3;`);
let confirmCalls=0;
ctx.confirm=()=>++confirmCalls===1; // approve result, decline deleting KO
run('saveScoreboardResult()');
assert.equal(run('state.divisions[0].matches[0].score[0]'),5);
assert.equal(run("state.divisions[0].matches.some(m=>m.id==='old-ko')"),true);
ctx.confirm=()=>true;
run('saveScoreboardResult()');
assert.equal(run('state.divisions[0].matches[0].score[0]'),7);
assert.equal(run("state.divisions[0].matches.some(m=>m.stage==='ko')"),false);
run(`state.divisions[0].matches.push({id:'keep-ko',stage:'ko',round:1,a:'a',b:'b',score:[21,10]});saveScoreboardResult();`);
assert.equal(run("state.divisions[0].matches.some(m=>m.id==='keep-ko')"),true);
// Canceling finalization must preserve both the official scoresheet and draft.
ctx.confirm=()=>false;
run(`document.getElementById('sheetRegScoreA').value=9;saveScoresheetFromScreen('fix','live',true);`);
assert.equal(run('state.divisions[0].matches[0].score[0]'),7);
assert.equal(run('state.divisions[0].matches[0].scoresheet.regScoreA'),5);
assert.equal(run('state.divisions[0].matches[0].scoresheetDraft.regScoreA'),6);
ctx.confirm=()=>true;
console.log('PASS: F04 draft/final separation; F05 canceled, confirmed and unchanged group result handling.');

// Special fouls retain their skipped slot and circled endpoint in saved/printed data.
run(`scoresheetSpecialFouls={A:[],B:[]};scoresheetHistory=[];
 scoresheetSelectedPlayerNoA='7';
 document.getElementById('sheetPlayerNoA_0').value='7';
 document.getElementById('sheetUnsportA_0_1').checked=false;
 document.getElementById('sheetUnsportA_0_2').checked=false;
 setScoresheetInlineFouls('A',3);
 recordScoresheetUnsport('A');`);
assert.equal(run("document.getElementById('sheetFoulsA').value"),5);
assert.equal(run("document.getElementById('screenFoulCellA_4').innerHTML"),'<span class="foul-cell-num">4</span>');
assert.match(run("document.getElementById('screenFoulCellA_5').innerHTML"),/foul-circled-x/);
assert.match(run("document.getElementById('screenFoulCellA_5').innerHTML"),/foul-x-svg/);
assert.match(run("document.getElementById('screenFoulCellA_3').innerHTML"),/<span class="foul-cell-num">3<\/span>/);
assert.match(run("document.getElementById('screenFoulCellA_3').innerHTML"),/foul-x-svg/);
assert.equal(run("document.getElementById('sheetUnsportA_0_1').checked"),true);
const specialPrint = run("generateScoresheetHtml('fix','live',false,collectScoresheetFormData())");
assert.match(specialPrint,/>U<\/td>/);
assert.match(specialPrint,/foul-circled-x/);
assert.match(specialPrint,/foul-x-svg/);

// Test Trục xuất (D) records 'D' in printed scoresheet
run(`recordScoresheetUnsport('A', 'D');`);
const dPrint = run("generateScoresheetHtml('fix','live',false,collectScoresheetFormData())");
assert.match(dPrint, />D<\/td>/, 'Disqualifying foul (Trục xuất) must print D in scoresheet');
run("undoScoresheetPoint()");

run("saveScoresheetFromScreen('fix','live')");
assert.equal(run("getScoresheetData(state.divisions[0].matches[0],state.divisions[0]).teamA.specialFouls[0].end"),5);
run("undoScoresheetPoint()");
assert.equal(run("document.getElementById('sheetUnsportA_0_1').checked"),false);
assert.equal(run("document.getElementById('sheetFoulsA').value"),3);
run("toggleScoresheetInlineTimeout('B')");
assert.equal(node('#screenTimeoutSqB').classList.contains('marked'), true);
assert.match(run("document.getElementById('screenTimeoutSqB').innerHTML"), /foul-x-svg/);

// Test finished match closes unused unsport foul cells with fiba-unused-equal-cell
const testFinishedUnsport = run(`
  generateScoresheetHtml('fix','live',false,{
    tournament:'Test 3x3', stage:'Vòng bảng', court:'Sân 1', matchNo:'01', time:'08:00',
    teamA:{
      name:'Team A', fouls:5, timeout:false,
      players:[
        {name:'Player 1', no:'1', unsport1:'U', unsport2:false},
        {name:'Player 2', no:'2', unsport1:false, unsport2:false},
        {name:'', no:'', unsport1:false, unsport2:false}
      ]
    },
    teamB:{
      name:'Team B', fouls:2, timeout:true,
      players:[
        {name:'Player 3', no:'3', unsport1:false, unsport2:false}
      ]
    }
  },{interactive:false,isFinished:true})
`);
// Player 1: slot 1 has U, slot 2 has fiba-unused-equal-cell
assert.match(testFinishedUnsport, />U<\/td>\s*<td[^>]*class="[^"]*fiba-unused-equal-cell[^"]*"><\/td>/);
// Player 2: both slot 1 and slot 2 have fiba-unused-equal-cell
assert.match(testFinishedUnsport, /<td[^>]*class="[^"]*fiba-unused-equal-cell[^"]*"><\/td>\s*<td[^>]*class="[^"]*fiba-unused-equal-cell[^"]*"><\/td>/);
// Empty player row: does not have fiba-unused-equal-cell
assert.doesNotMatch(testFinishedUnsport, /class="[^"]*player-unused-strike[^"]*"[^>]*>\s*<td><\/td>\s*<td[^>]*><\/td>\s*<td[^>]*class="[^"]*fiba-unused-equal-cell/);

console.log('PASS: special foul skip/circle, U, persistence, undo, timeout X, unused unsport double-line closing.');

// Unassigned jerseys are metadata, never missing team points.
run(`scoresheetActiveDivId='div-3x3'; scoresheetActiveMatchId='m-01';
 scoresheetLiveSignature=''; scoresheetLiveTotals={};
 document.getElementById('scoresheetScreen').style.display='flex';
 for(const t of ['A','B']) {
  document.getElementById('sheetRegScore'+t).value=0;
  document.getElementById('sheetOtScore'+t).value='';
  for(let p=1;p<=23;p++){document.getElementById('sheetRunNo'+t+'_'+p).value='';document.getElementById('sheetRunScored'+t+'_'+p).checked=false;}
 }
 var jerseyBoard={tournamentId,divId:'div-3x3',matchId:'m-01',scoreA:2,scoreB:0,isOT:false,
  baskets:[{id:'jersey-regression',team:'A',start:1,end:2}]};
 localStorage.setItem(scoreJournalKey('div-3x3','m-01')+':jerseys','{}');
 localStorage.setItem(scoreboardMatchKey('div-3x3','m-01'),JSON.stringify(jerseyBoard));
 applyLiveScoreToScoresheetInputs(jerseyBoard);publishScoresheetCheck();`);
assert.equal(Number(node('#sheetRegScoreA').value),2);
assert.equal(node('#sheetRunNoA_2').value,'');
assert.equal(run('scoresheetPendingBaskets.length'),1);
assert.equal(run(`scoreDifferenceMessage(jerseyBoard,readScoreCheck(scoresheetCheckKey('div-3x3','m-01')))`),'');
assert.equal(run(`scoreDifferenceMessage({...jerseyBoard,scoreA:3},readScoreCheck(scoresheetCheckKey('div-3x3','m-01')))`),'','Stale sheet waiting for board update must not report mismatch');
run(`observeScoresheetBoard({...jerseyBoard,scoreA:3});publishScoresheetCheck();`);
assert.match(run(`scoreDifferenceMessage({...jerseyBoard,scoreA:3},readScoreCheck(scoresheetCheckKey('div-3x3','m-01')))`),/LỆCH ĐIỂM/,'An acknowledged real discrepancy still alerts');
console.log('PASS missing jersey is not a score mismatch; stale acknowledgements wait; real differences remain visible');

// Team rosters fill new sheets by team identity, without carrying match fouls.
run(`var rosterDiv={id:'roster-div',name:'U18',teams:[
 {id:'roster-a',name:'A',players:[{name:'An',no:'0',unsport1:true},{name:'Bình',no:'00'},{name:'Cường',no:'8'},{name:'Dũng',no:'9'},{name:'Em',no:'12'}]},
 {id:'roster-b',name:'B',players:[{name:'Lan',no:'7'}]}]};
 var rosterMatch={id:'roster-match',a:'roster-a',b:'roster-b'};
 var rosterSheet=getScoresheetData(rosterMatch,rosterDiv);`);
assert.equal(run('rosterSheet.teamA.players[0].name'),'An');
assert.equal(run('rosterSheet.teamA.players[0].no'),'0');
assert.equal(run('rosterSheet.teamA.players[1].no'),'00');
assert.equal(run('rosterSheet.teamA.players[0].unsport1'),false);
assert.equal(run('rosterSheet.hasFifthPlayer'),true);
assert.equal(run('rosterSheet.teamA.players.length'),5);
assert.equal(run(`getScoresheetData({...rosterMatch,a:'roster-b',b:'roster-a'},rosterDiv).teamB.players[0].no`),'0');
run(`rosterMatch.scoresheetDraft={teamA:{players:[]},teamB:{players:[]}};`);
assert.equal(run('getScoresheetData(rosterMatch,rosterDiv).teamA.players[0].name'),'An');
run(`rosterMatch.scoresheetDraft.teamA.players=[{name:'Đã ghi',no:'33',unsport1:true}];`);
assert.equal(run('getScoresheetData(rosterMatch,rosterDiv).teamA.players[0].no'),'33');
assert.equal(run('getScoresheetData(rosterMatch,rosterDiv).teamA.players[0].unsport1'),true);
run(`delete rosterMatch.scoresheetDraft;rosterMatch.scoresheet={isFinished:true,teamA:{players:[]},teamB:{players:[]}};`);
assert.equal(run('getScoresheetData(rosterMatch,rosterDiv).teamA.players[0].name'),'');
assert.equal(run('getScoresheetData(rosterMatch,rosterDiv).hasFifthPlayer'),false);
assert.ok(!run(`teamRosterRow({name:'<img src=x>',no:'0'})`).includes('<img src=x>'));
console.log('PASS team roster autofill: team identity, zero jerseys, fifth player, drafts, finalized history and clean fouls');

// Test: Independent 5th player toggles for Team A and Team B
run(`scoresheetTeamFifthPlayer = { A: null, B: null }; renderScoresheetScreen('div-3x3', 'm-01');`);
assert.equal(run(`isScoresheetFifthPlayerActive('A')`), false, 'Initial Team A 5th player should be inactive');
assert.equal(run(`isScoresheetFifthPlayerActive('B')`), false, 'Initial Team B 5th player should be inactive');
run(`toggleScoresheetTeamFifthPlayer('A');`);
assert.equal(run(`isScoresheetFifthPlayerActive('A')`), true, 'Team A 5th player must be active after toggle');
assert.equal(run(`isScoresheetFifthPlayerActive('B')`), false, 'Team B 5th player must stay inactive');
assert.equal(node('#btnToggleP5A').textContent, '- Bỏ VĐV 5');
assert.equal(node('#btnToggleP5B').textContent, '+ VĐV 5');
run(`toggleScoresheetTeamFifthPlayer('B');`);
assert.equal(run(`isScoresheetFifthPlayerActive('B')`), true, 'Team B 5th player must be active after toggle');
assert.equal(node('#btnToggleP5B').textContent, '- Bỏ VĐV 5');
run(`toggleScoresheetTeamFifthPlayer('A');`);
assert.equal(run(`isScoresheetFifthPlayerActive('A')`), false, 'Team A 5th player must be inactive after toggle off');
assert.equal(run(`isScoresheetFifthPlayerActive('B')`), true, 'Team B 5th player must stay active');
assert.equal(node('#btnToggleP5A').textContent, '+ VĐV 5');
assert.equal(node('#btnToggleP5B').textContent, '- Bỏ VĐV 5');

// Test: 2-Point outside arc basket skips point 1, circles point 2 with jersey
run(`clearScoresheetPoints('div-3x3', 'm-01');`);
run(`recordScoresheetPoint('A', 'circle', '0');`);
assert.equal(Number(node('#sheetRegScoreA').value), 2, 'Score must be 2');
assert.equal(node('#sheetRunScoredA_1').checked, false, 'Point 1 must be skipped (unchecked)');
assert.equal(node('#sheetRunNoA_1').value, '', 'Point 1 jersey must be empty');
assert.equal(node('#sheetRunScoredA_2').checked, true, 'Point 2 must be scored');
assert.equal(node('#sheetRunNoA_2').value, '0', 'Point 2 jersey must be 0');
assert.equal(node('#sheetRunTypeA_2').value, 'circle', 'Point 2 mark must be circle');
run(`undoScoresheetPoint('A');`);
assert.equal(Number(node('#sheetRegScoreA').value), 0, 'Score must be undone to 0');
assert.equal(node('#sheetRunScoredA_2').checked, false, 'Point 2 must be unchecked after undo');

// Test: Jersey isolation between Team A and Team B (No bleed when Team A has no player selected)
run(`clearScoresheetPoints('div-3x3', 'm-01');`);
run(`setScoresheetSelectedPlayer('9', 'B');`); // Team B selects #9
run(`setScoresheetSelectedPlayer('', 'A');`);  // Team A selects -- (no player)
assert.equal(run('scoresheetSelectedPlayerNoB'), '9');
assert.equal(run('scoresheetSelectedPlayerNoA'), '');
run(`recordScoresheetPoint('A', 'circle');`); // Team A scores 2 points
assert.equal(Number(node('#sheetRegScoreA').value), 2);
assert.equal(node('#sheetRunNoA_2').value, '', 'Team A point must NOT bleed Team B jersey #9');
assert.equal(node('#sheetRunTypeA_2').value, 'circle');
run(`undoScoresheetPoint('A');`);

// Test: 5th player row removal on toggle and blur
run(`
  const curMatch = state.divisions[0].matches[0];
  const tA = state.divisions[0].teams.find(t => t.id === curMatch.a);
  tA.players = [
    { name: 'VĐV 1', no: '10' },
    { name: 'VĐV 2', no: '11' },
    { name: 'VĐV 3', no: '12' },
    { name: 'VĐV 4', no: '13' },
    { name: 'VĐV 5', no: '14' }
  ];
  reloadScoresheetRosterFromTeam('A');
`);
assert.equal(run(`isScoresheetFifthPlayerActive('A')`), true);
let htmlAfterLoad = run(`document.getElementById('scoresheetSheetHolder').innerHTML`);
assert.ok(htmlAfterLoad.includes('screenPlayerNameA_4'), 'Player 5 input must exist after loading 5 players');
assert.equal(node('#btnTableP5A').textContent, '- Bỏ VĐV 5');

// Toggle to remove VĐV 5
run(`toggleScoresheetTeamFifthPlayer('A');`);
assert.equal(run(`isScoresheetFifthPlayerActive('A')`), false);
let htmlAfterRemove = run(`document.getElementById('scoresheetSheetHolder').innerHTML`);
assert.ok(!htmlAfterRemove.includes('screenPlayerNameA_4'), 'Player 5 row must be completely removed from HTML');
assert.equal(node('#btnTableP5A').textContent, '+ VĐV 5');

// Toggle back on and test blur removal when clearing inputs
run(`toggleScoresheetTeamFifthPlayer('A');`);
assert.equal(run(`isScoresheetFifthPlayerActive('A')`), true);
assert.ok(run(`document.getElementById('scoresheetSheetHolder').innerHTML`).includes('screenPlayerNameA_4'));
run(`
  document.getElementById('screenPlayerNameA_4').value = '';
  document.getElementById('screenPlayerNoA_4').value = '';
  onScoresheetPlayerBlur(document.getElementById('screenPlayerNameA_4'));
`);
assert.equal(run(`isScoresheetFifthPlayerActive('A')`), false);
assert.ok(!run(`document.getElementById('scoresheetSheetHolder').innerHTML`).includes('screenPlayerNameA_4'), 'Player 5 row must disappear after blur when empty');

// Test: Concise 1-line PTTT prompt without icons
run(`
  document.getElementById('sheetPlayerNoB_0').value = '12';
  document.getElementById('screenPlayerNoB_0').value = '12';
  setScoresheetSelectedPlayer('', 'B');
  recordScoresheetUnsport('B', 'U');
`);
assert.equal(run(`scoresheetPendingUnsport.team`), 'B');
assert.equal(run(`scoresheetPendingUnsport.kind`), 'U');
const promptBEl = run(`document.getElementById('padPlayerPromptB')`);
assert.ok(promptBEl, 'Prompt element for Team B must exist');
assert.equal(run(`document.getElementById('padPlayerPromptB').textContent`), 'Chọn số áo phạt PTTT');
assert.ok(!run(`document.getElementById('padPlayerPromptB').textContent`).includes('🚨'), 'Prompt must NOT contain icon');
// Verify chip buttons container was NOT polluted with prompt
const chipsBInner = run(`document.getElementById('padPlayerChipsB').innerHTML`);
assert.ok(!chipsBInner.includes('Chọn số áo phạt PTTT'), 'Chips container must only hold player buttons');
assert.ok(!chipsBInner.includes('🚨'), 'Chips container must not have icon');

// Resolving pending unsport by picking player #12
run(`setScoresheetSelectedPlayer('12', 'B');`);
assert.equal(run(`scoresheetPendingUnsport`), null, 'Pending unsport must be cleared after selecting player');
assert.equal(run(`document.getElementById('padPlayerPromptB').style.display`), 'none', 'Prompt bar must hide');

// Test: Live score sync with 2-point baskets (skip 1st point, circle 2nd point)
run(`
  scoresheetActiveMatchId = 'm1';
  scoresheetActiveDivId = 'div1';
  tournamentId = 'tour1';
  state.sport = 'basketball_3x3';
  scoresheetActiveSport = 'basketball_3x3';
  scoresheetLiveSignature = '';
  scoresheetLiveTotals = {};

  const liveSyncData = {
    tournamentId: 'tour1',
    divId: 'div1',
    matchId: 'm1',
    sport: 'basketball_3x3',
    scoreA: 2,
    scoreB: 6,
    baskets: [
      { id: 'b-a1', team: 'A', start: 1, end: 2 },
      { id: 'b-b1', team: 'B', start: 1, end: 2 },
      { id: 'b-b2', team: 'B', start: 3, end: 3 },
      { id: 'b-b3', team: 'B', start: 4, end: 4 },
      { id: 'b-b4', team: 'B', start: 5, end: 6 }
    ]
  };
  applyLiveScoreToScoresheetInputs(liveSyncData);
`);

// Team A: Point 1 must be skipped (unchecked, not score-marked)
assert.equal(run(`document.getElementById('sheetRunScoredA_1').checked`), false, 'Team A Point 1 must not be scored');
assert.equal(run(`document.getElementById('screenRunCellA_1').classList.contains('score-marked')`), false, 'Team A Cell 1 must not have score-marked');
assert.equal(run(`document.getElementById('screenRunCellA_1').classList.contains('mark-slash')`), false, 'Team A Cell 1 must not have mark-slash');

// Team A: Point 2 must be scored with circle
assert.equal(run(`document.getElementById('sheetRunScoredA_2').checked`), true, 'Team A Point 2 must be scored');
assert.equal(run(`document.getElementById('sheetRunTypeA_2').value`), 'circle', 'Team A Point 2 mark type must be circle');
assert.equal(run(`document.getElementById('screenRunCellA_2').classList.contains('score-marked')`), true, 'Team A Cell 2 must have score-marked');
assert.equal(run(`document.getElementById('screenRunCellA_2').classList.contains('mark-circle')`), true, 'Team A Cell 2 must have mark-circle');

// Team B: Point 1 & 5 skipped; Point 2 & 6 circled; Point 3 & 4 slashed
assert.equal(run(`document.getElementById('sheetRunScoredB_1').checked`), false, 'Team B Point 1 must be skipped');
assert.equal(run(`document.getElementById('screenRunCellB_1').classList.contains('score-marked')`), false, 'Team B Cell 1 must not have score-marked');
assert.equal(run(`document.getElementById('sheetRunScoredB_2').checked`), true, 'Team B Point 2 must be scored');
assert.equal(run(`document.getElementById('sheetRunTypeB_2').value`), 'circle', 'Team B Point 2 must be circle');
assert.equal(run(`document.getElementById('sheetRunScoredB_3').checked`), true, 'Team B Point 3 must be scored');
assert.equal(run(`document.getElementById('sheetRunTypeB_3').value`), 'slash', 'Team B Point 3 must be slash');
assert.equal(run(`document.getElementById('sheetRunScoredB_4').checked`), true, 'Team B Point 4 must be scored');
assert.equal(run(`document.getElementById('sheetRunTypeB_4').value`), 'slash', 'Team B Point 4 must be slash');
assert.equal(run(`document.getElementById('sheetRunScoredB_5').checked`), false, 'Team B Point 5 must be skipped');
assert.equal(run(`document.getElementById('screenRunCellB_5').classList.contains('score-marked')`), false, 'Team B Cell 5 must not have score-marked');
assert.equal(run(`document.getElementById('sheetRunScoredB_6').checked`), true, 'Team B Point 6 must be scored');
assert.equal(run(`document.getElementById('sheetRunTypeB_6').value`), 'circle', 'Team B Point 6 must be circle');

// Assign jersey to Team A pending basket
run(`assignPendingBasket('1', 'A');`);
assert.equal(run(`document.getElementById('sheetRunNoA_1').value`), '', 'Point 1 jersey must remain blank');
assert.equal(run(`document.getElementById('sheetRunNoA_2').value`), '1', 'Point 2 jersey must be 1');

// Generate scoresheet preview / print HTML and verify
const sheetHtmlOutput = run(`
  const curData = collectScoresheetFormData();
  generateScoresheetHtml('div1', 'm1', false, curData, { interactive: false });
`);
assert.ok(!sheetHtmlOutput.includes('<td class="score-marked mark-slash">1</td>'), 'Point 1 in HTML must not have mark-slash');
assert.ok(!sheetHtmlOutput.includes('<td class="score-marked mark-circle">1</td>'), 'Point 1 in HTML must not have mark-circle');
assert.ok(sheetHtmlOutput.includes('mark-circle'), 'Point 2 must be marked with circle');

console.log('PASS independent 5th player toggle per team, jersey isolation, concise 1-line PTTT prompt and 2-point basket skip/circle verified.');

// Test 3x3 real-time bidirectional sync between Scoresheet and Scoreboard (scores, fouls, and clock ticks)
run(`
  tournamentId = 'fix-regression';
  openLiveScoreboard('fix', 'live');
  openScoresheetScreen('fix', 'live');
  clearScoresheetPoints('fix', 'live');
  setScoresheetInlineFouls('A', 0, false);
  setScoresheetInlineFouls('B', 0, false);
  sbState.scoreA = 0;
  sbState.scoreB = 0;
  sbState.foulsA = 0;
  sbState.foulsB = 0;
  sbState.timeoutsA = 1;
  sbState.timeoutsB = 1;
  scoresheetAutoSyncEnabled = true;
  scoresheetLiveSignature = '';
  scoresheetLiveTotals = {};
  scoresheetLiveFouls = {};

  // 1) Scoresheet -> Scoreboard: addScoresheetFoul & recordScoresheetPoint
  addScoresheetFoul('A', 1);
  if (sbState.foulsA !== 1) throw new Error('3x3 addScoresheetFoul must sync to sbState.foulsA=1, got ' + sbState.foulsA);
  recordScoresheetPoint('A', 'circle', '1');
  if (sbState.scoreA !== 2) throw new Error('3x3 recordScoresheetPoint(+2) must sync to sbState.scoreA=2, got ' + sbState.scoreA);
  undoScoresheetPoint('A');
  if (sbState.scoreA !== 0) throw new Error('3x3 undoScoresheetPoint must sync to sbState.scoreA=0, got ' + sbState.scoreA);

  // 2) Scoreboard clock tick with stale fouls must not overwrite newer scoresheet fouls
  scoresheetLiveFouls = { A: 1, B: 0 };
  setScoresheetInlineFouls('A', 3, false); // scoresheet user incremented to 3 locally
  applyLiveScoreToScoresheetInputs({
    tournamentId,
    divId: 'fix',
    matchId: 'live',
    sport: 'basketball_3x3',
    scoreA: 0,
    scoreB: 0,
    foulsA: 1, // unchanged from last scoreboard broadcast (clock tick)
    foulsB: 0,
    secondsLeft: 590,
    shotClockSec: 10,
    isOT: false
  });
  if (Number(document.getElementById('sheetFoulsA').value) !== 3) {
    throw new Error('Clock tick with unchanged scoreboard foulsA must not overwrite scoresheet sheetFoulsA=3, got ' + document.getElementById('sheetFoulsA').value);
  }

  // 3) Scoreboard calls timeout -> Syncs to scoresheet timeout checkbox, marked class, X svg, and printable HTML
  scoresheetLiveSignature = '';
  applyLiveScoreToScoresheetInputs({
    tournamentId,
    divId: 'fix',
    matchId: 'live',
    sport: 'basketball_3x3',
    scoreA: 0,
    scoreB: 0,
    foulsA: 3,
    foulsB: 0,
    timeoutsA: 0, // Team A used timeout
    timeoutsB: 1, // Team B has not used timeout
    isOT: false
  });
  if (!document.getElementById('sheetTimeoutA').checked) {
    throw new Error('Timeout for Team A must be checked on sheetTimeoutA');
  }
  if (!document.getElementById('screenTimeoutSqA').classList.contains('marked')) {
    throw new Error('screenTimeoutSqA must have marked class');
  }
  if (!document.getElementById('screenTimeoutSqA').innerHTML.includes('foul-x-svg')) {
    throw new Error('screenTimeoutSqA must contain FOUL_X_MARK_SVG');
  }
  if (document.getElementById('sheetTimeoutB').checked) {
    throw new Error('Timeout for Team B must NOT be checked');
  }
  if (document.getElementById('screenTimeoutSqB').classList.contains('marked')) {
    throw new Error('screenTimeoutSqB must NOT have marked class');
  }

  // Verify printable HTML output
  const timeoutHtml = generateScoresheetHtml('fix', 'live', false, collectScoresheetFormData(), { interactive: false });
  if (!timeoutHtml.includes('id="screenTimeoutSqA" class="square-check marked"')) {
    throw new Error('Printable scoresheet HTML must mark Team A timeout square as marked');
  }
  if (!timeoutHtml.includes('id="screenTimeoutSqB" class="square-check "')) {
    throw new Error('Printable scoresheet HTML must leave Team B timeout square unmarked');
  }
`);
console.log('PASS 3x3 real-time bidirectional sync of scores, fouls, clock ticks, and timeouts verified.');

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('node:assert/strict');

console.log('Testing FIBA 5x5 Foul Subscripts (P, P₁, P₂, P₃, T₁, D₂, B₂, C₂)...');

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
  toast: () => {},
  alert: () => {},
  location,
  history: { pushState: () => {}, replaceState: () => {} },
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  window: { addEventListener() {}, open: () => ({ document: { open(){}, write(){}, close(){} }, focus(){}, print(){}, addEventListener(){} }) },
  document: {
    querySelector: node,
    querySelectorAll: () => [],
    getElementById: id => node('#' + id),
    createElement: tag => node('#elem_' + Math.random().toString(36).slice(2)),
    body: node('#body'),
    head: node('#head'),
    documentElement: node('#html'),
    title: ''
  },
  navigator: { onLine: true, userAgent: 'Node' }
});

ctx.window.document = ctx.document;
ctx.window.location = ctx.location;

const src = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');
vm.runInContext(src, ctx);

// 1. Test formatFibaFoulSubscript
const format = ctx.window.formatFibaFoulSubscript;
assert.equal(typeof format, 'function', 'formatFibaFoulSubscript should be available');
assert.equal(format('P'), 'P');
assert.equal(format('P1'), 'P₁');
assert.equal(format('P2'), 'P₂');
assert.equal(format('P3'), 'P₃');
assert.equal(format('p1'), 'P₁');
assert.equal(format('p2'), 'P₂');
assert.equal(format('p3'), 'P₃');
assert.equal(format('T'), 'T₁');
assert.equal(format('T1'), 'T₁');
assert.equal(format('t1'), 'T₁');
assert.equal(format('D'), 'D₂');
assert.equal(format('D2'), 'D₂');
assert.equal(format('d2'), 'D₂');
assert.equal(format('C'), 'C₂');
assert.equal(format('C2'), 'C₂');
assert.equal(format('B'), 'B₂');
assert.equal(format('B2'), 'B₂');
assert.equal(format('U'), 'U');
console.log('✓ formatFibaFoulSubscript passed all normalization tests (P, P₁, P₂, P₃, T₁, D₂, B₂, C₂)');

// 2. Test cycleScoresheetPlayerFoul5x5 (không có lỗi P không ném phạt, bắt đầu từ P₁)
ctx.window.setTestTournamentState({ id: 't1', divisions: [] }, true);
const pInput = node('#screenPlayerFoulA_0_1');

pInput.value = '';
ctx.window.cycleScoresheetPlayerFoul5x5(null, 'A', 0, 1);
assert.equal(pInput.value, 'P₁', '1st cycle should be P₁');

ctx.window.cycleScoresheetPlayerFoul5x5(null, 'A', 0, 1);
assert.equal(pInput.value, 'P₂', '2nd cycle should be P₂');

ctx.window.cycleScoresheetPlayerFoul5x5(null, 'A', 0, 1);
assert.equal(pInput.value, 'P₃', '3rd cycle should be P₃');

ctx.window.cycleScoresheetPlayerFoul5x5(null, 'A', 0, 1);
assert.equal(pInput.value, 'T₁', '4th cycle should be T₁');

ctx.window.cycleScoresheetPlayerFoul5x5(null, 'A', 0, 1);
assert.equal(pInput.value, 'U', '5th cycle should be U');

ctx.window.cycleScoresheetPlayerFoul5x5(null, 'A', 0, 1);
assert.equal(pInput.value, 'D₂', '6th cycle should be D₂');

ctx.window.cycleScoresheetPlayerFoul5x5(null, 'A', 0, 1);
assert.equal(pInput.value, '', '7th cycle should wrap back to empty');
console.log('✓ cycleScoresheetPlayerFoul5x5 passed sequence without plain P (P₁ -> P₂ -> P₃ -> T₁ -> U -> D₂ -> empty)');

// 3. Test cycleScoresheetCoachFoul5x5
const cInput = node('#screenCoachFoulA_1');
cInput.value = '';
ctx.window.cycleScoresheetCoachFoul5x5(null, 'A', 1);
assert.equal(cInput.value, 'C₂', '1st coach cycle should be C₂');

ctx.window.cycleScoresheetCoachFoul5x5(null, 'A', 1);
assert.equal(cInput.value, 'B₂', '2nd coach cycle should be B₂');

ctx.window.cycleScoresheetCoachFoul5x5(null, 'A', 1);
assert.equal(cInput.value, 'D₂', '3rd coach cycle should be D₂');

ctx.window.cycleScoresheetCoachFoul5x5(null, 'A', 1);
assert.equal(cInput.value, '', '4th coach cycle should wrap back to empty');
console.log('✓ cycleScoresheetCoachFoul5x5 passed coach foul sequence (C₂ -> B₂ -> D₂ -> empty)');

// 4. Test Coach Foul recording and undo
ctx.scoresheetActiveQuarter = 'q1';
ctx.scoresheetHistory = [];
const coachSlot1 = node('#sheetCoachFoulA_1');
coachSlot1.value = '';
node('#screenCoachFoulA_1').value = '';
node('#sheetFoulsA_q1').value = '0';
node('#screenFoulsA_q1').value = '0';
node('#sheetFoulsA').value = '0';
node('#screenFoulsA').value = '0';

ctx.window.recordScoresheetCoachFoul5x5('A', 'C₂');
assert.equal(node('#sheetCoachFoulA_1').value, 'C₂', 'Coach foul slot 1 should be C₂');
assert.equal(String(node('#sheetFoulsA_q1').value), '1', 'Team fouls q1 should be 1');

ctx.window.undoScoresheetPoint();
assert.equal(node('#sheetCoachFoulA_1').value, '', 'Coach foul slot 1 should revert to empty');
assert.equal(String(node('#sheetFoulsA_q1').value), '0', 'Team fouls q1 should revert to 0');
console.log('✓ recordScoresheetCoachFoul5x5 and undoScoresheetPoint passed 100%');

// 4b. Test Assistant Coach foul sequence and recording
const asstInput = node('#screenAsstCoachFoulA_1');
asstInput.value = '';
ctx.window.cycleScoresheetCoachFoul5x5(null, 'A', 1, 'asst');
assert.equal(asstInput.value, 'B₂', '1st asst coach cycle should be B₂');

const asstSlot1 = node('#sheetAsstCoachFoulA_1');
asstSlot1.value = '';
ctx.window.recordScoresheetCoachFoul5x5('A', 'B₂', 'asst');
assert.equal(node('#sheetAsstCoachFoulA_1').value, 'B₂', 'Asst Coach foul slot 1 should be B₂');
ctx.window.undoScoresheetPoint();
assert.equal(node('#sheetAsstCoachFoulA_1').value, '', 'Asst Coach foul slot 1 should revert to empty');
console.log('✓ Assistant Coach foul cycle, recording and undo passed 100%');

// 5. Check modal functions
assert.equal(typeof ctx.window.openScoresheetFoulPChoice5x5, 'function');
assert.equal(typeof ctx.window.openScoresheetCoachFoulChoice5x5, 'function');
assert.equal(typeof ctx.window.showFoulChoiceModal, 'function');
assert.equal(typeof ctx.window.closeFoulChoiceModal, 'function');
console.log('✓ Modal dialog helpers verified on window');

// 6. Test First-Half Foul Contour & End-of-Match Unused Foul Strike
const testMatchData = {
  sport: 'basketball_5x5',
  hasFifthPlayer: true,
  firstHalfClosed: true,
  firstHalfFouls: {
    A: [1, 2, 4, 3, 2, 1, 0, 0, 0, 0, 0, 0]
  },
  teamA: {
    name: 'ĐỘI A',
    coach: { name: 'HLV A', fouls: ['C₂'] },
    players: [
      { name: 'VĐV 1', no: '4', in: 'starter', fouls: ['P₂'] },
      { name: 'VĐV 2', no: '5', in: 'starter', fouls: ['P', 'P₂'] },
      { name: 'VĐV 3', no: '7', in: 'starter', fouls: ['P₂', 'U₂', 'P', 'P₁'] },
      { name: 'VĐV 4', no: '9', in: 'starter', fouls: ['T₁', 'U₂', 'GD'] },
      { name: 'VĐV 5', no: '11', in: 'starter', fouls: ['P', 'U₁'] },
      { name: 'VĐV 6', no: '15', in: 'starter', fouls: ['P₁'] },
      { name: 'VĐV 7', no: '23', in: '', fouls: [] }
    ]
  },
  teamB: {
    name: 'ĐỘI B',
    coach: { name: 'HLV B', fouls: [] },
    players: []
  }
};

const htmlOngoingQ3 = vm.runInContext(`
  generateScoresheet5x5Html('div1', 'm1', false, ${JSON.stringify(testMatchData)}, { isFinished: false, interactive: false });
`, ctx);

assert.ok(htmlOngoingQ3.includes('fiba-foul-contour-right'), 'Must contain right boundary contour for 1st half fouls');
assert.ok(htmlOngoingQ3.includes('fiba-foul-contour-bottom'), 'Must contain bottom boundary contour for 1st half fouls');
assert.ok(!htmlOngoingQ3.includes('fiba-foul-unused-strike'), 'Ongoing Q3 match must NOT have unused strike lines yet');
assert.ok(htmlOngoingQ3.includes('Trợ lý HLV:'), 'Must include Trợ lý HLV row');
assert.ok(htmlOngoingQ3.includes('fiba5x5-pf-na'), 'Must include empty/NA foul cell for cols 4-5 on coach rows');
console.log('✓ First-Half Foul Contour (Hiệp 1, 2) & Trợ lý HLV row verified on Q3 scoresheet markup');

const htmlFinished = vm.runInContext(`
  generateScoresheet5x5Html('div1', 'm1', false, ${JSON.stringify(testMatchData)}, { isFinished: true, interactive: false });
`, ctx);

assert.ok(htmlFinished.includes('fiba-foul-unused-strike'), 'Finished match MUST have unused strike lines');
const strikeMatches = (htmlFinished.match(/fiba-foul-unused-strike/g) || []).length;
assert.ok(strikeMatches >= 10, 'Must have multiple unused strike cells for empty slots across players and coach');
console.log('✓ End-of-Match Unused Foul Strike (Gạch ngang ô trống) verified on finished match (found ' + strikeMatches + ' cells)');

// 7. Test Running Score Final Closure Lines (Double underline and diagonal lines)
const matchClosureData = {
  sport: 'basketball_5x5',
  hasFifthPlayer: true,
  isFinished: true,
  regScoreA: 76,
  regScoreB: 72,
  teamA: { name: 'ĐỘI A', players: [] },
  teamB: { name: 'ĐỘI B', players: [] }
};

const htmlClosureFinished = vm.runInContext(`
  generateScoresheet5x5Html('div1', 'm1', false, ${JSON.stringify(matchClosureData)}, { isFinished: true, interactive: false });
`, ctx);

assert.ok(htmlClosureFinished.includes('fiba5x5-final-score-a'), 'Finished match must have fiba5x5-final-score-a class for Team A');
assert.ok(htmlClosureFinished.includes('fiba5x5-final-score-b'), 'Finished match must have fiba5x5-final-score-b class for Team B');
assert.ok(htmlClosureFinished.includes('id="screenRunCellA_76" class="fiba5x5-score-pt pt-divider   fiba5x5-final-score-a"'), 'Point 76 on Team A must have double line class');
assert.ok(htmlClosureFinished.includes('id="screenRunCellB_72" class="fiba5x5-score-pt   fiba5x5-final-score-b"'), 'Point 72 on Team B must have double line class');
assert.ok(htmlClosureFinished.includes('fiba5x5-block-closure'), 'Finished match must render SVG block closures');
assert.ok(htmlClosureFinished.includes('x1="0" y1="0" x2="100" y2="100" stroke="#0055b8"'), 'Empty block 3 must render full diagonal line from (0,0) to (100,100)');
console.log('✓ Running Score End-of-Match Closures (Double line on 76 & 72, diagonal in block 2, single diagonal in empty block 3) verified 100%');

// 8. Test Time-out Minutes (Phút hội ý) and Ink Colors & Unused '=' double-lines
const matchTimeoutData = {
  sport: 'basketball_5x5',
  hasFifthPlayer: true,
  isFinished: true,
  firstHalfClosed: true,
  regScoreA: 78,
  regScoreB: 70,
  teamA: {
    name: 'ĐỘI A',
    timeouts: {
      h1_1: { min: 3, q: 1 },  // Phút 3 Hiệp 1 (bút ĐỎ)
      h1_2: { min: 6, q: 2 },  // Phút 6 Hiệp 2 (bút XANH)
      h2_1: { min: 2, q: 3 },  // Phút 2 Hiệp 3 (bút ĐỎ)
      h2_2: { min: 9, q: 4 },  // Phút 9 Hiệp 4 (bút XANH)
      h2_3: '',                // Chưa dùng -> gạch '='
      ot_1: ''
    },
    players: []
  },
  teamB: {
    name: 'ĐỘI B',
    timeouts: {
      h1_1: '', // Chưa dùng -> gạch '='
      h1_2: '',
      h2_1: '',
      h2_2: { min: 5, q: 4 },
      h2_3: '',
      ot_1: ''
    },
    players: []
  }
};

const htmlTimeoutFinished = vm.runInContext(`
  generateScoresheet5x5Html('div1', 'm1', false, ${JSON.stringify(matchTimeoutData)}, { isFinished: true, interactive: false });
`, ctx);

assert.ok(htmlTimeoutFinished.includes('id="screenTimeoutA_h1_1" class="marked ink-red" data-val="3" data-q="1"'), 'Team A h1_1 must have minute 3 with ink-red');
assert.ok(htmlTimeoutFinished.includes('>3</span>'), 'Team A h1_1 must render digit 3');
assert.ok(htmlTimeoutFinished.includes('id="screenTimeoutA_h1_2" class="marked ink-blue" data-val="6" data-q="2"'), 'Team A h1_2 must have minute 6 with ink-blue');
assert.ok(htmlTimeoutFinished.includes('>6</span>'), 'Team A h1_2 must render digit 6');
assert.ok(htmlTimeoutFinished.includes('id="screenTimeoutA_h2_3" class="fiba-unused-equal-cell"'), 'Team A h2_3 unused must have fiba-unused-equal-cell');
assert.ok(htmlTimeoutFinished.includes('id="screenTimeoutB_h1_1" class="fiba-unused-equal-cell"'), 'Team B h1_1 unused must have fiba-unused-equal-cell');
console.log('✓ Time-out minutes (3 in red for Q1, 6 in blue for Q2) and unused double-lines verified 100%');

// 9. Test getScoresheetGameClockMinute5x5 & automatic timeout sync (không popup hỏi)
ctx.scoresheetActiveQuarter = 'q1';
ctx.window.sbState.secondsLeft = 443; // 7:23 left -> 157s elapsed -> minute 3
ctx.window.sbState.totalSeconds = 600;
assert.equal(ctx.window.getScoresheetGameClockMinute5x5(1), 3, 'Clock 7:23 should return minute 3');

ctx.window.sbState.secondsLeft = 260; // 4:20 left -> 340s elapsed -> minute 6
ctx.window.sbState.totalSeconds = 600;
assert.equal(ctx.window.getScoresheetGameClockMinute5x5(2), 6, 'Clock 4:20 should return minute 6');

// Test auto-recording into timeout slot without prompt
node('#sheetTimeoutA_h1_1').value = '';
node('#sheetTimeoutQ_A_h1_1').value = '';
ctx.scoresheetActiveQuarter = 'q1';
ctx.window.sbState.secondsLeft = 443;
ctx.window.cycleScoresheetTimeout5x5('A', 'h1_1');
assert.equal(node('#sheetTimeoutA_h1_1').value, '3', 'h1_1 should automatically record minute 3');
assert.equal(node('#sheetTimeoutQ_A_h1_1').value, '1', 'h1_1 quarter should be 1');

// Test toggle clear when clicking again
ctx.window.cycleScoresheetTimeout5x5('A', 'h1_1');
assert.equal(node('#sheetTimeoutA_h1_1').value, '', 'Clicking filled slot should clear it');
console.log('✓ Automatic clock sync timeout & toggle clearing verified 100%');

console.log('All FIBA Foul Subscripts & Contours tests passed successfully! 🚀');
process.exit(0);

const fs = require('fs');
const vm = require('vm');
const assert = require('node:assert/strict');

const nodes = new Map();
const node = s => {
  const key = String(s).replace(/^[#.]/, '');
  if (!nodes.has(key)) {
    nodes.set(key, {
      id: key,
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
      scrollIntoView() {},
      focus() {},
      blur() {}
    });
  }
  return nodes.get(key);
};

let lastConfirmMsg = '';
let confirmResponse = true;
let lastToastMsg = '';

const context = {
  document: {
    getElementById: s => node(s),
    querySelector: s => node(s),
    querySelectorAll: () => [],
    createElement: tag => ({
      tagName: tag.toUpperCase(),
      classList: { add() {}, remove() {}, contains() { return false; }, toggle() {} },
      appendChild() {},
      setAttribute() {},
      style: {}
    }),
    body: {
      appendChild() {},
      classList: {
        add() {},
        remove() {},
        toggle() {},
        contains() { return false; }
      }
    },
    location: { hash: '' }
  },
  window: {
    addEventListener() {},
    location: { hash: '', reload() {} }
  },
  localStorage: {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {}
  },
  sessionStorage: {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {}
  },
  navigator: { clipboard: { writeText: async () => {} } },
  confirm: (msg) => {
    lastConfirmMsg = msg;
    return confirmResponse;
  },
  toast: (msg) => {
    lastToastMsg = msg;
  },
  console: console,
  setTimeout: setTimeout,
  clearTimeout: clearTimeout,
  fetch: async () => ({ ok: true, json: async () => ({}) })
};

context.window.document = context.document;
vm.createContext(context);

const path = require('path');

// Load engine and app
const engineSrc = fs.readFileSync(path.join(__dirname, '../public/engine.js'), 'utf8');
vm.runInContext(engineSrc, context);
const appSrc = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');
vm.runInContext(appSrc, context);

console.log('Testing Quarter 4 Tie Check & Auto-Finish Logic...');

// Setup state inside vm context
vm.runInContext(`
  state = {
    sport: 'basketball_5x5',
    title: 'Giải Bóng Rổ Vô Địch',
    divisions: [
      {
        id: 'div1',
        name: 'Bảng A',
        sport: 'basketball_5x5',
        teams: [
          { id: 't1', name: 'Đội Đỏ', players: [{ name: 'VĐV 1', no: '1' }] },
          { id: 't2', name: 'Đội Xanh', players: [{ name: 'VĐV 2', no: '2' }] }
        ],
        matches: [
          {
            id: 'm1',
            a: 't1',
            b: 't2',
            round: 1,
            sport: 'basketball_5x5'
          }
        ]
      }
    ]
  };
  selected = 'div1';
  isOwner = true;
  scoresheetActiveSport = 'basketball_5x5';
  scoresheetActiveQuarter = 'q4';
  scoresheetActiveDivId = 'div1';
  scoresheetActiveMatchId = 'm1';
  scoresheetIsFinished = false;
`, context);

// Setup scores 19 - 10
for (let p = 1; p <= 19; p++) {
  node(`sheetRunScoredA_${p}`).checked = true;
}
for (let p = 1; p <= 10; p++) {
  node(`sheetRunScoredB_${p}`).checked = true;
}

// Setup node values
node('screenTeamNameA').value = 'Đội Đỏ';
node('screenTeamNameB').value = 'Đội Xanh';
node('sheetTeamNameA').value = 'Đội Đỏ';
node('sheetTeamNameB').value = 'Đội Xanh';
node('screenRegScoreA').value = '19';
node('screenRegScoreB').value = '10';
node('sheetRegScoreA').value = '19';
node('sheetRegScoreB').value = '10';
context.scoresheetActiveQuarter = 'q4';
context.scoresheetQuarterEndScores = { 1: { a: 5, b: 2 }, 2: { a: 10, b: 5 }, 3: { a: 15, b: 8 } };

// Test 1: Q4 not tied (19 - 10)
console.log('\n--- Test 1: Q4 with score 19 - 10 (Not tied) ---');
context.updateScoresheetFastPadUI();
const tagEl = node('scoresheetQuarterActionTag');
console.log('tagEl.innerHTML:', tagEl.innerHTML);
assert.ok(tagEl.innerHTML.includes('CHỐT &amp; KẾT THÚC TRẬN 🏁') || tagEl.innerHTML.includes('CHỐT & KẾT THÚC TRẬN 🏁'), 'Tag in Q4 when not tied must say CHỐT & KẾT THÚC TRẬN');

confirmResponse = true;
context.promptAdvanceScoresheetQuarter();
console.log('lastToastMsg:', lastToastMsg);
console.log('scoresheetIsFinished:', vm.runInContext('scoresheetIsFinished', context));

assert.ok(lastConfirmMsg.includes('KẾT THÚC TRẬN ĐẤU'), 'Confirm prompt must ask to finalize match when not tied');
assert.ok(lastConfirmMsg.includes('19'), 'Confirm prompt must include score 19');
assert.ok(lastConfirmMsg.includes('10'), 'Confirm prompt must include score 10');
assert.equal(vm.runInContext('scoresheetIsFinished', context), true, 'scoresheetIsFinished must be true');
assert.equal(vm.runInContext('scoresheetActiveQuarter', context), 'q4', 'Active quarter must remain q4 (must NOT advance to ot)');
assert.equal(vm.runInContext('state.divisions[0].matches[0].score[0]', context), 19, 'Match score A must be 19');
assert.equal(vm.runInContext('state.divisions[0].matches[0].score[1]', context), 10, 'Match score B must be 10');
assert.ok(node('scoresheetQuarterBadgeSync').classList.contains('is-finished'), 'Badge must have is-finished class');
console.log('✓ Test 1 passed: Q4 not tied ends match immediately, does NOT go to OT!');

// Test 2: Q4 tied (15 - 15)
console.log('\n--- Test 2: Q4 with score 15 - 15 (Tied) ---');
vm.runInContext(`
  scoresheetIsFinished = false;
  scoresheetActiveQuarter = 'q4';
  scoresheetQuarterEndScores = { 1: { a: 4, b: 4 }, 2: { a: 8, b: 8 }, 3: { a: 12, b: 12 } };
`, context);
for (let p = 1; p <= 138; p++) {
  node(`sheetRunScoredA_${p}`).checked = p <= 15;
  node(`sheetRunScoredB_${p}`).checked = p <= 15;
}
node('screenRegScoreA').value = '15';
node('screenRegScoreB').value = '15';
node('sheetRegScoreA').value = '15';
node('sheetRegScoreB').value = '15';
node('scoresheetQuarterBadgeSync').classList.remove('is-finished');

context.updateScoresheetFastPadUI();
assert.ok(tagEl.innerHTML.includes('CHỐT &amp; VÀO HIỆP PHỤ ➔') || tagEl.innerHTML.includes('CHỐT & VÀO HIỆP PHỤ ➔'), 'Tag in Q4 when tied must say CHỐT & VÀO HIỆP PHỤ');

confirmResponse = true;
context.promptAdvanceScoresheetQuarter();
console.log('lastToastMsg:', lastToastMsg);
console.log('scoresheetIsFinished:', vm.runInContext('scoresheetIsFinished', context));

assert.ok(lastConfirmMsg.includes('VÀO HIỆP PHỤ (OT)'), 'Confirm prompt must ask to advance to OT when tied');
assert.equal(vm.runInContext('scoresheetIsFinished', context), false, 'scoresheetIsFinished must be false when advancing to OT');
assert.equal(vm.runInContext('scoresheetActiveQuarter', context), 'ot', 'Active quarter must advance to ot when tied');
console.log('✓ Test 2 passed: Q4 tied advances to Hiệp phụ (OT)!');

// Test 3: OT not tied (22 - 18)
console.log('\n--- Test 3: OT with score 22 - 18 (Not tied in OT) ---');
vm.runInContext(`
  scoresheetActiveQuarter = 'ot';
  scoresheetQuarterEndScores = { 1: { a: 4, b: 4 }, 2: { a: 8, b: 8 }, 3: { a: 12, b: 12 }, 4: { a: 15, b: 15 } };
`, context);
for (let p = 1; p <= 138; p++) {
  node(`sheetRunScoredA_${p}`).checked = p <= 22;
  node(`sheetRunScoredB_${p}`).checked = p <= 18;
}
node('screenRegScoreA').value = '22';
node('screenRegScoreB').value = '18';
node('sheetRegScoreA').value = '22';
node('sheetRegScoreB').value = '18';

context.updateScoresheetFastPadUI();
assert.ok(tagEl.innerHTML.includes('CHỐT &amp; KẾT THÚC TRẬN 🏁') || tagEl.innerHTML.includes('CHỐT & KẾT THÚC TRẬN 🏁'), 'Tag in OT when not tied must say CHỐT & KẾT THÚC TRẬN');

confirmResponse = true;
context.promptAdvanceScoresheetQuarter();
console.log('lastToastMsg:', lastToastMsg);
console.log('scoresheetIsFinished:', vm.runInContext('scoresheetIsFinished', context));

assert.ok(lastConfirmMsg.includes('KẾT THÚC TRẬN ĐẤU'), 'Confirm prompt in OT must ask to finish match when not tied');
assert.equal(vm.runInContext('scoresheetIsFinished', context), true, 'scoresheetIsFinished must be true after OT win');
assert.equal(vm.runInContext('state.divisions[0].matches[0].score[0]', context), 22, 'Match score A must be 22');
assert.equal(vm.runInContext('state.divisions[0].matches[0].score[1]', context), 18, 'Match score B must be 18');
console.log('✓ Test 3 passed: OT not tied ends match successfully!');

// Test 4: Scoreboard promptAdvanceScoreboardQuarter in Q4
console.log('\n--- Test 4: Scoreboard promptAdvanceScoreboardQuarter ---');
vm.runInContext(`
  sbState = {
    currentQuarter: 4,
    scoreA: 20,
    scoreB: 15,
    isFinished: false,
    teamAName: 'Đội Đỏ',
    teamBName: 'Đội Xanh'
  };
`, context);
confirmResponse = true;
context.promptAdvanceScoreboardQuarter();
assert.equal(vm.runInContext('sbState.isFinished', context), true, 'Scoreboard must be finished in Q4 when not tied');
assert.ok(lastConfirmMsg.includes('KẾT THÚC TRẬN ĐẤU'), 'Scoreboard prompt must ask to finalize match');

// Scoreboard tied in Q4
vm.runInContext(`
  sbState.currentQuarter = 4;
  sbState.scoreA = 20;
  sbState.scoreB = 20;
  sbState.isFinished = false;
`, context);
context.promptAdvanceScoreboardQuarter();
assert.ok(vm.runInContext('sbState.currentQuarter', context) === 5 || vm.runInContext('sbState.isOT', context), 'Scoreboard must advance to OT when tied in Q4');
console.log('✓ Test 4 passed: Scoreboard quarter 4 tie check works perfectly!');

console.log('\nAll Quarter 4 tie-check and auto-finish tests passed 100%!');
process.exit(0);

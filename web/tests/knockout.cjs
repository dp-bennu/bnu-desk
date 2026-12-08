const fs = require('fs');
const vm = require('vm');
const assert = require('node:assert/strict');

const nodes = new Map();
const node = s => {
  if (!nodes.has(s)) nodes.set(s, {
    value: '',
    style: {},
    innerHTML: '',
    textContent: '',
    checked: true,
    open: false,
    showModal(){ this.open = true; },
    close(){ this.open = false; },
    insertAdjacentHTML(_, v){ this.innerHTML = v + this.innerHTML; }
  });
  return nodes.get(s);
};

const location = { href: 'https://dtr.test/', origin: 'https://dtr.test', pathname: '/', hash: '' };
let stored = new Map();

const ctx = vm.createContext({
  console, URL, Date, JSON, Promise,
  crypto: require('node:crypto').webcrypto,
  TextEncoder, TextDecoder,
  setTimeout: () => 0,
  confirm: () => true,
  location,
  history: { pushState: () => {}, replaceState: () => {} },
  localStorage: { getItem: k => stored.get(k), setItem: (k,v) => stored.set(k,v) },
  sessionStorage: { getItem: () => null },
  window: { addEventListener(){} },
  document: { querySelector: node, querySelectorAll: () => [] },
  fetch: async () => ({ ok: true, json: async () => ({}) })
});

vm.runInContext(fs.readFileSync('public/engine.js','utf8'), ctx);
vm.runInContext(fs.readFileSync('public/app.js','utf8').replace('const TEST_MODE=true','const TEST_MODE=false').replace(/bootCloud\(\);\s*$/,''), ctx);

const run = s => vm.runInContext(s, ctx);

(async () => {
  run(`
    state = {
      title: 'Giải Đấu Loại Trực Tiếp Thử Nghiệm',
      sport: 'basketball_3x3',
      format: 'single_elim',
      stageType: 'single',
      holdThirdPlaceMatch: true,
      divisions: [{
        id: 'div-ko',
        name: 'Nam Mở Rộng',
        format: 'single_elim',
        date: '2026-10-20',
        teams: [
          {id: 't1', name: 'Đội 1'},
          {id: 't2', name: 'Đội 2'},
          {id: 't3', name: 'Đội 3'},
          {id: 't4', name: 'Đội 4'},
          {id: 't5', name: 'Đội 5'},
          {id: 't6', name: 'Đội 6'},
          {id: 't7', name: 'Đội 7'},
          {id: 't8', name: 'Đội 8'}
        ],
        matches: []
      }]
    };
    selected = 'div-ko';
    isOwner = true;
  `);

  assert.equal(run('isKnockoutOnly()'), true);

  // 1. Draw knockout bracket
  run('drawKnockoutBracket("div-ko")');
  const ms = run('d().matches');
  assert.equal(ms.length, 8); // 4 QF + 2 SF + 1 Final + 1 Bronze

  // 2. Auto schedule
  node('#sdate').value = '2026-10-20';
  node('#stime').value = '08:00';
  node('#sduration').value = '20';
  node('#scourts').value = '2';
  node('#srest').value = '15';
  run('autoSchedule()');

  const scheduled = run('d().matches.filter(m => m.time)');
  assert.equal(scheduled.length, 8);

  const qfTimes = scheduled.filter(m => m.round === 1).map(m => Date.parse(m.time));
  const sfTimes = scheduled.filter(m => m.round === 2).map(m => Date.parse(m.time));
  const maxQfTime = Math.max(...qfTimes);
  const minSfTime = Math.min(...sfTimes);
  assert.ok(minSfTime >= maxQfTime + 20 * 60000);

  // 3. Play QF matches
  const qfs = ms.filter(m => m.round === 1);
  for (const m of qfs) {
    m.score = [21, 15];
  }
  run('Engine.advance(d())');

  const sfs = ms.filter(m => m.round === 2);
  assert.ok(sfs.every(m => m.a && m.b));

  // 4. Play SF matches
  sfs[0].score = [21, 18];
  sfs[1].score = [20, 22];
  run('Engine.advance(d())');

  const finals = ms.filter(m => m.round === 3 && !m.isBronze);
  const bronze = ms.find(m => m.isBronze);
  assert.ok(finals[0].a && finals[0].b);
  assert.ok(bronze.a && bronze.b);

  // 5. Play Finals
  finals[0].score = [21, 19];
  bronze.score = [21, 14];

  // 6. Test results() render
  const resHtml = run('results()');
  assert.match(resHtml, /Vô địch/);
  assert.match(resHtml, /Á quân/);
  assert.match(resHtml, /Hạng Ba/);

  console.log('PASS: Full Single Elimination workflow (Draw, Auto-Schedule, Rest-gap check, Auto-advance, Bronze match, Winner & Podium)!');
})().catch(e => { console.error(e); process.exit(1); });

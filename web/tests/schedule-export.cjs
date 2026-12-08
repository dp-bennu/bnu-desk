const fs = require('fs');
const vm = require('vm');
const assert = require('node:assert/strict');

const nodes = new Map();
const node = s => {
  if (!nodes.has(s)) {
    nodes.set(s, {
      value: '',
      style: {},
      innerHTML: '',
      textContent: '',
      open: false,
      showModal() { this.open = true; },
      close() { this.open = false; },
      insertAdjacentHTML(_, v) { this.innerHTML = v + this.innerHTML; }
    });
  }
  return nodes.get(s);
};

const tabButtons = [
  { dataset: { view: 'grid' }, getAttribute(a) { return a === 'data-view' ? 'grid' : '' }, classList: new Set(['active']), setAttribute() {} },
  { dataset: { view: 'table' }, getAttribute(a) { return a === 'data-view' ? 'table' : '' }, classList: new Set(), setAttribute() {} },
  { dataset: { view: 'list' }, getAttribute(a) { return a === 'data-view' ? 'list' : '' }, classList: new Set(), setAttribute() {} }
];
tabButtons.forEach(b => {
  b.classList.toggle = function(cls, state) {
    if (state === undefined) state = !this.has(cls);
    if (state) this.add(cls); else this.delete(cls);
  };
  b.classList.contains = function(cls) { return this.has(cls); };
});

const location = { href: 'https://dtr.test/', origin: 'https://dtr.test', pathname: '/', hash: '' };
const ctx = vm.createContext({
  console,
  URL,
  Date,
  JSON,
  Promise,
  crypto: require('node:crypto').webcrypto,
  TextEncoder,
  TextDecoder,
  Blob,
  Response,
  CompressionStream,
  DecompressionStream,
  setTimeout: () => 0,
  confirm: () => true,
  location,
  history: { pushState: () => {}, replaceState: () => {} },
  localStorage: { getItem: () => null, setItem: () => {} },
  sessionStorage: { getItem: () => null },
  window: { addEventListener() {} },
  document: { 
    querySelector: node, 
    querySelectorAll: (sel) => (sel && sel.includes('.schedule-view-tabs button')) ? tabButtons : [] 
  }
});

vm.runInContext(fs.readFileSync('public/engine.js', 'utf8'), ctx);
vm.runInContext(fs.readFileSync('public/app.js', 'utf8').replace(/bootCloud\(\);\s*$/, ''), ctx);

const run = s => vm.runInContext(s, ctx);
const Engine = ctx.window.Engine || require('../public/engine.js');

(async () => {
  // Setup sample tournament matching user's scenario
  run(`
    state.title = 'DTR Hanoi Open 2026';
    state.venue = 'Nhà thi đấu Đan Phượng';
    state.divisions = [
      {
        id: 'div-nam',
        name: 'Nam Mở rộng',
        date: '2026-08-30',
        teams: [
          { id: 't1', name: 'Tối giản Đan Phượng' },
          { id: 't2', name: 'Bennu Ver 2' },
          { id: 't3', name: 'BNU' },
          { id: 't4', name: 'W.SW' },
          { id: 't5', name: 'Big Baro' },
          { id: 't6', name: 'Soundwave' }
        ],
        matches: [
          { id: 'm1', a: 't1', b: 't2', court: 1, time: '2026-08-30T08:00:00+07:00', score: [6, 11], stage: 'group', group: 'A' },
          { id: 'm2', a: 't3', b: 't4', court: 2, time: '2026-08-30T08:00:00+07:00', score: [7, 10], stage: 'group', group: 'B' },
          { id: 'm3', a: 't5', b: 't6', court: 1, time: '2026-08-30T08:17:00+07:00', score: [11, 2], stage: 'group', group: 'A' },
          { id: 'm4', a: 't2', b: 't4', court: 2, time: '2026-08-30T08:17:00+07:00', score: [5, 12], stage: 'group', group: 'B' },
          { id: 'm5', a: null, b: null, aFromGroup: 'A', aRank: 1, bFromGroup: 'B', bRank: 4, court: 1, time: '2026-08-30T14:00:00+07:00', score: null, stage: 'ko', round: 1 },
          { id: 'm6', a: null, b: null, aFromGroup: 'B', aRank: 2, bFromGroup: 'A', bRank: 3, court: 2, time: '2026-08-30T14:00:00+07:00', score: null, stage: 'ko', round: 1 },
          { id: 'm7', a: null, b: null, aFrom: 'm5', bFrom: 'm6', court: 1, time: '2026-08-30T15:00:00+07:00', score: null, stage: 'ko', round: 2 }
        ]
      }
    ];
    selected = 'div-nam';
  `);

  // 1. Test buildCourtScheduleMatrix
  run('var matrix = buildCourtScheduleMatrix(state);');
  const matrix = run('matrix');
  assert.equal(matrix.displayDate, '30/08/2026');
  assert.equal(matrix.courts.length, 2);
  assert.equal(matrix.courts[0], 1);
  assert.equal(matrix.courts[1], 2);
  assert.ok(matrix.rows.length >= 4);

  // Check 08:00 slot
  const slot08 = matrix.rows.find(r => r.timeLabel === '08:00');
  assert.ok(slot08, 'Should have 08:00 slot');
  assert.equal(slot08.courts[1].teamA.text, 'Tối giản Đan Phượng');
  assert.equal(slot08.courts[1].teamB.text, 'Bennu Ver 2');
  assert.equal(slot08.courts[1].score, '6 - 11');
  assert.equal(slot08.courts[1].matchNum, 1);
  assert.equal(slot08.courts[2].teamA.text, 'BNU');
  assert.equal(slot08.courts[2].teamB.text, 'W.SW');
  assert.equal(slot08.courts[2].score, '7 - 10');
  assert.equal(slot08.courts[2].matchNum, 2);

  // Check session gap between morning and afternoon
  const hasGap = matrix.rows.some(r => r.type === 'session-gap');
  assert.ok(hasGap, 'Should detect gap between morning and afternoon');

  // Check crossover placeholder styling & labels (e.g. NHẤT A vs TƯ B)
  const slot14 = matrix.rows.find(r => r.timeLabel === '14:00');
  assert.ok(slot14, 'Should have 14:00 crossover slot');
  assert.equal(slot14.courts[1].teamA.text, 'NHẤT A');
  assert.equal(slot14.courts[1].teamA.isCrossover, true);
  assert.equal(slot14.courts[1].teamB.text, 'TƯ B');
  assert.equal(slot14.courts[1].teamB.isCrossover, true);
  assert.equal(slot14.courts[2].teamA.text, 'NHÌ B');
  assert.equal(slot14.courts[2].teamB.text, 'BA A');

  // Check knockout placeholder team name "THẮNG TRẬN X"
  const slotFinal = matrix.rows.find(r => r.timeLabel === '15:00');
  assert.ok(slotFinal, 'Should have 15:00 slot');
  assert.match(slotFinal.courts[1].teamA.text, /THẮNG TRẬN \d+/);
  assert.equal(slotFinal.courts[1].teamA.isWinnerPlaceholder, true);
  assert.match(slotFinal.courts[1].teamB.text, /THẮNG TRẬN \d+/);
  assert.equal(slotFinal.courts[1].teamB.isWinnerPlaceholder, true);
  assert.equal(slotFinal.courts[1].note, 'CK-M');

  // 2. Test buildCourtScheduleHTML
  const html = run('buildCourtScheduleHTML(matrix)');
  assert.match(html, /<table class="court-schedule-matrix"/);
  assert.match(html, /SÂN 1/);
  assert.match(html, /SÂN 2/);
  assert.match(html, /THỜI GIAN/);
  assert.match(html, /TRẬN SỐ/);
  assert.match(html, /CẶP ĐẤU/);
  assert.match(html, /NỘI DUNG/);
  assert.match(html, /TỈ SỐ/);
  assert.match(html, /GHI CHÚ/);
  // Closing ceremony removed per user request
  assert.doesNotMatch(html, /BẾ MẠC &amp; TRAO GIẢI/);
  assert.match(html, /#0B5394/); // Blue court header
  assert.match(html, /#990000/); // Red sub-header
  assert.match(html, /background:#80cbc4/); // Teal fill for crossover placeholder matches

  // 3. Test buildXlsxWorksheet
  const sheetXml = run('buildXlsxWorksheet(matrix)');
  assert.match(sheetXml, /<worksheet/);
  assert.match(sheetXml, /<mergeCell ref="B1:G1"\/>/);
  assert.match(sheetXml, /<mergeCell ref="I1:N1"\/>/);
  assert.match(sheetXml, /<mergeCell ref="C2:D2"\/>/);
  assert.match(sheetXml, /<mergeCell ref="J2:K2"\/>/);
  // Closing ceremony removed per user request
  assert.doesNotMatch(sheetXml, /BẾ MẠC &amp; TRAO GIẢI/);
  assert.match(sheetXml, /s="7"/); // Style 7 is Teal fill #80CBC4 for crossover cells

  // 3b. Test Engine.scheduleWithSessions with 2 divisions and separate durations (Group: 15m, KO: 20m)
  const schedItems = [
    { id: 'gm1', divId: 'div-nam', a: 't1', b: 't2', stage: 'group' },
    { id: 'gm2', divId: 'div-nam', a: 't3', b: 't4', stage: 'group' },
    { id: 'gw1', divId: 'div-nu', a: 'w1', b: 'w2', stage: 'group' },
    { id: 'gw2', divId: 'div-nu', a: 'w3', b: 'w4', stage: 'group' },
    { id: 'km1', divId: 'div-nam', a: null, b: null, stage: 'ko', round: 1 },
    { id: 'km2', divId: 'div-nam', a: null, b: null, aFrom: 'km1', stage: 'ko', round: 2 }
  ];
  const scheduled = run(`
    Engine.scheduleWithSessions(
      ${JSON.stringify(schedItems)},
      '2026-08-30',
      [
        { name: 'morning', start: '08:00', end: '11:30' },
        { name: 'afternoon', start: '14:00', end: '18:00' },
        { name: 'evening', start: '19:00', end: '21:30' }
      ],
      { group: 15, ko: 20 },
      2,
      15,
      { staggerKo: true }
    );
  `);
  assert.equal(scheduled.length, 6);
  
  // Both courts at 08:00 should have the same division (div-nam)
  const slot08Matches = scheduled.filter(m => m.time.includes('08:00:00') || m.time.includes('01:00:00'));
  assert.equal(slot08Matches.length, 2);
  assert.equal(slot08Matches[0].divId, 'div-nam');
  assert.equal(slot08Matches[1].divId, 'div-nam');

  // Both courts at 08:15 should have the same division (div-nu)
  const slot0815Matches = scheduled.filter(m => m.time.includes('08:15:00') || m.time.includes('01:15:00'));
  assert.equal(slot0815Matches.length, 2);
  assert.equal(slot0815Matches[0].divId, 'div-nu');
  assert.equal(slot0815Matches[1].divId, 'div-nu');

  // Knockout match km1 in afternoon (14:00) with 20m duration
  const koMatch1 = scheduled.find(m => m.id === 'km1');
  assert.ok(koMatch1.time.includes('T07:00:00.000Z') || koMatch1.time.includes('14:00'), 'Knockout match should start at or after afternoon session');
  
  // Staggered round 2: km2 must NOT start immediately at 14:20; it must wait for stagger rest
  const koMatch2 = scheduled.find(m => m.id === 'km2');
  const t1 = Date.parse(koMatch1.time);
  const t2 = Date.parse(koMatch2.time);
  assert.ok(t2 >= t1 + 20 * 60000 + 15 * 60000, 'Round 2 must be staggered with rest so teams do not play 2 consecutive matches');

  // 4. Test scheduleView = 'table' in UI
  run("setScheduleView('table')");
  assert.equal(tabButtons[0].classList.contains('active'), false, 'Grid button must not be active');
  assert.equal(tabButtons[1].classList.contains('active'), true, 'Table button must light up (be active)');
  assert.equal(tabButtons[2].classList.contains('active'), false, 'List button must not be active');

  const scheduleHtml = node('#scheduleList').innerHTML;
  assert.match(scheduleHtml, /BẢNG LỊCH THI ĐẤU ĐA SÂN/);
  assert.match(scheduleHtml, /court-schedule-matrix/);
  assert.match(scheduleHtml, /Tải file Excel/);
  assert.match(scheduleHtml, /Sao chép vào Google Sheets/);

  // Test schedule() HTML string has active tab on table
  const schedOuterHtml = run('schedule()');
  assert.match(schedOuterHtml, /data-view="table"[^>]*class="[^"]*active[^"]*"/, 'Rendered schedule() must light up table tab');

  // Test switching to list view
  run("setScheduleView('list')");
  assert.equal(tabButtons[0].classList.contains('active'), false);
  assert.equal(tabButtons[1].classList.contains('active'), false);
  assert.equal(tabButtons[2].classList.contains('active'), true, 'List button must light up (be active)');

  // Reset back to table for subsequent checks
  run("setScheduleView('table')");

  // 5. Test exportScheduleDialog opens modal
  run('exportScheduleDialog()');
  const dialogHtml = node('#modalContent').innerHTML;
  assert.match(dialogHtml, /Xuất lịch thi đấu/);
  assert.match(dialogHtml, /Tải file Excel \(\.xlsx\)/);
  assert.match(dialogHtml, /Sao chép vào Google Sheets/);
  assert.match(dialogHtml, /Xem trước & In ấn/);

  // 6. Test scheduleDialog has collapsible options and division selection
  run('isOwner = true; scheduleDialog()');
  const schedDialogHtml = node('#modalContent').innerHTML;
  assert.match(schedDialogHtml, /Xếp lịch thi đấu tự động/);
  assert.match(schedDialogHtml, /class="sched-accordion"/, 'Must use collapsible accordion details');
  assert.match(schedDialogHtml, /Chọn nội dung thi đấu/);
  assert.match(schedDialogHtml, /class="sdiv-cb"/, 'Must have division checkboxes');
  assert.match(schedDialogHtml, /sduration_group/, 'Must have group duration input');
  assert.match(schedDialogHtml, /sduration_ko/, 'Must have knockout duration input');
  assert.match(schedDialogHtml, /sstagger_ko/, 'Must have stagger KO checkbox');

  // 7. Test Drag and Drop Reordering and Court Swapping
  // Setup 3 matches: m1 (08:00 Court 1), m2 (08:00 Court 2), m3 (08:17 Court 1)
  run(`
    isOwner = true;
    state.divisions[0].matches = [
      { id: 'm1', a: 't1', b: 't2', court: 1, time: '2026-08-30T08:00:00+07:00' },
      { id: 'm2', a: 't3', b: 't4', court: 2, time: '2026-08-30T08:00:00+07:00' },
      { id: 'm3', a: 't5', b: 't6', court: 1, time: '2026-08-30T08:17:00+07:00' }
    ];
  `);

  // Test 7a: Drag m1 after m2 (into position between m2 and m3)
  // Expected matchup order becomes: 2 - 1 - 3
  // Match 2 gets Slot 0 (08:00 Sân 1, Trận 1)
  // Match 1 gets Slot 1 (08:00 Sân 2, Trận 2)
  // Match 3 gets Slot 2 (08:17 Sân 1, Trận 3)
  run(`reorderOrSwapMatch('div-nam', 'm1', 'div-nam', 'm2', 'after')`);
  const m1 = run(`state.divisions[0].matches.find(m => m.id === 'm1')`);
  const m2 = run(`state.divisions[0].matches.find(m => m.id === 'm2')`);
  const m3 = run(`state.divisions[0].matches.find(m => m.id === 'm3')`);

  assert.equal(m2.time, '2026-08-30T08:00:00+07:00');
  assert.equal(m2.court, 1, 'Match 2 should move to Slot 0 (08:00 Sân 1, Trận 1)');

  assert.equal(m1.time, '2026-08-30T08:00:00+07:00');
  assert.equal(m1.court, 2, 'Match 1 should move to Slot 1 (08:00 Sân 2, Trận 2)');

  assert.equal(m3.time, '2026-08-30T08:17:00+07:00');
  assert.equal(m3.court, 1, 'Match 3 should remain at Slot 2 (08:17 Sân 1, Trận 3)');

  // Test 7b: Drag match from Sân 2 to Sân 1 at the same time (Court Swap)
  run(`reorderOrSwapMatch('div-nam', 'm1', 'div-nam', 'm2', 'swap')`);
  assert.equal(run(`state.divisions[0].matches.find(m => m.id === 'm1').court`), 1, 'Match 1 swapped to Court 1');
  assert.equal(run(`state.divisions[0].matches.find(m => m.id === 'm2').court`), 2, 'Match 2 swapped to Court 2');

  // Test 7c: Drag markup verification in Table and Grid views
  const tableHtml = run('var tableMatrix = buildCourtScheduleMatrix(state); buildCourtScheduleHTML(tableMatrix)');
  assert.match(tableHtml, /draggable="true"/, 'Table cells must be draggable');
  assert.match(tableHtml, /onMatchDragStart/, 'Table cells must have onMatchDragStart');
  assert.match(tableHtml, /onMatchDrop/, 'Table cells must have onMatchDrop');
  // Match number cell must NOT be draggable
  assert.doesNotMatch(tableHtml, /<td[^>]*color:#475569[^>]*draggable="true"/, 'Match number must not be draggable');

  run("scheduleView = 'grid'; renderScheduleTable()");
  const gridHtml = node('#scheduleList').innerHTML;
  assert.match(gridHtml, /is-draggable-card/, 'Grid cards must have draggable card class');
  assert.match(gridHtml, /drag-grip/, 'Grid cards must have drag grip handle');

  // 8. Test Rest Violation Engine (getRestViolations)
  // Team 't1' plays at 08:00 (ends 08:17) and plays next at 08:20 (rest = 3 mins < 15 mins)
  const violationDiv = {
    id: 'div-test',
    name: 'Nam Mở rộng',
    teams: [{ id: 't1', name: 'Đội A' }, { id: 't2', name: 'Đội B' }, { id: 't3', name: 'Đội C' }],
    matches: [
      { id: 'mv1', a: 't1', b: 't2', court: 1, time: '2026-08-30T08:00:00+07:00', stage: 'group' },
      { id: 'mv2', a: 't1', b: 't3', court: 1, time: '2026-08-30T08:20:00+07:00', stage: 'group' }
    ]
  };
  const violations = Engine.getRestViolations([violationDiv], 15, 17);
  assert.ok(violations.has('mv1'), 'Match 1 must be flagged for rest violation');
  assert.ok(violations.has('mv2'), 'Match 2 must ALSO be flagged for rest violation');
  assert.equal(violations.get('mv1')[0].teamName, 'Đội A');
  assert.equal(violations.get('mv1')[0].actualRest, 3);
  assert.equal(violations.get('mv1')[0].requiredRest, 15);

  // 9. Test Playoff Court Allocation (semis_finals_1court vs all_courts)
  const koTestItems = [
    // 4 Quarterfinals (round 1)
    { id: 'q1', a: 't1', b: 't2', round: 1, stage: 'ko' },
    { id: 'q2', a: 't3', b: 't4', round: 1, stage: 'ko' },
    { id: 'q3', a: 't5', b: 't6', round: 1, stage: 'ko' },
    { id: 'q4', a: 't7', b: 't8', round: 1, stage: 'ko' },
    // 2 Semifinals (round 2)
    { id: 's1', aFrom: 'q1', bFrom: 'q2', round: 2, stage: 'ko' },
    { id: 's2', aFrom: 'q3', bFrom: 'q4', round: 2, stage: 'ko' },
    // 1 Final (round 3)
    { id: 'f1', aFrom: 's1', bFrom: 's2', round: 3, stage: 'ko' }
  ];

  // Test 9a: semis_finals_1court
  // Quarterfinals (round 1) should use 2 courts (Court 1 and Court 2)
  // Semifinals (round 2) and Final (round 3) should ONLY use Court 1
  const scheduled9a = Engine.scheduleWithSessions(
    JSON.parse(JSON.stringify(koTestItems)),
    '2026-08-30',
    [{ name: 'all', start: '08:00', end: '20:00' }],
    { group: 17, ko: 20 },
    2,
    15,
    { staggerKo: true, koCourtAllocation: 'semis_finals_1court' }
  );

  const qCourts = scheduled9a.filter(m => m.round === 1).map(m => m.court);
  assert.ok(qCourts.includes(1) && qCourts.includes(2), 'Quarterfinals must be scheduled across 2 courts');

  const sCourts = scheduled9a.filter(m => m.round === 2).map(m => m.court);
  assert.ok(sCourts.every(c => c === 1), 'Semifinals must ONLY be scheduled on Court 1');

  const fCourt = scheduled9a.find(m => m.round === 3).court;
  assert.equal(fCourt, 1, 'Final match must ONLY be scheduled on Court 1');

  // Test 9b: all_courts
  // Semifinals can be scheduled across both courts
  const scheduled9b = Engine.scheduleWithSessions(
    JSON.parse(JSON.stringify(koTestItems)),
    '2026-08-30',
    [{ name: 'all', start: '08:00', end: '20:00' }],
    { group: 17, ko: 20 },
    2,
    15,
    { staggerKo: false, koCourtAllocation: 'all_courts' }
  );
  const sCourtsAll = scheduled9b.filter(m => m.round === 2).map(m => m.court);
  assert.ok(sCourtsAll.includes(2), 'Under all_courts, semifinals can use Court 2');

  // 10. Test UI Rest Violation Red Highlighting
  run(`
    state.divisions[0].teams = [{ id: 't1', name: 'Đội A' }, { id: 't2', name: 'Đội B' }, { id: 't3', name: 'Đội C' }];
    state.divisions[0].matches = [
      { id: 'm_red1', a: 't1', b: 't2', court: 1, time: '2026-08-30T08:00:00+07:00', stage: 'group' },
      { id: 'm_red2', a: 't1', b: 't3', court: 1, time: '2026-08-30T08:20:00+07:00', stage: 'group' }
    ];
    state.restMinutes = 15;
    state.slotMinutesGroup = 17;
  `);

  // Table view: both cells highlighted in red
  const vTableHtml = run('buildCourtScheduleHTML(buildCourtScheduleMatrix(state))');
  assert.match(vTableHtml, /border:2px solid #dc2626 !important;/, 'Table view must highlight violated match cells in red border');
  assert.match(vTableHtml, /background:#fee2e2 !important;/, 'Table view must highlight violated match cells in red background');
  assert.match(vTableHtml, /⚠️ Nghỉ 3p/, 'Table view must display actual rest warning');

  // Grid view: card has .has-rest-violation
  run("scheduleView = 'grid'; renderScheduleTable()");
  const vGridHtml = node('#scheduleList').innerHTML;
  assert.match(vGridHtml, /has-rest-violation/, 'Grid match cards must have .has-rest-violation class');
  assert.match(vGridHtml, /rest-violation-tag/, 'Grid match cards must have .rest-violation-tag');

  // List view: row has .has-rest-violation
  run("scheduleView = 'list'; renderScheduleTable()");
  const vListHtml = node('#scheduleList').innerHTML;
  assert.match(vListHtml, /has-rest-violation/, 'List match rows must have .has-rest-violation class');
  assert.match(vListHtml, /rest-violation-tag/, 'List match rows must have .rest-violation-tag');

  // 11. Test scheduleDialog playoff court allocation dropdown
  run('isOwner = true; scheduleDialog()');
  const sHtml = node('#modalContent').innerHTML;
  assert.match(sHtml, /id="sko_court_allocation"/, 'Dialog must have playoff court allocation dropdown');
  assert.match(sHtml, /value="semis_finals_1court"/, 'Must have semis_finals_1court option');
  assert.match(sHtml, /value="all_courts"/, 'Must have all_courts option');
  assert.match(sHtml, /value="finals_1court"/, 'Must have finals_1court option');
  assert.match(sHtml, /value="all_1court"/, 'Must have all_1court option');

  // 12. Regression: Both modes scheduling (Single Stage morning start, Two Stage PI->Group->KO separation + rest, 5x5 string courts)
  const sess12 = [
    { name: 'morning', start: '08:00', end: '11:30' },
    { name: 'afternoon', start: '14:00', end: '17:30' }
  ];
  // 12a. Single Stage Single Elimination must start at 08:00 Morning (not 14:00)
  const seOnly = [
    { id: 'seq1', divId: 'se', a: 's1', b: 's4', stage: 'ko', round: 1 },
    { id: 'seq2', divId: 'se', a: 's2', b: 's3', stage: 'ko', round: 1 },
    { id: 'sebr', divId: 'se', aFromLoser: 'seq1', bFromLoser: 'seq2', stage: 'ko', round: 2, isBronze: true },
    { id: 'sefi', divId: 'se', aFrom: 'seq1', bFrom: 'seq2', stage: 'ko', round: 2 }
  ];
  const seOut = Engine.scheduleWithSessions(seOnly, '2026-10-20', sess12, { group: 17, ko: 20 }, 2, 17, { staggerKo: true, koCourtAllocation: 'semis_finals_1court' });
  const seStartHm = new Date(Date.parse(seOut[0].time) + 7 * 3600000).toISOString().slice(11, 16);
  assert.equal(seStartHm, '08:00', 'Single Stage KO must begin in morning 08:00');
  assert.ok(Date.parse(seOut.find(m => m.isBronze).time) < Date.parse(seOut.find(m => m.id === 'sefi').time), 'Bronze must run before Final');

  // 12b. Two Stage (Play-in + 24 teams Group + KO): strict PI -> Group -> KO order with >= 17m rest gap
  const t24 = Array.from({ length: 24 }, (_, i) => ({ id: 't' + (i + 1), group: 'ABCDEF'[Math.floor(i / 4)] }));
  const pi2 = [{ id: 'pi1', divId: 'ts', a: 't25', b: 't26', stage: 'playin', round: 1 }];
  const g24 = Engine.fixtures({ teams: t24 }).map(m => ({ ...m, divId: 'ts' }));
  const koTs = [
    { id: 'k1', divId: 'ts', stage: 'ko', round: 1 },
    { id: 'k2', divId: 'ts', stage: 'ko', round: 1 },
    { id: 'kf', divId: 'ts', aFrom: 'k1', bFrom: 'k2', stage: 'ko', round: 2 }
  ];
  const tsOut = Engine.scheduleWithSessions([...koTs, ...g24, ...pi2], '2026-10-20', sess12, { group: 17, ko: 20 }, 2, 17, { staggerKo: true });
  const piEnd = Math.max(...tsOut.filter(m => m.stage === 'playin').map(m => Date.parse(m.time) + 17 * 60000));
  const grpStart = Math.min(...tsOut.filter(m => m.stage === 'group').map(m => Date.parse(m.time)));
  const grpEnd = Math.max(...tsOut.filter(m => m.stage === 'group').map(m => Date.parse(m.time) + 17 * 60000));
  const koStart = Math.min(...tsOut.filter(m => m.stage === 'ko').map(m => Date.parse(m.time)));
  assert.ok(grpStart >= piEnd + 17 * 60000, 'Group matches must start >= 17m after Play-in ends');
  assert.ok(koStart >= grpEnd + 17 * 60000, 'KO matches must start >= 17m after last Group match ends');

  // 12c. 5x5 string courts ('Sân 1', 'Sân 2'): matrix, quoted ondrop, and delay helper
  run(`
    state.sport = 'basketball_5x5';
    state.divisions = [{
      id: 'd5', name: '5x5 Nam', date: '2026-10-20',
      teams: [{id:'p1',name:'P1'},{id:'p2',name:'P2'},{id:'p3',name:'P3'},{id:'p4',name:'P4'}],
      matches: [
        { id: 'm5_1', a: 'p1', b: 'p2', stage: 'group', round: 1, court: 'Sân 1', time: '2026-10-20T18:00:00+07:00', score: null },
        { id: 'm5_2', a: 'p3', b: 'p4', stage: 'group', round: 1, court: 'Sân 2', time: '2026-10-20T18:00:00+07:00', score: null }
      ]
    }];
  `);
  const html5 = run('buildCourtScheduleHTML(buildCourtScheduleMatrix(state))');
  assert.match(html5, /onMatchDrop\(event, 'd5', 'm5_1', &quot;Sân 1&quot;/, 'Table HTML must quote string court names in ondrop');
  run(`shiftCourtSchedule('Sân 1', 15)`);
  assert.equal(run(`new Date(Date.parse(state.divisions[0].matches[0].time) + 7*3600000).toISOString().slice(11,16)`), '18:15', 'Delay must shift Sân 1 match by +15m');
  assert.equal(run(`new Date(Date.parse(state.divisions[0].matches[1].time) + 7*3600000).toISOString().slice(11,16)`), '18:00', 'Delay must leave Sân 2 match untouched');

  // 12d. Invalid/corrupted morning range auto-healed in UI and normalized in Engine
  run(`
    state.sport = 'basketball_3x3';
    state.scheduleSessions = { morning: { start: '08:00', end: '08:00' }, afternoon: { start: '13:30', end: '17:30' } };
    scheduleDialog();
  `);
  const healedHtml = node('#modalContent').innerHTML;
  assert.match(healedHtml, /Sáng: 08:00-11:30/, 'scheduleDialog must auto-heal zero-length morning session to 08:00-11:30');
  const normOut = Engine.scheduleWithSessions(
    [{ id: 'nm1', divId: 'd', a: 'a1', b: 'a2', stage: 'group', round: 1 }],
    '2026-11-26',
    [{ name: 'morning', start: '8:00', end: '11:30' }, { name: 'afternoon', start: '13:30', end: '17:30' }],
    { group: 15, ko: 20 }, 2, 15
  );
  assert.equal(new Date(Date.parse(normOut[0].time) + 7 * 3600000).toISOString().slice(11, 16), '08:00', 'Unpadded 8:00 morning start must normalize and schedule at 08:00');

  // 12e. Multi-division court schedule matrix when KO is not yet generated (synthetic KO preview)
  run(`
    state.sport = 'basketball_3x3';
    state.scheduleSessions = { morning: { start: '07:45', end: '11:30' }, afternoon: { start: '14:00', end: '17:30' } };
    state.slotMinutesGroup = 15; state.slotMinutesKo = 17; state.restMinutes = 15; state.courtsCount = 2;
    let teamsNam = Array.from({length: 24}, (_, i) => ({ id: 'nm' + (i+1), name: 'Nam ' + (i+1), group: 'ABCDEFGH'[Math.floor(i/3)] }));
    let teamsNu = Array.from({length: 8}, (_, i) => ({ id: 'nw' + (i+1), name: 'Nu ' + (i+1), group: 'AB'[Math.floor(i/4)] }));
    state.divisions = [
      { id: 'd-nam', name: 'nam', date: '2026-11-26', format: 'two_stage_group', stageType: 'two_stage', groupCount: 8, slots: 16, teams: teamsNam, matches: Engine.fixtures({ teams: teamsNam }).map(m => ({ ...m, divId: 'd-nam' })) },
      { id: 'd-nu', name: 'nữ', date: '2026-11-26', format: 'two_stage_group', stageType: 'two_stage', groupCount: 2, slots: 4, teams: teamsNu, matches: Engine.fixtures({ teams: teamsNu }).map(m => ({ ...m, divId: 'd-nu' })) }
    ];
    let allGrp = state.divisions.flatMap(d => d.matches);
    Engine.scheduleWithSessions(allGrp, '2026-11-26', [
      { name: 'morning', start: '07:45', end: '11:30' },
      { name: 'afternoon', start: '14:00', end: '17:30' }
    ], { group: 15, ko: 17 }, 2, 15, { twoStageDivIds: ['d-nam', 'd-nu'] });
    var mat12e = buildCourtScheduleMatrix(state);
    var html12e = buildCourtScheduleHTML(mat12e);
  `);
  const matRows12e = run(`mat12e.rows.filter(r => r.type === 'match-row')`);
  // Morning rows (< 12:00) must contain ONLY group matches (no synthetic KO mixed into 07:45..11:30!)
  const morningRows = matRows12e.filter(r => r.timeLabel < '12:00');
  assert.ok(morningRows.length > 0, 'Morning rows must exist');
  for (const r of morningRows) {
    for (const c of [1, 2]) {
      if (r.courts[c]) {
        assert.equal(r.courts[c].isSynthetic, false, 'Synthetic KO must NOT mix into Morning row ' + r.timeLabel);
      }
    }
  }
  const synNotes = matRows12e.flatMap(r => [r.courts[1], r.courts[2]].filter(x => x && x.isSynthetic).map(x => x.note));
  assert.ok(synNotes.includes('V1/8-M'), '16-team synthetic KO Round 1 must be labeled V1/8-M, got ' + synNotes.join(','));
  assert.ok(synNotes.includes('TK-M'), '16-team synthetic KO Round 2 must be labeled TK-M');
  assert.ok(synNotes.includes('BK-M'), '16-team synthetic KO Round 3 must be labeled BK-M');
  assert.ok(synNotes.includes('CK-M'), '16-team synthetic KO Final must be labeled CK-M');

  // 12f. Schedule Undo (Ctrl+Z / undoScheduleChange) reverts drag-drop swap and Delay
  run(`
    isOwner = true;
    scheduleUndoStack = [];
    state.divisions = [{
      id: 'd-undo', name: 'Nam', date: '2026-11-26',
      teams: [{id:'u1',name:'U1'},{id:'u2',name:'U2'},{id:'u3',name:'U3'},{id:'u4',name:'U4'}],
      matches: [
        { id: 'um1', a: 'u1', b: 'u2', court: 1, time: '2026-11-26T08:00:00+07:00', stage: 'group' },
        { id: 'um2', a: 'u3', b: 'u4', court: 2, time: '2026-11-26T08:00:00+07:00', stage: 'group' }
      ]
    }];
    reorderOrSwapMatch('d-undo', 'um1', 'd-undo', 'um2', 'swap');
    shiftCourtSchedule(2, 15);
  `);
  assert.equal(run(`state.divisions[0].matches[0].court`), 2, 'Swap moved um1 to court 2');
  assert.equal(run(`new Date(Date.parse(state.divisions[0].matches[0].time) + 7*3600000).toISOString().slice(11,16)`), '08:15', 'Delay shifted um1 on court 2 to 08:15');
  run(`undoScheduleChange()`);
  assert.equal(run(`new Date(Date.parse(state.divisions[0].matches[0].time) + 7*3600000).toISOString().slice(11,16)`), '08:00', '1st Undo reverts Delay back to 08:00');
  run(`undoScheduleChange()`);
  assert.equal(run(`state.divisions[0].matches[0].court`), 1, '2nd Undo reverts Swap back to court 1');
  assert.equal(run(`state.divisions[0].matches[1].court`), 2, '2nd Undo reverts um2 back to court 2');

  // 12g. Unscheduled division MUST NOT generate phantom synthetic KO in buildCourtScheduleMatrix
  run(`
    state.scheduleSessions = { morning: { start: '08:00', end: '11:30' }, afternoon: { start: '14:00', end: '17:30' } };
    let tNam12g = Array.from({length: 8}, (_, i) => ({ id: 'gn' + (i+1), name: 'GN ' + (i+1), group: 'AB'[Math.floor(i/4)] }));
    let tNu12g = Array.from({length: 8}, (_, i) => ({ id: 'gw' + (i+1), name: 'GW ' + (i+1), group: 'AB'[Math.floor(i/4)] }));
    state.divisions = [
      { id: 'd-nam-g', name: 'nam', date: '2026-11-26', format: 'two_stage_group', stageType: 'two_stage', groupCount: 2, slots: 4, teams: tNam12g, matches: Engine.fixtures({ teams: tNam12g }).map(m => ({ ...m, divId: 'd-nam-g' })) },
      { id: 'd-nu-g', name: 'nữ', date: '2026-11-26', format: 'two_stage_group', stageType: 'two_stage', groupCount: 2, slots: 4, teams: tNu12g, matches: Engine.fixtures({ teams: tNu12g }).map(m => ({ ...m, divId: 'd-nu-g' })) }
    ];
    Engine.scheduleWithSessions(state.divisions[0].matches, '2026-11-26', [
      { name: 'morning', start: '08:00', end: '11:30' },
      { name: 'afternoon', start: '14:00', end: '17:30' }
    ], { group: 17, ko: 20 }, 2, 17, { twoStageDivIds: ['d-nam-g'] });
    var mat12g = buildCourtScheduleMatrix(state);
  `);
  const synDivs12g = run(`mat12g.rows.filter(r => r.type === 'match-row').flatMap(r => [r.courts[1], r.courts[2]].filter(c => c && c.isSynthetic).map(c => c.division))`);
  assert.ok(synDivs12g.includes('nam'), 'Scheduled nam division retains synthetic KO preview');
  assert.equal(synDivs12g.includes('nữ'), false, 'Unscheduled nữ division must NOT get phantom synthetic KO');

  // 12h. Multi-day Engine.scheduleWithSessions & estimateScheduleFeasibility across custom days
  const mdOut = run(`
    let mdItems = [
      { id: 'md1', a: 'A1', b: 'A2', stage: 'group', divId: 'd1' },
      { id: 'md2', a: 'A3', b: 'A4', stage: 'group', divId: 'd1' },
      { id: 'mdk1', a: null, b: null, stage: 'ko', round: 1, divId: 'd1' }
    ];
    Engine.scheduleWithSessions(mdItems, '2026-11-28', [
      { name: 'morning', start: '08:00', end: '11:30' },
      { name: 'afternoon', start: '14:00', end: '17:30' }
    ], { group: 17, ko: 20 }, 2, 17, {
      twoStageDivIds: ['d1'],
      scheduleDays: [
        { date: '2026-11-28', morningEnabled: true, afternoonEnabled: false, eveningEnabled: false, stageFilter: 'pre_ko' },
        { date: '2026-11-30', morningEnabled: true, afternoonEnabled: true, eveningEnabled: false, stageFilter: 'ko' }
      ]
    });
  `);
  assert.equal(new Date(Date.parse(mdOut[0].time) + 7 * 3600000).toISOString().slice(0, 10), '2026-11-28', 'Group match runs on Day 1');
  assert.equal(new Date(Date.parse(mdOut[2].time) + 7 * 3600000).toISOString().slice(0, 16), '2026-11-30T08:00', 'KO match runs on Day 2 (2026-11-30) 08:00');
  const mdFeasMin = run(`Engine.estimateScheduleFeasibility([{ teams: Array(8).fill({}), matches: Array(12).fill({ stage: 'group' }) }], { courtsCount: 2, scheduleSessions: { morning: { start: '08:00', end: '11:30' }, afternoon: { start: '14:00', end: '17:30' } }, scheduleDays: [{ date: '2026-11-28', morningEnabled: true, afternoonEnabled: false }, { date: '2026-11-30', morningEnabled: true, afternoonEnabled: true }] }).totalSessionMin`);
  assert.equal(mdFeasMin, 630, 'Multi-day feasibility sums 210 + 420 = 630 minutes');

  // 12i. Per-day divisionIds ("Mỗi ngày 1 nội dung"): Day 1 executes Div A (Groups morning + KO afternoon), Day 2 executes Div B (Groups + KO)
  const divDayOut = run(`
    let itemsDivDay = [
      { id: 'da_g1', a: 'MA1', b: 'MA2', stage: 'group', divId: 'div_men' },
      { id: 'da_g2', a: 'MA3', b: 'MA4', stage: 'group', divId: 'div_men' },
      { id: 'da_k1', a: null, b: null, stage: 'ko', round: 1, divId: 'div_men' },
      { id: 'db_g1', a: 'WA1', b: 'WA2', stage: 'group', divId: 'div_women' },
      { id: 'db_k1', a: null, b: null, stage: 'ko', round: 1, divId: 'div_women' }
    ];
    Engine.scheduleWithSessions(itemsDivDay, '2026-12-05', [
      { name: 'morning', start: '08:00', end: '11:30' },
      { name: 'afternoon', start: '14:00', end: '17:30' }
    ], { group: 17, ko: 20 }, 2, 17, {
      twoStageDivIds: ['div_men', 'div_women'],
      scheduleDays: [
        { date: '2026-12-05', morningEnabled: true, afternoonEnabled: true, eveningEnabled: false, stageFilter: 'all', divisionId: 'div_men', divisionIds: ['div_men'] },
        { date: '2026-12-06', morningEnabled: true, afternoonEnabled: true, eveningEnabled: false, stageFilter: 'all', divisionId: 'div_women', divisionIds: ['div_women'] }
      ]
    });
  `);
  const vnDate = iso => new Date(Date.parse(iso) + 7 * 3600000).toISOString().slice(0, 10);
  const vnHM = iso => new Date(Date.parse(iso) + 7 * 3600000).toISOString().slice(11, 16);
  assert.equal(vnDate(divDayOut[0].time), '2026-12-05', 'Men group plays on Day 1');
  assert.equal(vnDate(divDayOut[2].time), '2026-12-05', 'Men KO finishes on Day 1 (not blocked by Women groups on Day 2)');
  assert.ok(vnHM(divDayOut[2].time) >= '14:00', 'Men KO on single-day two-stage starts in afternoon (>= 14:00)');
  assert.equal(vnDate(divDayOut[3].time), '2026-12-06', 'Women group plays on Day 2');
  assert.equal(vnDate(divDayOut[4].time), '2026-12-06', 'Women KO finishes on Day 2 afternoon');
  assert.ok(vnHM(divDayOut[4].time) >= '14:00', 'Women KO starts in Day 2 afternoon (>= 14:00)');

  // 12j. buildCourtScheduleMatrix per-division filtering preserves total vs division-only schedules
  run(`
    state.divisions = [
      {
        id: 'div_men', name: 'Nam 3x3', date: '2026-12-05',
        teams: [{id:'m1',name:'M1'},{id:'m2',name:'M2'}],
        matches: [{ id: 'mm1', a: 'm1', b: 'm2', stage: 'group', group: 'A', court: 1, time: '2026-12-05T08:00:00+07:00', divId: 'div_men' }]
      },
      {
        id: 'div_women', name: 'Nữ 3x3', date: '2026-12-06',
        teams: [{id:'w1',name:'W1'},{id:'w2',name:'W2'}],
        matches: [{ id: 'wm1', a: 'w1', b: 'w2', stage: 'group', group: 'A', court: 1, time: '2026-12-06T08:00:00+07:00', divId: 'div_women' }]
      }
    ];
    var matAll12j = buildCourtScheduleMatrix(state, 'all');
    var matWomen12j = buildCourtScheduleMatrix(state, 'div_women');
  `);
  const allDivNames12j = run(`matAll12j.rows.filter(r => r.type === 'match-row').map(r => r.courts[1]?.division).filter(Boolean)`);
  const womenDivNames12j = run(`matWomen12j.rows.filter(r => r.type === 'match-row').map(r => r.courts[1]?.division).filter(Boolean)`);
  assert.equal(JSON.stringify(allDivNames12j), JSON.stringify(['Nam 3x3', 'Nữ 3x3']), 'Full tournament matrix includes both divisions');
  assert.equal(JSON.stringify(womenDivNames12j), JSON.stringify(['Nữ 3x3']), 'Filtered division matrix only includes Nữ 3x3');
  assert.equal(run(`matWomen12j.filterDivName`), 'Nữ 3x3', 'Filtered matrix exposes filterDivName');

  console.log('PASS: Multi-court side-by-side schedule presentation, XLSX builder, Google Sheets copy HTML, multi-division auto-scheduling with separate group/KO durations & stagger rest, Drag-and-Drop match reordering/swapping, Rest violation red highlighting, Playoff court allocation, Single-Stage & Two-Stage ordering, 5x5 court safety, Morning session healing, Synthetic KO non-collision, Multi-day division/stage split, Division matrix scoping, and Schedule Undo verified 100%!');
})().catch(e => {
  console.error(e);
  process.exit(1);
});

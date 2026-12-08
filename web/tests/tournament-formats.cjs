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
      title: 'Giải Bóng Rổ Hà Nội 2026',
      divisions: [{
        id: 'div-1',
        name: 'Nam Mở Rộng',
        groupCount: 2,
        slots: 4,
        mode: 'group',
        format: 'two_stage_group',
        teams: [
          {id: 't1', name: 'Đội 1', group: 'A'},
          {id: 't2', name: 'Đội 2', group: 'A'},
          {id: 't3', name: 'Đội 3', group: 'B'},
          {id: 't4', name: 'Đội 4', group: 'B'}
        ],
        matches: []
      }]
    };
    selected = 'div-1';
    isOwner = true;
    ownerAuthorized = true;
    cloudReady = true;
    cloudLoading = false;
    tournamentId = 'g-test-format';
    render();
  `);

  // 1. Verify nav sidebar has NO "Vòng loại trực tiếp"
  const navHtml = node('#nav').innerHTML;
  assert.doesNotMatch(navHtml, /Vòng loại trực tiếp/, 'Sidebar #nav must not contain Vòng loại trực tiếp');
  assert.match(navHtml, /Chia bảng/, 'Sidebar #nav must contain Chia bảng');
  assert.match(navHtml, /Lịch thi đấu/, 'Sidebar #nav must contain Lịch thi đấu');
  assert.match(navHtml, /Kết quả & xếp hạng/, 'Sidebar #nav must contain Kết quả & xếp hạng');

  // 2. Verify groups() page renders Challonge-style Type and Two Stage controls in Vietnamese with official FIBA 3x3 Rule D.1
  run("go('groups')");
  const groupsHtml = node('#content').innerHTML;
  assert.match(groupsHtml, /Toàn bộ giải đấu diễn ra theo một thể thức duy nhất \(Loại trực tiếp hoặc Vòng tròn\)/, 'Groups page must contain Single Stage Vietnamese option');
  assert.match(groupsHtml, /Thi đấu 2 giai đoạn \(Chia bảng \+ Vòng trong\)<\/b> — Vòng bảng tính điểm, sau đó đấu loại trực tiếp ở vòng trong/, 'Groups page must contain Two Stage Vietnamese option');
  assert.match(groupsHtml, /Vòng bảng/, 'Must contain Vòng bảng row in Two Stage mode');
  assert.match(groupsHtml, /Số lượt đấu giữa các đội/, 'Must contain Số lượt đấu giữa các đội');
  assert.match(groupsHtml, /Phương án chia bảng/, 'Must contain Phương án chia bảng planner');
  assert.doesNotMatch(groupsHtml, /đội <i>thi đấu<\/i> trong mỗi bảng|đội mỗi bảng <i>giành quyền vào<\/i> vòng trong/, 'Must not render redundant groupSize/advancePerGroup inputs');
  assert.match(groupsHtml, /Thứ hạng & Tiêu chí/, 'Must contain Thứ hạng & Tiêu chí');
  assert.doesNotMatch(groupsHtml, /Luật bóng rổ 3x3 Điều D.1/, 'Must NOT contain 3x3 ranking rule note box');
  assert.match(groupsHtml, /Số trận thắng/, 'Must contain Số trận thắng');
  assert.match(groupsHtml, /Hệ số đối đầu/, 'Must contain Hệ số đối đầu');
  assert.match(groupsHtml, /Số điểm ghi trung bình/, 'Must contain Số điểm ghi trung bình');
  assert.match(groupsHtml, /Hiệu số điểm/, 'Must contain Hiệu số điểm option');
  assert.match(groupsHtml, /Tổng số điểm ghi/, 'Must contain Tổng số điểm ghi option');

  // Verify NO English words and NO icons/emojis in rule display
  assert.doesNotMatch(groupsHtml, /Match Wins/, 'Must NOT use English Match Wins');
  assert.doesNotMatch(groupsHtml, /Points Scored/, 'Must NOT use English Points Scored');
  assert.doesNotMatch(groupsHtml, /Custom Points/, 'Must NOT use English Custom Points');
  assert.doesNotMatch(groupsHtml, /Head-to-head/, 'Must NOT use English Head-to-head');
  assert.doesNotMatch(groupsHtml, /Median-Buchholz/, 'Must NOT use English Median-Buchholz');
  assert.doesNotMatch(groupsHtml, /[⚔️🔥🏆🥉👑♜📢]/, 'Rule display must not contain any icons/emojis');

  let fibaRuleHtml = run("renderRankingAndTieBreakSettings(d())");
  assert.doesNotMatch(fibaRuleHtml, /Luật bóng rổ 3x3 Điều D.1/, '3x3 ranking settings must not render the rule note box');
  const tieBreakSection3x3 = fibaRuleHtml.slice(fibaRuleHtml.indexOf('id="tieBreak1"'));
  assert.doesNotMatch(tieBreakSection3x3, /value="custom_points"/, 'Tiebreak options must NOT contain custom_points in 3x3');
  assert.doesNotMatch(tieBreakSection3x3, /value="seed"/, 'Tiebreak options must NOT contain seed in 3x3');
  assert.match(tieBreakSection3x3, /value="h2h"/, 'Tiebreak options must contain h2h in 3x3');
  assert.match(tieBreakSection3x3, /value="avg_points"/, 'Tiebreak options must contain avg_points in 3x3');
  assert.match(tieBreakSection3x3, /value="point_diff"/, 'Tiebreak options must contain point_diff in 3x3');
  assert.doesNotMatch(fibaRuleHtml, /[⚔️🔥🏆🥉👑♜📢]/);

  // Verify 5x5 mode does not render the rule box, but preserves custom tiebreak options
  let fiba5x5Html = run("renderRankingAndTieBreakSettings({ sport: 'basketball_5x5' })");
  assert.doesNotMatch(fiba5x5Html, /Luật bóng rổ FIBA 5x5 Điều D/, '5x5 mode must not render the rule note box');
  const tieBreakSection5x5 = fiba5x5Html.slice(fiba5x5Html.indexOf('id="tieBreak1"'));
  assert.match(tieBreakSection5x5, /value="custom_points"/, '5x5 mode must preserve custom_points option in tiebreakers');
  assert.doesNotMatch(tieBreakSection5x5, /value="seed"/, '5x5 mode must NOT include seed option in tiebreakers');

  assert.match(groupsHtml, /Vòng cuối/, 'Must contain Vòng cuối row');
  assert.match(groupsHtml, /Thi đấu phân hạng tranh vị trí/, 'Must contain Break ties checkbox');
  assert.match(groupsHtml, /Vòng bảng \+ Vòng trong/, 'Must show format badge');

  // 3. Test switching to Single Stage / Single Elimination
  run("setTournamentStageType('single')");
  run("setSingleStageFormat('single_elim')");
  assert.equal(run("d().format"), 'single_elim');
  assert.equal(run("isKnockoutOnly()"), true);
  const koHtml = node('#content').innerHTML;
  assert.match(koHtml, /Định dạng/, 'Single Stage must display Định dạng label');
  assert.match(koHtml, /Loại trực tiếp/, 'Dropdown must include Loại trực tiếp');
  assert.match(koHtml, /Nhánh Thắng – Nhánh Thua/, 'Dropdown must include Nhánh Thắng – Nhánh Thua');
  assert.match(koHtml, /Bốc thăm ngẫu nhiên & Tạo nhánh ngay/, 'Knockout format should offer draw button');

  // 4. Test switching to Round Robin in Single Stage
  run("setSingleStageFormat('round_robin')");
  assert.equal(run("d().format"), 'round_robin');
  assert.equal(run("isKnockoutOnly()"), false);
  const rrHtml = node('#content').innerHTML;
  assert.match(rrHtml, /Vòng tròn tính điểm/);
  assert.match(rrHtml, /Tạo các trận đấu vòng tròn/);

  // 5. Test go('bracket') for Two Stage preview bracket (Vietnamese labels without dark Challonge/English text)
  run("setTournamentStageType('two_stage')");
  run("d().slots = 8; d().groupCount = 4;");
  run("go('bracket')");
  assert.equal(run("page"), 'bracket');
  const bracketHtml = node('#content').innerHTML;
  assert.match(bracketHtml, /Các cặp đấu vòng chung kết sẽ được xác định tự động theo thứ hạng/, 'Must show announcement banner in Vietnamese');
  assert.match(bracketHtml, /Tứ kết|Vòng 1/, 'Must show Round 1 column in Vietnamese');
  assert.match(bracketHtml, /Bán kết/, 'Must show Semifinals column in Vietnamese');
  assert.match(bracketHtml, /Chung kết/, 'Must show Chung kết column in Vietnamese');
  assert.match(bracketHtml, /Nhất Bảng A/, 'Must show Nhất Bảng A placeholder in Vietnamese');
  assert.match(bracketHtml, /Nhì Bảng D/, 'Must show Nhì Bảng D placeholder for 4 groups in Vietnamese');
  assert.doesNotMatch(bracketHtml, /Seed 1/, 'Must not contain Seed 1 in Two-Stage bracket');
  assert.doesNotMatch(bracketHtml, /🔴 LIVE/, 'Must not contain LIVE badge from screenshot');
  assert.doesNotMatch(bracketHtml, /[⚔️🔥🏆🥉👑♜📢]/, 'Preview bracket must not contain emojis/icons');

  // 6. Test 6-team crossover bracket (from user's screenshot: 2 groups, 6 slots: Nhất A vs Ba B, Nhất B vs Ba A, Nhì A vs Nhì B)
  run("d().slots = 6; d().groupCount = 2;");
  run("go('bracket')");
  const bracket6Html = node('#content').innerHTML;
  assert.match(bracket6Html, /Nhất Bảng A/, 'Must have Nhất Bảng A');
  assert.match(bracket6Html, /Ba Bảng B/, 'Must have Ba Bảng B');
  assert.match(bracket6Html, /Nhất Bảng B/, 'Must have Nhất Bảng B');
  assert.match(bracket6Html, /Ba Bảng A/, 'Must have Ba Bảng A');
  assert.match(bracket6Html, /Nhì Bảng A/, 'Must have Nhì Bảng A');
  assert.match(bracket6Html, /Nhì Bảng B/, 'Must have Nhì Bảng B');
  assert.doesNotMatch(bracket6Html, /🔴 LIVE/, 'Must not have LIVE indicator');

  // 7. Test 10-team division taking 8 teams into playoff (User inquiry: 10 teams taking 8 teams into playoff must start at Tứ kết, NEVER Vòng 16)
  run(`
    let div10 = {
      id: 'div-10',
      name: 'Nam',
      format: 'two_stage_group',
      stageType: 'two_stage',
      groupCount: 2,
      slots: 8,
      teams: [
        {id:'t1', name:'Đội 1', group:'A'},
        {id:'t2', name:'Đội 2', group:'A'},
        {id:'t3', name:'Đội 3', group:'A'},
        {id:'t4', name:'Đội 4', group:'A'},
        {id:'t5', name:'Đội 5', group:'A'},
        {id:'t6', name:'Đội 6', group:'B'},
        {id:'t7', name:'Đội 7', group:'B'},
        {id:'t8', name:'Đội 8', group:'B'},
        {id:'t9', name:'Đội 9', group:'B'},
        {id:'t10', name:'Đội 10', group:'B'}
      ],
      matches: []
    };
    state.divisions.push(div10);
    selected = 'div-10';
    ensurePlayoffMatches(div10);
  `);
  let ko10 = run(`d().matches.filter(m => m.stage === 'ko')`);
  assert.equal(ko10.length, 8, '8 playoff slots with bronze match = 8 matches (4 QF + 2 SF + 1 Final + 1 Bronze)');
  let r1Matches = ko10.filter(m => m.round === 1);
  assert.equal(r1Matches.length, 4, 'Round 1 must have 4 matches (Tứ kết), NOT 8 matches (Vòng 16)');
  let r1Title = run(`roundName(d(), 1)`);
  assert.equal(r1Title, 'Tứ kết', 'Round 1 title must be Tứ kết');
  let r2Title = run(`roundName(d(), 2)`);
  assert.equal(r2Title, 'Bán kết', 'Round 2 title must be Bán kết');
  let r3Title = run(`roundName(d(), 3)`);
  assert.equal(r3Title, 'Chung kết', 'Round 3 title must be Chung kết');

  run("go('bracket')");
  const b10Html = node('#content').innerHTML;
  assert.doesNotMatch(b10Html, />Vòng 16</, 'Must NEVER display Vòng 16 for 10-team division with 8 advancing');
  assert.match(b10Html, />Tứ kết</, 'Must display Tứ kết');
  assert.match(b10Html, />Bán kết</, 'Must display Bán kết');
  assert.match(b10Html, />Chung kết</, 'Must display Chung kết');
  assert.match(b10Html, /TK1/, 'Must display TK1');
  assert.match(b10Html, /BK1/, 'Must display BK1');
  assert.doesNotMatch(b10Html, /[⚔️🔥🏆🥉👑♜📢]/, 'Live playoff bracket must not contain emojis/icons');

  // 8. Test Format Incompatibility & Feasibility Validation Alerts
  // 8.1. Too many groups: 5 teams divided into 3 groups
  let testDiv1 = {
    teams: [{id:'1'},{id:'2'},{id:'3'},{id:'4'},{id:'5'}],
    stageType: 'two_stage',
    groupCount: 3,
    slots: 4
  };
  let issues1 = run(`Engine.validateFormat(${JSON.stringify(testDiv1)})`);
  let errGroup = issues1.find(i => i.type === 'group_too_many');
  assert.ok(errGroup, 'Must flag group_too_many error when 5 teams divided into 3 groups');
  assert.equal(errGroup.level, 'error');

  // 8.2. Slots >= teams: 8 teams with 8 slots
  let testDiv2 = {
    teams: Array.from({length: 8}, (_, i) => ({id: 't' + i})),
    stageType: 'two_stage',
    groupCount: 2,
    slots: 8
  };
  let issues2 = run(`Engine.validateFormat(${JSON.stringify(testDiv2)})`);
  let warnSlots = issues2.find(i => i.type === 'slots_exceed_teams');
  assert.ok(warnSlots, 'Must flag slots_exceed_teams warning when taking 8 slots from 8 teams');

  // 8.3. Irregular slots: 5 slots
  let testDiv3 = {
    teams: Array.from({length: 10}, (_, i) => ({id: 't' + i})),
    stageType: 'two_stage',
    groupCount: 2,
    slots: 5
  };
  let issues3 = run(`Engine.validateFormat(${JSON.stringify(testDiv3)})`);
  let errSlots = issues3.find(i => i.type === 'irregular_slots');
  assert.ok(errSlots, 'Must flag irregular_slots error when slots is 5');

  // 8.4. Round Robin with 10 teams (45 matches)
  let testDiv4 = {
    teams: Array.from({length: 10}, (_, i) => ({id: 't' + i})),
    stageType: 'single',
    format: 'round_robin'
  };
  let issues4 = run(`Engine.validateFormat(${JSON.stringify(testDiv4)})`);
  let warnRr = issues4.find(i => i.type === 'round_robin_too_many_matches');
  assert.ok(warnRr, 'Must flag round_robin_too_many_matches warning when 10 teams in round robin');

  // Verify Swiss format has been removed
  assert.equal(run("TOURNAMENT_FORMATS.swiss"), undefined, 'TOURNAMENT_FORMATS.swiss must be undefined');

  // 8.5. Schedule Feasibility Time Overflow (50 matches on 2 courts with limited session)
  let feasResult = run(`Engine.estimateScheduleFeasibility([
    {
      matches: Array.from({length: 50}, (_, i) => ({id: 'm'+i, stage: 'group'}))
    }
  ], {
    courtsCount: 2,
    slotMinutesGroup: 20,
    scheduleSessions: {
      morning: { start: '08:00', end: '11:00' }, // 180m
      afternoon: { start: '14:00', end: '17:00' }, // 180m (total 360m)
      evening: { enabled: false }
    }
  })`);
  let overflowIssue = feasResult.issues.find(i => i.type === 'time_overflow');
  assert.ok(overflowIssue, 'Must flag time_overflow error when 50 matches (500m on 2 courts) exceeds 360m session capacity');
  assert.equal(overflowIssue.level, 'error');

  // 8.7. Verify UI rendering of format validation notice in groups()
  run(`
    d().stageType = 'two_stage';
    d().groupCount = 5; // 10 teams in 5 groups -> each group 2 teams, or if 5 teams -> error
    d().teams = [{id:'1'},{id:'2'},{id:'3'},{id:'4'},{id:'5'}]; // 5 teams in 5 groups!
    go('groups');
  `);
  const valGroupsHtml = node('#content').innerHTML;
  assert.match(valGroupsHtml, /format-alert-card/, 'Must render format-alert-card in groups page');
  assert.match(valGroupsHtml, /Không thể chia/, 'Must display error message in groups page');

  // 9. Verify Dynamic Two-Stage Group Format Options (Round Robin, Single Elim, Double Elim; Swiss removed)
  run(`
    d().stageType = 'two_stage';
    d().groupCount = 2;
    d().teams = [
      {id:'t1', name:'Đội 1', group:'A'},
      {id:'t2', name:'Đội 2', group:'A'},
      {id:'t3', name:'Đội 3', group:'A'},
      {id:'t4', name:'Đội 4', group:'A'},
      {id:'t5', name:'Đội 5', group:'A'},
      {id:'t6', name:'Đội 6', group:'B'},
      {id:'t7', name:'Đội 7', group:'B'},
      {id:'t8', name:'Đội 8', group:'B'},
      {id:'t9', name:'Đội 9', group:'B'},
      {id:'t10', name:'Đội 10', group:'B'}
    ];
    d().matches = [];
    go('groups');
  `);
  const noSwissHtml = node('#content').innerHTML;
  assert.doesNotMatch(noSwissHtml, /<option value="swiss"/, 'Swiss format option must not exist');
  assert.equal(run("TOURNAMENT_FORMATS.swiss"), undefined, 'TOURNAMENT_FORMATS.swiss must be undefined');

  // Switch to single_elim
  run("setTwoStageGroupFormat('single_elim'); go('groups');");
  const seGroupHtml = node('#content').innerHTML;
  assert.doesNotMatch(seGroupHtml, /Thi đấu trận tranh Hạng Ba trong từng bảng/, 'Single Elim group stage must NOT offer 3rd place match (only in final stage)');
  assert.match(seGroupHtml, /Thứ hạng trong bảng được xác định tự động theo tiến trình nhánh đấu/, 'Single Elim group must indicate bracket ranking');
  assert.doesNotMatch(seGroupHtml, /điểm mỗi trận thắng/, 'Single Elim group must NOT show points inputs');

  // Switch to double_elim
  run("setTwoStageGroupFormat('double_elim'); go('groups');");
  const deGroupHtml = node('#content').innerHTML;
  assert.match(deGroupHtml, /Trận Chung kết bảng/, 'Double Elim group must offer Grand Finals configuration');

  // Switch back to round_robin
  run("setTwoStageGroupFormat('round_robin'); go('groups');");
  const rrGroupHtml = node('#content').innerHTML;
  assert.match(rrGroupHtml, /Số lượt đấu giữa các đội/, 'Round Robin must render playTimes selector');
  assert.doesNotMatch(rrGroupHtml, /id="groupSize"|id="advancePerGroup"|tối đa 20 cho Round Robin|giành quyền vào/, 'Redundant groupSize and advancePerGroup inputs must be removed');
  assert.match(rrGroupHtml, /Phương án chia bảng/, 'Group division planner must be rendered');
  assert.doesNotMatch(rrGroupHtml, /hòa/, 'Round Robin must NOT have any hòa option');
  assert.doesNotMatch(rrGroupHtml, /điểm mỗi trận thắng/, 'Round Robin original must NOT have points input clutter');

  // 10. Verify playTimes (Số lượt đấu giữa các đội: 1 lượt / 2 lượt / 3 lượt) updates matches dynamically
  run(`
    d().stageType = 'two_stage';
    d().groupCount = 1;
    d().teams = [
      {id:'t1', name:'Đội 1', group:'A'},
      {id:'t2', name:'Đội 2', group:'A'},
      {id:'t3', name:'Đội 3', group:'A'},
      {id:'t4', name:'Đội 4', group:'A'}
    ];
    d().matches = [];
    setPlayTimes('once');
    createFixtures();
  `);
  assert.equal(run("d().matches.length"), 6, '4 teams with 1 leg must have 6 matches (4*3/2)');
  assert.equal(run("d().matches[0].leg"), 1, 'Leg 1 match must have leg: 1');

  // Change to 2 lượt (twice) -> must automatically regenerate and double match count to 12
  run("setPlayTimes('twice')");
  assert.equal(run("d().matches.length"), 12, '4 teams with 2 legs must have 12 matches (4*3/2 * 2)');
  let leg1Matches = run("d().matches.filter(m => m.leg === 1)");
  let leg2Matches = run("d().matches.filter(m => m.leg === 2)");
  assert.equal(leg1Matches.length, 6, 'Must have 6 matches in leg 1');
  assert.equal(leg2Matches.length, 6, 'Must have 6 matches in leg 2');
  // Check leg 2 has higher round numbers than leg 1
  assert.ok(run("Math.min(...d().matches.filter(m=>m.leg===2).map(m=>m.round)) > Math.max(...d().matches.filter(m=>m.leg===1).map(m=>m.round))"), 'Leg 2 rounds must follow Leg 1 rounds');

  // Change to 3 lượt (thrice) -> must update to 18 matches
  run("setPlayTimes('thrice')");
  assert.equal(run("d().matches.length"), 18, '4 teams with 3 legs must have 18 matches (4*3/2 * 3)');

  // Change back to 1 lượt (once) -> must update to 6 matches
  run("setPlayTimes('once')");
  assert.equal(run("d().matches.length"), 6, '4 teams with 1 leg must return to 6 matches');

  // 11. Test official FIBA 3x3 Rule D.1 ranking and tie-breaking logic
  let testDivStandings = {
    teams: [
      {id:'A', name:'Đội A', group:'1'},
      {id:'B', name:'Đội B', group:'1'},
      {id:'C', name:'Đội C', group:'1'}
    ],
    matches: [
      {id:'m1', a:'A', b:'B', stage:'group', score:[21, 15]},
      {id:'m2', a:'B', b:'C', stage:'group', score:[21, 10]},
      {id:'m3', a:'C', b:'A', stage:'group', score:[21, 18]}
    ]
  };
  // Test 11.1: 3-way circular tie (each 1-1, H2H circular 1-1) -> broken by Step 3 (Average points scored):
  // A: 21 + 18 = 39 pts / 2 = 19.5 avg
  // B: 15 + 21 = 36 pts / 2 = 18.0 avg
  // C: 10 + 21 = 31 pts / 2 = 15.5 avg
  let rowsCircular = run(`Engine.standings(${JSON.stringify(testDivStandings)})`);
  assert.equal(rowsCircular[0].id, 'A', 'A has highest avg points (19.5), should be rank 1');
  assert.equal(rowsCircular[1].id, 'B', 'B has second highest avg points (18.0), should be rank 2');
  assert.equal(rowsCircular[2].id, 'C', 'C has lowest avg points (15.5), should be rank 3');

  // Test 11.2: Step 2: Head-to-head priority when 2 teams have equal wins
  let testH2H = {
    teams: [
      {id:'X', name:'Đội X', group:'1'},
      {id:'Y', name:'Đội Y', group:'1'},
      {id:'Z', name:'Đội Z', group:'1'}
    ],
    matches: [
      {id:'m1', a:'X', b:'Y', stage:'group', score:[21, 19]},
      {id:'m2', a:'Y', b:'Z', stage:'group', score:[21, 5]},
      {id:'m3', a:'X', b:'Z', stage:'group', score:[10, 21]}
    ]
  };
  // Both X and Y have 1 win, 1 loss. X beat Y 21-19.
  // Although Y scored 40 points total (avg 20) and X scored 31 points total (avg 15.5),
  // Step 2 (Head-to-head) takes precedence over Step 3!
  let rowsH2H = run(`Engine.standings(${JSON.stringify(testH2H)})`);
  assert.equal(rowsH2H.findIndex(t => t.id === 'X') < rowsH2H.findIndex(t => t.id === 'Y'), true, 'X beat Y head-to-head so X must rank above Y');

  // Test 11.3: Step 3 forfeit exclusion: "không tính điểm thắng do đội kia bỏ cuộc"
  let testForfeit = {
    teams: [
      {id:'M', name:'Đội M', group:'1'},
      {id:'N', name:'Đội N', group:'1'},
      {id:'P', name:'Đội P', group:'1'}
    ],
    matches: [
      {id:'m1', a:'M', b:'P', stage:'group', score:[21, 15]}, // M wins, 21 pts
      {id:'m2', a:'M', b:'P', stage:'group', score:[21, 16]}, // M wins, 21 pts (avg = 21.0)
      {id:'m3', a:'N', b:'P', stage:'group', score:[20, 15]}, // N wins, 20 pts
      {id:'m4', a:'N', b:'P', stage:'group', forfeit:'b'}    // P forfeits, N wins by forfeit
    ]
  };
  // Both M and N have 2 wins. M played 2 normal games (avg 21.0).
  // N played 1 normal game (scored 20, avg 20.0), and 1 win by forfeit (excluded from avg points scored).
  // Therefore M (avg 21.0) ranks ahead of N (avg 20.0).
  let rowsForfeit = run(`Engine.standings(${JSON.stringify(testForfeit)})`);
  assert.equal(rowsForfeit[0].id, 'M', 'M has higher average points (21.0 vs 20.0) without forfeit win points');
  assert.equal(rowsForfeit[1].id, 'N', 'N forfeit win is excluded from points and denominator');

  // Test 11.4: Engine.tied test
  assert.equal(run(`Engine.tied(${JSON.stringify(testDivStandings)}, ${JSON.stringify(rowsCircular[0])}, ${JSON.stringify(rowsCircular[1])})`), false);

  // Test 11.5: Custom tie-break priority (Hiệu số điểm vs Tổng số điểm ghi)
  testDivStandings.tieBreak1 = 'point_diff';
  let rowsDiff = run(`Engine.standings(${JSON.stringify(testDivStandings)})`);
  assert.equal(rowsDiff[0].id, 'B', 'With tieBreak1=point_diff, B (+5) is rank 1');
  assert.equal(rowsDiff[1].id, 'A', 'With tieBreak1=point_diff, A (+3) is rank 2');
  assert.equal(rowsDiff[2].id, 'C', 'With tieBreak1=point_diff, C (-8) is rank 3');

  testDivStandings.tieBreak1 = 'points_scored';
  let rowsScored = run(`Engine.standings(${JSON.stringify(testDivStandings)})`);
  assert.equal(rowsScored[0].id, 'A', 'With tieBreak1=points_scored, A (39 pts) is rank 1');
  assert.equal(rowsScored[1].id, 'B', 'With tieBreak1=points_scored, B (36 pts) is rank 2');
  assert.equal(rowsScored[2].id, 'C', 'With tieBreak1=points_scored, C (31 pts) is rank 3');

  // Test 11.6: 22-point 3x3 victory is recorded in full (not capped at 21)
  let test22Pts = {
    teams: [{id:'T1', name:'Team 1', group:'1'}, {id:'T2', name:'Team 2', group:'1'}],
    matches: [{id:'m1', a:'T1', b:'T2', stage:'group', score:[22, 20]}]
  };
  let rows22 = run(`Engine.standings(${JSON.stringify(test22Pts)})`);
  assert.equal(rows22[0].pf, 22, 'Winner points scored must be 22 (full 2-pointer victory, not capped at 21)');
  assert.equal(rows22[0].avgPf, 22, 'Winner average points must be 22');

  console.log('PASS: Tournament formats selector & sidebar navigation verified 100%!');
})().catch(e => { console.error(e); process.exit(1); });

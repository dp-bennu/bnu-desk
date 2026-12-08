const fs = require('fs');
const vm = require('vm');
const assert = require('node:assert/strict');

// 1. Direct Engine unit context
const engineCtx = vm.createContext({
  module: { exports: {} },
  crypto: require('node:crypto').webcrypto
});
vm.runInContext(fs.readFileSync('public/engine.js', 'utf8'), engineCtx);
const E = engineCtx.module.exports;

// Helper to verify Principle 4 (opposite-half & round separation)
function assertBracketSeparation(pairs, slots, label) {
  const flat = pairs.flat();
  assert.equal(flat.length, slots, `${label}: expected ${slots} teams in bracket`);
  const ids = new Set(flat.map(t => t.id));
  assert.equal(ids.size, slots, `${label}: duplicate team in bracket`);

  // No Round-1 same-group rematches
  for (let m = 0; m < pairs.length; m++) {
    assert.notEqual(pairs[m][0].group, pairs[m][1].group, `${label}: R1 same-group clash in match ${m + 1}`);
  }

  // Count how many advancing teams per group
  const byGroup = new Map();
  flat.forEach((t, pos) => {
    if (!byGroup.has(t.group)) byGroup.set(t.group, []);
    byGroup.get(t.group).push(pos);
  });
  const half = slots / 2;
  for (const [g, positions] of byGroup.entries()) {
    if (positions.length === 2) {
      // Strictly opposite halves (earliest rematch = Final)
      assert.notEqual(
        Math.floor(positions[0] / half),
        Math.floor(positions[1] / half),
        `${label}: Group ${g} (2 teams) must be in opposite halves, got positions ${positions.join(',')}`
      );
    } else if (positions.length === 3) {
      // 1 in one half, 2 in other half; for 16-slot, those 2 must be in opposite quarters (no QF clash)
      const halves = positions.map(p => Math.floor(p / half));
      const h0 = halves.filter(h => h === 0).length;
      const h1 = halves.filter(h => h === 1).length;
      assert.ok((h0 === 1 && h1 === 2) || (h0 === 2 && h1 === 1), `${label}: Group ${g} (3 teams) must split 2+1 across halves`);
      if (slots >= 16) {
        const quarters = positions.map(p => Math.floor(p / 4));
        assert.equal(new Set(quarters).size, 3, `${label}: Group ${g} (3 teams in 16-slot) must occupy 3 distinct quarters (earliest rematch Semifinal)`);
      }
    }
  }
}

const toPlain = v => JSON.parse(JSON.stringify(v));

// ============================================================
// A. Principle 1: Balanced Remainder Distribution (max diff 1)
// ============================================================
assert.deepEqual(toPlain(E.getBalancedGroupSizes(14, 4)), [4, 4, 3, 3], '14 teams / 4 groups must be 4-4-3-3');
assert.deepEqual(toPlain(E.getBalancedGroupSizes(19, 5)), [4, 4, 4, 4, 3], '19 teams / 5 groups must be 4-4-4-4-3');
assert.deepEqual(toPlain(E.getBalancedGroupSizes(22, 6)), [4, 4, 4, 4, 3, 3], '22 teams / 6 groups must be 4-4-4-4-3-3');
assert.deepEqual(toPlain(E.getBalancedGroupSizes(26, 8)), [4, 4, 3, 3, 3, 3, 3, 3], '26 teams / 8 groups must be 4-4-3-3-3-3-3-3');

// Manual imbalance 5-3-3-3 must fail Engine.validateFormat with group_unbalanced error
{
  const unbalancedDiv = {
    stageType: 'two_stage',
    groupCount: 4,
    slots: 8,
    teams: [
      ...Array.from({ length: 5 }, (_, i) => ({ id: 'a' + i, name: 'A' + i, group: 'A' })),
      ...Array.from({ length: 3 }, (_, i) => ({ id: 'b' + i, name: 'B' + i, group: 'B' })),
      ...Array.from({ length: 3 }, (_, i) => ({ id: 'c' + i, name: 'C' + i, group: 'C' })),
      ...Array.from({ length: 3 }, (_, i) => ({ id: 'd' + i, name: 'D' + i, group: 'D' }))
    ]
  };
  const issues = E.validateFormat(unbalancedDiv);
  const unbal = issues.find(i => i.type === 'group_unbalanced');
  assert.ok(unbal && unbal.level === 'error', '5-3-3-3 must trigger group_unbalanced error');
  assert.match(unbal.suggestion, /4-4-3-3/, 'Suggestion must specify balanced 4-4-3-3');
}

// ============================================================
// B. Principle 3: Seeded draw places top seeds into smaller groups
// ============================================================
{
  const teams14 = Array.from({ length: 14 }, (_, i) => ({ id: 't' + (i + 1), name: 'Đội ' + (i + 1), group: '' }));
  const dist = E.distributeTeamsBalanced(teams14, 4, {
    drawMode: 'seeded_smaller_groups',
    seeds: ['t1', 't2', 't3', 't4']
  });
  assert.deepEqual(toPlain(dist.sizes), [4, 4, 3, 3], 'Seeded draw must preserve 4-4-3-3 balance');
  const g1 = dist.assignments.get('t1');
  const g2 = dist.assignments.get('t2');
  const sizeOf = g => dist.groups.find(x => x.name === g).size;
  assert.equal(sizeOf(g1), 3, 'Top seed #1 must be placed in a smaller 3-team group');
  assert.equal(sizeOf(g2), 3, 'Top seed #2 must be placed in a smaller 3-team group');
  assert.notEqual(g1, g2, 'Top seeds #1 and #2 must be in different groups');
}

// ============================================================
// C. Recommended Group Plans Matrix across ALL N ranges
// ============================================================
{
  // 9-11
  const p10 = E.getRecommendedGroupPlans(10);
  assert.ok(p10.qf.some(p => p.groupCount === 3 && p.slots === 8 && p.wildcardCount === 2 && p.wildcardRank === 3));
  assert.ok(p10.qf.some(p => p.groupCount === 2 && p.slots === 8));
  assert.equal(p10.r16.length, 0);
  assert.match(p10.r16Note, /Không khuyến khích/);

  // 12-15
  const p14 = E.getRecommendedGroupPlans(14);
  assert.ok(p14.qf.some(p => p.groupCount === 4 && p.slots === 8 && p.sizePattern === '4-4-3-3'));
  assert.equal(p14.r16.length, 0);

  // 16-19
  const p18 = E.getRecommendedGroupPlans(18);
  assert.ok(p18.qf.some(p => p.groupCount === 4 && p.slots === 8));
  assert.ok(p18.qf.some(p => p.groupCount === 5 && p.slots === 8 && p.wildcardCount === 3));
  assert.ok(p18.r16.some(p => p.groupCount === 6 && p.slots === 16 && p.wildcardCount === 4));

  // 20-23
  const p21 = E.getRecommendedGroupPlans(21);
  assert.ok(p21.qf.some(p => p.groupCount === 5 && p.slots === 8 && p.wildcardCount === 3));
  assert.ok(p21.qf.some(p => p.groupCount === 6 && p.slots === 8 && p.wildcardCount === 2));
  assert.ok(p21.r16.some(p => p.groupCount === 6 && p.slots === 16 && p.wildcardCount === 4));
  assert.ok(p21.r16.some(p => p.groupCount === 7 && p.slots === 16 && p.wildcardCount === 2));

  // 24-27
  const p26 = E.getRecommendedGroupPlans(26);
  assert.ok(p26.qf.some(p => p.groupCount === 6 && p.slots === 8 && p.wildcardCount === 2));
  assert.ok(p26.qf.some(p => p.groupCount === 8 && p.slots === 8 && p.wildcardCount === 0));
  assert.ok(p26.r16.some(p => p.groupCount === 8 && p.slots === 16 && p.wildcardCount === 0));
  assert.ok(p26.playInPlans.some(pi => pi.targetCount === 24 && pi.matches === 2 && pi.participants === 4), '26 teams must suggest Play-in 4 teams / 2 matches -> 24 teams');

  // 28-32
  const p30 = E.getRecommendedGroupPlans(30);
  assert.ok(p30.qf.some(p => p.groupCount === 8 && p.slots === 8 && p.sizePattern === '4-4-4-4-4-4-3-3'));
  assert.ok(p30.r16.some(p => p.groupCount === 8 && p.slots === 16));
}

// ============================================================
// D. Principle 2: Wildcard ranking drops results vs last-placed team(s) of larger groups
// ============================================================
{
  // 5 groups of 4-4-4-4-3 (= 19 teams), 8 slots (5 group winners + 3 best runners-up)
  const div19 = {
    sport: 'basketball_3x3',
    mode: 'group',
    groupCount: 5,
    slots: 8,
    rankBy: 'match_wins',
    tieBreak1: 'h2h',
    tieBreak2: 'point_diff',
    tieBreak3: 'points_scored',
    teams: [
      { id: 'A1', name: 'A1', group: 'A' }, { id: 'A2', name: 'A2', group: 'A' }, { id: 'A3', name: 'A3', group: 'A' }, { id: 'A4', name: 'A4', group: 'A' },
      { id: 'B1', name: 'B1', group: 'B' }, { id: 'B2', name: 'B2', group: 'B' }, { id: 'B3', name: 'B3', group: 'B' }, { id: 'B4', name: 'B4', group: 'B' },
      { id: 'C1', name: 'C1', group: 'C' }, { id: 'C2', name: 'C2', group: 'C' }, { id: 'C3', name: 'C3', group: 'C' }, { id: 'C4', name: 'C4', group: 'C' },
      { id: 'D1', name: 'D1', group: 'D' }, { id: 'D2', name: 'D2', group: 'D' }, { id: 'D3', name: 'D3', group: 'D' }, { id: 'D4', name: 'D4', group: 'D' },
      { id: 'E1', name: 'E1', group: 'E' }, { id: 'E2', name: 'E2', group: 'E' }, { id: 'E3', name: 'E3', group: 'E' }
    ],
    matches: [
      { id: 'ma1', stage: 'group', group: 'A', a: 'A1', b: 'A2', score: [21, 10] },
      { id: 'ma2', stage: 'group', group: 'A', a: 'A1', b: 'A3', score: [21, 12] },
      { id: 'ma3', stage: 'group', group: 'A', a: 'A1', b: 'A4', score: [21, 5] },
      { id: 'ma4', stage: 'group', group: 'A', a: 'A2', b: 'A3', score: [18, 17] },
      { id: 'ma5', stage: 'group', group: 'A', a: 'A2', b: 'A4', score: [21, 0] },
      { id: 'ma6', stage: 'group', group: 'A', a: 'A3', b: 'A4', score: [21, 8] },
      { id: 'mb1', stage: 'group', group: 'B', a: 'B1', b: 'B2', score: [21, 19] },
      { id: 'mb2', stage: 'group', group: 'B', a: 'B1', b: 'B3', score: [21, 10] },
      { id: 'mb3', stage: 'group', group: 'B', a: 'B1', b: 'B4', score: [21, 6] },
      { id: 'mb4', stage: 'group', group: 'B', a: 'B2', b: 'B3', score: [21, 12] },
      { id: 'mb5', stage: 'group', group: 'B', a: 'B2', b: 'B4', score: [21, 5] },
      { id: 'mb6', stage: 'group', group: 'B', a: 'B3', b: 'B4', score: [21, 10] },
      { id: 'mc1', stage: 'group', group: 'C', a: 'C1', b: 'C2', score: [21, 18] },
      { id: 'mc2', stage: 'group', group: 'C', a: 'C1', b: 'C3', score: [21, 10] },
      { id: 'mc3', stage: 'group', group: 'C', a: 'C1', b: 'C4', score: [21, 7] },
      { id: 'mc4', stage: 'group', group: 'C', a: 'C2', b: 'C3', score: [21, 14] },
      { id: 'mc5', stage: 'group', group: 'C', a: 'C2', b: 'C4', score: [21, 4] },
      { id: 'mc6', stage: 'group', group: 'C', a: 'C3', b: 'C4', score: [21, 9] },
      { id: 'md1', stage: 'group', group: 'D', a: 'D1', b: 'D2', score: [21, 8] },
      { id: 'md2', stage: 'group', group: 'D', a: 'D1', b: 'D3', score: [21, 10] },
      { id: 'md3', stage: 'group', group: 'D', a: 'D1', b: 'D4', score: [21, 5] },
      { id: 'md4', stage: 'group', group: 'D', a: 'D2', b: 'D3', score: [15, 14] },
      { id: 'md5', stage: 'group', group: 'D', a: 'D2', b: 'D4', score: [21, 0] },
      { id: 'md6', stage: 'group', group: 'D', a: 'D3', b: 'D4', score: [21, 9] },
      { id: 'me1', stage: 'group', group: 'E', a: 'E1', b: 'E2', score: [21, 18] },
      { id: 'me2', stage: 'group', group: 'E', a: 'E1', b: 'E3', score: [21, 10] },
      { id: 'me3', stage: 'group', group: 'E', a: 'E2', b: 'E3', score: [21, 10] }
    ]
  };
  const rows = E.standings(div19);
  const wc = E.wildcardStandings(div19, rows, 2);
  assert.equal(wc.length, 5, 'Must evaluate all 5 group runners-up');
  assert.ok(wc.every(w => w.played === 2), 'Every wildcard candidate must be normalized to exactly 2 matches');
  assert.equal(wc[0].id, 'E2', 'E2 (+8) must be #1 wildcard after dropping bottom teams of 4-team groups');
  assert.equal(wc[1].id, 'B2', 'B2 (+7) must be #2 wildcard');
  assert.equal(wc[2].id, 'C2', 'C2 (+4) must be #3 wildcard');
  assert.equal(wc[3].id, 'A2', 'A2 (-10 after dropping 21-0 vs A4) must drop to #4 and miss wildcard');
  assert.equal(wc[3].normalized, true);
  assert.deepEqual(toPlain(wc[3].droppedTeams), ['A4']);

  const proposal = E.pairings(div19, rows);
  assert.equal(proposal.wildcardNormalized, true);
  assert.deepEqual(toPlain(proposal.wildcards.map(w => w.id)), ['E2', 'B2', 'C2']);
  assertBracketSeparation(proposal.pairs, 8, '5 groups -> 8 slots (wildcard)');
}

// ============================================================
// E. Principle 4: Opposite-half KO separation across ALL group/slot combos
// ============================================================
const combos = [
  { name: '3 groups -> 8 slots', groups: ['A', 'B', 'C'], perGroup: 4, slots: 8 },
  { name: '4 groups -> 8 slots', groups: ['A', 'B', 'C', 'D'], perGroup: 4, slots: 8 },
  { name: '5 groups -> 8 slots', groups: ['A', 'B', 'C', 'D', 'E'], perGroup: 4, slots: 8 },
  { name: '6 groups -> 8 slots', groups: ['A', 'B', 'C', 'D', 'E', 'F'], perGroup: 4, slots: 8 },
  { name: '8 groups -> 8 slots', groups: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], perGroup: 4, slots: 8 },
  { name: '6 groups -> 16 slots', groups: ['A', 'B', 'C', 'D', 'E', 'F'], perGroup: 4, slots: 16 },
  { name: '7 groups -> 16 slots', groups: ['A', 'B', 'C', 'D', 'E', 'F', 'G'], perGroup: 3, slots: 16 },
  { name: '8 groups -> 16 slots', groups: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], perGroup: 4, slots: 16 },
  { name: '16 groups -> 16 slots', groups: Array.from({ length: 16 }, (_, i) => String.fromCharCode(65 + i)), perGroup: 3, slots: 16 }
];

for (const c of combos) {
  const teams = c.groups.flatMap((g, gi) =>
    Array.from({ length: c.perGroup }, (_, r) => ({
      id: `${g}${r + 1}`,
      name: `${g}${r + 1}`,
      group: g,
      played: c.perGroup - 1,
      w: c.perGroup - 1 - r,
      l: r,
      pts: (c.perGroup - 1 - r) * 2 + r,
      pf: 60 - r * 10 - gi,
      pa: 30 + r * 5,
      diff: 30 - r * 15 - gi,
      avgPf: 20 - r * 3 - gi * 0.1
    }))
  );
  const rows = [...teams].sort((a, b) => b.w - a.w || b.diff - a.diff);
  const div = { mode: 'group', groupCount: c.groups.length, slots: c.slots, teams, matches: [] };
  const p = E.pairings(div, rows);
  assert.equal(p.conflicts.length, 0, `${c.name}: must have 0 Round-1 same-group conflicts`);
  assertBracketSeparation(p.pairs, c.slots, c.name);
}

// ============================================================
// F. Mode 4 (Play-in) + UI + All Modes E2E in app.js VM
// ============================================================
const nodes = new Map();
const node = s => {
  if (!nodes.has(s)) nodes.set(s, {
    value: '', style: {}, innerHTML: '', textContent: '', checked: true, open: false,
    showModal() { this.open = true; }, close() { this.open = false; },
    insertAdjacentHTML(_, v) { this.innerHTML = v + this.innerHTML; }
  });
  return nodes.get(s);
};
const appCtx = vm.createContext({
  console: { log() {}, error: console.error, warn: console.warn },
  URL, Date, JSON, Promise,
  crypto: require('node:crypto').webcrypto,
  TextEncoder, TextDecoder,
  setTimeout: () => 0,
  confirm: () => true,
  location: { href: 'https://dtr.test/', origin: 'https://dtr.test', pathname: '/', hash: '' },
  history: { pushState() {}, replaceState() {} },
  localStorage: { getItem() { return null; }, setItem() {} },
  sessionStorage: { getItem() { return null; } },
  window: { addEventListener() {} },
  document: { querySelector: node, querySelectorAll: () => [] },
  fetch: async () => ({ ok: true, json: async () => ({}) })
});
vm.runInContext(fs.readFileSync('public/engine.js', 'utf8'), appCtx);
vm.runInContext(fs.readFileSync('public/app.js', 'utf8').replace('const TEST_MODE=true', 'const TEST_MODE=false').replace(/bootCloud\(\);\s*$/, ''), appCtx);

const runApp = code => vm.runInContext(code, appCtx);

runApp(`
  state = {
    title: 'Giải 26 Đội Test Play-in',
    sport: 'basketball_5x5',
    divisions: [{
      id: 'div-26',
      name: 'Nam 5x5',
      sport: 'basketball_5x5',
      date: '2026-11-30',
      stageType: 'two_stage',
      format: 'two_stage_group',
      groupFormat: 'round_robin',
      groupCount: 6,
      slots: 8,
      mode: 'group',
      teams: Array.from({ length: 26 }, (_, i) => ({ id: 't' + (i + 1), name: 'Team ' + (i + 1), group: '' })),
      matches: []
    }]
  };
  selected = 'div-26';
  isOwner = true;
  ownerAuthorized = true;
  cloudReady = true;
  cloudLoading = false;
  tournamentId = 'g-playin-test';
  go('groups');
`);

const groupsHtml26 = node('#content').innerHTML;
assert.match(groupsHtml26, /Phương án chia bảng/);
assert.match(groupsHtml26, /Vòng Sơ loại/);
assert.match(groupsHtml26, /6 bảng \(5-5-4-4-4-4\)/);
assert.match(groupsHtml26, /8 bảng \(4-4-3-3-3-3-3-3\)/);
assert.doesNotMatch(groupsHtml26, /hòa/, 'groups HTML must not contain hòa');
assert.doesNotMatch(groupsHtml26, /[⚔️🔥🏆🥉👑♜📢]/, 'groups HTML must not contain forbidden emojis');

runApp(`startPlayInRound(24, 'lowest_seeds', 6, 8)`);
assert.equal(runApp(`getPlayInMatches(d()).length`), 2, '26->24 must create exactly 2 Play-in matches');
runApp(`createFixtures()`);
assert.equal(runApp(`d().matches.filter(m => m.stage === 'group').length`), 0, 'Must not generate group fixtures before Play-in completes');

runApp(`
  d().matches.filter(m => m.stage === 'playin').forEach(m => { m.score = [72, 60]; });
  completePlayInAndDraw(6, 8);
`);
assert.equal(runApp(`getActiveTeams(d()).length`), 24, 'After Play-in, exactly 24 active teams remain');
assert.equal(runApp(`d().teams.filter(t => t.playInEliminated).length`), 2, 'Exactly 2 losers marked playInEliminated');
assert.deepEqual(
  toPlain(runApp(`Engine.groups(d()).map(g => getActiveTeams(d()).filter(t => t.group === g).length)`)),
  [4, 4, 4, 4, 4, 4],
  '24 remaining teams must be split evenly into 6 groups of 4'
);

runApp(`createFixtures()`);
assert.equal(runApp(`d().matches.filter(m => m.stage === 'playin').length`), 2);
assert.equal(runApp(`d().matches.filter(m => m.stage === 'group').length`), 36, '6 groups of 4 = 36 group matches');

runApp(`
  d().matches.filter(m => m.stage === 'group').forEach((m, idx) => {
    m.score = [70 + (idx % 15), 55 + (idx % 10)];
  });
  go('results');
`);
const resultsHtml26 = node('#content').innerHTML;
assert.match(resultsHtml26, /Bảng xét Vé vớt \(Wildcard\)/, 'Results page must display Wildcard table for 6 groups -> 8 slots');
assert.match(resultsHtml26, /Kết quả Vòng Sơ loại \(Play-in\)/, 'Results page must display Play-in match results');

const qfPairs26 = runApp(`Engine.pairings(d(), Engine.standings(d())).pairs`);
assertBracketSeparation(qfPairs26, 8, 'E2E 26->24 Play-in -> 6x4 -> 8 QF');

runApp(`
  d().matches = [];
  d().groupFormat = 'single_elim';
  go('groups');
`);
assert.match(node('#content').innerHTML, /Phương án chia bảng/, 'Single Elim group stage must also include Group Division Planner');
runApp(`
  d().groupFormat = 'double_elim';
  go('groups');
`);
assert.match(node('#content').innerHTML, /Phương án chia bảng/, 'Double Elim group stage must also include Group Division Planner');

// ============================================================
// G. Full Scale Test: Sweep N = 9..100 teams + 100-team E2E + Clutter Guard
// ============================================================
{
  // Play-in clutter check: N=26 has ONLY 1 practical Play-in option (2 matches -> 24, NOT 6 matches -> 20)
  const p26 = E.getRecommendedGroupPlans(26);
  assert.equal(p26.playInPlans.length, 1, 'N=26 must show only 1 nearest Play-in option (no 6-match clutter)');
  assert.equal(p26.playInPlans[0].targetCount, 24);
  assert.equal(p26.playInPlans[0].matches, 2);
  // Even milestones must hide Play-in completely
  for (const evenN of [12, 16, 20, 24, 32, 48, 64, 80, 96, 100]) {
    assert.equal(E.getRecommendedGroupPlans(evenN).playInPlans.length, 0, `N=${evenN} already divides evenly so Play-in must be hidden`);
  }

  // Sweep EVERY single team count N = 9..100
  for (let n = 9; n <= 100; n++) {
    const rec = E.getRecommendedGroupPlans(n);
    const allPlans = [...rec.qf, ...rec.r16, ...(rec.r32 || [])];
    assert.ok(allPlans.length >= 1, `N=${n}: must provide at least 1 recommended plan`);
    const primary = allPlans.find(p => p.recommended) || allPlans[0];
    assert.ok(primary.groupCount >= 2 && primary.groupCount <= 26, `N=${n}: groupCount ${primary.groupCount} out of A-Z range`);
    assert.ok(primary.minGroupSize >= 3 && primary.maxGroupSize <= 5, `N=${n}: primary plan ${primary.groupCount}g (${primary.sizePattern}) violates 3-5 teams/group rule`);
    assert.ok(primary.maxGroupSize - primary.minGroupSize <= 1, `N=${n}: primary plan violates max-1-diff rule`);

    // Actually distribute n teams & validateFormat -> 0 errors
    const teams = Array.from({ length: n }, (_, i) => ({ id: `t${i + 1}`, name: `Đội ${i + 1}`, group: '' }));
    const dist = E.distributeTeamsBalanced(teams, primary.groupCount, { drawMode: n % 2 ? 'seeded_smaller_groups' : 'random' });
    teams.forEach(t => { t.group = dist.assignments.get(t.id); });
    const div = { id: `d${n}`, name: `N=${n}`, date: '2026-11-30', stageType: 'two_stage', groupCount: primary.groupCount, slots: primary.slots, mode: 'group', teams, matches: [] };
    const errs = E.validateFormat(div).filter(i => i.level === 'error');
    assert.equal(errs.length, 0, `N=${n}: unexpected validation error ${JSON.stringify(errs)}`);
  }

  // Full 100-team E2E (25 groups x 4 teams = 150 group matches -> 25 Nhất + 7 Nhì tốt nhất = 32 teams Vòng 1/16)
  runApp(`
    state = {
      version: 2,
      title: 'Giải Quy Mô 100 Đội',
      sport: 'basketball_3x3',
      divisions: [{
        id: 'div-100',
        name: 'Nam Open 100',
        date: '2026-11-30',
        stageType: 'two_stage',
        format: 'two_stage_group',
        groupFormat: 'round_robin',
        groupCount: 25,
        slots: 32,
        mode: 'group',
        teams: Array.from({ length: 100 }, (_, i) => ({ id: 't' + (i + 1), name: 'CLB ' + (i + 1), group: '' })),
        matches: []
      }]
    };
    selected = 'div-100';
    go('groups');
  `);
  const html100 = node('#content').innerHTML;
  assert.match(html100, /25×4 đội/, '100-team UI must show compact 25×4 đội pattern');
  assert.match(html100, /Vòng 1\/16/, '100-team UI must show Vòng 1/16 (32-slot) plan');
  assert.doesNotMatch(html100, /Tạo \d+ trận Sơ loại/, '100 teams divides evenly (25x4) so no Play-in clutter');
  assert.doesNotMatch(html100, /Lưu cấu hình/, 'Redundant Lưu cấu hình button must be removed');
  assert.doesNotMatch(html100, /hòa/, '100-team groups HTML must not contain hòa');

  runApp(`drawGroups(); createFixtures();`);
  assert.equal(runApp(`Engine.groups(d()).length`), 25, '100 teams must be divided into 25 groups (A..Y)');
  assert.equal(runApp(`d().matches.filter(m => m.stage === 'group').length`), 150, '25 groups x 6 matches = 150 group matches');
  runApp(`
    d().matches.filter(m => m.stage === 'group').forEach((m, idx) => {
      m.score = [21, 8 + (idx % 12)];
    });
  `);
  const proposal100 = runApp(`Engine.pairings(d(), Engine.standings(d()))`);
  assert.equal(proposal100.picked.length, 32);
  assert.equal(proposal100.wildcards.length, 7);
  assert.equal(proposal100.conflicts.length, 0);
  assertBracketSeparation(proposal100.pairs, 32, '100 teams (25x4 -> 32 Vòng 1/16)');

  // Preview bracket for 32 slots (Vòng 1/16)
  runApp(`go('bracket')`);
  const bracket32Html = node('#content').innerHTML;
  assert.match(bracket32Html, /Vòng 1\/16/, '32-slot preview bracket must display Vòng 1/16');
  assert.match(bracket32Html, /Vòng 1\/8/, '32-slot preview bracket must display Vòng 1/8');
  assert.match(bracket32Html, /Tứ kết/, '32-slot preview bracket must display Tứ kết');
  assert.match(bracket32Html, /Chung kết/, '32-slot preview bracket must display Chung kết');

  // Uneven 85-team wildcard check (20 groups: 5x5 + 15x4 -> all 20 runners-up normalized to 3 matches!)
  const teams85 = Array.from({ length: 85 }, (_, i) => ({ id: 'u' + (i + 1), name: 'U' + (i + 1), group: '' }));
  const dist85 = E.distributeTeamsBalanced(teams85, 20, { drawMode: 'seeded_smaller_groups', seeds: teams85.map(t => t.id) });
  teams85.forEach(t => { t.group = dist85.assignments.get(t.id); });
  const div85 = { id: 'd85', name: '85 đội', date: '2026-11-30', sport: 'basketball_5x5', groupCount: 20, slots: 32, mode: 'group', teams: teams85, matches: [] };
  div85.matches = E.fixtures(div85);
  assert.equal(div85.matches.length, 5 * 10 + 15 * 6, '85 teams (5x5 + 15x4) = 140 group matches');
  div85.matches.forEach((m, idx) => { m.score = [80, 60 + (idx % 18)]; });
  const rows85 = E.standings(div85);
  const wc85 = E.wildcardStandings(div85, rows85, 2);
  assert.equal(wc85.length, 20);
  assert.ok(wc85.every(w => w.played === 3), 'All 20 runners-up in 85-team uneven [5x5 + 15x4] must normalize to 3 matches');
  const p85 = E.pairings(div85, rows85);
  assertBracketSeparation(p85.pairs, 32, '85 teams (20g -> 32 Vòng 1/16)');

  // 98-team Play-in -> 96 teams (24 groups x 4 -> 32 Vòng 1/16)
  const p98 = E.getRecommendedGroupPlans(98);
  assert.equal(p98.playInPlans.length, 1);
  assert.equal(p98.playInPlans[0].targetCount, 96);
  assert.equal(p98.playInPlans[0].matches, 2);
}

console.log('PASS: All 4 group-division modes, full N=9..100 sweep (including 100-team 25x4 -> Vòng 1/16), 4 technical principles, Play-in, and clutter-free UI verified!');


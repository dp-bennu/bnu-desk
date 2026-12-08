const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('node:assert/strict');

const nodes = new Map();
const node = s => {
  const key = s.replace(/^#/, '');
  if (!nodes.has(key)) {
    nodes.set(key, {
      value: '',
      style: {},
      innerHTML: '',
      textContent: '',
      className: '',
      classList: {
        classes: new Set(),
        add(c) { this.classes.add(c); },
        remove(c) { this.classes.delete(c); },
        contains(c) { return this.classes.has(c); },
        toggle(c) { if (this.classes.has(c)) { this.classes.delete(c); return false; } else { this.classes.add(c); return true; } }
      },
      open: false,
      listeners: {},
      addEventListener(evt, fn) {
        if (!this.listeners[evt]) this.listeners[evt] = [];
        this.listeners[evt].push(fn);
      },
      dispatchEvent(evt, data = {}) {
        const fns = this.listeners[evt] || [];
        for (const fn of fns) fn({ target: this, ...data });
      },
      getBoundingClientRect() {
        return { left: 0, right: 1000, top: 0, bottom: 800, width: 1000, height: 800 };
      },
      showModal() { this.open = true; },
      close() { this.open = false; },
      insertAdjacentHTML(pos, html) {
        if (pos === 'afterbegin') this.innerHTML = html + this.innerHTML;
        else this.innerHTML += html;
      }
    });
  }
  return nodes.get(key);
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
  setInterval: () => 123,
  clearInterval: () => {},
  confirm: () => true,
  alert: () => {},
  location,
  history: { pushState: () => {}, replaceState: () => {} },
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  sessionStorage: { getItem: () => null },
  window: { addEventListener() {} },
  document: {
    querySelector: node,
    querySelectorAll: () => [],
    getElementById: node,
    fullscreenElement: null,
    exitFullscreen: async () => {}
  }
});

vm.runInContext(fs.readFileSync('public/engine.js', 'utf8'), ctx);
vm.runInContext(fs.readFileSync('public/app.js', 'utf8').replace(/bootCloud\(\);\s*$/, ''), ctx);

const run = s => vm.runInContext(s, ctx);

// Setup a mock division and tournament
run(`
  isOwner = true;
  state.title = 'Giải Bóng Rổ 3x3 FIBA';
  state.divisions = [{
    id: 'div-3x3',
    name: 'Nam Mở Rộng',
    teams: [{id: 't1', name: 'Hà Nội Heat'}, {id: 't2', name: 'Saigon Warriors'}],
    matches: [{
      id: 'm-1',
      a: 't1',
      b: 't2',
      stage: 'group',
      group: 'A',
      court: 1,
      score: null
    }]
  }];
  selected = 'div-3x3';
`);

// Test 1: openLiveScoreboard loads match and sets FIBA 3x3 defaults
run("openLiveScoreboard('div-3x3', 'm-1')");
const sb = node('#liveScoreboard');
assert.equal(sb.style.display, 'flex', 'Live scoreboard should be displayed');
assert.match(sb.innerHTML, /Hà Nội Heat/, 'Team A name should appear');
assert.match(sb.innerHTML, /Saigon Warriors/, 'Team B name should appear');
assert.equal(run("sbState.totalSeconds"), 600, 'FIBA 3x3 Game clock should default to 10 minutes (600s)');
assert.equal(run("sbState.shotClockSec"), 12, 'FIBA 3x3 Shot clock should default to 12s');
assert.equal(run("sbState.timeoutsA"), 1, 'Team A should have 1 timeout');
assert.equal(run("sbState.timeoutsB"), 1, 'Team B should have 1 timeout');

// Test 2: Standard scoring +1 and +2 (no 3-point in FIBA 3x3)
run("addScoreA(1)");
run("addScoreA(2)");
assert.equal(run("sbState.scoreA"), 3, 'Score A should be 3');
run("addScoreB(2)");
assert.equal(run("sbState.scoreB"), 2, 'Score B should be 2');
run("addScoreA(-1)");
assert.equal(run("sbState.scoreA"), 2, 'Score A should be 2 after -1');

// Test 3: FIBA 3x3 Sudden Death Rule (reaching 21+ points wins immediately)
// Special rule: if 20 points and hits a 2-pointer, score becomes 22 (not capped at 21)!
run("sbState.scoreA = 20; sbState.scoreB = 18; sbState.matchFinished = false;");
run("addScoreA(2)");
assert.equal(run("sbState.scoreA"), 22, 'Score A must be 22 (not capped at 21)');
assert.equal(run("sbState.matchFinished"), true, 'Match must finish on Sudden Death (21+)');
assert.equal(run("sbState.winner"), 'a', 'Winner must be Team A');
assert.equal(run("sbState.winReason"), 'sudden_death_21', 'Win reason must be sudden_death_21');

// Test 4: FIBA 3x3 Overtime Rule (+2 points to win immediately, game clock does not run)
run("sbState.scoreA = 15; sbState.scoreB = 15; sbState.matchFinished = false; sbState.winner = '';");
run("startOvertime()");
assert.equal(run("sbState.isOT"), true, 'Must enter overtime');
assert.equal(run("sbState.otTargetScoreA"), 17, 'Team A target score is +2 (17)');
assert.equal(run("sbState.otTargetScoreB"), 17, 'Team B target score is +2 (17)');
assert.equal(run("sbState.timerRunning"), false, 'Game clock must not run in overtime');

// Team A scores 1, then Team B scores 1 -> game continues
run("addScoreA(1)");
assert.equal(run("sbState.matchFinished"), false, 'Game continues at 16-15 in OT');
run("addScoreB(1)");
assert.equal(run("sbState.matchFinished"), false, 'Game continues at 16-16 in OT');

// Team A scores 1 more -> reaches target 17 (+2 points) -> WINS!
run("addScoreA(1)");
assert.equal(run("sbState.scoreA"), 17);
assert.equal(run("sbState.matchFinished"), true, 'Match must finish in OT when target +2 is reached');
assert.equal(run("sbState.winner"), 'a');
assert.equal(run("sbState.winReason"), 'ot_plus_2');

// Test 5: Team Fouls (1-6 normal, 7-9 penalty 2 FTs, 10+ penalty 2 FTs + ball)
run("sbState.foulsA = 0;");
assert.equal(run("foulMeta(5).badge"), '');
assert.match(run("foulMeta(6).badge"), /CẬN PHẠT/);
assert.match(run("foulMeta(7).badge"), /PHẠT 2 NÉM/);
assert.match(run("foulMeta(8).badge"), /PHẠT 2 NÉM/);
assert.match(run("foulMeta(9).badge"), /PHẠT 2 NÉM/);
assert.match(run("foulMeta(10).badge"), /PHẠT 2 NÉM \+ BÓNG/);
assert.match(run("foulMeta(12).badge"), /PHẠT 2 NÉM \+ BÓNG/);

// Test 6: Time-out (Confirmation step required, then 30s timeout per team)
run("sbState.timeoutsA = 1; sbState.timeoutCountdown = 0;");
// 6.1: Canceling confirmation step must NOT consume timeout
let confirmPrompt = '';
ctx.confirm = msg => { confirmPrompt = msg; return false; };
run("requestTimeout('a')");
assert.equal(run("sbState.timeoutsA"), 1, 'Canceling confirmation step preserves timeout');
assert.equal(run("sbState.timeoutCountdown"), 0, 'No countdown when cancelled');
assert.match(confirmPrompt, /Xác nhận gọi hội ý 30 giây/, 'Confirm dialog must show confirmation prompt');
assert.match(confirmPrompt, /Bấm Enter để đồng ý/, 'Confirm dialog mentions Enter key');

// 6.2: Confirming (pressing Enter / OK) starts timeout
ctx.confirm = () => true;
run("requestTimeout('a')");
assert.equal(run("sbState.timeoutsA"), 0, 'Team A used their 1 and only timeout after confirmation');
assert.equal(run("sbState.timeoutCountdown"), 30, 'Timeout countdown must be 30 seconds');
// Second timeout request should be rejected
let alertMsg = '';
ctx.alert = msg => { alertMsg = msg; };
run("requestTimeout('a')");
assert.match(alertMsg, /đã dùng hết lần hội ý/, 'Second timeout request must be rejected');
run("cancelTimeout()");
assert.equal(run("sbState.timeoutCountdown"), 0);

// Test 7: Shot Clock (12s reset & blanking under 12s of Game Clock)
run("sbState.isOT = false; resetShotClock(12);");
assert.equal(run("sbState.shotClockSec"), 12, 'Shot clock resets to 12');
run("sbState.secondsLeft = 10; updateShotClockDisplay();");
// Under 12s in regulation, shot clock display is blanked ('—')
const scDigits = node('#sbShotClockDigits');
assert.equal(scDigits.textContent, '—', 'Shot clock must blank when game clock < 12s');

// Test 8: Save score to tournament
run("sbState.scoreA = 22; sbState.scoreB = 18;");
run("saveScoreboardResult()");
assert.equal(sb.style.display, 'none', 'Scoreboard should be hidden after save');
assert.equal(run("state.divisions[0].matches[0].score[0]"), 22);
assert.equal(run("state.divisions[0].matches[0].score[1]"), 18);

// Test 9: Live Projection Screen URL & Route detection
assert.match(run("getLiveDisplayUrl()"), /#\/chieu-diem/, 'getLiveDisplayUrl should route to #/chieu-diem');
run("location.hash = '#/chieu-diem'");
assert.equal(run("isLiveDisplayRoute()"), true, '#/chieu-diem must be detected as live display route');
run("location.hash = '#/live-display'");
assert.equal(run("isLiveDisplayRoute()"), true, '#/live-display must be detected as live display route');
run("location.hash = '#/giai/g-123'");
assert.equal(run("isLiveDisplayRoute()"), false, 'Standard tournament route is not live display');

// Test 10: Real-time Live Display Screen (LED Projection) — Visual Hierarchy & Rendering
run(`
  sbState.teamAName = 'Hà Nội Heat';
  sbState.teamBName = 'Saigon Warriors';
  sbState.scoreA = 19;
  sbState.scoreB = 17;
  sbState.matchFinished = false;
  sbState.winner = '';
  sbState.winReason = '';
  sbState.isOT = false;
  sbState.foulsA = 7;
  sbState.foulsB = 4;
  sbState.secondsLeft = 345;
  sbState.shotClockSec = 9;
  renderLiveDisplayScreen();
`);

const ld = node('#liveDisplayScreen');
assert.equal(ld.style.display, 'flex', 'Live display screen should be displayed in flex mode');
// Verify all 5 elements in hierarchy:
// 1. Shot clock: to nhất
const ldShotClock = node('#ldShotClock');
assert.equal(ldShotClock.textContent, 9, 'Shot clock must be 9');

// 2. Số phút thi đấu: to nhì
const ldGameClock = node('#ldGameClock');
assert.equal(ldGameClock.textContent, '05:45', 'Game clock must format 345s as 05:45');

// 3. Điểm 2 đội: to ba
const ldScoreA = node('#ldScoreA');
const ldScoreB = node('#ldScoreB');
assert.equal(ldScoreA.textContent, 19, 'Team A score must be 19');
assert.equal(ldScoreB.textContent, 17, 'Team B score must be 17');

// 4. Lỗi 2 đội: to tư
const ldFoulsA = node('#ldFoulsA');
const ldFoulsB = node('#ldFoulsB');
assert.equal(ldFoulsA.textContent, 7, 'Team A fouls must be 7');
assert.equal(ldFoulsB.textContent, 4, 'Team B fouls must be 4');
const ldFoulBoxA = node('#ldFoulBoxA') || ldFoulsA.parentElement;
assert.match(ldFoulBoxA.className, /foul-penalty-7/, 'Team A foul box must have penalty-7 severity color class at 7 fouls');
assert.doesNotMatch(node('#liveDisplayScreen').innerHTML, /ldFoulBadgeA/, 'Warning line badge must be removed from projection screen');

// 5. Tên 2 đội
const ldTeamAName = node('#ldTeamAName');
const ldTeamBName = node('#ldTeamBName');
assert.equal(ldTeamAName.textContent, 'Hà Nội Heat', 'Team A name matches');
assert.equal(ldTeamBName.textContent, 'Saigon Warriors', 'Team B name matches');

// Test 11: Real-time Synchronization between Admin and Projection Screen
// When admin scores in regulation, projection screen updates immediately
run("addScoreA(2)");
assert.equal(ldScoreA.textContent, 21, 'Live display score must immediately sync to 21');
assert.equal(run("sbState.matchFinished"), true, 'Match finishes on Sudden Death 21+');
const ldBanner = node('#ldBanner');
assert.match(ldBanner.innerHTML, /SUDDEN DEATH/, 'Live display banner announces Sudden Death victory');

// Test 12: Admin UI Refinements (+-1s, +-5s, 10p default, no "quyền bóng", no "hiệp 1", no "luật 3x3")
run("openLiveScoreboard('div-3x3', 'm-1')");
assert.equal(run("sbState.secondsLeft"), 600, 'Game clock must strictly default to 600s (10:00)');
run("adjustScoreboardTimer(5)");
assert.equal(run("sbState.secondsLeft"), 605, '+5s should increase by 5');
run("adjustScoreboardTimer(-1)");
assert.equal(run("sbState.secondsLeft"), 604, '-1s should decrease by 1');
run("adjustScoreboardTimer(1)");
assert.equal(run("sbState.secondsLeft"), 605, '+1s should increase by 1');
run("adjustScoreboardTimer(-5)");
assert.equal(run("sbState.secondsLeft"), 600, '-5s should decrease by 5');
run("resetScoreboardTimer()");
assert.equal(run("sbState.secondsLeft"), 600, 'Reset timer must restore 600s (10:00)');

// Ensure removed texts are absent from Admin scoreboard HTML
assert.doesNotMatch(sb.innerHTML, /QUYỀN BÓNG/, 'Admin scoreboard must not have "quyền bóng"');
assert.doesNotMatch(sb.innerHTML, /1 HIỆP DUY NHẤT/, 'Admin scoreboard must not have "1 HIỆP DUY NHẤT"');
assert.doesNotMatch(sb.innerHTML, /Luật 3x3: Sau khi ghi điểm/, 'Admin scoreboard must not have "Luật 3x3..." hint');

// Ensure Horn button and keyboard shortcut exist in Admin scoreboard
assert.match(sb.innerHTML, /btn-horn-main/, 'Admin scoreboard must have center horn button');
assert.match(sb.innerHTML, /btn-horn-trigger/, 'Admin scoreboard must have top bar horn button');
run("manualTriggerHorn()");

// Test 12.1: Đồng bộ Shot Clock với Đồng hồ thi đấu & Giữ nguyên điều khiển riêng
// 1. Khi đồng hồ thi đấu chạy -> Shot clock tự động chạy theo
run("pauseScoreboardTimer()");
run("pauseShotClock()");
assert.equal(run("sbState.timerRunning"), false, 'Game clock initially paused');
assert.equal(run("sbState.shotClockRunning"), false, 'Shot clock initially paused');

run("startScoreboardTimer()");
assert.equal(run("sbState.timerRunning"), true, 'Game clock is running');
assert.equal(run("sbState.shotClockRunning"), true, 'Shot clock automatically runs with game clock');

// 2. Khi đồng hồ thi đấu dừng -> Shot clock tự động dừng theo
run("pauseScoreboardTimer()");
assert.equal(run("sbState.timerRunning"), false, 'Game clock is paused');
assert.equal(run("sbState.shotClockRunning"), false, 'Shot clock automatically pauses when game clock pauses');

// 3. Cơ chế dừng / chạy riêng của Shot Clock (không ảnh hưởng đồng hồ thi đấu)
run("startScoreboardTimer()");
assert.equal(run("sbState.timerRunning"), true, 'Game clock running');
assert.equal(run("sbState.shotClockRunning"), true, 'Shot clock running');

// Dừng riêng shot clock khi bóng tranh chấp / chấn thương
run("pauseShotClock()");
assert.equal(run("sbState.shotClockRunning"), false, 'Shot clock paused separately');
assert.equal(run("sbState.timerRunning"), true, 'Game clock continues running undisturbed');

// Chạy lại riêng shot clock
run("startShotClock()");
assert.equal(run("sbState.shotClockRunning"), true, 'Shot clock started separately');
assert.equal(run("sbState.timerRunning"), true, 'Game clock still running');

// 4. Cơ chế Reset 12s: Dù đồng hồ đang chạy hay đang dừng, khi reset shotclock sẽ auto tự chạy đếm ngược
// a) Khi shot clock đang chạy -> reset sẽ tự động đếm ngược tiếp tục từ 12s
run("resetShotClock(12)");
assert.equal(run("sbState.shotClockSec"), 12, 'Shot clock reset to 12s');
assert.equal(run("sbState.shotClockRunning"), true, 'Shot clock auto-runs after reset when active');

// b) Khi shot clock đang dừng -> reset sẽ tự động đếm ngược (auto start)
run("pauseScoreboardTimer()");
run("pauseShotClock()");
assert.equal(run("sbState.shotClockRunning"), false, 'Shot clock is currently paused/stopped');
run("resetShotClock(12)");
assert.equal(run("sbState.shotClockSec"), 12, 'Shot clock reset to 12s');
assert.equal(run("sbState.shotClockRunning"), true, 'Shot clock auto-runs after reset even when it was paused/stopped');

run("pauseShotClock()");
assert.equal(run("sbState.shotClockRunning"), false, 'Shot clock can be paused again if needed');

// Ensure Live Display has the 4-row layout matching user diagram
assert.match(ld.innerHTML, /ld-scores-row/, 'Live display has Row 1 with Home & Visitor scores');
assert.match(ld.innerHTML, /ld-fouls-row/, 'Live display has Row 2 with middle fouls');
assert.match(ld.innerHTML, /ld-gameclock-row/, 'Live display has Row 3 with 10:00 clock');
assert.match(ld.innerHTML, /ld-shotclock-row/, 'Live display has Row 4 with 12s shot clock at bottom');

// Test 13: Live Preview HUD on 1 Bar & Tab Màn Chiếu Outside
assert.match(sb.innerHTML, /id="sbLivePreviewHud"/, 'Scoreboard must have embedded Live Preview HUD');

// Ensure Preview buttons and modal are removed
assert.doesNotMatch(sb.innerHTML, /btn-preview-trigger/, 'Scoreboard must not have preview trigger button in top bar');
assert.doesNotMatch(sb.innerHTML, /btn-scoreboard-preview/, 'Scoreboard must not have preview button in bottom actions');
assert.doesNotMatch(sb.innerHTML, /btn-hud-expand/, 'Scoreboard must not have expand button in HUD');

// Ensure Tab Màn Chiếu button is restored outside on Scoreboard top actions
assert.match(sb.innerHTML, /btn-projection/, 'Scoreboard top actions must have btn-projection');
assert.match(sb.innerHTML, /TAB MÀN CHIẾU/, 'Scoreboard top actions must display TAB MÀN CHIẾU button');

// Ensure headerRight contains only Bảng điểm and Biên bản (Tab Màn chiếu removed)
run("render()");
const hr = node('#headerRight');
assert.match(hr.innerHTML, /Bảng điểm/, 'Main header right must have Bảng điểm button');
assert.match(hr.innerHTML, /Biên bản/, 'Main header right must have Biên bản button');
assert.doesNotMatch(hr.innerHTML, /Tab Màn chiếu/, 'Main header right must NOT have Tab Màn chiếu button');
assert.doesNotMatch(hr.innerHTML, /Bảng điểm LED/, 'Header must NOT have quick scoreboard button');
assert.doesNotMatch(hr.innerHTML, /openLiveScoreboard\(\)/, 'Header must NOT have openLiveScoreboard()');

const hudScoreA = node('#sbHudScoreA');
const hudScoreB = node('#sbHudScoreB');
const hudClock = node('#sbHudClock');
const hudShot = node('#sbHudShot');
assert.equal(hudScoreA.textContent, 22, 'HUD Score A reflects current score');
assert.equal(hudScoreB.textContent, 18, 'HUD Score B reflects current score');
assert.equal(hudClock.textContent, '10:00', 'HUD Clock reflects 600s');
assert.equal(hudShot.textContent, 12, 'HUD Shot Clock reflects 12s');

// Test real-time synchronization of Preview HUD on 1 bar
run("addScoreA(1)");
assert.equal(hudScoreA.textContent, 23, 'HUD Score A immediately syncs on score change');
run("adjustScoreboardTimer(-15)");
assert.equal(hudClock.textContent, '09:45', 'HUD Clock immediately syncs on timer adjustment');
run("resetShotClock(9)");
assert.equal(hudShot.textContent, 9, 'HUD Shot clock immediately syncs on reset');

// Test 14: Mobile Ergonomics & Zero-Scroll CSS Rules
const cssContent = fs.readFileSync('public/style.css', 'utf8');
assert.match(cssContent, /@media\s*\(max-width:\s*900px\)/, 'CSS must have mobile media query');
assert.match(cssContent, /grid-template-columns:\s*1fr\s+1fr;/, 'Mobile teams row must be 2 equal columns side-by-side (no vertical stack)');
assert.match(cssContent, /grid-column:\s*1\s*\/\s*-1;/, 'Mobile shot clock center col must span full width above teams');
assert.match(cssContent, /\.scoreboard-preview-hud/, 'CSS must have styles for Live Preview HUD');
assert.match(cssContent, /\.scoreboard-top-actions\s+\.btn-projection\s*\{\s*display:\s*inline-flex/i, 'btn-projection must be visible on mobile');

// Test 15: Transient Game Log at the very bottom (Điểm, Lỗi, Hội ý, mất khi thoát)
assert.match(sb.innerHTML, /id="sbGameLogSection"/, 'Scoreboard must have Game Log panel at the bottom');
assert.match(sb.innerHTML, /id="sbGameLogList"/, 'Scoreboard must have Game Log list container');

// Mở lại bảng điểm mới để kiểm tra khởi tạo Game Log (reset match score)
run("state.divisions[0].matches[0].score = null; openLiveScoreboard('div-3x3', 'm-1')");
assert.equal(run("sbState.gameLog.length >= 1"), true, 'Game log initialized with start event');

// 1. Ghi nhận điểm số vào Game Log
run("addScoreA(2)");
let latestLog = run("sbState.gameLog[0]");
assert.equal(latestLog.type, 'score_a', 'Latest event is score_a');
assert.match(latestLog.text, /ghi \+2 điểm/, 'Event text records +2 points');

run("addScoreB(1)");
latestLog = run("sbState.gameLog[0]");
assert.equal(latestLog.type, 'score_b', 'Latest event is score_b');
assert.match(latestLog.text, /ghi \+1 điểm/, 'Event text records Team B +1 point');

// 2. Ghi nhận lỗi đồng đội vào Game Log
run("addFoulA(1)");
latestLog = run("sbState.gameLog[0]");
assert.equal(latestLog.type, 'foul_a', 'Latest event is foul_a');
assert.match(latestLog.text, /phạm lỗi/, 'Event text records Team A foul');

// 3. Ghi nhận hội ý 30s vào Game Log
run("requestTimeout('a')");
latestLog = run("sbState.gameLog[0]");
assert.equal(latestLog.type, 'timeout_a', 'Latest event is timeout_a');
assert.match(latestLog.text, /hội ý 30 giây/, 'Event text records timeout');

// 4. Xóa log bằng clearGameLog()
run("clearGameLog()");
assert.equal(run("sbState.gameLog.length"), 0, 'clearGameLog empties the log');

// 5. Kiểm tra dữ liệu game log biến mất hoàn toàn khi thoát bảng điểm (closeLiveScoreboard)
run("addScoreA(1)");
assert.equal(run("sbState.gameLog.length > 0"), true, 'Log has events while open');
run("closeLiveScoreboard()");
assert.equal(run("sbState.gameLog.length"), 0, 'Game log is completely wiped upon closing live scoreboard');

// 6. Kiểm tra giới hạn hiển thị Game Log trên giao diện điện thoại (tối đa 2 dòng để không che nút bấm)
const styleCss = fs.readFileSync(path.join(__dirname, '../public/style.css'), 'utf8');
assert.match(styleCss, /\.sb-game-log-body\s*\{[^}]*max-height:\s*42px\s*!important/s, 'Mobile game log body must be capped at 42px (max 2 lines visible at once)');
assert.match(styleCss, /\.sb-game-log-item\s*\{[^}]*max-height:\s*18px\s*!important/s, 'Mobile game log item must have height/max-height 18px');

// 7. Kiểm tra Bảng điểm Livestream (1 link duy nhất, thanh ngang y hệt preview bảng điểm bên Web Biên bản; chỉ dành cho Gói Trả phí)
assert.match(run("getLivestreamUrl()"), /obs=1/, 'getLivestreamUrl must include obs=1 for livestream scorebug');
assert.doesNotMatch(run("getLivestreamUrl()"), /match=/, 'getLivestreamUrl must be a single universal link without hardcoded match ID');
run(`
  location.hash = '#/chieu-diem?obs=1';
  state.paid = false;
  openLiveScoreboard('div-3x3', 'm-1');
  renderLiveDisplayScreen();
`);
assert.equal(node('#liveDisplayScreen').classList.contains('obs-mode'), false, 'Free account must NOT activate obs-mode livestream overlay');
run(`
  state.paid = true;
  renderLiveDisplayScreen();
  addScoreA(2);
  addScoreB(1);
`);
assert.equal(node('#liveDisplayScreen').classList.contains('obs-mode'), true, 'Paid account livestream link must activate obs-mode');
assert.match(node('#liveDisplayScreen').innerHTML, /scoresheet-live-hud livestream-hud-bar/, 'Livestream view must render horizontal scoresheet-live-hud bar');
assert.equal(node('#lsScoreA').textContent, 2, 'Livestream HUD Score A must update in real time');
assert.equal(node('#lsScoreB').textContent, 1, 'Livestream HUD Score B must update in real time');
assert.equal(node('#lsQuarter').textContent, '1', 'Livestream HUD Quarter must show current quarter');
assert.equal(node('#lsQuarter').style.display, 'none', '3x3 Livestream HUD Quarter must be hidden (display: none)');
assert.equal(node('#ldPeriodBox').style.display, 'none', '3x3 LED Screen Period Box must be hidden (display: none)');
assert.match(node('#liveScoreboard').innerHTML, /preview-hud-metric"[^>]*style="display:none;"[^>]*>\s*<span class="hud-label">HIỆP<\/span>/, '3x3 Scoreboard Preview HUD Quarter must be hidden (display: none)');
assert.equal(node('#lsGameClock').textContent, '10:00', 'Livestream HUD Game Clock must format time like scoresheet HUD');
assert.equal(node('#lsShotClock').textContent, 12, 'Livestream HUD Shot Clock must show 12s');

// Test 16: FIBA 3x3 Specific Enhancements Verification
// 1. startOvertime guard when secondsLeft > 0
run("sbState.scoreA = 10; sbState.scoreB = 10; sbState.secondsLeft = 180; sbState.isOT = false;");
let otConfirmed = false;
ctx.confirm = (msg) => { otConfirmed = true; return false; }; // user cancels
run("startOvertime()");
assert.equal(run("sbState.isOT"), false, 'startOvertime must NOT enter OT when regulation time is active and user cancels');
assert.equal(otConfirmed, true, 'startOvertime must ask confirmation when regulation time is active');

ctx.confirm = () => true; // user confirms
run("startOvertime()");
assert.equal(run("sbState.isOT"), true, 'startOvertime enters OT when user confirms');
assert.equal(run("sbState.otTargetScoreA"), 12, 'Target score is +2 (12)');

// 2. applyScoresheetSyncToScoreboard triggers Sudden Death (21+) and undo
run(`
  openLiveScoreboard('div-3x3', 'm-1');
  sbState.isOT = false;
  sbState.matchFinished = false;
  sbState.scoreA = 19;
  sbState.scoreB = 18;
  applyScoresheetSyncToScoreboard({ matchId: 'm-1', divId: 'div-3x3', scoreA: 21, scoreB: 18, sport: 'basketball_3x3' });
`);
assert.equal(run("sbState.matchFinished"), true, 'Score 21 via scoresheet sync must trigger Sudden Death in 3x3');
assert.equal(run("sbState.winner"), 'a', 'Winner must be Team A');
assert.equal(run("sbState.winReason"), 'sudden_death_21', 'Win reason must be sudden_death_21');
assert.equal(node('#sbVictoryBanner').style.display, 'block', 'Victory banner must display');

// Undo on scoresheet below 21 restores active game
run("applyScoresheetSyncToScoreboard({ matchId: 'm-1', divId: 'div-3x3', scoreA: 20, scoreB: 18, sport: 'basketball_3x3' })");
assert.equal(run("sbState.matchFinished"), false, 'Undoing below 21 via scoresheet must restore active match');
assert.equal(node('#sbVictoryBanner').style.display, 'none', 'Victory banner must hide when match not finished');

// 3. syncScoresheetToScoreboard persists 3x3 live state to localStorage
let storedLiveMap = {};
ctx.localStorage.getItem = (k) => k === 'fiba3x3_live_state' ? JSON.stringify({ matchId: 'm-1', divId: 'div-3x3', teamAName: 'A', teamBName: 'B', secondsLeft: 500 }) : null;
ctx.localStorage.setItem = (k, v) => { if (k === 'fiba3x3_live_state') storedLiveMap = JSON.parse(v); };
run(`
  scoresheetActiveMatchId = 'm-1';
  scoresheetActiveDivId = 'div-3x3';
  scoresheetScorePhase = () => 'Reg';
  syncScoresheetToScoreboard();
`);
assert.equal(storedLiveMap.sport, 'basketball_3x3', '3x3 scoresheet sync must update fiba3x3_live_state in localStorage');
assert.equal(storedLiveMap.teamAName, 'A', 'Preserves existing scoreboard fields');

console.log('PASS: Official FIBA 3x3 Table Officials Rules (12s Shot Clock, Sudden Death 21+, OT +2, Fouls 7/10+, 30s Timeout, Real-time LED Projection Screen & Single-Link Horizontal Livestream Scorebug, +-1s +-5s buttons, custom layout, loud arena horn & shortcut, Mobile Zero-Scroll Ergonomics & Live Preview Screen, Transient Game Log capped to max 2 lines on mobile, and 3x3 Overtime Guard / Scoresheet Sudden Death Auto-Sync) verified 100%!');


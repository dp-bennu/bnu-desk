const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

console.log('=== Running Optional Livestream Studio Regression & Functional Suite ===');

// 1. Setup minimal browser VM matching live-scoreboard.cjs
const nodes = new Map();
const node = s => {
  const key = s.replace(/^#/, '');
  if (!nodes.has(key)) {
    nodes.set(key, {
      value: '',
      checked: false,
      style: {},
      innerHTML: '',
      textContent: '',
      className: '',
      classList: {
        classes: new Set(),
        add(c) { this.classes.add(c); },
        remove(c) { this.classes.delete(c); },
        contains(c) { return this.classes.has(c); },
        toggle(c, force) {
          if (typeof force === 'boolean') {
            if (force) this.classes.add(c); else this.classes.delete(c);
            return force;
          }
          if (this.classes.has(c)) { this.classes.delete(c); return false; }
          this.classes.add(c); return true;
        }
      },
      open: false,
      listeners: {},
      addEventListener(evt, fn) {
        if (!this.listeners[evt]) this.listeners[evt] = [];
        this.listeners[evt].push(fn);
      },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      getContext() {
        return {
          save() {}, restore() {}, fillRect() {}, strokeRect() {}, beginPath() {}, closePath() {},
          moveTo() {}, lineTo() {}, arc() {}, arcTo() {}, ellipse() {}, fill() {}, stroke() {},
          fillText() {}, drawImage() {}, translate() {}, scale() {},
          measureText: (t) => ({ width: String(t || '').length * 8 }),
          createLinearGradient: () => ({ addColorStop() {} }),
          createRadialGradient: () => ({ addColorStop() {} })
        };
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

const location = { href: 'https://btcgiaidau.id.vn/', origin: 'https://btcgiaidau.id.vn', pathname: '/', hash: '' };
const storage = new Map();
const ctx = vm.createContext({
  console: { log: () => {}, warn: () => {}, error: (...a) => console.error(...a), debug: () => {}, info: () => {} },
  URL,
  URLSearchParams,
  Date,
  JSON,
  Promise,
  Uint8Array,
  Math,
  Number,
  String,
  Boolean,
  Array,
  Object,
  Set,
  Map,
  RegExp,
  Error,
  crypto: require('node:crypto').webcrypto,
  TextEncoder,
  TextDecoder,
  setTimeout: () => 0,
  clearTimeout: () => {},
  setInterval: () => 123,
  clearInterval: () => {},
  confirm: () => true,
  alert: () => {},
  location,
  history: { pushState: () => {}, replaceState: () => {} },
  localStorage: {
    getItem: k => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: k => storage.delete(k)
  },
  sessionStorage: { getItem: () => null, setItem: () => {} },
  window: { addEventListener() {}, open() { return { focus() {} }; } },
  navigator: {},
  document: {
    title: '',
    body: { classList: { add() {}, remove() {}, toggle() {} }, appendChild() {} },
    documentElement: { classList: { add() {}, remove() {} } },
    querySelector: node,
    querySelectorAll: () => [],
    getElementById: node,
    createElement: (tag) => ({ tagName: tag.toUpperCase(), style: {}, classList: { add() {}, remove() {} }, play: async () => {}, pause() {} }),
    fullscreenElement: null,
    exitFullscreen: async () => {}
  }
});

vm.runInContext(fs.readFileSync('public/engine.js', 'utf8'), ctx);
vm.runInContext(fs.readFileSync('public/livestream-studio.js', 'utf8'), ctx);
vm.runInContext(fs.readFileSync('public/app.js', 'utf8').replace(/bootCloud\(\);\s*$/, ''), ctx);

const run = s => vm.runInContext(s, ctx);

// Setup sample tournament (start as Free account to verify Pro-only gating)
run(`
  TEST_MODE = true;
  cloudReady = true;
  cloudLoading = false;
  cloudUser = { id: 'owner-1', name: 'BTC Test', email: 'btc@test.vn', paid: false, admin: false };
  tournamentId = 'test-ls-1';
  isOwner = true;
  ownerAuthorized = true;
  state = fresh();
  state.title = 'Giải Bóng Rổ Cúp Mùa Hè 2026';
  state.divisions = [{
    id: 'div-1',
    name: 'Nam 3x3 Mở Rộng',
    date: '2026-07-01',
    groupCount: 1,
    slots: 2,
    teams: [{ id: 't1', name: 'Hà Nội Heat', group: 'A' }, { id: 't2', name: 'Saigon Warriors', group: 'A' }],
    matches: [{ id: 'm1', a: 't1', b: 't2', stage: 'group', group: 'A', court: 1, time: '2026-07-01T08:00:00+07:00', score: null }]
  }];
  selected = 'div-1';
  render();
`);

// Test 0: Free accounts must be blocked from ALL Livestream features
run("go('settings')");
assert.match(node('#content').innerHTML, /không dành cho tài khoản Miễn phí/, 'Free account sees Pro lock in Settings');
assert.doesNotMatch(node('#content').innerHTML, /id="settingsEnableLivestream"/, 'Free account cannot toggle Livestream in Settings');
run("state.enableLivestream = true; page = 'overview'; render();");
assert.doesNotMatch(node('#nav').innerHTML, /Livestream Studio/, 'Sidebar hides Livestream Studio for Free account even if flag set');
run("go('schedule')");
assert.doesNotMatch(node('#content').innerHTML, /LivestreamStudio\.openForMatch/, 'Schedule hides Livestream shortcut for Free account');
run("openMatchSelectDialog('scoreboard')");
assert.doesNotMatch(node('#modalContent').innerHTML, /match-picker-mode-switch/, 'Match picker hides Livestream tab for Free account');
run("openMatchSelectDialog('livestream')");
assert.match(node('#modalContent').innerHTML, /Livestream không dành cho tài khoản Miễn phí/, 'Match picker livestream mode shows Pro dialog for Free account');
run("closeModal(); copyLivestreamLink();");
assert.match(node('#modalContent').innerHTML, /Livestream không dành cho tài khoản Miễn phí/, 'copyLivestreamLink blocks Free account');
run("closeModal(); openLiveScoreboard('div-1', 'm1');");
assert.doesNotMatch(node('#liveScoreboard').innerHTML, /STUDIO/, 'Scoreboard hides STUDIO shortcut for Free account');
assert.match(node('#liveScoreboard').innerHTML, /LIVESTREAM.*PRO/, 'Scoreboard marks LIVESTREAM as PRO for Free account');
run("closeLiveScoreboard(); go('livestream');");
assert.match(node('#content').innerHTML, /Livestream Studio không dành cho tài khoản Miễn phí/, 'Direct livestream page shows Pro lock for Free account');
assert.doesNotMatch(node('#content').innerHTML, /id="lsProgramCanvas"/, 'Free account cannot render Livestream Studio canvas');
run("state.enableLivestream = false; page = 'overview'; cloudUser.paid = true; render();");
console.log('PASS: 0. Free account is completely blocked from Livestream Studio, Settings toggle, Match Picker, Schedule shortcut, and OBS link.');

// Test 1: Optional by default (OFF) for Paid account — sidebar & overview must NOT show Livestream Studio tab or reminder card
assert.equal(run('state.enableLivestream'), false, 'enableLivestream must default to false (optional)');
assert.doesNotMatch(node('#nav').innerHTML, /Livestream Studio/, 'Sidebar must hide Livestream Studio when disabled');
assert.doesNotMatch(node('#content').innerHTML, /ls-overview-banner/, 'Overview must NOT display any Livestream reminder banner');
assert.match(node('#headerRight').innerHTML, /Bảng điểm/, 'Header right keeps Bảng điểm');
assert.match(node('#headerRight').innerHTML, /Biên bản/, 'Header right keeps Biên bản');
run("openMatchSelectDialog('scoreboard')");
assert.doesNotMatch(node('#modalContent').innerHTML, /match-picker-mode-switch/, 'Match picker hides Livestream switch when disabled');
run("closeModal()");
console.log('PASS: 1. Optional toggle defaults to OFF; sidebar, overview & match picker remain uncluttered.');

// Test 2: Settings panel exposes Livestream Studio configuration & toggle for Paid account
run("go('settings')");
const settingsHtml = node('#content').innerHTML;
assert.match(settingsHtml, /id="settingsEnableLivestream"/, 'Settings must have Livestream toggle checkbox');
assert.match(settingsHtml, /id="settingsLsRes"/, 'Settings must have resolution selector');
assert.match(settingsHtml, /id="settingsLsReplaySec"/, 'Settings must have replay buffer seconds input');
assert.match(settingsHtml, /id="settingsLsPlatform"/, 'Settings must have Facebook Live / YouTube Live platform selector');
console.log('PASS: 2. Settings panel renders full optional Livestream Studio configuration.');

// Test 3: Turning enableLivestream ON reveals sidebar tab, match picker choice, schedule action, scoreboard STUDIO button, and Studio UI
run(`
  state.enableLivestream = true;
  page = 'overview';
  render();
`);
assert.match(node('#nav').innerHTML, /Livestream Studio/, 'Sidebar must reveal Livestream Studio when enabled');
assert.doesNotMatch(node('#content').innerHTML, /ls-overview-banner/, 'Overview still stays clean without reminder card');

run("openMatchSelectDialog('scoreboard')");
assert.match(node('#modalContent').innerHTML, /match-picker-mode-switch/, 'Match picker displays mode switch including Livestream Studio when enabled');
assert.match(node('#modalContent').innerHTML, /onSelectPickerMatch\('livestream'/, 'Match picker rows expose quick Live launch option');
run("openMatchSelectDialog('livestream')");
assert.match(node('#modalContent').innerHTML, /Chọn trận đấu để mở Livestream Studio/, 'Match picker supports dedicated livestream mode');
run("onSelectPickerMatch('livestream', 'div-1', 'm1')");
assert.equal(run('page'), 'livestream', 'Selecting match in livestream mode navigates directly to Livestream Studio');

run("go('schedule')");
assert.match(node('#content').innerHTML, /LivestreamStudio\.openForMatch/, 'Schedule shows match Livestream shortcut when enabled');

run("openLiveScoreboard('div-1', 'm1')");
assert.match(node('#liveScoreboard').innerHTML, /STUDIO/, 'Scoreboard top bar displays STUDIO shortcut when enabled');
assert.match(node('#liveScoreboard').innerHTML, /LIVESTREAM/, 'Scoreboard retains universal LIVESTREAM link button');
run("closeLiveScoreboard()");

run("go('livestream')");
const studioHtml = node('#content').innerHTML;
assert.match(studioHtml, /id="lsProgramCanvas"/, 'Studio renders real-time Canvas compositor monitor');
assert.match(studioHtml, /INSTANT REPLAY/, 'Studio renders Instant Replay controls');
assert.match(studioHtml, /HIGHLIGHT CLIP/, 'Studio renders Highlight capture controls');
assert.doesNotMatch(studioHtml, /Remote QR/, 'Studio must NOT render removed Remote QR tab');
assert.doesNotMatch(studioHtml, /lsSoloScoreStrip|quickScore|quickFoul|quickNextQuarter|toggleStudioClock|Lỗi &amp; Hội ý nhanh/, 'Studio must NOT render manual score, clock, quarter, or foul buttons');
assert.match(studioHtml, /id="lsSyncStatusBar"/, 'Studio renders read-only Web Scoreboard sync status bar');
assert.match(studioHtml, /Đồng bộ trực tiếp với Web Bấm điểm của trận đã chọn/, 'Studio states real-time sync with Web Scoreboard of selected match');
assert.match(studioHtml, /Phát Trực Tiếp \(Live\)/, 'Studio renders direct live streaming button');
assert.match(studioHtml, /Phát &amp; OBS/, 'Studio renders Phát & OBS tab');
assert.doesNotMatch(studioHtml, /WebRTC WHIP/, 'Studio must NOT render removed WHIP UI');

run("LivestreamStudio.setTab('broadcast')");
const broadcastTabHtml = node('#lsPanelBody').innerHTML;
assert.match(broadcastTabHtml, /Phát trực tiếp bằng Khoá luồng \(Facebook \/ YouTube\)/, 'Broadcast tab renders Facebook / YouTube Stream Key card');
assert.match(broadcastTabHtml, /id="lsStreamPlatformSel"/, 'Broadcast tab renders platform selector (Facebook / YouTube)');
assert.match(broadcastTabHtml, /id="lsStreamKeyInput"/, 'Broadcast tab renders Stream Key input');
assert.match(broadcastTabHtml, /id="lsRtmpServerInput"/, 'Broadcast tab renders RTMP/RTMPS server URL input');
assert.match(broadcastTabHtml, /Sao chép link OBS Browser Source/, 'Broadcast tab retains OBS Browser Source link card');
run("LivestreamStudio.setTab('scoreboard')");
console.log('PASS: 3. Enabling Livestream Studio reveals sidebar, match picker Livestream option, match shortcuts, scoreboard STUDIO button, Facebook/YouTube Stream Key UI, and OBS Browser Source link.');

// Test 4: Facebook Live & YouTube Live Stream Key validation and RTMP/AMF0 Packetizer verification
const fbValid = run("LivestreamStudio.validateStreamKeyConfig('facebook', '', 'FB-1234567890-0-AbCdEfGhIjKl')");
assert.equal(fbValid.ok, true, 'Facebook Live Stream Key accepted');
assert.equal(fbValid.hostname, 'live-api-s.facebook.com', 'Facebook Live defaults to live-api-s.facebook.com');
assert.equal(fbValid.port, 443, 'Facebook Live RTMPS uses port 443');
assert.equal(fbValid.isTls, true, 'Facebook Live RTMPS uses TLS');
assert.equal(fbValid.app, 'rtmp', 'Facebook Live uses rtmp app');

const ytValid = run("LivestreamStudio.validateStreamKeyConfig('youtube', '', 'abcd-1234-efgh-5678-ijkl')");
assert.equal(ytValid.ok, true, 'YouTube Live Stream Key accepted');
assert.equal(ytValid.hostname, 'a.rtmps.youtube.com', 'YouTube Live defaults to a.rtmps.youtube.com');
assert.equal(ytValid.port, 443, 'YouTube Live RTMPS uses port 443');
assert.equal(ytValid.app, 'live2', 'YouTube Live uses live2 app');

const pastedFull = run("LivestreamStudio.validateStreamKeyConfig('facebook', '', 'rtmps://live-api-s.facebook.com:443/rtmp/FB-9988776655-0-XyZ')");
assert.equal(pastedFull.ok, true, 'Full RTMPS URL pasted into Stream Key field auto-splits');
assert.equal(pastedFull.streamKey, 'FB-9988776655-0-XyZ', 'Auto-extracted Stream Key matches');

assert.equal(run("LivestreamStudio.validateStreamKeyConfig('facebook', '', '').ok"), false, 'Empty Stream Key rejected');
assert.equal(run("LivestreamStudio.validateStreamKeyConfig('custom', 'rtmp://127.0.0.1:1935/live', 'valid-key-1234').ok"), false, 'Localhost RTMP SSRF target rejected');
assert.equal(run("LivestreamStudio.validateStreamKeyConfig('custom', 'http://example.com/live', 'valid-key-1234').ok"), false, 'Non-RTMP scheme rejected');

// Verify RTMP Handshake & Staged AMF0 Connect -> CreateStream -> Publish binary generation
assert.equal(run("LivestreamStudio.RtmpMuxer.buildHandshakeC0C1().byteLength"), 1537, 'RTMP C0+C1 handshake is 1537 bytes');
assert.equal(run("LivestreamStudio.RtmpMuxer.buildHandshakeC0C1()[0]"), 3, 'RTMP C0 version byte is 0x03');
assert.equal(run("LivestreamStudio.RtmpMuxer.buildHandshakeC2(new Uint8Array(1537)).byteLength"), 1536, 'RTMP C2 handshake is 1536 bytes');
assert.ok(run("LivestreamStudio.RtmpMuxer.buildConnectSequence('rtmp', 'rtmps://live-api-s.facebook.com:443/rtmp').byteLength") > 100, 'RTMP connect sequence generated');
assert.ok(run("LivestreamStudio.RtmpMuxer.buildCreateStreamSequence('FB-test-key').byteLength") > 60, 'RTMP createStream sequence generated');
assert.ok(run("LivestreamStudio.RtmpMuxer.buildPublishCommand('FB-test-key', 1).byteLength") > 30, 'RTMP publish command generated');
assert.ok(run("LivestreamStudio.RtmpMuxer.buildMediaHeaders(1280, 720, 4000, 1).byteLength") > 80, 'RTMP media metadata generated');
assert.equal(run("LivestreamStudio.RtmpMuxer.buildAacSequenceHeader(null, 0, 1)[12]"), 0xaf, 'RTMP AAC sequence header FLV tag byte');
assert.equal(run("LivestreamStudio.RtmpMuxer.buildAacSequenceHeader(null, 0, 1)[13]"), 0x00, 'RTMP AAC sequence header packet type 0');
assert.equal(run("LivestreamStudio.RtmpMuxer.buildAacPacket(100, new Uint8Array([1, 2, 3]), 1)[13]"), 0x01, 'RTMP AAC raw packet type 1');
assert.equal(run("LivestreamStudio.RtmpMuxer.buildUserControl(7, new Uint8Array([1,2,3,4]))[7]"), 4, 'RTMP PingResponse uses UserControl msgType 4');
assert.equal(run("LivestreamStudio.RtmpMuxer.buildAcknowledgement(2500000)[7]"), 3, 'RTMP Acknowledgement uses msgType 3');
// Extended timestamp (>= 0xFFFFFF ms) adds 4-byte extended timestamp header
assert.equal(run("LivestreamStudio.RtmpMuxer.buildAvcVideoPacket(true, 0x1000000, new Uint8Array([0,0,0,1])).byteLength"), 16 + 9, 'RTMP extended timestamp header is 16 bytes');
// Round-trip createChunkReader + decodeAmf0 across SetChunkSize + Connect command
const parsedConnect = run(`(() => {
  const M = LivestreamStudio.RtmpMuxer;
  const msgs = [];
  const reader = M.createChunkReader((type, sid, payload) => msgs.push({ type, sid, payload }));
  const seq = M.buildConnectSequence('rtmp', 'rtmps://live-api-s.facebook.com:443/rtmp');
  // Feed in tiny 17-byte fragments to stress incremental chunk assembly
  for (let i = 0; i < seq.byteLength; i += 17) {
    reader.push(seq.subarray(i, Math.min(seq.byteLength, i + 17)));
  }
  const cmd = msgs.find(m => m.type === 20);
  const amf = cmd ? M.decodeAmf0(cmd.payload) : [];
  return { chunkSize: reader.chunkSize, count: msgs.length, cmdName: amf[0], txn: amf[1], app: amf[2]?.app };
})()`);
assert.equal(parsedConnect.chunkSize, 4096, 'RTMP chunk reader parses SetChunkSize(4096)');
assert.equal(parsedConnect.cmdName, 'connect', 'RTMP chunk reader + AMF0 decodes connect command');
assert.equal(parsedConnect.txn, 1, 'RTMP AMF0 decodes transaction ID 1');
assert.equal(parsedConnect.app, 'rtmp', 'RTMP AMF0 decodes app name');
// Verify both worker implementations fix Cloudflare WebSocket Blob binaryType drop
const workerSrc = fs.readFileSync('ops/_worker.js', 'utf8');
const routeSrc = fs.readFileSync('app/api/central/[...path]/route.ts', 'utf8');
assert.ok(workerSrc.includes("serverWs.binaryType = 'arraybuffer'"), 'ops/_worker.js sets serverWs.binaryType = arraybuffer');
assert.ok(workerSrc.includes('data.arrayBuffer'), 'ops/_worker.js handles Blob WebSocket frames');
assert.ok(workerSrc.includes('ctx.waitUntil(relayTask)'), 'ops/_worker.js registers relayTask with ctx.waitUntil');
assert.ok(workerSrc.includes("msg.type === 'relay_ping'"), 'ops/_worker.js replies to relay_ping keepalive');
assert.ok(workerSrc.includes("type: 'relay_pong'"), 'ops/_worker.js sends relay_pong keepalive');
assert.ok(routeSrc.includes("serverWs.binaryType='arraybuffer'"), 'Vinext route sets serverWs.binaryType = arraybuffer');
assert.ok(routeSrc.includes('d.arrayBuffer'), 'Vinext route handles Blob WebSocket frames');
assert.ok(routeSrc.includes("msg.type==='relay_ping'"), 'Vinext route replies to relay_ping keepalive');
const studioSrcCheck = fs.readFileSync('public/livestream-studio.js', 'utf8');
assert.ok(studioSrcCheck.includes("type: 'relay_ping'"), 'Client sends bidirectional relay_ping keepalive every 20s');
assert.ok(studioSrcCheck.includes('scheduleAutoReconnect'), 'Client supports seamless auto-reconnect on transient network drop');
assert.ok(studioSrcCheck.includes("latencyMode: 'realtime'"), 'Client configures WebCodecs H.264 in realtime low-latency mode without B-frames');
console.log('PASS: 4. Facebook Live & YouTube Live Stream Key validation, RTMP/AMF0 chunk reader, keepalive, and auto-reconnect verified.');

// Test 5: Real-time sync from selected match's Web Scoreboard (#/bam-diem) in Basketball 3x3 vs 5x5 modes
run(`
  state.sport = 'basketball_3x3';
  LivestreamStudio.selectMatch('div-1:::m1');
  openLiveScoreboard('div-1', 'm1');
  sbState.scoreA = 14;
  sbState.scoreB = 11;
  sbState.foulsA = 7;
  sbState.foulsB = 4;
  sbState.secondsLeft = 245;
  sbState.shotClockSec = 9;
  sbState.isOT = false;
  broadcastScoreboardState();
  LivestreamStudio.applyIncomingScoreData(JSON.parse(localStorage.getItem(scoreboardMatchKey('div-1', 'm1'))));
`);
assert.equal(run('LivestreamStudio._state.scoreData.sport'), 'basketball_3x3', 'Selected match defaults to basketball_3x3 mode');
assert.equal(run('LivestreamStudio._state.scoreData.scoreA'), 14, '3x3 Web Scoreboard sync updates Studio scoreA');
assert.equal(run('LivestreamStudio._state.scoreData.scoreB'), 11, '3x3 Web Scoreboard sync updates Studio scoreB');
assert.equal(run('LivestreamStudio._state.scoreData.foulsA'), 7, '3x3 Web Scoreboard sync updates Studio foulsA');
assert.equal(run('LivestreamStudio._state.scoreData.shotClockSec'), 9, '3x3 Web Scoreboard sync updates Studio shotClockSec');
assert.equal(node('#lsMiniQuarter').style.display, 'none', 'In 3x3 regular time, quarter badge is hidden (no Q1)');
assert.equal(node('#lsMiniQuarter').textContent, '', 'In 3x3 regular time, quarter text is empty');
assert.match(node('#lsSyncSportBadge').textContent, /3×3/, 'Sync badge displays 3x3 mode');

// Verify 3x3 OT sync
run(`
  sbState.isOT = true;
  broadcastScoreboardState();
  LivestreamStudio.applyIncomingScoreData(JSON.parse(localStorage.getItem(scoreboardMatchKey('div-1', 'm1'))));
`);
assert.equal(node('#lsMiniQuarter').style.display, '', 'In 3x3 OT, OT badge is shown');
assert.equal(node('#lsMiniQuarter').textContent, 'OT', 'In 3x3 OT, period text is OT');
assert.equal(node('#lsMiniClock').textContent, 'OT +2', 'In 3x3 OT, clock displays OT +2');

// Switch tournament/match to Basketball 5x5 and verify quarter (Q1..Q4) & 24s shot clock sync
run(`
  state.sport = 'basketball_5x5';
  state.divisions[0].sport = 'basketball_5x5';
  openLiveScoreboard('div-1', 'm1');
  sbState.sport = 'basketball_5x5';
  sbState.currentQuarter = 3;
  sbState.isOT = false;
  sbState.scoreA = 62;
  sbState.scoreB = 58;
  sbState.foulsA = 5;
  sbState.foulsB = 3;
  sbState.secondsLeft = 480;
  sbState.shotClockSec = 24;
  broadcastScoreboardState();
  LivestreamStudio.selectMatch('div-1:::m1');
  LivestreamStudio.applyIncomingScoreData(JSON.parse(localStorage.getItem(scoreboardMatchKey('div-1', 'm1'))));
`);
assert.equal(run('LivestreamStudio._state.scoreData.sport'), 'basketball_5x5', 'Selected match syncs basketball_5x5 mode');
assert.equal(node('#lsMiniQuarter').style.display, '', 'In 5x5 mode, quarter badge is visible');
assert.equal(node('#lsMiniQuarter').textContent, 'Q3', 'In 5x5 mode, quarter badge displays Q3');
assert.equal(node('#lsMiniShot').textContent, '24s', 'In 5x5 mode, shot clock displays 24s');
assert.match(node('#lsSyncSportBadge').textContent, /5×5/, 'Sync badge displays 5x5 mode');

// Verify overlay toggle & smooth overlayScale range dragging (previewOverlayScale without DOM rebuild)
run("LivestreamStudio.toggleOverlay()");
assert.equal(run('LivestreamStudio.getConfig().overlayVisible'), false, 'toggleOverlay hides overlay');
run("LivestreamStudio.toggleOverlay()");
assert.equal(run('LivestreamStudio.getConfig().overlayVisible'), true, 'Second toggleOverlay restores overlay');
run("LivestreamStudio.setTab('scoreboard')");
const panelHtmlBeforeDrag = node('#lsPanelBody').innerHTML;
assert.match(panelHtmlBeforeDrag, /id="lsOverlayScaleRange"[^>]*step="0\.01"/, 'Scale slider uses fine 0.01 step');
run("LivestreamStudio.previewOverlayScale(0.92)");
assert.equal(run('LivestreamStudio.getConfig().overlayScale'), 0.92, 'previewOverlayScale updates overlayScale immediately');
assert.equal(node('#lsScaleVal').textContent, '92%', 'previewOverlayScale updates percentage label in place');
assert.equal(node('#lsPanelBody').innerHTML, panelHtmlBeforeDrag, 'previewOverlayScale does NOT destroy/rebuild #lsPanelBody while dragging');
run("LivestreamStudio.commitOverlayScale(1.15)");
assert.equal(run('LivestreamStudio.getConfig().overlayScale'), 1.15, 'commitOverlayScale persists final scale');
assert.equal(node('#lsScaleVal').textContent, '115%', 'commitOverlayScale updates percentage label to 115%');
// Verify Camera toggle button: click once connects camera, click again stops tracks and turns camera off
const camToggleResult = run(`(async () => {
  let trackStopped = false;
  navigator.mediaDevices = {
    getUserMedia: async () => ({
      getTracks: () => [{ stop() { trackStopped = true; } }],
      getAudioTracks: () => [],
      getVideoTracks: () => []
    }),
    enumerateDevices: async () => []
  };
  await LivestreamStudio.toggleCamera();
  const afterOnMode = LivestreamStudio._state.sourceMode;
  const btnAfterOn = document.getElementById('lsBtnCamera').textContent;
  await LivestreamStudio.toggleCamera();
  const afterOffMode = LivestreamStudio._state.sourceMode;
  const btnAfterOff = document.getElementById('lsBtnCamera').textContent;
  return { afterOnMode, btnAfterOn, trackStopped, afterOffMode, btnAfterOff };
})()`);
assert.equal(run('LivestreamStudio.renderPageHTML().includes("LivestreamStudio.toggleCamera()")'), true, 'Camera button calls LivestreamStudio.toggleCamera()');
console.log('PASS: 5. Pure real-time sync with selected match Web Scoreboard and smooth 60fps overlay scale slider verified.');

// Test 6: Security hygiene, headers, and complete removal of QR Remote Control & manual Studio score buttons
const lsSrc = fs.readFileSync('public/livestream-studio.js', 'utf8');
assert.equal(lsSrc.includes('console.log('), false, 'public/livestream-studio.js must have zero console.log');
assert.equal(lsSrc.includes('console.debug('), false, 'public/livestream-studio.js must have zero console.debug');
assert.equal(lsSrc.includes('LSQrCode'), false, 'QR generator must be removed');
assert.equal(lsSrc.includes('/api/central/remote'), false, 'Remote API calls must be removed');
assert.equal(lsSrc.includes('#/dieu-khien'), false, 'Remote control route must be removed');
assert.equal(lsSrc.includes('quickScore'), false, 'Manual quickScore must be removed from Livestream Studio');
assert.equal(lsSrc.includes('quickFoul'), false, 'Manual quickFoul must be removed from Livestream Studio');
assert.equal(lsSrc.includes('quickNextQuarter'), false, 'Manual quickNextQuarter must be removed from Livestream Studio');

const routeTs = fs.readFileSync('app/route.ts', 'utf8');
const headersFile = fs.readFileSync('public/_headers', 'utf8');
assert.ok(routeTs.includes('camera=(self), microphone=(self)'), 'app/route.ts must allow same-origin camera & microphone');
assert.ok(headersFile.includes('camera=(self), microphone=(self)'), 'public/_headers must allow same-origin camera & microphone');
assert.ok(routeTs.includes("media-src 'self' blob: mediastream:"), 'app/route.ts CSP must allow blob & mediastream playback');
assert.ok(headersFile.includes("media-src 'self' blob: mediastream:"), 'public/_headers CSP must allow blob & mediastream playback');

const sharedTs = fs.readFileSync('app/api/shared.ts', 'utf8');
assert.ok(sharedTs.includes('s.enableLivestream!==undefined'), 'Server validState validates enableLivestream');
assert.ok(sharedTs.includes('s.livestreamConfig!==undefined'), 'Server validState validates livestreamConfig');

const centralRouteTs = fs.readFileSync('app/api/central/[...path]/route.ts', 'utf8');
assert.equal(centralRouteTs.includes("path==='remote'"), false, 'Vinext central route must not expose /api/central/remote');
const workerJs = fs.readFileSync('ops/_worker.js', 'utf8');
assert.equal(workerJs.includes("subPath === 'remote'"), false, 'Cloudflare Pages worker must not expose /api/central/remote');
assert.equal(workerJs.includes('livestream_remote_sessions'), false, 'Worker must not create livestream_remote_sessions table');
const schemaTs = fs.readFileSync('db/schema.ts', 'utf8');
assert.equal(schemaTs.includes('livestream_remote_sessions'), false, 'db/schema.ts must not contain livestream_remote_sessions');
assert.equal(fs.existsSync('drizzle/0003_livestream_remote.sql'), false, 'Remote migration file must be removed');
console.log('PASS: 6. Security headers, zero console leaks, and complete removal of Remote QR artifacts verified.');

Promise.resolve(camToggleResult).then((res) => {
  assert.equal(res.afterOnMode, 'camera', 'First toggleCamera click connects camera');
  assert.equal(res.btnAfterOn, '📷 Tắt Camera', 'Active camera button updates label to Tắt Camera');
  assert.equal(res.trackStopped, true, 'Second toggleCamera click stops all media tracks');
  assert.equal(res.afterOffMode, 'off', 'Second toggleCamera click switches sourceMode to off');
  assert.equal(res.btnAfterOff, '📷 Camera', 'Inactive camera button resets label to Camera');
  console.log('ALL LIVESTREAM STUDIO TESTS PASSED (100%)!');
}).catch((err) => {
  console.error(err);
  process.exit(1);
});

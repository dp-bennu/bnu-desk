/* ==========================================================================
   BNU-DESK — OPTIONAL LIVESTREAM STUDIO MODULE
   3 Core Broadcast Pillars:
   A. Real-time Canvas 2D Graphics Overlay Compositor (Camera/Screen/Demo + Scoreboard)
   B. Staggered Dual-MediaRecorder Rolling Ring-Buffer Instant Replay (5–20s)
   C. IndexedDB Match Highlights Store & In-Browser Recap Video Compiler
   ========================================================================== */
const LivestreamStudio = (() => {
  'use strict';

  // --------------------------------------------------------------------------
  // 0. CONSTANTS & DEFAULT CONFIG
  // --------------------------------------------------------------------------
  const STREAM_PLATFORMS = {
    facebook: {
      id: 'facebook',
      name: 'Facebook Live',
      defaultServerUrl: 'rtmps://live-api-s.facebook.com:443/rtmp/',
      keyPlaceholder: 'Nhập Khoá luồng Facebook (VD: FB-123456789-0-AbCdEf...)',
      helpText: 'Mở Facebook → Video trực tiếp → Phát trực tiếp → Chọn Phần mềm phát trực tiếp → Sao chép Khoá luồng (Stream Key) dán vào ô trên.'
    },
    youtube: {
      id: 'youtube',
      name: 'YouTube Live',
      defaultServerUrl: 'rtmps://a.rtmps.youtube.com:443/live2',
      keyPlaceholder: 'Nhập Khoá luồng YouTube (VD: abcd-1234-efgh-5678-ijkl)',
      helpText: 'Mở YouTube Studio → Tạo → Phát trực tiếp → Sao chép Khoá luồng (Stream Key) trong mục Cài đặt luồng dán vào ô trên.'
    },
    custom: {
      id: 'custom',
      name: 'RTMP / RTMPS Tuỳ chỉnh',
      defaultServerUrl: 'rtmps://live-api-s.facebook.com:443/rtmp/',
      keyPlaceholder: 'Nhập Khoá luồng (Stream Key)',
      helpText: 'Nhập địa chỉ Máy chủ RTMP/RTMPS và Khoá luồng của nền tảng phát sóng.'
    }
  };

  const DEFAULT_CONFIG = {
    resolution: '720p',
    fps: 30,
    overlayStyle: 'broadcast_pro', // 'broadcast_pro' | 'fiba_bar' | 'corner_card'
    overlayPos: 'bottom',          // 'bottom' | 'top' | 'top-left' | 'top-right'
    overlayScale: 1.0,
    overlayVisible: true,
    showFouls: true,
    showShotClock: true,
    showWatermark: true,
    brandTag: '',
    teamAColor: '#0d3b66',
    teamBColor: '#b91c1c',
    replaySeconds: 8,              // 5..20s rolling ring-buffer
    replaySpeed: 0.75,             // 0.5 | 0.75 | 1.0
    bitrateKbps: 4000,
    autoHighlightOnBigShot: false,
    streamPlatform: 'facebook',    // 'facebook' | 'youtube' | 'custom'
    rtmpServerUrl: 'rtmps://live-api-s.facebook.com:443/rtmp/'
  };

  const JERSEY_SWATCHES = [
    { name: 'Xanh Navy', hex: '#0d3b66' },
    { name: 'Đỏ Đậm', hex: '#b91c1c' },
    { name: 'Vàng Gold', hex: '#ca8a04' },
    { name: 'Xanh Lá', hex: '#15803d' },
    { name: 'Tím', hex: '#6d28d9' },
    { name: 'Đen / Than', hex: '#1e293b' },
    { name: 'Cam Cháy', hex: '#c2410c' },
    { name: 'Xanh Dương', hex: '#0284c7' }
  ];

  const HIGHLIGHT_TAGS = [
    '3 điểm',
    '2 điểm',
    'Úp rổ / Dunk',
    'Block / Chặn bóng',
    'Buzzer Beater',
    'Pha bóng đẹp'
  ];

  const HIGHLIGHT_DB_NAME = 'bnu_desk_highlights_db';
  const HIGHLIGHT_STORE_NAME = 'highlights';

  function safeEsc(s) {
    if (typeof esc === 'function') return esc(s);
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function notify(msg) {
    if (typeof toast === 'function') toast(msg);
  }

  function getConfig() {
    const saved = (typeof state !== 'undefined' && state && state.livestreamConfig && typeof state.livestreamConfig === 'object')
      ? state.livestreamConfig
      : {};
    const merged = { ...DEFAULT_CONFIG, ...saved };
    if (!['facebook', 'youtube', 'custom'].includes(merged.streamPlatform)) {
      merged.streamPlatform = 'facebook';
    }
    if (!merged.rtmpServerUrl) {
      merged.rtmpServerUrl = STREAM_PLATFORMS[merged.streamPlatform].defaultServerUrl;
    }
    return merged;
  }

  function saveConfigPatch(patch, persist = true) {
    if (typeof state === 'undefined' || !state) return getConfig();
    const next = { ...getConfig(), ...patch };
    next.replaySeconds = Math.max(5, Math.min(20, Number(next.replaySeconds) || 8));
    next.bitrateKbps = Math.max(500, Math.min(12000, Number(next.bitrateKbps) || 4000));
    next.overlayScale = Math.max(0.75, Math.min(1.3, Number(next.overlayScale) || 1.0));
    if (!['facebook', 'youtube', 'custom'].includes(next.streamPlatform)) {
      next.streamPlatform = 'facebook';
    }
    delete next.streamKey;
    state.livestreamConfig = next;
    if (persist && typeof isOwner !== 'undefined' && isOwner && typeof save === 'function' && typeof tournamentId !== 'undefined' && tournamentId) {
      try { save(); } catch (_) {}
    }
    return next;
  }

  // --------------------------------------------------------------------------
  // 1. INDEXEDDB MATCH HIGHLIGHTS STORE (with in-memory fallback)
  // --------------------------------------------------------------------------
  const HighlightStore = (() => {
    let memFallback = [];
    let dbPromise = null;

    function openDB() {
      if (typeof indexedDB === 'undefined') return Promise.resolve(null);
      if (dbPromise) return dbPromise;
      dbPromise = new Promise(resolve => {
        try {
          const req = indexedDB.open(HIGHLIGHT_DB_NAME, 1);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(HIGHLIGHT_STORE_NAME)) {
              const store = db.createObjectStore(HIGHLIGHT_STORE_NAME, { keyPath: 'id' });
              store.createIndex('tour_idx', 'tournamentId', { unique: false });
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
        } catch (_) {
          resolve(null);
        }
      });
      return dbPromise;
    }

    async function saveClip(item) {
      const db = await openDB();
      if (!db) {
        const idx = memFallback.findIndex(x => x.id === item.id);
        if (idx >= 0) memFallback[idx] = item;
        else memFallback.unshift(item);
        return item;
      }
      return new Promise(resolve => {
        try {
          const tx = db.transaction(HIGHLIGHT_STORE_NAME, 'readwrite');
          tx.objectStore(HIGHLIGHT_STORE_NAME).put(item);
          tx.oncomplete = () => resolve(item);
          tx.onerror = () => {
            memFallback.unshift(item);
            resolve(item);
          };
        } catch (_) {
          memFallback.unshift(item);
          resolve(item);
        }
      });
    }

    async function listClips(tourId) {
      const db = await openDB();
      if (!db) {
        return memFallback.filter(x => !tourId || x.tournamentId === tourId)
          .sort((a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt));
      }
      return new Promise(resolve => {
        try {
          const tx = db.transaction(HIGHLIGHT_STORE_NAME, 'readonly');
          const req = tx.objectStore(HIGHLIGHT_STORE_NAME).getAll();
          req.onsuccess = () => {
            const all = (req.result || []).filter(x => !tourId || x.tournamentId === tourId);
            all.sort((a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt));
            resolve(all);
          };
          req.onerror = () => resolve(memFallback.slice());
        } catch (_) {
          resolve(memFallback.slice());
        }
      });
    }

    async function removeClip(id) {
      memFallback = memFallback.filter(x => x.id !== id);
      const db = await openDB();
      if (!db) return true;
      return new Promise(resolve => {
        try {
          const tx = db.transaction(HIGHLIGHT_STORE_NAME, 'readwrite');
          tx.objectStore(HIGHLIGHT_STORE_NAME).delete(id);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch (_) {
          resolve(false);
        }
      });
    }

    async function clearTourClips(tourId) {
      const items = await listClips(tourId);
      for (const it of items) await removeClip(it.id);
    }

    return { saveClip, listClips, removeClip, clearTourClips };
  })();

  // --------------------------------------------------------------------------
  // 3. RUNTIME STATE
  // --------------------------------------------------------------------------
  const studio = {
    mounted: false,
    fullscreenMode: false,
    activeTab: 'scoreboard', // 'scoreboard' | 'broadcast' | 'highlights'
    divId: null,
    matchId: null,
    scoreData: null,
    prevScoreA: null,
    prevScoreB: null,
    scoreFlashA: 0,
    scoreFlashB: 0,

    // Source & Canvas Compositor
    sourceMode: 'demo',      // 'camera' | 'screen' | 'demo'
    facingMode: 'environment',
    selectedVideoDeviceId: '',
    selectedAudioDeviceId: '',
    availableCameras: [],
    availableMics: [],
    mirrorVideo: false,
    micMuted: false,
    rawStream: null,
    sourceVideo: null,
    replayVideo: null,
    canvas: null,
    ctx: null,
    rafId: null,
    compositorTimer: null,
    audioCtx: null,
    audioDest: null,
    audioSource: null,
    audioAnalyser: null,
    programStream: null,
    demoTime: 0,

    // Rolling Ring-Buffer & Instant Replay (SportCam LiveReplayCoordinator)
    ringRecorders: [],       // 2 staggered MediaRecorder slots
    ringTimer: null,
    ringBlobs: [],           // [{ blob, startedAt, endedAt, durationSec, mimeType }]
    replayActive: false,
    replayBlobUrl: '',
    replayProgress: 0,
    replaySpeed: 0.75,
    transitionAlpha: 0,
    transitionLabel: '',
    transitionUntil: 0,

    // Local Recording
    recording: false,
    recordPaused: false,
    mediaRecorder: null,
    recordChunks: [],
    recordStartedAt: 0,
    recordBytes: 0,
    lastRecordingUrl: '',
    lastRecordingName: '',

    // Direct Facebook Live & YouTube Live Stream-Key Broadcasting (RTMPS / RTMP)
    whipLive: false,
    whipConnecting: false,
    whipStartedAt: 0,
    streamKey: '',
    showStreamKey: false,
    rtmpWs: null,
    relayPingTimer: null,
    rtmpReconnectTimer: null,
    rtmpReconnectAttempts: 0,
    rtmpUserStopped: false,
    rtmpLastCheck: null,
    videoEncoder: null,
    encodeFrameTimer: null,
    audioFrameTimer: null,
    fallbackStreamRecorder: null,
    bytesSentTotal: 0,
    framesSentCount: 0,
    whipStats: { state: 'Sẵn sàng', kbps: 0, fps: 0 },
    whipStatsTimer: null,

    // Highlights & Recap Compilation
    highlights: [],
    selectedHighlightTag: HIGHLIGHT_TAGS[0],
    compiling: false,
    compileProgress: 0,
    compileStatus: '',
    previewClipUrl: '',

    // Live Scoreboard Sync Poller
    liveSyncTimer: null,
    liveBc: null,
    statusTimer: null,
    keydownBound: false
  };

  function getDefaultScoreData(divId, matchId) {
    let teamAName = 'ĐỘI A';
    let teamBName = 'ĐỘI B';
    let divisionName = '';
    let matchInfo = '';
    let sport = (typeof state !== 'undefined' && state?.sport) ? state.sport : 'basketball_3x3';

    if (typeof state !== 'undefined' && state?.divisions) {
      const div = divId
        ? state.divisions.find(x => x.id === divId)
        : state.divisions[0];
      if (div) {
        divisionName = div.name || '';
        if (div.sport) sport = div.sport;
        const m = matchId
          ? (div.matches || []).find(x => x.id === matchId)
          : (div.matches || []).find(x => !x.score) || (div.matches || [])[0];
        if (m) {
          divId = div.id;
          matchId = m.id;
          if (m.sport) sport = m.sport;
          const tA = (div.teams || []).find(t => t.id === m.a);
          const tB = (div.teams || []).find(t => t.id === m.b);
          if (tA?.name) teamAName = tA.name;
          if (tB?.name) teamBName = tB.name;
          matchInfo = m.stage === 'group' ? ('Bảng ' + (m.group || '')) : 'Playoff';
          if (m.court) matchInfo += ' · Sân ' + m.court;
        }
      }
    }

    const is5x5 = sport === 'basketball_5x5';
    return {
      tournamentId: (typeof tournamentId !== 'undefined' && tournamentId) || '',
      divId: divId || '',
      matchId: matchId || '',
      sport,
      teamAName,
      teamBName,
      divisionName,
      matchInfo,
      scoreA: 0,
      scoreB: 0,
      foulsA: 0,
      foulsB: 0,
      currentQuarter: 1,
      secondsLeft: 600,
      totalSeconds: 600,
      timerRunning: false,
      shotClockSec: is5x5 ? 24 : 12,
      shotClockRunning: false,
      shotClockBlank: false,
      isOT: false,
      possession: 'a',
      timeoutCountdown: 0,
      timeoutTeam: '',
      matchFinished: false,
      winner: '',
      winReason: '',
      timestamp: 0
    };
  }

  function loadInitialScoreData(divId, matchId) {
    const fallback = getDefaultScoreData(divId, matchId);
    studio.divId = fallback.divId;
    studio.matchId = fallback.matchId;

    // 1. Prefer active in-memory sbState if matching the selected match
    if (typeof sbState !== 'undefined' && sbState && sbState.teamAName) {
      if (!fallback.matchId || (sbState.matchId === fallback.matchId && (!fallback.divId || !sbState.divId || sbState.divId === fallback.divId))) {
        return {
          ...fallback,
          ...sbState,
          sport: sbState.sport || fallback.sport,
          tournamentId: (typeof tournamentId !== 'undefined' && tournamentId) || fallback.tournamentId
        };
      }
    }

    // 2. Check localStorage match key or global fiba3x3_live_state for the selected match
    try {
      if (typeof localStorage !== 'undefined') {
        if (fallback.divId && fallback.matchId && typeof scoreboardMatchKey === 'function') {
          const scoped = JSON.parse(localStorage.getItem(scoreboardMatchKey(fallback.divId, fallback.matchId)) || 'null');
          if (scoped && typeof scoped === 'object' && (!scoped.matchId || scoped.matchId === fallback.matchId)) {
            return { ...fallback, ...scoped, sport: scoped.sport || fallback.sport };
          }
        }
        const live = JSON.parse(localStorage.getItem('fiba3x3_live_state') || 'null');
        if (live && (!fallback.matchId || (live.matchId === fallback.matchId && (!fallback.divId || !live.divId || live.divId === fallback.divId)))) {
          return { ...fallback, ...live, sport: live.sport || fallback.sport };
        }
      }
    } catch (_) {}

    return fallback;
  }

  function isMatchingSelectedMatch(incoming) {
    if (!incoming || typeof incoming !== 'object') return false;
    if (studio.matchId && incoming.matchId && incoming.matchId !== studio.matchId) return false;
    if (studio.divId && incoming.divId && incoming.divId !== studio.divId) return false;
    if (typeof tournamentId !== 'undefined' && tournamentId && incoming.tournamentId && incoming.tournamentId !== tournamentId) return false;
    return true;
  }

  function applyIncomingScoreData(data) {
    if (!isMatchingSelectedMatch(data)) return;
    const prevA = studio.scoreData ? Number(studio.scoreData.scoreA || 0) : null;
    const prevB = studio.scoreData ? Number(studio.scoreData.scoreB || 0) : null;

    const base = studio.scoreData || getDefaultScoreData(studio.divId, studio.matchId);
    const merged = {
      ...base,
      ...data,
      sport: data.sport || base.sport || ((typeof state !== 'undefined' && state?.sport) ? state.sport : 'basketball_3x3')
    };
    studio.scoreData = merged;

    const now = Date.now();
    const nextA = Number(merged.scoreA || 0);
    const nextB = Number(merged.scoreB || 0);
    if (prevA !== null && nextA > prevA) {
      studio.scoreFlashA = now + 1100;
      const deltaA = nextA - prevA;
      maybeAutoHighlight(deltaA, merged.teamAName);
    }
    if (prevB !== null && nextB > prevB) {
      studio.scoreFlashB = now + 1100;
      const deltaB = nextB - prevB;
      maybeAutoHighlight(deltaB, merged.teamBName);
    }
    updateScoreMiniPanel();
    syncLiveScoreToControls();
  }

  function maybeAutoHighlight(delta, teamName) {
    const cfg = getConfig();
    if (!cfg.autoHighlightOnBigShot) return;
    const is5x5 = studio.scoreData?.sport === 'basketball_5x5';
    const bigShot = is5x5 ? delta >= 3 : delta >= 2;
    if (bigShot && studio.ringBlobs.length > 0) {
      const tag = is5x5 ? '3 điểm' : '2 điểm';
      captureHighlight(tag + ' · ' + (teamName || ''));
    }
  }

  function pickBestMimeType() {
    if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return '';
    const candidates = [
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/mp4;codecs=avc1.4D401E,mp4a.40.2',
      'video/mp4',
      'video/webm;codecs=h264,opus',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm'
    ];
    for (const mime of candidates) {
      try {
        if (MediaRecorder.isTypeSupported(mime)) return mime;
      } catch (_) {}
    }
    return '';
  }

  function extensionForMime(mime) {
    return (mime && mime.toLowerCase().includes('mp4')) ? 'mp4' : 'webm';
  }

  function formatClock(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function formatHMS(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  // --------------------------------------------------------------------------
  // 4. REAL-TIME GRAPHICS OVERLAY COMPOSITOR (Canvas 2D Pipeline)
  // --------------------------------------------------------------------------
  function getCanvasDimensions() {
    const cfg = getConfig();
    return cfg.resolution === '1080p' ? { w: 1920, h: 1080 } : { w: 1280, h: 720 };
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function drawDemoBasketballCourt(ctx, W, H, t) {
    // Rich dark broadcast hardwood simulation so BTC can test overlay/replay/recap without a physical camera
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#071829');
    bg.addColorStop(0.32, '#0f2942');
    bg.addColorStop(0.34, '#b87a3d');
    bg.addColorStop(1, '#8d5625');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle hardwood planks
    ctx.strokeStyle = 'rgba(70, 35, 10, 0.16)';
    ctx.lineWidth = 2;
    for (let y = H * 0.36; y < H; y += H * 0.04) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Perspective court lines
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = Math.max(3, W * 0.003);
    // Baseline & sidelines
    ctx.beginPath();
    ctx.moveTo(W * 0.14, H * 0.37);
    ctx.lineTo(W * 0.86, H * 0.37);
    ctx.lineTo(W * 0.98, H * 0.96);
    ctx.lineTo(W * 0.02, H * 0.96);
    ctx.closePath();
    ctx.stroke();

    // Paint / Key
    ctx.fillStyle = 'rgba(13, 59, 102, 0.65)';
    ctx.beginPath();
    ctx.moveTo(W * 0.38, H * 0.37);
    ctx.lineTo(W * 0.62, H * 0.37);
    ctx.lineTo(W * 0.66, H * 0.66);
    ctx.lineTo(W * 0.34, H * 0.66);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 3-pt / 2-pt arc
    ctx.beginPath();
    ctx.ellipse(W * 0.5, H * 0.42, W * 0.33, H * 0.38, 0, 0.12 * Math.PI, 0.88 * Math.PI);
    ctx.stroke();

    // Animated basketball arc moving smoothly so Replay & Highlights visually prove motion!
    const phase = (t * 0.7) % 1;
    const bx = W * (0.28 + phase * 0.44);
    const by = H * (0.68 - Math.sin(phase * Math.PI) * 0.38);
    const br = Math.max(14, W * 0.015);
    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(bx, H * 0.76, br * 1.15, br * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();
    // Ball
    const ballGrad = ctx.createRadialGradient(bx - br * 0.3, by - br * 0.3, br * 0.15, bx, by, br);
    ballGrad.addColorStop(0, '#fb923c');
    ballGrad.addColorStop(0.7, '#ea580c');
    ballGrad.addColorStop(1, '#9a3412');
    ctx.fillStyle = ballGrad;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Arena scoreboard / banner hint in upper background
    ctx.fillStyle = 'rgba(244, 211, 94, 0.9)';
    ctx.font = `800 ${Math.round(W * 0.017)}px "Chakra Petch", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('BNU-DESK · CHẾ ĐỘ XEM THỬ SÂN ĐẤU (BẤM "BẬT CAMERA" ĐỂ QUAY THỰC TẾ)', W * 0.5, H * 0.18);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
    ctx.font = `600 ${Math.round(W * 0.012)}px "Be Vietnam Pro", sans-serif`;
    ctx.fillText('Đang dựng khung hình thực tế 30fps · Có thể test Overlay, Instant Replay & Xuất Highlight ngay', W * 0.5, H * 0.23);
    ctx.restore();
  }

  function drawCameraOffSlate(ctx, W, H) {
    ctx.save();
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#091220');
    bg.addColorStop(1, '#101d32');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.font = `800 ${Math.round(W * 0.022)}px "Chakra Petch", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('📷 CAMERA ĐANG TẮT', W * 0.5, H * 0.44);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.88)';
    ctx.font = `600 ${Math.round(W * 0.014)}px "Be Vietnam Pro", sans-serif`;
    ctx.fillText('Bấm nút "📷 Camera" bên dưới để kết nối lại hoặc chọn "🏀 Sân thử"', W * 0.5, H * 0.50);
    ctx.restore();
  }

  function drawVideoCover(ctx, videoEl, W, H, mirror) {
    const vw = videoEl.videoWidth || W;
    const vh = videoEl.videoHeight || H;
    if (!vw || !vh) return;
    const scale = Math.max(W / vw, H / vh);
    const dw = vw * scale;
    const dh = vh * scale;
    const dx = (W - dw) / 2;
    const dy = (H - dh) / 2;
    ctx.save();
    if (mirror) {
      ctx.translate(W, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(videoEl, dx, dy, dw, dh);
    ctx.restore();
  }

  function drawBroadcastOverlay(ctx, W, H, data, cfg) {
    if (!cfg.overlayVisible || !data) return;
    const s = (W / 1280) * (Number(cfg.overlayScale) || 1.0);
    const is5x5 = (data.sport || ((typeof state !== 'undefined' && state?.sport) ? state.sport : 'basketball_3x3')) === 'basketball_5x5';
    const shotMax = is5x5 ? 24 : 12;
    const isOT = Boolean(data.isOT) || (is5x5 && Number(data.currentQuarter || 1) >= 5);
    const qLabel = isOT ? 'OT' : (is5x5 ? ('Q' + (data.currentQuarter || 1)) : '');
    const clockStr = (isOT && !is5x5) ? 'OT +2' : formatClock(data.secondsLeft ?? 600);
    const shotBlank = (((!isOT || is5x5) && Number(data.secondsLeft) < shotMax && Number(data.secondsLeft) > 0) || data.shotClockBlank);
    const shotStr = shotBlank ? '—' : String(data.shotClockSec ?? shotMax);
    const shotWarn = !shotBlank && Number(data.shotClockSec ?? shotMax) <= 3;
    const bonusLimit = is5x5 ? 5 : 7;
    const bonusA = Number(data.foulsA || 0) >= bonusLimit;
    const bonusB = Number(data.foulsB || 0) >= bonusLimit;
    const now = Date.now();
    const flashA = studio.scoreFlashA > now;
    const flashB = studio.scoreFlashB > now;

    ctx.save();

    if (cfg.overlayStyle === 'corner_card') {
      // Compact vertical corner card (SportCam / NBA corner style)
      const cw = 320 * s;
      const ch = 132 * s;
      const pad = 28 * s;
      const x = cfg.overlayPos === 'top-right' ? (W - cw - pad) : pad;
      const y = (cfg.overlayPos === 'bottom') ? (H - ch - pad) : pad;

      // Shadow & Panel
      ctx.fillStyle = 'rgba(8, 20, 38, 0.92)';
      drawRoundedRect(ctx, x, y, cw, ch, 8 * s);
      ctx.fill();
      ctx.strokeStyle = '#f4d35e';
      ctx.lineWidth = 2 * s;
      ctx.stroke();

      // Team A Row
      ctx.fillStyle = cfg.teamAColor || '#0d3b66';
      ctx.fillRect(x + 2 * s, y + 2 * s, 10 * s, 44 * s);
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${Math.round(17 * s)}px "Be Vietnam Pro", sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(data.teamAName || 'ĐỘI A').slice(0, 16).toUpperCase(), x + 20 * s, y + 24 * s);
      ctx.fillStyle = flashA ? '#f4d35e' : '#38bdf8';
      ctx.font = `900 ${Math.round(28 * s)}px "Orbitron", monospace`;
      ctx.textAlign = 'right';
      ctx.fillText(String(data.scoreA ?? 0), x + cw - 16 * s, y + 25 * s);

      // Divider
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(x + 12 * s, y + 48 * s, cw - 24 * s, 1.5 * s);

      // Team B Row
      ctx.fillStyle = cfg.teamBColor || '#b91c1c';
      ctx.fillRect(x + 2 * s, y + 50 * s, 10 * s, 44 * s);
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${Math.round(17 * s)}px "Be Vietnam Pro", sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(String(data.teamBName || 'ĐỘI B').slice(0, 16).toUpperCase(), x + 20 * s, y + 72 * s);
      ctx.fillStyle = flashB ? '#f4d35e' : '#fb923c';
      ctx.font = `900 ${Math.round(28 * s)}px "Orbitron", monospace`;
      ctx.textAlign = 'right';
      ctx.fillText(String(data.scoreB ?? 0), x + cw - 16 * s, y + 73 * s);

      // Footer Clock Strip
      ctx.fillStyle = '#04111f';
      drawRoundedRect(ctx, x + 2 * s, y + 96 * s, cw - 4 * s, 34 * s, 4 * s);
      ctx.fill();
      const cornerLeftTag = qLabel || '3X3';
      ctx.fillStyle = '#f4d35e';
      ctx.font = `800 ${Math.round(14 * s)}px "Chakra Petch", sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(cornerLeftTag, x + 16 * s, y + 114 * s);
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.round(18 * s)}px "Orbitron", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(clockStr, x + cw * 0.5, y + 114 * s);
      if (cfg.showShotClock) {
        ctx.fillStyle = shotWarn ? '#ef4444' : '#f4d35e';
        ctx.font = `800 ${Math.round(18 * s)}px "Orbitron", monospace`;
        ctx.textAlign = 'right';
        ctx.fillText(shotStr, x + cw - 16 * s, y + 114 * s);
      }
    } else if (cfg.overlayStyle === 'fiba_bar') {
      // Compact horizontal bar matching Web Scoresheet HUD
      const bw = 760 * s;
      const bh = 62 * s;
      const bx = (W - bw) / 2;
      const by = (cfg.overlayPos === 'top' || cfg.overlayPos === 'top-left' || cfg.overlayPos === 'top-right')
        ? 24 * s
        : (H - bh - 26 * s);

      ctx.fillStyle = 'rgba(8, 35, 62, 0.94)';
      drawRoundedRect(ctx, bx, by, bw, bh, 6 * s);
      ctx.fill();
      ctx.strokeStyle = '#f4d35e';
      ctx.lineWidth = 2.5 * s;
      ctx.stroke();

      // Color bars
      ctx.fillStyle = cfg.teamAColor || '#0d3b66';
      ctx.fillRect(bx + 3 * s, by + 3 * s, 10 * s, bh - 6 * s);
      ctx.fillStyle = cfg.teamBColor || '#b91c1c';
      ctx.fillRect(bx + bw - 13 * s, by + 3 * s, 10 * s, bh - 6 * s);

      // Team A Name & Score
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f8fafc';
      ctx.font = `700 ${Math.round(18 * s)}px "Be Vietnam Pro", sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(String(data.teamAName || 'ĐỘI A').slice(0, 15).toUpperCase(), bx + 24 * s, by + bh / 2);

      ctx.fillStyle = flashA ? '#f4d35e' : '#38bdf8';
      ctx.font = `900 ${Math.round(30 * s)}px "Orbitron", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(String(data.scoreA ?? 0), bx + 266 * s, by + bh / 2);

      // Center clocks pill (3x3 hides period badge per FIBA 3x3 single-period spec)
      ctx.fillStyle = '#030d19';
      drawRoundedRect(ctx, bx + 306 * s, by + 8 * s, 148 * s, bh - 16 * s, 4 * s);
      ctx.fill();
      if (qLabel) {
        ctx.fillStyle = '#f4d35e';
        ctx.font = `800 ${Math.round(14 * s)}px "Chakra Petch", sans-serif`;
        ctx.textAlign = 'left';
        ctx.fillText(qLabel, bx + 316 * s, by + bh / 2);
      }
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.round(18 * s)}px "Orbitron", monospace`;
      ctx.textAlign = 'center';
      const fibaClockX = qLabel
        ? (cfg.showShotClock ? (bx + 382 * s) : (bx + 398 * s))
        : (cfg.showShotClock ? (bx + 362 * s) : (bx + 380 * s));
      ctx.fillText(clockStr, fibaClockX, by + bh / 2);
      if (cfg.showShotClock) {
        ctx.fillStyle = shotWarn ? '#ef4444' : '#f4d35e';
        ctx.font = `900 ${Math.round(17 * s)}px "Orbitron", monospace`;
        ctx.textAlign = 'right';
        ctx.fillText(shotStr, bx + 446 * s, by + bh / 2);
      }

      // Team B Score & Name
      ctx.fillStyle = flashB ? '#f4d35e' : '#fb923c';
      ctx.font = `900 ${Math.round(30 * s)}px "Orbitron", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(String(data.scoreB ?? 0), bx + 494 * s, by + bh / 2);

      ctx.fillStyle = '#f8fafc';
      ctx.font = `700 ${Math.round(18 * s)}px "Be Vietnam Pro", sans-serif`;
      ctx.textAlign = 'right';
      ctx.fillText(String(data.teamBName || 'ĐỘI B').slice(0, 15).toUpperCase(), bx + bw - 24 * s, by + bh / 2);
    } else {
      // 'broadcast_pro' — FIBA / ESPN full broadcast lower-third bar with fouls & bonus
      const bw = 920 * s;
      const bh = 78 * s;
      const bx = (W - bw) / 2;
      const by = (cfg.overlayPos === 'top' || cfg.overlayPos === 'top-left' || cfg.overlayPos === 'top-right')
        ? 24 * s
        : (H - bh - 26 * s);

      // Outer broadcast deck
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = 14 * s;
      ctx.fillStyle = 'rgba(6, 22, 40, 0.94)';
      drawRoundedRect(ctx, bx, by, bw, bh, 8 * s);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Top gold accent rule
      ctx.fillStyle = '#f4d35e';
      ctx.fillRect(bx + 12 * s, by, bw - 24 * s, 3 * s);

      // Left Team A block
      ctx.fillStyle = cfg.teamAColor || '#0d3b66';
      drawRoundedRect(ctx, bx + 6 * s, by + 7 * s, 300 * s, bh - 14 * s, 5 * s);
      ctx.fill();

      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.round(19 * s)}px "Be Vietnam Pro", sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(String(data.teamAName || 'ĐỘI A').slice(0, 15).toUpperCase(), bx + 20 * s, by + 30 * s);

      if (cfg.showFouls) {
        ctx.fillStyle = bonusA ? '#f4d35e' : 'rgba(255,255,255,0.75)';
        ctx.font = `700 ${Math.round(12 * s)}px "Chakra Petch", sans-serif`;
        ctx.fillText(`LỖI: ${data.foulsA ?? 0}${bonusA ? ' · BONUS' : ''}`, bx + 20 * s, by + 56 * s);
      }

      // Score A box
      ctx.fillStyle = flashA ? '#f4d35e' : 'rgba(4, 15, 29, 0.88)';
      drawRoundedRect(ctx, bx + 236 * s, by + 13 * s, 64 * s, bh - 26 * s, 4 * s);
      ctx.fill();
      ctx.fillStyle = flashA ? '#08233e' : '#ffffff';
      ctx.font = `900 ${Math.round(31 * s)}px "Orbitron", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(String(data.scoreA ?? 0), bx + 268 * s, by + bh / 2 + 1 * s);

      // Center Clock Console
      const cx = bx + 314 * s;
      const cw = 292 * s;
      ctx.fillStyle = '#030d19';
      drawRoundedRect(ctx, cx, by + 7 * s, cw, bh - 14 * s, 5 * s);
      ctx.fill();

      // Quarter pill (Only rendered in 5x5 or OT; hidden in 3x3 regular time)
      if (qLabel) {
        ctx.fillStyle = '#f4d35e';
        drawRoundedRect(ctx, cx + 10 * s, by + 20 * s, 48 * s, 38 * s, 4 * s);
        ctx.fill();
        ctx.fillStyle = '#08233e';
        ctx.font = `900 ${Math.round(18 * s)}px "Chakra Petch", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(qLabel, cx + 34 * s, by + 40 * s);
      }

      // Game Clock
      ctx.fillStyle = (Number(data.secondsLeft) <= 60 && Number(data.secondsLeft) > 0) ? '#fbbf24' : '#ffffff';
      ctx.font = `900 ${Math.round(28 * s)}px "Orbitron", monospace`;
      ctx.textAlign = 'center';
      const proClockX = qLabel
        ? (cfg.showShotClock ? (cx + 144 * s) : (cx + 174 * s))
        : (cfg.showShotClock ? (cx + 114 * s) : (cx + cw * 0.5));
      ctx.fillText(clockStr, proClockX, by + 40 * s);

      // Shot Clock Box
      if (cfg.showShotClock) {
        ctx.fillStyle = shotWarn ? '#dc2626' : '#1e293b';
        drawRoundedRect(ctx, cx + cw - 66 * s, by + 17 * s, 56 * s, 44 * s, 4 * s);
        ctx.fill();
        ctx.fillStyle = shotWarn ? '#ffffff' : '#f4d35e';
        ctx.font = `900 ${Math.round(24 * s)}px "Orbitron", monospace`;
        ctx.textAlign = 'center';
        ctx.fillText(shotStr, cx + cw - 38 * s, by + 40 * s);
      }

      // Right Team B block
      const rx = bx + bw - 306 * s;
      ctx.fillStyle = cfg.teamBColor || '#b91c1c';
      drawRoundedRect(ctx, rx, by + 7 * s, 300 * s, bh - 14 * s, 5 * s);
      ctx.fill();

      // Score B box
      ctx.fillStyle = flashB ? '#f4d35e' : 'rgba(4, 15, 29, 0.88)';
      drawRoundedRect(ctx, rx + 6 * s, by + 13 * s, 64 * s, bh - 26 * s, 4 * s);
      ctx.fill();
      ctx.fillStyle = flashB ? '#08233e' : '#ffffff';
      ctx.font = `900 ${Math.round(31 * s)}px "Orbitron", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(String(data.scoreB ?? 0), rx + 38 * s, by + bh / 2 + 1 * s);

      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.round(19 * s)}px "Be Vietnam Pro", sans-serif`;
      ctx.textAlign = 'right';
      ctx.fillText(String(data.teamBName || 'ĐỘI B').slice(0, 15).toUpperCase(), rx + 286 * s, by + 30 * s);

      if (cfg.showFouls) {
        ctx.fillStyle = bonusB ? '#f4d35e' : 'rgba(255,255,255,0.75)';
        ctx.font = `700 ${Math.round(12 * s)}px "Chakra Petch", sans-serif`;
        ctx.fillText(`${bonusB ? 'BONUS · ' : ''}LỖI: ${data.foulsB ?? 0}`, rx + 286 * s, by + 56 * s);
      }
    }

    // Timeout / Victory banner above or below scoreboard
    if (Number(data.timeoutCountdown || 0) > 0) {
      const tw = 420 * s, th = 36 * s;
      const tx = (W - tw) / 2, ty = 22 * s;
      ctx.fillStyle = 'rgba(217, 119, 6, 0.95)';
      drawRoundedRect(ctx, tx, ty, tw, th, 4 * s);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.round(15 * s)}px "Chakra Petch", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`⏱ HỘI Ý 30S · ${String(data.timeoutTeam || '').toUpperCase()} (${data.timeoutCountdown}s)`, W / 2, ty + th / 2);
    } else if (data.matchFinished) {
      const vw = 520 * s, vh = 40 * s;
      const vx = (W - vw) / 2, vy = 22 * s;
      ctx.fillStyle = 'rgba(16, 185, 129, 0.95)';
      drawRoundedRect(ctx, vx, vy, vw, vh, 4 * s);
      ctx.fill();
      ctx.fillStyle = '#042f2e';
      ctx.font = `900 ${Math.round(16 * s)}px "Chakra Petch", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const winName = data.winner === 'a' ? data.teamAName : data.teamBName;
      ctx.fillText(`🏆 KẾT THÚC · ${String(winName || '').toUpperCase()} (${data.scoreA} - ${data.scoreB})`, W / 2, vy + vh / 2);
    }

    // Top-right Tournament Watermark & LIVE/REC Pill
    if (cfg.showWatermark) {
      const pillY = 22 * s;
      const tagText = cfg.brandTag || ((typeof state !== 'undefined' && state?.title) ? state.title : 'BNU-DESK');
      ctx.font = `700 ${Math.round(13 * s)}px "Chakra Petch", sans-serif`;
      const displayTag = tagText.slice(0, 40).toUpperCase();
      const textW = Math.min(400 * s, ctx.measureText(displayTag).width + 26 * s);
      const liveW = (studio.whipLive || studio.recording) ? 74 * s : 0;
      const totalW = textW + liveW + (liveW ? 8 * s : 0);
      const px = W - totalW - 24 * s;

      if (liveW > 0) {
        ctx.fillStyle = studio.whipLive ? '#dc2626' : '#ea580c';
        drawRoundedRect(ctx, px, pillY, liveW, 30 * s, 4 * s);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = `900 ${Math.round(13 * s)}px "Chakra Petch", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(studio.whipLive ? '● LIVE' : '● REC', px + liveW / 2, pillY + 15 * s);
      }

      const tx = px + (liveW ? liveW + 8 * s : 0);
      ctx.fillStyle = 'rgba(8, 35, 62, 0.85)';
      drawRoundedRect(ctx, tx, pillY, textW, 30 * s, 4 * s);
      ctx.fill();
      ctx.strokeStyle = 'rgba(244, 211, 94, 0.6)';
      ctx.lineWidth = 1.5 * s;
      ctx.stroke();
      ctx.fillStyle = '#faf0ca';
      ctx.font = `700 ${Math.round(13 * s)}px "Chakra Petch", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(displayTag, tx + textW / 2, pillY + 15 * s);
    }

    ctx.restore();
  }

  function drawReplayBadgeAndStinger(ctx, W, H) {
    const s = W / 1280;
    const now = Date.now();
    if (studio.replayActive) {
      // Top-left REPLAY badge + progress bar (like SportCam ReplayVideoFilterRender)
      const bx = 24 * s, by = 22 * s, bw = 220 * s, bh = 38 * s;
      ctx.save();
      ctx.fillStyle = 'rgba(220, 38, 38, 0.94)';
      drawRoundedRect(ctx, bx, by, bw, bh, 5 * s);
      ctx.fill();
      ctx.strokeStyle = '#f4d35e';
      ctx.lineWidth = 2 * s;
      ctx.stroke();

      // Blinking dot
      if (Math.floor(now / 350) % 2 === 0) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(bx + 18 * s, by + bh / 2, 5 * s, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.round(15 * s)}px "Chakra Petch", sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`REPLAY · ${studio.replaySpeed}x`, bx + 32 * s, by + bh / 2);

      // Mini progress bar
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(bx, by + bh + 4 * s, bw, 5 * s);
      ctx.fillStyle = '#f4d35e';
      ctx.fillRect(bx, by + bh + 4 * s, bw * Math.max(0, Math.min(1, studio.replayProgress)), 5 * s);
      ctx.restore();
    }

    // Smooth stinger flash transition when entering/exiting Replay
    if (studio.transitionUntil > now) {
      const rem = (studio.transitionUntil - now) / 260;
      const alpha = Math.sin(Math.max(0, Math.min(1, rem)) * Math.PI);
      ctx.save();
      ctx.fillStyle = `rgba(8, 35, 62, ${0.88 * alpha})`;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = `rgba(244, 211, 94, ${alpha})`;
      ctx.font = `900 ${Math.round(44 * s)}px "Chakra Petch", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(studio.transitionLabel || 'INSTANT REPLAY', W / 2, H / 2);
      ctx.restore();
    }
  }

  function renderCompositeFrame() {
    if (!studio.canvas || !studio.ctx) return;
    const { w: W, h: H } = getCanvasDimensions();
    if (studio.canvas.width !== W || studio.canvas.height !== H) {
      studio.canvas.width = W;
      studio.canvas.height = H;
    }
    const ctx = studio.ctx;
    const cfg = getConfig();

    if (studio.replayActive && studio.replayVideo && studio.replayVideo.readyState >= 2) {
      drawVideoCover(ctx, studio.replayVideo, W, H, false);
      if (studio.replayVideo.duration && isFinite(studio.replayVideo.duration)) {
        studio.replayProgress = studio.replayVideo.currentTime / studio.replayVideo.duration;
      }
    } else if ((studio.sourceMode === 'camera' || studio.sourceMode === 'screen') && studio.sourceVideo && studio.sourceVideo.readyState >= 2) {
      drawVideoCover(ctx, studio.sourceVideo, W, H, studio.sourceMode === 'camera' && studio.mirrorVideo);
    } else if (studio.sourceMode === 'off') {
      drawCameraOffSlate(ctx, W, H);
    } else {
      studio.demoTime += 1 / 30;
      drawDemoBasketballCourt(ctx, W, H, studio.demoTime);
    }

    drawBroadcastOverlay(ctx, W, H, studio.scoreData, cfg);
    drawReplayBadgeAndStinger(ctx, W, H);
  }

  function startCompositorLoop() {
    stopCompositorLoop();
    // Use setInterval at 30fps so compositing continues smoothly even when browser tab is backgrounded during streaming!
    const intervalMs = Math.round(1000 / (getConfig().fps || 30));
    studio.compositorTimer = setInterval(renderCompositeFrame, intervalMs);
    renderCompositeFrame();
  }

  function stopCompositorLoop() {
    if (studio.compositorTimer) {
      clearInterval(studio.compositorTimer);
      studio.compositorTimer = null;
    }
    if (studio.rafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(studio.rafId);
      studio.rafId = null;
    }
  }

  function ensureProgramStream() {
    if (!studio.canvas || typeof studio.canvas.captureStream !== 'function') return null;
    const fps = getConfig().fps || 30;
    const videoStream = studio.canvas.captureStream(fps);
    const tracks = [...videoStream.getVideoTracks()];

    // Attach mixed audio track via Web Audio API (keeps audio stream continuous across camera/replay switches)
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        if (!studio.audioCtx) {
          studio.audioCtx = new AudioCtx();
          studio.audioDest = studio.audioCtx.createMediaStreamDestination();
          // Keep silent oscillator at 0 gain so audio track never starves encoders when mic is muted
          const osc = studio.audioCtx.createOscillator();
          const silentGain = studio.audioCtx.createGain();
          silentGain.gain.value = 0;
          osc.connect(silentGain);
          silentGain.connect(studio.audioDest);
          osc.start();
        }
        if (studio.audioCtx.state === 'suspended') studio.audioCtx.resume().catch(() => {});
        connectAudioTrackToMixer(studio.rawStream);
        const mixedAudio = studio.audioDest.stream.getAudioTracks();
        if (mixedAudio.length) tracks.push(mixedAudio[0]);
      }
    } catch (_) {}

    studio.programStream = new MediaStream(tracks);
    return studio.programStream;
  }

  function connectAudioTrackToMixer(stream) {
    if (!studio.audioCtx || !studio.audioDest) return;
    try {
      if (studio.audioSource) {
        studio.audioSource.disconnect();
        studio.audioSource = null;
      }
      if (stream && stream.getAudioTracks && stream.getAudioTracks().length > 0) {
        const src = studio.audioCtx.createMediaStreamSource(new MediaStream([stream.getAudioTracks()[0]]));
        const gain = studio.audioCtx.createGain();
        gain.gain.value = studio.micMuted ? 0 : 1;
        studio.audioGainNode = gain;
        src.connect(gain);
        gain.connect(studio.audioDest);
        studio.audioSource = src;
      }
    } catch (_) {}
  }

  // --------------------------------------------------------------------------
  // 5. CAMERA / SCREEN CAPTURE MANAGEMENT
  // --------------------------------------------------------------------------
  async function enumerateMediaDevices() {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      studio.availableCameras = list.filter(d => d.kind === 'videoinput');
      studio.availableMics = list.filter(d => d.kind === 'audioinput');
    } catch (_) {}
  }

  function stopRawSource() {
    stopRingBuffer();
    connectAudioTrackToMixer(null);
    if (studio.rawStream) {
      try {
        studio.rawStream.getTracks().forEach(t => t.stop());
      } catch (_) {}
      studio.rawStream = null;
    }
    if (studio.sourceVideo) {
      try { studio.sourceVideo.srcObject = null; } catch (_) {}
    }
  }

  function stopCamera() {
    stopRawSource();
    studio.sourceMode = 'off';
    startRingBuffer();
    renderCompositeFrame();
    notify('📷 Đã tắt Camera.');
    refreshStudioControlsUI();
    return false;
  }

  async function toggleCamera() {
    if (studio.sourceMode === 'camera') {
      return stopCamera();
    }
    return startCamera(studio.selectedVideoDeviceId);
  }

  async function startCamera(deviceId = '') {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      notify('Trình duyệt không hỗ trợ Camera trực tiếp (yêu cầu HTTPS hoặc localhost). Đang dùng chế độ Sân Mô Phỏng.');
      return false;
    }
    const { w, h } = getCanvasDimensions();
    const videoConstraint = deviceId
      ? { deviceId: { exact: deviceId }, width: { ideal: w }, height: { ideal: h }, frameRate: { ideal: 30 } }
      : { facingMode: { ideal: studio.facingMode }, width: { ideal: w }, height: { ideal: h }, frameRate: { ideal: 30 } };
    const audioConstraint = studio.selectedAudioDeviceId
      ? { deviceId: { exact: studio.selectedAudioDeviceId }, echoCancellation: true, noiseSuppression: true }
      : { echoCancellation: true, noiseSuppression: true };

    try {
      stopRawSource();
      const stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraint, audio: audioConstraint });
      studio.rawStream = stream;
      studio.sourceMode = 'camera';
      if (deviceId) studio.selectedVideoDeviceId = deviceId;
      if (!studio.sourceVideo) {
        studio.sourceVideo = document.createElement('video');
        studio.sourceVideo.muted = true;
        studio.sourceVideo.playsInline = true;
        studio.sourceVideo.autoplay = true;
      }
      studio.sourceVideo.srcObject = stream;
      await studio.sourceVideo.play().catch(() => {});
      connectAudioTrackToMixer(stream);
      await enumerateMediaDevices();
      startRingBuffer();
      notify('✓ Đã kết nối Camera & bộ đệm Instant Replay!');
      refreshStudioControlsUI();
      return true;
    } catch (err) {
      const msg = (err && err.name === 'NotAllowedError')
        ? 'Bạn chưa cấp quyền Camera/Micro trên trình duyệt. Hãy cho phép trong thanh địa chỉ rồi thử lại.'
        : 'Không mở được Camera trên thiết bị này. Bạn có thể dùng Chia sẻ màn hình hoặc Sân mô phỏng.';
      notify(msg);
      return false;
    }
  }

  async function flipCamera() {
    studio.facingMode = studio.facingMode === 'environment' ? 'user' : 'environment';
    studio.selectedVideoDeviceId = '';
    await startCamera();
  }

  async function startScreenCapture() {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      notify('Thiết bị này không hỗ trợ chia sẻ màn hình / Capture Card.');
      return false;
    }
    try {
      stopRawSource();
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: true });
      studio.rawStream = stream;
      studio.sourceMode = 'screen';
      if (!studio.sourceVideo) {
        studio.sourceVideo = document.createElement('video');
        studio.sourceVideo.muted = true;
        studio.sourceVideo.playsInline = true;
        studio.sourceVideo.autoplay = true;
      }
      studio.sourceVideo.srcObject = stream;
      await studio.sourceVideo.play().catch(() => {});
      stream.getVideoTracks()[0].onended = () => {
        studio.sourceMode = 'demo';
        stopRawSource();
        startRingBuffer();
        refreshStudioControlsUI();
      };
      connectAudioTrackToMixer(stream);
      startRingBuffer();
      notify('✓ Đang thu hình từ màn hình / Capture Card!');
      refreshStudioControlsUI();
      return true;
    } catch (_) {
      notify('Đã hủy chọn nguồn màn hình.');
      return false;
    }
  }

  function useDemoSource() {
    stopRawSource();
    studio.sourceMode = 'demo';
    startRingBuffer();
    notify('Đã chuyển sang nguồn Sân bóng mô phỏng (30fps).');
    refreshStudioControlsUI();
  }

  function toggleMicMute() {
    studio.micMuted = !studio.micMuted;
    if (studio.audioGainNode) {
      studio.audioGainNode.gain.value = studio.micMuted ? 0 : 1;
    }
    if (studio.rawStream) {
      studio.rawStream.getAudioTracks().forEach(t => { t.enabled = !studio.micMuted; });
    }
    refreshStudioControlsUI();
  }

  // --------------------------------------------------------------------------
  // 6. STAGGERED DUAL-MEDIARECORDER ROLLING RING BUFFER (LiveReplayCoordinator)
  //    Guarantees every buffered clip has a valid container init header!
  // --------------------------------------------------------------------------
  function getRingCaptureStream() {
    // Prefer clean raw camera stream (so Replay doesn't bake old scoreboard underneath live scoreboard);
    // In Demo mode, fall back to canvas stream so users can still test Replay & Highlights!
    if (studio.rawStream && studio.rawStream.getVideoTracks().length > 0) {
      return studio.rawStream;
    }
    if (studio.canvas && typeof studio.canvas.captureStream === 'function') {
      return studio.canvas.captureStream(24);
    }
    return null;
  }

  function spawnRingSegment() {
    if (typeof MediaRecorder === 'undefined') return;
    const stream = getRingCaptureStream();
    if (!stream) return;
    const cfg = getConfig();
    const mimeType = pickBestMimeType();
    const opts = mimeType ? { mimeType, videoBitsPerSecond: 2500000 } : { videoBitsPerSecond: 2500000 };
    let rec;
    try {
      rec = new MediaRecorder(stream, opts);
    } catch (_) {
      try { rec = new MediaRecorder(stream); } catch (__) { return; }
    }
    const chunks = [];
    const startedAt = Date.now();
    rec.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    rec.onstop = () => {
      if (!chunks.length) return;
      const endedAt = Date.now();
      const durationSec = Math.max(1, (endedAt - startedAt) / 1000);
      const blob = new Blob(chunks, { type: rec.mimeType || mimeType || 'video/webm' });
      studio.ringBlobs.push({ blob, startedAt, endedAt, durationSec, mimeType: blob.type });
      // Bound RAM strictly: keep only last 3 overlapping segments
      if (studio.ringBlobs.length > 3) studio.ringBlobs.shift();
      updateReplayStatusUI();
    };
    try {
      rec.start(1000);
    } catch (_) {
      return;
    }
    const slot = { rec, startedAt, chunks };
    studio.ringRecorders.push(slot);

    // Auto-finalize this segment after replaySeconds + 2s overlap
    const segMs = (Math.max(5, Math.min(20, cfg.replaySeconds || 8)) + 2) * 1000;
    slot.stopTimeout = setTimeout(() => {
      try {
        if (rec.state === 'recording') rec.stop();
      } catch (_) {}
      studio.ringRecorders = studio.ringRecorders.filter(s => s !== slot);
    }, segMs);
  }

  function startRingBuffer() {
    stopRingBuffer();
    if (typeof MediaRecorder === 'undefined') return;
    const cfg = getConfig();
    const staggerMs = Math.max(3000, Math.round(((cfg.replaySeconds || 8) / 2) * 1000));
    spawnRingSegment();
    studio.ringTimer = setInterval(spawnRingSegment, staggerMs);
    updateReplayStatusUI();
  }

  function stopRingBuffer() {
    if (studio.ringTimer) {
      clearInterval(studio.ringTimer);
      studio.ringTimer = null;
    }
    for (const slot of studio.ringRecorders) {
      clearTimeout(slot.stopTimeout);
      try { if (slot.rec && slot.rec.state === 'recording') slot.rec.stop(); } catch (_) {}
    }
    studio.ringRecorders = [];
  }

  function flushFreshestRingBlob() {
    return new Promise(resolve => {
      const now = Date.now();
      // Pick active recorder that has been recording for at least 2.5s (so we capture right up to THIS instant!)
      const active = studio.ringRecorders
        .filter(s => s.rec && s.rec.state === 'recording' && (now - s.startedAt) >= 2000)
        .sort((a, b) => a.startedAt - b.startedAt)[0];

      if (active) {
        clearTimeout(active.stopTimeout);
        const origOnStop = active.rec.onstop;
        active.rec.onstop = () => {
          if (origOnStop) origOnStop();
          studio.ringRecorders = studio.ringRecorders.filter(s => s !== active);
          spawnRingSegment();
          resolve(studio.ringBlobs[studio.ringBlobs.length - 1] || null);
        };
        try {
          active.rec.stop();
          return;
        } catch (_) {}
      }
      resolve(studio.ringBlobs[studio.ringBlobs.length - 1] || null);
    });
  }

  async function triggerInstantReplay(speedOverride = null) {
    if (studio.replayActive) {
      stopInstantReplay();
      return;
    }
    const cfg = getConfig();
    const speed = Number(speedOverride || cfg.replaySpeed || 0.75);
    studio.replaySpeed = [0.5, 0.75, 1.0].includes(speed) ? speed : 0.75;

    const entry = await flushFreshestRingBlob();
    if (!entry || !entry.blob || entry.blob.size === 0) {
      notify('Bộ đệm Replay đang ghi những giây đầu tiên (~3 giây). Hãy thử lại ngay!');
      return;
    }

    if (studio.replayBlobUrl) {
      try { URL.revokeObjectURL(studio.replayBlobUrl); } catch (_) {}
    }
    studio.replayBlobUrl = URL.createObjectURL(entry.blob);

    if (!studio.replayVideo) {
      studio.replayVideo = document.createElement('video');
      studio.replayVideo.muted = true;
      studio.replayVideo.playsInline = true;
    }
    const rv = studio.replayVideo;
    rv.src = studio.replayBlobUrl;
    rv.playbackRate = studio.replaySpeed;

    rv.onloadedmetadata = () => {
      const reqSec = Math.max(5, Math.min(20, cfg.replaySeconds || 8));
      if (isFinite(rv.duration) && rv.duration > reqSec + 0.5) {
        try { rv.currentTime = Math.max(0, rv.duration - reqSec); } catch (_) {}
      }
      studio.transitionLabel = `↺ INSTANT REPLAY · ${studio.replaySpeed}x`;
      studio.transitionUntil = Date.now() + 260;
      studio.replayActive = true;
      studio.replayProgress = 0;
      rv.playbackRate = studio.replaySpeed;
      rv.play().catch(() => {});
      notify(`↺ Đang phát lại tình huống (${studio.replaySpeed}x) — luồng livestream không bị ngắt!`);
      refreshStudioControlsUI();
    };
    rv.onended = () => {
      stopInstantReplay();
    };
    rv.onerror = () => {
      stopInstantReplay();
      notify('Không phát được đoạn Replay trên trình duyệt này.');
    };
  }

  // SportCam LiveReplayResumeGate — smooth return to live camera without breaking RTMP/WHIP or recording
  function stopInstantReplay() {
    if (!studio.replayActive) return;
    studio.replayActive = false;
    studio.replayProgress = 0;
    studio.transitionLabel = '● LIVE';
    studio.transitionUntil = Date.now() + 220;
    if (studio.replayVideo) {
      try { studio.replayVideo.pause(); } catch (_) {}
    }
    refreshStudioControlsUI();
  }

  // --------------------------------------------------------------------------
  // 7. LOCAL FULL-HD RECORDING & DIRECT WHIP WEBRTC LIVE STREAMING
  // --------------------------------------------------------------------------
  function toggleRecording() {
    if (studio.recording) {
      stopRecording();
    } else {
      startRecording();
    }
  }

  function startRecording() {
    if (typeof MediaRecorder === 'undefined') {
      notify('Trình duyệt không hỗ trợ ghi hình MediaRecorder.');
      return;
    }
    const stream = ensureProgramStream();
    if (!stream) {
      notify('Chưa khởi tạo được khung hình ghi video.');
      return;
    }
    const cfg = getConfig();
    const mimeType = pickBestMimeType();
    const bps = (cfg.bitrateKbps || 4000) * 1000;
    let rec;
    try {
      rec = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: bps } : { videoBitsPerSecond: bps });
    } catch (_) {
      rec = new MediaRecorder(stream);
    }
    studio.recordChunks = [];
    studio.recordBytes = 0;
    studio.recordStartedAt = Date.now();
    studio.recording = true;
    studio.recordPaused = false;
    studio.mediaRecorder = rec;

    rec.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        studio.recordChunks.push(ev.data);
        studio.recordBytes += ev.data.size;
      }
    };
    rec.onstop = () => {
      studio.recording = false;
      studio.recordPaused = false;
      if (studio.recordChunks.length > 0) {
        const finalMime = rec.mimeType || mimeType || 'video/webm';
        const blob = new Blob(studio.recordChunks, { type: finalMime });
        if (studio.lastRecordingUrl) {
          try { URL.revokeObjectURL(studio.lastRecordingUrl); } catch (_) {}
        }
        studio.lastRecordingUrl = URL.createObjectURL(blob);
        const ext = extensionForMime(finalMime);
        const matchSlug = `${studio.scoreData?.teamAName || 'TeamA'}-vs-${studio.scoreData?.teamBName || 'TeamB'}`
          .replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 48);
        studio.lastRecordingName = `bnu-desk-Live-${matchSlug}-${new Date().toISOString().slice(0, 10)}.${ext}`;
        triggerBlobDownload(studio.lastRecordingUrl, studio.lastRecordingName);
        notify(`✓ Đã lưu video trận đấu (${(blob.size / (1024 * 1024)).toFixed(1)} MB)!`);
      }
      refreshStudioControlsUI();
    };
    rec.start(1000);
    notify('● Bắt đầu ghi hình kèm bảng điểm trực tiếp!');
    refreshStudioControlsUI();
  }

  function stopRecording() {
    if (studio.mediaRecorder && studio.mediaRecorder.state !== 'inactive') {
      try { studio.mediaRecorder.stop(); } catch (_) {}
    } else {
      studio.recording = false;
      refreshStudioControlsUI();
    }
  }

  function triggerBlobDownload(url, filename) {
    if (typeof document === 'undefined') return;
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  // Direct Facebook Live & YouTube Live Stream-Key Broadcasting (RTMPS / RTMP over WebSocket Bridge)
  function validateStreamKeyConfig(platformInput, rawServerUrl, rawStreamKey) {
    const platform = ['facebook', 'youtube', 'custom'].includes(platformInput) ? platformInput : 'facebook';
    const preset = STREAM_PLATFORMS[platform] || STREAM_PLATFORMS.facebook;
    let serverUrl = String(rawServerUrl || '').trim();
    let streamKey = String(rawStreamKey || '').trim();

    // If user pasted full rtmp(s)://server/app/key into the Stream Key field, split it automatically
    const fullMatch = /^(rtmps?:\/\/[^/:?#]+(?::\d+)?\/[^/?#]+\/)(.+)$/i.exec(streamKey);
    if (fullMatch) {
      serverUrl = fullMatch[1];
      streamKey = fullMatch[2].trim();
    }

    if (!serverUrl) {
      serverUrl = preset.defaultServerUrl;
    }

    const m = /^(rtmps?):\/\/([^/:?#]+)(?::(\d+))?\/([^?#]*)/i.exec(serverUrl);
    if (!m) {
      return { ok: false, error: 'Địa chỉ máy chủ phát trực tiếp phải bắt đầu bằng rtmps:// hoặc rtmp://.' };
    }
    const scheme = m[1].toLowerCase();
    const hostname = m[2].toLowerCase();
    const isTls = scheme === 'rtmps';
    const port = m[3] ? parseInt(m[3], 10) : (isTls ? 443 : 1935);
    const app = (m[4] || '').replace(/^\/+|\/+$/g, '') || (platform === 'youtube' ? 'live2' : 'rtmp');

    if (
      !Number.isInteger(port) || port < 1 || port > 65535 ||
      hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal') ||
      /^127\./.test(hostname) || /^10\./.test(hostname) || /^192\.168\./.test(hostname) ||
      /^169\.254\./.test(hostname) || /^172\.(1[6-9]|2\d|3[01])\./.test(hostname) ||
      /^0\./.test(hostname) || hostname.includes(':')
    ) {
      return { ok: false, error: 'Địa chỉ máy chủ RTMP/RTMPS không hợp lệ hoặc bị chặn.' };
    }

    if (!streamKey || streamKey.length < 4 || streamKey.length > 300 || /\s/.test(streamKey)) {
      return {
        ok: false,
        error: `Hãy nhập Khoá luồng (Stream Key) hợp lệ của ${preset.name} để bắt đầu phát trực tiếp.`
      };
    }

    const normalizedServerUrl = `${scheme}://${hostname}:${port}/${app}/`;
    const tcUrl = `${scheme}://${hostname}:${port}/${app}`;
    return {
      ok: true,
      platform,
      platformName: preset.name,
      serverUrl: normalizedServerUrl,
      tcUrl,
      streamKey,
      scheme,
      hostname,
      port,
      isTls,
      app
    };
  }

  // Pure-JS RTMP/AMF0 Packetizer for direct Facebook Live & YouTube Live ingestion
  const RtmpMuxer = (() => {
    const enc = new TextEncoder();

    function concatBytes(arrays) {
      let total = 0;
      for (const a of arrays) total += a.byteLength;
      const out = new Uint8Array(total);
      let off = 0;
      for (const a of arrays) {
        out.set(a, off);
        off += a.byteLength;
      }
      return out;
    }

    function amf0String(str) {
      const b = enc.encode(String(str || ''));
      const out = new Uint8Array(3 + b.byteLength);
      out[0] = 0x02;
      out[1] = (b.byteLength >> 8) & 0xff;
      out[2] = b.byteLength & 0xff;
      out.set(b, 3);
      return out;
    }

    function amf0Number(num) {
      const out = new Uint8Array(9);
      out[0] = 0x00;
      const dv = new DataView(out.buffer);
      dv.setFloat64(1, Number(num) || 0, false);
      return out;
    }

    function amf0Boolean(val) {
      return new Uint8Array([0x01, val ? 1 : 0]);
    }

    function amf0Null() {
      return new Uint8Array([0x05]);
    }

    function amf0Object(obj) {
      const parts = [new Uint8Array([0x03])];
      for (const [k, v] of Object.entries(obj)) {
        if (v === undefined) continue;
        const kb = enc.encode(k);
        const kh = new Uint8Array(2 + kb.byteLength);
        kh[0] = (kb.byteLength >> 8) & 0xff;
        kh[1] = kb.byteLength & 0xff;
        kh.set(kb, 2);
        parts.push(kh);
        if (typeof v === 'number') parts.push(amf0Number(v));
        else if (typeof v === 'boolean') parts.push(amf0Boolean(v));
        else if (v === null) parts.push(amf0Null());
        else parts.push(amf0String(String(v)));
      }
      parts.push(new Uint8Array([0x00, 0x00, 0x09]));
      return concatBytes(parts);
    }

    function encodeChunk(csid, timestamp, msgTypeId, msgStreamId, payload, chunkSize = 4096) {
      const fullTs = Math.max(0, Math.floor(timestamp)) >>> 0;
      const useExt = fullTs >= 0xffffff;
      const ts = useExt ? 0xffffff : fullTs;
      const len = payload.byteLength;
      const header = new Uint8Array(useExt ? 16 : 12);
      header[0] = csid & 0x3f; // fmt 0
      header[1] = (ts >> 16) & 0xff;
      header[2] = (ts >> 8) & 0xff;
      header[3] = ts & 0xff;
      header[4] = (len >> 16) & 0xff;
      header[5] = (len >> 8) & 0xff;
      header[6] = len & 0xff;
      header[7] = msgTypeId & 0xff;
      // msgStreamId is 32-bit little-endian in RTMP Type 0 header
      header[8] = msgStreamId & 0xff;
      header[9] = (msgStreamId >> 8) & 0xff;
      header[10] = (msgStreamId >> 16) & 0xff;
      header[11] = (msgStreamId >> 24) & 0xff;
      const extBytes = new Uint8Array(4);
      if (useExt) {
        extBytes[0] = (fullTs >>> 24) & 0xff;
        extBytes[1] = (fullTs >>> 16) & 0xff;
        extBytes[2] = (fullTs >>> 8) & 0xff;
        extBytes[3] = fullTs & 0xff;
        header.set(extBytes, 12);
      }

      if (len <= chunkSize) {
        return concatBytes([header, payload]);
      }
      const parts = [header];
      let offset = 0;
      const contHeader = useExt
        ? concatBytes([new Uint8Array([0xc0 | (csid & 0x3f)]), extBytes])
        : new Uint8Array([0xc0 | (csid & 0x3f)]);
      while (offset < len) {
        if (offset > 0) parts.push(contHeader);
        const sliceEnd = Math.min(len, offset + chunkSize);
        parts.push(payload.subarray(offset, sliceEnd));
        offset = sliceEnd;
      }
      return concatBytes(parts);
    }

    function buildHandshakeC0C1() {
      const c0c1 = new Uint8Array(1537);
      c0c1[0] = 0x03; // RTMP version 3
      for (let i = 9; i < 1537; i++) {
        c0c1[i] = (i * 73 + 19) & 0xff;
      }
      return c0c1;
    }

    function buildHandshakeC2(serverBytes) {
      const c2 = new Uint8Array(1536);
      if (serverBytes && serverBytes.byteLength >= 1537) {
        c2.set(serverBytes.subarray(1, 1537), 0);
      }
      return c2;
    }

    function buildConnectSequence(app, tcUrl) {
      // 1. SetChunkSize(4096)
      const setChunkPayload = new Uint8Array([0x00, 0x00, 0x10, 0x00]);
      const p1 = encodeChunk(2, 0, 1, 0, setChunkPayload);

      // 2. connect(app, tcUrl) — full FMLE 3.0 fields required by Facebook Live & YouTube Live
      const connectPayload = concatBytes([
        amf0String('connect'),
        amf0Number(1),
        amf0Object({
          app,
          flashVer: 'FMLE/3.0 (compatible; FMSc/1.0)',
          tcUrl,
          fpad: false,
          capabilities: 15,
          audioCodecs: 0x0400,
          videoCodecs: 0x0080,
          videoFunction: 1,
          objectEncoding: 0
        })
      ]);
      const p2 = encodeChunk(3, 0, 20, 0, connectPayload);
      return concatBytes([p1, p2]);
    }

    function buildCreateStreamSequence(streamKey) {
      // Window Acknowledgement Size (2,500,000 bytes)
      const winAck = new Uint8Array([0x00, 0x26, 0x25, 0xa0]);
      const p0 = encodeChunk(2, 0, 5, 0, winAck);

      // releaseStream(streamKey)
      const relPayload = concatBytes([
        amf0String('releaseStream'),
        amf0Number(2),
        amf0Null(),
        amf0String(streamKey)
      ]);
      const p1 = encodeChunk(3, 0, 20, 0, relPayload);

      // FCPublish(streamKey)
      const fcPayload = concatBytes([
        amf0String('FCPublish'),
        amf0Number(3),
        amf0Null(),
        amf0String(streamKey)
      ]);
      const p2 = encodeChunk(3, 0, 20, 0, fcPayload);

      // createStream()
      const csPayload = concatBytes([
        amf0String('createStream'),
        amf0Number(4),
        amf0Null()
      ]);
      const p3 = encodeChunk(3, 0, 20, 0, csPayload);

      return concatBytes([p0, p1, p2, p3]);
    }

    function buildPublishCommand(streamKey, streamId = 1) {
      const pubPayload = concatBytes([
        amf0String('publish'),
        amf0Number(5),
        amf0Null(),
        amf0String(streamKey),
        amf0String('live')
      ]);
      return encodeChunk(8, 0, 20, streamId, pubPayload);
    }

    function buildMediaHeaders(width, height, bitrateKbps, streamId = 1, audioSampleRate = 44100, audioChannels = 2) {
      const metaPayload = concatBytes([
        amf0String('@setDataFrame'),
        amf0String('onMetaData'),
        amf0Object({
          width,
          height,
          videodatarate: bitrateKbps,
          framerate: 30,
          videocodecid: 7, // AVC (H.264)
          audiocodecid: 10, // AAC
          audiodatarate: 128,
          audiosamplerate: audioSampleRate,
          audiosamplesize: 16,
          stereo: audioChannels >= 2,
          encoder: 'BNU-DESK Livestream Studio'
        })
      ]);
      return encodeChunk(4, 0, 18, streamId, metaPayload);
    }

    // AudioSpecificConfig default: AAC-LC, 44.1kHz, stereo (0x12 0x10)
    function buildAacSequenceHeader(ascBytes, timestamp = 0, streamId = 1) {
      const asc = ascBytes && ascBytes.byteLength ? ascBytes : new Uint8Array([0x12, 0x10]);
      const pkt = new Uint8Array(2 + asc.byteLength);
      pkt[0] = 0xaf; // AAC, 44kHz flag, 16-bit, stereo (fixed for AAC in FLV)
      pkt[1] = 0x00; // AAC sequence header
      pkt.set(asc, 2);
      return encodeChunk(5, timestamp, 8, streamId, pkt);
    }

    function buildAacPacket(timestamp, rawAacBytes, streamId = 1) {
      const pkt = new Uint8Array(2 + rawAacBytes.byteLength);
      pkt[0] = 0xaf;
      pkt[1] = 0x01; // AAC raw frame
      pkt.set(rawAacBytes, 2);
      return encodeChunk(5, timestamp, 8, streamId, pkt);
    }

    function buildPublishSequence(app, tcUrl, streamKey, width, height, bitrateKbps) {
      return concatBytes([
        buildConnectSequence(app, tcUrl),
        buildCreateStreamSequence(streamKey),
        buildPublishCommand(streamKey, 1),
        buildMediaHeaders(width, height, bitrateKbps, 1)
      ]);
    }

    function buildAvcSequenceHeader(descBytes, timestamp, streamId = 1) {
      const hdr = new Uint8Array(5 + descBytes.byteLength);
      hdr[0] = 0x17; // Keyframe (1) + AVC (7)
      hdr[1] = 0x00; // AVC sequence header
      hdr[2] = 0x00;
      hdr[3] = 0x00;
      hdr[4] = 0x00;
      hdr.set(descBytes, 5);
      return encodeChunk(6, timestamp, 9, streamId, hdr);
    }

    function buildAvcVideoPacket(isKeyframe, timestamp, frameBytes, streamId = 1) {
      const pkt = new Uint8Array(5 + frameBytes.byteLength);
      pkt[0] = isKeyframe ? 0x17 : 0x27;
      pkt[1] = 0x01; // AVC NALU
      pkt[2] = 0x00;
      pkt[3] = 0x00;
      pkt[4] = 0x00;
      pkt.set(frameBytes, 5);
      return encodeChunk(6, timestamp, 9, streamId, pkt);
    }

    // Silent AAC-LC stereo frame (1024 samples) used when the browser cannot encode microphone audio
    function buildSilentAacPacket(timestamp, streamId = 1) {
      return buildAacPacket(timestamp, new Uint8Array([0x21, 0x10, 0x04, 0x60, 0x8c, 0x1c]), streamId);
    }

    // User Control Message (type 4): e.g. PingResponse (event 7) echoing server PingRequest (event 6)
    function buildUserControl(eventType, dataBytes) {
      const data = dataBytes || new Uint8Array(4);
      const payload = new Uint8Array(2 + data.byteLength);
      payload[0] = (eventType >> 8) & 0xff;
      payload[1] = eventType & 0xff;
      payload.set(data, 2);
      return encodeChunk(2, 0, 4, 0, payload);
    }

    function buildAcknowledgement(totalBytes) {
      const n = totalBytes >>> 0;
      return encodeChunk(2, 0, 3, 0, new Uint8Array([(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff]));
    }

    function decodeAmf0(bytes) {
      const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const dec = new TextDecoder();
      let p = 0;
      const out = [];
      const readStr = (long) => {
        const n = long ? dv.getUint32(p) : dv.getUint16(p);
        p += long ? 4 : 2;
        const s = dec.decode(bytes.subarray(p, p + n));
        p += n;
        return s;
      };
      const readVal = () => {
        const t = bytes[p++];
        switch (t) {
          case 0x00: { const v = dv.getFloat64(p); p += 8; return v; }
          case 0x01: return bytes[p++] !== 0;
          case 0x02: return readStr(false);
          case 0x03:
          case 0x08: {
            if (t === 0x08) p += 4;
            const o = {};
            while (p < bytes.byteLength) {
              const k = readStr(false);
              if (k === '' && bytes[p] === 0x09) { p++; break; }
              o[k] = readVal();
            }
            return o;
          }
          case 0x05:
          case 0x06: return null;
          case 0x0a: {
            const n = dv.getUint32(p); p += 4;
            const a = [];
            for (let i = 0; i < n; i++) a.push(readVal());
            return a;
          }
          case 0x0c: return readStr(true);
          default: throw new Error('Unsupported AMF0 type ' + t);
        }
      };
      try {
        while (p < bytes.byteLength) out.push(readVal());
      } catch (_) {}
      return out;
    }

    // Incremental RTMP chunk-stream de-multiplexer for server -> client messages
    function createChunkReader(onMessage) {
      let buf = new Uint8Array(0);
      let inChunkSize = 128;
      const streams = {};
      return {
        get chunkSize() { return inChunkSize; },
        push(bytes) {
          buf = buf.byteLength ? concatBytes([buf, bytes]) : new Uint8Array(bytes);
          let pos = 0;
          for (;;) {
            const avail = buf.byteLength - pos;
            if (avail < 1) break;
            const fmt = buf[pos] >> 6;
            let csid = buf[pos] & 0x3f;
            let p = pos + 1;
            if (csid === 0) { if (avail < 2) break; csid = 64 + buf[p]; p += 1; }
            else if (csid === 1) { if (avail < 3) break; csid = 64 + buf[p] + buf[p + 1] * 256; p += 2; }
            const hl = [11, 7, 3, 0][fmt];
            if (buf.byteLength < p + hl) break;
            const st = streams[csid] || (streams[csid] = { len: 0, type: 0, sid: 0, ext: false, parts: [], got: 0 });
            let len = st.len;
            let type = st.type;
            let sid = st.sid;
            let ext = st.ext;
            if (fmt <= 2) ext = ((buf[p] << 16) | (buf[p + 1] << 8) | buf[p + 2]) === 0xffffff;
            if (fmt <= 1) {
              len = (buf[p + 3] << 16) | (buf[p + 4] << 8) | buf[p + 5];
              type = buf[p + 6];
            }
            if (fmt === 0) sid = (buf[p + 7] | (buf[p + 8] << 8) | (buf[p + 9] << 16) | (buf[p + 10] << 24)) >>> 0;
            p += hl;
            if (ext) {
              if (buf.byteLength < p + 4) break;
              p += 4;
            }
            const continuing = fmt === 3 && st.got > 0;
            const remaining = continuing ? (len - st.got) : len;
            const need = Math.min(inChunkSize, remaining);
            if (buf.byteLength < p + need) break;
            st.len = len; st.type = type; st.sid = sid; st.ext = ext;
            if (!continuing) { st.parts = []; st.got = 0; }
            st.parts.push(buf.slice(p, p + need));
            st.got += need;
            pos = p + need;
            if (st.got >= st.len) {
              const payload = st.parts.length === 1 ? st.parts[0] : concatBytes(st.parts);
              st.parts = [];
              st.got = 0;
              if (st.type === 1 && payload.byteLength >= 4) {
                inChunkSize = (((payload[0] << 24) | (payload[1] << 16) | (payload[2] << 8) | payload[3]) >>> 0) & 0x7fffffff || 128;
              }
              onMessage(st.type, st.sid, payload);
            }
          }
          buf = pos > 0 ? buf.slice(pos) : buf;
        }
      };
    }

    return {
      concatBytes,
      buildHandshakeC0C1,
      buildHandshakeC2,
      buildConnectSequence,
      buildCreateStreamSequence,
      buildPublishCommand,
      buildMediaHeaders,
      buildPublishSequence,
      buildAvcSequenceHeader,
      buildAvcVideoPacket,
      buildAacSequenceHeader,
      buildAacPacket,
      buildSilentAacPacket,
      buildUserControl,
      buildAcknowledgement,
      decodeAmf0,
      createChunkReader
    };
  })();

  function selectStreamPlatform(platform) {
    const p = ['facebook', 'youtube', 'custom'].includes(platform) ? platform : 'facebook';
    const preset = STREAM_PLATFORMS[p] || STREAM_PLATFORMS.facebook;
    saveConfigPatch({
      streamPlatform: p,
      rtmpServerUrl: preset.defaultServerUrl
    }, true);
    renderStudioBody();
    refreshStudioControlsUI();
  }

  function setStreamKey(key) {
    const raw = String(key || '').trim();
    const cfg = getConfig();
    const fullMatch = /^(rtmps?:\/\/[^/:?#]+(?::\d+)?\/[^/?#]+\/)(.+)$/i.exec(raw);
    if (fullMatch) {
      studio.streamKey = fullMatch[2].trim();
      saveConfigPatch({ rtmpServerUrl: fullMatch[1] }, false);
      const srvEl = document.getElementById('lsRtmpServerInput');
      if (srvEl) srvEl.value = fullMatch[1];
      const keyEl = document.getElementById('lsStreamKeyInput');
      if (keyEl) keyEl.value = studio.streamKey;
    } else {
      studio.streamKey = raw;
    }
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('bnu_desk_live_stream_key_' + (cfg.streamPlatform || 'facebook'), studio.streamKey);
      }
    } catch (_) {}
  }

  function loadSessionStreamKey(platform) {
    if (studio.streamKey) return studio.streamKey;
    try {
      if (typeof sessionStorage !== 'undefined') {
        const saved = sessionStorage.getItem('bnu_desk_live_stream_key_' + (platform || 'facebook'));
        if (saved) {
          studio.streamKey = saved;
          return saved;
        }
      }
    } catch (_) {}
    return '';
  }

  function toggleShowStreamKey() {
    studio.showStreamKey = !studio.showStreamKey;
    const inp = document.getElementById('lsStreamKeyInput');
    if (inp) inp.type = studio.showStreamKey ? 'text' : 'password';
    const btn = document.getElementById('lsBtnToggleKeyVis');
    if (btn) btn.textContent = studio.showStreamKey ? '🙈 Ẩn' : '👁 Hiện';
  }

  async function toggleWhipStream() {
    if (studio.whipLive || studio.whipConnecting || studio.rtmpReconnectTimer) {
      studio.rtmpUserStopped = true;
      await stopWhipStream(true);
      return;
    }
    if (typeof isTournamentPaid === 'function' && !isTournamentPaid()) {
      if (typeof showLivestreamUpgradeDialog === 'function') showLivestreamUpgradeDialog();
      else notify('Chức năng Livestream không dành cho tài khoản Miễn phí.');
      return;
    }
    const cfg = getConfig();
    const platformSel = document.getElementById('lsStreamPlatformSel');
    const srvInput = document.getElementById('lsRtmpServerInput');
    const keyInput = document.getElementById('lsStreamKeyInput');

    const platform = platformSel ? platformSel.value : (cfg.streamPlatform || 'facebook');
    const serverUrl = srvInput ? srvInput.value.trim() : (cfg.rtmpServerUrl || STREAM_PLATFORMS[platform]?.defaultServerUrl || '');
    const rawKey = keyInput ? keyInput.value.trim() : loadSessionStreamKey(platform);
    if (rawKey) setStreamKey(rawKey);

    const check = validateStreamKeyConfig(platform, serverUrl, studio.streamKey);
    if (!check.ok) {
      studio.activeTab = 'broadcast';
      renderStudioBody();
      notify(check.error);
      return;
    }
    if (typeof WebSocket === 'undefined') {
      notify('Trình duyệt không hỗ trợ kết nối phát sóng trực tiếp.');
      return;
    }

    saveConfigPatch({
      streamPlatform: check.platform,
      rtmpServerUrl: check.serverUrl
    }, true);

    studio.rtmpUserStopped = false;
    studio.rtmpReconnectAttempts = 0;
    studio.rtmpLastCheck = check;
    studio.bytesSentTotal = 0;
    studio.framesSentCount = 0;
    await connectRtmpSession(check, false);
  }

  async function connectRtmpSession(check, isReconnect) {
    if (studio.rtmpReconnectTimer) {
      clearTimeout(studio.rtmpReconnectTimer);
      studio.rtmpReconnectTimer = null;
    }
    const cfg = getConfig();
    studio.whipConnecting = true;
    studio.lastStreamError = '';
    studio.whipStats = {
      state: isReconnect
        ? `Đang tự động nối lại ${check.platformName} (lần ${studio.rtmpReconnectAttempts})...`
        : `Đang kết nối ${check.platformName}...`,
      kbps: 0,
      fps: 0
    };
    if (studio.activeTab === 'broadcast') {
      try { renderStudioBody(); } catch (_) {}
    }
    refreshStudioControlsUI();

    try {
      const stream = ensureProgramStream();
      if (!stream) throw new Error('Không tạo được luồng video từ Canvas.');

      const wsProto = (typeof location !== 'undefined' && location.protocol === 'https:') ? 'wss:' : 'ws:';
      const host = (typeof location !== 'undefined' && location.host) ? location.host : 'BNU-DESK';
      const tourParam = (typeof tournamentId !== 'undefined' && tournamentId) ? `&tour=${encodeURIComponent(tournamentId)}` : '';
      const wsUrl = `${wsProto}//${host}/api/central/rtmp-relay?platform=${encodeURIComponent(check.platform)}&rtmpUrl=${encodeURIComponent(check.serverUrl)}${tourParam}`;

      const ws = new WebSocket(wsUrl);
      ws.binaryType = 'arraybuffer';
      studio.rtmpWs = ws;

      // RTMP protocol state machine: 'handshake' -> 'connect' -> 'create_stream' -> 'publish' -> 'streaming'
      const STAGE_LABELS = {
        handshake: 'bắt tay RTMP',
        connect: 'đăng nhập phiên RTMP',
        create_stream: 'khởi tạo luồng',
        publish: 'xác thực Khoá luồng',
        streaming: 'đang phát'
      };
      let stage = 'handshake';
      let handshakeBuf = new Uint8Array(0);
      let publishFallbackTimer = null;
      let rtmpStreamId = 1;
      let bytesReceived = 0;
      let lastAckBytes = 0;
      let serverWindowAck = 2500000;
      let explicitAuthRejected = false;
      const dims = getCanvasDimensions();
      const bitrateKbps = Number(cfg.bitrateKbps) || 4000;
      const keyHint = check.platform === 'facebook'
        ? 'Hãy tạo buổi phát mới trên Facebook (Live Producer → "Phần mềm phát trực tiếp"), sao chép lại Khoá luồng còn hiệu lực rồi thử lại.'
        : 'Hãy kiểm tra lại Khoá luồng và Máy chủ RTMP rồi thử lại.';

      const clearConnectWatchdog = () => {
        if (studio.rtmpConnectTimeout) {
          clearTimeout(studio.rtmpConnectTimeout);
          studio.rtmpConnectTimeout = null;
        }
        if (publishFallbackTimer) {
          clearTimeout(publishFallbackTimer);
          publishFallbackTimer = null;
        }
      };

      const sendBytes = (arr) => {
        if (!ws || ws.readyState !== 1 || studio.rtmpWs !== ws) return;
        ws.send(arr);
        studio.bytesSentTotal += arr.byteLength;
      };

      const setStage = (next, label) => {
        stage = next;
        studio.whipStats.state = label;
        refreshStudioControlsUI();
        updateStatusBarUI();
      };

      const scheduleAutoReconnect = (reasonText) => {
        if (studio.rtmpUserStopped || explicitAuthRejected) return false;
        if (studio.rtmpReconnectAttempts >= 6) return false;
        studio.rtmpReconnectAttempts++;
        const delayMs = Math.min(8000, 1200 * studio.rtmpReconnectAttempts);
        clearConnectWatchdog();
        stopWhipStream(false);
        studio.whipConnecting = true;
        studio.whipStats = {
          state: `Mất kết nối tạm thời · Tự nối lại ${check.platformName} sau ${(delayMs / 1000).toFixed(1)}s (lần ${studio.rtmpReconnectAttempts}/6)...`,
          kbps: 0,
          fps: 0
        };
        notify(`🔄 Luồng ${check.platformName} bị ngắt tạm thời${reasonText ? ' (' + reasonText + ')' : ''} — đang tự động nối lại...`);
        refreshStudioControlsUI();
        updateStatusBarUI();
        studio.rtmpReconnectTimer = setTimeout(() => {
          studio.rtmpReconnectTimer = null;
          if (!studio.rtmpUserStopped) {
            connectRtmpSession(check, true);
          }
        }, delayMs);
        return true;
      };

      const failStream = (message, canAutoRetry = false, retryReason = '') => {
        if (studio.rtmpWs !== ws) return;
        if (canAutoRetry && scheduleAutoReconnect(retryReason)) return;
        clearConnectWatchdog();
        stopWhipStream(true);
        reportStreamError(message);
      };

      // 20-second connection watchdog so UI never hangs indefinitely
      studio.rtmpConnectTimeout = setTimeout(() => {
        if (studio.rtmpWs === ws && !studio.whipLive) {
          const wasStreamingBefore = studio.rtmpReconnectAttempts > 0;
          failStream(
            `Quá thời gian kết nối tới ${check.platformName} (20s) ở bước ${STAGE_LABELS[stage] || stage}. ${stage === 'handshake' ? 'Máy chủ trung gian không nối được tới ' + check.hostname + '.' : keyHint}`,
            wasStreamingBefore,
            'quá thời gian bắt tay'
          );
        }
      }, 20000);

      const beginStreaming = () => {
        if (stage === 'streaming' || studio.rtmpWs !== ws) return;
        clearConnectWatchdog();
        setStage('streaming', `Đã xác thực Khoá luồng · Đang khởi động bộ mã hoá...`);
        startRtmpMediaPipeline(ws, check, dims, bitrateKbps, rtmpStreamId, isReconnect);
      };

      const reader = RtmpMuxer.createChunkReader((type, sid, payload) => {
        if (studio.rtmpWs !== ws) return;
        // Window Acknowledgement Size from server
        if (type === 5 && payload.byteLength >= 4) {
          serverWindowAck = (((payload[0] << 24) | (payload[1] << 16) | (payload[2] << 8) | payload[3]) >>> 0) || serverWindowAck;
          return;
        }
        // User Control: answer PingRequest (6) with PingResponse (7)
        if (type === 4 && payload.byteLength >= 6) {
          const evType = (payload[0] << 8) | payload[1];
          if (evType === 6) sendBytes(RtmpMuxer.buildUserControl(7, payload.slice(2, 6)));
          return;
        }
        if (type !== 20 && type !== 17) return;
        const vals = RtmpMuxer.decodeAmf0(type === 17 ? payload.subarray(1) : payload);
        const name = vals[0];
        const txn = vals[1];
        let info = {};
        for (let i = 2; i < vals.length; i++) {
          if (vals[i] && typeof vals[i] === 'object') { info = vals[i]; break; }
        }

        if (name === '_error') {
          explicitAuthRejected = true;
          const desc = info.description || info.code || 'lệnh bị từ chối';
          failStream(`${check.platformName} từ chối kết nối RTMP ở bước ${STAGE_LABELS[stage] || stage}: ${desc}. ${keyHint}`);
          return;
        }
        if (name === '_result' && txn === 1 && stage === 'connect') {
          setStage('create_stream', `Đã đăng nhập ${check.platformName} · Đang khởi tạo luồng phát...`);
          sendBytes(RtmpMuxer.buildCreateStreamSequence(check.streamKey));
          return;
        }
        if (name === '_result' && txn === 4 && stage === 'create_stream') {
          if (typeof vals[3] === 'number' && vals[3] > 0) rtmpStreamId = vals[3];
          setStage('publish', `Đang xác thực Khoá luồng ${check.platformName}...`);
          sendBytes(RtmpMuxer.buildPublishCommand(check.streamKey, rtmpStreamId));
          // Some custom RTMP servers never send NetStream.Publish.Start
          publishFallbackTimer = setTimeout(() => {
            if (stage === 'publish' && studio.rtmpWs === ws && check.platform === 'custom') beginStreaming();
          }, 4000);
          return;
        }
        if (name === 'onStatus') {
          const code = String(info.code || '');
          const level = String(info.level || '');
          if (code === 'NetStream.Publish.Start') {
            beginStreaming();
            return;
          }
          if (level === 'error' || /Failed|Rejected|BadName|Denied|Error/i.test(code)) {
            explicitAuthRejected = true;
            failStream(`${check.platformName} từ chối Khoá luồng: ${info.description || code}. ${keyHint}`);
          }
        }
      });

      ws.onopen = () => {
        setStage('handshake', `Đang mở kênh TLS tới ${check.platformName}...`);
        // Send RTMP C0 + C1 Handshake (1537 bytes)
        sendBytes(RtmpMuxer.buildHandshakeC0C1());
        // Bidirectional JSON keepalive every 20s prevents Cloudflare 100s read-idle WebSocket timeout
        if (studio.relayPingTimer) clearInterval(studio.relayPingTimer);
        studio.relayPingTimer = setInterval(() => {
          if (studio.rtmpWs === ws && ws.readyState === 1) {
            try { ws.send(JSON.stringify({ type: 'relay_ping', ts: Date.now() })); } catch (_) {}
          }
        }, 20000);
      };

      ws.onmessage = (ev) => {
        if (studio.rtmpWs !== ws) return;
        // Diagnostic & heartbeat JSON control messages from /api/central/rtmp-relay
        if (typeof ev.data === 'string') {
          try {
            const msg = JSON.parse(ev.data);
            if (msg.type === 'relay_pong') {
              return;
            }
            if (msg.type === 'relay_connected') {
              if (stage === 'handshake') {
                studio.whipStats.state = `Đã nối TLS ${msg.hostname}:${msg.port} · Đang bắt tay RTMP...`;
                refreshStudioControlsUI();
              }
            } else if (msg.type === 'relay_error') {
              const wasLive = studio.whipLive || studio.rtmpReconnectAttempts > 0;
              failStream(
                `Kết nối tới ${check.platformName} bị gián đoạn: ${msg.message || 'lỗi mạng'}.`,
                wasLive,
                msg.message || 'lỗi đường truyền'
              );
            }
          } catch (_) {}
          return;
        }
        if (!(ev.data instanceof ArrayBuffer)) return;
        const chunk = new Uint8Array(ev.data);

        bytesReceived += chunk.byteLength;
        if (bytesReceived - lastAckBytes >= serverWindowAck) {
          lastAckBytes = bytesReceived;
          sendBytes(RtmpMuxer.buildAcknowledgement(bytesReceived));
        }

        if (stage === 'handshake') {
          handshakeBuf = RtmpMuxer.concatBytes([handshakeBuf, chunk]);
          // Wait for complete S0 (1) + S1 (1536) + S2 (1536) = 3073 bytes
          if (handshakeBuf.byteLength < 3073) return;
          if (handshakeBuf[0] !== 0x03) {
            failStream(`Máy chủ ${check.hostname} không phản hồi theo giao thức RTMP. Kiểm tra lại Máy chủ RTMP/RTMPS (Server URL).`);
            return;
          }
          setStage('connect', `Đang đăng nhập phiên RTMP ${check.platformName}...`);
          const c2 = RtmpMuxer.buildHandshakeC2(handshakeBuf);
          const connectSeq = RtmpMuxer.buildConnectSequence(check.app, check.tcUrl);
          sendBytes(RtmpMuxer.concatBytes([c2, connectSeq]));
          const leftover = handshakeBuf.slice(3073);
          handshakeBuf = new Uint8Array(0);
          if (leftover.byteLength > 0) reader.push(leftover);
          return;
        }
        reader.push(chunk);
      };

      ws.onerror = () => {
        const wasLive = studio.whipLive || studio.rtmpReconnectAttempts > 0;
        failStream(
          `Không mở được kênh phát tới ${check.platformName}. Kiểm tra kết nối mạng rồi thử lại.`,
          wasLive,
          'lỗi socket'
        );
      };

      ws.onclose = (ev) => {
        if (studio.rtmpWs !== ws) return;
        const reason = ev?.reason ? ` (${ev.reason})` : '';
        if (studio.whipLive || studio.rtmpReconnectAttempts > 0) {
          failStream(
            `Mất kết nối phát trực tiếp ${check.platformName}${reason}. Bấm "Bắt đầu Phát" để nối lại.`,
            true,
            ev?.reason || 'ngắt kết nối'
          );
        } else {
          failStream(`${check.platformName} đóng kết nối ở bước ${STAGE_LABELS[stage] || stage}${reason}. ${stage === 'handshake' ? '' : keyHint}`);
        }
      };
    } catch (err) {
      await stopWhipStream(true);
      notify(err?.message || `Không khởi tạo được luồng phát ${check.platformName}.`);
    }
  }

  function reportStreamError(message) {
    studio.lastStreamError = String(message || 'Không phát được luồng trực tiếp.');
    studio.whipStats = { state: 'Lỗi – chưa phát được', kbps: 0, fps: 0 };
    notify('❌ ' + studio.lastStreamError);
    if (studio.activeTab === 'broadcast') {
      try { renderStudioBody(); } catch (_) {}
    }
    refreshStudioControlsUI();
  }

  function buildAacAscFallback(sampleRate, channels) {
    const rates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
    let idx = rates.indexOf(Number(sampleRate));
    if (idx < 0) idx = 4;
    const ch = Math.max(1, Math.min(2, Number(channels) || 2));
    // audioObjectType=2 (AAC-LC) : 5 bits | samplingFrequencyIndex : 4 bits | channelConfiguration : 4 bits | 3 zero bits
    return new Uint8Array([(2 << 3) | (idx >> 1), ((idx & 1) << 7) | (ch << 3)]);
  }

  async function pickH264EncoderConfig(dims, bitrateKbps) {
    // Prefer Constrained Baseline / Main profile first so WebCodecs never emits B-frames with CTS != DTS
    const codecs = dims.w > 1280
      ? ['avc1.42E028', 'avc1.4D4028', 'avc1.640028']
      : ['avc1.42E01F', 'avc1.4D401F', 'avc1.42E028', 'avc1.640028'];
    for (const codec of codecs) {
      for (const extra of [
        { latencyMode: 'realtime', bitrateMode: 'constant' },
        { latencyMode: 'realtime' },
        { bitrateMode: 'constant' },
        {}
      ]) {
        const c = Object.assign({
          codec,
          width: dims.w,
          height: dims.h,
          bitrate: bitrateKbps * 1000,
          framerate: 30,
          avc: { format: 'avc' }
        }, extra);
        try {
          const r = await VideoEncoder.isConfigSupported(c);
          if (r && r.supported) return c;
        } catch (_) {}
      }
    }
    return null;
  }

  async function startRtmpMediaPipeline(ws, check, dims, bitrateKbps, streamId = 1, isReconnect = false) {
    if (!ws || ws.readyState !== 1 || studio.rtmpWs !== ws) return;
    const isActive = () => studio.rtmpWs === ws && ws.readyState === 1;

    if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
      stopWhipStream(true);
      reportStreamError('Trình duyệt này không hỗ trợ mã hoá video H.264 (WebCodecs) nên không phát thẳng bằng Khoá luồng được. Hãy dùng Google Chrome hoặc Microsoft Edge bản mới (máy tính hoặc Android), hoặc dùng link OBS bên dưới.');
      return;
    }
    const vcfg = await pickH264EncoderConfig(dims, bitrateKbps);
    if (!isActive()) return;
    if (!vcfg) {
      stopWhipStream(true);
      reportStreamError(`Thiết bị không hỗ trợ mã hoá H.264 ở ${dims.w}×${dims.h}. Hãy chọn độ phân giải 720p hoặc dùng link OBS bên dưới.`);
      return;
    }

    const send = (pkt) => {
      if (!isActive()) return false;
      ws.send(pkt);
      studio.bytesSentTotal += pkt.byteLength;
      return true;
    };
    const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const nowMs = () => Math.max(0, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0));
    // Guarantee strictly non-decreasing timestamps across both video and audio RTMP streams
    let lastVideoTs = 0;
    let lastAudioTs = 0;
    const nextVideoTs = (rawTs) => {
      lastVideoTs = Math.max(lastVideoTs, Math.max(0, Math.round(rawTs)));
      return lastVideoTs;
    };
    const nextAudioTs = (rawTs) => {
      lastAudioTs = Math.max(lastAudioTs, Math.max(0, Math.round(rawTs)));
      return lastAudioTs;
    };
    const MAX_BUFFERED = 4 * 1024 * 1024;

    // Stream metadata first (onMetaData)
    const audioRateHint = (studio.audioCtx && studio.audioCtx.sampleRate) || 44100;
    send(RtmpMuxer.buildMediaHeaders(dims.w, dims.h, bitrateKbps, streamId, audioRateHint, 2));

    // ---------------- VIDEO: WebCodecs H.264 (AVCC) -> FLV/RTMP ----------------
    let avcHeaderSent = false;
    let encoder = null;
    try {
      encoder = new VideoEncoder({
        output: (chunk, meta) => {
          if (!isActive()) return;
          const ts = nextVideoTs(chunk.timestamp / 1000);
          const desc = meta && meta.decoderConfig && meta.decoderConfig.description;
          if (desc) {
            const descBytes = ArrayBuffer.isView(desc)
              ? new Uint8Array(desc.buffer, desc.byteOffset, desc.byteLength)
              : new Uint8Array(desc);
            if (!avcHeaderSent) {
              send(RtmpMuxer.buildAvcSequenceHeader(descBytes, ts, streamId));
              avcHeaderSent = true;
            }
          }
          if (!avcHeaderSent) return;
          const frameBytes = new Uint8Array(chunk.byteLength);
          chunk.copyTo(frameBytes);
          send(RtmpMuxer.buildAvcVideoPacket(chunk.type === 'key', ts, frameBytes, streamId));
          studio.framesSentCount++;
          if (!studio.firstFrameSentAt) {
            studio.firstFrameSentAt = Date.now();
            studio.rtmpReconnectAttempts = 0;
            studio.whipStats.state = `● ĐANG PHÁT (${check.platformName})`;
            refreshStudioControlsUI();
          }
        },
        error: (e) => {
          if (!isActive()) return;
          stopWhipStream(true);
          reportStreamError('Bộ mã hoá video H.264 gặp lỗi: ' + (e && e.message ? e.message : 'không xác định') + '. Hãy thử độ phân giải 720p.');
        }
      });
      encoder.configure(vcfg);
    } catch (e) {
      stopWhipStream(true);
      reportStreamError('Không khởi tạo được bộ mã hoá H.264: ' + (e && e.message ? e.message : 'không xác định'));
      return;
    }
    studio.videoEncoder = encoder;

    studio.whipConnecting = false;
    studio.whipLive = true;
    if (!isReconnect || !studio.whipStartedAt) {
      studio.whipStartedAt = Date.now();
    }
    studio.firstFrameSentAt = 0;
    studio.lastStreamError = '';
    studio.whipStats.state = isReconnect
      ? `● ĐÃ NỐI LẠI (${check.platformName})`
      : `Đang gửi khung hình đầu tiên tới ${check.platformName}...`;
    startWhipStatsPoller();
    notify(isReconnect
      ? `✅ ĐÃ KẾT NỐI LẠI LUỒNG ${check.platformName.toUpperCase()}!`
      : `📡 ĐÃ LÊN SÓNG TRỰC TIẾP TRÊN ${check.platformName.toUpperCase()}!`);
    refreshStudioControlsUI();

    let lastKeyAt = -1e9;
    let lastFrameAt = -1;
    studio.encodeFrameTimer = setInterval(() => {
      if (!studio.whipLive || !studio.canvas || !studio.videoEncoder || studio.videoEncoder.state !== 'configured') return;
      if (studio.videoEncoder.encodeQueueSize > 3) return;
      if (ws.bufferedAmount > MAX_BUFFERED) return; // upload too slow: drop frames instead of piling up memory
      try {
        let tMs = nowMs();
        if (tMs <= lastFrameAt) tMs = lastFrameAt + 1;
        lastFrameAt = tMs;
        const keyFrame = !avcHeaderSent || (tMs - lastKeyAt) >= 2000; // Facebook/YouTube require 2s GOP
        if (keyFrame) lastKeyAt = tMs;
        const vf = new VideoFrame(studio.canvas, { timestamp: tMs * 1000 });
        studio.videoEncoder.encode(vf, { keyFrame });
        vf.close();
      } catch (_) {}
    }, 33);

    // ---------------- AUDIO: AAC-LC (microphone mix) or silent AAC fallback ----------------
    let silentStarted = false;
    const startSilentAudio = () => {
      if (silentStarted || !isActive()) return;
      silentStarted = true;
      stopRealAudio();
      const base = nextAudioTs(nowMs());
      let n = 0;
      send(RtmpMuxer.buildAacSequenceHeader(null, base, streamId)); // 44.1kHz stereo AAC-LC
      studio.audioFrameTimer = setInterval(() => {
        if (!studio.whipLive || !isActive()) return;
        const elapsed = Math.max(0, nowMs() - base);
        let guard = 0;
        while ((n * 1024 * 1000) / 44100 <= elapsed && guard++ < 50) {
          const ts = nextAudioTs(base + Math.round((n * 1024 * 1000) / 44100));
          send(RtmpMuxer.buildSilentAacPacket(ts, streamId));
          n++;
        }
      }, 100);
    };
    const stopRealAudio = () => {
      if (studio.audioEncoder) { try { studio.audioEncoder.close(); } catch (_) {} studio.audioEncoder = null; }
      if (studio.audioReader) { try { studio.audioReader.cancel(); } catch (_) {} studio.audioReader = null; }
      if (studio.audioTrackClone) { try { studio.audioTrackClone.stop(); } catch (_) {} studio.audioTrackClone = null; }
    };

    const programAudio = studio.programStream && studio.programStream.getAudioTracks ? studio.programStream.getAudioTracks()[0] : null;
    if (!programAudio || typeof AudioEncoder === 'undefined' || typeof MediaStreamTrackProcessor === 'undefined') {
      startSilentAudio();
      return;
    }
    try {
      const trackClone = programAudio.clone();
      studio.audioTrackClone = trackClone;
      const processor = new MediaStreamTrackProcessor({ track: trackClone });
      const areader = processor.readable.getReader();
      studio.audioReader = areader;
      let aenc = null;
      let ascSent = false;
      let sampleRate = 48000;
      let channels = 2;
      const realAudioWatchdog = setTimeout(() => { if (!ascSent) startSilentAudio(); }, 2500);
      (async () => {
        for (;;) {
          const { done, value } = await areader.read();
          if (done || silentStarted || !studio.whipLive || !isActive()) {
            if (value) value.close();
            break;
          }
          if (!aenc) {
            sampleRate = value.sampleRate || 48000;
            channels = Math.max(1, Math.min(2, value.numberOfChannels || 2));
            const acfg = { codec: 'mp4a.40.2', sampleRate, numberOfChannels: channels, bitrate: 128000 };
            const sup = await AudioEncoder.isConfigSupported(acfg).catch(() => null);
            if (!sup || !sup.supported) { value.close(); startSilentAudio(); break; }
            aenc = new AudioEncoder({
              output: (chunk, meta) => {
                if (!isActive() || silentStarted) return;
                // Anchor audio timestamps to wall-clock nowMs() so audio never drifts away from video
                const ts = nextAudioTs(nowMs());
                if (!ascSent) {
                  const d = meta && meta.decoderConfig && meta.decoderConfig.description;
                  const asc = d
                    ? (ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d))
                    : buildAacAscFallback(sampleRate, channels);
                  send(RtmpMuxer.buildAacSequenceHeader(asc, ts, streamId));
                  ascSent = true;
                  clearTimeout(realAudioWatchdog);
                }
                const raw = new Uint8Array(chunk.byteLength);
                chunk.copyTo(raw);
                send(RtmpMuxer.buildAacPacket(ts, raw, streamId));
              },
              error: () => { startSilentAudio(); }
            });
            aenc.configure(acfg);
            studio.audioEncoder = aenc;
          }
          if ((value.numberOfChannels || channels) !== channels || (value.sampleRate || sampleRate) !== sampleRate) {
            value.close();
            continue;
          }
          try { aenc.encode(value); } catch (_) {}
          value.close();
        }
      })().catch(() => startSilentAudio());
    } catch (_) {
      startSilentAudio();
    }
  }

  function startWhipStatsPoller() {
    if (studio.whipStatsTimer) clearInterval(studio.whipStatsTimer);
    let prevBytes = 0;
    let prevFrames = 0;
    let prevTs = Date.now();
    studio.whipStatsTimer = setInterval(() => {
      if (!studio.whipLive) return;
      const now = Date.now();
      const dtSec = Math.max(0.5, (now - prevTs) / 1000);
      const dBytes = Math.max(0, studio.bytesSentTotal - prevBytes);
      const dFrames = Math.max(0, studio.framesSentCount - prevFrames);
      studio.whipStats.kbps = Math.round((dBytes * 8) / (dtSec * 1000));
      studio.whipStats.fps = Math.min(60, Math.round(dFrames / dtSec));
      prevBytes = studio.bytesSentTotal;
      prevFrames = studio.framesSentCount;
      prevTs = now;
      updateStatusBarUI();
    }, 1500);
  }

  async function stopWhipStream(resetReconnect = true) {
    if (resetReconnect && studio.rtmpReconnectTimer) {
      clearTimeout(studio.rtmpReconnectTimer);
      studio.rtmpReconnectTimer = null;
    }
    if (studio.rtmpConnectTimeout) {
      clearTimeout(studio.rtmpConnectTimeout);
      studio.rtmpConnectTimeout = null;
    }
    if (studio.relayPingTimer) {
      clearInterval(studio.relayPingTimer);
      studio.relayPingTimer = null;
    }
    if (studio.whipStatsTimer) {
      clearInterval(studio.whipStatsTimer);
      studio.whipStatsTimer = null;
    }
    if (studio.encodeFrameTimer) {
      clearInterval(studio.encodeFrameTimer);
      studio.encodeFrameTimer = null;
    }
    if (studio.audioFrameTimer) {
      clearInterval(studio.audioFrameTimer);
      studio.audioFrameTimer = null;
    }
    if (studio.videoEncoder) {
      try { studio.videoEncoder.close(); } catch (_) {}
      studio.videoEncoder = null;
    }
    if (studio.fallbackStreamRecorder) {
      try { if (studio.fallbackStreamRecorder.state !== 'inactive') studio.fallbackStreamRecorder.stop(); } catch (_) {}
      studio.fallbackStreamRecorder = null;
    }
    if (studio.audioEncoder) {
      try { studio.audioEncoder.close(); } catch (_) {}
      studio.audioEncoder = null;
    }
    if (studio.audioReader) {
      try { studio.audioReader.cancel(); } catch (_) {}
      studio.audioReader = null;
    }
    if (studio.audioTrackClone) {
      try { studio.audioTrackClone.stop(); } catch (_) {}
      studio.audioTrackClone = null;
    }
    if (studio.rtmpWs) {
      const ws = studio.rtmpWs;
      studio.rtmpWs = null;
      try { ws.close(); } catch (_) {}
    }
    studio.whipLive = false;
    studio.whipConnecting = false;
    if (resetReconnect) {
      studio.whipStats = { state: 'Sẵn sàng', kbps: 0, fps: 0 };
    }
    refreshStudioControlsUI();
  }

  // --------------------------------------------------------------------------
  // 8. MATCH HIGHLIGHTS CAPTURE & IN-BROWSER RECAP COMPILATION (Media3 equivalent)
  // --------------------------------------------------------------------------
  function grabCanvasThumbnail() {
    if (!studio.canvas) return '';
    try {
      const thumbCanvas = document.createElement('canvas');
      thumbCanvas.width = 320;
      thumbCanvas.height = 180;
      const tctx = thumbCanvas.getContext('2d');
      tctx.drawImage(studio.canvas, 0, 0, 320, 180);
      return thumbCanvas.toDataURL('image/jpeg', 0.72);
    } catch (_) {
      return '';
    }
  }

  function formatHighlightPeriodLabel(d) {
    const is5x5 = (d?.sport || ((typeof state !== 'undefined' && state?.sport) ? state.sport : 'basketball_3x3')) === 'basketball_5x5';
    const isOT = Boolean(d?.isOT) || (is5x5 && Number(d?.currentQuarter || 1) >= 5);
    if (isOT) return 'OT';
    return is5x5 ? ('Q' + (d?.currentQuarter || 1)) : '3x3';
  }

  async function captureHighlight(customTag = '') {
    const tag = String(customTag || studio.selectedHighlightTag || 'Pha bóng đẹp').trim();
    const entry = await flushFreshestRingBlob();
    if (!entry || !entry.blob || entry.blob.size === 0) {
      notify('Chưa có dữ liệu đệm video (~3 giây đầu). Chờ thêm vài giây rồi bấm Lưu Highlight!');
      return null;
    }

    const d = studio.scoreData || getDefaultScoreData(studio.divId, studio.matchId);
    const periodLabel = formatHighlightPeriodLabel(d);
    const clip = {
      id: 'hl-' + (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now())),
      tournamentId: (typeof tournamentId !== 'undefined' && tournamentId) || 'local',
      divId: d.divId || '',
      matchId: d.matchId || '',
      sport: d.sport || 'basketball_3x3',
      teamAName: d.teamAName || 'ĐỘI A',
      teamBName: d.teamBName || 'ĐỘI B',
      scoreA: Number(d.scoreA || 0),
      scoreB: Number(d.scoreB || 0),
      quarter: periodLabel,
      gameClock: formatClock(d.secondsLeft ?? 600),
      tag,
      durationSec: Math.round(entry.durationSec || getConfig().replaySeconds || 8),
      mimeType: entry.mimeType || 'video/webm',
      blob: entry.blob,
      thumbnail: grabCanvasThumbnail(),
      selected: true,
      order: Date.now(),
      createdAt: Date.now()
    };

    await HighlightStore.saveClip(clip);
    studio.highlights.push(clip);
    notify(`★ Đã lưu Highlight [${tag}] (${clip.scoreA} - ${clip.scoreB} · ${clip.quarter} ${clip.gameClock})!`);
    if (studio.activeTab === 'highlights') renderStudioBody();
    else refreshStudioControlsUI();
    return clip;
  }

  async function loadTourHighlights() {
    const tId = (typeof tournamentId !== 'undefined' && tournamentId) || 'local';
    studio.highlights = await HighlightStore.listClips(tId);
  }

  async function toggleHighlightSelect(id) {
    const clip = studio.highlights.find(x => x.id === id);
    if (!clip) return;
    clip.selected = !clip.selected;
    await HighlightStore.saveClip(clip);
    renderStudioBody();
  }

  async function moveHighlight(id, dir) {
    const idx = studio.highlights.findIndex(x => x.id === id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= studio.highlights.length) return;
    const tmp = studio.highlights[idx];
    studio.highlights[idx] = studio.highlights[target];
    studio.highlights[target] = tmp;
    for (let i = 0; i < studio.highlights.length; i++) {
      studio.highlights[i].order = i + 1;
      await HighlightStore.saveClip(studio.highlights[i]);
    }
    renderStudioBody();
  }

  async function deleteHighlight(id) {
    await HighlightStore.removeClip(id);
    studio.highlights = studio.highlights.filter(x => x.id !== id);
    notify('Đã xóa clip highlight.');
    renderStudioBody();
  }

  function previewHighlight(id) {
    const clip = studio.highlights.find(x => x.id === id);
    if (!clip || !clip.blob) return;
    if (studio.previewClipUrl) {
      try { URL.revokeObjectURL(studio.previewClipUrl); } catch (_) {}
    }
    studio.previewClipUrl = URL.createObjectURL(clip.blob);
    if (typeof dialog === 'function') {
      dialog(`
        <div class="ls-preview-modal">
          <h2>★ ${safeEsc(clip.tag)} · ${safeEsc(clip.teamAName)} ${clip.scoreA} – ${clip.scoreB} ${safeEsc(clip.teamBName)}</h2>
          <p class="muted">${safeEsc(clip.quarter)} · Đồng hồ ${safeEsc(clip.gameClock)} · ${clip.durationSec}s</p>
          <video controls autoplay playsinline src="${studio.previewClipUrl}" style="width:100%;max-height:60vh;background:#000;border:2px solid #08233e;"></video>
          <div class="actions" style="margin-top:12px;">
            <button type="button" class="primary" onclick="LivestreamStudio.downloadHighlight('${safeEsc(clip.id)}')">⬇ Tải clip này</button>
            <button type="button" onclick="closeModal()">Đóng</button>
          </div>
        </div>
      `);
    }
  }

  function downloadHighlight(id) {
    const clip = studio.highlights.find(x => x.id === id);
    if (!clip || !clip.blob) return;
    const url = URL.createObjectURL(clip.blob);
    const ext = extensionForMime(clip.mimeType);
    const safeTag = clip.tag.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 24);
    triggerBlobDownload(url, `Highlight-${safeTag}-${clip.scoreA}-${clip.scoreB}.${ext}`);
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) {} }, 15000);
  }

  // Hardware-accelerated in-browser Recap Compilation (plays each selected highlight onto 720p/1080p Canvas + Intro/Outro + Lower-Third)
  async function compileHighlightsRecap() {
    if (studio.compiling) return;
    const chosen = studio.highlights.filter(x => x.selected !== false && x.blob && x.blob.size > 0);
    if (!chosen.length) {
      notify('Hãy chọn ít nhất 1 clip Highlight để xuất video tổng hợp.');
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      notify('Trình duyệt không hỗ trợ render ghép video.');
      return;
    }

    const includeIntro = document.getElementById('lsRecapIntro')?.checked !== false;
    const includeCaption = document.getElementById('lsRecapCaption')?.checked !== false;
    const resChoice = document.getElementById('lsRecapRes')?.value || getConfig().resolution || '720p';
    const W = resChoice === '1080p' ? 1920 : 1280;
    const H = resChoice === '1080p' ? 1080 : 720;
    const s = W / 1280;

    studio.compiling = true;
    studio.compileProgress = 2;
    studio.compileStatus = `Chuẩn bị ghép ${chosen.length} clip Highlight (${resChoice})...`;
    renderStudioBody();

    const offCanvas = document.createElement('canvas');
    offCanvas.width = W;
    offCanvas.height = H;
    const octx = offCanvas.getContext('2d');

    const outVideo = document.createElement('video');
    outVideo.playsInline = true;
    outVideo.muted = false;

    let compileAudioCtx = null;
    let compileDest = null;
    const tracks = [...offCanvas.captureStream(30).getVideoTracks()];
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        compileAudioCtx = new AudioCtx();
        compileDest = compileAudioCtx.createMediaStreamDestination();
        const src = compileAudioCtx.createMediaElementSource(outVideo);
        src.connect(compileDest);
        tracks.push(...compileDest.stream.getAudioTracks());
      }
    } catch (_) {
      outVideo.muted = true;
    }

    const mimeType = pickBestMimeType();
    const compileStream = new MediaStream(tracks);
    let rec;
    try {
      rec = new MediaRecorder(compileStream, mimeType ? { mimeType, videoBitsPerSecond: 6000000 } : { videoBitsPerSecond: 6000000 });
    } catch (_) {
      rec = new MediaRecorder(compileStream);
    }
    const outChunks = [];
    rec.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) outChunks.push(ev.data); };
    const stoppedPromise = new Promise(resolve => { rec.onstop = resolve; });
    rec.start(500);

    const drawCard = (title, subtitle, footer, ms) => new Promise(resolve => {
      const start = Date.now();
      const iv = setInterval(() => {
        const elapsed = Date.now() - start;
        const p = Math.min(1, elapsed / ms);
        const grad = octx.createLinearGradient(0, 0, W, H);
        grad.addColorStop(0, '#051526');
        grad.addColorStop(1, '#0d3b66');
        octx.fillStyle = grad;
        octx.fillRect(0, 0, W, H);
        // Decorative accent bars
        octx.fillStyle = '#f4d35e';
        octx.fillRect(W * 0.12, H * 0.34, W * 0.76 * Math.min(1, p * 2.5), 6 * s);
        octx.fillStyle = '#ffffff';
        octx.font = `900 ${Math.round(52 * s)}px "Chakra Petch", sans-serif`;
        octx.textAlign = 'center';
        octx.textBaseline = 'middle';
        octx.fillText(title, W / 2, H * 0.45);
        octx.fillStyle = '#f4d35e';
        octx.font = `800 ${Math.round(28 * s)}px "Be Vietnam Pro", sans-serif`;
        octx.fillText(subtitle, W / 2, H * 0.56);
        octx.fillStyle = 'rgba(226,232,240,0.8)';
        octx.font = `600 ${Math.round(18 * s)}px "Be Vietnam Pro", sans-serif`;
        octx.fillText(footer, W / 2, H * 0.67);
        if (elapsed >= ms) {
          clearInterval(iv);
          resolve();
        }
      }, 33);
    });

    try {
      const tourTitle = ((typeof state !== 'undefined' && state?.title) ? state.title : 'BNU-DESK').toUpperCase();
      const first = chosen[0];
      if (includeIntro) {
        studio.compileStatus = 'Đang dựng màn hình mở đầu (Intro Card)...';
        updateCompileProgressUI();
        await drawCard('MATCH HIGHLIGHTS', `${first.teamAName} vs ${first.teamBName}`, `${tourTitle} · ${chosen.length} pha bóng nổi bật`, 2200);
      }

      for (let i = 0; i < chosen.length; i++) {
        const clip = chosen[i];
        studio.compileStatus = `Đang ghép clip ${i + 1}/${chosen.length}: ${clip.tag}...`;
        studio.compileProgress = Math.round(((i + 0.1) / chosen.length) * 90);
        updateCompileProgressUI();

        const clipUrl = URL.createObjectURL(clip.blob);
        await new Promise(resolve => {
          outVideo.src = clipUrl;
          let drawIv = null;
          const finish = () => {
            if (drawIv) clearInterval(drawIv);
            try { outVideo.pause(); } catch (_) {}
            try { URL.revokeObjectURL(clipUrl); } catch (_) {}
            resolve();
          };
          outVideo.onended = finish;
          outVideo.onerror = finish;
          outVideo.onloadeddata = () => {
            outVideo.play().catch(finish);
            drawIv = setInterval(() => {
              drawVideoCover(octx, outVideo, W, H, false);
              if (includeCaption) {
                // Lower-third highlight caption
                const cw = 640 * s, ch = 64 * s, cx = 36 * s, cy = H - ch - 34 * s;
                octx.save();
                octx.fillStyle = 'rgba(8, 35, 62, 0.92)';
                drawRoundedRect(octx, cx, cy, cw, ch, 6 * s);
                octx.fill();
                octx.fillStyle = '#f4d35e';
                octx.fillRect(cx, cy, 8 * s, ch);
                octx.fillStyle = '#f4d35e';
                octx.font = `900 ${Math.round(18 * s)}px "Chakra Petch", sans-serif`;
                octx.textAlign = 'left';
                octx.textBaseline = 'middle';
                octx.fillText(`★ ${clip.tag.toUpperCase()}  ·  ${clip.quarter} ${clip.gameClock}`, cx + 22 * s, cy + 22 * s);
                octx.fillStyle = '#ffffff';
                octx.font = `700 ${Math.round(16 * s)}px "Be Vietnam Pro", sans-serif`;
                octx.fillText(`${clip.teamAName}  ${clip.scoreA} – ${clip.scoreB}  ${clip.teamBName}`, cx + 22 * s, cy + 45 * s);
                octx.restore();
              }
              if (outVideo.duration && isFinite(outVideo.duration)) {
                const clipPct = outVideo.currentTime / outVideo.duration;
                studio.compileProgress = Math.min(95, Math.round(((i + clipPct) / chosen.length) * 90));
                updateCompileProgressUI();
              }
            }, 33);
          };
        });
      }

      if (includeIntro) {
        studio.compileStatus = 'Đang hoàn tất màn hình kết thúc (Outro)...';
        studio.compileProgress = 96;
        updateCompileProgressUI();
        await drawCard(tourTitle, 'CẢM ƠN ĐÃ THEO DÕI', 'Sản xuất bằng Livestream Studio · BNU-DESK', 1800);
      }

      rec.stop();
      await stoppedPromise;

      const finalMime = rec.mimeType || mimeType || 'video/webm';
      const compiledBlob = new Blob(outChunks, { type: finalMime });
      const url = URL.createObjectURL(compiledBlob);
      const ext = extensionForMime(finalMime);
      const fname = `Highlights-Recap-${new Date().toISOString().slice(0, 10)}.${ext}`;
      triggerBlobDownload(url, fname);
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) {} }, 30000);
      notify(`🎬 Đã xuất xong Video Highlight Tổng Hợp (${(compiledBlob.size / (1024 * 1024)).toFixed(1)} MB)!`);
    } catch (_) {
      notify('Không thể hoàn tất ghép video Highlight. Hãy thử tải từng clip lẻ.');
    } finally {
      if (compileAudioCtx) { try { compileAudioCtx.close(); } catch (_) {} }
      studio.compiling = false;
      studio.compileProgress = 0;
      studio.compileStatus = '';
      renderStudioBody();
    }
  }

  function updateCompileProgressUI() {
    const bar = document.getElementById('lsCompileBarFill');
    const txt = document.getElementById('lsCompileStatusText');
    if (bar) bar.style.width = `${studio.compileProgress}%`;
    if (txt) txt.textContent = `${studio.compileStatus} (${studio.compileProgress}%)`;
  }

  // --------------------------------------------------------------------------
  // 9. LIVE SCOREBOARD SYNC SUBSCRIPTION (Real-time sync from #/bam-diem)
  // --------------------------------------------------------------------------
  function handleStorageSyncEvent(ev) {
    if (!ev || !ev.newValue) return;
    try {
      const scopedKey = (studio.divId && studio.matchId && typeof scoreboardMatchKey === 'function')
        ? scoreboardMatchKey(studio.divId, studio.matchId)
        : '';
      if (ev.key === 'fiba3x3_live_state' || (scopedKey && ev.key === scopedKey)) {
        const parsed = JSON.parse(ev.newValue);
        if (parsed && isMatchingSelectedMatch(parsed)) {
          applyIncomingScoreData(parsed);
        }
      }
    } catch (_) {}
  }

  function checkLocalScoreboardState() {
    try {
      if (typeof sbState !== 'undefined' && sbState && sbState.matchId && isMatchingSelectedMatch(sbState)) {
        if (sbState.timestamp && (!studio.scoreData?.timestamp || sbState.timestamp > studio.scoreData.timestamp)) {
          applyIncomingScoreData(sbState);
          return;
        }
      }
      if (typeof localStorage !== 'undefined') {
        if (studio.divId && studio.matchId && typeof scoreboardMatchKey === 'function') {
          const rawScoped = localStorage.getItem(scoreboardMatchKey(studio.divId, studio.matchId));
          if (rawScoped) {
            const scoped = JSON.parse(rawScoped);
            if (scoped && isMatchingSelectedMatch(scoped) && (!studio.scoreData?.timestamp || (scoped.timestamp && scoped.timestamp > studio.scoreData.timestamp))) {
              applyIncomingScoreData(scoped);
              return;
            }
          }
        }
        const rawLive = localStorage.getItem('fiba3x3_live_state');
        if (rawLive) {
          const live = JSON.parse(rawLive);
          if (live && isMatchingSelectedMatch(live) && (!studio.scoreData?.timestamp || (live.timestamp && live.timestamp > studio.scoreData.timestamp))) {
            applyIncomingScoreData(live);
          }
        }
      }
    } catch (_) {}
  }

  function requestSelectedMatchSync() {
    try {
      if (studio.liveBc) {
        studio.liveBc.postMessage({
          type: 'request_sync',
          target: {
            tournamentId: (typeof tournamentId !== 'undefined' && tournamentId) || '',
            divId: studio.divId || null,
            matchId: studio.matchId || null,
            pinned: Boolean(studio.matchId)
          }
        });
      }
    } catch (_) {}
  }

  function startScoreboardSync() {
    stopScoreboardSync();
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        studio.liveBc = new BroadcastChannel('fiba3x3_live_sync');
        studio.liveBc.onmessage = (ev) => {
          if (!ev?.data) return;
          if ((ev.data.type === 'state_update' || ev.data.type === 'scoresheet_sync') && ev.data.data) {
            const incoming = ev.data.data;
            if (isMatchingSelectedMatch(incoming)) {
              applyIncomingScoreData(incoming);
            }
          } else if (ev.data.type === 'quarter_advance') {
            const qd = ev.data.data || ev.data;
            if (isMatchingSelectedMatch(qd)) {
              applyIncomingScoreData({
                ...qd,
                currentQuarter: qd.nextQuarter || studio.scoreData?.currentQuarter || 1,
                isOT: Number(qd.nextQuarter || 1) >= 5,
                timestamp: Date.now()
              });
            }
          }
        };
        requestSelectedMatchSync();
      }
    } catch (_) {}

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('storage', handleStorageSyncEvent);
    }

    // Fast local storage check + /api/central/live poll to pick up scores from another tab or device's #/bam-diem
    let polling = false;
    studio.liveSyncTimer = setInterval(async () => {
      checkLocalScoreboardState();
      if (polling || typeof api !== 'function' || typeof tournamentId === 'undefined' || !tournamentId) return;
      if (typeof TEST_MODE !== 'undefined' && TEST_MODE) return;
      polling = true;
      try {
        const qs = (studio.divId && studio.matchId)
          ? new URLSearchParams({ tour: tournamentId, div: studio.divId, match: studio.matchId })
          : new URLSearchParams({ tour: tournamentId });
        const r = await api('/api/central/live?' + qs.toString());
        if (r?.data && isMatchingSelectedMatch(r.data) && (!studio.scoreData?.timestamp || (r.data.timestamp && r.data.timestamp > studio.scoreData.timestamp))) {
          applyIncomingScoreData(r.data);
        }
      } catch (_) {} finally {
        polling = false;
      }
    }, 600);
  }

  function stopScoreboardSync() {
    if (studio.liveSyncTimer) {
      clearInterval(studio.liveSyncTimer);
      studio.liveSyncTimer = null;
    }
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      try { window.removeEventListener('storage', handleStorageSyncEvent); } catch (_) {}
    }
    if (studio.liveBc) {
      try { studio.liveBc.close(); } catch (_) {}
      studio.liveBc = null;
    }
  }

  // --------------------------------------------------------------------------
  // 10. STUDIO RENDERING & UI INTERACTIONS
  // --------------------------------------------------------------------------
  function getAllMatchOptions() {
    const out = [];
    if (typeof state === 'undefined' || !state?.divisions) return out;
    for (const div of state.divisions) {
      for (const m of (div.matches || [])) {
        const tA = (div.teams || []).find(t => t.id === m.a)?.name || 'Chờ XĐ';
        const tB = (div.teams || []).find(t => t.id === m.b)?.name || 'Chờ XĐ';
        const stage = m.stage === 'group' ? ('Bảng ' + (m.group || '')) : 'Playoff';
        out.push({
          divId: div.id,
          matchId: m.id,
          label: `${div.name} · ${stage} · ${tA} vs ${tB}`
        });
      }
    }
    return out;
  }

  function renderStudioHTML(isFullscreen = false) {
    const cfg = getConfig();
    const d = studio.scoreData || loadInitialScoreData(studio.divId, studio.matchId);
    const matches = getAllMatchOptions();
    const is5x5 = (d.sport || ((typeof state !== 'undefined' && state?.sport) ? state.sport : 'basketball_3x3')) === 'basketball_5x5';
    const isOT = Boolean(d.isOT) || (is5x5 && Number(d.currentQuarter || 1) >= 5);
    const shotMax = is5x5 ? 24 : 12;
    const periodText = isOT ? 'OT' : (is5x5 ? ('Q' + (d.currentQuarter || 1)) : '');
    const clockDisplay = (isOT && !is5x5) ? 'OT +2' : formatClock(d.secondsLeft ?? 600);
    const bonusLimit = is5x5 ? 5 : 7;

    return `
      <div class="ls-studio-shell ${isFullscreen ? 'is-fullscreen' : ''}" id="lsStudioShell">
        <div class="ls-topbar">
          <div class="ls-topbar-left">
            <span class="ls-badge-pro">LIVESTREAM STUDIO</span>
            <select id="lsMatchSelect" class="ls-match-select" onchange="LivestreamStudio.selectMatch(this.value)" title="Chọn trận đấu đang phát">
              ${matches.length ? matches.map(m => {
                const val = `${m.divId}:::${m.matchId}`;
                const sel = (m.divId === studio.divId && m.matchId === studio.matchId) ? 'selected' : '';
                return `<option value="${safeEsc(val)}" ${sel}>${safeEsc(m.label)}</option>`;
              }).join('') : `<option value="">Trận giao hữu tự do (${safeEsc(d.teamAName)} vs ${safeEsc(d.teamBName)})</option>`}
            </select>
          </div>
          <div class="ls-topbar-status">
            <span id="lsOnAirPill" class="ls-pill ${studio.whipLive ? 'ls-pill-live' : studio.recording ? 'ls-pill-rec' : 'ls-pill-idle'}">
              ${studio.whipLive ? '● ĐANG PHÁT LIVE' : studio.recording ? '● ĐANG GHI HÌNH' : '○ SẴN SÀNG'}
            </span>
            <span id="lsDurationClock" class="ls-duration-clock">00:00:00</span>
            <span id="lsBufferBadge" class="ls-pill ls-pill-buf" title="Bộ đệm Instant Replay tự động">
              ↺ Đệm Replay: ${studio.ringBlobs.length > 0 ? cfg.replaySeconds + 's sẵn sàng' : 'Đang nạp...'}
            </span>
          </div>
          <div class="ls-topbar-actions">
            <button type="button" class="ls-btn-sm" onclick="LivestreamStudio.openOfficialScoreboard()" title="Mở Web Bấm điểm của trận đấu đã chọn">🎛 Web Bấm điểm ↗</button>
            ${isFullscreen
              ? `<button type="button" class="ls-btn-sm ls-btn-danger" onclick="LivestreamStudio.exitFullscreenRoute()">← Về Bàn điều hành</button>`
              : `<button type="button" class="ls-btn-sm" onclick="LivestreamStudio.openStandaloneWindow()" title="Mở Studio ở cửa sổ toàn màn hình riêng (dành cho máy quay)">Mở Toàn Màn Hình ↗</button>`}
          </div>
        </div>

        <div class="ls-workspace">
          <!-- LEFT: LIVE PROGRAM MONITOR + QUICK DIRECTOR BAR -->
          <div class="ls-stage-col">
            <div class="ls-monitor-frame">
              <canvas id="lsProgramCanvas" class="ls-program-canvas" width="1280" height="720"></canvas>
            </div>

            <!-- PRIMARY BROADCAST DECK -->
            <div class="ls-director-dock">
              <div class="ls-dock-group">
                <button type="button" id="lsBtnCamera" class="ls-dock-btn ${studio.sourceMode === 'camera' ? 'is-active' : ''}" onclick="LivestreamStudio.toggleCamera()" title="${studio.sourceMode === 'camera' ? 'Bấm để tắt Camera' : 'Bấm để kết nối Camera thiết bị'}">${studio.sourceMode === 'camera' ? '📷 Tắt Camera' : '📷 Camera'}</button>
                <button type="button" class="ls-dock-btn" onclick="LivestreamStudio.flipCamera()" title="Đổi Camera Trước / Sau (điện thoại)">⇄ Đổi Cam</button>
                <button type="button" id="lsBtnScreen" class="ls-dock-btn ${studio.sourceMode === 'screen' ? 'is-active' : ''}" onclick="LivestreamStudio.startScreenCapture()" title="Thu hình từ Màn hình / HDMI Capture Card">🖥 Capture</button>
                <button type="button" id="lsBtnDemo" class="ls-dock-btn ${studio.sourceMode === 'demo' ? 'is-active' : ''}" onclick="LivestreamStudio.useDemoSource()" title="Chế độ Sân mô phỏng để test Overlay & Replay">🏀 Sân thử</button>
                <button type="button" id="lsBtnMic" class="ls-dock-btn ${studio.micMuted ? 'is-muted' : ''}" onclick="LivestreamStudio.toggleMicMute()" title="Bật/Tắt Micro bình luận">${studio.micMuted ? '🔇 Tắt Mic' : '🎙 Mic Bật'}</button>
              </div>

              <div class="ls-dock-group ls-dock-primary">
                <button type="button" id="lsBtnRecord" class="ls-dock-btn ls-btn-rec ${studio.recording ? 'is-on' : ''}" onclick="LivestreamStudio.toggleRecording()" title="Ghi hình Full HD kèm bảng điểm về máy">
                  ${studio.recording ? '■ Dừng Ghi Hình' : '● Ghi Hình'}
                </button>
                <button type="button" id="lsBtnWhip" class="ls-dock-btn ls-btn-live ${studio.whipLive ? 'is-on' : ''}" onclick="LivestreamStudio.toggleLiveStream()" title="Phát sóng trực tiếp bằng Khoá luồng Facebook Live / YouTube Live">
                  ${studio.whipLive ? '■ Dừng Phát Live' : studio.whipConnecting ? '◌ Đang kết nối...' : '📡 Phát Trực Tiếp (Live)'}
                </button>
              </div>
            </div>

            <!-- INSTANT REPLAY & HIGHLIGHT ACTION STRIP -->
            <div class="ls-replay-highlight-bar">
              <div class="ls-rh-section">
                <span class="ls-rh-label">INSTANT REPLAY (R)</span>
                <div class="ls-rh-controls">
                  ${studio.replayActive
                    ? `<button type="button" class="ls-btn-live-resume" onclick="LivestreamStudio.stopInstantReplay()">▶ QUAY LẠI CAMERA LIVE</button>`
                    : `<button type="button" id="lsBtnReplay" class="ls-btn-replay" onclick="LivestreamStudio.triggerInstantReplay()">↺ PHÁT LẠI ${cfg.replaySeconds}S</button>`}
                  <div class="ls-speed-pills">
                    ${[0.5, 0.75, 1.0].map(sp => `<button type="button" class="ls-speed-btn ${Number(cfg.replaySpeed) === sp ? 'active' : ''}" onclick="LivestreamStudio.setReplaySpeed(${sp})">${sp}x</button>`).join('')}
                  </div>
                </div>
              </div>

              <div class="ls-rh-section">
                <span class="ls-rh-label">HIGHLIGHT CLIP (M)</span>
                <div class="ls-rh-controls">
                  <select id="lsHighlightTagSel" class="ls-tag-select" onchange="LivestreamStudio.setHighlightTag(this.value)">
                    ${HIGHLIGHT_TAGS.map(t => `<option value="${safeEsc(t)}" ${studio.selectedHighlightTag === t ? 'selected' : ''}>${safeEsc(t)}</option>`).join('')}
                  </select>
                  <button type="button" class="ls-btn-highlight" onclick="LivestreamStudio.captureHighlight()">★ Lưu Highlight (${studio.highlights.length})</button>
                  <button type="button" id="lsBtnOverlayToggle" class="ls-btn-sm ${cfg.overlayVisible ? 'is-active' : ''}" onclick="LivestreamStudio.toggleOverlay()" title="Ẩn / Hiện bảng điểm trên video (O)">${cfg.overlayVisible ? '👁 Bảng điểm: BẬT' : '👁 Bảng điểm: ẨN'}</button>
                </div>
              </div>
            </div>

            <!-- READ-ONLY SCOREBOARD SYNC STATUS BAR (AUTO-SYNCED FROM WEB BẤM ĐIỂM OF SELECTED MATCH) -->
            <div class="ls-sync-status-bar" id="lsSyncStatusBar">
              <div class="ls-sync-left">
                <span class="ls-sync-dot"></span>
                <span id="lsSyncSportBadge" class="ls-sync-sport-badge">${is5x5 ? 'BÓNG RỔ 5×5 · 4 HIỆP / SHOT 24S' : 'BÓNG RỔ 3×3 · ĐƠN HIỆP / SHOT 12S'}</span>
                <span class="ls-sync-note">Đồng bộ trực tiếp với Web Bấm điểm của trận đã chọn</span>
              </div>
              <div class="ls-sync-center">
                <strong id="lsMiniNameA" class="ls-sync-team">${safeEsc(d.teamAName)}</strong>
                <span id="lsMiniScoreA" class="ls-mini-score">${d.scoreA ?? 0}</span>
                <span class="ls-sync-vs">–</span>
                <span id="lsMiniScoreB" class="ls-mini-score">${d.scoreB ?? 0}</span>
                <strong id="lsMiniNameB" class="ls-sync-team">${safeEsc(d.teamBName)}</strong>
                <div class="ls-mini-clocks">
                  <span id="lsMiniQuarter" class="ls-mini-q" style="${periodText ? '' : 'display:none'}">${safeEsc(periodText)}</span>
                  <span id="lsMiniClock" class="ls-mini-time">${clockDisplay}</span>
                  <span id="lsMiniShot" class="ls-mini-shot" title="Shot Clock">${d.shotClockSec ?? shotMax}s</span>
                  <span id="lsMiniFouls" class="ls-mini-fouls" title="Lỗi đồng đội (Bonus từ lỗi ${bonusLimit})">Lỗi: ${d.foulsA ?? 0}–${d.foulsB ?? 0}</span>
                </div>
              </div>
              <div class="ls-sync-right">
                <button type="button" class="ls-btn-sm" onclick="LivestreamStudio.openOfficialScoreboard()" title="Mở tab Web Bấm điểm của trận đấu đang chọn để vận hành điểm số, hiệp đấu, lỗi &amp; đồng hồ">🎛 Mở Web Bấm điểm ↗</button>
              </div>
            </div>
          </div>

          <!-- RIGHT: 3-PILLAR CONTROL PANEL -->
          <div class="ls-panel-col">
            <div class="ls-panel-tabs">
              <button type="button" class="ls-tab-btn ${studio.activeTab === 'scoreboard' ? 'active' : ''}" onclick="LivestreamStudio.setTab('scoreboard')">Đồ họa</button>
              <button type="button" class="ls-tab-btn ${studio.activeTab === 'broadcast' ? 'active' : ''}" onclick="LivestreamStudio.setTab('broadcast')">Phát &amp; OBS</button>
              <button type="button" class="ls-tab-btn ${studio.activeTab === 'highlights' ? 'active' : ''}" onclick="LivestreamStudio.setTab('highlights')">Highlight (${studio.highlights.length})</button>
            </div>
            <div class="ls-panel-body" id="lsPanelBody">
              ${renderTabBodyHTML()}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderTabBodyHTML() {
    const cfg = getConfig();
    const d = studio.scoreData || getDefaultScoreData(studio.divId, studio.matchId);
    const is5x5 = (d.sport || ((typeof state !== 'undefined' && state?.sport) ? state.sport : 'basketball_3x3')) === 'basketball_5x5';

    if (studio.activeTab === 'scoreboard') {
      return `
        <div class="ls-card">
          <h3>A. Đồ họa Bảng điểm trực tiếp (Overlay)</h3>
          <p class="ls-hint">Bảng điểm trên video tự động nhận tỷ số, đồng hồ, lỗi và trạng thái hội ý từ <b>Web Bấm điểm</b> của trận đã chọn (${is5x5 ? 'Chế độ Bóng rổ 5×5: hiện Hiệp Q1–Q4/OT, Shot Clock 24s/14s, Bonus 5 lỗi' : 'Chế độ Bóng rổ 3×3: ẩn số hiệp, chỉ hiện OT khi đấu hiệp phụ, Shot Clock 12s, Bonus 7 lỗi'}).</p>

          <label class="ls-field">
            <span>Mẫu bảng điểm trên video</span>
            <select onchange="LivestreamStudio.updateOption('overlayStyle', this.value)">
              <option value="broadcast_pro" ${cfg.overlayStyle === 'broadcast_pro' ? 'selected' : ''}>Broadcast Pro (FIBA / ESPN đầy đủ lỗi &amp; Bonus)</option>
              <option value="fiba_bar" ${cfg.overlayStyle === 'fiba_bar' ? 'selected' : ''}>Thanh ngang gọn (chuẩn Web Biên bản)</option>
              <option value="corner_card" ${cfg.overlayStyle === 'corner_card' ? 'selected' : ''}>Thẻ góc màn hình (tối ưu góc nhìn sân)</option>
            </select>
          </label>

          <label class="ls-field">
            <span>Vị trí hiển thị</span>
            <select onchange="LivestreamStudio.updateOption('overlayPos', this.value)">
              <option value="bottom" ${cfg.overlayPos === 'bottom' ? 'selected' : ''}>Phía dưới giữa màn hình</option>
              <option value="top" ${cfg.overlayPos === 'top' ? 'selected' : ''}>Phía trên giữa màn hình</option>
              <option value="top-left" ${cfg.overlayPos === 'top-left' ? 'selected' : ''}>Góc trên bên trái (Thẻ góc)</option>
              <option value="top-right" ${cfg.overlayPos === 'top-right' ? 'selected' : ''}>Góc trên bên phải (Thẻ góc)</option>
            </select>
          </label>

          <label class="ls-field">
            <span>Tỷ lệ kích thước bảng điểm: <b id="lsScaleVal">${Math.round((cfg.overlayScale || 1) * 100)}%</b></span>
            <input id="lsOverlayScaleRange" type="range" min="0.75" max="1.25" step="0.01" value="${cfg.overlayScale || 1}" oninput="LivestreamStudio.previewOverlayScale(this.value)" onchange="LivestreamStudio.commitOverlayScale(this.value)" style="cursor:pointer;touch-action:none">
          </label>

          <div class="ls-color-grid">
            <div>
              <span id="lsSwatchLabelA" class="ls-sub-label">Màu áo ${safeEsc(d.teamAName)}</span>
              <div id="lsSwatchesA" class="ls-swatches">
                ${JERSEY_SWATCHES.map(sw => `<button type="button" class="ls-swatch ${cfg.teamAColor === sw.hex ? 'active' : ''}" data-hex="${sw.hex}" style="background:${sw.hex}" title="${sw.name}" onclick="LivestreamStudio.updateOption('teamAColor','${sw.hex}')"></button>`).join('')}
              </div>
            </div>
            <div>
              <span id="lsSwatchLabelB" class="ls-sub-label">Màu áo ${safeEsc(d.teamBName)}</span>
              <div id="lsSwatchesB" class="ls-swatches">
                ${JERSEY_SWATCHES.map(sw => `<button type="button" class="ls-swatch ${cfg.teamBColor === sw.hex ? 'active' : ''}" data-hex="${sw.hex}" style="background:${sw.hex}" title="${sw.name}" onclick="LivestreamStudio.updateOption('teamBColor','${sw.hex}')"></button>`).join('')}
              </div>
            </div>
          </div>

          <label class="ls-field">
            <span>Nhãn giải đấu / Nhà tài trợ góc phải</span>
            <input type="text" maxlength="80" value="${safeEsc(cfg.brandTag || '')}" placeholder="${safeEsc((typeof state !== 'undefined' && state?.title) || 'BNU-DESK')}" onchange="LivestreamStudio.updateOption('brandTag', this.value)">
          </label>

          <div class="ls-toggle-list">
            <label class="ls-check"><input type="checkbox" ${cfg.showFouls !== false ? 'checked' : ''} onchange="LivestreamStudio.updateOption('showFouls', this.checked)"> Hiện lỗi đồng đội &amp; cảnh báo BONUS (${is5x5 ? '5 lỗi' : '7 lỗi'})</label>
            <label class="ls-check"><input type="checkbox" ${cfg.showShotClock !== false ? 'checked' : ''} onchange="LivestreamStudio.updateOption('showShotClock', this.checked)"> Hiện đồng hồ tấn công (Shot Clock ${is5x5 ? '24s' : '12s'})</label>
            <label class="ls-check"><input type="checkbox" ${cfg.showWatermark !== false ? 'checked' : ''} onchange="LivestreamStudio.updateOption('showWatermark', this.checked)"> Hiện nhãn LIVE &amp; tên giải ở góc trên</label>
            <label class="ls-check"><input type="checkbox" ${cfg.autoHighlightOnBigShot ? 'checked' : ''} onchange="LivestreamStudio.updateOption('autoHighlightOnBigShot', this.checked)"> Tự động lưu Highlight khi Web Bấm điểm ghi cú ném ${is5x5 ? '3 điểm' : '2 điểm'}</label>
          </div>
        </div>

        <div class="ls-card" style="margin-top:12px">
          <h3>🤖 AI Tracker VĐV (YOLOv8 + Gemini)</h3>
          <p class="ls-hint">Nhập thông số AI Tracking ngay tại đây để chạy chung với Livestream (để trống API Key sẽ tự dùng key đã cấu hình trong hệ thống).</p>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px">
            <label class="ls-field"><span>Nguồn video (Camera OBS / .mp4)</span><input id="lsAiSource" type="text" value="0" placeholder="0, 1 hoặc đường dẫn .mp4"></label>
            <label class="ls-field"><span>Thể thức</span><select id="lsAiFormat"><option value="3x3" ${!is5x5?'selected':''}>3x3</option><option value="5x5" ${is5x5?'selected':''}>5x5</option></select></label>
            <label class="ls-field"><span>Đội A (Tên)</span><input id="lsAiTeamA" type="text" value="${safeEsc(d.teamAName || 'ĐỘI A')}" placeholder="Tên Đội A"></label>
            <label class="ls-field"><span>Mã &amp; Màu áo Đội A</span><input id="lsAiTeamAMeta" type="text" value="TMA, Trắng" placeholder="VD: HNB, Trắng"></label>
            <label class="ls-field"><span>Đội B (Tên)</span><input id="lsAiTeamB" type="text" value="${safeEsc(d.teamBName || 'ĐỘI B')}" placeholder="Tên Đội B"></label>
            <label class="ls-field"><span>Mã &amp; Màu áo Đội B</span><input id="lsAiTeamBMeta" type="text" value="TMB, Xanh" placeholder="VD: BTB, Xanh"></label>
          </div>
          <label class="ls-field" style="margin-top:6px"><span>Gemini API Key (Tùy chọn — bỏ trống dùng key mặc định)</span><input id="lsAiKey" type="password" placeholder="Dùng GEMINI_API_KEY từ .env.local nếu để trống"></label>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px">
            <button type="button" class="ls-btn ls-btn-primary" id="lsBtnStartAi" onclick="LivestreamStudio.startAITracker()">▶ Khởi chạy AI Tracker</button>
            <a href="http://127.0.0.1:5000" target="_blank" rel="noopener noreferrer" class="ls-btn">Mở màn hình AI Tracking ↗</a>
            <span id="lsAiStatus" style="font-size:12px;opacity:0.85"></span>
          </div>
        </div>
      `;
    }

    if (studio.activeTab === 'broadcast') {
      const platform = ['facebook', 'youtube', 'custom'].includes(cfg.streamPlatform) ? cfg.streamPlatform : 'facebook';
      const preset = STREAM_PLATFORMS[platform] || STREAM_PLATFORMS.facebook;
      const currentKey = loadSessionStreamKey(platform);
      const currentServerUrl = cfg.rtmpServerUrl || preset.defaultServerUrl;
      const obsUrl = typeof getLivestreamUrl === 'function' ? getLivestreamUrl() : '#/chieu-diem?obs=1';

      return `
        <div class="ls-card">
          <h3>Phát trực tiếp bằng Khoá luồng (Facebook / YouTube)</h3>
          <p class="ls-hint">Phát thẳng khung hình kèm bảng điểm từ trình duyệt lên <b>Facebook Live</b> hoặc <b>YouTube Live</b> bằng <b>Khoá luồng (Stream Key)</b>.</p>

          <label class="ls-field">
            <span>Nền tảng phát trực tiếp</span>
            <select id="lsStreamPlatformSel" onchange="LivestreamStudio.selectStreamPlatform(this.value)">
              <option value="facebook" ${platform === 'facebook' ? 'selected' : ''}>📘 Facebook Live (Dùng Khoá luồng Facebook)</option>
              <option value="youtube" ${platform === 'youtube' ? 'selected' : ''}>▶️ YouTube Live (Dùng Khoá luồng YouTube)</option>
              <option value="custom" ${platform === 'custom' ? 'selected' : ''}>🌐 Máy chủ RTMP / RTMPS Tuỳ chỉnh</option>
            </select>
          </label>

          <label class="ls-field">
            <span>Khoá luồng (${safeEsc(preset.name)} Stream Key)</span>
            <div style="display:flex;gap:6px;align-items:center">
              <input id="lsStreamKeyInput" type="${studio.showStreamKey ? 'text' : 'password'}" value="${safeEsc(currentKey)}" placeholder="${safeEsc(preset.keyPlaceholder)}" oninput="LivestreamStudio.setStreamKey(this.value)" style="flex:1">
              <button type="button" id="lsBtnToggleKeyVis" class="ls-btn-sm" onclick="LivestreamStudio.toggleShowStreamKey()" title="Hiện hoặc ẩn Khoá luồng">${studio.showStreamKey ? '🙈 Ẩn' : '👁 Hiện'}</button>
            </div>
          </label>
          <p class="ls-hint" style="margin-top:-4px;margin-bottom:10px;font-size:11.5px;color:#0d3b66">💡 ${safeEsc(preset.helpText)}</p>

          <label class="ls-field">
            <span>Máy chủ RTMP / RTMPS (Server URL)</span>
            <input id="lsRtmpServerInput" type="text" value="${safeEsc(currentServerUrl)}" placeholder="${safeEsc(preset.defaultServerUrl)}" onchange="LivestreamStudio.updateOption('rtmpServerUrl', this.value)">
          </label>

          <div class="ls-whip-meta">
            <span>Trạng thái: <b>${safeEsc(studio.whipStats.state)}</b></span>
            <span>Tốc độ: <b>${studio.whipStats.kbps} kbps</b> · <b>${studio.whipStats.fps} fps</b></span>
          </div>
          ${studio.lastStreamError ? `<div class="ls-stream-error" role="alert" style="margin-top:8px;padding:8px 10px;border-radius:8px;background:#fdecea;border:1px solid #f5c2c0;color:#8a1c14;font-size:12.5px;line-height:1.45">❌ ${safeEsc(studio.lastStreamError)}</div>` : ''}
          <button type="button" class="primary" style="width:100%;margin-top:8px;padding:10px" onclick="LivestreamStudio.toggleLiveStream()">
            ${studio.whipLive ? `■ Dừng Phát Trực Tiếp (${safeEsc(preset.name)})` : `📡 Bắt đầu Phát Trực Tiếp lên ${safeEsc(preset.name)}`}
          </button>
        </div>

        <div class="ls-card">
          <h3>Cấu hình Video &amp; Bộ đệm Replay</h3>
          <label class="ls-field">
            <span>Độ phân giải đầu ra</span>
            <select onchange="LivestreamStudio.updateOption('resolution', this.value)">
              <option value="720p" ${cfg.resolution === '720p' ? 'selected' : ''}>HD 720p (1280×720 · 30fps · Nhẹ &amp; Ổn định)</option>
              <option value="1080p" ${cfg.resolution === '1080p' ? 'selected' : ''}>Full HD 1080p (1920×1080 · 30fps · Sắc nét)</option>
            </select>
          </label>
          <label class="ls-field">
            <span>Chất lượng mã hóa (Bitrate)</span>
            <select onchange="LivestreamStudio.updateOption('bitrateKbps', Number(this.value))">
              <option value="2500" ${Number(cfg.bitrateKbps) === 2500 ? 'selected' : ''}>2.5 Mbps (4G cơ bản)</option>
              <option value="4000" ${Number(cfg.bitrateKbps) === 4000 ? 'selected' : ''}>4.0 Mbps (Chuẩn 720p/1080p)</option>
              <option value="6000" ${Number(cfg.bitrateKbps) === 6000 ? 'selected' : ''}>6.0 Mbps (Full HD sắc nét)</option>
            </select>
          </label>
          <label class="ls-field">
            <span>Thời lượng đệm Instant Replay (5–20 giây)</span>
            <select onchange="LivestreamStudio.updateReplayBufferSec(Number(this.value))">
              ${[5, 8, 10, 12, 15, 20].map(sec => `<option value="${sec}" ${Number(cfg.replaySeconds) === sec ? 'selected' : ''}>${sec} giây gần nhất</option>`).join('')}
            </select>
          </label>
          ${studio.availableCameras.length > 0 ? `
            <label class="ls-field">
              <span>Chọn Camera</span>
              <select onchange="LivestreamStudio.startCamera(this.value)">
                ${studio.availableCameras.map((c, idx) => `<option value="${safeEsc(c.deviceId)}" ${studio.selectedVideoDeviceId === c.deviceId ? 'selected' : ''}>${safeEsc(c.label || ('Camera ' + (idx + 1)))}</option>`).join('')}
              </select>
            </label>
          ` : ''}
          <label class="ls-check"><input type="checkbox" ${studio.mirrorVideo ? 'checked' : ''} onchange="LivestreamStudio.toggleMirror(this.checked)"> Lật gương hình Camera trước</label>
          ${studio.lastRecordingUrl ? `
            <div class="ls-saved-rec-box">
              <span>File ghi gần nhất:</span>
              <a href="${studio.lastRecordingUrl}" download="${safeEsc(studio.lastRecordingName)}" class="ls-link-dl">⬇ Tải lại ${safeEsc(studio.lastRecordingName)}</a>
            </div>
          ` : ''}
        </div>

        <div class="ls-card">
          <h3>Link Bảng điểm cho OBS / vMix / Prism Live</h3>
          <p class="ls-hint">Nếu bạn livestream bằng OBS, vMix hoặc Prism Live, dán đường dẫn Browser Source nền trong suốt này để nhúng bảng điểm tự động đồng bộ:</p>
          <input readonly class="ls-readonly-url" value="${safeEsc(obsUrl)}" onclick="this.select()">
          <button type="button" style="width:100%;margin-top:6px" onclick="copyLivestreamLink()">📋 Sao chép link OBS Browser Source</button>
        </div>
      `;
    }

    // Tab 3: Highlights & Recap Compilation
    const selectedCount = studio.highlights.filter(x => x.selected !== false).length;
    return `
      <div class="ls-card">
        <h3>C. Xuất Video Highlight Tổng Hợp (Recap)</h3>
        <p class="ls-hint">Cắt &amp; ghép các pha bóng đẹp đã lưu thành 1 video Full HD ngay trên trình duyệt — không cần cài phần mềm dựng phim.</p>
        <div class="ls-toggle-list" style="margin-bottom:8px">
          <label class="ls-check"><input id="lsRecapIntro" type="checkbox" checked> Thêm màn hình mở đầu &amp; kết thúc giải</label>
          <label class="ls-check"><input id="lsRecapCaption" type="checkbox" checked> Hiện chú thích tỷ số &amp; pha bóng (Lower-Third)</label>
        </div>
        <label class="ls-field">
          <span>Độ phân giải xuất Recap</span>
          <select id="lsRecapRes">
            <option value="720p" ${cfg.resolution === '720p' ? 'selected' : ''}>HD 720p (Xuất nhanh)</option>
            <option value="1080p" ${cfg.resolution === '1080p' ? 'selected' : ''}>Full HD 1080p (Sắc nét)</option>
          </select>
        </label>
        ${studio.compiling ? `
          <div class="ls-compile-progress">
            <div class="ls-compile-bar"><div id="lsCompileBarFill" style="width:${studio.compileProgress}%"></div></div>
            <small id="lsCompileStatusText">${safeEsc(studio.compileStatus)} (${studio.compileProgress}%)</small>
          </div>
        ` : `
          <button type="button" class="primary" style="width:100%;padding:10px" ${selectedCount === 0 ? 'disabled' : ''} onclick="LivestreamStudio.compileHighlightsRecap()">
            🎬 Xuất Video Highlight Tổng Hợp (${selectedCount} clip)
          </button>
        `}
      </div>

      <div class="ls-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <h3 style="margin:0">Danh sách Clip đã lưu (${studio.highlights.length})</h3>
          <button type="button" class="ls-btn-sm" onclick="LivestreamStudio.captureHighlight()">★ Lưu pha vừa xong</button>
        </div>
        <div class="ls-hl-list">
          ${studio.highlights.length ? studio.highlights.map((c, idx) => `
            <div class="ls-hl-item ${c.selected !== false ? 'is-selected' : ''}">
              <label class="ls-hl-check" title="Chọn đưa vào video tổng hợp">
                <input type="checkbox" ${c.selected !== false ? 'checked' : ''} onchange="LivestreamStudio.toggleHighlightSelect('${safeEsc(c.id)}')">
              </label>
              ${c.thumbnail
                ? `<img src="${c.thumbnail}" class="ls-hl-thumb" alt="Thumb" onclick="LivestreamStudio.previewHighlight('${safeEsc(c.id)}')">`
                : `<div class="ls-hl-thumb ls-hl-thumb-empty" onclick="LivestreamStudio.previewHighlight('${safeEsc(c.id)}')">▶</div>`}
              <div class="ls-hl-meta">
                <div class="ls-hl-tag">${safeEsc(c.tag)} <small>· ${c.durationSec}s</small></div>
                <div class="ls-hl-score">${safeEsc(c.teamAName)} <b>${c.scoreA}–${c.scoreB}</b> ${safeEsc(c.teamBName)}</div>
                <div class="ls-hl-time">${safeEsc(c.quarter)} · ${safeEsc(c.gameClock)}</div>
              </div>
              <div class="ls-hl-actions">
                <button type="button" title="Xem thử" onclick="LivestreamStudio.previewHighlight('${safeEsc(c.id)}')">▶</button>
                <button type="button" title="Lên" ${idx === 0 ? 'disabled' : ''} onclick="LivestreamStudio.moveHighlight('${safeEsc(c.id)}',-1)">↑</button>
                <button type="button" title="Xuống" ${idx === studio.highlights.length - 1 ? 'disabled' : ''} onclick="LivestreamStudio.moveHighlight('${safeEsc(c.id)}',1)">↓</button>
                <button type="button" title="Tải clip lẻ" onclick="LivestreamStudio.downloadHighlight('${safeEsc(c.id)}')">⬇</button>
                <button type="button" class="danger" title="Xóa clip" onclick="LivestreamStudio.deleteHighlight('${safeEsc(c.id)}')">×</button>
              </div>
            </div>
          `).join('') : `<p class="ls-hint" style="margin:6px 0">Chưa có highlight nào. Trong lúc quay, bấm nút <b>★ Lưu Highlight</b> (hoặc phím <b>M</b>) để lưu lại pha bóng đẹp ngay lập tức.</p>`}
        </div>
      </div>
    `;
  }

  function renderStudioBody() {
    const body = document.getElementById('lsPanelBody');
    if (body) body.innerHTML = renderTabBodyHTML();
    document.querySelectorAll('.ls-tab-btn').forEach(btn => {
      const txt = btn.textContent || '';
      const active =
        (studio.activeTab === 'scoreboard' && txt.includes('Đồ họa')) ||
        (studio.activeTab === 'broadcast' && txt.includes('Phát')) ||
        (studio.activeTab === 'highlights' && txt.includes('Highlight'));
      btn.classList.toggle('active', active);
      if (txt.startsWith('Highlight')) btn.textContent = `Highlight (${studio.highlights.length})`;
    });
  }

  function updateScoreMiniPanel() {
    const d = studio.scoreData;
    if (!d || typeof document === 'undefined') return;
    const is5x5 = (d.sport || ((typeof state !== 'undefined' && state?.sport) ? state.sport : 'basketball_3x3')) === 'basketball_5x5';
    const isOT = Boolean(d.isOT) || (is5x5 && Number(d.currentQuarter || 1) >= 5);
    const shotMax = is5x5 ? 24 : 12;
    const periodText = isOT ? 'OT' : (is5x5 ? ('Q' + (d.currentQuarter || 1)) : '');
    const clockDisplay = (isOT && !is5x5) ? 'OT +2' : formatClock(d.secondsLeft ?? 600);

    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
    setTxt('lsMiniNameA', d.teamAName || 'ĐỘI A');
    setTxt('lsMiniNameB', d.teamBName || 'ĐỘI B');
    setTxt('lsMiniScoreA', d.scoreA ?? 0);
    setTxt('lsMiniScoreB', d.scoreB ?? 0);
    setTxt('lsMiniClock', clockDisplay);
    setTxt('lsMiniShot', (d.shotClockSec ?? shotMax) + 's');
    setTxt('lsMiniFouls', `Lỗi: ${d.foulsA ?? 0}–${d.foulsB ?? 0}`);
    setTxt('lsSyncSportBadge', is5x5 ? 'BÓNG RỔ 5×5 · 4 HIỆP / SHOT 24S' : 'BÓNG RỔ 3×3 · ĐƠN HIỆP / SHOT 12S');
    const qEl = document.getElementById('lsMiniQuarter');
    if (qEl) {
      qEl.textContent = periodText;
      qEl.style.display = periodText ? '' : 'none';
    }
  }

  function syncLiveScoreToControls() {
    const d = studio.scoreData;
    if (!d || typeof document === 'undefined') return;
    const lblA = document.getElementById('lsSwatchLabelA');
    if (lblA) lblA.textContent = 'Màu áo ' + (d.teamAName || 'ĐỘI A');
    const lblB = document.getElementById('lsSwatchLabelB');
    if (lblB) lblB.textContent = 'Màu áo ' + (d.teamBName || 'ĐỘI B');
  }

  function updateReplayStatusUI() {
    const buf = document.getElementById('lsBufferBadge');
    if (buf) {
      const cfg = getConfig();
      buf.textContent = studio.replayActive
        ? `↺ ĐANG PHÁT REPLAY (${studio.replaySpeed}x)`
        : studio.ringBlobs.length > 0
          ? `↺ Đệm Replay: ${cfg.replaySeconds}s sẵn sàng`
          : '↺ Đang nạp đệm Replay...';
      buf.className = 'ls-pill ' + (studio.replayActive ? 'ls-pill-live' : studio.ringBlobs.length > 0 ? 'ls-pill-buf-ready' : 'ls-pill-buf');
    }
  }

  function updateStatusBarUI() {
    const clk = document.getElementById('lsDurationClock');
    if (clk) {
      if (studio.whipLive && studio.whipStartedAt) clk.textContent = formatHMS(Date.now() - studio.whipStartedAt);
      else if (studio.recording && studio.recordStartedAt) clk.textContent = formatHMS(Date.now() - studio.recordStartedAt);
      else clk.textContent = '00:00:00';
    }
    const meta = document.querySelector('#lsPanelBody .ls-whip-meta');
    if (meta) {
      meta.innerHTML = `
        <span>Trạng thái: <b>${safeEsc(studio.whipStats.state)}</b></span>
        <span>Tốc độ: <b>${studio.whipStats.kbps} kbps</b> · <b>${studio.whipStats.fps} fps</b></span>
      `;
    }
    updateReplayStatusUI();
  }

  function refreshStudioControlsUI() {
    const shell = document.getElementById('lsStudioShell');
    if (!shell) return;
    const cfg = getConfig();
    const onAir = document.getElementById('lsOnAirPill');
    if (onAir) {
      onAir.className = 'ls-pill ' + (studio.whipLive ? 'ls-pill-live' : studio.recording ? 'ls-pill-rec' : 'ls-pill-idle');
      onAir.textContent = studio.whipLive ? '● ĐANG PHÁT LIVE' : studio.recording ? '● ĐANG GHI HÌNH' : '○ SẴN SÀNG';
    }
    const btnRec = document.getElementById('lsBtnRecord');
    if (btnRec) {
      btnRec.classList.toggle('is-on', studio.recording);
      btnRec.textContent = studio.recording ? '■ Dừng Ghi Hình' : '● Ghi Hình';
    }
    const btnWhip = document.getElementById('lsBtnWhip');
    if (btnWhip) {
      btnWhip.classList.toggle('is-on', studio.whipLive);
      btnWhip.textContent = studio.whipLive ? '■ Dừng Phát Live' : studio.whipConnecting ? '◌ Đang kết nối...' : '📡 Phát Trực Tiếp (Live)';
    }
    const btnCam = document.getElementById('lsBtnCamera');
    const btnScr = document.getElementById('lsBtnScreen');
    const btnDemo = document.getElementById('lsBtnDemo');
    if (btnCam) {
      const camOn = studio.sourceMode === 'camera';
      btnCam.classList.toggle('is-active', camOn);
      btnCam.textContent = camOn ? '📷 Tắt Camera' : '📷 Camera';
      btnCam.title = camOn ? 'Bấm để tắt Camera' : 'Bấm để kết nối Camera thiết bị';
    }
    if (btnScr) btnScr.classList.toggle('is-active', studio.sourceMode === 'screen');
    if (btnDemo) btnDemo.classList.toggle('is-active', studio.sourceMode === 'demo');
    const btnMic = document.getElementById('lsBtnMic');
    if (btnMic) {
      btnMic.classList.toggle('is-muted', studio.micMuted);
      btnMic.textContent = studio.micMuted ? '🔇 Tắt Mic' : '🎙 Mic Bật';
    }
    const btnOv = document.getElementById('lsBtnOverlayToggle');
    if (btnOv) {
      btnOv.classList.toggle('is-active', cfg.overlayVisible);
      btnOv.textContent = cfg.overlayVisible ? '👁 Bảng điểm: BẬT' : '👁 Bảng điểm: ẨN';
    }
    // Re-render replay button state cleanly
    const rhBar = shell.querySelector('.ls-replay-highlight-bar');
    if (rhBar) {
      const btnWrap = rhBar.querySelector('.ls-rh-controls');
      if (btnWrap) {
        btnWrap.innerHTML = `
          ${studio.replayActive
            ? `<button type="button" class="ls-btn-live-resume" onclick="LivestreamStudio.stopInstantReplay()">▶ QUAY LẠI CAMERA LIVE</button>`
            : `<button type="button" id="lsBtnReplay" class="ls-btn-replay" onclick="LivestreamStudio.triggerInstantReplay()">↺ PHÁT LẠI ${cfg.replaySeconds}S</button>`}
          <div class="ls-speed-pills">
            ${[0.5, 0.75, 1.0].map(sp => `<button type="button" class="ls-speed-btn ${Number(cfg.replaySpeed) === sp ? 'active' : ''}" onclick="LivestreamStudio.setReplaySpeed(${sp})">${sp}x</button>`).join('')}
          </div>
        `;
      }
      const hlBtn = rhBar.querySelector('.ls-btn-highlight');
      if (hlBtn) hlBtn.textContent = `★ Lưu Highlight (${studio.highlights.length})`;
    }
    // Update swatch active states & scale readout in place without rebuilding #lsPanelBody
    document.querySelectorAll('#lsSwatchesA .ls-swatch').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-hex') === cfg.teamAColor);
    });
    document.querySelectorAll('#lsSwatchesB .ls-swatch').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-hex') === cfg.teamBColor);
    });
    const scaleVal = document.getElementById('lsScaleVal');
    if (scaleVal) scaleVal.textContent = Math.round((cfg.overlayScale || 1) * 100) + '%';
    updateStatusBarUI();
    const body = document.getElementById('lsPanelBody');
    if (body && !body.innerHTML.trim()) {
      renderStudioBody();
    }
  }

  function bindStudioHotkeys() {
    if (studio.keydownBound || typeof window === 'undefined') return;
    studio.keydownBound = true;
    window.addEventListener('keydown', (e) => {
      if (!studio.mounted) return;
      const tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const k = (e.key || '').toLowerCase();
      if (k === 'r') {
        e.preventDefault();
        triggerInstantReplay();
      } else if (k === 'm') {
        e.preventDefault();
        captureHighlight();
      } else if (k === 'o') {
        e.preventDefault();
        toggleOverlay();
      }
    });
  }

  // Called synchronously by app.js render() when page === 'livestream'
  function renderPageHTML() {
    if (typeof isTournamentPaid === 'function' && !isTournamentPaid()) {
      return `
        <section class="panel ls-disabled-card">
          <span class="ls-badge-pro">CHỨC NĂNG GÓI TRẢ PHÍ (PRO)</span>
          <h2 style="margin:10px 0 6px">Livestream Studio không dành cho tài khoản Miễn phí</h2>
          <p class="muted">Chức năng Livestream Studio và Bảng điểm Livestream chỉ khả dụng cho <strong>Gói Trả phí (Pro)</strong>. Vui lòng nâng cấp tài khoản để mở khóa đầy đủ chức năng.</p>
          <div class="actions" style="margin-top:14px">
            <button type="button" class="primary" style="background:#047857;border-color:#065f46;font-weight:700" onclick="if(typeof showPricingInfo==='function')showPricingInfo()">Xem gói Trả phí (Pro)</button>
            <button type="button" onclick="if(typeof go==='function')go('overview')">Quay về Tổng quan</button>
          </div>
        </section>
      `;
    }
    if (typeof state !== 'undefined' && !state?.enableLivestream) {
      return `
        <section class="panel ls-disabled-card">
          <span class="ls-badge-pro">CHỨC NĂNG TUỲ CHỌN</span>
          <h2 style="margin:10px 0 6px">Livestream Studio kèm Bảng điểm đang tắt</h2>
          <p class="muted">Giải đấu này chưa bật chức năng Livestream Studio. Khi bật, BTC &amp; CTV có thể quay &amp; phát trực tiếp lên Facebook Live hoặc YouTube Live bằng Khoá luồng kèm bảng điểm tự động đồng bộ từ Web Bấm điểm, phát lại tức thì (Instant Replay) và ghép xuất video Highlight ngay trên trình duyệt.</p>
          ${(typeof isOwner !== 'undefined' && isOwner)
            ? `<div class="actions" style="margin-top:14px"><button type="button" class="primary" onclick="enableLivestreamFeature(true)">Bật Livestream Studio cho giải này</button><button type="button" onclick="go('settings')">Mở Thiết lập giải</button></div>`
            : `<p class="muted">Liên hệ Ban tổ chức giải đấu để bật chức năng này trong phần Thiết lập giải.</p>`}
        </section>
      `;
    }
    if (!studio.scoreData) studio.scoreData = loadInitialScoreData(studio.divId, studio.matchId);
    setTimeout(() => mountCanvasRuntime(false), 0);
    return renderStudioHTML(false);
  }

  async function mountCanvasRuntime(isFullscreen = false) {
    const canvas = document.getElementById('lsProgramCanvas');
    if (!canvas) return;
    studio.mounted = true;
    studio.fullscreenMode = isFullscreen;
    studio.canvas = canvas;
    studio.ctx = canvas.getContext('2d');
    if (!studio.scoreData) studio.scoreData = loadInitialScoreData(studio.divId, studio.matchId);
    await loadTourHighlights();
    await enumerateMediaDevices();
    startCompositorLoop();
    startScoreboardSync();
    if (!studio.ringTimer) startRingBuffer();
    if (studio.statusTimer) clearInterval(studio.statusTimer);
    studio.statusTimer = setInterval(updateStatusBarUI, 500);
    bindStudioHotkeys();
    updateScoreMiniPanel();
    refreshStudioControlsUI();
  }

  function unmount() {
    if (!studio.mounted) return;
    studio.mounted = false;
    stopCompositorLoop();
    stopScoreboardSync();
    stopRawSource();
    stopInstantReplay();
    if (studio.recording) stopRecording();
    if (studio.whipLive) stopWhipStream();
    if (studio.statusTimer) { clearInterval(studio.statusTimer); studio.statusTimer = null; }
  }

  // Standalone full-screen route: #/livestream-studio?tour=...&div=...&match=...
  function renderStandaloneStudio(divId = null, matchId = null) {
    if (typeof document === 'undefined') return;
    if (typeof isTournamentPaid === 'function' && !isTournamentPaid()) {
      notify('Livestream Studio không dành cho tài khoản Miễn phí. Vui lòng nâng cấp Gói Trả phí (Pro).');
      exitFullscreenRoute();
      return;
    }
    document.title = 'Livestream Studio · BTC Giải Đấu';
    if (divId || matchId) {
      studio.divId = divId;
      studio.matchId = matchId;
    }
    studio.scoreData = loadInitialScoreData(studio.divId, studio.matchId);
    const hideEl = (sel) => { const el = document.querySelector(sel); if (el && el.style) el.style.display = 'none'; };
    hideEl('aside');
    hideEl('main');
    hideEl('#liveScoreboard');
    hideEl('#liveDisplayScreen');
    hideEl('#scoresheetScreen');

    let host = document.getElementById('livestreamStudioScreen');
    if (!host && typeof document.createElement === 'function') {
      host = document.createElement('div');
      host.id = 'livestreamStudioScreen';
      host.className = 'ls-fullscreen-screen';
      document.body.appendChild(host);
    }
    if (host) {
      host.style.display = 'block';
      host.innerHTML = renderStudioHTML(true);
    }
    setTimeout(() => mountCanvasRuntime(true), 0);
  }

  function openForMatch(divId, matchId) {
    if (typeof isTournamentPaid === 'function' && !isTournamentPaid()) {
      if (typeof showLivestreamUpgradeDialog === 'function') showLivestreamUpgradeDialog();
      else notify('Livestream Studio không dành cho tài khoản Miễn phí.');
      return;
    }
    studio.divId = divId || null;
    studio.matchId = matchId || null;
    studio.scoreData = loadInitialScoreData(divId, matchId);
    if (typeof go === 'function') {
      go('livestream');
    } else {
      renderStandaloneStudio(divId, matchId);
    }
  }

  function openStandaloneWindow() {
    if (typeof location === 'undefined' || typeof window === 'undefined') return;
    const q = new URLSearchParams();
    if (typeof tournamentId !== 'undefined' && tournamentId) q.set('tour', tournamentId);
    if (studio.divId) q.set('div', studio.divId);
    if (studio.matchId) q.set('match', studio.matchId);
    const url = `${location.origin}${location.pathname}#/livestream-studio?${q.toString()}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  function exitFullscreenRoute() {
    unmount();
    const host = document.getElementById('livestreamStudioScreen');
    if (host) { host.style.display = 'none'; host.innerHTML = ''; }
    if (typeof tournamentId !== 'undefined' && tournamentId && typeof tournamentUrl === 'function') {
      location.href = tournamentUrl(tournamentId);
    } else if (typeof location !== 'undefined') {
      location.hash = '';
    }
  }

  // --------------------------------------------------------------------------
  // 11. PUBLIC API
  // --------------------------------------------------------------------------
  return {
    STREAM_PLATFORMS,
    DEFAULT_CONFIG,
    RtmpMuxer,
    getConfig,
    saveConfigPatch,
    validateStreamKeyConfig,
    selectStreamPlatform,
    setStreamKey,
    toggleShowStreamKey,
    renderPageHTML,
    renderStandaloneStudio,
    openForMatch,
    openStandaloneWindow,
    exitFullscreenRoute,
    unmount,
    isStudioRoute: () => {
      const h = (typeof location !== 'undefined' && location.hash) ? location.hash.toLowerCase() : '';
      return h.startsWith('#/livestream-studio');
    },
    getStudioRouteParams: () => {
      if (typeof location === 'undefined' || !location.hash) return { tourId: null, divId: null, matchId: null };
      const h = location.hash;
      const qi = h.indexOf('?');
      if (qi === -1) return { tourId: null, divId: null, matchId: null };
      const p = new URLSearchParams(h.slice(qi + 1));
      return { tourId: p.get('tour') || null, divId: p.get('div') || null, matchId: p.get('match') || null };
    },
    setTab: (tab) => { studio.activeTab = tab; renderStudioBody(); },
    selectMatch: (val) => {
      const parts = String(val || '').split(':::');
      studio.divId = parts[0] || null;
      studio.matchId = parts[1] || null;
      studio.scoreData = loadInitialScoreData(studio.divId, studio.matchId);
      requestSelectedMatchSync();
      updateScoreMiniPanel();
      renderStudioBody();
      renderCompositeFrame();
    },
    previewOverlayScale: (val) => {
      const num = Math.max(0.75, Math.min(1.25, Number(val) || 1.0));
      saveConfigPatch({ overlayScale: num }, false);
      const label = document.getElementById('lsScaleVal');
      if (label) label.textContent = Math.round(num * 100) + '%';
      renderCompositeFrame();
    },
    commitOverlayScale: (val) => {
      const num = Math.max(0.75, Math.min(1.25, Number(val) || 1.0));
      saveConfigPatch({ overlayScale: num }, true);
      const label = document.getElementById('lsScaleVal');
      if (label) label.textContent = Math.round(num * 100) + '%';
      renderCompositeFrame();
    },
    updateOption: (key, val, persist = true) => {
      saveConfigPatch({ [key]: val }, persist);
      if (key === 'resolution' && studio.sourceMode === 'camera') {
        startCamera(studio.selectedVideoDeviceId);
      }
      renderCompositeFrame();
      refreshStudioControlsUI();
    },
    updateReplayBufferSec: (sec) => {
      saveConfigPatch({ replaySeconds: sec }, true);
      startRingBuffer();
      refreshStudioControlsUI();
    },
    setReplaySpeed: (sp) => {
      saveConfigPatch({ replaySpeed: sp }, false);
      studio.replaySpeed = sp;
      if (studio.replayVideo) studio.replayVideo.playbackRate = sp;
      refreshStudioControlsUI();
    },
    setHighlightTag: (tag) => { studio.selectedHighlightTag = tag; },
    toggleMirror: (v) => { studio.mirrorVideo = Boolean(v); },
    startAITracker: async () => {
      const btn = document.getElementById('lsBtnStartAi');
      const st = document.getElementById('lsAiStatus');
      const parseMeta = (raw, defCode, defColor) => {
        const parts = String(raw || '').split(',').map(s => s.trim());
        return { code: (parts[0] || defCode).toUpperCase(), color: parts[1] || defColor };
      };
      const metaA = parseMeta(document.getElementById('lsAiTeamAMeta')?.value, 'TMA', 'Trắng');
      const metaB = parseMeta(document.getElementById('lsAiTeamBMeta')?.value, 'TMB', 'Xanh');
      if (btn) { btn.disabled = true; btn.textContent = 'Đang khởi chạy...'; }
      if (st) st.textContent = '';
      try {
        const res = await fetch('/api/ai-tracker', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            source: (document.getElementById('lsAiSource')?.value || '0').trim(),
            match_format: document.getElementById('lsAiFormat')?.value || '3x3',
            team_a_name: document.getElementById('lsAiTeamA')?.value || 'ĐỘI A',
            team_a_code: metaA.code,
            team_a_color: metaA.color,
            team_b_name: document.getElementById('lsAiTeamB')?.value || 'ĐỘI B',
            team_b_code: metaB.code,
            team_b_color: metaB.color,
            api_key_1: (document.getElementById('lsAiKey')?.value || '').trim(),
          }),
        });
        const out = await res.json();
        if (!res.ok || !out.ok) {
          if (st) st.textContent = '✗ ' + (out.error || 'Khởi chạy thất bại');
          if (typeof toast === 'function') toast(out.error || 'Khởi chạy AI Tracker thất bại.');
        } else {
          if (st) st.textContent = `✓ Đang chạy (${out.source} · ${out.match_format})`;
          if (typeof toast === 'function') toast('AI Tracker đã khởi chạy!');
        }
      } catch (e) {
        if (st) st.textContent = '✗ Lỗi kết nối AI Tracker';
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = '▶ Khởi chạy AI Tracker'; }
      }
    },
    toggleOverlay: () => {
      const next = !getConfig().overlayVisible;
      saveConfigPatch({ overlayVisible: next }, false);
      refreshStudioControlsUI();
    },
    openOfficialScoreboard: () => {
      if (typeof openScoreboardWindow === 'function') openScoreboardWindow(studio.divId, studio.matchId);
    },
    applyIncomingScoreData,
    startCamera,
    stopCamera,
    toggleCamera,
    flipCamera,
    startScreenCapture,
    useDemoSource,
    toggleMicMute,
    toggleRecording,
    toggleLiveStream: toggleWhipStream,
    toggleWhipStream,
    triggerInstantReplay,
    stopInstantReplay,
    captureHighlight,
    toggleHighlightSelect,
    moveHighlight,
    deleteHighlight,
    previewHighlight,
    downloadHighlight,
    compileHighlightsRecap,
    _state: studio
  };
})();

if (typeof window !== 'undefined') {
  window.LivestreamStudio = LivestreamStudio;
}

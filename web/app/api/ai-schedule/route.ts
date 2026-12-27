import { env } from 'cloudflare:workers';
import { handleCorsPreflight, json } from '../shared';

export const dynamic = 'force-dynamic';

export async function OPTIONS(req: Request) {
  return handleCorsPreflight(req);
}

interface TeamInput {
  id: string;
  name: string;
  group?: string;
  divisionId?: string;
  divisionName?: string;
}

interface MatchInput {
  id: string;
  a: string;
  b: string;
  group?: string;
  round?: number;
  stage?: string;
  divisionId?: string;
  divisionName?: string;
  aFrom?: string | null;
  bFrom?: string | null;
  aFromLoser?: string | null;
  bFromLoser?: string | null;
}

const toMins = (hhmm: string) => {
  const [h, m] = String(hhmm || '08:00').split(':').map(Number);
  return (Number.isFinite(h) ? h : 8) * 60 + (Number.isFinite(m) ? m : 0);
};

const toHHMM = (mins: number) => {
  const h = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

const addDaysUtc = (dateStr: string, offset: number) => {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const base = m
    ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    : Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
  return new Date(base + offset * 86400000).toISOString().slice(0, 10);
};

function getGeminiApiKeys(): string[] {
  const rawPool = [
    String((env as Record<string, unknown>)?.GEMINI_API_KEYS || process.env.GEMINI_API_KEYS || ''),
    String((env as Record<string, unknown>)?.GEMINI_API_KEY || process.env.GEMINI_API_KEY || ''),
  ].join(';');
  return [...new Set(rawPool.split(/[;,\r\n\s]+/).map((k) => k.trim()).filter(Boolean))];
}

function parseScheduleNote(rawNote: string, startTime: string, divisions: any[], courts: number) {
  const blocked: Array<{ start: string; end: string; label: string }> = [];
  const res = {
    blockedRanges: blocked,
    groupDuration: null as number | null,
    koDuration: null as number | null,
    restMinutes: null as number | null,
    courtPrefs: {} as Record<string, number[]>,
    divDayPrefs: {} as Record<string, number>,
    koSingleCourt: null as { from: string; court: number; label: string } | null,
    requestedDays: null as number | null,
    koNextDay: false,
    koAfternoon: false,
    highlights: [] as string[],
  };
  if (!rawNote) return res;
  const fmt = (h: string, m?: string) => toHHMM(Math.min(23, Number(h)) * 60 + Math.min(59, Number(m || 0)));
  const breakKw = /nghỉ|trưa|khai\s*mạc|tạm\s*dừng|ăn|lễ|bế\s*mạc|trao\s*giải|break|lunch/i;
  const playKw = /đánh|thi\s*đấu|vòng\s*bảng|vòng\s*trong|sân/i;
  const playBeforeKw = /(?:đánh|thi\s*đấu|đấu|vòng\s*bảng|vòng\s*trong)\s*(?:từ)?\s*$/i;
  const pushBlocked = (s: string, e: string, label: string) => {
    if (toMins(e) > toMins(s) && !blocked.some((x) => x.start === s && x.end === e)) {
      blocked.push({ start: s, end: e, label });
    }
  };

  for (const m of rawNote.matchAll(/(\d{1,2})\s*[h:]\s*(\d{0,2})\s*(?:-|–|—|đến|tới|->)\s*(\d{1,2})\s*[h:]\s*(\d{0,2})/gi)) {
    const idx = m.index ?? 0;
    const before = rawNote.slice(Math.max(0, idx - 40), idx);
    const after = rawNote.slice(idx + m[0].length, idx + m[0].length + 35);
    const local = `${before} ${after}`;
    const looksBreak = (breakKw.test(local) && !playBeforeKw.test(before)) || (!playKw.test(rawNote) && !breakKw.test(rawNote));
    if (!looksBreak) continue;
    const label = /khai\s*mạc/i.test(local)
      ? 'Lễ Khai Mạc'
      : (/bế\s*mạc|trao\s*giải/i.test(local) ? 'Bế mạc / Trao giải' : (/trưa/i.test(local) ? 'Nghỉ trưa' : 'Giờ nghỉ'));
    pushBlocked(fmt(m[1], m[2]), fmt(m[3], m[4]), label);
  }
  for (const td1 of rawNote.matchAll(/(\d{1,2})\s*[h:]\s*(\d{0,2})[^\d]{0,20}?(khai\s*mạc|nghỉ|tạm\s*dừng)[^\d]{0,15}?(\d{1,3})\s*(?:p|phút|m|min)\b/gi)) {
    const s = toMins(fmt(td1[1], td1[2])), dur = Math.max(5, Math.min(240, Number(td1[4])));
    pushBlocked(toHHMM(s), toHHMM(s + dur), /khai\s*mạc/i.test(td1[3]) ? `Lễ Khai Mạc (${dur}p)` : `Nghỉ (${dur}p)`);
  }
  for (const td2 of rawNote.matchAll(/(khai\s*mạc|nghỉ)[^\d]{0,15}?(\d{1,3})\s*(?:p|phút|m|min)[^\d]{0,15}?(?:từ|lúc)\s*(\d{1,2})\s*[h:]\s*(\d{0,2})/gi)) {
    const s = toMins(fmt(td2[3], td2[4])), dur = Math.max(5, Math.min(240, Number(td2[2])));
    pushBlocked(toHHMM(s), toHHMM(s + dur), /khai\s*mạc/i.test(td2[1]) ? `Lễ Khai Mạc (${dur}p)` : `Nghỉ (${dur}p)`);
  }
  const openMatch = rawNote.match(/khai\s*mạc[^\d]{0,15}?(\d{1,3})\s*(?:p|phút|m|min)\b/i);
  if (openMatch && !blocked.some((b) => /khai\s*mạc/i.test(b.label))) {
    const mins = Math.max(5, Math.min(240, Number(openMatch[1])));
    pushBlocked(startTime, toHHMM(toMins(startTime) + mins), `Lễ Khai Mạc (${mins}p)`);
  }

  const grpM = rawNote.match(/(?:vòng\s*bảng|vòng\s*loại|\bbảng\b)[^\d\n,;]{0,18}?(\d{1,3})\s*(?:p|phút|m|min)\b/i)
    || rawNote.match(/(\d{1,3})\s*(?:p|phút|m|min)(?:\s*\/\s*trận)?\s*(?:cho\s*)?vòng\s*bảng/i);
  if (grpM) res.groupDuration = Math.max(5, Math.min(120, Number(grpM[1])));

  const koM = rawNote.match(/(?:vòng\s*trong|loại\s*trực\s*tiếp|knock\s*-?\s*out|play\s*-?\s*off|\bko\b|tứ\s*kết|bán\s*kết|chung\s*kết)[^\d\n,;]{0,18}?(\d{1,3})\s*(?:p|phút|m|min)\b/i)
    || rawNote.match(/(\d{1,3})\s*(?:p|phút|m|min)(?:\s*\/\s*trận)?\s*(?:cho\s*)?(?:vòng\s*trong|loại\s*trực\s*tiếp|knock\s*-?\s*out|play\s*-?\s*off|\bko\b)/i);
  if (koM) res.koDuration = Math.max(5, Math.min(120, Number(koM[1])));

  const restM = rawNote.match(/nghỉ\s*(?:giữa\s*(?:các\s*)?(?:trận|2\s*trận)|tối\s*thiểu|ít\s*nhất)\s*(?:là|:|=)?\s*(\d{1,3})\s*(?:p|phút|m|min)\b/i);
  if (restM) res.restMinutes = Math.max(0, Math.min(120, Number(restM[1])));

  const escRe = (s: string) => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parseCourtNums = (spec: string) => {
    const nums = new Set<number>();
    for (const part of String(spec || '').split(/\s*(?:,|&|và)\s*/i)) {
      const rng = part.trim().match(/^(\d+)\s*-\s*(\d+)$/);
      if (rng) {
        const lo = Math.max(1, Number(rng[1]));
        const hi = Math.min(courts, Number(rng[2]));
        for (let c = lo; c <= hi; c++) nums.add(c);
      } else {
        const c = Number(part.trim());
        if (c >= 1 && c <= courts) nums.add(c);
      }
    }
    return [...nums].sort((a, b) => a - b);
  };

  const sortedDivs = [...(divisions || [])].filter((d) => d?.name).sort((a, b) => String(b.name).length - String(a.name).length);
  for (const dv of sortedDivs) {
    const reName = escRe(dv.name.trim());
    const mCourt = rawNote.match(new RegExp(`${reName}[^,.;\\n]{0,20}?sân\\s*(\\d+(?:\\s*(?:,|&|và|-)\\s*\\d+)*)`, 'i'))
      || rawNote.match(new RegExp(`(?:^|[,.;\\n])\\s*sân\\s*(\\d+(?:\\s*(?:,|&|và|-)\\s*\\d+)*)[^,.;\\n]{0,15}?${reName}`, 'i'));
    if (mCourt) {
      const cList = parseCourtNums(mCourt[1]);
      if (cList.length) res.courtPrefs[dv.id || dv.name] = cList;
    }
    const mDay = rawNote.match(new RegExp(`${reName}[^,.;\\n]{0,20}?ngày\\s*(\\d)`, 'i'))
      || rawNote.match(new RegExp(`(?:^|[,.;\\n])\\s*ngày\\s*(\\d)[^,.;\\n]{0,20}?${reName}`, 'i'));
    if (mDay) {
      const dayNum = Math.max(1, Math.min(7, Number(mDay[1])));
      res.divDayPrefs[dv.id || dv.name] = dayNum - 1;
    }
  }

  const daysM = rawNote.match(/(?:chia|tách|trong)?\s*(\d)\s*ngày/i);
  if (daysM && Number(daysM[1]) >= 2) res.requestedDays = Math.min(7, Number(daysM[1]));
  else if (/chia\s*nhiều\s*ngày|nhiều\s*ngày/i.test(rawNote)) res.requestedDays = 2;

  if (/(?:vòng\s*trong|loại\s*trực\s*tiếp|knock\s*-?\s*out|play\s*-?\s*off|\bko\b|tứ\s*kết|bán\s*kết|chung\s*kết)[^,.;\n]{0,25}(?:ngày\s*2|ngày\s*sau|hôm\s*sau|ngày\s*thứ\s*2)/i.test(rawNote)
    || /(?:ngày\s*2|ngày\s*sau|hôm\s*sau)[^,.;\n]{0,25}(?:vòng\s*trong|loại\s*trực\s*tiếp|knock\s*-?\s*out|play\s*-?\s*off|\bko\b|tứ\s*kết|bán\s*kết|chung\s*kết)/i.test(rawNote)) {
    res.koNextDay = true;
  }
  if (/(?:vòng\s*trong|loại\s*trực\s*tiếp|knock\s*-?\s*out|play\s*-?\s*off|\bko\b)[^,.;\n]{0,25}(?:buổi\s*chiều|chiều)/i.test(rawNote)
    || /(?:buổi\s*chiều|chiều)[^,.;\n]{0,25}(?:vòng\s*trong|loại\s*trực\s*tiếp|knock\s*-?\s*out|play\s*-?\s*off|\bko\b)/i.test(rawNote)) {
    res.koAfternoon = true;
  }

  const stageRules = [
    { from: 'ko_all', label: 'Vòng trong', re: /(?:vòng\s*trong|loại\s*trực\s*tiếp|knock\s*-?\s*out|\bko\b|v1\/8|vòng\s*1\/8)/i },
    { from: 'tk', label: 'Tứ kết', re: /(?:tứ\s*kết|\btk\b)/i },
    { from: 'bk', label: 'Bán kết', re: /(?:bán\s*kết|\bbk\b)/i },
    { from: 'ck', label: 'Chung kết', re: /(?:chung\s*kết|\bck\b)/i },
  ];
  for (const clause of rawNote.split(/[,.;\n]+/)) {
    const singleM = clause.match(/(?:dồn\s*(?:về|hết)?\s*)?(?:1|một)\s*sân\b/i)
      || clause.match(/(?:đánh|chơi|dồn|gộp|tại|ở)\s*(?:hết\s*)?sân\s*(\d+)\b/i);
    if (!singleM) continue;
    const matchedRule = stageRules.find((r) => r.re.test(clause));
    if (matchedRule) {
      const cNum = singleM[1] ? Math.max(1, Math.min(courts, Number(singleM[1]))) : 1;
      res.koSingleCourt = { from: matchedRule.from, court: cNum, label: matchedRule.label };
      break;
    }
  }

  if (res.groupDuration || res.koDuration) {
    res.highlights.push(`Thời lượng theo ghi chú: ${res.groupDuration ? `Vòng bảng ${res.groupDuration}p` : ''}${res.groupDuration && res.koDuration ? ' · ' : ''}${res.koDuration ? `Vòng trong ${res.koDuration}p` : ''}`);
  }
  if (blocked.length) {
    res.highlights.push(`Khung nghỉ: ${blocked.map((b) => `${b.start}–${b.end}`).join(', ')} (ca sau bắt đầu đúng giờ mở lại)`);
  }
  const cpEntries = Object.entries(res.courtPrefs);
  if (cpEntries.length) {
    res.highlights.push('Phân sân: ' + cpEntries.map(([k, cs]) => {
      const dn = (divisions || []).find((d) => (d.id || d.name) === k)?.name || k;
      return `${dn} → Sân ${cs.join(',')}`;
    }).join(' · '));
  }
  if (res.koSingleCourt) {
    res.highlights.push(`Dồn về Sân ${res.koSingleCourt.court} từ ${res.koSingleCourt.label} (mọi nội dung)`);
  }
  if (res.koNextDay) res.highlights.push('Tách vòng trong sang ngày tiếp theo');
  else if (res.koAfternoon) res.highlights.push('Tách vòng trong sang buổi chiều');
  else if (res.requestedDays) res.highlights.push(`Chia lịch trong ${res.requestedDays} ngày`);

  return res;
}

function buildOpenSessions(startM: number, endM: number, blocked: Array<{ s: number; e: number }>) {
  const clipped = blocked
    .map((b) => ({ s: Math.max(startM, b.s), e: Math.min(endM, b.e) }))
    .filter((b) => b.e > b.s)
    .sort((a, b) => a.s - b.s || a.e - b.e);
  const merged: Array<{ s: number; e: number }> = [];
  for (const b of clipped) {
    if (!merged.length || b.s > merged[merged.length - 1].e) merged.push({ ...b });
    else merged[merged.length - 1].e = Math.max(merged[merged.length - 1].e, b.e);
  }
  const sessions: Array<{ s: number; e: number }> = [];
  let cur = startM;
  for (const b of merged) {
    if (b.s > cur) sessions.push({ s: cur, e: b.s });
    cur = Math.max(cur, b.e);
  }
  if (cur < endM) sessions.push({ s: cur, e: endM });
  return sessions.length ? sessions : [{ s: startM, e: Math.max(endM, startM + 60) }];
}

function enforceMultiDaySchedule(
  matches: MatchInput[],
  aiSchedule: any[],
  opts: {
    courts: number;
    scheduleDate: string;
    startTime: string;
    endTime: string;
    slotMinutes: number;
    groupDuration: number;
    koDuration: number;
    groupStep: number;
    koStep: number;
    restMinutes: number;
    blockedRanges: Array<{ start: string; end: string; label?: string }>;
    koSingleCourt: { from: string; court: number; label: string } | null;
  }
) {
  const startM = toMins(opts.startTime);
  const groupDur = opts.groupDuration;
  const koDur = opts.koDuration || groupDur;
  const groupStep = opts.groupStep || Math.max(groupDur, opts.slotMinutes || groupDur);
  const koStep = opts.koStep || koDur;
  const endM = Math.max(startM + Math.max(groupDur, koDur), toMins(opts.endTime));
  const durOf = (m: MatchInput) => (m && m.stage === 'ko' ? koDur : groupDur);

  const blocked = (opts.blockedRanges || [])
    .filter((r) => /^\d{2}:\d{2}$/.test(r?.start || '') && /^\d{2}:\d{2}$/.test(r?.end || ''))
    .map((r) => ({ s: toMins(r.start), e: toMins(r.end) }))
    .filter((r) => r.e > r.s);
  const openSessions = buildOpenSessions(startM, endM, blocked);
  const fitsSession = (t: number, dur: number) => openSessions.some((ss) => t >= ss.s && t + dur <= ss.e);

  const maxDays = 14;
  const validDateList = Array.from({ length: maxDays }, (_, i) => addDaysUtc(opts.scheduleDate, i));
  const validDates = new Set(validDateList);
  const matchById = new Map(matches.map((m) => [m.id, m]));

  const divMaxKoRound = new Map<string, number>();
  for (const m of matches) {
    if (m.stage === 'ko') {
      const dk = m.divisionId || m.divisionName || 'default';
      divMaxKoRound.set(dk, Math.max(divMaxKoRound.get(dk) || 0, Number(m.round) || 1));
    }
  }
  const isInKoSingleCourt = (m: MatchInput) => {
    if (!opts.koSingleCourt || m?.stage !== 'ko') return false;
    const from = opts.koSingleCourt.from;
    if (from === 'ko_all') return true;
    const grp = String(m.group || '');
    const dk = m.divisionId || m.divisionName || 'default';
    const maxR = divMaxKoRound.get(dk) || 1;
    const r = Number(m.round) || 1;
    const isCk = /chung\s*kết|\bck\b|hạng\s*3|3-4/i.test(grp) || r >= maxR;
    if (from === 'ck') return isCk;
    const isBk = isCk || /bán\s*kết|\bbk\b/i.test(grp) || (maxR >= 2 && r >= maxR - 1);
    if (from === 'bk') return isBk;
    const isTk = isBk || /tứ\s*kết|\btk\b/i.test(grp) || (maxR >= 3 && r >= maxR - 2);
    return from === 'tk' ? isTk : false;
  };

  const depthMemo = new Map<string, number>();
  const getDepth = (m: MatchInput, visiting = new Set<string>()): number => {
    if (!m || !m.id) return 0;
    if (depthMemo.has(m.id)) return depthMemo.get(m.id)!;
    if (visiting.has(m.id)) return 0;
    visiting.add(m.id);
    const parents = [m.aFrom, m.bFrom, m.aFromLoser, m.bFromLoser].filter(Boolean) as string[];
    let d = m.stage === 'ko' ? (Number(m.round) || 1) : 0;
    for (const pId of parents) {
      const pm = matchById.get(pId);
      if (pm) d = Math.max(d, getDepth(pm, visiting) + 1);
    }
    visiting.delete(m.id);
    depthMemo.set(m.id, d);
    return d;
  };

  const ordered: any[] = [];
  const seen = new Set<string>();
  let seq = 0;

  for (const s of aiSchedule) {
    const m = matchById.get(s?.matchId);
    if (m && !seen.has(m.id)) {
      seen.add(m.id);
      const prefDate = /^\d{4}-\d{2}-\d{2}$/.test(s.date || '') && validDates.has(s.date) ? s.date : opts.scheduleDate;
      const prefTime = /^\d{2}:\d{2}$/.test(s.time || '') ? toMins(s.time) : null;
      ordered.push({
        match: m,
        prefDate,
        prefCourt: Math.max(1, Math.min(opts.courts, Number(s.court) || 1)),
        prefTime,
        minDate: s.minDate || null,
        minTime: typeof s.minTime === 'number' ? s.minTime : null,
        allowedCourts: Array.isArray(s.allowedCourts) && s.allowedCourts.length ? s.allowedCourts : null,
        strictCourts: Boolean(s.strictCourts),
        seq: seq++,
      });
    }
  }
  const remaining = matches.filter((m) => !seen.has(m.id)).sort((a, b) =>
    String(a.divisionName || '').localeCompare(String(b.divisionName || ''), 'vi') ||
    (a.stage === 'ko' ? 1 : 0) - (b.stage === 'ko' ? 1 : 0) ||
    (Number(a.round) || 0) - (Number(b.round) || 0)
  );
  for (const m of remaining) {
    ordered.push({ match: m, prefDate: opts.scheduleDate, prefCourt: 1, prefTime: null, minDate: null, minTime: null, allowedCourts: null, strictCourts: false, seq: seq++ });
  }

  ordered.sort((a, b) =>
    (a.match.stage === 'ko' ? 1 : 0) - (b.match.stage === 'ko' ? 1 : 0) ||
    getDepth(a.match) - getDepth(b.match) ||
    (Number(a.match.round) || 0) - (Number(b.match.round) || 0) ||
    a.seq - b.seq
  );

  type Bound = { date: string; endWithRest: number };
  const courtDayIntervals = new Map<string, Array<{ t: number; dur: number }>>();
  const koStartsByDate = new Map<string, number[]>();
  const teamDayTimes = new Map<string, Array<{ t: number; dur: number }>>();
  const placedBoundByMatchId = new Map<string, Bound>();
  let globalGroupMaxBound: Bound | null = null;
  const divGroupMaxBound = new Map<string, Bound>();
  const divKoRoundMaxBound = new Map<string, Bound>();
  const result: any[] = [];
  const usedDates = new Set<string>();
  const divStats = new Map<string, { divisionId: string; divisionName: string; dates: Set<string>; courts: Set<number>; count: number }>();

  const updateBound = (map: Map<string, Bound>, key: string, dateStr: string, endWithRest: number) => {
    const cur = map.get(key);
    if (!cur || dateStr > cur.date || (dateStr === cur.date && endWithRest > cur.endWithRest)) {
      map.set(key, { date: dateStr, endWithRest });
    }
  };
  const maxBound = (a: Bound | null | undefined, b: Bound | null | undefined): Bound | null => {
    if (!a) return b || null;
    if (!b) return a;
    return (b.date > a.date || (b.date === a.date && b.endWithRest > a.endWithRest)) ? b : a;
  };
  const afterBound = (dateStr: string, t: number, bound: Bound | null) => {
    if (!bound) return true;
    return dateStr > bound.date || (dateStr === bound.date && t >= bound.endWithRest);
  };
  const courtFree = (dateStr: string, c: number, t: number, dur: number) =>
    (courtDayIntervals.get(`${dateStr}@${c}`) || []).every((iv) => t + dur <= iv.t || iv.t + iv.dur <= t);

  const teamFree = (teamId: string, dateStr: string, t: number, dur: number) => {
    if (!teamId) return true;
    return (teamDayTimes.get(`${dateStr}:${teamId}`) || []).every((prev) =>
      t >= prev.t ? (t - (prev.t + prev.dur) >= opts.restMinutes) : (prev.t - (t + dur) >= opts.restMinutes)
    );
  };

  const getDepBound = (match: MatchInput, divKey: string) => {
    let bound: Bound | null = null;
    const parents = [match.aFrom, match.bFrom, match.aFromLoser, match.bFromLoser].filter(Boolean) as string[];
    for (const pId of parents) bound = maxBound(bound, placedBoundByMatchId.get(pId));
    if (match.stage === 'ko') {
      bound = maxBound(bound, globalGroupMaxBound);
      bound = maxBound(bound, divGroupMaxBound.get(divKey));
      const r = Number(match.round) || 1;
      for (const [k, b] of divKoRoundMaxBound.entries()) {
        const [dKey, rStr] = k.split('::');
        if (dKey === divKey && Number(rStr) < r) bound = maxBound(bound, b);
      }
    }
    return bound;
  };

  const candidateTimesFor = (match: MatchInput, dateStr: string, dur: number, prefDate: string, prefTime: number | null, minT: number) => {
    const step = match.stage === 'ko' ? koStep : groupStep;
    const candSet = new Set<number>();
    const dayKoStarts = koStartsByDate.get(dateStr) || [];
    const dayIntervalEnds: number[] = [];
    for (let c = 1; c <= opts.courts; c++) {
      for (const iv of (courtDayIntervals.get(`${dateStr}@${c}`) || [])) {
        dayIntervalEnds.push(iv.t + iv.dur);
      }
    }

    for (const ss of openSessions) {
      const floor = Math.max(ss.s, minT);
      if (floor + dur > ss.e) continue;
      for (let t = ss.s; t + dur <= ss.e; t += step) {
        if (t >= floor) candSet.add(t);
      }
      if (match.stage === 'ko') {
        for (let t = floor; t + dur <= ss.e; t += koStep) candSet.add(t);
        for (const kt of dayKoStarts) {
          if (kt >= floor && kt + dur <= ss.e) candSet.add(kt);
          if (kt + koStep >= floor && kt + koStep + dur <= ss.e) candSet.add(kt + koStep);
        }
        for (const endT of dayIntervalEnds) {
          if (endT >= floor && endT + dur <= ss.e) candSet.add(endT);
        }
      } else if (groupStep !== koStep) {
        for (const endT of dayIntervalEnds) {
          if (endT >= floor && endT + dur <= ss.e) candSet.add(endT);
        }
      }
    }

    const sorted = [...candSet].sort((a, b) => a - b);
    if (dateStr === prefDate && prefTime !== null && prefTime >= minT && fitsSession(prefTime, dur)) {
      return [prefTime, ...sorted.filter((t) => t !== prefTime)];
    }
    return sorted;
  };

  const allCourts = Array.from({ length: opts.courts }, (_, i) => i + 1);

  for (const item of ordered) {
    const { match, prefDate, prefTime, minDate, minTime } = item;
    let { prefCourt, allowedCourts, strictCourts } = item;
    if (isInKoSingleCourt(match) && opts.koSingleCourt) {
      prefCourt = opts.koSingleCourt.court;
      allowedCourts = [opts.koSingleCourt.court];
      strictCourts = true;
    }
    let placed: { date: string; court: number; t: number } | null = null;
    const dur = durOf(match);
    const divKey = match.divisionId || match.divisionName || 'default';
    const depBound = getDepBound(match, divKey);

    const primaryCourts: number[] = allowedCourts
      ? [...new Set<number>(allowedCourts.filter((c: number) => c >= 1 && c <= opts.courts))]
      : [prefCourt, ...allCourts.filter((c) => c !== prefCourt)];
    const fallbackCourts = allCourts.filter((c) => !primaryCourts.includes(c));
    const courtPasses = (strictCourts && primaryCourts.length)
      ? [primaryCourts, fallbackCourts]
      : [[...primaryCourts, ...fallbackCourts]];

    const effMinDate = [minDate, depBound?.date].filter(Boolean).sort().pop() || null;
    const rawDays = [prefDate, ...validDateList.filter((d) => d !== prefDate)];
    const dayCandidates = effMinDate ? rawDays.filter((d) => d >= effMinDate) : rawDays;

    for (const courtList of courtPasses) {
      if (!courtList.length) continue;
      for (const dateStr of dayCandidates) {
        let minT = startM;
        if (depBound && depBound.date === dateStr) minT = Math.max(minT, depBound.endWithRest);
        if (minTime !== null && (!minDate || dateStr === minDate)) minT = Math.max(minT, minTime);
        const timeOrder = candidateTimesFor(match, dateStr, dur, prefDate, prefTime, minT);
        for (const t of timeOrder) {
          if (!afterBound(dateStr, t, depBound)) continue;
          if (!teamFree(match.a, dateStr, t, dur) || !teamFree(match.b, dateStr, t, dur)) continue;
          for (const c of courtList) {
            if (courtFree(dateStr, c, t, dur)) {
              placed = { date: dateStr, court: c, t };
              break;
            }
          }
          if (placed) break;
        }
        if (placed) break;
      }
      if (placed) break;
    }

    if (placed) {
      const endWithRest = placed.t + dur + opts.restMinutes;
      const ck = `${placed.date}@${placed.court}`;
      courtDayIntervals.set(ck, [...(courtDayIntervals.get(ck) || []), { t: placed.t, dur }]);
      if (match.stage === 'ko') {
        const ks = koStartsByDate.get(placed.date) || [];
        if (!ks.includes(placed.t)) ks.push(placed.t);
        koStartsByDate.set(placed.date, ks);
      }
      if (match.a) teamDayTimes.set(`${placed.date}:${match.a}`, [...(teamDayTimes.get(`${placed.date}:${match.a}`) || []), { t: placed.t, dur }]);
      if (match.b) teamDayTimes.set(`${placed.date}:${match.b}`, [...(teamDayTimes.get(`${placed.date}:${match.b}`) || []), { t: placed.t, dur }]);
      placedBoundByMatchId.set(match.id, { date: placed.date, endWithRest });
      if (match.stage === 'ko') {
        updateBound(divKoRoundMaxBound, `${divKey}::${Number(match.round) || 1}`, placed.date, endWithRest);
      } else {
        globalGroupMaxBound = maxBound(globalGroupMaxBound, { date: placed.date, endWithRest: placed.t + dur });
        updateBound(divGroupMaxBound, divKey, placed.date, endWithRest);
      }
      usedDates.add(placed.date);
      if (!divStats.has(divKey)) {
        divStats.set(divKey, { divisionId: match.divisionId || '', divisionName: match.divisionName || 'Nội dung chính', dates: new Set(), courts: new Set(), count: 0 });
      }
      const ds = divStats.get(divKey)!;
      ds.dates.add(placed.date);
      ds.courts.add(placed.court);
      ds.count++;
      result.push({
        matchId: match.id,
        divisionId: match.divisionId || '',
        divisionName: match.divisionName || '',
        stage: match.stage || 'group',
        duration: dur,
        date: placed.date,
        court: placed.court,
        time: toHHMM(placed.t),
      });
    }
  }

  const daysCreated = [...usedDates].sort();
  const divisionPlan = [...divStats.values()].map((d) => ({
    divisionId: d.divisionId,
    divisionName: d.divisionName,
    dates: [...d.dates].sort(),
    courts: [...d.courts].sort((a, b) => a - b),
    matchCount: d.count,
  }));
  const daySummaries = daysCreated.map((dStr) => {
    const dm = result.filter((r) => r.date === dStr);
    const startMins = dm.map((r) => toMins(r.time));
    const endMins = dm.map((r) => toMins(r.time) + (r.duration || groupDur));
    const firstBreak = blocked.length ? blocked[0] : null;
    const postBreak = firstBreak ? startMins.filter((t) => t >= firstBreak.e).sort((a, b) => a - b)[0] : null;
    return {
      date: dStr,
      firstTime: startMins.length ? toHHMM(Math.min(...startMins)) : '',
      lastEndTime: endMins.length ? toHHMM(Math.max(...endMins)) : '',
      matchCount: dm.length,
      groupCount: dm.filter((r) => r.stage !== 'ko').length,
      koCount: dm.filter((r) => r.stage === 'ko').length,
      afterBreakTime: postBreak != null ? toHHMM(postBreak) : null,
    };
  });
  return { schedule: result, daysCreated, divisionPlan, daySummaries, openSessions };
}

async function callGeminiWithRotation(geminiKeys: string[], promptText: string, temperature = 0.25) {
  if (!geminiKeys.length) return { parsed: null as any, lastError: 'No Gemini API keys configured' };
  const modelCandidates = [...new Set([
    String((env as Record<string, unknown>)?.GEMINI_MODEL || process.env.GEMINI_MODEL || 'gemini-flash-lite-latest'),
    'gemini-flash-lite-latest',
    'gemini-flash-latest',
    'gemini-2.5-pro',
  ])].filter(Boolean);
  let lastError = '';
  for (const k of geminiKeys) {
    let keyExhausted = false;
    for (const model of modelCandidates) {
      try {
        const gRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': k },
            body: JSON.stringify({
              contents: [{ parts: [{ text: promptText }] }],
              generationConfig: { responseMimeType: 'application/json', temperature },
            }),
            signal: AbortSignal.timeout(30000),
          }
        );
        if (gRes.ok) {
          const raw = await gRes.json().catch(() => ({})) as any;
          const txt = raw?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (txt) {
            const parsedObj = JSON.parse(txt);
            if (parsedObj) return { parsed: parsedObj, model };
          }
        } else {
          const errBody = await gRes.json().catch(() => ({})) as any;
          lastError = errBody?.error?.message || `HTTP ${gRes.status}`;
          if ([401, 403, 429].includes(gRes.status)) {
            keyExhausted = true;
            break;
          }
          if (![404, 500, 502, 503, 504].includes(gRes.status)) break;
        }
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'Timeout';
      }
    }
    if (!keyExhausted) continue;
  }
  return { parsed: null as any, lastError };
}

export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Dữ liệu JSON gửi lên không hợp lệ.' }, 400, req);
  }

  const mode = body?.mode;
  if (mode !== 'groups' && mode !== 'schedule') {
    return json({ error: 'mode phải là "groups" hoặc "schedule".' }, 400, req);
  }
  if (mode === 'groups' && (!Array.isArray(body.teams) || body.teams.length < 2)) {
    return json({ error: 'Cần ít nhất 2 đội để AI chia bảng.' }, 400, req);
  }
  if (mode === 'schedule' && (!Array.isArray(body.matches) || body.matches.length < 1)) {
    return json({ error: 'Chưa có trận đấu nào để AI xếp lịch.' }, 400, req);
  }

  const geminiKeys = getGeminiApiKeys();
  const sport = body.sport === 'basketball_5x5' ? 'Bóng rổ 5x5' : 'Bóng rổ 3x3';
  const note = String(body.note || '').trim().slice(0, 2000);

  if (mode === 'schedule') {
    const courts = Math.max(1, Math.min(12, Number(body.courts) || 2));
    const scheduleDate = /^\d{4}-\d{2}-\d{2}$/.test(body.scheduleDate || '') ? body.scheduleDate : new Date().toISOString().slice(0, 10);
    const startTime = /^\d{2}:\d{2}$/.test(body.startTime || '') ? body.startTime : '08:00';
    const endTime = /^\d{2}:\d{2}$/.test(body.endTime || '') ? body.endTime : '18:00';
    const existingBlocked = Array.isArray(body.existingBlockedRanges) ? body.existingBlockedRanges : [];
    const divisionsMeta = Array.isArray(body.divisions) ? body.divisions : [];

    const parsedNote = parseScheduleNote(note, startTime, divisionsMeta, courts);
    const defaultGroup = body.sport === 'basketball_5x5' ? 50 : 17;
    const defaultKo = body.sport === 'basketball_5x5' ? 60 : 20;
    const rawGroupDur = Math.max(5, Math.min(120, Number(body.groupDuration || body.matchDuration) || defaultGroup));
    const rawKoDur = Math.max(5, Math.min(120, Number(body.koDuration) || defaultKo));
    const rawRest = Math.max(0, Math.min(120, Number(body.restMinutes) || 15));

    const groupDuration = parsedNote.groupDuration ?? rawGroupDur;
    const koDuration = parsedNote.koDuration ?? rawKoDur;
    const restMinutes = parsedNote.restMinutes ?? rawRest;
    const rawSlot = Number(body.slotMinutes) || 0;

    let parsed: any = null;
    if (geminiKeys.length) {
      const groupStep = (body.groupDuration || parsedNote.groupDuration) ? groupDuration : Math.max(groupDuration, rawSlot || groupDuration);
      const koStep = koDuration;
      const prompt = [
        `Bạn là trợ lý AI điều phối & xếp lịch thi đấu ${sport}.`,
        `Giải đấu gồm các nội dung (divisions): ${JSON.stringify(divisionsMeta)}`,
        `Hãy PHÂN TÍCH ghi chú BTC và đề xuất 2-3 phương án xếp lịch phù hợp cho toàn bộ ${body.matches.length} trận vào ${courts} sân (1..${courts}), bắt đầu từ ngày ${scheduleDate}, mỗi ngày từ ${startTime} đến ${endTime}.`,
        `QUAN TRỌNG VỀ THỜI LƯỢNG: Trận vòng bảng (stage!="ko") dài ${groupDuration} phút (bước ${groupStep}p), trận vòng trong / loại trực tiếp (stage="ko") dài ${koDuration} phút (bước ${koStep}p); mỗi đội nghỉ tối thiểu ${restMinutes} phút giữa 2 trận.`,
        `QUAN TRỌNG VỀ GIỜ NGHỈ: Sau bất kỳ khung nghỉ nào (VD 12:00–13:30), trận đấu đầu tiên của ca sau PHẢI bắt đầu ĐÚNG tại giờ kết thúc nghỉ (13:30), không bị lệch nhịp slot.`,
        `ƯU TIÊN XẾP GỌN TRONG 1 NGÀY (${scheduleDate}, từ ${startTime} đến ${endTime}) nếu đủ sức chứa cho tất cả các trận. CHỈ tạo thêm ngày tiếp theo (${addDaysUtc(scheduleDate, 1)}, ...) nếu 1 ngày thực sự không đủ chỗ trong ${startTime}–${endTime} hoặc ghi chú BTC yêu cầu chia nhiều ngày.`,
        `BẮT BUỘC: Xếp HẾT toàn bộ trận vòng bảng (stage!="ko") của TẤT CẢ các nội dung trước, rồi mới bắt đầu các trận vòng trong / loại trực tiếp (stage="ko"). Trong cùng nội dung, vòng trong phải cách vòng bảng ít nhất ${groupDuration + restMinutes} phút; trận có aFrom/bFrom/aFromLoser/bFromLoser (hoặc round cao hơn trong KO) phải diễn ra SAU các trận tiền đề ít nhất ${koDuration + restMinutes} phút.`,
        parsedNote.koSingleCourt ? `BẮT BUỘC DỒN SÂN: Từ ${parsedNote.koSingleCourt.label} trở đi ở TẤT CẢ các nội dung, chỉ xếp vào Sân ${parsedNote.koSingleCourt.court} (1 sân duy nhất, không đá song song 2 sân).` : '',
        `Danh sách đội: ${JSON.stringify(body.teams || [])}`,
        `Danh sách trận cần xếp (có divisionId, divisionName, stage, group, round, aFrom, bFrom): ${JSON.stringify(body.matches)}`,
        existingBlocked.length ? `Khung giờ nghỉ/sự kiện ĐÃ CÓ: ${JSON.stringify(existingBlocked)}` : '',
        note ? `Yêu cầu từ BTC: ${note}` : '',
        `Trả về JSON đúng cấu trúc:`,
        `{"options":[{"id":"opt1","label":"Phương án 1: ...","description":"Ưu điểm phương án này...","schedule":[{"matchId":"...","date":"${scheduleDate}","court":1,"time":"08:00"}],"reasoning":"Giải thích ngắn gọn bằng tiếng Việt."}],"blockedRanges":[],"reasoning":"Tóm tắt phân tích ghi chú."}`,
        `Quy tắc: không trùng giờ 1 đội, không trùng giờ 1 sân (chú ý trận vòng bảng ${groupDuration}p và trận vòng trong ${koDuration}p), giữ thời gian nghỉ ${restMinutes} phút.`,
      ].filter(Boolean).join('\n');

      const gOut = await callGeminiWithRotation(geminiKeys, prompt, 0.25);
      parsed = gOut.parsed;
    }

    const aiBlocked = Array.isArray(parsed?.blockedRanges) ? parsed.blockedRanges : [];
    const blockedRanges = [...existingBlocked, ...aiBlocked, ...parsedNote.blockedRanges].filter(
      (r, idx, arr) => r && /^\d{2}:\d{2}$/.test(r.start || '') && /^\d{2}:\d{2}$/.test(r.end || '') && arr.findIndex((x) => x.start === r.start && x.end === r.end) === idx
    );
    const blockedMins = blockedRanges.map((r) => ({ s: toMins(r.start), e: toMins(r.end) })).filter((r) => r.e > r.s);
    const dayOpenSessions = buildOpenSessions(toMins(startTime), Math.max(toMins(startTime) + 60, toMins(endTime)), blockedMins);

    const divKeys = [...new Set<string>(body.matches.map((m: MatchInput) => m.divisionId || m.divisionName || 'default'))];
    const hasKo = body.matches.some((m: MatchInput) => m.stage === 'ko');
    const hasNoteCourtPrefs = Object.keys(parsedNote.courtPrefs).length > 0;
    const hasNoteDayPrefs = Object.keys(parsedNote.divDayPrefs).length > 0;

    const buildDedicatedCourtMap = () => {
      const map: Record<string, number[]> = {};
      if (divKeys.length <= 1 || courts <= 1) return map;
      const counts = divKeys.map((k) => ({ k, n: body.matches.filter((m: MatchInput) => (m.divisionId || m.divisionName || 'default') === k).length }));
      const total = counts.reduce((s, x) => s + x.n, 0) || 1;
      let nextCourt = 1;
      counts.forEach((item, idx) => {
        const leftDivs = counts.length - idx - 1;
        const remainingCourts = courts - nextCourt + 1;
        if (remainingCourts <= 0) {
          map[item.k] = [(idx % courts) + 1];
          return;
        }
        const share = idx === counts.length - 1
          ? remainingCourts
          : Math.max(1, Math.min(remainingCourts - leftDivs, Math.round((item.n / total) * courts)));
        map[item.k] = Array.from({ length: share }, (_, i) => nextCourt + i);
        nextCourt += share;
      });
      return map;
    };

    const buildHeuristicSeeds = ({ courtMap = null, strictCourts = false, koMinDate = null, koMinTime = null, divDayOffsets = null, evenSplitDays = 1 }: {
      courtMap?: Record<string, number[]> | null;
      strictCourts?: boolean;
      koMinDate?: string | null;
      koMinTime?: number | null;
      divDayOffsets?: Record<string, number> | null;
      evenSplitDays?: number;
    } = {}) => {
      const sortedMatches = [...body.matches].sort((a: MatchInput, b: MatchInput) =>
        (a.stage === 'ko' ? 1 : 0) - (b.stage === 'ko' ? 1 : 0) ||
        (Number(a.round) || 0) - (Number(b.round) || 0) ||
        String(a.divisionName || '').localeCompare(String(b.divisionName || ''), 'vi')
      );
      return sortedMatches.map((m: MatchInput, idx: number) => {
        const dk = m.divisionId || m.divisionName || 'default';
        const allowed = courtMap?.[dk] || (m.divisionName ? courtMap?.[m.divisionName] : null) || null;
        let prefDate = scheduleDate;
        let minDate: string | null = null;
        if (divDayOffsets && (dk in divDayOffsets || (m.divisionName && m.divisionName in divDayOffsets))) {
          const off = divDayOffsets[dk] ?? (m.divisionName ? divDayOffsets[m.divisionName] : 0) ?? 0;
          prefDate = addDaysUtc(scheduleDate, off);
          minDate = prefDate;
        } else if (evenSplitDays > 1 && m.stage !== 'ko') {
          const groupCount = sortedMatches.filter((x) => x.stage !== 'ko').length || 1;
          const bucket = Math.min(evenSplitDays - 1, Math.floor((idx * evenSplitDays) / groupCount));
          prefDate = addDaysUtc(scheduleDate, bucket);
          minDate = prefDate;
        }
        let minTime: number | null = null;
        if (m.stage === 'ko') {
          if (koMinDate) { prefDate = koMinDate; minDate = koMinDate; }
          if (koMinTime != null) minTime = koMinTime;
        }
        return {
          matchId: m.id,
          date: prefDate,
          court: allowed ? allowed[0] : 1,
          time: '',
          minDate,
          minTime,
          allowedCourts: allowed,
          strictCourts: Boolean(strictCourts && allowed),
        };
      });
    };

    const makeOption = ({ id, label, badge, description, seeds, reasoning, optRest = restMinutes, optGroupDur = groupDuration, optKoDur = koDuration }: {
      id: string;
      label: string;
      badge: string;
      description: string;
      seeds: any[];
      reasoning: string;
      optRest?: number;
      optGroupDur?: number;
      optKoDur?: number;
    }) => {
      const out = enforceMultiDaySchedule(body.matches, seeds, {
        courts,
        scheduleDate,
        startTime,
        endTime,
        slotMinutes: rawSlot || optGroupDur,
        groupDuration: optGroupDur,
        koDuration: optKoDur,
        groupStep: (body.groupDuration || parsedNote.groupDuration) ? optGroupDur : Math.max(optGroupDur, rawSlot || optGroupDur),
        koStep: optKoDur,
        restMinutes: optRest,
        blockedRanges,
        koSingleCourt: parsedNote.koSingleCourt,
      });
      const extraDaysNote = out.daysCreated.length > 1
        ? ` Tự động bố trí qua ${out.daysCreated.length} ngày (${out.daysCreated.map((d) => d.split('-').reverse().join('/')).join(' → ')}).`
        : '';
      const durNote = optGroupDur !== optKoDur
        ? ` Vòng bảng ${optGroupDur}p/trận, vòng trong ${optKoDur}p/trận, nghỉ tối thiểu ${optRest}p.`
        : ` ${optGroupDur}p/trận, nghỉ tối thiểu ${optRest}p.`;
      return {
        id,
        label,
        badge,
        description,
        schedule: out.schedule,
        blockedRanges,
        daysCreated: out.daysCreated,
        divisionPlan: out.divisionPlan,
        daySummaries: out.daySummaries,
        durations: { group: optGroupDur, ko: optKoDur, rest: optRest },
        reasoning: (reasoning || `Phân loại ${out.divisionPlan.length} nội dung thi đấu.${durNote}`) + extraDaysNote,
      };
    };

    const rawOptions: any[] = [];
    if (Array.isArray(parsed?.options) && parsed.options.length) {
      parsed.options.slice(0, 3).forEach((gOpt: any, i: number) => {
        const gSched = Array.isArray(gOpt?.schedule) ? gOpt.schedule : [];
        rawOptions.push(makeOption({
          id: gOpt?.id || `gemini_${i + 1}`,
          label: gOpt?.label || `Phương án ${i + 1}${i === 0 ? ': AI Đề xuất' : ''}`,
          badge: i === 0 ? 'Đề xuất' : `PA ${i + 1}`,
          description: gOpt?.description || gOpt?.reasoning || 'Phương án do Gemini AI đề xuất theo ghi chú BTC.',
          seeds: gSched,
          reasoning: gOpt?.reasoning || parsed?.reasoning || '',
        }));
      });
    } else if (Array.isArray(parsed?.schedule) && parsed.schedule.length) {
      rawOptions.push(makeOption({
        id: 'gemini_primary',
        label: 'Phương án 1: AI Đề xuất theo ghi chú',
        badge: 'Đề xuất',
        description: 'Xếp lịch trực tiếp theo phân tích Gemini AI và đầy đủ ràng buộc giải đấu.',
        seeds: parsed.schedule,
        reasoning: parsed.reasoning || '',
      }));
    }

    if (!rawOptions.length) {
      const afternoonStart = dayOpenSessions.length > 1 ? dayOpenSessions[1].s : Math.max(toMins(startTime), 13 * 60);
      const notePrimarySeeds = buildHeuristicSeeds({
        courtMap: hasNoteCourtPrefs ? parsedNote.courtPrefs : null,
        strictCourts: hasNoteCourtPrefs,
        koMinDate: parsedNote.koNextDay ? addDaysUtc(scheduleDate, 1) : null,
        koMinTime: (!parsedNote.koNextDay && parsedNote.koAfternoon) ? afternoonStart : null,
        divDayOffsets: hasNoteDayPrefs ? parsedNote.divDayPrefs : null,
        evenSplitDays: (!hasNoteDayPrefs && !parsedNote.koNextDay && parsedNote.requestedDays) ? parsedNote.requestedDays : 1,
      });
      const primaryDesc = parsedNote.highlights.length
        ? parsedNote.highlights.join(' · ')
        : 'Gom gọn tối ưu số ngày thi đấu, tự động tránh trùng sân và giữ đủ thời gian nghỉ cho mọi đội.';
      rawOptions.push(makeOption({
        id: 'note_recommended',
        label: parsedNote.highlights.length ? 'Phương án 1: Theo đúng ghi chú BTC' : 'Phương án 1: Tối ưu gọn ngày',
        badge: 'Đề xuất',
        description: primaryDesc,
        seeds: notePrimarySeeds,
        reasoning: `AI nội bộ phân loại ${divKeys.length} nội dung (${groupDuration}p vòng bảng${koDuration !== groupDuration ? `, ${koDuration}p vòng trong` : ''}, nghỉ tối thiểu ${restMinutes}p).`,
      }));
    }

    if (rawOptions.length && !parsedNote.koNextDay && !parsedNote.requestedDays && !hasNoteDayPrefs && (rawOptions[0]?.daysCreated?.length || 1) > 1) {
      let bestCompact = makeOption({
        id: 'compact_1day',
        label: 'Phương án bổ sung: Xếp gọn trong 1 ngày',
        badge: 'Gọn 1 ngày',
        description: `Gom toàn bộ trận vào ${scheduleDate.split('-').reverse().join('/')} trong khung ${startTime}–${endTime}.`,
        seeds: buildHeuristicSeeds({
          courtMap: hasNoteCourtPrefs ? parsedNote.courtPrefs : null,
          strictCourts: hasNoteCourtPrefs,
        }),
        reasoning: `Tận dụng tối đa ${courts} sân trong ${startTime}–${endTime} để hoàn thành gọn trong 1 ngày.`,
      });
      if (bestCompact.daysCreated.length > 1 && hasNoteCourtPrefs) {
        const flexCompact = makeOption({
          id: 'compact_1day_flex',
          label: 'Phương án bổ sung: Xếp gọn trong 1 ngày (Dùng chung tất cả sân)',
          badge: 'Gọn 1 ngày',
          description: `Dùng chung linh hoạt cả ${courts} sân để gom toàn bộ trận vào ${scheduleDate.split('-').reverse().join('/')} trong khung ${startTime}–${endTime}.`,
          seeds: buildHeuristicSeeds({ strictCourts: false }),
          reasoning: `Dùng chung cả ${courts} sân trong ${startTime}–${endTime} để hoàn thành gọn trong 1 ngày.`,
        });
        if (flexCompact.daysCreated.length < bestCompact.daysCreated.length) {
          bestCompact = flexCompact;
        }
      }
      if (bestCompact.daysCreated.length === 1) {
        if (!parsed) {
          bestCompact.badge = 'Đề xuất · 1 ngày';
          rawOptions.unshift(bestCompact);
        } else {
          rawOptions.splice(1, 0, bestCompact);
        }
      } else if (bestCompact.daysCreated.length < rawOptions[0].daysCreated.length) {
        bestCompact.label = `Phương án bổ sung: Thuận tiện nhất (${bestCompact.daysCreated.length} ngày)`;
        bestCompact.badge = 'Thuận tiện nhất';
        bestCompact.description = `Không thể xếp hết trong 1 ngày (${startTime}–${endTime}), đây là phương án ít ngày và gọn nhất (${bestCompact.daysCreated.length} ngày).`;
        bestCompact.reasoning = `Không đủ khung giờ để xếp trong 1 ngày; tối ưu gọn nhất còn ${bestCompact.daysCreated.length} ngày.`;
        if (!parsed) rawOptions.unshift(bestCompact);
        else rawOptions.splice(1, 0, bestCompact);
      }
    }

    if (divKeys.length > 1 && courts > 1) {
      if (hasNoteCourtPrefs) {
        rawOptions.push(makeOption({
          id: 'all_courts_compact',
          label: 'Phương án 2: Dùng chung tất cả sân (Xong sớm nhất)',
          badge: 'Nhanh nhất',
          description: `Tận dụng linh hoạt cả ${courts} sân cho mọi nội dung để rút ngắn tối đa tổng thời gian kết thúc giải.`,
          seeds: buildHeuristicSeeds({ strictCourts: false }),
          reasoning: `Phân bổ linh hoạt trên cả ${courts} sân để không có sân nào bị trống giờ.`,
        }));
      } else {
        const dedicated = buildDedicatedCourtMap();
        const mapSummary = divKeys.map((k) => {
          const dn = divisionsMeta.find((d: any) => (d.id || d.name) === k)?.name || k;
          return `${dn} → Sân ${(dedicated[k] || [1]).join(',')}`;
        }).join(' · ');
        rawOptions.push(makeOption({
          id: 'dedicated_courts',
          label: 'Phương án 2: Tách sân riêng theo từng Nội dung',
          badge: 'Tách sân',
          description: `Mỗi nội dung thi đấu cố định tại khu sân riêng (${mapSummary}), dễ quản lý trọng tài và khán giả.`,
          seeds: buildHeuristicSeeds({ courtMap: dedicated, strictCourts: true }),
          reasoning: `Cố định sân theo từng nội dung (${mapSummary}) giúp BTC điều hành từng sân độc lập.`,
        }));
      }
    } else {
      const extraRest = Math.min(60, restMinutes + 5);
      rawOptions.push(makeOption({
        id: 'extra_rest',
        label: `Phương án 2: Giãn nhịp nghỉ (${extraRest}p nghỉ giữa trận)`,
        badge: 'Nhẹ sức VĐV',
        description: `Tăng thời gian nghỉ tối thiểu mỗi đội lên ${extraRest} phút (thay vì ${restMinutes}p) để VĐV hồi phục thể lực tốt hơn.`,
        seeds: buildHeuristicSeeds({
          courtMap: hasNoteCourtPrefs ? parsedNote.courtPrefs : null,
          strictCourts: hasNoteCourtPrefs,
        }),
        optRest: extraRest,
        reasoning: `Giãn thời gian nghỉ giữa 2 trận lên ${extraRest} phút giúp giảm quá tải thể lực.`,
      }));
    }

    if (hasKo) {
      if (parsedNote.koNextDay) {
        rawOptions.push(makeOption({
          id: 'compact_same_day',
          label: 'Phương án 3: Gộp Vòng bảng & Vòng trong nối tiếp',
          badge: 'Gọn ngày',
          description: 'Xếp vòng trong thi đấu nối tiếp ngay khi kết thúc vòng bảng (đủ nghỉ tối thiểu) để tiết kiệm ngày thuê sân.',
          seeds: buildHeuristicSeeds({ courtMap: hasNoteCourtPrefs ? parsedNote.courtPrefs : null, strictCourts: hasNoteCourtPrefs }),
          reasoning: 'Xếp liền mạch vòng bảng và vòng trong với ít ngày thuê sân nhất.',
        }));
      } else {
        const primaryOpt = rawOptions[0];
        const primaryKoDates = new Set(primaryOpt.schedule.filter((r: any) => r.stage === 'ko').map((r: any) => r.date));
        const lastGroupDate = primaryOpt.schedule.filter((r: any) => r.stage !== 'ko').map((r: any) => r.date).sort().pop() || scheduleDate;
        const afternoonSession = dayOpenSessions.length > 1 ? dayOpenSessions[1] : null;
        const primaryHasMorningKo = afternoonSession && primaryOpt.schedule.some((r: any) => r.stage === 'ko' && r.date === lastGroupDate && toMins(r.time) < afternoonSession.s);

        if (primaryHasMorningKo && afternoonSession) {
          rawOptions.push(makeOption({
            id: 'ko_afternoon',
            label: `Phương án 3: Sáng Vòng bảng · Chiều Vòng trong (từ ${toHHMM(afternoonSession.s)})`,
            badge: 'Sáng bảng · Chiều KO',
            description: `Gom toàn bộ vòng loại trực tiếp sang ca chiều từ ${toHHMM(afternoonSession.s)} (${koDuration}p/trận) để tăng cao trào và cho đội nghỉ trưa đầy đủ.`,
            seeds: buildHeuristicSeeds({
              courtMap: hasNoteCourtPrefs ? parsedNote.courtPrefs : null,
              strictCourts: hasNoteCourtPrefs,
              koMinTime: afternoonSession.s,
            }),
            reasoning: `Tách rõ ca sáng đá vòng bảng (${groupDuration}p/trận) và ca chiều từ ${toHHMM(afternoonSession.s)} đánh vòng trong (${koDuration}p/trận).`,
          }));
        } else if (primaryKoDates.has(lastGroupDate)) {
          const nextDay = addDaysUtc(lastGroupDate, 1);
          rawOptions.push(makeOption({
            id: 'ko_next_day',
            label: 'Phương án 3: Tách 2 ngày (Ngày 1 Vòng bảng · Ngày 2 Vòng trong)',
            badge: 'Tách ngày KO',
            description: `Đánh trọn vòng bảng (${groupDuration}p/trận) ở ngày đầu và dời toàn bộ vòng loại trực tiếp (${koDuration}p/trận) sang ngày ${nextDay.split('-').reverse().join('/')}.`,
            seeds: buildHeuristicSeeds({
              courtMap: hasNoteCourtPrefs ? parsedNote.courtPrefs : null,
              strictCourts: hasNoteCourtPrefs,
              koMinDate: nextDay,
            }),
            reasoning: `Tách riêng ngày đánh vòng loại trực tiếp (${nextDay.split('-').reverse().join('/')}) giúp các đội có 1 đêm hồi phục trước trận quyết định.`,
          }));
        }
      }
    } else if (divKeys.length > 1) {
      const divDayOffsets: Record<string, number> = {};
      divKeys.forEach((k, idx) => { divDayOffsets[k] = idx; });
      rawOptions.push(makeOption({
        id: 'split_divisions_days',
        label: `Phương án 3: Mỗi nội dung 1 ngày riêng (${divKeys.length} ngày)`,
        badge: 'Tách ngày',
        description: `Mỗi ngày tập trung toàn bộ ${courts} sân cho 1 nội dung duy nhất, hoàn thành gọn gàng trong ngày.`,
        seeds: buildHeuristicSeeds({ divDayOffsets }),
        reasoning: `Tách mỗi nội dung sang 1 ngày thi đấu độc lập để dồn toàn bộ ${courts} sân.`,
      }));
    } else if (body.matches.length >= 6) {
      rawOptions.push(makeOption({
        id: 'split_two_days',
        label: 'Phương án 3: Chia đều sang 2 ngày nhẹ nhàng',
        badge: '2 ngày',
        description: 'Chia đều các trận sang 2 ngày thi đấu để tránh mật độ dày đặc trong 1 ngày.',
        seeds: buildHeuristicSeeds({ evenSplitDays: 2 }),
        reasoning: 'Phân bổ đều trận đấu qua 2 ngày giúp lịch thi đấu thoáng và ít áp lực.',
      }));
    }

    const seenSigs = new Set<string>();
    const options: any[] = [];
    for (const opt of rawOptions) {
      const sig = opt.schedule.map((s: any) => `${s.matchId}@${s.date}@${s.court}@${s.time}`).sort().join('|') + `|r=${opt.durations.rest}`;
      if (!seenSigs.has(sig)) {
        seenSigs.add(sig);
        options.push(opt);
      }
    }
    options.forEach((opt, i) => {
      if (!opt.label.startsWith(`Phương án ${i + 1}:`)) {
        opt.label = opt.label.replace(/^Phương án \d+:/, `Phương án ${i + 1}:`);
      }
    });

    const primary = options[0];
    return json({
      ok: true,
      source: parsed ? 'gemini' : 'heuristic',
      schedule: primary.schedule,
      blockedRanges,
      daysCreated: primary.daysCreated,
      divisionPlan: primary.divisionPlan,
      durations: primary.durations,
      parsedNote: {
        highlights: parsedNote.highlights,
        groupDuration,
        koDuration,
        restMinutes,
        blockedRanges,
      },
      options,
      reasoning: primary.reasoning,
    }, 200, req);
  }

  // mode === 'groups'
  if (!geminiKeys.length) {
    return json({ error: 'Thiếu GEMINI_API_KEY trên máy chủ (.env.local).' }, 500, req);
  }
  const groupCount = Math.max(1, Math.min(8, Number(body.groupCount) || 2));
  const groupLetters = Array.from({ length: groupCount }, (_, i) => String.fromCharCode(65 + i));
  const noteText = note ? `\nYêu cầu thêm từ BTC: ${note}` : '';
  const groupPrompt = [
    `Bạn là trợ lý AI điều hành giải ${sport} ("${body.divisionName || 'Nội dung chính'}").`,
    `Hãy chia ${body.teams.length} đội sau vào ${groupCount} bảng (${groupLetters.join(', ')}) thật cân bằng và tạo đầy đủ các cặp đấu vòng tròn 1 lượt trong từng bảng.`,
    `Danh sách đội (JSON): ${JSON.stringify(body.teams)}${noteText}`,
    `Trả về JSON đúng cấu trúc:`,
    `{"assignments":[{"teamId":"...","group":"A"}],"matches":[{"a":"teamId1","b":"teamId2","group":"A","round":1}],"reasoning":"Giải thích ngắn gọn bằng tiếng Việt cách AI chia bảng."}`,
    `Quy tắc bắt buộc: mỗi teamId chỉ thuộc đúng 1 bảng trong [${groupLetters.join(', ')}]; không để a === b; mỗi cặp trong cùng bảng gặp nhau đúng 1 lần.`,
  ].join('\n');

  const gOut = await callGeminiWithRotation(geminiKeys, groupPrompt, 0.2);
  if (!gOut.parsed) {
    return json({ error: gOut.lastError || 'Gemini API không phản hồi, vui lòng thử lại.' }, 502, req);
  }
  const validTeamIds = new Set((body.teams as TeamInput[]).map((t) => t.id));
  const assignments = (Array.isArray(gOut.parsed.assignments) ? gOut.parsed.assignments : []).filter(
    (a: any) => a && validTeamIds.has(a.teamId) && typeof a.group === 'string' && a.group.trim()
  );
  const matches = (Array.isArray(gOut.parsed.matches) ? gOut.parsed.matches : []).filter(
    (m: any) => m && validTeamIds.has(m.a) && validTeamIds.has(m.b) && m.a !== m.b
  );
  if (!assignments.length || !matches.length) {
    return json({ error: 'Kết quả AI chia bảng chưa đầy đủ, vui lòng thử lại.' }, 502, req);
  }
  return json({ ok: true, assignments, matches, reasoning: gOut.parsed.reasoning || '' }, 200, req);
}

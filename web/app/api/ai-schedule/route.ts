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
}

interface MatchInput {
  id: string;
  a: string;
  b: string;
  group?: string;
  round?: number;
  stage?: string;
}

function getGeminiApiKey(): string {
  return (
    ((env as Record<string, unknown>)?.GEMINI_API_KEY as string) ||
    process.env.GEMINI_API_KEY ||
    ''
  ).trim();
}

function buildPrompt(body: {
  mode: 'groups' | 'schedule';
  divisionName?: string;
  sport?: string;
  teams?: TeamInput[];
  matches?: MatchInput[];
  groupCount?: number;
  courts?: number;
  startTime?: string;
  endTime?: string;
  scheduleDate?: string;
  slotMinutes?: number;
  note?: string;
}): string {
  const sport = body.sport === 'basketball_5x5' ? 'Bóng rổ 5x5' : 'Bóng rổ 3x3';
  const note = body.note ? `\nYêu cầu thêm từ BTC: ${body.note}` : '';

  if (body.mode === 'groups') {
    const groupCount = Math.max(1, Math.min(8, Number(body.groupCount) || 2));
    const groupLetters = Array.from({ length: groupCount }, (_, i) => String.fromCharCode(65 + i));
    return [
      `Bạn là trợ lý AI điều hành giải ${sport} ("${body.divisionName || 'Nội dung chính'}").`,
      `Hãy chia ${body.teams?.length || 0} đội sau vào ${groupCount} bảng (${groupLetters.join(', ')}) thật cân bằng và tạo đầy đủ các cặp đấu vòng tròn 1 lượt trong từng bảng.`,
      `Danh sách đội (JSON): ${JSON.stringify(body.teams || [])}${note}`,
      `Trả về JSON đúng cấu trúc:`,
      `{"assignments":[{"teamId":"...","group":"A"}],"matches":[{"a":"teamId1","b":"teamId2","group":"A","round":1}],"reasoning":"Giải thích ngắn gọn bằng tiếng Việt cách AI chia bảng."}`,
      `Quy tắc bắt buộc: mỗi teamId chỉ thuộc đúng 1 bảng trong [${groupLetters.join(', ')}]; không để a === b; mỗi cặp trong cùng bảng gặp nhau đúng 1 lần.`,
    ].join('\n');
  }

  const courts = Math.max(1, Math.min(12, Number(body.courts) || 2));
  const scheduleDate = /^\d{4}-\d{2}-\d{2}$/.test(body.scheduleDate || '') ? body.scheduleDate : '';
  const startTime = /^\d{2}:\d{2}$/.test(body.startTime || '') ? body.startTime : '08:00';
  const endTime = /^\d{2}:\d{2}$/.test(body.endTime || '') ? body.endTime : '18:00';
  const slotMinutes = Math.max(10, Math.min(120, Number(body.slotMinutes) || (body.sport === 'basketball_5x5' ? 60 : 20)));
  const restMinutes = Math.max(0, Math.min(120, Number(body.restMinutes) || 15));
  const matchDuration = Math.max(5, Math.min(120, Number(body.matchDuration) || (body.sport === 'basketball_5x5' ? 50 : 17)));
  const existingBlocked = Array.isArray((body as any).existingBlockedRanges) ? (body as any).existingBlockedRanges : [];
  const existingNote = existingBlocked.length
    ? `\nCác khung giờ nghỉ/sự kiện ĐÃ CÓ từ trước (bắt buộc giữ nguyên): ${JSON.stringify(existingBlocked)}`
    : '';
  return [
    `Bạn là trợ lý AI xếp lịch thi đấu ${sport} ("${body.divisionName || 'Nội dung chính'}").`,
    `Hãy sắp xếp thứ tự ưu tiên cho toàn bộ ${body.matches?.length || 0} trận đấu vào ${courts} sân (1..${courts})${scheduleDate ? ` ngày ${scheduleDate}` : ''}, từ ${startTime} đến ${endTime}, mỗi slot ${slotMinutes} phút.`,
    `Thời lượng 1 trận ~${matchDuration} phút, mỗi đội cần nghỉ tối thiểu ${restMinutes} phút giữa 2 trận (tức 2 trận của cùng 1 đội cách nhau ít nhất ${matchDuration + restMinutes} phút).`,
    `Danh sách đội: ${JSON.stringify(body.teams || [])}`,
    `Danh sách trận cần xếp: ${JSON.stringify(body.matches || [])}${existingNote}${note}`,
    `Trả về JSON đúng cấu trúc:`,
    `{"schedule":[{"matchId":"...","court":1,"time":"08:00"}],"blockedRanges":[],"reasoning":"Giải thích ngắn gọn bằng tiếng Việt chiến lược xếp lịch."}`,
    `Quy tắc bắt buộc: không xếp trùng giờ 1 đội, không vi phạm thời gian nghỉ ${restMinutes} phút, mọi giờ nằm trong ${startTime}–${endTime} và theo đúng bước ${slotMinutes} phút. Chỉ thêm vào blockedRanges nếu ghi chú có yêu cầu nghỉ hoặc khai mạc (VD: "9h khai mạc 30p" -> 09:00–09:30; "khai mạc 30p" không ghi giờ -> ${startTime} cộng 30p; "nghỉ trưa 12h-13h" -> 12:00–13:00). Nếu không có ghi chú nghỉ/khai mạc thì blockedRanges: [].`,
  ].join('\n');
}

function toMins(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function toHHMM(mins: number): string {
  const h = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Guarantees every match has a valid court/time within [startTime..endTime]
 * with zero court collisions and zero rest-time violations when slots allow.
 */
function extractBlockedFromNote(note: string, startTime: string): Array<{ start: string; end: string; label: string }> {
  const out: Array<{ start: string; end: string; label: string }> = [];
  if (!note) return out;
  const fmt = (h: string, m?: string) => toHHMM(Math.min(23, Number(h)) * 60 + Math.min(59, Number(m || 0)));

  // 1. Explicit time range: e.g. "12h đến 13h30", "12:00-13:30", "từ 9h tới 10h"
  for (const m of note.matchAll(/(\d{1,2})\s*[h:]\s*(\d{0,2})\s*(?:-|–|đến|tới|->)\s*(\d{1,2})\s*[h:]\s*(\d{0,2})/gi)) {
    const s = fmt(m[1], m[2]), e = fmt(m[3], m[4]);
    if (toMins(e) > toMins(s)) out.push({ start: s, end: e, label: /khai\s*mạc/i.test(note) ? 'Lễ Khai Mạc' : 'Giờ nghỉ' });
  }
  // 2. Time + duration: e.g. "9h khai mạc 30p", "nghỉ 30p từ 9h"
  const td1 = note.match(/(\d{1,2})\s*[h:]\s*(\d{0,2})[^\d]{0,20}(?:khai\s*mạc|nghỉ|tạm\s*dừng)[^\d]{0,15}(\d{1,3})\s*(p|phút|m|min)/i);
  if (td1) {
    const s = toMins(fmt(td1[1], td1[2])), dur = Math.max(5, Math.min(240, Number(td1[3])));
    out.push({ start: toHHMM(s), end: toHHMM(s + dur), label: /khai\s*mạc/i.test(note) ? `Lễ Khai Mạc (${dur}p)` : `Nghỉ (${dur}p)` });
  }
  const td2 = note.match(/(?:khai\s*mạc|nghỉ)[^\d]{0,15}(\d{1,3})\s*(p|phút|m|min)[^\d]{0,15}(?:từ|lúc)\s*(\d{1,2})\s*[h:]\s*(\d{0,2})/i);
  if (td2) {
    const s = toMins(fmt(td2[3], td2[4])), dur = Math.max(5, Math.min(240, Number(td2[1])));
    out.push({ start: toHHMM(s), end: toHHMM(s + dur), label: /khai\s*mạc/i.test(note) ? `Lễ Khai Mạc (${dur}p)` : `Nghỉ (${dur}p)` });
  }
  // 3. Ceremony without explicit clock time: e.g. "khai mạc 30p" -> defaults to startTime
  const openMatch = note.match(/khai\s*mạc[^\d]{0,15}(\d{1,3})\s*(p|phút|m|min)/i);
  if (openMatch && !/\d{1,2}\s*[h:]/.test(note)) {
    const mins = Math.max(5, Math.min(240, Number(openMatch[1])));
    out.push({ start: startTime, end: toHHMM(toMins(startTime) + mins), label: `Lễ Khai Mạc (${mins}p)` });
  }
  return out;
}

function enforceValidSchedule(
  matches: MatchInput[],
  aiSchedule: Array<{ matchId: string; court: number; time: string }>,
  opts: {
    courts: number;
    startTime: string;
    endTime: string;
    slotMinutes: number;
    restMinutes: number;
    matchDuration: number;
    blockedRanges?: Array<{ start: string; end: string }>;
  }
) {
  const startM = toMins(opts.startTime);
  const endM = Math.max(startM + opts.slotMinutes, toMins(opts.endTime));
  const minGap = opts.matchDuration + opts.restMinutes;
  const blocked = (opts.blockedRanges || [])
    .filter((r) => /^\d{2}:\d{2}$/.test(r?.start || '') && /^\d{2}:\d{2}$/.test(r?.end || ''))
    .map((r) => ({ s: toMins(r.start), e: toMins(r.end) }))
    .filter((r) => r.e > r.s);

  const isBlocked = (t: number) =>
    blocked.some((b) => t < b.e && t + opts.matchDuration > b.s);

  // Preserve AI's match order, preferred court, and preferred time if valid.
  const matchById = new Map(matches.map((m) => [m.id, m]));
  const ordered: Array<{ match: MatchInput; prefCourt: number; prefTime: number | null }> = [];
  const seen = new Set<string>();
  for (const s of aiSchedule) {
    const m = matchById.get(s.matchId);
    if (m && !seen.has(m.id)) {
      seen.add(m.id);
      const prefTime = /^\d{2}:\d{2}$/.test(s.time || '') ? toMins(s.time) : null;
      ordered.push({
        match: m,
        prefCourt: Math.max(1, Math.min(opts.courts, Number(s.court) || 1)),
        prefTime,
      });
    }
  }
  for (const m of matches) {
    if (!seen.has(m.id)) ordered.push({ match: m, prefCourt: 1, prefTime: null });
  }

  const slots: number[] = [];
  for (let t = startM; t + opts.matchDuration <= endM; t += opts.slotMinutes) {
    if (!isBlocked(t)) slots.push(t);
  }
  if (!slots.length) slots.push(startM);

  const usedCourtSlot = new Set<string>();
  const teamTimes = new Map<string, number[]>();
  const result: Array<{ matchId: string; court: number; time: string }> = [];
  let relaxedCount = 0;

  const teamFree = (teamId: string, t: number, gap: number) =>
    (teamTimes.get(teamId) || []).every((prev) => Math.abs(prev - t) >= gap);

  // Pack onto regular grid slots in AI's match order (ignoring arbitrary off-grid times)
  // so the schedule stays compact, sequential, and free of random holes.
  for (const { match, prefCourt } of ordered) {
    let placed: { court: number; t: number } | null = null;
    const courtOrder = [prefCourt, ...Array.from({ length: opts.courts }, (_, i) => i + 1).filter((c) => c !== prefCourt)];

    // Pass 1: earliest valid grid slot in [start..end] respecting blockedRanges + full rest gap
    for (const t of slots) {
      if (!teamFree(match.a, t, minGap) || !teamFree(match.b, t, minGap)) continue;
      for (const c of courtOrder) {
        if (!usedCourtSlot.has(`${c}@${t}`)) { placed = { court: c, t }; break; }
      }
      if (placed) break;
    }

    // Pass 2: if window is too tight, extend past endTime keeping blockedRanges + full rest gap
    if (!placed) {
      relaxedCount++;
      for (let t = Math.max(endM, slots[slots.length - 1] + opts.slotMinutes); t <= startM + 24 * 60; t += opts.slotMinutes) {
        if (isBlocked(t)) continue;
        if (!teamFree(match.a, t, minGap) || !teamFree(match.b, t, minGap)) continue;
        for (const c of courtOrder) {
          if (!usedCourtSlot.has(`${c}@${t}`)) { placed = { court: c, t }; break; }
        }
        if (placed) break;
      }
    }

    if (placed) {
      usedCourtSlot.add(`${placed.court}@${placed.t}`);
      teamTimes.set(match.a, [...(teamTimes.get(match.a) || []), placed.t]);
      teamTimes.set(match.b, [...(teamTimes.get(match.b) || []), placed.t]);
      result.push({ matchId: match.id, court: placed.court, time: toHHMM(placed.t) });
    }
  }

  return { schedule: result, relaxedCount };
}

export async function POST(req: Request) {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return json({ error: 'Thiếu GEMINI_API_KEY trên máy chủ (.env.local).' }, 500, req);
  }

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

  const candidates = Array.from(
    new Set([
      process.env.GEMINI_MODEL || 'gemini-flash-lite-latest',
      'gemini-flash-lite-latest',
      'gemini-flash-latest',
      'gemini-2.5-pro',
    ])
  );
  const prompt = buildPrompt(body);

  try {
    let raw: any = {};
    let lastStatus = 502;
    let lastErr = '';
    for (const model of candidates) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0.2,
            },
          }),
          signal: AbortSignal.timeout(45000),
        }
      );
      raw = await res.json().catch(() => ({}));
      if (res.ok) {
        lastErr = '';
        break;
      }
      lastStatus = res.status;
      lastErr = (raw as any)?.error?.message || `Gemini API lỗi HTTP ${res.status}`;
      // Retry with fallback model on transient overload/rate-limit/404.
      if (![429, 500, 502, 503, 504, 404].includes(res.status)) break;
    }
    if (lastErr) {
      return json({ error: lastErr }, lastStatus >= 400 ? 502 : lastStatus, req);
    }

    const text = (raw as any)?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      return json({ error: 'Gemini không trả về nội dung JSON.' }, 502, req);
    }

    const parsed = JSON.parse(text);

    if (mode === 'groups') {
      const validTeamIds = new Set((body.teams as TeamInput[]).map((t) => t.id));
      const assignments = (Array.isArray(parsed.assignments) ? parsed.assignments : []).filter(
        (a: any) => a && validTeamIds.has(a.teamId) && typeof a.group === 'string' && a.group.trim()
      );
      const matches = (Array.isArray(parsed.matches) ? parsed.matches : []).filter(
        (m: any) => m && validTeamIds.has(m.a) && validTeamIds.has(m.b) && m.a !== m.b
      );
      if (!assignments.length || !matches.length) {
        return json({ error: 'Kết quả AI chia bảng chưa đầy đủ, vui lòng thử lại.' }, 502, req);
      }
      return json({ ok: true, assignments, matches, reasoning: parsed.reasoning || '' }, 200, req);
    }

    const courts = Math.max(1, Math.min(12, Number(body.courts) || 2));
    const startTime = /^\d{2}:\d{2}$/.test(body.startTime || '') ? body.startTime : '08:00';
    const endTime = /^\d{2}:\d{2}$/.test(body.endTime || '') ? body.endTime : '18:00';
    const slotMinutes = Math.max(10, Math.min(120, Number(body.slotMinutes) || (body.sport === 'basketball_5x5' ? 60 : 20)));
    const restMinutes = Math.max(0, Math.min(120, Number(body.restMinutes) || 15));
    const matchDuration = Math.max(5, Math.min(120, Number(body.matchDuration) || (body.sport === 'basketball_5x5' ? 50 : 17)));

    const aiRaw = Array.isArray(parsed.schedule) ? parsed.schedule : [];
    const existingBlocked = Array.isArray(body.existingBlockedRanges) ? body.existingBlockedRanges : [];
    const aiBlocked = Array.isArray(parsed.blockedRanges) ? parsed.blockedRanges : [];
    const noteBlocked = extractBlockedFromNote(String(body.note || ''), startTime);
    const blockedRanges = [...existingBlocked, ...aiBlocked, ...noteBlocked].filter(
      (r, idx, arr) =>
        r &&
        /^\d{2}:\d{2}$/.test(r.start || '') &&
        /^\d{2}:\d{2}$/.test(r.end || '') &&
        arr.findIndex((x) => x.start === r.start && x.end === r.end) === idx
    );
    const { schedule, relaxedCount } = enforceValidSchedule(body.matches as MatchInput[], aiRaw, {
      courts, startTime, endTime, slotMinutes, restMinutes, matchDuration, blockedRanges,
    });
    const noteExtra = relaxedCount > 0
      ? ` (Đã tự động mở rộng thêm khung giờ sau ${endTime} cho ${relaxedCount} trận để đảm bảo đủ ${restMinutes} phút nghỉ cho mọi đội.)`
      : '';
    return json({ ok: true, schedule, blockedRanges, reasoning: (parsed.reasoning || '') + noteExtra }, 200, req);
  } catch (err) {
    return json(
      { error: err instanceof Error ? err.message : 'Lỗi kết nối Gemini API.' },
      502,
      req
    );
  }
}

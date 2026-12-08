import { env } from 'cloudflare:workers';
import { handleCorsPreflight, json } from '../shared';

export const dynamic = 'force-dynamic';

export async function OPTIONS(req: Request) {
  return handleCorsPreflight(req);
}

// Bridge to local AI Tracker (ai-tracker/AIbongro.py) so web & AI run as one app.
export async function GET(req: Request) {
  const trackerUrl = process.env.AI_TRACKER_URL || 'http://127.0.0.1:5000';
  try {
    const res = await fetch(`${trackerUrl.replace(/\/+$/, '')}/api/live_summary`, {
      signal: AbortSignal.timeout(2000),
      cache: 'no-store',
    });
    if (!res.ok) {
      return json({ connected: false, error: `AI Tracker HTTP ${res.status}` }, 502, req);
    }
    const data = await res.json();
    return json({ connected: true, trackerUrl, data }, 200, req);
  } catch (err) {
    return json(
      { connected: false, trackerUrl, error: err instanceof Error ? err.message : 'AI Tracker offline' },
      503,
      req
    );
  }
}

export async function POST(req: Request) {
  const trackerUrl = process.env.AI_TRACKER_URL || 'http://127.0.0.1:5000';
  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: 'Dữ liệu JSON không hợp lệ.' }, 400, req);
  }
  const defaultKey =
    (((env as Record<string, unknown>)?.GEMINI_API_KEY as string) || process.env.GEMINI_API_KEY || '').trim();
  const payload = {
    ...body,
    api_key_1: String(body.api_key_1 || '').trim() || defaultKey,
  };
  try {
    const res = await fetch(`${trackerUrl.replace(/\/+$/, '')}/api/start_tracker`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });
    const out = await res.json().catch(() => ({ ok: false, error: `AI Tracker HTTP ${res.status}` }));
    return json(out, res.status, req);
  } catch (err) {
    return json(
      { ok: false, error: 'Chưa kết nối được AI Tracker (cổng 5000). Hãy chạy bằng start.bat.' },
      503,
      req
    );
  }
}

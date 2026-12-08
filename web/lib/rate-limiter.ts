export interface RateLimitRecord {
  count: number;
  firstAttempt: number;
  lastAttempt: number;
  lockedUntil: number;
}

const ipLimits = new Map<string, RateLimitRecord>();
const emailLimits = new Map<string, RateLimitRecord>();

export const MAX_LOGIN_ATTEMPTS = 5;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
export const LOGIN_LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes lockout

export function getClientIp(req: Request): string {
  // Cloudflare edge trusted header; cannot be spoofed by browser client
  const cfIp = req.headers.get('cf-connecting-ip');
  if (cfIp) return cfIp.trim();
  return '127.0.0.1';
}

function cleanupStaleRecords(now: number) {
  if (ipLimits.size > 1000) {
    for (const [k, v] of ipLimits.entries()) {
      if (now > v.lockedUntil && now - v.lastAttempt > LOGIN_WINDOW_MS) ipLimits.delete(k);
    }
  }
  if (emailLimits.size > 1000) {
    for (const [k, v] of emailLimits.entries()) {
      if (now > v.lockedUntil && now - v.lastAttempt > LOGIN_WINDOW_MS) emailLimits.delete(k);
    }
  }
}

export function checkLoginRateLimit(ip: string, email?: string): { locked: boolean; retryAfterSeconds: number; attemptsLeft: number } {
  const now = Date.now();
  cleanupStaleRecords(now);

  const ipRecord = ipLimits.get(ip);
  if (ipRecord && ipRecord.lockedUntil > now) {
    return {
      locked: true,
      retryAfterSeconds: Math.ceil((ipRecord.lockedUntil - now) / 1000),
      attemptsLeft: 0,
    };
  }

  let emailRecord: RateLimitRecord | undefined;
  if (email && typeof email === 'string') {
    const cleanEmail = email.trim().toLowerCase();
    emailRecord = emailLimits.get(cleanEmail);
    if (emailRecord && emailRecord.lockedUntil > now) {
      return {
        locked: true,
        retryAfterSeconds: Math.ceil((emailRecord.lockedUntil - now) / 1000),
        attemptsLeft: 0,
      };
    }
  }

  const currentCount = Math.max(ipRecord?.count || 0, emailRecord?.count || 0);
  return {
    locked: false,
    retryAfterSeconds: 0,
    attemptsLeft: Math.max(0, MAX_LOGIN_ATTEMPTS - currentCount),
  };
}

export function recordFailedLogin(ip: string, email?: string): { locked: boolean; retryAfterSeconds: number; attemptsLeft: number } {
  const now = Date.now();
  cleanupStaleRecords(now);

  function updateMap(map: Map<string, RateLimitRecord>, key: string): RateLimitRecord {
    let record = map.get(key);
    if (!record || now - record.firstAttempt > LOGIN_WINDOW_MS) {
      record = { count: 1, firstAttempt: now, lastAttempt: now, lockedUntil: 0 };
    } else {
      record.count += 1;
      record.lastAttempt = now;
    }
    if (record.count >= MAX_LOGIN_ATTEMPTS) {
      record.lockedUntil = now + LOGIN_LOCKOUT_MS;
    }
    map.set(key, record);
    return record;
  }

  const ipRecord = updateMap(ipLimits, ip);
  let emailRecord: RateLimitRecord | undefined;
  if (email && typeof email === 'string') {
    emailRecord = updateMap(emailLimits, email.trim().toLowerCase());
  }

  const isLocked = ipRecord.lockedUntil > now || (emailRecord ? emailRecord.lockedUntil > now : false);
  const lockUntil = Math.max(ipRecord.lockedUntil, emailRecord?.lockedUntil || 0);
  const retryAfter = isLocked ? Math.ceil((lockUntil - now) / 1000) : 0;
  const maxCount = Math.max(ipRecord.count, emailRecord?.count || 0);

  return {
    locked: isLocked,
    retryAfterSeconds: retryAfter,
    attemptsLeft: Math.max(0, MAX_LOGIN_ATTEMPTS - maxCount),
  };
}

export function resetLoginRateLimit(ip: string, email?: string): void {
  ipLimits.delete(ip);
  if (email && typeof email === 'string') {
    emailLimits.delete(email.trim().toLowerCase());
  }
}

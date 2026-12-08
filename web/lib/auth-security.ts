import * as bcryptModule from 'bcryptjs';
const bcrypt: any = (bcryptModule as any).hash ? bcryptModule : (bcryptModule as any).default || bcryptModule;

export const BCRYPT_SALT_ROUNDS = 10;

/**
 * Hash a password or credential using bcrypt with 10 salt rounds.
 * Complies with OWASP and AGENTS.md password hashing guidelines.
 */
export async function hashPassword(password: string): Promise<string> {
  if (!password || typeof password !== 'string') {
    throw new Error('Mật khẩu không hợp lệ.');
  }
  return await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
}

/**
 * Verify a plain text password or code against a stored hash.
 * Supports standard bcrypt ($2a$, $2b$, $2y$).
 * Includes secure fallback for legacy SHA-256 hashes during migration.
 */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (!password || !hash) return false;

  // 1. Standard bcrypt hash
  if (/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(hash)) {
    try {
      return await bcrypt.compare(password, hash);
    } catch {
      return false;
    }
  }

  // 2. Legacy SHA-256 base64 hash fallback
  try {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(password));
    const b64 = btoa(String.fromCharCode(...new Uint8Array(digest)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    return b64 === hash;
  } catch {
    return false;
  }
}

/**
 * Validate password complexity before creating or updating accounts.
 * Enforces length, uppercase, lowercase, numbers, and special characters.
 */
export function validatePasswordStrength(password: string): { valid: boolean; reason?: string } {
  if (!password || typeof password !== 'string') {
    return { valid: false, reason: 'Mật khẩu không được để trống.' };
  }
  if (password.length < 8) {
    return { valid: false, reason: 'Mật khẩu phải có ít nhất 8 ký tự.' };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, reason: 'Mật khẩu phải chứa ít nhất một chữ in hoa (A-Z).' };
  }
  if (!/[a-z]/.test(password)) {
    return { valid: false, reason: 'Mật khẩu phải chứa ít nhất một chữ thường (a-z).' };
  }
  if (!/[0-9]/.test(password)) {
    return { valid: false, reason: 'Mật khẩu phải chứa ít nhất một chữ số (0-9).' };
  }
  if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]/.test(password)) {
    return { valid: false, reason: 'Mật khẩu phải chứa ít nhất một ký tự đặc biệt (!@#$%^&*...).' };
  }
  return { valid: true };
}

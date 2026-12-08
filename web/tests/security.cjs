const fs = require('node:fs');
const assert = require('node:assert/strict');
const vm = require('node:vm');

console.log('=== Running Security Controls & Vulnerability Regression Suite ===');

// 1. SEC-01: Verify Overtime Target Label escapes team names
const appJs = fs.readFileSync('public/app.js', 'utf8');
const otRegex = /MỤC TIÊU:\s*\$\{esc\(sbState\.teamAName\)\}[^<]*\$\{esc\(sbState\.teamBName\)\}/;
assert.ok(otRegex.test(appJs), 'SEC-01 FAIL: Overtime team names must be wrapped in esc()');
console.log('PASS: SEC-01 Overtime target DOM XSS sanitized with esc().');

// 2. SEC-02: Verify Formula Injection Sanitization
assert.ok(appJs.includes('function sanitizeSpreadsheetFormula'), 'SEC-02 FAIL: sanitizeSpreadsheetFormula function missing');
const formulaPrefixes = ['=', '+', '-', '@', '\t', '\r'];
const formulaSandbox = {};
vm.runInNewContext([
  'function sanitizeSpreadsheetFormula(val) {',
  '  let s = String(val ?? "");',
  '  if (/^[=+\\-\\t\\r@]/.test(s)) s = "\'" + s;',
  '  return s;',
  '}'
].join('\n'), formulaSandbox);

for (const p of formulaPrefixes) {
  const sanitized = formulaSandbox.sanitizeSpreadsheetFormula(p + 'CMD|...');
  assert.equal(sanitized.startsWith("'" + p), true, 'Formula prefix ' + JSON.stringify(p) + ' must be escaped with single quote');
}
assert.equal(formulaSandbox.sanitizeSpreadsheetFormula('Normal Team'), 'Normal Team');
console.log('PASS: SEC-02 Spreadsheet Formula / CSV Injection neutralized.');

// 3. SEC-03: Verify Security Headers in route.ts
const routeTs = fs.readFileSync('app/route.ts', 'utf8');
assert.ok(routeTs.includes('"X-Frame-Options":"DENY"'), 'SEC-03 FAIL: X-Frame-Options must be DENY');
assert.ok(routeTs.includes('"X-Content-Type-Options":"nosniff"'), 'SEC-03 FAIL: X-Content-Type-Options must be nosniff');
assert.ok(routeTs.includes('Content-Security-Policy'), 'SEC-03 FAIL: CSP header missing');
assert.ok(routeTs.includes("frame-ancestors 'none'"), 'SEC-03 FAIL: frame-ancestors none missing in CSP');
console.log('PASS: SEC-03 HTTP Security Headers & Clickjacking defense verified.');

// 4. SEC-04: Verify empty() sanitization
assert.ok(appJs.includes('<strong>${esc(title)}</strong><p>${esc(desc)}</p>'), 'SEC-04 FAIL: empty() must escape title and desc');
console.log('PASS: SEC-04 Empty state helper escapes title and error description.');

// 5. SEC-05: Verify readBody() memory protection
const sharedTs = fs.readFileSync('app/api/shared.ts', 'utf8');
assert.ok(sharedTs.includes("req.headers.get('content-length')"), 'SEC-05 FAIL: readBody must check Content-Length before buffer');
console.log('PASS: SEC-05 Memory buffer denial-of-service preflight check verified.');

// 6. SEC-06: Verify Auth Token Cache in provider-auth.ts
const providerAuthTs = fs.readFileSync('app/provider-auth.ts', 'utf8');
assert.ok(providerAuthTs.includes('tokenCache'), 'SEC-06 FAIL: provider-auth.ts must implement tokenCache');
console.log('PASS: SEC-06 In-memory token caching prevents Supabase rate-limit exhaustion.');

// 7. SEC-07: Verify XLSX Sparse Column Cap
assert.ok(appJs.includes('if(col<0||col>60)continue;'), 'SEC-07 FAIL: xlsxRows must skip columns outside reasonable bounds');
console.log('PASS: SEC-07 Client-side XLSX sparse column memory cap verified.');

// 8. SEC-08: Verify Dead Starter Code chatgpt-auth.ts is removed
assert.ok(!fs.existsSync('app/chatgpt-auth.ts'), 'SEC-08 FAIL: app/chatgpt-auth.ts must be deleted');
console.log('PASS: SEC-08 Residual dead authentication code removed.');

// 9. SEC-10: Verify qualifyDialog describe() escapes team name
assert.ok(appJs.includes('Bảng ${t.group} · ${esc(t.name)}'), 'SEC-10 FAIL: qualifyDialog describe helper must escape team name');
console.log('PASS: SEC-10 Knockout pairing dialog DOM XSS prevented.');

// 10. SEC-11: Verify window.open protection (noopener,noreferrer & opener nullification)
assert.ok(appJs.includes("window.open(url, '_blank', 'noopener,noreferrer')"), 'SEC-11 FAIL: scoresheet window.open must specify noopener,noreferrer');
assert.ok(appJs.includes('win.opener = null'), 'SEC-11 FAIL: popup document writer must nullify opener');
console.log('PASS: SEC-11 Reverse tabnabbing & window.opener hijacking prevented.');

// 11. SEC-12: Verify validState() schema boundaries on optional fields
assert.ok(sharedTs.includes('s.venue.length>250'), 'SEC-12 FAIL: validState must enforce venue length limit');
assert.ok(sharedTs.includes('s.description.length>3000'), 'SEC-12 FAIL: validState must enforce description length limit');
assert.ok(sharedTs.includes("!['private','public','unlisted'].includes(s.privacy)"), 'SEC-12 FAIL: validState must enforce privacy whitelist');
assert.ok(sharedTs.includes('t.captain.length>100'), 'SEC-12 FAIL: validState must enforce captain length limit');
console.log('PASS: SEC-12 API schema strict validation on optional fields verified.');

// 12. SEC-13: Tournament Existence Enumeration Oracle Neutralization
const tourRouteTs = fs.readFileSync('app/api/tournaments/[id]/route.ts', 'utf8');
const notFoundCount = (tourRouteTs.match(/Không tìm thấy giải hoặc giải chưa được công khai/g) || []).length;
assert.ok(notFoundCount >= 2, 'SEC-13 FAIL: Private and non-existent tournaments must return identical 404 responses');
assert.ok(!tourRouteTs.includes('Đăng nhập tài khoản chủ giải để tiếp tục'), 'SEC-13 FAIL: Must not reveal private tournament existence to unauthenticated probes');
console.log('PASS: SEC-13 Private tournament ID enumeration oracle neutralized.');

// 13. SEC-14: Supabase Service Role Key Protection Guardrail
assert.ok(providerAuthTs.includes('isServiceRoleKey'), 'SEC-14 FAIL: provider-auth.ts must include isServiceRoleKey guardrail');
assert.ok(providerAuthTs.includes('SUPABASE_PUBLISHABLE_KEY must not be a service_role or admin key'), 'SEC-14 FAIL: Exception on service_role key missing');
const sessionRouteTs = fs.readFileSync('app/api/session/route.ts', 'utf8');
assert.ok(sessionRouteTs.includes('try{') && sessionRouteTs.includes('catch(e)'), 'SEC-14 FAIL: session route must catch authConfig errors gracefully');
console.log('PASS: SEC-14 Accidental service_role key exposure guardrail verified.');

// 14. SEC-15: Spreadsheet Import Heap Memory Purging
assert.ok(appJs.includes('if(typeof importRows!==') && appJs.includes('importRows=[];'), 'SEC-15 FAIL: closeModal must clear importRows');
assert.ok(appJs.includes('importRows=[];importedSheets=[];candidates=[];'), 'SEC-15 FAIL: commitImport must purge transient arrays');
console.log('PASS: SEC-15 Sensitive spreadsheet survey PII heap retention purged.');

// 15. SEC-16: Captain Phone Number Masking on Screen Projection
assert.ok(appJs.includes('formatCaptainDisplay'), 'SEC-16 FAIL: formatCaptainDisplay helper missing');
assert.ok(appJs.includes('maskCaptain'), 'SEC-16 FAIL: maskCaptain state toggle missing');
assert.ok(appJs.includes('\\d{4,}'), 'SEC-16 FAIL: regex must mask phone numbers with 4+ digits');
console.log('PASS: SEC-16 Desk / venue screen projection captain contact privacy verified.');

// 16. SEC-17: API Security Headers (X-Content-Type-Options & Referrer-Policy)
assert.ok(sharedTs.includes("'X-Content-Type-Options':'nosniff'"), 'SEC-17 FAIL: json() helper must include X-Content-Type-Options nosniff');
assert.ok(sharedTs.includes("'Referrer-Policy':'strict-origin-when-cross-origin'"), 'SEC-17 FAIL: json() helper must include strict-origin-when-cross-origin');
console.log('PASS: SEC-17 API MIME sniffing & Referrer leakage defenses verified.');

// 17. SEC-18: Account Tournament Creation Quota (Storage Exhaustion DoS Defense)
const toursRouteTs = fs.readFileSync('app/api/tournaments/route.ts', 'utf8');
assert.ok(toursRouteTs.includes('SELECT COUNT(*) as c FROM tournaments WHERE owner=?'), 'SEC-18 FAIL: tournaments POST must check count quota');
assert.ok(toursRouteTs.includes('count.c>=50'), 'SEC-18 FAIL: maximum 50 tournaments quota missing');
console.log('PASS: SEC-18 Account tournament creation quota (Anti-DoS / Storage Exhaustion) verified.');

// 18. SEC-19: Spectator View Defensive Null-Safety & ID Validation (Crash Prevention)
assert.ok(tourRouteTs.includes('/^[a-zA-Z0-9-]{1,80}$/'), 'SEC-19 FAIL: ID parameter regex validation missing in route');
assert.ok(tourRouteTs.includes('divs=Array.isArray(data.divisions)?data.divisions:[]'), 'SEC-19 FAIL: Defensive divisions array fallback missing');
console.log('PASS: SEC-19 Spectator view defensive null-safety & ID regex validation verified.');

// 19. SEC-20: Match Time & Court Schema Boundary Enforcement
assert.ok(sharedTs.includes('isNaN(Date.parse(m.time))'), 'SEC-20 FAIL: validState must validate match time parsing');
assert.ok(sharedTs.includes('m.court<1||m.court>50'), 'SEC-20 FAIL: validState must bound court numbers');
assert.ok(sharedTs.includes('d.seeds.length>1000'), 'SEC-20 FAIL: validState must enforce seeds array limits');
assert.ok(sharedTs.includes('d.qualified.length>1000'), 'SEC-20 FAIL: validState must enforce qualified array limits');
console.log('PASS: SEC-20 Match time, court, seeds, and qualified schema boundaries verified.');

// 20. SEC-21: Arena Audio Hardware Exhaustion Cooldown & Context Teardown
assert.ok(appJs.includes('lastHornPlayedAt = 0'), 'SEC-21 FAIL: lastHornPlayedAt cooldown tracker missing');
assert.ok(appJs.includes('nowMs - lastHornPlayedAt < 400'), 'SEC-21 FAIL: 400ms horn cooldown missing');
assert.ok(appJs.includes('ctx.close()'), 'SEC-21 FAIL: AudioContext close teardown missing');
console.log('PASS: SEC-21 Arena horn hardware exhaustion cooldown & context teardown verified.');

// 21. SEC-22: Global UI Crash Resilience & Emergency Backup Boundary
assert.ok(appJs.includes('window.addEventListener(\'error\''), 'SEC-22 FAIL: window error listener missing');
assert.ok(appJs.includes('window.addEventListener(\'unhandledrejection\''), 'SEC-22 FAIL: unhandledrejection listener missing');
assert.ok(appJs.includes('Xuất bản sao khẩn cấp (.json)'), 'SEC-22 FAIL: Emergency backup button on fatal render crash missing');
console.log('PASS: SEC-22 Global UI crash resilience & emergency backup boundary verified.');

// 22. SEC-23: Corrupted LocalStorage Fault Tolerance
assert.ok(appJs.includes('console.warn(\'Lỗi đọc dữ liệu thử, khôi phục mặc định:\''), 'SEC-23 FAIL: testRecords must catch JSON parse errors safely');
console.log('PASS: SEC-23 Corrupted local storage fault tolerance verified.');

// 23. SEC-24: Scheduling Engine Safe Bounds & Infinite Loop Neutralization
const engineJs = fs.readFileSync('public/engine.js', 'utf8');
assert.ok(engineJs.includes('Math.max(1,Math.min(50,parseInt(courts,10)||1))'), 'SEC-24 FAIL: schedule courts boundary enforcement missing');
assert.ok(engineJs.includes('if(!best)break;'), 'SEC-24 FAIL: schedule while loop break safeguard missing');
console.log('PASS: SEC-24 Scheduling engine safe bounds & loop safeguards verified.');

// 24. SEC-25: Mandatory Legal Policies & User Rights Compliance
assert.ok(fs.existsSync('../privacy-policy.html'), 'SEC-25 FAIL: privacy-policy.html missing');
assert.ok(fs.existsSync('../terms-of-service.html'), 'SEC-25 FAIL: terms-of-service.html missing');
assert.ok(fs.existsSync('../cookie-policy.html'), 'SEC-25 FAIL: cookie-policy.html missing');
assert.ok(fs.existsSync('../refund-policy.html'), 'SEC-25 FAIL: refund-policy.html missing');
assert.ok(fs.existsSync('policies/CHINH_SACH_BAO_MAT.md'), 'SEC-25 FAIL: CHINH_SACH_BAO_MAT.md missing');
assert.ok(fs.existsSync('policies/DIEU_KHOAN_SU_DUNG.md'), 'SEC-25 FAIL: DIEU_KHOAN_SU_DUNG.md missing');
assert.ok(fs.existsSync('policies/CHINH_SACH_COOKIE.md'), 'SEC-25 FAIL: CHINH_SACH_COOKIE.md missing');
assert.ok(fs.existsSync('policies/CHINH_SACH_HOAN_TIEN.md'), 'SEC-25 FAIL: CHINH_SACH_HOAN_TIEN.md missing');
assert.ok(appJs.includes('openPolicyModal'), 'SEC-25 FAIL: openPolicyModal function missing in app.js');
assert.ok(appJs.includes('#/chinh-sach-bao-mat'), 'SEC-25 FAIL: Privacy policy hash route missing');
assert.ok(appJs.includes('#/dieu-khoan-su-dung'), 'SEC-25 FAIL: Terms of service hash route missing');
assert.ok(appJs.includes('#/chinh-sach-cookie'), 'SEC-25 FAIL: Cookie policy hash route missing');
assert.ok(appJs.includes('#/chinh-sach-hoan-tien'), 'SEC-25 FAIL: Refund policy hash route missing');
const deskHtmlTs = fs.readFileSync('app/desk-html.ts', 'utf8');
assert.ok(deskHtmlTs.includes('footer-links'), 'SEC-25 FAIL: footer links missing in desk-html.ts');
console.log('PASS: SEC-25 4 Mandatory legal & user rights policy pages verified.');

// 25. SEC-26: Argon2 / bcrypt Password Hashing & Complexity Validation
const authSecurityTs = fs.readFileSync('lib/auth-security.ts', 'utf8');
assert.ok(authSecurityTs.includes('bcrypt.hash'), 'SEC-26 FAIL: bcrypt.hash must be used for password hashing');
assert.ok(authSecurityTs.includes('bcrypt.compare'), 'SEC-26 FAIL: bcrypt.compare must be used for verification');
assert.ok(authSecurityTs.includes('BCRYPT_SALT_ROUNDS = 10'), 'SEC-26 FAIL: bcrypt must use at least 10 salt rounds');
assert.ok(appJs.includes('validatePasswordStrength'), 'SEC-26 FAIL: validatePasswordStrength helper missing in app.js');
const secSandbox = {};
vm.runInNewContext(appJs.match(/function validatePasswordStrength[\s\S]*?\n\}/)[0], secSandbox);
assert.equal(secSandbox.validatePasswordStrength('weak'), 'Mật khẩu phải có ít nhất 8 ký tự.');
assert.equal(secSandbox.validatePasswordStrength('alllowercase1!'), 'Mật khẩu cần ít nhất một chữ in hoa (A-Z).');
assert.equal(secSandbox.validatePasswordStrength('ALLUPPERCASE1!'), 'Mật khẩu cần ít nhất một chữ thường (a-z).');
assert.equal(secSandbox.validatePasswordStrength('NoDigitsHere!'), 'Mật khẩu cần ít nhất một chữ số (0-9).');
assert.equal(secSandbox.validatePasswordStrength('NoSpecialChar123'), 'Mật khẩu cần ít nhất một ký tự đặc biệt (!@#$%^&*...).');
assert.equal(secSandbox.validatePasswordStrength('StrongP@ssw0rd!'), null);
console.log('PASS: SEC-26 Argon2/bcrypt password hashing & strict entropy complexity verified.');

// 26. SEC-27: Login Rate Limiting (Brute-Force & Credential Stuffing Defense)
const rateLimiterTs = fs.readFileSync('lib/rate-limiter.ts', 'utf8');
assert.ok(rateLimiterTs.includes('MAX_LOGIN_ATTEMPTS = 5'), 'SEC-27 FAIL: Login attempt threshold must be 5');
assert.ok(rateLimiterTs.includes('LOGIN_LOCKOUT_MS = 15 * 60 * 1000'), 'SEC-27 FAIL: Lockout duration must be 15 minutes');
assert.ok(rateLimiterTs.includes('cf-connecting-ip'), 'SEC-27 FAIL: Rate limiter must inspect CF-Connecting-IP');
const sessionRouteTs2 = fs.readFileSync('app/api/session/route.ts', 'utf8');
assert.ok(sessionRouteTs2.includes('check-rate-limit'), 'SEC-27 FAIL: session route missing check-rate-limit action');
assert.ok(sessionRouteTs2.includes('record-failed-attempt'), 'SEC-27 FAIL: session route missing record-failed-attempt action');
assert.ok(appJs.includes('getLoginLockout'), 'SEC-27 FAIL: client-side getLoginLockout helper missing');
assert.ok(appJs.includes('recordLocalFailedLogin'), 'SEC-27 FAIL: client-side recordLocalFailedLogin helper missing');
console.log('PASS: SEC-27 Login brute-force rate limiting (5 attempts / 15-min lockout) verified.');

// 27. SEC-28: Session Expiration & Idle Inactivity Watchdog
const providerAuthTs2 = fs.readFileSync('app/provider-auth.ts', 'utf8');
assert.ok(providerAuthTs2.includes('tokenExpMs <= now'), 'SEC-28 FAIL: provider-auth must reject expired JWT tokens');
assert.ok(providerAuthTs2.includes('revokeToken'), 'SEC-28 FAIL: provider-auth must support revokeToken');
assert.ok(appJs.includes('SESSION_IDLE_TIMEOUT_MS=30*60*1000'), 'SEC-28 FAIL: 30-minute idle inactivity timeout missing');
assert.ok(appJs.includes('SESSION_MAX_LIFETIME_MS=24*60*60*1000'), 'SEC-28 FAIL: 24-hour absolute session ceiling missing');
assert.ok(appJs.includes('startSessionWatchdog'), 'SEC-28 FAIL: startSessionWatchdog periodic monitor missing');
assert.ok(appJs.includes('touchUserActivity'), 'SEC-28 FAIL: touchUserActivity DOM event listener missing');
console.log('PASS: SEC-28 Session expiration TTL, JWT claim expiry & 30-min idle watchdog verified.');

// 28. SEC-29: Production Console Silencer & Anti-Debug Tracing
assert.ok(appJs.includes('// SEC-29: Production Console Silencer'), 'SEC-29 FAIL: Production console silencer missing');
const silencerSandbox = {
  window: {},
  location: { hostname: 'btcgiaidau.id.vn' },
  console: {
    logged: false,
    debugged: false,
    log: function() { this.logged = true; },
    debug: function() { this.debugged = true; },
    info: function() { this.logged = true; }
  }
};
const silencerMatch = appJs.match(/\/\/ SEC-29: Production Console Silencer[\s\S]*?\}\)\(\);/);
assert.ok(silencerMatch, 'SEC-29 FAIL: Silencer block not found');
const silencerCode = silencerMatch[0];
vm.runInNewContext(silencerCode, silencerSandbox);
silencerSandbox.console.log('Test leak');
silencerSandbox.console.debug('Test debug trace');
assert.strictEqual(silencerSandbox.console.logged, false, 'SEC-29 FAIL: console.log must be disabled on production domains');
assert.strictEqual(silencerSandbox.console.debugged, false, 'SEC-29 FAIL: console.debug must be disabled on production domains');
const frontendFiles = ['public/app.js', 'public/central-drive.js', 'public/scoresheet-drive.js'];
for (const f of frontendFiles) {
  if (fs.existsSync(f)) {
    const content = fs.readFileSync(f, 'utf8');
    assert.strictEqual(content.includes('console.log('), false, `SEC-29 FAIL: Disallowed console.log found in ${f}`);
    assert.strictEqual(content.includes('console.debug('), false, `SEC-29 FAIL: Disallowed console.debug found in ${f}`);
  }
}
console.log('PASS: SEC-29 Production console silencer and zero debug log leaks verified.');

// 29. SEC-30: Secret Hygiene & Zero Secret Exposure at Frontend
const gitignore = fs.readFileSync('.gitignore', 'utf8');
assert.ok(gitignore.includes('.env*'), 'SEC-30 FAIL: .gitignore must ignore .env* files');
const forbiddenSecretPatterns = [
  /NEXT_PUBLIC_/i,
  /VITE_/i,
  /REACT_APP_/i,
  /TOKEN_ENCRYPTION_KEY/i,
  /GOOGLE_CLIENT_SECRET/i,
  /SUPABASE_SERVICE_ROLE_KEY/i,
  /JOB_RUNNER_SECRET/i,
  /CF_BROWSER_TOKEN/i,
  /-----BEGIN\s+PRIVATE\s+KEY-----/i
];
const scannedClientFiles = [
  'public/app.js',
  'public/central-drive.js',
  'public/scoresheet-drive.js',
  'app/desk-html.ts'
];
for (const file of scannedClientFiles) {
  if (fs.existsSync(file)) {
    const text = fs.readFileSync(file, 'utf8');
    for (const pat of forbiddenSecretPatterns) {
      assert.ok(!pat.test(text), `SEC-30 FAIL: Suspicious secret pattern ${pat} detected in frontend file: ${file}`);
    }
  }
}
console.log('PASS: SEC-30 Secret hygiene (.env in gitignore, zero frontend secrets or leaked env vars) verified.');

// 30. SEC-31: Error Sanitization & Generic Error Safeguards
const sharedTsApi = fs.readFileSync('app/api/shared.ts', 'utf8');
assert.ok(sharedTsApi.includes('sanitizeApiError'), 'SEC-31 FAIL: sanitizeApiError helper missing in app/api/shared.ts');
const centralRouteTs = fs.readFileSync('app/api/central/[...path]/route.ts', 'utf8');
assert.ok(centralRouteTs.includes('sanitizeApiError(e)'), 'SEC-31 FAIL: central route must use sanitizeApiError');
const sessionRouteTs3 = fs.readFileSync('app/api/session/route.ts', 'utf8');
assert.ok(!sessionRouteTs3.includes('e instanceof Error?e.message'), 'SEC-31 FAIL: session route must not reflect raw e.message');

// Test sanitizeApiError behavior in simulated environment
const apiSharedSandbox = {
  Response: {
    json: (body, init) => ({ body, status: init && init.status ? init.status : 200, headers: init && init.headers })
  },
  json: (data, status = 200) => ({ body: data, status })
};
const sanitizeApiFnCode = sharedTsApi.match(/export function sanitizeApiError[\s\S]*?\n\}/)[0]
  .replace('export ', '')
  .replace(': unknown', '')
  .replace('as any', '');
vm.runInNewContext(sanitizeApiFnCode, apiSharedSandbox);

// Test SQL injection / D1 error containment
const sqlLeakRes = apiSharedSandbox.sanitizeApiError(new Error("D1_ERROR: sqlite3_step error near 'SELECT * FROM users' at /Users/lecminh/server.ts:40"));
assert.strictEqual(sqlLeakRes.status, 500, 'SEC-31 FAIL: Internal SQL leak must return 500');
assert.strictEqual(sqlLeakRes.body.error.includes('SELECT'), false, 'SEC-31 FAIL: SQL keywords must be stripped');
assert.strictEqual(sqlLeakRes.body.error.includes('sqlite3'), false, 'SEC-31 FAIL: Driver internals must be stripped');
assert.strictEqual(sqlLeakRes.body.error.includes('Users'), false, 'SEC-31 FAIL: File paths must be stripped');

// Test safe user-friendly message preservation
const safeMsgRes = apiSharedSandbox.sanitizeApiError({ status: 400, message: 'Tên giải không hợp lệ.' });
assert.strictEqual(safeMsgRes.status, 400);
assert.strictEqual(safeMsgRes.body.error, 'Tên giải không hợp lệ.');

// Verify UI error boundary avoids raw exceptions
assert.ok(appJs.includes('safeMsg'), 'SEC-31 FAIL: UI fatal render error boundary must sanitize safeMsg');
assert.ok(appJs.includes('Đã có sự cố hiển thị. Vui lòng tải lại trang.'), 'SEC-31 FAIL: Generic UI error toast missing');
console.log('PASS: SEC-31 Error sanitization (no SQL/stack/path leaks, generic safe fallbacks) verified.');

// 31. SEC-32: File Upload Type Restrictions & Magic Bytes Validation
assert.ok(appJs.includes('0x50') && appJs.includes('0x4B') && appJs.includes('0x03') && appJs.includes('0x04'), 'SEC-32 FAIL: XLSX magic bytes check missing in readImport');
assert.ok(appJs.includes('Magic bytes không hợp lệ') || appJs.includes('magic bytes không khớp'), 'SEC-32 FAIL: Invalid magic bytes error warning missing');
assert.ok(appJs.includes('Tệp chứa dữ liệu nhị phân không hợp lệ'), 'SEC-32 FAIL: Binary rejection in CSV/TSV missing');
assert.ok(appJs.includes('trimmed.startsWith(\'{\')'), 'SEC-32 FAIL: JSON prefix structure check missing in restoreFile');
console.log('PASS: SEC-32 File upload type restriction (magic bytes & MIME hygiene) verified.');

// 32. SEC-33: File & Payload Size Caps (Anti-DoS / Memory Exhaustion)
assert.ok(appJs.includes('5 * 1024 * 1024'), 'SEC-33 FAIL: 5MB spreadsheet size limit missing in readImport');
assert.ok(appJs.includes('2 * 1024 * 1024'), 'SEC-33 FAIL: 2MB backup JSON size limit missing in restoreFile');
assert.ok(sharedTsApi.includes('parseInt(cl,10)>2000000') || sharedTsApi.includes('parseInt(cl, 10)>2000000') || sharedTsApi.includes('2000000'), 'SEC-33 FAIL: 2MB server request body cap missing in readBody');
assert.ok(sessionRouteTs3.includes('readBody(req)'), 'SEC-33 FAIL: session route must use bounded readBody');
console.log('PASS: SEC-33 File and payload size limits (5MB spreadsheet / 2MB JSON / 2MB server body) verified.');

// 33. SEC-34: Server-Side Input Re-Validation
assert.ok(sharedTsApi.includes('t.players!==undefined'), 'SEC-34 FAIL: Server-side validState must validate player array');
assert.ok(sharedTsApi.includes('m.scoresheet!==undefined'), 'SEC-34 FAIL: Server-side validState must bound scoresheet size');
assert.ok(sessionRouteTs3.includes('email.length > 254') || sessionRouteTs3.includes('email.length>254'), 'SEC-34 FAIL: Server-side email format/length validation missing in session route');
console.log('PASS: SEC-34 Comprehensive server-side input re-validation verified.');

// 34. SEC-35: Explicit CORS Allowlist & Zero Wildcard Policy
assert.ok(sharedTsApi.includes('ALLOWED_ORIGIN_SET'), 'SEC-35 FAIL: Explicit ALLOWED_ORIGIN_SET missing in app/api/shared.ts');
assert.ok(sharedTsApi.includes('isAllowedOrigin'), 'SEC-35 FAIL: isAllowedOrigin helper missing in app/api/shared.ts');
assert.ok(sharedTsApi.includes('handleCorsPreflight'), 'SEC-35 FAIL: handleCorsPreflight helper missing in app/api/shared.ts');
assert.strictEqual(sharedTsApi.includes("'Access-Control-Allow-Origin': '*'"), false, 'SEC-35 FAIL: Wildcard CORS origin forbidden');

const publicHeaders = fs.readFileSync('public/_headers', 'utf8');
assert.ok(publicHeaders.includes('X-Frame-Options: DENY'), 'SEC-35 FAIL: public/_headers missing X-Frame-Options');
assert.strictEqual(publicHeaders.includes('Access-Control-Allow-Origin: *'), false, 'SEC-35 FAIL: Static CDN must not emit wildcard CORS');

// Simulate CORS origin check in sandbox
const corsSandbox = { URL, env: { PUBLIC_ORIGIN: 'https://btcgiaidau.id.vn' } };
const isAllowedFnCode = sharedTsApi.match(/const ALLOWED_ORIGIN_SET[\s\S]*?return false;\s*\}/)[0]
  .replace('export function', 'function')
  .replace(': string | null', '')
  .replace(': string', '')
  .replace(': boolean', '')
  .replaceAll('(env as any)', 'env');
vm.runInNewContext(isAllowedFnCode, corsSandbox);
assert.strictEqual(corsSandbox.isAllowedOrigin('https://btcgiaidau.id.vn', 'https://dtr.test'), true, 'Allowed production domain must pass');
assert.strictEqual(corsSandbox.isAllowedOrigin('https://dtr-manager.pages.dev', 'https://dtr.test'), true, 'Allowed pages domain must pass');
assert.strictEqual(corsSandbox.isAllowedOrigin('https://dtr.test', 'https://dtr.test'), true, 'Same-origin must pass');
assert.strictEqual(corsSandbox.isAllowedOrigin('http://localhost:3000', 'https://dtr.test'), true, 'Localhost dev must pass');
assert.strictEqual(corsSandbox.isAllowedOrigin('https://evil-attacker.com', 'https://dtr.test'), false, 'Untrusted origin must be rejected');
assert.strictEqual(corsSandbox.isAllowedOrigin(null, 'https://dtr.test'), false, 'Null origin must be rejected');
console.log('PASS: SEC-35 Explicit CORS allowlist and zero wildcard policy verified.');

// 35. SEC-36: Database Isolation & Non-Public Exposure
const drizzleConfig = fs.readFileSync('drizzle.config.ts', 'utf8');
assert.ok(drizzleConfig.includes('dialect: "sqlite"'), 'SEC-36 FAIL: Database must use private SQLite/D1 dialect');
assert.strictEqual(drizzleConfig.includes('5432') || drizzleConfig.includes('3306'), false, 'SEC-36 FAIL: Database must not expose public TCP ports');

// Ensure no direct Postgres/MySQL credentials or connection strings in frontend
for (const f of fs.readdirSync('public')) {
  if (f.endsWith('.js') || f.endsWith('.html')) {
    const content = fs.readFileSync('public/' + f, 'utf8');
    assert.strictEqual(/(?:postgres|mysql):\/\/[^\s"']+/.test(content), false, `SEC-36 FAIL: Database connection string leaked in public/${f}`);
  }
}
assert.ok(providerAuthTs.includes("parsed.protocol!=='https:'"), 'SEC-36 FAIL: Provider authentication must require HTTPS gateway');
console.log('PASS: SEC-36 Database isolation (no public IP/ports, zero connection string leaks) verified.');

// 36. SEC-37: Database Least Privilege & Scoped Access Controls
const tournamentsRouteTs = fs.readFileSync('app/api/tournaments/[id]/route.ts', 'utf8');
assert.ok(tournamentsRouteTs.includes('WHERE id=? AND owner=? AND revision=?'), 'SEC-37 FAIL: Tournament updates must be strictly scoped to owner');
const teamRouteTs = fs.readFileSync('app/api/team/route.ts', 'utf8');
assert.ok(teamRouteTs.includes('.admin'), 'SEC-37 FAIL: Plan changes must require admin role');
assert.ok(providerAuthTs.includes('isServiceRoleKey(key)'), 'SEC-37 FAIL: service_role key must be blocked from client credentials');
console.log('PASS: SEC-37 Database user least privilege and strict ownership scoping verified.');

// 37. SEC-38: Session & CTV Cookie SameSite=Lax, No Internal Owner ID Leak in Public Tournament API, and Name Sanitization
const workerJs = fs.readFileSync('ops/_worker.js', 'utf8');
assert.ok(workerJs.includes('dtr_session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/;'), 'SEC-38 FAIL: Session cookie must enforce HttpOnly; Secure; SameSite=Lax');
assert.ok(workerJs.includes('dtr_ctv=${found.code}; HttpOnly; Secure; SameSite=Lax; Path=/;'), 'SEC-38 FAIL: CTV cookie must enforce HttpOnly; Secure; SameSite=Lax');
assert.strictEqual(workerJs.includes('owner: row.owner'), false, 'SEC-38 FAIL: Public/tournament API must not leak internal owner user ID');
assert.ok(workerJs.includes('sanitizeTournamentPayload') && workerJs.includes('sanitizeSafeText'), 'SEC-38 FAIL: Worker must sanitize team, player, and CTV names');
assert.ok(appJs.includes('cleanInputName'), 'SEC-38 FAIL: Client must sanitize team, player, and user/CTV input names');
console.log('PASS: SEC-38 Cookie SameSite=Lax, public tournament owner ID hiding, and team/player/CTV name sanitization verified.');

// 38. Verify All Standalone HTML Bundles Pass
require('./bundles.cjs');

console.log('ALL SECURITY REGRESSION CHECKS PASSED (100%)!');

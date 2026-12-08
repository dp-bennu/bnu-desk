const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const app = fs.readFileSync('public/app.js', 'utf8');
for (const [file, route] of [['index.html', null], ['DTR-Tournament-Desk.html', null], ['scoresheet.html', '/bien-ban'], ['scoreboard.html', '/bam-diem'], ['bam-diem.html', '/bam-diem'], ['chieu-diem.html', '/chieu-diem']]) {
  const html = fs.readFileSync('../' + file, 'utf8');
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
  assert.equal(scripts.length, route ? 2 : 1, file);
  assert.ok(scripts[0].includes(app), file + ' must contain the whole current app');
  scripts.forEach(script => new vm.Script(script));
  if (route) {
    const location = { hash: '' };
    vm.runInNewContext(scripts[1], { location });
    assert.equal(location.hash, route);
    location.hash = '#/bien-ban?tour=existing&match=active';
    vm.runInNewContext(scripts[1], { location });
    assert.equal(location.hash, '#/bien-ban?tour=existing&match=active');
  }
}
console.log('PASS: all standalone scripts parse; full app retained; default and existing routes preserved.');

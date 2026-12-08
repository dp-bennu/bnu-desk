const fs = require('fs');
const vm = require('vm');
const assert = require('node:assert/strict');

const nodes = new Map();
const node = s => {
  if (!nodes.has(s)) {
    nodes.set(s, {
      value: '',
      style: {},
      innerHTML: '',
      textContent: '',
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
        return { left: 100, right: 700, top: 100, bottom: 500, width: 600, height: 400 };
      },
      querySelector(selector) {
        if (selector === '.modal-close, .close') {
          return this.innerHTML.includes('modal-close') || this.innerHTML.includes('close') ? { tagName: 'BUTTON' } : null;
        }
        return null;
      },
      showModal() { this.open = true; },
      close() { this.open = false; },
      insertAdjacentHTML(pos, html) {
        if (pos === 'afterbegin') this.innerHTML = html + this.innerHTML;
        else this.innerHTML += html;
      }
    });
  }
  return nodes.get(s);
};

const location = { href: 'https://dtr.test/', origin: 'https://dtr.test', pathname: '/', hash: '' };
const ctx = vm.createContext({
  console,
  URL,
  Date,
  JSON,
  Promise,
  crypto: require('node:crypto').webcrypto,
  TextEncoder,
  TextDecoder,
  setTimeout: () => 0,
  confirm: () => true,
  location,
  history: { pushState: () => {}, replaceState: () => {} },
  localStorage: { getItem: () => null, setItem: () => {} },
  sessionStorage: { getItem: () => null },
  window: { addEventListener() {} },
  document: { querySelector: node, querySelectorAll: () => [] }
});

vm.runInContext(fs.readFileSync('public/engine.js', 'utf8'), ctx);
vm.runInContext(fs.readFileSync('public/app.js', 'utf8').replace(/bootCloud\(\);\s*$/, ''), ctx);

const run = s => vm.runInContext(s, ctx);

// Test 1: Open dialog and verify modal is opened and has close button
run("dialog('<h2>Tiêu đề thử nghiệm</h2><p>Nội dung modal</p>')");
const modal = node('#modal');
assert.equal(modal.open, true, 'Modal should be opened');
assert.match(modal.innerHTML, /modal-close/, 'Modal must have .modal-close button');
assert.match(modal.innerHTML, /onclick="closeModal\(\)"/, 'Close button must call closeModal()');
assert.match(modal.innerHTML, /type="button"/, 'Close button must have type="button"');

// Test 1b: Clicking .modal-close via event delegation closes the modal
modal.dispatchEvent('click', {
  target: {
    closest(selector) {
      return selector.includes('modal-close') ? { tagName: 'BUTTON' } : null;
    }
  }
});
assert.equal(modal.open, false, 'Clicking close button must close the modal');

// Test 2: Reopen and verify click inside modal content does NOT close the modal
run("dialog('<h2>Tiêu đề thử nghiệm</h2><p>Nội dung modal</p>')");
assert.equal(modal.open, true);
modal.dispatchEvent('click', { clientX: 250, clientY: 250, target: modal });
assert.equal(modal.open, true, 'Clicking inside the modal box must NOT close it');

// Test 3: Click outside modal (backdrop) DOES close the modal
modal.dispatchEvent('click', { clientX: 50, clientY: 50, target: modal }); // outside top-left (left: 100, top: 100)
assert.equal(modal.open, false, 'Clicking outside (on backdrop) MUST close the modal');

// Test 4: Reopen dialog and test closeModal() explicitly
run("dialog('<h2>Thử nghiệm lần 2</h2>')");
assert.equal(modal.open, true);
run("closeModal()");
assert.equal(modal.open, false, 'closeModal() should close the modal');

// Test 4b: Reopen dialog and test close() compatibility
run("dialog('<h2>Thử nghiệm lần 3</h2>')");
assert.equal(modal.open, true);
run("close()");
assert.equal(modal.open, false, 'close() should close the modal');

// Test 5: Verify resetTournament has Hủy button with closeModal()
run("cloudUser = { id: 'test', name: 'Tester' }; resetTournament()");
assert.equal(modal.open, true);
assert.match(node('#modalContent').innerHTML, /onclick="closeModal\(\)"/, 'resetTournament must contain closeModal()');
assert.match(node('#modalContent').innerHTML, /Hủy/, 'resetTournament must contain a Hủy button');
run("closeModal()");

console.log('PASS: Modal close button, backdrop click-to-close, and cancel actions verified 100%!');

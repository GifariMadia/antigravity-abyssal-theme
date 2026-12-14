'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const vm = require('vm');
const mgr = require('./manage-theme.cjs');

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function buildMockAsar(filesObj) {
  const header = { files: {} };
  const chunks = [];
  let offset = 0;

  function insert(relPath, contentBuf) {
    const parts = relPath.split('/');
    let cur = header.files;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!cur[parts[i]]) cur[parts[i]] = { files: {} };
      cur = cur[parts[i]].files;
    }
    const blockSize = 4194304;
    const blocks = [];
    for (let i = 0; i < contentBuf.length; i += blockSize) {
      blocks.push(sha(contentBuf.subarray(i, i + blockSize)));
    }
    cur[parts[parts.length - 1]] = {
      size: contentBuf.length,
      offset: String(offset),
      integrity: { algorithm: 'SHA256', hash: sha(contentBuf), blockSize, blocks }
    };
    offset += contentBuf.length;
    chunks.push(contentBuf);
  }

  for (const [k, v] of Object.entries(filesObj)) {
    insert(k, Buffer.from(v, 'utf8'));
  }

  const json = Buffer.from(JSON.stringify(header), 'utf8');
  const padded = Math.ceil((4 + json.length) / 4) * 4;
  const head = Buffer.alloc(4 + padded);
  head.writeUInt32LE(padded, 0);
  head.writeUInt32LE(json.length, 4);
  json.copy(head, 8);

  const sizeBuf = Buffer.alloc(8);
  sizeBuf.writeUInt32LE(4, 0);
  sizeBuf.writeUInt32LE(head.length, 4);
  return Buffer.concat([sizeBuf, head, ...chunks]);
}

console.log('1. Security audit of theme-preload.js...');
const preloadSrc = fs.readFileSync(path.join(__dirname, 'theme-preload.js'), 'utf8');
const forbidden = [
  /\bfetch\s*\(/,
  /\bXMLHttpRequest\b/,
  /\bWebSocket\b/,
  /https?:\/\//i,
  /\beval\s*\(/,
  /\bnew\s+Function\b/,
  /\bchild_process\b/,
  /\brequire\s*\(/,
  /\bipcRenderer\b/,
  /\bipcMain\b/,
  /\bcsc\.exe\b/i,
  /\bschtasks\b/i
];
for (const re of forbidden) {
  assert.strictEqual(re.test(preloadSrc), false, `Forbidden pattern matched in theme-preload.js: ${re}`);
}
console.log('   OK: zero network, zero eval, zero OS/IPC calls.');

console.log('2. Presets & payload compilation check...');
const cfg = mgr.loadPresetsConfig(__dirname);
assert.ok(cfg.presets.length >= 3, 'Expected at least 3 presets');
const payload = mgr.buildPreloadPayload(__dirname);
new vm.Script(`(function(){ ${payload} })`, { filename: 'theme-preload.js' });
console.log(`   OK: ${cfg.presets.length} presets validated and payload compiles cleanly.`);

console.log('3. Mock ASAR lifecycle test (status -> verify -> install -> reinstall -> restore)...');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-abyssal-test-'));
try {
  const resDir = path.join(tmpDir, 'resources');
  fs.mkdirSync(resDir, { recursive: true });
  const asarPath = path.join(resDir, 'app.asar');
  const exePath = path.join(tmpDir, 'Antigravity.exe');

  // Mock Electron executable with Fuse 4 (EnableEmbeddedAsarIntegrityValidation) = '0' (OFF)
  const fuseSentinel = Buffer.from('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX');
  fs.writeFileSync(exePath, Buffer.concat([Buffer.from('MZ'), fuseSentinel, Buffer.from([1, 6]), Buffer.from('000000')]));

  const origMain = 'console.log("original main.js untouched");\n';
  const origUtils = 'const baseWin = new electron_1.BaseWindow({ backgroundColor: curtainColor });\n';
  const origPreload = 'const electronNativeAPI = { setTitleBarOverlay: async () => {} };\n';
  const origAsar = buildMockAsar({
    'package.json': JSON.stringify({ productName: 'Antigravity', version: '2.29.0', main: 'dist/main.js' }),
    'dist/main.js': origMain,
    'dist/utils.js': origUtils,
    'dist/preload.js': origPreload
  });
  fs.writeFileSync(asarPath, origAsar);
  const origHash = sha(origAsar);

  // status & verify must NOT modify app.asar
  mgr.runCli(['node', 'manage-theme.cjs', 'status', asarPath], __dirname);
  mgr.runCli(['node', 'manage-theme.cjs', 'verify', asarPath], __dirname);
  assert.strictEqual(sha(fs.readFileSync(asarPath)), origHash, 'verify must not modify app.asar');

  // install
  mgr.runCli(['node', 'manage-theme.cjs', 'install', asarPath], __dirname);
  const patchedBytes = fs.readFileSync(asarPath);
  assert.notStrictEqual(sha(patchedBytes), origHash, 'install must patch app.asar');
  assert.ok(fs.existsSync(asarPath + '.abyssal-theme.backup'), 'backup must exist');
  assert.ok(fs.existsSync(asarPath + '.abyssal-theme.json'), 'receipt must exist');

  // Verify dist/main.js & dist/utils.js are byte-for-byte untouched
  assert.strictEqual(mgr.readPackedText(patchedBytes, 'dist/main.js'), origMain, 'dist/main.js MUST remain untouched');
  assert.strictEqual(mgr.readPackedText(patchedBytes, 'dist/utils.js'), origUtils, 'dist/utils.js MUST remain untouched');
  const patchedPreload = mgr.readPackedText(patchedBytes, 'dist/preload.js');
  assert.ok(patchedPreload.includes(mgr.MARKER), 'dist/preload.js must include marker');
  assert.ok(patchedPreload.includes('abyssal-pelagic'), 'dist/preload.js must include baked presets');

  // Re-install must be idempotent
  const patchedHash = sha(patchedBytes);
  mgr.runCli(['node', 'manage-theme.cjs', 'install', asarPath], __dirname);
  assert.strictEqual(sha(fs.readFileSync(asarPath)), patchedHash, 'reinstall must be idempotent');

  // Restore must return byte-for-byte original app.asar
  mgr.runCli(['node', 'manage-theme.cjs', 'restore', asarPath], __dirname);
  assert.strictEqual(sha(fs.readFileSync(asarPath)), origHash, 'restore must match original SHA-256');

  // Fuse ON refusal test
  fs.writeFileSync(exePath, Buffer.concat([Buffer.from('MZ'), fuseSentinel, Buffer.from([1, 6]), Buffer.from('000010')]));
  const reportFuseOn = mgr.inspectArchive(origAsar, payload, tmpDir);
  assert.ok(reportFuseOn.errors.some((e) => /fuse/i.test(e)), 'Must refuse when Electron ASAR integrity fuse is ON');

  console.log('   OK: Full lifecycle + byte-for-byte main.js/utils.js preservation + Fuse-ON refusal passed!');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
console.log('\nALL TESTS PASSED!');

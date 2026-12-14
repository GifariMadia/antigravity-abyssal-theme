/* Abyssal Pelagic Theme Manager — Preload-Only, 100% Offline, Zero Dependencies
 * Usage: node manage-theme.cjs install|restore|uninstall|status|verify [app-or-asar-path]
 *
 * Security guarantees:
 * - Patches ONLY dist/preload.js inside app.asar (dist/main.js & dist/utils.js are NEVER modified).
 * - Zero network requests, zero auto-update, zero native executables, zero background watchers.
 * - Mandatory SHA-256 verified backup & atomic restore.
 */
'use strict';

if (Number(String(process.versions.node || '0').split('.')[0]) < 18) {
  console.error(`Error: Diperlukan Node.js 18 atau lebih baru (terdeteksi ${process.version}).`);
  process.exit(1);
}

if (process.versions && process.versions.electron) process.noAsar = true;

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const vm = require('vm');
const os = require('os');

const MARKER = '// BEGIN LOCAL ABYSSAL THEME';
const OTHER_MOD_MARKERS = ['// BEGIN LOCAL ASCII WALLPAPERS'];
const BACKUP_EXT = '.abyssal-theme.backup';
const RECEIPT_EXT = '.abyssal-theme.json';
const THEME_VERSION = '1.0.0';

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function isFile(p) {
  try {
    return fs.existsSync(p) && fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function resolveArchive(customArg) {
  const custom = customArg || process.argv[3] || process.env.ANTIGRAVITY_ASAR || process.env.ANTIGRAVITY_APP_PATH;
  if (custom) {
    const p = path.resolve(custom);
    if (isFile(p)) return p;
    const nested = [
      path.join(p, 'Contents', 'Resources', 'app.asar'),
      path.join(p, 'resources', 'app.asar'),
      path.join(p, 'app.asar')
    ].find(isFile);
    if (nested) return nested;
    try {
      if (fs.existsSync(p) && fs.statSync(p).isDirectory()) return path.join(p, 'app.asar');
    } catch {}
    return p;
  }

  const candidates = process.platform === 'win32'
    ? [
        ...(process.env.LOCALAPPDATA ? [
          path.join(process.env.LOCALAPPDATA, 'Programs', 'antigravity', 'resources', 'app.asar'),
          path.join(process.env.LOCALAPPDATA, 'Programs', 'Antigravity', 'resources', 'app.asar')
        ] : []),
        ...(process.env.ProgramFiles ? [
          path.join(process.env.ProgramFiles, 'Antigravity', 'resources', 'app.asar'),
          path.join(process.env.ProgramFiles, 'antigravity', 'resources', 'app.asar')
        ] : [])
      ]
    : process.platform === 'linux'
    ? [
        '/opt/Antigravity/resources/app.asar',
        '/opt/antigravity/resources/app.asar',
        '/usr/lib/antigravity/resources/app.asar',
        '/usr/lib/Antigravity/resources/app.asar',
        path.join(os.homedir(), '.local', 'share', 'antigravity', 'resources', 'app.asar'),
        path.join(os.homedir(), '.local', 'share', 'Antigravity', 'resources', 'app.asar')
      ]
    : process.platform === 'darwin'
    ? [
        '/Applications/Antigravity.app/Contents/Resources/app.asar',
        path.join(os.homedir(), 'Applications', 'Antigravity.app', 'Contents', 'Resources', 'app.asar')
      ]
    : [];

  return candidates.find(fs.existsSync) || candidates[0] || '';
}

function appDirOf(archivePath) {
  return path.dirname(path.dirname(archivePath || ''));
}

// --- ASAR Parser & Repacker (Zero external packages) ---
function parseAsar(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 16 || bytes.readUInt32LE(0) !== 4) {
    throw Error('Format file app.asar tidak valid.');
  }
  const dataStart = 8 + bytes.readUInt32LE(4);
  const headerLen = bytes.readUInt32LE(12);
  if (dataStart < 16 || dataStart > bytes.length || 16 + headerLen > dataStart) {
    throw Error('Header app.asar rusak atau tidak valid.');
  }
  const header = JSON.parse(bytes.subarray(16, 16 + headerLen).toString('utf8'));
  return { header, dataStart };
}

function listEntries(header) {
  const map = new Map();
  (function walk(tree, prefix) {
    for (const [name, item] of Object.entries(tree.files || {})) {
      const p = prefix ? `${prefix}/${name}` : name;
      if (item.files) walk(item, p);
      else map.set(p, item);
    }
  })(header, '');
  return map;
}

function readPackedText(bytes, relPath) {
  const { header, dataStart } = parseAsar(bytes);
  const item = listEntries(header).get(relPath);
  if (!item || item.unpacked || item.link) return null;
  const off = Number(item.offset);
  const size = Number(item.size);
  if (!Number.isFinite(off) || !Number.isFinite(size) || off < 0 || size < 0 || dataStart + off + size > bytes.length) {
    throw Error('Offset entry app.asar tidak valid.');
  }
  return bytes.subarray(dataStart + off, dataStart + off + size).toString('utf8');
}

// Electron fuse check: Fuse 4 is EnableEmbeddedAsarIntegrityValidation.
const FUSE_SENTINEL = Buffer.from('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX');

function scanFuseWire(buf, limit = buf.length, state = { seenOff: false, seenUnknown: false }) {
  let pos = 0;
  while ((pos = buf.indexOf(FUSE_SENTINEL, pos)) >= 0 && pos < limit) {
    const w = pos + FUSE_SENTINEL.length;
    pos++;
    if (w + 2 > buf.length || buf[w] !== 1) {
      state.seenUnknown = true;
      continue;
    }
    const len = buf[w + 1];
    if (len <= 4 || w + 2 + len > buf.length) {
      state.seenUnknown = true;
      continue;
    }
    const flag = buf.subarray(w + 2, w + 2 + len).toString('latin1')[4];
    if (flag === '1') return 'on';
    if (flag === '0') state.seenOff = true;
    else state.seenUnknown = true;
  }
  return null;
}

function checkAsarIntegrityFuse(targetDir) {
  const exe = process.platform === 'win32'
    ? path.join(targetDir, 'Antigravity.exe')
    : process.platform === 'darwin'
    ? path.join(targetDir, 'Frameworks', 'Electron Framework.framework', 'Electron Framework')
    : [path.join(targetDir, 'antigravity'), path.join(targetDir, 'Antigravity')].find(fs.existsSync) || path.join(targetDir, 'antigravity');

  if (!fs.existsSync(exe)) return 'unknown';
  const state = { seenOff: false, seenUnknown: false };
  let fd;
  try {
    fd = fs.openSync(exe, 'r');
    const CHUNK = 4 * 1024 * 1024;
    const TAIL = 512;
    const buf = Buffer.allocUnsafe(CHUNK + TAIL);
    let pos = 0;
    for (;;) {
      const n = fs.readSync(fd, buf, 0, buf.length, pos);
      if (n <= 0) break;
      const eof = n < buf.length;
      const limit = eof ? n : n - TAIL;
      const hit = scanFuseWire(buf.subarray(0, n), limit, state);
      if (hit === 'on') return 'on';
      if (eof) break;
      pos += limit;
    }
    return !state.seenUnknown && state.seenOff ? 'off' : 'unknown';
  } catch {
    return 'unknown';
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch {}
    }
  }
}

function isSignedMacBundle(archive) {
  if (process.platform !== 'darwin') return false;
  const resources = path.dirname(archive);
  const contents = path.dirname(resources);
  const bundle = path.dirname(contents);
  if (path.basename(archive) !== 'app.asar' || path.basename(resources) !== 'Resources' || path.basename(contents) !== 'Contents' || !bundle.endsWith('.app')) {
    return false;
  }
  return isFile(path.join(contents, '_CodeSignature', 'CodeResources'));
}

// --- Preset Loader & Validator ---
function loadPresetsConfig(baseDir = __dirname) {
  const presetsPath = path.join(baseDir, 'presets.json');
  if (!isFile(presetsPath)) {
    throw Error('File presets.json tidak ditemukan di ' + presetsPath);
  }
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(presetsPath, 'utf8'));
  } catch (e) {
    throw Error('Format JSON di presets.json tidak valid: ' + e.message);
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.presets) || parsed.presets.length === 0) {
    throw Error('presets.json harus memiliki array "presets" minimal 1 tema.');
  }
  const seenIds = new Set();
  for (const p of parsed.presets) {
    if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !/^[a-z0-9_-]{1,40}$/i.test(p.id)) {
      throw Error('Setiap preset wajib punya "id" alfanumerik (contoh: "abyssal-pelagic").');
    }
    if (seenIds.has(p.id)) {
      throw Error('Duplicate preset id di presets.json: ' + p.id);
    }
    seenIds.add(p.id);
    if (!p.colors || typeof p.colors !== 'object' || !p.colors.background || !p.colors.primary) {
      throw Error(`Preset "${p.id}" wajib memiliki colors.background dan colors.primary.`);
    }
  }
  return parsed;
}

function buildPreloadPayload(baseDir = __dirname) {
  const config = loadPresetsConfig(baseDir);
  const scriptPath = path.join(baseDir, 'theme-preload.js');
  if (!isFile(scriptPath)) {
    throw Error('File theme-preload.js tidak ditemukan di ' + scriptPath);
  }
  const runtimeSrc = fs.readFileSync(scriptPath, 'utf8');
  return `globalThis.__AGY_ABYSSAL_CONFIG=${JSON.stringify(config)};\n${runtimeSrc}`;
}

function compilesAsCommonJs(source, filename) {
  try {
    new vm.Script(`(function (exports, require, module, __filename, __dirname) {\n${source}\n})`, { filename });
    return true;
  } catch {
    return false;
  }
}

function inspectArchive(originalBytes, preloadPayload, targetDir) {
  const errors = [];
  const warnings = [];

  let pkg = {};
  try {
    pkg = JSON.parse(readPackedText(originalBytes, 'package.json') || '{}');
  } catch {}

  const preload = readPackedText(originalBytes, 'dist/preload.js');
  if (pkg.productName !== 'Antigravity') {
    errors.push('package.json bukan milik aplikasi Antigravity.');
  }
  if (pkg.main !== 'dist/main.js') {
    errors.push('Entry point aplikasi bukan dist/main.js.');
  }
  if (preload === null) {
    errors.push('dist/preload.js tidak ditemukan di dalam app.asar.');
  }
  if (preload && preload.includes(MARKER)) {
    errors.push('app.asar sudah mengandung tema ini tanpa backup/receipt yang cocok. Kembalikan app.asar asli dulu.');
  }
  for (const other of OTHER_MOD_MARKERS) {
    if (preload && preload.includes(other)) {
      errors.push('app.asar sudah dipatch oleh mod lain (' + other + '). Uninstall mod tersebut terlebih dahulu.');
    }
  }
  if (preload !== null && !compilesAsCommonJs(`${preload}\n\n${MARKER}\n;\n${preloadPayload}`, 'dist/preload.js')) {
    errors.push('Hasil patch dist/preload.js gagal tes kompilasi JavaScript (vm.Script).');
  }

  const fuse = checkAsarIntegrityFuse(targetDir);
  if (fuse === 'on') {
    errors.push('Electron ASAR integrity validation (fuse) aktif pada build ini; patching dibatalkan demi keamanan.');
  } else if (fuse === 'unknown') {
    warnings.push('Status Electron fuse tidak terbaca dari binary aplikasi.');
  }

  if (preload !== null && !preload.includes('electronNativeAPI')) {
    warnings.push('electronNativeAPI tidak ditemukan di preload; warna title bar Windows akan tetap bawaan.');
  }

  return {
    version: pkg.version || 'unknown',
    errors,
    warnings
  };
}

// Repack ASAR modifying ONLY dist/preload.js (all other files copied byte-for-byte)
function repackPreloadOnly(originalBytes, preloadPayload) {
  const { header, dataStart } = parseAsar(originalBytes);
  const chunks = [];
  let offset = 0;

  function walk(tree, prefix = '') {
    for (const [name, item] of Object.entries(tree.files || {})) {
      const p = prefix ? `${prefix}/${name}` : name;
      if (item.files) {
        walk(item, p);
        continue;
      }
      if (item.unpacked || item.link) continue;

      const off = Number(item.offset);
      const sz = Number(item.size);
      if (!Number.isFinite(off) || !Number.isFinite(sz) || off < 0 || sz < 0 || dataStart + off + sz > originalBytes.length) {
        throw Error('Format app.asar tidak valid saat repack.');
      }

      let content = originalBytes.subarray(dataStart + off, dataStart + off + sz);
      if (p === 'dist/preload.js') {
        content = Buffer.concat([
          content,
          Buffer.from(`\n\n${MARKER}\n;\n`, 'utf8'),
          Buffer.from(preloadPayload, 'utf8')
        ]);
        const blockSize = item.integrity?.blockSize || 4194304;
        const blocks = [];
        for (let i = 0; i < content.length; i += blockSize) {
          blocks.push(sha256(content.subarray(i, i + blockSize)));
        }
        item.integrity = {
          algorithm: 'SHA256',
          hash: sha256(content),
          blockSize,
          blocks
        };
      }

      item.offset = String(offset);
      item.size = content.length;
      offset += content.length;
      chunks.push(content);
    }
  }

  walk(header);

  const json = Buffer.from(JSON.stringify(header), 'utf8');
  const padded = Math.ceil((4 + json.length) / 4) * 4;
  const head = Buffer.alloc(4 + padded);
  head.writeUInt32LE(padded, 0);
  head.writeUInt32LE(json.length, 4);
  json.copy(head, 8);

  const sizeBuf = Buffer.alloc(8);
  sizeBuf.writeUInt32LE(4, 0);
  sizeBuf.writeUInt32LE(head.length, 4);

  const output = Buffer.concat([sizeBuf, head, ...chunks]);

  // Verify every packed file & integrity hash in the rebuilt archive
  const decoded = parseAsar(output);
  (function verify(tree) {
    for (const item of Object.values(tree.files || {})) {
      if (item.files) {
        verify(item);
        continue;
      }
      if (item.unpacked || item.link) continue;
      const off = Number(item.offset);
      const data = output.subarray(decoded.dataStart + off, decoded.dataStart + off + item.size);
      if (data.length !== item.size) throw Error('Verifikasi ukuran file hasil repack gagal.');
      if (item.integrity) {
        if (sha256(data) !== item.integrity.hash) throw Error('Verifikasi SHA-256 hasil repack gagal.');
        if (Array.isArray(item.integrity.blocks)) {
          const bs = item.integrity.blockSize || 4194304;
          if (data.length > 0 && Math.ceil(data.length / bs) !== item.integrity.blocks.length) {
            throw Error('Verifikasi jumlah blok hasil repack gagal.');
          }
          for (let i = 0, bi = 0; i < data.length; i += bs, bi++) {
            if (sha256(data.subarray(i, i + bs)) !== item.integrity.blocks[bi]) {
              throw Error('Verifikasi SHA-256 blok hasil repack gagal.');
            }
          }
        }
      }
    }
  })(decoded.header);

  return output;
}

function permissionError(filePath) {
  if (process.platform === 'win32') {
    return Error(`Izin ditolak saat menulis ke ${filePath}. Tutup Antigravity sepenuhnya atau jalankan sebagai Administrator.`);
  }
  return Error(`Izin ditolak saat menulis ke ${filePath}. Jalankan ulang dengan sudo.`);
}

function writeAtomic(targetPath, data) {
  const tmp = `${targetPath}.tmp.${process.pid}.${Date.now()}`;
  try {
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, targetPath);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch {}
    if (e.code === 'EBUSY') {
      throw Error('File app.asar sedang dipakai. Tutup Antigravity sepenuhnya (termasuk ikon system tray) lalu coba lagi.');
    }
    if (['EACCES', 'EPERM'].includes(e.code)) throw permissionError(targetPath);
    throw e;
  }
}

function readReceipt(receiptPath, backupPath) {
  if (!fs.existsSync(receiptPath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(receiptPath, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error('invalid');
    return parsed;
  } catch {
    throw Error(`File receipt rusak di ${receiptPath}. Hapus receipt atau restore manual dari ${backupPath}.`);
  }
}

function runCli(argv = process.argv, baseDir = __dirname) {
  let action = argv[2];
  if (action === 'uninstall') action = 'restore';
  if (!['install', 'restore', 'verify', 'status'].includes(action)) {
    throw Error('Gunakan: node manage-theme.cjs install | restore | status | verify [path-antigravity]');
  }

  const archive = resolveArchive(argv[3]);
  if (!archive || !isFile(archive)) {
    throw Error(`File app.asar Antigravity tidak ditemukan di: ${archive || '(tidak terdeteksi)'}`);
  }
  if (action === 'install' && isSignedMacBundle(archive)) {
    throw Error('Instalasi pada build macOS bertanda tangan (signed) diblokir agar tidak merusak code signature.');
  }

  const appDir = appDirOf(archive);
  const backupPath = archive + BACKUP_EXT;
  const receiptPath = archive + RECEIPT_EXT;
  const currentBytes = fs.readFileSync(archive);
  const currentHash = sha256(currentBytes);
  const receipt = readReceipt(receiptPath, backupPath);

  if (action === 'restore') {
    if (!receipt || !isFile(backupPath)) {
      throw Error('Backup tema tidak ditemukan. Tidak ada perubahan yang dilakukan.');
    }
    if (currentHash === receipt.original) {
      console.log('Antigravity sudah dalam kondisi asli (original).');
      return;
    }
    if (currentHash !== receipt.patched) {
      throw Error('app.asar telah berubah sejak pemasangan (kemungkinan karena update Antigravity). Restore dibatalkan agar tidak menimpa versi terbaru.');
    }
    const backupBytes = fs.readFileSync(backupPath);
    if (sha256(backupBytes) !== receipt.original) {
      throw Error('Checksum SHA-256 file backup tidak cocok! Restore dibatalkan demi keamanan.');
    }
    writeAtomic(archive, backupBytes);
    console.log(`Berhasil mengembalikan Antigravity ${receipt.version || ''} ke kondisi asli!`);
    console.log('Buka ulang Antigravity untuk melihat tampilan bawaan.');
    return;
  }

  // Determine clean original archive (from verified backup if already installed)
  let originalBytes = currentBytes;
  let state = 'belum terpasang';
  if (receipt && currentHash === receipt.patched) {
    if (!isFile(backupPath)) {
      throw Error('Tema terpasang tetapi file backup hilang. Reinstall Antigravity untuk mendapatkan salinan bersih.');
    }
    originalBytes = fs.readFileSync(backupPath);
    if (sha256(originalBytes) !== receipt.original) {
      throw Error('Checksum SHA-256 file backup tidak cocok dengan receipt.');
    }
    state = 'terpasang';
  } else if (receipt && currentHash !== receipt.original) {
    state = 'terhapus oleh update Antigravity';
  }

  const config = loadPresetsConfig(baseDir);
  const preloadPayload = buildPreloadPayload(baseDir);
  const report = inspectArchive(originalBytes, preloadPayload, appDir);

  for (const w of report.warnings) {
    console.warn('Catatan: ' + w);
  }

  if (action === 'status') {
    console.log(`Antigravity versi : ${report.version}`);
    console.log(`Lokasi app.asar   : ${archive}`);
    console.log(`Status tema       : ${state}${receipt ? ` (terakhir dipasang ${receipt.installedAt})` : ''}`);
    console.log(`Preset tersedia   : ${config.presets.map((p) => p.id).join(', ')} (default: ${config.defaultPreset})`);
    console.log(report.errors.length ? 'Tidak dapat dipasang:\n - ' + report.errors.join('\n - ') : 'Siap dipasang (preload-only, dist/main.js tidak disentuh).');
    return;
  }

  if (report.errors.length) {
    throw Error(`Tidak dapat memasang tema pada Antigravity ${report.version}:\n - ${report.errors.join('\n - ')}`);
  }

  const patchedBytes = repackPreloadOnly(originalBytes, preloadPayload);
  const patchedHash = sha256(patchedBytes);

  if (action === 'verify') {
    console.log(`OK: Dry-run repack Antigravity ${report.version} berhasil diverifikasi.`);
    console.log(`- Preset valid    : ${config.presets.length} (${config.presets.map((p) => p.id).join(', ')})`);
    console.log('- File diubah     : HANYA dist/preload.js (dist/main.js & dist/utils.js utuh 100%)');
    console.log('- Perubahan disk  : Tidak ada (mode verify)');
    return;
  }

  if (currentHash === patchedHash) {
    console.log(`Tema versi terbaru dengan presets.json saat ini sudah terpasang di Antigravity ${report.version}.`);
    return;
  }

  // Atomic backup + swap + receipt with full rollback on error
  let createdBackup = false;
  let archivedOldBackup = '';
  let swapped = false;
  try {
    if (isFile(backupPath) && sha256(fs.readFileSync(backupPath)) !== sha256(originalBytes)) {
      const archived = `${backupPath}.${receipt?.version || 'prev'}-${Date.now()}`;
      fs.renameSync(backupPath, archived);
      archivedOldBackup = archived;
    }
    if (!isFile(backupPath)) {
      fs.writeFileSync(backupPath, originalBytes, { flag: 'wx' });
      createdBackup = true;
    }

    const nextReceipt = {
      version: report.version,
      themeVersion: THEME_VERSION,
      presets: config.presets.map((p) => p.id),
      original: sha256(originalBytes),
      patched: patchedHash,
      installedAt: new Date().toISOString(),
      backup: backupPath
    };

    writeAtomic(archive, patchedBytes);
    swapped = true;
    writeAtomic(receiptPath, JSON.stringify(nextReceipt, null, 2));

    if (archivedOldBackup) {
      console.log('Backup versi Antigravity sebelumnya disimpan di: ' + archivedOldBackup);
    }
    console.log(`Berhasil memasang Abyssal Pelagic Theme pada Antigravity ${report.version}!`);
    console.log(`- Preset termuat : ${config.presets.map((p) => p.name).join(', ')}`);
    console.log(`- Backup asli    : ${backupPath}`);
    console.log('- Shortcut       : Tekan Alt+Shift+T di dalam Antigravity untuk On/Off tema.');
  } catch (e) {
    if (swapped) {
      try { writeAtomic(archive, originalBytes); } catch {}
    }
    if (createdBackup) {
      try { fs.unlinkSync(backupPath); } catch {}
    }
    if (archivedOldBackup) {
      try { fs.renameSync(archivedOldBackup, backupPath); } catch {}
    }
    throw e;
  }
}

if (require.main === module) {
  try {
    runCli();
  } catch (e) {
    console.error('Error:', e.message);
    process.exitCode = 1;
  }
}

module.exports = {
  MARKER,
  resolveArchive,
  parseAsar,
  readPackedText,
  loadPresetsConfig,
  buildPreloadPayload,
  inspectArchive,
  repackPreloadOnly,
  runCli,
  sha256
};

#!/usr/bin/env node
// mps-install: install a PixelMug Studio project's device code on your mug for keeps,
// without a cloud server. An unofficial on-ramp: see INSTALLING.md beside this folder.
//
//   node mps-install.mjs <project folder> --mps-id <id> [--no-autostart]
//
// It does what Studio's cloud deployment does for the device side, in three steps:
//
//   1. pack    mpy/ into <name>-<version>.mps, as Studio packs it (an uncompressed zip,
//              everything under one <name>-<version>/ folder, mps.json checked first)
//   2. upload  it to Jeejio under your MPS id (MPS_UPLOAD_TOKEN: the upload token
//              /newMPS gave you)
//   3. install it: as your Bot (BOT_TOKEN), it asks the mug to install that version
//              (talMpyExecOneScript with your MPS id) and turns on auto-start
//              (talEnableMPSAutoStart), so the app comes back after a power cycle.
//              Send any message to your Bot in the chat where the mug is bound, so the
//              tool knows which chat and mug.
//
// Environment: MPS_UPLOAD_TOKEN (for upload), BOT_TOKEN (for install), and optionally
// BOT_API_BASE_URL. Options: --pack-only (just write the .mps file), --upload-only,
// --install-only, --no-autostart, --chat-file <file> (a JSON file with {"chat": {...}},
// instead of waiting for a message), --out <folder> (where --pack-only writes).
//
// Stop your Bot first (in Studio: Stop agent) while installing: two programs answering
// as the same Bot take each other's replies. Afterwards run the Bot as before, but with
// Studio's "Run device code automatically on start" off, or Studio replaces the
// installed app with its debug upload. A Studio debug run can't install anything
// itself: Studio redirects every talMpyExecOneScript to its own upload, whatever the id.
//
// Needs Node 18 or newer, and @jeejio-bubble/bot installed in the project (npm install).
// MIT licence, like the rest of this repository.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const UPLOAD_URL = 'https://us.jeejio.com/im/openApi/mps/file';   // what Studio 0.1.4 uses
const ACCEPTED = { 260: 'accepted', 261: 'accepted', 262: 'accepted', 263: 'accepted', 264: 'already running',
  265: 'accepted' };

const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const opt = (f) => (args.indexOf(f) >= 0 ? args[args.indexOf(f) + 1] : undefined);
const VALUED = new Set(['--mps-id', '--chat-file', '--out']);       // options that take a value
const positional = args.filter((a, i) => !a.startsWith('--') && !VALUED.has(args[i - 1]));
const project = positional[0];
const mpsId = opt('--mps-id');
const log = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);
const die = (msg) => { console.error(`mps-install: ${msg}`); process.exit(1); };

if (!project || (!mpsId && !has('--pack-only'))) {
  die('usage: node mps-install.mjs <project folder> --mps-id <id> [--pack-only | --upload-only | --install-only] [--no-autostart]');
}
const mpy = path.join(path.resolve(project), 'mpy');
if (!fs.existsSync(path.join(mpy, '__main__.py'))) die(`no mpy/__main__.py in ${project}`);

// ---- 1. pack, as Studio does (src/mps-package.mjs)

function metadata() {
  const meta = JSON.parse(fs.readFileSync(path.join(mpy, 'mps.json'), 'utf8').replace(/^\uFEFF/, ''));
  const name = String(meta.name || '').trim();
  const version = String(meta.version || '').trim();
  if (!/^[a-z0-9._-]{1,64}$/.test(name)) die('mps.json "name" must be 1-64 of a-z 0-9 . _ -');
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) die(`mps.json "version" must be semver: ${version}`);
  if (!meta.date || meta.date === 'yyyy-mm-dd') {             // Studio fills it in the same way
    meta.date = new Date().toISOString().slice(0, 10);
    fs.writeFileSync(path.join(mpy, 'mps.json'), JSON.stringify(meta, null, 2) + '\n');
  }
  return { name, version };
}

function files(root, skipName) {
  const out = [];
  const skipDirs = new Set(['dist', '.git', '.svn', '.hg', '__pycache__']);
  (function visit(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      const rel = path.relative(root, full).split(path.sep).join('/');
      if (rel.split('/').some((p) => skipDirs.has(p)) || e.name === '.DS_Store' || e.name === 'Thumbs.db'
          || e.name.endsWith('.pyc') || e.name === skipName) continue;
      if (e.isDirectory()) visit(full);
      else if (e.isFile()) out.push({ name: rel, data: fs.readFileSync(full) });
    }
  })(root);
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (const byte of buf) { crc ^= byte; for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1)); }
  return (crc ^ 0xffffffff) >>> 0;
}

function zipStore(entries, top) {                             // no compression, as Studio's
  const local = [], central = [];
  let offset = 0;
  for (const f of entries) {
    const name = Buffer.from(`${top}/${f.name}`, 'utf8');
    const crc = crc32(f.data), size = f.data.length;
    const h = Buffer.alloc(30 + name.length);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(size, 18); h.writeUInt32LE(size, 22); h.writeUInt16LE(name.length, 26); name.copy(h, 30);
    local.push(h, f.data);
    const c = Buffer.alloc(46 + name.length);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(size, 20); c.writeUInt32LE(size, 24); c.writeUInt16LE(name.length, 28);
    c.writeUInt32LE(offset, 42); name.copy(c, 46); central.push(c);
    offset += h.length + size;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, cd, end]);
}

const { name, version } = metadata();
const fileName = `${name}-${version}.mps`;
const archive = zipStore(files(mpy, fileName), `${name}-${version}`);
log(`Packed ${fileName}: ${archive.length} bytes`);
if (has('--pack-only')) {
  const out = path.join(opt('--out') || process.cwd(), fileName);
  fs.writeFileSync(out, archive);
  log(`Wrote ${out}`);
  process.exit(0);
}

// ---- 2. upload

if (!has('--install-only')) {
  const token = process.env.MPS_UPLOAD_TOKEN;
  if (!token) die('set MPS_UPLOAD_TOKEN to the upload token /newMPS gave you (or use --install-only)');
  const form = new FormData();
  form.append('secretKey', token);
  form.append('appId', mpsId);
  form.append('file', new Blob([archive], { type: 'application/octet-stream' }), fileName);
  log(`Uploading under MPS id ${mpsId} …`);
  const res = await fetch(UPLOAD_URL, { method: 'POST', body: form, signal: AbortSignal.timeout(120000) });
  const text = await res.text();
  let result = {};
  try { result = JSON.parse(text || '{}'); } catch { /* reported below */ }
  if (!res.ok || ![0, 200].includes(Number(result.code))) die(`upload failed: ${result.message || text || `HTTP ${res.status}`}`);
  log(`Uploaded ${fileName}`);
  if (has('--upload-only')) process.exit(0);
}

// ---- 3. install

const botToken = process.env.BOT_TOKEN;
if (!botToken) die('set BOT_TOKEN to your Bot\'s token (from My Bubble in Studio, or where you created the Bot)');
const need = createRequire(path.join(path.resolve(project), 'package.json'));
const load = async (spec) => import(pathToFileURL(need.resolve(spec)).href);
let BubbleBot, PixelMugS1;
try {
  ({ BubbleBot } = await load('@jeejio-bubble/bot/sdk'));
  PixelMugS1 = (await load('@jeejio-bubble/bot/devices/pixelmug-s1')).default;
} catch (e) {
  die(`can't load @jeejio-bubble/bot from the project (run npm install there): ${e.message}`);
}
const bot = new BubbleBot(botToken, { apiBaseUrl: process.env.BOT_API_BASE_URL });
const mug = new PixelMugS1();
bot.registerDevices([mug]);
const valueOf = (r) => {
  const result = r?.tal?.result ?? r?.result ?? r;
  return result?.result?.value ?? result?.value ?? result?.return ?? result?.result ?? result;
};
let done = false;
bot.on('device_notify', (ctx) => {
  for (const ev of mug.parseNotify(ctx.tal?.notify || [])) {
    log(`mug: ${ev.name} ${JSON.stringify(ev.params?.value)}`);
    if (ev.params?.value === 'MPS_IS_RUNNING') done = true;
    if (ev.params?.value === 'INSTALL_FAIL' || ev.params?.value === 'RUNNING_FAIL') { done = true; process.exitCode = 1; }
  }
});
bot.on('error', (ctx) => log('Bot error:', ctx.error?.message));

async function install(chat, reply) {
  const [device] = await bot.getBoundDevices({ chat });
  if (!device) {
    await reply?.('No PixelMug is bound in this chat. Bind one, then send another message.');
    return false;
  }
  log(`Installing ${name} ${version} (MPS id ${mpsId}) on mug ${device.deviceId} …`);
  await reply?.(`Installing ${name} ${version} on your PixelMug …`);
  const code = Number(valueOf(await bot.callDevice(chat, device,
    mug.rpc.talMpyExecOneScript({ id: mpsId, version }), { timeout: 30000 })));
  log(`talMpyExecOneScript: ${code} (${ACCEPTED[code] || 'refused: see the official docs for the code'})`);
  if (!ACCEPTED[code]) { process.exitCode = 1; return true; }
  if (!has('--no-autostart')) {
    const on = valueOf(await bot.callDevice(chat, device,
      mug.rpc.talEnableMPSAutoStart({ id: mpsId, version: '', enable: true }), { timeout: 15000 }));
    log(`talEnableMPSAutoStart: ${JSON.stringify(on)}`);
  }
  if (code === 264) done = true;                              // already running that version
  return true;
}

bot.start().catch((e) => die(`the Bot stopped: ${e.message}`));
await new Promise((r) => setTimeout(r, 2000));
if (opt('--chat-file')) {
  const { chat } = JSON.parse(fs.readFileSync(opt('--chat-file'), 'utf8'));
  if (!(await install(chat))) die('no mug is bound in that chat');
} else {
  log('Send any message to your Bot in the chat where your PixelMug is bound …');
  await new Promise((resolve) => {
    bot.on('message:text', async (ctx) => {
      if (await install(ctx.chat, (t) => ctx.sendText(t))) resolve();
    });
  });
}
for (let s = 0; s < 120 && !done; s++) await new Promise((r) => setTimeout(r, 1000));
log(done ? 'Done.' : 'No word from the mug after 2 minutes: check it, and the Bot\'s chat.');
process.exit(process.exitCode || 0);

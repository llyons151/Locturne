// Screenshots each version (real onboarding screen, iPhone 16 size) for checking by eye. Drives headless Chrome
// over the DevTools protocol in real time (the app's Reanimated entrances don't run under --virtual-time-budget).
// No dependencies (Node's own WebSocket). Needs `npm run onboarding-preview` on :8082.
// node tools/paywall-versions-lab/shoot.mjs prep|pw [0,1,2] [pain]  → $SHOTS/<kind>-<n>-<pain>.png (0 = today's screen)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [kind = 'prep', only, pain = 'night'] = process.argv.slice(2);
const out = process.env.SHOTS ?? 'tools/paywall-versions-lab/shots';
const wait = Number(process.env.WAIT ?? 9000);
mkdirSync(out, { recursive: true });
const step = kind === 'prep' ? 'offer' : 'plans';
const nums = only ? only.split(',').map(Number) : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn('google-chrome-stable', [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${port}`,
  `--user-data-dir=${join(tmpdir(), `pvlab-${port}`)}`, '--window-size=393,852', 'about:blank',
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  let targets;
  for (let i = 0; i < 50 && !targets; i++) {
    await sleep(200);
    targets = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).catch(() => undefined);
  }
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let id = 0;
  const pending = new Map();
  const errors = [];
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]);
  });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 852, deviceScaleFactor: 2, mobile: true });
  for (const n of nums) {
    errors.length = 0;
    const q = new URLSearchParams({ step, pain, insets: '59,34', ...(n ? { [kind]: String(n) } : {}), ...(process.env.ANSWERS ? { answers: process.env.ANSWERS } : {}) });
    await send('Page.navigate', { url: `http://localhost:8082/onboarding?${q}` });
    await sleep(wait);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const file = join(out, `${kind}-${n}-${pain}${process.env.ANSWERS ? '-a' : ''}.png`);
    writeFileSync(file, Buffer.from(shot.result.data, 'base64'));
    console.log(`${kind} ${n} → ${file}${errors.length ? '  ERRORS: ' + errors.join(' | ') : ''}`);
  }
  ws.close();
} finally {
  chrome.kill();
}

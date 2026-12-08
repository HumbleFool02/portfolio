// Renders the link preview card (assets/og/card.jpg, 1200x630) from the hero of a running copy of the site, in
// headless Chrome with reduced motion (no warp) and the sun showing. The header, the dock and the sky hint are
// hidden so the card is just the hero. Rerun it when the hero changes, then commit the new card.
//
//   python3 scripts/serve.py &      # or the preview server
//   node scripts/og-image.mjs http://localhost:8000
//
// Needs Google Chrome in /Applications and Node 18 or newer (built in fetch; WebSocket from Node 22).
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const origin = (process.argv[2] || 'http://localhost:8000').replace(/\/$/, '');
const out = new URL('../assets/og/card.jpg', import.meta.url).pathname;
const profile = mkdtempSync(join(tmpdir(), 'og-'));
const port = 9400 + Math.floor(Math.random() * 400);
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ['--headless=new', '--mute-audio', '--hide-scrollbars', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'],
  { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  let targets;
  for (let i = 0; i < 60 && !targets; i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); } catch { await sleep(200); }
  }
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });

  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await send('Page.navigate', { url: `${origin}/?sky=sun` });
  await sleep(3500);  // fonts, the sky data and the sun's first frames
  await send('Runtime.evaluate', {
    expression: `document.querySelectorAll('.site-header, .dock, .sky-hint').forEach((el) => el.style.setProperty('visibility', 'hidden'))`,
  });
  await sleep(300);
  const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 });
  mkdirSync(new URL('../assets/og/', import.meta.url), { recursive: true });
  writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
  console.log('saved', out);
  ws.close();
} finally {
  chrome.kill();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
}

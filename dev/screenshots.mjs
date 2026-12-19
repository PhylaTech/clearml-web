// Takes screenshots of pages of the web dev server with headless Chrome over CDP. Localhost only.
// usage: node dev/screenshots.mjs <outdir> <name>=<url path>[,<height>] ...
//   SCHEME=dark takes dark theme shots. READY_SELECTOR is the element that tells the page is loaded.
//   Example: node dev/screenshots.mjs shots tasks="/projects/<id>/tasks?columns=name&columns=storage,500"
import {spawn} from 'node:child_process';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = Number(process.env.CHROME_DEBUG_PORT || 9333);
const BASE_URL = process.env.CLEARML_WEB_URL || `http://localhost:${process.env.CLEARML_WEB_DEV_PORT || 4210}`;
const READY = process.env.READY_SELECTOR || '.cards, .empty-state, sm-experiments-table tbody tr td';
const scheme = process.env.SCHEME || 'light';
const [outDir, ...shots] = process.argv.slice(2);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'shots-'))}`,
  '--hide-scrollbars', '--no-first-run', 'about:blank'], {stdio: 'ignore'});
try {
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    await sleep(200);
    try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(t => t.type === 'page'); } catch {}
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pending = new Map();
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); pending.get(m.id)?.(m.result); });
  const send = (method, params = {}) => new Promise(r => { pending.set(++id, r); ws.send(JSON.stringify({id, method, params})); });
  const js = async expr => (await send('Runtime.evaluate', {expression: expr, returnByValue: true})).result?.value;

  await send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-color-scheme', value: scheme}]});
  for (const shot of shots) {
    const [name, spec] = [shot.slice(0, shot.indexOf('=')), shot.slice(shot.indexOf('=') + 1)];
    const comma = spec.lastIndexOf(',');
    const [path, height] = comma > 0 && /^\d+$/.test(spec.slice(comma + 1)) ? [spec.slice(0, comma), spec.slice(comma + 1)] : [spec, '900'];
    await send('Emulation.setDeviceMetricsOverride', {width: 1440, height: Number(height), deviceScaleFactor: 2, mobile: false});
    await send('Page.navigate', {url: `${BASE_URL}${path}`});
    for (let i = 0; i < 80; i++) {
      await sleep(500);
      // first visit of a fresh profile asks for a name before opening the app
      if (await js(`!!document.querySelector('form input') && /Full Name/.test(document.body.innerText)`)) {
        await js(`(() => { const i = document.querySelector('form input'); i.value = 'Default User'; i.dispatchEvent(new Event('input', {bubbles: true})); })()`);
        await sleep(300);
        await js(`[...document.querySelectorAll('button')].find(b => /start/i.test(b.innerText))?.click()`);
      }
      if (await js(`location.pathname.startsWith(${JSON.stringify(path.split('?')[0])}) && !!document.querySelector(${JSON.stringify(READY)})`)) break;
    }
    await js(`document.documentElement.classList.toggle('dark-mode', ${scheme === 'dark'})`);
    await sleep(Number(process.env.SETTLE_MS || 4000));
    await js(`document.querySelector('[data-id=Cross]')?.click()`); // closes the tip dialog shown to new profiles
    await sleep(800);
    const {data} = await send('Page.captureScreenshot', {format: 'png'});
    writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, 'base64'));
    console.log('saved', name);
  }
  ws.close();
} finally {
  chrome.kill();
}

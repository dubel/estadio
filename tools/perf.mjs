// Pomiar wydajności na prawdziwym GPU (headless Chrome, ANGLE/Vulkan): czas GPU klatki (mediana i p95 ze 120 klatek,
// EXT_disjoint_timer_query_webgl2), draw calle i trójkąty na klatkę (wszystkie przebiegi) w kilku ujęciach, dzień i noc.
// Klatka w headless jest ograniczona vsync, więc liczy się czas GPU, nie ms/kl. Zrzuty: .shots/perf_<TAG>_<ujęcie>.png.
// Użycie: npm run perf [-- TAG] [-- 1600x900]
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
import fs from 'node:fs';

const [tag = 'now', size = '1600x900'] = process.argv.slice(2);
const [w, h] = size.split('x').map(Number);
const exe = ['/opt/google/chrome/chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find((p) => fs.existsSync(p));
const server = await createServer({ server: { port: 3928, strictPort: true }, logLevel: 'error' });
await server.listen();
const b = await puppeteer.launch({
  executablePath: exe, headless: true,
  args: ['--no-sandbox', '--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--enable-gpu']
});
const p = await b.newPage();
p.on('console', (m) => { if (['error', 'warn'].includes(m.type())) console.log(`[${m.type()}]`, m.text().slice(0, 200)); });
p.on('pageerror', (e) => console.log('[pageerror]', e.message));
await p.setViewport({ width: w, height: h });
await p.goto('http://localhost:3928/?scale=1', { waitUntil: 'networkidle0', timeout: 120000 });
await p.waitForFunction(() => window.__getPlayerState?.().octreeReady, { timeout: 180000 });
await new Promise((r) => setTimeout(r, 4000));   // kompilacja shaderów, drzewa i otoczenie
console.log('gpu:', await p.evaluate(() => {
  const gl = document.createElement('canvas').getContext('webgl2');
  const d = gl.getExtension('WEBGL_debug_renderer_info');
  return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : '?';
}), `${w}x${h}`);
fs.mkdirSync('.shots', { recursive: true });
const shots = [
  ['murawa', 'window.__setViewpoint(0)'],
  ['galera', 'window.__setCam(52,5.2,40,-60,6,-30)'],
  ['korona', 'window.__setViewpoint(1)'],
  ['jupiter', 'window.__setCam(30,30,95,-68,40,-82)']
];
for (const night of [false, true]) {
  if (night) { await p.evaluate(() => window.__toggleLighting()); await new Promise((r) => setTimeout(r, 2000)); }
  for (const [name, ev] of shots) {
    await p.evaluate(ev);
    await new Promise((r) => setTimeout(r, 500));
    const g = await p.evaluate(() => window.__gpu(120));
    const r = await p.evaluate(() => window.__perf(20));
    const label = `${night ? 'noc ' : 'dzień'} ${name}`.padEnd(14);
    console.log(label, g ? `GPU ${g.median.toFixed(2)} ms (p95 ${g.p95.toFixed(2)})` : 'GPU ?', ` draw calls: ${r.calls}  trójkąty: ${r.triangles}`);
    await p.screenshot({ path: `.shots/perf_${tag}_${night ? 'noc' : 'dzien'}_${name}.png` });
  }
}
await b.close(); await server.close();

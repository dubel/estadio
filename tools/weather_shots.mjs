// Zrzuty pogody (src/weather.ts) i murawy (src/pitch.ts): każda pogoda w dzień i w nocy z kilku ujęć, czas GPU;
// prawdziwe GPU (Vulkan). Użycie: node tools/weather_shots.mjs [pogody, np. upal,burza]
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

const only = process.argv[2]?.split(',');
const server = await createServer({ server: { port: 3937, strictPort: true }, logLevel: 'error' });
await server.listen();
const b = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', headless: true,
  args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'] });
const p = await b.newPage();
p.on('console', (m) => { if (['error', 'warn'].includes(m.type()) && !/KHR_parallel|404/.test(m.text())) console.log(`[${m.type()}]`, m.text().slice(0, 300)); });
p.on('pageerror', (e) => console.log('[pageerror]', e.message));
await p.setViewport({ width: 1600, height: 900 });
await p.goto('http://localhost:3937/?scale=1', { waitUntil: 'networkidle0', timeout: 120000 });
await p.waitForFunction(() => window.__getPlayerState?.().octreeReady, { timeout: 180000 });
await new Promise((r) => setTimeout(r, 3000));
await p.evaluate(() => { document.getElementById('hud').style.display = 'none'; });
const views = { murawa: [0, 1.8, 0, -60, 8, 0], bramka: [-8, 1.7, 36, 2, 0, 50], nisko: [-2.5, 0.4, 44.5, 1, 0, 49], korona: [-81, 20.3, 1.64, 0, 4, 1.64] };
for (const w of only ?? ['pochmurno', 'upal', 'mgla', 'burza']) {
  for (const night of [false, true]) {
    await p.evaluate((w, n) => { window.__setWeather(w); if (window.__isNight?.() !== n) window.__toggleLighting(); }, w, night);
    await new Promise((r) => setTimeout(r, 1500));
    for (const [name, cam] of Object.entries(views)) {
      if (night && (name === 'bramka' || name === 'nisko')) continue;
      await p.evaluate((c) => window.__setCam(...c), cam);
      await new Promise((r) => setTimeout(r, 400));
      await p.screenshot({ path: `.shots/pogoda_${w}_${night ? 'noc' : 'dzien'}_${name}.png` });
    }
    await p.evaluate((c) => window.__setCam(...c), views.murawa);
    const g = await p.evaluate(() => window.__gpu(90));
    console.log(`${w.padEnd(10)} ${night ? 'noc  ' : 'dzień'} GPU ${g?.median.toFixed(2)} ms`);
  }
}
await b.close(); await server.close();

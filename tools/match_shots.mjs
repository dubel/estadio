// Zrzuty meczu (src/match.ts): okno „Graj!”, wybiegnięcie dwóch drużyn, rzędy, ustawienie; czas GPU (Vulkan).
// Użycie: node tools/match_shots.mjs
//         SV_PASSWORD="$(cat zdjecia/demo/HASLO.txt)" node tools/match_shots.mjs   (wariant ?sv, zrzuty mecz_sv_*)
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

const server = await createServer({ server: { port: 3939, strictPort: true }, logLevel: 'error' });
await server.listen();
const b = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', headless: true,
  args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'] });
const p = await b.newPage();
const sv = process.env.SV_PASSWORD;
const tag = sv ? 'mecz_sv' : 'mecz';
if (sv) await p.evaluateOnNewDocument((pw) => localStorage.setItem('estadio.sv.haslo', pw), sv);
p.on('console', (m) => { if (['error', 'warn'].includes(m.type()) && !/KHR_parallel|404|Multiple instances/.test(m.text())) console.log(`[${m.type()}]`, m.text().slice(0, 300)); });
p.on('pageerror', (e) => console.log('[pageerror]', e.message));
await p.setViewport({ width: 1600, height: 900 });
await p.goto(`http://localhost:3939/?scale=1${sv ? '&sv' : ''}`, { waitUntil: 'networkidle0', timeout: 120000 });
await p.waitForFunction(() => window.__getPlayerState?.().octreeReady, { timeout: 180000 });
await new Promise((r) => setTimeout(r, 2500));
await p.click('#btn-play');
await new Promise((r) => setTimeout(r, 800));
await p.screenshot({ path: `.shots/${tag}_modal.png` });
await p.click('.fixture[data-fixture="derby"]');
await p.evaluate(() => { document.getElementById('hud').style.display = 'none'; });
const shot = async (name, cam, wait) => {
  await new Promise((r) => setTimeout(r, wait));
  if (cam) await p.evaluate((c) => window.__setCam(...c), cam);
  await new Promise((r) => setTimeout(r, 300));
  await p.screenshot({ path: `.shots/${tag}_${name}.png` });
};
await shot('wybieg', [-28, 2.4, 9, -45, 1, 0], 6000);
await shot('rzedy', [10, 2, 0, -4, 1.2, 0], 12000);
await shot('ustawienie', [0, 22, 30, 0, 0, -10], 16000);
const g = await p.evaluate(() => window.__gpu(90));
await shot('srodek', [-6, 1.7, -14, 0, 1, 0], 0);
console.log('GPU 22 zawodników', g?.median.toFixed(2), 'ms', JSON.stringify(await p.evaluate(() => window.__perf(10))));
await b.close(); await server.close();

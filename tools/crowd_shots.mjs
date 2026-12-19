// Zrzuty kibiców (src/crowd.ts) w meczu: z murawy na Galerę, klatka gości, trybuna główna, kamera telewizyjna; czas GPU.
// Użycie: node tools/crowd_shots.mjs
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

const server = await createServer({ server: { port: 3947, strictPort: true }, logLevel: 'error' });
await server.listen();
const b = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', headless: true,
  args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'] });
const p = await b.newPage();
p.on('pageerror', (e) => console.log('[pageerror]', e.message));
p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) console.log('[error]', m.text().slice(0, 300)); });
await p.setViewport({ width: 1600, height: 900 });
await p.goto('http://localhost:3947/?scale=1', { waitUntil: 'networkidle0', timeout: 120000 });
await p.waitForFunction(() => window.__getPlayerState?.().octreeReady, { timeout: 180000 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await p.click('#menu-match');
await p.waitForFunction(() => window.__match().fp.player, { timeout: 60000 });
await p.keyboard.press('Enter');
await sleep(2500);
console.log('kibiców', await p.evaluate(() => window.__crowd().count));
// kamera wolna: zatrzymana kamera meczu
await p.evaluate(() => { window.__match().fp.update = () => {}; });
const shot = async (name, cam, wait = 400) => {
  await p.evaluate((c) => window.__setCam(...c), cam);
  await sleep(wait);
  await p.screenshot({ path: `.shots/kibice_${name}.png` });
};
await shot('galera', [20, 1.7, 5, 60, 5, 0]);
await shot('galera_blisko', [40, 1.7, -8, 60, 4, -12]);
await shot('goscie', [-15, 1.7, -40, -40, 4, -75]);
await shot('trybuna', [5, 1.7, 0, -60, 8, 0]);
await shot('luk_poludnie', [0, 2, 30, 10, 4, 80]);
const g = await p.evaluate(() => window.__gpu(90));
await shot('z_gory', [0, 45, 75, 0, 0, 0]);
await p.evaluate(() => window.__crowd().set('home', 'Jump'));
await shot('galera_skacze', [20, 1.7, 5, 60, 5, 0], 1500);
console.log('GPU', g?.median.toFixed(2), 'ms', JSON.stringify(await p.evaluate(() => window.__perf(10))));
await b.close(); await server.close();

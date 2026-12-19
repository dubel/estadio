// Zrzuty meczu z pierwszej osoby (src/match.ts, src/fp.ts): menu główne, tunel, marsz, rząd, rozpoczęcie, gra
// (prowadzenie, strzał, przepchnięcie) i czas GPU (Vulkan).
// Użycie: node tools/match_shots.mjs
//         SV_PASSWORD="$(cat zdjecia/demo/HASLO.txt)" node tools/match_shots.mjs   (wariant ?sv, zrzuty mecz_sv_*)
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

const server = await createServer({ server: { port: 3939, strictPort: true }, logLevel: 'error' });
await server.listen();
const b = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', headless: true,
  args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage();
const sv = process.env.SV_PASSWORD;
const tag = sv ? 'mecz_sv' : 'mecz';
if (sv) await p.evaluateOnNewDocument((pw) => localStorage.setItem('estadio.sv.haslo', pw), sv);
p.on('console', (m) => { if (['error', 'warn'].includes(m.type()) && !/KHR_parallel|404|Multiple instances|pointer lock|Pointer Lock/i.test(m.text())) console.log(`[${m.type()}]`, m.text().slice(0, 300)); });
p.on('pageerror', (e) => console.log('[pageerror]', e.message));
await p.setViewport({ width: 1600, height: 900 });
await p.goto(`http://localhost:3939/?scale=1${sv ? '&sv' : ''}`, { waitUntil: 'networkidle0', timeout: 120000 });
await p.waitForFunction(() => window.__getPlayerState?.().octreeReady, { timeout: 180000 });
await new Promise((r) => setTimeout(r, 2500));
await p.screenshot({ path: `.shots/${tag}_menu.png` });
await p.click('#menu-match');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => p.screenshot({ path: `.shots/${tag}_${name}.png` });
const look = (dx, dy) => p.evaluate((x, y) => window.__match().fp.look(x, y), dx, dy);
await sleep(4000);
await shot('tunel');
await look(-500, 60);          // w lewo: kolumna Widzewa
await sleep(400);
await shot('tunel_bok');
await look(500, -60);
await sleep(5500);
await shot('marsz');
await sleep(9000);
await shot('rzad');
await p.keyboard.press('Enter');                 // pominięcie wstępu
await sleep(2500);
await shot('rozpoczecie');
await look(0, 400);            // w dół: nogi i piłka
await sleep(300);
await shot('rozpoczecie_dol');
await look(0, -400);
// gra: prowadzenie z piłką do przodu ze sprintem, strzał, przepchnięcie
await p.keyboard.down('KeyW');
await sleep(1200);
await shot('prowadzenie');
await p.keyboard.down('ShiftLeft');
await sleep(1500);
await shot('sprint');
await p.keyboard.up('ShiftLeft');
await p.evaluate(() => window.__match().fp.button(0, true));
await sleep(500);
await shot('ladowanie');
await p.evaluate(() => window.__match().fp.button(0, false));
await sleep(120);
await shot('strzal');
await p.keyboard.up('KeyW');
await sleep(1500);
await shot('po_strzale');
await p.keyboard.press('KeyE');
await sleep(100);
await shot('przepchniecie');
// wślizg w biegu
await p.keyboard.down('KeyW'); await p.keyboard.down('ShiftLeft');
await sleep(1200);
await p.keyboard.press('KeyQ');
await sleep(450);
await shot('wslizg');
await p.keyboard.up('ShiftLeft'); await p.keyboard.up('KeyW');
const g = await p.evaluate(() => window.__gpu(90));
await sleep(4000);
await shot('gra');
// kamery: za zawodnikiem, telewizyjna; pauza
await p.keyboard.press('KeyV');
await sleep(1500);
await shot('kamera_za');
await p.keyboard.press('KeyV');
await sleep(2500);
await shot('kamera_tv');
await p.keyboard.press('Tab');
await sleep(600);
await shot('kamera_tv_zmiana');
await p.keyboard.press('KeyZ');
await sleep(1500);
await shot('kamera_tv_wysoka');
await p.keyboard.press('KeyZ');
await sleep(1500);
await shot('kamera_tv_niska');
await p.keyboard.press('KeyZ');
await p.keyboard.press('KeyV');
await p.keyboard.press('Escape');
await sleep(500);
await shot('pauza');
await p.click('#pause-resume');
await sleep(300);
// z góry: ustawienie i AI (kamera meczu wstrzymana)
await p.evaluate(() => { const m = window.__match(); m.fp.update = () => {}; });
for (const [name, wait] of [['z_gory', 0], ['z_gory2', 5000], ['z_gory3', 8000]]) {
  await sleep(wait);
  await p.evaluate(() => { const b = window.__match().ball.position; window.__setCam(b.x + 0.1, 38, b.z + 26, b.x, 0, b.z); });
  await sleep(200);
  await shot(name);
}
const st = await p.evaluate(() => { const m = window.__match(); return { phase: m.phase, score: m.score, clock: m.clock.toFixed(0), owner: m.owner ? 'tak' : 'nie', ball: m.ball.position.toArray().map((v) => v.toFixed(1)) }; });
console.log('stan', JSON.stringify(st));
console.log('GPU 22 zawodników', g?.median.toFixed(2), 'ms', JSON.stringify(await p.evaluate(() => window.__perf(10))));
await b.close(); await server.close();

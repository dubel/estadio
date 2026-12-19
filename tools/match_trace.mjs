// Przebieg meczu bez obrazu (src/match.ts): co 0,5 s posiadanie, piłka, faza; gracz prowadzi piłkę do przodu.
// Użycie: node tools/match_trace.mjs [sekundy]
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

const secs = Number(process.argv[2] || 40);
const server = await createServer({ server: { port: 3940, strictPort: true }, logLevel: 'error' });
await server.listen();
const b = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', headless: true,
  args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'] });
const p = await b.newPage();
p.on('pageerror', (e) => console.log('[pageerror]', e.message));
p.on('console', (m) => { if (m.type() === 'error') console.log('[error]', m.text().slice(0, 200)); });
await p.setViewport({ width: 960, height: 540 });
await p.goto('http://localhost:3940/?scale=0.5', { waitUntil: 'networkidle0', timeout: 120000 });
await p.waitForFunction(() => window.__getPlayerState?.().octreeReady, { timeout: 180000 });
await p.evaluate(() => window.__startMatch('derby'));
await p.waitForFunction(() => window.__match().fp.player, { timeout: 60000 });
await p.keyboard.press('Enter');
await new Promise((r) => setTimeout(r, 2200));
if (process.env.SHOT) {
  // strzał gracza z ~16 m na bramkę północną: piłka przy nodze, celownik w górny róg
  const [yaw, pitch, power] = process.env.SHOT.split(',').map(Number);
  await p.evaluate((yaw, pitch) => {
    const m = window.__match();
    m.user.pos.set(0, 0, -36);
    m.ball.rest(m.user.pos.clone().setZ(-36.5));
    m.owner = m.user;
    m.fp.yaw = yaw; m.fp.pitch = pitch;
  }, yaw, pitch);
  await new Promise((r) => setTimeout(r, 300));
  await p.evaluate(() => window.__match().fp.button(0, true));
  await new Promise((r) => setTimeout(r, power * 850));
  await p.evaluate(() => window.__match().fp.button(0, false));
} else if (!process.env.IDLE) { await p.keyboard.down('KeyW'); if (process.env.SPRINT) await p.keyboard.down('ShiftLeft'); }
const t0 = Date.now();
while (Date.now() - t0 < secs * 1000) {
  const s = await p.evaluate(() => {
    const m = window.__match();
    const who = (pl) => { if (!pl) return '-'; const h = m.home.players.indexOf(pl); return h >= 0 ? `L${h + 1}` : `W${m.away.players.indexOf(pl) + 1}`; };
    const f = (v) => v.toFixed(1);
    const u = m.user;
    return `${m.phase.padEnd(7)} ${String(Math.floor(m.clock)).padStart(4)}s ${m.score.join(':')} own=${who(m.owner).padEnd(3)} last=${who(m.lastTouch).padEnd(3)} ` +
      `ball=(${f(m.ball.position.x)},${f(m.ball.position.y)},${f(m.ball.position.z)}) v=${f(m.ball.vel.length())} user=(${f(u.pos.x)},${f(u.pos.z)}) uv=${f(Math.hypot(u.vel.x, u.vel.z))} ${u.acting || u.currentName}` +
      `${m.restart ? ' R:' + m.restart.type : ''}${m.keeperHold ? ' GKhold' : ''}`;
  });
  console.log(s);
  await new Promise((r) => setTimeout(r, process.env.SHOT ? 150 : 500));
}
console.log('--- zdarzenia');
console.log((await p.evaluate(() => window.__match().log)).join('\n'));
await b.close(); await server.close();

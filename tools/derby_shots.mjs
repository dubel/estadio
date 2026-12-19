// Zrzuty oprawy i sędziów (src/tifo.ts, src/crowd.ts, Officials w src/team.ts, src/match.ts): wejście drużyn z
// sektorówką, szalikami i racami, sędziowie przy rozpoczęciu, przerywnik z kartką, powtórka gola.
// Użycie: node tools/derby_shots.mjs [noc]
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

const night = process.argv[2] === 'noc';
const tag = night ? 'derby_noc' : 'derby';
const server = await createServer({ server: { port: 3948, strictPort: true }, logLevel: 'error' });
await server.listen();
const b = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', headless: true,
  args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'] });
const p = await b.newPage();
p.on('pageerror', (e) => console.log('[pageerror]', e.message));
p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) console.log('[error]', m.text().slice(0, 300)); });
await p.setViewport({ width: 1600, height: 900 });
await p.goto('http://localhost:3948/?scale=1', { waitUntil: 'networkidle0', timeout: 120000 });
await p.waitForFunction(() => window.__getPlayerState?.().octreeReady, { timeout: 180000 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (night) await p.select('#opt-time', 'night');
await p.click('#menu-match');
await p.waitForFunction(() => window.__match().fp.player, { timeout: 60000 });
const free = () => p.evaluate(() => { const m = window.__match(); m.fp.__upd ??= m.fp.update; m.fp.update = () => {}; });
const follow = () => p.evaluate(() => { const m = window.__match(); if (m.fp.__upd) m.fp.update = m.fp.__upd; });
const cam = (c) => p.evaluate((c) => window.__setCam(...c), c);
const shot = (name) => p.screenshot({ path: `.shots/${tag}_${name}.png` });
await sleep(5600);                                  // gwizdek: marsz, oprawa
await sleep(2500);
await shot('tunel_marsz');
await free();
await sleep(3000);
await cam([20, 1.8, 10, 60, 6, -2]); await sleep(300); await shot('galera_oprawa');
await cam([-5, 2, -20, -30, 4, -72]); await sleep(300); await shot('klatka_gosci');
await sleep(6000);
await cam([0, 30, 40, 50, 4, -5]); await sleep(300); await shot('dym');
await follow();
await p.keyboard.press('Enter');
await sleep(2500);
await free();
await cam([-20, 6, 30, 0, 0, 0]); await sleep(300); await shot('sedziowie');
await follow();
// faul z kartką: wślizg od tyłu rywala na graczu
await p.evaluate(() => { const m = window.__match(); const o = m.away.players[6]; o.pos.set(m.user.pos.x, 0, m.user.pos.z + 1); o.yaw = m.user.yaw; m.setPhase('play'); m.foul(o, m.user, 'slide', false, true); });
await sleep(1600); await shot('kartka');
await sleep(1500); await shot('kartka2');
await p.keyboard.press('Enter');
await sleep(1500);
// gol i powtórka
await p.evaluate(() => { const m = window.__match(); m.restart = null; m.setPhase('play'); m.user.pos.set(0, 0, -36); m.ball.rest(m.user.pos.clone().setZ(-36.5)); m.owner = m.user; m.fp.yaw = 0.06; m.fp.pitch = 0.08; });
await sleep(400);
await p.evaluate(() => window.__match().fp.button(0, true)); await sleep(650); await p.evaluate(() => window.__match().fp.button(0, false));
await sleep(1200);
// bramkarz bywa szybszy: gol na pewno (powtórka ma wtedy zawsze co pokazać)
await p.evaluate(() => { const m = window.__match(); if (m.phase === 'play') { m.restart = null; m.lastTouch = m.user; m.goal(-m.home.side); } });
await sleep(2300); await shot('cieszynka');
await sleep(6500); await shot('powtorka');
console.log(JSON.stringify(await p.evaluate(() => { const m = window.__match(); return { phase: m.phase, score: m.score, log: m.log.slice(-6) }; })));
await b.close(); await server.close();

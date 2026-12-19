// Testy adaptacyjnej skali renderu (src/quality.ts) bez GPU: sztuczny zegar, czas GPU proporcjonalny do liczby
// pikseli (skala²), klatka kwantowana do vsync wyświetlacza. Użycie: npm run test:quality
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transform } from 'esbuild';

const { code } = await transform(fs.readFileSync(new URL('../src/quality.ts', import.meta.url), 'utf8'), { loader: 'ts', format: 'esm' });
const { AdaptiveScale, SCALES } = await import(`data:text/javascript,${encodeURIComponent(code)}`);

// gpuMs: koszt klatki przy skali 1; hz: odświeżanie ekranu; seconds: czas symulacji; hitch(t): dodatkowe ms
function run({ gpuMs, hz = 60, seconds = 120, jitter = 0.3, hitch = () => 0 }) {
  const q = new AdaptiveScale();
  const vsync = 1000 / hz;
  let t = 0, changes = 0, seed = 1;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const steps = [];
  while (t < seconds * 1000) {
    const cost = gpuMs * q.scale ** 2 + (rand() - 0.5) * jitter + hitch(t);
    const dt = Math.max(1, Math.ceil(cost / vsync)) * vsync;
    t += dt;
    if (q.frame(dt)) changes++;
    steps.push(q.step);
  }
  return { q, changes, steps };
}

test('mieści się w 60 FPS: skala zostaje 1', () => {
  const { q, changes } = run({ gpuMs: 12 });
  assert.equal(q.step, 0);
  assert.equal(changes, 0);
});

test('ekran 144 Hz, tania klatka: skala zostaje 1', () => {
  const { q, changes } = run({ gpuMs: 5, hz: 144 });
  assert.equal(q.step, 0);
  assert.equal(changes, 0);
});

test('za ciężko: schodzi do skali, która trzyma 60 FPS, i nie oscyluje', () => {
  // 24 ms przy skali 1 (noc, 3 Mpx): 0,88² → 18,6 ms (nie mieści się), 0,77² → 14,2 ms (mieści się)
  const { q, changes, steps } = run({ gpuMs: 24, seconds: 300 });
  assert.equal(SCALES[q.step], 0.77);
  // nieudane próby powrotu coraz rzadziej (recovery podwajane do 60 okien): 7 prób w 5 min
  assert.ok(changes <= 16, `zmian: ${changes}`);
  const late = steps.slice(-3000);
  assert.ok(late.filter((s) => s === 2).length / late.length > 0.9);
});

test('pojedyncze przycięcie (kompilacja, 400 ms) nie zmienia skali', () => {
  const { q, changes } = run({ gpuMs: 12, hitch: (t) => (t > 5000 && t < 5017 ? 400 : 0) });
  assert.equal(q.step, 0);
  assert.equal(changes, 0);
});

test('karta w tle (klatka 5 s) nie zmienia skali', () => {
  const { q, changes } = run({ gpuMs: 12, hitch: (t) => (t > 5000 && t < 5017 ? 5000 : 0) });
  assert.equal(q.step, 0);
  assert.equal(changes, 0);
});

test('po chwilowym obciążeniu wraca do skali 1', () => {
  const { q } = run({ gpuMs: 12, seconds: 90, hitch: (t) => (t > 5000 && t < 15000 ? 14 : 0) });
  assert.equal(q.step, 0);
});

test('bardzo ciężko (powyżej 1,85 budżetu): skok o dwa kroki', () => {
  const q = new AdaptiveScale();
  for (let i = 0; i < 40; i++) q.frame(35);   // 4 klatki settle + okno 1 s
  assert.equal(q.step, 2);
});

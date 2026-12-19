// Pakuje zasoby drużyny w jeden plik do zaszyfrowania (prywatny wariant ?sv, src/team.ts: unpack):
// "LKS1" | u32 długość nagłówka (LE) | nagłówek JSON {ścieżka: [przesunięcie, rozmiar]} | dane.
// Użycie: node tools/players/pack.mjs katalog wyjście   (ścieżki względem katalogu)
import fs from 'node:fs';
import path from 'node:path';

const [dir, out] = process.argv.slice(2);
const files = [];
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
  const p = path.join(d, e.name);
  if (e.isDirectory()) walk(p); else files.push(path.relative(dir, p));
});
walk(dir);
const header = {};
let offset = 0;
const blobs = files.sort().map((f) => {
  const b = fs.readFileSync(path.join(dir, f));
  header[f] = [offset, b.length];
  offset += b.length;
  return b;
});
const h = Buffer.from(JSON.stringify(header));
const len = Buffer.alloc(4);
len.writeUInt32LE(h.length);
fs.writeFileSync(out, Buffer.concat([Buffer.from('LKS1'), len, h, ...blobs]));
console.log(`[pack] ${files.length} plików, ${(offset / 1048576).toFixed(2)} MB → ${out}`);

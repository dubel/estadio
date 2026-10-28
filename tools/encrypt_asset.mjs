// Szyfruje plik do publikacji tak, by bez hasła był nieczytelny (tryb ?sv, src/private.ts):
// PBKDF2-SHA256 (ITERATIONS) -> klucz AES-256-GCM; wynik: sól (16 B) | IV (12 B) | szyfrogram z tagiem.
// Użycie: SV_PASSWORD=... node tools/encrypt_asset.mjs wejście wyjście
import { webcrypto as crypto } from 'node:crypto';
import fs from 'node:fs';

export const ITERATIONS = 600000;

const [src, dst] = process.argv.slice(2);
const password = process.env.SV_PASSWORD;
if (!src || !dst || !password) {
  console.error('Użycie: SV_PASSWORD=... node tools/encrypt_asset.mjs wejście wyjście');
  process.exit(1);
}

const salt = crypto.getRandomValues(new Uint8Array(16));
const iv = crypto.getRandomValues(new Uint8Array(12));
const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' }, base,
  { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, fs.readFileSync(src)));
fs.writeFileSync(dst, Buffer.concat([salt, iv, data]));
console.log(`Zaszyfrowano: ${dst} (${(data.length / 1024 / 1024).toFixed(2)} MB)`);

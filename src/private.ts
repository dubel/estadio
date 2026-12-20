// Prywatny wariant (?sv: otoczenie ze Street View, drużyna z modelu z gry): pliki zaszyfrowane
// tools/encrypt_asset.mjs (PBKDF2-SHA256 + AES-256-GCM).
// Bez hasła publikowany jest tylko szyfrogram; hasło zapamiętywane w localStorage tej przeglądarki.
const ITERATIONS = 600000;  // jak w tools/encrypt_asset.mjs
const STORAGE_KEY = 'estadio.sv.haslo';

async function decrypt(buf: ArrayBuffer, password: string): Promise<ArrayBuffer> {
  const bytes = new Uint8Array(buf);
  const salt = bytes.slice(0, 16);
  const iv = bytes.slice(16, 28);
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' }, base,
    { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, bytes.slice(28));
}

/** Tryb lokalnych testów (`make dev-run`): pełny pakiet bez `?sv`, hasło z serwera deweloperskiego (vite.config.ts) */
const SV_DEV = import.meta.env.DEV && import.meta.env.VITE_SV_DEV === '1';

/** Prywatny wariant: `?sv` w adresie albo `make dev-run` */
export function privateVariant() {
  return SV_DEV || new URLSearchParams(location.search).has('sv');
}

async function devPassword(): Promise<string | null> {
  if (!SV_DEV) return null;
  try {
    const res = await fetch('/__sv-dev', { cache: 'no-store' });
    return res.ok ? (await res.text()).trim() || null : null;
  } catch {
    return null;
  }
}

function storedPassword(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/** Odszyfrowany plik albo null (brak hasła, złe hasło, brak pliku). */
export async function loadPrivateAsset(url: string): Promise<ArrayBuffer | null> {
  const res = await fetch(url);
  if (!res.ok) return null;
  const buf = await res.arrayBuffer();
  let password = (await devPassword()) ?? storedPassword();
  for (let attempt = 0; attempt < 3; attempt++) {
    if (!password) password = window.prompt('Hasło do prywatnego wariantu (?sv):');
    if (!password) return null;
    try {
      const plain = await decrypt(buf, password);
      try {
        localStorage.setItem(STORAGE_KEY, password);
      } catch {
        // bez localStorage hasło trzeba podać przy każdym wejściu
      }
      return plain;
    } catch {
      password = null;
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // jw.
      }
    }
  }
  return null;
}

/** Paczka plików z tools/players/pack.mjs: "LKS1" | u32 długość nagłówka | nagłówek JSON {ścieżka: [od, długość]} | dane. */
export interface Bundle {
  has(path: string): boolean;
  part(path: string): ArrayBuffer;
  json<T>(path: string): T;
  /** adres obiektu Blob (np. tekstura) */
  url(path: string, type: string): string;
}

export function unpackBundle(buf: ArrayBuffer): Bundle | null {
  const head = new TextDecoder().decode(new Uint8Array(buf, 0, 4));
  if (head !== 'LKS1') return null;
  const len = new DataView(buf).getUint32(4, true);
  const index = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, len))) as Record<string, [number, number]>;
  const part = (p: string) => { const [o, n] = index[p]; return buf.slice(8 + len + o, 8 + len + o + n); };
  const urls = new Map<string, string>();
  return {
    has: (p) => p in index,
    part,
    json: <T>(p: string) => JSON.parse(new TextDecoder().decode(part(p))) as T,
    url: (p, type) => {
      if (!urls.has(p)) urls.set(p, URL.createObjectURL(new Blob([part(p)], { type })));
      return urls.get(p)!;
    }
  };
}

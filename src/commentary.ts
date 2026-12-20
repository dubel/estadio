import type { Ambience } from './ambience';
import { loadPrivateAsset, privateVariant, unpackBundle } from './private';

/**
 * Komentarz w meczu (tylko wariant prywatny: nagrania z transmisji Canal+ derbów 1997, zaszyfrowane,
 * tools/komentarz/build.sh): nazwisko zawodnika przy przejęciu piłki (z odczytu składów) i krótkie okrzyki
 * („uwaga”, „groźnie pod polem karnym”, „strzelał!”, „uwaga i bramka!”, „no i proszę”, „rzut rożny”, „żółta kartka”).
 * Cicho i w paśmie „telewizyjnym”, ponad tłumem, ale go nie zagłusza; nigdy dwie wypowiedzi naraz, nazwiska nie
 * częściej niż co ok. 1,6 s, to samo nazwisko nie częściej niż co 6 s.
 */
export class Commentary {
  private clips = new Map<string, AudioBuffer>();
  private loading: Promise<void> | null = null;
  private bus: GainNode | null = null;
  private busyUntil = 0;
  private lastName = -9;
  private readonly lastSaid = new Map<string, number>();

  constructor(private readonly ambience: Ambience) {}

  load() {
    this.loading ??= (async () => {
      const a = this.ambience.audio;
      if (!a || !privateVariant()) return;
      const plain = await loadPrivateAsset('assets/komentarz_sv.enc');
      const b = plain && unpackBundle(plain);
      if (!b || !b.has('komentarz.json')) return;
      const list = b.json<{ nazwiska: string[]; okrzyki: string[] }>('komentarz.json');
      await Promise.all([...list.nazwiska, ...list.okrzyki].map(async (k) => {
        try { this.clips.set(k, await a.ctx.decodeAudioData(b.part(`${k}.webm`).slice(0))); } catch { /* (bez tego nagrania) */ }
      }));
      // pasmo jak w telewizorze, lekko ciszej niż doping
      const hp = a.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 160;
      const lp = a.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6500;
      this.bus = a.ctx.createGain();
      this.bus.gain.value = 0.85;
      this.bus.connect(hp).connect(lp).connect(a.out);
    })();
    return this.loading;
  }

  get ready() { return this.bus !== null; }

  private play(key: string, gain = 1) {
    const a = this.ambience.audio, buf = this.clips.get(key);
    if (!a || !buf || !this.bus) return false;
    const t = a.ctx.currentTime;
    if (t < this.busyUntil) return false;
    const src = a.ctx.createBufferSource();
    src.buffer = buf;
    const g = a.ctx.createGain(); g.gain.value = gain;
    src.connect(g).connect(this.bus);
    src.start(t + 0.05);
    this.busyUntil = t + 0.05 + buf.duration + 0.15;
    this.lastSaid.set(key, t);
    return true;
  }

  /** nazwisko (klucz jak w Match.who: L/W + numer na koszulce) */
  name(key: string) {
    const a = this.ambience.audio;
    if (!a) return;
    const t = a.ctx.currentTime;
    if (t - this.lastName < 1.6 || t - (this.lastSaid.get(key) ?? -99) < 6) return;
    if (this.play(key, 0.9)) this.lastName = t;
  }

  /** okrzyk danego rodzaju (losowy wariant) z prawdopodobieństwem `chance`; `force` przerywa kolejkę (gol) */
  say(kind: string, chance = 1, force = false) {
    const a = this.ambience.audio;
    if (!a || Math.random() > chance) return;
    const keys = [...this.clips.keys()].filter((k) => k.startsWith(kind + '_'));
    if (!keys.length) return;
    // (ten sam okrzyk nie częściej niż co 12 s)
    const t = a.ctx.currentTime;
    const fresh = keys.filter((k) => t - (this.lastSaid.get(k) ?? -99) > 12);
    if (!fresh.length) return;
    if (force) this.busyUntil = 0;
    this.play(fresh[Math.floor(Math.random() * fresh.length)], 1.1);
  }
}

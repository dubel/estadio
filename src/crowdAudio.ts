import * as THREE from 'three';
import type { Ambience } from './ambience';
import { loadPrivateAsset, unpackBundle } from './private';

/**
 * Dźwięk trybun w meczu (WebAudio, kontekst z src/ambience.ts):
 * - doping gospodarzy z Galery: w wariancie ?sv nagrania kibiców ŁKS (tools/doping, tylko zaszyfrowane: wejście
 *   drużyn przy „W naszym mieście Łodzi”, potem przyśpiewki losowo, z przenikaniem); publicznie syntetyczny chór
 *   „Eł-Ka-Es!” z klaskaniem;
 * - goście z klatki na łuku północnym: syntetyczne „Wi-dzew!”;
 * - szum stadionu, „uuu” po strzale, ryk po golu;
 * - w tunelu (widok z oczu) tłum przytłumiony i z pogłosem, otwiera się po wyjściu na murawę.
 * Panorama i głośność od położenia słuchacza (kamery) względem Galery i klatki gości.
 */
type Side = 'home' | 'away';
const SOURCE: Record<Side, THREE.Vector3> = { home: new THREE.Vector3(58, 4, 0), away: new THREE.Vector3(-28, 4, -76) };

function rnd(a: number, b: number) { return a + Math.random() * (b - a); }

/** chór krzyczący sylaby (formanty samogłosek na piłach), z klaskaniem i pogłosem: wyrenderowany offline */
async function chant(syllables: { t: number; d: number; f1: number; f2: number; f1b?: number; f2b?: number; noise?: number; hiss?: boolean }[],
  length: number, claps: number[], voices = 26, base = 190): Promise<AudioBuffer> {
  const sr = 22050;
  const ctx = new OfflineAudioContext(2, Math.ceil(sr * length), sr);
  const out = ctx.createGain();
  out.gain.value = 0.9;
  // pogłos: duża przestrzeń, krótki ogon
  const conv = ctx.createConvolver();
  const ir = ctx.createBuffer(2, sr * 1.2, sr);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.25)) * 0.6;
  }
  conv.buffer = ir;
  const wet = ctx.createGain();
  wet.gain.value = 0.35;
  out.connect(ctx.destination);
  out.connect(conv).connect(wet).connect(ctx.destination);
  const noise = ctx.createBuffer(1, sr, sr);
  noise.getChannelData(0).forEach((_, i, a) => (a[i] = Math.random() * 2 - 1));
  for (const s of syllables) {
    // formanty: dwa pasma, przejście samogłoski (np. „eł”, „dzew”)
    const f1 = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter();
    f1.type = f2.type = 'bandpass';
    f1.Q.value = 5; f2.Q.value = 7;
    f1.frequency.setValueAtTime(s.f1, s.t);
    f2.frequency.setValueAtTime(s.f2, s.t);
    if (s.f1b) f1.frequency.linearRampToValueAtTime(s.f1b, s.t + s.d);
    if (s.f2b) f2.frequency.linearRampToValueAtTime(s.f2b, s.t + s.d);
    const g2 = ctx.createGain(); g2.gain.value = 0.6;
    const vox = ctx.createGain();
    vox.connect(f1).connect(out);
    vox.connect(f2).connect(g2).connect(out);
    for (let v = 0; v < voices; v++) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      const f = base * (0.8 + Math.random() * 0.5);
      const t0 = Math.max(0, s.t + rnd(-0.04, 0.05));
      o.frequency.setValueAtTime(f, t0);
      o.frequency.linearRampToValueAtTime(f * rnd(0.92, 1.0), t0 + s.d);
      const e = ctx.createGain();
      e.gain.setValueAtTime(0, t0);
      e.gain.linearRampToValueAtTime(0.05, t0 + 0.05);
      e.gain.setValueAtTime(0.05, t0 + s.d - 0.08);
      e.gain.linearRampToValueAtTime(0, t0 + s.d + rnd(0.05, 0.15));
      o.connect(e).connect(vox);
      o.start(t0);
      o.stop(t0 + s.d + 0.3);
    }
    // spółgłoska na początku (k, dz) albo syk na końcu (s)
    if (s.noise || s.hiss) {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const f = ctx.createBiquadFilter();
      f.type = s.hiss ? 'highpass' : 'bandpass';
      f.frequency.value = s.hiss ? 4500 : 1800;
      const e = ctx.createGain();
      const at = Math.max(0, s.hiss ? s.t + s.d - 0.05 : s.t - 0.02);
      const len = s.hiss ? 0.22 : 0.06;
      e.gain.setValueAtTime(0, at);
      e.gain.linearRampToValueAtTime(s.hiss ? 0.25 : 0.4 * (s.noise ?? 1), at + 0.02);
      e.gain.linearRampToValueAtTime(0, at + len);
      src.connect(f).connect(e).connect(out);
      src.start(at, Math.random() * 0.5, len + 0.05);
    }
  }
  // klaskanie: setki dłoni z rozrzutem
  for (const t of claps) {
    for (let k = 0; k < 30; k++) {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = rnd(1100, 2600);
      f.Q.value = 1.4;
      const e = ctx.createGain();
      const at = t + rnd(-0.03, 0.05);
      e.gain.setValueAtTime(0.22, at);
      e.gain.exponentialRampToValueAtTime(0.001, at + 0.03);
      src.connect(f).connect(e).connect(out);
      src.start(at, Math.random() * 0.8, 0.05);
    }
  }
  return ctx.startRendering();
}

/** „Eł-Ka-Es!” ×2 z klaskaniem (2 s takt) */
function lksChant() {
  const syl = [];
  for (const t0 of [0, 2.0]) {
    syl.push({ t: t0, d: 0.32, f1: 520, f2: 1800, f1b: 380, f2b: 900 });          // eł
    syl.push({ t: t0 + 0.42, d: 0.3, f1: 760, f2: 1250, noise: 1 });                // ka
    syl.push({ t: t0 + 0.84, d: 0.36, f1: 520, f2: 1800, hiss: true });             // es
  }
  return chant(syl, 4.2, [1.45, 1.7, 3.45, 3.7]);
}

/** „Wi-dzew!” ×3 */
function widzewChant() {
  const syl = [];
  for (const t0 of [0, 1.3, 2.6]) {
    syl.push({ t: t0, d: 0.3, f1: 300, f2: 2200, f1b: 290, f2b: 2300 });            // wi
    syl.push({ t: t0 + 0.42, d: 0.45, f1: 480, f2: 1750, f1b: 330, f2b: 820, noise: 0.8 });   // dzew
  }
  return chant(syl, 4.2, [], 22, 175);
}

/** ryk trybuny („aaa!”) albo „uuu” po strzale */
function roar(vowel: 'a' | 'u', len: number) {
  const f = vowel === 'a' ? [760, 1250] : [330, 820];
  return chant([{ t: 0.05, d: len, f1: f[0], f2: f[1], f1b: f[0] * 1.08, f2b: f[1] * 1.05 }], len + 1.2, [], 40, 210);
}

interface Recorded { intro: string; loop: string[]; urls: Map<string, string> }

export class CrowdAudio {
  private ctx: AudioContext | null = null;
  private bus!: GainNode;
  private muffle!: BiquadFilterNode;
  private wet!: GainNode;
  private chains = {} as Record<Side, { gain: GainNode; pan: StereoPannerNode }>;
  private bedGain!: GainNode;
  private buffers: { lks?: AudioBuffer; widzew?: AudioBuffer; aaa?: AudioBuffer; uuu?: AudioBuffer } = {};
  private recorded: Recorded | null = null;
  private media: { el: HTMLAudioElement; gain: GainNode }[] = [];
  private current = -1;
  private homeOn = false;
  private awayOn = false;
  private homeNext = 0;
  private awayNext = 0;
  private pauseHome = 0;
  private time = 0;
  private active = false;
  private loading: Promise<void> | null = null;

  constructor(private readonly ambience: Ambience) {}

  private setup(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const a = this.ambience.audio;
    if (!a) return null;
    const ctx = a.ctx;
    this.ctx = ctx;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    this.muffle = ctx.createBiquadFilter();
    this.muffle.type = 'lowpass';
    this.muffle.frequency.value = 18000;
    const conv = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 2.2);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.45));
    }
    conv.buffer = ir;
    this.wet = ctx.createGain();
    this.wet.gain.value = 0;
    this.bus.connect(this.muffle).connect(a.out);
    this.muffle.connect(this.wet).connect(conv).connect(a.out);
    for (const side of ['home', 'away'] as Side[]) {
      const gain = ctx.createGain();
      const pan = ctx.createStereoPanner();
      gain.connect(pan).connect(this.bus);
      this.chains[side] = { gain, pan };
    }
    // szum stadionu: tysiące rozmów, okrzyków (różowy szum w paśmie głosu, wolno falujący)
    const bed = ctx.createBuffer(2, ctx.sampleRate * 6, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = bed.getChannelData(c);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < d.length; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527;
        d[i] = (b0 + b1 + b2 + w * 0.18) * 0.15;
      }
    }
    const src = ctx.createBufferSource();
    src.buffer = bed;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 650;
    bp.Q.value = 0.5;
    this.bedGain = ctx.createGain();
    this.bedGain.gain.value = 0;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.11;
    const lfoAmt = ctx.createGain();
    lfoAmt.gain.value = 0.04;
    lfo.connect(lfoAmt).connect(this.bedGain.gain);
    src.connect(bp).connect(this.bedGain).connect(this.bus);
    src.start();
    lfo.start();
    return ctx;
  }

  /** bufory syntetyczne i (?sv) nagrania dopingu */
  private load() {
    this.loading ??= (async () => {
      const [lks, widzew, aaa, uuu] = await Promise.all([lksChant(), widzewChant(), roar('a', 4), roar('u', 1.6)]);
      this.buffers = { lks, widzew, aaa, uuu };
      if (new URLSearchParams(location.search).has('sv')) {
        const plain = await loadPrivateAsset('assets/doping_sv.enc');
        const b = plain && unpackBundle(plain);
        if (b && b.has('doping.json')) {
          const list = b.json<{ wejscie: string; petla: string[] }>('doping.json');
          const urls = new Map<string, string>();
          for (const f of [list.wejscie, ...list.petla]) urls.set(f, b.url(f, 'audio/webm'));
          this.recorded = { intro: list.wejscie, loop: list.petla, urls };
        }
      }
    })();
    return this.loading;
  }

  /** mecz: szum stadionu, chóry gotowe */
  async start() {
    const ctx = this.setup();
    if (!ctx) return;
    this.active = true;
    this.bus.gain.setTargetAtTime(1, ctx.currentTime, 0.5);
    this.bedGain.gain.setTargetAtTime(0.08, ctx.currentTime, 1);
    await this.load();
  }

  /** zwiedzanie z kibicami ([K]): szum i doping obu trybun bez wejścia drużyn (?sv: nagrania od razu w pętli) */
  async tour() {
    await this.start();
    if (!this.active) return;
    this.homeOn = true;
    this.awayOn = true;
    this.awayNext = this.time + 5;
  }

  /** cisza na trybunach przed wejściem drużyn (mecz po zwiedzaniu z kibicami): doping wygaszony, szum zostaje */
  quiet() {
    this.homeOn = this.awayOn = false;
    if (this.current >= 0) this.fadeRecorded(0);
  }

  stop() {
    this.active = false;
    this.homeOn = this.awayOn = false;
    if (!this.ctx) return;
    this.bus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4);
    for (const m of this.media) { m.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3); setTimeout(() => { if (!this.active) m.el.pause(); }, 1500); }
    this.current = -1;
  }

  /** wejście drużyn: „W naszym mieście Łodzi” (nagranie ?sv) albo chór; potem doping bez przerwy */
  intro() {
    if (!this.ctx || !this.active) return;
    this.homeOn = true;
    this.awayOn = true;
    this.awayNext = this.time + 6;
    if (this.recorded) this.playRecorded(this.recorded.intro);
    else this.homeNext = this.time;
    this.burst('home', 'aaa', 0.6);
  }

  /** stały doping gospodarzy (po wejściu włączony) */
  set home(on: boolean) { this.homeOn = on; }

  /** gol: ryk strzelców; gospodarze po golu gości milkną na chwilę */
  goal(side: Side) {
    this.burst(side, 'aaa', 1.4);
    if (side === 'away') { this.pauseHome = 18; this.fadeRecorded(0.15); }
    else this.fadeRecorded(1);
    if (side === 'away') this.awayNext = this.time + 2;
  }

  /** strzał: „uuu” trybuny strzelających */
  shot(side: Side) { this.burst(side, 'uuu', 0.8); }

  /** 0: otwarte boisko, 1: w tunelu (przytłumione, z pogłosem) */
  setTunnel(t: number) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.muffle.frequency.setTargetAtTime(18000 * (1 - t) + 650 * t, now, 0.25);
    this.wet.gain.setTargetAtTime(0.55 * t, now, 0.25);
    this.bus.gain.setTargetAtTime(this.active ? 1 - 0.45 * t : 0, now, 0.25);
  }

  /** słuchacz: panorama i głośność trybun */
  listen(pos: THREE.Vector3, yaw: number) {
    if (!this.ctx) return;
    for (const side of ['home', 'away'] as Side[]) {
      const s = SOURCE[side], c = this.chains[side];
      const dx = s.x - pos.x, dz = s.z - pos.z, d = Math.hypot(dx, dz);
      const rx = dx * Math.cos(yaw) - dz * Math.sin(yaw);
      c.pan.pan.setTargetAtTime(THREE.MathUtils.clamp(rx / Math.max(d, 1) * 0.8, -0.8, 0.8), this.ctx.currentTime, 0.1);
      c.gain.gain.setTargetAtTime((side === 'home' ? 1 : 0.75) / (1 + d / 70), this.ctx.currentTime, 0.2);
    }
  }

  update(dt: number) {
    if (!this.ctx || !this.active) return;
    this.time += dt;
    this.pauseHome = Math.max(0, this.pauseHome - dt);
    if (this.pauseHome <= 0 && this.recorded && this.homeOn && this.current >= 0 && this.media[this.current].gain.gain.value < 0.5) this.fadeRecorded(1);
    // nagrania: następny kawałek 2 s przed końcem bieżącego
    if (this.recorded && this.homeOn && this.current >= 0) {
      const el = this.media[this.current].el;
      if (el.duration && el.duration - el.currentTime < 2.2) {
        const loop = this.recorded.loop;
        this.playRecorded(loop[Math.floor(Math.random() * loop.length)]);
      }
    } else if (this.recorded && this.homeOn && this.current < 0) {
      this.playRecorded(this.recorded.loop[0]);
    }
    // chór syntetyczny: co kilka–kilkanaście sekund
    if (!this.recorded && this.homeOn && this.pauseHome <= 0 && this.time >= this.homeNext && this.buffers.lks) {
      this.play('home', this.buffers.lks, 0.55);
      this.homeNext = this.time + this.buffers.lks.duration + rnd(1, 7);
    }
    if (this.awayOn && this.time >= this.awayNext && this.buffers.widzew) {
      this.play('away', this.buffers.widzew, 0.5);
      this.awayNext = this.time + this.buffers.widzew.duration + rnd(6, 18);
    }
  }

  private play(side: Side, buf: AudioBuffer, gain: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rnd(0.97, 1.03);
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(this.chains[side].gain);
    src.start();
  }

  private burst(side: Side, kind: 'aaa' | 'uuu', gain: number) {
    const b = this.buffers[kind];
    if (b && this.ctx) this.play(side, b, gain);
  }

  /** nagranie z paczki ?sv: dwa elementy <audio> na zmianę, przenikanie 2 s */
  private playRecorded(name: string) {
    const ctx = this.ctx!;
    if (this.media.length === 0) {
      for (let i = 0; i < 2; i++) {
        const el = new Audio();
        el.preload = 'auto';
        const node = ctx.createMediaElementSource(el);
        const gain = ctx.createGain();
        gain.gain.value = 0;
        node.connect(gain).connect(this.chains.home.gain);
        this.media.push({ el, gain });
      }
    }
    const prev = this.current >= 0 ? this.media[this.current] : null;
    this.current = (this.current + 1) % 2;
    const m = this.media[this.current];
    m.el.src = this.recorded!.urls.get(name)!;
    m.el.currentTime = 0;
    void m.el.play().catch(() => {});
    const now = ctx.currentTime;
    m.gain.gain.cancelScheduledValues(now);
    m.gain.gain.setValueAtTime(0, now);
    m.gain.gain.linearRampToValueAtTime(this.pauseHome > 0 ? 0.15 : 1, now + 2);
    if (prev) {
      prev.gain.gain.cancelScheduledValues(now);
      prev.gain.gain.setValueAtTime(prev.gain.gain.value, now);
      prev.gain.gain.linearRampToValueAtTime(0, now + 2);
      const el = prev.el;
      setTimeout(() => el.pause(), 2300);
    }
  }

  private fadeRecorded(v: number) {
    if (!this.ctx || this.current < 0) return;
    this.media[this.current].gain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.8);
  }
}

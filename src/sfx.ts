import * as THREE from 'three';
import type { Ambience } from './ambience';

/**
 * Dźwięki meczu bez nagrań (WebAudio, wspólny kontekst z src/ambience.ts): gwizdek z kulką, uderzenie piłki,
 * prowadzenie, kroki (murawa; korki na betonie w tunelu z pogłosem), słupek, siatka, odbicie, zderzenie ciał,
 * świst ręki, oddech zmęczonego zawodnika. Głośność i panorama od położenia względem słuchacza (kamery).
 */
export type Surface = 'grass' | 'concrete';

export class Sfx {
  private ctx: AudioContext | null = null;
  private dry!: GainNode;
  private wet!: GainNode;
  private noise!: AudioBuffer;
  private breathGain: GainNode | null = null;
  private breathLfo: OscillatorNode | null = null;
  private readonly ear = new THREE.Vector3();
  private earYaw = 0;
  private reverbLevel = 0;

  constructor(private readonly ambience: Ambience) {}

  private ready(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const a = this.ambience.audio;
    if (!a) return null;
    const ctx = a.ctx;
    this.ctx = ctx;
    this.dry = ctx.createGain();
    this.dry.connect(a.out);
    // pogłos (tunel, pod trybuną): odpowiedź impulsowa z zanikającego szumu
    const conv = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 1.4);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.28));
    }
    conv.buffer = ir;
    this.wet = ctx.createGain();
    this.wet.gain.value = 0;
    this.dry.connect(this.wet).connect(conv).connect(a.out);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }

  /** słuchacz (kamera) i ile pogłosu (0: otwarte boisko, 1: tunel) */
  listen(pos: THREE.Vector3, yaw: number, reverb: number) {
    this.ear.copy(pos);
    this.earYaw = yaw;
    if (this.ctx && Math.abs(reverb - this.reverbLevel) > 0.02) {
      this.reverbLevel = reverb;
      this.wet.gain.setTargetAtTime(reverb * 0.55, this.ctx.currentTime, 0.2);
    }
  }

  /** wyjście z głośnością i panoramą od położenia `at` (null: przy słuchaczu) */
  private out(ctx: AudioContext, at: THREE.Vector3 | null, gain: number): AudioNode | null {
    let g = gain, pan = 0;
    if (at) {
      const dx = at.x - this.ear.x, dz = at.z - this.ear.z;
      const d = Math.hypot(dx, dz, at.y - this.ear.y);
      g *= 1 / (1 + d / 7);
      if (g < 0.004) return null;
      // kamera patrzy w −z przy yaw 0; prawo to +x
      const rx = dx * Math.cos(this.earYaw) - dz * Math.sin(this.earYaw);
      pan = d > 0.3 ? Math.max(-0.85, Math.min(0.85, rx / d)) : 0;
    }
    const gn = ctx.createGain();
    gn.gain.value = g;
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    gn.connect(p).connect(this.dry);
    return gn;
  }

  private burst(ctx: AudioContext, dest: AudioNode, t: number, dur: number, type: BiquadFilterType, freq: number, q: number, gain: number) {
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random() * 0.5, dur + 0.05);
  }

  private tone(ctx: AudioContext, dest: AudioNode, t: number, f0: number, f1: number, dur: number, gain: number, type: OscillatorType = 'sine') {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** gwizdek: krótki (aut, faul), długi (rozpoczęcie, gol), trzy (koniec) */
  whistle(kind: 'short' | 'long' | 'end') {
    const ctx = this.ready();
    if (!ctx) return;
    const parts = kind === 'short' ? [[0, 0.32]] : kind === 'long' ? [[0, 1.0]] : [[0, 0.45], [0.6, 0.45], [1.2, 1.4]];
    const dest = this.out(ctx, null, 0.16);
    if (!dest) return;
    for (const [s, len] of parts) {
      const t = ctx.currentTime + 0.02 + s;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(1, t + 0.025);
      env.gain.setValueAtTime(1, t + len - 0.06);
      env.gain.linearRampToValueAtTime(0, t + len);
      // kulka w gwizdku: tremolo ~30 Hz, lekko pływające
      const trem = ctx.createGain();
      trem.gain.value = 0.55;
      const lfo = ctx.createOscillator();
      lfo.frequency.setValueAtTime(26 + Math.random() * 8, t);
      lfo.frequency.linearRampToValueAtTime(31 + Math.random() * 6, t + len);
      const depth = ctx.createGain();
      depth.gain.value = 0.45;
      lfo.connect(depth).connect(trem.gain);
      for (const [f, a] of [[2880, 0.7], [2935, 0.45], [5790, 0.08]]) {
        const o = ctx.createOscillator();
        o.frequency.setValueAtTime(f * 0.97, t);
        o.frequency.linearRampToValueAtTime(f, t + 0.06);
        const g = ctx.createGain();
        g.gain.value = a;
        o.connect(g).connect(trem);
        o.start(t);
        o.stop(t + len + 0.02);
      }
      trem.connect(env).connect(dest);
      lfo.start(t);
      lfo.stop(t + len + 0.02);
      this.burst(ctx, dest, t, len, 'bandpass', 3000, 2, 0.12);
    }
  }

  /** uderzenie piłki: siła 0..1 */
  kick(power: number, at: THREE.Vector3 | null) {
    const ctx = this.ready();
    if (!ctx) return;
    const dest = this.out(ctx, at, 0.35 + 0.65 * power);
    if (!dest) return;
    const t = ctx.currentTime;
    this.tone(ctx, dest, t, 170 - 50 * power, 48, 0.09 + 0.07 * power, 0.9);
    this.burst(ctx, dest, t, 0.035 + 0.02 * power, 'bandpass', 1500 + 600 * power, 1.1, 0.9);
    this.burst(ctx, dest, t, 0.012, 'highpass', 4500, 0.7, 0.35 * power);
  }

  /** dotknięcie przy prowadzeniu, przyjęcie */
  touch(at: THREE.Vector3 | null, k = 1) {
    const ctx = this.ready();
    if (!ctx) return;
    const dest = this.out(ctx, at, 0.18 * k);
    if (!dest) return;
    const t = ctx.currentTime;
    this.tone(ctx, dest, t, 150, 70, 0.06, 0.8);
    this.burst(ctx, dest, t, 0.025, 'bandpass', 1100, 1, 0.5);
  }

  /** krok: murawa (stłumiony) albo beton (korki stukają, pogłos tunelu) */
  step(at: THREE.Vector3 | null, surface: Surface, weight = 1) {
    const ctx = this.ready();
    if (!ctx) return;
    const dest = this.out(ctx, at, (surface === 'concrete' ? 0.2 : 0.13) * weight);
    if (!dest) return;
    const t = ctx.currentTime;
    if (surface === 'grass') {
      this.burst(ctx, dest, t, 0.07, 'lowpass', 420, 0.7, 0.9);
      this.burst(ctx, dest, t + 0.005, 0.03, 'bandpass', 2600, 0.8, 0.12);
    } else {
      // (korki: kilka stuknięć w kilkunastu ms)
      this.burst(ctx, dest, t, 0.03, 'lowpass', 600, 0.7, 0.5);
      for (let i = 0; i < 3; i++) this.burst(ctx, dest, t + i * (0.004 + Math.random() * 0.006), 0.012, 'bandpass', 3200 + Math.random() * 1800, 3, 0.45);
    }
  }

  /** odbicie piłki od murawy */
  bounce(strength: number, at: THREE.Vector3) {
    const ctx = this.ready();
    if (!ctx || strength < 1) return;
    const dest = this.out(ctx, at, Math.min(1, strength / 10) * 0.4);
    if (!dest) return;
    this.tone(ctx, dest, ctx.currentTime, 120, 60, 0.07, 0.8);
    this.burst(ctx, dest, ctx.currentTime, 0.03, 'bandpass', 900, 1, 0.4);
  }

  /** słupek, poprzeczka: metaliczne „dzyń” */
  post(strength: number, at: THREE.Vector3) {
    const ctx = this.ready();
    if (!ctx) return;
    const dest = this.out(ctx, at, Math.min(1, 0.25 + strength / 18));
    if (!dest) return;
    const t = ctx.currentTime;
    for (const [f, d, a] of [[540, 0.9, 0.5], [1410, 0.6, 0.35], [2350, 0.4, 0.25], [3720, 0.25, 0.15]]) this.tone(ctx, dest, t, f, f * 0.995, d, a);
    this.tone(ctx, dest, t, 140, 60, 0.1, 0.7);
  }

  /** piłka w siatce */
  net(strength: number, at: THREE.Vector3) {
    const ctx = this.ready();
    if (!ctx || strength < 2) return;
    const dest = this.out(ctx, at, Math.min(1, strength / 20));
    if (!dest) return;
    const t = ctx.currentTime;
    this.burst(ctx, dest, t, 0.45, 'bandpass', 1300, 0.8, 0.5);
    this.burst(ctx, dest, t, 0.2, 'lowpass', 300, 0.7, 0.6);
  }

  /** zderzenie ciał (przepchnięcie, wślizg w nogi) */
  thud(at: THREE.Vector3 | null, k = 1) {
    const ctx = this.ready();
    if (!ctx) return;
    const dest = this.out(ctx, at, 0.5 * k);
    if (!dest) return;
    const t = ctx.currentTime;
    this.tone(ctx, dest, t, 95, 42, 0.18, 1);
    this.burst(ctx, dest, t, 0.09, 'lowpass', 520, 0.8, 0.8);
    this.burst(ctx, dest, t, 0.03, 'bandpass', 900, 1.2, 0.08);       // koszulka
  }

  /** wślizg: szurnięcie po murawie (niski szum, opadający) */
  slide(at: THREE.Vector3 | null) {
    const ctx = this.ready();
    if (!ctx) return;
    const dest = this.out(ctx, at, 0.32);
    if (!dest) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 0.5;
    f.frequency.setValueAtTime(900, t);
    f.frequency.exponentialRampToValueAtTime(260, t + 0.55);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.9, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random() * 0.3, 0.65);
    this.tone(ctx, dest, t, 70, 45, 0.25, 0.5);
  }

  /** zamach ręką w powietrzu */
  whoosh() {
    const ctx = this.ready();
    if (!ctx) return;
    const dest = this.out(ctx, null, 0.12);
    if (!dest) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.4;
    f.frequency.setValueAtTime(500, t);
    f.frequency.exponentialRampToValueAtTime(2200, t + 0.16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(1, t + 0.07);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    src.connect(f).connect(g).connect(dest);
    src.start(t, 0, 0.25);
  }

  /**
   * oddech zmęczonego zawodnika: krótkie wdechy i dłuższe wydechy (szum z formantem jak „h”), słyszalny dopiero
   * przy dużym zmęczeniu i cicho — nie ciągłe szuranie
   */
  breath(level: number) {
    const ctx = this.ready();
    if (!ctx) return;
    if (!this.breathGain) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 500;
      const f = ctx.createBiquadFilter();
      f.type = 'peaking';
      f.frequency.value = 1500;
      f.Q.value = 1.2;
      f.gain.value = 8;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3200;
      const amp = ctx.createGain();
      amp.gain.value = 0;
      // obwiednia oddechu: tylko szczyt fali (wdech/wydech), między nimi cisza
      this.breathLfo = ctx.createOscillator();
      this.breathLfo.frequency.value = 0.5;
      const shape = ctx.createWaveShaper();
      shape.curve = new Float32Array(Array.from({ length: 65 }, (_, i) => Math.max(0, (i / 32 - 1) - 0.35) ** 2 * 2.4));
      this.breathLfo.connect(shape).connect(amp.gain);
      this.breathGain = ctx.createGain();
      this.breathGain.gain.value = 0;
      src.connect(hp).connect(f).connect(lp).connect(amp).connect(this.breathGain).connect(this.dry);
      src.start();
      this.breathLfo.start();
    }
    const t = ctx.currentTime;
    this.breathGain.gain.setTargetAtTime(Math.max(0, level - 0.55) * 0.22, t, 0.6);
    this.breathLfo!.frequency.setTargetAtTime(0.4 + level * 0.6, t, 0.6);
  }
}

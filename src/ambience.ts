/**
 * Dźwięk pogody bez nagrań (WebAudio, bufory syntetyzowane przy pierwszym użyciu, wzór: winter/src/sfx.js):
 * deszcz z trzech warstw (szum kropel na murawie i trybunach, pojedyncze grube krople, niski szum dalekiego deszczu),
 * grzmot po błyskawicy z opóźnieniem dźwięku (343 m/s): bliski z trzaskiem, daleki jako niski pomruk.
 * W hali i tunelach pod trybuną główną przytłumiony. [M] wycisza. AudioContext startuje przy pierwszym geście.
 */

function buffer(ctx: AudioContext, seconds: number, fill: (d: Float32Array, sr: number) => void, channels = 1) {
  const sr = ctx.sampleRate;
  const b = ctx.createBuffer(channels, Math.floor(sr * seconds), sr);
  for (let c = 0; c < channels; c++) fill(b.getChannelData(c), sr);
  return b;
}

/** szum różowy (Paul Kellet, wersja ekonomiczna) */
function pink(d: Float32Array) {
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
  }
}

/** zapętlony bufor bez trzasku na styku: wygenerowany dłuższy, końcówka przenikana w początek */
function loopBuffer(ctx: AudioContext, seconds: number, channels: number, gen: (d: Float32Array) => void, fade = 0.25) {
  const sr = ctx.sampleRate, n = Math.floor(sr * seconds), f = Math.floor(sr * fade);
  const b = ctx.createBuffer(channels, n, sr);
  for (let c = 0; c < channels; c++) {
    const tmp = new Float32Array(n + f);
    gen(tmp);
    for (let i = 0; i < f; i++) tmp[i] = tmp[i] * (i / f) + tmp[n + i] * (1 - i / f);
    b.getChannelData(c).set(tmp.subarray(0, n));
  }
  return b;
}

/** grube krople: krótkie stłumione stuknięcia w losowych chwilach */
function drops(d: Float32Array, sr: number) {
  const rate = 70;
  for (let i = 0; i < d.length; i++) {
    if (Math.random() > rate / sr) continue;
    const amp = 0.15 + Math.random() * 0.5;
    const f = 1800 + Math.random() * 3500;
    const L = Math.floor(sr * (0.004 + Math.random() * 0.01));
    for (let j = 0; j < L && i + j < d.length; j++) {
      const t = j / sr;
      d[i + j] += amp * Math.exp(-t * 600) * (Math.sin(2 * Math.PI * f * t) * 0.6 + (Math.random() * 2 - 1) * 0.4);
    }
  }
}

/** grzmot: `near` 0..1 (1: uderzenie kilkaset metrów od stadionu) */
function thunder(ctx: AudioContext, near: number) {
  const len = 5 + Math.random() * 4 - near * 1.5;
  return buffer(ctx, len, (d, sr) => {
    // szum brązowy (całkowany biały) z kilkoma narastającymi i gasnącymi pomrukami
    let b = 0;
    const rolls = Array.from({ length: 4 + Math.floor(Math.random() * 4) }, (_, k) =>
      [k === 0 ? 0 : Math.random() * len * 0.7, 0.4 + Math.random() * 1.8, (k === 0 ? 1 : 0.35 + Math.random() * 0.6)]);
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      b = 0.995 * b + 0.05 * (Math.random() * 2 - 1);
      let env = 0;
      for (const [s, l, a] of rolls) if (t >= s) env += a * (1 - Math.exp(-(t - s) * 12)) * Math.exp(-(t - s) / l);
      d[i] = b * env * Math.min(1, (len - t) / 0.6);
    }
    // bliskie uderzenie: trzask (jasny szum, kilkadziesiąt ms) na początku
    if (near > 0.5) {
      for (let i = 0; i < sr * 0.25; i++) {
        const t = i / sr;
        d[i] += (near - 0.4) * 1.2 * (Math.random() * 2 - 1) * Math.exp(-t * 22) * (1 + Math.sin(t * 900));
      }
    }
    let m = 0;
    for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i]));
    for (let i = 0; i < d.length; i++) d[i] /= m || 1;
  }, 1);
}

export class Ambience {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private rainGain!: GainNode;
  private muffle!: BiquadFilterNode;
  private thunderBus!: GainNode;
  private rain = 0;
  private indoor = 0;
  // grzmoty wygenerowane zawczasu (kilkanaście ms każdy): [bliskość, bufor]
  private thunders: [number, AudioBuffer][] = [];
  muted = false;

  constructor() {
    // kontekst powstaje przy pierwszym geście; przeglądarka potrafi go potem wstrzymać (karta w tle, polityka
    // autoodtwarzania, zmiana urządzenia wyjściowego) — każdy kolejny gest go wznawia
    const start = () => { this.start(); if (this.ctx?.state === 'suspended') void this.ctx.resume(); };
    window.addEventListener('pointerdown', start);
    window.addEventListener('keydown', start);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && this.ctx?.state === 'suspended') void this.ctx.resume(); });
  }

  private start() {
    if (this.ctx) return;
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(ctx.destination);
    // pod dachem: dolnoprzepustowy (tunel, hala), w polu otwarty
    this.muffle = ctx.createBiquadFilter();
    this.muffle.type = 'lowpass';
    this.muffle.frequency.value = 18000;
    this.muffle.connect(this.master);
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    this.rainGain.connect(this.muffle);
    this.thunderBus = ctx.createGain();
    this.thunderBus.connect(this.muffle);

    const loop = (buf: AudioBuffer, setup: (src: AudioBufferSourceNode) => AudioNode) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      setup(src).connect(this.rainGain);
      src.start(0, Math.random() * buf.duration);
    };
    // szum deszczu (stereo, różne kanały): pasmo 1–8 kHz
    const hiss = loopBuffer(ctx, 7, 2, pink);
    loop(hiss, (src) => {
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 8000;
      const g = ctx.createGain(); g.gain.value = 0.55;
      src.connect(hp).connect(lp).connect(g);
      return g;
    });
    // grube krople na bliskich powierzchniach
    const dropBuf = loopBuffer(ctx, 5, 2, (d) => drops(d, ctx.sampleRate));
    loop(dropBuf, (src) => { const g = ctx.createGain(); g.gain.value = 0.35; src.connect(g); return g; });
    // daleki deszcz nad miastem: niski, z wolnymi falami natężenia
    const rumble = loopBuffer(ctx, 9, 1, pink);
    loop(rumble, (src) => {
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
      const g = ctx.createGain(); g.gain.value = 0.7;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.06;
      const amt = ctx.createGain(); amt.gain.value = 0.25;
      lfo.connect(amt).connect(g.gain);
      lfo.start();
      src.connect(lp).connect(g);
      return g;
    });
    this.apply();
    // (rozłożone w czasie, poza klatką, w której zaczął się dźwięk)
    [0.95, 0.75, 0.35, 0.1].forEach((near, i) => setTimeout(() => this.thunders.push([near, thunder(ctx, near)]), 400 + i * 700));
  }

  /** wspólny kontekst i wyjście dla efektów meczu (src/sfx.ts); null przed pierwszym gestem */
  get audio(): { ctx: AudioContext; out: AudioNode } | null {
    return this.ctx ? { ctx: this.ctx, out: this.master } : null;
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.1);
  }

  /** natężenie deszczu 0..1 i czy słuchacz jest pod dachem (0..1) */
  update(rain: number, indoor: number) {
    if (rain === this.rain && Math.abs(indoor - this.indoor) < 0.01) return;
    this.rain = rain;
    this.indoor = indoor;
    this.apply();
  }

  private apply() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.rainGain.gain.setTargetAtTime(this.rain * (1 - 0.45 * this.indoor), t, 0.8);
    this.muffle.frequency.setTargetAtTime(18000 - 17000 * this.indoor, t, 0.3);
  }

  /** błyskawica w odległości `distance` m: grzmot po distance / 343 s */
  strike(distance: number) {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    const near = Math.max(0, Math.min(1, 1 - (distance - 400) / 4000));
    if (!this.thunders.length) return;
    const pick = this.thunders.reduce((a, b) => (Math.abs(b[0] - near) < Math.abs(a[0] - near) ? b : a));
    const src = ctx.createBufferSource();
    src.buffer = pick[1];
    src.playbackRate.value = 0.9 + Math.random() * 0.2;       // (ten sam bufor nie brzmi dwa razy tak samo)
    // (dalekie grzmoty tracą wysokie tony w powietrzu)
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 180 + 2600 * near * near;
    const g = ctx.createGain();
    g.gain.value = 0.35 + 0.65 * near;
    src.connect(lp).connect(g).connect(this.thunderBus);
    src.start(ctx.currentTime + distance / 343);
  }
}

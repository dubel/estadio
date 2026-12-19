import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';

/**
 * Pogoda (klawisz [O]): pochmurne popołudnie (HDRI), upalne bezchmurne popołudnie (niebo z modelu atmosfery,
 * three/Sky), mgła, burza z deszczem i błyskawicami. Każda ma wariant dzienny i nocny (jupitery, [L]).
 * Presety czyta src/lighting.ts; deszcz i niebo są tutaj.
 */
export type Weather = 'pochmurno' | 'upal' | 'mgla' | 'burza';
export const WEATHERS: Weather[] = ['pochmurno', 'upal', 'mgla', 'burza'];
export const WEATHER_LABEL: Record<Weather, string> = {
  pochmurno: 'Pochmurno', upal: 'Upał', mgla: 'Mgła', burza: 'Burza'
};

export interface DayPreset {
  date: Date;                 // położenie słońca (Łódź)
  sky: 'hdri' | 'atmosfera' | 'mgla';
  sunIntensity: number;
  sunColor: number;
  shadowRadius: number;       // miękkość cienia słońca (PCF)
  environment: number;        // natężenie IBL nieba
  background: number;         // jasność tła (HDRI)
  fog: number;
  fogDensity: number;
  exposure: number;
  shadow: number;             // siła miękkich cieni zawodników (src/team.ts)
}

export interface NightPreset {
  fog: number;
  fogDensity: number;
  background: number;
  haze: number;               // rozpraszanie światła jupiterów (src/postfx.ts)
}

export interface Preset {
  day: DayPreset;
  night: NightPreset;
  rain: number;               // 0..1
  wet: number;                // mokra murawa 0..1 (src/pitch.ts)
  lightning: boolean;
}

// Pochmurne popołudnie meczowe 17.09.2011, 16:00; upał: 20.07.2011, 17:30 (CEST, słońce na zachodzie ok. 33°:
// cień trybuny głównej kładzie się na murawie)
const SEPT = new Date('2011-09-17T14:00:00Z');
const JULY = new Date('2011-07-20T15:30:00Z');

export const PRESETS: Record<Weather, Preset> = {
  pochmurno: {
    day: { date: SEPT, sky: 'hdri', sunIntensity: 1.1, sunColor: 0xfff4e6, shadowRadius: 3, environment: 1.0, background: 1.0,
      fog: 0xaab2b9, fogDensity: 0.0012, exposure: 0.85, shadow: 0.4 },
    night: { fog: 0x070b12, fogDensity: 0.005, background: 0x070b12, haze: 0.0007 },
    rain: 0, wet: 0, lightning: false
  },
  upal: {
    // (ciepłe słońce, ostre cienie; lekka mgiełka upału w oddali; noc pogodna)
    day: { date: JULY, sky: 'atmosfera', sunIntensity: 4.2, sunColor: 0xfff0d8, shadowRadius: 1, environment: 0.28,
      background: 1.0, fog: 0xc0cdd8, fogDensity: 0.0007, exposure: 0.5, shadow: 0.62 },
    night: { fog: 0x060a12, fogDensity: 0.0022, background: 0x04070e, haze: 0.00025 },
    rain: 0, wet: 0, lightning: false
  },
  mgla: {
    // (gęsta mgła: drugi koniec boiska ledwie widać, słońca prawie nie ma; nocą świeci w niej światło jupiterów)
    day: { date: SEPT, sky: 'mgla', sunIntensity: 0.35, sunColor: 0xf2f2ee, shadowRadius: 6, environment: 0.8,
      background: 1.0, fog: 0xc4c8cb, fogDensity: 0.0105, exposure: 0.92, shadow: 0.16 },
    night: { fog: 0x22262b, fogDensity: 0.011, background: 0x1a1d21, haze: 0.0045 },
    rain: 0, wet: 0.3, lightning: false
  },
  burza: {
    day: { date: SEPT, sky: 'hdri', sunIntensity: 0.2, sunColor: 0xdfe6f0, shadowRadius: 6, environment: 0.42,
      background: 0.32, fog: 0x5b626a, fogDensity: 0.0035, exposure: 1.05, shadow: 0.12 },
    night: { fog: 0x0b0e13, fogDensity: 0.0065, background: 0x07090d, haze: 0.0022 },
    rain: 1, wet: 1, lightning: true
  }
};

/** Niebo upalnego popołudnia: three/Sky jako tło (kostka pod far kamery) i jego PMREM jako IBL. */
export class AtmosphereSky {
  readonly mesh = new Sky();
  private env: THREE.Texture | null = null;

  constructor() {
    this.mesh.scale.setScalar(1800);           // (narożniki kostki ~1560 m < far kamery 2000 m)
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    const u = this.mesh.material.uniforms;
    u.turbidity.value = 3.2;
    u.rayleigh.value = 1.4;
    u.mieCoefficient.value = 0.004;
    u.mieDirectionalG.value = 0.82;
  }

  setSun(dir: THREE.Vector3) {
    this.mesh.material.uniforms.sunPosition.value.copy(dir);
    this.env?.dispose();
    this.env = null;
  }

  /** IBL z nieba (liczone raz na położenie słońca) */
  environment(renderer: THREE.WebGLRenderer) {
    if (!this.env) {
      const scene = new THREE.Scene();
      const copy = new Sky();
      copy.scale.setScalar(1000);
      copy.material.uniforms = THREE.UniformsUtils.clone(this.mesh.material.uniforms);
      scene.add(copy);
      const pmrem = new THREE.PMREMGenerator(renderer);
      this.env = pmrem.fromScene(scene, 0, 1, 3000).texture;
      pmrem.dispose();
      copy.geometry.dispose();
      copy.material.dispose();
    }
    return this.env;
  }
}

/**
 * Deszcz: krople jako krótkie odcinki w prostopadłościanie wokół kamery (położenie zawijane modulo w shaderze —
 * bez aktualizacji buforów), ukośne od wiatru, zanikające z odległością. Pod daszkiem trybuny głównej i w niej
 * (x < −44,5, nisko) nie pada.
 */
export class Rain {
  readonly mesh: THREE.LineSegments;
  private readonly uniforms = {
    time: { value: 0 }, eye: { value: new THREE.Vector3() }, amount: { value: 0 }, light: { value: 1 }
  };

  constructor(count = 9000) {
    const seed = new Float32Array(count * 2 * 4);
    const end = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const s = [Math.random(), Math.random(), Math.random(), Math.random()];
      seed.set(s, i * 8);
      seed.set(s, i * 8 + 4);
      end[i * 2 + 1] = 1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 2 * 3), 3));
    geo.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    geo.setAttribute('end', new THREE.BufferAttribute(end, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false,
      vertexShader: /* glsl */ `
        uniform float time, amount; uniform vec3 eye;
        attribute vec4 seed; attribute float end;
        varying float vEnd, vFade; varying vec3 vWorld;
        const vec3 BOX = vec3(64.0, 34.0, 64.0);
        void main() {
          vec3 vel = vec3(1.6, -8.5 - 2.5 * seed.w, 0.7);
          vec3 p = seed.xyz * BOX + vel * time;
          p = mod(p - eye + BOX * 0.5, BOX) - BOX * 0.5 + eye;
          p -= normalize(vel) * 0.55 * end;                       // ogon kropli
          vEnd = end;
          vWorld = p;
          float keep = step(seed.w, amount);                       // natężenie: ułamek kropel
          vFade = keep * (1.0 - smoothstep(12.0, 32.0, distance(p, eye)));
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float light;
        varying float vEnd, vFade; varying vec3 vWorld;
        void main() {
          if (vFade <= 0.0) discard;
          // (pod daszkiem sektora dolnego i w trybunie głównej sucho)
          if (vWorld.x < -44.5 && vWorld.y < 6.0 && abs(vWorld.z + 3.0) < 66.0) discard;
          if (vWorld.y < 0.0) discard;
          gl_FragColor = vec4(vec3(0.78, 0.82, 0.88) * light, 0.32 * vFade * (0.4 + 0.6 * vEnd));
        }`
    });
    this.mesh = new THREE.LineSegments(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 2;
  }

  /** amount 0..1; light: jasność kropel (nocą słabiej, w błysku mocniej) */
  update(dt: number, eye: THREE.Vector3, amount: number, light: number) {
    this.mesh.visible = amount > 0;
    this.uniforms.time.value = (this.uniforms.time.value + dt) % 1000;
    this.uniforms.eye.value.copy(eye);
    this.uniforms.amount.value = amount;
    this.uniforms.light.value = light;
  }
}

/**
 * Błyskawice: co 5–14 s seria 2–3 krótkich błysków; zwraca jasność błysku 0..1 (bliższe jaśniejsze).
 * `onStrike(odległość m)` przy każdym uderzeniu — grzmot (src/ambience.ts).
 */
export class Lightning {
  private next = 4 + Math.random() * 6;
  private t = -1;
  private pulses: [number, number][] = [];
  onStrike: ((distance: number) => void) | null = null;

  update(dt: number, on: boolean): number {
    if (!on) { this.t = -1; return 0; }
    this.next -= dt;
    if (this.next <= 0) {
      this.t = 0;
      this.next = 5 + Math.random() * 9;
      const n = 2 + Math.floor(Math.random() * 2);
      const distance = 500 + Math.random() * Math.random() * 6000;       // częściej daleko
      const k = 0.45 + 0.55 * Math.max(0, 1 - distance / 5000);
      this.pulses = Array.from({ length: n }, (_, i) => [i * (0.07 + Math.random() * 0.09), k * (0.6 + Math.random() * 0.4)]);
      this.onStrike?.(distance);
    }
    if (this.t < 0) return 0;
    this.t += dt;
    let f = 0;
    for (const [at, k] of this.pulses) {
      const d = this.t - at;
      if (d >= 0) f = Math.max(f, k * Math.exp(-d * 18));
    }
    if (this.t > 1.2) this.t = -1;
    return f;
  }
}

import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Lighting } from './lighting';
import { loadPrivateAsset } from './private';

/**
 * Drużyna ŁKS w strojach z sezonu 1997/98 (tools/players/: model z klipami Mixamo, koszulki z numerami).
 * [P] kolejno: wybiegnięcie z tunelu harmonijkowego i ustawienie w rzędzie przed trybuną główną, potem rozbiegnięcie
 * na pozycje (4-4-2, południowa połowa); rozgrzewka z piłkami (pary podające, żonglerka, ćwiczenia, strzały na
 * bramkarza); schowanie drużyny. Cienie zawodników to miękkie plamy (od słońca albo od czterech masztów): mapy cieni
 * stadionu są statyczne.
 */

interface Meta { shirt: string; shorts: string; socks: string; hair: string; speeds: Record<string, number> }

/** Pliki drużyny: publiczne z assets/ albo z odszyfrowanej paczki (tools/players/pack.mjs: "LKS1" | nagłówek | dane). */
interface Files { glb(): Promise<ArrayBuffer>; json(): Promise<Meta>; url(path: string): string }

const publicFiles: Files = {
  glb: () => fetch('assets/pilkarze.glb').then((r) => r.arrayBuffer()),
  json: () => fetch('assets/pilkarze.json').then((r) => r.json()),
  url: (p) => `assets/${p}`
};

function unpack(buf: ArrayBuffer): Files | null {
  const head = new TextDecoder().decode(new Uint8Array(buf, 0, 4));
  if (head !== 'LKS1') return null;
  const len = new DataView(buf).getUint32(4, true);
  const index = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, len))) as Record<string, [number, number]>;
  const part = (p: string) => { const [o, n] = index[p]; return buf.slice(8 + len + o, 8 + len + o + n); };
  const urls = new Map<string, string>();
  return {
    glb: async () => part('pilkarze.glb'),
    json: async () => JSON.parse(new TextDecoder().decode(part('pilkarze.json'))),
    url: (p) => {
      if (!urls.has(p)) urls.set(p, URL.createObjectURL(new Blob([part(p)], { type: 'image/webp' })));
      return urls.get(p)!;
    }
  };
}

/** ?sv: prywatny wariant drużyny (model z gry, tylko zaszyfrowany, hasło jak dla otoczenia); bez hasła publiczny */
async function teamFiles(): Promise<Files> {
  if (new URLSearchParams(location.search).has('sv')) {
    const plain = await loadPrivateAsset('assets/pilkarze_sv.enc');
    const files = plain && unpack(plain);
    if (files) return files;
  }
  return publicFiles;
}

// Układ sceny: x na wschód, −z na północ, środek boiska w (0, 0, 0). Tunel harmonijkowy na linii środkowej
// (tools/build_grandstand.py: TUNNEL_Y, drzwi w kanale na x ≈ −51).
const TUNNEL_DOOR = new THREE.Vector3(-50.3, 0, 0);
const TUNNEL_MOUTH = new THREE.Vector3(-43.6, 0, 0);
const LINEUP_X = -4;
// 4-4-2 w południowej połowie (ŁKS broni bramki z = +52,5, patrzy na północ, czyli w −z; prawa strona to +x)
const FORMATION: [number, number][] = [
  [0, 50.4],                                          // bramkarz
  [24, 36], [8, 38.5], [-8, 38.5], [-24, 36],         // obrona
  [26, 19], [9, 21.5], [-9, 21.5], [-26, 19],         // pomoc
  [5, 7], [-3, 1.8]                                    // atak (przy kole środkowym)
];
const NORTH = Math.PI;              // yaw patrzenia w −z (model patrzy w +z przy yaw 0)
const WEST = -Math.PI / 2;
const BALL_R = 0.11;
const HAIR_TINTS = [0xffffff, 0x8a7a6a, 0x4a3c30, 0xb8a080, 0x2a2420];

type Mode = 'off' | 'walkout' | 'warmup' | 'match';
/** stroje (tools/players/kit_textures.py): tekstury w textures/pilkarze/<klub>/ */
export type Kit = 'lks' | 'widzew';
const SOUTH = 0;                    // yaw patrzenia w +z
const yawTo = (from: THREE.Vector3, to: THREE.Vector3) => Math.atan2(to.x - from.x, to.z - from.z);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Piłka z 32 łat (12 czarnych pięciokątów, 20 białych sześciokątów): łata = najbliższy z 32 kierunków, w shaderze. */
function ballMaterial(): THREE.MeshStandardMaterial {
  const ico = new THREE.IcosahedronGeometry(1, 0);
  const p = ico.attributes.position;
  const pent: THREE.Vector3[] = [];
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i).normalize();
    if (!pent.some((q) => q.distanceTo(v) < 1e-3)) pent.push(v);
  }
  const hex: THREE.Vector3[] = [];
  for (let i = 0; i < p.count; i += 3) {
    hex.push(new THREE.Vector3().fromBufferAttribute(p, i).add(new THREE.Vector3().fromBufferAttribute(p, i + 1))
      .add(new THREE.Vector3().fromBufferAttribute(p, i + 2)).normalize());
  }
  const mat = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.45 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.pent = { value: pent };
    s.uniforms.hexa = { value: hex };
    s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec3 vBallDir;\nvoid main() {')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vBallDir = normalize(position);');
    s.fragmentShader = s.fragmentShader.replace('void main() {',
      'varying vec3 vBallDir;\nuniform vec3 pent[12];\nuniform vec3 hexa[20];\nvoid main() {')
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 d = normalize(vBallDir);
      float dp = -1.0, dh = -1.0;
      for (int i = 0; i < 12; ++i) dp = max(dp, dot(d, pent[i]));
      for (int i = 0; i < 20; ++i) dh = max(dh, dot(d, hexa[i]));
      float seam = 1.0 - 0.55 * (1.0 - smoothstep(0.0, 0.006, abs(dp - dh)));
      diffuseColor.rgb *= (dp > dh ? 0.05 : 1.0) * seam;`);
  };
  mat.customProgramCacheKey = () => 'pilka-32-laty';
  return mat;
}

/** Piłka: leży, toczy się, leci łukiem albo jest trzymana (pozycja z funkcji). */
export class Ball {
  readonly mesh: THREE.Mesh;
  private mode: 'rest' | 'roll' | 'fly' | 'hold' | 'free' = 'rest';
  private from = new THREE.Vector3();
  private to = new THREE.Vector3();
  private t = 0;
  private T = 1;
  private arc = 0;
  private holder: (() => THREE.Vector3) | null = null;
  private readonly prev = new THREE.Vector3();

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material) {
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
  }

  get position() { return this.mesh.position; }

  rest(p: THREE.Vector3) { this.mode = 'rest'; this.mesh.position.set(p.x, BALL_R, p.z); }
  /** po ziemi z p do q w czasie T, zwalniając */
  roll(p: THREE.Vector3, q: THREE.Vector3, T: number) { this.start('roll', p, q, T, 0); }
  /** łukiem z p do q (pozycje środka), wierzchołek `arc` m nad cięciwą */
  fly(p: THREE.Vector3, q: THREE.Vector3, T: number, arc: number) { this.start('fly', p, q, T, arc); }
  hold(at: () => THREE.Vector3) { this.mode = 'hold'; this.holder = at; }
  /** pozycję ustawia ktoś inny (żonglerka) */
  free() { this.mode = 'free'; }
  get arrived() { return (this.mode === 'roll' || this.mode === 'fly') ? this.t >= this.T : true; }

  private start(mode: 'roll' | 'fly', p: THREE.Vector3, q: THREE.Vector3, T: number, arc: number) {
    this.mode = mode;
    this.from.copy(p);
    this.to.copy(q);
    if (mode === 'roll') { this.from.y = BALL_R; this.to.y = BALL_R; }
    this.t = 0;
    this.T = T;
    this.arc = arc;
  }

  update(dt: number) {
    const m = this.mesh;
    this.prev.copy(m.position);
    if (this.mode === 'roll' || this.mode === 'fly') {
      this.t = Math.min(this.T, this.t + dt);
      const s = this.t / this.T;
      if (this.mode === 'roll') {
        const e = 1 - (1 - s) * (1 - s) * 0.6 - s * 0.4 * (1 - s);   // zwalnia, ale dociera
        m.position.lerpVectors(this.from, this.to, Math.min(1, e));
      } else {
        m.position.lerpVectors(this.from, this.to, s);
        m.position.y += 4 * this.arc * s * (1 - s);
      }
    } else if (this.mode === 'hold' && this.holder) {
      m.position.copy(this.holder());
    }
    // toczenie: obrót wokół osi poziomej prostopadłej do ruchu
    const dx = m.position.x - this.prev.x, dz = m.position.z - this.prev.z;
    const d = Math.hypot(dx, dz);
    if (d > 1e-5) m.rotateOnWorldAxis(new THREE.Vector3(dz / d, 0, -dx / d), d / BALL_R);
  }
}

interface PlayOpts { loop?: boolean; fade?: number; timeScale?: number; then?: string; offset?: number }

/** Zawodnik: klon modelu, własny mikser, ruch po punktach z animacją biegu dopasowaną do prędkości. */
class Player {
  readonly root = new THREE.Group();
  readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  currentName = '';
  private onceLeft = -1;
  private thenName = '';
  private path: THREE.Vector3[] = [];
  private speed = 0;
  private arrive: (() => void) | null = null;
  private wantYaw: number | null = null;
  yaw = 0;
  readonly bones: Record<'toeR' | 'toeL' | 'head' | 'handL' | 'handR', THREE.Object3D>;

  constructor(model: THREE.Object3D, clips: THREE.AnimationClip[], private readonly speeds: Record<string, number>) {
    this.root.add(model);
    this.mixer = new THREE.AnimationMixer(model);
    for (const c of clips) this.actions.set(c.name, this.mixer.clipAction(c));
    const find = (re: RegExp) => {
      let hit: THREE.Object3D | undefined;
      model.traverse((o) => { if (!hit && re.test(o.name) && !o.name.includes('scaleCompensation')) hit = o; });
      return hit ?? model;
    };
    this.bones = {
      toeR: find(/R_Toe(0|Base)(_\d+)?$/), toeL: find(/L_Toe(0|Base)(_\d+)?$/), head: find(/Head1?(_\d+)?$/),
      handL: find(/L_Hand(_\d+)?$/), handR: find(/R_Hand(_\d+)?$/)
    };
  }

  get pos() { return this.root.position; }
  get forward() { return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  get moving() { return this.path.length > 0; }

  duration(name: string) { return this.actions.get(name)?.getClip().duration ?? 1; }

  action(name: string) { return this.actions.get(name); }

  play(name: string, o: PlayOpts = {}) {
    const a = this.actions.get(name);
    if (!a) return;
    const fade = o.fade ?? 0.25;
    a.reset();
    a.setLoop(o.loop === false ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    a.clampWhenFinished = true;
    a.timeScale = o.timeScale ?? 1;
    if (o.offset) a.time = o.offset;
    a.enabled = true;
    a.play();
    if (this.current && this.current !== a) this.current.crossFadeTo(a, fade, false);
    else a.fadeIn(fade);
    this.current = a;
    this.currentName = name;
    this.onceLeft = o.loop === false ? a.getClip().duration / a.timeScale - fade : -1;
    this.thenName = o.then ?? '';
  }

  /** biegiem po punktach; po dotarciu `then` (albo stój w miejscu) */
  moveTo(points: THREE.Vector3[], speed: number, clip: string, then?: () => void) {
    this.path = points.map((p) => p.clone());
    this.speed = speed;
    this.arrive = then ?? null;
    this.wantYaw = null;
    this.play(clip, { timeScale: speed / (this.speeds[clip] ?? speed), fade: 0.2 });
  }

  face(yaw: number) { this.wantYaw = yaw; }

  stop() { this.path = []; this.arrive = null; }

  update(dt: number) {
    if (this.path.length) {
      const target = this.path[0];
      const dx = target.x - this.pos.x, dz = target.z - this.pos.z;
      const dist = Math.hypot(dx, dz);
      const step = this.speed * dt;
      this.turnTo(Math.atan2(dx, dz), dt, 7);
      if (dist <= step) {
        this.pos.set(target.x, 0, target.z);
        this.path.shift();
        if (!this.path.length) {
          const cb = this.arrive;
          this.arrive = null;
          if (cb) cb(); else this.play('OffensiveIdle');
        }
      } else {
        this.pos.x += dx / dist * step;
        this.pos.z += dz / dist * step;
      }
    } else if (this.wantYaw !== null) {
      this.turnTo(this.wantYaw, dt, 4);
    }
    if (this.onceLeft >= 0) {
      this.onceLeft -= dt;
      if (this.onceLeft < 0 && this.thenName) this.play(this.thenName);
    }
    this.root.rotation.y = this.yaw;
    this.mixer.update(dt);
  }

  private turnTo(target: number, dt: number, rate: number) {
    const d = wrap(target - this.yaw);
    this.yaw = wrap(this.yaw + Math.sign(d) * Math.min(Math.abs(d), rate * dt));
  }

  /** punkt świata kości (po ostatniej aktualizacji miksera) */
  bone(name: keyof Player['bones'], out = new THREE.Vector3()) {
    this.root.updateMatrixWorld(true);
    return this.bones[name].getWorldPosition(out);
  }

  /** miejsce piłki przy prawej nodze, przed zawodnikiem */
  foot(out = new THREE.Vector3()) {
    return out.copy(this.pos).addScaledVector(this.forward, 0.38).setY(BALL_R);
  }
}

/** Czasy kontaktu w klipach (kopnięcie, chwyt), mierzone raz na kopii modelu: gdzie kość rusza się najszybciej. */
interface Timing { pass: number; juggle: number; catch: number }

function measure(model: THREE.Object3D, clips: THREE.AnimationClip[]): Timing {
  const probe = new Player(cloneSkinned(model), clips, {});
  const step = 1 / 60;
  /** położenia kości w kolejnych chwilach klipu */
  const track = (clip: string, ...bones: (keyof Player['bones'])[]) => {
    const a = probe.action(clip);
    if (!a) return [];
    probe.mixer.stopAllAction();
    a.reset().play();
    const out: { t: number; p: THREE.Vector3[] }[] = [];
    for (let t = 0; t < a.getClip().duration; t += step) {
      probe.mixer.setTime(t);
      out.push({ t, p: bones.map((b) => probe.bone(b)) });
    }
    return out;
  };
  const argmax = (xs: { t: number }[], f: (i: number) => number, from = 1) => {
    let best = -Infinity, at = 0;
    for (let i = from; i < xs.length; i++) { const v = f(i); if (v > best) { best = v; at = xs[i].t; } }
    return at;
  };
  // podanie: najszybszy ruch prawego palca; żonglerka: najszybciej w górę; chwyt: dłonie najbliżej siebie
  const pass = track('SoccerPass', 'toeR');
  const jug = track('JuggleRightKick', 'toeR');
  const gk = track('GkCatch', 'handL', 'handR');
  // (chwyt: pierwsza chwila, gdy dłonie zejdą się prawie najbliżej — potem bramkarz trzyma piłkę do końca klipu)
  const gap = gk.map((s) => s.p[0].distanceTo(s.p[1]));
  const closest = Math.min(...gap.filter((_, i) => gk[i].t > 0.2));
  const caught = gk.find((s, i) => s.t > 0.2 && gap[i] < closest + 0.03);
  return {
    pass: Math.max(0.1, argmax(pass, (i) => pass[i].p[0].distanceTo(pass[i - 1].p[0]))),
    juggle: argmax(jug, (i) => jug[i].p[0].y - jug[i - 1].p[0].y),
    catch: caught?.t ?? 0.5
  };
}

/** Miękkie plamy cieni pod zawodnikami i piłkami, wydłużone od źródeł światła (instancje jednego quada). */
class GroundShadows {
  readonly mesh: THREE.InstancedMesh;
  private readonly strength: THREE.InstancedBufferAttribute;
  private n = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();
  private readonly p = new THREE.Vector3();

  constructor(max: number) {
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.strength = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
    geo.setAttribute('strength', this.strength);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      vertexShader: /* glsl */ `
        attribute float strength; varying float vS; varying vec2 vUv;
        void main() { vS = strength; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        varying float vS; varying vec2 vUv;
        void main() {
          vec2 d = vUv * 2.0 - 1.0;
          float a = vS * (1.0 - smoothstep(0.15, 1.0, length(d)));
          gl_FragColor = vec4(0.0, 0.0, 0.0, a);
        }`
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  begin() { this.n = 0; }

  /** plama u stóp `at`, wydłużona w kierunku `away` (xz) na `len` m, szeroka na `width` m */
  add(at: THREE.Vector3, away: THREE.Vector3, len: number, width: number, strength: number) {
    if (this.n >= this.mesh.count) return;
    const yaw = Math.atan2(away.x, away.z);
    this.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    this.p.set(at.x + away.x * len * 0.45, 0.02, at.z + away.z * len * 0.45);
    this.s.set(width, 1, len + width);
    this.m.compose(this.p, this.q, this.s);
    this.mesh.setMatrixAt(this.n, this.m);
    this.strength.setX(this.n, strength);
    this.n++;
  }

  end() {
    for (let i = this.n; i < this.mesh.count; i++) {
      this.m.makeScale(0, 0, 0);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.strength.needsUpdate = true;
  }
}

/** Para podająca sobie piłkę po ziemi. */
class PassingPair {
  private holder: Player;
  private other: Player;
  private wait = 0.8 + Math.random();
  private phase: 'wait' | 'kick' | 'travel' = 'wait';
  private t = 0;

  constructor(a: Player, b: Player, private readonly ball: Ball, private readonly timing: Timing) {
    this.holder = a;
    this.other = b;
    ball.rest(a.foot());
    ball.mesh.visible = true;
  }

  update(dt: number) {
    this.t += dt;
    const h = this.holder, o = this.other;
    h.face(yawTo(h.pos, o.pos));
    o.face(yawTo(o.pos, h.pos));
    if (this.phase === 'wait' && this.t > this.wait) {
      h.play('SoccerPass', { loop: false, then: 'OffensiveIdle', fade: 0.15 });
      this.phase = 'kick';
      this.t = 0;
    } else if (this.phase === 'kick' && this.t >= this.timing.pass) {
      this.ball.roll(this.ball.position.clone(), o.foot(), 0.9 + h.pos.distanceTo(o.pos) / 20);
      this.phase = 'travel';
    } else if (this.phase === 'travel' && this.ball.arrived) {
      o.play('SoccerIdle', { fade: 0.2 });
      [this.holder, this.other] = [o, h];
      this.phase = 'wait';
      this.t = 0;
      this.wait = 0.6 + Math.random() * 0.8;
    }
  }
}

/** Żonglerka prawą nogą: piłka podbijana w rytmie klipu, lot balistyczny między kontaktami. */
class Juggler {
  constructor(private readonly p: Player, private readonly ball: Ball, private readonly timing: Timing) {
    ball.free();
    ball.mesh.visible = true;
    p.play('JuggleRightKick', { offset: 0 });
  }

  update() {
    const T = this.p.duration('JuggleRightKick');
    const a = this.p.action('JuggleRightKick')!;
    const phase = (((a.time - this.timing.juggle) % T) + T) % T / T;
    const toe = this.p.bone('toeR');
    const peak = 9.81 * T * T / 8;                       // lot trwa jeden cykl klipu
    const base = Math.max(toe.y, BALL_R) + 0.03;
    this.ball.position.set(toe.x, base + 4 * peak * phase * (1 - phase), toe.z)
      .addScaledVector(this.p.forward, 0.08);
  }
}

/** Dośrodkowania do bramkarza: podanie łukiem, chwyt, wyrzut po ziemi z powrotem. */
class Keeper {
  private phase: 'wait' | 'kick' | 'flight' | 'hold' | 'roll' = 'wait';
  private t = 0;
  private flight = 1.0;

  constructor(private readonly gk: Player, private readonly feeder: Player, private readonly ball: Ball,
    private readonly timing: Timing) {
    ball.rest(feeder.foot());
    ball.mesh.visible = true;
    gk.play('GkIdle');
  }

  update(dt: number) {
    this.t += dt;
    const { gk, feeder, ball } = this;
    feeder.face(yawTo(feeder.pos, gk.pos));
    gk.face(yawTo(gk.pos, feeder.pos));
    const hands = () => {
      const l = gk.bone('handL'), r = gk.bone('handR');
      return l.add(r).multiplyScalar(0.5).addScaledVector(gk.forward, 0.12);
    };
    if (this.phase === 'wait' && this.t > 1.8) {
      feeder.play('SoccerPass', { loop: false, then: 'OffensiveIdle', fade: 0.15 });
      this.phase = 'kick';
      this.t = 0;
    } else if (this.phase === 'kick') {
      // bramkarz zaczyna chwyt tak, by ręce zeszły się, gdy piłka doleci
      if (this.t >= this.timing.pass + this.flight - this.timing.catch && gk.currentName !== 'GkCatch') {
        gk.play('GkCatch', { loop: false, then: 'GkIdle', fade: 0.15 });
      }
      if (this.t >= this.timing.pass) {
        const target = gk.pos.clone().addScaledVector(gk.forward, 0.45).setY(1.15);
        ball.fly(ball.position.clone(), target, this.flight, 1.6);
        this.phase = 'flight';
        this.t = this.timing.pass;
      }
    } else if (this.phase === 'flight' && ball.arrived) {
      ball.hold(hands);
      this.phase = 'hold';
      this.t = 0;
    } else if (this.phase === 'hold' && this.t > 1.6) {
      ball.roll(gk.foot(), feeder.foot(), 2.6);
      this.phase = 'roll';
    } else if (this.phase === 'roll' && ball.arrived) {
      this.phase = 'wait';
      this.t = 0;
    }
  }
}

/** Ćwiczenia w miejscu: pajacyki, rozciąganie ramion i szyi na zmianę. */
class Exercises {
  private i = 0;
  private left = 0;
  private static readonly SEQ: [string, number][] = [['JumpingJacks', 4], ['ArmStretching', 1], ['NeckStretching', 1]];

  constructor(private readonly p: Player) {}

  update(dt: number) {
    this.left -= dt;
    if (this.left > 0) return;
    const [clip, times] = Exercises.SEQ[this.i++ % Exercises.SEQ.length];
    this.p.play(clip, { fade: 0.35 });
    this.left = this.p.duration(clip) * times;
  }
}

/** model, klipy i czasy kontaktu: wczytywane raz dla wszystkich drużyn */
interface Assets { gltf: { scene: THREE.Object3D; animations: THREE.AnimationClip[] }; meta: Meta; files: Files; timing: Timing }
let assets: Promise<Assets> | null = null;

function loadAssets(loader: GLTFLoader): Promise<Assets> {
  assets ??= (async () => {
    const files = await teamFiles();
    const [gltf, meta] = await Promise.all([files.glb().then((b) => loader.parseAsync(b, '')), files.json()]);
    gltf.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m?.name === meta.hair) {
        // włosy to karty z alfą: próg + alpha-to-coverage na MSAA (jak liście drzew)
        m.transparent = false;
        m.alphaTest = 0.4;
        m.alphaToCoverage = true;
        m.side = THREE.DoubleSide;
      }
    });
    return { gltf, meta, files, timing: measure(gltf.scene, gltf.animations) };
  })();
  return assets;
}

let ballParts: [THREE.BufferGeometry, THREE.Material] | null = null;

/** piłka meczowa i treningowa (geometria i materiał wspólne) */
export function makeBall(): Ball {
  ballParts ??= [new THREE.SphereGeometry(BALL_R, 32, 20), ballMaterial()];
  return new Ball(...ballParts);
}

/**
 * Drużyna w stroju `kit` na połowie `side` (1: południowa, broni bramki z = +52,5; −1: północna). Pokaz [P]: ŁKS sam;
 * mecz (src/match.ts): dwie drużyny jednocześnie.
 */
export class Team {
  mode: Mode = 'off';
  private players: Player[] = [];
  private balls: Ball[] = [];
  private shadows = new GroundShadows(110);
  private drills: { update(dt: number): void }[] = [];
  private schedule: { at: number; fn: () => void }[] = [];
  private clock = 0;
  private loading: Promise<void> | null = null;
  private timing: Timing = { pass: 0.5, juggle: 0.1, catch: 0.5 };
  private readonly group = new THREE.Group();

  constructor(scene: THREE.Scene, private readonly lighting: Lighting, private readonly loader: GLTFLoader,
    private readonly kit: Kit = 'lks', private readonly side: 1 | -1 = 1) {
    this.group.visible = false;
    this.group.add(this.shadows.mesh);
    scene.add(this.group);
  }

  get label() {
    return { off: 'Drużyna: nie', walkout: 'Drużyna: wybieg', warmup: 'Drużyna: rozgrzewka', match: 'Drużyna: mecz' }[this.mode];
  }

  /** kolejny tryb: wybiegnięcie → rozgrzewka → schowana */
  async toggle(): Promise<string> {
    await this.load();
    const next: Mode = this.mode === 'off' || this.mode === 'match' ? 'walkout' : this.mode === 'walkout' ? 'warmup' : 'off';
    this.mode = next;
    this.drills = [];
    this.schedule = [];
    this.group.visible = next !== 'off';
    if (next === 'walkout') this.walkout();
    if (next === 'warmup') this.warmup();
    return this.label;
  }

  private load() {
    this.loading ??= (async () => {
      const { gltf, meta, files, timing } = await loadAssets(this.loader);
      this.timing = timing;
      const tex = new THREE.TextureLoader();
      const cache = new Map<string, THREE.Texture>();
      const map = (name: string) => {
        if (!cache.has(name)) {
          const t = tex.load(files.url(`textures/pilkarze/${this.kit}/${name}.webp`));
          t.flipY = false;
          t.colorSpace = THREE.SRGBColorSpace;
          cache.set(name, t);
        }
        return cache.get(name)!;
      };
      for (let i = 0; i < 6; i++) {
        const b = makeBall();
        b.mesh.visible = false;
        this.balls.push(b);
        this.group.add(b.mesh);
      }
      for (let i = 0; i < 11; i++) {
        const model = cloneSkinned(gltf.scene);
        const hair = new THREE.Color(HAIR_TINTS[(i * 3 + (this.side > 0 ? 0 : 2)) % HAIR_TINTS.length]);
        model.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.frustumCulled = false;            // granice skórowanej siatki są z pozy wiązania, nie z animacji
          mesh.castShadow = false;
          mesh.receiveShadow = true;
          const m = (mesh.material as THREE.MeshStandardMaterial).clone();
          if (m.name === meta.shirt) m.map = map(i === 0 ? 'koszulka_bramkarz' : `koszulka_${String(i + 1).padStart(2, '0')}`);
          else if (m.name === meta.shorts) m.map = map(i === 0 ? 'spodenki_bramkarz' : 'spodenki');
          else if (m.name === meta.socks) m.map = map('getry');
          else if (m.name === meta.hair) m.color.copy(hair);
          mesh.material = m;
        });
        const p = new Player(model, gltf.animations, meta.speeds);
        p.root.visible = false;
        this.players.push(p);
        this.group.add(p.root);
      }
    })();
    return this.loading;
  }

  /** punkt boiska z układu „naszej” połowy (z > 0) na połowę tej drużyny */
  private at(x: number, z: number) {
    return new THREE.Vector3(x * this.side, 0, z * this.side);
  }

  private get forwardYaw() {
    return this.side > 0 ? NORTH : SOUTH;
  }

  /**
   * mecz: wybiegnięcie z tunelu kolumną `lane` (m od osi tunelu, opóźnienie `delay`), rząd przy linii środkowej,
   * potem ustawienie do rozpoczęcia (`kickoff`: napastnicy przy piłce, inaczej poza kołem środkowym)
   */
  async enterMatch(lane: number, delay: number, kickoff: boolean) {
    await this.load();
    this.mode = 'match';
    this.drills = [];
    this.schedule = [];
    this.group.visible = true;
    this.walkout(lane, delay, kickoff);
  }

  hide() {
    this.mode = 'off';
    this.drills = [];
    this.schedule = [];
    this.group.visible = false;
  }

  /**
   * wybiegnięcie gęsiego z tunelu (kolumna `lane` m od osi), rząd przy linii środkowej po swojej stronie przodem do
   * trybuny głównej, potem truchtem na pozycje
   */
  private walkout(lane = 0, delay = 0, kickoff = true) {
    this.balls.forEach((b) => (b.mesh.visible = false));
    let arrived = 0;
    const door = TUNNEL_DOOR.clone().setZ(lane), mouth = TUNNEL_MOUTH.clone().setZ(lane);
    this.players.forEach((p, i) => {
      p.root.visible = false;
      p.stop();
      p.pos.copy(door);
      p.yaw = Math.PI / 2;
      const slot = new THREE.Vector3(LINEUP_X, 0, this.side * (1.3 + i * 1.15));
      this.after(delay + i * 0.75, () => {
        p.root.visible = true;
        p.moveTo([mouth, new THREE.Vector3(LINEUP_X - 3, 0, slot.z), slot], 4.3, 'MediumRun', () => {
          p.play(i % 2 ? 'BreathingIdle' : 'OffensiveIdle', { offset: Math.random() * 3 });
          p.face(WEST);
          if (++arrived === this.players.length) this.after(6, () => this.toPositions(kickoff));
        });
      });
    });
  }

  private toPositions(kickoff = true) {
    this.players.forEach((p, i) => {
      let [x, z] = FORMATION[i];
      // (drużyna, która nie rozpoczyna: napastnicy poza kołem środkowym)
      if (!kickoff && i >= 9) [x, z] = [i === 9 ? 7 : -7, 10.5];
      this.after(Math.random() * 0.8, () => p.moveTo([this.at(x, z)], 2.4, 'JogForward', () => {
        p.play(i === 0 ? 'GkIdle' : ['OffensiveIdle', 'SoccerIdle', 'BreathingIdle'][i % 3], { offset: Math.random() * 4 });
        p.face(this.forwardYaw);
      }));
    });
  }

  /** rozgrzewka: stacje w południowej połowie; zawodnicy dobiegają, potem zaczynają ćwiczenie */
  private warmup() {
    const P = this.players, B = this.balls;
    if (!P[0].root.visible) {
      // (rozgrzewka bez wybiegnięcia: od razu na boisku)
      P.forEach((p, i) => { p.root.visible = true; p.pos.copy(this.at(FORMATION[i][0], FORMATION[i][1])); });
    }
    const v = (x: number, z: number) => this.at(x, z);
    const stations: { who: number[]; at: THREE.Vector3[]; start: () => { update(dt: number): void } }[] = [
      { who: [0, 1], at: [v(0, 50.6), v(0, 39)], start: () => new Keeper(P[0], P[1], B[0], this.timing) },
      { who: [2, 3], at: [v(-22, 14), v(-22, 26)], start: () => new PassingPair(P[2], P[3], B[1], this.timing) },
      { who: [4, 5], at: [v(-8, 14), v(-8, 26)], start: () => new PassingPair(P[4], P[5], B[2], this.timing) },
      { who: [6, 7], at: [v(12, 14), v(12, 26)], start: () => new PassingPair(P[6], P[7], B[3], this.timing) },
      { who: [8], at: [v(24, 17)], start: () => new Juggler(P[8], B[4], this.timing) },
      { who: [9], at: [v(27, 29)], start: () => new Juggler(P[9], B[5], this.timing) },
      { who: [10], at: [v(-28, 38)], start: () => new Exercises(P[10]) }
    ];
    B.forEach((b) => (b.mesh.visible = false));
    for (const s of stations) {
      let n = 0;
      s.who.forEach((idx, k) => {
        const p = P[idx];
        p.moveTo([s.at[k]], 2.6, 'JogForward', () => {
          p.play(idx === 0 ? 'GkIdle' : 'OffensiveIdle');
          if (++n === s.who.length) {
            this.drills.push(s.start());
          }
        });
      });
    }
  }

  private after(t: number, fn: () => void) {
    this.schedule.push({ at: this.clock + t, fn });
  }

  update(dt: number) {
    if (this.mode === 'off' || !this.players.length) return;
    this.clock += dt;
    const due = this.schedule.filter((s) => s.at <= this.clock);
    this.schedule = this.schedule.filter((s) => s.at > this.clock);
    due.forEach((s) => s.fn());
    for (const p of this.players) if (p.root.visible) p.update(dt);
    for (const d of this.drills) d.update(dt);
    for (const b of this.balls) if (b.mesh.visible) b.update(dt);
    this.updateShadows();
  }

  private readonly away = new THREE.Vector3();

  private updateShadows() {
    const sh = this.shadows;
    const sources = this.lighting.groundShadowSources();
    sh.begin();
    const cast = (at: THREE.Vector3, height: number, width: number) => {
      // cień kontaktowy pod stopami (przy zachmurzeniu to on osadza postać na murawie), potem po jednym od każdego źródła
      sh.add(at, this.away.set(0, 0, 1), 0, width * 1.4, 0.45);
      for (const s of sources) {
        if (s.position) {
          this.away.set(at.x - s.position.x, 0, at.z - s.position.z);
          const dist = this.away.length();
          this.away.divideScalar(Math.max(dist, 1e-3));
          sh.add(at, this.away, Math.min(height * dist / Math.max(1, s.position.y), 4), width, s.strength);
        } else if (s.direction) {
          // długość cienia: wysokość · ctg(wysokości słońca)
          this.away.set(-s.direction.x, 0, -s.direction.z);
          const cot = this.away.length() / Math.max(0.1, s.direction.y);
          this.away.normalize();
          sh.add(at, this.away, Math.min(height * cot, 3), width, s.strength);
        }
      }
    };
    for (const p of this.players) if (p.root.visible) cast(p.pos, 1.8, 0.7);
    for (const b of this.balls) if (b.mesh.visible) cast(new THREE.Vector3(b.position.x, 0, b.position.z), 0.22, 0.24);
    sh.end();
  }
}

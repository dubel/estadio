import * as THREE from 'three';

/**
 * Piłka: trajektorie skryptowe (rozgrzewka: toczenie, lot łukiem, trzymanie) i fizyka meczu: grawitacja, opór
 * powietrza, efekt Magnusa od podkręcenia, odbicia od murawy, słupków i poprzeczki, siatka bramki wyhamowuje.
 * Bramki (tools/build_full_stadium.py: build_goals): słupki x = ±3,66 (r 6 cm) na liniach z = ±52,5, poprzeczka
 * 2,44 m, dach siatki 1 m w głąb, tył opada do 2 m przy ziemi.
 */
export const BALL_R = 0.11;
export const PITCH = { halfW: 34, halfL: 52.5 };
export const GOAL = { half: 3.66, bar: 2.44, post: 0.06 };

export type BallEvent = 'bounce' | 'post' | 'net';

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

const GRAVITY = 9.81;
const DRAG = 0.0125;            // opór: a = −k|v|v (piłka 0,43 kg, ⌀ 22 cm)
const MAGNUS = 0.0045;          // a = k (ω × v)
const BOUNCE = 0.56;            // współczynnik odbicia od murawy (pionowo)
const POST_E = 0.72;

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _n = new THREE.Vector3();
const _axis = new THREE.Vector3();

/** Piłka: leży, toczy się, leci łukiem, jest trzymana (pozycja z funkcji) albo porusza się fizycznie. */
export class Ball {
  readonly mesh: THREE.Mesh;
  private mode: 'rest' | 'roll' | 'fly' | 'hold' | 'free' | 'phys' = 'rest';
  private from = new THREE.Vector3();
  private to = new THREE.Vector3();
  private t = 0;
  private T = 1;
  private arc = 0;
  private holder: (() => THREE.Vector3) | null = null;
  private readonly prev = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  /** prędkość kątowa (rad/s): podkręcenie */
  readonly spin = new THREE.Vector3();
  /** opór toczenia po murawie (m/s²); mokra murawa szybsza */
  rolling = 1.3;
  onEvent: ((e: BallEvent, strength: number, at: THREE.Vector3) => void) | null = null;

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material) {
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
  }

  get position() { return this.mesh.position; }
  get physical() { return this.mode === 'phys'; }
  get held() { return this.mode === 'hold'; }

  rest(p: THREE.Vector3) { this.mode = 'rest'; this.vel.set(0, 0, 0); this.spin.set(0, 0, 0); this.mesh.position.set(p.x, BALL_R, p.z); }
  /** po ziemi z p do q w czasie T, zwalniając */
  roll(p: THREE.Vector3, q: THREE.Vector3, T: number) { this.start('roll', p, q, T, 0); }
  /** łukiem z p do q (pozycje środka), wierzchołek `arc` m nad cięciwą */
  fly(p: THREE.Vector3, q: THREE.Vector3, T: number, arc: number) { this.start('fly', p, q, T, arc); }
  hold(at: () => THREE.Vector3) { this.mode = 'hold'; this.holder = at; this.vel.set(0, 0, 0); }
  /** pozycję ustawia ktoś inny (żonglerka, prowadzenie) */
  free() { this.mode = 'free'; }
  get arrived() { return (this.mode === 'roll' || this.mode === 'fly') ? this.t >= this.T : true; }

  /** uderzenie: prędkość `v` (m/s) i podkręcenie `spin` (rad/s); dalej fizyka */
  kick(v: THREE.Vector3, spin?: THREE.Vector3) {
    this.mode = 'phys';
    this.vel.copy(v);
    if (spin) this.spin.copy(spin); else this.spin.set(0, 0, 0);
  }

  /** puszczona swobodnie z obecną prędkością (np. po utracie przy prowadzeniu) */
  release() { this.mode = 'phys'; }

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
    if (this.mode === 'phys') {
      const n = 4;
      for (let i = 0; i < n; i++) this.step(dt / n);
    } else if (this.mode === 'roll' || this.mode === 'fly') {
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
    if (this.mode !== 'phys' && dt > 0) this.vel.subVectors(m.position, this.prev).divideScalar(dt);
    // obrót: na ziemi toczenie (oś pozioma prostopadła do ruchu), w powietrzu podkręcenie
    const dx = m.position.x - this.prev.x, dz = m.position.z - this.prev.z;
    const d = Math.hypot(dx, dz);
    if (m.position.y < BALL_R + 0.02 && d > 1e-5) m.rotateOnWorldAxis(_axis.set(dz / d, 0, -dx / d), d / BALL_R);
    else if (this.spin.lengthSq() > 1e-4) m.rotateOnWorldAxis(_axis.copy(this.spin).normalize(), this.spin.length() * dt);
  }

  private step(h: number) {
    const p = this.mesh.position, v = this.vel;
    const onGround = p.y <= BALL_R + 1e-3 && Math.abs(v.y) < 0.5;
    if (onGround) {
      // toczenie: stały opór + tłumienie, podkręcenie zanika
      p.y = BALL_R;
      v.y = 0;
      const s = Math.hypot(v.x, v.z);
      if (s > 0) {
        const k = Math.max(0, s - (this.rolling + 0.25 * s) * h) / s;
        v.x *= k;
        v.z *= k;
      }
      this.spin.multiplyScalar(Math.max(0, 1 - 4 * h));
    } else {
      const s = v.length();
      _a.copy(v).multiplyScalar(-DRAG * s);
      _a.y -= GRAVITY;
      _a.addScaledVector(_b.crossVectors(this.spin, v), MAGNUS);
      v.addScaledVector(_a, h);
      this.spin.multiplyScalar(Math.max(0, 1 - 0.3 * h));
    }
    p.addScaledVector(v, h);
    if (p.y < BALL_R) {
      p.y = BALL_R;
      if (v.y < -0.6) {
        this.onEvent?.('bounce', -v.y, p);
        v.y = -v.y * BOUNCE;
        v.x *= 0.82;
        v.z *= 0.82;
        this.spin.multiplyScalar(0.6);
      } else v.y = 0;
    }
    this.goalFrame(Math.sign(p.z) || 1);
  }

  /** słupki, poprzeczka i siatka bramki po stronie `s` (±1) */
  private goalFrame(s: number) {
    const p = this.mesh.position, v = this.vel;
    const z0 = s * PITCH.halfL;
    if (Math.abs(p.z - z0) > 2.4 || Math.abs(p.x) > GOAL.half + 1) return;
    const r = BALL_R + GOAL.post;
    const hit = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
      _a.set(ax, ay, az);
      _b.set(bx - ax, by - ay, bz - az);
      const t = Math.max(0, Math.min(1, _n.subVectors(p, _a).dot(_b) / _b.lengthSq()));
      _a.addScaledVector(_b, t);
      _n.subVectors(p, _a);
      const d = _n.length();
      if (d >= r || d < 1e-6) return;
      _n.divideScalar(d);
      p.addScaledVector(_n, r - d);
      const vn = v.dot(_n);
      if (vn < 0) {
        v.addScaledVector(_n, -(1 + POST_E) * vn);
        this.onEvent?.('post', -vn, p);
      }
    };
    hit(-GOAL.half, 0, z0, -GOAL.half, GOAL.bar, z0);
    hit(GOAL.half, 0, z0, GOAL.half, GOAL.bar, z0);
    hit(-GOAL.half, GOAL.bar, z0, GOAL.half, GOAL.bar, z0);
    // siatka: wewnątrz bramki za linią; ścianki boczne, dach (1 m) i tył opadający od 1 m pod poprzeczką do 2 m
    const depth = (p.z - z0) * s;
    if (depth <= 0 || Math.abs(p.x) > GOAL.half || p.y > GOAL.bar + 0.05) return;
    const back = 1.0 + (1 - Math.min(1, p.y / GOAL.bar)) * 1.0;
    let caught = false;
    if (depth > back - BALL_R) { p.z = z0 + s * (back - BALL_R); if (v.z * s > 0) { v.z *= -0.12; caught = true; } }
    if (Math.abs(p.x) > GOAL.half - BALL_R) { p.x = Math.sign(p.x) * (GOAL.half - BALL_R); if (v.x * p.x > 0) { v.x *= -0.12; caught = true; } }
    if (p.y > GOAL.bar - BALL_R && depth > 0.15) { p.y = GOAL.bar - BALL_R; if (v.y > 0) { v.y *= -0.1; caught = true; } }
    if (caught) {
      const sp = v.length();
      this.onEvent?.('net', sp, p);
      v.multiplyScalar(0.45);
      this.spin.multiplyScalar(0.3);
    }
  }
}

let ballParts: [THREE.BufferGeometry, THREE.Material] | null = null;

/** piłka meczowa i treningowa (geometria i materiał wspólne) */
export function makeBall(): Ball {
  ballParts ??= [new THREE.SphereGeometry(BALL_R, 32, 20), ballMaterial()];
  return new Ball(...ballParts);
}

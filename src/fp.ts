import * as THREE from 'three';
import type { Player } from './team';

/**
 * Widok z pierwszej osoby w meczu: kamera w miejscu oczu sterowanego zawodnika (kość głowy z animacji, wygładzona),
 * głowa zwinięta, widać własne nogi, ręce i piłkę przy stopach. Mysz obraca spojrzenie; tułów idzie za nim, gdy gracz
 * steruje, a w trakcie wstępu (marsz w tunelu, wybiegnięcie) obraca spojrzenie razem z sobą.
 * Efekty: wstrząs kamery z „traumy” (kopnięcie, zderzenie), szersze pole widzenia w sprincie, przechył w skrętach,
 * wyraźniejsza praca rąk w biegu i przepchnięcie oburącz (proceduralnie, na kościach ramion po mikserze).
 */
export interface Input {
  forward: boolean; backward: boolean; left: boolean; right: boolean; sprint: boolean;
}

/** zamiary gracza w tej klatce (wykonuje je mecz) */
export interface Intent {
  move: THREE.Vector3;          // kierunek ruchu (xz, długość 0..1)
  sprint: boolean;
  shoot: number | null;         // puszczony LPM: siła 0..1
  pass: boolean;
  shove: boolean;
  slide: boolean;
  jump: boolean;
}

const BASE_FOV = 72;
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qp = new THREE.Quaternion();
const _r = new THREE.Quaternion();
const _f = new THREE.Vector3();
const _s = new THREE.Vector3();

export class FirstPerson {
  player: Player | null = null;
  /** spojrzenie (kamera: yaw 0 patrzy w −z) */
  yaw = 0;
  pitch = 0;
  /** gracz steruje (inaczej wstęp: tylko rozglądanie się) */
  control = false;
  readonly intent: Intent = { move: new THREE.Vector3(), sprint: false, shoot: null, pass: false, shove: false, slide: false, jump: false };
  /** naładowanie strzału 0..1 (LPM wciśnięty) */
  charge = 0;
  private charging = false;
  private readonly cam = new THREE.Vector3();
  private placed = false;
  private trauma = 0;
  private punch = 0;
  private roll = 0;
  private bodyYawPrev = 0;
  private shoveT = -1;
  private t = 0;
  private savedNear = 0.2;
  private savedFov = 65;
  private readonly queued = { pass: false, shove: false, slide: false, jump: false };
  /** 1: zerknięcie w dół (prowadzenie piłki); tylko kamera, nie celowanie */
  glance = 0;
  private glanceNow = 0;

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  attach(p: Player) {
    this.player = p;
    p.hideHead(true);
    p.post = (dt) => this.arms(p, dt);
    this.yaw = p.yaw - Math.PI;
    this.pitch = -0.05;
    this.bodyYawPrev = p.yaw;
    this.placed = false;
    this.savedNear = this.camera.near;
    this.savedFov = this.camera.fov;
    this.camera.near = 0.06;
    this.camera.updateProjectionMatrix();
  }

  detach() {
    const p = this.player;
    if (p) { p.hideHead(false); p.post = null; }
    this.player = null;
    this.control = false;
    this.charging = false;
    this.charge = 0;
    this.camera.near = this.savedNear;
    this.camera.fov = this.savedFov;
    this.camera.rotation.z = 0;
    this.camera.updateProjectionMatrix();
  }

  // --- wejście ---
  look(dx: number, dy: number) {
    this.yaw -= dx * 0.0022;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0022, -1.35, 1.25);
  }

  button(b: number, down: boolean) {
    if (b === 0) {
      if (down) { this.charging = true; this.charge = 0; } else if (this.charging) {
        this.charging = false;
        this.intent.shoot = Math.max(0.12, this.charge);
        this.charge = 0;
      }
    } else if (b === 2 && down) this.queued.pass = true;
  }

  key(code: string) {
    if (code === 'KeyE') this.queued.shove = true;
    else if (code === 'KeyQ') this.queued.slide = true;
    else if (code === 'Space') this.queued.jump = true;
  }

  /** odczyt zamiarów na tę klatkę (potem kasowane) */
  read(input: Input, dt: number): Intent {
    const i = this.intent;
    if (this.charging) this.charge = Math.min(1, this.charge + dt / 0.85);
    const f = (input.forward ? 1 : 0) - (input.backward ? 1 : 0), r = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    // kierunek w świecie od spojrzenia: przód kamery (−sin yaw, −cos yaw), prawo (cos yaw, −sin yaw)
    i.move.set(-Math.sin(this.yaw) * f + Math.cos(this.yaw) * r, 0, -Math.cos(this.yaw) * f - Math.sin(this.yaw) * r);
    if (i.move.lengthSq() > 1) i.move.normalize();
    i.sprint = input.sprint && f > 0;
    i.pass = this.queued.pass;
    i.shove = this.queued.shove;
    i.slide = this.queued.slide;
    i.jump = this.queued.jump;
    this.queued.pass = this.queued.shove = this.queued.slide = this.queued.jump = false;
    if (!this.control) { i.shoot = null; i.pass = i.shove = i.slide = i.jump = false; this.charging = false; this.charge = 0; }
    return i;
  }

  consumeShot() { const s = this.intent.shoot; this.intent.shoot = null; return s; }

  /** kierunek spojrzenia (jednostkowy) */
  lookDir(out = new THREE.Vector3()) {
    return out.set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
  }

  /** yaw tułowia patrzącego tam, gdzie kamera */
  get bodyYaw() { return this.yaw + Math.PI; }

  /**
   * punkt poza kadrem bliżej niż `max` m: kierunek na ekranie (x: −1..1 w poziomie) dla znacznika u dołu;
   * null, gdy widoczny albo daleko
   */
  offscreen(p: THREE.Vector3, max: number): number | null {
    const c = this.camera;
    if (c.position.distanceTo(p) > max + 1.7) return null;
    const v = _v.copy(p).project(c);
    if (v.z < 1 && Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.95) return null;
    // kierunek w poziomie względem spojrzenia
    const dx = p.x - c.position.x, dz = p.z - c.position.z;
    const rx = dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw);
    const fz = -dx * Math.sin(this.yaw) - dz * Math.cos(this.yaw);
    return THREE.MathUtils.clamp(Math.atan2(rx, Math.max(0.01, fz)) / 1.2, -1, 1);
  }

  // --- efekty ---
  shake(amount: number) { this.trauma = Math.min(1, this.trauma + amount); }
  kickFov(deg: number) { this.punch = Math.max(this.punch, deg); }
  shove() { this.shoveT = 0; }

  /** kamera z oczu zawodnika: po aktualizacji zawodników */
  update(dt: number) {
    const p = this.player;
    if (!p) return;
    this.t += dt;
    // wstęp: tułów skręca po ścieżce, spojrzenie razem z nim
    if (!this.control) {
      const d = Math.atan2(Math.sin(p.yaw - this.bodyYawPrev), Math.cos(p.yaw - this.bodyYawPrev));
      this.yaw += d;
    }
    this.bodyYawPrev = p.yaw;
    const head = _v.copy(p.eye);
    // oczy: przed i nad stawem głowy; patrząc w dół trochę dalej do przodu (nie widać wnętrza tułowia)
    _f.set(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    const eye = _w.copy(head).addScaledVector(_f, 0.1).setY(head.y + 0.07);
    eye.x += -Math.sin(this.yaw) * 0.1 * Math.max(0, -this.pitch);
    eye.z += -Math.cos(this.yaw) * 0.1 * Math.max(0, -this.pitch);
    if (!this.placed) { this.cam.copy(eye); this.placed = true; }
    // wygładzenie: poziomo mocno (bez drgań kości), pionowo słabiej (zostaje kołysanie kroku)
    const kh = 1 - Math.exp(-dt * 26), kv = 1 - Math.exp(-dt * 16);
    this.cam.x += (eye.x - this.cam.x) * kh;
    this.cam.z += (eye.z - this.cam.z) * kh;
    this.cam.y += (eye.y - this.cam.y) * kv;
    // wstrząs: trauma² · szum
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const s = this.trauma * this.trauma;
    const n = (k: number) => Math.sin(this.t * (37 + k * 11) + k * 1.7) * 0.6 + Math.sin(this.t * (59 + k * 7) + k) * 0.4;
    // przechył w skręcie: od prędkości bocznej względem spojrzenia
    const lat = p.vel.x * Math.cos(this.yaw) - p.vel.z * Math.sin(this.yaw);
    this.roll += (-lat * 0.012 - this.roll) * (1 - Math.exp(-dt * 6));
    const cam = this.camera;
    cam.position.set(this.cam.x + n(1) * s * 0.06, this.cam.y + n(2) * s * 0.05, this.cam.z + n(3) * s * 0.06);
    this.glanceNow += (this.glance - this.glanceNow) * (1 - Math.exp(-dt * 3));
    const glance = -0.2 * this.glanceNow * THREE.MathUtils.clamp((this.pitch + 0.6) / 0.6, 0, 1);
    cam.rotation.set(this.pitch + glance + n(4) * s * 0.05, this.yaw + n(5) * s * 0.05, this.roll + n(6) * s * 0.07, 'YXZ');
    // pole widzenia: szersze w sprincie, „uderzenie” przy strzale
    const sp = Math.hypot(p.vel.x, p.vel.z);
    this.punch = Math.max(0, this.punch - dt * 30);
    const fov = BASE_FOV + 8 * THREE.MathUtils.clamp((sp - 4.2) / 2.2, 0, 1) + this.punch;
    if (Math.abs(fov - cam.fov) > 0.01) { cam.fov += (fov - cam.fov) * (1 - Math.exp(-dt * 8)); cam.updateProjectionMatrix(); }
    if (this.shoveT >= 0) { this.shoveT += dt; if (this.shoveT > 0.5) this.shoveT = -1; }
  }

  /**
   * ręce po mikserze: w biegu zamach ramion mocniej do przodu i łokcie bardziej zgięte (dłonie wchodzą w kadr),
   * przepchnięcie: obie ręce wyprostowane przed siebie
   */
  private arms(p: Player, _dt: number) {
    const sp = Math.hypot(p.vel.x, p.vel.z);
    const run = THREE.MathUtils.clamp((sp - 2.8) / 3, 0, 1);
    const shove = this.shoveT < 0 ? 0 : this.shoveT < 0.09 ? this.shoveT / 0.09 : this.shoveT < 0.17 ? 1 : Math.max(0, 1 - (this.shoveT - 0.17) / 0.3);
    if (run < 0.01 && shove < 0.01) return;
    p.root.updateMatrixWorld(true);
    _f.set(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    const right = _s.set(-Math.cos(p.yaw), 0, Math.sin(p.yaw));
    for (const side of [1, -1] as const) {
      const arm = side > 0 ? p.bones.armR : p.bones.armL;
      const fore = side > 0 ? p.bones.foreR : p.bones.foreL;
      const hand = side > 0 ? p.bones.handR : p.bones.handL;
      const a = arm.getWorldPosition(new THREE.Vector3()), e = fore.getWorldPosition(new THREE.Vector3());
      const dir = e.clone().sub(a).normalize();
      if (run > 0.01) {
        // zamach: obrót wokół osi bocznej proporcjonalny do wychylenia ramienia w przód/tył
        const swing = dir.dot(_f);
        rotateWorld(arm, _r.setFromAxisAngle(right, -swing * 0.45 * run));
        arm.updateMatrixWorld(true);
        rotateWorld(fore, _r.setFromAxisAngle(right, -0.3 * run));
        fore.updateMatrixWorld(true);
      }
      if (shove > 0.01) {
        const target = _f.clone().multiplyScalar(0.95).add(new THREE.Vector3(0, -0.12, 0)).addScaledVector(right, side * 0.12).normalize();
        const cur = fore.getWorldPosition(new THREE.Vector3()).sub(arm.getWorldPosition(new THREE.Vector3())).normalize();
        rotateWorld(arm, _r.setFromUnitVectors(cur, target).slerp(new THREE.Quaternion(), 1 - shove));
        arm.updateMatrixWorld(true);
        const fd = hand.getWorldPosition(new THREE.Vector3()).sub(fore.getWorldPosition(new THREE.Vector3())).normalize();
        rotateWorld(fore, _r.setFromUnitVectors(fd, target).slerp(new THREE.Quaternion(), 1 - shove));
        fore.updateMatrixWorld(true);
      }
    }
  }
}

/** obrót kości o `r` w przestrzeni świata */
function rotateWorld(bone: THREE.Object3D, r: THREE.Quaternion) {
  const parent = bone.parent;
  if (!parent) return;
  bone.getWorldQuaternion(_q);
  _q.premultiply(r);
  parent.getWorldQuaternion(_qp);
  bone.quaternion.copy(_qp.invert().multiply(_q));
}

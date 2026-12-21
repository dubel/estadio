import * as THREE from 'three';
import { rotateWorld, type Player } from './team';
import { BTN, type Pad } from './gamepad';

/**
 * Kamera meczu i wejście gracza. Trzy kamery ([V], pad: View):
 * - z oczu (domyślna): kamera w miejscu oczu sterowanego zawodnika (kość głowy z animacji, wygładzona), głowa
 *   schowana, widać własne nogi, ręce i piłkę przy stopach; mysz/prawa gałka obraca spojrzenie, tułów idzie za nim,
 *   a w trakcie wstępu (marsz w tunelu, wybiegnięcie) spojrzenie obraca się razem z tułowiem;
 * - za zawodnikiem (jak „Pro” w FIFA): kamera kilka metrów za i nad zawodnikiem, mysz obraca ją wokół niego;
 * - telewizyjna (jak w PES): z trybuny głównej, jedzie wzdłuż linii za piłką.
 * Ruch zawsze względem kamery. Efekty: wstrząs z „traumy” (kopnięcie, zderzenie), szersze pole widzenia w sprincie,
 * przechył w skrętach, praca rąk w biegu i przepchnięcie oburącz (proceduralnie, na kościach ramion po mikserze).
 * Przyciski jak w FIFA (układ klasyczny): A podanie (bez piłki: pressing), B strzał (bez piłki: główka /
 * przepchnięcie), X górą (bez piłki: wślizg), Y prostopadła, RT sprint; z RB: mocne podanie (RB+A), mocne górą
 * (RB+X), strzał techniczny (RB+B); z LB: prostopadła górą (LB+Y, z RB mocna). Klawiatura: PPM, LPM, F, R, Shift;
 * C mocne podanie, X mocne górą, T prostopadła górą, G strzał techniczny; E, Q, Spacja wprost.
 */
export interface Input {
  forward: boolean; backward: boolean; left: boolean; right: boolean; sprint: boolean;
}

export type CameraMode = 'action' | 'fp' | 'follow' | 'tv';
export const CAMERA_MODES: CameraMode[] = ['action', 'fp', 'follow', 'tv'];
export const CAMERA_LABEL: Record<CameraMode, string> = { action: 'akcja', fp: 'z oczu', follow: 'za zawodnikiem', tv: 'telewizyjna' };
/** kamery z boku boiska (telewizyjna, akcja): bez celowania, ruch względem kamery, sterowanie przechodzi na przejmującego */
export const isSideCam = (m: CameraMode) => m === 'tv' || m === 'action';

/** wysokości kamery telewizyjnej: położenie na trybunie głównej (x, y) i ogniskowa (pionowe pole widzenia) */
export const TV_HEIGHTS = [
  { label: 'niska', x: -50, y: 10, fov: 38 },
  { label: 'średnia', x: -60, y: 19, fov: 34 },
  { label: 'wysoka', x: -64, y: 34, fov: 38 }
];
/**
 * kamera „akcja”: jak z masztu po stronie trybuny głównej, ale blisko akcji (kilku najbliższych zawodników w kadrze):
 * odległość od punktu skupienia w poziomie, wysokość, pole widzenia; wysokość wybierana jak w telewizyjnej
 */
export const ACTION_HEIGHTS = [
  { label: 'blisko', d: 19, y: 9, fov: 38 },
  { label: 'średnio', d: 25, y: 13, fov: 36 },
  { label: 'dalej', d: 33, y: 18, fov: 36 }
];

/** zamiary gracza w tej klatce (wykonuje je mecz, zależnie od tego, czy gracz ma piłkę) */
export interface Intent {
  move: THREE.Vector3;          // kierunek ruchu (xz, długość 0..1)
  sprint: boolean;
  shoot: number | null;         // puszczony strzał (LPM, B): siła 0..1
  pass: boolean;                // podanie po ziemi (PPM, A)
  press: boolean;               // trzymane A/PPM bez piłki: doskok do rywala z piłką
  lob: boolean;                 // górą / dośrodkowanie (F, X)
  through: boolean;             // prostopadła (R, Y)
  driven: boolean;              // mocne (RB / C, X): podanie po ziemi, górą, prostopadła
  lofted: boolean;              // prostopadła górą (LB+Y / T)
  finesse: boolean;             // strzał techniczny, podkręcony (RB+B / G)
  shove: boolean;               // E
  slide: boolean;               // Q
  jump: boolean;                // Spacja
  shield: boolean;              // trzymane LT / lewy Alt: z piłką osłona (plecami do rywala), bez — krycie bokiem (jockey)
  rush: boolean;                // trzymane Y / R bez piłki przy ataku rywala: wyjście bramkarza do napastnika
  knock: THREE.Vector3 | null;  // pchnięcie piłki przed siebie (prawa gałka w kamerze akcji / telewizyjnej): kierunek
}

const FP_FOV = 82;
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _r = new THREE.Quaternion();
const _f = new THREE.Vector3();
const _s = new THREE.Vector3();

export class FirstPerson {
  player: Player | null = null;
  mode: CameraMode = 'fp';
  /** indeks w TV_HEIGHTS */
  tvHeight = 1;
  /** spojrzenie / obrót kamery (yaw 0 patrzy w −z) */
  yaw = 0;
  pitch = 0;
  /** gracz steruje (inaczej wstęp: tylko rozglądanie się) */
  control = false;
  readonly intent: Intent = {
    move: new THREE.Vector3(), sprint: false, shoot: null, pass: false, press: false, lob: false, through: false,
    driven: false, lofted: false, finesse: false, shove: false, slide: false, jump: false, shield: false, rush: false, knock: null
  };
  /** naładowanie strzału 0..1 (LPM / B wciśnięty) */
  charge = 0;
  private charging = false;
  /** punkt, za którym idzie kamera telewizyjna (piłka) */
  readonly focus = new THREE.Vector3();
  private readonly focusNow = new THREE.Vector3();
  private readonly cam = new THREE.Vector3();
  private placed = false;
  private trauma = 0;
  private punch = 0;
  private roll = 0;
  private bodyYawPrev = 0;
  private shoveT = -1;
  private shieldHeld = false;
  private knockArmed = false;
  private rushHeld = false;
  private t = 0;
  private idleLook = 0;
  private savedNear = 0.2;
  private savedFov = 65;
  private readonly queued = { pass: false, lob: false, through: false, shove: false, slide: false, jump: false, driven: false, lofted: false };
  /** strzał techniczny: ustalany przy naciśnięciu */
  private finesseShot = false;
  private pressHeld = false;
  /** 1: zerknięcie w dół (prowadzenie piłki); tylko kamera, nie celowanie */
  glance = 0;
  private glanceNow = 0;

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  attach(p: Player) {
    this.player = p;
    p.post = (dt) => this.arms(p, dt);
    this.yaw = p.yaw - Math.PI;
    this.pitch = this.mode === 'fp' ? -0.05 : -0.25;
    this.bodyYawPrev = p.yaw;
    this.placed = false;
    this.savedNear = this.camera.near;
    this.savedFov = this.camera.fov;
    this.applyMode();
  }

  /** inny sterowany zawodnik (zmiana w kamerze telewizyjnej): bez ruszania ustawień kamery */
  retarget(p: Player) {
    const old = this.player;
    if (old) { old.hideHead(false); old.post = null; }
    this.player = p;
    p.post = (dt) => this.arms(p, dt);
    p.hideHead(this.mode === 'fp');
    this.bodyYawPrev = p.yaw;
    if (this.mode === 'fp') this.placed = false;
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

  setMode(m: CameraMode) {
    if (m === this.mode) return;
    this.mode = m;
    this.placed = false;
    if (!isSideCam(m)) this.pitch = m === 'fp' ? -0.15 : -0.25;
    this.applyMode();
  }

  cycle() {
    this.setMode(CAMERA_MODES[(CAMERA_MODES.indexOf(this.mode) + 1) % CAMERA_MODES.length]);
    return this.mode;
  }

  /** ustawienia kamery trybu (po przerywniku, powtórce) */
  refreshCamera() { this.placed = false; this.applyMode(); }

  private applyMode() {
    const fp = this.mode === 'fp';
    this.player?.hideHead(fp);
    this.camera.near = fp ? 0.06 : 0.2;
    this.camera.fov = fp ? FP_FOV : this.mode === 'follow' ? 62 : this.mode === 'action' ? ACTION_HEIGHTS[this.tvHeight].fov : TV_HEIGHTS[this.tvHeight].fov;
    this.camera.updateProjectionMatrix();
  }

  // --- wejście ---
  look(dx: number, dy: number) {
    if (isSideCam(this.mode)) return;
    this.yaw -= dx * 0.0022;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0022, this.mode === 'fp' ? -1.35 : -1.0, this.mode === 'fp' ? 1.25 : 0.2);
    this.idleLook = 0;
  }

  /** przyciski myszy: 0 strzał (ładowanie), 2 podanie / pressing */
  button(b: number, down: boolean) {
    if (b === 0) this.chargeButton(down);
    else if (b === 2) { if (down) this.queued.pass = true; this.pressHeld = down; }
  }

  private chargeButton(down: boolean, finesse = false) {
    if (down) { this.charging = true; this.charge = 0; this.finesseShot = finesse; } else if (this.charging) {
      this.charging = false;
      this.intent.shoot = Math.max(0.12, this.charge);
      this.intent.finesse = this.finesseShot;
      this.charge = 0;
    }
  }

  key(code: string) {
    if (code === 'KeyR') this.rushHeld = true;
    if (code === 'AltLeft') this.shieldHeld = true;
    else if (code === 'KeyE') this.queued.shove = true;
    else if (code === 'KeyQ') this.queued.slide = true;
    else if (code === 'Space') this.queued.jump = true;
    else if (code === 'KeyF') this.queued.lob = true;
    else if (code === 'KeyR') this.queued.through = true;
    else if (code === 'KeyC') { this.queued.pass = true; this.queued.driven = true; }
    else if (code === 'KeyX') { this.queued.lob = true; this.queued.driven = true; }
    else if (code === 'KeyT') { this.queued.through = true; this.queued.lofted = true; }
    else if (code === 'KeyG') this.chargeButton(true, true);
  }

  keyUp(code: string) {
    if (code === 'AltLeft') this.shieldHeld = false;
    if (code === 'KeyR') this.rushHeld = false;
    if (code === 'KeyG' && this.finesseShot) this.chargeButton(false);
  }

  /** odczyt zamiarów na tę klatkę (potem kasowane); `pad` po poll() */
  read(input: Input, pad: Pad, dt: number): Intent {
    const i = this.intent;
    // pad: prawa gałka rozgląda się, B ładuje strzał, A/X/Y zbocza
    if (pad.connected) {
      if (!isSideCam(this.mode) && (pad.look.x || pad.look.y)) {
        this.yaw -= pad.look.x * 2.6 * dt;
        this.pitch = THREE.MathUtils.clamp(this.pitch - pad.look.y * 1.8 * dt, this.mode === 'fp' ? -1.35 : -1.0, this.mode === 'fp' ? 1.25 : 0.2);
        this.idleLook = 0;
      }
      const rb = pad.down(BTN.RB), lb = pad.down(BTN.LB);
      if (pad.pressed(BTN.B)) this.chargeButton(true, rb);
      if (pad.released(BTN.B)) this.chargeButton(false);
      if (pad.pressed(BTN.A)) { this.queued.pass = true; this.queued.driven = rb; }
      if (pad.pressed(BTN.X)) { this.queued.lob = true; this.queued.driven = rb; }
      if (pad.pressed(BTN.Y)) { this.queued.through = true; this.queued.driven = rb; this.queued.lofted = lb; }
    }
    if (this.charging) this.charge = Math.min(1, this.charge + dt / 0.85);
    let f = (input.forward ? 1 : 0) - (input.backward ? 1 : 0), r = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (pad.connected && (pad.move.x || pad.move.y)) { f = pad.move.y; r = pad.move.x; }
    // kierunek w świecie od kamery: przód (−sin yaw, −cos yaw), prawo (cos yaw, −sin yaw)
    const y = this.moveYaw;
    i.move.set(-Math.sin(y) * f + Math.cos(y) * r, 0, -Math.cos(y) * f - Math.sin(y) * r);
    if (i.move.lengthSq() > 1) i.move.normalize();
    i.sprint = (input.sprint || pad.sprint > 0.3) && (this.mode === 'fp' ? f > 0 : i.move.lengthSq() > 0.25);
    i.press = this.pressHeld || pad.down(BTN.A);
    i.shield = this.shieldHeld || (pad.connected && pad.down(BTN.LT));
    i.rush = this.rushHeld || (pad.connected && pad.down(BTN.Y));
    // prawa gałka w kamerach z boku (tam nie obraca widoku): wychylenie do końca = pchnięcie piłki w tę stronę
    const lk = Math.hypot(pad.look.x, pad.look.y);
    if (pad.connected && isSideCam(this.mode) && lk > 0.8 && !this.knockArmed) {
      this.knockArmed = true;
      const ff = -pad.look.y / lk, rr = pad.look.x / lk;
      i.knock = new THREE.Vector3(-Math.sin(y) * ff + Math.cos(y) * rr, 0, -Math.cos(y) * ff - Math.sin(y) * rr).normalize();
    } else {
      i.knock = null;
      if (lk < 0.4) this.knockArmed = false;
    }
    i.pass = this.queued.pass;
    i.lob = this.queued.lob;
    i.through = this.queued.through;
    i.driven = this.queued.driven;
    i.lofted = this.queued.lofted;
    i.shove = this.queued.shove;
    i.slide = this.queued.slide;
    i.jump = this.queued.jump;
    this.queued.pass = this.queued.lob = this.queued.through = this.queued.shove = this.queued.slide = this.queued.jump = false;
    this.queued.driven = this.queued.lofted = false;
    if (!this.control) {
      i.shoot = null;
      i.pass = i.lob = i.through = i.shove = i.slide = i.jump = i.press = i.shield = i.rush = false;
      i.knock = null;
      this.charging = false;
      this.charge = 0;
    }
    return i;
  }

  consumeShot() { const s = this.intent.shoot; this.intent.shoot = null; return s; }

  /** yaw, względem którego liczony jest ruch (kamera) */
  get moveYaw() {
    if (!isSideCam(this.mode)) return this.yaw;
    const c = this.camera.position;
    return Math.atan2(-(this.focusNow.x - c.x), -(this.focusNow.z - c.z));
  }

  /** kierunek spojrzenia (jednostkowy) */
  lookDir(out = new THREE.Vector3()) {
    return out.set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
  }

  /** celowanie z kamery (z oczu, za zawodnikiem); telewizyjna: brak — mecz celuje kierunkiem ruchu */
  get aims() { return !isSideCam(this.mode); }

  /** yaw tułowia: z oczu patrzy tam, gdzie kamera; inne kamery: w stronę ruchu (null) */
  get bodyYaw(): number | null { return this.mode === 'fp' ? this.yaw + Math.PI : null; }

  /**
   * znacznik piłki: poza kadrem — miejsce na krawędzi ekranu i kąt strzałki; w kadrze i daleko — punkt nad piłką
   * (współrzędne 0..1 ekranu); null: widoczna z bliska
   */
  pointer(p: THREE.Vector3): { x: number; y: number; angle: number; far: boolean } | null {
    const c = this.camera;
    const dist = c.position.distanceTo(p);
    const v = _v.copy(p).project(c);
    const inFront = v.z < 1;
    if (inFront && Math.abs(v.x) < 0.94 && Math.abs(v.y) < 0.94) {
      if (dist < (isSideCam(this.mode) ? 1e9 : 22)) return null;
      const a = _w.copy(p).setY(p.y + 0.6).project(c);
      return { x: (a.x + 1) / 2, y: (1 - a.y) / 2, angle: 0, far: true };
    }
    // poza kadrem: kierunek w płaszczyźnie ekranu (za kamerą: odwrócony)
    let x = v.x, y = v.y;
    if (!inFront) { x = -x; y = -y; }
    const m = Math.max(Math.abs(x), Math.abs(y), 1e-3);
    x /= m; y /= m;
    const sx = (x * 0.94 + 1) / 2, sy = (1 - y * 0.94) / 2;
    // (kąt obrotu grotu skierowanego w dół, by wskazywał na zewnątrz ekranu)
    return { x: sx, y: sy, angle: Math.atan2(-x, -y), far: false };
  }

  /** punkt świata na ekranie (0..1) albo null, gdy za kamerą / poza kadrem */
  screen(p: THREE.Vector3): { x: number; y: number } | null {
    const v = _v.copy(p).project(this.camera);
    if (v.z >= 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) return null;
    return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 };
  }

  // --- efekty ---
  shake(amount: number) { this.trauma = Math.min(1, this.trauma + amount * (this.mode === 'fp' ? 1 : 0.4)); }
  kickFov(deg: number) { if (this.mode === 'fp') this.punch = Math.max(this.punch, deg); }
  shove() { this.shoveT = 0; }

  /** kamera: po aktualizacji zawodników */
  update(dt: number) {
    const p = this.player;
    if (!p) return;
    this.t += dt;
    this.focusNow.lerp(this.focus, 1 - Math.exp(-dt * 3));
    // wstęp: tułów skręca po ścieżce, spojrzenie razem z nim
    if (!this.control && this.mode === 'fp') {
      const d = Math.atan2(Math.sin(p.yaw - this.bodyYawPrev), Math.cos(p.yaw - this.bodyYawPrev));
      this.yaw += d;
    }
    this.bodyYawPrev = p.yaw;
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const s = this.trauma * this.trauma;
    const n = (k: number) => Math.sin(this.t * (37 + k * 11) + k * 1.7) * 0.6 + Math.sin(this.t * (59 + k * 7) + k) * 0.4;
    const cam = this.camera;
    if (this.mode === 'fp') this.eyes(p, dt, s, n);
    else if (this.mode === 'follow') this.behind(p, dt);
    else if (this.mode === 'action') this.action(dt);
    else this.broadcast(dt);
    if (this.mode !== 'fp') {
      cam.position.x += n(1) * s * 0.08;
      cam.position.y += n(2) * s * 0.06;
    }
    if (this.shoveT >= 0) { this.shoveT += dt; if (this.shoveT > 0.5) this.shoveT = -1; }
  }

  private eyes(p: Player, dt: number, s: number, n: (k: number) => number) {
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
    const fov = FP_FOV + 8 * THREE.MathUtils.clamp((sp - 4.2) / 2.2, 0, 1) + this.punch;
    if (Math.abs(fov - cam.fov) > 0.01) { cam.fov += (fov - cam.fov) * (1 - Math.exp(-dt * 8)); cam.updateProjectionMatrix(); }
  }

  /** za zawodnikiem: orbita wokół niego; bez ruchu myszy wolno wraca za plecy biegnącego */
  private behind(p: Player, dt: number) {
    this.idleLook += dt;
    const sp = Math.hypot(p.vel.x, p.vel.z);
    if (this.idleLook > 1 && sp > 2 && this.control) {
      const want = Math.atan2(-p.vel.x, -p.vel.z);
      const d = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
      this.yaw += d * (1 - Math.exp(-dt * 0.9));
    }
    const elev = THREE.MathUtils.clamp(0.3 - this.pitch * 0.9, 0.12, 1.1);
    const D = 7;
    const target = _v.copy(p.pos).setY(1.3);
    const pos = _w.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).multiplyScalar(D * Math.cos(elev)).add(target);
    pos.y = target.y + D * Math.sin(elev);
    if (!this.placed) { this.cam.copy(pos); this.placed = true; }
    this.cam.lerp(pos, 1 - Math.exp(-dt * 10));
    const cam = this.camera;
    cam.position.copy(this.cam);
    cam.lookAt(target.x - Math.sin(this.yaw) * 3, 1.1, target.z - Math.cos(this.yaw) * 3);
  }

  /** wysokość kamery telewizyjnej o krok (+1 wyżej, −1 niżej); zwraca nazwę */
  setTvHeight(i: number) {
    this.tvHeight = THREE.MathUtils.clamp(i, 0, TV_HEIGHTS.length - 1);
    if (isSideCam(this.mode)) this.applyMode();
    return (this.mode === 'action' ? ACTION_HEIGHTS : TV_HEIGHTS)[this.tvHeight].label;
  }

  /** telewizyjna: z trybuny głównej (zachód), jedzie wzdłuż boiska za piłką; wysokość z TV_HEIGHTS */
  private broadcast(dt: number) {
    const f = this.focusNow;
    const h = TV_HEIGHTS[this.tvHeight];
    const pos = _w.set(h.x, h.y, THREE.MathUtils.clamp(f.z * 0.8, -42, 42));
    if (!this.placed) { this.cam.copy(pos); this.focusNow.copy(this.focus); this.placed = true; }
    this.cam.lerp(pos, 1 - Math.exp(-dt * 2));
    const cam = this.camera;
    cam.position.copy(this.cam);
    cam.lookAt(f.x * 0.85, 0, f.z);
  }

  /**
   * akcja: z boku od trybuny głównej (−x), kilkanaście–kilkadziesiąt metrów od piłki, wyżej niż zawodnicy; jedzie za
   * akcją z opóźnieniem (bez szarpania przy podaniach), lekko wyprzedza kierunek gry. We wstępie (zawodnicy w tunelu
   * i za linią boczną) jak telewizyjna.
   */
  private action(dt: number) {
    const f = this.focusNow;
    const h = ACTION_HEIGHTS[this.tvHeight];
    if (f.x < -38) {
      // wstęp: drużyny w tunelu i przy wylocie — z murawy na wylot tunelu harmonijkowego
      const pos = _w.set(-27, 4.5, THREE.MathUtils.clamp(f.z, -20, 20) + 13);
      if (!this.placed) { this.cam.copy(pos); this.actionLook.set(-45, 1.3, f.z); this.placed = true; }
      this.cam.lerp(pos, 1 - Math.exp(-dt * 2));
      this.actionLook.lerp(_s.set(Math.max(f.x, -47), 1.3, f.z), 1 - Math.exp(-dt * 3));
      this.camera.position.copy(this.cam);
      this.camera.lookAt(this.actionLook);
      return;
    }
    const pos = _w.set(Math.max(f.x - h.d, -62), h.y, THREE.MathUtils.clamp(f.z * 0.92, -48, 48));
    if (!this.placed) { this.cam.copy(pos); this.focusNow.copy(this.focus); this.actionLook.copy(this.focus); this.placed = true; }
    this.cam.lerp(pos, 1 - Math.exp(-dt * 2.2));
    this.actionLook.lerp(f, 1 - Math.exp(-dt * 3.5));
    const cam = this.camera;
    cam.position.copy(this.cam);
    cam.lookAt(this.actionLook.x + 2, 0.6, this.actionLook.z);
  }
  private readonly actionLook = new THREE.Vector3();

  /**
   * ręce po mikserze: w biegu zamach ramion mocniej do przodu i łokcie bardziej zgięte (dłonie wchodzą w kadr),
   * przepchnięcie: obie ręce wyprostowane przed siebie
   */
  private arms(p: Player, _dt: number) {
    const sp = Math.hypot(p.vel.x, p.vel.z);
    const run = this.mode === 'fp' ? THREE.MathUtils.clamp((sp - 2.8) / 3, 0, 1) : 0;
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


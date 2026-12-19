import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Lighting } from './lighting';
import { loadPrivateAsset } from './private';
import { Ball, BALL_R, makeBall } from './ball';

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
export const FORMATION: [number, number][] = [
  [0, 50.4],                                          // bramkarz
  [24, 36], [8, 38.5], [-8, 38.5], [-24, 36],         // obrona
  [26, 19], [9, 21.5], [-9, 21.5], [-26, 19],         // pomoc
  [6, 6], [-6, 5]                                      // atak
];
/** rozpoczęcie: napastnicy przy piłce (rozpoczynający, nr 10 przy niej) albo poza kołem środkowym */
function kickoffSpot(i: number, kickoff: boolean): [number, number] {
  if (i < 9) return FORMATION[i];
  if (kickoff) return i === 9 ? [0.05, 0.6] : [-2.6, 0.5];
  return [i === 9 ? 7 : -7, 10.5];
}
/** tunel: kolumna od wylotu w głąb, co 0,62 m (11 zawodników mieści się do drzwi) */
const TUNNEL_STEP = 0.62;
const NORTH = Math.PI;              // yaw patrzenia w −z (model patrzy w +z przy yaw 0)
const WEST = -Math.PI / 2;
const HAIR_TINTS = [0xffffff, 0x8a7a6a, 0x4a3c30, 0xb8a080, 0x2a2420];

type Mode = 'off' | 'walkout' | 'warmup' | 'match';
/** stroje (tools/players/kit_textures.py): tekstury w textures/pilkarze/<klub>/ */
export type Kit = 'lks' | 'widzew';
const SOUTH = 0;                    // yaw patrzenia w +z
const yawTo = (from: THREE.Vector3, to: THREE.Vector3) => Math.atan2(to.x - from.x, to.z - from.z);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

interface PlayOpts { loop?: boolean; fade?: number; timeScale?: number; then?: string; offset?: number }

/** jednorazowa czynność (kopnięcie, wślizg, reakcja na przepchnięcie): klip, przesunięcie korzenia, chwila kontaktu */
export interface ActOpts {
  timeScale?: number;
  fade?: number;
  /** prędkość przesuwania korzenia do przodu (m/s; klipy w miejscu z przesunięciem: wślizg, upadek) */
  travel?: number;
  /** kierunek przesuwania (yaw); domyślnie przód zawodnika */
  travelYaw?: number;
  /** chwila kontaktu w czasie klipu (s) i co wtedy */
  contact?: number;
  onContact?: () => void;
  /** po zakończeniu */
  then?: () => void;
  /** przerwać wcześniej (s czasu klipu) */
  until?: number;
  /** zacząć od tej chwili klipu (s): pominięty zamach */
  offset?: number;
}

type BoneName = 'toeR' | 'toeL' | 'head' | 'handL' | 'handR' | 'armL' | 'armR' | 'foreL' | 'foreR' | 'spine';

/**
 * Zawodnik: klon modelu, własny mikser. Ruch po punktach (pokazy, wybiegnięcie) albo sterowany prędkością (mecz):
 * klip lokomocji wybierany z prędkości względem tułowia (chód, trucht, bieg, sprint, krok odstawny, bieg tyłem),
 * tempo klipu dopasowane do prędkości. Czynności jednorazowe z chwilą kontaktu (kopnięcie) i przesunięciem.
 */
export class Player {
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
  readonly bones: Record<BoneName, THREE.Object3D>;
  /** prędkość (m/s) w świecie */
  readonly vel = new THREE.Vector3();
  /** sterowanie prędkością (mecz) zamiast ruchu po punktach */
  steering = false;
  private readonly want = new THREE.Vector3();
  private faceYaw: number | null = null;
  /** przyspieszenie (m/s²) przy sterowaniu */
  accel = 11;
  /** mnożnik prędkości przy sterowaniu (tempo gry) */
  pace = 1;
  /** szybkość obrotu (rad/s) */
  turnRate = 9;
  /** spoczynek w meczu */
  idleClip = 'OffensiveIdle';
  /** prowadzi piłkę (klip prowadzenia w truchcie) */
  dribbling = false;
  private locoPending = '';
  private locoHold = 0;
  private act: (ActOpts & { name: string; t: number; dur: number; contacted: boolean }) | null = null;
  /** odepchnięcie (m/s), wygasa */
  readonly push = new THREE.Vector3();
  /** wywoływane po mikserze (ręce w widoku z pierwszej osoby) */
  post: ((dt: number) => void) | null = null;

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
      handL: find(/L_Hand(_\d+)?$/), handR: find(/R_Hand(_\d+)?$/),
      armL: find(/L_Upper_?arm(_\d+)?$/i), armR: find(/R_Upper_?arm(_\d+)?$/i),
      foreL: find(/L_Forearm(_\d+)?$/i), foreR: find(/R_Forearm(_\d+)?$/i), spine: find(/Spine0?2(_\d+)?$/)
    };
  }

  get pos() { return this.root.position; }
  get forward() { return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  get moving() { return this.path.length > 0; }
  get busy() { return this.act !== null; }
  get acting() { return this.act?.name ?? ''; }

  duration(name: string) { return this.actions.get(name)?.getClip().duration ?? 1; }

  action(name: string) { return this.actions.get(name); }

  has(name: string) { return this.actions.has(name); }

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
    this.steering = false;
    this.path = points.map((p) => p.clone());
    this.speed = speed;
    this.arrive = then ?? null;
    this.wantYaw = null;
    this.play(clip, { timeScale: speed / (this.speeds[clip] ?? speed), fade: 0.2 });
  }

  face(yaw: number) { this.wantYaw = yaw; }

  stop() { this.path = []; this.arrive = null; }

  /** mecz: docelowa prędkość (m/s, xz) i kierunek tułowia (null: w stronę ruchu) */
  steer(v: THREE.Vector3, faceYaw: number | null = null) {
    if (!this.steering) {
      this.steering = true;
      this.path = [];
      this.arrive = null;
    }
    this.want.set(v.x * this.pace, 0, v.z * this.pace);
    this.faceYaw = faceYaw;
  }

  /** czynność jednorazowa; true, gdy się zaczęła */
  perform(name: string, o: ActOpts = {}) {
    if (!this.actions.has(name)) return false;
    this.steering = true;
    this.path = [];
    this.arrive = null;
    this.act = { ...o, name, t: o.offset ?? 0, dur: Math.min(o.until ?? Infinity, this.duration(name)), contacted: false };
    this.play(name, { loop: false, timeScale: o.timeScale ?? 1, fade: o.fade ?? 0.12, offset: o.offset });
    this.onceLeft = -1;
    this.locoPending = '';
    return true;
  }

  /** przerwanie czynności (np. zawodnik przewrócony w trakcie strzału) */
  cancel() { this.act = null; this.currentName = ''; }

  /** odepchnięcie (m/s) */
  knock(v: THREE.Vector3) { this.push.add(v); }

  /** widok z pierwszej osoby: głowa (i włosy na niej) zwinięta w punkt, kamera w jej miejscu */
  hideHead(hidden = true) {
    this.headHidden = hidden;
    if (!hidden) {
      this.bones.head.scale.setScalar(1);
      if (this.headRestSet) this.bones.head.position.copy(this.headRest);
    }
  }
  private headHidden = false;
  /** oczy (staw głowy z animacji, przed zwinięciem głowy) */
  readonly eye = new THREE.Vector3();
  private readonly headRest = new THREE.Vector3();
  private headRestSet = false;

  update(dt: number) {
    if (this.steering) this.updateSteer(dt);
    else if (this.path.length) {
      const target = this.path[0];
      const dx = target.x - this.pos.x, dz = target.z - this.pos.z;
      const dist = Math.hypot(dx, dz);
      const step = this.speed * dt;
      this.turnTo(Math.atan2(dx, dz), dt, 7);
      if (dist <= step) {
        this.pos.set(target.x, 0, target.z);
        this.path.shift();
        if (!this.path.length) {
          this.vel.set(0, 0, 0);
          const cb = this.arrive;
          this.arrive = null;
          if (cb) cb(); else this.play('OffensiveIdle');
        }
      } else {
        this.vel.set(dx / dist * this.speed, 0, dz / dist * this.speed);
        this.pos.x += dx / dist * step;
        this.pos.z += dz / dist * step;
      }
    } else {
      this.vel.set(0, 0, 0);
      if (this.wantYaw !== null) this.turnTo(this.wantYaw, dt, 4);
    }
    if (this.onceLeft >= 0) {
      this.onceLeft -= dt;
      if (this.onceLeft < 0 && this.thenName) this.play(this.thenName);
    }
    this.root.rotation.y = this.yaw;
    this.mixer.update(dt);
    if (this.headHidden) this.collapseHead();
    this.post?.(dt);
  }

  /**
   * głowa zwinięta w punkt cofnięty za oczy, do wnętrza tułowia: skóra szyi związana częściowo z głową rozciąga się
   * tam (za kamerę), a nie przed nią; położenie oczu zapamiętane z pozy klipu
   */
  private collapseHead() {
    const h = this.bones.head;
    if (!this.headRestSet) { this.headRest.copy(h.position); this.headRestSet = true; }
    h.position.copy(this.headRest);        // (ścieżki klipu mogą nie mieć pozycji głowy)
    h.scale.setScalar(1);
    this.root.updateMatrixWorld(true);
    h.getWorldPosition(this.eye);
    const parent = h.parent!;
    const back = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)).multiplyScalar(-0.28);
    back.y = -0.22;
    const target = this.eye.clone().add(back);
    parent.worldToLocal(target);
    h.position.copy(target);
    h.scale.setScalar(1e-3);
  }

  private updateSteer(dt: number) {
    const a = this.act;
    if (a) {
      // czynność: korzeń przesuwany z prędkością klipu (wytraca ją), sterowanie wstrzymane
      a.t += dt * (a.timeScale ?? 1);
      const yaw = a.travelYaw ?? this.yaw;
      const k = Math.max(0, 1 - a.t / a.dur);
      this.vel.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar((a.travel ?? 0) * Math.min(1, 1.6 * k));
      if (!a.contacted && a.contact !== undefined && a.t >= a.contact) {
        a.contacted = true;
        a.onContact?.();
      }
      if (a.t >= a.dur - 0.12) {
        this.act = null;
        this.currentName = '';
        a.then?.();
      }
    } else {
      // przyspieszenie ograniczone, hamowanie mocniejsze
      const dx = this.want.x - this.vel.x, dz = this.want.z - this.vel.z;
      const d = Math.hypot(dx, dz);
      const braking = this.want.lengthSq() < this.vel.lengthSq();
      const max = this.accel * (braking ? 1.5 : 1) * dt;
      if (d > max) { this.vel.x += dx / d * max; this.vel.z += dz / d * max; } else { this.vel.x = this.want.x; this.vel.z = this.want.z; }
      const sp = Math.hypot(this.vel.x, this.vel.z);
      if (this.faceYaw !== null) this.turnTo(this.faceYaw, dt, this.turnRate);
      else if (sp > 0.4) this.turnTo(Math.atan2(this.vel.x, this.vel.z), dt, this.turnRate);
      this.locomotion(dt, sp);
    }
    this.pos.x += (this.vel.x + this.push.x) * dt;
    this.pos.z += (this.vel.z + this.push.z) * dt;
    this.push.multiplyScalar(Math.max(0, 1 - 6 * dt));
  }

  /** klip ruchu z prędkości względem tułowia; zmiana po 0,1 s (bez migotania na progach) */
  private locomotion(dt: number, sp: number) {
    let name = this.idleClip, scale = 1;
    if (sp > 0.3) {
      const f = (this.vel.x * Math.sin(this.yaw) + this.vel.z * Math.cos(this.yaw)) / sp;
      const r = (-this.vel.x * Math.cos(this.yaw) + this.vel.z * Math.sin(this.yaw)) / sp;
      if (f < -0.6) name = 'JogBack';
      else if (Math.abs(r) > 0.75 && sp < 4.5) name = r > 0 ? 'StrafeR' : 'StrafeL';
      else if (this.dribbling && sp < 4.4) name = 'Dribble';
      else name = sp < 2.0 ? 'Walk' : sp < 3.7 ? 'JogForward' : sp < 5.4 ? 'MediumRun' : 'Sprint';
      if (!this.actions.has(name)) name = 'JogForward';
      scale = THREE.MathUtils.clamp(sp / (this.speeds[name] ?? sp), 0.55, 1.7);
    }
    if (name !== this.currentName) {
      if (name !== this.locoPending) { this.locoPending = name; this.locoHold = 0; }
      this.locoHold += dt;
      if (this.locoHold > 0.1 || !this.currentName) {
        this.play(name, { timeScale: scale, fade: 0.2, offset: this.current ? this.phase() * this.duration(name) : 0 });
        this.locoPending = '';
      }
    } else if (this.current) {
      this.current.timeScale = scale;
    }
  }

  /** faza cyklu bieżącego klipu 0..1 (zmiana kroku bez przeskoku nogi) */
  private phase() {
    const c = this.current;
    if (!c) return 0;
    const d = c.getClip().duration;
    return d > 0 ? (c.time % d) / d : 0;
  }

  private turnTo(target: number, dt: number, rate: number) {
    const d = wrap(target - this.yaw);
    this.yaw = wrap(this.yaw + Math.sign(d) * Math.min(Math.abs(d), rate * dt));
  }

  /** punkt świata kości (po ostatniej aktualizacji miksera) */
  bone(name: BoneName, out = new THREE.Vector3()) {
    // (tylko łańcuch rodziców tej kości, nie cały szkielet)
    return this.bones[name].getWorldPosition(out);
  }

  /** miejsce piłki przy prawej nodze, przed zawodnikiem */
  foot(out = new THREE.Vector3()) {
    return out.copy(this.pos).addScaledVector(this.forward, 0.38).setY(BALL_R);
  }
}

/** Kontakt w klipie: chwila (s) i miejsce kości względem korzenia zawodnika (x w prawo... jak model: +z przód). */
export interface Contact { t: number; at: THREE.Vector3 }

/** Czasy kontaktu w klipach (kopnięcie, chwyt), mierzone raz na kopii modelu: gdzie kość rusza się najszybciej. */
export interface Timing {
  pass: number; juggle: number; catch: number;
  /** podanie, strzał w biegu, strzał z miejsca, wybicie bramkarza: stopa przy piłce */
  kick: Record<'SoccerPass' | 'ShotRun' | 'ShotPower' | 'GkDropKick' | 'SlideTackle', Contact>;
  header: Contact; throwIn: Contact;
  /** bramkarz: dłonie najdalej w bok w paradzie (lewej, prawej), chwyt niski */
  dive: Record<'GkDiveLeft' | 'GkDiveRight' | 'GkCatchLow' | 'GkCatch', Contact>;
}

function measure(model: THREE.Object3D, clips: THREE.AnimationClip[]): Timing {
  const probe = new Player(cloneSkinned(model), clips, {});
  const step = 1 / 60;
  /** położenia kości w kolejnych chwilach klipu (względem korzenia) */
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
    for (let i = from; i < xs.length; i++) { const v = f(i); if (v > best) { best = v; at = i; } }
    return at;
  };
  /** kontakt: najszybszy ruch którejś z kości (np. obu stóp) */
  const fastest = (clip: string, bones: (keyof Player['bones'])[], fallback: Contact): Contact => {
    const tr = track(clip, ...bones);
    if (tr.length < 3) return fallback;
    let best = -1, at = fallback;
    for (let i = 1; i < tr.length; i++) {
      for (let b = 0; b < bones.length; b++) {
        const v = tr[i].p[b].distanceTo(tr[i - 1].p[b]);
        if (v > best && tr[i].t > 0.08) { best = v; at = { t: tr[i].t, at: tr[i].p[b].clone() }; }
      }
    }
    return at;
  };
  const foot = (clip: string) => fastest(clip, ['toeR', 'toeL'], { t: 0.4, at: new THREE.Vector3(0.1, 0.1, 0.4) });
  // żonglerka: najszybciej w górę; chwyt: dłonie najbliżej siebie
  const jug = track('JuggleRightKick', 'toeR');
  const gk = track('GkCatch', 'handL', 'handR');
  // (chwyt: pierwsza chwila, gdy dłonie zejdą się prawie najbliżej — potem bramkarz trzyma piłkę do końca klipu)
  const gap = gk.map((s) => s.p[0].distanceTo(s.p[1]));
  const closest = Math.min(...gap.filter((_, i) => gk[i].t > 0.2));
  const caught = gk.find((s, i) => s.t > 0.2 && gap[i] < closest + 0.03);
  /** parada: dłonie najdalej od osi */
  const dive = (clip: string): Contact => {
    const tr = track(clip, 'handL', 'handR');
    if (!tr.length) return { t: 0.6, at: new THREE.Vector3(1.6, 0.6, 0) };
    const mid = (i: number) => tr[i].p[0].clone().add(tr[i].p[1]).multiplyScalar(0.5);
    const i = argmax(tr, (k) => Math.hypot(mid(k).x, mid(k).z), 0);
    return { t: tr[i].t, at: mid(i) };
  };
  const pass = foot('SoccerPass');
  const head = track('Header', 'head');
  const hi = head.length ? argmax(head, (i) => head[i].p[0].distanceTo(head[i - 1].p[0])) : 0;
  const thr = track('ThrowIn', 'handL', 'handR');
  const ti = thr.length ? argmax(thr, (i) => thr[i].p[0].distanceTo(thr[i - 1].p[0])) : 0;
  return {
    pass: Math.max(0.1, pass.t),
    juggle: jug.length ? jug[argmax(jug, (i) => jug[i].p[0].y - jug[i - 1].p[0].y)].t : 0.1,
    catch: caught?.t ?? 0.5,
    kick: {
      SoccerPass: pass, ShotRun: foot('ShotRun'), ShotPower: foot('ShotPower'), GkDropKick: foot('GkDropKick'),
      SlideTackle: foot('SlideTackle')
    },
    header: head.length ? { t: head[hi].t, at: head[hi].p[0].clone() } : { t: 0.5, at: new THREE.Vector3(0, 1.9, 0.2) },
    throwIn: thr.length ? { t: thr[ti].t, at: thr[ti].p[0].clone().add(thr[ti].p[1]).multiplyScalar(0.5) } : { t: 1, at: new THREE.Vector3(0, 2.2, 0.2) },
    dive: {
      GkDiveLeft: dive('GkDiveLeft'), GkDiveRight: dive('GkDiveRight'), GkCatchLow: dive('GkCatchLow'),
      GkCatch: caught ? { t: caught.t, at: caught.p[0].clone().add(caught.p[1]).multiplyScalar(0.5) } : { t: 0.5, at: new THREE.Vector3(0, 1.2, 0.3) }
    }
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

/**
 * Drużyna w stroju `kit` na połowie `side` (1: południowa, broni bramki z = +52,5; −1: północna). Pokaz [P]: ŁKS sam;
 * mecz (src/match.ts): dwie drużyny jednocześnie.
 */
export class Team {
  mode: Mode = 'off';
  private _players: Player[] = [];
  private balls: Ball[] = [];
  /** piłki spoza drużyny z cieniem w jej puli (piłka meczowa) */
  readonly tracked: Ball[] = [];
  private shadows = new GroundShadows(110);
  private drills: { update(dt: number): void }[] = [];
  private schedule: { at: number; fn: () => void }[] = [];
  private clock = 0;
  private loading: Promise<void> | null = null;
  private _timing: Timing | null = null;
  private readonly group = new THREE.Group();

  constructor(scene: THREE.Scene, private readonly lighting: Lighting, private readonly loader: GLTFLoader,
    readonly kit: Kit = 'lks', readonly side: 1 | -1 = 1) {
    this.group.visible = false;
    this.group.add(this.shadows.mesh);
    scene.add(this.group);
  }

  get players(): readonly Player[] { return this._players; }
  get timing() { return this._timing!; }
  /** kierunek ataku wzdłuż z (ŁKS z południowej połowy atakuje na północ, w −z) */
  get attack() { return -this.side; }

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
      this._timing = timing;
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
        this._players.push(p);
        this.group.add(p.root);
      }
    })();
    return this.loading;
  }

  /** punkt boiska z układu „naszej” połowy (z > 0) na połowę tej drużyny */
  at(x: number, z: number) {
    return new THREE.Vector3(x * this.side, 0, z * this.side);
  }

  get forwardYaw() {
    return this.side > 0 ? NORTH : SOUTH;
  }

  /** mecz: zawodnicy ustawieni w tunelu kolumną `lane` (m od osi tunelu), przodem do wylotu */
  async lineUpInTunnel(lane: number) {
    await this.load();
    this.mode = 'match';
    this.drills = [];
    this.schedule = [];
    this.balls.forEach((b) => (b.mesh.visible = false));
    this.group.visible = true;
    this._players.forEach((p, i) => {
      p.root.visible = true;
      p.stop();
      p.steering = false;
      p.cancel();
      p.vel.set(0, 0, 0);
      p.pos.set(TUNNEL_MOUTH.x - 0.4 - i * TUNNEL_STEP, 0, lane);
      p.yaw = Math.PI / 2;
      p.face(Math.PI / 2);
      p.play(['BreathingIdle', 'OffensiveIdle', 'SoccerIdle'][i % 3], { offset: Math.random() * 4, fade: 0 });
    });
  }

  /** marsz kolumną do wylotu, truchtem do rzędu przy linii środkowej, przodem do trybuny głównej */
  walkOut(lane: number): Promise<void> {
    return new Promise((done) => {
      let arrived = 0;
      const mouth = TUNNEL_MOUTH.clone().setZ(lane);
      this._players.forEach((p, i) => {
        const slot = new THREE.Vector3(LINEUP_X, 0, this.side * (1.3 + i * 1.15));
        this.after(i * 0.12, () => p.moveTo([mouth.clone().setX(mouth.x + 0.4 - i * 0.05)], 1.5, 'Walk', () =>
          p.moveTo([new THREE.Vector3(LINEUP_X - 3, 0, slot.z), slot], 3.2, 'JogForward', () => {
            p.play(i % 2 ? 'BreathingIdle' : 'OffensiveIdle', { offset: Math.random() * 3 });
            p.face(WEST);
            if (++arrived === this._players.length) done();
          })));
      });
    });
  }

  /** truchtem na pozycje rozpoczęcia (`kickoff`: ta drużyna rozpoczyna) */
  toKickoff(kickoff: boolean, speed = 3): Promise<void> {
    return new Promise((done) => {
      let arrived = 0;
      this._players.forEach((p, i) => {
        p.steering = false;
        p.cancel();
        p.dribbling = false;
        const [x, z] = kickoffSpot(i, kickoff);
        this.after(Math.random() * 0.4, () => p.moveTo([this.at(x, z)], speed, 'JogForward', () => {
          p.play(i === 0 ? 'GkIdle' : ['OffensiveIdle', 'SoccerIdle', 'BreathingIdle'][i % 3], { offset: Math.random() * 4 });
          p.face(this.forwardYaw);
          if (++arrived === this._players.length) done();
        }));
      });
    });
  }

  /** natychmiast na pozycje rozpoczęcia (pominięcie wstępu) */
  placeKickoff(kickoff: boolean) {
    this.schedule = [];
    this._players.forEach((p, i) => {
      p.stop();
      p.steering = false;
      p.cancel();
      p.vel.set(0, 0, 0);
      const [x, z] = kickoffSpot(i, kickoff);
      p.pos.copy(this.at(x, z));
      p.yaw = this.forwardYaw;
      p.face(this.forwardYaw);
      p.root.visible = true;
      p.play(i === 0 ? 'GkIdle' : 'OffensiveIdle', { offset: Math.random() * 4, fade: 0 });
    });
  }

  /** pozycja w ustawieniu (gra) w świecie */
  home(i: number) {
    return this.at(FORMATION[i][0], FORMATION[i][1]);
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
    this._players.forEach((p, i) => {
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
          if (++arrived === this._players.length) this.after(6, () => this.toPositions(kickoff));
        });
      });
    });
  }

  private toPositions(kickoff = true) {
    this._players.forEach((p, i) => {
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
    const P = this._players, B = this.balls;
    if (!P[0].root.visible) {
      // (rozgrzewka bez wybiegnięcia: od razu na boisku)
      P.forEach((p, i) => { p.root.visible = true; p.pos.copy(this.at(FORMATION[i][0], FORMATION[i][1])); });
    }
    const v = (x: number, z: number) => this.at(x, z);
    const stations: { who: number[]; at: THREE.Vector3[]; start: () => { update(dt: number): void } }[] = [
      { who: [0, 1], at: [v(0, 50.6), v(0, 39)], start: () => new Keeper(P[0], P[1], B[0], this._timing!) },
      { who: [2, 3], at: [v(-22, 14), v(-22, 26)], start: () => new PassingPair(P[2], P[3], B[1], this._timing!) },
      { who: [4, 5], at: [v(-8, 14), v(-8, 26)], start: () => new PassingPair(P[4], P[5], B[2], this._timing!) },
      { who: [6, 7], at: [v(12, 14), v(12, 26)], start: () => new PassingPair(P[6], P[7], B[3], this._timing!) },
      { who: [8], at: [v(24, 17)], start: () => new Juggler(P[8], B[4], this._timing!) },
      { who: [9], at: [v(27, 29)], start: () => new Juggler(P[9], B[5], this._timing!) },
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
    if (this.mode === 'off' || !this._players.length) return;
    this.clock += dt;
    const due = this.schedule.filter((s) => s.at <= this.clock);
    this.schedule = this.schedule.filter((s) => s.at > this.clock);
    due.forEach((s) => s.fn());
    for (const p of this._players) if (p.root.visible) p.update(dt);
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
    for (const p of this._players) if (p.root.visible) cast(p.pos, 1.8, 0.7);
    for (const b of [...this.balls, ...this.tracked]) {
      if (b.mesh.visible) cast(new THREE.Vector3(b.position.x, 0, b.position.z), 0.22 + b.position.y, 0.24);
    }
    sh.end();
  }
}

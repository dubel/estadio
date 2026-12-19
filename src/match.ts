import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Lighting } from './lighting';
import { Team, type Player, type Contact } from './team';
import { Ball, BALL_R, GOAL, PITCH, makeBall } from './ball';
import { FirstPerson, CAMERA_LABEL, TV_HEIGHTS, type CameraMode, type Input } from './fp';
import type { Pad } from './gamepad';
import type { Sfx } from './sfx';
import { MatchHud } from './matchHud';
import SQUADS from './squads.json';

/**
 * Mecze (przycisk „Graj!”): na razie derby z Widzewem, gracz zawsze jest numerem 10 ŁKS i widzi mecz jego oczami.
 * Przebieg: kolumny obu drużyn w tunelu harmonijkowym, marsz do wylotu i trucht do rzędów przy linii środkowej,
 * ustawienie do rozpoczęcia, gwizdek. W grze: gracz steruje (src/fp.ts), pozostałych 21 prowadzi proste AI
 * (ustawienie przesuwane za piłką, pressing najbliższego, podania, strzały, bramkarz z paradami). Aut, rożny, od
 * bramki, gol z powtórnym rozpoczęciem, przerwa i koniec; zegar biegnie 6× szybciej niż rzeczywisty.
 */
export type Fixture = 'derby';

export const FIXTURES: Record<Fixture, { title: string; subtitle: string }> = {
  derby: { title: 'Derby z Widzewem', subtitle: 'ŁKS Łódź – Widzew Łódź' }
};

type Phase = 'tunnel' | 'walkout' | 'lineup' | 'positions' | 'kickoff' | 'play' | 'dead' | 'goal' | 'break' | 'end';
type Restart = 'throw' | 'corner' | 'goalkick';

const USER = 9;                 // numer 10 (na początku; w kamerze telewizyjnej gracz zmienia zawodnika)
const CLOCK_RATE = 6;           // sekund meczu na sekundę
const HALF = 45 * 60;
const REACH = 0.75;             // przyjęcie piłki: od punktu przed stopami
const BODY_R = 0.32;
const SEP = 0.62;               // najmniejszy odstęp zawodników
const PACE = 0.9;               // tempo gry: prędkości biegu (gracz i AI) względem pełnych
const PASS_PACE = 0.94;         // podania po ziemi trochę wolniejsze

const HINT = 'WASD bieg • Shift sprint • LPM strzał (przytrzymaj) • PPM podanie • E przepchnięcie • Q wślizg • Spacja główka';

/** stan AI zawodnika */
interface Brain {
  team: Team;
  i: number;
  /** blokada przejęcia piłki (po stracie, po kopnięciu) */
  noTouch: number;
  /** odliczanie do decyzji z piłką */
  think: number;
  /** odliczanie do próby odbioru */
  tackle: number;
  /** wywrócony / zamroczony po przepchnięciu */
  down: number;
}

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _u = new THREE.Vector3();
const yawTo = (from: THREE.Vector3, to: THREE.Vector3) => Math.atan2(to.x - from.x, to.z - from.z);
const flat = (v: THREE.Vector3) => Math.hypot(v.x, v.z);
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** punkt kontaktu z klipu w świecie (`at` względem korzenia, model patrzy w +z) */
function contactWorld(p: Player, c: Contact, out = new THREE.Vector3()) {
  const s = Math.sin(p.yaw), co = Math.cos(p.yaw);
  return out.set(p.pos.x + c.at.x * co + c.at.z * s, c.at.y, p.pos.z - c.at.x * s + c.at.z * co);
}

/** prędkość uderzenia do punktu `to` z prędkością poziomą `speed` (wysokość celu `y`), z poprawką na opór */
function aimVelocity(from: THREE.Vector3, to: THREE.Vector3, speed: number, y: number) {
  const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz);
  const t = d / speed * (1 + 0.006 * d);
  const vy = (y - from.y + 0.5 * 9.81 * t * t) / t;
  return new THREE.Vector3(dx / d * speed, vy, dz / d * speed);
}

export class Match {
  active: Fixture | null = null;
  readonly home: Team;
  readonly away: Team;
  readonly ball: Ball;
  readonly fp: FirstPerson;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly hud = new MatchHud();
  private phase: Phase = 'tunnel';
  private phaseT = 0;
  private session = 0;
  private brains = new Map<Player, Brain>();
  private owner: Player | null = null;
  private lastTouch: Player | null = null;
  private kicker: { p: Player; t: number } | null = null;
  private score = [0, 0];
  private clock = 0;
  private half = 1;
  private kickoffTeam: Team;
  private restart: { type: Restart; team: Team; spot: THREE.Vector3; taker: Player | null; taken: boolean } | null = null;
  private keeperHold: Player | null = null;
  /** bramkarz czeka z paradą (s) */
  private saveAt: { gk: Player; t: number } | null = null;
  /** adresat podania: biegnie do linii piłki */
  private receiver: { p: Player; t: number } | null = null;
  private holdT = 0;
  private shoveCool = 0;
  private hitstop = 0;
  private touchT = 0;
  private readonly toeY = new Map<Player, [number, number]>();
  private readonly input: Input;
  /** zdarzenia do testów (tools/match_trace.mjs) */
  readonly log: string[] = [];

  constructor(scene: THREE.Scene, lighting: Lighting, loader: GLTFLoader, camera: THREE.PerspectiveCamera,
    private readonly sfx: Sfx, input: Input, private readonly pad: Pad) {
    this.home = new Team(scene, lighting, loader, 'lks', 1);
    this.away = new Team(scene, lighting, loader, 'widzew', -1);
    this.kickoffTeam = this.home;
    this.ball = makeBall();
    this.ball.mesh.visible = false;
    this.home.tracked.push(this.ball);
    scene.add(this.ball.mesh);
    this.fp = new FirstPerson(camera);
    this.camera = camera;
    // pierścień z grotem w stronę biegu (jak wskaźnik zawodnika w FIFA)
    const ringGeo = new THREE.RingGeometry(0.5, 0.62, 40).rotateX(-Math.PI / 2);
    const tip = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.16, 0, 0.66), new THREE.Vector3(0.16, 0, 0.66), new THREE.Vector3(0, 0, 0.95)]);
    this.ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
    this.ring.add(new THREE.Mesh(tip, this.ring.material as THREE.Material));
    this.ring.renderOrder = 2;
    this.ring.visible = false;
    scene.add(this.ring);
    this.input = input;
    this.ball.onEvent = (e, k, at) => {
      if (e === 'bounce') this.sfx.bounce(k, at);
      else if (e === 'post') { this.sfx.post(k, at); this.fp.shake(Math.min(0.3, k / 60) * this.near(at)); }
      else this.sfx.net(k, at);
    };
  }

  get user() { return this.home.players[this.userIdx]; }
  private userIdx = USER;
  /** kondycja zawodników sterowanych przez gracza (0..1) */
  private readonly fatigue = new Map<Player, number>();
  private get stamina() { return this.fatigue.get(this.user) ?? 1; }
  private set stamina(v: number) { this.fatigue.set(this.user, v); }
  /** pierścień pod sterowanym zawodnikiem (kamery z zewnątrz) */
  private readonly ring: THREE.Mesh;

  /** zmiana sterowanego zawodnika (kamera telewizyjna): poprzedni wraca pod AI */
  private switchTo(p: Player) {
    if (p === this.user || p === this.home.players[0]) return;
    const old = this.user;
    old.pace = PACE;
    old.dribbling = false;
    this.userIdx = this.home.players.indexOf(p);
    p.pace = 1;
    this.fp.retarget(p);
    this.brains.get(p)!.think = 0.3;
    this.sfx.touch(null, 0.25);
  }

  /** Tab / LB: partner najbliżej piłki (z piłką: ten, kto ją ma) */
  switchNearest() {
    // (z piłką LB to modyfikator: prostopadła górą)
    if (this.fp.mode !== 'tv' || !this.fp.control || this.owner === this.user) return;
    const b = this.ball.position;
    if (this.owner && this.teamOf(this.owner) === this.home && this.owner !== this.home.players[0]) { this.switchTo(this.owner); return; }
    let best: Player | null = null, bd = Infinity;
    for (const t of this.home.players) {
      if (t === this.user || t === this.home.players[0]) continue;
      const d = t.pos.distanceTo(b);
      if (d < bd) { bd = d; best = t; }
    }
    if (best) this.switchTo(best);
  }

  /** nazwisko z koszulki (src/squads.json) */
  private name(p: Player) {
    const i = this.home.players.indexOf(p);
    return i >= 0 ? `${i + 1} ${SQUADS.lks[i].toUpperCase()}` : '';
  }
  /** gracz ma sterowanie (mysz w meczu obraca widok) */
  get firstPerson() { return this.active !== null && this.fp.player !== null; }

  async start(fixture: Fixture) {
    const session = ++this.session;
    this.active = fixture;
    this.score = [0, 0];
    this.clock = 0;
    this.half = 1;
    this.fatigue.clear();
    this.userIdx = USER;
    this.owner = null;
    this.restart = null;
    this.keeperHold = null;
    this.ball.mesh.visible = false;
    this.hud.show(true);
    this.hud.setScore(0, 0, 0);
    this.hud.setHint('Enter — pomiń wstęp');
    this.setPhase('tunnel');
    // (kolumny 1,2 m od siebie w tunelu szerokim na 2,2 m: ŁKS od południa)
    await Promise.all([this.home.lineUpInTunnel(0.6), this.away.lineUpInTunnel(-0.6)]);
    if (session !== this.session) return;
    this.brains.clear();
    for (const team of [this.home, this.away]) {
      team.players.forEach((p, i) => this.brains.set(p, { team, i, noTouch: 0, think: rnd(0.5, 1.5), tackle: 0, down: 0 }));
    }
    for (const p of [...this.home.players, ...this.away.players]) { p.turnRate = 9; p.pace = p === this.user ? 1 : PACE; }
    this.fp.attach(this.user);
    this.fp.control = false;
    this.hud.say('Derby Łodzi', 'ŁKS Łódź – Widzew Łódź', 4);
    await this.wait(5, session);
    if (this.phase !== 'tunnel') return;
    this.sfx.whistle('short');
    this.setPhase('walkout');
    await Promise.all([this.home.walkOut(0.6), this.away.walkOut(-0.6)]);
    if (session !== this.session || (this.phase as Phase) !== 'walkout') return;
    this.setPhase('lineup');
    await this.wait(5, session);
    if ((this.phase as Phase) !== 'lineup') return;
    this.setPhase('positions');
    this.kickoffTeam = this.home;
    await Promise.all([this.home.toKickoff(true), this.away.toKickoff(false)]);
    if (session !== this.session || (this.phase as Phase) !== 'positions') return;
    this.prepareKickoff();
  }

  /** Enter: wstęp pominięty, od razu ustawienie do rozpoczęcia */
  skip() {
    if (!['tunnel', 'walkout', 'lineup', 'positions'].includes(this.phase) || !this.fp.player) return;
    this.kickoffTeam = this.home;
    this.home.placeKickoff(true);
    this.away.placeKickoff(false);
    if (this.fp.player !== this.user) this.fp.attach(this.user);
    this.prepareKickoff();
  }

  stop() {
    this.session++;
    this.active = null;
    this.home.hide();
    this.away.hide();
    this.ball.mesh.visible = false;
    this.ring.visible = false;
    this.fp.detach();
    this.hud.show(false);
    this.sfx.breath(0);
  }

  private near(at: THREE.Vector3) {
    return 1 / (1 + this.fp.player!.pos.distanceTo(at) / 10);
  }

  private setPhase(p: Phase) {
    this.phase = p;
    this.phaseT = 0;
  }

  private wait(s: number, session: number) {
    return new Promise<void>((r) => {
      const t0 = this.phaseT, phase = this.phase;
      const tick = () => {
        if (session !== this.session || this.phase !== phase || this.phaseT - t0 >= s) r();
        else requestAnimationFrame(tick);
      };
      tick();
    });
  }

  private prepareKickoff() {
    this.setPhase('kickoff');
    this.owner = null;
    this.restart = null;
    this.keeperHold = null;
    this.ball.rest(new THREE.Vector3(0, 0, 0));
    this.ball.mesh.visible = true;
    this.fp.control = true;
    // spojrzenie w stronę ataku, lekko w dół na piłkę
    this.fp.yaw = this.home.forwardYaw - Math.PI;
    this.fp.pitch = -0.32;
    this.hud.setHint(HINT);
    this.hintLeft = 14;
  }
  private hintLeft = 0;

  // ------------------------------------------------------------------ pętla

  /** pauza (Esc, Menu na padzie): wszystko stoi, oddech cichnie */
  get paused() { return this._paused; }
  set paused(v: boolean) { this._paused = v; if (v) this.sfx.breath(0); }
  private _paused = false;

  /** kamera meczu (z oczu, za zawodnikiem, telewizyjna) */
  setCamera(m: CameraMode) { this.fp.setMode(m); this.hud.say('Kamera', CAMERA_LABEL[m], 1.2); }
  cycleCamera() { const m = this.fp.cycle(); this.hud.say('Kamera', CAMERA_LABEL[m], 1.2); return m; }
  /** wysokość kamery telewizyjnej: krok w górę (+1) albo w dół (−1), `wrap`: po najwyższej najniższa */
  stepTvHeight(d: number, wrap = false) {
    let i = this.fp.tvHeight + d;
    if (wrap) i = (i + TV_HEIGHTS.length) % TV_HEIGHTS.length;
    const label = this.fp.setTvHeight(i);
    if (this.fp.mode === 'tv') this.hud.say('Kamera telewizyjna', label, 1.2);
    return label;
  }

  update(rawDt: number) {
    if (!this.active || this.paused || !this.fp.player) return;     // (przed wczytaniem drużyn nic do roboty)
    // zatrzymanie klatki przy mocnym uderzeniu (wszystko oprócz kamery)
    let dt = rawDt;
    if (this.hitstop > 0) { this.hitstop -= rawDt; dt = rawDt * 0.06; }
    this.phaseT += dt;
    if (this.fp.player) this.fp.read(this.input, this.pad, rawDt);
    this.fp.focus.copy(this.ball.mesh.visible ? this.ball.position : this.user.pos).setY(0);
    if (this.phase === 'kickoff' && this.phaseT > 1.6) {
      this.sfx.whistle('long');
      if (this.clock === 0 && this.half === 1) this.hud.say('Pierwsza połowa', '', 1.6);
      this.setPhase('play');
      if (this.kickoffTeam === this.away) this.kickoffPass();
    }
    const playing = this.phase === 'play' || this.phase === 'dead';
    if (playing) {
      this.controlUser(dt);
      this.think(dt);
    } else if (this.phase === 'end') {
      this.controlUser(dt);
    } else if (this.phase === 'kickoff') {
      // przed gwizdkiem: można się rozejrzeć i podreptać w miejscu
      this.user.steer(new THREE.Vector3(), this.fp.bodyYaw ?? this.home.forwardYaw);
    }
    this.home.update(dt);
    this.away.update(dt);
    if (playing || this.phase === 'kickoff' || this.phase === 'goal') {
      this.dribble(dt);
      this.ball.update(dt);
      this.collide(dt);
      if (playing) this.rules(dt);
    }
    if (this.phase === 'goal' && this.phaseT > 5) this.afterGoal();
    if (this.phase === 'break' && this.phaseT > 4) this.secondHalf();
    this.footsteps();
    this.fp.update(rawDt);
    if (this.fp.player) {
      const c = this.user.pos;
      // słuchacz w kamerze (telewizyjna: daleko od zawodników — kroki i oddech ledwie słychać)
      const cam = this.camera.position;
      const yaw = Math.atan2(-(this.fp.focus.x - cam.x), -(this.fp.focus.z - cam.z));
      this.sfx.listen(cam, this.fp.mode === 'fp' ? this.fp.yaw : yaw, c.x < -43.4 && Math.abs(c.z) < 1.3 && this.fp.mode === 'fp' ? 1 : 0);
    }
    this.hud.setScore(this.score[0], this.score[1], this.clock);
    this.hud.setPower(this.fp.charge > 0 ? this.fp.charge : null);
    this.hud.setStamina(this.stamina);
    if (this.hintLeft > 0 && this.phase === 'play') { this.hintLeft -= rawDt; if (this.hintLeft <= 0) this.hud.setHint(null); }
    // piłka poza kadrem: strzałka na krawędzi ekranu; daleko: grot nad nią
    this.hud.setBallMarker(this.fp.player && this.ball.mesh.visible ? this.fp.pointer(this.ball.position) : null);
    // sterowany zawodnik w kamerach z zewnątrz: znacznik nad głową
    const showUser = !!this.fp.player && this.fp.mode !== 'fp' && this.fp.control;
    this.hud.setUserMarker(showUser ? this.fp.screen(_v.copy(this.user.pos).setY(2.15)) : null, this.name(this.user), this.stamina);
    this.ring.visible = showUser;
    if (showUser) {
      this.ring.position.set(this.user.pos.x, 0.03, this.user.pos.z);
      this.ring.rotation.y = this.user.yaw;
    }
    // przy prowadzeniu spojrzenie zerka w dół na piłkę
    this.fp.glance = this.owner === this.user ? 1 : 0;
    this.hud.update(rawDt);
  }

  // ------------------------------------------------------------------ gracz

  private controlUser(dt: number) {
    const u = this.user, fp = this.fp;
    const i = fp.intent;
    const brain = this.brains.get(u)!;
    brain.noTouch = Math.max(0, brain.noTouch - dt);
    this.shoveCool = Math.max(0, this.shoveCool - dt);
    if (u.busy || brain.down > 0) {
      brain.down = Math.max(0, brain.down - dt);
      fp.consumeShot();
      return;
    }
    const dribbling = this.owner === u;
    u.dribbling = dribbling;
    const sprint = i.sprint && this.stamina > 0.05;
    this.stamina = THREE.MathUtils.clamp(this.stamina + (sprint && flat(u.vel) > 4 ? -0.11 : 0.07) * dt, 0, 1);
    this.sfx.breath(this.fp.mode === 'fp' ? 1 - this.stamina : 0);
    const top = (sprint ? 5.6 + 2.0 * this.stamina : 4.6) * PACE;
    u.accel = sprint ? 9 : 13;
    u.turnRate = 14;
    _v.copy(i.move);
    // pressing (A / PPM trzymane bez piłki): doskok do rywala z piłką
    const rival = this.owner && this.teamOf(this.owner) === this.away ? this.owner : null;
    if (i.press && !dribbling && rival && _v.lengthSq() < 0.05) _v.subVectors(rival.pos, u.pos).setY(0).normalize();
    u.steer(_v.multiplyScalar(top * (dribbling ? 0.9 : 1)), fp.bodyYaw ?? (rival && i.press && !dribbling ? yawTo(u.pos, rival.pos) : null));

    // akcje zależne od piłki (jak w FIFA): z piłką podanie / strzał / górą / prostopadła; bez — pressing,
    // przepchnięcie albo główka, wślizg
    const hasBall = this.inReach(u);
    const shot = fp.consumeShot();
    if (shot !== null) {
      if (hasBall) this.userShot(shot, i.finesse);
      else if (this.headerChance(u)) this.userHeader();
      else this.userShove();
    } else if (i.pass && hasBall) this.userPass('ground', i.driven);
    else if (i.lob) { if (hasBall) this.userPass('lob', i.driven); else this.userSlide(); }
    else if (i.through && hasBall) this.userPass(i.lofted ? 'lobThrough' : 'through', i.driven);
    else if (i.shove) this.userShove();
    else if (i.slide) this.userSlide();
    else if (i.jump) this.userHeader();
  }

  /** piłka w powietrzu blisko głowy (główka zamiast przepchnięcia) */
  private headerChance(p: Player) {
    const b = this.ball.position;
    return !this.ball.held && b.y > 1.1 && b.y < 3 && Math.hypot(b.x - p.pos.x, b.z - p.pos.z) < 2.2;
  }

  /** piłka w zasięgu nogi (przy stopach albo przed nimi) */
  private inReach(p: Player, r = 1.15) {
    const b = this.ball.position;
    if (b.y > 0.8 || this.ball.held) return false;
    _w.copy(p.pos).addScaledVector(p.forward, 0.45);
    return Math.hypot(b.x - _w.x, b.z - _w.z) < r || this.owner === p;
  }

  /**
   * kierunek akcji gracza (poziomy): z oczu — spojrzenie; inne kamery — wychylenie gałki / klawiszy, a bez niego
   * przód zawodnika (kamera za zawodnikiem: przód kamery)
   */
  private aimDir(out = new THREE.Vector3()) {
    const fp = this.fp, u = this.user;
    if (fp.mode === 'fp') return fp.lookDir(out).setY(0).normalize();
    if (fp.intent.move.lengthSq() > 0.04) return out.copy(fp.intent.move).setY(0).normalize();
    if (fp.mode === 'follow') return out.set(-Math.sin(fp.yaw), 0, -Math.cos(fp.yaw));
    return out.copy(u.forward);
  }

  /**
   * strzał: siła 0..1 z ładowania; techniczny (RB+B / G): wolniejszy, celniejszy, mocno podkręcony do środka bramki
   * (w kamerach z zewnątrz w dalszy słupek)
   */
  private userShot(power: number, finesse = false) {
    const u = this.user, fp = this.fp;
    const running = flat(u.vel) > 2.2;
    const c = this.home.timing.kick.ShotRun;
    const ts = 1.25 + 0.25 * (1 - power);
    const dir = this.aimDir();
    if (fp.mode !== 'fp') u.yaw = Math.atan2(dir.x, dir.z);
    u.perform('ShotRun', {
      timeScale: ts, travel: running ? Math.min(flat(u.vel), 3.2) : 0.8, contact: c.t,
      onContact: () => {
        if (!this.inReach(u, 1.3)) { this.sfx.whoosh(); return; }
        const speed = finesse ? 10 + 15 * power : 11 + 23 * power;
        const sprinting = flat(u.vel) > 5.5;
        const err = (0.012 + 0.06 * Math.max(0, power - 0.85) / 0.15 + (sprinting ? 0.02 : 0)) * (finesse ? 0.5 : 1);
        const goalZ = -this.home.side * PITCH.halfL;
        let v: THREE.Vector3;
        if (fp.mode === 'fp') {
          // z celownika; pod górę dodatkowo na opad piłki, patrząc w ziemię — strzał po ziemi
          const yaw = fp.yaw + (Math.random() - 0.5) * 2 * err;
          const elev = fp.pitch < -0.3 ? 0.015 : THREE.MathUtils.clamp(fp.pitch + 0.05 + 0.1 * (1 - power), 0.01, 0.75) + (Math.random() - 0.5) * err;
          v = new THREE.Vector3(-Math.sin(yaw) * Math.cos(elev), Math.sin(elev), -Math.cos(yaw) * Math.cos(elev)).multiplyScalar(speed);
        } else {
          // bez celownika: w stronę bramki rywala, gdy kierunek mniej więcej na nią (miejsce na linii z wychylenia),
          // wysokość z siły; inaczej płasko przed siebie. Techniczny: w dalszy słupek, wycelowany obok (podkręcenie
          // wprowadza piłkę do bramki)
          const t = (goalZ - this.ball.position.z) / (dir.z || 1e-3);
          let x = this.ball.position.x + dir.x * t;
          if (finesse) x = -Math.sign(this.ball.position.x || 1) * 4.4;
          if (t > 0 && Math.abs(x) < 12) {
            const target = new THREE.Vector3(THREE.MathUtils.clamp(x, finesse ? -4.6 : -3.3, finesse ? 4.6 : 3.3) + rnd(-1, 1) * err * 20, 0, goalZ);
            v = aimVelocity(this.ball.position, target, speed, (finesse ? 0.6 + 0.9 * power : 0.25 + 1.9 * power * power) + rnd(-0.3, 0.3));
          } else {
            const yaw = Math.atan2(dir.x, dir.z) + (Math.random() - 0.5) * 2 * err;
            v = new THREE.Vector3(Math.sin(yaw), 0.08 + 0.1 * power, Math.cos(yaw)).multiplyScalar(speed);
          }
        }
        const side = -u.vel.x * Math.cos(fp.yaw) + u.vel.z * Math.sin(fp.yaw);
        let curl = (Math.random() - 0.5) * 6 + THREE.MathUtils.clamp(side, -4, 4) * 2;
        // techniczny: podkręcenie w stronę środka bramki (efekt Magnusa: boczne przyspieszenie (ω × v).x = ω·vz)
        if (finesse) curl = -Math.sign(this.ball.position.x || 1) * Math.sign(v.z || 1) * 26;
        this.strike(u, v, new THREE.Vector3(0, curl, 0), finesse ? 0.6 : power);
        fp.shake(0.18 + 0.4 * power);
        fp.kickFov(3 + 7 * power);
        if (power > 0.6) this.hitstop = 0.05 + 0.05 * power;
      }
    });
    fp.shake(0.05);
  }

  /**
   * podanie: po ziemi, górą (przy linii końcowej rywala: dośrodkowanie w pole karne), prostopadłe na wolne pole,
   * prostopadłe górą (nad obrońcami); `driven` (RB): mocniej i bardziej płasko
   */
  private userPass(kind: 'ground' | 'lob' | 'through' | 'lobThrough', driven = false) {
    const u = this.user, fp = this.fp;
    const look = this.aimDir();
    let best: Player | null = null, bestScore = 0.8;
    for (const t of this.home.players) {
      if (t === u) continue;
      _v.subVectors(t.pos, u.pos);
      const d = flat(_v);
      if (d < 4 || d > 50) continue;
      const s = _v.setY(0).normalize().dot(look) - d * 0.002;
      if (s > bestScore) { bestScore = s; best = t; }
    }
    const goalZ = -this.home.side * PITCH.halfL;
    const lofted = kind === 'lob' || kind === 'lobThrough';
    const cross = kind === 'lob' && Math.abs(this.ball.position.x) > 16 && Math.abs(this.ball.position.z - goalZ) < 30;
    if (fp.mode !== 'fp') u.yaw = Math.atan2(look.x, look.z);
    const c = this.home.timing.kick.SoccerPass;
    u.perform('SoccerPass', {
      timeScale: 1.6, contact: c.t, travel: Math.min(flat(u.vel), 2.5),
      onContact: () => {
        if (!this.inReach(u, 1.3)) { this.sfx.whoosh(); return; }
        const from = this.ball.position.clone();
        let v: THREE.Vector3;
        let to: THREE.Vector3 | null = null;
        if (cross) {
          // dośrodkowanie: między jedenastkę a pole bramkowe, do najlepiej ustawionego partnera
          to = new THREE.Vector3(rnd(-5, 5), 0, goalZ + this.home.side * rnd(6, 11));
          // (mocne dośrodkowanie: szybciej i niżej, na głowę przed bramkarzem)
          v = driven ? aimVelocity(from, to, rnd(23, 26), rnd(1.1, 1.6)) : aimVelocity(from, to, rnd(17, 20), rnd(1.4, 2.2));
        } else if (best) {
          const ahead = kind === 'through' ? 6 : kind === 'lobThrough' ? 9 : 0;
          to = best.pos.clone().addScaledVector(best.vel, flat(_v.subVectors(best.pos, from)) / 12)
            .add(new THREE.Vector3(0, 0, -this.home.side * ahead));
          const d = flat(_w.subVectors(to, from));
          if (kind === 'lob') {
            v = aimVelocity(from, to, driven ? Math.min(30, 14 + d * 0.4) : Math.min(22, 8 + d * 0.45), driven ? 0.9 : 0.5);
          } else if (kind === 'lobThrough') {
            // wysoko nad obrońcami, spada na wolne pole przed partnerem
            v = aimVelocity(from, to, driven ? Math.min(24, 11 + d * 0.35) : Math.min(18, 7 + d * 0.3), 0.3);
          } else {
            v = this.groundPass(from, to, kind === 'through' ? (driven ? 6 : 1.5) : driven ? 10 : 4);
          }
          this.brains.get(best)!.think = 0.3;
          this.receiver = { p: best, t: 3.5 };
        } else {
          v = look.clone().multiplyScalar((lofted ? 16 : 13) * (driven ? 1.4 : 1));
          if (lofted) v.y = driven ? 7 : 9;
        }
        if (to && !lofted && !cross && !driven) v.multiplyScalar(PASS_PACE);
        this.strike(u, v, null, driven ? 0.6 : 0.35);
        fp.shake(0.08);
      }
    });
  }

  /** podanie po ziemi: prędkość, by piłka doszła z prędkością ~4 m/s */
  private groundPass(from: THREE.Vector3, to: THREE.Vector3, arrive = 4) {
    _w.subVectors(to, from).setY(0);
    const d = _w.length();
    const v0 = Math.min(28, Math.sqrt(arrive * arrive + 2 * (this.ball.rolling + 1.2) * d));
    return _w.normalize().multiplyScalar(v0);
  }

  private userShove() {
    if (this.shoveCool > 0) return;
    this.shoveCool = 0.7;
    const u = this.user;
    this.fp.shove();
    this.sfx.whoosh();
    u.knock(u.forward.multiplyScalar(2.2));
    setTimeout(() => {
      if (!this.active) return;
      const f = u.forward;
      let hit = false;
      for (const o of this.away.players) {
        _v.subVectors(o.pos, u.pos).setY(0);
        const d = _v.length();
        if (d > 1.6 || _v.normalize().dot(f) < 0.55) continue;
        hit = true;
        this.knockDown(o, f.clone().multiplyScalar(3.6), o.forward.dot(f) > 0 ? 'HitBack' : 'HitFront', 1.1);
      }
      if (hit) { this.sfx.thud(null, 1); this.fp.shake(0.4); this.fp.kickFov(2); this.hitstop = 0.06; }
    }, 90);
  }

  private userSlide() {
    const u = this.user;
    const sp = flat(u.vel);
    if (sp < 2.8) return;
    this.fp.shake(0.25);
    this.sfx.thud(null, 0.4);
    const yaw = Math.atan2(u.vel.x, u.vel.z);
    let done = false;
    u.perform('SlideTackle', {
      travel: Math.max(5, sp * 1.05), travelYaw: yaw, until: u.duration('SlideTackle') * 0.85,
      contact: 0.05, onContact: () => {
        // (sprawdzane co klatkę w collide(): wślizg zabiera piłkę i podcina)
        this.slider = { p: u, until: 0.75, done: () => done, hit: () => { done = true; } };
      }
    });
  }
  private slider: { p: Player; until: number; done: () => boolean; hit: () => void } | null = null;

  private userHeader() {
    const u = this.user, fp = this.fp;
    const c = this.home.timing.header;
    u.perform('Header', {
      timeScale: 1.3, contact: c.t,
      onContact: () => {
        const head = u.bone('head', new THREE.Vector3());
        if (this.ball.position.distanceTo(head) > 1.0 || this.ball.held) return;
        const v = fp.lookDir(new THREE.Vector3()).multiplyScalar(9 + flat(this.ball.vel) * 0.35);
        v.y = Math.max(v.y, -3);
        this.strike(u, v, null, 0.4);
        fp.shake(0.35);
        this.sfx.thud(null, 0.5);
      }
    });
  }

  /** przewrócenie (przepchnięcie, wślizg): odepchnięcie, reakcja, utrata piłki */
  private knockDown(o: Player, push: THREE.Vector3, clip: string, secs: number) {
    const b = this.brains.get(o)!;
    o.cancel();
    o.knock(push);
    o.perform(clip, { timeScale: 1.2 });
    b.down = secs;
    b.noTouch = secs + 0.3;
    if (this.owner === o) {
      this.owner = null;
      this.ball.release();
      this.ball.vel.add(_v.copy(push).multiplyScalar(0.6)).setY(1.2);
    }
    if (o === this.user) {
      this.fp.shake(0.6);
      this.fp.kickFov(-4);
      this.sfx.thud(null, 1);
    }
  }

  /** uderzenie piłki przez `p` */
  private strike(p: Player, v: THREE.Vector3, spin: THREE.Vector3 | null, power: number) {
    if (this.owner && this.owner !== p) return;
    this.owner = null;
    this.keeperHold = null;
    this.ball.kick(v, spin ?? undefined);
    this.lastTouch = p;
    this.kicker = { p, t: 0.35 };
    this.brains.get(p)!.noTouch = 0.35;
    this.sfx.kick(power, p === this.user ? null : this.ball.position);
    if (this.restart && this.restart.taker === p) this.restart = null;
  }

  // ------------------------------------------------------------------ piłka przy nodze

  private dribble(dt: number) {
    const b = this.ball;
    if (this.kicker) { this.kicker.t -= dt; if (this.kicker.t <= 0) this.kicker = null; }
    // bramkarz z piłką w rękach
    if (this.keeperHold) {
      this.holdT += dt;
      return;
    }
    const o = this.owner;
    if (o) {
      if (o.busy && o.acting !== 'SoccerPass' && o.acting !== 'ShotRun' && o.acting !== 'GkDropKick') { this.owner = null; b.release(); return; }
      // piłka przy uderzeniu: podprowadzona do stopy w chwili kontaktu
      if (o.busy) {
        const tm = this.teamOf(o).timing.kick;
        const c = o.acting === 'SoccerPass' ? tm.SoccerPass : o.acting === 'ShotRun' ? tm.ShotRun : tm.GkDropKick;
        contactWorld(o, c, _v).setY(BALL_R);
        b.position.lerp(_v, 1 - Math.exp(-dt * 14));
        b.vel.set(0, 0, 0);
        return;
      }
      const sp = flat(o.vel);
      // prowadzenie: piłka toczy się przed zawodnikiem, kolejne dotknięcia gdy ją dogania
      const ahead = 0.42 + sp * 0.13;
      _v.copy(o.pos).addScaledVector(o.forward, ahead);
      const rel = _w.subVectors(b.position, o.pos).setY(0);
      const along = rel.dot(o.forward);
      const off = flat(_u.subVectors(b.position, _v));
      this.touchT -= dt;
      if (b.position.y < BALL_R + 0.05 && (along < ahead - 0.08 || off > 0.45) && this.touchT <= 0) {
        // dotknięcie: piłka wypuszczona przed siebie z prędkością trochę większą niż zawodnika
        const push = sp > 0.5 ? 1.12 + sp * 0.03 : 0;
        _u.copy(o.vel).multiplyScalar(push).addScaledVector(_w.subVectors(_v, b.position).setY(0), 3.2);
        b.kick(_u.setY(0));
        this.touchT = sp > 5 ? 0.42 : 0.3;
        this.sfx.touch(o === this.user ? null : b.position, 0.6 + sp / 10);
      }
      if (flat(_u.subVectors(b.position, o.pos)) > 3) this.owner = null;
      return;
    }
    if (this.phase === 'kickoff' || this.phase === 'goal') return;
    // wolna piłka: przejmuje najbliższy, kto jest przy niej
    if (b.held || b.position.y > 0.95 || (this.restart && !this.restart.taken)) return;
    let best: Player | null = null, bestD = REACH;
    for (const p of [...this.home.players, ...this.away.players]) {
      const br = this.brains.get(p)!;
      if (br.noTouch > 0 || br.down > 0 || (p.busy && p.acting !== 'SlideTackle')) continue;
      _v.copy(p.pos).addScaledVector(p.forward, 0.35);
      const d = Math.hypot(b.position.x - _v.x, b.position.z - _v.z);
      if (d < bestD) { bestD = d; best = p; }
    }
    if (!best) return;
    const relSpeed = flat(_v.subVectors(b.vel, best.vel));
    if (relSpeed > 13 && Math.random() < 0.55) {
      // za mocna: odbija się od nogi
      b.vel.multiplyScalar(-0.35).add(best.vel).setY(1.5);
      this.lastTouch = best;
      this.brains.get(best)!.noTouch = 0.4;
      this.sfx.touch(best === this.user ? null : b.position, 1.2);
      return;
    }
    // przyjęcie (kamera telewizyjna: sterowanie przechodzi na partnera, który przejął piłkę)
    if (this.lastTouch !== best) this.note(`${this.who(best)} przejmuje`);
    if (this.fp.mode === 'tv' && this.teamOf(best) === this.home) this.switchTo(best);
    this.receiver = null;
    this.owner = best;
    this.lastTouch = best;
    if (this.restart) this.restart.taken = true;
    b.vel.copy(best.vel).multiplyScalar(0.8).setY(0);
    this.touchT = 0.15;
    this.sfx.touch(best === this.user ? null : b.position, 0.8);
    const br = this.brains.get(best)!;
    br.think = rnd(0.25, 0.7);
    if (best === this.user) this.fp.shake(0.04);
  }

  private who(p: Player | null) {
    if (!p) return '-';
    const h = this.home.players.indexOf(p);
    return h >= 0 ? `L${h + 1}` : `W${this.away.players.indexOf(p) + 1}`;
  }

  private note(msg: string) {
    this.log.push(`${Math.floor(this.clock)}s ${msg}`);
    if (this.log.length > 200) this.log.shift();
  }

  private teamOf(p: Player) {
    return this.brains.get(p)?.team ?? this.home;
  }

  /** piłka i ciała: bloki (piłka odbija się od zawodnika), wślizg, rozpychanie */
  private bumpCool = 0;

  private collide(dt: number) {
    this.bumpCool -= dt;
    const b = this.ball, all = [...this.home.players, ...this.away.players];
    // piłka od ciał
    if (!b.held && b.physical && flat(b.vel) > 3) {
      for (const p of all) {
        if (p === this.owner || (this.kicker && this.kicker.p === p) || !p.root.visible) continue;
        if (b.position.y > 1.9) continue;
        _v.subVectors(b.position, p.pos).setY(0);
        const d = _v.length();
        if (d > BODY_R + 0.11 || d < 1e-4) continue;
        _v.divideScalar(d);
        const vn = b.vel.x * _v.x + b.vel.z * _v.z;
        if (vn >= 0) continue;
        b.vel.x -= 1.45 * vn * _v.x;
        b.vel.z -= 1.45 * vn * _v.z;
        b.vel.multiplyScalar(0.6);
        b.position.x = p.pos.x + _v.x * (BODY_R + 0.12);
        b.position.z = p.pos.z + _v.z * (BODY_R + 0.12);
        this.lastTouch = p;
        this.sfx.thud(p === this.user ? null : b.position, Math.min(1, -vn / 25));
        if (p === this.user) this.fp.shake(Math.min(0.5, -vn / 40));
      }
    }
    // wślizg gracza: piłka i nogi rywali
    const s = this.slider;
    if (s) {
      s.until -= dt;
      if (s.until <= 0 || s.p.acting !== 'SlideTackle') this.slider = null;
      else {
        contactWorld(s.p, this.home.timing.kick.SlideTackle, _u);
        if (!b.held && Math.hypot(b.position.x - _u.x, b.position.z - _u.z) < 0.9 && b.position.y < 0.6) {
          if (this.owner && this.owner !== s.p) this.owner = null;
          b.kick(_w.copy(s.p.forward).multiplyScalar(6).add(new THREE.Vector3(rnd(-2, 2), 1.2, rnd(-2, 2))));
          this.lastTouch = s.p;
          this.sfx.kick(0.4, null);
          this.fp.shake(0.2);
        }
        for (const o of this.away.players) {
          if (this.brains.get(o)!.down > 0) continue;
          if (Math.hypot(o.pos.x - _u.x, o.pos.z - _u.z) < 0.85) {
            this.knockDown(o, _w.copy(s.p.forward).multiplyScalar(2), o.has('FallTackle') ? 'FallTackle' : 'Trip', 2.4);
            this.sfx.thud(null, 1);
            this.fp.shake(0.45);
            s.hit();
          }
        }
      }
    }
    // odstęp między zawodnikami (gracz wpada w rywala: wstrząs); nikt nie wybiega za bieżnię
    for (let i = 0; i < all.length; i++) {
      const a = all[i];
      if (!a.root.visible) continue;
      a.pos.x = THREE.MathUtils.clamp(a.pos.x, -PITCH.halfW - 5, PITCH.halfW + 5);
      a.pos.z = THREE.MathUtils.clamp(a.pos.z, -PITCH.halfL - 4, PITCH.halfL + 4);
      for (let j = i + 1; j < all.length; j++) {
        const c = all[j];
        const dx = c.pos.x - a.pos.x, dz = c.pos.z - a.pos.z, d2 = dx * dx + dz * dz;
        if (d2 >= SEP * SEP || d2 < 1e-6) continue;
        const d = Math.sqrt(d2), k = (SEP - d) / d * 0.5;
        a.pos.x -= dx * k; a.pos.z -= dz * k;
        c.pos.x += dx * k; c.pos.z += dz * k;
        // (tylko w chwili zderzenia, nie w każdej klatce przepychania się)
        if ((a === this.user || c === this.user) && flat(_v.subVectors(a.vel, c.vel)) > 3.5 && this.phase === 'play' && this.bumpCool <= 0) {
          this.bumpCool = 0.6;
          this.fp.shake(0.12);
          this.sfx.thud(null, 0.35);
        }
      }
    }
  }

  // ------------------------------------------------------------------ przepisy

  private rules(dt: number) {
    if (this.phase === 'play') this.clock += dt * CLOCK_RATE;
    if (this.phase === 'play' && this.clock >= HALF * this.half && ((!this.owner && !this.restart) || this.clock > HALF * this.half + 150)) {
      this.endHalf();
      return;
    }
    if (this.phase === 'dead') {
      if (this.phaseT > 1.4) this.setPhase('play');
      return;
    }
    const b = this.ball.position;
    if (this.keeperHold || this.restart) return;
    // gol: cała piłka za linią między słupkami pod poprzeczką
    if (Math.abs(b.z) > PITCH.halfL + GOAL.post + BALL_R) {
      const side = Math.sign(b.z);
      if (Math.abs(b.x) < GOAL.half - GOAL.post && b.y < GOAL.bar) { this.goal(side); return; }
      // poza boiskiem za linią końcową: rożny albo od bramki (broni drużyna z tej połowy)
      const defending = this.home.side === side ? this.home : this.away;
      const attacking = defending === this.home ? this.away : this.home;
      if (this.lastTouch && this.teamOf(this.lastTouch) === defending) {
        this.setRestart('corner', attacking, new THREE.Vector3(Math.sign(b.x || 1) * (PITCH.halfW - 0.5), 0, side * (PITCH.halfL - 0.5)));
      } else {
        this.setRestart('goalkick', defending, new THREE.Vector3(Math.sign(b.x || 1) * 5, 0, side * (PITCH.halfL - 5.5)));
      }
      return;
    }
    if (Math.abs(b.x) > PITCH.halfW + BALL_R) {
      const team = this.lastTouch && this.teamOf(this.lastTouch) === this.home ? this.away : this.home;
      this.setRestart('throw', team, new THREE.Vector3(Math.sign(b.x) * (PITCH.halfW + 0.3), 0, THREE.MathUtils.clamp(b.z, -PITCH.halfL + 1, PITCH.halfL - 1)));
    }
  }

  private setRestart(type: Restart, team: Team, spot: THREE.Vector3) {
    this.note(`${type} dla ${team === this.home ? 'ŁKS' : 'Widzewa'}`);
    this.sfx.whistle('short');
    this.hud.say(type === 'throw' ? 'Aut' : type === 'corner' ? 'Rzut rożny' : 'Rzut od bramki', team === this.home ? 'dla ŁKS' : 'dla Widzewa', 1.8);
    this.owner = null;
    this.ball.rest(spot.clone().setY(0));
    // wykonawca: najbliższy z drużyny (od bramki: bramkarz); gracz nie wykonuje stałych fragmentów
    let taker: Player | null = null, bd = Infinity;
    if (type === 'goalkick') taker = team.players[0];
    else for (const p of team.players) {
      if (p === this.user || p === team.players[0]) continue;
      const d = p.pos.distanceTo(spot);
      if (d < bd) { bd = d; taker = p; }
    }
    this.restart = { type, team, spot, taker, taken: false };
    this.setPhase('dead');
  }

  private goal(side: number) {
    const scorers = this.home.side === side ? this.away : this.home;    // gol w bramce drużyny z tej połowy
    if (scorers === this.home) this.score[0]++; else this.score[1]++;
    this.note(`GOL ${this.score.join(':')} (${this.who(this.lastTouch)})`);
    this.sfx.whistle('long');
    const own = this.lastTouch && this.teamOf(this.lastTouch) !== scorers;
    const who = this.lastTouch ? `nr ${this.teamOf(this.lastTouch).players.indexOf(this.lastTouch) + 1}` : '';
    this.hud.say('GOL!', `${scorers === this.home ? 'ŁKS' : 'Widzew'} ${this.score[0]}:${this.score[1]}${own ? ' (samobójczy)' : who ? ` — ${who}` : ''}`, 4.5, true);
    if (scorers === this.home) this.fp.shake(0.5);
    this.owner = null;
    this.setPhase('goal');
    this.fp.control = false;
    for (const p of scorers.players) {
      if (p === this.user) continue;
      p.steer(new THREE.Vector3());
      if (Math.random() < 0.7) p.perform('Celebrate', { timeScale: rnd(0.9, 1.2), until: 4.5 });
    }
    for (const p of (scorers === this.home ? this.away : this.home).players) {
      p.steer(new THREE.Vector3());
      p.idleClip = 'BreathingIdle';
    }
    this.kickoffTeam = scorers === this.home ? this.away : this.home;
  }

  private async afterGoal() {
    this.setPhase('positions');
    const session = this.session;
    this.ball.mesh.visible = false;
    for (const p of [...this.home.players, ...this.away.players]) p.idleClip = 'OffensiveIdle';
    await Promise.all([this.home.toKickoff(this.kickoffTeam === this.home, 4), this.away.toKickoff(this.kickoffTeam === this.away, 4)]);
    if (session !== this.session) return;
    this.prepareKickoff();
  }

  private endHalf() {
    this.sfx.whistle(this.half === 1 ? 'long' : 'end');
    this.owner = null;
    this.fp.control = false;
    for (const p of [...this.home.players, ...this.away.players]) p.steer(new THREE.Vector3());
    if (this.half === 1) {
      this.hud.say('Przerwa', `ŁKS ${this.score[0]}:${this.score[1]} Widzew`, 4);
      this.setPhase('break');
    } else {
      this.hud.say('Koniec meczu', `ŁKS ${this.score[0]}:${this.score[1]} Widzew`, 30);
      this.setPhase('end');
      this.fp.control = true;
    }
  }

  private async secondHalf() {
    this.half = 2;
    this.clock = HALF;
    this.kickoffTeam = this.away;
    this.setPhase('positions');
    const session = this.session;
    await Promise.all([this.home.toKickoff(false, 4), this.away.toKickoff(true, 4)]);
    if (session !== this.session) return;
    this.hud.say('Druga połowa', '', 2);
    this.prepareKickoff();
  }

  /** rozpoczęcie przez rywala: nr 10 podaje do tyłu */
  private kickoffPass() {
    const t = this.away.players[9], to = this.away.players[6];
    this.owner = t;
    this.aiPass(t, to);
  }

  // ------------------------------------------------------------------ AI

  private think(dt: number) {
    if (this.receiver) { this.receiver.t -= dt; if (this.receiver.t <= 0 || this.owner) this.receiver = null; }
    const ballP = this.ball.position;
    const predict = ballP.clone().addScaledVector(this.ball.vel, 0.35).setY(0);
    for (const team of [this.home, this.away]) {
      const opp = team === this.home ? this.away : this.home;
      const ownGoal = new THREE.Vector3(0, 0, team.side * PITCH.halfL);
      const ownerTeam = this.owner ? this.teamOf(this.owner) : null;
      const attacking = ownerTeam === team;
      // pressing: najbliższy do piłki (gracz liczy się w ŁKS — wtedy AI ŁKS nie goni)
      let chaser: Player | null = null, cd = Infinity, second: Player | null = null, sd = Infinity;
      const passing = this.receiver && this.teamOf(this.receiver.p) === team;
      if (!attacking && !passing && !(this.restart && this.restart.team === team)) {
        for (const p of team.players) {
          if (p === team.players[0]) continue;
          const d = p.pos.distanceTo(predict);
          if (d < cd) { second = chaser; sd = cd; chaser = p; cd = d; } else if (d < sd) { second = p; sd = d; }
        }
      }
      team.players.forEach((p, i) => {
        if (p === this.user) return;
        const br = this.brains.get(p)!;
        br.noTouch = Math.max(0, br.noTouch - dt);
        br.tackle = Math.max(0, br.tackle - dt);
        if (br.down > 0) { br.down -= dt; if (br.down <= 0 && (p.acting === 'FallTackle' || p.acting === 'Trip')) p.perform('GetUp', { timeScale: 1.3 }); return; }
        if (p.busy) return;
        if (i === 0) { this.keeper(p, team, opp, dt); return; }
        // stały fragment
        if (this.restart && this.restart.taker === p && !this.restart.taken) { this.takeRestart(p, dt); return; }
        if (this.owner === p) { this.withBall(p, team, opp, dt); return; }
        let target: THREE.Vector3, speed: number;
        const shift = this.shifted(team, i, attacking);
        if (this.receiver && this.receiver.p === p && !this.owner && this.ball.physical) {
          // adresat podania: najbliższy punkt toru piłki przed nim
          const bv = _w.copy(this.ball.vel).setY(0);
          const bs = bv.length();
          if (bs > 0.5) {
            bv.divideScalar(bs);
            const along = Math.max(0, _v.subVectors(p.pos, ballP).setY(0).dot(bv));
            target = ballP.clone().setY(0).addScaledVector(bv, along * 0.8);
          } else target = ballP.clone().setY(0);
          _v.subVectors(target, p.pos).setY(0);
          const d0 = _v.length();
          p.accel = 12;
          p.steer(d0 > 0.2 ? _v.multiplyScalar(Math.min(6, d0 * 3) / d0) : _v.set(0, 0, 0), yawTo(p.pos, ballP));
          return;
        }
        if (p === chaser || (p === second && ballP.distanceTo(ownGoal) < 30)) {
          target = predict.clone();
          speed = p === chaser ? 6.4 : 5;
          // odbiór: blisko rywala z piłką
          if (this.owner && this.teamOf(this.owner) === opp && p.pos.distanceTo(this.owner.pos) < 1.4 && br.tackle <= 0) {
            br.tackle = rnd(0.5, 0.9);
            this.tryTackle(p, this.owner);
          } else if (this.owner && this.teamOf(this.owner) === opp && cd > 1.8 && cd < 3 && flat(p.vel) > 4.5 && br.tackle <= 0 && Math.random() < 0.02) {
            br.tackle = 2;
            this.aiSlide(p);
            return;
          }
        } else if (this.restart && !this.restart.taken && this.restart.team !== team && p.pos.distanceTo(this.restart.spot) < 4) {
          target = p.pos.clone().add(_v.subVectors(p.pos, this.restart.spot).setY(0).setLength(2));
          speed = 3;
        } else {
          target = shift;
          // obrońcy i pomocnicy przy ataku rywala: między najbliższym rywalem a bramką
          if (!attacking) {
            let mark: Player | null = null, md = 9;
            for (const o of opp.players) { const d = o.pos.distanceTo(shift); if (d < md) { md = d; mark = o; } }
            if (mark) target = mark.pos.clone().lerp(ownGoal, 0.12).lerp(shift, 0.4);
          }
          const d = flat(_v.subVectors(target, p.pos));
          speed = d > 10 ? 5.8 : d > 3 ? 3.6 : d * 1.1;
        }
        _v.subVectors(target, p.pos).setY(0);
        const d = _v.length();
        const v = d > 0.25 ? _v.multiplyScalar(Math.min(speed, d * 2) / d) : _v.set(0, 0, 0);
        const near = ballP.distanceTo(p.pos) < 18;
        p.accel = 10;
        p.steer(v, near && flat(v) < 4.4 ? yawTo(p.pos, ballP) : null);
      });
    }
  }

  /** pozycja w ustawieniu przesunięta za piłką (blok drużyny), przy ataku wyżej */
  private shifted(team: Team, i: number, attacking: boolean) {
    const h = team.home(i), b = this.ball.position;
    const push = attacking ? (i >= 9 ? 13 : i >= 5 ? 6 : 3) : 0;
    const z = h.z * 0.62 + b.z * 0.5 + team.attack * push;
    const lim = PITCH.halfL - (i <= 4 ? 8 : 4);
    return new THREE.Vector3(THREE.MathUtils.clamp(h.x * 0.85 + b.x * 0.3, -PITCH.halfW + 2, PITCH.halfW - 2), 0, THREE.MathUtils.clamp(z, -lim, lim));
  }

  private withBall(p: Player, team: Team, opp: Team, dt: number) {
    const br = this.brains.get(p)!;
    const goal = new THREE.Vector3(0, 0, -team.side * PITCH.halfL);
    const toGoal = _v.subVectors(goal, p.pos).setY(0);
    const dist = toGoal.length();
    toGoal.normalize();
    // nacisk: najbliższy rywal przed zawodnikiem
    let press = Infinity;
    const avoid = new THREE.Vector3();
    for (const o of opp.players) {
      _w.subVectors(o.pos, p.pos).setY(0);
      const d = _w.length();
      if (d < 5 && d > 0.01) avoid.addScaledVector(_w, -(5 - d) / (5 * d));
      if (d < press && _w.dot(toGoal) > -0.2 * d) press = d;
    }
    br.think -= dt;
    if (br.think <= 0) {
      br.think = rnd(0.5, 1.1);
      const shootChance = dist < 24 && Math.abs(p.pos.x) < 18 ? 0.6 : dist < 32 && Math.abs(p.pos.x) < 15 ? 0.18 : 0;
      if (Math.random() < shootChance) { this.aiShot(p, team, opp); return; }
      const pressure = press < 2.8;
      if (pressure || Math.random() < 0.3) {
        const to = this.bestPass(p, team, opp);
        if (to) { this.aiPass(p, to); return; }
      }
    }
    const dir = toGoal.clone().add(avoid.multiplyScalar(0.8)).normalize();
    // (przy linii bocznej skręt do środka)
    if (Math.abs(p.pos.x) > PITCH.halfW - 4) dir.x -= Math.sign(p.pos.x) * 0.8;
    dir.normalize();
    p.accel = 8;
    p.steer(dir.multiplyScalar(press < 3 ? 5.4 : 4.8));
  }

  private bestPass(p: Player, team: Team, opp: Team): Player | null {
    let best: Player | null = null, bs = -Infinity;
    for (const t of team.players) {
      if (t === p || t === team.players[0]) continue;
      const d = t.pos.distanceTo(p.pos);
      if (d < 6 || d > 38) continue;
      let open = 9;
      for (const o of opp.players) open = Math.min(open, o.pos.distanceTo(t.pos));
      // (czy linia podania wolna: rywal blisko odcinka)
      let lane = 9;
      for (const o of opp.players) {
        _w.subVectors(t.pos, p.pos);
        // (rywal przy samym podającym nie zamyka linii: piłka mija go po pierwszym metrze)
        const s = _u.subVectors(o.pos, p.pos).dot(_w) / _w.lengthSq();
        if (s < 1.2 / d || s > 1) continue;
        lane = Math.min(lane, o.pos.distanceTo(_u.copy(p.pos).addScaledVector(_w, s)));
      }
      const gain = (t.pos.z - p.pos.z) * team.attack;
      const s = gain * 0.25 + Math.min(open, 6) + Math.min(lane, 3) * 1.5 - d * 0.05 + (t === this.user ? 3 : 0) + Math.random() * 1.5;
      if (s > bs && lane > 1.2) { bs = s; best = t; }
    }
    return best;
  }

  private aiPass(p: Player, to: Player) {
    const team = this.teamOf(p);
    const c = team.timing.kick.SoccerPass;
    p.yaw = yawTo(p.pos, to.pos);
    this.note(`${this.who(p)} podaje do ${this.who(to)}`);
    p.perform('SoccerPass', {
      timeScale: 1.5, contact: c.t,
      onContact: () => {
        if (this.owner !== p) { this.note(`${this.who(p)} podanie bez piłki (owner ${this.who(this.owner)})`); return; }
        const lead = to.pos.clone().addScaledVector(to.vel, p.pos.distanceTo(to.pos) / 13);
        const d = lead.distanceTo(this.ball.position);
        const v = d > 28 ? aimVelocity(this.ball.position, lead, 17, 0.4) : this.groundPass(this.ball.position, lead);
        this.strike(p, v, null, 0.3);
        this.receiver = { p: to, t: 3.5 };
        if (to !== this.user) this.brains.get(to)!.think = 0.4;
      }
    });
  }

  private aiShot(p: Player, team: Team, opp: Team) {
    const gk = opp.players[0];
    const side = gk.pos.x > 0 ? -1 : 1;
    const target = new THREE.Vector3(side * rnd(1.4, 3.3), 0, -team.side * (PITCH.halfL + 0.5));
    const y = rnd(0.2, 2.1);
    const speed = rnd(19, 28);
    const c = team.timing.kick.ShotRun;
    p.yaw = yawTo(p.pos, target);
    this.note(`${this.who(p)} strzela`);
    p.perform('ShotRun', {
      timeScale: 1.3, travel: Math.min(flat(p.vel), 3), contact: c.t,
      onContact: () => {
        if (this.owner !== p) return;
        const v = aimVelocity(this.ball.position, target, speed, y);
        v.x += rnd(-1.5, 1.5);
        v.y += rnd(-0.8, 0.8);
        this.strike(p, v, new THREE.Vector3(0, rnd(-5, 5), 0), 0.9);
      }
    });
  }

  private aiSlide(p: Player) {
    const yaw = Math.atan2(p.vel.x, p.vel.z);
    p.perform('SlideTackle', {
      travel: Math.max(5, flat(p.vel)), travelYaw: yaw, until: p.duration('SlideTackle') * 0.85,
      contact: this.teamOf(p).timing.kick.SlideTackle.t * 0.6, onContact: () => {
        const o = this.owner;
        const foot = contactWorld(p, this.teamOf(p).timing.kick.SlideTackle, new THREE.Vector3());
        if (o && this.teamOf(o) !== this.teamOf(p) && o.pos.distanceTo(foot) < 1.3) {
          const fair = Math.random() < 0.6;
          if (fair) { this.owner = null; this.ball.kick(p.forward.multiplyScalar(5).setY(1)); this.lastTouch = p; }
          this.knockDown(o, p.forward.multiplyScalar(1.5), o.has('FallTackle') ? 'FallTackle' : 'Trip', 2.4);
          this.sfx.thud(o === this.user ? null : o.pos, 1);
        }
      }
    });
  }

  private tryTackle(p: Player, o: Player) {
    const front = o.forward.dot(_v.subVectors(p.pos, o.pos).setY(0).normalize()) > 0.2;
    const chance = (front ? 0.42 : 0.26) * (o === this.user ? 0.8 : 1);
    if (Math.random() > chance) return;
    this.note(`${this.who(p)} odbiera ${this.who(o)}`);
    if (this.fp.mode === 'tv' && this.teamOf(p) === this.home) this.switchTo(p);
    // odbiór: piłka do odbierającego; gracz traci ją z zachwianiem
    this.owner = p;
    this.lastTouch = p;
    const victim = this.brains.get(o)!;
    victim.noTouch = 0.9;
    victim.tackle = 1.6;
    this.brains.get(p)!.think = rnd(0.3, 0.6);
    this.receiver = null;
    this.sfx.thud(o === this.user || p === this.user ? null : p.pos, 0.6);
    if (o === this.user) {
      this.fp.shake(0.35);
      o.knock(_v.subVectors(o.pos, p.pos).setY(0).setLength(1.8));
    }
  }

  // ------------------------------------------------------------------ bramkarz

  private keeper(gk: Player, team: Team, opp: Team, dt: number) {
    const b = this.ball, line = team.side * (PITCH.halfL - 0.7);
    gk.idleClip = 'GkIdle';
    if (this.keeperHold === gk) {
      gk.steer(new THREE.Vector3(), team.forwardYaw);
      if (this.holdT > 1.8) this.keeperKick(gk, team, opp);
      return;
    }
    if (this.restart && this.restart.taker === gk && !this.restart.taken) { this.takeRestart(gk, dt); return; }
    if (this.owner === gk) {
      // przy nodze (np. po podaniu do tyłu): wybicie
      this.keeperKick(gk, team, opp);
      return;
    }
    // strzał na bramkę: gdzie piłka przetnie płaszczyznę bramkarza i kiedy
    if (this.saveAt && this.saveAt.gk === gk) {
      this.saveAt.t -= dt;
      if (this.saveAt.t > 0) return;
      this.saveAt = null;
    }
    const towards = b.vel.z * team.side > 4 && b.physical;
    if (towards) {
      const t = (gk.pos.z - b.position.z) / b.vel.z;
      if (t > 0.05 && t < 1.2) {
        const x = b.position.x + b.vel.x * t, y = b.position.y + b.vel.y * t - 4.9 * t * t;
        if (Math.abs(x) < GOAL.half + 1 && y < GOAL.bar + 0.5) { this.react(gk, team, x - gk.pos.x, Math.max(BALL_R, y), t); return; }
      }
    }
    // ustawienie: na linii między piłką a środkiem bramki; wychodzi do wolnej piłki w polu karnym
    const inBox = Math.abs(b.position.x) < 20 && (b.position.z - team.side * 36) * team.side > 0;
    let target = new THREE.Vector3(THREE.MathUtils.clamp(b.position.x * 0.14, -2.6, 2.6), 0, line);
    let speed = 3;
    if (inBox && !this.owner && b.position.distanceTo(gk.pos) < 14 && flat(b.vel) < 9) { target = b.position.clone().setY(0); speed = 6; }
    else if (inBox && this.owner && this.teamOf(this.owner) === opp && this.owner.pos.distanceTo(gk.pos) < 9) {
      target = this.owner.pos.clone().lerp(new THREE.Vector3(0, 0, team.side * PITCH.halfL), 0.45);
      speed = 5;
    }
    _v.subVectors(target, gk.pos).setY(0);
    const d = _v.length();
    gk.accel = 12;
    gk.steer(d > 0.2 ? _v.multiplyScalar(Math.min(speed, d * 2.5) / d) : _v.set(0, 0, 0), yawTo(gk.pos, b.position));
    // piłka przy bramkarzu w polu karnym: chwyta rękami
    if (inBox && !this.owner && b.position.distanceTo(gk.pos.clone().setY(0.5)) < 1.0 && b.position.y < 2.2) this.keeperCatch(gk);
  }

  /** parada: chwyt, gdy piłka blisko tułowia, inaczej rzut w bok; ratuje, jeśli dłonie zdążą do piłki */
  private react(gk: Player, team: Team, dx: number, y: number, t: number) {
    // dx w świecie → bok bramkarza (patrzy na przedpole)
    gk.yaw = team.forwardYaw;
    // parada, której dłonie w chwili kontaktu wypadną najbliżej piłki; resztę bramkarz dochodzi krokiem/odbiciem
    const timing = team.timing.dive;
    type Clip = keyof typeof timing;
    let clip: Clip = 'GkCatch', ex = 0, best = Infinity;
    for (const c of ['GkCatch', 'GkCatchLow', 'GkDiveLeft', 'GkDiveRight'] as Clip[]) {
      const hx = contactWorld(gk, timing[c], _v).x;
      const e = gk.pos.x + dx - hx;
      const cost = Math.abs(e) + 0.4 * Math.abs(y - timing[c].at.y);
      if (cost < best) { best = cost; clip = c; ex = e; }
    }
    const contact = timing[clip].t;
    // (klipy parad mają długi zamach: start od środka klipu, by dłonie doszły do piłki w chwili `t`)
    const ts = THREE.MathUtils.clamp(contact / t, 0.8, 1.6);
    const offset = Math.max(0, contact - t * ts);
    const late = t < 0.1;
    // krótki klip (chwyt): bramkarz czeka, aż piłka będzie bliżej
    const wait = t - (contact - offset) / ts;
    if (wait > 0.04) {
      this.saveAt = { gk, t: wait };
      gk.steer(new THREE.Vector3(Math.sign(ex) * Math.min(3, Math.abs(ex) / t), 0, 0), team.forwardYaw);
      return;
    }
    this.saveAt = null;
    const diving = clip === 'GkDiveLeft' || clip === 'GkDiveRight';
    const step = THREE.MathUtils.clamp(Math.abs(ex) / Math.max(0.15, t), 0, diving ? 7 : 3.5);
    this.note(`${this.who(gk)} ${clip} dx=${dx.toFixed(1)} y=${y.toFixed(1)} t=${t.toFixed(2)} dochodzi ${ex.toFixed(1)}`);
    gk.perform(clip, {
      timeScale: ts, contact, offset, fade: 0.06, until: diving ? undefined : contact + 0.3,
      travel: step, travelYaw: Math.atan2(Math.sign(ex), 0),
      onContact: () => {
        // ciało bramkarza od tułowia do dłoni: piłka blisko tego odcinka jest do obrony
        const hands = gk.bone('handL', new THREE.Vector3()).add(gk.bone('handR', new THREE.Vector3())).multiplyScalar(0.5);
        const chest = gk.bone('spine', new THREE.Vector3());
        // najmniejsza odległość toru piłki (±0,1 s) od ciała: tułów–dłonie i stopy–tułów
        const segDist = (q: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3) => {
          const ab = _w.subVectors(b, a);
          const k = THREE.MathUtils.clamp(_v.subVectors(q, a).dot(ab) / Math.max(1e-4, ab.lengthSq()), 0, 1);
          return q.distanceTo(_u.copy(a).addScaledVector(ab, k));
        };
        let d = Infinity, k = 0;
        const q = new THREE.Vector3();
        for (let tau = -0.08; tau <= 0.12; tau += 0.02) {
          q.copy(this.ball.position).addScaledVector(this.ball.vel, tau);
          const dh = segDist(q, chest, hands);
          if (dh < d) { d = dh; k = q.distanceTo(chest) / Math.max(0.1, hands.distanceTo(chest)); }
          d = Math.min(d, segDist(q, gk.pos, chest) + 0.1);
        }
        const speed = this.ball.vel.length();
        const save = !late && d < 0.55 && Math.random() < THREE.MathUtils.clamp(1.35 - speed / 45 - d * 0.8 - (k > 0.85 ? 0.1 : 0), 0.3, 0.95);
        this.note(`${this.who(gk)} ${d.toFixed(2)} m od piłki (${speed.toFixed(0)} m/s): ${save ? 'broni' : 'nie sięga'}`);
        if (!save) return;
        this.lastTouch = gk;
        if (speed < 22 && k > 0.6 && Math.random() < 0.75) this.keeperCatch(gk);
        else {
          // odbicie: przed bramkę i w bok
          const v = this.ball.vel;
          v.z = -v.z * 0.35;
          v.x += Math.sign(v.x || dx || 1) * rnd(3, 6);
          v.y = Math.abs(v.y) * 0.4 + rnd(1, 3);
          this.sfx.thud(this.ball.position, 0.8);
        }
      }
    });
  }

  private keeperCatch(gk: Player) {
    this.owner = null;
    this.keeperHold = gk;
    this.holdT = 0;
    this.lastTouch = gk;
    this.ball.hold(() => gk.bone('handL', new THREE.Vector3()).add(gk.bone('handR', new THREE.Vector3())).multiplyScalar(0.5).addScaledVector(gk.forward, 0.12));
    this.sfx.touch(this.ball.position, 1);
    if (gk.has('GkHoldIdle')) gk.idleClip = 'GkHoldIdle';
  }

  /** wybicie z rąk albo z ziemi do pomocnika */
  private keeperKick(gk: Player, team: Team, opp: Team) {
    const to = this.bestPass(gk, team, opp) ?? team.players[rnd(5, 9) | 0];
    gk.yaw = yawTo(gk.pos, to.pos);
    const fromHands = this.keeperHold === gk;
    const c = team.timing.kick.GkDropKick;
    this.holdT = -100;
    gk.perform(fromHands ? 'GkDropKick' : 'SoccerPass', {
      timeScale: 1.4, contact: fromHands ? c.t : team.timing.kick.SoccerPass.t,
      onContact: () => {
        this.keeperHold = null;
        gk.idleClip = 'GkIdle';
        const from = this.ball.position;
        const lead = to.pos.clone().addScaledVector(to.vel, 1.5);
        const v = from.distanceTo(lead) > 22 ? aimVelocity(from, lead, 21, 0.6) : this.groundPass(from, lead);
        this.owner = gk;
        this.strike(gk, v, null, 0.7);
      }
    });
  }

  // ------------------------------------------------------------------ stałe fragmenty

  private takeRestart(p: Player, dt: number) {
    const r = this.restart!;
    const team = this.teamOf(p);
    // dobiega za piłkę (twarzą w boisko)
    const inward = r.type === 'throw' ? new THREE.Vector3(-Math.sign(r.spot.x), 0, 0) : _v.set(-r.spot.x, 0, -r.spot.z).normalize().clone();
    const stand = r.spot.clone().addScaledVector(inward, r.type === 'throw' ? 0 : -0.5);
    _w.subVectors(stand, p.pos).setY(0);
    const d = _w.length();
    if (d > 0.35) { p.steer(_w.multiplyScalar(Math.min(6, d * 2.5) / d)); return; }
    p.steer(new THREE.Vector3(), Math.atan2(inward.x, inward.z));
    if (this.phase === 'dead' || Math.abs(Math.atan2(Math.sin(p.yaw - Math.atan2(inward.x, inward.z)), Math.cos(p.yaw - Math.atan2(inward.x, inward.z)))) > 0.3) return;
    r.taken = true;
    void dt;
    if (r.type === 'throw') {
      const to = this.nearestMate(p, team, 25);
      const t = team.timing.throwIn;
      this.ball.hold(() => p.bone('handL', new THREE.Vector3()).add(p.bone('handR', new THREE.Vector3())).multiplyScalar(0.5).addScaledVector(p.forward, 0.1));
      p.yaw = to ? yawTo(p.pos, to.pos) : p.yaw;
      p.perform('ThrowIn', {
        timeScale: 1.3, contact: t.t,
        onContact: () => {
          const target = to ? to.pos.clone().addScaledVector(to.vel, 0.8) : p.pos.clone().addScaledVector(p.forward, 12);
          this.owner = null;
          this.ball.release();
          const v = aimVelocity(this.ball.position, target, 11, 0.9);
          this.ball.kick(v);
          this.lastTouch = p;
          this.kicker = { p, t: 0.4 };
          this.brains.get(p)!.noTouch = 0.6;
          this.restart = null;
          this.sfx.whoosh();
        }
      });
      return;
    }
    // rożny: dośrodkowanie w pole karne; od bramki: daleko do pomocnika
    const c = team.timing.kick.SoccerPass;
    this.owner = p;
    p.perform('SoccerPass', {
      timeScale: 1.3, contact: c.t,
      onContact: () => {
        const goalZ = Math.sign(r.spot.z) * PITCH.halfL;
        let v: THREE.Vector3;
        if (r.type === 'corner') {
          const target = new THREE.Vector3(rnd(-6, 6), 0, goalZ - Math.sign(goalZ) * rnd(5, 11));
          v = aimVelocity(this.ball.position, target, rnd(17, 21), rnd(1.2, 2.2));
        } else {
          const to = this.bestPass(p, team, team === this.home ? this.away : this.home) ?? team.players[7];
          v = aimVelocity(this.ball.position, to.pos, 22, 0.6);
        }
        this.strike(p, v, new THREE.Vector3(0, rnd(-6, 6), 0), 0.7);
        this.restart = null;
      }
    });
  }

  private nearestMate(p: Player, team: Team, max: number) {
    let best: Player | null = null, bd = max;
    for (const t of team.players) {
      if (t === p || t === team.players[0]) continue;
      const d = t.pos.distanceTo(p.pos);
      if (d < bd && d > 4) { bd = d; best = t; }
    }
    return best;
  }

  // ------------------------------------------------------------------ kroki

  /** kroki zawodników blisko kamery: stopa schodzi na ziemię */
  private footsteps() {
    if (!this.fp.player) return;
    const ear = this.camera.position;
    for (const p of [...this.home.players, ...this.away.players]) {
      if (!p.root.visible || p.pos.distanceTo(ear) > 10) continue;
      const moving = flat(p.vel) > 0.6;
      const yl = p.bone('toeL', _v).y, yr = p.bone('toeR', _w).y;
      const prev = this.toeY.get(p);
      this.toeY.set(p, [yl, yr]);
      if (!prev || !moving) continue;
      const tunnel = p.pos.x < -43.4 && Math.abs(p.pos.z) < 1.3;
      const surface = tunnel ? 'concrete' : 'grass';
      const w = p === this.user ? 1 : 0.45;
      const own = p === this.user && this.fp.mode === 'fp';
      if (prev[0] >= 0.06 && yl < 0.06) this.sfx.step(own ? null : _v, surface, w);
      if (prev[1] >= 0.06 && yr < 0.06) this.sfx.step(own ? null : _w, surface, w);
    }
  }
}

import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Lighting } from './lighting';
import { Team, Officials, type Player, type Contact, type ActOpts } from './team';
import { Ball, BALL_R, GOAL, PITCH, makeBall } from './ball';
import { FirstPerson, CAMERA_LABEL, TV_HEIGHTS, isSideCam, type CameraMode, type Input } from './fp';
import type { Pad } from './gamepad';
import type { Sfx } from './sfx';
import { MatchHud } from './matchHud';
import type { Crowd, Clip as CrowdClip, Side } from './crowd';
import type { CrowdAudio } from './crowdAudio';
import type { Tifo } from './tifo';
import type { Commentary } from './commentary';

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

type Phase = 'tunnel' | 'walkout' | 'lineup' | 'positions' | 'kickoff' | 'play' | 'dead' | 'goal' | 'break' | 'end' | 'card' | 'replay';
type Restart = 'throw' | 'corner' | 'goalkick' | 'freekick' | 'penalty';

const USER = 9;                 // numer 10 (na początku; w kamerze telewizyjnej gracz zmienia zawodnika)
const CLOCK_RATE = 6;           // sekund meczu na sekundę
const HALF = 45 * 60;
const REACH = 0.75;             // przyjęcie piłki: od punktu przed stopami
const BODY_R = 0.32;
const SEP = 0.62;               // najmniejszy odstęp zawodników
const PACE = 0.9;               // tempo gry: prędkości biegu (gracz i AI) względem pełnych
const PASS_PACE = 0.94;         // podania po ziemi trochę wolniejsze

const HINT = 'WASD bieg • Shift sprint • LPM strzał / odbiór (przytrzymaj) • PPM podanie • Alt osłona • E przepchnięcie • Q wślizg • Spacja główka • ←/→ pressing • H radar';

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
  /** ochrona świeżo przejętej piłki przed odbiorem (s) */
  guard: number;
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
  /** drużyna, która czeka na swojej połowie do pierwszego zagrania ze środka */
  private kickoffWait: Team | null = null;
  private kickoffT = 0;
  /** strzałka na murawie: kierunek strzału przy ładowaniu i przy stałym fragmencie gracza */
  private readonly aimArrow: THREE.Mesh;
  private updateAimArrow() {
    const u = this.user, a = this.aimArrow;
    const r = this.restart;
    const setPiece = !!r && !r.taken && r.taker === u && r.type !== 'throw';
    const charging = this.fp.charge > 0 && (this.owner === u || (!this.owner && this.inReach(u))) && !this.ball.held;
    a.visible = (this.phase === 'play' || this.phase === 'dead') && (setPiece || charging) && this.keeperHold !== u;
    if (!a.visible) return;
    const dir = this.aimDir(_v);
    const k = this.fp.charge;
    const len = 3 + 9 * k;
    a.position.copy(u.pos).addScaledVector(dir, 0.7).setY(0.04);
    a.rotation.set(0, Math.atan2(dir.x, dir.z), 0);
    a.scale.set(1, 1, len);
    (a.material as THREE.MeshBasicMaterial).color.setRGB(1, 0.88 - 0.6 * k, 0.3 - 0.25 * k);
  }

  /** miejsce i drużyna ostatniego zagrania (ochrona przed przechwytem tuż przy nodze) */
  private kickFrom: { at: THREE.Vector3; team: Team; t: number } | null = null;
  /** ostatni strzał był główką (z bliska, często w ruchu bramkarza: trudniej obronić) */
  private headerShot = false;
  /** odległość od bramki przy ostatnim strzale (m): z daleka bramkarz ma więcej czasu */
  private shotDist = 0;
  /** drużyna, której akcję pod polem karnym komentator już zapowiedział */
  private danger: Team | null = null;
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
    private readonly sfx: Sfx, input: Input, private readonly pad: Pad, private readonly crowd: Crowd,
    private readonly crowdAudio: CrowdAudio, private readonly tifo: Tifo, private readonly commentary: Commentary) {
    this.refs = new Officials(scene, lighting, loader);
    this.home = new Team(scene, lighting, loader, 'lks', 1);
    this.away = new Team(scene, lighting, loader, 'widzew', -1);
    this.kickoffTeam = this.home;
    this.ball = makeBall();
    this.ball.mesh.visible = false;
    // strzałka: trzon i grot w płaszczyźnie murawy, wzdłuż +z, długość 1 (skalowana)
    const sh = new THREE.Shape();
    // (szerokości w metrach: czytelna także z kamery telewizyjnej)
    sh.moveTo(-0.22, 0); sh.lineTo(0.22, 0); sh.lineTo(0.22, 0.72); sh.lineTo(0.62, 0.68); sh.lineTo(0, 1);
    sh.lineTo(-0.62, 0.68); sh.lineTo(-0.22, 0.72); sh.closePath();
    const ag = new THREE.ShapeGeometry(sh).rotateX(Math.PI / 2);
    this.aimArrow = new THREE.Mesh(ag, new THREE.MeshBasicMaterial({ color: 0xffe14a, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    this.aimArrow.visible = false;
    this.aimArrow.renderOrder = 2;
    scene.add(this.aimArrow);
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
  /** sędzia i liniowi */
  readonly refs: Officials;
  /** kartki: żółte (liczba), wykluczeni */
  private readonly yellows = new Map<Player, number>();
  private readonly sentOff = new Set<Player>();
  /** przerywnik (kartka): kamera filmowa, aktorzy, wznowienie po nim */
  private cut: { t: number; dur: number; card: 'yellow' | 'red' | null; offender: Player; after: () => void } | null = null;
  private readonly cine = { on: false, pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 40 };
  /** spalony: przy podaniu zapamiętani partnerzy na pozycji spalonej */
  private offside: { team: Team; set: Set<Player>; passer: Player; t: number } | null = null;

  /** zmiana sterowanego zawodnika (kamera telewizyjna): poprzedni wraca pod AI */
  private switchTo(p: Player, force = false) {
    if (p === this.user || (p === this.home.players[0] && this.keeperHold !== p && !force)) return;
    const old = this.user;
    old.pace = PACE;
    old.crouch = 0;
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
    if (!isSideCam(this.fp.mode) || !this.fp.control || this.owner === this.user) return;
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

  /** trybuna `side` przez `secs` s w stanie `clip`, potem `then` */
  private cheer(side: Side, clip: CrowdClip, secs: number, then: CrowdClip = 'Idle') {
    this.crowd.set(side, clip);
    this.mood[side] = { t: secs, then };
  }
  private readonly mood: Record<Side, { t: number; then: CrowdClip }> = { home: { t: 0, then: 'Idle' }, away: { t: 0, then: 'Idle' } };

  private flagTimer = 60;

  private updateCrowd(dt: number) {
    // flagowisko od czasu do czasu w trakcie gry
    if (this.phase === 'play') {
      this.flagTimer -= dt;
      if (this.flagTimer <= 0) { this.tifo.flags(25); this.flagTimer = rnd(70, 140); }
    }
    for (const side of ['home', 'away'] as Side[]) {
      const m = this.mood[side];
      if (m.t > 0) { m.t -= dt; if (m.t <= 0) this.crowd.set(side, m.then); }
    }
  }

  /** nazwisko z koszulki (src/squads.json) */
  private name(p: Player) {
    return this.home.players.includes(p) ? this.home.tag(p) : '';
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
    this.yellows.clear();
    this.sentOff.clear();
    this.tape = [];
    this.cut = null;
    this.cine.on = false;
    this.owner = null;
    this.restart = null;
    this.cornerFor = null;
    this.press[0] = 1;
    this.keeperHold = null;
    this.ball.mesh.visible = false;
    this.hud.show(true);
    this.hud.setScore(0, 0, 0);
    this.hud.setHint('Enter — pomiń wstęp');
    this.setPhase('tunnel');
    // (kolumny 1,2 m od siebie w tunelu szerokim na 2,2 m: ŁKS od południa)
    await Promise.all([this.home.lineUpInTunnel(0.6), this.away.lineUpInTunnel(-0.6), this.refs.lineUpInTunnel()]);
    if (session !== this.session) return;
    this.brains.clear();
    for (const team of [this.home, this.away]) {
      team.players.forEach((p, i) => this.brains.set(p, { team, i, noTouch: 0, think: rnd(0.5, 1.5), tackle: 0, down: 0, guard: 0 }));
    }
    for (const p of [...this.home.players, ...this.away.players]) { p.turnRate = 9; p.pace = p === this.user ? 1 : PACE; }
    this.fp.attach(this.user);
    this.fp.control = false;
    this.hud.say('Derby Łodzi', 'ŁKS Łódź – Widzew Łódź', 4);
    this.cheer('home', 'Clap', 4);
    this.cheer('away', 'Clap', 4);
    this.crowdAudio.quiet();
    // komentator w tunelu, przed spikerem stadionu („kto wygra mecz?” przy wejściu drużyn)
    void this.commentary.load().then(() => { if (session === this.session && this.phase === 'tunnel') this.commentary.say('wejscie', 1, true); });
    void this.crowdAudio.start();
    this.tifo.setVisible(true);
    await this.wait(5, session);
    if (this.phase !== 'tunnel') return;
    this.sfx.whistle('short');
    this.setPhase('walkout');
    // wybiegnięcie: „W naszym mieście Łodzi”, Galera z szalikami nad głowami; goście szaleją, potem oklaski
    this.crowdAudio.intro();
    // oprawa na wejście: sektorówki, flagowisko, racowisko na koronie Galery i w klatce gości, wieczorem stroboskopy
    this.tifo.banner(0, 45);
    this.tifo.banner(1, 30);
    this.tifo.flags(75);
    this.tifo.strobe(60);
    this.tifo.pyro('galera', 14);
    this.tifo.pyro('guest', 5);
    this.cheer('home', 'Scarf', 50, 'Clap');
    this.cheer('away', 'Excited', 12, 'Clap');
    this.refs.walkOut();
    await Promise.all([this.home.walkOut(0.6), this.away.walkOut(-0.6)]);
    if (session !== this.session || (this.phase as Phase) !== 'walkout') return;
    this.setPhase('lineup');
    await this.wait(5, session);
    if ((this.phase as Phase) !== 'lineup') return;
    this.setPhase('positions');
    this.kickoffTeam = this.home;
    this.refs.place(false);
    await Promise.all([this.home.toKickoff(true), this.away.toKickoff(false)]);
    if (session !== this.session || (this.phase as Phase) !== 'positions') return;
    this.prepareKickoff();
  }

  /** Enter: wstęp pominięty, od razu ustawienie do rozpoczęcia */
  skip() {
    if (['goal', 'replay', 'card'].includes(this.phase)) { this.skipScene(); return; }
    if (!['tunnel', 'walkout', 'lineup', 'positions'].includes(this.phase) || !this.fp.player) return;
    // wstęp przed meczem: rozpoczyna ŁKS; po golu i w przerwie (faza „positions”) rozpoczyna ta drużyna, która ma
    // rozpocząć — Enter / A tylko przyspiesza ustawienie (wcześniej zawsze oddawało rozpoczęcie ŁKS)
    if (this.clock === 0 && this.half === 1) this.kickoffTeam = this.home;
    this.home.placeKickoff(this.kickoffTeam === this.home);
    this.refs.place(true);
    this.away.placeKickoff(this.kickoffTeam === this.away);
    if (this.fp.player !== this.user) this.fp.attach(this.user);
    this.prepareKickoff();
  }

  stop() {
    this.session++;
    this.active = null;
    this.home.hide();
    this.refs.hide();
    this.away.hide();
    this.ball.mesh.visible = false;
    this.ring.visible = false;
    this.fp.detach();
    this.hud.show(false);
    this.sfx.breath(0);
    this.crowd.set('home', 'Idle');
    this.crowd.set('away', 'Idle');
    this.crowdAudio.stop();
    this.tifo.setVisible(false);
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
    this.kickoffWait = null;
    // rozpoczyna ŁKS: sterowanie na zawodnika przy piłce
    if (this.kickoffTeam === this.home) this.switchTo(this.home.players[9]);
    this.owner = null;
    this.restart = null;
    this.keeperHold = null;
    this.ball.rest(new THREE.Vector3(0, 0, 0));
    this.ball.mesh.visible = true;
    this.fp.control = true;
    // spojrzenie w stronę ataku, lekko w dół na piłkę
    this.fp.yaw = this.home.forwardYaw - Math.PI;
    this.fp.pitch = -0.32;
    if (this.hud.hints) this.hud.setHint(HINT);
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
  get radarOn() { return this.hud.radar; }
  get hintsOn() { return this.hud.hints; }
  /** podpowiedzi sterowania (pauza; domyślnie wyłączone): przełącza i zwraca stan */
  toggleHints() {
    this.hud.hints = !this.hud.hints;
    this.hud.setHint(this.hud.hints && this.phase === 'play' ? HINT : null);
    if (this.hud.hints) this.hintLeft = 14;
    return this.hud.hints;
  }
  /** radar (H, pauza): przełącza i zwraca stan */
  toggleRadar() {
    this.hud.radar = !this.hud.radar;
    this.hud.say('Radar', this.hud.radar ? 'włączony' : 'wyłączony', 1.2);
    return this.hud.radar;
  }

  /** pressing drużyny: 0 niski, 1 średni, 2 wysoki (ŁKS z ←/→, Widzew średni) */
  private readonly press: [number, number] = [1, 1];
  stepPress(d: number) {
    const v = THREE.MathUtils.clamp(this.press[0] + d, 0, 2);
    this.press[0] = v;
    this.hud.say('Pressing', ['niski', 'średni', 'wysoki'][v], 1.4);
  }

  /** wysokość kamery telewizyjnej: krok w górę (+1) albo w dół (−1), `wrap`: po najwyższej najniższa */
  stepTvHeight(d: number, wrap = false) {
    let i = this.fp.tvHeight + d;
    if (wrap) i = (i + TV_HEIGHTS.length) % TV_HEIGHTS.length;
    const label = this.fp.setTvHeight(i);
    if (isSideCam(this.fp.mode)) this.hud.say(this.fp.mode === 'tv' ? 'Kamera telewizyjna' : 'Kamera akcji', label, 1.2);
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
      this.cheer('home', 'Clap', 6);
      this.cheer('away', 'Clap', 6);
      this.setPhase('play');
      this.kickoffWait = this.kickoffTeam === this.home ? this.away : this.home;
      this.kickoffT = 0;
      if (this.kickoffTeam === this.away) this.kickoffPass();
    }
    // komentarz: akcja pod polem karnym (raz na atak; nowy atak po zmianie posiadania albo odejściu piłki)
    if (this.phase === 'play' && this.owner) {
      const t = this.teamOf(this.owner);
      const d = Math.hypot(this.ball.position.x, this.ball.position.z - t.attack * PITCH.halfL);
      if (this.danger !== t && d < 26) { this.danger = t; this.commentary.say(Math.random() < 0.55 ? 'uwaga' : 'groznie', 0.85); }
      else if (this.danger && (this.danger !== t || d > 36)) this.danger = null;
    }
    // rozpoczęcie: rywal rozpoczynającego czeka, aż piłka ruszy ze środka (podanie, prowadzenie)
    if (this.kickoffWait) {
      this.kickoffT += dt;
      // gracz nie rozpoczął przez 3 s: podanie otwierające do partnera na kole wykonuje się samo
      if (this.kickoffT > 3 && this.kickoffTeam === this.home && !this.user.busy && this.ball.position.distanceTo(_v.set(0, this.ball.position.y, 0)) < 1) {
        const mate = this.home.players.find((q, i) => i >= 9 && q !== this.user) ?? this.home.players[8];
        this.owner = this.user;
        this.aiPass(this.user, mate);
        this.kickoffT = -10;
      }
      if (this.phase !== 'play' || this.ball.position.distanceTo(_v.set(0, this.ball.position.y, 0)) > 1.0 || this.kickoffT > 25) this.kickoffWait = null;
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
    this.updateAimArrow();
    if (this.phase !== 'replay') this.walkOff();
    const simDt = this.phase === 'replay' ? 0 : dt;
    this.home.update(simDt);
    this.refs.update(simDt, this.ball.position, [this.home, this.away], this.phase === 'play' || this.phase === 'dead');
    if (this.offside) { this.offside.t -= dt; if (this.offside.t <= 0) this.offside = null; }
    this.away.update(simDt);
    if (playing || this.phase === 'kickoff' || this.phase === 'goal') {
      this.dribble(dt);
      this.ball.update(dt);
      this.collide(dt);
      if (playing) this.rules(dt);
    }
    if (this.phase === 'goal' && this.phaseT > 7.5) this.startReplay();
    if (this.phase === 'card') this.updateCut(dt);
    if (this.phase === 'replay') this.updateReplay(rawDt);
    if (this.phase === 'break' && this.phaseT > 4) this.secondHalf();
    this.footsteps();
    this.updateCrowd(dt);
    this.fp.update(rawDt);
    if (this.cine.on) {
      this.camera.position.copy(this.cine.pos);
      this.camera.lookAt(this.cine.look);
      if (Math.abs(this.camera.fov - this.cine.fov) > 0.1) { this.camera.fov = this.cine.fov; this.camera.updateProjectionMatrix(); }
    }
    if (this.phase === 'play' || this.phase === 'dead') this.record(dt);
    // trybuny: słuchacz w kamerze; w tunelu (widok z oczu) tłum przytłumiony z pogłosem, otwiera się na murawie
    this.crowdAudio.update(dt);
    const cpos = this.camera.position;
    this.crowdAudio.listen(cpos, this.fp.mode === 'fp' ? this.fp.yaw : Math.atan2(-(this.fp.focus.x - cpos.x), -(this.fp.focus.z - cpos.z)));
    const ux = this.user.pos.x, uz = this.user.pos.z;
    const inTunnel = this.fp.mode === 'fp' && Math.abs(uz) < 3 ? THREE.MathUtils.clamp((-37 - ux) / 6.6, 0, 1) : 0;
    this.crowdAudio.setTunnel(inTunnel);
    if (this.fp.player) {
      const c = this.user.pos;
      // słuchacz w kamerze (telewizyjna: daleko od zawodników — kroki i oddech ledwie słychać)
      const cam = this.camera.position;
      const yaw = Math.atan2(-(this.fp.focus.x - cam.x), -(this.fp.focus.z - cam.z));
      this.sfx.listen(cam, this.fp.mode === 'fp' ? this.fp.yaw : yaw, c.x < -43.4 && Math.abs(c.z) < 1.3 && this.fp.mode === 'fp' ? 1 : 0);
    }
    this.hud.setCamera(this.fp.mode);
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
    // radar: w grze, przy rozpoczęciu i stałych fragmentach (bez wstępu, przerywników, powtórki)
    const radar = ['kickoff', 'play', 'dead', 'goal'].includes(this.phase);
    const vis = (t: Team) => t.players.filter((q) => q.root.visible && q !== this.user).map((q) => q.pos);
    this.hud.drawRadar(radar ? { home: vis(this.home), away: vis(this.away), user: this.user.pos, ball: this.ball.mesh.visible ? this.ball.position : null } : null);
  }

  // ------------------------------------------------------------------ gracz

  private controlUser(dt: number) {
    const u = this.user, fp = this.fp;
    const i = fp.intent;
    const brain = this.brains.get(u)!;
    brain.noTouch = Math.max(0, brain.noTouch - dt);
    brain.guard = Math.max(0, brain.guard - dt);
    this.shoveCool = Math.max(0, this.shoveCool - dt);
    this.tackleCool = Math.max(0, this.tackleCool - dt);
    if (u.busy || brain.down > 0) {
      brain.down = Math.max(0, brain.down - dt);
      fp.consumeShot();
      return;
    }
    if (this.keeperHold === u) { this.userKeeper(dt); return; }
    if (u === this.home.players[0] && this.owner !== u) {
      const m = this.nearestMate(u, this.home, 120);
      if (m) { this.switchTo(m); return; }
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
    let face = fp.bodyYaw ?? (rival && i.press && !dribbling ? yawTo(u.pos, rival.pos) : null);
    let speed = top * (dribbling ? 0.9 : 1);
    // LT / lewy Alt: z piłką osłona — wolno, plecami do najbliższego rywala (piłka po drugiej stronie ciała,
    // odbiór od tyłu dużo trudniejszy); bez piłki krycie bokiem przodem do rywala z piłką (bez sprintu)
    // LT: nisko na nogach — z piłką osłona (odebrać trudno, stojąc prawie się nie da), bez piłki krycie bokiem
    this.shielding = false;
    u.crouch = 0;
    if (i.shield) {
      if (dribbling) {
        const near = this.nearestOpponent(u);
        if (near && near.pos.distanceTo(u.pos) < 4) face = yawTo(near.pos, u.pos);
        this.shielding = true;
        speed = Math.min(speed, 2.2);
        u.crouch = 1;
      } else {
        if (rival) face = yawTo(u.pos, rival.pos);
        speed = Math.min(speed, 3.6);
        u.crouch = 0.6;
      }
    }
    // rzut wolny / rożny gracza: wykonawca „przyklejony” za piłką, gałka (z oczu: spojrzenie) obraca go wokół niej
    const r = this.restart;
    if (r && !r.taken && r.taker === u && (r.type === 'freekick' || r.type === 'corner')) {
      const aim = this.aimDir(_w);
      const yaw = Math.atan2(aim.x, aim.z);
      const k = 1 - Math.exp(-dt * 12);
      u.pos.x += (r.spot.x - aim.x * 0.85 - u.pos.x) * k;
      u.pos.z += (r.spot.z - aim.z * 0.85 - u.pos.z) * k;
      u.steer(_v.set(0, 0, 0), yaw);
      u.yaw += Math.atan2(Math.sin(yaw - u.yaw), Math.cos(yaw - u.yaw)) * k;
    } else u.steer(_v.multiplyScalar(speed), face);

    // akcje zależne od piłki (jak w FIFA): z piłką podanie / strzał / górą / prostopadła; bez — odbiór (B / LPM
    // przy rywalu z piłką), główka do lecącej piłki (podanie A, strzał B, wybicie X), przepchnięcie, wślizg
    const hasBall = this.inReach(u);
    const air = !hasBall && this.headerChance(u);
    // prawa gałka z piłką (jak w FIFA): do przodu pchnięcie, w bok zwód, do tyłu cofnięcie piłki podeszwą
    if (i.knock && dribbling && !this.ball.held) {
      const f = i.knock.dot(u.forward);
      if (f > 0.7) { this.userKnock(i.knock); return; }
      if (f < -0.7) { this.dragBack = 0.35; this.dragYaw = Math.atan2(i.knock.x, i.knock.z); }
      else { this.userFeint(i.knock); return; }
    }
    if (this.dragBack > 0) {
      // cofnięcie: zawodnik staje i obraca się z piłką przy nodze
      this.dragBack -= dt;
      u.turnRate = 16;
      u.steer(_v.set(0, 0, 0), this.dragYaw);
      return;
    }
    const shot = fp.consumeShot();
    if (shot !== null) {
      if (hasBall) this.userShot(shot, i.finesse);
      else if (air) this.userHeader('shot');
      else if (rival && rival.pos.distanceTo(u.pos) < 2.2) this.userTackle(rival);
      else this.userShove();
    } else if (i.pass && hasBall) this.userPass('ground', i.driven);
    else if ((i.pass || i.through) && air) this.userHeader('pass');
    else if (i.lob) { if (hasBall) this.userPass('lob', i.driven); else if (air) this.userHeader('clear'); else this.userSlide(); }
    else if (i.through && hasBall) this.userPass(i.lofted ? 'lobThrough' : 'through', i.driven);
    else if (i.shove) this.userShove();
    else if (i.slide) this.userSlide();
    else if (i.jump) this.userHeader('auto');
  }

  /** tempo (1/s) podprowadzania piłki do stopy przy uderzeniu (przed IK stóp: 14) */
  private kickPull = 3;
  /** wykonawca stałego fragmentu stawiany od razu przy piłce: wstaje (po faulu leżał), bez odepchnięcia */
  private resetTaker(p: Player, at: THREE.Vector3, yaw: number) {
    const br = this.brains.get(p)!;
    br.down = 0;
    br.noTouch = 0;
    p.cancel();
    p.stop();
    p.push.set(0, 0, 0);
    p.pos.copy(at).setY(0);
    p.vel.set(0, 0, 0);
    p.yaw = yaw;
    p.root.rotation.y = yaw;
    p.play(p.idleClip, { fade: 0.15 });
  }

  private dragBack = 0;
  private dragYaw = 0;

  /**
   * zwód (prawa gałka w bok): krok odstawny z piłką przy nodze; rywal blisko daje się nabrać — przesuwa się w drugą
   * stronę i przez chwilę nie atakuje
   */
  private userFeint(dir: THREE.Vector3) {
    const u = this.user;
    const right = _w.set(-Math.cos(u.yaw), 0, Math.sin(u.yaw));
    const side = Math.sign(dir.dot(right)) || 1;
    const clip = side > 0 ? 'StrafeR' : 'StrafeL';
    if (!u.has(clip)) return;
    const travelYaw = Math.atan2(right.x * side, right.z * side);
    u.perform(clip, { timeScale: 1.6, travel: 3.6, travelYaw, until: 0.42 });
    this.sfx.touch(null, 0.5);
    for (const o of this.away.players) {
      if (o.pos.distanceTo(u.pos) > 3.6) continue;
      const br = this.brains.get(o)!;
      br.tackle = Math.max(br.tackle, 0.9);
      br.think = Math.max(br.think, 0.6);
      o.knock(_v.copy(right).multiplyScalar(-side * 1.6));
    }
  }

  /** pchnięcie piłki kilka metrów przed siebie (jak w FIFA): piłka luzem, zawodnik do niej dobiega, chyba że przechwyci rywal */
  private userKnock(dir: THREE.Vector3) {
    const u = this.user, b = this.ball;
    const sp = flat(u.vel);
    this.owner = null;
    b.kick(_v.copy(dir).multiplyScalar(Math.max(6.5, sp + 3.2)).setY(0.6));
    this.lastTouch = u;
    this.kicker = { p: u, t: 0.25 };
    this.brains.get(u)!.noTouch = 0.3;
    this.receiver = { p: u, t: 2.5 };
    u.touch(b.position, 0.2);
    u.yaw = Math.atan2(dir.x, dir.z);
    this.sfx.touch(null, 0.9);
  }

  /** gracz osłania piłkę (LT): odbiór od tyłu trudniejszy */
  private shielding = false;
  private tackleCool = 0;

  private nearestOpponent(p: Player) {
    let best: Player | null = null, bd = Infinity;
    for (const q of (this.teamOf(p) === this.home ? this.away : this.home).players) {
      if (!q.root.visible) continue;
      const d = q.pos.distanceTo(p.pos);
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }

  /** odbiór bez wślizgu (B / LPM przy rywalu z piłką): wypad nogą; od przodu łatwiej, od tyłu ryzyko faulu */
  private userTackle(o: Player) {
    if (this.tackleCool > 0) return;
    this.tackleCool = 0.8;
    const u = this.user;
    const yaw = yawTo(u.pos, o.pos);
    u.yaw = yaw;
    this.sfx.whoosh();
    u.perform('SoccerPass', {
      timeScale: 1.6, travel: Math.min(4, u.pos.distanceTo(o.pos) * 2.2), travelYaw: yaw,
      contact: this.home.timing.kick.SoccerPass.t, ik: this.kickIk(u, 'SoccerPass'), onContact: () => {
        if (this.owner !== o || u.pos.distanceTo(o.pos) > 1.7) return;
        this.tryTackle(u, o, 1.9);
        if (this.owner === u) this.fp.shake(0.25);
      }
    });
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
      timeScale: ts, travel: running ? Math.min(flat(u.vel), 3.2) : 0.8, contact: c.t, ik: this.kickIk(u, 'ShotRun'),
      onContact: () => {
        if (!this.inReach(u, 1.3)) { this.sfx.whoosh(); return; }
        const speed = finesse ? 10 + 15 * power : 11 + 23 * power;
        const sprinting = flat(u.vel) > 5.5;
        const goalZ = -this.home.side * PITCH.halfL;
        // rozrzut rośnie z odległością: z 40 m i dalej trafić w światło bramki jest trudno
        const far = THREE.MathUtils.clamp((Math.hypot(this.ball.position.x, this.ball.position.z - goalZ) - 20) / 20, 0, 1.5);
        const err = (0.012 + 0.06 * Math.max(0, power - 0.85) / 0.15 + (sprinting ? 0.02 : 0) + 0.035 * far) * (finesse ? 0.6 : 1);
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
            v = aimVelocity(this.ball.position, target, speed, (finesse ? 0.6 + 0.9 * power : 0.25 + 1.9 * power * power) + rnd(-0.3, 0.3) + rnd(0, 1.4) * far);
          } else {
            const yaw = Math.atan2(dir.x, dir.z) + (Math.random() - 0.5) * 2 * err;
            v = new THREE.Vector3(Math.sin(yaw), 0.08 + 0.1 * power, Math.cos(yaw)).multiplyScalar(speed);
          }
        }
        const side = -u.vel.x * Math.cos(fp.yaw) + u.vel.z * Math.sin(fp.yaw);
        let curl = (Math.random() - 0.5) * 6 + THREE.MathUtils.clamp(side, -4, 4) * 2;
        // techniczny: podkręcenie w stronę środka bramki (efekt Magnusa: boczne przyspieszenie (ω × v).x = ω·vz)
        if (finesse) curl = -Math.sign(this.ball.position.x || 1) * Math.sign(v.z || 1) * 26;
        this.strike(u, v, new THREE.Vector3(0, curl, 0), finesse ? 0.6 : power, true);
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
    // adresat: w kierunku celowania, z wolną linią podania (rywal przy linii obniża ocenę), bliżej lepiej
    let best: Player | null = null, bestScore = 0.6;
    for (const t of this.home.players) {
      if (t === u || this.sentOff.has(t)) continue;
      _v.subVectors(t.pos, u.pos).setY(0);
      const d = _v.length();
      if (d < 3 || d > 50) continue;
      let lane = 9;
      for (const o of this.away.players) {
        const k = _u.subVectors(o.pos, u.pos).setY(0).dot(_v) / (d * d);
        if (k < 0.08 || k > 1.05) continue;
        lane = Math.min(lane, flat(_u.subVectors(o.pos, _w.copy(u.pos).addScaledVector(_v, k))));
      }
      const s = _v.clone().normalize().dot(look) - d * 0.004 - (lane < 1.4 ? 0.35 * (1.4 - lane) / 1.4 + 0.1 : 0);
      if (s > bestScore) { bestScore = s; best = t; }
    }
    const goalZ = -this.home.side * PITCH.halfL;
    const lofted = kind === 'lob' || kind === 'lobThrough';
    const cross = kind === 'lob' && Math.abs(this.ball.position.x) > 13 && Math.abs(this.ball.position.z - goalZ) < 36;
    if (fp.mode !== 'fp') u.yaw = Math.atan2(look.x, look.z);
    const c = this.home.timing.kick.SoccerPass;
    // (podanie po ziemi: krótszy zamach — szybkie rozegranie)
    u.perform('SoccerPass', {
      timeScale: kind === 'ground' ? 2.0 : 1.6, contact: c.t, ik: this.kickIk(u, 'SoccerPass'), travel: Math.min(flat(u.vel), 2.5),
      onContact: () => {
        if (!this.inReach(u, 1.3)) { this.sfx.whoosh(); return; }
        const from = this.ball.position.clone();
        let v: THREE.Vector3;
        let to: THREE.Vector3 | null = null;
        if (cross) {
          // dośrodkowanie na głowę partnera wbiegającego w pole karne (z wyprzedzeniem), bez niego między jedenastkę
          // a pole bramkowe; mocne: szybciej i niżej, przed bramkarzem
          ({ to, v } = this.crossTo(u, from, driven));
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
            // siła dobrana do odległości: krótkie podanie dochodzi szybko (ok. 7–9 m/s pod nogą), mocne jeszcze szybciej
            v = this.groundPass(from, to, kind === 'through' ? (driven ? 6 : 1.5) : driven ? 11 : 6 + Math.min(d, 25) * 0.12);
          }
          this.brains.get(best)!.think = 0.3;
          this.receiver = { p: best, t: 3.5 };
        } else {
          v = look.clone().multiplyScalar((lofted ? 16 : 13) * (driven ? 1.4 : 1));
          if (lofted) v.y = driven ? 7 : 9;
        }
        if (to && !lofted && !cross && !driven) v.multiplyScalar(PASS_PACE);
        this.strike(u, v, null, driven ? 0.6 : 0.35, false, true);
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
        if (d > 1.6 || _v.normalize().dot(f) < 0.55 || this.protectedTaker(o)) continue;
        hit = true;
        const hadBall = this.owner === o;
        this.knockDown(o, f.clone().multiplyScalar(3.6), o.forward.dot(f) > 0 ? 'HitBack' : 'HitFront', 1.1);
        if (Math.random() < (hadBall ? 0.45 : 0.6)) this.foul(u, o, 'shove', false, hadBall);
      }
      if (hit) { this.sfx.thud(null, 1); this.fp.shake(0.4); this.fp.kickFov(2); this.hitstop = 0.06; }
    }, 90);
  }

  private userSlide() {
    const u = this.user;
    const sp = flat(u.vel);
    if (sp < 2.8) return;
    this.fp.shake(0.25);
    this.sfx.slide(null);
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
  private slider: { p: Player; until: number; done: () => boolean; hit: () => void; won?: boolean } | null = null;

  /**
   * główka gracza: dobiega / doskakuje do miejsca, w którym piłka będzie w chwili kontaktu, i ją „łapie” głową
   * z zasięgu ok. 1,6 m. Cel: 'shot' — bramka (w polu ok. 25 m), 'pass' — partner w kierunku celowania,
   * 'clear' — wysoko i daleko od własnej bramki, 'auto' — wybicie na własnej połowie, strzał pod bramką rywala,
   * inaczej podanie
   */
  private userHeader(kind: 'shot' | 'pass' | 'clear' | 'auto') {
    const u = this.user, fp = this.fp;
    const c = this.home.timing.header;
    const tc = c.t / 1.3;
    const meet = this.ballAt(tc).setY(0);
    const reach = _w.subVectors(meet, u.pos).setY(0);
    const dist = Math.min(2.4, reach.length());
    const travelYaw = dist > 0.2 ? Math.atan2(reach.x, reach.z) : u.yaw;
    u.perform('Header', {
      timeScale: 1.3, contact: c.t, travel: dist / Math.max(0.2, tc) * 1.3, travelYaw,
      ik: { bone: 'head', target: () => this.ball.held ? null : this.ball.position },
      onContact: () => {
        const head = u.bone('head', new THREE.Vector3());
        if (this.ball.position.distanceTo(head) > 1.6 || this.ball.held) return;
        this.ball.mesh.position.lerp(head, 0.6);
        const hk = this.headerKind(u, kind);
        this.strike(u, this.headerVelocity(u, hk, this.aimDir(new THREE.Vector3())), null, 0.4, hk === 'shot', hk === 'pass');
        if (hk === 'shot') this.headerShot = true;
        fp.shake(0.35);
        this.sfx.thud(null, 0.5);
      }
    });
  }

  /** punkt (y = 0), nad którym lecąca piłka zejdzie na wysokość `h` (albo na murawę, jeśli jest niżej) */
  private landing(h: number) {
    const b = this.ball.position, v = this.ball.vel;
    const y0 = b.y - Math.min(h, b.y - BALL_R);
    const t = (v.y + Math.sqrt(Math.max(0, v.y * v.y + 2 * 9.81 * y0))) / 9.81;
    return new THREE.Vector3(b.x + v.x * t * 0.9, 0, b.z + v.z * t * 0.9);
  }

  /**
   * IK kopnięcia: stopa z klipu (zmierzona w Timing) sięga tylnej części piłki, patrząc od kopiącego; dzięki temu
   * but trafia w piłkę także wtedy, gdy leży trochę obok miejsca, w które celuje klip
   */
  private kickIk(p: Player, clip: 'SoccerPass' | 'ShotRun'): ActOpts['ik'] {
    const bone = this.teamOf(p).timing.kick[clip].bone ?? 'toeR';
    const out = new THREE.Vector3();
    return {
      bone, target: () => {
        if (this.ball.held) return null;
        const b = this.ball.position;
        _u.subVectors(b, p.pos).setY(0);
        if (_u.lengthSq() < 1e-4) _u.copy(p.forward);
        // (za daleko na wypad nogi: bez IK, klip jak jest; IK tylko poprawia stopę klipu o kilkadziesiąt cm)
        if (_u.length() > 1.6) return null;
        if (contactWorld(p, this.teamOf(p).timing.kick[clip], _w).setY(b.y).distanceTo(b) > 0.45) return null;
        return out.copy(b).addScaledVector(_u.normalize(), -BALL_R * 0.8).setY(Math.max(0.05, b.y - 0.02));
      }
    };
  }

  /** położenie piłki za `t` s (rzut bez oporu powietrza; do celowania główek) */
  private ballAt(t: number) {
    const b = this.ball.position, v = this.ball.vel;
    return new THREE.Vector3(b.x + v.x * t, Math.max(BALL_R, b.y + v.y * t - 4.9 * t * t), b.z + v.z * t);
  }

  /** główka „auto”: wybicie na własnej połowie, strzał pod bramką rywala, inaczej zgranie */
  private headerKind(p: Player, kind: 'shot' | 'pass' | 'clear' | 'auto') {
    if (kind !== 'auto') return kind;
    const team = this.teamOf(p), b = this.ball.position;
    return b.z * team.side > 8 ? 'clear' : Math.hypot(b.x, b.z - team.attack * PITCH.halfL) < 22 ? 'shot' : 'pass';
  }

  /** prędkość piłki po główce zawodnika `p` (gracz: `aim` z kamery / gałki; AI: kierunek ataku) */
  private headerVelocity(p: Player, kind: 'shot' | 'pass' | 'clear' | 'auto', aim: THREE.Vector3) {
    const team = this.teamOf(p);
    const oppGoal = new THREE.Vector3(0, 0, team.attack * PITCH.halfL);
    const b = this.ball.position;
    kind = this.headerKind(p, kind);
    if (kind === 'shot') {
      // w światło bramki: gracz — punkt na linii z kierunku celowania; AI — w róg z dala od bramkarza; przy słupku
      // najwyżej 3,2 m od środka
      const toGoal = _u.subVectors(oppGoal, b).setY(0);
      const along = Math.max(1, toGoal.dot(aim));
      const gk = (team === this.home ? this.away : this.home).players[0];
      const x = p === this.user ? THREE.MathUtils.clamp(b.x + aim.x * along, -3.2, 3.2) : -Math.sign(gk.pos.x || rnd(-1, 1)) * rnd(1.6, 3.3);
      const target = new THREE.Vector3(x, rnd(0.3, 1.6), oppGoal.z);
      return target.sub(b).setLength(rnd(12, 15)).setY(rnd(-1.5, 0.8));
    }
    if (kind === 'pass') {
      let to: Player | null = null, best = -Infinity;
      for (const q of team.players) {
        if (q === p || !q.root.visible || q === team.players[0]) continue;
        const d = _u.subVectors(q.pos, b).setY(0);
        const len = d.length();
        if (len < 4 || len > 25) continue;
        const score = d.normalize().dot(aim) * 2 - len / 25;
        if (score > best && d.dot(aim) > 0.5) { best = score; to = q; }
      }
      if (to) return aimVelocity(b, to.pos.clone().addScaledVector(to.vel, 0.6), 10, 0.5);
      return aim.clone().setY(0).normalize().multiplyScalar(10).setY(2.5);
    }
    // wybicie: wysoko, od własnej bramki (z kierunku celowania, ale nigdy do tyłu)
    const out = aim.clone().setY(0).normalize();
    if (out.z * team.attack < 0.3) out.z = team.attack * 0.6;
    return out.normalize().multiplyScalar(13).setY(7);
  }

  /** przewrócenie (przepchnięcie, wślizg): odepchnięcie, reakcja, utrata piłki */
  /** wykonawca stałego fragmentu przed wykonaniem: nie do przewrócenia ani odbioru */
  private protectedTaker(p: Player) {
    return this.keeperHold === p || (!!this.restart && !this.restart.taken && this.restart.taker === p);
  }

  private knockDown(o: Player, push: THREE.Vector3, clip: string, secs: number) {
    if (this.protectedTaker(o)) return;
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
  private strike(p: Player, v: THREE.Vector3, spin: THREE.Vector3 | null, power: number, shot = false, pass = false) {
    if (this.owner && this.owner !== p) return;
    if (pass) this.snapshotOffside(p);
    this.owner = null;
    this.keeperHold = null;
    this.ball.kick(v, spin ?? undefined);
    this.lastTouch = p;
    this.kicker = { p, t: 0.35 };
    this.kickFrom = { at: this.ball.position.clone().setY(0), team: this.teamOf(p), t: 0.45 };
    this.brains.get(p)!.noTouch = 0.35;
    this.sfx.kick(power, p === this.user ? null : this.ball.position);
    // strzał (nie podanie, wybicie, rożny) w stronę bramki rywala: kibice strzelającego w górę z pięściami
    this.headerShot = false;
    if (shot) this.shotDist = Math.hypot(this.ball.position.x, this.ball.position.z - Math.sign(v.z || 1) * PITCH.halfL);
    if (shot && Math.sign(v.z) === this.teamOf(p).attack) {
      this.commentary.say('strzal', 0.45);
      this.cheer(this.teamOf(p) === this.home ? 'home' : 'away', 'Cheer', 2.5);
      this.crowdAudio.shot(this.teamOf(p) === this.home ? 'home' : 'away');
    }
    if (this.restart && this.restart.taker === p) this.restart = null;
  }

  // ------------------------------------------------------------------ piłka przy nodze

  private dribble(dt: number) {
    const b = this.ball;
    if (this.kicker) { this.kicker.t -= dt; if (this.kicker.t <= 0) this.kicker = null; }
    if (this.kickFrom) { this.kickFrom.t -= dt; if (this.kickFrom.t <= 0) this.kickFrom = null; }
    // bramkarz z piłką w rękach
    if (this.keeperHold) {
      this.holdT += dt;
      return;
    }
    const o = this.owner;
    if (o) {
      if (o.acting === 'StrafeL' || o.acting === 'StrafeR') {
        _v.copy(o.pos).addScaledVector(o.forward, 0.32).setY(BALL_R);
        const k = 1 - Math.exp(-dt * 12);
        b.position.x += (_v.x - b.position.x) * k;
        b.position.z += (_v.z - b.position.z) * k;
        b.vel.set(o.vel.x, 0, o.vel.z);
        return;
      }
      if (o.busy && o.acting !== 'SoccerPass' && o.acting !== 'ShotRun' && o.acting !== 'GkDropKick') { this.owner = null; b.release(); return; }
      // piłka przy uderzeniu: zatrzymana i tylko lekko podprowadzona w stronę stopy z klipu; resztę drogi robi
      // stopa (IK w Player), więc piłka nie sunie po trawie do buta
      if (o.busy) {
        const tm = this.teamOf(o).timing.kick;
        const c = o.acting === 'SoccerPass' ? tm.SoccerPass : o.acting === 'ShotRun' ? tm.ShotRun : tm.GkDropKick;
        contactWorld(o, c, _v).setY(BALL_R);
        // (piłka daleko od stopy klipu: bez IK, więc podprowadzana szybciej, jak dawniej)
        b.position.lerp(_v, 1 - Math.exp(-dt * (b.position.distanceTo(_v) > 0.45 ? 14 : this.kickPull)));
        b.vel.set(0, 0, 0);
        return;
      }
      const sp = flat(o.vel);
      // wolno i w obrotach w miejscu: piłka przy nodze (prowadzenie podeszwą), zamiast dotknięć, po których
      // obiegała zawodnika po szerokim łuku
      if (sp < 2.6 && b.position.y < BALL_R + 0.1 && flat(_w.subVectors(b.position, o.pos)) < 1.3) {
        _v.copy(o.pos).addScaledVector(o.forward, 0.3 + sp * 0.05).setY(BALL_R);
        const k = 1 - Math.exp(-dt * 11);
        b.position.x += (_v.x - b.position.x) * k;
        b.position.z += (_v.z - b.position.z) * k;
        b.vel.set(o.vel.x, 0, o.vel.z);
        this.touchT = Math.min(this.touchT, 0.12);
        return;
      }
      // prowadzenie: piłka toczy się przed zawodnikiem, kolejne dotknięcia gdy ją dogania
      const ahead = 0.34 + sp * 0.085;
      _v.copy(o.pos).addScaledVector(o.forward, ahead);
      const rel = _w.subVectors(b.position, o.pos).setY(0);
      const along = rel.dot(o.forward);
      const off = flat(_u.subVectors(b.position, _v));
      this.touchT -= dt;
      const reachable = rel.length() < 1.15 + 0.06 * sp;     // (zwrot w sprincie: piłka jeszcze w zasięgu wypadu)
      // poza zasięgiem nogi (ostry zwrot w sprincie): piłka nie ucieka, tylko szybko wraca pod nogę — przy samym
      // prowadzeniu (chód, bieg, sprint, obroty) piłki się nie traci; tracą ją tylko podanie, strzał, rywal, pchnięcie
      if (!reachable && b.position.y < 0.6) {
        const k = 1 - Math.exp(-dt * 7);
        b.position.x += (_v.x - b.position.x) * k;
        b.position.z += (_v.z - b.position.z) * k;
        b.vel.set(o.vel.x, b.vel.y, o.vel.z);
        return;
      }
      // (piłka ucieka od zawodnika, np. przy zwrocie: dotknięcie od razu, bez czekania na rytm kroku)
      const escaping = rel.lengthSq() > 0.25 && _w.subVectors(b.vel, o.vel).setY(0).dot(rel) / rel.length() > 2.5;
      if (b.position.y < BALL_R + 0.05 && reachable && (along < ahead - 0.08 || off > 0.45) && (this.touchT <= 0 || escaping)) {
        // dotknięcie (tylko w zasięgu nogi): piłka wypuszczona przed siebie z prędkością trochę większą niż zawodnika;
        // korekta toru najwyżej 0,7 m, żeby piłka nie obiegała zawodnika po łuku
        const push = sp > 0.5 ? 1.12 + sp * 0.03 : 0;
        const fix = _w.subVectors(_v, b.position).setY(0);
        if (fix.length() > 0.7) fix.setLength(0.7);
        _u.copy(o.vel).multiplyScalar(push).addScaledVector(fix, 3.2);
        o.touch(b.position, sp > 5 ? 0.2 : 0.26);              // (IK: stopa bliższa piłce rzeczywiście jej dotyka)
        b.kick(_u.setY(0));
        this.touchT = sp > 5 ? 0.42 : 0.3;
        this.sfx.touch(o === this.user ? null : b.position, 0.6 + sp / 10);
      }
      // (zabezpieczenie: piłka daleko po zderzeniu, odbiciu — wtedy już nie przy nodze)
      if (flat(_u.subVectors(b.position, o.pos)) > 4) this.owner = null;
      return;
    }
    if (this.phase === 'kickoff' || this.phase === 'goal') return;
    if (!b.held && !this.restart && b.position.y > 1.25 && b.position.y < 2.7) this.aiHeaders();
    // wolna piłka: przejmuje najbliższy, kto jest przy niej
    if (b.held || b.position.y > 0.95 || (this.restart && !this.restart.taken)) return;
    // podanie po ziemi do partnera: na ostatnich metrach piłka dociągana pod nogę adresata (jak w FIFA), tylko gdy
    // i tak leci mniej więcej w jego stronę
    if (this.receiver && b.position.y < 0.4) {
      const r = this.receiver.p;
      _v.copy(r.pos).addScaledVector(r.forward, 0.35);
      const rel = _w.subVectors(_v, b.position).setY(0);
      const dist = rel.length(), sp = flat(b.vel);
      if (dist < 2.0 && dist > 0.2 && sp > 1.5 && rel.dot(_u.copy(b.vel).setY(0)) / (dist * sp) > 0.7) {
        rel.multiplyScalar(sp / dist);
        const k = 1 - Math.exp(-dt * 2.5);
        b.vel.x += (rel.x - b.vel.x) * k;
        b.vel.z += (rel.z - b.vel.z) * k;
      }
    }
    // zasięg przyjęcia: adresat podania i zawodnik bez rywala w pobliżu „przyklejają” piłkę z dalszej odległości
    // (minimalne minięcie się z piłką nie każe się cofać); w ścisku zostaje krótki zasięg
    let best: Player | null = null, bestScore = Infinity;
    for (const p of [...this.home.players, ...this.away.players]) {
      const br = this.brains.get(p)!;
      if (br.noTouch > 0 || br.down > 0 || (p.busy && p.acting !== 'SlideTackle')) continue;
      if (this.kickoffWait && this.teamOf(p) === this.kickoffWait) continue;
      // świeżo zagrana piłka (podanie, strzał): rywal przy zagrywającym jej nie „zbiera” z nogi — może ją co najwyżej
      // zablokować ciałem; przechwyt dopiero dalej na torze
      const kf = this.kickFrom;
      if (kf && this.teamOf(p) !== kf.team && flat(_w.subVectors(b.position, kf.at)) < 2.6) continue;
      _v.copy(p.pos).addScaledVector(p.forward, 0.35);
      const d = Math.min(Math.hypot(b.position.x - _v.x, b.position.z - _v.z), Math.hypot(b.position.x - p.pos.x, b.position.z - p.pos.z) + 0.1);
      if (d > 1.4) continue;
      const rival = this.nearestRival(p, b.position);
      const free = rival > 2.5;
      let reach = this.receiver?.p === p ? (free ? 1.15 : 0.95) : free ? 0.9 : REACH;
      // atakujący do 28 m od bramki rywala: dłuższa noga i pierwszeństwo przy wolnej piłce
      const t = this.teamOf(p);
      if (Math.hypot(b.position.x, b.position.z - t.attack * PITCH.halfL) < 28) reach *= 1.2;
      if (d < reach && d / reach < bestScore) { bestScore = d / reach; best = p; }
    }
    if (!best) return;
    const relSpeed = flat(_v.subVectors(b.vel, best.vel));
    const intended = this.receiver?.p === best;
    if (relSpeed > (intended ? 17 : 13) && Math.random() < (intended ? 0.3 : 0.55)) {
      // za mocna: odbija się od nogi
      b.vel.multiplyScalar(-0.35).add(best.vel).setY(1.5);
      this.lastTouch = best;
      this.brains.get(best)!.noTouch = 0.4;
      this.sfx.touch(best === this.user ? null : b.position, 1.2);
      return;
    }
    // spalony: piłkę przejmuje partner podającego, który w chwili podania był na pozycji spalonej
    if (this.offside && this.lastTouch === this.offside.passer && this.offside.set.has(best)) {
      this.callOffside(best);
      return;
    }
    // przyjęcie (kamera telewizyjna: sterowanie przechodzi na partnera, który przejął piłkę)
    if (this.lastTouch !== best) { this.note(`${this.who(best)} przejmuje`); this.commentary.name(this.who(best)); }
    if (isSideCam(this.fp.mode) && this.teamOf(best) === this.home) this.switchTo(best, true);
    this.receiver = null;
    this.owner = best;
    this.lastTouch = best;
    if (!best.busy) best.touch(b.position, 0.28);
    if (this.restart) this.restart.taken = true;
    // przyjęcie: piłka dostaje prędkość zawodnika i dotacza się do jego stopy (zamiast skręcać w miejscu)
    b.vel.copy(best.vel).multiplyScalar(0.8).addScaledVector(_w.copy(best.pos).addScaledVector(best.forward, 0.45).sub(b.position).setY(0), 2.2).setY(0);
    this.touchT = 0.15;
    this.sfx.touch(best === this.user ? null : b.position, 0.8);
    const br = this.brains.get(best)!;
    br.think = rnd(0.25, 0.7);
    br.guard = 0.6;
    if (best === this.user) this.fp.shake(0.04);
  }

  /**
   * główki AI: lecąca piłka na wysokości głowy przy zawodniku (bez gracza, bramkarzy, zajętych); obrońca na własnej
   * połowie wybija, pod bramką rywala strzał, w środku pola zgranie do partnera
   */
  private aiHeaders() {
    const b = this.ball.position;
    if (flat(this.ball.vel) < 3) return;
    let best: Player | null = null, bd = 1.15;
    for (const p of [...this.home.players, ...this.away.players]) {
      if (p === this.user || p === this.home.players[0] || p === this.away.players[0] || !p.root.visible || p.busy) continue;
      // (adresat podania górą przyjmuje piłkę, nie zgrywa jej dalej; wyjątek: pod bramką rywala)
      if (this.receiver?.p === p && Math.abs(p.pos.z - this.teamOf(p).attack * PITCH.halfL) > 20) continue;
      const br = this.brains.get(p)!;
      if (br.noTouch > 0 || br.down > 0) continue;
      // atakujący w polu karnym rywala wyskakuje do dośrodkowania (dłuższy zasięg); pojedynek z losem
      const inBox = Math.abs(b.x) < 20 && Math.abs(b.z - this.teamOf(p).attack * PITCH.halfL) < 16;
      const d = Math.hypot(b.x - p.pos.x, b.z - p.pos.z) + Math.abs(b.y - 1.8) * 0.5 - (inBox ? 0.55 : 0) + Math.random() * 0.25;
      if (d < bd) { bd = d; best = p; }
    }
    if (!best) return;
    const p = best, team = this.teamOf(p);
    // kierunek „celowania” AI: do przodu, w stronę bramki rywala, z odchyleniem od linii bocznej
    const aim = new THREE.Vector3(-b.x * 0.02, 0, team.attack).normalize();
    p.yaw = Math.atan2(-this.ball.vel.x, -this.ball.vel.z);       // twarzą do nadlatującej piłki
    p.perform('Header', {
      timeScale: 1.3, offset: Math.max(0, team.timing.header.t - 0.08), contact: team.timing.header.t,
      ik: { bone: 'head', target: () => this.ball.position }
    });
    this.brains.get(p)!.noTouch = 0.6;
    const kind = this.headerKind(p, 'auto');
    this.strike(p, this.headerVelocity(p, kind, aim), null, 0.4, kind === 'shot', kind === 'pass');
    if (kind === 'shot') this.headerShot = true;
    this.note(`${this.who(p)} główką${kind === 'shot' ? ' na bramkę' : ''}`);
    this.sfx.thud(b, 0.5);
  }

  /** odległość najbliższego rywala zawodnika `p` od punktu */
  private nearestRival(p: Player, at: THREE.Vector3) {
    let m = Infinity;
    for (const q of (this.teamOf(p) === this.home ? this.away : this.home).players) {
      if (!q.root.visible) continue;
      m = Math.min(m, Math.hypot(q.pos.x - at.x, q.pos.z - at.z));
    }
    return m;
  }

  private who(p: Player | null) {
    if (!p) return '-';
    return `${this.home.players.includes(p) ? 'L' : 'W'}${this.teamOf(p).shirtNo(p)}`;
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
          s.won = true;
          // (odebrana piłka zostaje przed wślizgującym: dogoni ją, wstając)
          if (this.owner && this.owner !== s.p) { this.brains.get(this.owner)!.noTouch = 1.2; this.owner = null; }
          b.kick(_w.copy(s.p.forward).multiplyScalar(2.2).add(new THREE.Vector3(rnd(-0.4, 0.4), 0, rnd(-0.4, 0.4))));
          this.lastTouch = s.p;
          this.brains.get(s.p)!.guard = 1.2;
          this.sfx.touch(null, 1);
          this.fp.shake(0.2);
        }
        for (const o of this.away.players) {
          if (this.brains.get(o)!.down > 0 || this.protectedTaker(o)) continue;
          if (Math.hypot(o.pos.x - _u.x, o.pos.z - _u.z) < 0.85) {
            const hadBall = this.owner === o;
            this.knockDown(o, _w.copy(s.p.forward).multiplyScalar(2), o.has('FallTackle') ? 'FallTackle' : 'Trip', 2.4);
            this.sfx.thud(null, 1);
            this.fp.shake(0.45);
            s.hit();
            this.foul(s.p, o, 'slide', !!s.won, hadBall);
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
        this.commentary.say('rozny', 0.6);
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

  /** nazwisko z koszulki dowolnego zawodnika */
  private nameOf(p: Player) {
    return this.teamOf(p).tag(p);
  }

  // ------------------------------------------------------------------ faule, kartki, rzut karny

  /**
   * faul `off` na `victim`: wślizg (czysty, gdy najpierw piłka i nie od tyłu), przepchnięcie, nieudany odbiór.
   * Kartki: wślizg od tyłu 90% czerwona, odebranie oczywistej szansy (ostatni obrońca, piłka u faulowanego,
   * blisko bramki) czerwona, zwykły wślizg czasem żółta (w pierwszych 15 minutach rzadziej), druga żółta = czerwona.
   * W polu karnym broniącego się: rzut karny.
   */
  private foul(off: Player, victim: Player, kind: 'slide' | 'shove' | 'tackle', wonBall: boolean, hadBall: boolean) {
    if (this.phase !== 'play' || this.cut || this.restart) return;
    const offTeam = this.teamOf(off), vicTeam = this.teamOf(victim);
    if (offTeam === vicTeam) return;
    const behind = off.forward.dot(victim.forward) > 0.72;
    if (kind === 'slide' && wonBall && !behind) return;
    // odebranie oczywistej sytuacji: nikt poza bramkarzem nie stoi między faulowanym a bramką
    const a = vicTeam.attack, vz = victim.pos.z * a;
    const goalDist = Math.hypot(victim.pos.x, PITCH.halfL - vz);
    const cover = offTeam.players.filter((q) => q !== off && q !== offTeam.players[0] && !this.sentOff.has(q) && q.pos.z * a > vz).length;
    const dogso = hadBall && goalDist < 32 && cover === 0;
    let card: 'yellow' | 'red' | null = null;
    const spot0 = victim.pos;
    const inBox0 = Math.abs(spot0.x) < 20.16 && spot0.z * offTeam.side > PITCH.halfL - 16.5;
    if (dogso) card = inBox0 && kind !== 'shove' ? 'yellow' : 'red';   // (w polu karnym próba gry piłką: karny i żółta)
    else if (kind === 'slide' && behind) card = Math.random() < 0.9 ? 'red' : 'yellow';
    else if (kind === 'slide') card = Math.random() < (this.clock < 15 * 60 ? 0.06 : 0.2) ? 'yellow' : null;
    else if (kind === 'shove') card = Math.random() < (behind ? 0.15 : 0.05) ? 'yellow' : null;
    else card = Math.random() < 0.06 ? 'yellow' : null;
    if (card === 'yellow') {
      const n = (this.yellows.get(off) ?? 0) + 1;
      this.yellows.set(off, n);
      if (n >= 2) card = 'red';
    }
    const spot = victim.pos.clone().setY(0);
    const inBox = Math.abs(spot.x) < 20.16 && spot.z * offTeam.side > PITCH.halfL - 16.5 && spot.z * offTeam.side < PITCH.halfL;
    this.note(`faul ${this.who(off)} na ${this.who(victim)} (${kind}${behind ? ', od tyłu' : ''}${dogso ? ', ostatni' : ''})${card ? ` → ${card}` : ''}${inBox ? ' karny' : ''}`);
    this.sfx.whistle(inBox ? 'long' : 'short');
    this.owner = null;
    this.offside = null;
    const restart = () => (inBox ? this.setPenalty(vicTeam) : this.setRestart('freekick', vicTeam, spot));
    if (card) this.startCard(off, victim, card, restart);
    else restart();
  }

  /** przerywnik z kartką: sędzia podbiega do winnego, pokazuje kartkę, winny się wścieka, koledzy dyskutują */
  private startCard(off: Player, victim: Player, card: 'yellow' | 'red', after: () => void) {
    this.cut = { t: 0, dur: card === 'red' ? 6.5 : 5, card, offender: off, after };
    this.setPhase('card');
    this.fp.control = false;
    const all = [...this.home.players, ...this.away.players];
    for (const p of all) { if (!p.busy) p.steer(new THREE.Vector3()); }
    const ref = this.refs.ref;
    const dir = _v.subVectors(ref.pos, off.pos).setY(0);
    if (dir.lengthSq() < 0.01) dir.set(1, 0, 0);
    dir.normalize();
    ref.cancel();
    ref.stop();
    ref.steering = false;
    ref.pos.copy(off.pos).addScaledVector(dir, 2.4);
    ref.yaw = yawTo(ref.pos, off.pos);
    ref.face(ref.yaw);
    ref.play('BreathingIdle', { fade: 0.1 });
    off.cancel();
    off.steering = false;
    off.stop();
    off.yaw = yawTo(off.pos, ref.pos);
    off.face(off.yaw);
    off.play('OffensiveIdle', { fade: 0.1 });
    // dwóch kolegów winnego z dyskusją
    const mates = this.teamOf(off).players.filter((q) => q !== off && q !== this.teamOf(off).players[0] && !this.sentOff.has(q))
      .sort((p1, p2) => p1.pos.distanceTo(off.pos) - p2.pos.distanceTo(off.pos)).slice(0, 2);
    mates.forEach((m, k) => {
      const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(k ? 1.6 : -1.6);
      m.moveTo([ref.pos.clone().addScaledVector(dir, -0.9).add(side)], 4, 'JogForward', () => {
        m.face(yawTo(m.pos, ref.pos));
        m.play(m.has('Arguing') ? 'Arguing' : 'OffensiveIdle');
      });
    });
    // kamera z boku, na wysokości oczu
    const mid = off.pos.clone().add(ref.pos).multiplyScalar(0.5);
    const perp = new THREE.Vector3(-dir.z, 0, dir.x);
    this.cine.pos.copy(mid).addScaledVector(perp, 4.6).addScaledVector(dir, -1.2).setY(1.55);
    this.cine.look.copy(mid).setY(1.35);
    this.cine.fov = 38;
    this.cine.on = true;
    this.user.hideHead(false);
    if (card === 'yellow') this.commentary.say('kartka', 0.8);
    this.hud.say(card === 'yellow' ? 'Żółta kartka' : 'Czerwona kartka', this.nameOf(off) + (card === 'red' && (this.yellows.get(off) ?? 0) >= 2 ? ' (druga żółta)' : ''), this.cut.dur - 0.5);
    this.hud.setHint('Enter / A — pomiń');
    void victim;
  }

  private updateCut(dt: number) {
    const c = this.cut;
    if (!c) return;
    const t0 = c.t;
    c.t += dt;
    const at = (s: number) => t0 < s && c.t >= s;
    if (at(0.9)) { this.refs.showCard(c.card ?? 'yellow', c.card === 'red' ? 3.2 : 2.6); this.sfx.whistle('short'); }
    if (at(1.4) && c.offender.has('Angry')) c.offender.perform('Angry', { timeScale: 1.1 });
    if (c.card === 'red' && at(4.2) && this.refs.ref.has('Pointing')) this.refs.ref.perform('Pointing');
    if (c.t >= c.dur) this.endCut();
  }

  private endCut() {
    const c = this.cut;
    if (!c) return;
    this.cut = null;
    this.cine.on = false;
    this.fp.refreshCamera();
    if (this.fp.mode === 'fp') this.user.hideHead(true);
    this.hud.setHint(null);
    if (c.card === 'red') this.sendOff(c.offender);
    this.fp.control = true;
    c.after();
  }

  /** czerwona kartka: zawodnik schodzi do tunelu, drużyna gra w osłabieniu */
  private sendOff(p: Player) {
    this.sentOff.add(p);
    this.teamOf(p).out.add(p);
    const br = this.brains.get(p)!;
    br.down = 1e9;
    br.noTouch = 1e9;
    if (this.owner === p) this.owner = null;
    if (p === this.user) {
      // gracz wyrzucony: sterowanie przechodzi na partnera najbliżej piłki
      const mates = this.home.players.filter((q) => q !== p && q !== this.home.players[0] && !this.sentOff.has(q));
      const next = mates.sort((a, b) => a.pos.distanceTo(this.ball.position) - b.pos.distanceTo(this.ball.position))[0];
      if (next) { this.switchTo(next); this.hud.say('Grasz dalej jako', this.nameOf(next), 2.5); }
    }
    p.cancel();
  }

  /**
   * wyrzuceni z boiska schodzą do tunelu i znikają; prowadzeni co klatkę (inne sceny — gol, kartka, przerwa —
   * zatrzymują wszystkich zawodników, wtedy zostawali przy linii)
   */
  private walkOff() {
    for (const p of this.sentOff) {
      if (!p.root.visible) continue;
      const door = _v.set(-43.6, 0, 0);
      const via = p.pos.x > -34 ? _w.set(-34.5, 0, THREE.MathUtils.clamp(p.pos.z, -6, 6)) : door;
      const d = _u.subVectors(via, p.pos).setY(0);
      if (via === door && d.length() < 0.6) { p.root.visible = false; continue; }
      p.accel = 6;
      p.steer(d.setLength(1.9), null);
    }
  }

  /** rzut karny dla `team`: piłka na 11. metrze, wszyscy poza polem karnym; ŁKS: strzela gracz */
  private setPenalty(team: Team) {
    const goalZ = -team.side * PITCH.halfL;
    const spot = new THREE.Vector3(0, 0, goalZ + team.side * 11);
    this.hud.say('Rzut karny!', team === this.home ? 'dla ŁKS — strzelasz' : 'dla Widzewa', 2.5);
    this.owner = null;
    this.ball.rest(spot);
    const opp = team === this.home ? this.away : this.home;
    let taker: Player;
    if (team === this.home) {
      taker = this.user;
    } else {
      taker = team.players.filter((q) => q !== team.players[0] && !this.sentOff.has(q))
        .sort((a, b) => a.pos.distanceTo(spot) - b.pos.distanceTo(spot))[0];
    }
    // poza polem karnym (łuk 9,15 m od jedenastki), bramkarz broniący na linii
    for (const p of [...team.players, ...opp.players]) {
      if (this.sentOff.has(p) || p === opp.players[0] || p === taker) continue;
      const inside = Math.abs(p.pos.x) < 21 && (p.pos.z - goalZ) * -Math.sign(goalZ) < 17.5;
      if (inside || p.pos.distanceTo(spot) < 9.5) {
        p.cancel();
        p.stop();
        p.pos.set(THREE.MathUtils.clamp(p.pos.x, -18, 18) + rnd(-2, 2), 0, goalZ + team.side * rnd(18.5, 23));
        p.vel.set(0, 0, 0);
      }
    }
    const gk = opp.players[0];
    gk.pos.set(0, 0, goalZ - team.side * 0.3);
    gk.yaw = opp.forwardYaw;
    taker.cancel();
    taker.stop();
    taker.pos.copy(spot).add(new THREE.Vector3(rnd(-0.3, 0.3), 0, team.side * 1.6));
    taker.yaw = yawTo(taker.pos, new THREE.Vector3(0, 0, goalZ));
    taker.vel.set(0, 0, 0);
    if (taker === this.user) {
      this.fp.yaw = taker.yaw - Math.PI;
      this.fp.pitch = -0.05;
    }
    this.restart = { type: 'penalty', team, spot, taker, taken: false };
    this.setPhase('dead');
  }

  /** w chwili podania: partnerzy bliżej linii bramkowej rywala niż piłka i przedostatni rywal, na jego połowie */
  private snapshotOffside(p: Player) {
    const team = this.teamOf(p), opp = team === this.home ? this.away : this.home;
    const a = team.attack;                                 // kierunek ataku wzdłuż z
    const depth = opp.players.filter((q) => q.root.visible).map((q) => q.pos.z * a).sort((x, y) => y - x);
    const second = depth[1] ?? 0;
    const ballD = this.ball.position.z * a;
    const set = new Set<Player>();
    for (const q of team.players) {
      if (q === p || !q.root.visible) continue;
      const d = q.pos.z * a;
      if (d > 0 && d > ballD + 0.3 && d > second + 0.3) set.add(q);
    }
    this.offside = set.size ? { team, set, passer: p, t: 4 } : null;
  }

  private callOffside(at: Player) {
    const team = this.teamOf(at), opp = team === this.home ? this.away : this.home;
    this.note(`spalony ${this.who(at)}`);
    this.refs.flag(at.pos.z, 3);
    this.offside = null;
    this.setRestart('freekick', opp, at.pos.clone().setY(0));
    this.hud.say('Spalony', `${team === this.home ? 'ŁKS' : 'Widzew'} — rzut wolny pośredni`, 2);
  }

  private setRestart(type: Restart, team: Team, spot: THREE.Vector3) {
    this.note(`${type} dla ${team === this.home ? 'ŁKS' : 'Widzewa'}`);
    this.sfx.whistle('short');
    const label = { throw: 'Aut', corner: 'Rzut rożny', goalkick: 'Rzut od bramki', freekick: 'Rzut wolny', penalty: 'Rzut karny' }[type];
    this.hud.say(label, team === this.home ? 'dla ŁKS' : 'dla Widzewa', 1.8);
    this.refs.flag(spot.z);
    this.offside = null;
    this.owner = null;
    this.ball.rest(spot.clone().setY(0));
    // wykonawca: najbliższy z drużyny (od bramki: bramkarz); rożny i rzut wolny ŁKS wykonuje gracz (jak w FIFA:
    // w kamerze telewizyjnej sterowanie przechodzi na najbliższego, w pozostałych sterowany zawodnik staje przy piłce)
    let taker: Player | null = null, bd = Infinity;
    const userTakes = team === this.home && (type === 'corner' || type === 'freekick');
    if (type === 'goalkick') taker = team.players[0];
    else for (const p of team.players) {
      if ((p === this.user && !userTakes) || p === team.players[0] || this.sentOff.has(p)) continue;
      const d = p.pos.distanceTo(spot);
      if (d < bd) { bd = d; taker = p; }
    }
    if (userTakes && taker) {
      if (isSideCam(this.fp.mode)) this.switchTo(taker);
      taker = this.user;
      // za piłką, przodem do boiska (rożny: w stronę pola karnego)
      const inward = new THREE.Vector3(-spot.x, 0, -spot.z * (type === 'corner' ? 0.85 : 1)).normalize();
      if (type === 'freekick') inward.set(0, 0, team.attack).lerp(_v.set(-spot.x, 0, -team.side * PITCH.halfL - spot.z).normalize(), 0.7).normalize();
      this.resetTaker(taker, spot.clone().addScaledVector(inward, -0.9).setY(0), Math.atan2(inward.x, inward.z));
      this.fp.yaw = taker.yaw - Math.PI;
      this.fp.pitch = -0.1;
      this.hud.say(label, 'dla ŁKS — wykonujesz: podanie, dośrodkowanie albo strzał', 2.5);
    }
    if (type === 'freekick' && taker && taker !== this.user) {
      // (wykonawca AI też od razu za piłką; ustawienie jak w takeRestart: przodem do środka boiska)
      const inward = new THREE.Vector3(-spot.x, 0, -spot.z).normalize();
      if (inward.lengthSq() < 0.5) inward.set(0, 0, team.attack);
      this.resetTaker(taker, spot.clone().addScaledVector(inward, -0.5), Math.atan2(inward.x, inward.z));
    }
    this.restart = { type, team, spot, taker, taken: false };
    this.fkOrder = null;
    this.cornerFor = type === 'corner' ? team : null;
    this.cornerT = 3;
    this.setPhase('dead');
  }

  private goal(side: number) {
    const scorers = this.home.side === side ? this.away : this.home;    // gol w bramce drużyny z tej połowy
    if (scorers === this.home) this.score[0]++; else this.score[1]++;
    this.note(`GOL ${this.score.join(':')} (${this.who(this.lastTouch)})`);
    this.sfx.whistle('long');
    const own = this.lastTouch && this.teamOf(this.lastTouch) !== scorers;
    const who = this.lastTouch ? `nr ${this.teamOf(this.lastTouch).shirtNo(this.lastTouch)}` : '';
    this.hud.say('GOL!', `${scorers === this.home ? 'ŁKS' : 'Widzew'} ${this.score[0]}:${this.score[1]}${own ? ' (samobójczy)' : who ? ` — ${who}` : ''}`, 4.5, true);
    if (scorers === this.home) this.fp.shake(0.5);
    // radość strzelców: szał, potem skakanie; druga trybuna milknie
    const fans: Side = scorers === this.home ? 'home' : 'away';
    this.crowdAudio.goal(fans);
    this.commentary.say('gol', 1, true);
    // po okrzyku: dla ŁKS „nowym liderem jest Łódzki Klub Sportowy”, dla Widzewa „tak jest!”
    const scorersHome = this.home.side !== side;
    setTimeout(() => { if (this.active && this.phase === 'goal') this.commentary.say(scorersHome ? 'gollks' : 'golwid', 0.8, true); }, 2300);
    // race po golu (losowo), flagi, stroboskopy; czasem raca w sektor rywala
    if (fans === 'home') {
      this.tifo.flags(40);
      this.tifo.strobe(25);
      if (Math.random() < 0.6) this.tifo.pyro('galera', 6 + Math.floor(Math.random() * 6));
      if (Math.random() < 0.3) this.tifo.throwFlare(true);
    } else {
      if (Math.random() < 0.7) this.tifo.pyro('guest', 4 + Math.floor(Math.random() * 4));
      if (Math.random() < 0.35) this.tifo.throwFlare(false);
    }
    this.cheer(fans, 'Excited', 9, 'Jump');
    this.mood[fans].then = 'Jump';
    setTimeout(() => this.active && this.cheer(fans, 'Jump', 8), 9000);
    this.cheer(fans === 'home' ? 'away' : 'home', 'Idle', 0.1);
    this.owner = null;
    this.setPhase('goal');
    this.fp.control = false;
    this.goalEnd = this.ball.position.z;
    // cieszynka: strzelec biegnie do chorągiewki przy kibicach, koledzy za nim; reszta tam, gdzie stała
    const scorer = this.lastTouch && this.teamOf(this.lastTouch) === scorers && !this.sentOff.has(this.lastTouch) ? this.lastTouch : scorers.players[10];
    const corner = new THREE.Vector3(Math.sign(scorer.pos.x || 1) * 31, 0, Math.sign(this.goalEnd) * 49);
    scorer.cancel();
    scorer.moveTo([corner], 6, 'Sprint', () => {
      scorer.face(Math.sign(scorer.pos.x) > 0 ? -Math.PI / 2 : Math.PI / 2);
      scorer.perform(scorer.has('FistPump') ? 'FistPump' : 'Celebrate', { timeScale: 1 });
    });
    for (const p of scorers.players) {
      if (p === scorer || p === scorers.players[0] || this.sentOff.has(p)) continue;
      p.cancel();
      if (p.pos.distanceTo(corner) < 40) {
        const off = new THREE.Vector3(rnd(-2.5, 2.5), 0, rnd(-2.5, 2.5));
        p.moveTo([corner.clone().add(off).multiplyScalar(0.96)], rnd(4.5, 6), 'MediumRun', () => {
          p.face(yawTo(p.pos, scorer.pos));
          p.perform(Math.random() < 0.5 && p.has('FistPump') ? 'FistPump' : 'Celebrate', { timeScale: rnd(0.9, 1.2), until: 4 });
        });
      } else if (Math.random() < 0.7) p.perform('Celebrate', { timeScale: rnd(0.9, 1.2), until: 4.5 });
    }
    for (const p of (scorers === this.home ? this.away : this.home).players) {
      p.steer(new THREE.Vector3());
      p.idleClip = 'BreathingIdle';
    }
    this.kickoffTeam = scorers === this.home ? this.away : this.home;
  }

  // ------------------------------------------------------------------ powtórka

  private goalEnd = 0;
  /** nagranie ostatnich ~9 s gry: położenia, animacje, piłka (30 klatek/s) */
  private tape: { t: number; ball: number[]; e: [number, number, number, boolean, [string, number, number][]][] }[] = [];
  private tapeTime = 0;
  private tapeAcc = 0;
  private replayT = 0;
  private readonly tmpV = new THREE.Vector3();
  private readonly tmpQ = new THREE.Quaternion();

  private actors() { return [...this.home.players, ...this.away.players, ...(this.refs.ref ? this.refs.all : [])]; }

  private record(dt: number) {
    this.tapeAcc += dt;
    this.tapeTime += dt;
    if (this.tapeAcc < 1 / 30) return;
    this.tapeAcc %= 1 / 30;
    const b = this.ball.mesh;
    this.tape.push({
      t: this.tapeTime,
      ball: [b.position.x, b.position.y, b.position.z, b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w],
      e: this.actors().map((p) => [p.pos.x, p.pos.z, p.yaw, p.root.visible, p.snapshot()])
    });
    while (this.tape.length && this.tapeTime - this.tape[0].t > 9) this.tape.shift();
  }

  /** po cieszynce: ostatnie sekundy przed golem w zwolnieniu, kamera nisko przy piłce */
  private startReplay() {
    if (this.tape.length < 30) { void this.afterGoal(); return; }
    this.setPhase('replay');
    this.replayT = this.tape[Math.max(0, this.tape.length - Math.round(30 * 6.5))].t;
    this.user.hideHead(false);
    this.cine.on = true;
    this.cine.fov = 34;
    const b0 = this.tape[0].ball;
    this.cine.pos.set(b0[0] - 11, 2.6, b0[2] - Math.sign(this.goalEnd) * 7);
    this.cine.look.set(b0[0], b0[1], b0[2]);
    this.hud.say('POWTÓRKA', '', 30);
    this.hud.setHint('Enter / A — pomiń');
  }

  private updateReplay(dt: number) {
    const last = this.tape[this.tape.length - 1];
    // zwolnienie; ostatnie 2 s przed golem jeszcze wolniej
    this.replayT += dt * (last.t - this.replayT < 2 ? 0.35 : 0.6);
    if (this.replayT >= last.t + 0.6) { this.endReplay(); return; }
    // taśma ma 30 klatek/s, zwolnienie do 0,35: między klatkami interpolacja (położenie, obrót, piłka, czasy
    // klipów), inaczej każda klatka taśmy wisi kilka klatek ekranu
    let i = this.tape.findIndex((fr) => fr.t >= this.replayT);
    if (i < 0) i = this.tape.length - 1;
    const B = this.tape[i], A = this.tape[Math.max(0, i - 1)];
    const k = B.t > A.t ? THREE.MathUtils.clamp((this.replayT - A.t) / (B.t - A.t), 0, 1) : 1;
    const b = this.ball.mesh;
    b.position.set(A.ball[0], A.ball[1], A.ball[2]).lerp(this.tmpV.set(B.ball[0], B.ball[1], B.ball[2]), k);
    b.quaternion.set(A.ball[3], A.ball[4], A.ball[5], A.ball[6]).slerp(this.tmpQ.set(B.ball[3], B.ball[4], B.ball[5], B.ball[6]), k);
    this.actors().forEach((p, n) => {
      const ea = A.e[n], eb = B.e[n];
      if (!ea || !eb) return;
      p.pos.set(ea[0] + (eb[0] - ea[0]) * k, 0, ea[1] + (eb[1] - ea[1]) * k);
      p.yaw = ea[2] + Math.atan2(Math.sin(eb[2] - ea[2]), Math.cos(eb[2] - ea[2])) * k;
      p.root.rotation.y = p.yaw;
      p.root.visible = k < 0.5 ? ea[3] : eb[3];
      p.restore(blendSnap(ea[4], eb[4], k, B.t - A.t));
    });
    // kamera z boku i nisko, za piłką
    const want = b.position.clone().add(new THREE.Vector3(-11, 2.6, -Math.sign(this.goalEnd) * 7));
    this.cine.pos.lerp(want, 1 - Math.exp(-dt * 2.5));
    this.cine.look.lerp(b.position, 1 - Math.exp(-dt * 6));
  }

  private endReplay() {
    this.cine.on = false;
    this.fp.refreshCamera();
    if (this.fp.mode === 'fp') this.user.hideHead(true);
    this.hud.say('', '', 0.01);
    this.hud.setHint(null);
    this.tape = [];
    for (const p of this.actors()) p.resume();
    void this.afterGoal();
  }

  /** Enter / A: pominięcie cieszynki z powtórką, przerywnika z kartką */
  private skipScene() {
    if (this.phase === 'goal') void this.afterGoal();
    else if (this.phase === 'replay') this.endReplay();
    else if (this.phase === 'card') this.endCut();
  }

  private async afterGoal() {
    if (this.phase === 'positions') return;
    this.setPhase('positions');
    for (const p of this.actors()) { if (!this.sentOff.has(p)) p.root.visible = true; }
    const session = this.session;
    this.ball.mesh.visible = false;
    for (const p of [...this.home.players, ...this.away.players]) p.idleClip = 'OffensiveIdle';
    this.refs.place(false);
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
    this.refs.place(false);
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
    if (this.cornerFor && !this.restart) { this.cornerT -= dt; if (this.cornerT <= 0 || this.owner) this.cornerFor = null; }
    const ballP = this.ball.position;
    // gdzie biec do piłki: po ziemi 0,35 s przed nią; górna piłka — miejsce, gdzie spadnie na wysokość głowy
    const predict = ballP.y > 1.2 && !this.owner && !this.ball.held ? this.landing(1.8) : ballP.clone().addScaledVector(this.ball.vel, 0.35).setY(0);
    for (const team of [this.home, this.away]) {
      const opp = team === this.home ? this.away : this.home;
      const ownGoal = new THREE.Vector3(0, 0, team.side * PITCH.halfL);
      const ownerTeam = this.owner ? this.teamOf(this.owner) : null;
      const attacking = ownerTeam === team;
      // pressing: najbliższy do piłki (gracz liczy się w ŁKS — wtedy AI ŁKS nie goni); poziom drużyny (←/→):
      // niski — doskok dopiero bliżej własnej bramki, blok cofnięty; średni; wysoki — dwóch doskakuje na całym
      // boisku, trzeci odcina najbliższego partnera rywala, blok wysoko
      const press = this.press[team === this.home ? 0 : 1];
      const ballToOwn = ballP.distanceTo(ownGoal);
      let chaser: Player | null = null, cd = Infinity, second: Player | null = null, sd = Infinity;
      const passing = this.receiver && this.teamOf(this.receiver.p) === team;
      const waiting = this.kickoffWait === team;
      if (!attacking && !passing && !(this.restart && !this.restart.taken) && !this.keeperHold && !waiting) {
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
        br.guard = Math.max(0, br.guard - dt);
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
        const pressing = p === chaser ? (press > 0 || ballToOwn < 50) : p === second && (press === 2 || (press === 1 ? ballToOwn < 52 : ballToOwn < 30));
        if (pressing) {
          target = predict.clone();
          speed = (p === chaser ? 6.4 : 5) * (press === 2 ? 1.08 : press === 0 ? 0.85 : 1);
          // drugi przy wysokim pressingu nie biegnie w to samo miejsce: odcina podanie do tyłu (między piłką a bramką rywala)
          if (p === second && press === 2 && this.owner) target.addScaledVector(_w.set(0, 0, team.attack), 3.5);
          // odbiór: blisko rywala z piłką
          if (this.owner && this.teamOf(this.owner) === opp && p.pos.distanceTo(this.owner.pos) < 1.4 && br.tackle <= 0) {
            br.tackle = rnd(0.5, 0.9);
            this.tryTackle(p, this.owner);
          } else if (this.owner && this.teamOf(this.owner) === opp && cd > 1.8 && cd < 3 && flat(p.vel) > 4.5 && br.tackle <= 0 && Math.random() < 0.02) {
            br.tackle = 2;
            this.aiSlide(p);
            return;
          }
        } else if (this.cornerFor && i >= 1 && this.cornerSpot(team, i)) {
          // rzut rożny: atakujący wbiegają w pole karne, broniący kryją strefę przed bramką
          target = this.cornerSpot(team, i)!;
          const d = flat(_v.subVectors(target, p.pos));
          speed = d > 3 ? 5.6 : d * 1.6;
        } else if (this.restart && !this.restart.taken && this.restart.team === team && this.restart.type === 'freekick' && this.freekickSpot(team, p)) {
          // rzut wolny własnej drużyny: pod polem karnym rywala wbiegają w pole karne, a jeden partner wychodzi do krótkiego
          // podania; dalej od bramki dwóch najbliższych pokazuje się do gry
          target = this.freekickSpot(team, p)!;
          const d = flat(_v.subVectors(target, p.pos));
          speed = d > 3 ? 5.6 : d * 1.6;
        } else if (this.restart && !this.restart.taken && this.restart.team !== team && p.pos.distanceTo(this.restart.spot) < (this.restart.type === 'freekick' ? 9.15 : 5)) {
          // (rywale odchodzą od wykonawcy stałego fragmentu; przy rzucie wolnym na 9,15 m)
          const r = this.restart.type === 'freekick' ? 9.6 : 5.5;
          target = this.restart.spot.clone().add(_v.subVectors(p.pos, this.restart.spot).setY(0).setLength(r));
          speed = 4.5;
        } else {
          target = shift;
          // obrońcy i pomocnicy przy ataku rywala: między najbliższym rywalem a bramką
          if (!attacking && press === 2 && this.owner && this.teamOf(this.owner) === opp && i >= 5) {
            // wysoki pressing: pomocnicy i napastnicy kryją bliżej (krótszy dystans do rywala)
            let mark: Player | null = null, md = 12;
            for (const o of opp.players) { if (o === this.owner) continue; const d = o.pos.distanceTo(shift); if (d < md) { md = d; mark = o; } }
            if (mark) target = mark.pos.clone().lerp(ownGoal, 0.06).lerp(shift, 0.15);
          } else if (attacking && i >= 5 && this.boxRun(team, i)) {
            // atak skrzydłem w tercji rywala: wbiegnięcia w pole karne pod dośrodkowanie
            target = this.boxRun(team, i)!;
          } else if (!attacking) {
            let mark: Player | null = null, md = 9;
            for (const o of opp.players) { const d = o.pos.distanceTo(shift); if (d < md) { md = d; mark = o; } }
            if (mark) target = mark.pos.clone().lerp(ownGoal, 0.12).lerp(shift, 0.4);
          }
          const d = flat(_v.subVectors(target, p.pos));
          // (w ataku szybciej do przodu: podłączenie do akcji)
          speed = attacking ? (d > 4 ? 6.3 : d * 1.5) : d > 10 ? 5.8 : d > 3 ? 3.6 : d * 1.1;
        }
        // bramkarz rywali z piłką w rękach: nikt nie podbiega bliżej niż 6 m
        const kh = this.keeperHold;
        if (kh && this.teamOf(kh) !== team && target.distanceTo(kh.pos) < 6) target.copy(kh.pos).add(_w.subVectors(target, kh.pos).setY(0).setLength(6));
        // rozpoczęcie: drużyna rozpoczynająca stoi na swoich miejscach (partner na kole czeka na podanie), rywale na
        // własnej połowie i poza kołem środkowym, aż piłka ruszy
        if (this.kickoffWait && !waiting) target.copy(p.pos);
        if (waiting) {
          if (target.z * team.side < 0.6) target.z = team.side * 0.6;
          const r = Math.hypot(target.x, target.z);
          if (r < 9.8) target.multiplyScalar(9.8 / Math.max(r, 0.1)).setY(0);
          if (r < 0.1) target.set(0, 0, team.side * 9.8);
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

  /** rzut rożny w toku (od gwizdka do ok. 3 s po dośrodkowaniu): drużyna wykonująca */
  private cornerFor: Team | null = null;
  private cornerT = 0;

  private fkOrder: Player[] | null = null;
  /** rzut wolny drużyny `team`: dokąd biegnie partner `p` (null: zostaje w ustawieniu) */
  private freekickSpot(team: Team, p: Player) {
    const r = this.restart!;
    if (p === r.taker || p === team.players[0] || this.sentOff.has(p)) return null;
    const goalZ = team.attack * PITCH.halfL, inward = -team.attack;
    const toGoal = Math.hypot(r.spot.x, r.spot.z - goalZ);
    // (kolejność partnerów ustalona przy gwizdku: kto bliżej piłki, ten wychodzi do krótkiego podania)
    this.fkOrder ??= team.players.filter((q) => q !== r.taker && q !== team.players[0] && !this.sentOff.has(q))
      .sort((a, b) => a.pos.distanceTo(r.spot) - b.pos.distanceTo(r.spot));
    const k = this.fkOrder.indexOf(p);
    // krótkie opcje: obok wykonawcy, w bok od linii piłka–bramka (pierwsza po stronie środka boiska)
    const side = Math.sign(-r.spot.x || 1);
    const short = (n: number) => r.spot.clone().add(new THREE.Vector3(side * (n ? -1 : 1) * 8, 0, inward * (n ? 4 : 2)));
    if (toGoal < 38) {
      if (k === 0) return short(0);
      const i = team.players.indexOf(p);
      if (i < 5) return null;
      const slots = [[-4, 7], [2, 6], [5, 10], [-1, 12], [3, 14], [-6, 11]];
      const [x, d] = slots[(i - 5) % slots.length];
      return new THREE.Vector3(x, 0, goalZ + inward * d);
    }
    return k < 2 ? short(k).add(new THREE.Vector3(0, 0, team.attack * 3)) : null;
  }

  /** miejsce w polu karnym przy rożnym: atakujący (bez wykonawcy) na 6–13 m, broniący na 4–8 m, reszta zostaje */
  private cornerSpot(team: Team, i: number) {
    const att = this.cornerFor!;
    const goalZ = att.attack * PITCH.halfL, inward = -att.attack;
    if (team === att) {
      if (i < 5 || this.restart?.taker === team.players[i]) return null;
      const slots = [[-4, 7], [1, 6], [5, 9], [-1, 12], [3, 13.5], [-6, 11]];
      const [x, d] = slots[(i - 5) % slots.length];
      return new THREE.Vector3(x, 0, goalZ + inward * d);
    }
    if (i > 8) return null;
    const slots = [[-3, 4], [0, 5], [3, 4], [-5, 7], [-1, 8], [2, 8], [5, 7], [0, 11]];
    const [x, d] = slots[(i - 1) % slots.length];
    return new THREE.Vector3(x, 0, goalZ + inward * d);
  }

  /**
   * piłka na skrzydle w tercji rywala (z boku pola karnego, do 38 m od bramki): napastnicy w pole karne na bliższy
   * i dalszy słupek, skrzydłowy z drugiej strony na dalszy, środkowy pomocnik na 11.–14. metr; null: zwykła pozycja
   */
  private boxRun(team: Team, i: number) {
    const b = this.ball.position;
    const goalZ = team.attack * PITCH.halfL, inward = -team.attack;
    if (Math.abs(b.x) < 12 || Math.abs(b.z - goalZ) > 38) return null;
    const near = Math.sign(b.x);
    const h = team.home(i);
    if (i === 9) return new THREE.Vector3(near * 2.5, 0, goalZ + inward * 6);
    if (i === 10) return new THREE.Vector3(-near * 3, 0, goalZ + inward * 8.5);
    if (Math.sign(h.x) === -near && Math.abs(h.x) > 15) return new THREE.Vector3(-near * 8, 0, goalZ + inward * 11);   // skrzydłowy z drugiej strony
    if (i === 6 || i === 7) return Math.sign(h.x) === near ? null : new THREE.Vector3(-near * 1, 0, goalZ + inward * 13);
    return null;
  }

  /** dośrodkowanie zawodnika `p`: cel (głowa najlepiej ustawionego partnera w polu karnym) i prędkość */
  private crossTo(p: Player, from: THREE.Vector3, driven: boolean) {
    const team = this.teamOf(p);
    const goalZ = team.attack * PITCH.halfL;
    let to: THREE.Vector3 | null = null, best = -Infinity;
    for (const q of team.players) {
      if (q === p || q === team.players[0] || this.sentOff.has(q)) continue;
      const dz = (goalZ - q.pos.z) * team.attack;
      if (dz < 3 || dz > 17 || Math.abs(q.pos.x) > 13) continue;
      let free = 9;
      for (const o of (team === this.home ? this.away : this.home).players) free = Math.min(free, o.pos.distanceTo(q.pos));
      const sc = free - Math.abs(dz - 8) * 0.2 + Math.random() * 1.5;
      if (sc > best) { best = sc; to = q.pos.clone().addScaledVector(q.vel, 0.9); }
    }
    to ??= new THREE.Vector3(rnd(-4, 4), 0, goalZ - team.attack * rnd(6, 11));
    to.y = 1.75;
    const v = driven ? aimVelocity(from, to, rnd(22, 25), 1.75) : aimVelocity(from, to, rnd(16, 19), 1.75);
    return { to, v };
  }

  /** AI: dośrodkowanie ze skrzydła */
  private aiCross(p: Player) {
    const team = this.teamOf(p);
    const c = team.timing.kick.SoccerPass;
    p.yaw = yawTo(p.pos, new THREE.Vector3(0, 0, team.attack * (PITCH.halfL - 8)));
    p.perform('SoccerPass', {
      timeScale: 1.5, contact: c.t, ik: this.kickIk(p, 'SoccerPass'),
      onContact: () => {
        if (this.owner !== p) return;
        const { v } = this.crossTo(p, this.ball.position.clone(), Math.random() < 0.4);
        this.strike(p, v, null, 0.6);
        this.note(`${this.who(p)} dośrodkowuje`);
      }
    });
  }

  /** pozycja w ustawieniu przesunięta za piłką (blok drużyny), przy ataku wyżej; w obronie wysokość bloku z pressingu */
  private shifted(team: Team, i: number, attacking: boolean) {
    const h = team.home(i), b = this.ball.position;
    // w ataku drużyna idzie wyżej: napastnicy na linię obrony rywala, pomocnicy podłączają się, boczni obrońcy
    // dobiegają skrzydłem (wyżej przy wyższym pressingu); w obronie wysokość bloku z pressingu
    const pr = this.press[team === this.home ? 0 : 1];
    const wide = Math.abs(h.x) > 15;
    const push = attacking ? (i >= 9 ? 20 : i >= 5 ? (wide ? 15 : 12) : wide ? 9 + pr * 2 : 4) + pr * 2 : (pr - 1) * 7;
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
      // skrzydło w tercji rywala: dośrodkowanie (częściej bliżej linii końcowej)
      const goalLine = Math.abs(goal.z - p.pos.z);
      if (Math.abs(p.pos.x) > 14 && goalLine < 34 && Math.random() < (goalLine < 18 ? 0.75 : 0.35)) { this.aiCross(p); return; }
      const pressure = press < 2.8;
      if (pressure || Math.random() < 0.3) {
        const to = this.bestPass(p, team, opp);
        if (to) { this.aiPass(p, to); return; }
      }
    }
    const dir = toGoal.clone().add(avoid.multiplyScalar(0.8)).normalize();
    // skrzydłowy w tercji rywala biegnie wzdłuż linii bocznej do linii końcowej (pod dośrodkowanie)
    if (Math.abs(p.pos.x) > 14 && dist < 40) dir.set(0, 0, -team.side).add(avoid.multiplyScalar(0.3)).normalize();
    // (przy linii bocznej skręt do środka)
    else if (Math.abs(p.pos.x) > PITCH.halfW - 4) dir.x -= Math.sign(p.pos.x) * 0.8;
    dir.normalize();
    p.accel = 8;
    p.steer(dir.multiplyScalar(press < 3 ? 5.4 : 4.8));
  }

  private bestPass(p: Player, team: Team, opp: Team): Player | null {
    let best: Player | null = null, bs = -Infinity;
    for (const t of team.players) {
      if (t === p || t === team.players[0] || this.sentOff.has(t)) continue;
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
      timeScale: 1.5, contact: c.t, ik: this.kickIk(p, 'SoccerPass'),
      onContact: () => {
        if (this.owner !== p) { this.note(`${this.who(p)} podanie bez piłki (owner ${this.who(this.owner)})`); return; }
        const lead = to.pos.clone().addScaledVector(to.vel, p.pos.distanceTo(to.pos) / 13);
        const d = lead.distanceTo(this.ball.position);
        const v = d > 28 ? aimVelocity(this.ball.position, lead, 17, 0.4) : this.groundPass(this.ball.position, lead);
        this.strike(p, v, null, 0.3, false, true);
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
      timeScale: 1.3, travel: Math.min(flat(p.vel), 3), contact: c.t, ik: this.kickIk(p, 'ShotRun'),
      onContact: () => {
        if (this.owner !== p) return;
        const v = aimVelocity(this.ball.position, target, speed, y);
        v.x += rnd(-1.5, 1.5);
        v.y += rnd(-0.8, 0.8);
        this.strike(p, v, new THREE.Vector3(0, rnd(-5, 5), 0), 0.9, true);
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
          // (w trakcie zamachu piłka już odchodzi: wślizg zwykle spóźniony, faul)
          const fair = Math.random() < (['SoccerPass', 'ShotRun', 'ShotPower'].includes(o.acting) ? 0.12 : 0.6);
          if (this.protectedTaker(o)) return;
          if (fair) {
            this.owner = null;
            this.ball.kick(p.forward.multiplyScalar(2.2));
            this.lastTouch = p;
            this.brains.get(p)!.guard = 1.2;
          }
          this.knockDown(o, p.forward.multiplyScalar(1.5), o.has('FallTackle') ? 'FallTackle' : 'Trip', 2.4);
          this.sfx.slide(o === this.user ? null : o.pos);
          this.foul(p, o, 'slide', fair, true);
        }
      }
    });
    this.sfx.slide(p.pos);
  }

  private tryTackle(p: Player, o: Player, skill = 1) {
    // (świeżo przejęta piłka, wykonawca stałego fragmentu: bez odbioru)
    if (this.brains.get(o)!.guard > 0 || this.protectedTaker(o)) return;
    const front = o.forward.dot(_v.subVectors(p.pos, o.pos).setY(0).normalize()) > 0.2;
    // (od tyłu i za uciekającym trudniej; gracza po zwodzie też; gracz osłaniający piłkę plecami — dużo trudniej)
    const away = flat(o.vel) > 4 && !front;
    // osłona (LT): stojąc odebrać prawie się nie da, w ruchu trudniej; od przodu też trudniej (piłka za ciałem)
    const shield = o === this.user && this.shielding ? (flat(o.vel) < 1.5 ? 0.1 : 0.35) * (front ? 1.5 : 1) : 1;
    // zamach do podania / strzału już trwa: noga przy piłce, odebrać prawie się nie da (co najwyżej blok po uderzeniu)
    const kicking = ['SoccerPass', 'ShotRun', 'ShotPower', 'GkDropKick'].includes(o.acting) ? 0.12 : 1;
    const chance = (front ? 0.32 : away ? 0.1 : 0.18) * (o === this.user ? 0.7 : 1) * shield * skill * kicking;
    if (Math.random() > chance) {
      // (nieudany odbiór czasem kończy się faulem: podcięcie od tyłu, trzymanie)
      if (Math.random() < 0.04) {
        this.knockDown(o, _v.subVectors(o.pos, p.pos).setY(0).setLength(1.5), 'Trip', 1.8);
        this.foul(p, o, 'tackle', false, true);
      }
      return;
    }
    this.note(`${this.who(p)} odbiera ${this.who(o)}`);
    this.commentary.name(this.who(p));
    if (isSideCam(this.fp.mode) && this.teamOf(p) === this.home) this.switchTo(p);
    // odbiór: piłka do odbierającego; gracz traci ją z zachwianiem
    this.owner = p;
    this.lastTouch = p;
    const victim = this.brains.get(o)!;
    victim.noTouch = 0.9;
    victim.tackle = 1.6;
    this.brains.get(p)!.think = rnd(0.3, 0.6);
    this.brains.get(p)!.guard = 1.0;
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
    if (this.restart && !this.restart.taken) {
      // (stały fragment, rzut karny: na linii bramkowej)
      _v.set(0, 0, team.side * (PITCH.halfL - 0.3)).sub(gk.pos).setY(0);
      gk.steer(_v.lengthSq() > 0.04 ? _v.setLength(Math.min(3, _v.length() * 2)) : _v.set(0, 0, 0), team.forwardYaw);
      if (this.restart.type !== 'penalty') return;
    }
    if (this.owner === gk) {
      // przy nodze (np. po podaniu do tyłu): wybicie
      this.keeperKick(gk, team, opp);
      return;
    }
    // wyjście do napastnika (gracz trzyma Y / R): bramkarz ŁKS szarżuje na rywala z piłką pod bramką
    const att = this.owner;
    const br = this.brains.get(gk)!;
    if (team === this.home && this.fp.intent.rush && att && this.teamOf(att) === opp && br.tackle <= 0
      && Math.hypot(att.pos.x, att.pos.z - team.side * PITCH.halfL) < 32) {
      const d = att.pos.distanceTo(gk.pos);
      _v.subVectors(att.pos, gk.pos).setY(0);
      gk.accel = 14;
      gk.steer(_v.setLength(6.8), yawTo(gk.pos, att.pos));
      if (d < 1.4) this.keeperSmother(gk, att, team);
      return;
    }
    // podanie od partnera (też mocne): przyjęcie nogą jak zwykłe podanie — bez parady i chwytu (przepis o podaniu do
    // bramkarza); piłkę przejmuje kod przyjęcia, a w kamerze z boku sterowanie przechodzi na bramkarza
    const lt = this.lastTouch;
    const backPass = !!lt && lt !== gk && this.teamOf(lt) === team && !this.owner && !this.ball.held;
    const toGk = _w.subVectors(gk.pos, b.position).setY(0);
    const coming = this.receiver?.p === gk || (flat(this.ball.vel) > 1.5 && toGk.length() < 35 && toGk.dot(_u.copy(this.ball.vel).setY(0)) > 0.8 * toGk.length() * flat(this.ball.vel));
    // (rykoszet od obrońcy mocno w światło bramki: to już nie podanie — bramkarz broni)
    const bvz = this.ball.vel.z, tLine = Math.abs(bvz) > 0.5 ? (team.side * PITCH.halfL - b.position.z) / bvz : -1;
    const intoGoal = flat(this.ball.vel) > 12 && tLine > 0 && Math.abs(b.position.x + this.ball.vel.x * tLine) < GOAL.half + 0.5;
    if (backPass && coming && !intoGoal && !(this.restart && !this.restart.taken)) {
      const bv = this.ball.vel;
      const t = Math.abs(bv.z) > 0.5 ? THREE.MathUtils.clamp((gk.pos.z - b.position.z) / bv.z, 0, 1.2) : 0;
      _v.set(b.position.x + bv.x * t * 0.8, 0, b.position.z + bv.z * t * 0.8).sub(gk.pos).setY(0);
      gk.accel = 12;
      gk.steer(_v.lengthSq() > 0.04 ? _v.setLength(Math.min(5, _v.length() * 2.5)) : _v.set(0, 0, 0), yawTo(gk.pos, b.position));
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
    if (inBox && !this.owner && !backPass && b.position.distanceTo(gk.pos.clone().setY(0.5)) < 1.0 && b.position.y < 2.2) this.keeperCatch(gk);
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
        // strzał z daleka: bramkarz widzi piłkę dłużej, sięga dalej i pewniej (z 40 m ok. +0,3)
        const long = THREE.MathUtils.clamp((this.shotDist - 22) / 20, 0, 1);
        const head = this.headerShot && this.shotDist < 16 ? 0.35 : 0;
        const save = !late && d < 0.55 + 0.35 * long && Math.random() < THREE.MathUtils.clamp(1.35 - speed / 45 - d * 0.8 - (k > 0.85 ? 0.1 : 0) + 0.35 * long - head, 0.2, 0.97);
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
          this.commentary.say('pudlo', 0.6);
        }
      }
    });
  }

  /** bramkarz przy napastniku: wybiera piłkę spod nóg, fauluje (karny) albo mija się z nią i leży */
  private keeperSmother(gk: Player, att: Player, team: Team) {
    const br = this.brains.get(gk)!;
    br.tackle = 2.5;
    const dx = (att.pos.x - gk.pos.x) * -team.side;
    const clip = dx > 0 ? 'GkDiveRight' : 'GkDiveLeft';
    const r = Math.random();
    // (osłona i zwód napastnika utrudniają; z boku łatwiej)
    const claim = 0.55 * (this.shielding && att === this.user ? 0.6 : 1);
    if (r < claim) {
      this.owner = null;
      this.brains.get(att)!.noTouch = 1;
      gk.perform('GkCatchLow', { timeScale: 1.5 });
      this.keeperCatch(gk);
      this.note(`${this.who(gk)} wybiera piłkę spod nóg ${this.who(att)}`);
    } else if (r < claim + 0.2) {
      gk.perform(clip, { timeScale: 1.3 });
      this.knockDown(att, _v.subVectors(att.pos, gk.pos).setY(0).setLength(1.5), att.has('FallTackle') ? 'FallTackle' : 'Trip', 2);
      this.foul(gk, att, 'tackle', false, true);
    } else {
      // minął się z piłką: leży, napastnik ma wolną drogę
      gk.perform(clip, { timeScale: 1.2 });
      br.down = 1.6;
      this.note(`${this.who(gk)} mija się z piłką`);
    }
  }

  private keeperCatch(gk: Player) {
    this.owner = null;
    this.keeperHold = gk;
    this.holdT = 0;
    this.lastTouch = gk;
    this.ball.hold(() => gk.bone('handL', new THREE.Vector3()).add(gk.bone('handR', new THREE.Vector3())).multiplyScalar(0.5).addScaledVector(gk.forward, 0.12));
    this.sfx.touch(this.ball.position, 1);
    if (gk.has('GkHoldIdle')) gk.idleClip = 'GkHoldIdle';
    this.commentary.say('prosze', 0.5);
    // bramkarz ŁKS złapał piłkę: sterowanie przechodzi na niego (jak w FIFA); rzut lub wykop wskazuje gracz
    if (gk === this.home.players[0] && this.phase === 'play') {
      this.switchTo(gk);
      if (this.hud.hints) this.hud.setHint('Bramkarz: PPM / A rzut ręką · F / X albo LPM / B wykop · ruch w polu karnym');
      this.hintLeft = 5;
    }
  }

  /** bramkarz gracza z piłką w rękach: ruch w polu karnym, rzut do wskazanego partnera albo wykop */
  private userKeeper(dt: number) {
    const u = this.user, fp = this.fp, i = fp.intent;
    this.holdT += dt;
    u.accel = 10;
    u.steer(_v.copy(i.move).multiplyScalar(2.4), fp.bodyYaw ?? null);
    const goalZ = this.home.side * PITCH.halfL;
    u.pos.x = THREE.MathUtils.clamp(u.pos.x, -19.5, 19.5);
    u.pos.z = this.home.side > 0 ? THREE.MathUtils.clamp(u.pos.z, goalZ - 16, goalZ - 0.3) : THREE.MathUtils.clamp(u.pos.z, goalZ + 0.3, goalZ + 16);
    const shot = fp.consumeShot();
    if (this.holdT < 0.6) return;                      // (chwila na złapanie piłki)
    if (i.pass || i.through) this.keeperDistribute(u, 'throw');
    else if (i.lob || shot !== null || this.holdT > 8) this.keeperDistribute(u, 'kick');
  }

  /** partner w kierunku `aim` (świat) od `from`, w odległości min–max m; najlepszy kąt, bliżej lepiej */
  private aimedMate(p: Player, aim: THREE.Vector3, min: number, max: number) {
    const team = this.teamOf(p);
    let to: Player | null = null, best = -Infinity;
    for (const q of team.players) {
      if (q === p || !q.root.visible || q === team.players[0] || this.sentOff.has(q)) continue;
      const d = _u.subVectors(q.pos, p.pos).setY(0);
      const len = d.length();
      if (len < min || len > max) continue;
      const c = d.normalize().dot(aim);
      if (c < 0.6) continue;
      const score = c * 2 - len / max;
      if (score > best) { best = score; to = q; }
    }
    return to;
  }

  /** rzut ręką (po ziemi do nogi) albo wykop z rąk; sterowanie przechodzi na adresata */
  private keeperDistribute(gk: Player, kind: 'throw' | 'kick') {
    const team = this.teamOf(gk);
    const aim = this.aimDir(new THREE.Vector3());
    if (aim.z * team.attack < -0.2) aim.z = team.attack * 0.4;       // (nie do własnej bramki)
    aim.setY(0).normalize();
    const to = this.aimedMate(gk, aim, kind === 'throw' ? 5 : 15, kind === 'throw' ? 32 : 65);
    gk.yaw = to ? yawTo(gk.pos, to.pos) : Math.atan2(aim.x, aim.z);
    this.holdT = -100;
    const release = () => {
      this.keeperHold = null;
      gk.idleClip = 'GkIdle';
      this.owner = null;
      this.ball.release();
      this.lastTouch = gk;
      this.kicker = { p: gk, t: 0.4 };
      this.brains.get(gk)!.noTouch = 0.8;
      if (to) { this.receiver = { p: to, t: 3.5 }; this.snapshotOffside(gk); }
      // (sterowanie: na adresata, a bez adresata na partnera najbliżej piłki)
      const next = to ?? this.nearestMate(gk, team, 60);
      if (gk === this.user && next) this.switchTo(next);
    };
    if (kind === 'throw') {
      gk.perform('ThrowIn', {
        timeScale: 1.35, contact: team.timing.throwIn.t,
        onContact: () => {
          const target = to ? to.pos.clone().addScaledVector(to.vel, 0.7) : gk.pos.clone().addScaledVector(aim, 18);
          release();
          this.ball.kick(aimVelocity(this.ball.position, target, 13, 0.5));
          this.sfx.whoosh();
        }
      });
    } else {
      const c = team.timing.kick.GkDropKick;
      gk.perform('GkDropKick', {
        timeScale: 1.4, contact: c.t,
        onContact: () => {
          const target = to ? to.pos.clone().addScaledVector(to.vel, 1.5) : gk.pos.clone().addScaledVector(aim, 45);
          const from = this.ball.position.clone();
          release();
          this.owner = gk;
          this.strike(gk, aimVelocity(from, target, 23, 0.9), null, 0.8);
        }
      });
    }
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
    if (r.type === 'penalty') {
      // rzut karny (AI): w róg, mocno
      const goalZ = -team.side * PITCH.halfL;
      const target = new THREE.Vector3(rnd(1.2, 3.2) * (Math.random() < 0.5 ? -1 : 1), 0, goalZ - team.side * 0.5);
      p.yaw = yawTo(p.pos, target);
      p.perform('ShotRun', {
        timeScale: 1.2, contact: team.timing.kick.ShotRun.t, ik: this.kickIk(p, 'ShotRun'),
        onContact: () => {
          const v = aimVelocity(this.ball.position, target, rnd(20, 26), rnd(0.3, 1.9));
          this.strike(p, v, null, 0.9, true);
          this.restart = null;
        }
      });
      return;
    }
    // rożny: dośrodkowanie w pole karne; od bramki: daleko do pomocnika
    const c = team.timing.kick.SoccerPass;
    this.owner = p;
    p.perform('SoccerPass', {
      timeScale: 1.3, contact: c.t, ik: this.kickIk(p, 'SoccerPass'),
      onContact: () => {
        const goalZ = Math.sign(r.spot.z) * PITCH.halfL;
        let v: THREE.Vector3;
        const toGoal = new THREE.Vector3(0, 0, -team.side * PITCH.halfL).distanceTo(this.ball.position);
        if (r.type === 'corner') {
          const target = new THREE.Vector3(rnd(-6, 6), 0, goalZ - Math.sign(goalZ) * rnd(5, 11));
          v = aimVelocity(this.ball.position, target, rnd(17, 21), rnd(1.2, 2.2));
        } else if (r.type === 'freekick' && toGoal < 28 && Math.random() < 0.6) {
          // rzut wolny blisko pola karnego: strzał nad murem w róg
          const target = new THREE.Vector3(rnd(1.5, 3.2) * (Math.random() < 0.5 ? -1 : 1), 0, -team.side * PITCH.halfL);
          v = aimVelocity(this.ball.position, target, rnd(20, 25), rnd(1.4, 2.2));
          this.strike(p, v, new THREE.Vector3(0, rnd(-14, 14), 0), 0.85, true);
          this.restart = null;
          return;
        } else {
          const to = this.bestPass(p, team, team === this.home ? this.away : this.home) ?? team.players[7];
          v = aimVelocity(this.ball.position, to.pos, 22, 0.6);
        }
        this.strike(p, v, new THREE.Vector3(0, rnd(-6, 6), 0), 0.7, false, r.type === 'freekick');
        this.restart = null;
      }
    });
  }

  private nearestMate(p: Player, team: Team, max: number) {
    let best: Player | null = null, bd = max;
    for (const t of team.players) {
      if (t === p || t === team.players[0] || this.sentOff.has(t)) continue;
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

/** stan mikserów między dwiema klatkami taśmy: wspólne klipy z czasem i wagą pośrodku, pozostałe wygaszane;
 *  klip, który w B zaczął się od nowa (czas mniejszy niż w A), bierze czas z bliższej klatki */
function blendSnap(a: [string, number, number][], b: [string, number, number][], k: number, span: number): [string, number, number][] {
  const out: [string, number, number][] = [];
  for (const [name, ta, wa] of a) {
    const m = b.find((x) => x[0] === name);
    if (!m) { out.push([name, ta + span * k, wa * (1 - k)]); continue; }
    const t = m[1] >= ta ? ta + (m[1] - ta) * k : k < 0.5 ? ta + span * k : m[1] - span * (1 - k);
    out.push([name, Math.max(0, t), wa + (m[2] - wa) * k]);
  }
  for (const [name, tb, wb] of b) if (!a.some((x) => x[0] === name)) out.push([name, Math.max(0, tb - span * (1 - k)), wb * k]);
  return out;
}

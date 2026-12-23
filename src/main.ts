import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import { Capsule } from 'three/examples/jsm/math/Capsule.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { Lighting } from './lighting';
import { PostFX } from './postfx';
import { WorldCollider } from './collision';
import { CornerFlags } from './cornerFlags';
import { Fans } from './fans';
import { Crowd } from './crowd';
import { CrowdAudio } from './crowdAudio';
import { Commentary } from './commentary';
import { Tifo } from './tifo';
import { loadPrivateAsset, privateVariant } from './private';
import { GpuTimer } from './gpuTimer';
import { AdaptiveScale } from './quality';
import { Team } from './team';
import { Match, type Fixture } from './match';
import { Pitch } from './pitch';
import { Ambience } from './ambience';
import { Sfx } from './sfx';
import { Pad, BTN } from './gamepad';
import { Menu } from './menu';
import { CAMERA_LABEL, type CameraMode } from './fp';
import { WEATHERS, WEATHER_LABEL, type Weather } from './weather';

// --- STAN APLIKACJI ---
let isFlyMode = false;
const clock = new THREE.Clock();

// --- INICJALIZACJA SCENY I RENDERERA ---
const canvas = document.getElementById('stage') as HTMLCanvasElement;
// Bez antialias: canvas dostaje tylko pełnoekranowe przejście z src/postfx.ts, MSAA ma cel sceny
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  powerPreference: 'high-performance'
});
// Rozdzielczość: DPR do 1,5 (MSAA 4x przy DPR 2 to 16 próbek/piksel CSS) × skala adaptacyjna (src/quality.ts),
// która schodzi do 0,58, gdy klatka nie mieści się w 60 FPS. ?scale=0.75 ustala skalę na stałe (pomiary, zrzuty).
const BASE_PIXEL_RATIO = Math.min(window.devicePixelRatio, 1.5);
const fixedScale = Number(new URLSearchParams(location.search).get('scale')) || 0;
const quality = new AdaptiveScale();
let measureQuality = false;   // włączane po ekranie ładowania (parsowanie GLB i kompilacja to nie koszt klatki)
renderer.setPixelRatio(BASE_PIXEL_RATIO * (fixedScale || quality.scale));
renderer.setSize(window.innerWidth, window.innerHeight);

const gpuTimer = new GpuTimer(renderer.getContext() as WebGL2RenderingContext);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.2, 2000);

// --- OŚWIETLENIE I POSTPROCESSING (src/lighting.ts, src/postfx.ts) ---
const lighting = new Lighting(scene, renderer);
lighting.loadSky('assets/env/overcast_soil_puresky_2k.hdr');
const postfx = new PostFX(renderer, scene, camera);
const resize = () => {
  renderer.setPixelRatio(BASE_PIXEL_RATIO * (fixedScale || quality.scale));
  renderer.setSize(window.innerWidth, window.innerHeight);
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  postfx.setSize(size.x, size.y);
};
resize();
const cornerFlags = new CornerFlags(scene);
const fans = new Fans(scene);
// Kibice na trybunach (src/crowd.ts): w meczu zawsze, w zwiedzaniu razem z flagami [K]
const crowd = new Crowd(scene);
// oprawa (src/tifo.ts): sektorówki, flagowisko, stroboskopy, race — w meczu
const tifo = new Tifo(scene, camera);
let stadiumModel: THREE.Object3D | null = null;

async function showCrowd(on: boolean) {
  if (on && stadiumModel) await crowd.load(stadiumModel);
  crowd.setVisible(on);
  crowd.setLight(crowdLight());
}

/** jasność kibiców: dzień, wieczór pod jupiterami, pogoda */
function crowdLight() {
  if (lighting.isNight) return 0.38;
  return ({ pochmurno: 0.6, upal: 0.72, mgla: 0.58, burza: 0.4 } as Record<string, number>)[lighting.weather] ?? 0.6;
}

// --- PUNKTY WIDOKOWE (TELEPORTACJA) ---
interface Viewpoint {
  name: string;
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

const viewpoints: Viewpoint[] = [
  {
    name: "Środek Murawy (Widok na Trybunę Główną)",
    pos: new THREE.Vector3(0, 1.8, 0),
    target: new THREE.Vector3(-60, 8, 0)
  },
  {
    name: "Korona Trybuny Głównej (Rząd 33)",
    pos: new THREE.Vector3(-81, 20.3, 1.64), // przejście w osi przęsła 7 (nad tunelem)
    target: new THREE.Vector3(0, 4, 1.64)
  },
  {
    name: "Trybuna Główna — Sektor VIP & Daszek",
    pos: new THREE.Vector3(-49, 3.6, -12),
    target: new THREE.Vector3(0, 2, 0)
  },
  {
    name: "Łuk Południowy — Historyczny Zegar",
    pos: new THREE.Vector3(0, 2.2, 40),
    target: new THREE.Vector3(0, 10.5, 110.5)
  },
  {
    name: "Galera (Al. Unii Lubelskiej)",
    pos: new THREE.Vector3(64, 7.2, 3.5), // rząd 16, sekcja przy linii środkowej (siatka na Y = 0)
    target: new THREE.Vector3(-55, 7, 3.5)
  },
  {
    name: "Jupiter NW — Szczyt Masztu Oświetleniowego",
    pos: new THREE.Vector3(-45, 26, -55),
    target: new THREE.Vector3(-68, 48.2, -82)
  },
  {
    name: "Bramka Południowa — Biało-Czerwono-Biała Siatka",
    pos: new THREE.Vector3(0, 1.6, 44),
    target: new THREE.Vector3(0, 1.2, 53.5)
  },
  {
    name: "Tunel pod Trybuną Główną — Schody na Widownię",
    pos: new THREE.Vector3(-74.5, 1.7, -16.9),
    target: new THREE.Vector3(-55, 6, -16.9)
  }
];

// --- FIZYKA, KOLIZJE I SCHODY (OCTREE & CAPSULE CONTROLLER) ---
const world = new WorldCollider();
const COLLIDER_LAYER = 1;
let octreeReady = false;

const CAPSULE_RADIUS = 0.35;
const playerCollider = new Capsule(
  new THREE.Vector3(0, CAPSULE_RADIUS, 0),
  new THREE.Vector3(0, 1.40, 0),
  CAPSULE_RADIUS
);

const playerVelocity = new THREE.Vector3();
const playerDirection = new THREE.Vector3();
let playerOnFloor = false;
const GRAVITY = 25.0;
const STEPS_PER_FRAME = 5;
const MAX_STEP_HEIGHT = 0.48; // Umożliwia wchodzenie po stopniach trybun (do 48 cm)
const CAMERA_EYE_OFFSET = new THREE.Vector3(0, 0.25, 0); // Oczy 25 cm ponad środkiem górnej sfery (1.65 m nad gruntem)
const STEP_PROBE = CAPSULE_RADIUS * 0.5; // min. wysunięcie kapsuły nad krawędź stopnia
const STEP_DOWN_SLICES = 12; // rozdzielczość opuszczania kapsuły na stopień (4 cm)
const JUMP_SPEED = 5.0; // v²/2g = 0.5 m wysokości skoku

function playerCollisions() {
  if (!octreeReady) return;
  playerOnFloor = false;
  for (let iter = 0; iter < 2; iter++) {
    const result = world.capsuleIntersect(playerCollider);
    // Styk o zerowej głębokości ma zerową normalną — liczony jako „ściana” gasił prędkość
    if (!result || result.depth < 1e-6) break;

    if (result.normal.y > 0.25) {
      playerOnFloor = true;
      if (playerVelocity.y < 0) playerVelocity.y = 0;
    } else {
      // Kolizja pionowa ze ścianą / barierką: ślizganie wzdłuż płaszczyzny
      playerVelocity.addScaledVector(result.normal, -result.normal.dot(playerVelocity));
    }

    playerCollider.translate(result.normal.multiplyScalar(result.depth));
  }
}

// Opuszcza kapsułę porcjami aż do pierwszego kontaktu z podłożem (max maxDrop).
// Zanurzenie o całe maxDrop naraz dawało głęboką penetrację, a zagregowana normalna z sąsiednich
// trójkątów (podstopnie, krawędzie) wypychała kapsułę w tył — postać stała w miejscu na schodach.
// Pozioma korekta przeciwna do ruchu jest odrzucana: normalne z pobliskich krawędzi cofały kapsułę o tyle,
// ile przeszła w sub-stepie (zacinanie przed pierwszym stopniem schodów tunelu). Korekta zgodna z ruchem
// zostaje — pomaga zsunąć się z krawędzi stopnia przy schodzeniu.
function lowerUntilFloor(maxDrop: number): boolean {
  const slice = new THREE.Vector3(0, -maxDrop / STEP_DOWN_SLICES, 0);
  playerOnFloor = false;
  for (let i = 0; i < STEP_DOWN_SLICES && !playerOnFloor; i++) {
    const x = playerCollider.start.x;
    const z = playerCollider.start.z;
    playerCollider.translate(slice);
    playerCollisions();
    const dx = playerCollider.start.x - x;
    const dz = playerCollider.start.z - z;
    if (dx * playerVelocity.x + dz * playerVelocity.z < 0) {
      playerCollider.translate(new THREE.Vector3(-dx, 0, -dz));
    }
  }
  return playerOnFloor;
}

function getForwardVector(): THREE.Vector3 {
  camera.getWorldDirection(playerDirection);
  playerDirection.y = 0;
  playerDirection.normalize();
  return playerDirection;
}

function getSideVector(): THREE.Vector3 {
  camera.getWorldDirection(playerDirection);
  playerDirection.y = 0;
  playerDirection.normalize();
  playerDirection.cross(camera.up);
  return playerDirection;
}

function respawnPlayer() {
  playerCollider.start.set(0, CAPSULE_RADIUS, 0);
  playerCollider.end.set(0, 1.40, 0);
  playerVelocity.set(0, 0, 0);
  camera.position.set(0, 1.65, 0);
  camera.lookAt(new THREE.Vector3(-60, 8, 0));
  playerOnFloor = true;
}

function updatePlayer(subDelta: number) {
  let damping = Math.exp(-4 * subDelta) - 1;

  if (!playerOnFloor) {
    playerVelocity.y -= GRAVITY * subDelta;
    damping *= 0.1; // mniejszy opór powietrza podczas skoku/spadania
  }

  playerVelocity.addScaledVector(playerVelocity, damping);

  const deltaPosition = playerVelocity.clone().multiplyScalar(subDelta);
  const horizDist = Math.hypot(deltaPosition.x, deltaPosition.z);
  const wasOnFloor = playerOnFloor;

  // Mechanika wchodzenia po schodach:
  if (playerOnFloor && horizDist > 1e-4) {
    const originalStart = playerCollider.start.clone();
    const originalEnd = playerCollider.end.clone();

    // Standardowa próba ruchu
    playerCollider.translate(deltaPosition);
    playerCollisions();

    // Sprawdzamy czy ruch został zablokowany przez pionowy stopień/mur
    const movedHoriz = Math.hypot(
      playerCollider.start.x - originalStart.x,
      playerCollider.start.z - originalStart.z
    );

    if (movedHoriz < horizDist * 0.65) {
      // Wykryto blokadę poziomą — próba pokonania stopnia (Step-Up):
      playerCollider.start.copy(originalStart);
      playerCollider.end.copy(originalEnd);

      // 1. Uniesienie kapsuły ponad krawędź stopnia
      playerCollider.translate(new THREE.Vector3(0, MAX_STEP_HEIGHT, 0));

      // 2. Przesunięcie poziome nad stopniem — co najmniej STEP_PROBE, bo przy przesunięciu
      // rzędu centymetrów zaokrąglony dół kapsuły trafia krawędź stopnia „równikiem” (normalna pozioma)
      const probe = Math.max(horizDist, STEP_PROBE) / horizDist;
      playerCollider.translate(new THREE.Vector3(deltaPosition.x * probe, 0, deltaPosition.z * probe));

      // Rozwiązanie ewentualnych kolizji na podwyższonym poziomie
      const wallCheck = world.capsuleIntersect(playerCollider);
      if (wallCheck) {
        playerCollider.translate(wallCheck.normal.multiplyScalar(wallCheck.depth));
      }

      // 3. Opuszczenie kapsuły na poziom stopnia (Step-Down)
      lowerUntilFloor(MAX_STEP_HEIGHT);

      // Jeżeli krok w górę nie znalazł podłoża lub trafił na wysoką ścianę, przywracamy ślizg
      if (!playerOnFloor) {
        playerCollider.start.copy(originalStart);
        playerCollider.end.copy(originalEnd);
        playerCollider.translate(deltaPosition);
        playerCollisions();
      }
    }
  } else {
    // Ruch w powietrzu lub stanie w miejscu
    playerCollider.translate(deltaPosition);
    playerCollisions();
  }

  // Płynne schodzenie w dół schodów (przyklejanie do niższego stopnia zamiast odbijania)
  if (wasOnFloor && !playerOnFloor && playerVelocity.y <= 0) {
    const start = playerCollider.start.clone();
    const end = playerCollider.end.clone();
    if (lowerUntilFloor(MAX_STEP_HEIGHT)) {
      playerVelocity.y = 0;
    } else {
      playerCollider.start.copy(start);
      playerCollider.end.copy(end);
    }
  }

  // Synchronizacja kamery
  camera.position.copy(playerCollider.end).add(CAMERA_EYE_OFFSET);

  // Bezpiecznik: powrót na murawę w razie wypadnięcia poza stadion
  if (playerCollider.start.y < -5.0) {
    respawnPlayer();
  }
}

// Jeden krok trybu Spacer: sterowanie, skok i sub-stepy fizyki
function stepWalk(delta: number) {
  const move = tourMove();
  const accel = move.sprint ? 50.0 : 25.0;
  playerVelocity.addScaledVector(getForwardVector(), move.forward * accel * delta);
  playerVelocity.addScaledVector(getSideVector(), move.side * accel * delta);

  if ((keys.up || tourPad.jump) && playerOnFloor) {
    playerVelocity.y = JUMP_SPEED;
    playerOnFloor = false;
  }

  // Podział kroku fizyki na sub-steps (dla stabilności i braku przenikania)
  const subDelta = delta / STEPS_PER_FRAME;
  for (let i = 0; i < STEPS_PER_FRAME; i++) {
    updatePlayer(subDelta);
  }
}

let viewpointIdx = 0;
function setViewpoint(idx: number) {
  if (idx < 0 || idx >= viewpoints.length) return;
  const vp = viewpoints[idx];
  camera.position.copy(vp.pos);
  controls.object.position.copy(vp.pos);
  camera.lookAt(vp.target);

  playerCollider.start.set(vp.pos.x, vp.pos.y - 1.30, vp.pos.z);
  playerCollider.end.set(vp.pos.x, vp.pos.y - 0.25, vp.pos.z);
  playerVelocity.set(0, 0, 0);
  playerOnFloor = true;
  viewpointIdx = idx;
  tourPad.active = false;

  const locBadge = document.getElementById('hud-location');
  if (locBadge) locBadge.textContent = vp.name;
}

// --- KONTROLA KAMERY (POINTER LOCK CONTROLS) ---
const controls = new PointerLockControls(camera, canvas);

canvas.addEventListener('click', () => {
  if (!controls.isLocked) {
    controls.lock();
  }
});

// Mecz z pierwszej osoby (src/match.ts, src/fp.ts): mysz obraca spojrzenie zawodnika, przyciski to strzał i podanie
document.addEventListener('mousemove', (e) => {
  if (controls.isLocked && match.firstPerson) match.fp.look(e.movementX, e.movementY);
});
document.addEventListener('mousedown', (e) => {
  if (controls.isLocked && match.firstPerson) match.fp.button(e.button, true);
});
document.addEventListener('mouseup', (e) => {
  if (match.firstPerson) match.fp.button(e.button, false);
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

controls.addEventListener('lock', () => {
  const reticle = document.getElementById('reticle');
  if (reticle) reticle.hidden = false;
});

controls.addEventListener('unlock', () => {
  const reticle = document.getElementById('reticle');
  if (reticle) reticle.hidden = true;
  releaseKeys();
});

// Sterowanie klawiaturą
const keys = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  up: false,
  down: false,
  sprint: false
};

// Pad w zwiedzaniu. active: ruch padem działa bez przechwyconej myszy (pad nie jest gestem, który pozwala ją
// przechwycić); włącza go pierwszy ruch gałki lub A, gasi punkt widokowy, menu i utrata fokusu
const tourPad = { active: false, forward: 0, side: 0, rise: 0, sprint: false, jump: false };
const _padEuler = new THREE.Euler(0, 0, 0, 'YXZ');

function updateTourPad(delta: number) {
  tourPad.forward = pad.move.y;
  tourPad.side = pad.move.x;
  tourPad.rise = Number(pad.down(BTN.A)) - Number(pad.down(BTN.B));
  tourPad.sprint = pad.sprint > 0.3;
  tourPad.jump = pad.pressed(BTN.A);
  if (pad.move.x || pad.move.y || tourPad.rise) tourPad.active = true;

  if (pad.look.x || pad.look.y) {
    _padEuler.setFromQuaternion(camera.quaternion);
    _padEuler.y -= pad.look.x * 2.6 * delta;
    _padEuler.x = THREE.MathUtils.clamp(_padEuler.x - pad.look.y * 1.8 * delta, -Math.PI / 2, Math.PI / 2);
    camera.quaternion.setFromEuler(_padEuler);
  }

  if (pad.pressed(BTN.VIEW)) toggleMode();
  if (pad.pressed(BTN.LB)) setViewpoint((viewpointIdx - 1 + viewpoints.length) % viewpoints.length);
  if (pad.pressed(BTN.RB)) setViewpoint((viewpointIdx + 1) % viewpoints.length);
  if (pad.pressed(BTN.UP)) toggleLighting();
  if (pad.pressed(BTN.RIGHT)) cycleWeather();
  if (pad.pressed(BTN.LEFT)) toggleFans();
  if (pad.pressed(BTN.DOWN)) void toggleTeam();
  if (pad.pressed(BTN.MENU)) showMainMenu();
}

/** ruch w zwiedzaniu: klawiatura i pad razem, osie -1..1 */
function tourMove() {
  const axis = (plus: boolean, minus: boolean, stick: number) => THREE.MathUtils.clamp(Number(plus) - Number(minus) + stick, -1, 1);
  return {
    forward: axis(keys.forward, keys.backward, tourPad.forward),
    side: axis(keys.right, keys.left, tourPad.side),
    rise: axis(keys.up, keys.down, tourPad.rise),
    sprint: keys.sprint || tourPad.sprint
  };
}

// Po Alt+Tab / Esc keyup nie dociera — bez resetu postać idzie dalej sama
function releaseKeys() {
  for (const k of Object.keys(keys) as (keyof typeof keys)[]) keys[k] = false;
  Object.assign(tourPad, { active: false, forward: 0, side: 0, rise: 0, sprint: false, jump: false });
  match.fp.keyUp('AltLeft');
}
window.addEventListener('blur', releaseKeys);

window.addEventListener('keydown', (e) => {
  // ruch: we wszystkich trybach
  switch (e.code) {
    case 'KeyW': keys.forward = true; break;
    case 'KeyS': keys.backward = true; break;
    case 'KeyA': keys.left = true; break;
    case 'KeyD': keys.right = true; break;
    case 'Space': keys.up = true; break;
    case 'ShiftLeft':
    case 'ShiftRight': keys.sprint = true; break;
    case 'KeyC': keys.down = true; break;
  }
  if (appMode === 'menu') return;
  if (appMode === 'match') {
    // w meczu tylko klawisze meczu (bez kamer zwiedzania, pogody, drużyny pokazowej)
    if (e.repeat) return;
    if (e.code === 'Escape' || e.code === 'KeyP') togglePause();
    else if (match.paused) return;
    else if (e.code === 'KeyV') updateCameraLabel(match.cycleCamera());
    else if (e.code === 'KeyZ') updateTvLabel(match.stepTvHeight(1, true));
    else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') match.stepPress(e.code === 'ArrowRight' ? 1 : -1);
    else if (e.code === 'KeyH') updateRadarLabel(match.toggleRadar());
    else if (e.code === 'Tab') { e.preventDefault(); match.switchNearest(); }
    else if (e.code === 'Enter') match.skip();
    else if (['KeyE', 'KeyQ', 'Space', 'KeyF', 'KeyR', 'KeyC', 'KeyX', 'KeyT', 'KeyG'].includes(e.code)) match.fp.key(e.code);
    else if (e.code === 'AltLeft') { e.preventDefault(); match.fp.key(e.code); }
    else if (e.code === 'KeyM') ambience.setMuted(!ambience.muted);
    return;
  }
  switch (e.code) {
    case 'KeyW': keys.forward = true; break;
    case 'KeyS': keys.backward = true; break;
    case 'KeyA': keys.left = true; break;
    case 'KeyD': keys.right = true; break;
    case 'Space': keys.up = true; break;
    case 'ShiftLeft':
    case 'ShiftRight': keys.sprint = true; break;
    case 'KeyC': keys.down = true; break;
    case 'KeyL': toggleLighting(); break;
    case 'KeyV': toggleMode(); break;
    case 'KeyK': toggleFans(); break;
    case 'KeyP': void toggleTeam(); break;
    case 'KeyO': cycleWeather(); break;
    case 'KeyG': showMainMenu(); break;
    case 'KeyM': ambience.setMuted(!ambience.muted); break;
    case 'Digit1': setViewpoint(0); break;
    case 'Digit2': setViewpoint(1); break;
    case 'Digit3': setViewpoint(2); break;
    case 'Digit4': setViewpoint(3); break;
    case 'Digit5': setViewpoint(4); break;
    case 'Digit6': setViewpoint(5); break;
    case 'Digit7': setViewpoint(6); break;
    case 'Digit8': setViewpoint(7); break;
  }
});

window.addEventListener('keyup', (e) => {
  if (appMode === 'match') match.fp.keyUp(e.code);
  switch (e.code) {
    case 'KeyW': keys.forward = false; break;
    case 'KeyS': keys.backward = false; break;
    case 'KeyA': keys.left = false; break;
    case 'KeyD': keys.right = false; break;
    case 'Space': keys.up = false; break;
    case 'ShiftLeft':
    case 'ShiftRight': keys.sprint = false; break;
    case 'KeyC': keys.down = false; break;
  }
});

function toggleLighting() {
  lighting.setNight(!lighting.isNight);
  applyLightingToPost();
  const icon = document.getElementById('light-icon');
  const label = document.getElementById('light-label');
  if (icon) icon.textContent = lighting.isNight ? '🌙' : '☁️';
  if (label) label.textContent = lighting.isNight ? 'Noc (Jupitery)' : 'Dzień';
}

let pitch: Pitch | null = null;
// Dźwięk deszczu i grzmotów (src/ambience.ts), [M] wycisza
const ambience = new Ambience();
lighting.lightning.onStrike = (d) => ambience.strike(d);

/** Pogoda [O]: pochmurno → upał → mgła → burza (src/weather.ts), osobno od dnia i nocy [L] */
function setWeather(w: Weather) {
  lighting.setWeather(w);
  pitch?.setWetness(lighting.wetness);
  applyLightingToPost();
  const label = document.getElementById('weather-label');
  if (label) label.textContent = `Pogoda: ${WEATHER_LABEL[w]}`;
}

function cycleWeather() {
  setWeather(WEATHERS[(WEATHERS.indexOf(lighting.weather) + 1) % WEATHERS.length]);
}

function applyLightingToPost() {
  crowd.setLight(crowdLight());
  tifo.setNight(lighting.isNight);
  postfx.setBeams(lighting.beams);
  postfx.haze = lighting.haze;
  postfx.bloom = lighting.bloom;
}

function toggleFans() {
  fans.setVisible(!fans.visible);
  void showCrowd(fans.visible);
  tourCrowdAudio();
  document.getElementById('btn-fans')?.classList.toggle('active', fans.visible);
  const label = document.getElementById('fans-label');
  if (label) label.textContent = fans.visible ? 'Kibice: tak' : 'Kibice: nie';
}

async function toggleTeam() {
  if (match.active) endMatch();
  const label = await team.toggle();
  document.getElementById('btn-team')?.classList.toggle('active', team.mode !== 'off');
  const el = document.getElementById('team-label');
  if (el) el.textContent = label;
}

// --- MENU GŁÓWNE: zwiedzanie albo mecz; pauza w meczu ---
type AppMode = 'menu' | 'tour' | 'match';
let appMode: AppMode = 'menu';
const pad = new Pad();
const mainMenu = new Menu(document.getElementById('main-menu')!);
const pauseMenu = new Menu(document.getElementById('pause-menu')!);
mainMenu.onBack = () => { if (tourVisited) enterTour(); };
pauseMenu.onBack = () => togglePause();
let tourVisited = false;

function showMainMenu() {
  if (match.active) endMatch();
  pauseMenu.hide();
  appMode = 'menu';
  tourCrowdAudio();
  controls.unlock();
  releaseKeys();
  if (hud) hud.hidden = true;
  mainMenu.show();
}

function enterTour() {
  mainMenu.hide();
  appMode = 'tour';
  if (hud) hud.hidden = false;
  controls.enabled = true;
  if (!tourVisited) setViewpoint(0);
  tourVisited = true;
  controls.lock();
  tourCrowdAudio();
}

/** zwiedzanie: doping słychać razem z kibicami na trybunach; poza zwiedzaniem trybunami rządzi mecz */
function tourCrowdAudio() {
  if (appMode !== 'tour') { if (!match.active) crowdAudio.stop(); return; }
  if (fans.visible) void crowdAudio.tour(); else crowdAudio.stop();
}

function updateCameraLabel(m: CameraMode) {
  const el = document.getElementById('pause-camera-label');
  if (el) el.textContent = CAMERA_LABEL[m];
}

function updateTvLabel(label: string) {
  const el = document.getElementById('pause-tv-label');
  if (el) el.textContent = label;
}

function togglePause() {
  if (appMode !== 'match' || !match.active) return;
  match.paused = !match.paused;
  if (match.paused) {
    releaseKeys();
    controls.unlock();
    updateCameraLabel(match.fp.mode);
    pauseMenu.show();
  } else {
    pauseMenu.hide();
    controls.lock();
  }
}

async function startMatch(fixture: Fixture) {
  mainMenu.hide();
  appMode = 'match';
  if (hud) hud.hidden = true;
  if (team.mode !== 'off') {
    team.hide();
    document.getElementById('btn-team')?.classList.remove('active');
    const el = document.getElementById('team-label');
    if (el) el.textContent = team.label;
  }
  // pora i pogoda z menu
  const night = (document.getElementById('opt-time') as HTMLSelectElement).value === 'night';
  if (lighting.isNight !== night) toggleLighting();
  setWeather((document.getElementById('opt-weather') as HTMLSelectElement).value as Weather);
  match.fp.setMode((document.getElementById('opt-camera') as HTMLSelectElement).value as CameraMode);
  await showCrowd(true);
  updateTvLabel(match.fp.setTvHeight(Number((document.getElementById('opt-tv') as HTMLSelectElement).value)));
  // widok z oczu nr 10 ŁKS od ustawienia w tunelu (src/fp.ts); kursor przechwycony w geście kliknięcia
  controls.enabled = false;
  if (!controls.isLocked) controls.lock();
  await match.start(fixture);
}

function endMatch() {
  void showCrowd(fans.visible);
  // spacer dalej z miejsca, w którym stał zawodnik
  const at = camera.position.clone();
  match.stop();
  match.paused = false;
  pauseMenu.hide();
  controls.enabled = true;
  camera.rotation.set(0, camera.rotation.y, 0, 'YXZ');
  camera.position.set(at.x, Math.max(at.y, 1.65), at.z);
  playerCollider.start.set(at.x, camera.position.y - 1.30, at.z);
  playerCollider.end.set(at.x, camera.position.y - 0.25, at.z);
  playerVelocity.set(0, 0, 0);
}

document.getElementById('menu-tour')?.addEventListener('click', enterTour);
document.getElementById('menu-match')?.addEventListener('click', (e) =>
  void startMatch((e.currentTarget as HTMLElement).dataset.fixture as Fixture));
document.getElementById('btn-menu')?.addEventListener('click', showMainMenu);
document.getElementById('pause-resume')?.addEventListener('click', togglePause);
document.getElementById('pause-camera')?.addEventListener('click', () => updateCameraLabel(match.cycleCamera()));
document.getElementById('pause-quit')?.addEventListener('click', showMainMenu);
document.getElementById('pause-tv')?.addEventListener('click', () => updateTvLabel(match.stepTvHeight(1, true)));
document.getElementById('pause-radar')?.addEventListener('click', () => updateRadarLabel(match.toggleRadar()));
document.getElementById('pause-hints')?.addEventListener('click', () => updateHintsLabel(match.toggleHints()));
function updateHintsLabel(on: boolean) {
  const el = document.getElementById('pause-hints-label');
  if (el) el.textContent = on ? 'tak' : 'nie';
}
function updateRadarLabel(on: boolean) {
  const el = document.getElementById('pause-radar-label');
  if (el) el.textContent = on ? 'tak' : 'nie';
}
// Esc zwalnia kursor bez zdarzenia klawisza: w meczu to pauza
controls.addEventListener('unlock', () => {
  if (appMode === 'match' && match.active && !match.paused) togglePause();
});

function toggleMode() {
  isFlyMode = !isFlyMode;
  const icon = document.getElementById('mode-icon');
  const label = document.getElementById('mode-label');
  if (icon) icon.textContent = isFlyMode ? '🚁' : '🚶';
  if (label) label.textContent = isFlyMode ? 'Dron (Lot)' : 'Spacer';

  if (!isFlyMode) {
    playerCollider.start.set(camera.position.x, camera.position.y - 1.30, camera.position.z);
    playerCollider.end.set(camera.position.x, camera.position.y - 0.25, camera.position.z);
    playerVelocity.set(0, 0, 0);
    playerCollisions();
  }
}

// Haki dla zrzutów (tools/shot.mjs) i testu fizyki (tools/test_physics.mjs) — tylko w trybie dev
if (import.meta.env.DEV) {
  (window as any).__scene = scene;
  (window as any).__renderer = renderer;
  (window as any).__lighting = lighting;
  (window as any).__toggleLighting = toggleLighting;
  (window as any).__setViewpoint = setViewpoint;
  (window as any).__toggleMode = toggleMode;
  (window as any).__toggleFans = toggleFans;
  (window as any).__toggleTeam = toggleTeam;
  (window as any).__setWeather = setWeather;
  (window as any).__isNight = () => lighting.isNight;
  (window as any).__ambience = () => ambience;
  (window as any).__team = () => team;
  (window as any).__match = () => match;
  (window as any).__crowd = () => crowd;
  (window as any).__tifo = () => tifo;
  (window as any).__startMatch = startMatch;
  (window as any).__setCam = (x: number, y: number, z: number, tx: number, ty: number, tz: number) => {
    camera.position.set(x, y, z);
    controls.object.position.set(x, y, z);
    camera.lookAt(tx, ty, tz);
    playerCollider.start.set(x, y - 1.30, z);
    playerCollider.end.set(x, y - 0.25, z);
    playerVelocity.set(0, 0, 0);
    playerOnFloor = true;
  };
  (window as any).__simulateWalk = (seconds = 1.0, forward = true, sprint = false, jump = false) => {
    keys.forward = forward;
    keys.sprint = sprint;
    keys.up = jump;
    const steps = Math.max(1, Math.round(seconds * 60));
    for (let s = 0; s < steps; s++) {
      stepWalk(1.0 / 60);
      keys.up = false;
    }
    releaseKeys();
    return {
      pos: [camera.position.x, camera.position.y, camera.position.z],
      onFloor: playerOnFloor,
      vel: [playerVelocity.x, playerVelocity.y, playerVelocity.z]
    };
  };
  // Pomiar wydajności: średni czas klatki i liczba draw calli / trójkątów na klatkę (wszystkie przebiegi:
  // cienie, postprocessing), zliczane przy wyłączonym automatycznym zerowaniu renderer.info
  (window as any).__perf = (frames = 60) => new Promise((resolve) => {
    renderer.info.autoReset = false;
    renderer.info.reset();
    const t0 = performance.now();
    let n = 0;
    const tick = () => {
      if (++n < frames) { requestAnimationFrame(tick); return; }
      const r = renderer.info.render;
      const ms = (performance.now() - t0) / frames;
      resolve({ msPerFrame: ms, calls: Math.round(r.calls / frames), triangles: Math.round(r.triangles / frames) });
      renderer.info.autoReset = true;
    };
    requestAnimationFrame(tick);
  });
  // Czas GPU (median i p95 z `frames` klatek, EXT_disjoint_timer_query_webgl2) — tools/perf.mjs
  (window as any).__gpu = async (frames = 120) => {
    const s = await gpuTimer.measure(frames);
    if (!s) return null;
    s.sort((a, b) => a - b);
    return { median: s[Math.floor(s.length / 2)], p95: s[Math.floor(s.length * 0.95)] };
  };
  (window as any).__quality = () => ({ step: quality.step, scale: fixedScale || quality.scale,
    buffer: renderer.getDrawingBufferSize(new THREE.Vector2()).toArray() });
  (window as any).__getPlayerState = () => ({
    pos: [camera.position.x, camera.position.y, camera.position.z],
    onFloor: playerOnFloor,
    vel: [playerVelocity.x, playerVelocity.y, playerVelocity.z],
    octreeReady
  });
}

// Podpięcie przycisków HUD
document.getElementById('btn-light')?.addEventListener('click', toggleLighting);
document.getElementById('btn-mode')?.addEventListener('click', toggleMode);
document.getElementById('btn-fans')?.addEventListener('click', toggleFans);
document.getElementById('btn-team')?.addEventListener('click', () => void toggleTeam());
document.getElementById('btn-weather')?.addEventListener('click', cycleWeather);

document.querySelectorAll('.vp-btn').forEach(btn => {
  btn.addEventListener('click', (e) => {
    const target = e.currentTarget as HTMLElement;
    const vpIndex = parseInt(target.getAttribute('data-vp') || '0', 10);
    setViewpoint(vpIndex);
  });
});

// --- WCZYTYWANIE MODELU GLTF ---
const NO_SHADOW_CASTERS = /^(Teren|Plac|Murawa|Bieznia|Slad_Biezni)/;
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
// Drużyna ŁKS 1997/98 (src/team.ts): model i klipy doczytywane przy pierwszym [P]
const team = new Team(scene, lighting, loader);
// Mecze („Graj!”, src/match.ts): na razie derby z Widzewem
// dźwięk trybun: w meczu (src/match.ts) i w zwiedzaniu przy widocznych kibicach
const crowdAudio = new CrowdAudio(ambience);
const _tourDir = new THREE.Vector3();
const match = new Match(scene, lighting, loader, camera, new Sfx(ambience), keys, pad, crowd, crowdAudio, tifo, new Commentary(ambience));
updateRadarLabel(match.radarOn);
updateHintsLabel(match.hintsOn);
const fillBar = document.getElementById('progress-fill');
const statusText = document.getElementById('loading-status');
const loadingOverlay = document.getElementById('loading');
const hud = document.getElementById('hud');

loader.load(
  'assets/estadio_da_gruz.glb',
  (gltf) => {
    const model = gltf.scene;
    model.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        // Płaskie powierzchnie nie rzucają cieni (teren, plac, murawa)
        mesh.castShadow = !NO_SHADOW_CASTERS.test(mesh.name);
        mesh.receiveShadow = true;

        // Wnętrze przejścia pod Bandurskiego: światło świetlówek, nie słońca (mapa cieni tam nie sięga) —
        // materiał nieoświetlany z wypalonym AO, ten sam w dzień i w nocy
        const pm = mesh.material as THREE.MeshStandardMaterial;
        if (pm?.isMeshStandardMaterial && pm.name.startsWith('Mat_Przejscie_')) {
          mesh.material = new THREE.MeshBasicMaterial({
            name: pm.name, map: pm.map, aoMap: pm.aoMap, aoMapIntensity: 0.45,   // AO zamkniętego tunelu prawie czarne
            color: pm.map ? 0xd0d0cc : pm.color.clone().multiplyScalar(0.8)
          });
        }

        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => {
          if (m && (m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            const std = m as THREE.MeshStandardMaterial;
            if (std.name.includes('Goal_Net') || std.name.includes('Fence') || mesh.name.includes('Siatka')) {
              std.side = THREE.DoubleSide;
              std.transparent = true;
              std.alphaTest = 0.25;
              std.depthWrite = true;
              mesh.castShadow = false;
              mesh.receiveShadow = true;
            }
          }
        });
      }
    });
    lighting.trackModel(model);
    pitch = new Pitch(model, renderer);
    stadiumModel = model;
    pitch.setWetness(lighting.wetness);
    scene.add(model);
    lighting.refreshShadows();
    model.updateMatrixWorld(true);
    // Kolizje tylko z warstwy COLLIDER_LAYER: bez instancji (krzesełka — BVH widziałby jedną kopię
    // w początku układu).
    model.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh && !(mesh as THREE.InstancedMesh).isInstancedMesh) {
        mesh.layers.enable(COLLIDER_LAYER);
      }
      if (mesh.name.startsWith('Drzewa_Pnie_Kolizje')) mesh.visible = false;
    });
    world.build(model, COLLIDER_LAYER);
    octreeReady = true;

    // Po drzewach i otoczeniu: rozgrzewka shaderów nocnych w tle (pierwsze [L] bez przycięcia)
    void Promise.all([loadTrees(), loadSurroundings()]).then(() => lighting.warmup(camera, postfx.sceneTarget));

    // Gotowe
    if (fillBar) fillBar.style.width = '100%';
    if (statusText) statusText.textContent = 'Uruchamianie spaceru...';
    
    setTimeout(() => {
      loadingOverlay?.classList.add('hidden');
      mainMenu.show();
      measureQuality = true;
      setViewpoint(0); // Start na środku murawy
    }, 400);
  },
  (xhr) => {
    if (xhr.lengthComputable) {
      const percent = (xhr.loaded / xhr.total) * 100;
      if (fillBar) fillBar.style.width = `${percent.toFixed(0)}%`;
      if (statusText) statusText.textContent = `Wczytywanie stadionu: ${percent.toFixed(0)}%`;
    }
  },
  (err) => {
    console.error('Błąd ładowania modelu:', err);
    if (statusText) statusText.textContent = 'Błąd wczytywania modelu stadionu!';
  }
);

// Drzewa EZ-Tree (tools/generate_trees.mjs) w osobnym pliku, doczytywane po stadionie: spacer startuje
// bez czekania na nie. Kolizje z pniami daje niewidoczna siatka Drzewa_Pnie_Kolizje w modelu stadionu.
async function loadTrees() {
  const gltf = await loader.loadAsync('assets/drzewa.glb');
  gltf.scene.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // Liście z progiem alfy 0.5 znikały z odległości (mipmapy uśredniają alfę poniżej progu):
      // niższy próg i alpha-to-coverage na MSAA render targetu (src/postfx.ts)
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mat.alphaTest > 0) {
        mat.alphaTest = 0.15;
        mat.alphaToCoverage = true;
      }
    }
  });
  scene.add(gltf.scene);
  lighting.refreshShadows();
}

// Otoczenie w stanie z 2012 r. (tools/build_okolica.py): budynki z OSM, estakada al. Włókniarzy, grunt
// z ortofotomapy 2012. Bez kolizji i bez rzucania cieni (poza zasięgiem statycznych map cieni).
async function loadSurroundings() {
  // ?sv: prywatny wariant z teksturami ze Street View, tylko zaszyfrowany (src/private.ts, docs/otoczenie.md);
  // bez hasła albo przy złym haśle zwykłe otoczenie
  let gltf: GLTF | null = null;
  if (privateVariant()) {
    const plain = await loadPrivateAsset('assets/okolica_sv.enc');
    if (plain) gltf = await loader.parseAsync(plain, '');
  }
  gltf ??= await loader.loadAsync('assets/okolica.glb');
  gltf.scene.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      // Ortofotomapa oglądana pod małym kątem: bez filtrowania anizotropowego rozmywa się tuż za placem
      const map = (mesh.material as THREE.MeshStandardMaterial).map;
      if (map) map.anisotropy = renderer.capabilities.getMaxAnisotropy();
    }
  });
  scene.add(gltf.scene);
  lighting.trackModel(gltf.scene);
  const lamps = gltf.scene.getObjectByName('Okolica_Latarnie');
  if (lamps?.userData.glowice) lighting.addStreetLamps(lamps.userData.glowice as number[], 0.0);
  lighting.refreshShadows();
}

// --- PĘTLA RENDEROWANIA ---
function animate() {
  requestAnimationFrame(animate);
  const rawDelta = clock.getDelta();
  const delta = Math.min(rawDelta, 0.1);
  // Zmiana rozdzielczości tylko na początku klatki
  if (measureQuality && !fixedScale && quality.frame(rawDelta * 1000)) resize();

  pad.poll();
  // (przed menu: A wybierające „Zwiedzaj” nie jest jeszcze skokiem)
  if (appMode === 'tour') updateTourPad(delta);
  mainMenu.update(pad);
  pauseMenu.update(pad);
  if (appMode === 'match' && pad.pressed(BTN.MENU)) togglePause();
  if (appMode === 'match' && !match.paused) {
    if (pad.pressed(BTN.VIEW)) updateCameraLabel(match.cycleCamera());
    if (pad.pressed(BTN.UP)) updateTvLabel(match.stepTvHeight(1));
    if (pad.pressed(BTN.DOWN)) updateTvLabel(match.stepTvHeight(-1));
    if (pad.pressed(BTN.LEFT)) match.stepPress(-1);
    if (pad.pressed(BTN.RIGHT)) match.stepPress(1);
    if (pad.pressed(BTN.LB)) match.switchNearest();
  }
  if (appMode === 'match' && pad.pressed(BTN.A)) match.skip();          // (A we wstępie: pominięcie)
  if (match.firstPerson) {
    // (kamerę prowadzi mecz)
  } else if (controls.isLocked || tourPad.active) {
    if (isFlyMode) {
      const move = tourMove();
      const flySpeed = move.sprint ? 40.0 : 16.0;
      const fwd = new THREE.Vector3();
      camera.getWorldDirection(fwd);
      const side = new THREE.Vector3();
      side.crossVectors(fwd, camera.up).normalize();

      camera.position.addScaledVector(fwd, move.forward * flySpeed * delta);
      camera.position.addScaledVector(side, move.side * flySpeed * delta);
      camera.position.y += move.rise * flySpeed * delta;

      playerCollider.start.set(camera.position.x, camera.position.y - 1.30, camera.position.z);
      playerCollider.end.set(camera.position.x, camera.position.y - 0.25, camera.position.z);
      playerVelocity.set(0, 0, 0);
    } else {
      // Tryb Spacer: ruch z akceleracją, kolizjami, schodami i grawitacją
      stepWalk(delta);
    }
  }

  lighting.update(clock.getElapsedTime(), delta, camera.position);
  // pod dachem: hala i tunele trybuny głównej (za czołem sektora dolnego, poniżej płyty sektora górnego)
  const c = camera.position;
  const indoor = c.x < -57 && c.y < 12 && Math.abs(c.z + 3) < 66 ? 1 : c.x < -44.5 && c.y < 5.5 ? 0.4 : 0;
  ambience.update(lighting.rainAmount, indoor);
  if (appMode === 'tour' && fans.visible) {
    camera.getWorldDirection(_tourDir);
    crowdAudio.update(delta);
    crowdAudio.listen(c, Math.atan2(-_tourDir.x, -_tourDir.z));
  }
  pitch?.update(camera.position, quality.step < 2);   // (źdźbła wyłączone, gdy rozdzielczość zeszła o dwa kroki)
  cornerFlags.update(clock.getElapsedTime());
  fans.update(clock.getElapsedTime());
  crowd.update(delta);
  tifo.update(delta);
  team.update(delta);
  match.update(delta);
  gpuTimer.begin();
  postfx.render();
  gpuTimer.end();
}

// Obsługa zmiany rozmiaru okna
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  resize();
});

animate();

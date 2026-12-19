import * as THREE from 'three';

/**
 * Kibice: ~12 tys. postaci jako sprite'y z atlasu (tools/fans: postacie Mixamo w ubraniach na co dzień, animacje
 * trybun wyrenderowane z przodu i z tyłu) w jednym rysowaniu instancji. Każdy kibic to prostokąt obracany do kamery
 * wokół pionu; z przodu albo z tyłu zależnie od tego, z której strony patrzy kamera. Animacja w shaderze: klatka
 * z czasu, fazy kibica i stanu jego trybuny (gospodarze, goście); zmiana stanu rozchodzi się z opóźnieniem po
 * trybunie. Część kibiców ma szalik (druga warstwa atlasu).
 *
 * Miejsca: krzesełka z modelu stadionu (instancje Krzeselka_* w GLB) oraz stopnie bez krzesełek liczone z tych
 * samych wymiarów co w tools/build_grandstand.py i tools/build_horseshoe_bowl.py: sektor górny trybuny głównej,
 * łuk północny z klatką gości, betonowa część łuku południowego i dolne rzędy południowej sekcji Galery.
 * Zapełnienie stref jak na derbach 8.11.1997 (12 638 widzów): Galera (młyn ŁKS) pełna, klatka gości pełna.
 */
export type Clip = 'Idle' | 'Clap' | 'Cheer' | 'Excited' | 'Jump' | 'Scarf';
export const CLIPS: Clip[] = ['Idle', 'Clap', 'Cheer', 'Excited', 'Jump', 'Scarf'];
export type Side = 'home' | 'away';

interface Meta {
  chars: { name: string; height: number; tag: '' | 'white' | 'red' | 'black' }[];
  clips: Record<Clip, [number, number, number]>;   // [pierwsza kolumna, klatki, długość s]
  frames: number;
  cell: [number, number];
  ortho: [number, number];
}

/** strefa: kto stoi (barwy ubrań) */
type Zone = 'galera' | 'guest' | 'other';
interface Spot { x: number; y: number; z: number; side: Side; density: number; zone: Zone }

const PITCH_HW = 34, PITCH_HL = 52.5;

// łuki i Galera (tools/build_horseshoe_bowl.py), w układzie gry: x na wschód, −z na północ
const R_TRACK_OUT = 45, FRONT_WALK = 1.5, ROW0_H = 0.45, STAND_DEPTH = 22, STAND_H = 6.8, NUM_STEPS = 20;
const STEP_D = STAND_DEPTH / NUM_STEPS, STEP_H = (STAND_H - ROW0_H) / (NUM_STEPS - 1);
const ARC_CZ = 42;                                    // środki łuków z = ∓42
const NORTH_ARC: [number, number] = [6, 143.5], GUEST_ARC: [number, number] = [112, 145];
const SOUTH_CONCRETE: [number, number] = [-149, -92];
const EAST_MAST_ANG = 16, EAST_PAD_HALF = 6, STAND_BACK = R_TRACK_OUT + FRONT_WALK + STAND_DEPTH;
// trybuna główna: sektor górny (tools/build_grandstand.py), układ lokalny X od czoła, Y wzdłuż; świat x = −45 − X, z = Y − 68
const UPPER_X0 = 11.5, UPPER_ROWS = 33, UPPER_Z0 = 5.5, UPPER_X1 = 37.2, UPPER_Z1 = 18.4;
const UPPER_DX = (UPPER_X1 - UPPER_X0) / UPPER_ROWS, UPPER_DZ = (UPPER_Z1 - UPPER_Z0) / (UPPER_ROWS - 1);
const BAY = 130 / 14;
const SPACING = 0.62;

/** zapełnienie i strona dla krzesełek z modelu, po nazwie grupy */
const SEAT_ZONES: [RegExp, number, Zone][] = [
  [/^Krzeselka_Galera/, 0.95, 'galera'],                 // młyn ŁKS
  [/^Krzeselka_Luk_Poludniowy/, 0.6, 'other'],
  [/^Krzeselka_Trybuna_Tymczasowa/, 0.45, 'other'],
  [/^Krzeselka_Trybuna_(Biale|Czerwone)/, 0.65, 'other']
];
/** udział barw ubrań w strefie: młyn na biało, goście na czerwono z czarnymi */
const ZONE_TAGS: Record<Zone, [Meta['chars'][number]['tag'], number][]> = {
  galera: [['white', 0.6], ['', 0.32], ['black', 0.08]],
  guest: [['red', 0.72], ['black', 0.18], ['', 0.1]],
  other: [['', 0.78], ['white', 0.1], ['black', 0.12]]
};

function rand(seed: number) {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/** stopnie bez krzesełek */
function terraces(): Spot[] {
  const out: Spot[] = [];
  const arc = (a0: number, a1: number, south: boolean, density: (a: number) => [number, Side]) => {
    for (let i = 0; i < NUM_STEPS; i++) {
      const r = R_TRACK_OUT + FRONT_WALK + (i + 0.5) * STEP_D;
      const y = ROW0_H + i * STEP_H;
      const da = (SPACING / r) * 180 / Math.PI;
      for (let a = a0; a <= a1; a += da) {
        if (r > STAND_BACK - 7 && Math.abs(Math.abs(a) - EAST_MAST_ANG) < EAST_PAD_HALF) continue;
        const rad = a * Math.PI / 180;
        const [d, side] = density(a);
        const bz = (south ? -ARC_CZ : ARC_CZ) + r * Math.sin(rad);      // y Blendera (północ +)
        out.push({ x: r * Math.cos(rad), y, z: -bz, side, density: d, zone: side === 'away' ? 'guest' : 'other' });
      }
    }
  };
  // łuk północny: klatka gości przy trybunie głównej, reszta luźno
  arc(NORTH_ARC[0], GUEST_ARC[1], false, (a) => (a >= GUEST_ARC[0] ? [0.95, 'away'] : [0.35, 'home']));
  // łuk południowy, betonowa połowa przy trybunie głównej
  arc(SOUTH_CONCRETE[0], SOUTH_CONCRETE[1], true, () => [0.55, 'home']);
  // Galera, sekcja południowa: dolne rzędy betonowe (bez tunelu)
  for (let i = 0; i < 15; i++) {
    const x = R_TRACK_OUT + FRONT_WALK + (i + 0.5) * STEP_D, y = ROW0_H + i * STEP_H;
    for (let by = -41.6; by < -28.3; by += SPACING) {
      if (i < 10 && by > -39 && by < -33) continue;
      out.push({ x, y, z: -by, side: 'home', density: 0.9, zone: 'galera' });
    }
  }
  // trybuna główna, sektor górny: bez przejść w osiach przęseł i wyjść z tuneli
  for (let i = 0; i < UPPER_ROWS; i++) {
    const X = UPPER_X0 + (i + 0.55) * UPPER_DX, y = UPPER_Z0 + i * UPPER_DZ;
    for (let Y = 0.6; Y < 129.4; Y += SPACING) {
      const axis = (Math.floor(Y / BAY) + 0.5) * BAY;
      if (Math.abs(Y - axis) < 0.9) continue;
      if (i >= 2 && i < 11 && Math.abs(Y - axis) < 1.7) continue;
      out.push({ x: -45 - X, y, z: Y - 68, side: 'home', density: 0.5, zone: 'other' });
    }
  }
  return out;
}

/** krzesełka z modelu stadionu (instancje) */
function seats(stadium: THREE.Object3D): Spot[] {
  const out: Spot[] = [];
  const m = new THREE.Matrix4(), p = new THREE.Vector3();
  const seen = new Set<string>();
  stadium.updateMatrixWorld(true);
  stadium.traverse((o) => {
    const im = o as THREE.InstancedMesh;
    if (!im.isInstancedMesh) return;
    const name = (im.name || im.parent?.name || '').replace(/_Mesh(_\d+)?$/, '');
    const zone = SEAT_ZONES.find(([re]) => re.test(name));
    if (!zone || seen.has(name)) return;
    seen.add(name);
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, m);
      m.premultiply(im.matrixWorld);
      p.setFromMatrixPosition(m);
      out.push({ x: p.x, y: p.y, z: p.z, side: 'home', density: zone[1], zone: zone[2] });
    }
  });
  return out;
}

export class Crowd {
  readonly mesh: THREE.Mesh;
  private readonly uniforms = {
    uTime: { value: 0 },
    uState: { value: [0, 0] },          // klip: indeks w CLIPS (gospodarze, goście)
    uPrev: { value: [0, 0] },
    uChange: { value: [-100, -100] },
    uClips: { value: [] as THREE.Vector3[] },
    uLight: { value: 1 }
  };
  private time = 0;
  ready = false;
  count = 0;

  constructor(scene: THREE.Scene) {
    this.mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), new THREE.MeshBasicMaterial());
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** atlas i miejsca (stadion musi być już w scenie) */
  async load(stadium: THREE.Object3D) {
    if (this.ready) return;
    const [meta, body, scarf] = await Promise.all([
      fetch('assets/kibice.json').then((r) => r.json() as Promise<Meta>),
      new THREE.TextureLoader().loadAsync('assets/textures/kibice.webp'),
      new THREE.TextureLoader().loadAsync('assets/textures/kibice_szaliki.webp')
    ]);
    for (const t of [body, scarf]) {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
    }
    const spots = [...seats(stadium), ...terraces()];
    const byTag = new Map<string, number[]>();
    meta.chars.forEach((c, k) => byTag.set(c.tag ?? '', [...(byTag.get(c.tag ?? '') ?? []), k]));
    const keep = spots.filter((s, i) => rand(i + 1) < s.density);
    const n = keep.length;
    const pos = new Float32Array(n * 3), facing = new Float32Array(n), data = new Float32Array(n * 4), side = new Float32Array(n);
    keep.forEach((s, i) => {
      // przodem do najbliższego punktu boiska
      const tx = THREE.MathUtils.clamp(s.x, -PITCH_HW, PITCH_HW), tz = THREE.MathUtils.clamp(s.z, -PITCH_HL, PITCH_HL);
      const yaw = Math.atan2(tx - s.x, tz - s.z);
      // (stoi przed krzesełkiem: pół kroku ku boisku, z rozrzutem)
      const j = (rand(i * 7 + 3) - 0.5) * 0.12;
      pos.set([s.x + Math.sin(yaw) * 0.18 + j, s.y, s.z + Math.cos(yaw) * 0.18 - j], i * 3);
      facing[i] = yaw + (rand(i * 5 + 1) - 0.5) * 0.5;
      // postać: barwa ubrania wylosowana z udziałów strefy, potem jedna z postaci w tej barwie
      const shares = ZONE_TAGS[s.zone];
      let r = rand(i * 3 + 2), tag = shares[shares.length - 1][0];
      for (const [t, w] of shares) { if (r < w) { tag = t; break; } r -= w; }
      const pool = byTag.get(tag) ?? byTag.get('')!;
      const char = pool[Math.floor(rand(i * 19 + 4) * pool.length)];
      // (szaliki: w młynie i u gości prawie każdy, dalej co trzeci)
      const scarfP = s.density > 0.9 ? 0.85 : 0.35;
      data.set([char, rand(i * 11 + 5), rand(i * 13 + 7) < scarfP ? 1 : 0, 0.82 + rand(i * 17 + 9) * 0.3], i * 4);
      side[i] = s.side === 'away' ? 1 : 0;
    });
    const geo = this.mesh.geometry as THREE.InstancedBufferGeometry;
    const quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    geo.setAttribute('uv', quad.getAttribute('uv'));
    geo.setAttribute('aPos', new THREE.InstancedBufferAttribute(pos, 3));
    geo.setAttribute('aFacing', new THREE.InstancedBufferAttribute(facing, 1));
    geo.setAttribute('aData', new THREE.InstancedBufferAttribute(data, 4));
    geo.setAttribute('aSide', new THREE.InstancedBufferAttribute(side, 1));
    geo.instanceCount = n;
    this.count = n;
    this.uniforms.uClips.value = CLIPS.map((c) => new THREE.Vector3(...meta.clips[c]));

    const cols = meta.frames * 2, rows = meta.chars.length;
    const mat = new THREE.MeshBasicMaterial({ map: body, alphaTest: 0.5, transparent: false });
    mat.alphaToCoverage = true;
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms, { uScarf: { value: scarf } });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec3 aPos; attribute float aFacing; attribute vec4 aData; attribute float aSide;
          uniform float uTime; uniform int uState[2]; uniform int uPrev[2]; uniform float uChange[2];
          uniform vec3 uClips[${CLIPS.length}];
          varying vec2 vCell; varying float vScarf; varying float vTint;`)
        .replace('#include <uv_vertex>', `#include <uv_vertex>
          int side = int(aSide + 0.5);
          // stan trybuny; zmiana dociera do kibica z opóźnieniem z jego fazy (fala reakcji)
          float since = uTime - uChange[side];
          int clip = since > aData.y * 0.9 ? uState[side] : uPrev[side];
          vec3 c = uClips[clip];
          float rate = (1.0 + (aData.y - 0.5) * 0.3) / max(c.z, 0.2);
          float frame = floor(mod((uTime * rate + aData.y * 7.0) * c.y, c.y));
          vec3 toCam = cameraPosition - aPos;
          vec2 f = vec2(sin(aFacing), cos(aFacing));
          float back = dot(normalize(toCam.xz), f) < 0.0 ? 1.0 : 0.0;
          float col = back * ${meta.frames.toFixed(1)} + c.x + frame;
          vCell = vec2(col, aData.x);
          vScarf = aData.z;
          vTint = aData.w;`)
        .replace('#include <begin_vertex>', `
          vec2 d = normalize(toCam.xz + vec2(1e-4));
          vec3 right = vec3(d.y, 0.0, -d.x);
          vec3 transformed = aPos + right * position.x * ${meta.ortho[0].toFixed(3)} + vec3(0.0, position.y * ${meta.ortho[1].toFixed(3)}, 0.0);`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D uScarf; uniform float uLight;
          varying vec2 vCell; varying float vScarf; varying float vTint;`)
        .replace('#include <map_fragment>', `
          vec2 cuv = vec2((vCell.x + vMapUv.x) / ${cols.toFixed(1)}, 1.0 - (vCell.y + 1.0 - vMapUv.y) / ${rows.toFixed(1)});
          vec4 texel = texture2D(map, cuv);
          vec4 sc = texture2D(uScarf, cuv) * vScarf;
          texel.rgb = mix(texel.rgb * vTint, sc.rgb, sc.a);
          texel.a = max(texel.a, sc.a);
          diffuseColor *= texel;
          diffuseColor.rgb *= uLight;`);
    };
    mat.customProgramCacheKey = () => 'kibice';
    this.mesh.material = mat;
    this.ready = true;
  }

  setVisible(on: boolean) { this.mesh.visible = on && this.ready; }
  get visible() { return this.mesh.visible; }

  /** stan trybuny (`side`): klip animacji; reakcja rozchodzi się w ~1 s */
  set(side: Side, clip: Clip) {
    const k = side === 'home' ? 0 : 1, c = CLIPS.indexOf(clip);
    const u = this.uniforms;
    if (u.uState.value[k] === c) return;
    u.uPrev.value[k] = u.uState.value[k];
    u.uState.value[k] = c;
    u.uChange.value[k] = this.time;
  }

  /** jasność (dzień, noc pod jupiterami, pogoda) */
  setLight(v: number) { this.uniforms.uLight.value = v; }

  update(dt: number) {
    this.time += dt;
    this.uniforms.uTime.value = this.time;
  }
}

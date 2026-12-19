import * as THREE from 'three';

/**
 * Oprawa trybun (derby): sektorówki nad Galerą i w klatce gości, flagowisko biało-czerwono-białych chorągiewek na
 * tyczkach na Galerze, stroboskopy (wieczorem), race: racowisko na koronie Galery albo w klatce gości, pojedyncze
 * race rzucane między łukiem północnym a klatką. Bez świateł sceny: rdzeń racy jasny ponad 1 (bloom w src/postfx.ts),
 * czerwona poświata jako duża addytywna plama, dym z cząstek (billboardy) unoszony wiatrem.
 * Wymiary Galery jak w tools/build_horseshoe_bowl.py (x = 46,5 + rząd·1,1, y = 0,45 + rząd·0,337, z ∈ [−42, 42]).
 */
const STEP_D = 1.1, STEP_H = (6.8 - 0.45) / 19;
const galera = (row: number, z: number) => new THREE.Vector3(45 + 1.5 + (row + 0.5) * STEP_D, 0.45 + row * STEP_H, z);
/** łuk północny (środek z = −42), kąt od wschodu */
const northArc = (row: number, deg: number) => {
  const r = 45 + 1.5 + (row + 0.5) * STEP_D, a = deg * Math.PI / 180;
  return new THREE.Vector3(r * Math.cos(a), 0.45 + row * STEP_H, -(42 + r * Math.sin(a)));
};
const WIND = new THREE.Vector3(0.7, 0, -0.35);

function rand(seed: number) {
  const x = Math.sin(seed * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** miękka kula dymu / poświaty (płótno) */
function softTexture(noise: boolean) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const img = g.createImageData(64, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const dx = (x - 31.5) / 31.5, dy = (y - 31.5) / 31.5;
    let a = Math.max(0, 1 - Math.hypot(dx, dy));
    a = a * a * (3 - 2 * a);
    if (noise) a *= 0.65 + 0.35 * Math.sin(x * 0.7 + Math.sin(y * 0.5) * 3) * Math.sin(y * 0.6 + x * 0.2);
    const i = (y * 64 + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
    img.data[i + 3] = Math.max(0, Math.min(255, a * 255));
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** sektorówka: płótno z napisem (płótno 2D) */
function bannerTexture(kind: 'lks' | 'widzew') {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const g = c.getContext('2d')!;
  if (kind === 'lks') {
    // biało-czerwono-białe pasy, na czerwonym napis
    g.fillStyle = '#f2f0ea'; g.fillRect(0, 0, 1024, 512);
    g.fillStyle = '#b0101c'; g.fillRect(0, 150, 1024, 212);
    g.fillStyle = '#f2f0ea';
    g.font = 'bold 190px "Arial Black", Impact, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('ŁKS', 512, 262);
    g.fillStyle = '#b0101c';
    g.font = 'bold 64px "Arial Black", Impact, sans-serif';
    g.fillText('RYCERZE WIOSNY', 512, 80);
    g.fillText('GALERA', 512, 440);
  } else {
    g.fillStyle = '#b30f1a'; g.fillRect(0, 0, 1024, 512);
    g.fillStyle = '#f2f0ea'; g.fillRect(0, 200, 1024, 112);
    g.fillStyle = '#b30f1a';
    g.font = 'bold 120px "Arial Black", Impact, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('WIDZEW', 512, 258);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

interface Flare { pos: THREE.Vector3; t: number; life: number; vel: THREE.Vector3 | null; flight: number; seed: number; emit: number }
interface Puff { pos: THREE.Vector3; vel: THREE.Vector3; t: number; life: number; size: number; seed: number }

const MAX_FLARES = 40, MAX_PUFFS = 700, N_FLAGS = 140, N_STROBES = 26;

export class Tifo {
  readonly group = new THREE.Group();
  private time = 0;
  private night = false;
  private readonly uniforms = { uTime: { value: 0 }, uFlags: { value: 0 }, uStrobe: { value: 0 } };
  private flagsOn = 0;
  private flagMeshes: THREE.InstancedMesh[] = [];
  private strobeLeft = 0;
  // race i dym
  private flares: Flare[] = [];
  private puffs: Puff[] = [];
  private readonly coreMesh: THREE.InstancedMesh;
  private readonly glowMesh: THREE.InstancedMesh;
  private readonly smokeMesh: THREE.InstancedMesh;
  private readonly smokeAlpha: THREE.InstancedBufferAttribute;
  private readonly smokeTint: THREE.InstancedBufferAttribute;
  // sektorówki
  private readonly banners: { mesh: THREE.Mesh; u: { uRise: { value: number }; uTime: { value: number } }; left: number }[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();

  constructor(scene: THREE.Scene, private readonly camera: THREE.Camera) {
    scene.add(this.group);
    this.group.visible = false;
    // --- flagowisko: tyczka i chorągiewka biało-czerwono-biała, falowanie w shaderze
    const flagGeo = new THREE.PlaneGeometry(1.0, 0.62, 8, 2).translate(0.5, -0.31, 0);
    const pole = new THREE.CylinderGeometry(0.015, 0.015, 1.7, 4).translate(0, -0.85, 0);
    const flagMat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    flagMat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.uniforms.uTime;
      sh.uniforms.uFlags = this.uniforms.uFlags;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uFlags; varying float vBand;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float ph = uTime * 3.2 + float(gl_InstanceID) * 1.7;
          float k = position.x;                          // 0 przy tyczce .. 1 na końcu
          transformed.z += sin(ph - k * 4.0) * 0.16 * k;
          transformed.y += sin(ph * 0.7 - k * 3.0) * 0.04 * k;
          vBand = uv.y;
          // unoszenie i opuszczanie (uFlags 0..1, każda tyczka trochę w innej chwili): cała flaga zjeżdża
          // w dół, w tłum, machając do końca
          float up = clamp(uFlags * 1.5 - fract(float(gl_InstanceID) * 0.618) * 0.5, 0.0, 1.0);
          transformed.y -= (1.0 - up * up * (3.0 - 2.0 * up)) * 3.6;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vBand;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb = (vBand > 0.333 && vBand < 0.667) ? vec3(0.62, 0.03, 0.05) : vec3(0.86, 0.86, 0.84);`);
    };
    flagMat.customProgramCacheKey = () => 'flagowisko';
    const flags = new THREE.InstancedMesh(flagGeo, flagMat, N_FLAGS);
    const poleMat = new THREE.MeshLambertMaterial({ color: 0x8a8a84 });
    poleMat.onBeforeCompile = (sh) => {
      sh.uniforms.uFlags = this.uniforms.uFlags;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uFlags;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float up = clamp(uFlags * 1.5 - fract(float(gl_InstanceID) * 0.618) * 0.5, 0.0, 1.0);
          transformed.y -= (1.0 - up * up * (3.0 - 2.0 * up)) * 3.6;`);
    };
    poleMat.customProgramCacheKey = () => 'flagowisko-tyczki';
    const poles = new THREE.InstancedMesh(pole, poleMat, N_FLAGS);
    for (let i = 0; i < N_FLAGS; i++) {
      let z = -40 + rand(i + 1) * 80;
      if (Math.abs(Math.abs(z) - 36) < 3.5) z += 7;
      const p = galera(2 + Math.floor(rand(i * 3 + 1) * 16), z);
      p.y += 3.3;                                       // ręka + tyczka
      this.q.setFromEuler(new THREE.Euler(rand(i * 7) * 0.3 - 0.15, Math.PI / 2 + (rand(i * 5) - 0.5) * 0.8, rand(i * 11) * 0.3 - 0.15));
      this.m.compose(p, this.q, this.s.set(1, 1, 1));
      flags.setMatrixAt(i, this.m);
      poles.setMatrixAt(i, this.m);
    }
    flags.frustumCulled = poles.frustumCulled = false;
    this.group.add(flags, poles);
    this.flagMeshes = [flags, poles];

    // --- stroboskopy: migające punkty na Galerze (wieczorem)
    const strobeGeo = new THREE.PlaneGeometry(1, 1);
    const strobeMat = new THREE.ShaderMaterial({
      uniforms: { uTime: this.uniforms.uTime, uStrobe: this.uniforms.uStrobe, map: { value: softTexture(false) } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform float uTime, uStrobe; varying vec2 vUv; varying float vOn;
        float h(float n) { return fract(sin(n) * 43758.5453); }
        void main() {
          vUv = uv;
          float id = float(gl_InstanceID);
          vOn = uStrobe * step(0.72, h(floor(uTime * 11.0 + id * 3.1) + id * 7.7));
          vec4 c = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          c.xy += position.xy * 0.9;
          gl_Position = projectionMatrix * c;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D map; varying vec2 vUv; varying float vOn;
        void main() { if (vOn < 0.5) discard; gl_FragColor = vec4(vec3(9.0, 9.5, 10.0) * texture2D(map, vUv).a, 1.0); }`
    });
    const strobes = new THREE.InstancedMesh(strobeGeo, strobeMat, N_STROBES);
    for (let i = 0; i < N_STROBES; i++) {
      this.m.makeTranslation(galera(3 + Math.floor(rand(i * 13) * 15), -38 + rand(i * 17) * 76).add(new THREE.Vector3(0, 2.2, 0)));
      strobes.setMatrixAt(i, this.m);
    }
    strobes.frustumCulled = false;
    this.group.add(strobes);

    // --- race: rdzeń i poświata (addytywne, zwrócone do kamery), dym
    const glowTex = softTexture(false), smokeTex = softTexture(true);
    const billboard = (color: THREE.Color, map: THREE.Texture, opacity = 1) => {
      const mat = new THREE.MeshBasicMaterial({ map, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity, toneMapped: true, fog: false });
      return mat;
    };
    this.coreMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), billboard(new THREE.Color(8, 1.6, 1.1), glowTex), MAX_FLARES);
    this.glowMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), billboard(new THREE.Color(0.9, 0.18, 0.1), glowTex, 0.55), MAX_FLARES);
    const smokeGeo = new THREE.PlaneGeometry(1, 1);
    this.smokeAlpha = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PUFFS), 1);
    this.smokeTint = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PUFFS * 3), 3);
    smokeGeo.setAttribute('aAlpha', this.smokeAlpha);
    smokeGeo.setAttribute('aTint', this.smokeTint);
    const smokeMat = new THREE.MeshBasicMaterial({ map: smokeTex, transparent: true, depthWrite: false });
    smokeMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aAlpha; attribute vec3 aTint; varying float vA; varying vec3 vTint;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vA = aAlpha; vTint = aTint;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vA; varying vec3 vTint;')
        .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= vTint; diffuseColor.a *= vA;');
    };
    smokeMat.customProgramCacheKey = () => 'dym-rac';
    this.smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, MAX_PUFFS);
    for (const im of [this.coreMesh, this.glowMesh, this.smokeMesh]) {
      im.frustumCulled = false;
      im.count = 0;
      this.group.add(im);
    }
    this.coreMesh.renderOrder = 3;
    this.glowMesh.renderOrder = 3;
    this.smokeMesh.renderOrder = 4;

    // --- sektorówki: Galera (środek) i klatka gości
    this.addBanner('lks', galera(0, 0), galera(13, 0), 30);
    this.addBanner('widzew', northArc(1, 128), northArc(12, 128), 14);
  }

  /** płótno nad głowami: od rzędu przedniego `front` do tylnego `back`, szerokość w poprzek stoku */
  private addBanner(kind: 'lks' | 'widzew', front: THREE.Vector3, back: THREE.Vector3, width: number) {
    const along = back.clone().sub(front);
    const len = along.length();
    const geo = new THREE.PlaneGeometry(width, len, 40, 20);
    const u = { uRise: { value: 0 }, uTime: this.uniforms.uTime };
    const mat = new THREE.MeshLambertMaterial({ map: bannerTexture(kind), side: THREE.DoubleSide, transparent: false, alphaTest: 0.5 });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uRise; uniform float uTime; varying float vRise;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float k = uv.y;                                     // 0 z przodu .. 1 z tyłu
          vRise = uRise * 1.2 - (1.0 - k);
          transformed.z += sin(uTime * 1.3 + position.x * 0.35 + position.y * 0.5) * 0.35 + sin(uTime * 2.1 - position.x * 0.8) * 0.15;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRise;')
        .replace('#include <alphatest_fragment>', 'if (vRise < 0.0) discard;\n#include <alphatest_fragment>');
    };
    mat.customProgramCacheKey = () => `sektorowka-${kind}`;
    const mesh = new THREE.Mesh(geo, mat);
    // płaszczyzna wzdłuż stoku, 2,3 m nad stopniami (nad głowami)
    const mid = front.clone().add(back).multiplyScalar(0.5).add(new THREE.Vector3(0, 2.3, 0));
    const yAxis = along.clone().normalize();
    const xAxis = yAxis.clone().cross(new THREE.Vector3(0, 1, 0)).normalize();   // prawa strona płótna = prawa widza z murawy
    const zAxis = xAxis.clone().cross(yAxis).normalize();
    mesh.matrixAutoUpdate = false;
    mesh.matrix.makeBasis(xAxis, yAxis, zAxis).setPosition(mid);
    mesh.visible = false;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.banners.push({ mesh, u, left: 0 });
  }

  setVisible(on: boolean) { this.group.visible = on; if (!on) this.reset(); }
  setNight(n: boolean) { this.night = n; }

  reset() {
    this.flares = [];
    this.puffs = [];
    this.flagsOn = 0;
    this.strobeLeft = 0;
    for (const b of this.banners) { b.left = 0; b.u.uRise.value = 0; b.mesh.visible = false; }
  }

  /** sektorówka na `secs` s (0: Galera, 1: klatka gości) */
  banner(which: 0 | 1, secs: number) { this.banners[which].left = secs; }

  /** flagowisko na Galerze przez `secs` s */
  flags(secs: number) { this.flagsOn = Math.max(this.flagsOn, secs); }

  /** stroboskopy (tylko wieczorem) */
  strobe(secs: number) { this.strobeLeft = Math.max(this.strobeLeft, secs); }

  /** racowisko: `n` rac na koronie Galery albo w klatce gości */
  pyro(where: 'galera' | 'guest', n: number) {
    for (let i = 0; i < n; i++) {
      const seed = Math.random() * 1000;
      const pos = where === 'galera' ? galera(17 + Math.floor(rand(seed) * 3), -36 + (i + rand(seed + 1)) / n * 72) : northArc(2 + Math.floor(rand(seed) * 9), 114 + rand(seed + 2) * 29);
      pos.y += 2.0;
      this.addFlare(pos, null, 0, 40 + rand(seed + 3) * 25, i * 0.25 + rand(seed) * 0.8);
    }
  }

  /** rzucona raca: łuk północny (gospodarze) ↔ klatka gości */
  throwFlare(toGuest: boolean) {
    const from = northArc(4 + Math.floor(Math.random() * 6), toGuest ? 100 : 125).add(new THREE.Vector3(0, 2, 0));
    const to = northArc(2 + Math.floor(Math.random() * 8), toGuest ? 112 + Math.random() * 25 : 80 + Math.random() * 25);
    const T = 1.5;
    const v = to.clone().sub(from).divideScalar(T);
    v.y = (to.y + 0.2 - from.y + 0.5 * 9.81 * T * T) / T;
    this.addFlare(from, v, T, 25 + Math.random() * 15, 0);
  }

  private addFlare(pos: THREE.Vector3, vel: THREE.Vector3 | null, flight: number, life: number, delay: number) {
    if (this.flares.length >= MAX_FLARES) return;
    this.flares.push({ pos, t: -delay, life, vel, flight, seed: Math.random() * 100, emit: 0 });
  }

  update(dt: number) {
    if (!this.group.visible) return;
    this.time += dt;
    this.uniforms.uTime.value = this.time;
    // flagowisko: unoszone i opuszczane
    this.flagsOn = Math.max(0, this.flagsOn - dt);
    const fTarget = this.flagsOn > 0 ? 1 : 0;
    // stałe tempo (ok. 2 s w górę, 2,5 s w dół), po opuszczeniu flagowisko nie jest rysowane
    const fu = this.uniforms.uFlags;
    fu.value = fTarget > fu.value ? Math.min(1, fu.value + dt * 0.5) : Math.max(0, fu.value - dt * 0.4);
    for (const m of this.flagMeshes) m.visible = fu.value > 0;
    this.strobeLeft = Math.max(0, this.strobeLeft - dt);
    this.uniforms.uStrobe.value = this.strobeLeft > 0 && this.night ? 1 : 0;
    for (const b of this.banners) {
      b.left = Math.max(0, b.left - dt);
      const target = b.left > 0 ? 1 : 0;
      b.u.uRise.value += (target - b.u.uRise.value) * Math.min(1, dt * 0.35);
      b.mesh.visible = b.u.uRise.value > 0.01;
    }
    this.updateFlares(dt);
  }

  private updateFlares(dt: number) {
    const cam = this.camera;
    cam.getWorldQuaternion(this.q);
    let nc = 0;
    for (const f of this.flares) {
      f.t += dt;
      if (f.t < 0) continue;
      if (f.vel && f.t < f.flight) {
        f.pos.addScaledVector(f.vel, dt);
        f.vel.y -= 9.81 * dt;
      } else if (f.vel) { f.vel = null; f.pos.y += 0.1; }
      // dym: kilka kłębów na sekundę, w locie gęściej
      f.emit += dt * (f.vel ? 14 : 5);
      while (f.emit >= 1 && this.puffs.length < MAX_PUFFS) {
        f.emit -= 1;
        this.puffs.push({
          pos: f.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.3, 0.3, (Math.random() - 0.5) * 0.3)),
          vel: new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.7 + Math.random() * 0.5, (Math.random() - 0.5) * 0.4),
          t: 0, life: 9 + Math.random() * 6, size: 0.6, seed: Math.random()
        });
      }
      // rdzeń (migotanie) i poświata
      const flick = 0.75 + 0.25 * Math.sin(this.time * 31 + f.seed) * Math.sin(this.time * 17.3 + f.seed * 2);
      const fade = Math.min(1, (f.life - f.t) / 4);
      this.m.compose(f.pos, this.q, this.s.setScalar(0.45 * flick * fade));
      this.coreMesh.setMatrixAt(nc, this.m);
      this.m.compose(f.pos, this.q, this.s.setScalar((this.night ? 11 : 6) * flick * fade));
      this.glowMesh.setMatrixAt(nc, this.m);
      nc++;
    }
    this.flares = this.flares.filter((f) => f.t < f.life);
    this.coreMesh.count = this.glowMesh.count = nc;
    this.coreMesh.instanceMatrix.needsUpdate = this.glowMesh.instanceMatrix.needsUpdate = true;
    // dym: rośnie, rzednie, wiatr; czerwony przy racy, szary dalej
    let np = 0;
    for (const p of this.puffs) {
      p.t += dt;
      p.vel.lerp(WIND, Math.min(1, dt * 0.25));
      p.pos.addScaledVector(p.vel, dt);
      const a = p.t / p.life;
      p.size = 0.6 + a * 6.5;
      this.m.compose(p.pos, this.q, this.s.setScalar(p.size));
      this.smokeMesh.setMatrixAt(np, this.m);
      this.smokeAlpha.setX(np, Math.min(1, p.t * 2) * (1 - a) * (this.night ? 0.22 : 0.32));
      const red = Math.max(0, 1 - p.t / 2.2);
      const base = this.night ? 0.16 : 0.72;   // nocą dym tylko podświetlony jupiterami, ciemniejszy od kibiców
      this.smokeTint.setXYZ(np, base + red * 0.6, base * (1 - red * 0.6), base * (1 - red * 0.7));
      np++;
    }
    this.puffs = this.puffs.filter((p) => p.t < p.life);
    this.smokeMesh.count = np;
    this.smokeMesh.instanceMatrix.needsUpdate = true;
    this.smokeAlpha.needsUpdate = this.smokeTint.needsUpdate = true;
  }
}

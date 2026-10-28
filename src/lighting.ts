import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';

// Oś długa stadionu jest odchylona od północy geograficznej o 24,92° na zachód (docs/zrodla.md).
// Układ sceny: x — wschód stadionu, -z — północ stadionu (Y w Blenderze).
const STADIUM_AXIS_DEG = 24.92;
const LODZ = { lat: 51.759, lon: 19.457 };
// Pochmurne popołudnie meczowe: 17.09.2011, 16:00 CEST
const AFTERNOON = new Date('2011-09-17T14:00:00Z');

const DAY = {
  fog: 0xaab2b9,
  fogDensity: 0.0012,          // bloki za torami (500–900 m) przebijają się przez lekką mgiełkę
  exposure: 0.85,
  environmentIntensity: 1.0,
  sunIntensity: 1.1,           // zachmurzenie: słońce rozproszone, cienie miękkie
  sunColor: 0xfff4e6
};
const NIGHT = {
  background: 0x070b12,
  fog: 0x070b12,
  fogDensity: 0.005,
  exposure: 1.0,
  environmentIntensity: 0.03,
  sunIntensity: 0.0,
  jupiterIntensity: 8000.0
};

/** Azymut (od północy, zgodnie z ruchem wskazówek) i wysokość słońca w stopniach — przybliżenie NOAA. */
export function solarAngles(date: Date, latDeg: number, lonDeg: number) {
  const rad = Math.PI / 180;
  const d = date.getTime() / 86400000 - 10957.5;                    // dni od J2000.0
  const g = (357.529 + 0.98560028 * d) * rad;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * rad;
  const e = (23.439 - 0.00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  const H = (gmst * 15 + lonDeg) * rad - ra;
  const lat = latDeg * rad;
  const el = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H) * Math.cos(dec), Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.sin(lat) * Math.cos(H));
  return { azimuth: (az / rad + 360) % 360, elevation: el / rad };
}

/** Kierunek do słońca w układzie sceny (uwzględnia obrót osi stadionu względem północy). */
export function sunDirection(date: Date): THREE.Vector3 {
  const { azimuth, elevation } = solarAngles(date, LODZ.lat, LODZ.lon);
  const b = THREE.MathUtils.degToRad(azimuth + STADIUM_AXIS_DEG);
  const el = THREE.MathUtils.degToRad(elevation);
  return new THREE.Vector3(Math.sin(b) * Math.cos(el), Math.sin(el), -Math.cos(b) * Math.cos(el));
}

// Jupitery: głowice masztów (pozycje jak w tools/build_full_stadium.py, układ sceny)
export const JUPITER_POSITIONS = [
  new THREE.Vector3(-68.0, 48.2,  82.0), // SW
  new THREE.Vector3(-68.0, 48.2, -82.0), // NW
  new THREE.Vector3( 68.0, 48.2,  61.5), // SE — ortofotomapa
  new THREE.Vector3( 68.0, 48.2, -61.5)  // NE — ortofotomapa
];

interface TrackedEmissive {
  mat: THREE.MeshStandardMaterial;
  day: { color: THREE.Color; intensity: number };
  night: { color: THREE.Color; intensity: number };
  pulse: boolean;
}

/** Pionowy gradient alfa dla stożków światła (u góry przy głowicy jasno, przy murawie zanika). */
function coneAlphaMap(): THREE.DataTexture {
  const n = 64;
  const data = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const v = Math.pow(i / (n - 1), 1.6) * 255;
    data.set([v, v, v, 255], i * 4);
  }
  const tex = new THREE.DataTexture(data, 1, n);
  tex.needsUpdate = true;
  return tex;
}

/** Barwa lamp sodowych (ok. 2000 K, jak latarnie w projekcie mir). */
const SODIUM = new THREE.Color(1.0, 0.52, 0.16);

/** Miękka okrągła plama (alfa maleje od środka) dla świateł latarni na jezdni. */
function poolTexture(): THREE.DataTexture {
  const n = 64;
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const r = Math.hypot(i - (n - 1) / 2, j - (n - 1) / 2) / ((n - 1) / 2);
      const v = Math.pow(Math.max(0, 1 - r), 1.8) * 255;
      data.set([v, v, v, 255], (j * n + i) * 4);
    }
  }
  const tex = new THREE.DataTexture(data, n, n);
  tex.needsUpdate = true;
  return tex;
}

export class Lighting {
  isNight = false;

  private readonly sun = new THREE.DirectionalLight(DAY.sunColor, DAY.sunIntensity);
  private readonly spots: THREE.SpotLight[] = [];
  private readonly glows: THREE.Sprite[] = [];
  private readonly cones: THREE.Mesh[] = [];
  private readonly emissives: TrackedEmissive[] = [];
  private readonly nightOnly: THREE.Object3D[] = [];
  private skyTexture: THREE.Texture | null = null;

  constructor(private readonly scene: THREE.Scene, private readonly renderer: THREE.WebGLRenderer) {
    renderer.toneMapping = THREE.NeutralToneMapping;   // AgX zbyt mocno odbarwiał pochmurną scenę
    renderer.toneMappingExposure = DAY.exposure;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Scena i światła są statyczne: mapy cieni liczone raz (refreshShadows), nie w każdej klatce
    renderer.shadowMap.autoUpdate = false;

    this.setupSun();
    this.setupJupiters();
    this.applyDay();
  }

  /** Niebo HDRI (Poly Haven „Overcast Soil”, CC0) jako tło i oświetlenie otoczenia (IBL). */
  loadSky(url: string): Promise<void> {
    return new HDRLoader().loadAsync(url).then((hdr) => {
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromEquirectangular(hdr).texture;
      pmrem.dispose();
      this.skyTexture = hdr;
      if (!this.isNight) this.applyDay();
    });
  }

  private setupSun() {
    const dir = sunDirection(AFTERNOON);
    const s = this.sun;
    s.position.copy(dir).multiplyScalar(250);
    s.target.position.set(-10, 0, 0);       // środek ciężaru stadionu z trybuną główną
    s.position.add(s.target.position);
    s.castShadow = true;
    s.shadow.mapSize.set(4096, 4096);
    s.shadow.camera.near = 50;
    s.shadow.camera.far = 500;
    const half = 135;                       // obejmuje trybunę główną (do x ≈ −87), podkowę i maszty
    Object.assign(s.shadow.camera, { left: -half, right: half, top: half, bottom: -half });
    s.shadow.bias = -0.0004;
    s.shadow.normalBias = 0.05;
    s.shadow.radius = 3;
    this.scene.add(s, s.target);
  }

  private setupJupiters() {
    const glowTexture = new THREE.TextureLoader().load('assets/textures/floodlight_glow.png');
    const alphaMap = coneAlphaMap();
    const aim = new THREE.Vector3(0, 0, 0);

    JUPITER_POSITIONS.forEach((pos) => {
      const spot = new THREE.SpotLight(0xfffae8, 0.0);
      spot.position.copy(pos);
      spot.target.position.copy(aim);
      spot.angle = Math.PI / 3.8;
      spot.penumbra = 0.55;
      spot.distance = 260;
      this.scene.add(spot, spot.target);
      this.spots.push(spot);

      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false
      }));
      glow.position.copy(pos);
      glow.scale.set(34, 34, 1);
      this.scene.add(glow);
      this.glows.push(glow);

      // Smuga światła: otwarty stożek od głowicy w stronę murawy (addytywny, widoczny tylko nocą)
      const length = pos.distanceTo(aim) * 0.6;
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(11, length, 32, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xfff3dc, alphaMap, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending,
          depthWrite: false, side: THREE.DoubleSide, fog: false
        })
      );
      const dir = aim.clone().sub(pos).normalize();
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);  // wierzchołek stożka w głowicy
      cone.position.copy(pos).addScaledVector(dir, length / 2);
      cone.visible = false;
      this.scene.add(cone);
      this.cones.push(cone);
    });
  }

  /**
   * Latarnie uliczne (głowice w three.js, płasko [x, y, z, ...]): nocą poświata opraw (punkty z teksturą blasku)
   * i plamy sodowego światła na jezdni. Bez prawdziwych świateł — setki lamp to setki przebiegów cieniowania.
   */
  addStreetLamps(heads: number[], groundY = 0.0) {
    const n = heads.length / 3;
    const glowGeo = new THREE.BufferGeometry();
    glowGeo.setAttribute('position', new THREE.Float32BufferAttribute(heads, 3));
    const glow = new THREE.Points(glowGeo, new THREE.PointsMaterial({
      map: new THREE.TextureLoader().load('assets/textures/floodlight_glow.png'), color: SODIUM, size: 5.5,
      transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    const pools = new THREE.InstancedMesh(
      new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: SODIUM, alphaMap: poolTexture(), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending,
        depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
      }),
      n
    );
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const r = (heads[i * 3 + 1] - groundY) * 1.25;          // promień plamy ~ wysokość oprawy
      m.makeScale(r, 1, r).setPosition(heads[i * 3], groundY + 0.02, heads[i * 3 + 2]);
      pools.setMatrixAt(i, m);
    }
    for (const o of [glow, pools]) {
      o.visible = this.isNight;
      o.frustumCulled = false;
      this.scene.add(o);
      this.nightOnly.push(o);
    }
  }

  /** Materiały świecące z modelu: reflektory, światło ostrzegawcze, tablica wyników, oprawy latarni. */
  trackModel(model: THREE.Object3D) {
    const rules: [string, TrackedEmissive['day'], TrackedEmissive['night'], boolean][] = [
      ['Lamp_Glow', { color: new THREE.Color(0x222222), intensity: 0.0 }, { color: new THREE.Color(0xffffff), intensity: 25.0 }, false],
      ['Beacon', { color: new THREE.Color(0x220000), intensity: 0.2 }, { color: new THREE.Color(0xff1111), intensity: 8.0 }, true],
      ['Board_Historic', { color: new THREE.Color(0x000000), intensity: 0.0 }, { color: new THREE.Color(0xffffff), intensity: 2.2 }, false],
      ['Swietlowka', { color: new THREE.Color(0xe8f4ff), intensity: 3.0 }, { color: new THREE.Color(0xe8f4ff), intensity: 3.0 }, false],
      ['Lampa_Sodowa', { color: new THREE.Color(0x000000), intensity: 0.0 }, { color: SODIUM, intensity: 6.0 }, false]
    ];
    const seen = new Set<THREE.Material>();
    model.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        const std = m as THREE.MeshStandardMaterial;
        if (!std?.isMeshStandardMaterial || seen.has(std)) continue;
        seen.add(std);
        const rule = rules.find(([key]) => std.name.includes(key));
        if (rule) this.emissives.push({ mat: std, day: rule[1], night: rule[2], pulse: rule[3] });
      }
    });
    this.applyEmissives();
  }

  setNight(night: boolean) {
    this.isNight = night;
    if (night) this.applyNight(); else this.applyDay();
  }

  /** Przelicza mapy cieni w najbliższej klatce — po wczytaniu modelu i przy zmianie dnia/nocy. */
  refreshShadows() {
    this.renderer.shadowMap.needsUpdate = true;
  }

  update(time: number) {
    if (!this.isNight) return;
    const pulse = 0.75 + 0.25 * Math.sin(time * 4.0);
    for (const e of this.emissives) if (e.pulse) e.mat.emissiveIntensity = e.night.intensity * pulse;
  }

  private applyDay() {
    const sc = this.scene;
    sc.background = this.skyTexture ?? new THREE.Color(DAY.fog);
    sc.environmentIntensity = DAY.environmentIntensity;
    sc.backgroundIntensity = 1.0;
    sc.fog = new THREE.FogExp2(DAY.fog, DAY.fogDensity);
    this.renderer.toneMappingExposure = DAY.exposure;
    this.sun.intensity = DAY.sunIntensity;
    this.spots.forEach((l) => { l.intensity = 0; l.castShadow = false; });
    // Ukryte, nie tylko przezroczyste: GTAO rysuje normalne wszystkich widocznych obiektów
    this.glows.forEach((g) => { g.material.opacity = 0; g.visible = false; });
    this.cones.forEach((c) => (c.visible = false));
    this.nightOnly.forEach((o) => (o.visible = false));
    this.applyEmissives();
    this.refreshShadows();
  }

  private applyNight() {
    const sc = this.scene;
    sc.background = new THREE.Color(NIGHT.background);
    sc.environmentIntensity = NIGHT.environmentIntensity;
    sc.fog = new THREE.FogExp2(NIGHT.fog, NIGHT.fogDensity);
    this.renderer.toneMappingExposure = NIGHT.exposure;
    this.sun.intensity = NIGHT.sunIntensity;
    // cień tylko z jednego masztu — każdy reflektor z cieniem to osobny render sceny
    this.spots.forEach((l, idx) => { l.intensity = NIGHT.jupiterIntensity; l.castShadow = idx === 0; });
    this.glows.forEach((g) => { g.material.opacity = 0.95; g.visible = true; });
    this.cones.forEach((c) => {
      c.visible = true;
      (c.material as THREE.MeshBasicMaterial).opacity = 0.045;
    });
    this.nightOnly.forEach((o) => (o.visible = true));
    this.applyEmissives();
    this.refreshShadows();
  }

  private applyEmissives() {
    for (const e of this.emissives) {
      const s = this.isNight ? e.night : e.day;
      e.mat.emissive.copy(s.color);
      e.mat.emissiveIntensity = s.intensity;
    }
  }
}

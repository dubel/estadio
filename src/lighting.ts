import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import type { Beam } from './postfx';
import { AtmosphereSky, Lightning, PRESETS, Rain, type Weather } from './weather';

// Oś długa stadionu jest odchylona od północy geograficznej o 24,92° na zachód (docs/zrodla.md).
// Układ sceny: x — wschód stadionu, -z — północ stadionu (Y w Blenderze).
const STADIUM_AXIS_DEG = 24.92;
const LODZ = { lat: 51.759, lon: 19.457 };
// Pora dnia, słońce, niebo i mgła zależą od pogody: presety w src/weather.ts
const NIGHT = {
  exposure: 1.0,
  jupiterIntensity: 8000.0,
  // Odbicie od oświetlonej murawy (albedo ok. 0,2) na trybuny i spody daszków: tanie „GI” zamiast odbić
  bounceGround: 0x2c3a1c,
  bounceSky: 0x05070c,
  bounceIntensity: 0.55,
  bloom: 1.0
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

// Świetlówki w tunelach trybuny głównej (14 przęseł, tools/build_grandstand.py): po dwie na ścianie bocznej
// tunelu (u wejścia z hali i w połowie biegu), 2,6 m nad schodami. Układ trybuny: x lokalne = -45 - x sceny
// (obrót o 180°), oś przęsła b w z = (b + ½)·130/14 - 68 (trybuna 3 m na północ od osi boiska).
const TUNNEL_BAYS = 14;
const TUNNEL_LAMP_LOCAL_X = [26.3, 21.5];             // bieg schodów od hali (27,5) do wylotu (16,2)
const TUNNEL_STAIR_SLOPE = 0.2933 / 0.42;             // VOM_RISE / VOM_TREAD
const TUNNEL_STAIR_START = 27.51;                     // vom_x_start: początek biegu schodów w hali
const TUNNEL_WALL_OFFSET = 0.9;                       // tunel 2,4 m, ściana 0,25 m
const tunnelAxis = (b: number, localX: number) => new THREE.Vector3(
  -45 - localX,
  (TUNNEL_STAIR_START - localX) * TUNNEL_STAIR_SLOPE + 2.6,
  (b + 0.5) * 130 / TUNNEL_BAYS - 68
);
const TUNNEL_LAMP = { intensity: 6.0, distance: 10.0, color: 0xe8f0ff };

export class Lighting {
  isNight = false;
  weather: Weather = 'pochmurno';

  private readonly sun = new THREE.DirectionalLight(0xffffff, 1);
  private sunDate: Date | null = null;
  private readonly atmosphere = new AtmosphereSky();
  private readonly rain = new Rain();
  readonly lightning = new Lightning();
  private flash = 0;
  private readonly spots: THREE.SpotLight[] = [];
  private readonly bounce = new THREE.HemisphereLight(NIGHT.bounceSky, NIGHT.bounceGround, NIGHT.bounceIntensity);
  private readonly emissives: TrackedEmissive[] = [];
  // Bank dwóch świateł punktowych przypinanych nocą do świetlówek najbliższych kamery (wzór: Nocturne): stała
  // liczba świateł, więc bez przebudowy shaderów; envelope wygasza slot przed przepięciem, bez skoków światła.
  private readonly tunnelLamps = Array.from({ length: TUNNEL_BAYS }, (_, b) =>
    TUNNEL_LAMP_LOCAL_X.map((x) => tunnelAxis(b, x))).flat();
  private readonly interior = Array.from({ length: 2 }, () => ({
    light: new THREE.PointLight(TUNNEL_LAMP.color, 0, TUNNEL_LAMP.distance, 2), lamp: -1, envelope: 0
  }));
  private tubes: THREE.InstancedMesh | null = null;
  private readonly nightOnly: THREE.Object3D[] = [];
  private skyTexture: THREE.Texture | null = null;
  private skyEnvironment: THREE.Texture | null = null;

  constructor(private readonly scene: THREE.Scene, private readonly renderer: THREE.WebGLRenderer) {
    renderer.toneMapping = THREE.NeutralToneMapping;   // AgX zbyt mocno odbarwiał pochmurną scenę
    renderer.toneMappingExposure = PRESETS.pochmurno.day.exposure;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Scena i światła są statyczne: mapy cieni liczone raz (refreshShadows), nie w każdej klatce
    renderer.shadowMap.autoUpdate = false;

    this.setupSun();
    this.setupJupiters();
    this.setupTunnelLamps();
    scene.add(this.atmosphere.mesh, this.rain.mesh);
    this.applyDay();
  }

  /** Niebo HDRI (Poly Haven „Overcast Soil”, CC0) jako tło i oświetlenie otoczenia (IBL). */
  loadSky(url: string): Promise<void> {
    return new HDRLoader().loadAsync(url).then((hdr) => {
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.skyEnvironment = pmrem.fromEquirectangular(hdr).texture;
      pmrem.dispose();
      this.skyTexture = hdr;
      if (!this.isNight) this.applyDay();
    });
  }

  private setupSun() {
    const s = this.sun;
    s.target.position.set(-10, 0, 0);       // środek ciężaru stadionu z trybuną główną
    s.castShadow = true;
    s.shadow.mapSize.set(4096, 4096);
    s.shadow.camera.near = 50;
    s.shadow.camera.far = 500;
    const half = 135;                       // obejmuje trybunę główną (do x ≈ −87), podkowę i maszty
    Object.assign(s.shadow.camera, { left: -half, right: half, top: half, bottom: -half });
    s.shadow.bias = -0.0004;
    s.shadow.normalBias = 0.05;
    this.scene.add(s, s.target);
  }

  /** Słońce na dzień i godzinę presetu (Łódź); niebo atmosfery za nim */
  private placeSun(date: Date) {
    if (this.sunDate === date) return;
    this.sunDate = date;
    const dir = sunDirection(date);
    this.sun.position.copy(dir).multiplyScalar(250).add(this.sun.target.position);
    this.atmosphere.setSun(dir);
  }

  private get preset() {
    return PRESETS[this.weather];
  }

  /** Natężenie deszczu 0..1 (src/ambience.ts) */
  get rainAmount() {
    return this.preset.rain;
  }

  /** Mokra murawa 0..1 (src/pitch.ts) */
  get wetness() {
    return this.preset.wet;
  }

  setWeather(w: Weather) {
    this.weather = w;
    if (this.isNight) this.applyNight(); else this.applyDay();
  }

  /** IBL nieba w dzień: HDRI pochmurnego nieba albo niebo z modelu atmosfery (upał) */
  private dayEnvironment() {
    return this.preset.day.sky === 'atmosfera' ? this.atmosphere.environment(this.renderer) : this.skyEnvironment;
  }

  /**
   * Jupitery: po jednym SpotLight na maszt (45 reflektorów głowicy liczonych jak jedno źródło), każdy z cieniem.
   * Mapy cieni są statyczne (liczone raz przy zmianie dnia/nocy), więc w klatce kosztuje tylko ich próbkowanie,
   * a cztery cienie bramek i ogrodzeń rozchodzą się gwiazdą jak na prawdziwym stadionie. Poświata głowic i smugi
   * w powietrzu to rozpraszanie w src/postfx.ts (Lighting.beams), bez sprite'ów i stożków.
   */
  private setupJupiters() {
    const aim = new THREE.Vector3(0, 0, 0);
    JUPITER_POSITIONS.forEach((pos) => {
      const spot = new THREE.SpotLight(0xfff4e0, NIGHT.jupiterIntensity);
      spot.position.copy(pos);
      spot.target.position.copy(aim);
      spot.angle = Math.PI / 3.8;
      spot.penumbra = 0.55;
      spot.distance = 260;
      spot.castShadow = true;
      spot.shadow.mapSize.set(2048, 2048);
      spot.shadow.camera.near = 20;
      spot.shadow.camera.far = 260;
      spot.shadow.bias = -0.0002;
      spot.shadow.normalBias = 0.04;
      spot.visible = false;
      this.scene.add(spot, spot.target);
      this.spots.push(spot);
    });
    this.bounce.visible = false;
    this.scene.add(this.bounce);
  }

  private setupTunnelLamps() {
    const tube = new THREE.BoxGeometry(1.2, 0.07, 0.07).rotateZ(Math.atan(TUNNEL_STAIR_SLOPE));  // wzdłuż biegu schodów
    this.tubes = new THREE.InstancedMesh(tube, new THREE.MeshBasicMaterial({ color: 0x9a9ea4 }), this.tunnelLamps.length);
    this.tunnelLamps.forEach((p, i) =>
      this.tubes!.setMatrixAt(i, new THREE.Matrix4().setPosition(p.x, p.y, p.z + TUNNEL_WALL_OFFSET - 0.04)));
    this.scene.add(this.tubes);
    for (const s of this.interior) {
      s.light.visible = false;
      this.scene.add(s.light);
    }
  }

  /** Nocą przypina bank świateł do dwóch świetlówek najbliższych oka. */
  private updateInterior(eye: THREE.Vector3, dt: number) {
    const near = this.tunnelLamps.map((p, i) => [p.distanceToSquared(eye), i])
      .sort((a, b) => a[0] - b[0]).slice(0, this.interior.length).map(([, i]) => i);
    for (const s of this.interior) {
      const keep = near.includes(s.lamp);
      s.envelope = THREE.MathUtils.clamp(s.envelope + (keep ? dt : -dt) * 5, 0, 1);
      if (!keep && s.envelope === 0) {
        const free = near.find((i) => !this.interior.some((o) => o.lamp === i));
        if (free !== undefined) {
          s.lamp = free;
          s.light.position.copy(this.tunnelLamps[free]);   // na osi tunelu: bez gorącej plamy na ścianie
        }
      }
      s.light.intensity = TUNNEL_LAMP.intensity * THREE.MathUtils.smoothstep(s.envelope, 0, 1);
    }
  }

  /**
   * Źródła miękkich cieni na murawie dla obiektów spoza statycznych map cieni (zawodnicy, piłki, src/team.ts):
   * w dzień słońce (kierunek do słońca), nocą cztery maszty (pozycje głowic).
   */
  groundShadowSources(): { direction?: THREE.Vector3; position?: THREE.Vector3; strength: number }[] {
    if (this.isNight) return this.spots.map((s) => ({ position: s.position, strength: 0.28 }));
    return [{ direction: this.sun.position.clone().sub(this.sun.target.position).normalize(), strength: this.preset.day.shadow }];
  }

  /** Reflektory dla rozpraszania w powietrzu (src/postfx.ts); pusto w dzień. */
  get beams(): Beam[] {
    if (!this.isNight) return [];
    return this.spots.map((s) => ({
      position: s.position,
      direction: s.target.position.clone().sub(s.position).normalize(),
      color: s.color.clone().multiplyScalar(s.intensity),
      cosOuter: Math.cos(s.angle),
      cosInner: Math.cos(s.angle * (1 - s.penumbra))
    }));
  }

  get haze() {
    return this.isNight ? this.preset.night.haze : 0;
  }

  get bloom() {
    return this.isNight ? NIGHT.bloom : 0;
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

  update(time: number, dt: number, eye: THREE.Vector3) {
    const p = this.preset;
    // błyskawice: rozjaśnione niebo i światło otoczenia (nocą odbicie od murawy), krótkie serie
    const f = this.lightning.update(dt, p.lightning);
    if (f > 0 || this.flash > 0) {
      const sc = this.scene;
      if (this.isNight) {
        this.bounce.intensity = NIGHT.bounceIntensity + 6 * f;
        this.bounce.color.setHex(NIGHT.bounceSky).lerp(new THREE.Color(0x9fb0d0), Math.min(1, f));
        (sc.background as THREE.Color).setHex(p.night.background).lerp(new THREE.Color(0x3a4458), f);
      } else {
        sc.environmentIntensity = p.day.environment * (1 + 5 * f);
        sc.backgroundIntensity = p.day.background * (1 + 6 * f);
      }
      this.flash = f;
    }
    this.rain.update(dt, eye, p.rain, (this.isNight ? 0.55 : 1) + 2 * f);
    if (!this.isNight) return;
    this.updateInterior(eye, dt);
    const pulse = 0.75 + 0.25 * Math.sin(time * 4.0);
    for (const e of this.emissives) if (e.pulse) e.mat.emissiveIntensity = e.night.intensity * pulse;
  }

  private applyDay() {
    const sc = this.scene;
    const d = this.preset.day;
    this.placeSun(d.date);
    this.sun.intensity = d.sunIntensity;
    this.sun.color.setHex(d.sunColor);
    this.sun.shadow.radius = d.shadowRadius;
    // tło: HDRI, niebo z modelu atmosfery (kostka w scenie) albo jednolita mgła
    this.atmosphere.mesh.visible = d.sky === 'atmosfera';
    sc.background = d.sky === 'hdri' ? (this.skyTexture ?? new THREE.Color(d.fog))
      : d.sky === 'mgla' ? new THREE.Color(d.fog) : null;
    sc.environmentIntensity = d.environment;
    sc.backgroundIntensity = d.background;
    sc.fog = new THREE.FogExp2(d.fog, d.fogDensity);
    this.renderer.toneMappingExposure = d.exposure;
    this.showLights(false);
    (this.tubes!.material as THREE.MeshBasicMaterial).color.set(0x9a9ea4);
    this.nightOnly.forEach((o) => (o.visible = false));
    this.applyEmissives();
    this.refreshShadows();
  }

  private applyNight() {
    const sc = this.scene;
    const n = this.preset.night;
    this.atmosphere.mesh.visible = false;
    sc.background = new THREE.Color(n.background);
    sc.fog = new THREE.FogExp2(n.fog, n.fogDensity);
    this.bounce.intensity = NIGHT.bounceIntensity;
    this.bounce.color.setHex(NIGHT.bounceSky);
    this.renderer.toneMappingExposure = NIGHT.exposure;
    this.showLights(true);
    (this.tubes!.material as THREE.MeshBasicMaterial).color.set(TUNNEL_LAMP.color).multiplyScalar(4);
    this.nightOnly.forEach((o) => (o.visible = true));
    this.applyEmissives();
    this.refreshShadows();
  }

  /**
   * Ukryte, nie z zerowym natężeniem: niewidoczne światło (i jego mapa cieni) nie wchodzi do shaderów materiałów —
   * w dzień nie liczymy czterech reflektorów, nocą cienia słońca. Nocą też bez IBL dziennego nieba (−1,2 ms na
   * Radeonie 860M; odbijało niebo w dzień), światło otoczenia daje odbicie od murawy. Koszt: osobne warianty shaderów
   * (warmup).
   */
  private showLights(night: boolean) {
    this.scene.environment = night ? null : this.dayEnvironment();
    this.sun.visible = !night;
    this.spots.forEach((l) => (l.visible = night));
    this.bounce.visible = night;
    this.interior.forEach((s) => (s.light.visible = night));
  }

  /**
   * Kompiluje w tle warianty shaderów drugiej pory (inny zestaw świateł = inne programy), żeby pierwsze [L]
   * nie przycinało (ok. 250 ms na Radeonie 860M). `target`: cel, do którego rysowana jest scena (ten sam format).
   */
  warmup(camera: THREE.Camera, target: THREE.WebGLRenderTarget): Promise<unknown> {
    const previous = this.renderer.getRenderTarget();
    this.showLights(!this.isNight);
    this.renderer.setRenderTarget(target);
    const done = this.renderer.compileAsync(this.scene, camera);   // część synchroniczna zbiera światła teraz
    this.renderer.setRenderTarget(previous);
    this.showLights(this.isNight);
    return done;
  }

  private applyEmissives() {
    for (const e of this.emissives) {
      const s = this.isNight ? e.night : e.day;
      e.mat.emissive.copy(s.color);
      e.mat.emissiveIntensity = s.intensity;
    }
  }
}

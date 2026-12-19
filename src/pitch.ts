import * as THREE from 'three';

/**
 * Murawa boiska w shaderze (zamiast wypalonej tekstury z pasami): kolor murawy z własnej palety, struktura źdźbeł
 * z luminancji Grass001 w dwóch skalach (bez widocznych powtórzeń) i duże plamy zróżnicowania; pasy koszenia
 * zależne od kierunku patrzenia (źdźbła położone w stronę widza są ciemniejsze, od widza jaśniejsze — z drugiej
 * strony boiska pasy się zamieniają); wydeptane pole bramkowe, okolice punktów karnych i środka z prześwitami błota;
 * mokra murawa (ciemniejsza, z połyskiem, błoto w kałużach) w deszczu.
 * Układ: x na wschód (linie boczne ±34 m), z wzdłuż boiska (linie bramkowe ±52,5 m), środek w (0, 0, 0).
 */
export const GLSL_PITCH = /* glsl */ `
  float pHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float pNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(pHash(i), pHash(i + vec2(1, 0)), u.x), mix(pHash(i + vec2(0, 1)), pHash(i + vec2(1, 1)), u.x), u.y);
  }
  float pFbm(vec2 p) { return 0.5 * pNoise(p) + 0.3 * pNoise(p * 2.03 + 17.1) + 0.2 * pNoise(p * 4.11 + 3.7); }
  // wydeptanie: elipsa wokół punktu, (promień w x, promień w z)
  float pWear(vec2 p, vec2 c, vec2 r) { vec2 d = (p - c) / r; return 1.0 - smoothstep(0.35, 1.0, length(d)); }
  // linie boiska (105 × 68 m, szerokość 12 cm): 1 na linii — źdźbła tam są pomalowane na biało
  float pSeg(float v, float lo, float hi) { return step(lo, v) * step(v, hi); }
  float pitchLine(vec2 p) {
    const float W = 0.06;
    vec2 a = abs(p);
    float l = 0.0;
    l = max(l, step(abs(a.x - 34.0), W) * pSeg(a.y, 0.0, 52.5 + W));             // linie boczne
    l = max(l, step(abs(a.y - 52.5), W) * pSeg(a.x, 0.0, 34.0 + W));             // bramkowe
    l = max(l, step(abs(p.y), W) * pSeg(a.x, 0.0, 34.0));                        // środkowa
    l = max(l, step(abs(length(p) - 9.15), W));                                  // koło środkowe
    l = max(l, step(length(p), 0.11));                                           // punkt środkowy
    l = max(l, step(abs(a.x - 20.16), W) * pSeg(a.y, 36.0, 52.5));               // pole karne: boki
    l = max(l, step(abs(a.y - 36.0), W) * pSeg(a.x, 0.0, 20.16 + W));            // pole karne: czoło
    l = max(l, step(abs(a.x - 9.16), W) * pSeg(a.y, 47.0, 52.5));                // pole bramkowe: boki
    l = max(l, step(abs(a.y - 47.0), W) * pSeg(a.x, 0.0, 9.16 + W));             // pole bramkowe: czoło
    vec2 spot = vec2(0.0, 41.5);
    l = max(l, step(length(vec2(a.x, a.y) - spot), 0.11));                       // punkty karne
    l = max(l, step(abs(length(vec2(a.x, a.y) - spot) - 9.15), W) * step(a.y, 36.0));   // łuki
    l = max(l, step(abs(length(a - vec2(34.0, 52.5)) - 1.0), W) * step(a.x, 34.0) * step(a.y, 52.5));  // narożniki
    return l;
  }
  // wydeptane: pole bramkowe (najmocniej przed bramką), punkty karne, środek; zwraca (przerzedzenie, goła ziemia)
  vec2 pitchWear(vec2 p) {
    float w = 0.0;
    // (dziedzina zaburzona szumem: postrzępione krawędzie zamiast elips)
    vec2 q = p + 1.4 * vec2(pFbm(p * 0.45 + 3.0), pFbm(p * 0.45 + 9.0)) - 0.7;
    float bare = 0.0;
    for (int g = 0; g < 2; ++g) {
      float sz = g == 0 ? 1.0 : -1.0;
      bare = max(bare, pWear(q, vec2(0.0, sz * 51.0), vec2(5.5, 3.0)));         // przed bramką
      bare = max(bare, 0.75 * pWear(q, vec2(0.0, sz * 48.0), vec2(2.6, 3.8)));  // w głąb pola bramkowego
      w = max(w, bare);
      w = max(w, 0.8 * pWear(q, vec2(0.0, sz * 49.5), vec2(9.5, 5.5)));        // całe pole bramkowe przerzedzone
      w = max(w, 0.55 * pWear(q, vec2(0.0, sz * 41.5), vec2(2.2, 2.0)));       // punkt karny: tylko przerzedzony
    }
    w = max(w, 0.45 * pWear(q, vec2(0.0), vec2(2.6, 2.6)));
    float n = pFbm(p * 1.3) * 0.55 + pNoise(p * 5.0) * 0.3 + pNoise(p * 17.0) * 0.15;
    float thin = smoothstep(0.2, 0.8, w + (n - 0.5) * 0.7);        // przerzedzona, pożółkła
    float mud = smoothstep(0.5, 0.85, bare + (n - 0.5) * 1.1);     // goła ziemia
    return vec2(thin, mud);
  }
`;

// Źdźbła (warstwy, shell texturing): murawa ok. 3 cm, tylko blisko kamery, gdy kamera jest nisko
const SHELL_LAYERS = 6;
const SHELL_HEIGHT = 0.03;
const SHELL_RADIUS = 6.5;          // m: dalej źdźbła mają poniżej piksela, zanikają od połowy promienia
const SHELL_CELL = 0.009;          // m: rozstaw źdźbeł
const SHELL_MAX_EYE = 4.5;         // m: wyżej nie rysujemy

export class Pitch {
  private readonly uniforms = {
    grassTex: { value: null as THREE.Texture | null },
    grassNormal: { value: null as THREE.Texture | null },
    wet: { value: 0 }
  };
  private shells: THREE.Mesh | null = null;

  constructor(model: THREE.Object3D, renderer: THREE.WebGLRenderer) {
    const mesh = model.getObjectByName('Murawa_Boisko') as THREE.Mesh | undefined;
    if (!mesh) return;
    const loader = new THREE.TextureLoader();
    const tex = (url: string, srgb: boolean) => {
      const t = loader.load(url);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = renderer.capabilities.getMaxAnisotropy();
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    this.uniforms.grassTex.value = tex('assets/textures/grass/Grass001_1K-JPG_Color.jpg', true);
    this.uniforms.grassNormal.value = tex('assets/textures/grass/Grass001_1K-JPG_NormalGL.jpg', false);
    const old = mesh.material as THREE.MeshStandardMaterial;
    const mat = new THREE.MeshStandardMaterial({ name: 'Murawa_Shader', roughness: 0.9, metalness: 0, aoMap: old.aoMap });
    mat.onBeforeCompile = (s) => this.patch(s, false);
    mat.customProgramCacheKey = () => 'murawa-boiska';
    mesh.material = mat;
    this.shells = this.buildShells();
    mesh.parent?.add(this.shells);
  }

  /**
   * Warstwy źdźbeł: SHELL_LAYERS kwadratów nad murawą wokół kamery, ten sam materiał murawy (kolor, mokrość, cienie,
   * jupitery). W każdej warstwie najpierw test źdźbła (komórki SHELL_CELL, losowa wysokość, zwężenie ku czubkowi)
   * i discard przed oświetleniem — oświetlane są tylko piksele źdźbeł. U podstawy ciemniej, na czubku jaśniej;
   * brzegi przez alpha-to-coverage (MSAA), zanik z odległością od kamery.
   */
  private buildShells() {
    const r = SHELL_RADIUS;
    const pos: number[] = [], layer: number[] = [], idx: number[] = [];
    for (let l = 0; l < SHELL_LAYERS; l++) {
      const y = (l + 1) / SHELL_LAYERS;
      const b = pos.length / 3;
      pos.push(-r, 0, -r, r, 0, -r, r, 0, r, -r, 0, r);
      layer.push(y, y, y, y);
      idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    geo.setAttribute('layer', new THREE.Float32BufferAttribute(layer, 1));
    geo.setIndex(idx);
    const mat = new THREE.MeshStandardMaterial({ name: 'Murawa_Zdzbla', roughness: 0.9, metalness: 0, alphaToCoverage: true });
    mat.onBeforeCompile = (s) => this.patch(s, true);
    mat.customProgramCacheKey = () => 'murawa-zdzbla';
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    m.receiveShadow = true;
    m.renderOrder = 1;
    m.name = 'Murawa_Zdzbla';
    return m;
  }

  /**
   * źdźbła wokół kamery (wzór jest w przestrzeni świata, więc przesuwanie warstw go nie przesuwa); `detail` false
   * wyłącza je (adaptacyjna jakość zeszła nisko: ok. 1,2 ms na Radeonie 860M z kamerą na murawie)
   */
  update(eye: THREE.Vector3, detail = true) {
    if (!this.shells) return;
    this.shells.visible = detail && eye.y < SHELL_MAX_EYE && Math.abs(eye.x) < 40 && Math.abs(eye.z) < 60;
    this.shells.position.set(eye.x, 0, eye.z);
  }

  private patch(s: THREE.WebGLProgramParametersWithUniforms, shell: boolean) {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader.replace('void main() {', `varying vec3 vPitch;
        ${shell ? 'attribute float layer; varying float vLayer;' : ''}
        void main() {`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${shell ? `transformed.y += layer * ${SHELL_HEIGHT.toFixed(4)}; vLayer = layer;` : ''}
        vPitch = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
      s.fragmentShader = s.fragmentShader.replace('void main() {', `
        varying vec3 vPitch;
        uniform sampler2D grassTex, grassNormal;
        uniform float wet;
        ${GLSL_PITCH}
        float pitchRough, pitchMud, bladeShade = 1.0, bladeCover = 1.0;
        ${shell ? 'varying float vLayer;' : ''}
        void main() {
        ${shell ? /* glsl */ `
          {
            // źdźbło w komórce: losowa wysokość (niższe przy wydeptaniu, brak na gołej ziemi), zwężenie ku czubkowi
            vec2 p = vPitch.xz;
            if (abs(p.x) > 36.0 || abs(p.y) > 54.5) discard;
            float fade = 1.0 - smoothstep(${(SHELL_RADIUS * 0.45).toFixed(2)}, ${(SHELL_RADIUS * 0.95).toFixed(2)},
                                          distance(p, cameraPosition.xz));
            vec2 c = p / ${SHELL_CELL.toFixed(4)};
            vec2 id = floor(c), f = fract(c) - 0.5;
            vec2 jit = (vec2(pHash(id), pHash(id + 7.31)) - 0.5) * 0.8;
            vec2 wear = pitchWear(p);
            float h = (0.5 + 0.5 * pHash(id + 3.17)) * (1.0 - 0.45 * wear.x) * (1.0 - wear.y);
            float t = vLayer / max(h, 1e-3);
            // pochylenie z wysokością: w stronę koszenia pasa (±z), z losowym odchyleniem
            float stripeDir = mod(floor((p.y + 52.5) / 5.25), 2.0) * 2.0 - 1.0;
            vec2 lean = vec2(pHash(id + 5.9) - 0.5, stripeDir * (0.35 + 0.4 * pHash(id + 2.3)));
            float rad = (0.3 + 0.22 * pHash(id + 9.1)) * (1.0 - t * 0.8);
            float d = length(f - jit - lean * t * t);
            float cover = (t < 1.0) ? 1.0 - smoothstep(rad - 0.1, rad, d) : 0.0;
            cover *= fade;
            if (cover < 0.02) discard;
            bladeCover = cover;
            bladeShade = mix(0.6, 1.18, t);
          }` : ''}`)
        .replace('#include <map_fragment>', /* glsl */ `
        {
          vec2 p = vPitch.xz;
          // struktura: luminancja kafla w dwóch skalach (2,7 m i 9,3 m, druga obrócona), względem średniej
          vec3 t1 = texture2D(grassTex, p / 2.7).rgb;
          vec3 t2 = texture2D(grassTex, mat2(0.8, -0.6, 0.6, 0.8) * p / 9.3).rgb;
          float lum = dot(mix(t1, t2, 0.4), vec3(0.3, 0.59, 0.11)) / 0.075;
          // kolor murawy: zielony boiska, plamy jaśniejsze/żółtawe i ciemniejsze (różna gęstość, nawożenie)
          float m1 = pFbm(p / 9.0), m2 = pFbm(p / 23.0 + 5.0);
          vec3 green = mix(vec3(0.036, 0.098, 0.018), vec3(0.060, 0.115, 0.022), m1);
          green *= 0.85 + 0.3 * m2;
          vec3 grass = green * pow(clamp(lum, 0.3, 2.2), 1.15);
          // pasy koszenia (20 w poprzek boiska, po 5,25 m): źdźbła położone na zmianę w ±z; od widza jaśniej
          float stripe = mod(floor((p.y + 52.5) / 5.25), 2.0) * 2.0 - 1.0;
          vec3 toEye = normalize(cameraPosition - vPitch);
          float lean = dot(normalize(toEye.xz + 1e-4), vec2(0.0, stripe));
          float grazing = 1.0 - 0.6 * toEye.y;
          bool onPitch = abs(p.x) < 34.0 && abs(p.y) < 52.5;
          grass *= 1.0 + (onPitch ? 0.22 * lean * grazing : 0.0);
          vec2 wear = pitchWear(p);
          float thin = wear.x, mud = wear.y;
          vec3 tired = mix(grass, grass * vec3(1.25, 1.1, 0.6) * 0.8, thin);
          vec3 soil = mix(vec3(0.082, 0.052, 0.030), vec3(0.135, 0.090, 0.052), pNoise(p * 3.1));
          soil *= mix(1.0, 0.55, wet);                                          // mokre błoto ciemnieje
          vec3 albedo = mix(tired, soil, mud);
          albedo *= mix(1.0, 0.72, wet * (1.0 - mud));                          // mokra trawa ciemniejsza
          ${shell ? 'albedo = mix(albedo, vec3(0.78), pitchLine(p) * (1.0 - 0.5 * mud));' : ''}
          diffuseColor.rgb *= albedo * bladeShade;
          diffuseColor.a = bladeCover;
          pitchMud = mud;
          pitchRough = mix(mix(0.92, 0.6, wet), mix(0.85, 0.22, wet), mud);
        }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = pitchRough;')
        .replace('#include <normal_fragment_maps>', /* glsl */ `
        {
          // źdźbła: mapa normalnych kafla (płaskie boisko: zaburzenie wprost w przestrzeni świata), błoto gładsze
          vec3 tn = texture2D(grassNormal, vPitch.xz / 2.7).xyz * 2.0 - 1.0;
          float k = mix(0.55, 0.2, pitchMud);
          vec3 wn = normalize(vec3(tn.x * k, 1.0, -tn.y * k));
          normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
        }`);
  }

  /** mokra murawa 0..1 (deszcz, rosa) */
  setWetness(w: number) {
    this.uniforms.wet.value = w;
  }
}

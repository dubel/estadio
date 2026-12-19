import * as THREE from 'three';

/**
 * Murawa boiska w shaderze (zamiast wypalonej tekstury z pasami): kolor murawy z własnej palety, struktura źdźbeł
 * z luminancji Grass001 w dwóch skalach (bez widocznych powtórzeń) i duże plamy zróżnicowania; pasy koszenia
 * zależne od kierunku patrzenia (źdźbła położone w stronę widza są ciemniejsze, od widza jaśniejsze — z drugiej
 * strony boiska pasy się zamieniają); wydeptane pole bramkowe, okolice punktów karnych i środka z prześwitami błota;
 * mokra murawa (ciemniejsza, z połyskiem, błoto w kałużach) w deszczu.
 * Układ: x na wschód (linie boczne ±34 m), z wzdłuż boiska (linie bramkowe ±52,5 m), środek w (0, 0, 0).
 */
const GLSL_NOISE = /* glsl */ `
  float pHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float pNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(pHash(i), pHash(i + vec2(1, 0)), u.x), mix(pHash(i + vec2(0, 1)), pHash(i + vec2(1, 1)), u.x), u.y);
  }
  float pFbm(vec2 p) { return 0.5 * pNoise(p) + 0.3 * pNoise(p * 2.03 + 17.1) + 0.2 * pNoise(p * 4.11 + 3.7); }
  // wydeptanie: elipsa wokół punktu, (promień w x, promień w z)
  float pWear(vec2 p, vec2 c, vec2 r) { vec2 d = (p - c) / r; return 1.0 - smoothstep(0.35, 1.0, length(d)); }
`;

export class Pitch {
  private readonly uniforms = {
    grassTex: { value: null as THREE.Texture | null },
    grassNormal: { value: null as THREE.Texture | null },
    wet: { value: 0 }
  };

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
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec3 vPitch;\nvoid main() {')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vPitch = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('void main() {', `
        varying vec3 vPitch;
        uniform sampler2D grassTex, grassNormal;
        uniform float wet;
        ${GLSL_NOISE}
        float pitchRough, pitchMud;
        void main() {`)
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
          // wydeptane: pole bramkowe (najmocniej przed bramką), punkty karne, środek; nieregularne krawędzie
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
          float thin = smoothstep(0.2, 0.8, w + (n - 0.5) * 0.7);              // przerzedzona, pożółkła
          float mud = smoothstep(0.5, 0.85, bare + (n - 0.5) * 1.1);           // goła ziemia
          vec3 tired = mix(grass, grass * vec3(1.25, 1.1, 0.6) * 0.8, thin);
          vec3 soil = mix(vec3(0.082, 0.052, 0.030), vec3(0.135, 0.090, 0.052), pNoise(p * 3.1));
          soil *= mix(1.0, 0.55, wet);                                          // mokre błoto ciemnieje
          vec3 albedo = mix(tired, soil, mud);
          albedo *= mix(1.0, 0.72, wet * (1.0 - mud));                          // mokra trawa ciemniejsza
          diffuseColor.rgb *= albedo;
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
    };
    mat.customProgramCacheKey = () => 'murawa-boiska';
    mesh.material = mat;
  }

  /** mokra murawa 0..1 (deszcz, rosa) */
  setWetness(w: number) {
    this.uniforms.wet.value = w;
  }
}

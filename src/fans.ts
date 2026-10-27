import * as THREE from 'three';

// Tryb „Kibice”: flagi kibiców na siatce przed Galerą, z transmisji ŁKS – Cracovia (5.03.2012).
// Atlas fan_flags.jpg (tools/generate_stadium_textures.py: FAN_FLAGS, 2 kolumny x 5 slotów, kolejność jak FLAGS)
// doczytywany przy pierwszym włączeniu. Położenie i szerokości z kadru całej Galery, wysokości z proporcji
// wycinków; zawieszone górną krawędzią na wysokości TOP_Z. Falowanie jak w src/cornerFlags.ts: vertex shader,
// bez cieni (statyczne mapy cieni).
const FENCE_X = 44.9; // przed siatką Galery (R_TRACK_OUT = 45 w tools/build_horseshoe_bowl.py)
const TOP_Z = 2.3;    // siatka ma 2.5 m
const SEG_PER_M = 3;

// [środek Y w układzie Blendera (północ +), szerokość, wysokość] — od północy
const FLAGS: [number, number, number][] = [
  [29.4, 3.5, 1.3],    // KOZINY
  [19.7, 7.0, 1.43],   // ŁKS ŁÓDŹ — Fan Club Włocławek
  [8.6, 13.0, 1.7],    // FORZA ŁKS
  [-5.8, 7.3, 1.53],   // BAŁUTY Fan Club
  [-11.5, 3.6, 1.38],  // UŁŁ
  [-17.1, 5.7, 1.31],  // TEOFILÓW
  [-22.0, 3.9, 1.44],  // Hell's Boys Stare Polesie
  [-31.8, 2.9, 1.23],  // flaga z herbem
  [-34.5, 2.4, 1.41],  // ŻABIENIEC
  [-37.5, 3.4, 1.57],  // ŁKS ŁÓDŹ POLSKA
];

export class Fans {
  readonly group = new THREE.Group();
  private time = { value: 0 };
  private built = false;

  constructor(scene: THREE.Scene) {
    this.group.visible = false;
    scene.add(this.group);
  }

  get visible() {
    return this.group.visible;
  }

  setVisible(on: boolean) {
    if (on && !this.built) this.build();
    this.group.visible = on;
  }

  private build() {
    this.built = true;
    const tex = new THREE.TextureLoader().load('assets/textures/fan_flags.jpg');
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const mat = new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.85 });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.time;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute vec4 aWave;')
        // aWave = (u, v lokalne, faza, szerokość). Flaga przywiązana w narożnikach: wybrzusza się od siatki
        // ku boisku (+z lokalnie), dolna krawędź luźniejsza od górnej.
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          float su = sin(3.14159 * aWave.x);
          float ph = uTime * 1.8 + aWave.x * aWave.w * 0.9 + aWave.z;
          float amp = 0.07 * su * (0.45 + 0.55 * (1.0 - aWave.y));
          float disp = 0.06 * su + amp * (1.0 + sin(ph));
          float dudx = (0.06 * 3.14159 * cos(3.14159 * aWave.x) / aWave.w)
                     + amp * cos(ph) * 0.9;
          objectNormal = normalize(vec3(-dudx, 0.0, 1.0));`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          transformed.z += disp;`);
    };

    FLAGS.forEach(([y, w, h], i) => {
      const geo = new THREE.PlaneGeometry(w, h, Math.max(4, Math.round(w * SEG_PER_M)), 4);
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      const wave = new Float32Array(uv.count * 4);
      const col = Math.floor(i / 5), row = i % 5;
      for (let k = 0; k < uv.count; k++) {
        const u = uv.getX(k), v = uv.getY(k);
        wave.set([u, v, i * 1.7, w], k * 4);
        uv.setXY(k, (col + u) / 2, 1 - (row + 1 - v) / 5);
      }
      geo.setAttribute('aWave', new THREE.BufferAttribute(wave, 4));
      const mesh = new THREE.Mesh(geo, mat);
      // Blender (x, y, z) -> three (x, z, -y); lico (+z lokalnie) ku boisku (-x), lewa krawędź na północy
      mesh.position.set(FENCE_X - 0.1, TOP_Z - h / 2, -y);
      mesh.rotation.y = -Math.PI / 2;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    });
  }

  update(time: number) {
    this.time.value = time;
  }
}

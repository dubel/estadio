import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

/**
 * Post w dwóch krokach (wzór: winter/gi-baker i Nocturne, gamedev-kb/lessons/threejs.md):
 * 1. scena do jednego celu MSAA 4× R11G11B10F z głębią (połowa pasma RGBA16F; na Radeonie 860M to był największy
 *    koszt łańcucha),
 * 2. nocą piramida bloomu (5 poziomów, każdy ½ poprzedniego, 4 próbki, bez upsample), potem jedno przejście „finish”:
 *    światło jupiterów rozproszone w powietrzu (całka analityczna wzdłuż promienia, ucięta głębią sceny), bloom,
 *    mapowanie tonów renderera, sRGB i ziarno — prosto na ekran.
 * Bez GTAO (AO wypalone w Blenderze) i bez stożków/sprite'ów świateł: poświata głowic i smugi wynikają z rozpraszania.
 */

/** Reflektor dla rozpraszania w powietrzu: położenie głowicy, oś, natężenie (cd, jak SpotLight) i kąty stożka. */
export interface Beam {
  position: THREE.Vector3;
  direction: THREE.Vector3;
  color: THREE.Color;         // barwa × natężenie
  cosOuter: number;
  cosInner: number;
}

const MAX_BEAMS = 4;
const BLOOM_LEVELS = 5;
const quadVertex = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// Jeden texel z NaN/Inf (np. z dzielenia w shaderze materiału) zatruwa każdy niższy poziom piramidy
const NAN_GUARD = /* glsl */ `
  vec3 finite(vec3 v) { return any(greaterThanEqual(floatBitsToUint(abs(v)), uvec3(0x7f800000u))) ? vec3(0.0) : v; }`;

function hdrTarget(w: number, h: number, samples = 0) {
  return new THREE.WebGLRenderTarget(w, h, {
    type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, depthBuffer: samples > 0, samples,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false
  });
}

export class PostFX {
  /** Gęstość rozpraszania nocnej mgiełki (1/m); 0 wyłącza smugi. */
  haze = 0.0;
  /** Siła bloomu (0 = bez piramidy). */
  bloom = 0.0;
  /** Amplituda ziarna po sRGB. */
  grain = 0.025;

  private readonly scene: THREE.WebGLRenderTarget;
  private readonly levels: THREE.WebGLRenderTarget[] = [];
  private readonly downQuad: FullScreenQuad;
  private readonly finishQuad: FullScreenQuad;
  private readonly down: THREE.ShaderMaterial;
  private readonly finish: THREE.ShaderMaterial;
  private beams: Beam[] = [];
  private frame = 0;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly world: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera) {
    this.scene = hdrTarget(1, 1, 4);
    // Głębia MSAA w DepthTexture musi mieć typ zgodny z buforem (UnsignedInt, 24 bity), inaczej blit cicho zawodzi
    this.scene.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    for (let i = 0; i < BLOOM_LEVELS; i++) this.levels.push(hdrTarget(1, 1));

    this.down = new THREE.ShaderMaterial({
      uniforms: { src: { value: null }, texel: { value: new THREE.Vector2() }, select: { value: 0 } },
      vertexShader: quadVertex,
      fragmentShader: /* glsl */ `
        uniform sampler2D src; uniform vec2 texel; uniform float select; varying vec2 vUv;
        ${NAN_GUARD}
        void main() {
          // 4 próbki dwuliniowe = filtr pudełkowy 4×4 texele źródła
          vec3 v = texture2D(src, vUv + texel * vec2(-1.0, -1.0)).rgb + texture2D(src, vUv + texel * vec2(1.0, -1.0)).rgb
                 + texture2D(src, vUv + texel * vec2(-1.0, 1.0)).rgb + texture2D(src, vUv + texel * vec2(1.0, 1.0)).rgb;
          v = finite(v * 0.25);
          if (select > 0.5) {
            // Selekcja świateł z kompresją szczytu: tylko to, co jaśniejsze od bieli, i bez przepalania piramidy
            float peak = max(max(v.r, v.g), v.b);
            v *= smoothstep(0.9, 3.0, peak) * min(1.0, 8.0 / max(peak, 1e-4));
          }
          gl_FragColor = vec4(v, 1.0);
        }`
    });
    this.downQuad = new FullScreenQuad(this.down);

    this.finish = new THREE.ShaderMaterial({
      defines: { BEAMS: MAX_BEAMS, LEVELS: BLOOM_LEVELS },
      uniforms: {
        color: { value: null }, depth: { value: null },
        bloomTex: { value: this.levels.map((t) => t.texture) }, bloomTexel: { value: [] as THREE.Vector2[] },
        bloom: { value: 0 },
        invProjection: { value: new THREE.Matrix4() }, cameraWorld: { value: new THREE.Matrix4() },
        eye: { value: new THREE.Vector3() },
        haze: { value: 0 }, beamCount: { value: 0 },
        beamPos: { value: Array.from({ length: MAX_BEAMS }, () => new THREE.Vector3()) },
        beamDir: { value: Array.from({ length: MAX_BEAMS }, () => new THREE.Vector3()) },
        beamColor: { value: Array.from({ length: MAX_BEAMS }, () => new THREE.Color()) },
        beamCone: { value: Array.from({ length: MAX_BEAMS }, () => new THREE.Vector2()) },
        grain: { value: 0 }, frame: { value: 0 }
      },
      vertexShader: quadVertex,
      fragmentShader: /* glsl */ `
        uniform sampler2D color, depth;
        uniform sampler2D bloomTex[LEVELS];
        uniform vec2 bloomTexel[LEVELS];
        uniform float bloom, haze, grain, frame;
        uniform mat4 invProjection, cameraWorld;
        uniform vec3 eye;
        uniform int beamCount;
        uniform vec3 beamPos[BEAMS], beamDir[BEAMS], beamColor[BEAMS];
        uniform vec2 beamCone[BEAMS];   // cos kąta zewnętrznego, wewnętrznego
        varying vec2 vUv;
        ${NAN_GUARD}

        float hash(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

        // 4 próbki po przekątnych w promieniu r texeli: dodatkowe rozmycie najniższych poziomów zamiast upsample
        vec3 tap(sampler2D t, vec2 texel, float r) {
          return 0.25 * (texture2D(t, vUv + texel * vec2(r, r)).rgb + texture2D(t, vUv + texel * vec2(-r, r)).rgb
                       + texture2D(t, vUv + texel * vec2(r, -r)).rgb + texture2D(t, vUv + texel * vec2(-r, -r)).rgb);
        }

        // Rozpraszanie pojedyncze od reflektora w jednorodnym powietrzu: ∫ 1/|x(t) - p|² dt po odcinku [0, T]
        // promienia ma postać zamkniętą (atan). Stożek reflektora brany w punkcie promienia najbliższym głowicy —
        // stąd smugi od głowic, gdy promień przechodzi wzdłuż osi, i poświata wokół głowicy, gdy przechodzi blisko.
        vec3 airlight(vec3 ray, float T) {
          vec3 sum = vec3(0.0);
          for (int i = 0; i < BEAMS; ++i) {
            if (i >= beamCount) break;
            vec3 toLight = beamPos[i] - eye;
            float b = dot(toLight, ray);
            float h = sqrt(max(dot(toLight, toLight) - b * b, 0.0));
            h = max(h, 2.5);                       // głowica ma ok. 5 m: bez osobliwości tuż przy lampach
            float integral = (atan((T - b) / h) + atan(b / h)) / h;
            vec3 x = eye + ray * clamp(b, 0.0, T);
            float c = dot(normalize(x - beamPos[i]), beamDir[i]);
            float cone = smoothstep(beamCone[i].x, beamCone[i].y, c);
            // Za głowicą reflektory też widać pod ostrym kątem (odbłysk z obudowy), słabo
            cone = max(cone, 0.04 * smoothstep(-0.2, 0.6, c));
            sum += beamColor[i] * cone * integral;
          }
          return sum * haze * 0.0795775;          // faza izotropowa 1/(4π)
        }

        void main() {
          vec3 c = texture2D(color, vUv).rgb;
          if (haze > 0.0) {
            float d = texture2D(depth, vUv).r;
            vec4 v = invProjection * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
            vec3 world = (cameraWorld * vec4(v.xyz / v.w, 1.0)).xyz;
            vec3 ray = world - eye;
            float T = length(ray);
            c += airlight(ray / T, d >= 1.0 ? 1e4 : T);
          }
          if (bloom > 0.0) {
            vec3 b = texture2D(bloomTex[0], vUv).rgb * 0.30 + texture2D(bloomTex[1], vUv).rgb * 0.25
                   + tap(bloomTex[2], bloomTexel[2], 0.75) * 0.20 + tap(bloomTex[3], bloomTexel[3], 0.75) * 0.15
                   + tap(bloomTex[4], bloomTexel[4], 0.75) * 0.10;
            c += b * bloom;
          }
          gl_FragColor = vec4(finite(c), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          // Ziarno po sRGB: stały wzór + migotanie z numerem klatki, proporcjonalne do jasności (jak klisza)
          float n = hash(gl_FragCoord.xy) * 0.5 + hash(gl_FragCoord.xy + frame * 7.13) * 0.5 - 0.5;
          gl_FragColor.rgb += n * grain * (0.35 + gl_FragColor.rgb);
        }`,
      toneMapped: true
    });
    this.finishQuad = new FullScreenQuad(this.finish);
  }

  setBeams(beams: Beam[]) {
    this.beams = beams.slice(0, MAX_BEAMS);
  }

  /** Rozmiar bufora rysowania (piksele urządzenia). */
  setSize(width: number, height: number) {
    this.scene.setSize(width, height);
    let w = width, h = height;
    const texels = this.finish.uniforms.bloomTexel.value as THREE.Vector2[];
    this.levels.forEach((t, i) => {
      w = Math.max(1, w >> 1);
      h = Math.max(1, h >> 1);
      t.setSize(w, h);
      texels[i] = new THREE.Vector2(1 / w, 1 / h);
    });
  }

  /** Cel sceny: do rozgrzewki shaderów materiałów w docelowym formacie (renderer.compileAsync). */
  get sceneTarget() {
    return this.scene;
  }

  render() {
    const r = this.renderer;
    r.setRenderTarget(this.scene);
    r.render(this.world, this.camera);

    const bloomOn = this.bloom > 0;
    if (bloomOn) {
      let src: THREE.WebGLRenderTarget = this.scene;
      this.levels.forEach((dst, i) => {
        const u = this.down.uniforms;
        u.src.value = src.texture;
        u.texel.value.set(1 / src.width, 1 / src.height);
        u.select.value = i === 0 ? 1 : 0;
        r.setRenderTarget(dst);
        this.downQuad.render(r);
        src = dst;
      });
    }

    const u = this.finish.uniforms;
    u.color.value = this.scene.texture;
    u.depth.value = this.scene.depthTexture;
    u.bloom.value = this.bloom;
    u.haze.value = this.beams.length ? this.haze : 0;
    u.beamCount.value = this.beams.length;
    this.beams.forEach((b, i) => {
      u.beamPos.value[i].copy(b.position);
      u.beamDir.value[i].copy(b.direction);
      u.beamColor.value[i].copy(b.color);
      u.beamCone.value[i].set(b.cosOuter, b.cosInner);
    });
    u.invProjection.value.copy(this.camera.projectionMatrixInverse);
    u.cameraWorld.value.copy(this.camera.matrixWorld);
    u.eye.value.setFromMatrixPosition(this.camera.matrixWorld);
    u.grain.value = this.grain;
    u.frame.value = this.frame++ % 64;
    r.setRenderTarget(null);
    this.finishQuad.render(r);
  }
}

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, lerp, mulberry32, smoothstep } from '../../core/math';
import { GAP, HIP, NODES, SHOULDER, facing, girth, type Pose, type Spine } from './spine';
import { bellyHide, eyeTexture, goldSky, scaleHide } from './scales';
import { DEEP, FLESH, GOLD, GUM, HORN, IVORY, Locks, PALE, RED, V, bind, both, flat, loft, mix, move, paint, tube, type Tint, type V3 } from './mould';

type Parts = Map<THREE.Material, THREE.BufferGeometry[]>;
const hot: Tint = (_x, _y, _z, k) => mix(DEEP, GOLD, k), horny: Tint = (_x, _y, _z, k) => mix(HORN, IVORY, k ** 0.7), white: Tint = (_x, _y, _z, k) => mix(IVORY, PALE, k);
const WHITE = new THREE.Color(0xffffff), L1 = 1.95, L2 = 1.85;
// Express the fragment in the plane through the player, perpendicular to
// the sightline. Geometry beyond that plane stays opaque. Screen-space
// dithering feathers the edge without a second pass or transparency sorting.
const SIGHTLINE = `
  if (uPlayerCenter.w > 0.0) {
    vec3 target = -(viewMatrix * vec4(uPlayerCenter.xyz, 1.0)).xyz;
    float t = dot(vViewPosition, target) / max(dot(target,target), 0.001);
    if (t > 0.0 && t < 1.055) {
      float separation = length(vViewPosition / max(t, 0.05) - target);
      float core = 1.32 + max(0.0, 0.72 - t) * 2.5;
      float cut = (1.0 - smoothstep(core, core + 1.65, separation))
                * (1.0 - smoothstep(0.94, 1.055, t));
      float grain = fract(52.982 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711,0.00584))));
      if (cut > grain) discard;
    }
  }
`;

/** The golden dragon's body: one skinned skin over the spine, a head with a working jaw, four legs, whiskers and hair. */
export class Skin {
  readonly group = new THREE.Group(); readonly head = new THREE.Group(); private jaw = new THREE.Group(); private bones: THREE.Bone[] = []; private legs: { up: THREE.Mesh; lo: THREE.Mesh; foot: THREE.Group }[] = []; private whisk: { p: THREE.Vector3[]; o: THREE.Vector3[]; g: THREE.BufferGeometry; root: THREE.Vector3; out: number }[] = []; private free: { dispose(): void }[] = [];
  /** 0 to 1 when struck. */ flash = 0; /** The voice's colour and how brightly it burns in the seams. */ readonly voice = new THREE.Color(0.4, 1, 0.55); burn = 1; /** 0 dead calm, 1 as usual, more in a gale. */ wind = 1; breath = 1; /** Light in the throat, 0 to 1. */ glow = 0; /** 0 eyes open, 1 shut. */ lids = 0;
  private readonly u = { t: { value: 0 }, flash: { value: 0 }, voice: { value: new THREE.Color() }, wind: { value: 1 } }; private gold: THREE.MeshStandardMaterial[] = []; private eyes: THREE.MeshBasicMaterial; private throat: THREE.MeshBasicMaterial; private lid: THREE.Mesh[] = [];
  private readonly center = { value: new THREE.Vector4(0,0,0,0) };
  framePlayer(feet: THREE.Vector3, fighting: boolean) {
    this.center.value.set(feet.x,feet.y + 1,feet.z,Number(fighting));
  }
  private readonly sightline = (s: Parameters<THREE.Material['onBeforeCompile']>[0]) => {
    s.uniforms.uPlayerCenter = this.center;
    s.fragmentShader = 'uniform vec4 uPlayerCenter;\n' + s.fragmentShader.replace(
      '#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + SIGHTLINE);
  };
  constructor() {
    const env = goldSky(), hide = scaleHide(), belly = bellyHide(), eye = eyeTexture(); this.free.push(env, eye, ...Object.values(hide), ...Object.values(belly));
    const std = (o: THREE.MeshStandardMaterialParameters, sway = false) => {
      const m = new THREE.MeshStandardMaterial({ vertexColors: true, envMap: env, envMapIntensity: 0.9, ...o }); m.onBeforeCompile = s => {
        this.sightline(s);
        s.uniforms.uT = this.u.t; s.uniforms.uFlash = this.u.flash; s.uniforms.uVoice = this.u.voice; s.uniforms.uWind = this.u.wind; if (sway) s.vertexShader = 'attribute vec2 aSway; varying float vSway; uniform float uT,uWind;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vSway=aSway.x; { float k=aSway.x*aSway.x; transformed+=vec3(sin(uT*2.3+aSway.y+aSway.x*2.4)*.30,cos(uT*1.7+aSway.y*1.7+aSway.x*2.)*.16,-.10*uWind)*k*uWind; }');
        s.fragmentShader = `uniform float uFlash; uniform vec3 uVoice;\n${sway ? 'varying float vSway;\n' : ''}` + s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance+=uFlash*vec3(.75,.55,.3);${sway ? ' totalEmissiveRadiance+=uVoice*vSway*vSway*.55;' : ''} { float f=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.); totalEmissiveRadiance+=uVoice*f*.22; }`);
      }; m.customProgramCacheKey = () => 'dragon' + sway; this.free.push(m); return m;
    };
    const scales = std({ ...hide, metalness: 0.82, roughness: 0.95, normalScale: new THREE.Vector2(1.1, 1.1), emissive: 0xffffff }), plates = std({ ...belly, metalness: 0.55, roughness: 1, emissive: 0xffffff }), bone = std({ metalness: 0.15, roughness: 0.42 }), hair = std({ metalness: 0.2, roughness: 0.5, side: THREE.DoubleSide }, true), mouth = std({ metalness: 0, roughness: 0.35, side: THREE.DoubleSide }); this.gold = [scales, plates];
    this.eyes = new THREE.MeshBasicMaterial({ map: eye }); this.throat = new THREE.MeshBasicMaterial({ color: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }); this.free.push(this.eyes, this.throat);

    // ---- Body ----
    for (let i = 0; i < NODES; i++) { const b = new THREE.Bone(); b.position.z = -i * GAP; b.matrixAutoUpdate = false; b.updateMatrix(); this.bones.push(b); this.group.add(b); } this.group.updateMatrixWorld(true); const skel = new THREE.Skeleton(this.bones); this.free.push(skel);
    for (const [g, m] of [[this.trunk(false), scales], [this.trunk(true), plates], [this.crest(), hair]] as const) { const s = new THREE.SkinnedMesh(bind(g), m); s.bind(skel, new THREE.Matrix4()); s.frustumCulled = false; s.castShadow = s.receiveShadow = true; this.group.add(s); this.free.push(g); }
    this.face(scales, bone, hair, mouth); this.head.matrixAutoUpdate = false; this.group.add(this.head);

    // ---- Legs ----
    const tint: Tint = (_x, y, _z, k) => mix(DEEP, GOLD, 0.45 + y * 0.6 + k * 0.2), up = loft([[-0.3, 0.1, 0.12, -0.12], [-0.12, 0.34, 0.4, -0.36], [0.3, 0.54, 0.66, -0.56], [0.8, 0.5, 0.52, -0.5], [1.5, 0.34, 0.33, -0.33], [2.0, 0.27, 0.3, -0.27], [2.1, 0.12, 0.13, -0.12]], 16, 18, tint, { uv: [1, 1.1] }), lo = loft([[-0.12, 0.16, 0.18, -0.16], [0.05, 0.3, 0.33, -0.28], [0.5, 0.31, 0.3, -0.32], [1.2, 0.2, 0.2, -0.2], [1.85, 0.17, 0.17, -0.17], [1.95, 0.08, 0.08, -0.08]], 14, 16, tint, { uv: [1, 1.2] }), foot = this.foot(), tuft = new Locks(), r = mulberry32(5);
    for (let i = 0; i < 11; i++) { const a = (r() - 0.5) * 2.2; tuft.add(V(Math.sin(a) * 0.2, 0.18, 0.02 + r() * 0.3), V(Math.sin(a) * 0.5, 0.75, -0.55 - r() * 0.2).normalize(), V(0, 0.1, -0.55), 0.75 + r() * 0.6, 0.13, r() * 6, RED, GOLD); } const tg = tuft.build(); this.free.push(up, lo, foot.skin, foot.claw, tg);
    const mk = (g: THREE.BufferGeometry, m: THREE.Material) => { const q = new THREE.Mesh(g, m); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; return q; }; for (let i = 0; i < 4; i++) { const a = mk(up, scales), b = mk(lo, scales), f = new THREE.Group(); f.add(mk(foot.skin, scales), mk(foot.claw, bone)); b.add(mk(tg, hair)); this.group.add(a, b, f); this.legs.push({ up: a, lo: b, foot: f }); }

    // ---- Whiskers ----
    for (const s of [1, -1]) { const n = 46, g = new THREE.BufferGeometry(), idx: number[] = [], c: number[] = []; for (let i = 0; i < n; i++) { const C = mix(GOLD, PALE, i / n); for (let j = 0; j < 5; j++) { c.push(C.r, C.g, C.b); if (i < n - 1) { const a = i * 5 + j, b = i * 5 + ((j + 1) % 5); idx.push(a, b, b + 5, a, b + 5, a + 5); } } } g.setIndex(idx); for (const k of ['position', 'normal']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * 15), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); this.group.add(mk(g, bone)); this.free.push(g); this.whisk.push({ p: Array.from({ length: 16 }, () => V()), o: Array.from({ length: 16 }, () => V()), g, root: V(s * 0.4, 0.12, 2.55), out: s }); }
  }
  /** The tube of the body: scaled back and sides, or the plated belly. */
  /** The split casing on Kharos hides most of the fresh right wing. */
  openWing(k: number) {
    for (const {pivot, side} of this.fans) if (side === 1) pivot.scale.set(.24 + .76*k, .33 + .67*k, .38 + .62*k);
  }
  private fans: { pivot: THREE.Group; side: number; spread: number }[] = [];
  /** Reuse the spine, hide, jaw, whiskers and contact surfaces. The crests and
   * pinions sit on those bones and are deliberately outside the hit volumes. */
  adorn(bar: number, color: number) {
    const tone = new THREE.Color(color);
    // The original hide has gold baked into vertex colours. Multiplying blue by
    // gold gives an olive dragon. Keep its shading, then dye the silver base.
    // Four legs share meshes, so convert each buffer once before first render.
    const converted = new Set<THREE.BufferGeometry>();
    this.group.traverse(m => {
      if (!(m instanceof THREE.Mesh) || !this.gold.includes(m.material) || converted.has(m.geometry)) return;
      converted.add(m.geometry);
      const c = m.geometry.getAttribute('color');
      for (let i = 0; i < c.count; i++) {
        const value = 0.82 * c.getX(i) + 0.18 * c.getY(i);
        c.setXYZ(i, value, value, value);
      }
    });
    const [back, belly] = this.gold;
    back.color.copy(tone);
    belly.color.copy(tone).lerp(WHITE, 0.62);
    const enamel = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, metalness: 0.25,
      roughness: 0.38, emissive: color, emissiveIntensity: 0.22 });
    enamel.onBeforeCompile = this.sightline;
    enamel.customProgramCacheKey = () => 'dragon-enamel';
    this.free.push(enamel);
    const tint: Tint = (_x, _y, _z, k) => mix(tone, WHITE, k ** 2);
    const pin = (node: THREE.Object3D, g: THREE.BufferGeometry) => {
      const m = new THREE.Mesh(g, enamel); m.castShadow = true; node.add(m); this.free.push(g);
    };
    for (const side of [-1, 1]) {
      const horn = (points: V3[], width: number) => pin(this.head,
        tube(points.map(([x, y, z]): V3 => [side * x, y, z]), k => width * (1.01 - k), tint));
      if (bar === 1) {
        horn([[0.4, -0.1, 0.95], [1.25, -0.4, 1.5], [1.45, 0.1, 2.2], [1.2, 0.7, 2.35]], 0.28);
        horn([[0.3, 0.35, 0], [1.1, 1.5, -0.6], [0.85, 1.55, -1.4], [1.25, 2.65, -2]], 0.32);
        horn([[1, 1.43, -0.63], [1.7, 1.72, -1], [2.15, 2.38, -1.3]], 0.16);
      } else if (bar === 2) {
        for (let i = 4; i < 43; i += 3) {
          const r = girth(i), h = r * (i % 2 ? 1.8 : 1.35);
          const g = new THREE.OctahedronGeometry(1).scale(r * 0.28, h, r * 0.4)
            .rotateX(-0.48).rotateZ(-side * 0.48).translate(side * r * 0.62, r, 0);
          pin(this.bones[i], paint(g, tone.clone().lerp(WHITE, i % 2 ? 0.35 : 0.08)));
        }
      } else {
        const fire = bar === 3, pivot = new THREE.Group();
        pivot.position.set(side * 0.63, 0.55, 0); this.bones[SHOULDER + 1].add(pivot);
        this.fans.push({ pivot, side, spread: fire ? 0.48 : 0.26 });
        const pos: number[] = [], col: number[] = [], ribs: V3[] = [];
        const add = (p: V3, k: number) => {
          pos.push(...p); const c = tone.clone().lerp(WHITE, k); col.push(c.r, c.g, c.b);
        };
        for (let i = 0; i <= 8; i++) {
          const t = i / 8, a = t * 1.5, span = fire ? 5.6 - t * 1.25 : 3.1 + t * 1.3;
          const tip: V3 = [side * span * Math.cos(a), 0.4 + Math.sin(a * 2) * 0.55, 0.3 - span * Math.sin(a)];
          const elbow: V3 = [side * (fire ? 1.8 : 0.75), 0.7, -0.5 * t];
          pin(pivot, tube([[0, 0, 0], elbow, tip], k => (i === 0 ? 0.14 : 0.073) * (1.01 - k), tint));
          const prev = ribs.at(-1); ribs.push(tip);
          if (!prev) continue;
          const fold = fire ? 0.87 : 0.46;
          const middle: V3 = [(prev[0] + tip[0]) * 0.5 * fold, 0.28, (tip[2] + prev[2]) * 0.5 * fold];
          for (const [a, b] of [[prev, middle], [middle, tip]]) {
            add([0, 0, 0], 0); add(a, a === prev ? 0.56 : 0.04); add(b, b === tip ? 0.65 : 0.04);
          }
        }
        const sheet = new THREE.BufferGeometry();
        sheet.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        sheet.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        sheet.computeVertexNormals(); pin(pivot, sheet);
      }
    }
  }
  private trunk(under: boolean) {
    const along = (NODES - 1) * 4, seg = under ? 10 : 30, open = 0.86, pos: number[] = [], uv: number[] = [], c: number[] = [], idx: number[] = []; let run = 0;
    for (let i = 0; i <= along; i++) { const n = i / 4, g = girth(n), z = -n * GAP; run += GAP / 4 / (g * 2.05); for (let a = 0; a <= seg; a++) {
      const k = a / seg, th = under ? lerp(Math.PI - open, Math.PI + open, k) : lerp(-Math.PI + open, Math.PI - open, k), S = Math.sin(th), C = Math.cos(th), ridge = under ? 0 : Math.exp(-th * th * 9) * 0.13; pos.push(S * g * (1 + 0.05 * Math.cos(th * 2)), C > 0 ? C * g * (1.04 + ridge) : C * g * 0.88, z);
      const T = under ? mix(PALE, GOLD, Math.abs(k - 0.5) * 1.1) : mix(GOLD, DEEP, smoothstep(0.55, 1, C) * 0.75 + smoothstep(-0.1, -0.7, C) * 0.35); c.push(T.r, T.g, T.b); if (under) uv.push(k, (n * GAP) / 0.36); else uv.push(k * 3, -run); if (i && a) { const b = i * (seg + 1) + a; idx.push(b - seg - 2, b - seg - 1, b, b - seg - 2, b, b - 1); } } }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); G.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); G.setIndex(idx); G.computeVertexNormals(); return G;
  }
  /** Flame-shaped plates down the whole back, hair on the neck, and the brush at the end of the tail. */
  private crest() {
    const L = new Locks(), r = mulberry32(21); for (let n = 1.2; n < NODES - 3; n += 0.52) { const g = girth(n), h = (n < 13 ? 1.15 : 0.62 + 0.25 * Math.sin(n * 1.9) ** 2) * (0.35 + g * 0.75); L.add(V(0, g * 0.98, -n * GAP), V(0, 0.8, -0.6).normalize(), V(0, -0.12, -0.5), h, 0.2 * (0.4 + g * 0.6), n * 0.7, RED, GOLD, 0.3); }
    for (let n = 0.2; n < 8.5; n += 0.2) for (const s of [-1, 1]) { const g = girth(n), a = 0.25 + r() * 1.15; L.add(V(s * Math.sin(a) * g * 0.95, Math.cos(a) * g * 0.98, -n * GAP), V(s * Math.sin(a) * 0.75, Math.cos(a) * 0.55 + 0.1, -0.75).normalize(), V(s * 0.12, -0.2 - r() * 0.2, -0.6), (0.9 + r() * 0.8) * (1 - n / 11) + 0.25, 0.14 + r() * 0.06, r() * 6.3, RED, r() < 0.3 ? PALE : GOLD); }
    for (let i = 0; i < 26; i++) { const n = NODES - 1 - (i / 26) * 5, a = i * 2.4, q = r(); L.add(V(0, 0, -n * GAP), V(Math.sin(a) * 0.5, Math.cos(a) * 0.62, -0.75).normalize(), V(Math.sin(a) * -0.25, Math.cos(a) * -0.2, -0.75), 1.1 + q * 1.2, 0.17, r() * 6, RED, GOLD, 0.24, 8); } return L.build();
  }
  /** A paw with four toes ahead and one behind, each with its claw. */
  private foot() {
    const claw: THREE.BufferGeometry[] = [], T: Tint = (_x, _y, _z, k) => mix(GOLD, DEEP, k * 0.7), skin = [loft([[-0.32, 0.12, 0.16, -0.12], [-0.12, 0.27, 0.26, -0.24], [0.2, 0.33, 0.2, -0.25], [0.5, 0.26, 0.06, -0.24], [0.62, 0.1, -0.04, -0.2]], 12, 10, T, { uv: [1, 0.5] })];
    for (const [a, l] of [[-0.72, 0.86], [-0.24, 1], [0.24, 1], [0.72, 0.86], [Math.PI, 0.66]]) { const s = Math.sin(a), c = Math.cos(a), P = (d: number, y: number): V3 => [s * d * l, y, c * d * l + 0.1]; skin.push(tube([P(0.15, -0.08), P(0.5, 0.1), P(0.85, -0.02), P(1.02, -0.2)], k => 0.15 - k * 0.05 + 0.03 * Math.sin(k * 12), T, 8, 12)); claw.push(tube([P(0.96, -0.12), P(1.18, -0.08), P(1.42, -0.2), P(1.52, -0.38)], k => 0.1 * (1 - k) ** 0.8 + 0.004, horny, 7, 9)); } return { skin: mergeGeometries(skin)!, claw: mergeGeometries(claw)! };
  }
  private face(scales: THREE.Material, bone: THREE.Material, hair: THREE.Material, mouth: THREE.Material) {
    const B: Parts = new Map(), J: Parts = new Map(), put = (M: Parts, m: THREE.Material, ...g: THREE.BufferGeometry[]) => { if (!M.has(m)) M.set(m, []); M.get(m)!.push(...g); }, r = mulberry32(33);
    // Skull and muzzle: high brow, hollow bridge, swollen nose.
    put(B, scales, loft([[-0.75, 0.5, 0.5, -0.5], [-0.3, 0.68, 0.64, -0.5, 2.2], [0.15, 0.8, 0.74, -0.42, 2.4], [0.6, 0.78, 0.74, -0.34, 2.5], [1.0, 0.62, 0.56, -0.24, 2.6], [1.4, 0.48, 0.36, -0.18, 2.7], [1.85, 0.42, 0.27, -0.17, 2.8], [2.3, 0.44, 0.34, -0.18, 2.6], [2.65, 0.43, 0.42, -0.16, 2.4], [2.92, 0.33, 0.34, -0.1, 2.2], [3.08, 0.12, 0.18, 0.0]], 34, 46, (x, y, z) => mix(GOLD, DEEP, smoothstep(0.35, 0.75, y) * 0.55 + smoothstep(0.25, 0, Math.abs(x)) * 0.25 + smoothstep(2.4, 3.05, z) * 0.35), { uv: [2, 1.5] }));
    put(B, scales, ...both(move(loft([[0, 0.03, 0.03, -0.03], [0.2, 0.17, 0.16, -0.12], [0.45, 0.2, 0.17, -0.13], [0.66, 0.06, 0.07, -0.05]], 12, 12, hot, { uv: [0.6, 0.3] }), 0.27, 0.27, 2.36, 0, 0.12))); put(B, mouth, ...both(move(paint(new THREE.SphereGeometry(0.075, 10, 8), new THREE.Color(0.02, 0.01, 0.01)), 0.34, 0.33, 2.93, 0, 0.5)));
    // Brows roll over the eyes; cheeks carry the hinge of the jaw.
    put(B, scales, ...both(move(loft([[-0.55, 0.05, 0.05, -0.05], [-0.2, 0.17, 0.14, -0.1], [0.25, 0.21, 0.16, -0.12], [0.6, 0.15, 0.1, -0.1], [0.85, 0.03, 0.03, -0.03]], 12, 16, hot, { uv: [0.7, 0.7], bend: (v, k) => { v.y += Math.sin(k * Math.PI) * 0.1; } }), 0.56, 0.6, 0.62, 0.22, -0.32, -0.35)));
    put(B, scales, ...both(move(loft([[0, 0.1, 0.1, -0.1], [0.3, 0.2, 0.27, -0.25], [0.8, 0.2, 0.24, -0.24], [1.25, 0.05, 0.08, -0.08]], 12, 12, hot, { uv: [0.7, 0.7] }), 0.68, -0.12, -0.28, 0.02, -0.12)));
    // Palate and teeth.
    put(B, mouth, loft([[0.35, 0.5, -0.24, -0.34], [1.4, 0.42, -0.12, -0.215], [2.3, 0.38, -0.12, -0.215], [2.9, 0.22, -0.06, -0.14]], 14, 12, flat(GUM)));
    const tooth = (M: Parts, x: number, y: number, z: number, l: number, w: number, up = false) => put(M, bone, move(tube([[0, 0, 0], [0, -l * 0.55, 0.02], [0, -l, -l * 0.22]], k => w * (1 - k) ** 0.75 + 0.003, white, 6, 6), x, y, z, up ? Math.PI : 0, 0, 0)), row = (z: number) => (z < 1.4 ? lerp(0.5, 0.41, (z - 0.8) / 0.6) : z < 2.4 ? 0.385 : lerp(0.385, 0.2, (z - 2.4) / 0.55));
    for (const s of [-1, 1]) { for (let i = 0; i < 13; i++) if (i !== 9 && i !== 10) tooth(B, s * row(0.95 + i * 0.16), -0.17, 0.95 + i * 0.16, 0.15 + (i % 3) * 0.035, 0.045); tooth(B, s * 0.36, -0.12, 2.5, 0.62, 0.095); tooth(B, s * 0.2, -0.08, 2.86, 0.3, 0.06); tooth(B, s * 0.44, -0.18, 1.32, 0.3, 0.06); for (let i = 0; i < 10; i++) { const z = 0.55 + i * 0.165; if (i !== 8) tooth(J, s * (z < 1.4 ? 0.36 : lerp(0.32, 0.24, (z - 1.4) / 0.8)), 0, z, 0.13 + (i % 3) * 0.03, 0.04, true); } tooth(J, s * 0.25, 0.02, 1.98, 0.48, 0.08, true); }
    // Antlers: a long main beam swept back, with three tines. Spines fan out behind the cheek, ears stand between.
    for (const [p, w, n] of [[[[0.36, 0.66, 0.02], [0.52, 1.12, -0.42], [0.74, 1.5, -1.05], [0.86, 1.95, -1.65], [0.78, 2.55, -2.05]], 0.15, 34], [[[0.5, 1.06, -0.35], [0.66, 1.42, -0.12], [0.7, 1.82, -0.1]], 0.085, 10], [[[0.73, 1.48, -1.0], [1.08, 1.8, -1.05], [1.24, 2.26, -1.2]], 0.085, 10], [[[0.86, 1.9, -1.58], [1.08, 2.1, -2.0], [1.16, 2.46, -2.4]], 0.07, 10]] as [V3[], number, number][]) put(B, bone, ...both(tube(p, k => w * (1 - k) ** 0.64 + 0.01 + (n > 20 ? 0.008 * Math.sin(k * 46) : 0), horny, 9, n)));
    for (let i = 0; i < 6; i++) { const a = -0.95 + i * 0.36, l = 0.95 - Math.abs(i - 2.5) * 0.12; put(B, bone, ...both(tube([[0.66, -0.12 + a * 0.36, -0.3], [0.98, -0.1 + a * 0.75, -0.62], [1.1 + l * 0.1, -0.05 + a * 1.05, -0.75 - l]], k => 0.085 * (1 - k) ** 0.7 + 0.004, horny, 6, 9))); }
    put(B, scales, ...both(move(loft([[0, 0.05, 0.07, -0.07], [0.25, 0.07, 0.2, -0.16], [0.6, 0.05, 0.16, -0.14], [1.0, 0.01, 0.01, -0.01]], 10, 10, hot, { uv: [0.5, 0.5] }), 0.72, 0.42, -0.2, -0.35, Math.PI - 0.75)));
    // Lower jaw, hinged behind the cheeks, with its tongue.
    put(J, scales, loft([[-0.3, 0.4, 0.1, -0.3], [0.1, 0.55, 0.02, -0.38, 2.3], [0.8, 0.42, -0.03, -0.32, 2.5], [1.5, 0.34, -0.03, -0.25, 2.5], [2.05, 0.31, 0.0, -0.24, 2.4], [2.3, 0.2, 0.02, -0.16], [2.42, 0.05, -0.03, -0.09]], 24, 26, (_x, y, z) => mix(GOLD, PALE, smoothstep(-0.12, -0.32, y) * 0.8 - z * 0.05), { uv: [1.5, 1.2] }));
    put(J, mouth, loft([[0.0, 0.42, 0.05, -0.02], [0.8, 0.37, 0.02, -0.06], [1.5, 0.3, 0.02, -0.06], [2.2, 0.18, 0.05, -0.02]], 12, 10, flat(GUM)), loft([[0.1, 0.16, 0.14, 0.02], [0.7, 0.19, 0.16, 0.04], [1.4, 0.16, 0.15, 0.05], [1.9, 0.08, 0.16, 0.1], [2.1, 0.01, 0.15, 0.13]], 10, 16, flat(FLESH), { bend: (v, k) => { v.y += Math.sin(k * 5) * 0.05; } }));
    const chin = new Locks(), ruff = new Locks(); for (let i = 0; i < 17; i++) { const s = (r() - 0.5) * 2; chin.add(V(s * 0.24, -0.2, 0.5 + r() * 1.65), V(s * 0.3, -0.75, -0.4).normalize(), V(s * 0.15, -0.1, -0.55), 0.55 + r() * 0.65, 0.1, r() * 6, RED, r() < 0.4 ? PALE : GOLD); } for (let i = 0; i < 9; i++) for (const s of [-1, 1]) chin.add(V(s * 0.46, -0.15 - r() * 0.15, -0.1 + r() * 0.6), V(s * 0.65, -0.25, -0.75).normalize(), V(s * 0.1, 0.05, -0.5), 0.8 + r() * 0.7, 0.12, r() * 6, RED, GOLD); put(J, hair, chin.build());
    // The ruff round the skull, thick enough to hide where the neck begins.
    for (let i = 0; i < 84; i++) { const a = (i / 84) * 5.2 - 2.6 + (r() - 0.5) * 0.1, k = i % 3, R = 0.62 + k * 0.03, s = Math.sin(a), c = Math.cos(a); ruff.add(V(s * R, c * R * 0.92 + 0.05, -0.15 - k * 0.22), V(s * (0.8 - k * 0.12), c * (0.7 - k * 0.1) + 0.12, -0.7).normalize(), V(s * -0.1, -0.12 - r() * 0.15, -0.65), 1.25 + r() * 0.95 + (c > 0.4 ? 0.35 : 0), 0.12 + r() * 0.05, r() * 6.3, RED, i % 5 === 0 ? PALE : GOLD, 0.24, 8); } for (let i = 0; i < 5; i++) for (const s of [-1, 1]) ruff.add(V(s * (0.6 + i * 0.03), 0.68 - i * 0.03, 0.25 - i * 0.14), V(s * 0.45, 0.75, -0.5).normalize(), V(s * 0.05, -0.1, -0.5), 0.55 + i * 0.12, 0.1, i, RED, GOLD); put(B, hair, ruff.build());
    for (const [M, to] of [[B, this.head], [J, this.jaw]] as const) for (const [m, L] of M) { const g = mergeGeometries(L)!, q = new THREE.Mesh(g, m); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; to.add(q); this.free.push(g); } this.jaw.position.set(0, -0.26, 0.42); this.head.add(this.jaw);
    const ball = new THREE.SphereGeometry(0.17, 20, 14), cap = paint(new THREE.SphereGeometry(0.19, 18, 10, 0, 6.2832, 0, 1.75), DEEP), fire = new THREE.SphereGeometry(0.34, 14, 10); this.free.push(ball, cap, fire);
    for (const s of [1, -1]) { const e = new THREE.Mesh(ball, this.eyes); e.position.set(s * 0.63, 0.36, 0.88); e.rotation.y = s > 0 ? -0.6 : Math.PI + 0.6; const lid = new THREE.Mesh(cap, scales); lid.position.copy(e.position); lid.rotation.order = 'YXZ'; lid.rotation.y = s * 0.95; this.lid.push(lid); this.head.add(e, lid); } const t = new THREE.Mesh(fire, this.throat); t.position.set(0, -0.28, 0.95); t.scale.set(1, 0.7, 1.7); t.layers.set(1); this.head.add(t);
  }
  private q = new THREE.Quaternion(); private one = V(1, 1, 1);
  /** Draws a pose. */
  draw(p: Pose, S: Spine, dt: number) {
    const u = this.u; u.t.value += dt * (0.7 + 0.5 * this.wind); u.flash.value = this.flash = Math.max(0, this.flash - dt * 6); u.wind.value = this.wind; u.voice.value.copy(this.voice).multiplyScalar(this.burn); for (const g of this.gold) g.emissive.copy(this.voice).multiplyScalar(this.burn * 0.8); this.eyes.color.setScalar(1.2 + this.burn * 1.3); this.throat.color.copy(this.voice).lerp(WHITE, 0.25).multiplyScalar(this.glow * 3);
    const sc = V(); for (let i = 0; i < NODES; i++) { const b = this.bones[i], air = 1 + 0.03 * this.breath * Math.sin(S.t * 1.5 - i * 0.12) * smoothstep(8, 15, i) * (1 - smoothstep(26, 34, i)); b.matrix.compose(p.at[i], p.turn[i], sc.set(air, air, 1)); b.matrixWorldNeedsUpdate = true; }
    for (const { pivot, side, spread } of this.fans) {
      pivot.rotation.z = side * (0.45 + Math.sin(S.t * 3.8) * spread * (0.22 + S.fly) * this.breath);
      pivot.rotation.y = side * (1 - S.fly) * 0.6;
    }
    this.head.matrix.compose(p.head, p.look, this.one); this.head.matrixWorldNeedsUpdate = true; this.jaw.rotation.x = 0.06 + p.jaw * 0.62; for (const l of this.lid) l.rotation.x = lerp(-0.95, 0.75, this.lids);
    // Two bones to each foot, the joint between them pushed up and outwards.
    const A = V(), F = V(), K = V(), d = V(), h = V(); for (let i = 0; i < 4; i++) {
      const n = i < 2 ? SHOULDER : HIP, s = i % 2 ? -1 : 1, g = this.legs[i]; S.hip(i, A, p); F.copy(p.feet[i]); F.y += 0.38; d.copy(F).sub(A); let l = d.length(); if (l > (L1 + L2) * 0.985) { l = (L1 + L2) * 0.985; F.copy(A).addScaledVector(d.normalize(), l); d.copy(F).sub(A); } d.normalize(); const c = (l * l + L1 * L1 - L2 * L2) / (2 * l), r = Math.sqrt(Math.max(0, L1 * L1 - c * c)); h.set(s * 0.75, 0.7, i < 2 ? -0.9 : 0.55).applyQuaternion(p.turn[n]); h.addScaledVector(d, -h.dot(d)).normalize(); K.copy(A).addScaledVector(d, c).addScaledVector(h, r);
      g.up.position.copy(A); facing(g.up.quaternion, d.copy(K).sub(A), h); g.lo.position.copy(K); facing(g.lo.quaternion, d.copy(F).sub(K), h); g.foot.position.copy(F); d.set(0, 0, 1).applyQuaternion(p.turn[n]); d.y = 0; facing(g.foot.quaternion, d); this.q.setFromAxisAngle(A.set(1, 0, 0), 0.9).premultiply(p.turn[n]); g.foot.quaternion.slerp(this.q, clamp(p.lift[i]) * 0.75); }
    this.group.updateMatrixWorld(true); this.hairline(dt);
  }
  /** Whiskers are little chains that trail behind the muzzle. */
  private hairline(dt: number) {
    const h = Math.min(dt, 0.033), W = this.head.matrixWorld, T = this.u.t.value, a = V(), b = V(), side = V(), up = V(); for (const w of this.whisk) {
      const { p, o, root, out } = w, n = p.length, rest = (i: number, v: THREE.Vector3) => { const k = i / (n - 1); return v.set(root.x + out * (1.5 * Math.sin(k * 2.1) + 0.35 * k), root.y + 0.75 * Math.sin(k * 3.6) - 0.5 * k, root.z + 0.55 * Math.sin(k * 3) - 3.1 * k * k).applyMatrix4(W); };
      if (p[1].distanceTo(a.copy(root).applyMatrix4(W)) > 12) p.forEach((q, i) => { rest(i, q); o[i].copy(q); });
      // Each joint is drawn towards its place on a long easy curve, firmly at the lip and hardly at all at the tip.
      if (h > 0) for (let i = 1; i < n; i++) { const k = i / (n - 1); b.copy(p[i]).sub(o[i]).multiplyScalar(0.9); o[i].copy(p[i]); p[i].add(b); p[i].y += Math.sin(T * 2.2 - i * 0.45 + out) * 0.01 * this.wind * k; p[i].x += Math.cos(T * 1.4 - i * 0.4) * 0.007 * this.wind * k; p[i].lerp(rest(i, a), lerp(0.4, 0.02, Math.sqrt(k))); }
      p[0].copy(root).applyMatrix4(W); for (let k = 0; k < 3; k++) for (let i = 1; i < n; i++) { b.copy(p[i]).sub(p[i - 1]); p[i].copy(p[i - 1]).addScaledVector(b, 0.29 / (b.length() || 1)); if (i > 1 && i < n - 1) p[i].lerp(b.copy(p[i - 1]).add(p[i + 1]).multiplyScalar(0.5), 0.12); }
      const P = w.g.attributes.position, N = w.g.attributes.normal, m = P.count / 5; for (let i = 0; i < m; i++) {
        const f = (i / (m - 1)) * (n - 1), e = Math.min(n - 2, Math.floor(f)), t = f - e, p0 = p[Math.max(0, e - 1)], p1 = p[e], p2 = p[e + 1], p3 = p[Math.min(n - 1, e + 2)], cr = (x0: number, x1: number, x2: number, x3: number) => 0.5 * (2 * x1 + (x2 - x0) * t + (2 * x0 - 5 * x1 + 4 * x2 - x3) * t * t + (3 * x1 - x0 - 3 * x2 + x3) * t * t * t), dv = (x0: number, x1: number, x2: number, x3: number) => 0.5 * (x2 - x0 + 2 * (2 * x0 - 5 * x1 + 4 * x2 - x3) * t + 3 * (3 * x1 - x0 - 3 * x2 + x3) * t * t);
        const x = cr(p0.x, p1.x, p2.x, p3.x), y = cr(p0.y, p1.y, p2.y, p3.y), z = cr(p0.z, p1.z, p2.z, p3.z), rr = 0.055 * (1 - i / (m - 0.6)) ** 0.75; a.set(dv(p0.x, p1.x, p2.x, p3.x), dv(p0.y, p1.y, p2.y, p3.y), dv(p0.z, p1.z, p2.z, p3.z)).normalize(); side.crossVectors(a, up.set(0, 1, 0)).normalize(); up.crossVectors(side, a);
        for (let j = 0; j < 5; j++) { b.copy(side).multiplyScalar(Math.cos(j * 1.2566)).addScaledVector(up, Math.sin(j * 1.2566)); N.setXYZ(i * 5 + j, b.x, b.y, b.z); P.setXYZ(i * 5 + j, x + b.x * rr, y + b.y * rr, z + b.z * rr); } } P.needsUpdate = N.needsUpdate = true;
    }
  }
  dispose() { this.group.removeFromParent(); for (const f of this.free) f.dispose(); }
}

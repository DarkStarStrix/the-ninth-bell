import * as THREE from 'three';
/** Ribbon swept out by a blade: brightest along the edge, drawn in to a point where the cut began. */
export class Trail {
  readonly mesh: THREE.Mesh; private n = 160; private pts: { a: THREE.Vector3; b: THREE.Vector3; t: number }[] = []; private pos: Float32Array; private al: Float32Array; private col = { value: new THREE.Color(1, 0.9, 0.7) }; private gain = { value: 0.7 };
  /** How much of the blade, from the tip down, leaves light behind it. */ private width = 0.5; /** Seconds it stays in the air. */ private life = 0.2;
  constructor() {
    this.pos = new Float32Array(this.n * 6); this.al = new Float32Array(this.n * 4); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('a', new THREE.BufferAttribute(this.al, 2)); const ix: number[] = []; for (let i = 0; i < this.n - 1; i++) { const k = i * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } g.setIndex(ix);
    // Partly covers what is behind it, so that the colour holds against bright grass instead of burning out to white.
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { c: this.col, g: this.gain }, vertexShader: 'attribute vec2 a; varying vec2 v; void main(){ v=a; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 v; uniform vec3 c; uniform float g; void main(){ /* The edges of a thin triangle can be sampled from just outside it, and less than nothing shows as a black speck. */ vec2 w=clamp(v,0.,1.); float e=w.y*w.y, k=w.x*g*(.5*e+.5*e*e*e*e); gl_FragColor=vec4(c*k*1.15,k*.6); }' })); this.mesh.frustumCulled = false; this.mesh.layers.set(1);
  }
  /** Ends the ribbon, so that it does not stretch from one blade to the next. */
  cut() { this.pts.length = 0; }
  color(hex: number) { this.col.value.setHex(hex); }
  /** Fits the ribbon to a blade. */
  shape(width: number, life: number, gain: number) { this.width = width; this.life = life; this.gain.value = gain; }
  push(a: THREE.Vector3, b: THREE.Vector3) { this.pts.unshift({ a: a.clone(), b: b.clone(), t: 1 }); if (this.pts.length > 40) this.pts.pop(); }
  /** Ages the ribbon and redraws it as a smooth curve, since a fast cut covers a wide arc in only a few frames. */
  update(dt: number) {
    const P = this.pts, sub = 4; for (const p of P) p.t -= dt / this.life; while (P.length && P[P.length - 1].t <= 0) P.pop(); this.mesh.visible = P.length > 1; if (!this.mesh.visible) return; const total = Math.min(this.n, (P.length - 1) * sub + 1);
    for (let i = 0; i < this.n; i++) { const j = Math.min(i, total - 1), s = Math.min(P.length - 2, Math.floor(j / sub)), u = j / sub - s, p0 = P[Math.max(0, s - 1)], p1 = P[s], p2 = P[s + 1], p3 = P[Math.min(P.length - 1, s + 2)]; for (const [k, o] of [['a', 0], ['b', 3]] as const) for (let c = 0; c < 3; c++) this.pos[i * 6 + o + c] = curve(p0[k].getComponent(c), p1[k].getComponent(c), p2[k].getComponent(c), p3[k].getComponent(c), u);
      const v = i < total ? Math.max(0, p1.t + (p2.t - p1.t) * u) * Math.min(1, ((total - 1 - i) / total) * 3) : 0, w = this.width * Math.sqrt(v); for (let c = 0; c < 3; c++) { const b = this.pos[i * 6 + 3 + c]; this.pos[i * 6 + c] = b + (this.pos[i * 6 + c] - b) * w; }
      this.al[i * 4] = this.al[i * 4 + 2] = v; this.al[i * 4 + 1] = 0; this.al[i * 4 + 3] = 1; } this.mesh.geometry.attributes.position.needsUpdate = this.mesh.geometry.attributes.a.needsUpdate = true;
  }
}
const curve = (a: number, b: number, c: number, d: number, u: number) => 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);

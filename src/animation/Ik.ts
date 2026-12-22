import * as THREE from 'three';

const H = new THREE.Vector3(), K = new THREE.Vector3(), A = new THREE.Vector3(), D = new THREE.Vector3(), N = new THREE.Vector3(), U = new THREE.Vector3(), V = new THREE.Vector3(), q = new THREE.Quaternion(), P = new THREE.Quaternion(), PI = new THREE.Quaternion();
/** Turns a bone by a rotation given in the world's axes. */
export function turnBone(b: THREE.Object3D, world: THREE.Quaternion) { b.parent!.getWorldQuaternion(P); PI.copy(P).invert(); b.quaternion.premultiply(P).premultiply(world).premultiply(PI); b.updateMatrixWorld(true); }
/** Gives a bone an orientation in the world. */
export function faceBone(b: THREE.Object3D, world: THREE.Quaternion) { b.parent!.getWorldQuaternion(P); b.quaternion.copy(P.invert().multiply(world)); b.updateMatrixWorld(true); }
/** Points a bone, which lies along its own y, down a direction in the world. */
export function aimBone(b: THREE.Object3D, dir: THREE.Vector3) { b.getWorldQuaternion(q); U.set(0, 1, 0).applyQuaternion(q); turnBone(b, q.setFromUnitVectors(U, V.copy(dir).normalize())); }
/** Two-bone leg: puts the ankle on `target` (world), keeping the knee in front, and leaves the foot at `sole`. Returns how far short it fell. */
export function reachLeg(up: THREE.Object3D, low: THREE.Object3D, foot: THREE.Object3D, target: THREE.Vector3, sole: THREE.Quaternion, ahead: THREE.Vector3): number {
  H.setFromMatrixPosition(up.matrixWorld); K.setFromMatrixPosition(low.matrixWorld); A.setFromMatrixPosition(foot.matrixWorld); const a = H.distanceTo(K), b = K.distanceTo(A); D.subVectors(target, H); const want = D.length(), d = Math.max(Math.abs(a - b) + 0.01, Math.min((a + b) * 0.999, want)); D.divideScalar(want || 1);
  N.subVectors(K, H).divideScalar(a).addScaledVector(ahead, 0.08); N.addScaledVector(D, -N.dot(D)).normalize(); const c = Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d))), s = Math.sqrt(1 - c * c); K.copy(H).addScaledVector(D, a * c).addScaledVector(N, a * s); A.copy(H).addScaledVector(D, d); aimBone(up, N.subVectors(K, H)); aimBone(low, N.subVectors(A, K)); faceBone(foot, sole); return Math.max(0, want - d);
}

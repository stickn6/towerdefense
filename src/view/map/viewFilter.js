import * as THREE from 'three';

/**
 * Returns occludes(x, y, z, radius) -> true when an object would cover the playing board in the
 * DEFAULT camera view (mirrors CameraController's initial pose). Used to keep distant scenery and
 * clouds framing the board instead of hiding it.
 */
export function makeBoardOcclusionTest(w, h, aspect = 1.75) {
  const bx = w + 2;
  const bz = h + 2;
  const span = Math.max(bx, bz * 1.6);
  const dist = Math.min(Math.max(18, span * 1.35), Math.max(6, span * 0.95));
  const pitch = 0.95;
  const cam = new THREE.PerspectiveCamera(45, aspect, 0.1, 700);
  const tx = w / 2;
  const tz = h / 2;
  cam.position.set(tx, Math.sin(pitch) * dist, tz + Math.cos(pitch) * dist);
  cam.lookAt(tx, 0, tz);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  const v = new THREE.Vector3();
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y, z] of [
    [-1, 1.2, -1],
    [w + 1, 1.2, -1],
    [-1, 0, h + 1],
    [w + 1, 0, h + 1],
    [-1, -2.5, h + 1],
    [w + 1, -2.5, h + 1],
  ]) {
    v.set(x, y, z).project(cam);
    minX = Math.min(minX, v.x);
    maxX = Math.max(maxX, v.x);
    minY = Math.min(minY, v.y);
    maxY = Math.max(maxY, v.y);
  }
  const k = 1 / Math.tan((22.5 * Math.PI) / 180);
  return (x, y, z, r = 1) => {
    v.set(x, y, z).project(cam);
    if (v.z > 1 || v.z < -1) return false;
    const d = Math.hypot(x - cam.position.x, y - cam.position.y, z - cam.position.z) || 1;
    const rn = (r * k) / d;
    return v.x + rn / aspect > minX && v.x - rn / aspect < maxX && v.y + rn > minY && v.y - rn < maxY;
  };
}

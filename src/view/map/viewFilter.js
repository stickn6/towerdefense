import * as THREE from 'three';

/**
 * Returns occludes(x, y, z, radius) -> true when an object would cover the playing board (or be cut
 * by the screen border) in the DEFAULT camera view (mirrors CameraController's initial pose). Used to keep distant scenery and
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
  /**
   * true when the object (sphere x,y,z,r) is badly framed in the default view: it overlaps the
   * board, or it is cut by the screen border. Objects fully inside or fully outside the frame pass
   * (with wantInside = true only objects fully inside the frame pass).
   */
  const test = (x, y, z, r = 1, wantInside = false) => {
    v.set(x, y, z).project(cam);
    if (v.z > 1 || v.z < -1) return wantInside;
    const d = Math.hypot(x - cam.position.x, y - cam.position.y, z - cam.position.z) || 1;
    const ry = (r * k) / d;
    const rx = ry / aspect;
    const board = v.x + rx > minX && v.x - rx < maxX && v.y + ry > minY && v.y - ry < maxY;
    if (board) return true;
    const inside = Math.abs(v.x) + rx < 0.97 && v.y + ry < 0.9 && v.y - ry > -0.95;
    const outside = Math.abs(v.x) - rx > 1.02 || v.y - ry > 1.02 || v.y + ry < -1.02;
    return wantInside ? !inside : !(inside || outside);
  };
  return test;
}

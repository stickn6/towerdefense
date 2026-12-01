/**
 * A polyline path in tile units with rounded corners. Waypoints are given as TILE INDICES
 * ([col, row]); the path runs through tile centers (+0.5). Endpoints may lie outside the grid
 * (e.g. col = -1) so enemies walk in from off the island edge.
 */
export class Path {
  /**
   * @param {Array<[number, number]>} waypoints tile indices
   * @param {{round?: number, centers?: boolean, samples?: number}} opts
   */
  constructor(waypoints, opts = {}) {
    const round = opts.round ?? 0.42;
    const offset = opts.centers === false ? 0 : 0.5;
    const pts = waypoints.map(([x, z]) => ({ x: x + offset, z: z + offset }));
    this.waypoints = pts;
    this.points = round > 0 && pts.length > 2 ? roundCorners(pts, round, opts.samples ?? 6) : pts;
    this.cum = [0];
    for (let i = 1; i < this.points.length; i++) {
      const a = this.points[i - 1];
      const b = this.points[i];
      this.cum.push(this.cum[i - 1] + Math.hypot(b.x - a.x, b.z - a.z));
    }
    this.length = this.cum[this.cum.length - 1];
    this.start = this.points[0];
    this.end = this.points[this.points.length - 1];
  }

  _seg(d) {
    const cum = this.cum;
    if (d <= 0) return 0;
    if (d >= this.length) return cum.length - 2;
    let lo = 0;
    let hi = cum.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= d) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  /** position at distance d along the path. Writes into `out` if given. */
  pointAt(d, out = { x: 0, z: 0 }) {
    const i = this._seg(d);
    const a = this.points[i];
    const b = this.points[i + 1] || a;
    const segLen = this.cum[i + 1] - this.cum[i] || 1;
    const t = Math.min(1, Math.max(0, (d - this.cum[i]) / segLen));
    out.x = a.x + (b.x - a.x) * t;
    out.z = a.z + (b.z - a.z) * t;
    return out;
  }

  /** unit direction {x, z} at distance d */
  dirAt(d, out = { x: 1, z: 0 }) {
    const i = this._seg(d);
    const a = this.points[i];
    const b = this.points[i + 1] || a;
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    out.x = (b.x - a.x) / len;
    out.z = (b.z - a.z) / len;
    return out;
  }

  /** yaw angle (radians, atan2(dz, dx)) at distance d */
  angleAt(d) {
    const dir = this.dirAt(d, _tmpDir);
    return Math.atan2(dir.z, dir.x);
  }

  /** find the distance along the path closest to point (x, z) */
  closestDist(x, z) {
    let best = 0;
    let bestD2 = Infinity;
    for (let i = 0; i < this.points.length - 1; i++) {
      const a = this.points[i];
      const b = this.points[i + 1];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const len2 = abx * abx + abz * abz || 1;
      let t = ((x - a.x) * abx + (z - a.z) * abz) / len2;
      t = Math.max(0, Math.min(1, t));
      const px = a.x + abx * t;
      const pz = a.z + abz * t;
      const d2 = (px - x) ** 2 + (pz - z) ** 2;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = this.cum[i] + Math.sqrt(len2) * t;
      }
    }
    return best;
  }
}

const _tmpDir = { x: 0, z: 0 };

function roundCorners(pts, r, samples) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const p0 = pts[i - 1];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const l1 = Math.hypot(p1.x - p0.x, p1.z - p0.z);
    const l2 = Math.hypot(p2.x - p1.x, p2.z - p1.z);
    const rr = Math.min(r, l1 / 2, l2 / 2);
    if (rr < 0.01 || l1 === 0 || l2 === 0) {
      out.push(p1);
      continue;
    }
    const a = { x: p1.x + ((p0.x - p1.x) / l1) * rr, z: p1.z + ((p0.z - p1.z) / l1) * rr };
    const b = { x: p1.x + ((p2.x - p1.x) / l2) * rr, z: p1.z + ((p2.z - p1.z) / l2) * rr };
    out.push(a);
    for (let s = 1; s < samples; s++) {
      const t = s / samples;
      const u = 1 - t;
      out.push({
        x: u * u * a.x + 2 * u * t * p1.x + t * t * b.x,
        z: u * u * a.z + 2 * u * t * p1.z + t * t * b.z,
      });
    }
    out.push(b);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

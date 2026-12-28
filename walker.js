// Walking without a physics engine: the visitor always stands on a surface.
// Every step pushes the body out of walls, then looks for ground; a step without ground is refused,
// so nobody can fall off a balcony or out of the garden.
import { Vector3, Ray, Line3, Box3 } from 'three';

export const RADIUS = 0.22, HEIGHT = 1.66, DUCK = 1.3;
const STEP_UP = 0.42, STEP_DOWN = 0.6, SUBSTEP = 0.06, DOOR_HALF = 0.03;

const ray = new Ray(), seg = new Line3(), box = new Box3(), a = new Vector3(), b = new Vector3();

export class Walker {
  constructor(bvh, doors) {
    this.bvh = bvh;
    this.doors = doors;          // each: {x0,z0,x1,z1,y0,y1,open}
    this.pos = new Vector3();    // feet
    this.height = HEIGHT;        // smaller while ducking under a low edge
    this.depth = 0;
  }

  get eye() { return this.height - 0.06; }

  // Floor height under the feet. The ring bridges narrow gaps, such as those before the front steps and the attic stairs.
  ground(x, y, z) {
    const g = this.floor(x, y, z);
    if (g !== null) return g;
    let ring = [];
    for (const r of [0.1, 0.17]) {
      if (!ring.length) ring = [[r, 0], [-r, 0], [0, r], [0, -r]].map(([a, b]) => this.floor(x + a, y, z + b)).filter((h) => h !== null);
    }
    return ring.length ? Math.max(...ring) : null;
  }

  floor(x, y, z) {
    ray.origin.set(x, y + STEP_UP, z);
    ray.direction.set(0, -1, 0);
    const hit = this.bvh.raycastFirst(ray, 2, 0, STEP_UP + STEP_DOWN);
    return hit ? hit.point.y : null;
  }

  // Move p horizontally out of walls and closed doors. Returns false if it does not fit.
  resolve(p) {
    for (let i = 0; i < 8; i++) {
      this.depth = 0;
      this.pushMesh(p);
      this.pushDoors(p);
      if (this.depth < 0.002) return true;
    }
    return this.depth < 0.02;
  }

  pushMesh(p) {
    seg.start.set(p.x, p.y + STEP_UP + RADIUS, p.z);
    seg.end.set(p.x, p.y + this.height - RADIUS, p.z);
    box.makeEmpty().expandByPoint(seg.start).expandByPoint(seg.end).expandByScalar(RADIUS);
    this.bvh.shapecast({
      intersectsBounds: (bounds) => bounds.intersectsBox(box),
      intersectsTriangle: (tri) => {
        const d = tri.closestPointToSegment(seg, a, b);
        if (d >= RADIUS) return;
        const depth = RADIUS - d;
        this.depth = Math.max(this.depth, depth);
        let nx = b.x - a.x, nz = b.z - a.z;
        const n = Math.hypot(nx, nz);
        if (n < 1e-6) return;
        nx = nx / n * depth; nz = nz / n * depth;
        p.x += nx; p.z += nz;
        seg.start.x += nx; seg.end.x += nx; seg.start.z += nz; seg.end.z += nz;
      },
    });
  }

  pushDoors(p) {
    for (const d of this.doors) {
      if (d.open || p.y + this.height < d.y0 || p.y + STEP_UP > d.y1) continue;
      const dist = doorDistance(d, p);
      const depth = RADIUS + DOOR_HALF - dist.d;
      if (depth <= 0 || dist.d < 1e-6) continue;
      this.depth = Math.max(this.depth, depth);
      p.x += dist.x / dist.d * depth;
      p.z += dist.z / dist.d * depth;
    }
  }

  // Where a small step would end, or null if it is impossible at this body height.
  tryStep(dx, dz, height) {
    this.height = height;
    const p = this.pos.clone();
    p.x += dx; p.z += dz;
    if (!this.resolve(p)) return null;
    const g = this.ground(p.x, p.y, p.z);
    if (g === null) return null;
    p.y = g;
    if (!this.resolve(p)) return null;
    return Math.hypot(p.x - this.pos.x, p.z - this.pos.z) > SUBSTEP * 4 ? null : p;
  }

  // One small step from this.pos. Ducks if that gets clearly further. Returns true if the visitor moved.
  step(dx, dz) {
    const l = Math.hypot(dx, dz);
    if (l < 1e-6) return false;
    const gain = (p) => (p ? ((p.x - this.pos.x) * dx + (p.z - this.pos.z) * dz) / l : -1);
    let p = this.tryStep(dx, dz, HEIGHT);
    if (gain(p) < l * 0.3) {
      const low = this.tryStep(dx, dz, DUCK);
      if (gain(low) > Math.max(gain(p), 0) + l * 0.4) p = low; else this.height = HEIGHT;
    }
    if (!p) return false;
    this.pos.copy(p);
    return true;
  }

  move(dx, dz) {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / SUBSTEP));
    dx /= n; dz /= n;
    for (let i = 0; i < n; i++) {
      if (!this.step(dx, dz) && !this.step(dx, 0)) this.step(0, dz);
    }
  }

  // Put the visitor on the ground near a point. y is roughly the floor height.
  place(x, y, z) {
    let g = this.ground(x, y, z);
    for (let drop = 0.5; g === null && drop < 4; drop += 0.5) g = this.ground(x, y - drop, z);
    this.height = HEIGHT;
    this.pos.set(x, g ?? y, z);
    this.resolve(this.pos);
    return g !== null;
  }
}

export function doorDistance(d, p) {
  const ex = d.x1 - d.x0, ez = d.z1 - d.z0;
  const t = Math.min(1, Math.max(0, ((p.x - d.x0) * ex + (p.z - d.z0) * ez) / (ex * ex + ez * ez)));
  const x = p.x - d.x0 - t * ex, z = p.z - d.z0 - t * ez;
  return { d: Math.hypot(x, z), x, z };
}

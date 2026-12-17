import { Vector3, Quaternion, Box3 } from "three";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";
import { fitsBed } from "../src/lib/quote/build-plate.js";

const down = new Vector3(0, -1, 0);
const toPrinter = new Quaternion().setFromAxisAngle(
  new Vector3(1, 0, 0),
  Math.PI / 2,
);

// Import rotates Z-up STL into Y-up Three.js space. Undo it exactly once on
// the complete preview transform, including any user-selected face and scale.
export function exportPart(model) {
  const part = model.clone();
  part.position.applyQuaternion(toPrinter);
  part.quaternion.premultiply(toPrinter);
  part.updateMatrixWorld(true);
  return new STLExporter().parse(part, { binary: true });
}
export function faceDown(normal) {
  return new Quaternion().setFromUnitVectors(normal.clone().normalize(), down);
}

// A concave shelf cannot touch the bed without part of the model going through it.
export function isOuterFace(geometry, face) {
  const points = geometry.attributes.position;
  const v = new Vector3();
  const limit = v.fromBufferAttribute(points, face.a).dot(face.normal) + 0.001;
  for (let i = 0; i < points.count; i++) {
    if (v.fromBufferAttribute(points, i).dot(face.normal) > limit) return false;
  }
  return true;
}

// Rank axial placements and dominant planar faces by projected unsupported area, first
// layer contact and height. Preserve the original orientation on ties.
export function bestOrientation(model, bed) {
  const g = model.geometry;
  const p = g.attributes.position,
    idx = g.index;
  const v = [new Vector3(), new Vector3(), new Vector3()];
  const a = new Vector3(),
    b = new Vector3(),
    size = new Vector3();
  // Bound work on dense curved meshes. Group coplanar triangles by direction,
  // then recompute true extremal contact on every shortlisted plane.
  const faces = new Map();
  for (let t = 0; t < (idx?.count ?? p.count); t += 3) {
    for (let k = 0; k < 3; k++)
      v[k].fromBufferAttribute(p, idx ? idx.getX(t + k) : t + k);
    a.subVectors(v[1], v[0]).cross(b.subVectors(v[2], v[0]));
    const area = a.length();
    if (!area) continue;
    a.normalize();
    const key =
      Math.round(a.x * 500) * 1002001 +
      Math.round(a.y * 500) * 1001 +
      Math.round(a.z * 500);
    const prev = faces.get(key);
    if (prev) prev.area += area;
    else if (faces.size < 30000) faces.set(key, { area, n: a.clone() });
  }
  const candidates = [...faces.values()]
    .sort((a, b) => b.area - a.area)
    .slice(0, 10)
    .map((f) => f.n);
  const bottom = new Box3();
  const seen = [];
  let best,
    score = Infinity;
  for (const n of [
    down,
    new Vector3(0, 1, 0),
    new Vector3(1, 0, 0),
    new Vector3(-1, 0, 0),
    new Vector3(0, 0, 1),
    new Vector3(0, 0, -1),
    ...candidates,
  ]) {
    if (seen.some((d) => d.dot(n) > 1 - 1e-10)) continue;
    seen.push(n);
    const q = faceDown(n);
    bottom.makeEmpty();
    for (let i = 0; i < p.count; i++)
      bottom.expandByPoint(a.fromBufferAttribute(p, i).applyQuaternion(q));
    bottom.getSize(size).multiplyScalar(model.scale.x);
    if (!fitsBed(size, bed)) {
      size.set(size.z, size.y, size.x);
      if (!fitsBed(size, bed)) continue;
      q.premultiply(new Quaternion().setFromAxisAngle(down, Math.PI / 2));
    }
    let contact = 0,
      overhang = 0;
    for (let t = 0; t < (idx?.count ?? p.count); t += 3) {
      for (let k = 0; k < 3; k++)
        v[k].fromBufferAttribute(p, idx ? idx.getX(t + k) : t + k);
      a.subVectors(v[1], v[0]).cross(b.subVectors(v[2], v[0]));
      const area = a.dot(n);
      if (area <= 0) continue;
      if (v.every((pt) => pt.dot(n) >= -bottom.min.y - 0.01)) contact += area;
      else if (area > 0.7071 * a.length()) overhang += area;
    }
    const value = (overhang - contact) * model.scale.x ** 2 + size.y * 0.01;
    if (value < score - 1e-5) {
      score = value;
      best = q;
    }
  }
  return best;
}

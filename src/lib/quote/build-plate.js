import * as T from "three";

// Bambu Studio 02.09.02.62, stock 0.4 mm profiles. Lips are outside the printable envelope.
// World axes: +Y is height, +Z faces the operator, one unit is one mm.
export const BEDS = {
  X1C: { width: 256, depth: 256, height: 250 },
  A1: { width: 256, depth: 256, height: 256 },
  A2L: { width: 330, depth: 320, height: 325 },
};
export function fitsBed(size, bed) {
  const tolerance = 1e-5;
  return (
    size.x <= bed.width + tolerance &&
    size.z <= bed.depth + tolerance &&
    size.y <= bed.height + tolerance
  );
}

export function placeOnBed(object) {
  const box = new T.Box3().setFromObject(object, true);
  const mid = box.getCenter(new T.Vector3());
  object.position.sub(new T.Vector3(mid.x, box.min.y, mid.z));
  object.updateMatrixWorld(true);
  return box.getSize(new T.Vector3());
}

/** @param {'A1'|'A2L'|'X1C'} printer */
export function createPlate(printer) {
  const { width, depth } = BEDS[printer];
  const large = printer === "A2L";
  const group = new T.Group();
  group.name = "Flux3D • " + printer;
  const ink = new T.MeshBasicMaterial({ color: 0x262729 });
  const steel = new T.MeshBasicMaterial({ color: 0x87847b });
  const gold = new T.MeshBasicMaterial({ color: 0xffbf32 });
  const add = (geometry, material, y) => {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.y = y;
    group.add(mesh);
    return mesh;
  };
  // Simplified outlines measured from the A1 (X1) and A2L (H2C) bed meshes.
  const outline = large
    ? [
        [-2.5, -18.5],
        [109, -18.5],
        [125, -3],
        [205, -3],
        [221, -18.5],
        [332.5, -18.5],
        [332.5, 328],
        [299, 328],
        [294, 323],
        [36, 323],
        [31, 328],
        [-2.5, 328],
      ]
    : [
        [0, 0],
        [72, 0],
        [82, -10],
        [258, -10],
        [258, 258],
        [165, 258],
        [157, 266],
        [101, 266],
        [93, 258],
        [0, 258],
      ];
  const shape = new T.Shape();
  const points = outline.map(
    ([x, y]) => new T.Vector2(x - width / 2, y - depth / 2),
  );
  const toward = (a, b) =>
    a.clone().lerp(b, Math.min(0.42, 4 / a.distanceTo(b)));
  const last = points.length - 1;
  shape.moveTo(...toward(points[0], points[last]).toArray());
  points.forEach((pt, i) => {
    const next = points[(i + 1) % points.length];
    const end = toward(pt, next);
    shape.quadraticCurveTo(pt.x, pt.y, end.x, end.y);
    shape.lineTo(...toward(next, pt).toArray());
  });
  const thickness = large ? 0.7 : 0.4;
  const geo = new T.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
  });
  geo.rotateX(-Math.PI / 2);
  add(geo, ink, -thickness - 0.04);
  const base = new T.BoxGeometry(width - 4, 3, depth - 4);
  add(base, steel, -thickness - 1.55);
  function surface(width, height, resolution, paint) {
    const c = document.createElement("canvas");
    c.width = width * resolution;
    c.height = height * resolution;
    const ctx = c.getContext("2d");
    ctx.scale(resolution, resolution);
    paint(ctx);
    const map = new T.CanvasTexture(c);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 8;
    const material = new T.MeshBasicMaterial({ map, toneMapped: false });
    const mesh = add(
      new T.PlaneGeometry(width, height).rotateX(-Math.PI / 2),
      material,
      0,
    );
    mesh.receiveShadow = true;
    return mesh;
  }
  surface(width, depth, 6, (ctx) => {
    ctx.fillStyle = "#343538";
    ctx.fillRect(0, 0, width, depth);
    const pixels = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
    let seed = 13;
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const grain = (seed >>> 28) - 8;
      for (let j = 0; j < 3; j++) pixels.data[i + j] += grain;
    }
    ctx.putImageData(pixels, 0, 0);
    for (let n = 0; n < width; n += 10) {
      ctx.fillStyle = n % 50 ? "#515255" : "#737477";
      const line = n % 50 ? 0.29 : 0.48;
      ctx.fillRect(n, 0, line, depth);
      ctx.fillRect(0, depth - n - line, width, line);
    }
    ctx.strokeStyle = "#aeada9";
    ctx.lineWidth = 0.75;
    ctx.strokeRect(0, 0, width, depth);
    ctx.fillStyle = "#e5e4da";
    ctx.font = "bold 4px Arial";
    for (let n = 50; n < width; n += 50) {
      ctx.fillText(n, n - 3, depth - 3);
      ctx.fillText(n, 2, depth + 1 - n);
    }
    if (printer === "X1C") {
      ctx.fillStyle = "#773e34";
      ctx.fillRect(0, depth - 28, 18, 28);
      ctx.strokeStyle = "#ffb349";
      ctx.lineWidth = 0.8;
      for (let x = 0; x < 18; x += 4) {
        ctx.beginPath();
        ctx.moveTo(x, depth);
        ctx.lineTo(x + 3, depth - 28);
        ctx.stroke();
      }
      ctx.fillStyle = "#e5e4da";
    }
    ctx.font = "bold 6px Arial";
    ctx.fillText(printer + "   /   " + width + " × " + depth + " mm", 6, 10);
    ctx.fillStyle = "#ffbf32";
    ctx.fillRect(0, depth - 8, 1.8, 8);
    ctx.fillRect(0, depth - 1.8, 8, 1.8);
  });
  const logo = surface(80, 16, 12, (ctx) => {
    ctx.fillStyle = "#262729";
    ctx.fillRect(0, 0, 80, 16);
    ctx.textAlign = "center";
    ctx.font = "900 15px Arial";
    ctx.fillStyle = "#fffaf0";
    ctx.fillText("Flux3D", 40, 13.5);
    ctx.fillStyle = "#ffbf32";
    ctx.fillRect(6, 7, 6, 2);
    ctx.fillRect(68, 7, 6, 2);
  });
  logo.scale.y = large ? 0.95 : 0.59;
  logo.position.set(large ? -110 : 12, 0, depth / 2 + (large ? 10 : 5));
  for (const x of large ? [98, 122] : [91, 105]) {
    const stripe = add(
      new T.BoxGeometry(large ? 18 : 10, 0.05, large ? 9 : 5),
      gold,
      -0.01,
    );
    stripe.position.set(x, -0.01, depth / 2 + (large ? 10 : 5));
  }
  return group;
}

export function disposePlate(group) {
  const materials = new Set();
  group.children.forEach((mesh) => {
    mesh.geometry.dispose();
    materials.add(mesh.material);
  });
  materials.forEach((material) => {
    material.map?.dispose();
    material.dispose();
  });
}

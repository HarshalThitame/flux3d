import * as T from "three";
import { placeOnBed } from "../src/lib/quote/build-plate.js";

// Arrange a single combined STL so Bambu retains the relative part positions.
export function arrange(parts, bed) {
  const boxes = parts.children
    .map((part) => ({ part, size: placeOnBed(part) }))
    .sort((a, b) => b.size.z - a.size.z);
  let x = 0,
    z = 0,
    row = 0;
  for (const { part, size } of boxes) {
    if (x && x + size.x > bed.width + 0.00001) {
      x = 0;
      z += row + 10;
      row = 0;
    }
    part.position.x += x + size.x / 2;
    part.position.z += z + size.z / 2;
    row = Math.max(row, size.z);
    x += size.x + 10;
  }
  const bbox = new T.Box3().setFromObject(parts, true);
  const center = bbox.getCenter(new T.Vector3());
  for (const part of parts.children) {
    part.position.x -= center.x;
    part.position.z -= center.z;
  }
  parts.updateMatrixWorld(true);
  return bbox.getSize(new T.Vector3());
}
export async function decodePaths(encoded) {
  const compressed = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
  const stream = new Blob([compressed])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));
  const data = new DataView(await new Response(stream).arrayBuffer());
  const points = new Float32Array((data.byteLength / 10) * 6);
  for (let i = 0, j = 0; i < data.byteLength; i += 10) {
    const height = data.getUint16(i + 8, true) / 100;
    for (const n of [i, i + 4]) {
      points[j++] = data.getInt16(n, true) / 100;
      points[j++] = height;
      points[j++] = -data.getInt16(n + 2, true) / 100;
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.BufferAttribute(points, 3));
  return new T.LineSegments(
    geometry,
    new T.LineBasicMaterial({
      color: 0x008eaa,
      transparent: true,
      opacity: 0.19,
      depthWrite: false,
    }),
  );
}

export function ghostPlate(plate, below) {
  if (plate.userData.below === below) return;
  plate.userData.below = below;
  for (const { material: m } of plate.children) {
    m.userData.solid ??= {
      opacity: m.opacity,
      transparent: m.transparent,
      depthWrite: m.depthWrite,
      side: m.side,
    };
    Object.assign(
      m,
      below
        ? {
            opacity: m.userData.solid.opacity * 0.16,
            transparent: true,
            depthWrite: false,
            side: T.DoubleSide,
          }
        : m.userData.solid,
    );
    m.needsUpdate = true;
  }
}
export function scan(scene) {
  const group = new T.Group();
  scene.add(group);
  const ring = new T.Mesh(
    new T.RingGeometry(0.78, 1, 80),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      vertexShader:
        "varying vec2 v; void main(){v=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:
        "varying vec2 v; void main(){float f=abs(length(v)-.89);gl_FragColor=vec4(1.,.39,.015, .84*exp(-f*40.));}",
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  group.add(ring);
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d"),
    gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "#fff8bd");
  gradient.addColorStop(0.25, "#ffaf37ab");
  gradient.addColorStop(1, "#ff720000");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new T.CanvasTexture(c);
  const sparks = Array.from({ length: 48 }, () => {
    const spark = new T.Sprite(
      new T.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
      }),
    );
    group.add(spark);
    return spark;
  });
  let size;
  group.visible = false;
  return {
    start(parts) {
      size = new T.Box3().setFromObject(parts, true).getSize(new T.Vector3());
      group.visible = true;
    },
    stop() {
      group.visible = false;
    },
    frame(t, parts) {
      if (!group.visible) return;
      const wave = (t % 2700) / 2700;
      ring.position.y = wave * size.y;
      ring.scale.set(size.x * 0.72, size.z * 0.72, 1);
      for (const part of parts.children) {
        part.material.emissive.setHex(0xff7000);
        part.material.emissiveIntensity = 0.18 + 0.13 * Math.sin(t * 0.006);
      }
      sparks.forEach((s, i) => {
        const k = (wave + i * 0.618) % 1,
          theta = i * 2.4 + t * 0.00035;
        const r = 0.22 + k * 0.62;
        s.position.set(
          Math.cos(theta) * size.x * r,
          k * size.y + 2,
          Math.sin(theta) * size.z * r,
        );
        s.material.opacity = Math.sin(k * Math.PI) * 0.88;
        const scale =
          (i % 6 === 0 ? 0.42 : 0.11) * Math.max(35, Math.min(size.x, size.z));
        s.scale.set(scale, scale * (i % 6 === 0 ? 1 : 2.8), 1);
      });
    },
  };
}

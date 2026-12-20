"use client";
import { useState, useEffect } from "react";
import { Mesh, MeshStandardMaterial } from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import ModelPreviewCanvas from "@/components/instant-quote/ModelPreviewCanvas";
export default function Preview({ url }: { url: string }) {
  const [object, set] = useState<Mesh | null>(null);
  const [failed, fail] = useState(false);
  const [wire, toggle] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    const material = new MeshStandardMaterial();
    let mesh: Mesh | undefined;
    fetch(url, { signal: ctrl.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const bytes = await r.arrayBuffer();
        if (ctrl.signal.aborted) return;
        const geometry = new STLLoader().parse(bytes);
        geometry.center();
        mesh = new Mesh(geometry, material);
        set(mesh);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) fail(true);
      });
    return () => {
      ctrl.abort();
      mesh?.geometry.dispose();
      material.dispose();
    };
  }, [url]);
  return failed ? (
    <p>Plate preview unavailable. The stored model may have expired.</p>
  ) : object ? (
    <>
      <button onClick={() => toggle(!wire)}>
        {wire ? "Solid" : "Wireframe"}
      </button>
      <div style={{ height: 340, position: "relative" }}>
        <ModelPreviewCanvas
          object={object}
          displayMode={wire ? "wireframe" : "solid"}
        />
      </div>
    </>
  ) : (
    <p>Loading plate…</p>
  );
}

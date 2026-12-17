"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, type RootState } from "@react-three/fiber";
import {
  AdaptiveDpr,
  Bounds,
  Environment,
  OrbitControls,
} from "@react-three/drei";
import {
  Box3,
  BoxGeometry,
  DoubleSide,
  EdgesGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  Plane,
  Vector3,
} from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import {
  BEDS,
  createPlate,
  disposePlate,
  placeOnBed,
} from "@/lib/quote/build-plate";
import { getMaterialShaderProps } from "@/lib/quote/material-shaders";

export type ModelPreviewCanvasProps = {
  object: Object3D;
  printer?: keyof typeof BEDS;
  materialId?: string;
  colorName?: string;
  displayMode?: "solid" | "wireframe" | "xray";
  showBuildVolume?: boolean;
  clippingZPercent?: number;
  cameraPreset?: "iso" | "top" | "front" | "side" | null;
  onPresetApplied?: () => void;
  scalePercent?: number;
};

type BedProps = { printer: keyof typeof BEDS };

function BuildPlate({ printer }: BedProps) {
  const plate = useMemo(() => createPlate(printer), [printer]);
  useEffect(() => () => disposePlate(plate), [plate]);
  return <primitive object={plate} />;
}

function BuildVolumeCage({ printer }: BedProps) {
  const cageMesh = useMemo(() => {
    const { width, height, depth } = BEDS[printer];
    const geometry = new BoxGeometry(width, height, depth);
    const edges = new EdgesGeometry(geometry);
    const material = new LineBasicMaterial({
      color: "#38bdf8",
      opacity: 0.35,
      transparent: true,
    });
    const lineSegments = new LineSegments(edges, material);
    geometry.dispose();
    lineSegments.position.set(0, height / 2, 0);
    return lineSegments;
  }, [printer]);
  useEffect(
    () => () => {
      cageMesh.geometry.dispose();
      cageMesh.material.dispose();
    },
    [cageMesh],
  );

  return <primitive object={cageMesh} />;
}

function ViewerModel({
  object,
  materialId,
  colorName,
  displayMode = "solid",
  clippingZPercent = 100,
  scalePercent = 100,
}: {
  object: Object3D;
  materialId?: string;
  colorName?: string;
  displayMode?: "solid" | "wireframe" | "xray";
  clippingZPercent?: number;
  scalePercent?: number;
}) {
  const pbr = useMemo(
    () => getMaterialShaderProps(materialId, colorName),
    [materialId, colorName],
  );

  const { clone } = useMemo(() => {
    const cloned = object.clone(true);
    cloned.scale.multiplyScalar(Math.max(0.01, scalePercent / 100));
    placeOnBed(cloned);

    const box = new Box3().setFromObject(cloned);
    const size = new Vector3();
    box.getSize(size);

    let planes: Plane[] = [];
    if (clippingZPercent < 100) {
      const minZ = box.min.z;
      const maxZ = box.max.z;
      const cutZ = minZ + (maxZ - minZ) * (clippingZPercent / 100);
      // Normal points towards positive Z; plane constant is distance from origin
      planes = [new Plane(new Vector3(0, 0, -1), cutZ)];
    }

    cloned.traverse((child) => {
      if (child instanceof Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;

        if (displayMode === "wireframe") {
          child.material = new MeshStandardMaterial({
            color: pbr.color,
            wireframe: true,
            side: DoubleSide,
            clippingPlanes: planes,
          });
        } else if (displayMode === "xray") {
          child.material = new MeshPhysicalMaterial({
            color: pbr.color,
            transparent: true,
            opacity: 0.35,
            roughness: 0.1,
            metalness: 0.1,
            depthWrite: false,
            side: DoubleSide,
            clippingPlanes: planes,
          });
        } else {
          // Solid PBR Shading
          child.material = new MeshPhysicalMaterial({
            color: pbr.color,
            roughness: pbr.roughness,
            metalness: pbr.metalness,
            clearcoat: pbr.clearcoat ?? 0,
            clearcoatRoughness: pbr.clearcoatRoughness ?? 0.1,
            transmission: pbr.transmission ?? 0,
            ior: pbr.ior ?? 1.5,
            side: DoubleSide,
            clippingPlanes: planes,
          });
        }
      }
    });

    return { clone: cloned, clippingPlanes: planes };
  }, [object, pbr, displayMode, clippingZPercent, scalePercent]);

  return <primitive object={clone} />;
}

export default function ModelPreviewCanvas({
  printer = "A1",
  object,
  materialId,
  colorName,
  displayMode = "solid",
  showBuildVolume = false,
  clippingZPercent = 100,
  cameraPreset,
  onPresetApplied,
  scalePercent = 100,
}: ModelPreviewCanvasProps) {
  const [contextLost, setContextLost] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const controlsRef = useRef<OrbitControlsImpl>(null);

  const handleCreated = useCallback((state: RootState) => {
    const renderer = state.gl;
    renderer.localClippingEnabled = true;
    renderer.domElement.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      setContextLost(true);
    });
    renderer.domElement.addEventListener("webglcontextrestored", () => {
      setContextLost(false);
    });
  }, []);

  useEffect(() => {
    if (!controlsRef.current || !cameraPreset) return;

    const controls = controlsRef.current;
    const distance = controls.object.position.distanceTo(controls.target);
    const direction = {
      iso: new Vector3(215, 270, 490),
      top: new Vector3(0, 1, 0.0001),
      front: new Vector3(0, 0.001, 1),
      side: new Vector3(1, 0.001, 0),
    }[cameraPreset];
    controls.object.position
      .copy(controls.target)
      .addScaledVector(direction.normalize(), distance);
    controls.update();

    if (onPresetApplied) {
      onPresetApplied();
    }
  }, [cameraPreset, onPresetApplied]);

  useEffect(() => {
    if (contextLost) {
      const timer = setInterval(() => {
        if (canvasRef.current) {
          const canvas = canvasRef.current;
          const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
          if (gl) {
            setContextLost(false);
            clearInterval(timer);
          }
        }
      }, 1000);
      return () => clearInterval(timer);
    }
  }, [contextLost]);

  if (contextLost) {
    return (
      <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-[#070a12]">
        <div className="text-center">
          <div className="mx-auto mb-3 h-10 w-10 animate-pulse rounded-full bg-white/10" />
          <p className="text-sm text-white/60">3D preview unavailable</p>
          <p className="mt-1 text-xs text-white/30">
            WebGL context was lost. Reload the page to restore.
          </p>
        </div>
      </div>
    );
  }

  return (
    <Canvas
      ref={canvasRef}
      className="!absolute !inset-0"
      camera={{ position: [215, 270, 490], fov: 34 }}
      dpr={[1, 1.5]}
      frameloop="demand"
      onCreated={handleCreated}
      gl={{
        powerPreference: "high-performance",
        failIfMajorPerformanceCaveat: false,
        localClippingEnabled: true,
      }}
    >
      <AdaptiveDpr pixelated />
      <color attach="background" args={["#f3efe5"]} />

      {/* Studio Environment & Lighting */}
      <Environment files="/hdri/studio_small_03_1k.hdr" resolution={128} />
      <ambientLight intensity={0.65} />
      <directionalLight position={[120, 150, 80]} intensity={1.2} castShadow />
      <directionalLight position={[-100, -60, -80]} intensity={0.35} />

      <Bounds key={printer} fit clip observe margin={1.08}>
        <BuildPlate printer={printer} />
        {showBuildVolume && <BuildVolumeCage printer={printer} />}
        <ViewerModel
          object={object}
          materialId={materialId}
          colorName={colorName}
          displayMode={displayMode}
          clippingZPercent={clippingZPercent}
          scalePercent={scalePercent}
        />
      </Bounds>

      <OrbitControls
        ref={controlsRef}
        makeDefault
        maxPolarAngle={Math.PI / 2}
        enablePan
        enableZoom
        enableRotate
      />
    </Canvas>
  );
}

import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ACCENT_COLOR, GRADE_COLORS, SEGMENT_BLOCKS, UNEVALUATED_COLOR } from '../constants';
import type {
  CountermeasureSection,
  GradeFilter,
  RingEvalResult,
  ViewMode,
  VisionEvidence,
} from '../types';

export interface CameraFocusCommand {
  ringId: number;
  endRingId?: number;
  nonce: number;
}

interface TunnelCanvas3DProps {
  rings: number[];
  ringResultMap: Map<number, RingEvalResult>;
  liveGrades: Map<number, number>;
  liveRedlineRings: Set<number>;
  anomalyRings: Set<number>;
  scanningRingIndex: number | null;
  sections: CountermeasureSection[];
  photos: VisionEvidence[];
  viewMode: ViewMode;
  gradeFilter: GradeFilter;
  selectedRingId: number | null;
  isEntryView: boolean;
  focusCommand: CameraFocusCommand | null;
  resetCameraNonce: number;
  jointType?: string;
  onSelectRing: (ringId: number) => void;
  onWebGLUnavailable: () => void;
}

// Segment arc definitions (degrees, sum = 360)
// Positioned so in cutaway3d, L2 (front-upper) and B2 (front-lower) open toward camera (+Z/+X)
const BLOCK_ARCS: Array<{ code: (typeof SEGMENT_BLOCKS)[number]; startDeg: number; spanDeg: number }> = [
  { code: 'F', startDeg: 78, spanDeg: 24 },     // Crown key block (top)
  { code: 'L1', startDeg: 102, spanDeg: 66 },   // Back-upper
  { code: 'B1', startDeg: 168, spanDeg: 68 },   // Back-lower
  { code: 'B3', startDeg: 236, spanDeg: 68 },   // Invert bottom
  { code: 'B2', startDeg: 304, spanDeg: 68 },   // Front-lower (cutaway open)
  { code: 'L2', startDeg: 12, spanDeg: 66 },    // Front-upper (cutaway open)
];

function createArcSegmentGeometry(
  innerR: number,
  outerR: number,
  startDeg: number,
  spanDeg: number,
  widthZ: number
): THREE.BufferGeometry {
  const gapDeg = 1.4;
  const a0 = THREE.MathUtils.degToRad(startDeg + gapDeg * 0.5);
  const a1 = THREE.MathUtils.degToRad(startDeg + spanDeg - gapDeg * 0.5);
  const shape = new THREE.Shape();
  const steps = Math.max(8, Math.round(spanDeg / 6));

  shape.moveTo(Math.cos(a0) * outerR, Math.sin(a0) * outerR);
  for (let i = 1; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    shape.lineTo(Math.cos(a) * outerR, Math.sin(a) * outerR);
  }
  for (let i = steps; i >= 0; i--) {
    const a = a0 + ((a1 - a0) * i) / steps;
    shape.lineTo(Math.cos(a) * innerR, Math.sin(a) * innerR);
  }
  shape.closePath();

  const extrudeSettings: THREE.ExtrudeGeometryOptions = {
    depth: widthZ,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 1,
    curveSegments: 1,
  };
  const geo = new THREE.ExtrudeGeometry(shape, extrudeSettings);
  geo.translate(0, 0, -widthZ * 0.5);
  geo.computeVertexNormals();
  return geo;
}

function makeTextSprite(text: string, bgColor: string, textColor: string, scaleW = 5.4, scaleH = 1.35): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 512, 128);
    ctx.fillStyle = bgColor;
    ctx.beginPath();
    ctx.roundRect(12, 16, 488, 96, 18);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20, 27, 36, 0.16)';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = textColor;
    ctx.font = '600 42px system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 66);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scaleW, scaleH, 1);
  return sprite;
}

function matchesGradeFilter(grade: number | null, filter: GradeFilter): boolean {
  if (filter === 'all') return true;
  if (grade === null) return false;
  if (filter === '1-2') return grade === 1 || grade === 2;
  return String(grade) === filter;
}

function getRingHexColor(
  ringId: number,
  idx: number,
  ringResultMap: Map<number, RingEvalResult>,
  liveGrades: Map<number, number>,
  anomalyRings: Set<number>,
  scanningRingIndex: number | null,
  pendingPhotoRings: Set<number>,
  isEntryView: boolean
): string {
  if (anomalyRings.has(ringId)) {
    return GRADE_COLORS[5].main;
  }
  const res = ringResultMap.get(ringId);
  if (res) {
    return GRADE_COLORS[res.thir]?.main ?? UNEVALUATED_COLOR;
  }
  const live = liveGrades.get(ringId);
  if (live !== undefined) {
    return GRADE_COLORS[live]?.main ?? UNEVALUATED_COLOR;
  }
  if (pendingPhotoRings.has(ringId)) {
    return GRADE_COLORS[3].main;
  }
  if (scanningRingIndex !== null && Math.abs(idx - scanningRingIndex) <= 1) {
    return ACCENT_COLOR;
  }
  // Entry view subtle engineering showcase tint on key demonstration zones (110~160) when unevaluated
  if (isEntryView) {
    if (ringId === 112 || ringId === 152) return GRADE_COLORS[5].main;
    if (ringId >= 110 && ringId <= 160) return '#B8C4D0';
  }
  return UNEVALUATED_COLOR;
}

export const TunnelCanvas3D: React.FC<TunnelCanvas3DProps> = ({
  rings,
  ringResultMap,
  liveGrades,
  liveRedlineRings,
  anomalyRings,
  scanningRingIndex,
  sections,
  photos,
  viewMode,
  gradeFilter,
  selectedRingId,
  isEntryView,
  focusCommand,
  resetCameraNonce,
  jointType = 'staggered',
  onSelectRing,
  onWebGLUnavailable,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onSelectRingRef = useRef(onSelectRing);
  onSelectRingRef.current = onSelectRing;
  const onWebGLUnavailableRef = useRef(onWebGLUnavailable);
  onWebGLUnavailableRef.current = onWebGLUnavailable;

  // Persistent Three.js state across Entry View <-> Workbench transitions (NEVER rebuilt!)
  const engineRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    tunnelGroup: THREE.Group;
    overlayGroup: THREE.Group;
    activeMeshes: THREE.InstancedMesh[];
    dimmedMeshes: THREE.InstancedMesh[];
    jointLines: THREE.LineSegments | null;
    ringCount: number;
    ringIds: number[];
    ringPitch: number;
    currentColors: THREE.Color[];
    targetColors: THREE.Color[];
    colorAnimStart: number;
    colorAnimDuration: number;
    lowFpsStreak: number;
    instantColorMode: boolean;
    reducedMotion: boolean;
    orbitAnim: {
      active: boolean;
      startTime: number;
      duration: number;
      fromPos: THREE.Vector3;
      toPos: THREE.Vector3;
      fromTarget: THREE.Vector3;
      toTarget: THREE.Vector3;
    };
    isEntryView: boolean;
    viewMode: ViewMode;
    disposed: boolean;
    rafId: number;
  } | null>(null);

  const ringIdToX = (idx: number, total: number, pitch: number): number => {
    return (idx - (total - 1) * 0.5) * pitch;
  };

  // Initialize WebGL renderer ONCE
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      onWebGLUnavailableRef.current();
      return;
    }

    const gl = renderer.getContext();
    if (!gl) {
      renderer.dispose();
      onWebGLUnavailableRef.current();
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 960, container.clientHeight || 640);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      onWebGLUnavailableRef.current();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      38,
      (container.clientWidth || 960) / Math.max(container.clientHeight || 640, 1),
      0.5,
      1200
    );
    camera.position.set(22, 16, 46);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxDistance = 320;
    controls.minDistance = 6;
    controls.maxPolarAngle = Math.PI * 0.85;
    controls.target.set(0, 0, 0);

    // Lighting per DESIGN.md
    const hemiLight = new THREE.HemisphereLight(0xf7fafc, 0xb8c3ce, 0.88);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 0.92);
    dirLight.position.set(24, 42, 36);
    scene.add(dirLight);

    const rimLight = new THREE.DirectionalLight(0xd6e4f2, 0.38);
    rimLight.position.set(-28, -10, -32);
    scene.add(rimLight);

    const tunnelGroup = new THREE.Group();
    const overlayGroup = new THREE.Group();
    scene.add(tunnelGroup);
    scene.add(overlayGroup);

    const engine = {
      renderer,
      scene,
      camera,
      controls,
      tunnelGroup,
      overlayGroup,
      activeMeshes: [] as THREE.InstancedMesh[],
      dimmedMeshes: [] as THREE.InstancedMesh[],
      jointLines: null as THREE.LineSegments | null,
      ringCount: 0,
      ringIds: [] as number[],
      ringPitch: 1.05,
      currentColors: [] as THREE.Color[],
      targetColors: [] as THREE.Color[],
      colorAnimStart: 0,
      colorAnimDuration: 240,
      lowFpsStreak: 0,
      instantColorMode: reducedMotion,
      reducedMotion,
      orbitAnim: {
        active: false,
        startTime: 0,
        duration: 360,
        fromPos: new THREE.Vector3(),
        toPos: new THREE.Vector3(),
        fromTarget: new THREE.Vector3(),
        toTarget: new THREE.Vector3(),
      },
      isEntryView,
      viewMode,
      disposed: false,
      rafId: 0,
    };
    engineRef.current = engine;

    // Interrupt transform.orbit immediately on any user pointer/wheel input (MOTION.md)
    const cancelOrbit = () => {
      engine.orbitAnim.active = false;
    };
    renderer.domElement.addEventListener('pointerdown', cancelOrbit, { passive: true });
    renderer.domElement.addEventListener('wheel', cancelOrbit, { passive: true });

    // Raycast ring click pickup (distinguish click vs drag)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (engine.isEntryView) return;
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const candidates = [...engine.activeMeshes, ...engine.dimmedMeshes];
      const hits = raycaster.intersectObjects(candidates, false);
      if (hits.length > 0 && hits[0].instanceId !== undefined) {
        const idx = hits[0].instanceId;
        const rid = engine.ringIds[idx];
        if (rid !== undefined) {
          onSelectRingRef.current(rid);
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // ResizeObserver for crisp viewport sizing
    const resizeObserver = new ResizeObserver(() => {
      if (!container || engine.disposed) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w < 10 || h < 10) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // Render loop
    let lastFrameTime = performance.now();
    const tempColor = new THREE.Color();

    const animate = (now: number) => {
      if (engine.disposed) return;
      engine.rafId = requestAnimationFrame(animate);

      const dt = now - lastFrameTime;
      lastFrameTime = now;
      if (dt > 0 && dt < 500) {
        const fps = 1000 / dt;
        if (fps < 50) {
          engine.lowFpsStreak += 1;
          if (engine.lowFpsStreak >= 10) {
            engine.instantColorMode = true;
          }
        } else {
          engine.lowFpsStreak = 0;
        }
      }

      // 1. Entry View slow showcase rotation (zero motion if reducedMotion)
      if (engine.isEntryView && !engine.reducedMotion && !engine.orbitAnim.active) {
        const angle = now * 0.00018;
        const radius = 52;
        camera.position.x = -8 + Math.sin(angle) * 14;
        camera.position.y = 14 + Math.cos(angle * 0.7) * 2.5;
        camera.position.z = radius * 0.85;
        controls.target.set(-10, -0.5, 0);
      }

      // 2. transform.orbit smooth camera interpolation
      if (engine.orbitAnim.active) {
        const elapsed = now - engine.orbitAnim.startTime;
        const rawT = Math.min(1, elapsed / Math.max(engine.orbitAnim.duration, 1));
        const eased = 1 - Math.pow(1 - rawT, 3);
        camera.position.lerpVectors(engine.orbitAnim.fromPos, engine.orbitAnim.toPos, eased);
        controls.target.lerpVectors(engine.orbitAnim.fromTarget, engine.orbitAnim.toTarget, eased);
        if (rawT >= 1) {
          engine.orbitAnim.active = false;
        }
      }

      // 3. procedural.tunnel-ring-recolor deterministic color interpolation
      if (engine.ringCount > 0 && engine.activeMeshes.length > 0) {
        const elapsedColor = now - engine.colorAnimStart;
        const tColor =
          engine.instantColorMode || engine.colorAnimDuration <= 0
            ? 1
            : Math.min(1, elapsedColor / engine.colorAnimDuration);
        const easeColor = 1 - Math.pow(1 - tColor, 3);

        if (tColor <= 1) {
          let changed = false;
          for (let i = 0; i < engine.ringCount; i++) {
            const cur = engine.currentColors[i];
            const tgt = engine.targetColors[i];
            if (!cur || !tgt) continue;
            if (tColor >= 1) {
              if (!cur.equals(tgt)) {
                cur.copy(tgt);
                changed = true;
              }
            } else {
              tempColor.copy(cur).lerp(tgt, easeColor);
              for (const mesh of engine.activeMeshes) {
                mesh.setColorAt(i, tempColor);
              }
              changed = true;
            }
          }
          if (changed) {
            if (tColor >= 1) {
              for (let i = 0; i < engine.ringCount; i++) {
                for (const mesh of engine.activeMeshes) {
                  mesh.setColorAt(i, engine.currentColors[i]);
                }
              }
            }
            for (const mesh of engine.activeMeshes) {
              if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
            }
          }
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };

    engine.rafId = requestAnimationFrame(animate);

    return () => {
      engine.disposed = true;
      cancelAnimationFrame(engine.rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', cancelOrbit);
      renderer.domElement.removeEventListener('wheel', cancelOrbit);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      engineRef.current = null;
    };
  }, []);

  // Rebuild instanced tunnel geometry when ring count or jointType changes
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;

    const ringList = rings.length > 0 ? rings : Array.from({ length: 81 }, (_, i) => 100 + i);
    const count = ringList.length;
    const pitch = count > 200 ? 0.42 : count > 120 ? 0.72 : 1.05;
    const segWidth = pitch * 0.91;
    const innerR = 2.75;
    const outerR = 3.12;

    // Clear previous meshes
    for (const m of [...engine.activeMeshes, ...engine.dimmedMeshes]) {
      engine.tunnelGroup.remove(m);
      m.geometry.dispose();
      if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
      else m.material.dispose();
    }
    if (engine.jointLines) {
      engine.tunnelGroup.remove(engine.jointLines);
      engine.jointLines.geometry.dispose();
      (engine.jointLines.material as THREE.Material).dispose();
      engine.jointLines = null;
    }

    engine.activeMeshes = [];
    engine.dimmedMeshes = [];
    engine.ringCount = count;
    engine.ringIds = ringList;
    engine.ringPitch = pitch;
    engine.currentColors = Array.from({ length: count }, () => new THREE.Color(UNEVALUATED_COLOR));
    engine.targetColors = Array.from({ length: count }, () => new THREE.Color(UNEVALUATED_COLOR));

    // Rotate tunnel along X-axis (extruded along Z, rotated Y +90° so tunnel axis is X)
    const dummy = new THREE.Object3D();

    for (let bIdx = 0; bIdx < BLOCK_ARCS.length; bIdx++) {
      const arc = BLOCK_ARCS[bIdx];
      const geo = createArcSegmentGeometry(innerR, outerR, arc.startDeg, arc.spanDeg, segWidth);
      // Rotate geometry so ring lies in YZ plane and extrudes along X axis
      geo.rotateY(Math.PI / 2);

      const activeMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.86,
        metalness: 0.04,
      });
      const dimmedMat = new THREE.MeshStandardMaterial({
        color: 0xc9d0d7,
        roughness: 0.9,
        metalness: 0.02,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
      });

      const activeMesh = new THREE.InstancedMesh(geo, activeMat, count);
      const dimmedMesh = new THREE.InstancedMesh(geo.clone(), dimmedMat, count);
      activeMesh.userData.blockCode = arc.code;
      dimmedMesh.userData.blockCode = arc.code;

      const baseColor = new THREE.Color(UNEVALUATED_COLOR);
      for (let i = 0; i < count; i++) {
        const x = ringIdToX(i, count, pitch);
        const staggerRad =
          jointType === 'straight' ? 0 : THREE.MathUtils.degToRad(i % 2 === 0 ? -14 : 14);
        dummy.position.set(x, 0, 0);
        dummy.rotation.set(staggerRad, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        activeMesh.setMatrixAt(i, dummy.matrix);
        activeMesh.setColorAt(i, baseColor);

        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        dimmedMesh.setMatrixAt(i, dummy.matrix);
      }

      activeMesh.instanceMatrix.needsUpdate = true;
      if (activeMesh.instanceColor) activeMesh.instanceColor.needsUpdate = true;
      dimmedMesh.instanceMatrix.needsUpdate = true;

      engine.tunnelGroup.add(activeMesh);
      engine.tunnelGroup.add(dimmedMesh);
      engine.activeMeshes.push(activeMesh);
      engine.dimmedMeshes.push(dimmedMesh);
    }

    // Ring joint seam lines (#5A6572) around the outer/inner circumference every ring
    const seamPositions: number[] = [];
    const ringSegs = 28;
    const seamRadius = outerR + 0.012;
    const stepRing = count > 250 ? 4 : 1;
    for (let i = 0; i < count; i += stepRing) {
      const x = ringIdToX(i, count, pitch) - pitch * 0.48;
      for (let s = 0; s < ringSegs; s++) {
        const a0 = (s / ringSegs) * Math.PI * 2;
        const a1 = ((s + 1) / ringSegs) * Math.PI * 2;
        seamPositions.push(
          x,
          Math.sin(a0) * seamRadius,
          Math.cos(a0) * seamRadius,
          x,
          Math.sin(a1) * seamRadius,
          Math.cos(a1) * seamRadius
        );
      }
    }
    const seamGeo = new THREE.BufferGeometry();
    seamGeo.setAttribute('position', new THREE.Float32BufferAttribute(seamPositions, 3));
    const seamMat = new THREE.LineBasicMaterial({
      color: 0x5a6572,
      transparent: true,
      opacity: 0.35,
    });
    const jointLines = new THREE.LineSegments(seamGeo, seamMat);
    engine.tunnelGroup.add(jointLines);
    engine.jointLines = jointLines;

    // Fit camera to tunnel length nicely
    const totalLen = count * pitch;
    const dist = Math.min(180, Math.max(36, totalLen * 0.72));
    if (!engine.isEntryView) {
      engine.camera.position.set(totalLen * 0.14, Math.max(12, dist * 0.34), dist * 0.82);
      engine.controls.target.set(0, 0, 0);
    }
  }, [rings, jointType]);

  // Update colors, cutaway visibility, grade filtering, and overlays (selected ring, anomalies, sections, redlines, Px pins)
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || engine.ringCount === 0) return;

    engine.isEntryView = isEntryView;
    engine.viewMode = viewMode;

    // Ensure renderer matches visible container size after toggling from 2D hidden state or Entry View
    const container = containerRef.current;
    if (container && viewMode !== 'unfold2d') {
      requestAnimationFrame(() => {
        if (engine.disposed || !container) return;
        const w = container.clientWidth;
        const h = container.clientHeight;
        if (w >= 10 && h >= 10) {
          engine.camera.aspect = w / h;
          engine.camera.updateProjectionMatrix();
          engine.renderer.setSize(w, h);
        }
      });
    }

    const pendingPhotoRings = new Set(
      photos.filter((p) => p.status === 'PENDING_CONFIRM' || p.needs_confirm).map((p) => p.ring_id)
    );

    const dummy = new THREE.Object3D();
    const zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
    const hideFrontBlocks = viewMode === 'cutaway3d' || isEntryView;

    for (let i = 0; i < engine.ringCount; i++) {
      const rid = engine.ringIds[i];
      const hex = getRingHexColor(
        rid,
        i,
        ringResultMap,
        liveGrades,
        anomalyRings,
        scanningRingIndex,
        pendingPhotoRings,
        isEntryView
      );
      engine.targetColors[i].set(hex);

      const res = ringResultMap.get(rid);
      const grade = res?.thir ?? liveGrades.get(rid) ?? null;
      const isMatch = isEntryView || matchesGradeFilter(grade, gradeFilter);

      const x = ringIdToX(i, engine.ringCount, engine.ringPitch);
      const staggerRad =
        jointType === 'straight' ? 0 : THREE.MathUtils.degToRad(i % 2 === 0 ? -14 : 14);
      dummy.position.set(x, 0, 0);
      dummy.rotation.set(staggerRad, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();

      for (let bIdx = 0; bIdx < BLOCK_ARCS.length; bIdx++) {
        const blockCode = BLOCK_ARCS[bIdx].code;
        const isCutawayHidden = hideFrontBlocks && (blockCode === 'L2' || blockCode === 'B2');
        const activeMesh = engine.activeMeshes[bIdx];
        const dimmedMesh = engine.dimmedMeshes[bIdx];

        if (isCutawayHidden) {
          activeMesh.setMatrixAt(i, zeroMatrix);
          dimmedMesh.setMatrixAt(i, zeroMatrix);
        } else if (isMatch) {
          activeMesh.setMatrixAt(i, dummy.matrix);
          dimmedMesh.setMatrixAt(i, zeroMatrix);
        } else {
          activeMesh.setMatrixAt(i, zeroMatrix);
          dimmedMesh.setMatrixAt(i, dummy.matrix);
        }
      }
    }

    for (let bIdx = 0; bIdx < BLOCK_ARCS.length; bIdx++) {
      engine.activeMeshes[bIdx].instanceMatrix.needsUpdate = true;
      engine.dimmedMeshes[bIdx].instanceMatrix.needsUpdate = true;
    }

    engine.colorAnimStart = performance.now();
    engine.colorAnimDuration = engine.instantColorMode ? 0 : 240;

    // Rebuild overlays (station ticks, selected ring steel-blue highlight, anomaly alarm frames, 5.0.9 section brackets, 5.0.12 redline pins, Px photo anchors)
    while (engine.overlayGroup.children.length > 0) {
      const child = engine.overlayGroup.children[0];
      engine.overlayGroup.remove(child);
      if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.LineSegments) {
        child.geometry.dispose();
        if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
        else child.material.dispose();
      } else if (child instanceof THREE.Sprite) {
        child.material.map?.dispose();
        child.material.dispose();
      }
    }

    const indexByRing = new Map<number, number>();
    engine.ringIds.forEach((rid, idx) => indexByRing.set(rid, idx));

    // A. Ring number ruler ticks along tunnel invert
    const tickStep = engine.ringCount > 250 ? 50 : engine.ringCount > 100 ? 20 : 10;
    for (let i = 0; i < engine.ringCount; i += tickStep) {
      const rid = engine.ringIds[i];
      const x = ringIdToX(i, engine.ringCount, engine.ringPitch);
      const tickSprite = makeTextSprite(`${rid} 环`, 'rgba(250,251,253,0.9)', '#465260', 3.4, 0.9);
      tickSprite.position.set(x, -4.35, 0);
      engine.overlayGroup.add(tickSprite);
    }

    // B. Selected ring steel-blue highlight frame (#1D5A96)
    if (!isEntryView && selectedRingId !== null && indexByRing.has(selectedRingId)) {
      const idx = indexByRing.get(selectedRingId)!;
      const x = ringIdToX(idx, engine.ringCount, engine.ringPitch);
      const torusGeo = new THREE.TorusGeometry(3.38, 0.085, 12, 48);
      torusGeo.rotateY(Math.PI / 2);
      const torusMat = new THREE.MeshBasicMaterial({ color: 0x1d5a96 });
      const torus = new THREE.Mesh(torusGeo, torusMat);
      torus.position.set(x, 0, 0);
      engine.overlayGroup.add(torus);

      const selTag = makeTextSprite(`第 ${selectedRingId} 环`, '#1D5A96', '#FAFBFD', 3.8, 1.0);
      selTag.position.set(x, 4.45, 0);
      engine.overlayGroup.add(selTag);
    }

    // C. Anomaly rings static dashed alarm box (Act 3 verification interception)
    anomalyRings.forEach((rid) => {
      const idx = indexByRing.get(rid);
      if (idx === undefined) return;
      const x = ringIdToX(idx, engine.ringCount, engine.ringPitch);
      const pts: THREE.Vector3[] = [];
      const r = 3.65;
      const segs = 36;
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        pts.push(new THREE.Vector3(x, Math.sin(a) * r, Math.cos(a) * r));
      }
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const lineMat = new THREE.LineDashedMaterial({
        color: 0xb42c32,
        dashSize: 0.45,
        gapSize: 0.25,
      });
      const line = new THREE.Line(lineGeo, lineMat);
      line.computeLineDistances();
      engine.overlayGroup.add(line);

      const alertLabel = makeTextSprite(`异常环 ${rid}`, '#B42C32', '#FAFBFD', 3.8, 0.95);
      alertLabel.position.set(x, 5.2, 0.8);
      engine.overlayGroup.add(alertLabel);
    });

    // D. 5.0.9 Countermeasure section ruler brackets (shown in workbench when sections exist)
    if (!isEntryView && sections.length > 0) {
      sections.forEach((sec) => {
        const iStart = indexByRing.get(sec.start_ring);
        const iEnd = indexByRing.get(sec.end_ring);
        if (iStart === undefined || iEnd === undefined) return;
        const x0 = ringIdToX(iStart, engine.ringCount, engine.ringPitch) - engine.ringPitch * 0.45;
        const x1 = ringIdToX(iEnd, engine.ringCount, engine.ringPitch) + engine.ringPitch * 0.45;
        const yBar = sec.grade >= 4 ? 4.95 : 4.25;
        const colorHex = GRADE_COLORS[sec.grade]?.main ?? ACCENT_COLOR;

        const barPts = [
          new THREE.Vector3(x0, yBar - 0.55, 0),
          new THREE.Vector3(x0, yBar, 0),
          new THREE.Vector3(x1, yBar, 0),
          new THREE.Vector3(x1, yBar - 0.55, 0),
        ];
        const barGeo = new THREE.BufferGeometry().setFromPoints(barPts);
        const barMat = new THREE.LineBasicMaterial({ color: new THREE.Color(colorHex) });
        engine.overlayGroup.add(new THREE.Line(barGeo, barMat));

        const midX = (x0 + x1) * 0.5;
        const label = `${sec.start_ring}~${sec.end_ring} 环 · ${sec.grade} 级区段`;
        const sprite = makeTextSprite(label, colorHex, '#FAFBFD', 6.8, 1.15);
        sprite.position.set(midX, yBar + 0.78, 0);
        engine.overlayGroup.add(sprite);
      });
    }

    // E. 5.0.12 Redline beacons
    const allRedlines = new Set<number>(liveRedlineRings);
    ringResultMap.forEach((r, rid) => {
      if (r.redline_triggered) allRedlines.add(rid);
    });
    allRedlines.forEach((rid) => {
      const idx = indexByRing.get(rid);
      if (idx === undefined) return;
      const x = ringIdToX(idx, engine.ringCount, engine.ringPitch);
      const coneGeo = new THREE.OctahedronGeometry(0.45, 0);
      const coneMat = new THREE.MeshStandardMaterial({
        color: 0xc75126,
        roughness: 0.4,
        metalness: 0.1,
      });
      const marker = new THREE.Mesh(coneGeo, coneMat);
      marker.position.set(x, 3.85, 0.9);
      engine.overlayGroup.add(marker);
    });

    // F. Photo Px pins
    photos.forEach((ph) => {
      if (ph.status === 'REJECTED') return;
      const idx = indexByRing.get(ph.ring_id);
      if (idx === undefined) return;
      const x = ringIdToX(idx, engine.ringCount, engine.ringPitch);
      const pinColor = ph.status === 'PENDING_CONFIRM' || ph.needs_confirm ? 0xb57614 : 0x1d5a96;
      const pinGeo = new THREE.SphereGeometry(0.32, 14, 14);
      const pinMat = new THREE.MeshStandardMaterial({ color: pinColor, roughness: 0.35 });
      const pin = new THREE.Mesh(pinGeo, pinMat);
      pin.position.set(x, 3.48, -0.6);
      engine.overlayGroup.add(pin);
    });
  }, [
    ringResultMap,
    liveGrades,
    liveRedlineRings,
    anomalyRings,
    scanningRingIndex,
    sections,
    photos,
    viewMode,
    gradeFilter,
    selectedRingId,
    isEntryView,
    jointType,
  ]);

  // Smoothly transition camera when leaving/entering Entry View or resetting camera
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || engine.ringCount === 0) return;

    const totalLen = engine.ringCount * engine.ringPitch;
    const dist = Math.min(170, Math.max(36, totalLen * 0.72));

    const targetPos = isEntryView
      ? new THREE.Vector3(-8, 14, 44)
      : new THREE.Vector3(totalLen * 0.14, Math.max(12, dist * 0.34), dist * 0.82);
    const targetLook = isEntryView ? new THREE.Vector3(-10, -0.5, 0) : new THREE.Vector3(0, 0, 0);

    if (engine.reducedMotion) {
      engine.camera.position.copy(targetPos);
      engine.controls.target.copy(targetLook);
      engine.orbitAnim.active = false;
    } else {
      engine.orbitAnim = {
        active: true,
        startTime: performance.now(),
        duration: 360,
        fromPos: engine.camera.position.clone(),
        toPos: targetPos,
        fromTarget: engine.controls.target.clone(),
        toTarget: targetLook,
      };
    }
  }, [isEntryView, resetCameraNonce]);

  // transform.orbit focus command on specific ring or section
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !focusCommand || engine.ringCount === 0 || engine.isEntryView) return;

    const idxStart = engine.ringIds.indexOf(focusCommand.ringId);
    if (idxStart < 0) return;
    const idxEnd =
      focusCommand.endRingId !== undefined ? engine.ringIds.indexOf(focusCommand.endRingId) : idxStart;
    const midIdx = idxEnd >= 0 ? (idxStart + idxEnd) * 0.5 : idxStart;
    const spanRings = idxEnd >= 0 ? Math.abs(idxEnd - idxStart) + 1 : 1;

    const targetX = ringIdToX(midIdx, engine.ringCount, engine.ringPitch);
    const zoomDist = Math.min(75, Math.max(15, spanRings * engine.ringPitch * 0.95 + 14));
    const toPos = new THREE.Vector3(targetX + zoomDist * 0.28, zoomDist * 0.34, zoomDist * 0.88);
    const toTarget = new THREE.Vector3(targetX, 0, 0);

    if (engine.reducedMotion) {
      engine.camera.position.copy(toPos);
      engine.controls.target.copy(toTarget);
      engine.orbitAnim.active = false;
    } else {
      engine.orbitAnim = {
        active: true,
        startTime: performance.now(),
        duration: 360,
        fromPos: engine.camera.position.clone(),
        toPos,
        fromTarget: engine.controls.target.clone(),
        toTarget,
      };
    }
  }, [focusCommand]);

  return (
    <div
      ref={containerRef}
      data-testid="tunnel-canvas-3d"
      className="w-full h-full relative select-none"
      style={{
        background: 'radial-gradient(ellipse at 52% 46%, #EDF1F5 0%, #E1E7ED 100%)',
      }}
    />
  );
};

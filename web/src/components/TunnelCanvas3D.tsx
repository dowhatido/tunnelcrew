import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { DEFECT_TYPE_LABELS } from '../constants';
import type {
  CountermeasureSection,
  GradeFilter,
  LiveRingGrade,
  RedlineHit,
  RingEvalResult,
  ViewMode,
  VisionEvidence,
} from '../types';

const RING_WIDTH = 1.22;
const R_IN = 2.74;
const R_OUT = 3.10;
const SEG_COUNT = 6;
const SEG_CODES = ['F', 'L1', 'B1', 'B2', 'B3', 'L2'] as const;
const MAX_3D_WINDOW = 120;

const BLOCK_ANGLES: Record<string, number> = {
  F: 1.38,
  L1: 0.65,
  L2: 1.95,
  B1: -0.22,
  B2: 0.35,
  B3: -0.82,
};

// Medical CT contrast palette: healthy rings recede cool & dark; severe rings & redlines pop cleanly
const GRADE_SOLID_HEX: Record<number, number> = {
  0: 0x243144,
  1: 0x1a2b2c,
  2: 0x192b37,
  3: 0x453620,
  4: 0x5c2e1f,
  5: 0x671d26,
};

const GRADE_PT_HEX: Record<number, number> = {
  0: 0x7da7d6,
  1: 0x3b6e64,
  2: 0x36667d,
  3: 0xd69736,
  4: 0xf26b36,
  5: 0xff3b47,
};

const GRADE_PT_GAIN: Record<number, number> = {
  0: 0.96,
  1: 0.56,
  2: 0.56,
  3: 0.84,
  4: 1.12,
  5: 1.24,
};

interface CvTargetItem {
  id: string;
  ringId: number;
  blockId: string;
  angle: number;
  label: string;
  metric: string;
  sub: string;
  severity: 'critical' | 'amber' | 'anomaly';
  photoId?: string;
  boxW: number;
  boxH: number;
}

export interface TunnelCanvas3DProps {
  allRings: number[];
  ringResults: RingEvalResult[];
  liveRingGrades: LiveRingGrade[];
  anomalyRings: number[];
  redlineHits: RedlineHit[];
  countermeasureSections: CountermeasureSection[];
  visionItems: VisionEvidence[];
  viewMode: ViewMode;
  showCvBoxes: boolean;
  filterGrade: GradeFilter;
  selectedRingId: number | null;
  isEntryView: boolean;
  inspectorCollapsed: boolean;
  resetCameraNonce: number;
  focusRingNonce: number;
  visible: boolean;
  onSelectRing: (ringId: number, blockId?: string) => void;
  onSelectCvBox: (ringId: number, photoId?: string, severity?: string) => void;
  onWebGLUnavailable: () => void;
  onWindowRangeChange?: (startRing: number, endRing: number) => void;
}

function createArcSegmentGeometry(
  rIn: number,
  rOut: number,
  depth: number,
  startAngle: number,
  endAngle: number,
  steps = 10
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const gap = 0.018;
  const a0 = startAngle + gap;
  const a1 = endAngle - gap;

  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    const x = Math.cos(a) * rOut;
    const y = Math.sin(a) * rOut;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = steps; i >= 0; i--) {
    const a = a0 + ((a1 - a0) * i) / steps;
    const x = Math.cos(a) * rIn;
    const y = Math.sin(a) * rIn;
    shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: depth - 0.055,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.014,
    bevelSegments: 1,
    curveSegments: steps,
  });
  geo.translate(0, 0, -(depth - 0.055) / 2);
  geo.computeVertexNormals();
  return geo;
}

function matchesFilter(grade: number, isRedline: boolean, filter: GradeFilter): boolean {
  if (filter === 'all') return true;
  if (filter === '5') return grade === 5;
  if (filter === '4') return grade === 4;
  if (filter === '3') return grade === 3;
  if (filter === '1-2') return grade === 1 || grade === 2;
  if (filter === 'redline') return isRedline;
  return true;
}

function computeWindowRings(
  allRings: number[],
  selectedRingId: number | null,
  prevStartIdx: number
): { windowRings: number[]; startIdx: number } {
  const safe = allRings.length > 0 ? allRings : Array.from({ length: 81 }, (_, i) => 100 + i);
  if (safe.length <= 140) {
    return { windowRings: safe, startIdx: 0 };
  }
  const maxStart = Math.max(0, safe.length - MAX_3D_WINDOW);
  const clampedPrev = Math.min(Math.max(0, prevStartIdx), maxStart);

  if (selectedRingId !== null) {
    const selIdx = safe.indexOf(selectedRingId);
    if (selIdx !== -1) {
      // Keep current window stable if selected ring is comfortably inside it
      const margin = 12;
      const insideStart = clampedPrev === 0 ? 0 : clampedPrev + margin;
      const insideEnd =
        clampedPrev >= maxStart
          ? safe.length - 1
          : clampedPrev + MAX_3D_WINDOW - 1 - margin;
      if (selIdx >= insideStart && selIdx <= insideEnd) {
        return {
          windowRings: safe.slice(clampedPrev, clampedPrev + MAX_3D_WINDOW),
          startIdx: clampedPrev,
        };
      }
      const nextStart = Math.min(maxStart, Math.max(0, selIdx - Math.floor(MAX_3D_WINDOW / 2)));
      return {
        windowRings: safe.slice(nextStart, nextStart + MAX_3D_WINDOW),
        startIdx: nextStart,
      };
    }
  }
  return {
    windowRings: safe.slice(clampedPrev, clampedPrev + MAX_3D_WINDOW),
    startIdx: clampedPrev,
  };
}

function buildCvTargets(
  visibleRings: number[],
  ringResults: RingEvalResult[],
  anomalyRings: number[],
  redlineHits: RedlineHit[],
  visionItems: VisionEvidence[]
): CvTargetItem[] {
  const ringSet = new Set(visibleRings);
  const targets: CvTargetItem[] = [];
  const usedRings = new Set<number>();

  // 1. Live self-healing anomaly rings take top priority
  for (const rid of anomalyRings) {
    if (!ringSet.has(rid) || usedRings.has(rid)) continue;
    usedRings.add(rid);
    targets.push({
      id: `cv-anom-${rid}`,
      ringId: rid,
      blockId: 'L1',
      angle: rid % 2 === 0 ? 0.65 : 1.38,
      label: '验算偏差拦截',
      metric: `第 ${rid} 环`,
      sub: '第 1 轮舍入错判 · 已打回重写',
      severity: 'anomaly',
      boxW: 1.56,
      boxH: 1.12,
    });
  }

  // 2. Real analyzed vision items (skip rejected items)
  for (const item of visionItems) {
    if (item.status === 'REJECTED') continue;
    if (!ringSet.has(item.ring_id) || usedRings.has(item.ring_id)) continue;
    usedRings.add(item.ring_id);
    const isPending = item.status === 'PENDING_CONFIRM' || item.needs_confirm;
    const confPct = Math.round((item.confidence || 0) * 100);
    const zhType = item.defect_type_zh || DEFECT_TYPE_LABELS[item.defect_type] || '病害影像';
    const measureStr = item.measurements?.width_mm
      ? `宽 ${item.measurements.width_mm.toFixed(1)}mm`
      : item.measurements?.area_m2
      ? `面积 ${item.measurements.area_m2.toFixed(2)}㎡`
      : item.mm_per_pixel == null
      ? '无标尺'
      : '影像标定';
    targets.push({
      id: `cv-vis-${item.photo_id}`,
      ringId: item.ring_id,
      blockId: item.block_id || 'F',
      angle: BLOCK_ANGLES[item.block_id] ?? 1.38,
      label: item.redline_flags?.length ? `安全红线 ${item.redline_flags[0]}` : `${zhType} ${confPct}%`,
      metric: `${measureStr} · 第 ${item.ring_id} 环 ${item.block_id || 'F'}`,
      sub: isPending
        ? '需工程师人工复核'
        : item.ledger_code
        ? `台账 ${item.ledger_code} 已确认`
        : '视觉测量已确认',
      severity: isPending ? 'amber' : 'critical',
      photoId: item.photo_id,
      boxW: 1.56,
      boxH: 1.12,
    });
  }

  // 3. Real 5.0.12 redlines from verified evaluation
  for (const hit of redlineHits) {
    if (!ringSet.has(hit.ring_id) || usedRings.has(hit.ring_id)) continue;
    usedRings.add(hit.ring_id);
    targets.push({
      id: `cv-rl-${hit.ring_id}`,
      ringId: hit.ring_id,
      blockId: hit.block_id || 'F',
      angle: BLOCK_ANGLES[hit.block_id] ?? 0.35,
      label: `5.0.12 红线 ${hit.code}`,
      metric: `第 ${hit.ring_id} 环 ${hit.block_id || 'F'}`,
      sub: '强制 4 级以上管控',
      severity: 'critical',
      boxW: 1.56,
      boxH: 1.14,
    });
  }

  // 4. Real high-severity rings from evaluated results (NEVER fabricate boxes before evaluation)
  if (targets.length < 4 && ringResults.length > 0) {
    const severe = ringResults.filter(
      (r) => ringSet.has(r.ring_id) && (r.thir >= 4 || r.redline_triggered) && !usedRings.has(r.ring_id)
    );
    const need = Math.max(0, 4 - targets.length);
    const stride = need > 0 ? Math.max(1, Math.floor(severe.length / need)) : 1;
    for (let i = 0; i < severe.length && targets.length < 4; i += stride) {
      const r = severe[i];
      if (usedRings.has(r.ring_id)) continue;
      usedRings.add(r.ring_id);
      const topDef = [...r.defects].sort((a, b) => b.grade - a.grade)[0];
      const blk = topDef?.block_id || 'L1';
      const defLabel = topDef
        ? DEFECT_TYPE_LABELS[topDef.defect_type] || `${r.thir} 级病害`
        : `${r.thir} 级重点环`;
      targets.push({
        id: `cv-eval-${r.ring_id}`,
        ringId: r.ring_id,
        blockId: blk,
        angle: BLOCK_ANGLES[blk] ?? (targets.length % 2 === 0 ? -0.22 : 1.32),
        label: r.redline_triggered ? '5.0.12 安全红线' : `${defLabel} · ${r.thir} 级`,
        metric: `第 ${r.ring_id} 环 ${blk} 块`,
        sub: topDef?.detail ? topDef.detail.slice(0, 22) : `单环综合等级 ${r.thir} 级`,
        severity: r.thir >= 5 || r.redline_triggered ? 'critical' : 'amber',
        boxW: 1.48,
        boxH: 1.08,
      });
    }
  }

  return targets;
}

interface InstanceMeta {
  idx: number;
  ringId: number;
  blockId: string;
  z: number;
  isCutawaySector: boolean;
}

interface CameraRig {
  target: THREE.Vector3;
  minDistance: number;
  maxDistance: number;
  minPolarAngle: number;
  maxPolarAngle: number;
  update: () => void;
  dispose: () => void;
}

interface EngineContext {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: CameraRig;
  raycaster: THREE.Raycaster;
  pointer: THREE.Vector2;
  tunnelGroup: THREE.Group;
  segmentMesh: THREE.InstancedMesh | null;
  solidMat: THREE.MeshStandardMaterial | null;
  seamMat: THREE.LineBasicMaterial | null;
  ptGeo: THREE.BufferGeometry | null;
  ptMat: THREE.ShaderMaterial | null;
  ptBaseColors: Float32Array;
  ptRingIds: Float32Array;
  scanRing: THREE.Mesh | null;
  selectionGroup: THREE.Group | null;
  sectionBracket: THREE.Line | null;
  instanceMeta: InstanceMeta[];
  ringZMap: Map<number, number>;
  ringList: number[];
  cvTargets: CvTargetItem[];
  cvDomMap: Map<string, HTMLButtonElement>;
  gradeMap: Map<number, number>;
  redlineSet: Set<number>;
  anomalySet: Set<number>;
  filterGrade: GradeFilter;
  viewMode: ViewMode;
  showCvBoxes: boolean;
  isEntryView: boolean;
  inspectorCollapsed: boolean;
  selectedRingId: number | null;
  scanEnabled: boolean;
  scanZ: number;
  zMin: number;
  zMax: number;
  orbitAnim: {
    startTime: number;
    duration: number;
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startTarget: THREE.Vector3;
    endTarget: THREE.Vector3;
  } | null;
  moveCamera: (endPos: THREE.Vector3, endTarget: THREE.Vector3, durationMs: number) => void;
  rebuildGeometry: (rings: number[], targets: CvTargetItem[]) => void;
  syncColors: () => void;
  syncMode: () => void;
  syncCvDom: (targets: CvTargetItem[]) => void;
  syncSectionBracket: (sections: CountermeasureSection[]) => void;
  focusRing: (ringId: number, instant?: boolean, keepAngle?: boolean) => void;
  setCameraPreset: (isEntry: boolean, instant?: boolean) => void;
  resizeNow: () => void;
}

export const TunnelCanvas3D: React.FC<TunnelCanvas3DProps> = ({
  allRings,
  ringResults,
  liveRingGrades,
  anomalyRings,
  redlineHits,
  countermeasureSections,
  visionItems,
  viewMode,
  showCvBoxes,
  filterGrade,
  selectedRingId,
  isEntryView,
  inspectorCollapsed,
  resetCameraNonce,
  focusRingNonce,
  visible,
  onSelectRing,
  onSelectCvBox,
  onWebGLUnavailable,
  onWindowRangeChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hudRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<EngineContext | null>(null);
  const prevWindowStartRef = useRef<number>(0);

  const onSelectRingRef = useRef(onSelectRing);
  const onSelectCvBoxRef = useRef(onSelectCvBox);
  const onWebGLUnavailableRef = useRef(onWebGLUnavailable);
  const onWindowRangeChangeRef = useRef(onWindowRangeChange);
  const visibleRef = useRef(visible);
  const stageSizeRef = useRef({ w: 0, h: 0 });
  onSelectRingRef.current = onSelectRing;
  onSelectCvBoxRef.current = onSelectCvBox;
  onWebGLUnavailableRef.current = onWebGLUnavailable;
  onWindowRangeChangeRef.current = onWindowRangeChange;
  visibleRef.current = visible;

  const { windowRings, startIdx } = useMemo(
    () => computeWindowRings(allRings, selectedRingId, prevWindowStartRef.current),
    [allRings, selectedRingId]
  );

  useEffect(() => {
    prevWindowStartRef.current = startIdx;
    if (windowRings.length > 0) {
      onWindowRangeChangeRef.current?.(windowRings[0], windowRings[windowRings.length - 1]);
    }
  }, [startIdx, windowRings]);

  // Mount WebGL ONCE — zero destruction/recreation on UI state transitions
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    const hud = hudRef.current;
    if (!container || !canvas || !hud) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      onWebGLUnavailableRef.current();
      return;
    }

    const w0 = Math.max(container.clientWidth || window.innerWidth, 480);
    const h0 = Math.max(container.clientHeight || 360, 280);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w0, h0, false);
    renderer.setClearColor(0x131b29, 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x131b29, 0.0105);

    const camera = new THREE.PerspectiveCamera(36, w0 / h0, 0.2, 340);
    camera.position.set(21.5, 6.4, 44.5);

    const target = new THREE.Vector3(-4.2, -0.45, 7.5);
    const controls: CameraRig = {
      target,
      minDistance: 2.4,
      maxDistance: 140,
      minPolarAngle: 0.06,
      maxPolarAngle: Math.PI * 0.88,
      update() {
        camera.lookAt(target);
        camera.updateMatrixWorld();
      },
      dispose() {
        // custom listeners cleaned up below
      },
    };
    controls.update();

    scene.add(new THREE.HemisphereLight(0xb8d0ee, 0x141923, 0.72));
    const keyLight = new THREE.DirectionalLight(0xeef5ff, 1.44);
    keyLight.position.set(22, 26, 28);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x5b9cff, 0.94);
    rimLight.position.set(-24, 14, -22);
    scene.add(rimLight);

    const underFill = new THREE.DirectionalLight(0x3a4d66, 0.48);
    underFill.position.set(6, -12, 10);
    scene.add(underFill);

    const boreLight1 = new THREE.PointLight(0x7db3ff, 1.8, 44, 1.5);
    boreLight1.position.set(0, 1.2, 28);
    scene.add(boreLight1);

    const boreLight2 = new THREE.PointLight(0x9ec5ff, 1.4, 48, 1.5);
    boreLight2.position.set(0, 1.2, -12);
    scene.add(boreLight2);

    const tunnelGroup = new THREE.Group();
    scene.add(tunnelGroup);

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const ctx: EngineContext = {
      renderer,
      scene,
      camera,
      controls,
      raycaster: new THREE.Raycaster(),
      pointer: new THREE.Vector2(),
      tunnelGroup,
      segmentMesh: null,
      solidMat: null,
      seamMat: null,
      ptGeo: null,
      ptMat: null,
      ptBaseColors: new Float32Array(0),
      ptRingIds: new Float32Array(0),
      scanRing: null,
      selectionGroup: null,
      sectionBracket: null,
      instanceMeta: [],
      ringZMap: new Map(),
      ringList: [],
      cvTargets: [],
      cvDomMap: new Map(),
      gradeMap: new Map(),
      redlineSet: new Set(),
      anomalySet: new Set(),
      filterGrade: 'all',
      viewMode: 'hybrid',
      showCvBoxes: true,
      isEntryView: true,
      inspectorCollapsed: false,
      selectedRingId: 112,
      scanEnabled: !reducedMotion,
      scanZ: 36,
      zMin: -50,
      zMax: 50,
      orbitAnim: null,
      moveCamera(endPos, endTarget, durationMs) {
        const isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (durationMs <= 0 || isReduced) {
          camera.position.copy(endPos);
          controls.target.copy(endTarget);
          controls.update();
          ctx.orbitAnim = null;
          return;
        }
        ctx.orbitAnim = {
          startTime: performance.now(),
          duration: durationMs,
          startPos: camera.position.clone(),
          endPos: endPos.clone(),
          startTarget: controls.target.clone(),
          endTarget: endTarget.clone(),
        };
      },
      setCameraPreset(isEntry, instant = false) {
        const spanZ = Math.min(48, Math.max(18, (ctx.zMax - ctx.zMin) * 0.45));
        const anchorZ = Math.min(ctx.zMax - 8, 7.5);
        if (isEntry) {
          ctx.moveCamera(
            new THREE.Vector3(21.5, 6.4, anchorZ + spanZ * 0.84),
            new THREE.Vector3(-4.2, -0.45, anchorZ),
            instant ? 0 : 620
          );
        } else {
          ctx.moveCamera(
            new THREE.Vector3(18.8, 5.9, anchorZ + spanZ * 0.72),
            new THREE.Vector3(0.2, -0.35, anchorZ - 1.5),
            instant ? 0 : 520
          );
        }
      },
      focusRing(ringId, instant = false, keepAngle = false) {
        const z = ctx.ringZMap.get(ringId);
        if (z === undefined) return;
        if (ctx.selectionGroup) {
          ctx.selectionGroup.position.z = z;
          ctx.selectionGroup.visible = true;
        }
        const nextTarget = new THREE.Vector3(0.1, 0.0, z);
        if (keepAngle) {
          const offset = camera.position.clone().sub(controls.target);
          const dist = THREE.MathUtils.clamp(offset.length(), 6.0, 28.0);
          offset.setLength(dist);
          ctx.moveCamera(nextTarget.clone().add(offset), nextTarget, instant ? 0 : 340);
          return;
        }
        ctx.moveCamera(
          new THREE.Vector3(12.8, 4.0, z + 11.0),
          new THREE.Vector3(0.2, 0.1, z - 0.8),
          instant ? 0 : 440
        );
      },
      syncMode() {
        if (!ctx.solidMat || !ctx.seamMat || !ctx.ptMat) return;
        if (ctx.viewMode === 'particle') {
          ctx.solidMat.opacity = 0.06;
          ctx.solidMat.depthWrite = false;
          ctx.seamMat.opacity = 0.24;
          ctx.ptMat.uniforms.uOpacity.value = 1.0;
          ctx.ptMat.uniforms.uSizeScale.value = 1.24;
        } else if (ctx.viewMode === 'solid') {
          ctx.solidMat.opacity = 0.94;
          ctx.solidMat.depthWrite = true;
          ctx.seamMat.opacity = 0.34;
          ctx.ptMat.uniforms.uOpacity.value = 0.20;
          ctx.ptMat.uniforms.uSizeScale.value = 0.72;
        } else {
          ctx.solidMat.opacity = ctx.isEntryView ? 0.44 : 0.32;
          ctx.solidMat.depthWrite = false;
          ctx.seamMat.opacity = ctx.isEntryView ? 0.34 : 0.22;
          ctx.ptMat.uniforms.uOpacity.value = 0.96;
          ctx.ptMat.uniforms.uSizeScale.value = ctx.isEntryView ? 1.22 : 1.14;
        }
      },
      syncColors() {
        if (!ctx.segmentMesh || !ctx.ptGeo) return;
        const c = new THREE.Color();
        const ptAttr = ctx.ptGeo.getAttribute('aColor') as THREE.BufferAttribute;
        const ptArr = ptAttr.array as Float32Array;
        const ptC = new THREE.Color();

        for (const meta of ctx.instanceMeta) {
          const g = ctx.gradeMap.get(meta.ringId) ?? 0;
          const isRl = ctx.redlineSet.has(meta.ringId);
          const ok = matchesFilter(g, isRl, ctx.filterGrade);
          if (ctx.anomalySet.has(meta.ringId)) {
            c.setHex(0x8a4a24);
          } else if (!ok) {
            c.setHex(0x11151d);
          } else if (isRl) {
            c.setHex(0x6d1b28);
          } else {
            c.setHex(GRADE_SOLID_HEX[g] ?? GRADE_SOLID_HEX[0]);
          }
          ctx.segmentMesh.setColorAt(meta.idx, c);
        }
        if (ctx.segmentMesh.instanceColor) ctx.segmentMesh.instanceColor.needsUpdate = true;

        for (let i = 0; i < ctx.ptRingIds.length; i++) {
          const rid = ctx.ptRingIds[i];
          const g = ctx.gradeMap.get(rid) ?? 0;
          const isRl = ctx.redlineSet.has(rid);
          const ok = matchesFilter(g, isRl, ctx.filterGrade);
          if (ctx.anomalySet.has(rid)) {
            ptArr[i * 3] = 0.98;
            ptArr[i * 3 + 1] = 0.56;
            ptArr[i * 3 + 2] = 0.22;
          } else if (!ok) {
            ptArr[i * 3] = 0.10;
            ptArr[i * 3 + 1] = 0.13;
            ptArr[i * 3 + 2] = 0.18;
          } else {
            const hex = isRl ? 0xff3b47 : (GRADE_PT_HEX[g] ?? GRADE_PT_HEX[0]);
            const gain = isRl ? 1.24 : (GRADE_PT_GAIN[g] ?? 0.62);
            ptC.setHex(hex);
            const lum = (ctx.ptBaseColors[i] || 0.85) * gain;
            ptArr[i * 3] = Math.min(1, ptC.r * lum);
            ptArr[i * 3 + 1] = Math.min(1, ptC.g * lum);
            ptArr[i * 3 + 2] = Math.min(1, ptC.b * lum);
          }
        }
        ptAttr.needsUpdate = true;
      },
      syncSectionBracket(sections) {
        if (ctx.sectionBracket) {
          tunnelGroup.remove(ctx.sectionBracket);
          ctx.sectionBracket.geometry.dispose();
          ctx.sectionBracket = null;
        }
        // Only highlight severe sections (grade >= 4); never mark Grade 1-3 as critical
        const severeSection =
          sections.find((s) => s.grade === 5) ?? sections.find((s) => s.grade === 4);
        if (!severeSection) return;
        const zA = ctx.ringZMap.get(severeSection.start_ring);
        const zB = ctx.ringZMap.get(severeSection.end_ring);
        if (zA === undefined || zB === undefined) return;
        const pts = [
          new THREE.Vector3(3.65, -3.48, zA + RING_WIDTH * 0.5),
          new THREE.Vector3(4.15, -3.48, zA + RING_WIDTH * 0.5),
          new THREE.Vector3(4.15, -3.48, zB - RING_WIDTH * 0.5),
          new THREE.Vector3(3.65, -3.48, zB - RING_WIDTH * 0.5),
        ];
        ctx.sectionBracket = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({
            color: severeSection.grade === 5 ? 0xe5484d : 0xdf6b3b,
            transparent: true,
            opacity: 0.78,
          })
        );
        tunnelGroup.add(ctx.sectionBracket);
      },
      syncCvDom(targets) {
        ctx.cvTargets = targets;
        hud.replaceChildren();
        ctx.cvDomMap.clear();
        for (const t of targets) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'cv-box';
          btn.dataset.cvId = t.id;
          btn.dataset.ringId = String(t.ringId);
          btn.dataset.severity = t.severity;
          btn.dataset.selected = t.ringId === ctx.selectedRingId ? 'true' : 'false';
          btn.setAttribute('aria-label', `${t.label} ${t.metric}`);

          for (const cls of ['tl', 'tr', 'bl', 'br']) {
            const cEl = document.createElement('span');
            cEl.className = `cv-corner ${cls}`;
            btn.appendChild(cEl);
          }
          const cross = document.createElement('span');
          cross.className = 'cv-cross';
          btn.appendChild(cross);

          const tag = document.createElement('span');
          tag.className = 'cv-tag';
          const dot = document.createElement('span');
          dot.className = 'cv-tag-dot';
          const nameEl = document.createElement('span');
          nameEl.className = 'cv-tag-name';
          nameEl.textContent = t.label;
          const metaEl = document.createElement('span');
          metaEl.className = 'cv-tag-meta';
          metaEl.textContent = t.metric;
          tag.append(dot, nameEl, metaEl);
          btn.appendChild(tag);

          const subEl = document.createElement('span');
          subEl.className = 'cv-sub';
          subEl.textContent = t.sub;
          btn.appendChild(subEl);

          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            ctx.focusRing(t.ringId);
            onSelectCvBoxRef.current(t.ringId, t.photoId, t.severity);
          });
          hud.appendChild(btn);
          ctx.cvDomMap.set(t.id, btn);
        }
      },
      rebuildGeometry(rings, targets) {
        while (tunnelGroup.children.length > 0) {
          const obj = tunnelGroup.children.pop()!;
          obj.traverse((child) => {
            if ((child as THREE.Mesh).geometry) (child as THREE.Mesh).geometry.dispose();
            const mat = (child as THREE.Mesh).material;
            if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
            else if (mat) mat.dispose();
          });
        }
        ctx.sectionBracket = null;

        const visualRings = rings.length > 0 ? rings : Array.from({ length: 81 }, (_, i) => 100 + i);
        ctx.ringList = visualRings;
        ctx.ringZMap.clear();
        const centerIdx = Math.floor(visualRings.length / 2);
        visualRings.forEach((rid, idx) => {
          ctx.ringZMap.set(rid, (centerIdx - idx) * RING_WIDTH);
        });
        const totalLen = visualRings.length * RING_WIDTH;
        ctx.zMax = totalLen / 2;
        ctx.zMin = -totalLen / 2;
        ctx.scanZ = ctx.zMax * 0.7;

        // 1. Engineering coordinate datum floor grid
        const gridSpanX = 28;
        const gridSpanZ = totalLen + 26;
        const lineVerts: number[] = [];
        const lineColors: number[] = [];
        const cMajor = new THREE.Color(0x202d40);
        const cMinor = new THREE.Color(0x111722);
        for (let x = -gridSpanX; x <= gridSpanX; x += 2) {
          const col = x % 8 === 0 ? cMajor : cMinor;
          lineVerts.push(x, -3.55, -gridSpanZ / 2, x, -3.55, gridSpanZ / 2);
          lineColors.push(col.r, col.g, col.b, col.r, col.g, col.b);
        }
        for (let z = -gridSpanZ / 2; z <= gridSpanZ / 2; z += RING_WIDTH * 2) {
          const isMajor = Math.abs(Math.round(z / (RING_WIDTH * 2))) % 5 === 0;
          const col = isMajor ? cMajor : cMinor;
          lineVerts.push(-gridSpanX, -3.55, z, gridSpanX, -3.55, z);
          lineColors.push(col.r, col.g, col.b, col.r, col.g, col.b);
        }
        const gridGeo = new THREE.BufferGeometry();
        gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(lineVerts, 3));
        gridGeo.setAttribute('color', new THREE.Float32BufferAttribute(lineColors, 3));
        tunnelGroup.add(
          new THREE.LineSegments(
            gridGeo,
            new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.62 })
          )
        );

        // 2. Concrete trackbed, walkway, instanced sleepers, twin brushed-steel rails & catenary
        const bedMat = new THREE.MeshStandardMaterial({ color: 0x161c26, roughness: 0.88, metalness: 0.08 });
        const bed = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.56, totalLen), bedMat);
        bed.position.set(0, -2.06, 0);
        tunnelGroup.add(bed);

        const walk = new THREE.Mesh(
          new THREE.BoxGeometry(0.46, 0.34, totalLen),
          new THREE.MeshStandardMaterial({ color: 0x1e2633, roughness: 0.82, metalness: 0.12 })
        );
        walk.position.set(-1.98, -1.72, 0);
        tunnelGroup.add(walk);

        const sleeperCount = Math.floor(totalLen / 0.65);
        const sleepers = new THREE.InstancedMesh(
          new THREE.BoxGeometry(2.2, 0.14, 0.22),
          new THREE.MeshStandardMaterial({ color: 0x222b38, roughness: 0.86, metalness: 0.06 }),
          sleeperCount
        );
        const dummy = new THREE.Object3D();
        for (let i = 0; i < sleeperCount; i++) {
          dummy.position.set(0, -1.73, -totalLen / 2 + 0.4 + i * 0.65);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          sleepers.setMatrixAt(i, dummy.matrix);
        }
        sleepers.instanceMatrix.needsUpdate = true;
        tunnelGroup.add(sleepers);

        const railMat = new THREE.MeshStandardMaterial({ color: 0x9aa9bd, roughness: 0.26, metalness: 0.88 });
        const railGeo = new THREE.BoxGeometry(0.085, 0.15, totalLen);
        const railL = new THREE.Mesh(railGeo, railMat);
        railL.position.set(-0.72, -1.60, 0);
        const railR = new THREE.Mesh(railGeo, railMat);
        railR.position.set(0.72, -1.60, 0);
        tunnelGroup.add(railL, railR);

        const railLineMat = new THREE.LineBasicMaterial({ color: 0xcbd8eb, transparent: true, opacity: 0.40 });
        for (const rx of [-0.72, 0.72]) {
          tunnelGroup.add(
            new THREE.Line(
              new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(rx, -1.52, -totalLen / 2),
                new THREE.Vector3(rx, -1.52, totalLen / 2),
              ]),
              railLineMat
            )
          );
        }

        const catBar = new THREE.Mesh(
          new THREE.BoxGeometry(0.06, 0.08, totalLen),
          new THREE.MeshStandardMaterial({ color: 0x62748b, roughness: 0.4, metalness: 0.75 })
        );
        catBar.position.set(0, 2.28, 0);
        tunnelGroup.add(catBar);

        // 3. Staggered 6-segment architectural cutaway lining + circular CAD seams
        const arcSpan = (Math.PI * 2) / SEG_COUNT;
        const baseGeo = createArcSegmentGeometry(R_IN, R_OUT, RING_WIDTH, 0, arcSpan, 10);
        ctx.solidMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.68,
          metalness: 0.22,
          transparent: true,
          opacity: 0.32,
          depthWrite: false,
        });

        ctx.instanceMeta = [];
        ctx.segmentMesh = new THREE.InstancedMesh(baseGeo, ctx.solidMat, visualRings.length * SEG_COUNT);
        ctx.segmentMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        const seamVerts: number[] = [];
        const initCol = new THREE.Color(0x1b2330);

        let idx = 0;
        for (let rIdx = 0; rIdx < visualRings.length; rIdx++) {
          const rid = visualRings[rIdx];
          const z = ctx.ringZMap.get(rid) ?? 0;
          const stagger = (rIdx % 2) * (arcSpan * 0.42);

          const ribSteps = 32;
          for (let s = 0; s < ribSteps; s++) {
            const a0 = (s / ribSteps) * Math.PI * 2;
            const a1 = ((s + 1) / ribSteps) * Math.PI * 2;
            seamVerts.push(
              Math.cos(a0) * (R_OUT + 0.01), Math.sin(a0) * (R_OUT + 0.01), z - RING_WIDTH * 0.49,
              Math.cos(a1) * (R_OUT + 0.01), Math.sin(a1) * (R_OUT + 0.01), z - RING_WIDTH * 0.49
            );
          }

          for (let sIdx = 0; sIdx < SEG_COUNT; sIdx++) {
            const segStart = stagger + sIdx * arcSpan;
            const midAngle = segStart + arcSpan * 0.5;
            const normA = ((midAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
            const isCutawaySector = normA < 1.48 || normA > 5.85;

            dummy.position.set(0, 0, z);
            dummy.rotation.set(0, 0, segStart);
            dummy.scale.setScalar(isCutawaySector ? 0.0001 : 1);
            dummy.updateMatrix();
            ctx.segmentMesh.setMatrixAt(idx, dummy.matrix);
            ctx.segmentMesh.setColorAt(idx, initCol);

            ctx.instanceMeta.push({
              idx,
              ringId: rid,
              blockId: SEG_CODES[sIdx],
              z,
              isCutawaySector,
            });
            idx++;
          }
        }
        ctx.segmentMesh.instanceMatrix.needsUpdate = true;
        if (ctx.segmentMesh.instanceColor) ctx.segmentMesh.instanceColor.needsUpdate = true;
        tunnelGroup.add(ctx.segmentMesh);

        const seamGeo = new THREE.BufferGeometry();
        seamGeo.setAttribute('position', new THREE.Float32BufferAttribute(seamVerts, 3));
        ctx.seamMat = new THREE.LineBasicMaterial({ color: 0x455f80, transparent: true, opacity: 0.22 });
        tunnelGroup.add(new THREE.LineSegments(seamGeo, ctx.seamMat));

        // 4. Structured GLSL LiDAR Point-Cloud Particle System
        const pointsPerRing = Math.min(400, Math.max(160, Math.floor(32000 / Math.max(1, visualRings.length))));
        const activeDefectTargets = targets.filter((t) => ctx.ringZMap.has(t.ringId));
        const extraDefectPts = activeDefectTargets.length * 360;
        const totalPts = visualRings.length * pointsPerRing + extraDefectPts;

        const positions = new Float32Array(totalPts * 3);
        const colors = new Float32Array(totalPts * 3);
        const baseLums = new Float32Array(totalPts);
        const sizes = new Float32Array(totalPts);
        const ringIds = new Float32Array(totalPts);
        const intensities = new Float32Array(totalPts);

        let seed = 7882020;
        const rand = () => {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          return seed / 4294967296;
        };

        let ptr = 0;
        for (let rIdx = 0; rIdx < visualRings.length; rIdx++) {
          const rid = visualRings[rIdx];
          const zCenter = ctx.ringZMap.get(rid) ?? 0;
          for (let p = 0; p < pointsPerRing; p++) {
            const scanBand = (p % 3) - 1;
            const angle = (p / pointsPerRing) * Math.PI * 2 + (rand() - 0.5) * 0.035;
            const onOuter = p % 5 === 0;
            const radius = (onOuter ? R_OUT + 0.03 : R_IN - 0.01) + (rand() - 0.5) * 0.05;
            const z = zCenter + scanBand * (RING_WIDTH * 0.31) + (rand() - 0.5) * 0.08;

            positions[ptr * 3] = Math.cos(angle) * radius;
            positions[ptr * 3 + 1] = Math.sin(angle) * radius;
            positions[ptr * 3 + 2] = z;

            const shade = 0.72 + 0.30 * (0.5 + 0.5 * Math.sin(angle));
            baseLums[ptr] = shade;
            colors[ptr * 3] = 0.35 * shade;
            colors[ptr * 3 + 1] = 0.46 * shade;
            colors[ptr * 3 + 2] = 0.58 * shade;

            sizes[ptr] = 2.2 + rand() * 1.3;
            ringIds[ptr] = rid;
            intensities[ptr] = 0.82;
            ptr++;
          }
        }

        for (const t of activeDefectTargets) {
          const zCenter = ctx.ringZMap.get(t.ringId) ?? 0;
          for (let k = 0; k < 360 && ptr < totalPts; k++) {
            const a = t.angle + (rand() - 0.5) * 0.32;
            const r = R_OUT + 0.05 + (rand() - 0.5) * 0.11;
            const z = zCenter + (rand() - 0.5) * 1.0;
            positions[ptr * 3] = Math.cos(a) * r;
            positions[ptr * 3 + 1] = Math.sin(a) * r;
            positions[ptr * 3 + 2] = z;
            baseLums[ptr] = 1.12;
            sizes[ptr] = 3.4 + rand() * 1.9;
            ringIds[ptr] = t.ringId;
            intensities[ptr] = 0.98;
            ptr++;
          }
        }

        const ptGeo = new THREE.BufferGeometry();
        ptGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        ptGeo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
        ptGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
        ptGeo.setAttribute('aIntensity', new THREE.BufferAttribute(intensities, 1));
        ctx.ptGeo = ptGeo;
        ctx.ptBaseColors = baseLums;
        ctx.ptRingIds = ringIds;

        ctx.ptMat = new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          uniforms: {
            uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
            uScanZ: { value: ctx.scanZ },
            uScanActive: { value: ctx.scanEnabled ? 1.0 : 0.0 },
            uOpacity: { value: 0.95 },
            uSizeScale: { value: 1.14 },
          },
          vertexShader: `
            attribute vec3 aColor;
            attribute float aSize;
            attribute float aIntensity;
            uniform float uPixelRatio;
            uniform float uScanZ;
            uniform float uScanActive;
            uniform float uSizeScale;
            varying vec3 vColor;
            varying float vAlpha;
            void main() {
              vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
              float dist = max(1.0, -mvPosition.z);
              float scanDist = abs(position.z - uScanZ);
              float scanBoost = uScanActive * exp(-scanDist * scanDist * 0.14);
              vec3 laserTint = vec3(0.42, 0.72, 1.0);
              vColor = mix(aColor, laserTint, scanBoost * 0.70) * (1.0 + scanBoost * 0.78);
              float fogFactor = exp(-pow(dist * 0.0125, 2.0));
              vAlpha = clamp((aIntensity + scanBoost * 0.42) * fogFactor, 0.0, 1.0);
              gl_PointSize = clamp((aSize * uSizeScale * (1.0 + scanBoost * 0.50)) * uPixelRatio * (18.5 / dist), 1.4, 10.0);
              gl_Position = projectionMatrix * mvPosition;
            }
          `,
          fragmentShader: `
            uniform float uOpacity;
            varying vec3 vColor;
            varying float vAlpha;
            void main() {
              vec2 uv = gl_PointCoord - vec2(0.5);
              float r = length(uv);
              if (r > 0.5) discard;
              float core = smoothstep(0.5, 0.12, r);
              gl_FragColor = vec4(vColor, core * vAlpha * uOpacity);
            }
          `,
        });

        tunnelGroup.add(new THREE.Points(ptGeo, ctx.ptMat));

        ctx.scanRing = new THREE.Mesh(
          new THREE.TorusGeometry(R_OUT + 0.16, 0.024, 8, 96),
          new THREE.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.72 })
        );
        ctx.scanRing.visible = ctx.scanEnabled;
        tunnelGroup.add(ctx.scanRing);

        ctx.selectionGroup = new THREE.Group();
        ctx.selectionGroup.add(
          new THREE.Mesh(
            new THREE.TorusGeometry(R_OUT + 0.18, 0.028, 8, 96),
            new THREE.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.94 })
          ),
          new THREE.Mesh(
            new THREE.TorusGeometry(R_IN - 0.05, 0.016, 6, 72),
            new THREE.MeshBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.58 })
          )
        );
        const selZ = ctx.selectedRingId !== null ? ctx.ringZMap.get(ctx.selectedRingId) : undefined;
        ctx.selectionGroup.position.z = selZ ?? 0;
        ctx.selectionGroup.visible = selZ !== undefined;
        tunnelGroup.add(ctx.selectionGroup);

        ctx.syncMode();
        ctx.syncColors();
      },
      resizeNow() {
        const w = container.clientWidth;
        const h = container.clientHeight;
        if (w < 10 || h < 10) return;
        stageSizeRef.current = { w, h };
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        if (ctx.ptMat) {
          ctx.ptMat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
        }
      },
    };

    engineRef.current = ctx;

    const ro = new ResizeObserver(() => ctx.resizeNow());
    ro.observe(container);

    // 方案 A · 零延迟 1:1 Mac 触控板手势引擎（对齐 Figma / Apple 地图 / Spline 触控板标准）：
    // - 双指滑动（wheel 无 ctrlKey）：1:1 丝滑平移画布，天然衔接 macOS 系统惯性顺着长隧道浏览
    // - 三指拖移 / 按住左键拖动：零惯性 1:1 直接抓着隧道旋转，起始自动对齐前方隧道景深轴心（绝不甩飞）
    // - 双指捏合（wheel 有 ctrlKey）：以光标落点为中心指哪缩放
    // - 右键拖动：鼠标备用 1:1 平移
    let downX = 0;
    let downY = 0;
    let lastX = 0;
    let lastY = 0;
    let activePointerId: number | null = null;
    let downButton = -1;
    let hasDragged = false;

    const spherical = new THREE.Spherical();
    const orbitOffset = new THREE.Vector3();
    const camRight = new THREE.Vector3();
    const camUp = new THREE.Vector3();
    const panShift = new THREE.Vector3();
    const rayDir = new THREE.Vector3();
    const camDir = new THREE.Vector3();
    const cursorWorld = new THREE.Vector3();
    const axisPt = new THREE.Vector3();

    // 零跳变自动对齐旋转轴心深度到前方隧道中轴线（防止平移后再旋转时把隧道甩出屏外）
    const alignPivotDepthToTunnel = () => {
      camera.updateMatrixWorld();
      camera.getWorldDirection(camDir);

      // 计算相机视线与隧道中轴线段 (0, 0, zMin..zMax) 的最近点 Z
      const ox = camera.position.x;
      const oy = camera.position.y;
      const oz = camera.position.z;
      const dx = camDir.x;
      const dy = camDir.y;
      const dz = camDir.z;
      const denom = 1 - dz * dz;
      let targetZ = controls.target.z;
      if (denom > 1e-4) {
        const s = -(ox * dx + oy * dy) / denom;
        targetZ = oz + dz * s;
      }
      targetZ = THREE.MathUtils.clamp(targetZ, ctx.zMin, ctx.zMax);
      axisPt.set(0, 0, targetZ);

      // 投影到当前相机正前方射线上，保证 controls.target 精确落于视线内 -> 0 像素跳变
      const forwardDepth = axisPt.sub(camera.position).dot(camDir);
      if (forwardDepth > 1.5) {
        const clampedDepth = THREE.MathUtils.clamp(forwardDepth, controls.minDistance, controls.maxDistance);
        controls.target.copy(camera.position).addScaledVector(camDir, clampedDepth);
      }
    };

    const applyOrbitDelta = (deltaTheta: number, deltaPhi: number) => {
      orbitOffset.copy(camera.position).sub(controls.target);
      spherical.setFromVector3(orbitOffset);
      spherical.theta += deltaTheta;
      spherical.phi = THREE.MathUtils.clamp(
        spherical.phi + deltaPhi,
        controls.minPolarAngle,
        controls.maxPolarAngle
      );
      orbitOffset.setFromSpherical(spherical);
      camera.position.copy(controls.target).add(orbitOffset);
      controls.update();
    };

    const applyPanDelta = (dx: number, dy: number) => {
      const dist = camera.position.distanceTo(controls.target);
      const refDist = THREE.MathUtils.clamp(dist, 5, 34);
      const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * refDist;
      const normH = Math.max(container.clientHeight, 520);
      const worldPerPx = ((2 * halfH) / normH) * 0.65;

      camera.updateMatrixWorld();
      camRight.setFromMatrixColumn(camera.matrixWorld, 0);
      camUp.setFromMatrixColumn(camera.matrixWorld, 1);

      panShift
        .copy(camRight)
        .multiplyScalar(-dx * worldPerPx)
        .addScaledVector(camUp, dy * worldPerPx);

      camera.position.add(panShift);
      controls.target.add(panShift);
      controls.update();
    };

    const onPointerDown = (ev: PointerEvent) => {
      if (ev.button !== 0 && ev.button !== 2) return;
      ctx.orbitAnim = null;
      downX = ev.clientX;
      downY = ev.clientY;
      lastX = ev.clientX;
      lastY = ev.clientY;
      downButton = ev.button;
      activePointerId = ev.pointerId;
      hasDragged = false;
      if (ev.button === 0) {
        alignPivotDepthToTunnel();
      }
      try {
        canvas.setPointerCapture(ev.pointerId);
      } catch {
        // ignore if pointer cannot be captured
      }
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (activePointerId !== ev.pointerId || downButton === -1) return;
      const stepDx = ev.clientX - lastX;
      const stepDy = ev.clientY - lastY;
      lastX = ev.clientX;
      lastY = ev.clientY;

      if (!hasDragged && Math.hypot(ev.clientX - downX, ev.clientY - downY) > 4) {
        hasDragged = true;
        hud.dataset.dragging = 'true';
      }

      if (downButton === 0) {
        // 三指拖移 / 按住左键拖动 -> 零惯性 1:1 直接抓着隧道旋转
        applyOrbitDelta(-stepDx * 0.0046, -stepDy * 0.004);
      } else if (downButton === 2) {
        // 右键拖动 -> 鼠标备用 1:1 平移
        applyPanDelta(stepDx, stepDy);
      }
    };

    const onPointerUp = (ev: PointerEvent) => {
      if (activePointerId !== null && ev.pointerId !== activePointerId) return;
      if (activePointerId !== null) {
        try {
          if (canvas.hasPointerCapture(activePointerId)) {
            canvas.releasePointerCapture(activePointerId);
          }
        } catch {
          // ignore
        }
      }
      activePointerId = null;
      downButton = -1;
      hud.dataset.dragging = 'false';
    };

    const onContextMenu = (ev: MouseEvent) => {
      ev.preventDefault();
    };

    const handleTrackpadWheel = (ev: WheelEvent) => {
      // 仅在双指捏合缩放（ctrlKey）或视口已通过点击/全屏激活交互时拦截滚轮，避免普通上下滚页面被 3D 视口劫持卡住
      const isInteractive = ev.ctrlKey || canvas.dataset.wheelActive === 'true' || Boolean(canvas.closest('[role="dialog"]'));
      if (!isInteractive) {
        return;
      }
      ev.preventDefault();
      ctx.orbitAnim = null;

      if (ev.ctrlKey) {
        // 双指捏合缩放（指哪放哪，平滑克制）
        const dy = THREE.MathUtils.clamp(ev.deltaY, -28, 28);
        const scale = Math.exp(dy * 0.009);
        const rect = canvas.getBoundingClientRect();
        const ndcX = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
        const ndcY = -((ev.clientY - rect.top) / rect.height) * 2 + 1;

        orbitOffset.copy(camera.position).sub(controls.target);
        const curDist = orbitOffset.length();
        const nextDist = THREE.MathUtils.clamp(curDist * scale, controls.minDistance, controls.maxDistance);
        const actualScale = nextDist / Math.max(curDist, 0.0001);

        rayDir.set(ndcX, ndcY, 0.5).unproject(camera).sub(camera.position).normalize();
        camera.getWorldDirection(camDir);
        const denom = rayDir.dot(camDir);
        if (Math.abs(denom) > 1e-4) {
          const tPlane = controls.target.clone().sub(camera.position).dot(camDir) / denom;
          if (tPlane > 0) {
            cursorWorld.copy(camera.position).addScaledVector(rayDir, tPlane);
            controls.target.lerp(cursorWorld, 1 - actualScale);
          }
        }
        orbitOffset.multiplyScalar(actualScale);
        camera.position.copy(controls.target).add(orbitOffset);
        controls.update();
        return;
      }

      // 双指滑动 -> 1:1 丝滑平移画布（对齐 Figma / 地图自然滚动方向与原生惯性）
      const dx = THREE.MathUtils.clamp(ev.deltaX, -100, 100);
      const dy = THREE.MathUtils.clamp(ev.deltaY, -100, 100);
      applyPanDelta(-dx, -dy);
    };

    const activateWheel = () => {
      canvas.dataset.wheelActive = 'true';
    };
    const deactivateWheel = () => {
      canvas.dataset.wheelActive = 'false';
    };
    canvas.addEventListener('pointerdown', activateWheel);
    container.addEventListener('pointerleave', deactivateWheel);

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('contextmenu', onContextMenu);
    canvas.addEventListener('wheel', handleTrackpadWheel, { passive: false });
    hud.addEventListener('wheel', handleTrackpadWheel, { passive: false });

    const pickRingAt = (clientX: number, clientY: number) => {
      if (!ctx.segmentMesh) return null;
      const rect = canvas.getBoundingClientRect();
      ctx.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      ctx.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      ctx.raycaster.setFromCamera(ctx.pointer, camera);
      const hits = ctx.raycaster.intersectObject(ctx.segmentMesh, false);
      if (hits.length > 0 && hits[0].instanceId !== undefined) {
        const meta = ctx.instanceMeta[hits[0].instanceId];
        if (meta && !meta.isCutawaySector) return meta;
      }
      return null;
    };

    const onClick = (ev: MouseEvent) => {
      if (ctx.isEntryView || hasDragged) return;
      const meta = pickRingAt(ev.clientX, ev.clientY);
      if (meta) {
        ctx.focusRing(meta.ringId, false, true);
        onSelectRingRef.current(meta.ringId, meta.blockId);
      }
    };

    canvas.addEventListener('click', onClick);

    const clock = new THREE.Clock();
    const projV = new THREE.Vector3();
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      // 离屏（二维模式）或标签页后台隐藏时跳过 WebGL 绘制与 DOM 更新，零 GPU 空转
      if (!visibleRef.current || document.hidden) {
        clock.getDelta();
        return;
      }
      const dt = Math.min(clock.getDelta(), 0.05);
      const now = performance.now();

      if (ctx.orbitAnim) {
        const t = Math.min(1, (now - ctx.orbitAnim.startTime) / ctx.orbitAnim.duration);
        const ease = 1 - Math.pow(1 - t, 3);
        camera.position.lerpVectors(ctx.orbitAnim.startPos, ctx.orbitAnim.endPos, ease);
        controls.target.lerpVectors(ctx.orbitAnim.startTarget, ctx.orbitAnim.endTarget, ease);
        if (t >= 1) ctx.orbitAnim = null;
      }

      if (ctx.isEntryView && !ctx.orbitAnim && ctx.scanEnabled) {
        camera.position.y = 6.4 + Math.sin(now * 0.00028) * 0.22;
      }

      if (ctx.scanEnabled && ctx.ptMat && ctx.scanRing) {
        ctx.scanZ -= dt * 11.5;
        if (ctx.scanZ < ctx.zMin - 4) ctx.scanZ = ctx.zMax + 4;
        ctx.ptMat.uniforms.uScanZ.value = ctx.scanZ;
        ctx.scanRing.position.z = ctx.scanZ;
      }

      controls.update();
      renderer.render(scene, camera);

      // Project OpenCV 3D bounding boxes strictly inside parent Stage container dimensions
      if (ctx.showCvBoxes && ctx.viewMode !== 'unfold2d') {
        const w = stageSizeRef.current.w || container.clientWidth;
        const h = stageSizeRef.current.h || container.clientHeight;
        if (w < 60 || h < 60) return;

        const leftBound = 14;
        const rightBound = Math.max(120, w - 190);
        const topBound = 36;
        const bottomBound = Math.max(100, h - 34);
        const placed: Array<{ l: number; t: number; r: number; b: number }> = [];

        for (const t of ctx.cvTargets) {
          const el = ctx.cvDomMap.get(t.id);
          if (!el) continue;
          const z = ctx.ringZMap.get(t.ringId);
          if (z === undefined) {
            el.style.display = 'none';
            continue;
          }
          const g = ctx.gradeMap.get(t.ringId) ?? 0;
          const isRl = ctx.redlineSet.has(t.ringId) || t.label.includes('5.0.12');
          if (!matchesFilter(g, isRl, ctx.filterGrade) && !ctx.anomalySet.has(t.ringId)) {
            el.style.display = 'none';
            continue;
          }

          projV.set(Math.cos(t.angle) * (R_OUT + 0.08), Math.sin(t.angle) * (R_OUT + 0.08), z);
          const dist = camera.position.distanceTo(projV);
          projV.project(camera);
          if (projV.z > 1 || projV.z < -1) {
            el.style.display = 'none';
            continue;
          }

          const sx = (projV.x * 0.5 + 0.5) * w;
          const sy = (-projV.y * 0.5 + 0.5) * h;
          const scale = THREE.MathUtils.clamp(28 / Math.max(10, dist), 0.72, 1.32);
          const bw = Math.round(74 * t.boxW * scale * 0.68);
          const bh = Math.round(54 * t.boxH * scale * 0.68);
          const left = Math.round(sx - bw / 2);
          const top = Math.round(sy - bh / 2);

          if (left < leftBound || left > rightBound || top < topBound || top + bh > bottomBound) {
            el.style.display = 'none';
            continue;
          }

          const cand = { l: left, t: top - 28, r: left + Math.max(bw, 200), b: top + bh + 22 };
          const overlaps = placed.some(
            (p) => !(cand.r + 10 < p.l || cand.l > p.r + 10 || cand.b + 8 < p.t || cand.t > p.b + 8)
          );
          if (overlaps) {
            el.style.display = 'none';
            continue;
          }
          placed.push(cand);

          el.style.display = 'block';
          el.style.width = `${bw}px`;
          el.style.height = `${bh}px`;
          el.style.transform = `translate3d(${left}px, ${top}px, 0)`;
        }
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerdown', activateWheel);
      container.removeEventListener('pointerleave', deactivateWheel);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('contextmenu', onContextMenu);
      canvas.removeEventListener('wheel', handleTrackpadWheel);
      hud.removeEventListener('wheel', handleTrackpadWheel);
      canvas.removeEventListener('click', onClick);
      tunnelGroup.traverse((child) => {
        if ((child as THREE.Mesh).geometry) (child as THREE.Mesh).geometry.dispose();
        const mat = (child as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
      controls.dispose();
      renderer.dispose();
      engineRef.current = null;
    };
  }, []);

  // Rebuild geometry only when visible ring window changes
  const windowKey = `${windowRings.length}:${windowRings[0] ?? 0}:${windowRings[windowRings.length - 1] ?? 0}`;
  useEffect(() => {
    const ctx = engineRef.current;
    if (!ctx) return;
    const targets = buildCvTargets(windowRings, ringResults, anomalyRings, redlineHits, visionItems);
    ctx.rebuildGeometry(windowRings, targets);
    ctx.syncCvDom(targets);
    ctx.syncSectionBracket(countermeasureSections);
    if (!ctx.isEntryView && selectedRingId !== null && ctx.ringZMap.has(selectedRingId)) {
      ctx.focusRing(selectedRingId, true);
    } else {
      ctx.setCameraPreset(ctx.isEntryView, true);
    }
  }, [windowKey]);

  // Sync live grades, anomaly rings, redlines, OpenCV boxes, and filter without rebuilding WebGL
  useEffect(() => {
    const ctx = engineRef.current;
    if (!ctx) return;

    ctx.gradeMap.clear();
    for (const r of ringResults) ctx.gradeMap.set(r.ring_id, r.thir);
    for (const lg of liveRingGrades) ctx.gradeMap.set(lg.ring_id, lg.thir);

    ctx.redlineSet = new Set([
      ...redlineHits.map((h) => h.ring_id),
      ...ringResults.filter((r) => r.redline_triggered).map((r) => r.ring_id),
    ]);
    ctx.anomalySet = new Set(anomalyRings);
    ctx.filterGrade = filterGrade;
    ctx.syncColors();
    ctx.syncSectionBracket(countermeasureSections);

    const targets = buildCvTargets(windowRings, ringResults, anomalyRings, redlineHits, visionItems);
    ctx.syncCvDom(targets);
  }, [ringResults, liveRingGrades, anomalyRings, redlineHits, visionItems, filterGrade, countermeasureSections, windowRings]);

  // Sync mode, OpenCV visibility, Entry/Workbench transition, inspector collapse
  useEffect(() => {
    const ctx = engineRef.current;
    if (!ctx) return;
    const entryChanged = ctx.isEntryView !== isEntryView;
    ctx.isEntryView = isEntryView;
    ctx.viewMode = viewMode;
    ctx.showCvBoxes = showCvBoxes;
    ctx.inspectorCollapsed = inspectorCollapsed;
    ctx.syncMode();

    if (hudRef.current) {
      hudRef.current.classList.toggle('is-hidden', !showCvBoxes || viewMode === 'unfold2d');
    }
    if (entryChanged) {
      ctx.setCameraPreset(isEntryView, false);
    }
  }, [viewMode, showCvBoxes, isEntryView, inspectorCollapsed]);

  // Sync selected ring laser reticle
  useEffect(() => {
    const ctx = engineRef.current;
    if (!ctx) return;
    ctx.selectedRingId = selectedRingId;
    for (const el of ctx.cvDomMap.values()) {
      el.dataset.selected = Number(el.dataset.ringId) === selectedRingId ? 'true' : 'false';
    }
    if (selectedRingId !== null && ctx.selectionGroup) {
      const z = ctx.ringZMap.get(selectedRingId);
      if (z !== undefined) {
        ctx.selectionGroup.position.z = z;
        ctx.selectionGroup.visible = true;
      } else {
        ctx.selectionGroup.visible = false;
      }
    }
  }, [selectedRingId]);

  useEffect(() => {
    const ctx = engineRef.current;
    if (!ctx || focusRingNonce === 0 || selectedRingId === null) return;
    ctx.focusRing(selectedRingId, false, true);
  }, [focusRingNonce, selectedRingId]);

  useEffect(() => {
    const ctx = engineRef.current;
    if (!ctx || resetCameraNonce === 0) return;
    ctx.setCameraPreset(ctx.isEntryView, false);
  }, [resetCameraNonce]);

  useEffect(() => {
    if (!visible) return;
    const id = requestAnimationFrame(() => engineRef.current?.resizeNow());
    return () => cancelAnimationFrame(id);
  }, [visible, inspectorCollapsed]);

  return (
    <>
      <div
        ref={containerRef}
        id="stage-root"
        className="stage-backdrop absolute inset-0 z-0 h-full w-full"
        aria-label="三维盾构隧道激光点云画布"
      >
        <canvas
          ref={canvasRef}
          id="webgl-canvas"
          className="block h-full w-full cursor-grab active:cursor-grabbing"
        />
      </div>
      <div
        ref={hudRef}
        id="opencv-hud-layer"
        className={!showCvBoxes || viewMode === 'unfold2d' ? 'is-hidden' : ''}
        aria-label="三维病害检测方框叠加层"
      />
    </>
  );
};

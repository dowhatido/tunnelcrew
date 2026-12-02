import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { HERO_PRESETS, type HeroPreset } from '../data/evidenceData';

const RING_COUNT = 81;
const RING_START = 100;
const RING_PITCH = 1.12;
const R_IN = 2.68;
const R_OUT = 3.04;
const SEG_COUNT = 6;

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function getRingGrade(ringId: number): number {
  if (ringId >= 110 && ringId <= 160) return 5;
  return 3;
}

function createSegmentArcGeometry(
  rIn: number,
  rOut: number,
  depth: number,
  startAngle: number,
  endAngle: number
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const gap = 0.022;
  const a0 = startAngle + gap;
  const a1 = endAngle - gap;
  const steps = 10;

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
    depth: depth - 0.06,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 1,
    curveSegments: steps,
  });
  geo.translate(0, 0, -(depth - 0.06) / 2);
  geo.computeVertexNormals();
  return geo;
}

interface HeroTunnel3DProps {
  activePreset: HeroPreset;
  resetNonce: number;
  onSelectPreset: (preset: HeroPreset) => void;
  onResetView: () => void;
}

export const HeroTunnel3D: React.FC<HeroTunnel3DProps> = ({
  activePreset,
  resetNonce,
  onSelectPreset,
  onResetView,
}) => {
  const stageShellRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scanRingTextRef = useRef<HTMLSpanElement | null>(null);
  const lastRingRef = useRef<number>(122);

  const [webglFailed, setWebglFailed] = useState(false);
  const [scanPaused, setScanPaused] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  const scanPausedRef = useRef<boolean>(scanPaused);
  scanPausedRef.current = scanPaused;

  const targetCamPosRef = useRef<THREE.Vector3>(new THREE.Vector3(...activePreset.cameraPos));
  const targetLookAtRef = useRef<THREE.Vector3>(new THREE.Vector3(...activePreset.cameraTarget));
  const camTransitionRef = useRef<{
    active: boolean;
    startTime: number;
    duration: number;
    fromPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
  } | null>(null);

  const currentCamPosRef = useRef<THREE.Vector3>(new THREE.Vector3(...activePreset.cameraPos));
  const currentLookAtRef = useRef<THREE.Vector3>(new THREE.Vector3(...activePreset.cameraTarget));
  const highlightRingRef = useRef<number | null>(activePreset.highlightRing);
  const requestOneRenderRef = useRef<(() => void) | null>(null);

  // Sync camera target smoothly whenever preset OR resetNonce changes（修复默认态重置视角死按钮 Bug）
  useEffect(() => {
    highlightRingRef.current = activePreset.highlightRing;
    const nextPos = new THREE.Vector3(...activePreset.cameraPos);
    const nextTarget = new THREE.Vector3(...activePreset.cameraTarget);
    targetCamPosRef.current.copy(nextPos);
    targetLookAtRef.current.copy(nextTarget);

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduced) {
      currentCamPosRef.current.copy(nextPos);
      currentLookAtRef.current.copy(nextTarget);
      camTransitionRef.current = null;
      requestOneRenderRef.current?.();
      return;
    }

    camTransitionRef.current = {
      active: true,
      startTime: performance.now(),
      duration: 560,
      fromPos: currentCamPosRef.current.clone(),
      fromTarget: currentLookAtRef.current.clone(),
    };
    requestOneRenderRef.current?.();
  }, [activePreset, resetNonce]);

  // 暂停/恢复时同步更新真实停靠环号，严禁硬编码撒谎第 122 环
  useEffect(() => {
    if (scanRingTextRef.current) {
      scanRingTextRef.current.textContent = scanPaused
        ? `扫描已暂停 · 第 ${lastRingRef.current} 环`
        : `实时激光扫描 · 第 ${lastRingRef.current} 环`;
    }
    requestOneRenderRef.current?.();
  }, [scanPaused]);

  useEffect(() => {
    const shell = stageShellRef.current;
    const canvas = canvasRef.current;
    if (!shell || !canvas) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const getSize = () => ({
      width: Math.max(shell.clientWidth || 640, 280),
      height: Math.max(shell.clientHeight || 400, 300),
    });

    const initial = getSize();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initial.width, initial.height, false);
    renderer.setClearColor(0x131b29, 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x131b29, 0.0115);

    const camera = new THREE.PerspectiveCamera(36, initial.width / initial.height, 0.2, 260);
    camera.position.copy(currentCamPosRef.current);
    camera.lookAt(currentLookAtRef.current);

    scene.add(new THREE.HemisphereLight(0xd8e8ff, 0x162033, 1.05));
    const keyLight = new THREE.DirectionalLight(0xf8fbff, 1.85);
    keyLight.position.set(18, 22, 24);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 1.15);
    rimLight.position.set(-14, -6, -18);
    scene.add(rimLight);

    const tunnelGroup = new THREE.Group();
    scene.add(tunnelGroup);

    const zSpan = (RING_COUNT - 1) * RING_PITCH;
    const zHalf = zSpan / 2;
    const ringToZ = (ringId: number) => zHalf - (ringId - RING_START) * RING_PITCH;

    // 1. Cutaway staggered shield segments
    const segStep = (Math.PI * 2) / SEG_COUNT;
    const segGeo = createSegmentArcGeometry(R_IN, R_OUT, RING_PITCH, 0, segStep);
    const segMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.65,
      metalness: 0.18,
      transparent: true,
      opacity: 0.64,
    });

    const visibleSegsPerRing = 4;
    const instanced = new THREE.InstancedMesh(segGeo, segMat, RING_COUNT * visibleSegsPerRing);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let idx = 0;

    for (let r = 0; r < RING_COUNT; r++) {
      const ringId = RING_START + r;
      const z = ringToZ(ringId);
      const grade = getRingGrade(ringId);
      const stagger = r % 2 === 0 ? 0 : segStep * 0.5;
      const solidHex = grade === 5 ? 0x7f222d : 0x324766;

      for (let s = 0; s < SEG_COUNT; s++) {
        const angle = s * segStep + stagger;
        const normAngle = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        if (normAngle > 5.45 || normAngle < 0.72) continue;
        if (idx >= RING_COUNT * visibleSegsPerRing) break;

        dummy.position.set(0, 0, z);
        dummy.rotation.set(0, 0, angle);
        dummy.updateMatrix();
        instanced.setMatrixAt(idx, dummy.matrix);
        color.setHex(solidHex);
        instanced.setColorAt(idx, color);
        idx++;
      }
    }
    instanced.count = idx;
    instanced.instanceMatrix.needsUpdate = true;
    if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
    tunnelGroup.add(instanced);

    // 2. Deterministic LiDAR point cloud (seed = 7882020)
    const rand = seededRandom(7882020);
    const pointsPerRing = 185;
    const totalPoints = RING_COUNT * pointsPerRing;
    const positions = new Float32Array(totalPoints * 3);
    const colors = new Float32Array(totalPoints * 3);

    let pOffset = 0;
    for (let r = 0; r < RING_COUNT; r++) {
      const ringId = RING_START + r;
      const zCenter = ringToZ(ringId);
      const grade = getRingGrade(ringId);
      const baseColor = new THREE.Color(grade === 5 ? 0xff5a65 : 0x73b7ff);

      for (let k = 0; k < pointsPerRing; k++) {
        const theta = rand() * Math.PI * 2;
        const radialJitter = (rand() - 0.5) * 0.09;
        const radius = R_IN + 0.04 + radialJitter;
        const z = zCenter + (rand() - 0.5) * (RING_PITCH * 0.88);

        positions[pOffset * 3] = Math.cos(theta) * radius;
        positions[pOffset * 3 + 1] = Math.sin(theta) * radius;
        positions[pOffset * 3 + 2] = z;

        const brightness = 0.78 + rand() * 0.32;
        colors[pOffset * 3] = Math.min(1, baseColor.r * brightness);
        colors[pOffset * 3 + 1] = Math.min(1, baseColor.g * brightness);
        colors[pOffset * 3 + 2] = Math.min(1, baseColor.b * brightness);
        pOffset++;
      }
    }

    const ptGeo = new THREE.BufferGeometry();
    ptGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    ptGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const ptMat = new THREE.PointsMaterial({
      size: 0.16,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      sizeAttenuation: true,
      depthWrite: false,
    });
    const pointCloud = new THREE.Points(ptGeo, ptMat);
    tunnelGroup.add(pointCloud);

    // 3. Dual metro track rails & invert slab
    const railGeo = new THREE.BoxGeometry(0.13, 0.14, zSpan + 4);
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.78,
      roughness: 0.24,
    });
    const leftRail = new THREE.Mesh(railGeo, railMat);
    leftRail.position.set(-0.72, -R_IN + 0.58, 0);
    const rightRail = new THREE.Mesh(railGeo, railMat);
    rightRail.position.set(0.72, -R_IN + 0.58, 0);
    tunnelGroup.add(leftRail, rightRail);

    const slabGeo = new THREE.BoxGeometry(2.6, 0.18, zSpan + 4);
    const slabMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.9,
      metalness: 0.08,
    });
    const slab = new THREE.Mesh(slabGeo, slabMat);
    slab.position.set(0, -R_IN + 0.42, 0);
    tunnelGroup.add(slab);

    // 4. Moving blue laser scan ring
    const scanGeo = new THREE.TorusGeometry(R_IN + 0.08, 0.045, 12, 64);
    const scanMat = new THREE.MeshBasicMaterial({
      color: 0x3b82f6,
      transparent: true,
      opacity: 0.9,
    });
    const scanRing = new THREE.Mesh(scanGeo, scanMat);
    let scanZ = ringToZ(122);
    scanRing.position.set(0, 0, scanZ);
    tunnelGroup.add(scanRing);

    // 5. Ring highlight marker
    const beaconGeo = new THREE.TorusGeometry(R_OUT + 0.12, 0.06, 12, 64);
    const beaconMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.95,
    });
    const beaconRing = new THREE.Mesh(beaconGeo, beaconMat);
    beaconRing.visible = false;
    tunnelGroup.add(beaconRing);

    // Pointer drag orbit
    let isDragging = false;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (e: PointerEvent) => {
      if (isDragging) return;
      isDragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      camTransitionRef.current = null;
      canvas.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      const offset = currentCamPosRef.current.clone().sub(currentLookAtRef.current);
      const spherical = new THREE.Spherical().setFromVector3(offset);
      spherical.theta -= dx * 0.0055;
      spherical.phi = Math.max(0.32, Math.min(Math.PI * 0.62, spherical.phi - dy * 0.0045));
      offset.setFromSpherical(spherical);
      currentCamPosRef.current.copy(currentLookAtRef.current).add(offset);
      renderFrame(performance.now());
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!isDragging) return;
      isDragging = false;
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);

    const resizeObserver = new ResizeObserver(() => {
      const { width, height } = getSize();
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      renderFrame(performance.now());
    });
    resizeObserver.observe(shell);

    let rafId = 0;
    let isOffscreen = false;
    let lastFrameTime = performance.now();

    const easeInOut = (t: number) =>
      t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

    const renderFrame = (now: number) => {
      const dt = Math.min((now - lastFrameTime) / 1000, 0.05);
      lastFrameTime = now;

      const tr = camTransitionRef.current;
      if (tr && tr.active) {
        const progress = Math.min(1, (now - tr.startTime) / tr.duration);
        const eased = easeInOut(progress);
        currentCamPosRef.current.lerpVectors(tr.fromPos, targetCamPosRef.current, eased);
        currentLookAtRef.current.lerpVectors(tr.fromTarget, targetLookAtRef.current, eased);
        if (progress >= 1) {
          tr.active = false;
        }
      }

      const hl = highlightRingRef.current;
      if (hl !== null) {
        beaconRing.visible = true;
        beaconRing.position.set(0, 0, ringToZ(hl));
        beaconMat.color.setHex(hl === 152 ? 0xef4444 : 0xf59e0b);
      } else {
        beaconRing.visible = false;
      }

      if (!scanPausedRef.current) {
        scanZ -= 8.5 * dt;
        if (scanZ < -zHalf) {
          scanZ = zHalf;
        }
        scanRing.position.set(0, 0, scanZ);
        const currentRing = Math.min(
          180,
          Math.max(100, Math.round(RING_START + (zHalf - scanZ) / RING_PITCH))
        );
        // 直接写 DOM ref.textContent，告别每秒 7.6 次 React 全组件重渲染
        if (currentRing !== lastRingRef.current) {
          lastRingRef.current = currentRing;
          if (scanRingTextRef.current) {
            scanRingTextRef.current.textContent = `实时激光扫描 · 第 ${currentRing} 环`;
          }
        }
      }

      camera.position.copy(currentCamPosRef.current);
      camera.lookAt(currentLookAtRef.current);
      renderer.render(scene, camera);
    };

    const tick = (now: number) => {
      if (isOffscreen || document.hidden) {
        rafId = 0;
        return;
      }
      renderFrame(now);
      const shouldKeepLooping = !scanPausedRef.current || Boolean(camTransitionRef.current?.active);
      if (shouldKeepLooping) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    };

    const startLoop = () => {
      if (isOffscreen || document.hidden) return;
      lastFrameTime = performance.now();
      if (!rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    requestOneRenderRef.current = () => {
      if (isOffscreen || document.hidden) return;
      renderFrame(performance.now());
      startLoop();
    };

    // 双保险离屏节能：IntersectionObserver + contentvisibilityautostatechange + document.visibilitychange
    const onContentVisChange = (event: Event) => {
      const skipped = Boolean((event as Event & { skipped?: boolean }).skipped);
      isOffscreen = skipped;
      if (skipped) stopLoop();
      else startLoop();
    };
    const onDocVisChange = () => {
      if (document.hidden) stopLoop();
      else startLoop();
    };

    shell.addEventListener('contentvisibilityautostatechange', onContentVisChange);
    document.addEventListener('visibilitychange', onDocVisChange);

    let ioFallback: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      ioFallback = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            isOffscreen = !entry.isIntersecting;
            if (isOffscreen) stopLoop();
            else startLoop();
          }
        },
        { rootMargin: '180px' }
      );
      ioFallback.observe(shell);
    }

    renderFrame(performance.now());
    if (!scanPausedRef.current) {
      startLoop();
    }

    return () => {
      stopLoop();
      resizeObserver.disconnect();
      shell.removeEventListener('contentvisibilityautostatechange', onContentVisChange);
      document.removeEventListener('visibilitychange', onDocVisChange);
      ioFallback?.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      segGeo.dispose();
      segMat.dispose();
      ptGeo.dispose();
      ptMat.dispose();
      railGeo.dispose();
      railMat.dispose();
      slabGeo.dispose();
      slabMat.dispose();
      scanGeo.dispose();
      scanMat.dispose();
      beaconGeo.dispose();
      beaconMat.dispose();
      renderer.dispose();
    };
  }, []);

  const badgeToneClasses =
    activePreset.gradeTone === 'red'
      ? 'border-[#DC2626]/40 bg-[#DC2626]/15 text-[#FCA5A5]'
      : activePreset.gradeTone === 'amber'
        ? 'border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#FCD34D]'
        : 'border-[#3B82F6]/40 bg-[#3B82F6]/15 text-[#93C5FD]';

  return (
    <div className="overflow-hidden rounded-[14px] border border-[#243248] bg-[#131B29] text-[#F1F5F9] shadow-[0_22px_54px_-24px_rgba(15,23,42,0.48)]">
      {/* Top optical instrument bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 px-4 py-2.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            ref={scanRingTextRef}
            className="font-mono text-[13px] font-semibold tracking-tight text-[#E2E8F0] tabular-nums"
          >
            {scanPaused
              ? `扫描已暂停 · 第 ${lastRingRef.current} 环`
              : `实时激光扫描 · 第 ${lastRingRef.current} 环`}
          </span>
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[13px] font-medium ${badgeToneClasses}`}
          >
            {activePreset.gradeLabel}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setScanPaused((prev) => !prev)}
            className="tc-btn inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] border border-white/15 bg-white/5 px-3 py-1.5 text-[13px] font-medium text-[#E2E8F0] hover:bg-white/10 sm:min-h-[36px]"
          >
            {scanPaused ? (
              <>
                <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>继续扫描</span>
              </>
            ) : (
              <>
                <Pause className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>暂停扫描</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onResetView}
            className="tc-btn inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] border border-white/15 bg-white/5 px-3 py-1.5 text-[13px] font-medium text-[#CBD5E1] hover:bg-white/10 hover:text-white sm:min-h-[36px]"
            aria-label="重置三维视角"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">重置视角</span>
          </button>
        </div>
      </div>

      {/* Three.js Optical Viewport or WebGL Fallback */}
      <div
        ref={stageShellRef}
        id="hero-tunnel-stage"
        className="optical-stage-shell relative h-[300px] w-full sm:h-[360px] lg:h-[370px] xl:h-[410px]"
      >
        {!webglFailed ? (
          <canvas
            ref={canvasRef}
            className="block h-full w-full touch-none cursor-grab active:cursor-grabbing"
            aria-label="TunnelCrew 三维盾构隧道激光点云交互视口，可拖拽旋转观察第 100 至 180 环管片状态"
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
            <svg
              viewBox="0 0 560 220"
              className="w-full max-w-[500px]"
              role="img"
              aria-label="第 100 至 180 环盾构隧道管片展开示意图"
            >
              <rect x="20" y="40" width="80" height="140" rx="6" fill="#1E293B" stroke="#3B82F6" strokeWidth="1.5" />
              <rect x="108" y="40" width="320" height="140" rx="6" fill="#451A22" stroke="#EF4444" strokeWidth="2" />
              <rect x="436" y="40" width="104" height="140" rx="6" fill="#1E293B" stroke="#3B82F6" strokeWidth="1.5" />
              <text x="60" y="114" fill="#93C5FD" fontSize="13" textAnchor="middle">100-109 环</text>
              <text x="268" y="106" fill="#FCA5A5" fontSize="15" fontWeight="700" textAnchor="middle">110 至 160 环 · 5 级大修段</text>
              <text x="268" y="130" fill="#E2E8F0" fontSize="13" textAnchor="middle">第 112/116 环边界进位 · 第 152 环红线</text>
              <text x="488" y="114" fill="#93C5FD" fontSize="13" textAnchor="middle">161-180 环</text>
            </svg>
            <p className="text-[13px] text-[#CBD5E1]">当前环境未启用硬件三维加速，已切换为二维管片区段示意视图。</p>
          </div>
        )}

        {/* Bottom-left subtle legend */}
        <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex w-fit max-w-[calc(100%-24px)] flex-wrap items-center gap-3 rounded-[8px] border border-white/10 bg-[#0F172A]/85 px-3 py-1.5 text-[13px] text-[#CBD5E1]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#EF4444]" aria-hidden="true" />
            <span>5 级大修段（110 至 160 环）</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#5DA0E6]" aria-hidden="true" />
            <span>3 级加强养护段</span>
          </span>
        </div>
      </div>

      {/* Interactive preset switcher & real telemetry readout */}
      <div className="border-t border-white/10 bg-[#0E1522] px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="三维视口预设视角">
          {HERO_PRESETS.map((preset) => {
            const active = preset.id === activePreset.id;
            return (
              <button
                key={preset.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectPreset(preset)}
                className={`tc-btn min-h-[44px] rounded-[8px] border px-3.5 py-1.5 text-[14px] font-medium sm:min-h-[36px] ${
                  active
                    ? 'border-[#2563EB] bg-[#2563EB] text-white'
                    : 'border-white/15 bg-white/5 text-[#CBD5E1] hover:bg-white/10 hover:text-white'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="panel-swap mt-3 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-[460px]">
            <p className="text-[15px] font-semibold text-white">{activePreset.ringTitle}</p>
            <p className="mt-1 text-[13px] leading-relaxed text-[#CBD5E1]">{activePreset.summary}</p>
          </div>
          <div className="shrink-0 rounded-[8px] border border-white/10 bg-white/5 px-3.5 py-2 text-left sm:text-right">
            <p className="text-[13px] text-[#94A3B8]">{activePreset.metricLabel}</p>
            <p className="font-mono text-[16px] font-bold text-white tabular-nums">{activePreset.metricValue}</p>
          </div>
        </div>
      </div>
    </div>
  );
};

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const RING_WIDTH = 1.22;
const R_IN = 2.74;
const R_OUT = 3.10;
const SEG_COUNT = 6;
const SEG_CODES = ['F', 'L1', 'B1', 'B2', 'B3', 'L2'];

// Calibrated dark-obsidian architectural segment tints (never muddy neon!)
const GRADE_SOLID_HEX = {
  1: 0x25323d,
  2: 0x243a47,
  3: 0x4b3c25,
  4: 0x573124,
  5: 0x592228,
};

// Calibrated LiDAR point-cloud emission colors (crisp, airy, legible)
const GRADE_PT_HEX = {
  1: 0x7a9bb8,
  2: 0x5ca4b8,
  3: 0xdca144,
  4: 0xe67746,
  5: 0xff4f5a,
};

// Default curated OpenCV 3D defect anchors (real T/CECS 788-2020 + demo photos)
export const DEFAULT_CV_TARGETS = [
  {
    id: 'cv-112',
    ringId: 112,
    blockId: 'L1',
    angle: 0.65,
    label: 'CRACK 0.96',
    metric: 'w=2.1mm · R112-L1',
    sub: 'THIR 4+0.5=4.5 → 5级',
    severity: 'critical',
    photoId: 'P01',
    boxW: 1.55,
    boxH: 1.12,
  },
  {
    id: 'cv-126',
    ringId: 126,
    blockId: 'B1',
    angle: -0.22,
    label: 'CRACK 0.91',
    metric: 'w=1.4mm · R126-B1',
    sub: '5 级大修核心区段',
    severity: 'critical',
    photoId: 'P01',
    boxW: 1.42,
    boxH: 1.04,
  },
  {
    id: 'cv-144',
    ringId: 144,
    blockId: 'F',
    angle: 1.38,
    label: 'LEAKAGE 0.62',
    metric: '无标尺 · R144-F',
    sub: '低置信 · 待人工复核',
    severity: 'amber',
    photoId: 'P06',
    boxW: 1.60,
    boxH: 1.12,
  },
  {
    id: 'cv-152',
    ringId: 152,
    blockId: 'F',
    angle: 0.35,
    label: '5.0.12 RL-3',
    metric: '剥落露筋 · R152-F',
    sub: '安全红线 · 强制 ≥4级',
    severity: 'critical',
    photoId: 'P07',
    boxW: 1.58,
    boxH: 1.16,
  },
  {
    id: 'cv-116',
    ringId: 116,
    blockId: 'B1',
    angle: 1.52,
    label: 'CRACK 0.92',
    metric: 'w=1.6mm · R116-B1',
    sub: '式 5.0.4 四舍五入 5级',
    severity: 'critical',
    photoId: 'P01',
    boxW: 1.40,
    boxH: 1.02,
  },
];

function createArcSegmentGeometry(rIn, rOut, depth, startAngle, endAngle, steps = 10) {
  const shape = new THREE.Shape();
  const gap = 0.018;
  const a0 = startAngle + gap;
  const a1 = endAngle - gap;

  for (let i = 0; i <= steps; i++) {
    const a = a0 + (a1 - a0) * (i / steps);
    const x = Math.cos(a) * rOut;
    const y = Math.sin(a) * rOut;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = steps; i >= 0; i--) {
    const a = a0 + (a1 - a0) * (i / steps);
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

export class TunnelLiDAREngine {
  constructor({ canvas, hudContainer, rings, onSelectRing, onSelectCvBox }) {
    this.canvas = canvas;
    this.hudContainer = hudContainer;
    this.rings = rings;
    this.onSelectRing = onSelectRing;
    this.onSelectCvBox = onSelectCvBox;

    this.ringMap = new Map(rings.map((r, idx) => [r.ring_id, { ...r, index: idx }]));
    this.centerIdx = Math.floor(rings.length / 2); // ring 140 near z=0

    this.state = {
      isEntry: true,
      mode: 'hybrid', // 'hybrid' | 'particle' | 'solid'
      showCvBoxes: true,
      filterGrade: 'all', // 'all' | '5' | 'redline'
      selectedRingId: 112,
      anomalyRings: new Set(), // populated during E-401 Round 1 replay
      scanEnabled: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      particleScale: 1.0,
      inspectorCollapsed: false,
    };

    this.cvTargets = DEFAULT_CV_TARGETS.map((t) => ({ ...t }));
    this.cvDomMap = new Map();
    this.orbitAnim = null;
    this.clock = new THREE.Clock();
    this.scanZ = -48;
    this.destroyed = false;

    this._initScene();
    this._buildGridAndInterior();
    this._buildSegmentShell();
    this._buildLiDARPointCloud();
    this._buildSelectionLaser();
    this._initCvHudDom();
    this._bindEvents();
    this.setEntryView(true, true);
    this._animate();
  }

  ringZ(ringId) {
    const info = this.ringMap.get(ringId);
    const idx = info ? info.index : 0;
    // Place Ring 100 at +z foreground, Ring 180 extending into -z depth
    return (this.centerIdx - idx) * RING_WIDTH;
  }

  _initScene() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.setClearColor(0x090b0f, 1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x090b0f, 0.0145);

    this.camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.2, 260);
    this.camera.position.set(17.5, 5.2, 37.5);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.minDistance = 6.5;
    this.controls.maxDistance = 88;
    this.controls.maxPolarAngle = Math.PI * 0.56;
    this.controls.target.set(-1.5, -0.35, 12.5);

    // Three-point architectural studio lighting (Apple Pro / Blender feel)
    const hemi = new THREE.HemisphereLight(0xb8d0ee, 0x141923, 0.72);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xeef5ff, 1.45);
    keyLight.position.set(22, 26, 28);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x5b9cff, 0.95);
    rimLight.position.set(-24, 14, -22);
    this.scene.add(rimLight);

    const underFill = new THREE.DirectionalLight(0x3a4d66, 0.48);
    underFill.position.set(6, -12, 10);
    this.scene.add(underFill);

    // Internal warm-cool practical light bounce along bore
    const boreLight1 = new THREE.PointLight(0x7db3ff, 1.8, 36, 1.6);
    boreLight1.position.set(0, 1.2, 28);
    this.scene.add(boreLight1);

    const boreLight2 = new THREE.PointLight(0x9ec5ff, 1.4, 42, 1.6);
    boreLight2.position.set(0, 1.2, -10);
    this.scene.add(boreLight2);

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
  }

  _buildGridAndInterior() {
    const totalLen = this.rings.length * RING_WIDTH;
    this.interiorGroup = new THREE.Group();

    // 1. Engineering coordinate datum plane below tunnel
    const gridGroup = new THREE.Group();
    const gridSpanX = 28;
    const gridSpanZ = totalLen + 26;
    const lineVerts = [];
    const lineColors = [];
    const cMajor = new THREE.Color(0x223044);
    const cMinor = new THREE.Color(0x131a26);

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
    const gridMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.65,
    });
    gridGroup.add(new THREE.LineSegments(gridGeo, gridMat));
    this.scene.add(gridGroup);

    // 2. Sculpted Concrete Trackbed Slab inside tunnel bore
    const bedMat = new THREE.MeshStandardMaterial({
      color: 0x171d27,
      roughness: 0.88,
      metalness: 0.08,
    });
    const bedMain = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.56, totalLen), bedMat);
    bedMain.position.set(0, -2.06, 0);
    this.interiorGroup.add(bedMain);

    // Side emergency inspection walkways
    const walkMat = new THREE.MeshStandardMaterial({
      color: 0x202836,
      roughness: 0.82,
      metalness: 0.12,
    });
    const walkL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, totalLen), walkMat);
    walkL.position.set(-1.98, -1.72, 0);
    this.interiorGroup.add(walkL);

    // 3. Instanced Concrete Sleepers
    const sleeperCount = Math.floor(totalLen / 0.65);
    const sleeperGeo = new THREE.BoxGeometry(2.2, 0.14, 0.22);
    const sleeperMat = new THREE.MeshStandardMaterial({
      color: 0x242d3b,
      roughness: 0.86,
      metalness: 0.06,
    });
    const sleepers = new THREE.InstancedMesh(sleeperGeo, sleeperMat, sleeperCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < sleeperCount; i++) {
      const z = -totalLen / 2 + 0.4 + i * 0.65;
      dummy.position.set(0, -1.73, z);
      dummy.updateMatrix();
      sleepers.setMatrixAt(i, dummy.matrix);
    }
    sleepers.instanceMatrix.needsUpdate = true;
    this.interiorGroup.add(sleepers);

    // 4. Twin Brushed-Steel Metro Rails (1435mm standard gauge)
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x9aa9bd,
      roughness: 0.26,
      metalness: 0.88,
    });
    const railGeo = new THREE.BoxGeometry(0.085, 0.15, totalLen);
    const railL = new THREE.Mesh(railGeo, railMat);
    railL.position.set(-0.72, -1.60, 0);
    const railR = new THREE.Mesh(railGeo, railMat);
    railR.position.set(0.72, -1.60, 0);
    this.interiorGroup.add(railL, railR);

    // Subtle rail top specular wire
    const railLineMat = new THREE.LineBasicMaterial({ color: 0xcbd8eb, transparent: true, opacity: 0.38 });
    for (const rx of [-0.72, 0.72]) {
      const pts = [new THREE.Vector3(rx, -1.52, -totalLen / 2), new THREE.Vector3(rx, -1.52, totalLen / 2)];
      this.interiorGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), railLineMat));
    }

    // 5. Overhead Catenary Rigid Contact Busbar
    const catMat = new THREE.MeshStandardMaterial({
      color: 0x62748b,
      roughness: 0.4,
      metalness: 0.75,
    });
    const catBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, totalLen), catMat);
    catBar.position.set(0, 2.28, 0);
    this.interiorGroup.add(catBar);

    this.scene.add(this.interiorGroup);
  }

  _buildSegmentShell() {
    this.shellGroup = new THREE.Group();
    const arcSpan = (Math.PI * 2) / SEG_COUNT;
    const baseGeo = createArcSegmentGeometry(R_IN, R_OUT, RING_WIDTH, 0, arcSpan, 10);

    // Solid architectural cutaway mesh (translucent smoked-glass BIM concrete in hybrid mode so rails & LiDAR shine)
    this.solidMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.68,
      metalness: 0.22,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });

    this.instanceMeta = [];
    const totalInstances = this.rings.length * SEG_COUNT;
    this.segmentMesh = new THREE.InstancedMesh(baseGeo, this.solidMat, totalInstances);
    this.segmentMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const seamVerts = [];

    let idx = 0;
    for (let rIdx = 0; rIdx < this.rings.length; rIdx++) {
      const ring = this.rings[rIdx];
      const z = this.ringZ(ring.ring_id);
      const stagger = (rIdx % 2) * (arcSpan * 0.42);

      // Ring circular wireframe rib (gives crisp architectural CAD contour even in pure particle mode)
      const ribSteps = 36;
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
        // Cutaway mask: open the camera-facing front-right upper arc so steel rails & bore shine cleanly
        const normA = ((midAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const isCutawaySector = normA < 1.48 || normA > 5.85;

        dummy.position.set(0, 0, z);
        dummy.rotation.set(0, 0, segStart);
        dummy.scale.setScalar(isCutawaySector ? 0.0001 : 1);
        dummy.updateMatrix();
        this.segmentMesh.setMatrixAt(idx, dummy.matrix);

        color.setHex(GRADE_SOLID_HEX[ring.thir] || GRADE_SOLID_HEX[1]);
        this.segmentMesh.setColorAt(idx, color);

        this.instanceMeta.push({
          idx,
          ringId: ring.ring_id,
          blockId: SEG_CODES[sIdx],
          grade: ring.thir,
          redline: ring.redline,
          z,
          segStart,
          isCutawaySector,
        });
        idx++;
      }
    }

    this.segmentMesh.instanceMatrix.needsUpdate = true;
    this.segmentMesh.instanceColor.needsUpdate = true;
    this.shellGroup.add(this.segmentMesh);

    const seamGeo = new THREE.BufferGeometry();
    seamGeo.setAttribute('position', new THREE.Float32BufferAttribute(seamVerts, 3));
    this.seamMat = new THREE.LineBasicMaterial({
      color: 0x4c6688,
      transparent: true,
      opacity: 0.20,
    });
    this.seamLines = new THREE.LineSegments(seamGeo, this.seamMat);
    this.shellGroup.add(this.seamLines);

    // 5.0.9 Countermeasure Section Bracket (110~160 环 5 级大修段) subtle floor laser rail
    const z110 = this.ringZ(110) + RING_WIDTH * 0.5;
    const z160 = this.ringZ(160) - RING_WIDTH * 0.5;
    const bracketPts = [
      new THREE.Vector3(3.65, -3.48, z110),
      new THREE.Vector3(4.15, -3.48, z110),
      new THREE.Vector3(4.15, -3.48, z160),
      new THREE.Vector3(3.65, -3.48, z160),
    ];
    this.sectionBracket = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(bracketPts),
      new THREE.LineBasicMaterial({ color: 0xe5484d, transparent: true, opacity: 0.72 })
    );
    this.scene.add(this.sectionBracket);

    this.scene.add(this.shellGroup);
  }

  _buildLiDARPointCloud() {
    // ~36,000 structured MMS/TLS LiDAR scan points following staggered lining rings + defect clusters
    const pointsPerRing = 420;
    const extraDefectPoints = 2200;
    const totalPts = this.rings.length * pointsPerRing + extraDefectPoints;

    const positions = new Float32Array(totalPts * 3);
    const colors = new Float32Array(totalPts * 3);
    const sizes = new Float32Array(totalPts);
    const ringIds = new Float32Array(totalPts);
    const intensities = new Float32Array(totalPts);

    const c = new THREE.Color();
    let ptr = 0;

    // Deterministic pseudo-random generator for stable engineering point distribution
    let seed = 7882020;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let rIdx = 0; rIdx < this.rings.length; rIdx++) {
      const ring = this.rings[rIdx];
      const zCenter = this.ringZ(ring.ring_id);
      const isG5 = ring.thir === 5;
      const baseHex = GRADE_PT_HEX[ring.thir] || GRADE_PT_HEX[1];

      for (let p = 0; p < pointsPerRing; p++) {
        // Structured circumferential scan lines (3 scan rings per lining ring) + micro jitter
        const scanBand = (p % 3) - 1;
        const angle = (p / pointsPerRing) * Math.PI * 2 + (rand() - 0.5) * 0.035;
        const onOuter = p % 5 === 0;
        const radius = (onOuter ? R_OUT + 0.03 : R_IN - 0.01) + (rand() - 0.5) * 0.05;
        const z = zCenter + scanBand * (RING_WIDTH * 0.31) + (rand() - 0.5) * 0.08;

        positions[ptr * 3] = Math.cos(angle) * radius;
        positions[ptr * 3 + 1] = Math.sin(angle) * radius;
        positions[ptr * 3 + 2] = z;

        c.setHex(baseHex);
        // Subtle spatial luminance modulation (brighter on upper arch and cutaway rim)
        const shade = 0.72 + 0.34 * (0.5 + 0.5 * Math.sin(angle));
        colors[ptr * 3] = Math.min(1, c.r * shade);
        colors[ptr * 3 + 1] = Math.min(1, c.g * shade);
        colors[ptr * 3 + 2] = Math.min(1, c.b * shade);

        sizes[ptr] = isG5 ? 2.8 + rand() * 1.6 : 1.9 + rand() * 1.1;
        ringIds[ptr] = ring.ring_id;
        intensities[ptr] = isG5 ? 0.92 : 0.66;
        ptr++;
      }
    }

    // Extra dense high-signal LiDAR defect clusters around key OpenCV anchors
    const perTarget = Math.floor(extraDefectPoints / this.cvTargets.length);
    for (const target of this.cvTargets) {
      const zCenter = this.ringZ(target.ringId);
      const hex = target.severity === 'amber' ? 0xf5b84b : 0xff5460;
      c.setHex(hex);
      for (let k = 0; k < perTarget && ptr < totalPts; k++) {
        const a = target.angle + (rand() - 0.5) * 0.36;
        const r = R_OUT + 0.05 + (rand() - 0.5) * 0.14;
        const z = zCenter + (rand() - 0.5) * 1.15;
        positions[ptr * 3] = Math.cos(a) * r;
        positions[ptr * 3 + 1] = Math.sin(a) * r;
        positions[ptr * 3 + 2] = z;

        colors[ptr * 3] = c.r;
        colors[ptr * 3 + 1] = c.g;
        colors[ptr * 3 + 2] = c.b;
        sizes[ptr] = 3.5 + rand() * 2.4;
        ringIds[ptr] = target.ringId;
        intensities[ptr] = 1.0;
        ptr++;
      }
    }

    const ptGeo = new THREE.BufferGeometry();
    ptGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    ptGeo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    ptGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    ptGeo.setAttribute('aRingId', new THREE.BufferAttribute(ringIds, 1));
    ptGeo.setAttribute('aIntensity', new THREE.BufferAttribute(intensities, 1));

    this.ptGeo = ptGeo;
    this.ptBaseColors = new Float32Array(colors);
    this.ptRingIds = ringIds;

    this.ptMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uScanZ: { value: 26.0 },
        uScanActive: { value: 1.0 },
        uOpacity: { value: 0.92 },
        uSizeScale: { value: 1.0 },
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
          vColor = mix(aColor, laserTint, scanBoost * 0.72) * (1.0 + scanBoost * 0.85);
          // Smooth depth attenuation into obsidian fog
          float fogFactor = exp(-pow(dist * 0.013, 2.0));
          vAlpha = clamp((aIntensity + scanBoost * 0.45) * fogFactor, 0.0, 1.0);
          gl_PointSize = clamp((aSize * uSizeScale * (1.0 + scanBoost * 0.55)) * uPixelRatio * (18.5 / dist), 1.4, 10.5);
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

    this.pointCloud = new THREE.Points(ptGeo, this.ptMat);
    this.scene.add(this.pointCloud);

    // Longitudinal precision cobalt laser scan plane ring
    const scanRingGeo = new THREE.TorusGeometry(R_OUT + 0.16, 0.024, 8, 96);
    this.scanRingMat = new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.75,
    });
    this.scanRing = new THREE.Mesh(scanRingGeo, this.scanRingMat);
    this.scene.add(this.scanRing);
  }

  _buildSelectionLaser() {
    this.selectionGroup = new THREE.Group();
    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(R_OUT + 0.18, 0.026, 8, 96),
      new THREE.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.92 })
    );
    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(R_IN - 0.05, 0.015, 6, 72),
      new THREE.MeshBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.55 })
    );
    this.selectionGroup.add(outerRing, innerRing);
    this.selectionGroup.position.z = this.ringZ(this.state.selectedRingId);
    this.scene.add(this.selectionGroup);
  }

  _initCvHudDom() {
    this.hudContainer.innerHTML = '';
    this.cvDomMap.clear();
    for (const target of this.cvTargets) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'cv-box';
      el.dataset.cvId = target.id;
      el.dataset.ringId = String(target.ringId);
      el.dataset.severity = target.severity;
      el.setAttribute('aria-label', `${target.label} ${target.metric}`);
      el.innerHTML = `
        <span class="cv-corner tl"></span>
        <span class="cv-corner tr"></span>
        <span class="cv-corner bl"></span>
        <span class="cv-corner br"></span>
        <span class="cv-cross"></span>
        <span class="cv-tag">
          <span class="cv-tag-dot"></span>
          <span class="cv-tag-name">${target.label}</span>
          <span class="cv-tag-meta">${target.metric}</span>
        </span>
        <span class="cv-sub">${target.sub}</span>
      `;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.focusRing(target.ringId);
        if (this.onSelectCvBox) this.onSelectCvBox(target);
      });
      this.hudContainer.appendChild(el);
      this.cvDomMap.set(target.id, el);
    }
  }

  _bindEvents() {
    this._onResize = () => {
      if (this.destroyed) return;
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (w < 10 || h < 10) return;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
      this.ptMat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
    };
    window.addEventListener('resize', this._onResize);

    // Interrupt smooth camera orbit immediately on user drag (MOTION.md interruptible rule)
    this._onPointerDown = () => {
      this.orbitAnim = null;
    };
    this.canvas.addEventListener('pointerdown', this._onPointerDown);

    this._onClick = (ev) => {
      if (this.state.isEntry) return;
      const rect = this.canvas.getBoundingClientRect();
      this.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObject(this.segmentMesh, false);
      if (hits.length > 0 && hits[0].instanceId !== undefined) {
        const meta = this.instanceMeta[hits[0].instanceId];
        if (meta && !meta.isCutawaySector) {
          this.focusRing(meta.ringId);
          if (this.onSelectRing) this.onSelectRing(meta.ringId, meta.blockId);
        }
      }
    };
    this.canvas.addEventListener('click', this._onClick);
  }

  setEntryView(isEntry, instant = false) {
    this.state.isEntry = isEntry;
    if (isEntry) {
      // Dramatic editorial 3/4 diagonal angle sweeping across center-right with rails & OpenCV boxes prominent
      const pos = new THREE.Vector3(21.5, 6.4, 44.5);
      const target = new THREE.Vector3(-4.2, -0.45, 7.5);
      this._moveCamera(pos, target, instant ? 0 : 720);
    } else {
      // Workbench framing: tunnel centered in the open canvas to the left of the right floating inspector
      const pos = new THREE.Vector3(19.5, 6.2, 39.5);
      const target = new THREE.Vector3(2.4, -0.35, 6.5);
      this._moveCamera(pos, target, instant ? 0 : 620);
    }
  }

  setMode(mode) {
    this.state.mode = mode; // 'hybrid' | 'particle' | 'solid'
    if (mode === 'particle') {
      this.solidMat.opacity = 0.07;
      this.solidMat.depthWrite = false;
      this.seamMat.opacity = 0.28;
      this.ptMat.uniforms.uOpacity.value = 1.0;
      this.ptMat.uniforms.uSizeScale.value = 1.24 * this.state.particleScale;
    } else if (mode === 'solid') {
      this.solidMat.opacity = 0.94;
      this.solidMat.depthWrite = true;
      this.seamMat.opacity = 0.34;
      this.ptMat.uniforms.uOpacity.value = 0.22;
      this.ptMat.uniforms.uSizeScale.value = 0.72 * this.state.particleScale;
    } else {
      // Default 'hybrid': architectural translucent cutaway + luminous LiDAR point cloud + visible steel rails
      this.solidMat.opacity = 0.34;
      this.solidMat.depthWrite = false;
      this.seamMat.opacity = 0.24;
      this.ptMat.uniforms.uOpacity.value = 0.96;
      this.ptMat.uniforms.uSizeScale.value = 1.15 * this.state.particleScale;
    }
  }

  setParticleScale(scale) {
    this.state.particleScale = scale;
    this.setMode(this.state.mode);
  }

  setScanEnabled(enabled) {
    this.state.scanEnabled = enabled;
    this.scanRing.visible = enabled;
    this.ptMat.uniforms.uScanActive.value = enabled ? 1.0 : 0.0;
  }

  setShowCvBoxes(show) {
    this.state.showCvBoxes = show;
    this.hudContainer.classList.toggle('is-hidden', !show);
  }

  setFilterGrade(grade) {
    this.state.filterGrade = grade;
    this._refreshColors();
  }

  setAnomalyRings(ringIdList = []) {
    this.state.anomalyRings = new Set(ringIdList);
    this._refreshColors();
    // Update OpenCV boxes for R112/R116 anomaly state
    for (const target of this.cvTargets) {
      const el = this.cvDomMap.get(target.id);
      if (!el) continue;
      if (this.state.anomalyRings.has(target.ringId)) {
        el.dataset.severity = 'anomaly';
        el.querySelector('.cv-tag-name').textContent = 'E-401 偏差';
        el.querySelector('.cv-sub').textContent = '第1轮误判 4级 · 基准应为 5级';
      } else {
        el.dataset.severity = target.severity;
        el.querySelector('.cv-tag-name').textContent = target.label;
        el.querySelector('.cv-sub').textContent = target.sub;
      }
    }
  }

  _refreshColors() {
    const color = new THREE.Color();
    const ptColorAttr = this.ptGeo.getAttribute('aColor');
    const ptArr = ptColorAttr.array;

    for (const meta of this.instanceMeta) {
      const matches =
        this.state.filterGrade === 'all' ||
        (this.state.filterGrade === '5' && meta.grade === 5) ||
        (this.state.filterGrade === 'redline' && (meta.redline || meta.ringId === 152));

      if (this.state.anomalyRings.has(meta.ringId)) {
        color.setHex(0x8a4a24);
      } else if (!matches) {
        color.setHex(0x141922);
      } else {
        color.setHex(GRADE_SOLID_HEX[meta.grade] || GRADE_SOLID_HEX[1]);
      }
      this.segmentMesh.setColorAt(meta.idx, color);
    }
    this.segmentMesh.instanceColor.needsUpdate = true;

    for (let i = 0; i < this.ptRingIds.length; i++) {
      const rid = this.ptRingIds[i];
      const rInfo = this.ringMap.get(rid);
      const matches =
        this.state.filterGrade === 'all' ||
        (this.state.filterGrade === '5' && rInfo && rInfo.thir === 5) ||
        (this.state.filterGrade === 'redline' && (rid === 152 || (rInfo && rInfo.redline)));

      if (this.state.anomalyRings.has(rid)) {
        ptArr[i * 3] = 0.96;
        ptArr[i * 3 + 1] = 0.56;
        ptArr[i * 3 + 2] = 0.24;
      } else if (!matches) {
        ptArr[i * 3] = this.ptBaseColors[i * 3] * 0.18;
        ptArr[i * 3 + 1] = this.ptBaseColors[i * 3 + 1] * 0.18;
        ptArr[i * 3 + 2] = this.ptBaseColors[i * 3 + 2] * 0.18;
      } else {
        ptArr[i * 3] = this.ptBaseColors[i * 3];
        ptArr[i * 3 + 1] = this.ptBaseColors[i * 3 + 1];
        ptArr[i * 3 + 2] = this.ptBaseColors[i * 3 + 2];
      }
    }
    ptColorAttr.needsUpdate = true;
  }

  focusRing(ringId, instant = false) {
    if (!this.ringMap.has(ringId)) return;
    this.state.selectedRingId = ringId;
    const z = this.ringZ(ringId);
    this.selectionGroup.position.z = z;

    for (const [id, el] of this.cvDomMap.entries()) {
      el.dataset.selected = Number(el.dataset.ringId) === ringId ? 'true' : 'false';
    }

    const pos = new THREE.Vector3(12.2, 3.8, z + 10.5);
    const target = new THREE.Vector3(-0.6, 0.15, z - 0.8);
    this._moveCamera(pos, target, instant ? 0 : 520);
  }

  resetCamera() {
    this.setEntryView(this.state.isEntry, false);
  }

  _moveCamera(endPos, endTarget, durationMs) {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (durationMs <= 0 || reduced) {
      this.camera.position.copy(endPos);
      this.controls.target.copy(endTarget);
      this.controls.update();
      this.orbitAnim = null;
      return;
    }
    this.orbitAnim = {
      startTime: performance.now(),
      duration: durationMs,
      startPos: this.camera.position.clone(),
      endPos: endPos.clone(),
      startTarget: this.controls.target.clone(),
      endTarget: endTarget.clone(),
    };
  }

  _projectCvHud() {
    if (!this.state.showCvBoxes) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const v = new THREE.Vector3();
    const rightBound = this.state.isEntry
      ? w - 196
      : document.body.classList.contains('inspector-collapsed')
      ? w - 196
      : w - 536;
    const leftBound = this.state.isEntry ? Math.min(w * 0.34, 490) : 78;
    const placedRects = [];

    for (const target of this.cvTargets) {
      const el = this.cvDomMap.get(target.id);
      if (!el) continue;

      const ringInfo = this.ringMap.get(target.ringId);
      const visibleByFilter =
        this.state.filterGrade === 'all' ||
        (this.state.filterGrade === '5' && ringInfo && ringInfo.thir === 5) ||
        (this.state.filterGrade === 'redline' && target.ringId === 152);

      // Entry View shows 3 well-spaced iconic defects (R112, R126, R144); Workbench shows 4 (R112, R126, R144, R152) unless E-401 anomaly highlights R116
      const isAnomalyR116 = target.ringId === 116 && this.state.anomalyRings.has(116);
      const visibleInStage = this.state.isEntry
        ? [112, 126, 144].includes(target.ringId)
        : [112, 126, 144, 152].includes(target.ringId) || isAnomalyR116;

      if (!visibleByFilter || !visibleInStage) {
        el.style.display = 'none';
        continue;
      }

      const z = this.ringZ(target.ringId);
      const wx = Math.cos(target.angle) * (R_OUT + 0.08);
      const wy = Math.sin(target.angle) * (R_OUT + 0.08);

      v.set(wx, wy, z);
      const dist = this.camera.position.distanceTo(v);
      v.project(this.camera);

      if (v.z > 1 || v.z < -1) {
        el.style.display = 'none';
        continue;
      }

      const sx = (v.x * 0.5 + 0.5) * w;
      const sy = (-v.y * 0.5 + 0.5) * h;

      const scale = THREE.MathUtils.clamp(28 / Math.max(10, dist), 0.72, 1.32);
      const bw = Math.round(74 * target.boxW * scale * 0.68);
      const bh = Math.round(54 * target.boxH * scale * 0.68);
      let left = Math.round(sx - bw / 2);
      let top = Math.round(sy - bh / 2);

      if (left < leftBound || left > rightBound || top < 96 || top + bh > h - 108) {
        el.style.display = 'none';
        continue;
      }

      // Screen-space collision guard (including top tag height ~28px & bottom sub ~22px & tag width ~185px)
      const cand = { l: left, t: top - 28, r: left + Math.max(bw, 188), b: top + bh + 22 };
      const overlaps = placedRects.some(
        (p) => !(cand.r + 10 < p.l || cand.l > p.r + 10 || cand.b + 8 < p.t || cand.t > p.b + 8)
      );
      if (overlaps) {
        el.style.display = 'none';
        continue;
      }
      placedRects.push(cand);

      el.style.display = 'block';
      el.style.width = `${bw}px`;
      el.style.height = `${bh}px`;
      el.style.transform = `translate3d(${left}px, ${top}px, 0)`;
    }
  }

  _animate() {
    if (this.destroyed) return;
    requestAnimationFrame(() => this._animate());

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const now = performance.now();

    // Smooth interruptible orbit transition
    if (this.orbitAnim) {
      const t = Math.min(1, (now - this.orbitAnim.startTime) / this.orbitAnim.duration);
      // Cubic ease-out
      const ease = 1 - Math.pow(1 - t, 3);
      this.camera.position.lerpVectors(this.orbitAnim.startPos, this.orbitAnim.endPos, ease);
      this.controls.target.lerpVectors(this.orbitAnim.startTarget, this.orbitAnim.endTarget, ease);
      if (t >= 1) this.orbitAnim = null;
    }

    // Subtle alive Entry drift (gentle, bounded, stops in reduced motion)
    if (this.state.isEntry && !this.orbitAnim && this.state.scanEnabled) {
      const t = now * 0.00028;
      this.camera.position.y = 4.9 + Math.sin(t) * 0.22;
    }

    // Longitudinal LiDAR laser cross-section sweep
    if (this.state.scanEnabled) {
      this.scanZ -= dt * 11.5;
      if (this.scanZ < -50) this.scanZ = 50;
      this.ptMat.uniforms.uScanZ.value = this.scanZ;
      this.scanRing.position.z = this.scanZ;
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this._projectCvHud();
  }

  dispose() {
    this.destroyed = true;
    window.removeEventListener('resize', this._onResize);
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    this.canvas.removeEventListener('click', this._onClick);
    this.controls.dispose();
    this.renderer.dispose();
  }
}

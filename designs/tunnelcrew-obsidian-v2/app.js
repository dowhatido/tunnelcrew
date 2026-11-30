import { RINGS_81 } from './data-81.js';
import { TunnelLiDAREngine, DEFAULT_CV_TARGETS } from './tunnel-lidar-3d.js?v=2.0.1';

const PHOTO_ITEMS = [
  {
    id: 'P06',
    ringId: 144,
    blockId: 'F',
    title: '低照度拱顶渗漏水（无标尺）',
    src: './assets/p06_leakage.png',
    tag: 'LEAKAGE 0.62',
    sub: '缺少物理标定比例尺 · 强制人工复核',
    severity: 'amber',
    confidence: '62%',
    needsConfirm: true,
    status: 'pending',
    box: { x: 24, y: 18, w: 50, h: 56 },
    measure: '像素区域 18.4% · 物理面积待标定',
  },
  {
    id: 'P01',
    ringId: 112,
    blockId: 'L1',
    title: '管片横向贯穿裂缝（巡检扫描）',
    src: './assets/p01_crack.png',
    tag: 'CRACK 0.96',
    sub: '最大缝宽 2.10 mm · 5 级危重',
    severity: 'critical',
    confidence: '96%',
    needsConfirm: false,
    status: 'confirmed',
    box: { x: 18, y: 34, w: 64, h: 28 },
    measure: '比例尺 0.20 mm/px · 缝宽 2.10 mm',
  },
  {
    id: 'P07',
    ringId: 152,
    blockId: 'F',
    title: '混凝土剥落露筋（5.0.12 红线）',
    src: './assets/p07_spalling.jpg',
    tag: '5.0.12 RL-3 · 0.93',
    sub: '触发安全红线 · 强制 4 级以上管控',
    severity: 'critical',
    confidence: '93%',
    needsConfirm: true,
    status: 'pending',
    box: { x: 20, y: 20, w: 58, h: 58 },
    measure: '剥落直径 160 mm · 深度 55 mm',
  },
  {
    id: 'P08',
    ringId: 158,
    blockId: 'B3',
    title: '渗水伴生泛碱析钙结晶',
    src: './assets/p08_leaching.png',
    tag: 'LEACH 0.88',
    sub: '位于 110~160 环 5 级大修段',
    severity: 'critical',
    confidence: '88%',
    needsConfirm: false,
    status: 'confirmed',
    box: { x: 26, y: 22, w: 46, h: 54 },
    measure: '比例尺 0.25 mm/px · 覆盖 0.42 m²',
  },
];

const GRADE_HEX = {
  1: '#3E9B76',
  2: '#3D8FA6',
  3: '#D4963A',
  4: '#DF6B3B',
  5: '#E5484D',
};

const SEG_ORDER = ['F', 'L1', 'L2', 'B1', 'B2', 'B3'];

const appState = {
  isEntry: true,
  viewMode: 'hybrid', // 'hybrid' | 'particle' | 'solid' | 'unfold2d'
  inspectorTab: 'timeline', // 'timeline' | 'vision' | 'trace'
  drawerOpen: false,
  drawerSection: 'datasets', // 'datasets' | 'photos' | 'history'
  inspectorCollapsed: false,
  selectedRingId: 112,
  selectedPhotoId: 'P06',
  showPhotoOverlay: true,
  filterGrade: 'all',
  showCvBoxes: true,
  datasetId: 'case1_cecs81',
  replaying: false,
  hitlState: { P06: 'pending', P07: 'pending' },
};

const ringById = new Map(RINGS_81.map((r) => [r.ring_id, r]));

// Modern Web Guidance: discrete display transition & top-layer exit helper
let supportsDisplayTransitionCache;
function canTransitionDisplay() {
  if (supportsDisplayTransitionCache !== undefined) return supportsDisplayTransitionCache;
  if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = 'none';
  supportsDisplayTransitionCache = getComputedStyle(probe).display === 'block';
  probe.remove();
  return supportsDisplayTransitionCache;
}

function supportsTopLayerExit() {
  return window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay();
}

async function closeTopLayer(dialogEl) {
  if (!dialogEl.open) return;
  if (!supportsTopLayerExit()) {
    dialogEl.setAttribute('data-closing', '');
    const anims = dialogEl.getAnimations({ subtree: true });
    if (anims.length > 0) {
      await Promise.race([
        Promise.allSettled(anims.map((a) => a.finished)),
        new Promise((r) => setTimeout(r, 400)),
      ]);
    }
    if (!dialogEl.hasAttribute('data-closing')) return;
    dialogEl.removeAttribute('data-closing');
  }
  dialogEl.close();
}

function setupNativeDialog(dialogEl) {
  dialogEl.addEventListener('cancel', (ev) => {
    ev.preventDefault();
    closeTopLayer(dialogEl);
  });
  // Fallback light-dismiss when `closedby="any"` is unsupported (modern-web-guidance/dialog)
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const isOutside = (e) => {
      const r = dialogEl.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    dialogEl.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutside(e);
    });
    dialogEl.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutside(e)) closeTopLayer(dialogEl);
    });
  }
}

// Sliding pill indicator helper (adapted from ui_layouts `tabs`)
function syncSegIndicator(container) {
  const indicator = container.querySelector('.seg-indicator');
  const active = container.querySelector('.seg-btn[aria-pressed="true"]');
  if (!indicator || !active) return;
  indicator.style.width = `${active.offsetWidth}px`;
  indicator.style.transform = `translateX(${active.offsetLeft - 3}px)`;
}

function attachSpotlightListeners(rootEl) {
  rootEl.querySelectorAll('.hl-row').forEach((row) => {
    row.addEventListener('pointermove', (e) => {
      const r = row.getBoundingClientRect();
      row.style.setProperty('--mx', `${e.clientX - r.left}px`);
      row.style.setProperty('--my', `${e.clientY - r.top}px`);
    });
  });
}

// Initialize 3D Engine
const engine = new TunnelLiDAREngine({
  canvas: document.getElementById('webgl-canvas'),
  hudContainer: document.getElementById('opencv-hud-layer'),
  rings: RINGS_81,
  onSelectRing: (ringId) => {
    selectRing(ringId, false);
  },
  onSelectCvBox: (target) => {
    if (appState.isEntry) {
      enterWorkbench(false);
    }
    appState.selectedRingId = target.ringId;
    if (target.photoId) {
      appState.selectedPhotoId = target.photoId;
    }
    setInspectorCollapsed(false);
    setInspectorTab(target.severity === 'amber' ? 'vision' : 'trace');
    renderRingBoundPanels();
  },
});

// UI DOM References
const entryOverlay = document.getElementById('entry-overlay');
const workbenchChrome = document.getElementById('workbench-chrome');
const unfoldLayer = document.getElementById('unfold-2d-layer');
const unfoldSvg = document.getElementById('unfold-svg');
const unfoldCountBadge = document.getElementById('unfold-count-badge');
const viewSegGroup = document.getElementById('view-seg-group');
const inspectorSegGroup = document.getElementById('inspector-seg-group');
const drawerEl = document.getElementById('left-motion-drawer');
const drawerBackdrop = document.getElementById('drawer-backdrop');
const diffDialog = document.getElementById('diff-dialog');
const providerDialog = document.getElementById('provider-dialog');

setupNativeDialog(diffDialog);
setupNativeDialog(providerDialog);

function enterWorkbench(withReplay = false) {
  appState.isEntry = false;
  entryOverlay.classList.add('is-exiting');
  setTimeout(() => {
    entryOverlay.hidden = true;
    entryOverlay.classList.remove('is-exiting');
  }, 240);
  workbenchChrome.hidden = false;
  engine.setEntryView(false, false);
  requestAnimationFrame(() => {
    syncSegIndicator(viewSegGroup);
    syncSegIndicator(inspectorSegGroup);
  });
  if (withReplay) {
    runSelfHealDemo();
  }
}

function backToEntry() {
  appState.isEntry = true;
  setDrawerOpen(false);
  unfoldLayer.hidden = true;
  workbenchChrome.hidden = true;
  entryOverlay.hidden = false;
  engine.setShowCvBoxes(appState.showCvBoxes);
  engine.setEntryView(true, false);
}

function setViewMode(mode) {
  appState.viewMode = mode;
  viewSegGroup.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.setAttribute('aria-pressed', btn.dataset.mode === mode ? 'true' : 'false');
  });
  syncSegIndicator(viewSegGroup);

  if (mode === 'unfold2d') {
    unfoldLayer.hidden = false;
    engine.setShowCvBoxes(false);
    renderUnfold2D();
  } else {
    unfoldLayer.hidden = true;
    engine.setMode(mode);
    engine.setShowCvBoxes(appState.showCvBoxes);
  }
}

function setInspectorTab(tab) {
  appState.inspectorTab = tab;
  inspectorSegGroup.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.setAttribute('aria-pressed', btn.dataset.tab === tab ? 'true' : 'false');
  });
  syncSegIndicator(inspectorSegGroup);
  document.getElementById('panel-timeline').hidden = tab !== 'timeline';
  document.getElementById('panel-vision').hidden = tab !== 'vision';
  document.getElementById('panel-trace').hidden = tab !== 'trace';
}

function setInspectorCollapsed(collapsed) {
  appState.inspectorCollapsed = collapsed;
  document.body.classList.toggle('inspector-collapsed', collapsed);
  if (!collapsed) {
    requestAnimationFrame(() => syncSegIndicator(inspectorSegGroup));
  }
}

function setDrawerOpen(open, section = null) {
  if (section) appState.drawerSection = section;
  appState.drawerOpen = open;
  drawerEl.classList.toggle('is-open', open);
  drawerBackdrop.classList.toggle('is-open', open);
  document.querySelectorAll('.left-rail .rail-btn[data-drawer]').forEach((btn) => {
    btn.setAttribute('aria-expanded', open && btn.dataset.drawer === appState.drawerSection ? 'true' : 'false');
  });
  if (open) {
    document.querySelectorAll('[data-drawer-pane]').forEach((pane) => {
      pane.hidden = pane.dataset.drawerPane !== appState.drawerSection;
    });
    const titles = {
      datasets: '检测算例与台账',
      photos: '病害实拍影像库（P01–P09）',
      history: '历史运行归档与一致性对比',
    };
    document.getElementById('drawer-title-text').textContent = titles[appState.drawerSection] || '数据与归档';
  }
}

function setFilterGrade(grade) {
  appState.filterGrade = grade;
  document.querySelectorAll('.dock-filters .filter-chip').forEach((chip) => {
    chip.setAttribute('aria-pressed', chip.dataset.grade === grade ? 'true' : 'false');
  });
  engine.setFilterGrade(grade);
  if (appState.viewMode === 'unfold2d') {
    renderUnfold2D();
  }
}

function selectRing(ringId, moveCamera = true) {
  if (!ringById.has(ringId)) return;
  appState.selectedRingId = ringId;
  const matchedPhoto = PHOTO_ITEMS.find((p) => p.ringId === ringId);
  if (matchedPhoto) appState.selectedPhotoId = matchedPhoto.id;
  if (moveCamera) engine.focusRing(ringId);
  document.getElementById('ring-jump-input').value = String(ringId);
  renderRingBoundPanels();
  if (appState.viewMode === 'unfold2d') renderUnfold2D();
}

function renderRingBoundPanels() {
  const ring = ringById.get(appState.selectedRingId) || RINGS_81[12];
  // Update Trace Tab
  document.getElementById('trace-ring-badge').textContent = `第 ${ring.ring_id} 环 · ${ring.thir} 级`;
  document.getElementById('trace-ring-badge').style.color = GRADE_HEX[ring.thir];
  document.getElementById('trace-formula-val').textContent = ring.formula;
  const defectListEl = document.getElementById('trace-defects-list');
  if (ring.defects.length === 0) {
    defectListEl.innerHTML = `<div class="hl-text">该环结构状态良好，未检出显著病害记录。</div>`;
  } else {
    defectListEl.innerHTML = ring.defects
      .slice(0, 4)
      .map(
        (d) => `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 0;border-bottom:1px solid rgba(255,255,255,0.05);font-size:12px;">
          <span style="color:var(--ink-primary);"><span class="mono" style="color:#93c5fd;">${d.block_id}</span> · ${d.detail}</span>
          <span class="mono" style="color:${GRADE_HEX[d.grade]};font-weight:600;flex-shrink:0;">${d.grade} 级</span>
        </div>`
      )
      .join('');
  }

  // Update Vision Tab
  const photo = PHOTO_ITEMS.find((p) => p.id === appState.selectedPhotoId) || PHOTO_ITEMS[0];
  document.getElementById('vision-photo-title').textContent = `${photo.id} · 第 ${photo.ringId} 环 ${photo.blockId} 块`;
  document.getElementById('vision-photo-sub').textContent = photo.title;
  document.getElementById('vision-main-img').src = photo.src;
  document.getElementById('vision-measure-text').textContent = photo.measure;

  // Render crisp OpenCV SVG bounding box on the photo viewport
  const svgOverlay = document.getElementById('vision-cv-svg');
  const strokeCol = photo.severity === 'amber' ? '#f0b04c' : '#ff575f';
  const fillCol = photo.severity === 'amber' ? 'rgba(212,150,58,0.14)' : 'rgba(229,72,77,0.14)';
  const { x, y, w, h } = photo.box;
  svgOverlay.innerHTML = `
    <rect x="${x}%" y="${y}%" width="${w}%" height="${h}%" fill="${fillCol}" stroke="${strokeCol}" stroke-width="1.2" stroke-dasharray="${photo.severity === 'amber' ? '5 3' : 'none'}" />
    <path d="M ${x * 4} ${y * 2.5 + 16} V ${y * 2.5} H ${x * 4 + 16}" fill="none" stroke="${strokeCol}" stroke-width="2.4" />
    <path d="M ${(x + w) * 4 - 16} ${y * 2.5} H ${(x + w) * 4} V ${y * 2.5 + 16}" fill="none" stroke="${strokeCol}" stroke-width="2.4" />
    <path d="M ${x * 4} ${(y + h) * 2.5 - 16} V ${(y + h) * 2.5} H ${x * 4 + 16}" fill="none" stroke="${strokeCol}" stroke-width="2.4" />
    <path d="M ${(x + w) * 4 - 16} ${(y + h) * 2.5} H ${(x + w) * 4} V ${(y + h) * 2.5 - 16}" fill="none" stroke="${strokeCol}" stroke-width="2.4" />
    <rect x="${x * 4}" y="${Math.max(4, y * 2.5 - 22)}" width="154" height="19" rx="3" fill="rgba(10,13,19,0.90)" stroke="${strokeCol}" stroke-width="1" />
    <text x="${x * 4 + 7}" y="${Math.max(17, y * 2.5 - 9)}" fill="#f8fafc" font-size="10.5" font-family="ui-monospace, monospace" font-weight="600">${photo.tag}</text>
  `;

  // HITL status card
  const hitlCard = document.getElementById('hitl-action-row');
  const st = appState.hitlState[photo.id] || (photo.needsConfirm ? 'pending' : 'confirmed');
  const badgeEl = document.getElementById('hitl-status-badge');
  if (st === 'pending') {
    badgeEl.textContent = '需人工复核';
    badgeEl.className = 'round-pill is-err';
    hitlCard.hidden = false;
  } else if (st === 'confirmed') {
    badgeEl.textContent = '已复核入库';
    badgeEl.className = 'round-pill is-ok';
    hitlCard.hidden = true;
  } else {
    badgeEl.textContent = '已驳回排除';
    badgeEl.className = 'round-pill';
    hitlCard.hidden = true;
  }

  document.querySelectorAll('.photo-thumb').forEach((btn) => {
    btn.setAttribute('aria-pressed', btn.dataset.photoId === photo.id ? 'true' : 'false');
  });
}

function renderUnfold2D() {
  const filteredRings = RINGS_81.filter((r) => {
    if (appState.filterGrade === '5') return r.thir === 5;
    if (appState.filterGrade === 'redline') return r.redline || r.ring_id === 152;
    return true;
  });

  unfoldCountBadge.textContent = `显示 ${filteredRings.length} / ${RINGS_81.length} 环`;

  const cellW = 11;
  const cellH = 26;
  const gapX = 1.5;
  const gapY = 4;
  const padL = 44;
  const padT = 26;
  const svgW = Math.max(680, padL + filteredRings.length * (cellW + gapX) + 24);
  const svgH = padT + SEG_ORDER.length * (cellH + gapY) + 34;

  unfoldSvg.setAttribute('viewBox', `0 0 ${svgW} ${svgH}`);
  unfoldSvg.style.width = `${svgW}px`;
  unfoldSvg.style.height = `${svgH}px`;

  let html = '';
  // Segment row headers
  SEG_ORDER.forEach((seg, sIdx) => {
    const y = padT + sIdx * (cellH + gapY) + 17;
    html += `<text x="10" y="${y}" fill="#98a4b5" font-size="11" font-family="ui-monospace, monospace" font-weight="600">${seg}</text>`;
  });

  // Ring columns & cells
  filteredRings.forEach((r, idx) => {
    const x = padL + idx * (cellW + gapX);
    const isSel = r.ring_id === appState.selectedRingId;
    if (idx % 5 === 0 || isSel || filteredRings.length <= 20) {
      html += `<text x="${x + cellW / 2}" y="15" text-anchor="middle" fill="${isSel ? '#60a5fa' : '#627084'}" font-size="9.5" font-family="ui-monospace, monospace">${r.ring_id}</text>`;
    }

    const defectByBlock = new Map();
    for (const d of r.defects) {
      const prev = defectByBlock.get(d.block_id) || 1;
      if (d.grade > prev) defectByBlock.set(d.block_id, d.grade);
    }

    SEG_ORDER.forEach((seg, sIdx) => {
      const y = padT + sIdx * (cellH + gapY);
      const blkGrade = defectByBlock.get(seg) || (r.thir >= 4 && sIdx === 0 ? r.thir : 1);
      const fill = defectByBlock.has(seg) ? GRADE_HEX[blkGrade] : r.thir === 5 ? 'rgba(229,72,77,0.22)' : 'rgba(148,163,184,0.12)';
      const stroke = isSel ? '#60a5fa' : 'rgba(255,255,255,0.06)';
      const strokeW = isSel ? 1.4 : 0.6;
      html += `<rect class="unfold-cell" data-ring="${r.ring_id}" x="${x}" y="${y}" width="${cellW}" height="${cellH}" rx="2" fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}"><title>第 ${r.ring_id} 环 ${seg} 块 · THIR ${r.thir} 级</title></rect>`;
    });
  });

  // 5.0.9 countermeasure footer note inside SVG
  html += `<text x="${padL}" y="${svgH - 10}" fill="#627084" font-size="10.5" font-family="system-ui, sans-serif">5.0.9 对策区段：100~109 环（3 级） · 110~160 环（5 级大修段） · 161~180 环（3 级）</text>`;
  unfoldSvg.innerHTML = html;

  unfoldSvg.querySelectorAll('.unfold-cell').forEach((cell) => {
    cell.addEventListener('click', () => {
      const rid = Number(cell.dataset.ring);
      selectRing(rid, true);
      setInspectorCollapsed(false);
      setInspectorTab('trace');
    });
  });
}

function runSelfHealDemo() {
  if (appState.replaying) return;
  appState.replaying = true;
  if (appState.viewMode === 'unfold2d') setViewMode('hybrid');
  setInspectorCollapsed(false);
  setInspectorTab('timeline');

  const statusText = document.getElementById('status-pill-text');
  const statusDot = document.getElementById('status-pill-dot');
  statusText.textContent = '第 1 轮 · 检出 E-401 偏差';
  statusDot.style.background = '#df6b3b';

  engine.setAnomalyRings([112, 116]);
  engine.focusRing(112);

  setTimeout(() => {
    statusText.textContent = '第 2 轮 · 编程智能体重写自愈';
    statusDot.style.background = '#3b82f6';
  }, 1500);

  setTimeout(() => {
    engine.setAnomalyRings([]);
    statusText.textContent = '已验算交付 · 零偏差';
    statusDot.style.background = '#3e9b76';
    appState.replaying = false;
  }, 2900);
}

// Wire all UI events
document.getElementById('btn-enter-workbench').addEventListener('click', () => enterWorkbench(false));
document.getElementById('btn-enter-replay').addEventListener('click', () => enterWorkbench(true));
document.getElementById('btn-brand-home').addEventListener('click', () => backToEntry());

viewSegGroup.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => setViewMode(btn.dataset.mode));
});

inspectorSegGroup.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => setInspectorTab(btn.dataset.tab));
});

document.getElementById('btn-toggle-cv').addEventListener('click', (ev) => {
  appState.showCvBoxes = !appState.showCvBoxes;
  ev.currentTarget.setAttribute('aria-pressed', appState.showCvBoxes ? 'true' : 'false');
  if (appState.viewMode !== 'unfold2d') {
    engine.setShowCvBoxes(appState.showCvBoxes);
  }
});

document.getElementById('btn-collapse-inspector').addEventListener('click', () => setInspectorCollapsed(true));
document.getElementById('btn-expand-inspector').addEventListener('click', () => setInspectorCollapsed(false));

document.getElementById('btn-context-drawer').addEventListener('click', () => setDrawerOpen(!appState.drawerOpen, 'datasets'));
document.getElementById('btn-close-drawer').addEventListener('click', () => setDrawerOpen(false));
drawerBackdrop.addEventListener('click', () => setDrawerOpen(false));

document.querySelectorAll('.left-rail .rail-btn[data-drawer]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const sec = btn.dataset.drawer;
    if (appState.drawerOpen && appState.drawerSection === sec) {
      setDrawerOpen(false);
    } else {
      setDrawerOpen(true, sec);
    }
  });
});

document.getElementById('btn-reset-cam').addEventListener('click', () => engine.resetCamera());
document.getElementById('btn-replay-run').addEventListener('click', () => runSelfHealDemo());
document.getElementById('btn-start-run').addEventListener('click', () => runSelfHealDemo());

document.querySelectorAll('.dock-filters .filter-chip').forEach((chip) => {
  chip.addEventListener('click', () => setFilterGrade(chip.dataset.grade));
});

document.querySelectorAll('.dock-metric').forEach((btn) => {
  btn.addEventListener('click', () => {
    const targetRing = Number(btn.dataset.focusRing || 112);
    selectRing(targetRing, true);
    setInspectorCollapsed(false);
    setInspectorTab('trace');
  });
});

document.getElementById('ring-jump-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const val = Number(document.getElementById('ring-jump-input').value);
  if (ringById.has(val)) {
    selectRing(val, true);
    setInspectorCollapsed(false);
    setInspectorTab('trace');
  }
});

document.querySelectorAll('[data-open-diff]').forEach((btn) => {
  btn.addEventListener('click', () => diffDialog.showModal());
});

document.querySelectorAll('[data-open-provider]').forEach((btn) => {
  btn.addEventListener('click', () => providerDialog.showModal());
});

document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const dlg = btn.closest('dialog');
    if (dlg) closeTopLayer(dlg);
  });
});

document.querySelectorAll('[data-jump-ring]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const rid = Number(btn.dataset.jumpRing);
    if (appState.viewMode === 'unfold2d') setViewMode('hybrid');
    selectRing(rid, true);
  });
});

// Vision photo switching & OpenCV toggle
document.querySelectorAll('.photo-thumb').forEach((btn) => {
  btn.addEventListener('click', () => {
    const pid = btn.dataset.photoId;
    appState.selectedPhotoId = pid;
    const item = PHOTO_ITEMS.find((p) => p.id === pid);
    if (item) {
      appState.selectedRingId = item.ringId;
      engine.focusRing(item.ringId);
    }
    renderRingBoundPanels();
  });
});

document.getElementById('btn-photo-raw').addEventListener('click', () => {
  appState.showPhotoOverlay = false;
  document.getElementById('vision-cv-svg').classList.add('is-raw');
  document.getElementById('btn-photo-raw').classList.add('is-accent');
  document.getElementById('btn-photo-cv').classList.remove('is-accent');
});

document.getElementById('btn-photo-cv').addEventListener('click', () => {
  appState.showPhotoOverlay = true;
  document.getElementById('vision-cv-svg').classList.remove('is-raw');
  document.getElementById('btn-photo-cv').classList.add('is-accent');
  document.getElementById('btn-photo-raw').classList.remove('is-accent');
});

document.getElementById('btn-hitl-confirm').addEventListener('click', () => {
  appState.hitlState[appState.selectedPhotoId] = 'confirmed';
  renderRingBoundPanels();
});

document.getElementById('btn-hitl-reject').addEventListener('click', () => {
  appState.hitlState[appState.selectedPhotoId] = 'rejected';
  renderRingBoundPanels();
});

// Drawer dataset switching
document.querySelectorAll('.drawer-item[data-dataset]').forEach((item) => {
  item.addEventListener('click', () => {
    document.querySelectorAll('.drawer-item[data-dataset]').forEach((el) => el.classList.remove('is-selected'));
    item.classList.add('is-selected');
    document.getElementById('context-dataset-name').textContent = item.dataset.label;
    setDrawerOpen(false);
  });
});

document.querySelectorAll('.drawer-item[data-drawer-photo]').forEach((item) => {
  item.addEventListener('click', () => {
    const pid = item.dataset.drawerPhoto;
    appState.selectedPhotoId = pid;
    const p = PHOTO_ITEMS.find((x) => x.id === pid);
    if (p) {
      appState.selectedRingId = p.ringId;
      engine.focusRing(p.ringId);
    }
    setDrawerOpen(false);
    setInspectorCollapsed(false);
    setInspectorTab('vision');
    renderRingBoundPanels();
  });
});

// baoyu-design In-Page Tweaks panel
const tweaksPanel = document.getElementById('tweaks-panel');
document.getElementById('btn-tweaks-toggle').addEventListener('click', (e) => {
  const next = tweaksPanel.hidden;
  tweaksPanel.hidden = !next;
  e.currentTarget.setAttribute('aria-expanded', next ? 'true' : 'false');
});

document.getElementById('tweak-stage-btn').addEventListener('click', () => {
  if (appState.isEntry) enterWorkbench(false);
  else backToEntry();
});

document.getElementById('tweak-scan-check').addEventListener('change', (e) => {
  engine.setScanEnabled(e.target.checked);
});

document.getElementById('tweak-cv-check').addEventListener('change', (e) => {
  appState.showCvBoxes = e.target.checked;
  document.getElementById('btn-toggle-cv').setAttribute('aria-pressed', appState.showCvBoxes ? 'true' : 'false');
  if (appState.viewMode !== 'unfold2d') engine.setShowCvBoxes(appState.showCvBoxes);
});

document.getElementById('tweak-particle-range').addEventListener('input', (e) => {
  engine.setParticleScale(Number(e.target.value));
});

// Esc closes drawer cleanly
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && appState.drawerOpen) {
    setDrawerOpen(false);
  }
});

window.addEventListener('resize', () => {
  if (!appState.isEntry) {
    syncSegIndicator(viewSegGroup);
    syncSegIndicator(inspectorSegGroup);
  }
});

// Initial render
attachSpotlightListeners(document.getElementById('right-inspector'));
renderRingBoundPanels();
window.__tunnelProto = { enterWorkbench, backToEntry, setViewMode, setInspectorTab, setDrawerOpen, setFilterGrade, selectRing, runSelfHealDemo, diffDialog, providerDialog };

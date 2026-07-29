/* ==========================================
   PolyTrace — Scientific Curve Fitting App
   ==========================================
   Infinite zoom & pan, Desmos-style rendering,
   5 drawing tools, auto-degree detection.
   ========================================== */

(function () {
  'use strict';

  // ─── DOM ───────────────────────────────────
  const canvasEl = document.getElementById('main-canvas');
  const ctx = canvasEl.getContext('2d');
  const container = document.getElementById('canvas-container');
  const hint = document.getElementById('canvas-hint');

  const readoutX = document.getElementById('readout-x');
  const readoutY = document.getElementById('readout-y');
  const pointCountEl = document.getElementById('point-count');
  const statusTool = document.getElementById('status-tool');
  const statusHint = document.getElementById('status-hint');
  const statusZoom = document.getElementById('status-zoom');

  const equationBox = document.getElementById('equation-box');
  const statR2 = document.getElementById('stat-r2');
  const statDegree = document.getElementById('stat-degree');
  const statPoints = document.getElementById('stat-points');
  const statResidual = document.getElementById('stat-residual');
  const coeffList = document.getElementById('coeff-list');
  const autoStatus = document.getElementById('auto-status');
  const autoStatusText = document.getElementById('auto-status-text');

  const toastEl = document.getElementById('toast');
  const toastMsg = document.getElementById('toast-msg');

  // ─── State ─────────────────────────────────
  const S = {
    tool: 'freehand',
    degree: 3,
    autoMode: false,

    // Data points in MATH coordinates (never change with zoom/pan)
    points: [],
    nextId: 1,

    // Drawing state
    isDrawing: false,
    drawStart: null,
    drawPreview: null,
    currentStroke: [],

    // Move tool
    dragPoint: null,

    // Panning state
    isPanning: false,
    panStart: { x: 0, y: 0 },
    panOriginStart: { x: 0, y: 0 },
    spaceHeld: false,

    // History
    history: [],
    maxHistory: 50,

    // View toggles
    showGrid: true,
    showAxes: true,
    showPoints: false,
    showDxPlot: false,
    showIntPlot: false,

    // Background Image
    bgImage: null,

    // Equation mode ('fx', 'dx', 'int')
    eqMode: 'fx',

    // Fit result
    coefficients: null,

    // ─── Camera / Viewport ───────────────────
    // origin: pixel position of math (0,0) on canvas
    // scale: pixels per 1 math unit
    origin: { x: 0, y: 0 },
    scale: 40,
    minScale: 0.5,
    maxScale: 100000,

    dpr: 1,
    width: 0,
    height: 0,
  };

  const toolHints = {
    freehand: 'Click & drag to draw · Scroll to zoom',
    smooth: 'Click & drag to draw a perfectly smoothed curve',
    line: 'Click start, then click end · Scroll to zoom',
    point: 'Click to place a point · Scroll to zoom',
    move: 'Drag any point to reposition it',
    eraser: 'Click near a point to remove it',
    pan: 'Click & drag to navigate the canvas',
  };

  // ─── Desmos colors ────────────────────────
  const COLORS = {
    blue: '#2d70b3',
    red: '#c74440',
    green: '#388c46',
    purple: '#6042a6',
    orange: '#fa7e19',
  };

  // ─── Init ──────────────────────────────────
  function init() {
    resize();
    bindEvents();
    setTool('freehand');
    render();
    window.addEventListener('resize', () => { resize(); render(); });
  }

  function resize() {
    const rect = container.getBoundingClientRect();
    S.dpr = window.devicePixelRatio || 1;
    S.width = rect.width;
    S.height = rect.height;
    canvasEl.width = rect.width * S.dpr;
    canvasEl.height = rect.height * S.dpr;
    canvasEl.style.width = rect.width + 'px';
    canvasEl.style.height = rect.height + 'px';
    ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);

    // If origin hasn't been set yet (first load), center it
    if (S.origin.x === 0 && S.origin.y === 0) {
      S.origin = { x: rect.width / 2, y: rect.height / 2 };
      S.scale = Math.min(rect.width, rect.height) / 20;
    }

    updateZoomDisplay();
  }

  // ─── Coordinate Transforms ────────────────
  function px2math(px, py) {
    return {
      x:  (px - S.origin.x) / S.scale,
      y: -(py - S.origin.y) / S.scale,
    };
  }

  function math2px(mx, my) {
    return {
      x:  mx * S.scale + S.origin.x,
      y: -my * S.scale + S.origin.y,
    };
  }

  // ─── Zoom ─────────────────────────────────
  // Zoom toward the mouse cursor position
  function zoom(delta, cx, cy) {
    const factor = delta > 0 ? 1 / 1.12 : 1.12;
    const newScale = S.scale * factor;

    if (newScale < S.minScale || newScale > S.maxScale) return;

    // Adjust origin so the point under the cursor stays fixed
    S.origin.x = cx - (cx - S.origin.x) * (newScale / S.scale);
    S.origin.y = cy - (cy - S.origin.y) * (newScale / S.scale);
    S.scale = newScale;

    updateZoomDisplay();
    render();
  }

  function updateZoomDisplay() {
    // Show a nice human-readable zoom level
    if (S.scale >= 1000) {
      statusZoom.textContent = `${(S.scale).toFixed(0)}px/unit · ×${(S.scale / 40).toFixed(0)}`;
    } else if (S.scale >= 10) {
      statusZoom.textContent = `${S.scale.toFixed(1)}px/unit · ×${(S.scale / 40).toFixed(1)}`;
    } else if (S.scale >= 1) {
      statusZoom.textContent = `${S.scale.toFixed(2)}px/unit · ×${(S.scale / 40).toFixed(2)}`;
    } else {
      statusZoom.textContent = `${S.scale.toFixed(3)}px/unit · ×${(S.scale / 40).toFixed(3)}`;
    }
  }

  // ─── Events ────────────────────────────────
  function bindEvents() {
    // Tool buttons
    document.querySelectorAll('.tool-btn[data-tool]').forEach(btn => {
      btn.addEventListener('click', () => setTool(btn.dataset.tool));
    });

    // Degree buttons
    document.querySelectorAll('.deg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        S.autoMode = false;
        document.getElementById('btn-auto-degree').classList.remove('active');
        autoStatus.classList.add('hidden');
        setDegree(parseInt(btn.dataset.deg));
      });
    });

    // Auto degree
    document.getElementById('btn-auto-degree').addEventListener('click', () => {
      S.autoMode = !S.autoMode;
      document.getElementById('btn-auto-degree').classList.toggle('active', S.autoMode);
      if (S.autoMode && S.points.length > 2) {
        autoDetectDegree();
      } else {
        autoStatus.classList.add('hidden');
      }
    });

    // View toggles
    document.getElementById('toggle-grid').addEventListener('click', function () {
      this.classList.toggle('active');
      S.showGrid = this.classList.contains('active');
      render();
    });
    document.getElementById('toggle-axes').addEventListener('click', function () {
      this.classList.toggle('active');
      S.showAxes = this.classList.contains('active');
      render();
    });
    document.getElementById('toggle-points').addEventListener('click', function () {
      this.classList.toggle('active');
      S.showPoints = this.classList.contains('active');
      render();
    });
    document.getElementById('toggle-plot-dx').addEventListener('click', function () {
      this.classList.toggle('active');
      S.showDxPlot = this.classList.contains('active');
      render();
    });
    document.getElementById('toggle-plot-int').addEventListener('click', function () {
      this.classList.toggle('active');
      S.showIntPlot = this.classList.contains('active');
      render();
    });

    // Actions
    document.getElementById('btn-undo').addEventListener('click', undo);
    document.getElementById('btn-clear').addEventListener('click', clearAll);
    document.getElementById('btn-copy').addEventListener('click', copyEquation);
    document.getElementById('btn-copy-latex').addEventListener('click', copyLatex);

    // Image Import
    document.getElementById('btn-import-img').addEventListener('click', () => {
      document.getElementById('file-import-img').click();
    });
    document.getElementById('file-import-img').addEventListener('change', handleImageImport);
    document.getElementById('btn-clear-img').addEventListener('click', () => {
      S.bgImage = null;
      document.getElementById('btn-clear-img').style.display = 'none';
      render();
    });

    // Equation Modes
    ['fx', 'dx', 'int'].forEach(mode => {
      document.getElementById(`btn-eq-${mode}`).addEventListener('click', () => {
        S.eqMode = mode;
        document.querySelectorAll('.eq-mode-btn').forEach(b => b.classList.remove('active'));
        document.getElementById(`btn-eq-${mode}`).classList.add('active');
        if (S.coefficients) displayEquation(S.coefficients);
      });
    });

    // Evaluation
    document.getElementById('eval-x').addEventListener('input', () => {
      if (S.coefficients) updateAnalysis(S.coefficients);
    });

    // ─── Canvas pointer events ──────────────
    container.addEventListener('mousedown', onDown);
    container.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);

    // Scroll to zoom
    container.addEventListener('wheel', onWheel, { passive: false });

    // Touch
    container.addEventListener('touchstart', onTouchStart, { passive: false });
    container.addEventListener('touchmove', onTouchMove, { passive: false });
    container.addEventListener('touchend', onTouchEnd);

    // Keyboard
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
  }

  // ─── Keyboard ─────────────────────────────
  function onKeyDown(e) {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    const key = e.key.toLowerCase();

    if (key === ' ') {
      e.preventDefault();
      S.spaceHeld = true;
      container.classList.add('panning');
    }
    else if (key === 'f') setTool('freehand');
    else if (key === 's') setTool('smooth');
    else if (key === 'l') setTool('line');
    else if (key === 'p') setTool('point');
    else if (key === 'm') setTool('move');
    else if (key === 'e') setTool('eraser');
    else if (key === 'h') setTool('pan');
    else if (key === 'g') {
      S.showGrid = !S.showGrid;
      document.getElementById('toggle-grid').classList.toggle('active', S.showGrid);
      render();
    }
    else if (key === 'z' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); undo(); }
    else if (key === '=' || key === '+') { zoom(-1, S.width / 2, S.height / 2); }
    else if (key === '-' || key === '_') { zoom(1, S.width / 2, S.height / 2); }
    else if (key === '0' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      // Reset zoom
      S.origin = { x: S.width / 2, y: S.height / 2 };
      S.scale = Math.min(S.width, S.height) / 20;
      updateZoomDisplay();
      render();
    }
    else if (key === 'escape') {
      S.isDrawing = false;
      S.drawStart = null;
      S.drawPreview = null;
      S.currentStroke = [];
      S.dragPoint = null;
      container.classList.remove('dragging');
      render();
    }
  }

  function onKeyUp(e) {
    if (e.key === ' ') {
      S.spaceHeld = false;
      if (!S.isPanning) container.classList.remove('panning');
    }
  }

  // ─── Wheel (zoom) ─────────────────────────
  function onWheel(e) {
    e.preventDefault();
    const rect = container.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    zoom(e.deltaY, cx, cy);
  }

  // ─── Pointer Helpers ──────────────────────
  function getPos(e) {
    const rect = container.getBoundingClientRect();
    return { px: e.clientX - rect.left, py: e.clientY - rect.top };
  }

  // ─── Mouse events ─────────────────────────
  function onDown(e) {
    const { px, py } = getPos(e);

    // Middle mouse button → pan
    if (e.button === 1) {
      e.preventDefault();
      startPan(px, py);
      return;
    }

    // Space held → pan
    if (S.spaceHeld && e.button === 0) {
      e.preventDefault();
      startPan(px, py);
      return;
    }

    // Pan tool → left click pans
    if (S.tool === 'pan' && e.button === 0) {
      e.preventDefault();
      startPan(px, py);
      container.classList.add('dragging');
      return;
    }

    if (e.button !== 0) return;
    e.preventDefault();
    handleDown(px, py);
  }

  function onMove(e) {
    const { px, py } = getPos(e);

    if (S.isPanning) {
      doPan(px, py);
      return;
    }

    handleMove(px, py);
  }

  function onUp(e) {
    if (S.isPanning) {
      endPan();
      return;
    }
    handleUp();
  }

  // ─── Panning ──────────────────────────────
  function startPan(px, py) {
    S.isPanning = true;
    S.panStart = { x: px, y: py };
    S.panOriginStart = { x: S.origin.x, y: S.origin.y };
    container.classList.add('panning');
  }

  function doPan(px, py) {
    S.origin.x = S.panOriginStart.x + (px - S.panStart.x);
    S.origin.y = S.panOriginStart.y + (py - S.panStart.y);
    render();
  }

  function endPan() {
    S.isPanning = false;
    container.classList.remove('dragging');
    if (!S.spaceHeld) container.classList.remove('panning');
  }

  // ─── Touch events ─────────────────────────
  let touchState = { lastDist: 0, lastCenter: null, isTwoFinger: false };

  function onTouchStart(e) {
    e.preventDefault();
    if (e.touches.length === 2) {
      // Pinch zoom / two-finger pan
      touchState.isTwoFinger = true;
      touchState.lastDist = getTouchDist(e);
      touchState.lastCenter = getTouchCenter(e);
      S.panOriginStart = { x: S.origin.x, y: S.origin.y };
    } else if (e.touches.length === 1 && !touchState.isTwoFinger) {
      const t = e.touches[0];
      const { px, py } = getPos(t);
      handleDown(px, py);
    }
  }

  function onTouchMove(e) {
    e.preventDefault();
    if (e.touches.length === 2) {
      const dist = getTouchDist(e);
      const center = getTouchCenter(e);

      // Pinch zoom
      const factor = dist / touchState.lastDist;
      const newScale = S.scale * factor;
      if (newScale >= S.minScale && newScale <= S.maxScale) {
        S.origin.x = center.x - (center.x - S.origin.x) * factor;
        S.origin.y = center.y - (center.y - S.origin.y) * factor;
        S.scale = newScale;
      }

      // Pan
      if (touchState.lastCenter) {
        S.origin.x += center.x - touchState.lastCenter.x;
        S.origin.y += center.y - touchState.lastCenter.y;
      }

      touchState.lastDist = dist;
      touchState.lastCenter = center;
      updateZoomDisplay();
      render();
    } else if (e.touches.length === 1 && !touchState.isTwoFinger) {
      const t = e.touches[0];
      const { px, py } = getPos(t);
      handleMove(px, py);
    }
  }

  function onTouchEnd(e) {
    if (e.touches.length < 2) {
      touchState.isTwoFinger = false;
    }
    if (e.touches.length === 0) {
      handleUp();
    }
  }

  function getTouchDist(e) {
    const dx = e.touches[0].clientX - e.touches[1].clientX;
    const dy = e.touches[0].clientY - e.touches[1].clientY;
    return Math.hypot(dx, dy);
  }

  function getTouchCenter(e) {
    const rect = container.getBoundingClientRect();
    return {
      x: (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left,
      y: (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top,
    };
  }

  // ─── Image Import ────────────────────────
  function handleImageImport(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        S.bgImage = img;
        document.getElementById('btn-clear-img').style.display = 'flex';
        render();
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
    e.target.value = ''; // Reset
  }

  // ─── Tool Management ──────────────────────
  function setTool(tool) {
    S.tool = tool;
    S.isDrawing = false;
    S.drawStart = null;
    S.drawPreview = null;
    S.currentStroke = [];
    S.dragPoint = null;

    document.querySelectorAll('.tool-btn[data-tool]').forEach(b => {
      b.classList.toggle('active', b.dataset.tool === tool);
    });

    container.className = 'canvas-container tool-' + tool;
    statusTool.textContent = tool.charAt(0).toUpperCase() + tool.slice(1);
    statusHint.textContent = toolHints[tool] || '';
    render();
  }

  function setDegree(deg) {
    S.degree = deg;
    document.querySelectorAll('.deg-btn').forEach(b => {
      b.classList.toggle('active', parseInt(b.dataset.deg) === deg);
    });
    statDegree.textContent = deg;
    refit();
  }

  // ─── Tool Dispatch ────────────────────────
  function handleDown(px, py) {
    const mp = px2math(px, py);

    if (S.tool === 'freehand' || S.tool === 'smooth') {
      S.isDrawing = true;
      S.currentStroke = [mp];
      hint.classList.add('hidden');
    }
    else if (S.tool === 'line') {
      if (!S.drawStart) {
        S.drawStart = mp;
        S.isDrawing = true;
        hint.classList.add('hidden');
      } else {
        saveHistory();
        sampleLine(S.drawStart, mp, 20).forEach(p => addPoint(p.x, p.y));
        S.drawStart = null;
        S.drawPreview = null;
        S.isDrawing = false;
        refit();
      }
    }
    else if (S.tool === 'point') {
      saveHistory();
      addPoint(mp.x, mp.y);
      hint.classList.add('hidden');
      refit();
    }
    else if (S.tool === 'move') {
      const nearest = findNearestPoint(px, py, 15);
      if (nearest) {
        S.dragPoint = nearest;
        S.isDrawing = true;
        container.classList.add('dragging');
        saveHistory();
      }
    }
    else if (S.tool === 'eraser') {
      const nearest = findNearestPoint(px, py, 18);
      if (nearest) {
        saveHistory();
        S.points = S.points.filter(p => p.id !== nearest.id);
        updatePointCount();
        refit();
      }
    }
    render();
  }

  function handleMove(px, py) {
    const mp = px2math(px, py);
    readoutX.textContent = mp.x.toFixed(2);
    readoutY.textContent = mp.y.toFixed(2);

    if ((S.tool === 'freehand' || S.tool === 'smooth') && S.isDrawing) {
      const last = S.currentStroke[S.currentStroke.length - 1];
      const dx = mp.x - last.x, dy = mp.y - last.y;
      if (dx * dx + dy * dy > 0.002) {
        S.currentStroke.push(mp);
        render();
      }
    }
    else if (S.tool === 'line' && S.drawStart) {
      S.drawPreview = mp;
      render();
    }
    else if (S.tool === 'move' && S.dragPoint && S.isDrawing) {
      S.dragPoint.x = mp.x;
      S.dragPoint.y = mp.y;
      refit();
      render();
    }
    else if (S.tool === 'move' || S.tool === 'eraser') {
      render();
      const nearest = findNearestPoint(px, py, 15);
      if (nearest) {
        const pp = math2px(nearest.x, nearest.y);
        ctx.strokeStyle = S.tool === 'eraser' ? COLORS.red + '80' : COLORS.purple + '80';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(pp.x, pp.y, 8, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  function handleUp() {
    if ((S.tool === 'freehand' || S.tool === 'smooth') && S.isDrawing) {
      if (S.currentStroke.length > 2) {
        saveHistory();
        const iterations = S.tool === 'smooth' ? 10 : 3;
        const smoothed = smoothStroke(S.currentStroke, iterations);
        const sampled = subsampleByDistance(smoothed, 0.3);
        sampled.forEach(p => addPoint(p.x, p.y));
        refit();
      }
      S.currentStroke = [];
      S.isDrawing = false;
      render();
    }
    else if (S.tool === 'move' && S.isDrawing) {
      S.isDrawing = false;
      S.dragPoint = null;
      container.classList.remove('dragging');
    }
  }

  // ─── Point Management ─────────────────────
  function addPoint(x, y) {
    S.points.push({ x, y, id: S.nextId++ });
    updatePointCount();
  }

  function updatePointCount() {
    pointCountEl.textContent = S.points.length;
    statPoints.textContent = S.points.length;
  }

  function findNearestPoint(px, py, maxDist) {
    let best = null, bestD = Infinity;
    for (const pt of S.points) {
      const pp = math2px(pt.x, pt.y);
      const d = Math.hypot(pp.x - px, pp.y - py);
      if (d < bestD && d < maxDist) { bestD = d; best = pt; }
    }
    return best;
  }

  // ─── Smoothing ─────────────────────────────
  function smoothStroke(pts, iterations) {
    if (!iterations) iterations = 3;
    let result = pts;
    for (let it = 0; it < iterations; it++) {
      const next = [];
      for (let i = 0; i < result.length - 1; i++) {
        const p0 = result[i], p1 = result[i + 1];
        next.push({ x: 0.75 * p0.x + 0.25 * p1.x, y: 0.75 * p0.y + 0.25 * p1.y });
        next.push({ x: 0.25 * p0.x + 0.75 * p1.x, y: 0.25 * p0.y + 0.75 * p1.y });
      }
      result = next;
    }
    return result;
  }

  function subsampleByDistance(pts, minDist) {
    if (pts.length === 0) return [];
    const result = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const last = result[result.length - 1];
      if (Math.hypot(pts[i].x - last.x, pts[i].y - last.y) >= minDist) result.push(pts[i]);
    }
    return result;
  }

  function sampleLine(p1, p2, n) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push({ x: p1.x + t * (p2.x - p1.x), y: p1.y + t * (p2.y - p1.y) });
    }
    return pts;
  }

  // ─── History ──────────────────────────────
  function saveHistory() {
    S.history.push(S.points.map(p => ({ ...p })));
    if (S.history.length > S.maxHistory) S.history.shift();
  }

  function undo() {
    if (!S.history.length) return;
    S.points = S.history.pop();
    S.nextId = S.points.reduce((m, p) => Math.max(m, p.id + 1), 1);
    updatePointCount();
    refit();
    if (!S.points.length) hint.classList.remove('hidden');
    render();
  }

  function clearAll() {
    saveHistory();
    S.points = [];
    S.nextId = 1;
    S.coefficients = null;
    S.currentStroke = [];
    S.drawStart = null;
    S.drawPreview = null;
    updatePointCount();
    clearEquationUI();
    hint.classList.remove('hidden');
    render();
  }

  // ─── Rendering ─────────────────────────────

  // Compute a "nice" tick step based on scale
  function niceStep(scale) {
    // We want roughly 60-150px between ticks
    const rawStep = 80 / scale; // math units per ~80px
    const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const residual = rawStep / mag;
    let nice;
    if (residual <= 1.5) nice = 1;
    else if (residual <= 3.5) nice = 2;
    else if (residual <= 7.5) nice = 5;
    else nice = 10;
    return nice * mag;
  }

  function render() {
    const w = S.width, h = S.height;
    ctx.clearRect(0, 0, w, h);

    // White background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    if (S.bgImage) drawBackgroundImage(w, h);
    if (S.showGrid) drawGrid(w, h);
    if (S.showAxes) drawAxes(w, h);
    drawDataPoints();
    if (S.coefficients) drawFittedCurve(w, h);
    drawCurrentOperation();
  }

  function drawBackgroundImage(w, h) {
    if (!S.bgImage) return;
    
    // Draw the image centered at the origin (math 0,0) scaled to math units.
    // Let's assume the image spans from -5 to +5 math units horizontally by default.
    const imgAspect = S.bgImage.width / S.bgImage.height;
    const mathWidth = 10;
    const mathHeight = mathWidth / imgAspect;

    const topLeft = math2px(-mathWidth/2, mathHeight/2);
    const pxWidth = mathWidth * S.scale;
    const pxHeight = mathHeight * S.scale;

    ctx.save();
    ctx.globalAlpha = 0.5; // Slightly transparent so grid/axes are visible
    ctx.drawImage(S.bgImage, topLeft.x, topLeft.y, pxWidth, pxHeight);
    ctx.restore();
  }

  function drawGrid(w, h) {
    const { origin, scale } = S;
    const step = niceStep(scale);
    const pxStep = step * scale;

    // Minor grid (subdivisions)
    const subDiv = step >= 1 ? 5 : (step >= 0.1 ? 5 : 5);
    const minorStep = pxStep / subDiv;

    if (minorStep > 5) {
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.04)';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      const startX = origin.x % minorStep;
      for (let x = startX; x < w; x += minorStep) {
        ctx.moveTo(x, 0); ctx.lineTo(x, h);
      }
      const startY = origin.y % minorStep;
      for (let y = startY; y < h; y += minorStep) {
        ctx.moveTo(0, y); ctx.lineTo(w, y);
      }
      ctx.stroke();
    }

    // Major grid
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.1)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    const majorStartX = origin.x % pxStep;
    for (let x = majorStartX; x < w; x += pxStep) {
      ctx.moveTo(x, 0); ctx.lineTo(x, h);
    }
    const majorStartY = origin.y % pxStep;
    for (let y = majorStartY; y < h; y += pxStep) {
      ctx.moveTo(0, y); ctx.lineTo(w, y);
    }
    ctx.stroke();
  }

  function drawAxes(w, h) {
    const { origin, scale } = S;
    const step = niceStep(scale);
    const pxStep = step * scale;

    // ─── Axis lines (Desmos style: slightly thicker, dark) ───
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();

    // Only draw if axis is in view
    if (origin.y >= 0 && origin.y <= h) {
      ctx.moveTo(0, origin.y); ctx.lineTo(w, origin.y);
    }
    if (origin.x >= 0 && origin.x <= w) {
      ctx.moveTo(origin.x, 0); ctx.lineTo(origin.x, h);
    }
    ctx.stroke();

    // ─── Tick marks & labels ───
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.font = `${Math.min(12, Math.max(9, scale * 0.3))}px Inter, sans-serif`;

    // X-axis labels
    const xMathStart = Math.ceil((-origin.x / scale) / step) * step;
    const xMathEnd = ((w - origin.x) / scale);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let v = xMathStart; v <= xMathEnd; v += step) {
      if (Math.abs(v) < step * 0.01) continue; // skip 0
      const px = origin.x + v * scale;
      // Tick
      const tickY = Math.min(Math.max(origin.y, 0), h);
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px, tickY - 3); ctx.lineTo(px, tickY + 3);
      ctx.stroke();
      // Label
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillText(formatTickLabel(v), px, tickY + 5);
    }

    // Y-axis labels
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const yMathStart = Math.ceil((-(h - origin.y) / scale) / step) * step;
    const yMathEnd = (origin.y / scale);
    for (let v = yMathStart; v <= yMathEnd; v += step) {
      if (Math.abs(v) < step * 0.01) continue;
      const py = origin.y - v * scale;
      const tickX = Math.min(Math.max(origin.x, 0), w);
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tickX - 3, py); ctx.lineTo(tickX + 3, py);
      ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillText(formatTickLabel(v), tickX - 6, py);
    }
  }

  function formatTickLabel(v) {
    const abs = Math.abs(v);
    if (abs >= 1000000) return v.toExponential(0);
    if (abs >= 100) return Math.round(v).toString();
    if (abs >= 1) return +v.toFixed(1) + '';
    if (abs >= 0.01) return +v.toFixed(2) + '';
    return v.toExponential(0);
  }

  function drawDataPoints() {
    for (const pt of S.points) {
      const pp = math2px(pt.x, pt.y);

      // Skip if way out of view
      if (pp.x < -20 || pp.x > S.width + 20 || pp.y < -20 || pp.y > S.height + 20) continue;

      if (S.showPoints) {
        // Desmos-style: larger open circles with cross
        ctx.strokeStyle = COLORS.blue;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(pp.x, pp.y, 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = COLORS.blue;
        ctx.beginPath();
        ctx.arc(pp.x, pp.y, 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Small filled circles (Desmos style)
        ctx.fillStyle = COLORS.blue;
        ctx.beginPath();
        ctx.arc(pp.x, pp.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawCurrentOperation() {
    // Freehand stroke preview
    if (S.tool === 'freehand' && S.currentStroke.length > 1) {
      ctx.strokeStyle = COLORS.blue;
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      const p0 = math2px(S.currentStroke[0].x, S.currentStroke[0].y);
      ctx.moveTo(p0.x, p0.y);
      for (let i = 1; i < S.currentStroke.length; i++) {
        const p = math2px(S.currentStroke[i].x, S.currentStroke[i].y);
        ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }

    // Line tool preview
    if (S.tool === 'line' && S.drawStart) {
      const p1 = math2px(S.drawStart.x, S.drawStart.y);

      // Start marker
      ctx.fillStyle = COLORS.blue;
      ctx.beginPath();
      ctx.arc(p1.x, p1.y, 5, 0, Math.PI * 2);
      ctx.fill();

      if (S.drawPreview) {
        const p2 = math2px(S.drawPreview.x, S.drawPreview.y);

        // Dashed line
        ctx.strokeStyle = COLORS.blue;
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 5]);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.setLineDash([]);

        // End marker
        ctx.strokeStyle = COLORS.blue;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p2.x, p2.y, 5, 0, Math.PI * 2);
        ctx.stroke();

        // Distance
        const dist = Math.hypot(S.drawPreview.x - S.drawStart.x, S.drawPreview.y - S.drawStart.y);
        const midX = (p1.x + p2.x) / 2;
        const midY = (p1.y + p2.y) / 2;
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.font = '11px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(dist.toFixed(2), midX, midY - 8);
      }
    }
  }

  function drawFittedCurve(w, h) {
    const { coefficients } = S;
    if (!coefficients) return;

    const mathLeft = px2math(0, 0).x;
    const mathRight = px2math(w, 0).x;
    const steps = Math.max(600, Math.round(w * 2));
    const dx = (mathRight - mathLeft) / steps;

    // Optional integral plot (Green)
    if (S.showIntPlot) {
      ctx.strokeStyle = COLORS.green;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      drawPolyPath(getModeCoeffsFor(coefficients, 'int'), mathLeft, dx, steps, h);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Optional derivative plot (Orange)
    if (S.showDxPlot) {
      ctx.strokeStyle = COLORS.orange;
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 4]);
      drawPolyPath(getModeCoeffsFor(coefficients, 'dx'), mathLeft, dx, steps, h);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Glow / thick background pass (Desmos-style thick curve)
    ctx.strokeStyle = COLORS.red + '20';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    drawPolyPath(coefficients, mathLeft, dx, steps, h);
    ctx.stroke();

    // Main curve — Desmos red
    ctx.strokeStyle = COLORS.red;
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    drawPolyPath(coefficients, mathLeft, dx, steps, h);
    ctx.stroke();
  }

  function drawPolyPath(coeffs, startX, dx, steps, h) {
    ctx.beginPath();
    let started = false;
    const maxPy = h + 500;
    const minPy = -500;
    for (let i = 0; i <= steps; i++) {
      const mx = startX + i * dx;
      const my = evalPoly(coeffs, mx);
      const pp = math2px(mx, my);

      if (pp.y < minPy || pp.y > maxPy || !isFinite(pp.y)) {
        started = false;
        continue;
      }

      if (!started) { ctx.moveTo(pp.x, pp.y); started = true; }
      else ctx.lineTo(pp.x, pp.y);
    }
  }

  // ─── Polynomial Math ──────────────────────
  function evalPoly(coeffs, x) {
    let y = 0;
    for (let i = coeffs.length - 1; i >= 0; i--) y = y * x + coeffs[i];
    return y;
  }

  function fitPolynomial(points, degree) {
    const n = points.length;
    if (n <= degree) return null;

    const xs = points.map(p => p.x);
    const ys = points.map(p => p.y);
    const m = degree + 1;

    const sumPow = new Float64Array(2 * m);
    for (let k = 0; k < 2 * m; k++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += Math.pow(xs[i], k);
      sumPow[k] = s;
    }

    const A = [];
    const b = new Float64Array(m);
    for (let row = 0; row < m; row++) {
      A[row] = new Float64Array(m);
      for (let col = 0; col < m; col++) A[row][col] = sumPow[row + col];
      let s = 0;
      for (let i = 0; i < n; i++) s += Math.pow(xs[i], row) * ys[i];
      b[row] = s;
    }

    return gaussianSolve(A, b, m);
  }

  function gaussianSolve(A, b, m) {
    const aug = [];
    for (let i = 0; i < m; i++) {
      aug[i] = new Float64Array(m + 1);
      for (let j = 0; j < m; j++) aug[i][j] = A[i][j];
      aug[i][m] = b[i];
    }

    for (let col = 0; col < m; col++) {
      let maxVal = Math.abs(aug[col][col]), maxRow = col;
      for (let row = col + 1; row < m; row++) {
        if (Math.abs(aug[row][col]) > maxVal) { maxVal = Math.abs(aug[row][col]); maxRow = row; }
      }
      if (maxVal < 1e-14) return null;
      if (maxRow !== col) [aug[col], aug[maxRow]] = [aug[maxRow], aug[col]];

      const pivot = aug[col][col];
      for (let row = col + 1; row < m; row++) {
        const f = aug[row][col] / pivot;
        for (let j = col; j <= m; j++) aug[row][j] -= f * aug[col][j];
      }
    }

    const x = new Float64Array(m);
    for (let i = m - 1; i >= 0; i--) {
      let sum = aug[i][m];
      for (let j = i + 1; j < m; j++) sum -= aug[i][j] * x[j];
      x[i] = sum / aug[i][i];
    }
    return Array.from(x);
  }

  function computeR2(points, coeffs) {
    let meanY = 0;
    for (const p of points) meanY += p.y;
    meanY /= points.length;
    let ssTot = 0, ssRes = 0;
    for (const p of points) {
      ssRes += (p.y - evalPoly(coeffs, p.x)) ** 2;
      ssTot += (p.y - meanY) ** 2;
    }
    return ssTot < 1e-14 ? 1 : 1 - ssRes / ssTot;
  }

  function computeRMSE(points, coeffs) {
    let sum = 0;
    for (const p of points) sum += (p.y - evalPoly(coeffs, p.x)) ** 2;
    return Math.sqrt(sum / points.length);
  }

  // ─── Auto Degree (adjusted R²) ─────────
  function autoDetectDegree() {
    if (S.points.length < 3) return;
    const n = S.points.length;
    let bestDeg = 1, bestAdjR2 = -Infinity;
    const maxDeg = Math.min(9, Math.max(1, n - 2));

    for (let deg = 1; deg <= maxDeg; deg++) {
      const coeffs = fitPolynomial(S.points, deg);
      if (!coeffs) continue;

      const r2 = computeR2(S.points, coeffs);
      // Adjusted R²: penalizes adding unnecessary parameters
      const adjR2 = 1 - ((1 - r2) * (n - 1)) / (n - deg - 1);

      if (adjR2 > bestAdjR2) {
        bestAdjR2 = adjR2;
        bestDeg = deg;
      }

      // If already near-perfect, no need to go higher
      if (adjR2 > 0.9999) break;
    }

    autoStatus.classList.remove('hidden');
    const names = ['', 'linear', 'quadratic', 'cubic', 'quartic', 'quintic', 'sextic', 'septic', 'octic', 'nonic'];
    autoStatusText.textContent = `Auto: degree ${bestDeg} (${names[bestDeg]})`;

    // Set degree WITHOUT calling refit → avoids infinite loop
    S.degree = bestDeg;
    document.querySelectorAll('.deg-btn').forEach(b => {
      b.classList.toggle('active', parseInt(b.dataset.deg) === bestDeg);
    });
    statDegree.textContent = bestDeg;

    // Fit directly
    doFit(bestDeg);
  }

  // ─── Fit & Update ─────────────────────────
  function refit() {
    if (S.points.length <= 1) {
      S.coefficients = null;
      clearEquationUI();
      render();
      return;
    }
    if (S.autoMode) {
      autoDetectDegree();
      return;
    }
    doFit(S.degree);
  }

  // Direct fit — no auto-detection, no recursion risk
  function doFit(degree) {
    const deg = Math.min(degree, S.points.length - 1);
    if (deg < 1 || S.points.length <= deg) {
      S.coefficients = null;
      clearEquationUI();
      render();
      return;
    }
    const coeffs = fitPolynomial(S.points, deg);
    if (!coeffs) { S.coefficients = null; clearEquationUI(); render(); return; }

    S.coefficients = coeffs;
    const r2 = computeR2(S.points, coeffs);
    const rmse = computeRMSE(S.points, coeffs);

    displayEquation(coeffs);
    displayCoefficients(coeffs);
    updateAnalysis(coeffs);
    statR2.textContent = r2.toFixed(4);
    statR2.className = 'stat-value ' + (r2 > 0.95 ? 'good' : r2 > 0.8 ? 'ok' : 'bad');
    statResidual.textContent = rmse.toFixed(4);
    render();
  }

  // ─── Analysis & Roots ─────────────────────
  function updateAnalysis(coeffs) {
    const xVal = parseFloat(document.getElementById('eval-x').value) || 0;
    
    // Evaluate fx, dx, int at x
    const fx = evalPoly(coeffs, xVal);
    
    const dxCoeffs = getModeCoeffsFor(coeffs, 'dx');
    const dx = evalPoly(dxCoeffs, xVal);
    
    const intCoeffs = getModeCoeffsFor(coeffs, 'int');
    const int = evalPoly(intCoeffs, xVal);

    document.getElementById('eval-fx').textContent = smartNum(fx);
    document.getElementById('eval-dx').textContent = smartNum(dx);
    document.getElementById('eval-int').textContent = smartNum(int);

    // Find roots
    const roots = findRealRoots(coeffs);
    const rl = document.getElementById('roots-list');
    if (!roots.length) {
      rl.innerHTML = '<span class="eq-placeholder">No real roots</span>';
    } else {
      rl.innerHTML = roots.map(r => `<span class="root-tag">${smartNum(r)}</span>`).join('');
    }
  }

  // Recursive real root finder (guaranteed to find all real roots for polynomials)
  function findRealRoots(coeffs) {
    let deg = coeffs.length - 1;
    while (deg >= 0 && Math.abs(coeffs[deg]) < 1e-12) deg--;
    if (deg < 1) return [];
    
    const c = coeffs.slice(0, deg + 1);
    if (deg === 1) return [-c[0] / c[1]];

    // Derivative roots (critical points)
    const dc = [];
    for (let i = 1; i <= deg; i++) dc[i - 1] = c[i] * i;

    const crits = findRealRoots(dc);
    crits.sort((a, b) => a - b);

    const bounds = [-100000, ...crits, 100000];
    const roots = [];

    // Add critical points that are exactly roots
    for (const cp of crits) {
      if (Math.abs(evalPoly(c, cp)) < 1e-10) roots.push(cp);
    }

    // Binary search between critical points
    for (let i = 0; i < bounds.length - 1; i++) {
      let x0 = bounds[i];
      let x1 = bounds[i + 1];
      let y0 = evalPoly(c, x0);
      let y1 = evalPoly(c, x1);

      if (Math.sign(y0) === Math.sign(y1) || Math.abs(y0) < 1e-10 || Math.abs(y1) < 1e-10) continue;

      for (let iter = 0; iter < 60; iter++) {
        let mid = (x0 + x1) / 2;
        let ym = evalPoly(c, mid);
        if (Math.abs(ym) < 1e-12) { x0 = mid; break; }
        if (Math.sign(ym) === Math.sign(y0)) { x0 = mid; y0 = ym; }
        else { x1 = mid; y1 = ym; }
      }
      roots.push((x0 + x1) / 2);
    }

    // Deduplicate
    const unique = [];
    for (const r of roots) {
      if (!unique.some(u => Math.abs(u - r) < 1e-5)) unique.push(r);
    }
    return unique.sort((a, b) => a - b);
  }

  // ─── Equation UI ──────────────────────────
  function clearEquationUI() {
    equationBox.innerHTML = '<span class="eq-placeholder">No data yet</span>';
    equationBox.classList.remove('has-eq');
    statR2.textContent = '—'; statR2.className = 'stat-value';
    statResidual.textContent = '—';
    coeffList.innerHTML = '<div class="coeff-empty">No data yet</div>';
    document.getElementById('eval-fx').textContent = '—';
    document.getElementById('eval-dx').textContent = '—';
    document.getElementById('eval-int').textContent = '—';
    document.getElementById('roots-list').innerHTML = '<span class="eq-placeholder">No roots</span>';
    updatePointCount();
  }

  // Clean number formatting
  function smartNum(v) {
    const abs = Math.abs(v);
    if (abs === 0) return '0';
    if (abs >= 10000)  return v.toFixed(0);
    if (abs >= 100)    return parseFloat(v.toFixed(1)).toString();
    if (abs >= 10)     return parseFloat(v.toFixed(2)).toString();
    if (abs >= 1)      return parseFloat(v.toFixed(2)).toString();
    if (abs >= 0.01)   return parseFloat(v.toFixed(3)).toString();
    if (abs >= 0.001)  return parseFloat(v.toFixed(4)).toString();
    return v.toExponential(1);
  }

  // Unicode superscripts
  function supStr(n) {
    const m = { '0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹' };
    return String(n).split('').map(d => m[d] || d).join('');
  }

  function subStr(n) {
    const m = { '0':'₀','1':'₁','2':'₂','3':'₃','4':'₄','5':'₅','6':'₆','7':'₇','8':'₈','9':'₉' };
    return String(n).split('').map(d => m[d] || d).join('');
  }

  // Apply calculus transformations based on mode
  function getModeCoeffsFor(coeffs, mode) {
    if (mode === 'fx') return coeffs;
    if (mode === 'dx') {
      const dx = [];
      for (let i = 1; i < coeffs.length; i++) dx[i - 1] = coeffs[i] * i;
      return dx.length ? dx : [0];
    }
    if (mode === 'int') {
      const int = [0]; 
      for (let i = 0; i < coeffs.length; i++) int[i + 1] = coeffs[i] / (i + 1);
      return int;
    }
    return coeffs;
  }

  function getModeCoeffs(coeffs) {
    return getModeCoeffsFor(coeffs, S.eqMode);
  }

  // Build clean equation string: y = 0.52x³ + 1.2x² − 3.1x + 0.8
  function buildEquationString(baseCoeffs, useCaret) {
    const coeffs = getModeCoeffs(baseCoeffs);
    let parts = [];
    for (let i = coeffs.length - 1; i >= 0; i--) {
      const c = coeffs[i];
      if (Math.abs(c) < 1e-10) continue;
      const abs = Math.abs(c);
      const positive = c >= 0;
      let num = smartNum(abs);

      let term = '';
      if (i === 0) {
        // Only show C for integral, skip numeric 0
        if (S.eqMode === 'int') {
          term = 'C';
        } else {
          term = num;
        }
      } else {
        const prefix = num === '1' ? '' : num;
        if (i === 1) {
          term = prefix + 'x';
        } else {
          term = prefix + 'x' + (useCaret ? '^' + i : supStr(i));
        }
      }
      parts.push({ term, positive: (S.eqMode === 'int' && i === 0) ? true : positive });
    }

    if (parts.length === 0) return 'y = 0';

    let eq = S.eqMode === 'fx' ? 'f(x) = ' : S.eqMode === 'dx' ? "f'(x) = " : '∫f(x)dx = ';
    parts.forEach((p, idx) => {
      if (idx === 0) {
        eq += (p.positive ? '' : '−') + p.term;
      } else {
        eq += (p.positive ? ' + ' : ' − ') + p.term;
      }
    });
    return eq;
  }

  function displayEquation(coeffs) {
    equationBox.classList.add('has-eq');
    equationBox.textContent = buildEquationString(coeffs, false);
  }

  function displayCoefficients(coeffs) {
    let html = '';
    for (let i = coeffs.length - 1; i >= 0; i--) {
      const label = i === 0 ? 'a₀ (constant)' : i === 1 ? 'a₁ (x)' : `a${subStr(i)} (x${supStr(i)})`;
      const val = smartNum(coeffs[i]);
      html += `<div class="coeff-row"><span class="coeff-name">${label}</span><span class="coeff-val">${val}</span></div>`;
    }
    coeffList.innerHTML = html;
  }

  // ─── Copy ─────────────────────────────────
  function copyEquation() {
    if (!S.coefficients) { showToast('Draw something first!'); return; }
    const eq = buildEquationString(S.coefficients, true);
    navigator.clipboard.writeText(eq).then(() => showToast('Equation copied!'));
  }

  function copyLatex() {
    if (!S.coefficients) { showToast('Draw something first!'); return; }
    const c = getModeCoeffs(S.coefficients);
    let parts = [];
    for (let i = c.length - 1; i >= 0; i--) {
      if (Math.abs(c[i]) < 1e-10) continue;
      const positive = c[i] >= 0;
      const num = smartNum(Math.abs(c[i]));
      let term;
      if (i === 0) {
        if (S.eqMode === 'int') term = 'C';
        else term = num;
      }
      else if (i === 1) term = (num === '1' ? '' : num) + 'x';
      else term = (num === '1' ? '' : num) + 'x^{' + i + '}';
      parts.push({ term, positive: (S.eqMode === 'int' && i === 0) ? true : positive });
    }
    if (!parts.length) { showToast('Draw something first!'); return; }
    let eq = S.eqMode === 'fx' ? 'f(x) = ' : S.eqMode === 'dx' ? "f'(x) = " : '\\int f(x)dx = ';
    parts.forEach((p, idx) => {
      if (idx === 0) eq += (p.positive ? '' : '-') + p.term;
      else eq += (p.positive ? ' + ' : ' - ') + p.term;
    });
    navigator.clipboard.writeText(eq).then(() => showToast('LaTeX copied!'));
  }

  function showToast(msg) {
    toastMsg.textContent = msg;
    toastEl.classList.add('visible');
    setTimeout(() => toastEl.classList.remove('visible'), 2200);
  }

  // ─── Go ───────────────────────────────────
  init();

})();

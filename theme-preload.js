/* Abyssal Pelagic — Preload-Only Minimalist Theme for Antigravity
 * 100% Local & Offline: Zero main.js patch, zero network requests, zero native binaries, zero OS access.
 * Shortcut: Alt+Shift+T toggles Theme On/Off instantly.
 */
;(() => {
  'use strict';
  try {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (window.self !== window.top) return;
    if (window.__agyAbyssalThemeInstalled) return;
    window.__agyAbyssalThemeInstalled = true;

    const CONFIG = (typeof globalThis !== 'undefined' && globalThis.__AGY_ABYSSAL_CONFIG) || null;
    if (!CONFIG || !Array.isArray(CONFIG.presets) || !CONFIG.presets.length) return;

    const STORAGE_KEY = 'agyAbyssalTheme.v1';
    const COOKIE_KEY = 'agy_abyssal_theme_v1';
    const MODES = ['jellyfish', 'caustics', 'static'];
    const reducedMotion = typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : { matches: false, addEventListener() {} };

    const windowAPI = typeof electronNativeAPI !== 'undefined'
      ? electronNativeAPI
      : window.electronNative;

    function hexToRgb(hex) {
      const m = String(hex || '').trim().match(/^#?([0-9a-f]{6})$/i);
      if (!m) return '110, 231, 255';
      const n = parseInt(m[1], 16);
      return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
    }

    function normalizePreset(raw) {
      const c = raw?.colors || {};
      const o = raw?.ocean || {};
      const primary = c.primary || '#6ee7ff';
      const accent = c.accent || '#b388ff';
      const caustic = c.caustic || '#f4ecd0';
      return {
        id: String(raw?.id || 'custom'),
        name: String(raw?.name || raw?.id || 'Custom Theme'),
        description: String(raw?.description || ''),
        colors: {
          background: c.background || '#040914',
          sidebar: c.sidebar || c.background || '#060e1f',
          panel: c.panel || '#0b1830',
          card: c.card || '#102344',
          foreground: c.foreground || '#edf5ff',
          muted: c.muted || '#82a6ca',
          border: c.border || '#1e3d6b',
          primary,
          accent,
          caustic,
          codeBg: c.codeBg || '#030710',
          codeString: c.codeString || caustic,
          codeKeyword: c.codeKeyword || accent,
          codeComment: c.codeComment || c.muted || '#6b90b8',
          titlebar: c.titlebar || c.background || '#040914'
        },
        ocean: {
          top: o.top || '#133663',
          upperMid: o.upperMid || '#0d254a',
          mid: o.mid || '#081730',
          lowerMid: o.lowerMid || '#040b1a',
          bottom: o.bottom || c.background || '#02050d',
          washTopRgb: o.washTopRgb || hexToRgb(primary),
          washBottomRgb: o.washBottomRgb || hexToRgb(accent),
          kelpTopRgb: o.kelpTopRgb || '16, 56, 86',
          kelpMidRgb: o.kelpMidRgb || '6, 22, 42',
          kelpBottomRgb: o.kelpBottomRgb || '3, 9, 20',
          primaryRgb: o.primaryRgb || hexToRgb(primary),
          accentRgb: o.accentRgb || hexToRgb(accent),
          causticRgb: o.causticRgb || hexToRgb(caustic),
          bellDeepRgb: o.bellDeepRgb || '46, 118, 218',
          bellShadowRgb: o.bellShadowRgb || '10, 30, 78'
        }
      };
    }

    const PRESETS = CONFIG.presets.map(normalizePreset);
    const defaultPresetId = PRESETS.some((p) => p.id === CONFIG.defaultPreset)
      ? CONFIG.defaultPreset
      : PRESETS[0].id;

    // Cross-port persistence on 127.0.0.1 via cookie + localStorage (zero main.js / zero fs)
    function readCookiePrefs() {
      try {
        const hit = String(document.cookie || '')
          .split('; ')
          .find((part) => part.startsWith(COOKIE_KEY + '='));
        if (!hit) return null;
        return JSON.parse(decodeURIComponent(hit.slice(COOKIE_KEY.length + 1)));
      } catch {
        return null;
      }
    }

    function loadPrefs() {
      let saved = null;
      try {
        saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      } catch {}
      if (!saved || typeof saved !== 'object') {
        saved = readCookiePrefs();
      }
      const modeVal = MODES.includes(saved?.mode)
        ? saved.mode
        : (MODES.includes(CONFIG.defaultMode) ? CONFIG.defaultMode : 'jellyfish');
      const presetVal = PRESETS.some((p) => p.id === saved?.presetId)
        ? saved.presetId
        : defaultPresetId;
      const intensityVal = Number.isFinite(Number(saved?.intensity))
        ? Math.max(20, Math.min(100, Math.round(Number(saved.intensity))))
        : Math.max(20, Math.min(100, Math.round(Number(CONFIG.defaultIntensity) || 80)));

      return {
        enabled: typeof saved?.enabled === 'boolean' ? saved.enabled : true,
        presetId: presetVal,
        mode: modeVal,
        intensity: intensityVal,
        paused: typeof saved?.paused === 'boolean' ? saved.paused : !!reducedMotion.matches,
        glass: typeof saved?.glass === 'boolean' ? saved.glass : (CONFIG.defaultGlass !== false)
      };
    }

    function savePrefs() {
      const json = JSON.stringify(prefs);
      try { localStorage.setItem(STORAGE_KEY, json); } catch {}
      try {
        document.cookie = `${COOKIE_KEY}=${encodeURIComponent(json)}; path=/; max-age=31536000; SameSite=Lax`;
      } catch {}
    }

    let prefs = loadPrefs();
    let alive = true;
    let menuOpen = false;
    let styleEl = null;
    let canvas = null;
    let ctx = null;
    let uiHost = null;
    let shadow = null;
    let observer = null;
    let resizeObserver = null;
    let originalChrome = null;
    let originalChromeCaptured = false;
    let width = window.innerWidth || 1200;
    let height = window.innerHeight || 800;
    let rafId = 0;
    let lastFrame = 0;
    let elapsed = 0;
    let trailTick = 0;
    let resizeRaf = 0;
    let mountTimer = 0;
    const cleanups = [];

    const currentPreset = () => PRESETS.find((p) => p.id === prefs.presetId) || PRESETS[0];

    function listen(target, evt, fn, opts) {
      target.addEventListener(evt, fn, opts);
      cleanups.push(() => target.removeEventListener(evt, fn, opts));
    }

    // Pointer awareness for subtle jellyfish water-current steering
    const pointer = { x: -9999, y: -9999, active: false };

    function randRange(min, max) {
      return min + Math.random() * (max - min);
    }
    function shortestAngle(from, to) {
      let diff = (to - from + Math.PI) % (Math.PI * 2);
      if (diff < 0) diff += Math.PI * 2;
      return diff - Math.PI;
    }

    // Painterly top surface caustic shimmer patches
    const causticPatches = Array.from({ length: 16 }, (_, i) => ({
      x: 0.14 + (i / 15) * 0.74 + Math.sin(i * 2.1) * 0.03,
      y: 0.015 + (((i * 37) % 100) / 100) * 0.065,
      rx: 22 + ((i * 29) % 36),
      ry: 5 + ((i * 17) % 8),
      phase: i * 0.9,
      speed: 0.45 + (i % 4) * 0.12,
      tint: i % 3 === 0 ? 'pearl' : i % 3 === 1 ? 'cyan' : 'violet'
    }));

    // Bottom corner kelp silhouettes (far left & far right framing only)
    const kelps = [
      { x: 0.03, h: 0.24, w: 12, phase: 0.2, lean: 14 },
      { x: 0.075, h: 0.17, w: 9, phase: 1.4, lean: 10 },
      { x: 0.11, h: 0.12, w: 7, phase: 2.6, lean: 8 },
      { x: 0.90, h: 0.15, w: 8, phase: 0.9, lean: -10 },
      { x: 0.94, h: 0.27, w: 13, phase: 2.1, lean: -16 },
      { x: 0.975, h: 0.20, w: 10, phase: 3.3, lean: -12 }
    ];

    // 2-layer bioluminescent plankton & micro-bubbles
    const motes = Array.from({ length: 40 }, (_, i) => {
      const seed = (i * 137.5) % 100;
      return {
        x: ((i * 37 + 13) % 100) / 100,
        y: ((i * 29 + 7) % 100) / 100,
        r: (i % 7 === 0) ? 2.4 + (seed % 10) * 0.18 : 0.9 + (seed % 14) * 0.08,
        bokeh: i % 7 === 0,
        bubble: i % 6 === 0 && i % 7 !== 0,
        vy: 0.0045 + (seed % 11) * 0.0008,
        drift: 0.004 + (seed % 7) * 0.0012,
        phase: i * 0.85,
        tintIdx: i % 3
      };
    });

    // 2 delicate glowing butterflies with fading stardust trails
    const butterflies = [
      { bx: 0.89, by: 0.21, ax: 0.045, ay: 0.055, fx: 0.34, fy: 0.51, phase: 0.4, scale: 1.05, alpha: 0.82, trail: [] },
      { bx: 0.25, by: 0.45, ax: 0.038, ay: 0.048, fx: 0.29, fy: 0.44, phase: 2.7, scale: 0.82, alpha: 0.64, trail: [] }
    ];

    // 5 autonomous steering jellyfish across 3 depth planes (far -> near)
    const JELLY_SPECS = [
      { rx: 0.36, ry: 0.22, scale: 0.44, depth: 0.46, speed: 1.02, angle: 0.35 },
      { rx: 0.77, ry: 0.78, scale: 0.54, depth: 0.58, speed: 1.10, angle: -0.42 },
      { rx: 0.27, ry: 0.35, scale: 0.74, depth: 0.78, speed: 1.22, angle: 0.26 },
      { rx: 0.86, ry: 0.46, scale: 0.90, depth: 0.90, speed: 1.18, angle: -0.34 },
      { rx: 0.19, ry: 0.70, scale: 1.18, depth: 1.00, speed: 1.14, angle: 0.28 }
    ];

    let jellies = [];

    function getViewportScale(baseScale) {
      return baseScale * Math.max(0.84, Math.min(1.24, Math.min(width, height) / 670));
    }

    function pickWaypoint(j) {
      const padX = Math.max(76, width * 0.14);
      const padY = Math.max(76, height * 0.16);
      j.targetX = randRange(padX, Math.max(padX + 20, width - padX));
      j.targetY = randRange(padY, Math.max(padY + 20, height - padY));
      j.decisionTimer = randRange(4.4, 8.8);
    }

    function buildTentacles(j) {
      const sc = getViewportScale(j.scale);
      const tentacles = [];
      const backX = -Math.sin(j.angle);
      const backY = Math.cos(j.angle);
      const rightX = Math.cos(j.angle);
      const rightY = Math.sin(j.angle);

      // Shorter outer/side marginal filaments (45% - 62% of central arms)
      const sidePairs = j.scale > 0.65 ? 3 : 2;
      for (let p = 0; p < sidePairs; p++) {
        for (const dir of [-1, 1]) {
          const frac = dir * (0.56 + (p / Math.max(1, sidePairs - 1)) * 0.38);
          const segs = 7;
          const totalLen = (34 + (sidePairs - 1 - p) * 7 + (p % 2) * 4) * sc;
          const segLen = totalLen / segs;
          const anchorOffX = frac * 26 * sc;
          const anchorOffY = 3.5 * sc + Math.abs(frac) * 1.5 * sc;
          const pts = [];
          for (let s = 0; s <= segs; s++) {
            const flare = dir * (s / segs) * 10 * sc;
            pts.push({
              x: j.x + rightX * (anchorOffX + flare) + backX * (anchorOffY + s * segLen),
              y: j.y + rightY * (anchorOffX + flare) + backY * (anchorOffY + s * segLen)
            });
          }
          tentacles.push({ kind: 'side', frac, dir, segs, segLen, phaseOff: p * 1.15 + (dir > 0 ? 0.65 : 0), pts });
        }
      }

      // Longer sculpted central main oral arms (1.6x - 2.0x side length, longest right in center)
      const centerCount = j.scale > 0.65 ? 5 : 4;
      for (let i = 0; i < centerCount; i++) {
        const frac = (i / (centerCount - 1) - 0.5) * 2;
        const centerWeight = 1 - Math.abs(frac);
        const segs = 9;
        const totalLen = (72 + centerWeight * 36 + (i % 2 === 0 ? 6 : 0)) * sc;
        const segLen = totalLen / segs;
        const anchorOffX = frac * 12.5 * sc;
        const anchorOffY = 2.6 * sc;
        const pts = [];
        for (let s = 0; s <= segs; s++) {
          const curve = Math.sin(s * 0.68 + i * 1.25) * 4.8 * sc;
          pts.push({
            x: j.x + rightX * (anchorOffX + curve) + backX * (anchorOffY + s * segLen),
            y: j.y + rightY * (anchorOffX + curve) + backY * (anchorOffY + s * segLen)
          });
        }
        tentacles.push({ kind: 'main', frac, centerWeight, idx: i, segs, segLen, phaseOff: i * 0.95, pts });
      }

      j.tentacles = tentacles;
    }

    function initJellies() {
      jellies = JELLY_SPECS.map((spec, idx) => {
        const j = {
          x: spec.rx * width,
          y: spec.ry * height,
          vx: Math.sin(spec.angle) * 8,
          vy: -Math.cos(spec.angle) * 8,
          angle: spec.angle,
          targetX: spec.rx * width,
          targetY: spec.ry * height,
          decisionTimer: randRange(1.6, 5.5),
          phase: idx * 1.35 + 0.4,
          speed: spec.speed,
          scale: spec.scale,
          depth: spec.depth,
          tentacles: []
        };
        pickWaypoint(j);
        buildTentacles(j);
        return j;
      });
      for (let step = 0; step < 6; step++) updateJellies(0.03);
    }

    function updateJellies(dt) {
      const marginX = Math.max(66, width * 0.12);
      const marginY = Math.max(66, height * 0.13);

      for (let idx = 0; idx < jellies.length; idx++) {
        const j = jellies[idx];
        const sc = getViewportScale(j.scale);

        j.phase += dt * j.speed * 1.32;
        const cyc = j.phase % (Math.PI * 2);
        const contract = Math.pow(Math.max(0, Math.sin(cyc)), 2.4);

        j.decisionTimer -= dt;
        const distToTarget = Math.hypot(j.targetX - j.x, j.targetY - j.y);
        if (j.decisionTimer <= 0 || distToTarget < 88) pickWaypoint(j);

        let steerX = (j.targetX - j.x) / Math.max(1, distToTarget);
        let steerY = (j.targetY - j.y) / Math.max(1, distToTarget);

        if (j.x < marginX) steerX += ((marginX - j.x) / marginX) * 2.25;
        else if (j.x > width - marginX) steerX -= ((j.x - (width - marginX)) / marginX) * 2.25;
        if (j.y < marginY) steerY += ((marginY - j.y) / marginY) * 2.25;
        else if (j.y > height - marginY) steerY -= ((j.y - (height - marginY)) / marginY) * 2.25;

        for (let otherIdx = 0; otherIdx < jellies.length; otherIdx++) {
          if (otherIdx === idx) continue;
          const o = jellies[otherIdx];
          const dx = j.x - o.x;
          const dy = j.y - o.y;
          const dist = Math.hypot(dx, dy);
          const minDist = 120 * ((j.scale + o.scale) * 0.5);
          if (dist > 0.1 && dist < minDist) {
            const push = ((minDist - dist) / minDist) * 1.55;
            steerX += (dx / dist) * push;
            steerY += (dy / dist) * push;
          }
        }

        if (pointer.active) {
          const dx = j.x - pointer.x;
          const dy = j.y - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 1 && dist < 135) {
            const shy = ((135 - dist) / 135) * 1.4;
            steerX += (dx / dist) * shy;
            steerY += (dy / dist) * shy;
          }
        }

        const steerMag = Math.hypot(steerX, steerY);
        if (steerMag > 0.01) {
          const desiredAngle = Math.atan2(steerX, -steerY);
          const diff = shortestAngle(j.angle, desiredAngle);
          const turnRate = (0.72 + 0.56 * (1 - contract)) * dt;
          j.angle += diff * Math.min(1, turnRate);
        }

        const headX = Math.sin(j.angle);
        const headY = -Math.cos(j.angle);
        const thrust = (42 * contract + 5) * sc;
        j.vx += headX * thrust * dt;
        j.vy += headY * thrust * dt;
        j.vx += Math.sin(elapsed * 0.34 + j.phase * 0.25) * 3.4 * dt;
        j.vy += Math.cos(elapsed * 0.27 + idx) * 2.4 * dt;

        const drag = Math.exp(-1.55 * dt);
        j.vx *= drag;
        j.vy *= drag;

        j.x = Math.max(24, Math.min(width - 24, j.x + j.vx * dt));
        j.y = Math.max(24, Math.min(height - 24, j.y + j.vy * dt));

        const cosA = Math.cos(j.angle);
        const sinA = Math.sin(j.angle);
        const rx = 25 * sc * (1 - 0.14 * contract);

        for (const tn of j.tentacles) {
          const pts = tn.pts;
          const localX = tn.kind === 'main' ? tn.frac * rx * 0.52 : tn.frac * rx * 0.94;
          const localY = (tn.kind === 'main' ? 2.5 : 3.2) * sc;

          pts[0].x = j.x + localX * cosA - localY * sinA;
          pts[0].y = j.y + localX * sinA + localY * cosA;

          const backDirX = -sinA;
          const backDirY = cosA;
          const rightDirX = cosA;
          const rightDirY = sinA;

          for (let s = 1; s < pts.length; s++) {
            const prev = pts[s - 1];
            const cur = pts[s];
            const p = s / tn.segs;
            const swayAmp = (tn.kind === 'main' ? 14 : 18) * sc * p;
            const wave = Math.sin(elapsed * 1.85 + j.phase * 0.65 - s * 0.6 + tn.phaseOff) * swayAmp;
            const sideFlare = tn.kind === 'side' ? tn.dir * 9.5 * sc * p : 0;

            cur.x += (backDirX * 14 * sc + rightDirX * (wave + sideFlare)) * dt;
            cur.y += (backDirY * 14 * sc + rightDirY * (wave + sideFlare)) * dt;

            const dx = cur.x - prev.x;
            const dy = cur.y - prev.y;
            const d = Math.hypot(dx, dy) || 0.001;
            const targetDist = tn.segLen * (tn.kind === 'main' ? 1 + 0.04 * contract : 1);
            cur.x = prev.x + (dx / d) * targetDist;
            cur.y = prev.y + (dy / d) * targetDist;
          }
        }
      }
    }

    function traceSmoothPath(pts) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i].x + pts[i + 1].x) * 0.5;
        const my = (pts[i].y + pts[i + 1].y) * 0.5;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last.x, last.y);
    }

    function drawRuffledRibbon(pts, baseWidth, t, phaseOff, fillStyle, strokeStyle) {
      const leftPts = [];
      const rightPts = [];
      const n = pts.length;
      for (let i = 0; i < n; i++) {
        const p = i / (n - 1);
        const prev = pts[Math.max(0, i - 1)];
        const next = pts[Math.min(n - 1, i + 1)];
        const tx = next.x - prev.x;
        const ty = next.y - prev.y;
        const len = Math.hypot(tx, ty) || 1;
        const nx = -ty / len;
        const ny = tx / len;
        const ruffle = 1 + 0.24 * Math.sin(i * 1.9 + t * 2.4 + phaseOff);
        const halfW = Math.max(0.35, baseWidth * (1 - p * 0.86) * ruffle);
        leftPts.push({ x: pts[i].x + nx * halfW, y: pts[i].y + ny * halfW });
        rightPts.push({ x: pts[i].x - nx * halfW, y: pts[i].y - ny * halfW });
      }
      ctx.beginPath();
      ctx.moveTo(leftPts[0].x, leftPts[0].y);
      for (let i = 1; i < n - 1; i++) {
        const mx = (leftPts[i].x + leftPts[i + 1].x) * 0.5;
        const my = (leftPts[i].y + leftPts[i + 1].y) * 0.5;
        ctx.quadraticCurveTo(leftPts[i].x, leftPts[i].y, mx, my);
      }
      ctx.lineTo(pts[n - 1].x, pts[n - 1].y);
      for (let i = n - 2; i >= 1; i--) {
        const mx = (rightPts[i].x + rightPts[i - 1].x) * 0.5;
        const my = (rightPts[i].y + rightPts[i - 1].y) * 0.5;
        ctx.quadraticCurveTo(rightPts[i].x, rightPts[i].y, mx, my);
      }
      ctx.lineTo(rightPts[0].x, rightPts[0].y);
      ctx.closePath();
      ctx.fillStyle = fillStyle;
      ctx.fill();
      if (strokeStyle) {
        ctx.strokeStyle = strokeStyle;
        ctx.lineWidth = 0.65;
        ctx.stroke();
      }
    }

    function drawAtmosphere(t, preset, intensity) {
      const o = preset.ocean;
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0.0, o.top);
      grad.addColorStop(0.18, o.upperMid);
      grad.addColorStop(0.45, o.mid);
      grad.addColorStop(0.75, o.lowerMid);
      grad.addColorStop(1.0, o.bottom);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      const wash1 = ctx.createRadialGradient(width * 0.52, height * 0.08, 12, width * 0.52, height * 0.14, width * 0.58);
      wash1.addColorStop(0, `rgba(${o.washTopRgb}, ${0.18 * intensity})`);
      wash1.addColorStop(0.5, `rgba(${o.washTopRgb}, ${0.07 * intensity})`);
      wash1.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = wash1;
      ctx.fillRect(0, 0, width, height);

      const wash2 = ctx.createRadialGradient(width * 0.84, height * 0.78, 10, width * 0.84, height * 0.78, width * 0.45);
      wash2.addColorStop(0, `rgba(${o.washBottomRgb}, ${0.11 * intensity})`);
      wash2.addColorStop(0.6, `rgba(${o.washBottomRgb}, ${0.045 * intensity})`);
      wash2.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = wash2;
      ctx.fillRect(0, 0, width, height);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      const sunX = width * 0.55 + Math.sin(t * 0.26) * 26;
      const sunBloom = ctx.createRadialGradient(sunX, -14, 10, sunX, 20, width * 0.44);
      sunBloom.addColorStop(0, `rgba(${o.causticRgb}, ${0.14 * intensity})`);
      sunBloom.addColorStop(0.32, `rgba(${o.primaryRgb}, ${0.085 * intensity})`);
      sunBloom.addColorStop(0.68, `rgba(${o.accentRgb}, ${0.03 * intensity})`);
      sunBloom.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = sunBloom;
      ctx.fillRect(0, 0, width, height * 0.45);

      for (const c of causticPatches) {
        const cx = c.x * width + Math.sin(t * c.speed + c.phase) * 18;
        const cy = c.y * height + Math.cos(t * c.speed * 0.8 + c.phase) * 5;
        const breath = 0.55 + 0.45 * Math.sin(t * (c.speed * 1.4) + c.phase);
        const a = breath * 0.085 * intensity;
        const col = c.tint === 'pearl'
          ? `rgba(${o.causticRgb}, ${a})`
          : c.tint === 'cyan'
          ? `rgba(${o.primaryRgb}, ${a * 0.95})`
          : `rgba(${o.accentRgb}, ${a * 0.72})`;
        ctx.beginPath();
        ctx.ellipse(cx, cy, c.rx * (0.9 + 0.16 * breath), c.ry, Math.sin(c.phase) * 0.18, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
      }

      for (let i = 0; i < 6; i++) {
        const sway = Math.sin(t * (0.2 + i * 0.04) + i * 1.5) * 30;
        const breath = 0.7 + 0.3 * Math.sin(t * (0.38 + i * 0.07) + i * 2.1);
        const topX = width * (0.18 + i * 0.135) + sway;
        const spread = 36 + (i % 3) * 14;
        const rayGrad = ctx.createLinearGradient(topX, 0, topX - 65, height * 0.9);
        rayGrad.addColorStop(0, `rgba(${o.causticRgb}, ${0.042 * breath * intensity})`);
        rayGrad.addColorStop(0.4, `rgba(${o.primaryRgb}, ${0.024 * breath * intensity})`);
        rayGrad.addColorStop(0.75, `rgba(${o.accentRgb}, ${0.01 * breath * intensity})`);
        rayGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = rayGrad;
        ctx.beginPath();
        ctx.moveTo(topX - spread * 0.35, 0);
        ctx.lineTo(topX + spread * 0.35, 0);
        ctx.lineTo(topX - 42 + spread * 1.55, height);
        ctx.lineTo(topX - 88 - spread * 0.75, height);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      for (const k of kelps) {
        const baseX = k.x * width;
        const baseY = height + 8;
        const kh = k.h * height;
        const sway1 = Math.sin(t * 0.55 + k.phase) * 14 + k.lean;
        const sway2 = Math.sin(t * 0.72 + k.phase - 0.8) * 20 + k.lean * 1.3;
        const tipX = baseX + sway2;
        const tipY = baseY - kh;

        ctx.beginPath();
        ctx.moveTo(baseX - k.w * 0.6, baseY);
        ctx.bezierCurveTo(baseX - k.w * 0.4 + sway1 * 0.4, baseY - kh * 0.4, baseX + sway1 * 0.85, baseY - kh * 0.75, tipX, tipY);
        ctx.bezierCurveTo(baseX + k.w * 0.55 + sway1 * 0.85, baseY - kh * 0.7, baseX + k.w * 0.75 + sway1 * 0.35, baseY - kh * 0.35, baseX + k.w * 0.6, baseY);
        ctx.closePath();

        const kelpGrad = ctx.createLinearGradient(tipX, tipY, baseX, baseY);
        kelpGrad.addColorStop(0, `rgba(${o.kelpTopRgb}, ${0.42 * intensity})`);
        kelpGrad.addColorStop(0.55, `rgba(${o.kelpMidRgb}, 0.58)`);
        kelpGrad.addColorStop(1, `rgba(${o.kelpBottomRgb}, 0.78)`);
        ctx.fillStyle = kelpGrad;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(baseX - k.w * 0.55, baseY);
        ctx.bezierCurveTo(baseX - k.w * 0.35 + sway1 * 0.4, baseY - kh * 0.4, baseX + sway1 * 0.85, baseY - kh * 0.75, tipX, tipY);
        ctx.strokeStyle = `rgba(${o.primaryRgb}, ${0.09 * intensity})`;
        ctx.lineWidth = 0.85;
        ctx.stroke();
      }
    }

    function drawJellyfish(j, t, preset, intensity) {
      const o = preset.ocean;
      const cyc = j.phase % (Math.PI * 2);
      const contract = Math.pow(Math.max(0, Math.sin(cyc)), 2.4);
      const relax = Math.sin(cyc - 0.65);

      const centerDist = Math.abs(j.x / width - 0.56);
      const calmFactor = centerDist < 0.21 ? 0.52 : 1.0;
      const alpha = intensity * j.depth * calmFactor;
      if (alpha < 0.03) return;

      const sc = getViewportScale(j.scale);
      const rx = 25 * sc * (1 - 0.14 * contract + 0.05 * relax);
      const ry = 18.5 * sc * (1 + 0.13 * contract - 0.04 * relax);

      for (const tn of j.tentacles) {
        const pts = tn.pts;
        const p0 = pts[0];
        const pEnd = pts[pts.length - 1];
        if (tn.kind === 'side') {
          const sideGrad = ctx.createLinearGradient(p0.x, p0.y, pEnd.x, pEnd.y);
          sideGrad.addColorStop(0, `rgba(${o.primaryRgb}, ${0.44 * alpha})`);
          sideGrad.addColorStop(0.55, `rgba(${o.accentRgb}, ${0.24 * alpha})`);
          sideGrad.addColorStop(1, `rgba(${o.primaryRgb}, 0)`);
          traceSmoothPath(pts);
          ctx.strokeStyle = sideGrad;
          ctx.lineWidth = Math.max(0.6, 1.05 * sc);
          ctx.lineCap = 'round';
          ctx.stroke();

          if (j.scale > 0.65) {
            const mid = pts[Math.floor(pts.length * 0.55)];
            ctx.fillStyle = `rgba(${o.causticRgb}, ${0.48 * alpha})`;
            ctx.beginPath();
            ctx.arc(mid.x, mid.y, 0.8 * sc, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          const bodyGrad = ctx.createLinearGradient(p0.x, p0.y, pEnd.x, pEnd.y);
          if (tn.idx % 2 === 0) {
            bodyGrad.addColorStop(0, `rgba(${o.bellDeepRgb}, ${(0.48 + 0.08 * tn.centerWeight) * alpha})`);
            bodyGrad.addColorStop(0.5, `rgba(${o.accentRgb}, ${0.3 * alpha})`);
            bodyGrad.addColorStop(1, `rgba(${o.bellDeepRgb}, 0)`);
          } else {
            bodyGrad.addColorStop(0, `rgba(${o.accentRgb}, ${(0.42 + 0.08 * tn.centerWeight) * alpha})`);
            bodyGrad.addColorStop(0.5, `rgba(${o.primaryRgb}, ${0.26 * alpha})`);
            bodyGrad.addColorStop(1, `rgba(${o.accentRgb}, 0)`);
          }

          drawRuffledRibbon(
            pts,
            (3.1 + tn.centerWeight * 1.1) * sc,
            t,
            tn.phaseOff,
            bodyGrad,
            `rgba(${o.primaryRgb}, ${0.18 * alpha})`
          );

          const spineGrad = ctx.createLinearGradient(p0.x, p0.y, pEnd.x, pEnd.y);
          spineGrad.addColorStop(0, `rgba(${o.causticRgb}, ${0.44 * alpha})`);
          spineGrad.addColorStop(0.45, `rgba(${o.primaryRgb}, ${0.34 * alpha})`);
          spineGrad.addColorStop(1, `rgba(${o.accentRgb}, 0)`);
          traceSmoothPath(pts);
          ctx.strokeStyle = spineGrad;
          ctx.lineWidth = Math.max(0.55, 1.0 * sc);
          ctx.lineCap = 'round';
          ctx.stroke();

          if (j.scale > 0.58) {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            for (let s = 2; s <= pts.length - 2; s += 2) {
              const p = s / tn.segs;
              const tw = 0.55 + 0.45 * Math.sin(t * 2.5 + s * 1.4 + tn.phaseOff);
              ctx.fillStyle = `rgba(${o.causticRgb}, ${(1 - p * 0.65) * 0.64 * tw * alpha})`;
              ctx.beginPath();
              ctx.arc(pts[s].x, pts[s].y, 1.0 * sc, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          }
        }
      }

      ctx.save();
      ctx.translate(j.x, j.y);
      ctx.rotate(j.angle);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const auraR = 58 * sc;
      const aura = ctx.createRadialGradient(0, -2 * sc, 2 * sc, 0, 4 * sc, auraR);
      aura.addColorStop(0, `rgba(${o.primaryRgb}, ${(0.2 + 0.1 * contract) * alpha})`);
      aura.addColorStop(0.42, `rgba(${o.accentRgb}, ${(0.12 + 0.04 * contract) * alpha})`);
      aura.addColorStop(0.78, `rgba(${o.bellDeepRgb}, ${0.04 * alpha})`);
      aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 4 * sc, auraR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const skirtFlare = rx * (1.16 - 0.1 * contract);
      const lobes = 6;
      const rimDrop = 3.2 * sc * (1 - 0.32 * contract);
      ctx.beginPath();
      ctx.moveTo(-skirtFlare, 1.5 * sc);
      ctx.bezierCurveTo(-rx * 0.92, -ry * 0.34, -rx * 0.88, -ry * 1.14, 0, -ry * 1.14);
      ctx.bezierCurveTo(rx * 0.88, -ry * 1.14, rx * 0.92, -ry * 0.34, skirtFlare, 1.5 * sc);
      for (let l = lobes - 1; l >= 0; l--) {
        const x1 = -skirtFlare + ((l + 1) / lobes) * (skirtFlare * 2);
        const x0 = -skirtFlare + (l / lobes) * (skirtFlare * 2);
        const xm = (x0 + x1) * 0.5;
        const lobeWave = Math.sin(cyc - 0.5 + l * 0.85) * 1.3 * sc;
        ctx.quadraticCurveTo(xm, rimDrop + lobeWave, x0, 1.6 * sc);
      }
      ctx.closePath();

      const bellGrad = ctx.createRadialGradient(-rx * 0.18, -ry * 0.62, 1.5 * sc, 0, -ry * 0.16, skirtFlare * 1.18);
      bellGrad.addColorStop(0, `rgba(${o.causticRgb}, ${(0.44 + 0.08 * contract) * alpha})`);
      bellGrad.addColorStop(0.26, `rgba(${o.primaryRgb}, ${0.38 * alpha})`);
      bellGrad.addColorStop(0.56, `rgba(${o.bellDeepRgb}, ${0.36 * alpha})`);
      bellGrad.addColorStop(0.84, `rgba(${o.accentRgb}, ${0.26 * alpha})`);
      bellGrad.addColorStop(1, `rgba(${o.bellShadowRgb}, ${0.22 * alpha})`);
      ctx.fillStyle = bellGrad;
      ctx.fill();

      for (let lb = -1.5; lb <= 1.5; lb += 1) {
        ctx.beginPath();
        ctx.ellipse(lb * rx * 0.31, -ry * 0.43, rx * 0.145, ry * 0.25, lb * 0.18, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${o.bellShadowRgb}, ${0.3 * alpha})`;
        ctx.fill();
      }

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      const coreGrad = ctx.createRadialGradient(0, -ry * 0.34, 1, 0, -ry * 0.26, rx * 0.58);
      coreGrad.addColorStop(0, `rgba(${o.causticRgb}, ${(0.46 + 0.18 * contract) * alpha})`);
      coreGrad.addColorStop(0.45, `rgba(${o.accentRgb}, ${(0.28 + 0.08 * contract) * alpha})`);
      coreGrad.addColorStop(0.8, `rgba(${o.primaryRgb}, ${0.12 * alpha})`);
      coreGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.ellipse(0, -ry * 0.3, rx * 0.56, ry * 0.44, 0, 0, Math.PI * 2);
      ctx.fill();

      // 4-petal translucent crown rosette at apex
      ctx.save();
      ctx.translate(0, -ry * 0.87);
      ctx.strokeStyle = `rgba(${o.primaryRgb}, ${(0.46 + 0.16 * contract) * alpha})`;
      ctx.lineWidth = 0.9 * Math.max(0.7, sc);
      for (let p = 0; p < 4; p++) {
        const ang = (p * Math.PI) / 2 + 0.4;
        ctx.beginPath();
        ctx.ellipse(Math.cos(ang) * 4.3 * sc, Math.sin(ang) * 1.9 * sc, 4.5 * sc, 1.75 * sc, ang * 0.35, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = `rgba(${o.causticRgb}, ${0.62 * alpha})`;
      ctx.beginPath();
      ctx.arc(0, 0, 1.3 * sc, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = `rgba(${o.primaryRgb}, ${0.22 * alpha})`;
      ctx.lineWidth = 0.7;
      for (let r = -2; r <= 2; r++) {
        ctx.beginPath();
        ctx.moveTo(r * rx * 0.11, -ry * 0.85);
        ctx.quadraticCurveTo(r * rx * 0.37, -ry * 0.44, r * skirtFlare * 0.38, 0.8 * sc);
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.moveTo(-skirtFlare * 0.9, -0.3 * sc);
      ctx.quadraticCurveTo(0, 2.3 * sc, skirtFlare * 0.9, -0.3 * sc);
      ctx.strokeStyle = `rgba(${o.causticRgb}, ${(0.3 + 0.12 * contract) * alpha})`;
      ctx.lineWidth = 0.85;
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(-rx * 0.32, -ry * 0.58, rx * 0.25, ry * 0.11, -0.45, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${o.causticRgb}, ${0.34 * alpha})`;
      ctx.fill();

      if (j.scale > 0.55) {
        ctx.fillStyle = `rgba(${o.causticRgb}, ${0.65 * alpha})`;
        for (let d = -3; d <= 3; d++) {
          const dx = d * skirtFlare * 0.24;
          const dy = -1.6 * sc + (Math.abs(d) % 2) * 1.9 * sc;
          ctx.beginPath();
          ctx.arc(dx, dy, 0.9 * sc, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      ctx.beginPath();
      ctx.moveTo(-skirtFlare, 1.5 * sc);
      ctx.bezierCurveTo(-rx * 0.92, -ry * 0.34, -rx * 0.88, -ry * 1.14, 0, -ry * 1.14);
      ctx.bezierCurveTo(rx * 0.88, -ry * 1.14, rx * 0.92, -ry * 0.34, skirtFlare, 1.5 * sc);
      ctx.strokeStyle = `rgba(${o.primaryRgb}, ${(0.48 + 0.16 * contract) * alpha})`;
      ctx.lineWidth = 1.0 * Math.max(0.75, sc);
      ctx.stroke();

      ctx.restore();
    }

    function drawButterflies(t, preset, intensity, updateTrails) {
      const o = preset.ocean;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const b of butterflies) {
        const cx = (b.bx + Math.sin(t * b.fx + b.phase) * b.ax) * width;
        const cy = (b.by + Math.sin(t * b.fy + b.phase * 1.4) * b.ay) * height;
        const dx = Math.cos(t * b.fx + b.phase) * b.ax * b.fx;
        const dy = Math.cos(t * b.fy + b.phase * 1.4) * b.ay * b.fy;
        const rot = Math.atan2(dy, dx) * 0.35 + (b.bx > 0.5 ? -0.25 : 0.25);
        const alpha = intensity * b.alpha;

        if (updateTrails) {
          b.trail.unshift({ x: cx, y: cy });
          if (b.trail.length > 7) b.trail.pop();
        }

        for (let i = 1; i < b.trail.length; i++) {
          const p = i / b.trail.length;
          const pt = b.trail[i];
          ctx.fillStyle = i % 2 === 0
            ? `rgba(${o.primaryRgb}, ${(1 - p) * 0.38 * alpha})`
            : `rgba(${o.causticRgb}, ${(1 - p) * 0.34 * alpha})`;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, (1.5 - p * 0.9) * b.scale, 0, Math.PI * 2);
          ctx.fill();
        }

        const flap = 0.52 + 0.48 * Math.abs(Math.sin(t * 2.1 + b.phase));
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.scale(b.scale, b.scale);

        const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 34);
        glow.addColorStop(0, `rgba(${o.primaryRgb}, ${0.32 * alpha})`);
        glow.addColorStop(0.45, `rgba(${o.accentRgb}, ${0.2 * alpha})`);
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, 34, 0, Math.PI * 2);
        ctx.fill();

        for (const dir of [-1, 1]) {
          ctx.fillStyle = `rgba(${o.accentRgb}, ${0.38 * alpha})`;
          ctx.beginPath();
          ctx.ellipse(dir * 8.5 * flap, -3.8, 9.6 * flap, 5.8, dir * 0.38, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = `rgba(${o.primaryRgb}, ${0.42 * alpha})`;
          ctx.beginPath();
          ctx.ellipse(dir * 5.8 * flap, 3.8, 6.2 * flap, 4.0, -dir * 0.3, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = `rgba(${o.causticRgb}, ${0.52 * alpha})`;
          ctx.beginPath();
          ctx.arc(dir * 6.8 * flap, -3.0, 1.6 * flap, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();
    }

    function drawFrame(t, stepTrails = false) {
      if (!ctx || !canvas || !prefs.enabled) return;
      const preset = currentPreset();
      const intensity = prefs.intensity / 100;
      const o = preset.ocean;
      const c = preset.colors;

      drawAtmosphere(t, preset, intensity);

      if (prefs.mode === 'jellyfish') {
        for (const j of jellies) drawJellyfish(j, t, preset, intensity);
        drawButterflies(t, preset, intensity, stepTrails);
      }

      if (prefs.mode !== 'static') {
        const motePalette = [c.primary, c.accent, c.caustic];
        for (const m of motes) {
          const mx = (((m.x + Math.sin(t * 0.38 + m.phase) * m.drift) % 1) + 1) % 1 * width;
          const my = (((m.y - t * m.vy) % 1) + 1) % 1 * height;
          const centerDist = Math.abs(mx / width - 0.56);
          const calmFactor = centerDist < 0.22 ? 0.4 : 1.0;
          const twinkle = 0.48 + 0.52 * Math.sin(t * 1.35 + m.phase);
          const a = intensity * calmFactor * twinkle;

          if (m.bokeh) {
            const g = ctx.createRadialGradient(mx, my, 0.2, mx, my, m.r * 3.4);
            g.addColorStop(0, `rgba(${o.primaryRgb}, ${0.24 * a})`);
            g.addColorStop(0.5, `rgba(${o.accentRgb}, ${0.1 * a})`);
            g.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(mx, my, m.r * 3.4, 0, Math.PI * 2);
            ctx.fill();
          } else if (m.bubble) {
            ctx.beginPath();
            ctx.arc(mx, my, m.r + 0.9, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(237, 245, 255, ${0.26 * a})`;
            ctx.lineWidth = 0.8;
            ctx.stroke();
            ctx.fillStyle = `rgba(${o.causticRgb}, ${0.42 * a})`;
            ctx.beginPath();
            ctx.arc(mx - m.r * 0.35, my - m.r * 0.35, 0.45, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.save();
            ctx.globalAlpha = 0.58 * a;
            ctx.fillStyle = motePalette[m.tintIdx];
            ctx.beginPath();
            ctx.arc(mx, my, m.r, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }
      }
    }

    function stopLoop() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    function tick(now) {
      rafId = 0;
      if (!alive || !prefs.enabled || prefs.paused || prefs.mode === 'static' || document.hidden) return;
      if (now - lastFrame >= 33) {
        const dt = Math.min((now - lastFrame) / 1000, 0.06);
        lastFrame = now;
        elapsed += dt;
        trailTick++;
        if (prefs.mode === 'jellyfish') updateJellies(dt);
        drawFrame(elapsed, trailTick % 3 === 0);
      }
      rafId = requestAnimationFrame(tick);
    }

    function schedule() {
      stopLoop();
      if (!alive || !prefs.enabled) return;
      drawFrame(elapsed, false);
      if (!prefs.paused && prefs.mode !== 'static' && !document.hidden) {
        lastFrame = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    }

    function resizeCanvas() {
      if (!canvas || !ctx) return;
      const oldW = width;
      const oldH = height;
      width = Math.max(240, Math.round(window.innerWidth || document.documentElement.clientWidth || 1200));
      height = Math.max(200, Math.round(window.innerHeight || document.documentElement.clientHeight || 800));
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (!jellies.length) {
        initJellies();
      } else if (oldW > 0 && oldH > 0) {
        const sx = width / oldW;
        const sy = height / oldH;
        for (const j of jellies) {
          j.x = Math.max(30, Math.min(width - 30, j.x * sx));
          j.y = Math.max(30, Math.min(height - 30, j.y * sy));
          j.targetX = Math.max(50, Math.min(width - 50, j.targetX * sx));
          j.targetY = Math.max(50, Math.min(height - 50, j.targetY * sy));
          buildTentacles(j);
        }
      }
      if (prefs.enabled) drawFrame(elapsed, false);
    }

    function sampleOriginalChrome() {
      if (originalChromeCaptured) return;
      const el = document.querySelector('.agy-shell') || document.body;
      if (!el) return;
      const cs = getComputedStyle(el);
      originalChrome = {
        color: cs.getPropertyValue('--background').trim() || '#101010',
        symbolColor: cs.getPropertyValue('--foreground').trim() || '#cccccc'
      };
      originalChromeCaptured = true;
    }

    function buildThemeCss(preset, glass) {
      const c = preset.colors;
      const o = preset.ocean;
      const tokens = {
        background: c.background,
        foreground: c.foreground,
        'secondary-foreground': c.muted,
        'muted-foreground': c.muted,
        muted: c.card,
        card: c.card,
        'card-border': c.border,
        border: c.border,
        sidebar: c.sidebar,
        'sidebar-muted': c.card,
        'sidebar-secondary': c.panel,
        'sidebar-accent': c.card,
        'sidebar-accent-foreground': c.foreground,
        'sidebar-border': c.border,
        primary: c.primary,
        'primary-foreground': c.background,
        'cta-foreground': c.background,
        popover: c.panel,
        'popover-foreground': c.foreground,
        accent: c.card,
        'accent-foreground': c.foreground,
        secondary: `color-mix(in srgb, ${c.primary} 16%, ${c.panel})`,
        input: c.border,
        ring: c.primary,
        surface: c.background,
        'surface-base': c.background,
        'surface-elevated': c.panel,
        'surface-1': c.panel,
        'surface-2': c.card,
        'surface-3': c.card,
        'surface-hover': `rgba(${o.primaryRgb}, 0.08)`,
        'surface-active': `rgba(${o.primaryRgb}, 0.16)`
      };
      const decls = Object.entries(tokens)
        .flatMap(([k, v]) => [`--${k}:${v}!important`, `--color-${k}:${v}!important`])
        .join(';');

      const blurRule = glass
        ? 'backdrop-filter:blur(16px) saturate(125%)!important;-webkit-backdrop-filter:blur(16px) saturate(125%)!important;'
        : 'backdrop-filter:none!important;-webkit-backdrop-filter:none!important;';

      const sidebarBg = glass
        ? `linear-gradient(180deg, color-mix(in srgb, ${c.sidebar} 64%, transparent), color-mix(in srgb, ${c.background} 74%, transparent))`
        : c.sidebar;
      const topbarBg = glass
        ? `linear-gradient(180deg, color-mix(in srgb, ${c.background} 76%, transparent), color-mix(in srgb, ${c.background} 56%, transparent))`
        : c.background;
      const composerBg = glass
        ? `linear-gradient(180deg, color-mix(in srgb, ${c.panel} 76%, transparent), color-mix(in srgb, ${c.background} 84%, transparent))`
        : c.panel;
      const sidePanelBg = glass
        ? `color-mix(in srgb, ${c.panel} 78%, transparent)`
        : c.panel;
      const menuBg = glass
        ? `color-mix(in srgb, ${c.panel} 90%, transparent)`
        : c.panel;

      return `
        html[data-abyssal-theme] {
          ${decls};
          background: ${c.background} !important;
          background-color: ${c.background} !important;
          color-scheme: dark !important;
        }
        body[data-abyssal-theme],
        body[data-abyssal-theme] #root,
        body[data-abyssal-theme] #root .dark,
        body[data-abyssal-theme] #root .light,
        body[data-abyssal-theme] .agy-shell {
          ${decls};
          --editor-code-block-background: ${c.codeBg} !important;
          --code-foreground: ${c.codeString} !important;
          --editor-selection-background: rgba(${o.primaryRgb}, 0.22) !important;
          --color-selection-background: rgba(${o.primaryRgb}, 0.22) !important;
          --focus-ring-color: ${c.primary} !important;
          --titlebar-background: transparent !important;
          --titlebar-foreground: ${c.foreground} !important;
          --vscode-titleBar-activeBackground: transparent !important;
          --vscode-titleBar-activeForeground: ${c.foreground} !important;
          --vscode-titleBar-inactiveBackground: transparent !important;
          --vscode-titleBar-inactiveForeground: ${c.muted} !important;
          color-scheme: dark !important;
          color: ${c.foreground};
        }
        body[data-abyssal-theme],
        body[data-abyssal-theme] #root,
        body[data-abyssal-theme] .agy-shell,
        body[data-abyssal-theme] .agy-inset-shell,
        body[data-abyssal-theme] .agy-sheet,
        body[data-abyssal-theme] .bg-sidebar,
        body[data-abyssal-theme] .agy-sheet[data-sheet-inset] [data-main-content-body],
        body[data-abyssal-theme] .md-sticky-message-bleed,
        body[data-abyssal-theme] .md-sticky-message-bleed::before,
        body[data-abyssal-theme] .md-sticky-message-bleed::after {
          background: transparent !important;
          background-color: transparent !important;
        }
        body[data-abyssal-theme] .agy-shell {
          position: relative !important;
          isolation: isolate !important;
        }
        body[data-abyssal-theme] .agy-sheet {
          isolation: isolate !important;
          text-shadow: 0 1px 8px rgba(2, 5, 13, 0.88);
        }
        body[data-abyssal-theme] .agy-shell > .shrink-0 {
          position: relative !important;
          z-index: 30 !important;
          background: ${topbarBg} !important;
          ${blurRule}
          border-bottom: 1px solid rgba(${o.primaryRgb}, 0.13) !important;
        }
        body[data-abyssal-theme] .agy-inset-shell > div:first-child > div:first-child,
        body[data-abyssal-theme] [aria-label="Sidebar"],
        body[data-abyssal-theme] nav.bg-sidebar {
          background: ${sidebarBg} !important;
          ${blurRule}
          border-right: 1px solid rgba(${o.primaryRgb}, 0.12) !important;
        }
        body[data-abyssal-theme] .agy-sidebar-row {
          --row-bg: transparent !important;
        }
        body[data-abyssal-theme] .agy-sidebar-row:hover:not(.bg-sidebar-secondary) {
          background-color: rgba(${o.primaryRgb}, 0.08) !important;
        }
        body[data-abyssal-theme] .agy-sidebar-row.bg-sidebar-secondary,
        body[data-abyssal-theme] .agy-sidebar-row[data-active="true"],
        body[data-abyssal-theme] .agy-sidebar-row[data-selected="true"],
        body[data-abyssal-theme] .agy-sidebar-row[aria-current="page"] {
          background: linear-gradient(90deg, rgba(${o.primaryRgb}, 0.15), rgba(${o.accentRgb}, 0.11)) !important;
          border: 1px solid rgba(${o.primaryRgb}, 0.28) !important;
          box-shadow: inset 2px 0 0 ${c.primary}, 0 4px 14px rgba(2, 6, 16, 0.28) !important;
        }
        body[data-abyssal-theme] .surface-composer {
          background: ${composerBg} !important;
          border: 1px solid rgba(${o.primaryRgb}, 0.22) !important;
          box-shadow: inset 0 1px 0 rgba(${o.primaryRgb}, 0.1), 0 14px 36px rgba(2, 5, 14, 0.58), 0 0 0 1px rgba(${o.accentRgb}, 0.1) !important;
          ${blurRule}
          text-shadow: none !important;
        }
        body[data-abyssal-theme] .surface-composer:focus-within {
          border-color: rgba(${o.primaryRgb}, 0.46) !important;
          box-shadow: inset 0 1px 0 rgba(${o.primaryRgb}, 0.16), 0 16px 40px rgba(2, 5, 14, 0.64), 0 0 0 3px rgba(${o.primaryRgb}, 0.1) !important;
        }
        body[data-abyssal-theme] .surface-composer-card {
          background-color: color-mix(in srgb, ${c.card} ${glass ? '76%' : '100%'}, transparent) !important;
          box-shadow: none !important;
        }
        body[data-abyssal-theme] .agy-user-bubble {
          background: linear-gradient(135deg, color-mix(in srgb, ${c.card} ${glass ? '74%' : '100%'}, transparent), color-mix(in srgb, ${c.panel} ${glass ? '82%' : '100%'}, transparent)) !important;
          border: 1px solid rgba(${o.primaryRgb}, 0.18) !important;
          color: ${c.foreground} !important;
          text-shadow: none !important;
        }
        body[data-abyssal-theme] .agy-inset-shell [data-side-panel-body] {
          background-color: ${sidePanelBg} !important;
          ${blurRule}
          border-left: 1px solid rgba(${o.primaryRgb}, 0.14) !important;
        }
        body[data-abyssal-theme] .surface-opaque,
        body[data-abyssal-theme] .border-menu-border,
        body[data-abyssal-theme] [role="menu"],
        body[data-abyssal-theme] [data-radix-menu-content] {
          background-color: ${menuBg} !important;
          ${blurRule}
          border: 1px solid rgba(${o.primaryRgb}, 0.2) !important;
          box-shadow: 0 14px 36px rgba(2, 5, 14, 0.56) !important;
        }
        body[data-abyssal-theme] pre,
        body[data-abyssal-theme] code {
          --syntax-string: ${c.codeString};
          --syntax-keyword: ${c.codeKeyword};
          --syntax-comment: ${c.codeComment};
        }
        body[data-abyssal-theme] .agy-sheet [class*="bottom-0"][class*="pointer-events-none"] {
          background-image: none !important;
        }
        body[data-abyssal-theme] .surface-composer,
        body[data-abyssal-theme] iframe,
        body[data-abyssal-theme] embed,
        body[data-abyssal-theme] object,
        body[data-abyssal-theme] .monaco-editor,
        body[data-abyssal-theme] .monaco-editor *,
        body[data-abyssal-theme] [class*="artifact" i],
        body[data-abyssal-theme] [class*="artifact" i] *,
        body[data-abyssal-theme] .markdown-body,
        body[data-abyssal-theme] .prose {
          text-shadow: none !important;
        }
        body[data-abyssal-theme] iframe,
        body[data-abyssal-theme] [class*="artifact" i] {
          isolation: isolate;
        }
        body[data-abyssal-theme] ::selection {
          background: rgba(${o.primaryRgb}, 0.26) !important;
        }
        body[data-abyssal-theme] ::-webkit-scrollbar-thumb {
          background: rgba(${o.primaryRgb}, 0.24) !important;
          border-radius: 999px;
        }
        body[data-abyssal-theme] input,
        body[data-abyssal-theme] textarea,
        body[data-abyssal-theme] [contenteditable="true"] {
          caret-color: ${c.primary} !important;
        }
      `;
    }

    function applyTheme() {
      const preset = currentPreset();
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'agy-abyssal-theme-style';
        (document.head || document.documentElement).appendChild(styleEl);
      }

      if (prefs.enabled) {
        document.documentElement.dataset.abyssalTheme = preset.id;
        if (document.body) document.body.dataset.abyssalTheme = preset.id;
        styleEl.textContent = buildThemeCss(preset, prefs.glass);
        document.documentElement.classList.remove('abyssal-theme-on');
        document.documentElement.classList.add('abyssal-theme-on');
        if (canvas) canvas.hidden = false;
        windowAPI?.setTitleBarOverlay?.({
          color: preset.colors.titlebar,
          symbolColor: preset.colors.foreground
        })?.catch?.(() => {});
        schedule();
      } else {
        delete document.documentElement.dataset.abyssalTheme;
        if (document.body) delete document.body.dataset.abyssalTheme;
        styleEl.textContent = '';
        document.documentElement.classList.remove('abyssal-theme-on');
        stopLoop();
        if (canvas) canvas.hidden = true;
        if (originalChrome) {
          windowAPI?.setTitleBarOverlay?.(originalChrome)?.catch?.(() => {});
        }
      }

      syncUI();
    }

    function toggleTheme() {
      prefs.enabled = !prefs.enabled;
      savePrefs();
      applyTheme();
    }

    // Minimalist Shadow DOM On/Off + Preset Switcher Pill
    function buildUI() {
      if (uiHost && uiHost.isConnected) return;
      uiHost = document.createElement('div');
      uiHost.id = 'agy-abyssal-ui-host';
      Object.assign(uiHost.style, {
        position: 'fixed',
        top: '6px',
        right: '150px',
        zIndex: '2147483640',
        pointerEvents: 'auto'
      });

      shadow = uiHost.attachShadow({ mode: 'open' });
      shadow.innerHTML = `
        <style>
          :host {
            all: initial;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
            font-size: 12px;
            color: var(--fg, #edf5ff);
            user-select: none;
            -webkit-app-region: no-drag;
          }
          .wrap {
            position: relative;
            display: inline-flex;
            align-items: center;
            gap: 2px;
            padding: 2px;
            border-radius: 999px;
            background: rgba(6, 14, 31, 0.72);
            border: 1px solid rgba(110, 231, 255, 0.24);
            box-shadow: 0 4px 16px rgba(2, 5, 13, 0.42);
            backdrop-filter: blur(12px);
            opacity: 0.78;
            transition: opacity 150ms ease, border-color 150ms ease;
          }
          .wrap:hover, .wrap[data-open="true"] {
            opacity: 1;
            border-color: var(--primary, #6ee7ff);
          }
          button {
            all: unset;
            box-sizing: border-box;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            font-size: 11.5px;
            font-weight: 600;
            color: var(--fg, #edf5ff);
            border-radius: 999px;
            transition: background 140ms ease, color 140ms ease;
          }
          .toggle-btn {
            padding: 3px 9px 3px 7px;
          }
          .toggle-btn:hover, .menu-btn:hover {
            background: rgba(255, 255, 255, 0.1);
          }
          .menu-btn {
            padding: 3px 7px;
            color: var(--muted, #82a6ca);
          }
          .dot {
            width: 8px;
            height: 8px;
            border-radius: 50%;
            background: var(--primary, #6ee7ff);
            box-shadow: 0 0 8px var(--primary, #6ee7ff);
            transition: background 140ms ease, box-shadow 140ms ease;
          }
          .wrap[data-enabled="false"] .dot {
            background: #64748b;
            box-shadow: none;
          }
          .panel {
            position: absolute;
            top: calc(100% + 8px);
            right: 0;
            width: 248px;
            padding: 12px;
            border-radius: 14px;
            background: rgba(7, 16, 34, 0.94);
            border: 1px solid rgba(110, 231, 255, 0.24);
            box-shadow: 0 16px 40px rgba(2, 5, 13, 0.68);
            backdrop-filter: blur(18px);
            display: flex;
            flex-direction: column;
            gap: 10px;
          }
          .panel[hidden] { display: none; }
          .head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding-bottom: 8px;
            border-bottom: 1px solid rgba(255, 255, 255, 0.08);
          }
          .title { font-weight: 700; font-size: 12.5px; }
          .kbd {
            font-family: ui-monospace, Consolas, monospace;
            font-size: 10.5px;
            padding: 2px 6px;
            border-radius: 6px;
            background: rgba(255, 255, 255, 0.07);
            color: var(--muted, #82a6ca);
          }
          .label {
            font-size: 11px;
            color: var(--muted, #82a6ca);
            margin-bottom: 4px;
            display: flex;
            justify-content: space-between;
          }
          .presets {
            display: flex;
            flex-direction: column;
            gap: 4px;
          }
          .preset-item {
            width: 100%;
            padding: 6px 8px;
            border-radius: 8px;
            border: 1px solid rgba(255, 255, 255, 0.08);
            background: rgba(255, 255, 255, 0.03);
            justify-content: space-between;
          }
          .preset-item[data-active="true"] {
            border-color: var(--primary, #6ee7ff);
            background: rgba(110, 231, 255, 0.12);
          }
          .swatches {
            display: inline-flex;
            gap: 3px;
          }
          .sw {
            width: 10px;
            height: 10px;
            border-radius: 50%;
            border: 1px solid rgba(255, 255, 255, 0.25);
          }
          .seg {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 4px;
          }
          .seg-btn {
            justify-content: center;
            padding: 5px 4px;
            border-radius: 8px;
            border: 1px solid rgba(255, 255, 255, 0.1);
            background: rgba(255, 255, 255, 0.04);
            color: var(--muted, #82a6ca);
          }
          .seg-btn[data-active="true"] {
            border-color: var(--primary, #6ee7ff);
            background: rgba(110, 231, 255, 0.16);
            color: var(--fg, #edf5ff);
          }
          .row {
            display: flex;
            gap: 6px;
          }
          .action-btn {
            flex: 1;
            justify-content: center;
            padding: 6px 8px;
            border-radius: 8px;
            border: 1px solid rgba(255, 255, 255, 0.1);
            background: rgba(255, 255, 255, 0.05);
          }
          .action-btn:hover {
            border-color: var(--primary, #6ee7ff);
          }
          input[type="range"] {
            width: 100%;
            accent-color: var(--primary, #6ee7ff);
            cursor: pointer;
          }
          .foot {
            font-size: 10.5px;
            color: var(--muted, #82a6ca);
            display: flex;
            justify-content: space-between;
            padding-top: 6px;
            border-top: 1px solid rgba(255, 255, 255, 0.08);
          }
        </style>
        <div class="wrap" data-enabled="true" data-open="false">
          <button class="toggle-btn" type="button" title="Toggle Theme On/Off (Alt+Shift+T)">
            <span class="dot"></span>
            <span class="toggle-text">Tema: On</span>
          </button>
          <button class="menu-btn" type="button" title="Pilih preset & pengaturan tema">&#9662;</button>
          <div class="panel" hidden>
            <div class="head">
              <span class="title">Abyssal Theme</span>
              <span class="kbd">Alt+Shift+T</span>
            </div>
            <div>
              <div class="label"><span>Preset Warna</span><span class="preset-count"></span></div>
              <div class="presets"></div>
            </div>
            <div>
              <div class="label"><span>Animasi</span></div>
              <div class="seg">
                <button type="button" class="seg-btn" data-mode="jellyfish">Jellyfish</button>
                <button type="button" class="seg-btn" data-mode="caustics">Caustics</button>
                <button type="button" class="seg-btn" data-mode="static">Static</button>
              </div>
            </div>
            <div>
              <div class="label"><span>Intensitas</span><span class="int-val">80%</span></div>
              <input class="int-range" type="range" min="20" max="100" value="80" />
            </div>
            <div class="row">
              <button type="button" class="action-btn pause-btn">Pause</button>
              <button type="button" class="action-btn glass-btn">Glass: On</button>
            </div>
            <div class="foot">
              <span>Preload-Only</span>
              <span>100% Local</span>
            </div>
          </div>
        </div>
      `;

      const wrap = shadow.querySelector('.wrap');
      const toggleBtn = shadow.querySelector('.toggle-btn');
      const menuBtn = shadow.querySelector('.menu-btn');
      const panel = shadow.querySelector('.panel');
      const presetsBox = shadow.querySelector('.presets');
      const intRange = shadow.querySelector('.int-range');
      const pauseBtn = shadow.querySelector('.pause-btn');
      const glassBtn = shadow.querySelector('.glass-btn');

      for (const p of PRESETS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'preset-item';
        btn.dataset.preset = p.id;
        btn.title = p.description || p.name;
        const nameSpan = document.createElement('span');
        nameSpan.textContent = p.name;
        const sw = document.createElement('span');
        sw.className = 'swatches';
        for (const hex of [p.colors.background, p.colors.primary, p.colors.accent]) {
          const dot = document.createElement('span');
          dot.className = 'sw';
          dot.style.background = hex;
          sw.appendChild(dot);
        }
        btn.append(nameSpan, sw);
        btn.addEventListener('click', () => {
          prefs.presetId = p.id;
          prefs.enabled = true;
          savePrefs();
          applyTheme();
        });
        presetsBox.appendChild(btn);
      }

      shadow.querySelector('.preset-count').textContent = `${PRESETS.length} preset`;

      toggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleTheme();
      });

      menuBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        menuOpen = !menuOpen;
        panel.hidden = !menuOpen;
        wrap.dataset.open = String(menuOpen);
      });

      shadow.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          prefs.mode = btn.dataset.mode;
          if (!prefs.enabled) prefs.enabled = true;
          savePrefs();
          applyTheme();
        });
      });

      intRange.addEventListener('input', () => {
        prefs.intensity = Number(intRange.value);
        shadow.querySelector('.int-val').textContent = `${prefs.intensity}%`;
        savePrefs();
        if (prefs.enabled) drawFrame(elapsed, false);
      });

      pauseBtn.addEventListener('click', () => {
        if (prefs.mode === 'static') return;
        prefs.paused = !prefs.paused;
        savePrefs();
        schedule();
        syncUI();
      });

      glassBtn.addEventListener('click', () => {
        prefs.glass = !prefs.glass;
        savePrefs();
        applyTheme();
      });

      listen(document, 'click', (e) => {
        if (!menuOpen) return;
        if (e.target === uiHost) return;
        menuOpen = false;
        panel.hidden = true;
        wrap.dataset.open = 'false';
      });

      (document.body || document.documentElement).appendChild(uiHost);
      syncUI();
    }

    function syncUI() {
      if (!shadow) return;
      const preset = currentPreset();
      uiHost.style.setProperty('--primary', preset.colors.primary);
      uiHost.style.setProperty('--fg', preset.colors.foreground);
      uiHost.style.setProperty('--muted', preset.colors.muted);

      const wrap = shadow.querySelector('.wrap');
      wrap.dataset.enabled = String(prefs.enabled);
      shadow.querySelector('.toggle-text').textContent = prefs.enabled ? 'Tema: On' : 'Tema: Off';
      shadow.querySelector('.int-range').value = String(prefs.intensity);
      shadow.querySelector('.int-val').textContent = `${prefs.intensity}%`;

      const pauseBtn = shadow.querySelector('.pause-btn');
      pauseBtn.textContent = prefs.paused ? 'Play' : 'Pause';
      pauseBtn.style.opacity = prefs.mode === 'static' ? '0.45' : '1';
      shadow.querySelector('.glass-btn').textContent = prefs.glass ? 'Glass: On' : 'Glass: Off';

      shadow.querySelectorAll('.preset-item').forEach((btn) => {
        btn.dataset.active = String(btn.dataset.preset === prefs.presetId);
      });
      shadow.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.dataset.active = String(btn.dataset.mode === prefs.mode);
      });
    }

    function mount() {
      if (!alive || !document.body) return;
      sampleOriginalChrome();

      if (!canvas || !canvas.isConnected) {
        canvas = document.createElement('canvas');
        canvas.id = 'agy-abyssal-bg-canvas';
        canvas.setAttribute('aria-hidden', 'true');
        Object.assign(canvas.style, {
          position: 'fixed',
          inset: '0',
          width: '100%',
          height: '100%',
          zIndex: '-1',
          pointerEvents: 'none',
          contain: 'strict'
        });
        document.body.prepend(canvas);
        ctx = canvas.getContext('2d', { alpha: false });
        resizeCanvas();
      }

      if (!uiHost || !uiHost.isConnected) {
        buildUI();
      }

      applyTheme();
    }

    function dispose() {
      alive = false;
      stopLoop();
      cancelAnimationFrame(resizeRaf);
      clearTimeout(mountTimer);
      observer?.disconnect();
      resizeObserver?.disconnect();
      cleanups.forEach((fn) => { try { fn(); } catch {} });
      delete document.documentElement.dataset.abyssalTheme;
      if (document.body) delete document.body.dataset.abyssalTheme;
      styleEl?.remove();
      canvas?.remove();
      uiHost?.remove();
      if (originalChrome) windowAPI?.setTitleBarOverlay?.(originalChrome)?.catch?.(() => {});
      window.__agyAbyssalThemeInstalled = false;
    }

    function start() {
      window.__agyAbyssalTheme = { toggle: toggleTheme, dispose };

      listen(window, 'keydown', (e) => {
        if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && (e.code === 'KeyT' || String(e.key || '').toLowerCase() === 't')) {
          e.preventDefault();
          toggleTheme();
        }
      }, true);

      listen(window, 'pointermove', (e) => {
        pointer.x = e.clientX;
        pointer.y = e.clientY;
        pointer.active = true;
      }, { passive: true });

      listen(window, 'pointerleave', () => {
        pointer.active = false;
      });

      listen(window, 'resize', () => {
        if (!resizeRaf) {
          resizeRaf = requestAnimationFrame(() => {
            resizeRaf = 0;
            resizeCanvas();
          });
        }
      });

      listen(document, 'visibilitychange', () => {
        if (document.hidden) stopLoop();
        else schedule();
      });

      listen(window, 'pagehide', (e) => {
        if (!e?.persisted) dispose();
        else stopLoop();
      });

      mount();

      observer = new MutationObserver(() => {
        if (!canvas?.isConnected || !uiHost?.isConnected || !styleEl?.isConnected) {
          if (!mountTimer) {
            mountTimer = setTimeout(() => {
              mountTimer = 0;
              mount();
            }, 150);
          }
        }
      });
      observer.observe(document.documentElement, { childList: true, subtree: true });

      if (typeof ResizeObserver !== 'undefined' && document.body) {
        resizeObserver = new ResizeObserver(() => {
          if (!resizeRaf) {
            resizeRaf = requestAnimationFrame(() => {
              resizeRaf = 0;
              resizeCanvas();
            });
          }
        });
        resizeObserver.observe(document.body);
      }
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', start, { once: true });
    } else {
      start();
    }
  } catch {}
})();

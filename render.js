/*
 * PPMe PingPong — canvas renderer and visual effects for the 60 Second Shift.
 * Browser global: window.PingPongRender. Also usable from Node tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./engine.js'));
  } else {
    root.PingPongRender = factory(root.PingPongEngine);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (E) {
  'use strict';

  const WORLD = E.WORLD;
  const TARGET_BAND_HEIGHT = E.TARGET_BAND_HEIGHT;
  const TARGET_ORDER = E.TARGET_ORDER;
  const SIDE_MIN_TOP = E.SIDE_MIN_TOP;
  const SIDE_MAX_TOP = E.SIDE_MAX_TOP;
  const PADDLE_TILT_MIN = E.PADDLE_TILT_MIN;
  const PADDLE_TILT_MAX = E.PADDLE_TILT_MAX;
  const SHIFT_SECONDS = E.SHIFT_SECONDS;
  const paddleEndpoints = E.paddleEndpoints;

  const PALETTE = {
    bgTop: '#102a25',
    bgBottom: '#06110e',
    cream: '#f1ebd8',
    creamRgb: '241,235,216',
    ink: '#07130f',
    muted: '#8fa9a0',
    ball: '#e2ff5b',
    ballRgb: '226,255,91',
    lime: '#e2ff5b',
    limeRgb: '226,255,91',
    paddle: '#8ef7c9',
    paddleRgb: '142,247,201',
    target: '#ff7a3d',
    targetRgb: '255,122,61',
    gold: '#ffd166',
    goldRgb: '255,209,102',
    floor: '#ff5d47',
    floorRgb: '255,93,71',
  };

  /** Identifies and colors the three beacons (the engine owns their logic). */
  const BEACON_META = {
    top: {
      kind: 'top',
      label: 'Top beacon',
      color: '#ff7a3d',
      rgb: '255,122,61',
      light: '#ffa24f',
      dark: '#f24f35',
      base: E.TOP_POINTS,
    },
    left: {
      kind: 'left',
      label: 'Left beacon',
      color: '#5eead4',
      rgb: '94,234,212',
      light: '#a8fbf1',
      dark: '#1ea99c',
      base: E.SIDE_POINTS,
    },
    right: {
      kind: 'right',
      label: 'Right beacon',
      color: '#ffd166',
      rgb: '255,209,102',
      light: '#ffedb1',
      dark: '#eea536',
      base: E.SIDE_POINTS,
    },
  };

  const MONO =
    'ui-monospace, "SFMono-Regular", "Cascadia Code", "Cascadia Mono", Consolas, monospace';
  const DISPLAY =
    '"Arial Black", "Segoe UI Black", "Helvetica Neue", system-ui, sans-serif';

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  // ---------------------------------------------------------------- effects

  function createVisuals() {
    return {
      particles: [],
      rings: [],
      trail: [],
      popups: [],
      wallFlash: { left: 0, right: 0, top: 0, floor: 0 },
      targetFlash: { top: 0, left: 0, right: 0 },
      toast: null,
      shake: 0,
      ballRotation: 0,
    };
  }

  function updateVisuals(visuals, dt) {
    const step = Math.max(0, Math.min(dt, 0.05));

    visuals.shake = Math.max(0, visuals.shake - step * 38);
    Object.keys(visuals.wallFlash).forEach(function (key) {
      visuals.wallFlash[key] = Math.max(0, visuals.wallFlash[key] - step * 4.2);
    });
    Object.keys(visuals.targetFlash).forEach(function (key) {
      visuals.targetFlash[key] = Math.max(
        0,
        visuals.targetFlash[key] - step * 3.4,
      );
    });

    for (let i = 0; i < visuals.particles.length; i += 1) {
      const particle = visuals.particles[i];
      particle.life -= step;
      particle.vy += particle.gravity * step;
      const drag = Math.max(0, 1 - particle.drag * step);
      particle.vx *= drag;
      particle.vy *= drag;
      particle.x += particle.vx * step;
      particle.y += particle.vy * step;
      particle.rotation += particle.spin * step;
    }
    if (visuals.particles.length > 0) {
      visuals.particles = visuals.particles.filter(function (p) {
        return p.life > 0;
      });
    }
    if (visuals.particles.length > 280) {
      visuals.particles.splice(0, visuals.particles.length - 280);
    }

    for (let i = 0; i < visuals.rings.length; i += 1) {
      visuals.rings[i].life -= step;
    }
    if (visuals.rings.length > 0) {
      visuals.rings = visuals.rings.filter(function (ring) {
        return ring.life > 0;
      });
    }

    for (let i = 0; i < visuals.trail.length; i += 1) {
      visuals.trail[i].life -= step;
    }
    if (visuals.trail.length > 0) {
      visuals.trail = visuals.trail.filter(function (point) {
        return point.life > 0;
      });
    }

    for (let i = 0; i < visuals.popups.length; i += 1) {
      const popup = visuals.popups[i];
      popup.life -= step;
      popup.y -= 42 * step;
    }
    if (visuals.popups.length > 0) {
      visuals.popups = visuals.popups.filter(function (popup) {
        return popup.life > 0;
      });
    }

    if (visuals.toast) {
      visuals.toast.life -= step;
      if (visuals.toast.life <= 0) visuals.toast = null;
    }
  }

  function addTrailPoint(visuals, x, y, maxLife) {
    const life = maxLife || 0.22;
    const latest = visuals.trail[visuals.trail.length - 1];
    if (latest && Math.hypot(latest.x - x, latest.y - y) < 7) return;
    visuals.trail.push({ x: x, y: y, life: life, maxLife: life });
    if (visuals.trail.length > 26) visuals.trail.shift();
  }

  function addRing(visuals, options) {
    visuals.rings.push({
      x: options.x,
      y: options.y,
      life: options.maxLife || 0.38,
      maxLife: options.maxLife || 0.38,
      maxRadius: options.maxRadius,
      color: options.color,
      lineWidth: options.lineWidth || 3,
    });
  }

  function addBurst(visuals, options) {
    const count = options.count;
    const colors = options.colors;
    const speedMin = options.speedMin;
    const speedMax = options.speedMax;
    const lifeMin = options.lifeMin;
    const lifeMax = options.lifeMax;
    const sizeMin = options.sizeMin === undefined ? 2 : options.sizeMin;
    const sizeMax = options.sizeMax === undefined ? 5 : options.sizeMax;
    const gravity = options.gravity === undefined ? 460 : options.gravity;
    const drag = options.drag === undefined ? 0.7 : options.drag;
    const shape = options.shape || 'circle';
    const upBias = options.upBias || 0;
    const spread = options.spread === undefined ? Math.PI * 2 : options.spread;
    const baseAngle = options.baseAngle || 0;
    const x = options.x;
    const y = options.y;

    for (let i = 0; i < count; i += 1) {
      const angle = baseAngle + (Math.random() - 0.5) * spread;
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      const life = lifeMin + Math.random() * (lifeMax - lifeMin);
      visuals.particles.push({
        x: x + (Math.random() - 0.5) * 5,
        y: y + (Math.random() - 0.5) * 5,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - upBias,
        life: life,
        maxLife: life,
        size: sizeMin + Math.random() * (sizeMax - sizeMin),
        color: colors[Math.floor(Math.random() * colors.length)],
        gravity: gravity,
        drag: drag,
        shape: shape,
        rotation: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 10,
      });
    }
  }

  function addPopup(visuals, options) {
    const life = options.life || 0.95;
    visuals.popups.push({
      x: options.x,
      y: options.y,
      text: options.text,
      sub: options.sub || '',
      color: options.color || PALETTE.ball,
      size: options.size || 24,
      life: life,
      maxLife: life,
    });
    if (visuals.popups.length > 8) visuals.popups.shift();
  }

  function setToast(visuals, options) {
    const life = options.life || 1.5;
    visuals.toast = {
      text: options.text,
      sub: options.sub || '',
      color: options.color || PALETTE.ball,
      size: options.size || 25,
      y: options.y || 164,
      life: life,
      maxLife: life,
    };
  }

  // ---------------------------------------------------------------- helpers

  function roundedRectPath(ctx, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }

  function drawPill(ctx, cx, centerY, text, options) {
    const fontSize = options.fontSize || 12;
    const height = options.height || 24;
    const paddingX = options.paddingX || 12;
    ctx.save();
    ctx.font = '700 ' + fontSize + 'px ' + (options.font || MONO);
    const width = ctx.measureText(text).width + paddingX * 2;
    roundedRectPath(ctx, cx - width / 2, centerY - height / 2, width, height, height / 2);
    ctx.fillStyle = options.background;
    ctx.fill();
    if (options.border) {
      ctx.strokeStyle = options.border;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.fillStyle = options.color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, cx, centerY + 1);
    ctx.restore();
  }

  // ---------------------------------------------------------------- background

  function drawBackground(ctx, state, timeSec) {
    const W = WORLD.width;
    const H = WORLD.height;
    const playing = state.status === 'playing';
    const pulse = (Math.sin(timeSec * 5) + 1) / 2;
    const overtime = Boolean(state.overtime);
    const finalStretch = playing && !overtime && state.time >= SHIFT_SECONDS - 10;

    const base = ctx.createLinearGradient(0, 0, 0, H);
    base.addColorStop(0, overtime ? '#2a1512' : PALETTE.bgTop);
    base.addColorStop(0.55, overtime ? '#1d1310' : '#0a1c18');
    base.addColorStop(1, PALETTE.bgBottom);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, W, H);

    const warm = ctx.createRadialGradient(W / 2, 0, 10, W / 2, 0, 560);
    if (overtime) {
      warm.addColorStop(0, 'rgba(255,93,71,0.2)');
      warm.addColorStop(0.5, 'rgba(255,93,71,0.05)');
      warm.addColorStop(1, 'rgba(255,93,71,0)');
    } else {
      warm.addColorStop(0, 'rgba(255,122,61,0.14)');
      warm.addColorStop(0.5, 'rgba(255,122,61,0.035)');
      warm.addColorStop(1, 'rgba(255,122,61,0)');
    }
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, W, 560);

    // Faint court grid below the top band.
    ctx.save();
    ctx.strokeStyle = 'rgba(' + PALETTE.creamRgb + ',0.035)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 50; x < W; x += 50) {
      ctx.moveTo(x, TARGET_BAND_HEIGHT);
      ctx.lineTo(x, H - 10);
    }
    for (let y = 118; y < H - 10; y += 50) {
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
    }
    ctx.stroke();

    // Centre court watermark.
    ctx.strokeStyle = 'rgba(' + PALETTE.creamRgb + ',0.04)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(W / 2, 302, 118, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(W / 2, 302, 60, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Top band: top 1/10th of the court.
    const band = ctx.createLinearGradient(0, 0, 0, TARGET_BAND_HEIGHT);
    band.addColorStop(0, 'rgba(255,122,61,0.16)');
    band.addColorStop(1, 'rgba(255,122,61,0.015)');
    ctx.fillStyle = band;
    ctx.fillRect(0, 0, W, TARGET_BAND_HEIGHT);

    // Side beacon lanes, so the vertical patrol routes read clearly.
    const left = state.targets.left;
    const right = state.targets.right;
    const laneTop = SIDE_MIN_TOP - 4;
    const laneBottom = SIDE_MAX_TOP + Math.max(left.h, right.h) + 4;
    [
      { x: left.x + left.w / 2, rgb: BEACON_META.left.rgb },
      { x: right.x + right.w / 2, rgb: BEACON_META.right.rgb },
    ].forEach(function (lane) {
      const laneGradient = ctx.createLinearGradient(0, laneTop, 0, laneBottom);
      laneGradient.addColorStop(0, 'rgba(' + lane.rgb + ',0.0)');
      laneGradient.addColorStop(0.15, 'rgba(' + lane.rgb + ',0.05)');
      laneGradient.addColorStop(0.85, 'rgba(' + lane.rgb + ',0.05)');
      laneGradient.addColorStop(1, 'rgba(' + lane.rgb + ',0.0)');
      ctx.fillStyle = laneGradient;
      ctx.fillRect(lane.x - 21, laneTop, 42, laneBottom - laneTop);

      ctx.save();
      ctx.setLineDash([3, 10]);
      ctx.strokeStyle = 'rgba(' + lane.rgb + ',0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(lane.x, laneTop + 8);
      ctx.lineTo(lane.x, laneBottom - 8);
      ctx.stroke();
      ctx.restore();
    });

    // Dashed separator under the top beacon zone.
    ctx.save();
    ctx.setLineDash([9, 11]);
    ctx.strokeStyle = 'rgba(' + PALETTE.targetRgb + ',0.3)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(4, TARGET_BAND_HEIGHT);
    ctx.lineTo(W - 4, TARGET_BAND_HEIGHT);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.font = '700 10.5px ' + MONO;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,185,138,0.6)';
    ctx.fillText('TOP BEACON  ·  TOP 1/10 ZONE', 18, TARGET_BAND_HEIGHT - 8);

    ctx.textAlign = 'right';
    if (overtime) {
      ctx.fillStyle = 'rgba(255,124,103,' + (0.62 + pulse * 0.3) + ')';
      ctx.fillText('OVERTIME  ·  LIGHT THE REST', W - 18, TARGET_BAND_HEIGHT - 8);
    } else if (finalStretch) {
      ctx.fillStyle = 'rgba(' + PALETTE.goldRgb + ',' + (0.62 + pulse * 0.3) + ')';
      ctx.fillText('FINAL 10 SECONDS', W - 18, TARGET_BAND_HEIGHT - 8);
    } else {
      ctx.fillStyle = 'rgba(255,185,138,0.55)';
      ctx.fillText('60s SHIFT  ·  LIGHT ALL 3', W - 18, TARGET_BAND_HEIGHT - 8);
    }
    ctx.restore();

    // Floor warning strip.
    ctx.fillStyle = 'rgba(' + PALETTE.floorRgb + ',0.12)';
    ctx.fillRect(0, H - 8, W, 8);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, H - 8, W, 8);
    ctx.clip();
    ctx.strokeStyle = 'rgba(' + PALETTE.floorRgb + ',0.22)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = -20; x < W + 30; x += 22) {
      ctx.moveTo(x, H - 8);
      ctx.lineTo(x + 10, H);
    }
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = 'rgba(' + PALETTE.floorRgb + ',0.78)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, H - 8.5);
    ctx.lineTo(W, H - 8.5);
    ctx.stroke();
    ctx.font = '700 10.5px ' + MONO;
    ctx.fillStyle = 'rgba(' + PALETTE.floorRgb + ',0.62)';
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillText('FLOOR  ·  GAME OVER', 18, H - 20);
    ctx.textAlign = 'right';
    ctx.fillText('KEEP IT UP', W - 18, H - 20);
    ctx.restore();

    // Slow drifting glow in the lower court keeps the scene alive.
    const drift = Math.sin(timeSec * 0.6) * 60;
    const lowerGlow = ctx.createRadialGradient(
      W / 2 + drift,
      H * 0.72,
      0,
      W / 2 + drift,
      H * 0.72,
      340,
    );
    lowerGlow.addColorStop(0, 'rgba(' + PALETTE.ballRgb + ',0.035)');
    lowerGlow.addColorStop(1, 'rgba(' + PALETTE.ballRgb + ',0)');
    ctx.fillStyle = lowerGlow;
    ctx.fillRect(0, TARGET_BAND_HEIGHT, W, H - TARGET_BAND_HEIGHT);

    if (overtime) {
      ctx.save();
      ctx.fillStyle = 'rgba(255,93,71,' + (0.035 + pulse * 0.025) + ')';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    } else if (finalStretch) {
      ctx.save();
      ctx.fillStyle = 'rgba(' + PALETTE.goldRgb + ',' + (0.02 + pulse * 0.02) + ')';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  // ---------------------------------------------------------------- walls

  function drawWalls(ctx, visuals) {
    const W = WORLD.width;
    const H = WORLD.height;
    const inset = 4;

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(' + PALETTE.creamRgb + ',0.35)';
    ctx.shadowBlur = 14;
    ctx.strokeStyle = PALETTE.cream;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(inset, H - 12);
    ctx.lineTo(inset, inset);
    ctx.lineTo(W - inset, inset);
    ctx.lineTo(W - inset, H - 12);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(7,19,15,0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(inset + 7, H - 16);
    ctx.lineTo(inset + 7, inset + 7);
    ctx.lineTo(W - inset - 7, inset + 7);
    ctx.lineTo(W - inset - 7, H - 16);
    ctx.stroke();
    ctx.restore();

    const left = visuals.wallFlash.left;
    const right = visuals.wallFlash.right;
    const top = visuals.wallFlash.top;
    const floor = visuals.wallFlash.floor;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.shadowBlur = 26;
    ctx.shadowColor = PALETTE.target;

    if (left > 0) {
      ctx.strokeStyle = 'rgba(255,177,108,' + (0.25 + left * 0.75) + ')';
      ctx.lineWidth = 5 + left * 5;
      ctx.beginPath();
      ctx.moveTo(inset, H - 12);
      ctx.lineTo(inset, inset);
      ctx.stroke();
    }
    if (right > 0) {
      ctx.strokeStyle = 'rgba(255,177,108,' + (0.25 + right * 0.75) + ')';
      ctx.lineWidth = 5 + right * 5;
      ctx.beginPath();
      ctx.moveTo(W - inset, H - 12);
      ctx.lineTo(W - inset, inset);
      ctx.stroke();
    }
    if (top > 0) {
      ctx.strokeStyle = 'rgba(255,177,108,' + (0.25 + top * 0.75) + ')';
      ctx.lineWidth = 5 + top * 5;
      ctx.beginPath();
      ctx.moveTo(inset, inset);
      ctx.lineTo(W - inset, inset);
      ctx.stroke();
    }
    if (floor > 0) {
      ctx.shadowColor = PALETTE.floor;
      ctx.strokeStyle = 'rgba(255,115,88,' + (0.25 + floor * 0.75) + ')';
      ctx.lineWidth = 4 + floor * 8;
      ctx.beginPath();
      ctx.moveTo(4, H - 5);
      ctx.lineTo(W - 4, H - 5);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- beacons

  function drawTopChevrons(ctx, target, pulse) {
    if (!target.vx) return;
    const direction = Math.sign(target.vx);
    const edgeX = direction > 0 ? target.x + target.w + 10 : target.x - 10;
    const cy = target.y + target.h / 2;
    ctx.save();
    ctx.strokeStyle =
      'rgba(' + PALETTE.targetRgb + ',' + (0.5 + pulse * 0.32) + ')';
    ctx.lineWidth = 2.1;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < 2; i += 1) {
      const gx = edgeX + direction * i * 7;
      ctx.beginPath();
      ctx.moveTo(gx - direction * 3.5, cy - 5.5);
      ctx.lineTo(gx, cy);
      ctx.lineTo(gx - direction * 3.5, cy + 5.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSideChevrons(ctx, target, meta, pulse) {
    if (!target.vy) return;
    const direction = Math.sign(target.vy);
    const edgeY = direction > 0 ? target.y + target.h + 10 : target.y - 10;
    const cx = target.x + target.w / 2;
    ctx.save();
    ctx.strokeStyle = 'rgba(' + meta.rgb + ',' + (0.5 + pulse * 0.32) + ')';
    ctx.lineWidth = 2.1;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < 2; i += 1) {
      const gy = edgeY + direction * i * 7;
      ctx.beginPath();
      ctx.moveTo(cx - 5.5, gy - direction * 3.5);
      ctx.lineTo(cx, gy);
      ctx.lineTo(cx + 5.5, gy - direction * 3.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBeaconLamp(ctx, x, y, lit) {
    ctx.save();
    if (lit) {
      ctx.shadowColor = PALETTE.lime;
      ctx.shadowBlur = 10;
    }
    ctx.beginPath();
    ctx.arc(x, y, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = lit ? PALETTE.lime : 'rgba(7,19,15,0.72)';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = lit ? 'rgba(226,255,91,0.95)' : 'rgba(241,235,216,0.55)';
    ctx.stroke();
    ctx.restore();
  }

  function drawTopBeacon(ctx, state, target, meta, timeSec) {
    const x = target.x;
    const y = target.y;
    const size = target.w;
    const cx = x + size / 2;
    const cy = y + size / 2;
    const pulse = (Math.sin(timeSec * 4.2) + 1) / 2;

    if (!target.active) return;
    drawTopChevrons(ctx, target, pulse);

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    roundedRectPath(ctx, x + 2, y + 5, size, size, size * 0.18);
    ctx.fill();

    ctx.shadowColor = meta.color;
    ctx.shadowBlur = 22 + pulse * 12;
    const fill = ctx.createLinearGradient(x, y, x + size, y + size);
    fill.addColorStop(0, meta.light);
    fill.addColorStop(0.52, meta.color);
    fill.addColorStop(1, meta.dark);
    ctx.fillStyle = fill;
    roundedRectPath(ctx, x, y, size, size, size * 0.18);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = 'rgba(255,246,230,0.9)';
    roundedRectPath(ctx, x, y, size, size, size * 0.18);
    ctx.stroke();

    // Bullseye rings.
    ctx.strokeStyle = 'rgba(255,247,231,0.76)';
    ctx.lineWidth = Math.max(1.8, size * 0.045);
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,249,236,0.94)';
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.115, 0, Math.PI * 2);
    ctx.fill();

    // Corner tick marks.
    ctx.strokeStyle = 'rgba(255,246,230,0.52)';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    const tick = size * 0.1;
    const pad = size * 0.16;
    ctx.beginPath();
    ctx.moveTo(x + pad, y + pad + tick);
    ctx.lineTo(x + pad, y + pad);
    ctx.lineTo(x + pad + tick, y + pad);
    ctx.moveTo(x + size - pad - tick, y + pad);
    ctx.lineTo(x + size - pad, y + pad);
    ctx.lineTo(x + size - pad, y + pad + tick);
    ctx.moveTo(x + pad, y + size - pad - tick);
    ctx.lineTo(x + pad, y + size - pad);
    ctx.lineTo(x + pad + tick, y + size - pad);
    ctx.moveTo(x + size - pad - tick, y + size - pad);
    ctx.lineTo(x + size - pad, y + size - pad);
    ctx.lineTo(x + size - pad, y + size - pad - tick);
    ctx.stroke();

    drawBeaconLamp(ctx, x + 11, y + 11, target.lit);
    ctx.restore();
  }

  function drawSideBeacon(ctx, target, meta, timeSec) {
    const x = target.x;
    const y = target.y;
    const w = target.w;
    const h = target.h;
    const cx = x + w / 2;
    const cy = y + h / 2;
    const pulse = (Math.sin(timeSec * 4.2 + target.kind.length) + 1) / 2;

    if (!target.active) return;
    drawSideChevrons(ctx, target, meta, pulse);

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    roundedRectPath(ctx, x + 2, y + 4, w, h, w * 0.42);
    ctx.fill();

    ctx.shadowColor = meta.color;
    ctx.shadowBlur = 18 + pulse * 10;
    const fill = ctx.createLinearGradient(x, y, x + w, y + h);
    fill.addColorStop(0, meta.light);
    fill.addColorStop(0.5, meta.color);
    fill.addColorStop(1, meta.dark);
    ctx.fillStyle = fill;
    roundedRectPath(ctx, x, y, w, h, w * 0.42);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = 'rgba(255,248,234,0.9)';
    roundedRectPath(ctx, x, y, w, h, w * 0.42);
    ctx.stroke();

    // Inner capsule panel.
    ctx.fillStyle = 'rgba(7,19,15,0.14)';
    roundedRectPath(ctx, x + 5.5, y + 10, w - 11, h - 20, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,248,234,0.45)';
    ctx.lineWidth = 1.3;
    roundedRectPath(ctx, x + 5.5, y + 10, w - 11, h - 20, 6);
    ctx.stroke();

    // Bullseye in the middle of the bar.
    ctx.strokeStyle = 'rgba(255,249,236,0.85)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(cx, cy, 7.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,249,236,0.94)';
    ctx.beginPath();
    ctx.arc(cx, cy, 2.8, 0, Math.PI * 2);
    ctx.fill();

    // End rungs.
    ctx.strokeStyle = 'rgba(255,248,234,0.55)';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 4, y + 20);
    ctx.lineTo(cx + 4, y + 20);
    ctx.moveTo(cx - 4, y + h - 20);
    ctx.lineTo(cx + 4, y + h - 20);
    ctx.stroke();

    drawBeaconLamp(ctx, cx, y + 13, target.lit);
    ctx.restore();
  }

  function drawGhostBeacon(ctx, state, target, meta) {
    const x = target.x;
    const y = target.y;
    const w = target.w;
    const h = target.h;
    const cx = x + w / 2;
    const cy = y + h / 2;
    const isTop = target.kind === 'top';
    const radius = isTop ? w * 0.18 : w * 0.42;

    ctx.save();
    roundedRectPath(ctx, x, y, w, h, radius);
    ctx.fillStyle = 'rgba(' + meta.rgb + ',0.055)';
    ctx.fill();
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(' + meta.rgb + ',0.46)';
    ctx.stroke();
    ctx.setLineDash([]);

    // Recharge ring.
    const total = state.config.targetCooldown;
    const progress = clamp(1 - target.cooldown / total, 0, 1);
    const ringRadius = isTop ? Math.min(w, h) * 0.31 : 12.5;
    ctx.strokeStyle = 'rgba(' + PALETTE.creamRgb + ',0.16)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = meta.color;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(
      cx,
      cy,
      ringRadius,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * progress,
    );
    ctx.stroke();

    drawBeaconLamp(ctx, isTop ? x + 11 : cx, isTop ? y + 11 : y + 13, target.lit);
    ctx.restore();
  }

  function drawHitPulse(ctx, target, meta, flash) {
    if (!flash || flash <= 0) return;
    const x = target.x;
    const y = target.y;
    const w = target.w;
    const h = target.h;
    const radius = target.kind === 'top' ? w * 0.18 : w * 0.42;
    ctx.save();
    ctx.globalAlpha = flash;
    ctx.shadowColor = meta.color;
    ctx.shadowBlur = 24;
    ctx.strokeStyle = meta.light;
    ctx.lineWidth = 2.5 + flash * 2;
    roundedRectPath(ctx, x - 3, y - 3, w + 6, h + 6, radius);
    ctx.stroke();
    ctx.restore();
  }

  function drawBeacons(ctx, state, visuals, timeSec) {
    for (let i = 0; i < TARGET_ORDER.length; i += 1) {
      const kind = TARGET_ORDER[i];
      const target = state.targets[kind];
      const meta = BEACON_META[kind];
      const flash = visuals.targetFlash[kind];

      if (target.active) {
        if (kind === 'top') {
          drawTopBeacon(ctx, state, target, meta, timeSec);
        } else {
          drawSideBeacon(ctx, target, meta, timeSec);
        }
      } else {
        drawGhostBeacon(ctx, state, target, meta);
      }
      drawHitPulse(ctx, target, meta, flash);
    }
  }

  // ---------------------------------------------------------------- paddle

  function drawPaddle(ctx, state, timeSec) {
    const paddle = state.paddle;
    const cx = paddle.x;
    const cy = paddle.y;
    const ends = paddleEndpoints(paddle);
    const W = WORLD.width;
    const rad = (paddle.tiltDeg * Math.PI) / 180;
    const pulse = (Math.sin(timeSec * 5) + 1) / 2;

    // Horizontal slide guide.
    ctx.save();
    ctx.setLineDash([2, 11]);
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(' + PALETTE.creamRgb + ',0.11)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(18, cy);
    ctx.lineTo(W - 18, cy);
    ctx.stroke();
    ctx.restore();

    // Tilt arc with tick marks and a moving needle highlight.
    ctx.save();
    ctx.lineCap = 'round';
    const minRad = (PADDLE_TILT_MIN * Math.PI) / 180;
    const maxRad = (PADDLE_TILT_MAX * Math.PI) / 180;
    ctx.strokeStyle = 'rgba(' + PALETTE.creamRgb + ',0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 35, minRad, maxRad);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(' + PALETTE.creamRgb + ',0.28)';
    ctx.lineWidth = 1.4;
    [-60, -30, 0, 30, 60].forEach(function (deg) {
      const a = (deg * Math.PI) / 180;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 32.5, cy + Math.sin(a) * 32.5);
      ctx.lineTo(cx + Math.cos(a) * 37.5, cy + Math.sin(a) * 37.5);
      ctx.stroke();
    });

    if (Math.abs(paddle.tiltDeg) > 0.2) {
      ctx.strokeStyle = PALETTE.paddle;
      ctx.lineWidth = 3.2;
      ctx.shadowColor = PALETTE.paddle;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(cx, cy, 35, 0, rad, rad < 0);
      ctx.stroke();
      ctx.shadowBlur = 8;
      ctx.fillStyle = '#f2fff9';
      ctx.beginPath();
      ctx.arc(cx + Math.cos(rad) * 35, cy + Math.sin(rad) * 35, 3.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Paddle line.
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.strokeStyle = 'rgba(' + PALETTE.paddleRgb + ',0.21)';
    ctx.lineWidth = 24;
    ctx.beginPath();
    ctx.moveTo(ends.ax, ends.ay);
    ctx.lineTo(ends.bx, ends.by);
    ctx.stroke();

    ctx.shadowColor = PALETTE.paddle;
    ctx.shadowBlur = 16 + pulse * 5;
    ctx.strokeStyle = PALETTE.paddle;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(ends.ax, ends.ay);
    ctx.lineTo(ends.bx, ends.by);
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.66)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(ends.ax, ends.ay - 1.8);
    ctx.lineTo(ends.bx, ends.by - 1.8);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.88;
    ctx.beginPath();
    ctx.arc(ends.ax, ends.ay, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ends.bx, ends.by, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Current tilt readout, clamped so it stays inside the court.
    const roundedTilt = Math.round(paddle.tiltDeg);
    const tiltText =
      'TILT ' +
      (roundedTilt > 0 ? '+' : '') +
      roundedTilt +
      '°';
    const labelX = clamp(cx, 56, W - 56);
    drawPill(ctx, labelX, cy + 50, tiltText, {
      color: PALETTE.paddle,
      background: 'rgba(7,19,15,0.9)',
      border: 'rgba(' + PALETTE.paddleRgb + ',0.5)',
      fontSize: 11.5,
      height: 24,
      paddingX: 11,
    });
  }

  // ---------------------------------------------------------------- ball & effects

  function drawRings(ctx, visuals) {
    ctx.save();
    for (let i = 0; i < visuals.rings.length; i += 1) {
      const ring = visuals.rings[i];
      const progress = 1 - ring.life / ring.maxLife;
      const eased = 1 - Math.pow(1 - progress, 3);
      ctx.globalAlpha = Math.max(0, 1 - progress);
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = ring.lineWidth * (1 - progress * 0.55);
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, Math.max(1, ring.maxRadius * eased), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawTrailAndBall(ctx, state, visuals, timeSec) {
    const ball = state.ball;
    const H = WORLD.height;

    // Comet trail while the ball is live.
    ctx.save();
    for (let i = 0; i < visuals.trail.length; i += 1) {
      const point = visuals.trail[i];
      const lifeRatio = Math.max(0, point.life / point.maxLife);
      ctx.globalAlpha = lifeRatio * 0.28;
      ctx.fillStyle = state.combo >= 4 ? PALETTE.gold : PALETTE.ball;
      ctx.beginPath();
      ctx.arc(
        point.x,
        point.y,
        ball.r * (0.25 + lifeRatio * 0.78),
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    ctx.restore();

    const onTee = state.serveTimer > 0;
    const served = state.serveTimer <= 0;
    const onFloor = state.status === 'gameover';
    const teeX = ball.x;
    const teeY = ball.y;
    const top = state.targets.top;

    // Countdown ring and label while the ball waits inside the top beacon.
    if (onTee && (state.status === 'playing' || state.status === 'idle')) {
      const total = Math.max(0.001, state.config.serveDelay);
      const remaining = Math.max(0, Math.min(1, state.serveTimer / total));
      const pulse = (Math.sin(timeSec * 6) + 1) / 2;

      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(teeX, teeY, ball.r + 15, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = PALETTE.ball;
      ctx.lineWidth = 3.4;
      ctx.lineCap = 'round';
      ctx.shadowColor = PALETTE.ball;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(
        teeX,
        teeY,
        ball.r + 15,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * remaining,
      );
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.fillStyle = 'rgba(' + PALETTE.ballRgb + ',' + (0.1 + pulse * 0.09) + ')';
      ctx.beginPath();
      ctx.arc(teeX, teeY, ball.r + 7 + pulse * 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (state.status === 'playing') {
        drawPill(
          ctx,
          teeX,
          top.y + top.h + 34,
          'GET READY  ·  DROP IN ' + state.serveTimer.toFixed(1) + 's',
          {
            color: PALETTE.ball,
            background: 'rgba(7,19,15,0.9)',
            border: 'rgba(' + PALETTE.ballRgb + ',0.34)',
            fontSize: 11.5,
            height: 25,
            paddingX: 13,
          },
        );
      }
    }

    // Shadow on the floor when the ball is low.
    if (state.status === 'playing') {
      const closeness = Math.max(0, Math.min(1, (ball.y - 260) / (H - 300)));
      ctx.save();
      ctx.globalAlpha = closeness * 0.28;
      ctx.fillStyle = '#000000';
      ctx.beginPath();
      ctx.ellipse(
        ball.x,
        H - 10,
        26 * (0.45 + closeness * 0.55),
        5,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();
    }

    if (onFloor) {
      ctx.save();
      ctx.translate(ball.x, ball.y + ball.r - 5);
      ctx.scale(1.35, 0.62);
      ctx.fillStyle = PALETTE.ball;
      ctx.shadowColor = PALETTE.ball;
      ctx.shadowBlur = 12;
      ctx.globalAlpha = 0.82;
      ctx.beginPath();
      ctx.arc(0, 0, ball.r * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // Main ball.
    ctx.save();
    ctx.shadowColor =
      state.combo >= 4
        ? 'rgba(' + PALETTE.goldRgb + ',0.9)'
        : 'rgba(' + PALETTE.ballRgb + ',0.86)';
    ctx.shadowBlur = served ? 24 + Math.min(state.combo, 9) * 1.4 : 16;
    const ballFill = ctx.createRadialGradient(
      ball.x - ball.r * 0.35,
      ball.y - ball.r * 0.4,
      ball.r * 0.12,
      ball.x,
      ball.y,
      ball.r,
    );
    ballFill.addColorStop(0, '#fdffe8');
    ballFill.addColorStop(0.42, state.combo >= 4 ? '#ffe674' : PALETTE.ball);
    ballFill.addColorStop(1, state.combo >= 4 ? '#f0a93a' : '#b6df2d');
    ctx.fillStyle = ballFill;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Ping-pong seam, clipped to the ball and rotated as it travels.
    ctx.save();
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(ball.x, ball.y);
    ctx.rotate(visuals.ballRotation);
    ctx.strokeStyle = 'rgba(37,63,16,0.32)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(-ball.r * 1.25, 0, ball.r * 1.55, -0.72, 0.72);
    ctx.stroke();
    ctx.restore();

    // Specular glint.
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.beginPath();
    ctx.arc(
      ball.x - ball.r * 0.32,
      ball.y - ball.r * 0.38,
      ball.r * 0.22,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.restore();
  }

  function drawParticles(ctx, visuals) {
    ctx.save();
    for (let i = 0; i < visuals.particles.length; i += 1) {
      const particle = visuals.particles[i];
      const ratio = Math.max(0, particle.life / particle.maxLife);
      ctx.globalAlpha = Math.min(1, ratio * 1.45);
      ctx.fillStyle = particle.color;
      if (particle.shape === 'rect') {
        ctx.save();
        ctx.translate(particle.x, particle.y);
        ctx.rotate(particle.rotation);
        ctx.fillRect(
          -particle.size,
          -particle.size * 0.55,
          particle.size * 2,
          particle.size * 1.1,
        );
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(
          particle.x,
          particle.y,
          particle.size * (0.4 + ratio * 0.6),
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawPopups(ctx, visuals) {
    if (visuals.popups.length === 0) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (let i = 0; i < visuals.popups.length; i += 1) {
      const popup = visuals.popups[i];
      const ratio = Math.max(0, popup.life / popup.maxLife);
      const alpha = Math.min(1, ratio / 0.35);
      ctx.globalAlpha = alpha;
      ctx.font = '900 ' + popup.size + 'px ' + DISPLAY;
      ctx.strokeStyle = 'rgba(4,11,9,0.78)';
      ctx.lineWidth = 5;
      ctx.strokeText(popup.text, popup.x, popup.y);
      ctx.fillStyle = popup.color;
      ctx.fillText(popup.text, popup.x, popup.y);
      if (popup.sub) {
        ctx.font = '700 11px ' + MONO;
        ctx.lineWidth = 4;
        ctx.strokeText(popup.sub, popup.x, popup.y + popup.size * 0.78);
        ctx.fillStyle = PALETTE.cream;
        ctx.fillText(popup.sub, popup.x, popup.y + popup.size * 0.78);
      }
    }
    ctx.restore();
  }

  function drawToast(ctx, visuals) {
    const toast = visuals.toast;
    if (!toast) return;
    const W = WORLD.width;
    const age = 1 - toast.life / toast.maxLife;
    const alpha = clamp(Math.min(age / 0.14, (1 - age) / 0.2), 0, 1);
    if (alpha <= 0) return;

    ctx.save();
    ctx.globalAlpha = alpha;
    const mainFont = '900 ' + toast.size + 'px ' + DISPLAY;
    const subFont = '700 10.5px ' + MONO;
    ctx.font = mainFont;
    const mainWidth = ctx.measureText(toast.text).width;
    ctx.font = subFont;
    const subWidth = toast.sub ? ctx.measureText(toast.sub).width : 0;
    const width = Math.max(mainWidth, subWidth) + 44;
    const height = toast.sub ? 62 : 44;
    const x = W / 2 - width / 2;
    const y = toast.y - height / 2;

    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 24;
    roundedRectPath(ctx, x, y, width, height, 16);
    ctx.fillStyle = 'rgba(7,17,15,0.9)';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = toast.color;
    roundedRectPath(ctx, x, y, width, height, 16);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = mainFont;
    ctx.fillStyle = toast.color;
    ctx.fillText(toast.text, W / 2, y + (toast.sub ? 24 : 23));
    if (toast.sub) {
      ctx.font = subFont;
      ctx.fillStyle = 'rgba(241,235,216,0.8)';
      ctx.fillText(toast.sub, W / 2, y + 47);
    }
    ctx.restore();
  }

  function drawGame(ctx, state, visuals, timeSec) {
    const W = WORLD.width;
    const H = WORLD.height;

    ctx.save();
    ctx.clearRect(0, 0, W, H);

    if (visuals.shake > 0.05) {
      const ox = Math.sin(timeSec * 137.5) * visuals.shake;
      const oy = Math.cos(timeSec * 112.3) * visuals.shake * 0.7;
      ctx.translate(ox, oy);
    }

    drawBackground(ctx, state, timeSec);
    drawWalls(ctx, visuals);
    drawBeacons(ctx, state, visuals, timeSec);
    drawPaddle(ctx, state, timeSec);
    drawRings(ctx, visuals);
    drawTrailAndBall(ctx, state, visuals, timeSec);
    drawParticles(ctx, visuals);
    drawPopups(ctx, visuals);
    drawToast(ctx, visuals);

    const vignette = ctx.createRadialGradient(
      W / 2,
      H / 2,
      H * 0.35,
      W / 2,
      H / 2,
      W * 0.72,
    );
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = vignette;
    ctx.fillRect(-20, -20, W + 40, H + 40);

    ctx.restore();
  }

  return {
    PALETTE: PALETTE,
    BEACON_META: BEACON_META,
    createVisuals: createVisuals,
    updateVisuals: updateVisuals,
    addTrailPoint: addTrailPoint,
    addRing: addRing,
    addBurst: addBurst,
    addPopup: addPopup,
    setToast: setToast,
    drawGame: drawGame,
  };
});

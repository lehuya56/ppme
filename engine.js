/*
 * PPMe PingPong — "60 Second Shift" pure 2D engine.
 *
 * Works in the browser (window.PingPongEngine) and in Node
 * (require('./engine')). All coordinates are in a fixed 1000 x 680 court.
 *
 * Rules:
 * - One bold paddle, three ball diameters long, slides sideways and can be
 *   tilted from -65deg to +65deg. Tilt redirects the ball left or right.
 * - The ball starts inside the moving top target and drops straight down.
 * - Three moving beacons: a top square patrolling the top 1/10th band, plus
 *   vertical beacons patrolling up and down both side walls.
 * - An active beacon bounces the ball and scores; it then recharges briefly
 *   before becoming hittable again. Lit beacons stay lit for the mission.
 * - Left, right and top walls reflect the ball. The floor ends the game.
 * - Win: survive the full 60-second shift AND light all three beacons. If the
 *   clock reaches zero with beacons still dark, overtime continues until every
 *   beacon has been lit. A win is never awarded before 60 seconds.
 * - Consecutive beacon hits within the combo window build a score multiplier.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PingPongEngine = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const WORLD = { width: 1000, height: 680 };

  const TARGET_BAND_RATIO = 0.1;
  const TARGET_BAND_HEIGHT = WORLD.height * TARGET_BAND_RATIO; // 68

  const BALL_DIAMETER = 18;
  const BALL_RADIUS = BALL_DIAMETER / 2;

  /** The paddle is exactly three ball diameters long. */
  const PADDLE_LENGTH = BALL_DIAMETER * 3;
  const PADDLE_HALF_LENGTH = PADDLE_LENGTH / 2;
  const PADDLE_HALF_THICKNESS = 5;
  const PADDLE_Y = 592;
  const PADDLE_DEFAULT_X = 500;

  const PADDLE_TILT_MIN = -65;
  const PADDLE_TILT_MAX = 65;

  const TARGET_ORDER = ['top', 'left', 'right'];
  const SIDE_TARGET_WIDTH = 24;
  const SIDE_TARGET_GAP = 8;
  const SIDE_MIN_TOP = 110;
  const SIDE_MAX_TOP = 390;

  const SHIFT_SECONDS = 60;
  const COMBO_WINDOW = 6;
  const COMBO_MAX = 9;
  const TOP_POINTS = 100;
  const SIDE_POINTS = 150;

  const WALL_MARGIN = 12;
  const PADDLE_RESTITUTION = 0.96;
  const WALL_RESTITUTION = 1;
  const TARGET_RESTITUTION = 1;
  const MAX_BALL_SPEED = 1450;
  const MAX_PADDLE_SPEED_FOR_IMPACT = 1500;
  const MAX_FRAME_DT = 0.1;
  const MAX_SUBSTEP = 1 / 240;

  const DIFFICULTY_ORDER = ['easy', 'normal', 'hard'];

  const DIFFICULTY_CONFIGS = {
    easy: {
      id: 'easy',
      label: 'Easy',
      blurb: 'Half-speed beacons and a gentle ball — learn the angles.',
      targetSize: 64,
      targetSpeed: 60,
      sideSpeed: 31,
      sideHeight: 124,
      gravity: 125,
      serveDelay: 2.2,
      paddleKick: 190,
      paddleSpeed: 680,
      targetCooldown: 1.4,
    },
    normal: {
      id: 'normal',
      label: 'Normal',
      blurb: 'Balanced patrols for a proper shift.',
      targetSize: 50,
      targetSpeed: 185,
      sideSpeed: 86,
      sideHeight: 108,
      gravity: 560,
      serveDelay: 1.8,
      paddleKick: 350,
      paddleSpeed: 740,
      targetCooldown: 1.6,
    },
    hard: {
      id: 'hard',
      label: 'Hard',
      blurb: 'Small, fast beacons and a heavy ball.',
      targetSize: 38,
      targetSpeed: 260,
      sideSpeed: 112,
      sideHeight: 92,
      gravity: 620,
      serveDelay: 1.4,
      paddleKick: 325,
      paddleSpeed: 800,
      targetCooldown: 1.8,
    },
  };

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function makePaddle() {
    return {
      x: PADDLE_DEFAULT_X,
      y: PADDLE_Y,
      tiltDeg: 0,
      vx: 0,
      halfLength: PADDLE_HALF_LENGTH,
      halfThickness: PADDLE_HALF_THICKNESS,
    };
  }

  function createGame(difficulty, rng) {
    const level = difficulty || 'normal';
    const random = typeof rng === 'function' ? rng : Math.random;
    const config = DIFFICULTY_CONFIGS[level];
    if (!config) throw new Error('Unknown difficulty: ' + level);

    const size = config.targetSize;
    const margin = 28;
    const span = WORLD.width - size - margin * 2;
    const startX = margin + clamp(random(), 0, 1) * span;
    const topVx = (random() < 0.5 ? -1 : 1) * config.targetSpeed;

    const sideSpan = SIDE_MAX_TOP - SIDE_MIN_TOP;
    const leftDir = random() < 0.5 ? 1 : -1;
    const leftY = SIDE_MIN_TOP + clamp(random(), 0, 1) * sideSpan;
    const rightY = SIDE_MIN_TOP + clamp(random(), 0, 1) * sideSpan;
    const rightDir = -leftDir;

    const top = {
      kind: 'top',
      x: startX,
      y: TARGET_BAND_HEIGHT / 2 - size / 2,
      w: size,
      h: size,
      vx: topVx,
      vy: 0,
      active: true,
      cooldown: 0,
      lit: false,
    };
    const sideHeight = config.sideHeight;
    const left = {
      kind: 'left',
      x: SIDE_TARGET_GAP,
      y: leftY,
      w: SIDE_TARGET_WIDTH,
      h: sideHeight,
      vx: 0,
      vy: leftDir * config.sideSpeed,
      active: true,
      cooldown: 0,
      lit: false,
    };
    const right = {
      kind: 'right',
      x: WORLD.width - SIDE_TARGET_GAP - SIDE_TARGET_WIDTH,
      y: rightY,
      w: SIDE_TARGET_WIDTH,
      h: sideHeight,
      vx: 0,
      vy: rightDir * config.sideSpeed,
      active: true,
      cooldown: 0,
      lit: false,
    };

    return {
      difficulty: level,
      config: config,
      status: 'playing',
      targets: { top: top, left: left, right: right },
      targetOrder: TARGET_ORDER,
      paddle: makePaddle(),
      // The ball starts docked inside the top beacon. It rides that beacon
      // during the countdown, then detaches and drops straight down.
      ball: {
        x: top.x + size / 2,
        y: top.y + size / 2,
        vx: 0,
        vy: 0,
        r: BALL_RADIUS,
      },
      time: 0,
      serveTimer: config.serveDelay,
      rally: 0,
      wallBounces: 0,
      /** Target hits only count after the ball has left the top launch band. */
      targetArmed: false,
      score: 0,
      combo: 0,
      comboTimer: 0,
      targetHits: 0,
      overtime: false,
      nextMilestone: 15,
      events: [],
    };
  }

  /** A pre-rally court for menus: set up, but not advancing until start. */
  function createIdleGame(difficulty, rng) {
    const game = createGame(difficulty, rng);
    game.status = 'idle';
    return game;
  }

  function takeEvents(state) {
    if (state.events.length === 0) return [];
    const events = state.events;
    state.events = [];
    return events;
  }

  function litCount(state) {
    return TARGET_ORDER.reduce(function (count, kind) {
      return count + (state.targets[kind].lit ? 1 : 0);
    }, 0);
  }

  function allBeaconsLit(state) {
    return litCount(state) === TARGET_ORDER.length;
  }

  /** An active, lit target is a solid bumper; otherwise the target is a ghost. */
  function paddleEndpoints(paddle) {
    const rad = (paddle.tiltDeg * Math.PI) / 180;
    const ux = Math.cos(rad);
    // Screen Y grows downward, so positive tilt slopes the right end down.
    const uy = Math.sin(rad);
    return {
      ax: paddle.x - ux * paddle.halfLength,
      ay: paddle.y - uy * paddle.halfLength,
      bx: paddle.x + ux * paddle.halfLength,
      by: paddle.y + uy * paddle.halfLength,
      ux: ux,
      uy: uy,
    };
  }

  function paddleMinX(paddle) {
    const rad = (paddle.tiltDeg * Math.PI) / 180;
    const reach =
      Math.abs(Math.cos(rad)) * paddle.halfLength + paddle.halfThickness;
    return reach + WALL_MARGIN;
  }

  function paddleMaxX(paddle) {
    return WORLD.width - paddleMinX(paddle);
  }

  /** Closest point on segment AB to point P. */
  function closestPointOnSegment(px, py, ax, ay, bx, by) {
    const abx = bx - ax;
    const aby = by - ay;
    const lengthSq = abx * abx + aby * aby;
    if (lengthSq === 0) return { x: ax, y: ay, t: 0 };
    const t = clamp(((px - ax) * abx + (py - ay) * aby) / lengthSq, 0, 1);
    return { x: ax + abx * t, y: ay + aby * t, t: t };
  }

  /** Circle vs axis-aligned rectangle collision. */
  function circleIntersectsRect(cx, cy, radius, rx, ry, rw, rh) {
    const nearestX = clamp(cx, rx, rx + rw);
    const nearestY = clamp(cy, ry, ry + rh);
    const dx = cx - nearestX;
    const dy = cy - nearestY;
    return dx * dx + dy * dy <= radius * radius;
  }

  function updateTargets(state, dt) {
    const targets = state.targets;

    for (let i = 0; i < TARGET_ORDER.length; i += 1) {
      const kind = TARGET_ORDER[i];
      const target = targets[kind];

      if (kind === 'top') {
        target.x += target.vx * dt;
        const maxX = WORLD.width - target.w;
        if (target.x <= 0) {
          target.x = 0;
          target.vx = Math.abs(target.vx);
        } else if (target.x >= maxX) {
          target.x = maxX;
          target.vx = -Math.abs(target.vx);
        }
      } else {
        target.y += target.vy * dt;
        if (target.y <= SIDE_MIN_TOP) {
          target.y = SIDE_MIN_TOP;
          target.vy = Math.abs(target.vy);
        } else if (target.y >= SIDE_MAX_TOP) {
          target.y = SIDE_MAX_TOP;
          target.vy = -Math.abs(target.vy);
        }
      }

      if (!target.active) {
        target.cooldown -= dt;
        if (target.cooldown <= 0) {
          target.cooldown = 0;
          target.active = true;
        }
      }
    }
  }

  function updatePaddle(state, dt, controls) {
    const paddle = state.paddle;
    const previousX = paddle.x;

    if (
      controls &&
      typeof controls.tiltDeg === 'number' &&
      Number.isFinite(controls.tiltDeg)
    ) {
      paddle.tiltDeg = clamp(
        controls.tiltDeg,
        PADDLE_TILT_MIN,
        PADDLE_TILT_MAX,
      );
    }

    const minX = paddleMinX(paddle);
    const maxX = paddleMaxX(paddle);
    const moveDir = clamp((controls && controls.moveDir) || 0, -1, 1);

    let nextX = paddle.x;
    if (Math.abs(moveDir) > 0.001) {
      nextX = paddle.x + moveDir * state.config.paddleSpeed * dt;
    } else if (
      controls &&
      typeof controls.pointerX === 'number' &&
      Number.isFinite(controls.pointerX)
    ) {
      nextX = controls.pointerX;
    }

    paddle.x = clamp(nextX, minX, maxX);
    paddle.vx = (paddle.x - previousX) / dt;
  }

  function updateCombo(state, dt) {
    if (state.combo > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) {
        state.combo = 0;
        state.comboTimer = 0;
        state.events.push({ type: 'comboEnd' });
      }
    }
  }

  function updateMilestones(state) {
    while (
      state.nextMilestone <= 45 &&
      state.time >= state.nextMilestone
    ) {
      state.events.push({ type: 'milestone', at: state.nextMilestone });
      state.nextMilestone += 15;
    }
  }

  function registerTargetHit(state, target, contactX, contactY) {
    const base = target.kind === 'top' ? TOP_POINTS : SIDE_POINTS;

    if (state.combo > 0 && state.comboTimer > 0) {
      state.combo = Math.min(COMBO_MAX, state.combo + 1);
    } else {
      state.combo = 1;
    }
    state.comboTimer = COMBO_WINDOW;

    const multiplier = state.combo;
    const points = base * multiplier;
    state.score += points;
    state.targetHits += 1;

    target.lit = true;
    target.active = false;
    target.cooldown = state.config.targetCooldown;

    const lit = litCount(state);
    state.events.push({
      type: 'target',
      kind: target.kind,
      x: target.x + target.w / 2,
      y: target.y + target.h / 2,
      contactX: contactX,
      contactY: contactY,
      base: base,
      points: points,
      multiplier: multiplier,
      combo: state.combo,
      score: state.score,
      hits: state.targetHits,
      lit: lit,
      allLit: lit === TARGET_ORDER.length,
    });
  }

  /**
   * Bounce the ball off an active beacon and score it. Inactive (recharging)
   * beacons are ghosts and never reach this function.
   */
  function collideBallWithTarget(state, target) {
    const ball = state.ball;
    const nxClamp = clamp(ball.x, target.x, target.x + target.w);
    const nyClamp = clamp(ball.y, target.y, target.y + target.h);
    let dx = ball.x - nxClamp;
    let dy = ball.y - nyClamp;
    const distSq = dx * dx + dy * dy;

    if (distSq > ball.r * ball.r) return false;

    let nx;
    let ny;
    let penetration;

    if (distSq > 1e-8) {
      const dist = Math.sqrt(distSq);
      nx = dx / dist;
      ny = dy / dist;
      penetration = ball.r - dist;
    } else {
      // Ball centre is inside the rectangle: exit through the nearest face.
      const left = ball.x - target.x;
      const right = target.x + target.w - ball.x;
      const top = ball.y - target.y;
      const bottom = target.y + target.h - ball.y;
      const min = Math.min(left, right, top, bottom);
      if (min === left) {
        nx = -1;
        ny = 0;
        penetration = left + ball.r;
      } else if (min === right) {
        nx = 1;
        ny = 0;
        penetration = right + ball.r;
      } else if (min === top) {
        nx = 0;
        ny = -1;
        penetration = top + ball.r;
      } else {
        nx = 0;
        ny = 1;
        penetration = bottom + ball.r;
      }
    }

    const contactX = nxClamp;
    const contactY = nyClamp;

    ball.x += nx * penetration;
    ball.y += ny * penetration;

    const vn = ball.vx * nx + ball.vy * ny;
    if (vn < 0) {
      ball.vx -= (1 + TARGET_RESTITUTION) * vn * nx;
      ball.vy -= (1 + TARGET_RESTITUTION) * vn * ny;
    }

    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > MAX_BALL_SPEED) {
      const scale = MAX_BALL_SPEED / speed;
      ball.vx *= scale;
      ball.vy *= scale;
    }

    registerTargetHit(state, target, contactX, contactY);
    return true;
  }

  function collideBallWithTargets(state) {
    if (!state.targetArmed) return;

    for (let i = 0; i < TARGET_ORDER.length; i += 1) {
      const target = state.targets[TARGET_ORDER[i]];
      if (target.active) collideBallWithTarget(state, target);
    }
  }

  function collideBallWithPaddle(state) {
    const ball = state.ball;
    const paddle = state.paddle;
    const ends = paddleEndpoints(paddle);
    const closest = closestPointOnSegment(
      ball.x,
      ball.y,
      ends.ax,
      ends.ay,
      ends.bx,
      ends.by,
    );
    const dx = ball.x - closest.x;
    const dy = ball.y - closest.y;
    const distance = Math.hypot(dx, dy);
    const minDistance = ball.r + paddle.halfThickness;

    if (distance >= minDistance) return;

    // Normal points from the paddle surface toward the ball.
    let nx;
    let ny;
    if (distance > 1e-6) {
      nx = dx / distance;
      ny = dy / distance;
    } else {
      // Dead-centre hit: face the paddle toward the incoming ball.
      const paddleVx0 = clamp(
        paddle.vx,
        -MAX_PADDLE_SPEED_FOR_IMPACT,
        MAX_PADDLE_SPEED_FOR_IMPACT,
      );
      const relVx = ball.vx - paddleVx0;
      const relVy = ball.vy;
      const candidates = [
        [ends.uy, -ends.ux],
        [-ends.uy, ends.ux],
      ];
      if (relVx * candidates[0][0] + relVy * candidates[0][1] < 0) {
        nx = candidates[0][0];
        ny = candidates[0][1];
      } else if (relVx * candidates[1][0] + relVy * candidates[1][1] < 0) {
        nx = candidates[1][0];
        ny = candidates[1][1];
      } else {
        nx = candidates[0][1] < 0 ? candidates[0][0] : candidates[1][0];
        ny = candidates[0][1] < 0 ? candidates[0][1] : candidates[1][1];
      }
    }

    const overlap = minDistance - distance;
    ball.x += nx * overlap;
    ball.y += ny * overlap;

    const paddleVx = clamp(
      paddle.vx,
      -MAX_PADDLE_SPEED_FOR_IMPACT,
      MAX_PADDLE_SPEED_FOR_IMPACT,
    );
    const relativeNormalSpeed = (ball.vx - paddleVx) * nx + ball.vy * ny;

    // Only bounce when moving into the paddle. This avoids double kicks while
    // the ball is still resting against the surface after separation.
    if (relativeNormalSpeed >= 0) return;

    const impulse =
      -(1 + PADDLE_RESTITUTION) * relativeNormalSpeed +
      state.config.paddleKick;

    ball.vx += nx * impulse;
    ball.vy += ny * impulse;

    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > MAX_BALL_SPEED) {
      const scale = MAX_BALL_SPEED / speed;
      ball.vx *= scale;
      ball.vy *= scale;
    }

    state.rally += 1;
    state.events.push({
      type: 'paddle',
      x: closest.x,
      y: closest.y,
      angle: paddle.tiltDeg,
      speed: Math.hypot(ball.vx, ball.vy),
      rally: state.rally,
    });
  }

  function bounceWalls(state) {
    const ball = state.ball;
    const speed = Math.hypot(ball.vx, ball.vy);

    if (ball.x - ball.r < 0) {
      ball.x = ball.r;
      if (ball.vx < 0) {
        ball.vx = -ball.vx * WALL_RESTITUTION;
        state.wallBounces += 1;
        state.events.push({
          type: 'wall',
          wall: 'left',
          x: 0,
          y: ball.y,
          speed: speed,
        });
      }
    } else if (ball.x + ball.r > WORLD.width) {
      ball.x = WORLD.width - ball.r;
      if (ball.vx > 0) {
        ball.vx = -ball.vx * WALL_RESTITUTION;
        state.wallBounces += 1;
        state.events.push({
          type: 'wall',
          wall: 'right',
          x: WORLD.width,
          y: ball.y,
          speed: speed,
        });
      }
    }

    if (ball.y - ball.r < 0) {
      ball.y = ball.r;
      if (ball.vy < 0) {
        ball.vy = -ball.vy * WALL_RESTITUTION;
        state.wallBounces += 1;
        state.events.push({
          type: 'wall',
          wall: 'top',
          x: ball.x,
          y: 0,
          speed: speed,
        });
      }
    }
  }

  function finishWin(state) {
    const ball = state.ball;
    ball.vx = 0;
    ball.vy = 0;
    state.status = 'won';
    state.events.push({
      type: 'win',
      x: ball.x,
      y: ball.y,
      time: state.time,
      score: state.score,
      combo: state.combo,
      hits: state.targetHits,
      rally: state.rally,
      lit: litCount(state),
      overtime: state.overtime,
    });
  }

  function stepOnce(state, dt, controls) {
    updateTargets(state, dt);
    updatePaddle(state, dt, controls);

    const ball = state.ball;

    // Countdown: the ball rides inside the moving top beacon while the paddle
    // and targets remain live. On release it has zero horizontal speed.
    if (state.serveTimer > 0) {
      const top = state.targets.top;
      ball.x = top.x + top.w / 2;
      ball.y = top.y + top.h / 2;
      ball.vx = 0;
      ball.vy = 0;
      state.serveTimer -= dt;
      if (state.serveTimer > 0) return;
      state.serveTimer = 0;
      state.events.push({ type: 'serve', x: ball.x, y: ball.y });
      return;
    }

    state.time += dt;
    updateCombo(state, dt);
    updateMilestones(state);

    // Gravity + integration. The first drop has vx = 0, so it stays vertical.
    ball.vy += state.config.gravity * dt;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    // Target hits count once the ball has fully left the top launch band.
    if (!state.targetArmed && ball.y - ball.r > TARGET_BAND_HEIGHT) {
      state.targetArmed = true;
    }

    collideBallWithTargets(state);
    bounceWalls(state);
    collideBallWithPaddle(state);

    // Entering overtime is announced once when the clock runs out with a
    // beacon still dark.
    if (
      !state.overtime &&
      state.time >= SHIFT_SECONDS &&
      !allBeaconsLit(state)
    ) {
      state.overtime = true;
      state.events.push({ type: 'overtime', time: state.time });
    }

    // Victory: full minute survived AND every beacon lit. Never before 1:00.
    if (state.time >= SHIFT_SECONDS && allBeaconsLit(state)) {
      finishWin(state);
      return;
    }

    // Floor: game over as soon as the ball touches the bottom edge.
    if (ball.y + ball.r >= WORLD.height) {
      ball.y = WORLD.height - ball.r;
      ball.vx = 0;
      ball.vy = 0;
      state.status = 'gameover';
      state.events.push({
        type: 'floor',
        x: ball.x,
        y: WORLD.height,
        time: state.time,
        score: state.score,
        hits: state.targetHits,
      });
    }
  }

  /**
   * Advance the simulation. Frame-sized deltas are split into small substeps
   * to prevent fast balls from tunneling through the paddle or beacons.
   */
  function stepGame(state, dt, controls) {
    if (state.status !== 'playing') return;
    if (!Number.isFinite(dt) || dt <= 0) return;
    const input = controls || {};

    const total = Math.min(dt, MAX_FRAME_DT);
    const substeps = Math.max(1, Math.ceil(total / MAX_SUBSTEP));
    const step = total / substeps;

    for (let i = 0; i < substeps && state.status === 'playing'; i += 1) {
      stepOnce(state, step, input);
    }
  }

  // ------------------------------------------------------------- auto-play

  const AUTO_TILTS = [
    -65, -56, -47, -38, -30, -23, -16, -9, -4, 0, 4, 9, 16, 23, 30, 38, 47,
    56, 65,
  ];
  const AUTO_LOOKAHEAD_FRAMES = 420; // 3.5 seconds at 1/120s simulation steps
  const AUTO_LOOKAHEAD_STEP = 1 / 120;

  function cloneForLookahead(state) {
    const copy = JSON.parse(JSON.stringify(state));
    copy.events = [];
    return copy;
  }

  /**
   * Simulate one constant-tilt cycle from the current state until the ball has
   * bounced off the paddle and is descending toward it again (or the rally
   * ends / the horizon runs out). The simulated paddle tracks the ball exactly
   * like the real autopilot, so it always makes the next catch.
   */
  function evaluateAutoTilt(actual, tiltDeg) {
    const sim = cloneForLookahead(actual);
    const startScore = sim.score;
    const startHits = sim.targetHits;
    const startRally = sim.rally;
    const startTime = sim.time;
    let bounced = false;

    for (let i = 0; i < AUTO_LOOKAHEAD_FRAMES; i += 1) {
      stepGame(sim, AUTO_LOOKAHEAD_STEP, {
        pointerX: sim.ball.x,
        moveDir: 0,
        tiltDeg: tiltDeg,
      });
      if (sim.status !== 'playing') break;
      if (sim.rally > startRally) bounced = true;
      if (bounced && sim.ball.vy > 0 && sim.ball.y > 430) break;
    }

    let newBeacons = 0;
    for (let k = 0; k < TARGET_ORDER.length; k += 1) {
      const kind = TARGET_ORDER[k];
      if (!actual.targets[kind].lit && sim.targets[kind].lit) {
        newBeacons += 1;
      }
    }

    return {
      tilt: tiltDeg,
      status: sim.status,
      newBeacons: newBeacons,
      scoreGain: sim.score - startScore,
      hits: sim.targetHits - startHits,
      elapsed: sim.time - startTime,
    };
  }

  function isBetterAutoResult(candidate, best) {
    if (!best) return true;
    if (candidate.status === 'gameover') return false;
    if (candidate.status === 'won' && best.status !== 'won') return true;
    if (best.status === 'won' && candidate.status !== 'won') return false;

    if (candidate.newBeacons !== best.newBeacons) {
      return candidate.newBeacons > best.newBeacons;
    }
    if (candidate.scoreGain !== best.scoreGain) {
      return candidate.scoreGain > best.scoreGain;
    }
    if (candidate.hits !== best.hits) return candidate.hits > best.hits;
    if (candidate.elapsed !== best.elapsed) {
      return candidate.elapsed < best.elapsed;
    }
    return Math.abs(candidate.tilt) < Math.abs(best.tilt);
  }

  /**
   * Auto-play controller. It always keeps the paddle under the ball (so the
   * ball can never reach the floor), and once per descent it looks ahead with
   * a range of paddle tilts. It picks whichever tilt lights the most missing
   * beacons, then whichever earns the most points, then flat for safety.
   */
  function createAutoPilot() {
    let chosenTilt = 0;
    let evaluatedRally = -1;

    return {
      controls: function (state) {
        if (state.status !== 'playing') {
          return { pointerX: null, moveDir: 0, tiltDeg: chosenTilt };
        }

        if (
          state.ball.vy > 0 &&
          state.ball.y > 430 &&
          state.ball.y < 565 &&
          state.rally !== evaluatedRally
        ) {
          evaluatedRally = state.rally;
          let best = null;

          for (let i = 0; i < AUTO_TILTS.length; i += 1) {
            const result = evaluateAutoTilt(state, AUTO_TILTS[i]);
            if (isBetterAutoResult(result, best)) best = result;
          }

          chosenTilt = best && best.status !== 'gameover' ? best.tilt : 0;
        }

        return {
          pointerX: state.ball.x,
          moveDir: 0,
          tiltDeg: chosenTilt,
        };
      },
    };
  }

  // ------------------------------------------------------------- formatting

  /** Formats seconds as m:ss.t for scoreboards. */
  function formatTime(seconds) {
    const safe = Math.max(0, seconds);
    const minutes = Math.floor(safe / 60);
    const secs = Math.floor(safe % 60);
    const tenths = Math.floor((safe * 10) % 10);
    return (
      minutes +
      ':' +
      String(secs).padStart(2, '0') +
      '.' +
      String(tenths)
    );
  }

  return {
    WORLD: WORLD,
    TARGET_BAND_RATIO: TARGET_BAND_RATIO,
    TARGET_BAND_HEIGHT: TARGET_BAND_HEIGHT,
    BALL_DIAMETER: BALL_DIAMETER,
    BALL_RADIUS: BALL_RADIUS,
    PADDLE_LENGTH: PADDLE_LENGTH,
    PADDLE_HALF_LENGTH: PADDLE_HALF_LENGTH,
    PADDLE_HALF_THICKNESS: PADDLE_HALF_THICKNESS,
    PADDLE_DEFAULT_X: PADDLE_DEFAULT_X,
    PADDLE_Y: PADDLE_Y,
    PADDLE_TILT_MIN: PADDLE_TILT_MIN,
    PADDLE_TILT_MAX: PADDLE_TILT_MAX,
    TARGET_ORDER: TARGET_ORDER,
    SIDE_TARGET_WIDTH: SIDE_TARGET_WIDTH,
    SIDE_TARGET_GAP: SIDE_TARGET_GAP,
    SIDE_MIN_TOP: SIDE_MIN_TOP,
    SIDE_MAX_TOP: SIDE_MAX_TOP,
    SHIFT_SECONDS: SHIFT_SECONDS,
    COMBO_WINDOW: COMBO_WINDOW,
    COMBO_MAX: COMBO_MAX,
    TOP_POINTS: TOP_POINTS,
    SIDE_POINTS: SIDE_POINTS,
    DIFFICULTY_ORDER: DIFFICULTY_ORDER,
    DIFFICULTY_CONFIGS: DIFFICULTY_CONFIGS,
    createGame: createGame,
    createIdleGame: createIdleGame,
    takeEvents: takeEvents,
    litCount: litCount,
    allBeaconsLit: allBeaconsLit,
    paddleEndpoints: paddleEndpoints,
    paddleMinX: paddleMinX,
    paddleMaxX: paddleMaxX,
    closestPointOnSegment: closestPointOnSegment,
    circleIntersectsRect: circleIntersectsRect,
    stepGame: stepGame,
    createAutoPilot: createAutoPilot,
    formatTime: formatTime,
  };
});

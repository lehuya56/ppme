'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../engine.js');

function makeRng(seed) {
  let s = seed >>> 0;
  return function () {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function launchState(difficulty = 'normal', seed = 0.5) {
  const state = E.createGame(difficulty, () => seed);
  state.serveTimer = 0;
  state.targetArmed = true;
  state.ball.vx = 0;
  state.ball.vy = 0;
  return state;
}

function advance(state, seconds, controls = {}) {
  const frames = Math.max(1, Math.ceil(seconds * 120));
  for (let i = 0; i < frames && state.status === 'playing'; i += 1) {
    E.stepGame(state, seconds / frames, controls);
  }
}

function noGravity(state) {
  state.config = { ...state.config, gravity: 0 };
}

function freezeTargets(state) {
  E.TARGET_ORDER.forEach((kind) => {
    state.targets[kind].vx = 0;
    state.targets[kind].vy = 0;
  });
}

function placeBallAway(state) {
  state.ball.x = 500;
  state.ball.y = 300;
  state.ball.vx = 0;
  state.ball.vy = 0;
}

function setupTopHit(state) {
  placeBallAway(state);
  const top = state.targets.top;
  top.x = 475;
  top.y = E.TARGET_BAND_HEIGHT / 2 - top.h / 2;
  top.vx = 0;
  top.vy = 0;
  top.active = true;
  state.ball.x = 500;
  state.ball.y = top.y + top.h + state.ball.r + 30;
  state.ball.vx = 0;
  state.ball.vy = -400;
}

function setupLeftHit(state) {
  placeBallAway(state);
  const left = state.targets.left;
  left.y = 200;
  left.vy = 0;
  left.active = true;
  state.ball.x = left.x + left.w + state.ball.r + 25;
  state.ball.y = left.y + left.h / 2;
  state.ball.vx = -400;
  state.ball.vy = 0;
}

function setupRightHit(state) {
  placeBallAway(state);
  const right = state.targets.right;
  right.y = 200;
  right.vy = 0;
  right.active = true;
  state.ball.x = right.x - state.ball.r - 25;
  state.ball.y = right.y + right.h / 2;
  state.ball.vx = 400;
  state.ball.vy = 0;
}

describe('court and beacons', () => {
  it('uses a 2D court with a top target band exactly 1/10th of the height', () => {
    assert.ok(E.WORLD.width > 0);
    assert.ok(E.WORLD.height > 0);
    assert.equal(E.TARGET_BAND_RATIO, 0.1);
    assert.equal(E.TARGET_BAND_HEIGHT, E.WORLD.height / 10);
  });

  it('has one paddle exactly three ball diameters long, with a 130-degree tilt range', () => {
    const state = E.createGame('normal', () => 0.5);
    assert.equal(E.PADDLE_LENGTH, E.BALL_DIAMETER * 3);
    assert.equal(state.paddle.halfLength * 2, E.BALL_DIAMETER * 3);
    assert.equal(E.PADDLE_TILT_MIN, -65);
    assert.equal(E.PADDLE_TILT_MAX, 65);
    const ends = E.paddleEndpoints(state.paddle);
    assert.ok(Math.abs(Math.hypot(ends.bx - ends.ax, ends.by - ends.ay) - 54) < 1e-6);
  });

  it('tilts the paddle clockwise for positive angles and anti-clockwise for negative', () => {
    const state = E.createGame('normal', () => 0.5);
    state.paddle.tiltDeg = 30;
    const right = E.paddleEndpoints(state.paddle);
    assert.ok(right.by > right.ay, 'positive tilt slopes the right end down');
    state.paddle.tiltDeg = -30;
    const left = E.paddleEndpoints(state.paddle);
    assert.ok(left.by < left.ay, 'negative tilt slopes the right end up');
  });

  it('starts with one top and two vertical side beacons, all inside the court', () => {
    for (const level of E.DIFFICULTY_ORDER) {
      const state = E.createGame(level, () => 0.5);
      const { top, left, right } = state.targets;
      assert.deepEqual(state.targetOrder, ['top', 'left', 'right']);
      assert.ok(top.w > 0 && top.h > 0);
      assert.ok(top.y >= 0 && top.y + top.h <= E.TARGET_BAND_HEIGHT);
      assert.ok(top.x >= 0 && top.x + top.w <= E.WORLD.width);

      for (const side of [left, right]) {
        assert.ok(side.h > side.w, 'side beacons are vertical');
        assert.ok(side.w === E.SIDE_TARGET_WIDTH);
        assert.ok(side.y >= E.SIDE_MIN_TOP && side.y <= E.SIDE_MAX_TOP);
      }
      assert.equal(left.x, E.SIDE_TARGET_GAP);
      assert.equal(right.x + right.w, E.WORLD.width - E.SIDE_TARGET_GAP);
      assert.ok(left.vy !== 0 && right.vy !== 0);
    }
  });

  it('patrols all three beacons continuously inside their lanes', () => {
    for (const level of E.DIFFICULTY_ORDER) {
      const state = E.createGame(level, () => 0.5);
      state.serveTimer = 999; // countdown keeps targets live without releasing the ball
      const topStart = { x: state.targets.top.x, y: state.targets.top.y };
      const sideStart = {
        left: state.targets.left.y,
        right: state.targets.right.y,
      };
      let sawTopMove = false;
      let sawLeftMove = false;
      let sawRightMove = false;

      for (let i = 0; i < 60 * 20; i += 1) {
        E.stepGame(state, 1 / 60);
        const { top, left, right } = state.targets;
        assert.ok(top.x >= 0 && top.x <= E.WORLD.width - top.w);
        assert.equal(top.y, topStart.y);
        assert.ok(left.y >= E.SIDE_MIN_TOP && left.y <= E.SIDE_MAX_TOP);
        assert.ok(right.y >= E.SIDE_MIN_TOP && right.y <= E.SIDE_MAX_TOP);
        if (Math.abs(top.x - topStart.x) > 1) sawTopMove = true;
        if (Math.abs(left.y - sideStart.left) > 1) sawLeftMove = true;
        if (Math.abs(right.y - sideStart.right) > 1) sawRightMove = true;
      }
      assert.ok(sawTopMove && sawLeftMove && sawRightMove);
    }
  });

  it('shrinks top beacons and speeds up patrols as difficulty rises', () => {
    const states = E.DIFFICULTY_ORDER.map((level) =>
      E.createGame(level, () => 0.5),
    );
    assert.ok(states[0].targets.top.w > states[1].targets.top.w);
    assert.ok(states[1].targets.top.w > states[2].targets.top.w);
    assert.ok(
      Math.abs(states[0].targets.top.vx) < Math.abs(states[1].targets.top.vx),
    );
    assert.ok(
      Math.abs(states[1].targets.top.vx) < Math.abs(states[2].targets.top.vx),
    );
  });

  it('runs Easy mode at half speed (velocities halved, gravity quartered)', () => {
    const easy = E.DIFFICULTY_CONFIGS.easy;
    assert.equal(easy.targetSpeed, 60);
    assert.equal(easy.sideSpeed, 31);
    assert.equal(easy.paddleKick, 190);
    assert.equal(easy.gravity, 125);
    const state = E.createGame('easy', () => 0.5);
    assert.ok(Math.abs(state.targets.top.vx) === 60);
    assert.ok(Math.abs(state.targets.left.vy) === 31);
    assert.ok(Math.abs(state.targets.right.vy) === 31);
  });
});

describe('serve from the moving top beacon', () => {
  it('starts the ball inside the moving top beacon and rides along during the countdown', () => {
    const state = E.createGame('normal', () => 0.3);
    const top = state.targets.top;
    assert.equal(state.ball.x, top.x + top.w / 2);
    assert.equal(state.ball.y, top.y + top.h / 2);
    assert.equal(state.ball.vx, 0);
    assert.equal(state.ball.vy, 0);
    assert.equal(state.targetArmed, false);

    const startX = state.ball.x;
    advance(state, 0.5);
    assert.equal(state.ball.x, state.targets.top.x + top.w / 2);
    assert.equal(state.ball.y, state.targets.top.y + top.h / 2);
    assert.notEqual(state.ball.x, startX, 'ball rides the moving target');
    assert.equal(state.status, 'playing');
  });

  it('drops straight down with zero horizontal speed when released', () => {
    const state = E.createGame('easy', () => 0.5);
    let guard = 0;
    while (state.serveTimer > 0 && guard < 1000) {
      E.stepGame(state, 1 / 120);
      guard += 1;
    }
    assert.equal(state.serveTimer, 0);
    assert.equal(state.ball.vx, 0);
    assert.equal(state.ball.vy, 0);
    const releaseX = state.ball.x;
    const serveEvent = E.takeEvents(state).find((e) => e.type === 'serve');
    assert.ok(serveEvent);

    advance(state, 0.2);
    assert.equal(state.ball.x, releaseX, 'first drop stays perfectly vertical');
    assert.ok(state.ball.vy > 0, 'gravity accelerates the ball downward');
    assert.equal(state.status, 'playing');
  });

  it('does not bounce off or score the top beacon while the ball is still emerging', () => {
    const state = E.createGame('hard', () => 0.5);
    state.targets.top.vx = 0;
    state.targets.left.vy = 0;
    state.targets.right.vy = 0;
    state.targets.top.x = 475;
    advance(state, state.config.serveDelay + 0.05);
    assert.equal(state.status, 'playing');
    assert.equal(state.targets.top.lit, false);
    assert.equal(state.targets.top.active, true);
    assert.equal(state.score, 0);
    assert.equal(E.takeEvents(state).some((e) => e.type === 'target'), false);
  });

  it('applies gravity so falling speed grows over time', () => {
    const state = launchState();
    freezeTargets(state);
    state.ball.x = 500;
    state.ball.y = 200;
    state.ball.vy = 0;
    E.stepGame(state, 0.1);
    const firstVy = state.ball.vy;
    assert.ok(firstVy > 0);
    E.stepGame(state, 0.1);
    assert.ok(state.ball.vy > firstVy);
  });
});

describe('tilting the single paddle', () => {
  it('bounces a ball straight up off a flat paddle and sends it sideways with tilt', () => {
    const flat = launchState();
    noGravity(flat);
    freezeTargets(flat);
    flat.targets.top.y = -1000;
    flat.ball.x = 500;
    flat.ball.y = 570;
    flat.ball.vy = 300;
    E.stepGame(flat, 0.05, { pointerX: 500, tiltDeg: 0 });
    assert.equal(flat.rally, 1);
    assert.ok(flat.ball.vy < 0);
    assert.ok(Math.abs(flat.ball.vx) < 1e-6);

    const tiltedRight = launchState();
    noGravity(tiltedRight);
    freezeTargets(tiltedRight);
    tiltedRight.targets.top.y = -1000;
    tiltedRight.ball.x = 500;
    tiltedRight.ball.y = 570;
    tiltedRight.ball.vy = 300;
    E.stepGame(tiltedRight, 0.05, { pointerX: 500, tiltDeg: 35 });
    assert.equal(tiltedRight.paddle.tiltDeg, 35);
    assert.equal(tiltedRight.rally, 1);
    assert.ok(tiltedRight.ball.vx > 150, 'clockwise tilt sends the ball right');
    assert.ok(tiltedRight.ball.vy < 0);
    assert.ok(
      Math.abs(tiltedRight.ball.vx) > Math.abs(tiltedRight.ball.vy),
      'a steep tilt produces a mostly sideways kick',
    );

    const tiltedLeft = launchState();
    noGravity(tiltedLeft);
    freezeTargets(tiltedLeft);
    tiltedLeft.targets.top.y = -1000;
    tiltedLeft.ball.x = 500;
    tiltedLeft.ball.y = 570;
    tiltedLeft.ball.vy = 300;
    E.stepGame(tiltedLeft, 0.05, { pointerX: 500, tiltDeg: -35 });
    assert.equal(tiltedLeft.paddle.tiltDeg, -35);
    assert.equal(tiltedLeft.rally, 1);
    assert.ok(tiltedLeft.ball.vx < -150, 'anti-clockwise tilt sends the ball left');
    assert.ok(tiltedLeft.ball.vy < 0);
  });

  it('clamps tilt to +/-65 degrees and moves the paddle sideways inside the court', () => {
    const state = launchState();
    state.serveTimer = 5;
    E.stepGame(state, 0.1, { pointerX: 80, tiltDeg: 240 });
    assert.equal(state.paddle.tiltDeg, E.PADDLE_TILT_MAX);
    assert.ok(state.paddle.x >= E.paddleMinX(state.paddle));
    assert.ok(state.paddle.x <= 90);
    E.stepGame(state, 0.1, { pointerX: 5000, tiltDeg: -240 });
    assert.equal(state.paddle.tiltDeg, E.PADDLE_TILT_MIN);
    assert.ok(state.paddle.x <= E.paddleMaxX(state.paddle));

    const xAfterPointer = state.paddle.x;
    E.stepGame(state, 0.1, { moveDir: -1 });
    assert.ok(state.paddle.x < xAfterPointer);
    const xAfterLeft = state.paddle.x;
    E.stepGame(state, 0.1, { moveDir: 1 });
    assert.ok(state.paddle.x > xAfterLeft);
  });
});

describe('hitting and recharging beacons', () => {
  it('bounces off the top beacon, lights it, scores, and starts a cooldown', () => {
    const state = launchState();
    noGravity(state);
    freezeTargets(state);
    setupTopHit(state);
    E.stepGame(state, 0.1, { pointerX: 500 });

    const top = state.targets.top;
    assert.equal(top.lit, true);
    assert.equal(top.active, false);
    assert.ok(top.cooldown > 0 && top.cooldown <= state.config.targetCooldown);
    assert.ok(state.ball.vy > 0, 'ball bounces off the underside of the top beacon');
    assert.equal(state.score, E.TOP_POINTS);
    assert.equal(state.combo, 1);
    assert.ok(state.comboTimer > E.COMBO_WINDOW - 0.11);
    assert.ok(state.comboTimer <= E.COMBO_WINDOW);
    assert.equal(state.targetHits, 1);
    const event = E.takeEvents(state).find((e) => e.type === 'target');
    assert.equal(event.kind, 'top');
    assert.equal(event.points, E.TOP_POINTS);
    assert.equal(event.multiplier, 1);
    assert.equal(event.lit, 1);

    // While recharging, the ghost beacon is not solid.
    const remaining = top.cooldown;
    state.serveTimer = 999;
    advance(state, remaining - 0.1);
    assert.equal(top.active, false);
    advance(state, 0.25);
    assert.equal(top.active, true);
    assert.equal(top.cooldown, 0);
    assert.equal(top.lit, true);
  });

  it('bounces the ball off active vertical beacons on the left and right', () => {
    const leftState = launchState();
    noGravity(leftState);
    freezeTargets(leftState);
    setupLeftHit(leftState);
    E.stepGame(leftState, 0.1, {});
    const left = leftState.targets.left;
    assert.equal(left.lit, true);
    assert.equal(left.active, false);
    assert.ok(leftState.ball.vx > 0, 'left beacon reflects the ball back right');
    assert.equal(leftState.score, E.SIDE_POINTS);
    assert.equal(leftState.targets.top.lit, false);
    assert.equal(leftState.targets.right.lit, false);
    const leftEvent = E.takeEvents(leftState).find((e) => e.type === 'target');
    assert.equal(leftEvent.kind, 'left');
    assert.equal(leftEvent.points, E.SIDE_POINTS);

    const rightState = launchState();
    noGravity(rightState);
    freezeTargets(rightState);
    setupRightHit(rightState);
    E.stepGame(rightState, 0.1, {});
    const right = rightState.targets.right;
    assert.equal(right.lit, true);
    assert.equal(right.active, false);
    assert.ok(rightState.ball.vx < 0, 'right beacon reflects the ball back left');
    assert.equal(rightState.score, E.SIDE_POINTS);
    const rightEvent = E.takeEvents(rightState).find((e) => e.type === 'target');
    assert.equal(rightEvent.kind, 'right');
  });

  it('lets the ball pass through a recharging beacon without scoring again', () => {
    const state = launchState();
    noGravity(state);
    freezeTargets(state);
    setupTopHit(state);
    E.stepGame(state, 0.1, { pointerX: 500 });
    E.takeEvents(state);
    const scoreAfterFirst = state.score;

    // Same ball, same place, but the beacon is still a ghost.
    state.ball.x = 500;
    state.ball.y = state.targets.top.y + state.targets.top.h + state.ball.r + 20;
    state.ball.vx = 0;
    state.ball.vy = -400;
    E.stepGame(state, 0.1, { pointerX: 500 });
    assert.equal(state.score, scoreAfterFirst);
    assert.equal(state.targetHits, 1);
    assert.equal(state.ball.vy < 0, true, 'ball carries on through the ghost');
  });
});

describe('combo scoring', () => {
  it('raises the multiplier for quick consecutive beacon hits and resets after the window', () => {
    const state = launchState();
    noGravity(state);
    freezeTargets(state);

    setupTopHit(state);
    E.stepGame(state, 0.1, { pointerX: 500 });
    assert.equal(state.score, 100);
    assert.equal(state.combo, 1);
    assert.ok(state.comboTimer > 5.8 && state.comboTimer <= 6);

    setupLeftHit(state);
    E.stepGame(state, 0.1, {});
    assert.equal(state.combo, 2);
    assert.equal(state.score, 100 + 150 * 2);
    const second = E
      .takeEvents(state)
      .filter((e) => e.type === 'target')
      .pop();
    assert.equal(second.multiplier, 2);
    assert.equal(second.points, 300);
    assert.equal(second.lit, 2);

    // Let the combo window lapse while the ball floats clear of everything.
    placeBallAway(state);
    state.comboTimer = 0.1;
    advance(state, 0.2);
    assert.equal(state.combo, 0);
    assert.equal(state.comboTimer, 0);
    assert.ok(E.takeEvents(state).some((e) => e.type === 'comboEnd'));

    setupRightHit(state);
    E.stepGame(state, 0.1, {});
    assert.equal(state.combo, 1);
    assert.equal(state.score, 400 + E.SIDE_POINTS);
    assert.equal(E.litCount(state), 3);
    assert.equal(E.allBeaconsLit(state), true);
  });

  it('caps the combo multiplier at 9', () => {
    const state = launchState();
    noGravity(state);
    freezeTargets(state);
    state.combo = E.COMBO_MAX;
    state.comboTimer = 4;
    setupTopHit(state);
    E.stepGame(state, 0.1, { pointerX: 500 });
    assert.equal(state.combo, E.COMBO_MAX);
    assert.equal(state.score, 100 * E.COMBO_MAX);
  });
});

describe('walls and floor', () => {
  it('reflects off the left, right and top walls while preserving speed and angle', () => {
    const cases = [
      { wall: 'left', x: 12, y: 300, vx: -300, vy: 120, outVx: 300, outVy: 120 },
      { wall: 'right', x: E.WORLD.width - 12, y: 300, vx: 300, vy: 120, outVx: -300, outVy: 120 },
      { wall: 'top', x: 500, y: 12, vx: 180, vy: -360, outVx: 180, outVy: 360 },
    ];

    for (const testCase of cases) {
      const state = launchState();
      noGravity(state);
      freezeTargets(state);
      E.TARGET_ORDER.forEach((kind) => {
        state.targets[kind].active = false;
        state.targets[kind].cooldown = 999;
      });
      state.paddle.x = testCase.wall === 'left' ? 900 : 100;
      state.ball.x = testCase.x;
      state.ball.y = testCase.y;
      state.ball.vx = testCase.vx;
      state.ball.vy = testCase.vy;
      const speedBefore = Math.hypot(testCase.vx, testCase.vy);

      E.stepGame(state, 0.05, { pointerX: state.paddle.x });

      const wallEvent = E.takeEvents(state).find((e) => e.type === 'wall');
      assert.ok(wallEvent && wallEvent.wall === testCase.wall);
      assert.ok(Math.abs(state.ball.vx - testCase.outVx) <= 1);
      assert.ok(Math.abs(state.ball.vy - testCase.outVy) <= 1);
      assert.ok(Math.abs(Math.hypot(state.ball.vx, state.ball.vy) - speedBefore) < 1);
    }
  });

  it('ends the game when the ball touches the floor, reporting the score', () => {
    const state = launchState();
    noGravity(state);
    freezeTargets(state);
    state.paddle.x = 150;
    state.score = 450;
    state.ball.x = 500;
    state.ball.y = E.WORLD.height - state.ball.r - 8;
    state.ball.vx = 0;
    state.ball.vy = 500;

    E.stepGame(state, 0.05, { pointerX: 150 });

    assert.equal(state.status, 'gameover');
    const floorEvent = E.takeEvents(state).find((e) => e.type === 'floor');
    assert.ok(floorEvent);
    assert.equal(floorEvent.score, 450);
    assert.ok(Math.abs(state.ball.y + state.ball.r - E.WORLD.height) < 1e-6);

    const frozenBall = { ...state.ball };
    E.stepGame(state, 1);
    assert.deepEqual(state.ball, frozenBall);
  });
});

describe('the 60-second shift', () => {
  it('never wins before 60 seconds even when all beacons are lit', () => {
    const state = launchState();
    noGravity(state);
    freezeTargets(state);
    E.TARGET_ORDER.forEach((kind) => {
      state.targets[kind].lit = true;
      state.targets[kind].active = false;
    });
    placeBallAway(state);
    state.time = 59.8;

    advance(state, 0.1, { pointerX: 500 });
    assert.equal(state.status, 'playing');
    assert.ok(state.time < E.SHIFT_SECONDS);
    assert.equal(E.litCount(state), 3);

    advance(state, 0.2, { pointerX: 500 });
    assert.equal(state.status, 'won');
    const win = E.takeEvents(state).find((e) => e.type === 'win');
    assert.ok(win);
    assert.ok(win.time >= E.SHIFT_SECONDS);
    assert.equal(win.overtime, false);
    assert.equal(win.lit, 3);
  });

  it('enters overtime when the clock runs out with a dark beacon and wins when it is lit', () => {
    const state = launchState();
    noGravity(state);
    freezeTargets(state);
    state.targets.top.lit = true;
    state.targets.top.active = false;
    state.targets.left.lit = true;
    state.targets.left.active = false;
    state.targets.right.active = false;
    state.targets.right.cooldown = 999;
    placeBallAway(state);
    state.time = 59.9;

    advance(state, 0.2, { pointerX: 500 });
    assert.equal(state.status, 'playing');
    assert.equal(state.overtime, true);
    assert.ok(E.takeEvents(state).some((e) => e.type === 'overtime'));

    // Now the right beacon becomes active and the ball strikes it during overtime.
    const right = state.targets.right;
    right.active = true;
    right.cooldown = 0;
    right.y = 200;
    right.vy = 0;
    state.ball.x = right.x - state.ball.r - 25;
    state.ball.y = right.y + right.h / 2;
    state.ball.vx = 400;
    state.ball.vy = 0;
    E.stepGame(state, 0.1, {});

    assert.equal(state.status, 'won');
    assert.equal(E.allBeaconsLit(state), true);
    const events = E.takeEvents(state);
    assert.ok(events.some((e) => e.type === 'target' && e.kind === 'right'));
    const win = events.find((e) => e.type === 'win');
    assert.ok(win && win.overtime === true);
    assert.ok(win.time > E.SHIFT_SECONDS);
  });

  it('emits milestones at 15, 30 and 45 seconds', () => {
    const state = launchState();
    noGravity(state);
    freezeTargets(state);
    E.TARGET_ORDER.forEach((kind) => {
      state.targets[kind].active = false;
      state.targets[kind].cooldown = 999;
    });
    placeBallAway(state);
    // Park the ball high with no gravity so it cannot touch the floor.
    state.ball.y = 300;
    state.ball.vy = 0;
    state.ball.vx = 0;
    state.time = 14.9;

    advance(state, 0.2, { pointerX: 500 });
    assert.deepEqual(
      E.takeEvents(state).filter((e) => e.type === 'milestone').map((e) => e.at),
      [15],
    );

    state.time = 44.9;
    advance(state, 0.2, { pointerX: 500 });
    const at = E.takeEvents(state).filter((e) => e.type === 'milestone').map((e) => e.at);
    assert.ok(at.includes(45));
  });
});

describe('auto-play', () => {
  it('returns tracking controls and stays out of idle courts', () => {
    const pilot = E.createAutoPilot();
    const idle = E.createIdleGame('normal', () => 0.5);
    const idleControls = pilot.controls(idle);
    assert.equal(idleControls.pointerX, null);
    assert.equal(idleControls.moveDir, 0);

    const state = E.createGame('normal', () => 0.5);
    const controls = pilot.controls(state);
    assert.equal(controls.pointerX, state.ball.x);
    assert.equal(controls.moveDir, 0);
    assert.ok(controls.tiltDeg >= E.PADDLE_TILT_MIN && controls.tiltDeg <= E.PADDLE_TILT_MAX);
  });

  it('survives a full 60-second shift and lights all three beacons on every difficulty', () => {
    const seeds = [0.17, 0.53, 0.89];
    for (const level of E.DIFFICULTY_ORDER) {
      for (const seed of seeds) {
        const state = E.createGame(level, makeRng(Math.floor(seed * 100000)));
        const pilot = E.createAutoPilot();
        let frames = 0;
        let wonEarly = false;
        while (state.status === 'playing' && frames < 80 * 120) {
          E.stepGame(state, 1 / 120, pilot.controls(state));
          frames += 1;
          if (state.status === 'won' && state.time < E.SHIFT_SECONDS) {
            wonEarly = true;
          }
        }
        assert.equal(
          state.status,
          'won',
          `${level} seed ${seed} should be won by autopilot`,
        );
        assert.equal(wonEarly, false, 'autopilot must never win before 1:00');
        assert.ok(state.time >= E.SHIFT_SECONDS);
        assert.ok(state.time < 70, `${level} seed ${seed} should finish near 1:00`);
        assert.equal(E.litCount(state), 3);
        assert.ok(state.score > 0);
        assert.ok(state.targetHits >= 3);
        assert.ok(state.overtime === false);
      }
    }
  });
});

describe('idle and formatting', () => {
  it('keeps idle courts inactive until a rally starts', () => {
    const state = E.createIdleGame('normal', () => 0.5);
    assert.equal(state.status, 'idle');
    const before = JSON.stringify({ ...state, events: [] });
    E.stepGame(state, 1, { pointerX: 100, tiltDeg: 40 });
    assert.equal(JSON.stringify({ ...state, events: [] }), before);
  });

  it('formats times as m:ss.t', () => {
    assert.equal(E.formatTime(0), '0:00.0');
    assert.equal(E.formatTime(4.37), '0:04.3');
    assert.equal(E.formatTime(59.99), '0:59.9');
    assert.equal(E.formatTime(65.99), '1:05.9');
  });
});

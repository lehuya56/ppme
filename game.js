/*
 * PPMe PingPong — 60 Second Shift browser controller.
 * Depends on engine.js (PingPongEngine) and render.js (PingPongRender).
 */
(function () {
  'use strict';

  const E = window.PingPongEngine;
  const R = window.PingPongRender;
  if (!E || !R) {
    throw new Error('PingPong engine or renderer failed to load.');
  }

  const WORLD = E.WORLD;
  const PALETTE = R.PALETTE;
  const BEACON_META = R.BEACON_META;

  const BEST_KEY = 'ppme-pingpong.best.v2';
  const MUTE_KEY = 'ppme-pingpong.muted.v1';
  const VOLUME_KEY = 'ppme-pingpong.volume.v1';

  const DEFAULT_VOLUME = 45;
  const IDLE_AUTO_DELAY = 9000;
  const AUTO_WIN_DELAY = 2000;
  const AUTO_LOSE_DELAY = 1400;
  const TILT_STEP = 4;

  const ICONS = {
    play:
      '<svg aria-hidden="true" width="13" height="13" viewBox="0 0 14 14" fill="currentColor"><path d="M3 1.6v10.8a.6.6 0 0 0 .92.5l8.2-5.4a.6.6 0 0 0 0-1L3.92 1.1A.6.6 0 0 0 3 1.6Z"/></svg>',
    pause:
      '<svg aria-hidden="true" width="13" height="13" viewBox="0 0 14 14" fill="currentColor"><rect x="2" y="1" width="4" height="12" rx="1.6"/><rect x="8" y="1" width="4" height="12" rx="1.6"/></svg>',
  };

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function formatScore(value) {
    return Math.round(value).toLocaleString('en-US');
  }

  function nextLevel(level) {
    const index = E.DIFFICULTY_ORDER.indexOf(level);
    return index >= 0 ? E.DIFFICULTY_ORDER[index + 1] || null : null;
  }

  // ------------------------------------------------------------ DOM handles

  const el = {};

  function cacheElements() {
    [
      'volumeGroup',
      'muteBtn',
      'soundOnIcon',
      'soundOffIcon',
      'volumeRange',
      'clockStat',
      'clockLabel',
      'clockValue',
      'scoreValue',
      'comboChip',
      'beaconPips',
      'beaconCount',
      'bestLabel',
      'bestValue',
      'stage',
      'court',
      'announcer',
      'idleOverlay',
      'idleLevel',
      'startBtn',
      'autoStartBtn',
      'pauseOverlay',
      'resumeBtn',
      'pauseRestartBtn',
      'winOverlay',
      'winNewBest',
      'winCopy',
      'winTime',
      'winScore',
      'winBest',
      'winNextBtn',
      'winReplayBtn',
      'winHint',
      'loseOverlay',
      'loseCopy',
      'loseTime',
      'loseScore',
      'loseBest',
      'loseRetryBtn',
      'loseHint',
      'statusLine',
      'autoToggleBtn',
      'autoToggleLabel',
      'pauseBtn',
      'pauseBtnIcon',
      'pauseBtnLabel',
      'tiltControl',
      'tiltLeftBtn',
      'tiltRightBtn',
      'tiltDial',
      'dialNeedle',
      'tiltValue',
      'tiltState',
      'slidePad',
      'slideThumb',
      'missionChip',
      'missionClock',
      'missionClockNote',
      'comboPanel',
      'comboValue',
      'comboHint',
      'comboFill',
    ].forEach(function (id) {
      el[id] = document.getElementById(id);
    });

    el.page = document.querySelector('.pp-page');
    el.ctx = el.court.getContext('2d');
    el.diffBtns = Array.from(document.querySelectorAll('[data-difficulty]'));
    el.pipEls = Array.from(document.querySelectorAll('#beaconPips .pp-pip'));
    el.missionBeaconEls = Array.from(
      document.querySelectorAll('.pp-mission-beacon[data-beacon]'),
    );
  }

  // ------------------------------------------------------------ game state

  let state = null;
  let difficulty = 'normal';
  let visuals = null;

  let paused = false;
  let auto = false;
  let autoPilot = E.createAutoPilot();
  let result = null;
  let resultSeq = 0;
  let finishedHandled = true;
  let allLitCelebrated = false;

  let targetTilt = 0;
  let lastTiltKey = '';
  let lastSlideKey = '';

  let best = {};
  let muted = false;
  let soundVolume = DEFAULT_VOLUME;

  let lastUiSig = '';
  let lastInteraction = 0;
  let autoTimer = null;

  const keys = { left: false, right: false };
  const pointer = {
    inside: false,
    x: 0,
    pressed: false,
    pointerId: -1,
    pendingX: null,
  };
  const dialState = { dragging: false, pointerId: -1 };
  const slidePadState = {
    dragging: false,
    pointerId: -1,
    active: false,
    x: WORLD.width / 2,
  };

  let audioCtx = null;

  // ------------------------------------------------------------ storage

  function saveBest() {
    try {
      window.localStorage.setItem(BEST_KEY, JSON.stringify(best));
    } catch (error) {
      // Storage may be unavailable; best scores still work for this session.
    }
  }

  function saveAudioPrefs() {
    try {
      window.localStorage.setItem(VOLUME_KEY, String(soundVolume));
      window.localStorage.setItem(MUTE_KEY, String(muted));
    } catch (error) {
      // Ignore storage failures.
    }
  }

  function loadPreferences() {
    try {
      const rawBest = window.localStorage.getItem(BEST_KEY);
      if (rawBest) {
        const parsed = JSON.parse(rawBest);
        if (parsed && typeof parsed === 'object') {
          const clean = {};
          E.DIFFICULTY_ORDER.forEach(function (level) {
            const value = parsed[level];
            if (
              typeof value === 'number' &&
              Number.isFinite(value) &&
              value > 0 &&
              value < 100000000
            ) {
              clean[level] = Math.floor(value);
            }
          });
          best = clean;
        }
      }

      muted = window.localStorage.getItem(MUTE_KEY) === 'true';

      const rawVolume = window.localStorage.getItem(VOLUME_KEY);
      if (rawVolume !== null && rawVolume !== '') {
        const parsed = Number(rawVolume);
        if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 100) {
          soundVolume = clamp(Math.round(parsed / 5) * 5, 0, 100);
        }
      }
      if (soundVolume === 0) muted = true;
    } catch (error) {
      // Use defaults when storage is unavailable or corrupt.
    }
    renderVolume();
  }

  // ------------------------------------------------------------ audio

  function ensureAudio() {
    try {
      const AudioCtor =
        window.AudioContext ||
        (window.webkitAudioContext ? window.webkitAudioContext : null);
      if (!AudioCtor) return null;
      if (!audioCtx) audioCtx = new AudioCtor();
      if (audioCtx.state === 'suspended') {
        const pending = audioCtx.resume();
        if (pending && typeof pending.catch === 'function') {
          pending.catch(function () {});
        }
      }
      return audioCtx;
    } catch (error) {
      return null;
    }
  }

  /**
   * Play a short synthesized tone. `options.volume` is the tone's relative
   * loudness; the header volume slider (default 45%) scales the final gain.
   */
  function playTone(frequency, duration, options) {
    if (muted || soundVolume <= 0) return;
    const ctx = ensureAudio();
    if (!ctx) return;

    const opts = options || {};
    const type = opts.type || 'sine';
    const base = opts.volume === undefined ? 0.04 : opts.volume;
    const peak = Math.max(0.0001, base * (soundVolume / 100));
    const delay = opts.delay || 0;
    const dur = duration || 0.08;

    try {
      const start = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, frequency), start);
      if (opts.endFrequency) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(20, opts.endFrequency),
          start + dur,
        );
      }
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.03);
    } catch (error) {
      // Audio is a progressive enhancement; ignore synthesis errors.
    }
  }

  function playWinSound() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
    for (let i = 0; i < notes.length; i += 1) {
      playTone(notes[i], i === notes.length - 1 ? 0.46 : 0.2, {
        type: i < 3 ? 'triangle' : 'sine',
        volume: i === notes.length - 1 ? 0.055 : 0.048,
        delay: i * 0.085,
      });
    }
    playTone(1046.5, 0.42, { type: 'sine', volume: 0.025, delay: 0.5 });
  }

  function playLoseSound() {
    playTone(246.94, 0.2, {
      type: 'sawtooth',
      volume: 0.028,
      endFrequency: 164.81,
    });
    playTone(164.81, 0.34, {
      type: 'sine',
      volume: 0.045,
      delay: 0.15,
      endFrequency: 98,
    });
  }

  function renderVolume() {
    if (!el.muteBtn) return;
    const silent = muted || soundVolume === 0;
    el.soundOnIcon.hidden = silent;
    el.soundOffIcon.hidden = !silent;
    el.muteBtn.setAttribute('aria-pressed', String(silent));
    el.muteBtn.setAttribute('aria-label', silent ? 'Unmute sound' : 'Mute sound');
    el.muteBtn.title = silent
      ? 'Sound off (M)'
      : 'Sound ' + soundVolume + '% (M)';
    el.volumeGroup.dataset.silent = String(silent);
    el.volumeRange.value = String(soundVolume);
    el.volumeRange.style.setProperty('--vol', soundVolume + '%');
    el.volumeRange.setAttribute(
      'aria-valuetext',
      soundVolume + '%' + (muted ? ' (muted)' : ''),
    );
  }

  function toggleMute() {
    ensureAudio();
    if (muted || soundVolume === 0) {
      muted = false;
      if (soundVolume === 0) soundVolume = DEFAULT_VOLUME;
      saveAudioPrefs();
      renderVolume();
      playTone(660, 0.07, { type: 'sine', volume: 0.035 });
      setAnnouncement('Sound on at ' + soundVolume + ' percent.');
    } else {
      muted = true;
      saveAudioPrefs();
      renderVolume();
      setAnnouncement('Sound muted.');
    }
  }

  function changeVolume(value) {
    soundVolume = clamp(Number(value), 0, 100);
    muted = soundVolume === 0;
    saveAudioPrefs();
    renderVolume();
  }

  // ------------------------------------------------------------ visual events

  function handleEvents(events) {
    const W = WORLD.width;
    const extras = [PALETTE.cream, PALETTE.gold, '#ffffff'];

    for (let i = 0; i < events.length; i += 1) {
      const event = events[i];

      if (event.type === 'serve') {
        R.addRing(visuals, {
          x: event.x,
          y: event.y,
          color: PALETTE.ball,
          maxRadius: 46,
          maxLife: 0.34,
          lineWidth: 3,
        });
        playTone(620, 0.08, { type: 'sine', volume: 0.04 });
      } else if (event.type === 'paddle') {
        visuals.shake = Math.max(
          visuals.shake,
          2.0 + Math.min(event.rally, 20) * 0.06,
        );
        R.addRing(visuals, {
          x: event.x,
          y: event.y,
          color: PALETTE.paddle,
          maxRadius: 46,
          maxLife: 0.32,
          lineWidth: 3.2,
        });
        R.addBurst(visuals, {
          x: event.x,
          y: event.y,
          count: 7,
          colors: [PALETTE.paddle, '#ffffff', PALETTE.cream],
          speedMin: 50,
          speedMax: 200,
          lifeMin: 0.24,
          lifeMax: 0.48,
          sizeMin: 1.3,
          sizeMax: 3.1,
          gravity: 260,
          upBias: 55,
        });
        const pitch = 190 + Math.min(event.rally, 30) * 11;
        playTone(pitch, 0.075, {
          type: 'triangle',
          volume: 0.052,
          endFrequency: pitch * 1.28,
        });
        buzz(7);
      } else if (event.type === 'wall') {
        visuals.wallFlash[event.wall] = 1;
        const x =
          event.wall === 'left'
            ? 8
            : event.wall === 'right'
              ? W - 8
              : event.x;
        const y = event.wall === 'top' ? 8 : event.y;
        R.addRing(visuals, {
          x: x,
          y: y,
          color: '#ffe2b8',
          maxRadius: 26,
          maxLife: 0.26,
          lineWidth: 2.3,
        });
        R.addBurst(visuals, {
          x: x,
          y: y,
          count: 5,
          colors: [PALETTE.cream, '#ffb37a', '#ffffff'],
          speedMin: 45,
          speedMax: 160,
          lifeMin: 0.18,
          lifeMax: 0.4,
          sizeMin: 1.2,
          sizeMax: 2.6,
          gravity: 230,
          drag: 1.4,
        });
        visuals.shake = Math.max(visuals.shake, event.wall === 'top' ? 2.5 : 1.5);
        const base =
          event.wall === 'top' ? 330 : event.wall === 'left' ? 210 : 250;
        playTone(base, 0.05, {
          type: 'triangle',
          volume: 0.03,
          endFrequency: base * 0.72,
        });
      } else if (event.type === 'target') {
        const meta = BEACON_META[event.kind];
        const isTop = event.kind === 'top';
        const target = state.targets[event.kind];

        visuals.targetFlash[event.kind] = 1;
        visuals.shake = Math.max(
          visuals.shake,
          4.6 + Math.min(event.combo, E.COMBO_MAX) * 0.55,
        );

        R.addRing(visuals, {
          x: event.x,
          y: event.y,
          color: meta.color,
          maxRadius: isTop ? Math.max(target.w, 48) * 1.15 : 70,
          maxLife: 0.5,
          lineWidth: 4.2,
        });
        R.addRing(visuals, {
          x: event.contactX,
          y: event.contactY,
          color: '#fff7e6',
          maxRadius: 34,
          maxLife: 0.3,
          lineWidth: 2.4,
        });
        R.addBurst(visuals, {
          x: event.x,
          y: event.y,
          count: 16 + Math.min(event.combo, 6) * 2,
          colors: [meta.color, meta.light, PALETTE.cream, '#ffffff'],
          speedMin: 80,
          speedMax: 330,
          lifeMin: 0.4,
          lifeMax: 0.9,
          sizeMin: 1.8,
          sizeMax: 4.2,
          gravity: 280,
          drag: 0.8,
          upBias: 40,
        });

        const popupX = clamp(event.x, 82, W - 82);
        const popupY = isTop
          ? target.y + target.h + 58
          : clamp(event.y, 128, 470);
        R.addPopup(visuals, {
          x: popupX,
          y: popupY,
          text: '+' + event.points,
          sub:
            event.multiplier > 1
              ? 'COMBO ×' + event.multiplier
              : meta.label.toUpperCase(),
          color: meta.light,
          size: isTop ? 25 : 23,
          life: 0.95,
        });

        const basePitch =
          330 + (Math.min(event.combo, E.COMBO_MAX) - 1) * 52 + (isTop ? 0 : 55);
        playTone(basePitch, 0.1, {
          type: 'triangle',
          volume: 0.055,
          endFrequency: basePitch * 1.25,
        });
        playTone(basePitch * 1.5, 0.12, {
          type: 'sine',
          volume: 0.03,
          delay: 0.02,
        });
        buzz(15 + Math.min(event.combo, 5) * 2);

        if (
          event.allLit &&
          state.time < E.SHIFT_SECONDS &&
          !allLitCelebrated
        ) {
          allLitCelebrated = true;
          R.setToast(visuals, {
            text: 'ALL 3 LIT!',
            sub: 'Hold the court until 1:00 to win',
            color: PALETTE.lime,
            life: 1.9,
          });
          playTone(783.99, 0.16, { type: 'triangle', volume: 0.05 });
          playTone(1046.5, 0.26, {
            type: 'sine',
            volume: 0.05,
            delay: 0.12,
          });
        }
      } else if (event.type === 'comboEnd') {
        playTone(200, 0.12, {
          type: 'sine',
          volume: 0.024,
          endFrequency: 140,
        });
      } else if (event.type === 'milestone') {
        let text = '15 SECONDS';
        let sub = 'Keep the rally alive';
        let color = PALETTE.cream;
        if (event.at === 30) {
          text = 'HALFWAY THERE';
          sub = 'Light all three beacons to win at 1:00';
          color = PALETTE.gold;
        } else if (event.at === 45) {
          text = 'FINAL 15 SECONDS';
          sub = 'Every beacon must be lit at 1:00';
          color = PALETTE.gold;
        }
        R.setToast(visuals, { text: text, sub: sub, color: color, life: 1.7 });
        const base = 440 + (event.at === 15 ? 0 : event.at === 30 ? 110 : 220);
        playTone(base, 0.14, { type: 'triangle', volume: 0.045 });
        playTone(base * 1.25, 0.2, {
          type: 'sine',
          volume: 0.035,
          delay: 0.1,
        });
      } else if (event.type === 'overtime') {
        visuals.shake = Math.max(visuals.shake, 6);
        R.setToast(visuals, {
          text: 'OVERTIME',
          sub: 'Light every dark beacon to win',
          color: PALETTE.floor,
          size: 30,
          life: 2.2,
        });
        playTone(233, 0.24, {
          type: 'sawtooth',
          volume: 0.034,
          endFrequency: 174.6,
        });
        playTone(174.6, 0.32, {
          type: 'sine',
          volume: 0.04,
          delay: 0.18,
          endFrequency: 130.8,
        });
        buzz([35, 35, 35]);
      } else if (event.type === 'win') {
        visuals.shake = 14;
        E.TARGET_ORDER.forEach(function (kind) {
          const target = state.targets[kind];
          const meta = BEACON_META[kind];
          visuals.targetFlash[kind] = 1;
          R.addRing(visuals, {
            x: target.x + target.w / 2,
            y: target.y + target.h / 2,
            color: meta.color,
            maxRadius: kind === 'top' ? target.w * 1.5 : 94,
            maxLife: 0.8,
            lineWidth: 5,
          });
        });
        R.addRing(visuals, {
          x: W / 2,
          y: 250,
          color: PALETTE.lime,
          maxRadius: 190,
          maxLife: 0.85,
          lineWidth: 6,
        });
        R.addBurst(visuals, {
          x: W / 2,
          y: 250,
          count: 130,
          colors: [
            PALETTE.target,
            PALETTE.gold,
            PALETTE.ball,
            PALETTE.paddle,
            PALETTE.cream,
            '#ffffff',
            '#ff8e7a',
          ],
          speedMin: 130,
          speedMax: 600,
          lifeMin: 1.0,
          lifeMax: 2.1,
          sizeMin: 2.8,
          sizeMax: 6.6,
          gravity: 560,
          drag: 0.62,
          shape: 'rect',
          upBias: 190,
          baseAngle: -Math.PI / 2,
          spread: Math.PI * 1.85,
        });
        R.addBurst(visuals, {
          x: W / 2,
          y: 250,
          count: 36,
          colors: [PALETTE.ball, '#ffffff', PALETTE.gold],
          speedMin: 90,
          speedMax: 400,
          lifeMin: 0.6,
          lifeMax: 1.2,
          sizeMin: 2,
          sizeMax: 4.6,
          gravity: 440,
          drag: 0.8,
        });
        playWinSound();
        buzz([28, 32, 28, 32, 90]);
      } else if (event.type === 'floor') {
        visuals.wallFlash.floor = 1;
        visuals.shake = 10;
        R.addRing(visuals, {
          x: event.x,
          y: WORLD.height - 9,
          color: PALETTE.floor,
          maxRadius: 100,
          maxLife: 0.52,
          lineWidth: 4.5,
        });
        R.addBurst(visuals, {
          x: event.x,
          y: WORLD.height - 12,
          count: 28,
          colors: [PALETTE.floor, '#ffb08f', PALETTE.ball].concat(extras),
          speedMin: 90,
          speedMax: 400,
          lifeMin: 0.4,
          lifeMax: 0.95,
          sizeMin: 1.8,
          sizeMax: 4.6,
          gravity: 620,
          drag: 0.7,
          shape: 'rect',
          upBias: 110,
          baseAngle: -Math.PI / 2,
          spread: Math.PI * 1.05,
        });
        playLoseSound();
        buzz(65);
      }
    }
  }

  // ------------------------------------------------------------ UI helpers

  function setAnnouncement(text) {
    if (el.announcer) el.announcer.textContent = text;
  }

  function uiSignature() {
    const litMask =
      (state.targets.top.lit ? 1 : 0) |
      (state.targets.left.lit ? 2 : 0) |
      (state.targets.right.lit ? 4 : 0);
    return [
      state.status,
      Math.floor(state.time * 10),
      state.score,
      state.combo,
      Math.ceil(state.comboTimer * 10),
      litMask,
      paused ? 1 : 0,
      auto ? 1 : 0,
      result ? result.id : 0,
      difficulty,
    ].join('|');
  }

  function syncUi(force) {
    if (!state) return;
    const sig = uiSignature();
    if (!force && sig === lastUiSig) return;
    lastUiSig = sig;
    refreshUi();
  }

  function formatTiltValue(rounded) {
    return (rounded > 0 ? '+' : '') + rounded + '°';
  }

  function syncTiltUi(tilt, force) {
    if (!state) return;
    const clamped = clamp(
      Number.isFinite(tilt) ? tilt : 0,
      E.PADDLE_TILT_MIN,
      E.PADDLE_TILT_MAX,
    );
    const rounded = Math.round(clamped);
    const key = clamped.toFixed(1) + '|' + rounded;
    if (!force && key === lastTiltKey) return;
    lastTiltKey = key;

    const direction = rounded > 0 ? 'right' : rounded < 0 ? 'left' : 'flat';
    el.tiltDial.style.setProperty('--tilt', clamped.toFixed(1) + 'deg');
    el.tiltDial.setAttribute('aria-valuenow', String(rounded));
    el.tiltDial.setAttribute(
      'aria-valuetext',
      rounded === 0
        ? 'Flat, sends the ball straight up'
        : Math.abs(rounded) +
            ' degrees ' +
            (rounded > 0 ? 'clockwise' : 'anti-clockwise') +
            ', sends the ball ' +
            (rounded > 0 ? 'right' : 'left'),
    );
    el.tiltControl.dataset.direction = direction;
    el.tiltValue.textContent = formatTiltValue(rounded);
    el.tiltState.textContent =
      rounded === 0
        ? 'Flat · straight up'
        : rounded > 0
          ? 'Sends right'
          : 'Sends left';
  }

  function syncSlideUi(paddleX, force) {
    if (!el.slidePad) return;
    const fraction = clamp(paddleX / WORLD.width, 0, 1);
    const key = fraction.toFixed(3);
    if (!force && key === lastSlideKey) return;
    lastSlideKey = key;
    el.slidePad.style.setProperty('--slide-pos', (fraction * 100).toFixed(2) + '%');
    el.slidePad.setAttribute('aria-valuenow', String(Math.round(fraction * 100)));
    el.slidePad.setAttribute(
      'aria-valuetext',
      Math.round(fraction * 100) + '% across the court',
    );
  }

  function statusText() {
    const phase = state.status;
    const config = E.DIFFICULTY_CONFIGS[difficulty];
    const lit = E.litCount(state);

    if (phase === 'idle') {
      return (
        config.label + ': ' + config.blurb + ' Win = survive 1:00 + light all 3 beacons.'
      );
    }
    if (paused) return 'Game paused. Resume whenever you are ready.';
    if (auto) {
      return phase === 'playing'
        ? 'Auto-play is steering — wheel, dial, arrow key, or tap the court to take over.'
        : 'Auto-play is on — the next shift starts automatically.';
    }
    if (phase === 'won') {
      return 'Shift cleared. All three beacons lit — pick your next challenge.';
    }
    if (phase === 'gameover') {
      if (state.time >= E.SHIFT_SECONDS) {
        return 'Floor contact in overtime. Score ' + formatScore(state.score) + ' — go again!';
      }
      return 'Floor contact. Score ' + formatScore(state.score) + ' — keep the ball alive for the full minute.';
    }
    if (state.combo >= 2 && state.comboTimer > 0) {
      return (
        'Combo ×' +
        state.combo +
        ' — chain another beacon within ' +
        state.comboTimer.toFixed(1) +
        's while keeping the ball alive.'
      );
    }
    if (state.serveTimer > 0) {
      return 'Get ready — the ball drops straight down from the top beacon. Slide below it; tilt with the wheel or dial.';
    }
    if (state.time >= E.SHIFT_SECONDS) {
      return (
        'Overtime! Light the remaining ' +
        (3 - lit) +
        ' beacon' +
        (3 - lit === 1 ? '' : 's') +
        ' to win.'
      );
    }
    if (lit === 3) {
      return 'All three beacons lit! Hold the court until the clock hits 1:00.';
    }
    return 'Slide under the ball · wheel / dial / Q E tilts the paddle · light all three beacons before 1:00.';
  }

  function refreshUi() {
    const s = state;
    const phase = s.status;
    const config = E.DIFFICULTY_CONFIGS[difficulty];
    const lit = E.litCount(s);

    el.stage.dataset.phase = phase;

    // Phone play focus: collapse hero/side/footer while a shift is active or
    // showing its result so the court and thumb controls stay on one screen.
    const hadFocus = el.page.classList.contains('pp-focus');
    const shouldFocus = phase !== 'idle';
    el.page.classList.toggle('pp-focus', shouldFocus);
    if (
      shouldFocus &&
      !hadFocus &&
      window.matchMedia('(max-width: 640px)').matches
    ) {
      window.requestAnimationFrame(function () {
        window.scrollTo(0, 0);
      });
    }

    el.diffBtns.forEach(function (btn) {
      btn.setAttribute(
        'aria-pressed',
        String(btn.dataset.difficulty === difficulty),
      );
    });

    // Clock
    let clockLabel = 'Clock';
    let clockValue = '1:00.0';
    let clockTone = 'clock';
    if (phase === 'won') {
      clockLabel = 'Shift';
      clockValue = 'CLEAR';
      clockTone = 'clear';
    } else if (phase === 'gameover') {
      clockLabel = 'Survived';
      clockValue = E.formatTime(s.time);
      clockTone = 'down';
    } else if (phase === 'playing') {
      if (s.time >= E.SHIFT_SECONDS) {
        clockLabel = 'Overtime';
        clockValue = '+' + E.formatTime(s.time - E.SHIFT_SECONDS);
        clockTone = 'overtime';
      } else {
        const remaining = E.SHIFT_SECONDS - s.time;
        clockLabel = 'Clock';
        clockValue = E.formatTime(Math.max(0, remaining));
        clockTone = remaining <= 10 ? 'final' : 'clock';
      }
    }
    el.clockLabel.textContent = clockLabel;
    el.clockValue.textContent = clockValue;
    el.clockStat.dataset.tone = clockTone;

    // Score + combo
    el.scoreValue.textContent = formatScore(s.score);
    const comboShown = Math.max(1, s.combo);
    el.comboChip.textContent = '×' + comboShown;
    el.comboChip.dataset.active = String(s.combo >= 2);

    el.comboPanel.dataset.active = String(s.combo >= 2);
    el.comboValue.textContent = '×' + comboShown;
    el.comboHint.textContent =
      s.combo > 0 && s.comboTimer > 0
        ? s.comboTimer.toFixed(1) + 's to keep the chain'
        : 'Hit within 6s to chain';
    el.comboFill.style.width =
      (s.combo > 0 ? clamp(s.comboTimer / E.COMBO_WINDOW, 0, 1) * 100 : 0).toFixed(1) +
      '%';

    // Beacons
    el.pipEls.forEach(function (pip) {
      const kind = pip.dataset.beacon;
      pip.dataset.lit = String(Boolean(s.targets[kind] && s.targets[kind].lit));
    });
    el.beaconPips.dataset.all = String(lit === 3);
    el.beaconPips.setAttribute('aria-label', lit + ' of 3 beacons lit');
    el.beaconCount.textContent = lit + '/3';

    // Best score
    el.bestLabel.innerHTML =
      'Best<span class="pp-best-level"> · ' + config.label + '</span>';
    const currentBest = best[difficulty];
    el.bestValue.textContent =
      currentBest === undefined ? '—' : formatScore(currentBest);

    el.idleLevel.textContent = config.label;

    // Mission card
    el.missionChip.textContent = lit + '/3 lit';
    el.missionChip.dataset.all = String(lit === 3);
    const clockDone = s.time >= E.SHIFT_SECONDS || phase === 'won';
    el.missionClock.dataset.done = String(clockDone);
    el.missionClockNote.textContent =
      phase === 'won'
        ? 'Shift complete!'
        : clockDone
          ? s.overtime
            ? 'Overtime — light the dark beacons!'
            : '1:00 reached'
          : 'The floor ends the shift early';
    el.missionBeaconEls.forEach(function (item) {
      const kind = item.dataset.beacon;
      item.dataset.done = String(Boolean(s.targets[kind] && s.targets[kind].lit));
    });

    // Overlays
    el.idleOverlay.hidden = phase !== 'idle';
    el.pauseOverlay.hidden = !(phase === 'playing' && paused);
    const isWin = Boolean(result && result.phase === 'won');
    const isLose = Boolean(result && result.phase === 'gameover');
    el.winOverlay.hidden = !isWin;
    el.loseOverlay.hidden = !isLose;

    if (isWin) {
      const next = nextLevel(result.difficulty);
      el.winNewBest.hidden = !result.newBest;
      el.winCopy.textContent = result.newBest
        ? 'A full minute held, every beacon lit — and a new high score.'
        : result.overtime
          ? 'All three beacons lit in overtime. The court is yours.'
          : 'A full minute held and all three beacons lit. Beautiful rally.';
      el.winTime.textContent = E.formatTime(result.time);
      el.winScore.textContent = formatScore(result.score);
      const winBest = best[result.difficulty];
      el.winBest.textContent =
        winBest === undefined ? '—' : formatScore(winBest);

      if (next) {
        el.winNextBtn.hidden = false;
        el.winNextBtn.className = 'pp-btn pp-btn-primary';
        el.winNextBtn.textContent =
          'Next: ' + E.DIFFICULTY_CONFIGS[next].label + ' →';
        el.winReplayBtn.hidden = false;
        el.winReplayBtn.className = 'pp-btn pp-btn-ghost';
        el.winReplayBtn.textContent = 'Play again';
      } else {
        el.winNextBtn.hidden = true;
        el.winReplayBtn.hidden = false;
        el.winReplayBtn.className = 'pp-btn pp-btn-primary';
        el.winReplayBtn.innerHTML = ICONS.play + '<span>Play again</span>';
      }

      el.winHint.innerHTML = auto
        ? '<span class="pp-auto-pulse" aria-hidden="true"></span>Auto-play continues automatically · interact to take over'
        : '<kbd>Space</kbd> to replay ' + config.label;
    }

    if (isLose) {
      const missing = 3 - lit;
      el.loseCopy.textContent =
        result.time >= E.SHIFT_SECONDS
          ? 'You survived past 1:00 — ' +
            missing +
            ' beacon' +
            (missing === 1 ? '' : 's') +
            ' stayed dark. Light every beacon in overtime to win.'
          : 'The beacons keep moving. Track the ball, tilt with the wheel or dial, and light all three before it lands.';
      el.loseTime.textContent = E.formatTime(result.time);
      el.loseScore.textContent = formatScore(result.score);
      const loseBest = best[result.difficulty];
      el.loseBest.textContent =
        loseBest === undefined ? '—' : formatScore(loseBest);
      if (result.overtime) {
        el.loseCopy.textContent =
          'Overtime ended on the floor. You had ' +
          lit +
          ' of 3 beacons lit — finish the job next shift.';
      }
      el.loseHint.innerHTML = auto
        ? '<span class="pp-auto-pulse" aria-hidden="true"></span>Auto-play retries automatically · interact to take over'
        : '<kbd>Space</kbd> for another shift';
    }

    // Bottom controls
    el.autoToggleBtn.dataset.active = String(auto);
    el.autoToggleBtn.setAttribute('aria-pressed', String(auto));
    el.autoToggleBtn.setAttribute(
      'aria-label',
      auto ? 'Turn off auto-play' : 'Turn on auto-play',
    );
    el.autoToggleBtn.title = auto
      ? 'Auto-play is on — click to turn off'
      : 'Auto-play demo';
    el.autoToggleLabel.textContent = auto ? 'Auto on' : 'Auto';

    el.pauseBtn.hidden = phase !== 'playing';
    el.pauseBtn.setAttribute(
      'aria-label',
      paused ? 'Resume game' : 'Pause game',
    );
    el.pauseBtnIcon.innerHTML = paused ? ICONS.play : ICONS.pause;
    el.pauseBtnLabel.textContent = paused ? 'Resume' : 'Pause';

    el.statusLine.textContent = statusText();
  }

  // ------------------------------------------------------------ input helpers

  function resetInput() {
    keys.left = false;
    keys.right = false;
    pointer.inside = false;
    pointer.pressed = false;
    pointer.pointerId = -1;
    pointer.pendingX = null;
    dialState.dragging = false;
    dialState.pointerId = -1;
    slidePadState.dragging = false;
    slidePadState.pointerId = -1;
    slidePadState.active = false;
    slidePadState.x = WORLD.width / 2;
  }

  function buzz(pattern) {
    if (auto) return;
    try {
      const touchCapable =
        'ontouchstart' in window ||
        (navigator.maxTouchPoints && navigator.maxTouchPoints > 0);
      if (touchCapable && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch (error) {
      // Haptics are optional.
    }
  }

  function focusCanvas() {
    window.requestAnimationFrame(function () {
      try {
        el.court.focus({ preventScroll: true });
      } catch (error) {
        el.court.focus();
      }
    });
  }

  function clearAutoTimer() {
    if (autoTimer !== null) {
      window.clearTimeout(autoTimer);
      autoTimer = null;
    }
  }

  function stopAuto(message) {
    if (!auto) return false;
    auto = false;
    clearAutoTimer();
    if (state && state.status === 'playing') {
      targetTilt = state.paddle.tiltDeg;
    }
    if (message) setAnnouncement(message);
    return true;
  }

  // ------------------------------------------------------------ tilt controls

  function canTilt() {
    return Boolean(
      state &&
        !paused &&
        (state.status === 'playing' || state.status === 'idle'),
    );
  }

  function applyTiltValue(value) {
    if (!canTilt()) return;
    const next = clamp(value, E.PADDLE_TILT_MIN, E.PADDLE_TILT_MAX);
    if (state.status === 'playing') {
      if (auto) stopAuto('Auto-play off. You have the tilt.');
      targetTilt = next;
    } else {
      targetTilt = next;
      state.paddle.tiltDeg = next;
    }
    syncTiltUi(next, true);
  }

  function nudgeTilt(delta) {
    if (!canTilt()) return;
    ensureAudio();
    if (state.status === 'playing' && auto) {
      stopAuto('Auto-play off. You have the tilt.');
    }
    applyTiltValue(targetTilt + delta);
  }

  function resetTilt() {
    if (!canTilt()) return;
    ensureAudio();
    if (state.status === 'playing' && auto) {
      stopAuto('Auto-play off. You have the tilt.');
    }
    applyTiltValue(0);
  }

  function dialAngleFromEvent(event) {
    const rect = el.tiltDial.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const angle =
      (Math.atan2(event.clientX - cx, -(event.clientY - cy)) * 180) / Math.PI;
    return clamp(angle, E.PADDLE_TILT_MIN, E.PADDLE_TILT_MAX);
  }

  function onDialDown(event) {
    if (!canTilt()) return;
    event.preventDefault();
    ensureAudio();
    dialState.dragging = true;
    dialState.pointerId = event.pointerId;
    try {
      el.tiltDial.setPointerCapture(event.pointerId);
    } catch (error) {
      // Pointer capture is not available in every embedded browser.
    }
    applyTiltValue(dialAngleFromEvent(event));
    if (event.pointerType === 'mouse') {
      try {
        el.tiltDial.focus({ preventScroll: true });
      } catch (error) {
        el.tiltDial.focus();
      }
    }
  }

  function onDialMove(event) {
    if (!dialState.dragging || dialState.pointerId !== event.pointerId) return;
    event.preventDefault();
    applyTiltValue(dialAngleFromEvent(event));
  }

  function onDialUp(event) {
    if (dialState.pointerId !== event.pointerId) return;
    dialState.dragging = false;
    dialState.pointerId = -1;
    try {
      el.tiltDial.releasePointerCapture(event.pointerId);
    } catch (error) {
      // Ignore capture release failures.
    }
  }

  function onWheel(event) {
    if (!state || state.status !== 'playing' || paused) return;
    const delta = event.deltaY;
    if (!delta) return;
    event.preventDefault();
    ensureAudio();
    if (auto) stopAuto('Auto-play off. You have the tilt.');
    const step = Math.abs(delta) >= 50 ? 4 : 2.5;
    applyTiltValue(targetTilt + (delta > 0 ? step : -step));
  }

  // ------------------------------------------------------------ slide pad

  function canSlide() {
    return Boolean(
      state &&
        !paused &&
        (state.status === 'playing' || state.status === 'idle'),
    );
  }

  function slidePadWorldX(event) {
    const rect = el.slidePad.getBoundingClientRect();
    const fraction = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    return fraction * WORLD.width;
  }

  function applySlideControl(worldX) {
    if (!canSlide()) return;
    const x = clamp(worldX, 0, WORLD.width);
    if (state.status === 'playing') {
      ensureAudio();
      if (auto) stopAuto('Auto-play off. You have the paddle.');
      slidePadState.active = true;
      slidePadState.x = x;
      keys.left = false;
      keys.right = false;
      pointer.inside = false;
      pointer.pendingX = null;
    } else {
      slidePadState.active = true;
      slidePadState.x = x;
      state.paddle.x = clamp(
        x,
        E.paddleMinX(state.paddle),
        E.paddleMaxX(state.paddle),
      );
      syncSlideUi(state.paddle.x, true);
    }
  }

  function nudgeSlidePad(delta) {
    if (!canSlide()) return;
    const base =
      state.status === 'playing' ? state.paddle.x : state.paddle.x;
    applySlideControl(base + delta);
  }

  function onSlideDown(event) {
    if (!canSlide()) return;
    event.preventDefault();
    ensureAudio();
    slidePadState.dragging = true;
    slidePadState.pointerId = event.pointerId;
    try {
      el.slidePad.setPointerCapture(event.pointerId);
    } catch (error) {
      // Pointer capture isn't available in every embedded browser.
    }
    applySlideControl(slidePadWorldX(event));
    if (event.pointerType === 'mouse') {
      try {
        el.slidePad.focus({ preventScroll: true });
      } catch (error) {
        el.slidePad.focus();
      }
    }
  }

  function onSlideMove(event) {
    if (!slidePadState.dragging || slidePadState.pointerId !== event.pointerId) {
      return;
    }
    event.preventDefault();
    applySlideControl(slidePadWorldX(event));
  }

  function onSlideUp(event) {
    if (slidePadState.pointerId !== event.pointerId) return;
    slidePadState.dragging = false;
    slidePadState.pointerId = -1;
    try {
      el.slidePad.releasePointerCapture(event.pointerId);
    } catch (error) {
      // Ignore capture release failures.
    }
  }

  // ------------------------------------------------------------ game actions

  function startGame(overrideDifficulty, options) {
    const isAuto = Boolean(options && options.auto);
    const nextDifficulty = overrideDifficulty || difficulty;

    clearAutoTimer();
    ensureAudio();

    auto = isAuto;
    difficulty = nextDifficulty;
    state = E.createGame(nextDifficulty);
    autoPilot = E.createAutoPilot();
    visuals = R.createVisuals();
    paused = false;
    result = null;
    finishedHandled = false;
    allLitCelebrated = false;
    targetTilt = 0;
    resetInput();
    lastInteraction = performance.now();

    syncUi(true);
    syncTiltUi(0, true);
    syncSlideUi(state.paddle.x, true);
    setAnnouncement(
      isAuto
        ? 'Auto-play started. Wheel, dial, arrow key, or tap the court to take over.'
        : 'Shift started. Survive 60 seconds and light all three beacons.',
    );
    focusCanvas();
  }

  function prepareIdle(nextDifficulty) {
    clearAutoTimer();
    auto = false;
    paused = false;
    difficulty = nextDifficulty;
    state = E.createIdleGame(nextDifficulty);
    autoPilot = E.createAutoPilot();
    visuals = R.createVisuals();
    result = null;
    finishedHandled = true;
    allLitCelebrated = false;
    targetTilt = 0;
    resetInput();
    lastInteraction = performance.now();

    syncUi(true);
    syncTiltUi(0, true);
    syncSlideUi(state.paddle.x, true);
    setAnnouncement(
      E.DIFFICULTY_CONFIGS[nextDifficulty].label + ' level selected.',
    );
  }

  function setPaused(next) {
    if (!state || state.status !== 'playing') return;
    if (next) stopAuto();
    if (paused === next) return;
    paused = next;
    if (next) {
      keys.left = false;
      keys.right = false;
      pointer.pressed = false;
      pointer.pointerId = -1;
      dialState.dragging = false;
      dialState.pointerId = -1;
      setAnnouncement('Game paused.');
    } else {
      setAnnouncement('Game resumed.');
      focusCanvas();
    }
    syncUi(true);
  }

  function completeGame() {
    if (!state) return;
    if (state.status !== 'won' && state.status !== 'gameover') return;

    let newBest = false;
    if (!auto && state.score > 0) {
      const previous = best[state.difficulty];
      if (previous === undefined || state.score > previous) {
        newBest = true;
        best = Object.assign({}, best);
        best[state.difficulty] = Math.floor(state.score);
        saveBest();
      }
    }

    result = {
      id: ++resultSeq,
      phase: state.status,
      time: state.time,
      score: state.score,
      hits: state.targetHits,
      combo: state.combo,
      newBest: newBest,
      overtime: state.overtime,
      difficulty: state.difficulty,
    };

    setAnnouncement(
      state.status === 'won'
        ? 'Shift clear! Survived ' +
            E.formatTime(state.time) +
            ', scored ' +
            formatScore(state.score) +
            '.' +
            (newBest ? ' New best score.' : '')
        : 'Floor contact after ' +
            E.formatTime(state.time) +
            '. Score ' +
            formatScore(state.score) +
            '.',
    );

    if (auto) scheduleAutoNext();
    syncUi(true);
  }

  function scheduleAutoNext() {
    clearAutoTimer();
    if (!auto || !result) return;

    const isWin = result.phase === 'won';
    const delay = isWin ? AUTO_WIN_DELAY : AUTO_LOSE_DELAY;
    let nextDifficulty = result.difficulty;
    if (isWin) {
      const next = nextLevel(result.difficulty);
      if (next) nextDifficulty = next;
    }

    autoTimer = window.setTimeout(function () {
      autoTimer = null;
      if (!auto) return;
      startGame(nextDifficulty, { auto: true });
    }, delay);
  }

  function toggleAutoPlay() {
    ensureAudio();
    if (auto) {
      stopAuto('Auto-play off.');
      syncUi(true);
      return;
    }

    let next = difficulty;
    if (state.status === 'won') {
      const nextAfterWin = nextLevel(difficulty);
      if (nextAfterWin) next = nextAfterWin;
    }
    startGame(next, { auto: true });
  }

  function idleAutoCheck() {
    if (document.visibilityState !== 'visible') return;
    if (auto || paused) return;
    if (performance.now() - lastInteraction < IDLE_AUTO_DELAY) return;
    if (state.status === 'playing') return;

    let next = difficulty;
    if (state.status === 'won') {
      const nextAfterWin = nextLevel(difficulty);
      if (nextAfterWin) next = nextAfterWin;
    }
    startGame(next, { auto: true });
  }

  // ------------------------------------------------------------ canvas pointer input

  function pointerPosition(event) {
    const rect = el.court.getBoundingClientRect();
    return {
      x: clamp(
        ((event.clientX - rect.left) / rect.width) * WORLD.width,
        0,
        WORLD.width,
      ),
      y: clamp(
        ((event.clientY - rect.top) / rect.height) * WORLD.height,
        0,
        WORLD.height,
      ),
    };
  }

  function onPointerDown(event) {
    if (!state || state.status !== 'playing' || paused) return;
    event.preventDefault();
    ensureAudio();
    if (auto) stopAuto('Auto-play off. You have the paddle.');

    const pos = pointerPosition(event);
    pointer.x = pos.x;
    pointer.inside = true;
    pointer.pressed = true;
    pointer.pointerId = event.pointerId;
    // A very quick tap can release before the next frame; still apply its x.
    pointer.pendingX = pos.x;
    slidePadState.active = false;
    keys.left = false;
    keys.right = false;

    try {
      el.court.setPointerCapture(event.pointerId);
    } catch (error) {
      // Pointer capture is not available in every embedded browser.
    }
    if (event.pointerType === 'mouse') {
      try {
        el.court.focus({ preventScroll: true });
      } catch (error) {
        el.court.focus();
      }
    }
  }

  function onPointerMove(event) {
    if (!state || state.status !== 'playing' || paused) return;
    const pos = pointerPosition(event);
    if (pointer.pressed && pointer.pointerId === event.pointerId) {
      pointer.inside = true;
      pointer.x = pos.x;
      slidePadState.active = false;
    } else if (event.pointerType === 'mouse') {
      pointer.inside = true;
      pointer.x = pos.x;
      slidePadState.active = false;
    }
  }

  function onPointerUp(event) {
    if (pointer.pointerId !== event.pointerId) return;
    pointer.pressed = false;
    pointer.pointerId = -1;
    if (event.pointerType !== 'mouse') pointer.inside = false;
    try {
      el.court.releasePointerCapture(event.pointerId);
    } catch (error) {
      // Ignore capture release failures.
    }
  }

  function onPointerLeave() {
    if (!pointer.pressed) pointer.inside = false;
  }

  // ------------------------------------------------------------ keyboard input

  function onKeyDown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target;
    const tag = target && target.tagName ? target.tagName : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (!state) return;

    const key = event.key;
    const lower = key.toLowerCase();
    const interactive = tag === 'BUTTON' || tag === 'A';

    if (lower === 'm') {
      if (!event.repeat) toggleMute();
      return;
    }

    if (lower === 'p') {
      if (state.status === 'playing' && !event.repeat) {
        event.preventDefault();
        stopAuto();
        setPaused(!paused);
      }
      return;
    }

    if (key === 'Escape') {
      if (auto) {
        event.preventDefault();
        if (stopAuto('Auto-play off.')) syncUi(true);
        return;
      }
      if (state.status === 'playing' && !paused) {
        event.preventDefault();
        setPaused(true);
      }
      return;
    }

    if (lower === 'q' || lower === 'e') {
      if (state.status === 'playing' && !paused) {
        event.preventDefault();
        nudgeTilt((lower === 'q' ? -1 : 1) * (event.repeat ? 2 : TILT_STEP));
      } else if (state.status === 'idle') {
        event.preventDefault();
        nudgeTilt((lower === 'q' ? -1 : 1) * (event.repeat ? 2 : TILT_STEP));
      }
      return;
    }

    if (lower === 'r') {
      if (
        (state.status === 'playing' && !paused) ||
        state.status === 'idle'
      ) {
        event.preventDefault();
        if (!event.repeat) resetTilt();
      }
      return;
    }

    if (state.status === 'playing') {
      if (key === ' ' || key === 'Spacebar') {
        if (interactive) return;
        event.preventDefault();
        if (!event.repeat) {
          stopAuto();
          setPaused(!paused);
        }
        return;
      }

      if (paused) return;

      if (key === 'ArrowLeft' || lower === 'a') {
        event.preventDefault();
        stopAuto('Auto-play off. You have the paddle.');
        keys.left = true;
        pointer.inside = false;
        pointer.pendingX = null;
        slidePadState.active = false;
        return;
      }

      if (key === 'ArrowRight' || lower === 'd') {
        event.preventDefault();
        stopAuto('Auto-play off. You have the paddle.');
        keys.right = true;
        pointer.inside = false;
        pointer.pendingX = null;
        slidePadState.active = false;
        return;
      }
      return;
    }

    // Idle / won / gameover: Space starts or retries when focus is not on a
    // button or link (buttons handle Space themselves).
    if (key === ' ' || key === 'Spacebar') {
      if (interactive) return;
      event.preventDefault();
      if (!event.repeat) startGame();
      return;
    }

    if (key === 'Enter' && tag === 'CANVAS') {
      event.preventDefault();
      if (!event.repeat) startGame();
    }
  }

  function onKeyUp(event) {
    const lower = event.key.toLowerCase();
    if (event.key === 'ArrowLeft' || lower === 'a') keys.left = false;
    if (event.key === 'ArrowRight' || lower === 'd') keys.right = false;
  }

  // ------------------------------------------------------------ canvas size

  function resizeCanvas() {
    const rect = el.court.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (el.court.width !== width || el.court.height !== height) {
      el.court.width = width;
      el.court.height = height;
    }
  }

  function draw(timeSec) {
    if (!el.ctx || !state) return;
    el.ctx.setTransform(
      el.court.width / WORLD.width,
      0,
      0,
      el.court.height / WORLD.height,
      0,
      0,
    );
    R.drawGame(el.ctx, state, visuals, timeSec);
  }

  // ------------------------------------------------------------ main loop

  // Fixed 120 Hz simulation steps keep paddle tracking identical at any frame
  // rate and prevent a slow frame from letting a fast cross-court ball slip by.
  const FIXED_STEP = 1 / 120;
  let lastFrame = 0;
  let accumulator = 0;

  function simulateStep() {
    let controls;
    if (auto) {
      controls = autoPilot.controls(state);
      targetTilt = controls.tiltDeg;
    } else {
      let pointerX;
      if (slidePadState.active) {
        pointerX = slidePadState.x;
      } else {
        pointerX = pointer.inside ? pointer.x : null;
        if (pointer.pendingX !== null) {
          pointerX = pointer.pendingX;
          pointer.pendingX = null;
        }
      }
      const moveDir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      controls = {
        pointerX: pointerX,
        moveDir: moveDir,
        tiltDeg: targetTilt,
      };
    }

    E.stepGame(state, FIXED_STEP, controls);
    const events = E.takeEvents(state);
    if (events.length > 0) handleEvents(events);

    if (!auto) targetTilt = state.paddle.tiltDeg;

    if (state.status === 'playing' && state.serveTimer <= 0) {
      R.addTrailPoint(visuals, state.ball.x, state.ball.y, 0.22);
      visuals.ballRotation +=
        Math.hypot(state.ball.vx, state.ball.vy) * FIXED_STEP * 0.0024;
    }

    if (state.status !== 'playing' && !finishedHandled) {
      finishedHandled = true;
      completeGame();
    }
  }

  function frame(now) {
    const realDt = Math.min(0.1, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;

    if (state.status === 'playing' && !paused) {
      accumulator = Math.min(0.15, accumulator + realDt);
      let steps = 0;
      while (
        accumulator >= FIXED_STEP &&
        steps < 18 &&
        state.status === 'playing'
      ) {
        accumulator -= FIXED_STEP;
        simulateStep();
        steps += 1;
      }
      if (state.status !== 'playing') accumulator = 0;
    } else {
      accumulator = 0;
    }

    R.updateVisuals(visuals, realDt);
    syncUi(false);
    syncTiltUi(state.paddle.tiltDeg, false);
    syncSlideUi(state.paddle.x, false);
    draw(now / 1000);
    window.requestAnimationFrame(frame);
  }

  // ------------------------------------------------------------ wire events

  function bumpInteraction() {
    lastInteraction = performance.now();
  }

  function bindEvents() {
    el.startBtn.addEventListener('click', function () {
      startGame();
    });
    el.autoStartBtn.addEventListener('click', function () {
      ensureAudio();
      startGame(difficulty, { auto: true });
    });
    el.resumeBtn.addEventListener('click', function () {
      setPaused(false);
    });
    el.pauseRestartBtn.addEventListener('click', function () {
      startGame();
    });

    el.winNextBtn.addEventListener('click', function () {
      if (!result) return;
      const next = nextLevel(result.difficulty);
      if (next) startGame(next);
    });
    el.winReplayBtn.addEventListener('click', function () {
      if (!result) return;
      startGame(result.difficulty);
    });
    el.loseRetryBtn.addEventListener('click', function () {
      if (!result) return;
      startGame(result.difficulty);
    });

    el.autoToggleBtn.addEventListener('click', toggleAutoPlay);
    el.pauseBtn.addEventListener('click', function () {
      setPaused(!paused);
    });

    el.muteBtn.addEventListener('click', toggleMute);
    el.volumeRange.addEventListener('input', function (event) {
      changeVolume(event.target.value);
    });

    el.diffBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        prepareIdle(btn.dataset.difficulty);
      });
    });

    // Tilt controls
    el.tiltLeftBtn.addEventListener('click', function () {
      nudgeTilt(-5);
    });
    el.tiltRightBtn.addEventListener('click', function () {
      nudgeTilt(5);
    });

    el.tiltDial.addEventListener('pointerdown', onDialDown);
    el.tiltDial.addEventListener('pointermove', onDialMove);
    el.tiltDial.addEventListener('pointerup', onDialUp);
    el.tiltDial.addEventListener('pointercancel', onDialUp);
    el.tiltDial.addEventListener('keydown', function (event) {
      if (!state || paused) return;
      const key = event.key;
      let handled = true;
      if (key === 'ArrowLeft' || key === 'ArrowDown') {
        if (!event.repeat) nudgeTilt(-2);
      } else if (key === 'ArrowRight' || key === 'ArrowUp') {
        if (!event.repeat) nudgeTilt(2);
      } else if (key === 'PageDown') {
        if (!event.repeat) nudgeTilt(-12);
      } else if (key === 'PageUp') {
        if (!event.repeat) nudgeTilt(12);
      } else if (key === 'Home' || key === '0') {
        if (!event.repeat) resetTilt();
      } else {
        handled = false;
      }
      if (handled) {
        event.preventDefault();
        event.stopPropagation();
      }
    });

    el.stage.addEventListener('wheel', onWheel, { passive: false });

    // Touch slide pad (keeps the thumb off the court)
    el.slidePad.addEventListener('pointerdown', onSlideDown);
    el.slidePad.addEventListener('pointermove', onSlideMove);
    el.slidePad.addEventListener('pointerup', onSlideUp);
    el.slidePad.addEventListener('pointercancel', onSlideUp);
    el.slidePad.addEventListener('keydown', function (event) {
      if (!canSlide()) return;
      const key = event.key;
      let handled = true;
      if (key === 'ArrowLeft' || key === 'ArrowDown') {
        nudgeSlidePad(-48);
      } else if (key === 'ArrowRight' || key === 'ArrowUp') {
        nudgeSlidePad(48);
      } else if (key === 'Home') {
        applySlideControl(0);
      } else if (key === 'End') {
        applySlideControl(WORLD.width);
      } else {
        handled = false;
      }
      if (handled) {
        event.preventDefault();
        event.stopPropagation();
      }
    });

    // Court slide controls
    el.court.addEventListener('pointerdown', onPointerDown);
    el.court.addEventListener('pointermove', onPointerMove);
    el.court.addEventListener('pointerup', onPointerUp);
    el.court.addEventListener('pointercancel', onPointerUp);
    el.court.addEventListener('pointerleave', onPointerLeave);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', function () {
      keys.left = false;
      keys.right = false;
    });
    window.addEventListener('pointerdown', bumpInteraction, true);
    window.addEventListener('keydown', bumpInteraction, true);

    document.addEventListener('visibilitychange', function () {
      if (
        document.visibilityState === 'hidden' &&
        state &&
        state.status === 'playing' &&
        !paused
      ) {
        stopAuto();
        setPaused(true);
      }
    });

    window.addEventListener('pagehide', function () {
      clearAutoTimer();
      if (audioCtx && audioCtx.state !== 'closed') {
        try {
          audioCtx.close();
        } catch (error) {
          // Ignore close failures.
        }
      }
      audioCtx = null;
    });

    window.addEventListener('resize', resizeCanvas);
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(resizeCanvas);
      observer.observe(el.court);
    }
  }

  // ------------------------------------------------------------ boot

  function init() {
    cacheElements();
    loadPreferences();

    state = E.createIdleGame('normal');
    difficulty = 'normal';
    visuals = R.createVisuals();
    paused = false;
    auto = false;
    autoPilot = E.createAutoPilot();
    result = null;
    finishedHandled = true;
    allLitCelebrated = false;
    targetTilt = 0;
    lastInteraction = performance.now();

    bindEvents();
    resizeCanvas();
    syncUi(true);
    syncTiltUi(0, true);
    syncSlideUi(state.paddle.x, true);
    lastFrame = performance.now();
    window.requestAnimationFrame(frame);
    window.setInterval(idleAutoCheck, 500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

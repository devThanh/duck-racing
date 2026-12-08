/**
 * Host Screen Controller
 * Manages room creation, QR code display, duration validation,
 * participant list, countdown, authoritative race simulation, Canvas rendering,
 * winner celebration, and New Race reset.
 */

import {
  DEFAULT_DURATION_SECONDS,
  MAX_PLAYERS,
  RACE_PHYSICS,
  ROOM_STATUS,
  WIN_REASON,
} from './config.js';
import { createDuckSvg } from './duck-art.js';
import { renderQRCodeToCanvas } from './qr.js';
import {
  RaceCanvasRenderer,
  createRaceSimulation,
  extractProgressSnapshot,
  formatTimerMs,
  ingestPlayerShakes,
  stepRaceSimulation,
  validateDurationInput,
} from './race.js';
import { Race3DRenderer } from './race3d.js';
import {
  buildJoinUrl,
  createHostRoom,
  getSortedPlayers,
  startCountdownAndRace,
  startNewRace,
  transitionToRacing,
} from './room.js';
import { soundEngine } from './sound.js';

export class HostController {
  constructor({ store, onExit }) {
    this.store = store;
    this.onExit = onExit;

    this.roomId = null;
    this.room = null;
    this.unsubscribe = null;
    this.unit = 'seconds';
    this.durationSeconds = DEFAULT_DURATION_SECONDS;
    this.durationValid = true;

    this.sim = null;
    this.renderer = null;
    this.rafId = null;
    this.simTimerId = null;
    this.lastSimNowMs = null;
    this.lastFrameTs = null;
    this.lastProgressSyncTs = 0;
    this.lastCountdownDigit = null;
    this.transitioningToRace = false;
    this.publishingResult = false;
    this.activeRaceId = null;
    this.lastPlayerCount = 0;
    this.nextAmbientQuackTs = 0;
    this.playedFinishReveal = false;

    this._cacheElements();
    this._bindEvents();
  }

  _cacheElements() {
    this.el = {
      roomCode: document.getElementById('host-room-code'),
      copyLinkBtn: document.getElementById('btn-copy-link'),
      playerCount: document.getElementById('host-player-count'),
      timerPill: document.getElementById('host-timer-pill'),
      timerDisplay: document.getElementById('host-timer-display'),
      soundBtn: document.getElementById('btn-host-sound'),
      closeBtn: document.getElementById('btn-host-close'),

      lobbyPanel: document.getElementById('host-lobby-panel'),
      qrCanvas: document.getElementById('host-qr-canvas'),
      joinUrlText: document.getElementById('host-join-url'),
      openDemoPlayerBtn: document.getElementById('btn-open-demo-player'),

      durationInput: document.getElementById('host-duration-input'),
      unitSecBtn: document.getElementById('btn-unit-sec'),
      unitMinBtn: document.getElementById('btn-unit-min'),
      presetBtns: Array.from(document.querySelectorAll('[data-preset-sec]')),
      themeBtns: Array.from(document.querySelectorAll('[data-track-theme]')),
      durationError: document.getElementById('host-duration-error'),
      startRaceBtn: document.getElementById('btn-start-race'),
      startHint: document.getElementById('host-start-hint'),

      readySummary: document.getElementById('host-ready-summary'),
      playersEmpty: document.getElementById('host-players-empty'),
      playersList: document.getElementById('host-players-list'),

      raceStage: document.getElementById('host-race-stage'),
      trackShell: document.querySelector('#host-race-stage .track-shell'),
      raceCanvas: document.getElementById('race-canvas'),
      countdownOverlay: document.getElementById('host-countdown-overlay'),
      countdownNumber: document.getElementById('host-countdown-number'),
      winnerOverlay: document.getElementById('host-winner-overlay'),
      winnerDuck: document.getElementById('host-winner-duck'),
      winnerName: document.getElementById('host-winner-name'),
      winnerReason: document.getElementById('host-winner-reason'),
      newRaceBtn: document.getElementById('btn-new-race'),
      demoShakeBar: document.getElementById('host-demo-shake-bar'),
      demoShakeButtons: document.getElementById('host-demo-shake-buttons'),
    };
    this.renderer2d = new RaceCanvasRenderer(this.el.raceCanvas);
    this.renderer3d = new Race3DRenderer(this.el.trackShell);
    this.renderer = this.renderer2d;
    this._init3DRenderer();
  }

  async _init3DRenderer() {
    const ok = await this.renderer3d.init();
    if (ok) {
      this.renderer = this.renderer3d;
      this.el.raceCanvas.classList.add('hidden');
      if (!this.el.raceStage.classList.contains('hidden')) {
        const count = this.sim ? this.sim.racers.length : 1;
        this.renderer3d.resize(count);
      }
    }
  }

  _bindEvents() {
    this.el.copyLinkBtn.addEventListener('click', async () => {
      if (!this.roomId) return;
      const url = buildJoinUrl(this.roomId);
      try {
        await navigator.clipboard.writeText(url);
        this.el.copyLinkBtn.textContent = 'Copied!';
        setTimeout(() => {
          this.el.copyLinkBtn.textContent = 'Copy Join Link';
        }, 1600);
      } catch {
        window.prompt('Copy this join link for players:', url);
      }
    });

    this.el.openDemoPlayerBtn.addEventListener('click', () => {
      if (!this.roomId) return;
      window.open(buildJoinUrl(this.roomId), '_blank', 'noopener');
    });

    this.el.soundBtn.addEventListener('click', () => {
      const muted = !soundEngine.isMuted();
      soundEngine.setMuted(muted);
      this.el.soundBtn.textContent = muted ? 'Sound: Off' : 'Sound: On';
      this.el.soundBtn.setAttribute('aria-pressed', String(muted));
    });

    this.el.closeBtn.addEventListener('click', async () => {
      await this.closeRoom();
    });

    this.el.durationInput.addEventListener('input', () => {
      this._validateDurationUI();
    });

    this.el.unitSecBtn.addEventListener('click', () => this._setUnit('seconds'));
    this.el.unitMinBtn.addEventListener('click', () => this._setUnit('minutes'));

    for (const btn of this.el.presetBtns) {
      btn.addEventListener('click', () => {
        const secs = Number(btn.dataset.presetSec);
        if (this.unit === 'minutes' && secs >= 60) {
          this.el.durationInput.value = String(secs / 60);
        } else {
          this._setUnit('seconds', false);
          this.el.durationInput.value = String(secs);
        }
        this._validateDurationUI();
      });
    }

    for (const btn of this.el.themeBtns) {
      btn.addEventListener('click', () => {
        const themeId = btn.dataset.trackTheme;
        this.renderer3d.setTheme(themeId);
        for (const other of this.el.themeBtns) {
          other.classList.toggle('chip-btn--active', other === btn);
        }
      });
    }

    this.el.startRaceBtn.addEventListener('click', async () => {
      await this._handleStartRace();
    });

    this.el.newRaceBtn.addEventListener('click', async () => {
      await this._handleNewRace();
    });

    window.addEventListener('resize', () => {
      if (this.roomId && !this.el.raceStage.classList.contains('hidden')) {
        const count = this.sim ? this.sim.racers.length : 1;
        this.renderer.resize(count);
      }
    });

    // In Local Demo Mode only, let Space on the Host tab trigger a test shake for Player 1
    window.addEventListener('keydown', (e) => {
      if (
        e.code === 'Space' &&
        !e.repeat &&
        this.store.getMode() === 'local' &&
        this.roomId &&
        this.room &&
        this.room.status === ROOM_STATUS.RACING &&
        this.sim &&
        this.sim.racers.length > 0 &&
        !this.el.raceStage.classList.contains('hidden')
      ) {
        const tag = document.activeElement?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
          e.preventDefault();
          this._triggerLocalDemoShake(this.sim.racers[0].id);
        }
      }
    });
  }

  _triggerLocalDemoShake(playerId) {
    if (this.store.getMode() !== 'local' || !this.roomId || !this.sim || this.sim.finished) return;
    if (!this.room || this.room.status !== ROOM_STATUS.RACING) return;
    const racer = this.sim.racerById.get(playerId);
    if (!racer) return;
    const nextShakes = (racer.shakePoints || 0) + 1;
    this.store.updatePlayer(this.roomId, playerId, { shakePoints: nextShakes }).catch(() => {});
  }

  _renderDemoShakeButtons(players) {
    const showDemo =
      this.store.getMode() === 'local' &&
      this.room &&
      this.room.status === ROOM_STATUS.RACING &&
      players.length > 0;

    this.el.demoShakeBar.classList.toggle('hidden', !showDemo);
    if (!showDemo) return;

    // Only rebuild button list when player set changes so rapid clicking stays crisp
    const key = players.map((p) => p.id).join(',');
    if (this._lastDemoBtnKey === key) return;
    this._lastDemoBtnKey = key;

    const frag = document.createDocumentFragment();
    players.forEach((p, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn--amber btn--sm';
      btn.textContent = idx === 0 ? `Shake ${p.nickname} (Space)` : `Shake ${p.nickname}`;
      btn.addEventListener('click', () => this._triggerLocalDemoShake(p.id));
      frag.appendChild(btn);
    });
    this.el.demoShakeButtons.innerHTML = '';
    this.el.demoShakeButtons.appendChild(frag);
  }

  async openNewRoom() {
    this.destroy();
    soundEngine.unlock();
    const { roomId, room } = await createHostRoom(this.store);
    this.roomId = roomId;
    this.room = room;
    this.activeRaceId = room.currentRaceId;

    this.el.roomCode.textContent = roomId;
    const joinUrl = buildJoinUrl(roomId);
    this.el.joinUrlText.textContent = joinUrl;
    renderQRCodeToCanvas(this.el.qrCanvas, joinUrl, { pixelSize: 230 });

    const isLocalOrLocalhost =
      this.store.getMode() === 'local' ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';
    this.el.openDemoPlayerBtn.classList.toggle('hidden', !isLocalOrLocalhost);

    this._setUnit('seconds', false);
    this.el.durationInput.value = String(DEFAULT_DURATION_SECONDS);
    this._validateDurationUI();

    this.unsubscribe = this.store.subscribeRoom(roomId, (snapshot) => {
      this._onRoomUpdate(snapshot);
    });
  }

  _setUnit(nextUnit, convertExisting = true) {
    if (this.unit === nextUnit) return;
    const prevRaw = Number(this.el.durationInput.value);
    this.unit = nextUnit;

    this.el.unitSecBtn.classList.toggle('unit-toggle__btn--active', nextUnit === 'seconds');
    this.el.unitMinBtn.classList.toggle('unit-toggle__btn--active', nextUnit === 'minutes');

    if (nextUnit === 'minutes') {
      this.el.durationInput.min = '0.1';
      this.el.durationInput.max = '5';
      this.el.durationInput.step = '0.5';
      if (convertExisting && Number.isFinite(prevRaw) && prevRaw > 0) {
        this.el.durationInput.value = String(Math.round((prevRaw / 60) * 100) / 100);
      }
    } else {
      this.el.durationInput.min = '1';
      this.el.durationInput.max = '300';
      this.el.durationInput.step = '1';
      if (convertExisting && Number.isFinite(prevRaw) && prevRaw > 0) {
        this.el.durationInput.value = String(Math.round(prevRaw * 60));
      }
    }
    this._validateDurationUI();
  }

  _validateDurationUI() {
    const res = validateDurationInput(this.el.durationInput.value, this.unit);
    this.durationValid = res.valid;
    this.durationSeconds = res.durationSeconds;

    if (!res.valid) {
      this.el.durationError.textContent = res.error;
      this.el.durationError.classList.remove('hidden');
    } else {
      this.el.durationError.classList.add('hidden');
    }

    for (const btn of this.el.presetBtns) {
      const preset = Number(btn.dataset.presetSec);
      btn.classList.toggle('chip-btn--active', res.valid && preset === res.durationSeconds);
    }

    this._updateStartButtonState();
    return res;
  }

  _updateStartButtonState() {
    const players = getSortedPlayers(this.room);
    const isWaiting = !this.room || this.room.status === ROOM_STATUS.WAITING;
    const canStart = isWaiting && players.length > 0 && this.durationValid;

    this.el.startRaceBtn.disabled = !canStart;
    this.el.durationInput.disabled = !isWaiting;
    this.el.unitSecBtn.disabled = !isWaiting;
    this.el.unitMinBtn.disabled = !isWaiting;
    for (const btn of this.el.presetBtns) btn.disabled = !isWaiting;

    if (players.length === 0) {
      this.el.startHint.textContent = 'Waiting for at least 1 player to join...';
    } else if (!this.durationValid) {
      this.el.startHint.textContent = 'Enter a valid duration (1 to 300 seconds) to start.';
    } else {
      this.el.startHint.textContent = `Ready to race ${players.length} ${players.length === 1 ? 'duck' : 'ducks'} for up to ${this.durationSeconds}s!`;
    }
  }

  _onRoomUpdate(snapshot) {
    if (!snapshot) return;
    this.room = snapshot;

    const players = getSortedPlayers(snapshot);
    if (players.length > this.lastPlayerCount && snapshot.status === ROOM_STATUS.WAITING) {
      soundEngine.playPlayerJoin();
    }
    this.lastPlayerCount = players.length;
    this.el.playerCount.textContent = `${players.length} / ${MAX_PLAYERS}`;
    this._renderParticipantList(players);
    this._updateStartButtonState();

    if (snapshot.status === ROOM_STATUS.WAITING) {
      this._stopLoop();
      soundEngine.stopRaceAmbience();
      this.sim = null;
      this.renderer.clearConfetti();
      this.el.lobbyPanel.classList.remove('hidden');
      this.el.raceStage.classList.add('hidden');
      this.el.timerPill.classList.add('hidden');
      this.el.countdownOverlay.classList.add('hidden');
      this.el.winnerOverlay.classList.add('hidden');
      this.transitioningToRace = false;
      this.publishingResult = false;
      this.playedFinishReveal = false;
      this.lastCountdownDigit = null;
    } else {
      const wasHidden = this.el.raceStage.classList.contains('hidden');
      this.el.lobbyPanel.classList.add('hidden');
      this.el.raceStage.classList.remove('hidden');
      this.el.timerPill.classList.remove('hidden');

      if (!this.sim || this.activeRaceId !== snapshot.currentRaceId) {
        this.activeRaceId = snapshot.currentRaceId;
        this.sim = createRaceSimulation(players, {
          durationSeconds: snapshot.durationSeconds || this.durationSeconds,
        });
      }

      // Always resize Canvas once the race stage is visible so ducks are never clipped
      if (wasHidden || !this.renderer._sized) {
        this.renderer.resize(this.sim.racers.length);
      }

      // Feed incoming player shakes into active race simulation
      if (snapshot.status === ROOM_STATUS.RACING && this.sim && !this.sim.finished) {
        this._ingestShakesWithAudio(snapshot.players);
      }

      if (snapshot.status === ROOM_STATUS.FINISHED && snapshot.result) {
        this._showWinnerOverlay(snapshot.result);
      } else {
        this.el.winnerOverlay.classList.add('hidden');
      }

      this._renderDemoShakeButtons(players);
      this._startLoop();
    }
  }

  _renderParticipantList(players) {
    const readyCount = players.filter((p) => p.motionReady).length;
    this.el.readySummary.textContent = `${readyCount} motion ready`;

    if (players.length === 0) {
      this.el.playersEmpty.classList.remove('hidden');
      this.el.playersList.innerHTML = '';
      return;
    }

    this.el.playersEmpty.classList.add('hidden');
    const frag = document.createDocumentFragment();
    for (const p of players) {
      const li = document.createElement('li');
      li.className = 'player-chip';

      const duckWrap = document.createElement('span');
      duckWrap.className = 'player-chip__duck';
      duckWrap.innerHTML = createDuckSvg(p.duckColor, 40);

      const info = document.createElement('div');
      info.className = 'player-chip__info';

      const nameEl = document.createElement('span');
      nameEl.className = 'player-chip__name';
      nameEl.textContent = p.nickname;

      const statusEl = document.createElement('span');
      statusEl.className = `player-chip__status ${p.motionReady ? 'player-chip__status--ready' : ''}`;
      statusEl.textContent = p.motionReady ? '● Sensor ready' : '○ Joined';

      info.append(nameEl, statusEl);
      li.append(duckWrap, info);
      frag.appendChild(li);
    }
    this.el.playersList.innerHTML = '';
    this.el.playersList.appendChild(frag);
  }

  async _handleStartRace() {
    const check = this._validateDurationUI();
    if (!check.valid) return;

    const players = getSortedPlayers(this.room);
    if (players.length === 0) return;

    soundEngine.unlock();
    this.el.startRaceBtn.disabled = true;

    try {
      this.sim = createRaceSimulation(players, {
        durationSeconds: check.durationSeconds,
      });
      this.activeRaceId = this.room.currentRaceId;
      this.transitioningToRace = false;
      this.publishingResult = false;
      this.lastCountdownDigit = null;

      await startCountdownAndRace(this.store, this.roomId, check.durationSeconds);
    } catch (err) {
      this.el.durationError.textContent = err.message || 'Could not start race.';
      this.el.durationError.classList.remove('hidden');
      this._updateStartButtonState();
    }
  }

  async _handleNewRace() {
    if (!this.roomId || !this.room) return;
    this.el.newRaceBtn.disabled = true;
    try {
      await startNewRace(this.store, this.roomId, this.room.currentRaceId);
    } finally {
      this.el.newRaceBtn.disabled = false;
    }
  }

  _startLoop() {
    if (this.simTimerId === null) {
      this.lastSimNowMs = Date.now();
      // Background-safe logic ticker so countdown & physics keep running
      // even when the Host tab is temporarily behind a Player tab during local testing
      this.simTimerId = setInterval(() => {
        this._advanceLogic();
      }, 50);
    }

    if (this.rafId !== null) return;
    this.lastFrameTs = performance.now();
    const tick = (frameTs) => {
      this.rafId = requestAnimationFrame(tick);
      const renderDt = Math.min(0.1, Math.max(0.001, (frameTs - this.lastFrameTs) / 1000));
      this.lastFrameTs = frameTs;
      this._advanceLogic();
      this._renderCanvasFrame(renderDt);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  _ingestShakesWithAudio(playersMap) {
    if (!this.sim || this.sim.finished || !playersMap) return;
    const prevShakes = new Map(this.sim.racers.map((r) => [r.id, r.shakePoints]));
    const prevBoost = new Map(this.sim.racers.map((r) => [r.id, r.boostPulse || 0]));
    ingestPlayerShakes(this.sim, playersMap);

    let anyShake = false;
    let anyLuckyBoost = false;
    for (const r of this.sim.racers) {
      if (r.shakePoints > (prevShakes.get(r.id) || 0)) {
        anyShake = true;
        if ((r.boostPulse || 0) > (prevBoost.get(r.id) || 0) + 0.2) {
          anyLuckyBoost = true;
        }
      }
    }
    if (anyLuckyBoost) {
      soundEngine.playBoostWhoosh();
    } else if (anyShake) {
      soundEngine.playSplash(0.65);
    }
  }

  _stopLoop() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.simTimerId !== null) {
      clearInterval(this.simTimerId);
      this.simTimerId = null;
    }
    this.lastSimNowMs = null;
    soundEngine.stopRaceAmbience();
  }

  _advanceLogic() {
    if (!this.room || !this.sim) return;
    const nowWall = Date.now();
    const elapsedSec =
      this.lastSimNowMs !== null ? Math.max(0, (nowWall - this.lastSimNowMs) / 1000) : 0;
    this.lastSimNowMs = nowWall;

    const nowMs = this.store.getServerNow();

    if (this.room.status === ROOM_STATUS.COUNTDOWN) {
      const remainingMs = (this.room.raceStartedAt || nowMs) - nowMs;
      const digit = Math.max(1, Math.ceil(remainingMs / 1000));
      this.el.countdownOverlay.classList.remove('hidden');
      this.el.timerDisplay.textContent = formatTimerMs((this.room.durationSeconds || 30) * 1000);
      this.el.timerPill.classList.remove('metric-pill--urgent');

      if (remainingMs <= 0) {
        this.el.countdownNumber.textContent = 'GO!';
        if (!this.transitioningToRace) {
          this.transitioningToRace = true;
          soundEngine.playStartHorn();
          transitionToRacing(this.store, this.roomId).catch((err) => {
            console.error('Failed to transition to RACING:', err);
            this.transitioningToRace = false;
          });
        }
      } else {
        this.el.countdownNumber.textContent = String(digit);
        if (this.lastCountdownDigit !== digit) {
          this.lastCountdownDigit = digit;
          soundEngine.playCountdownTick(digit);
        }
      }

      // Gentle idle bobbing at the starting line during countdown
      const bobDt = Math.min(0.1, elapsedSec);
      for (const r of this.sim.racers) {
        r.bobPhase += bobDt * 3.0;
      }
      return;
    }

    if (this.room.status === ROOM_STATUS.RACING) {
      this.el.countdownOverlay.classList.add('hidden');
      const activeTheme = this.renderer3d ? this.renderer3d.getTheme() : 'tropical';
      soundEngine.startRaceAmbience(activeTheme);

      // Mix natural duck quacks + living environmental sounds (frogs/birds/seagulls/sandstorm)
      if (nowWall >= this.nextAmbientQuackTs) {
        this.nextAmbientQuackTs = nowWall + 1900 + Math.random() * 2300;
        if (Math.random() < 0.5) {
          const pitch = 0.88 + Math.random() * 0.28;
          if (Math.random() < 0.35) {
            soundEngine.playDoubleQuack(pitch, 0.22);
          } else {
            soundEngine.playDuckQuack(pitch, 0.22);
          }
        } else {
          soundEngine.playThemeSignature(activeTheme);
        }
      }

      // Subtle sprint chime as Finish Arch emerges out of the horizon at ~80% elapsed time
      if (!this.playedFinishReveal && this._getElapsedRatio() >= 0.8) {
        this.playedFinishReveal = true;
        soundEngine.playFinishReveal();
      }

      // In Local Demo Mode, also pull latest per-player shake keys directly so
      // shakes are never missed even if a browser throttles BroadcastChannel events
      if (typeof this.store.getRoomSync === 'function') {
        const latest = this.store.getRoomSync(this.roomId);
        if (latest && latest.players) {
          this._ingestShakesWithAudio(latest.players);
        }
      }

      const remainingMs = Math.max(0, (this.room.raceEndsAt || nowMs) - nowMs);
      this.el.timerDisplay.textContent = formatTimerMs(remainingMs);
      this.el.timerPill.classList.toggle('metric-pill--urgent', remainingMs <= 5000);

      // Substep smoothly if returning from background throttling (up to 1s catch-up)
      let remDt = Math.min(1.0, elapsedSec);
      let step = { finished: this.sim.finished, result: this.sim.result };
      if (remDt <= 0) {
        step = stepRaceSimulation(this.sim, 0, nowMs, this.room.raceEndsAt);
      } else {
        while (remDt > 0 && !step.finished) {
          const slice = Math.min(0.05, remDt);
          remDt -= slice;
          step = stepRaceSimulation(this.sim, slice, nowMs, this.room.raceEndsAt);
        }
      }

      // Periodically write compact progress snapshot to Firebase
      if (!step.finished && nowMs - this.lastProgressSyncTs >= RACE_PHYSICS.progressSyncIntervalMs) {
        this.lastProgressSyncTs = nowMs;
        this.store
          .updatePlayersProgress(this.roomId, extractProgressSnapshot(this.sim))
          .catch(() => {});
      }

      if (step.finished && step.result && !this.publishingResult) {
        this.publishingResult = true;
        soundEngine.playWinnerFanfare();
        this.renderer.triggerConfetti();
        this._showWinnerOverlay(step.result);
        this.store
          .publishResult(this.roomId, step.result, extractProgressSnapshot(this.sim))
          .catch((err) => console.error('Failed to publish result:', err));
      }
    }
  }

  _getElapsedRatio() {
    if (!this.room) return 0;
    if (this.room.status === ROOM_STATUS.FINISHED) return 1;
    if (this.room.status !== ROOM_STATUS.RACING) return 0;
    const start = this.room.raceStartedAt;
    const end = this.room.raceEndsAt;
    if (!start || !end || end <= start) return 0;
    const now = this.store.getServerNow();
    return Math.max(0, Math.min(1, (now - start) / (end - start)));
  }

  _renderCanvasFrame(dt) {
    if (!this.room || !this.sim) return;
    const elapsedRatio = this._getElapsedRatio();
    if (this.room.status === ROOM_STATUS.COUNTDOWN) {
      this.renderer.render(this.sim.racers, dt, { isRacing: false, elapsedRatio: 0 });
    } else if (this.room.status === ROOM_STATUS.RACING) {
      this.renderer.render(this.sim.racers, dt, {
        isRacing: !this.sim.finished,
        winnerId: this.sim.result ? this.sim.result.winnerId : null,
        elapsedRatio,
      });
    } else if (this.room.status === ROOM_STATUS.FINISHED) {
      this.el.countdownOverlay.classList.add('hidden');
      this.el.timerPill.classList.remove('metric-pill--urgent');
      const winnerId = this.room.result ? this.room.result.winnerId : null;
      this.renderer.render(this.sim.racers, dt, { isRacing: false, winnerId, elapsedRatio: 1 });
    }
  }

  _showWinnerOverlay(result) {
    if (!result) return;
    this.el.winnerDuck.innerHTML = createDuckSvg(result.duckColor, 118);
    this.el.winnerName.textContent = result.winnerName;
    this.el.winnerReason.textContent =
      result.reason === WIN_REASON.FINISH_LINE
        ? 'First duck across the finish line!'
        : 'Furthest duck when the race timer expired!';
    if (!this.renderer.confettiActive) {
      this.renderer.triggerConfetti();
    }
    this.el.winnerOverlay.classList.remove('hidden');
  }

  async closeRoom() {
    const id = this.roomId;
    this.destroy();
    if (id) {
      try {
        await this.store.deleteRoom(id);
      } catch (err) {
        console.warn('Room cleanup error:', err);
      }
    }
    if (this.onExit) this.onExit();
  }

  destroy() {
    this._stopLoop();
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
    this.roomId = null;
    this.room = null;
    this.sim = null;
  }
}

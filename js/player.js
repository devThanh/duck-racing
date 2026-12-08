/**
 * Player Screen Controller
 * Handles joining via QR/Room ID, nickname & available duck selection,
 * DeviceMotionEvent permission & fallback messages, throttled shake sync,
 * race status, and result display.
 */

import {
  DUCK_CATALOG,
  MAX_PLAYERS,
  ROOM_STATUS,
  SHAKE_CONFIG,
  WIN_REASON,
} from './config.js';
import { createDuckSvg } from './duck-art.js';
import { MOTION_STATUS, MotionController } from './motion.js';
import { formatTimerMs } from './race.js';
import {
  getFirstAvailableDuckId,
  getSortedPlayers,
  getTakenDuckIds,
  joinRoomAsPlayer,
  normalizeRoomCode,
} from './room.js';
import { soundEngine } from './sound.js';

export class PlayerController {
  constructor({ store, onExit }) {
    this.store = store;
    this.onExit = onExit;

    this.previewUnsub = null;
    this.previewRoomId = null;
    this.previewRoom = null;

    this.roomId = null;
    this.playerId = null;
    this.playerDuck = null;
    this.playerNickname = null;
    this.selectedDuckId = DUCK_CATALOG[0].id;

    this.room = null;
    this.roomUnsub = null;

    this.activeRaceId = null;
    this.localShakePoints = 0;
    this.lastSyncedShakePoints = 0;
    this.lastSyncTs = 0;
    this.pendingSyncTimer = null;
    this.uiTickTimer = null;

    this.motion = new MotionController({
      onShake: (info) => this._handleShakeDetected(info),
      onStatusChange: (status, message) => this._renderMotionCard(status, message),
      onEnergyChange: (energy) => this._renderEnergy(energy),
    });

    this._cacheElements();
    this._renderDuckGrid();
    this._bindEvents();
  }

  _cacheElements() {
    this.el = {
      joinPanel: document.getElementById('player-join-panel'),
      joinForm: document.getElementById('player-join-form'),
      roomInput: document.getElementById('player-room-input'),
      roomStatus: document.getElementById('player-room-status'),
      nicknameInput: document.getElementById('player-nickname-input'),
      duckSelectedLabel: document.getElementById('player-duck-selected-label'),
      duckGrid: document.getElementById('player-duck-grid'),
      joinError: document.getElementById('player-join-error'),
      joinBtn: document.getElementById('btn-player-join'),

      roomPanel: document.getElementById('player-room-panel'),
      meDuckIcon: document.getElementById('player-me-duck-icon'),
      meName: document.getElementById('player-me-name'),
      meRoomCode: document.getElementById('player-me-room-code'),
      leaveBtn: document.getElementById('btn-player-leave'),

      motionCard: document.getElementById('player-motion-card'),
      motionDot: document.getElementById('player-motion-dot'),
      motionTitle: document.getElementById('player-motion-title'),
      motionMessage: document.getElementById('player-motion-message'),
      enableMotionBtn: document.getElementById('btn-enable-motion'),

      stateWaiting: document.getElementById('player-state-waiting'),
      waitingDuck: document.getElementById('player-waiting-duck'),

      stateCountdown: document.getElementById('player-state-countdown'),
      countdownNumber: document.getElementById('player-countdown-number'),

      stateRacing: document.getElementById('player-state-racing'),
      raceTimer: document.getElementById('player-race-timer'),
      racingDuck: document.getElementById('player-racing-duck'),
      splashBurst: document.getElementById('player-splash-burst'),
      shakeCount: document.getElementById('player-shake-count'),
      speedBadge: document.getElementById('player-speed-badge'),

      stateFinished: document.getElementById('player-state-finished'),
      resultBadge: document.getElementById('player-result-badge'),
      resultDuck: document.getElementById('player-result-duck'),
      resultTitle: document.getElementById('player-result-title'),
      resultSubtitle: document.getElementById('player-result-subtitle'),

      qaSimBar: document.getElementById('player-qa-sim-bar'),
      simShakeBtn: document.getElementById('btn-sim-shake'),
    };
  }

  _bindEvents() {
    this.el.roomInput.addEventListener('input', () => {
      const normalized = normalizeRoomCode(this.el.roomInput.value);
      if (this.el.roomInput.value !== normalized) {
        this.el.roomInput.value = normalized;
      }
      this._watchRoomPreview(normalized);
    });

    this.el.joinForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      await this._handleJoinSubmit();
    });

    this.el.enableMotionBtn.addEventListener('click', async () => {
      soundEngine.unlock();
      const enabled = await this.motion.requestEnable();
      if (enabled && this.roomId && this.playerId) {
        soundEngine.playPlayerJoin();
        this.store.updatePlayer(this.roomId, this.playerId, { motionReady: true }).catch(() => {});
      }
    });

    this.el.leaveBtn.addEventListener('click', async () => {
      await this.leaveRoom();
    });

    this.el.simShakeBtn.addEventListener('click', () => {
      if (this._isQaSimulatorAllowed()) {
        soundEngine.unlock();
        this.el.simShakeBtn.blur();
        this.motion.triggerSimulatedShake();
      }
    });

    this._onKeyDown = (e) => {
      if (e.code === 'Space' && !e.repeat && this.roomId && this._isQaSimulatorAllowed()) {
        const tag = document.activeElement?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
          e.preventDefault();
          this.motion.triggerSimulatedShake();
        }
      }
    };
    this._onKeyUp = (e) => {
      if (e.code === 'Space' && this.roomId && this._isQaSimulatorAllowed()) {
        const tag = document.activeElement?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
          e.preventDefault();
        }
      }
    };
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
  }

  _isQaSimulatorAllowed() {
    const params = new URLSearchParams(window.location.search);
    return (
      this.store.getMode() === 'local' ||
      params.get('testMode') === '1' ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1'
    );
  }

  openJoinForm(prefillRoomCode = '') {
    this.destroyRoomSession();
    this.el.joinPanel.classList.remove('hidden');
    this.el.roomPanel.classList.add('hidden');
    this.el.joinError.classList.add('hidden');

    const code = normalizeRoomCode(prefillRoomCode);
    this.el.roomInput.value = code;
    this._watchRoomPreview(code);
    if (code) {
      this.el.nicknameInput.focus();
    } else {
      this.el.roomInput.focus();
    }
  }

  _watchRoomPreview(roomId) {
    if (this.previewRoomId === roomId) return;
    if (this.previewUnsub) {
      this.previewUnsub();
      this.previewUnsub = null;
    }
    this.previewRoomId = roomId;
    this.previewRoom = null;

    if (roomId.length < 4) {
      this.el.roomStatus.textContent = '';
      this._renderDuckGrid();
      return;
    }

    this.el.roomStatus.textContent = 'Checking room...';
    this.previewUnsub = this.store.subscribeRoom(roomId, (room) => {
      this.previewRoom = room;
      if (!room) {
        this.el.roomStatus.textContent = 'Room not found yet.';
      } else {
        const count = getSortedPlayers(room).length;
        if (count >= MAX_PLAYERS) {
          this.el.roomStatus.textContent = `Room is full (${count}/${MAX_PLAYERS}).`;
        } else if (room.status !== ROOM_STATUS.WAITING) {
          this.el.roomStatus.textContent = 'Race currently in progress. Wait for the next round.';
        } else {
          this.el.roomStatus.textContent = `Room open (${count}/${MAX_PLAYERS} players joined)`;
        }
      }
      this._renderDuckGrid();
    });
  }

  _renderDuckGrid() {
    const taken = getTakenDuckIds(this.previewRoom, this.store.getUid());
    if (taken.has(this.selectedDuckId)) {
      const nextAvailable = getFirstAvailableDuckId(this.previewRoom, this.store.getUid());
      this.selectedDuckId = nextAvailable || this.selectedDuckId;
    }

    const frag = document.createDocumentFragment();
    for (const duck of DUCK_CATALOG) {
      const isTaken = taken.has(duck.id);
      const isSelected = !isTaken && this.selectedDuckId === duck.id;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `duck-option ${isSelected ? 'duck-option--selected' : ''} ${isTaken ? 'duck-option--taken' : ''}`;
      btn.disabled = isTaken;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(isSelected));
      btn.setAttribute('aria-label', isTaken ? `${duck.name} (taken)` : duck.name);

      const svgWrap = document.createElement('span');
      svgWrap.innerHTML = createDuckSvg(duck.id, 46);

      const nameSpan = document.createElement('span');
      nameSpan.className = 'duck-option__name';
      nameSpan.textContent = duck.name;

      btn.append(svgWrap, nameSpan);

      if (isTaken) {
        const badge = document.createElement('span');
        badge.className = 'duck-option__badge';
        badge.textContent = 'Taken';
        btn.appendChild(badge);
      } else {
        btn.addEventListener('click', () => {
          this.selectedDuckId = duck.id;
          this._renderDuckGrid();
        });
      }

      frag.appendChild(btn);
    }

    this.el.duckGrid.innerHTML = '';
    this.el.duckGrid.appendChild(frag);

    const chosen = DUCK_CATALOG.find((d) => d.id === this.selectedDuckId);
    this.el.duckSelectedLabel.textContent = chosen ? `Selected: ${chosen.name}` : 'All ducks taken';
  }

  async _handleJoinSubmit() {
    this.el.joinError.classList.add('hidden');
    this.el.joinBtn.disabled = true;

    try {
      const res = await joinRoomAsPlayer(
        this.store,
        this.el.roomInput.value,
        this.el.nicknameInput.value,
        this.selectedDuckId
      );

      if (!res.ok) {
        this.el.joinError.textContent = res.message;
        this.el.joinError.classList.remove('hidden');
        this._renderDuckGrid();
        return;
      }

      if (this.previewUnsub) {
        this.previewUnsub();
        this.previewUnsub = null;
      }

      this._enterJoinedRoom(res.roomId, res.playerId, res.player);
    } catch (err) {
      this.el.joinError.textContent = err.message || 'Could not join room. Please try again.';
      this.el.joinError.classList.remove('hidden');
    } finally {
      this.el.joinBtn.disabled = false;
    }
  }

  _enterJoinedRoom(roomId, playerId, playerData) {
    this.roomId = roomId;
    this.playerId = playerId;
    this.playerDuck = playerData.duckColor;
    this.playerNickname = playerData.nickname;
    this.localShakePoints = 0;
    this.lastSyncedShakePoints = 0;
    this.activeRaceId = null;

    this.el.joinPanel.classList.add('hidden');
    this.el.roomPanel.classList.remove('hidden');

    this.el.meDuckIcon.innerHTML = createDuckSvg(this.playerDuck, 44);
    this.el.meName.textContent = this.playerNickname;
    this.el.meRoomCode.textContent = roomId;
    this.el.waitingDuck.innerHTML = createDuckSvg(this.playerDuck, 112);
    this.el.racingDuck.innerHTML = createDuckSvg(this.playerDuck, 116);
    this.el.shakeCount.textContent = '0';

    const motionState = this.motion.getStatus();
    this._renderMotionCard(motionState.status, motionState.message);
    this.el.qaSimBar.classList.toggle('hidden', !this._isQaSimulatorAllowed());

    this.roomUnsub = this.store.subscribeRoom(roomId, (snapshot) => {
      this._onRoomUpdate(snapshot);
    });

    // Smooth timer & energy decay ticker
    clearInterval(this.uiTickTimer);
    this.uiTickTimer = setInterval(() => this._onUiTick(), 80);
  }

  _onRoomUpdate(snapshot) {
    if (!snapshot) {
      // Host closed the room
      this.leaveRoom(true, 'The Host closed this room.');
      return;
    }

    this.room = snapshot;

    // Detect New Race reset
    if (this.activeRaceId !== snapshot.currentRaceId) {
      this.activeRaceId = snapshot.currentRaceId;
      this.localShakePoints = 0;
      this.lastSyncedShakePoints = 0;
      clearTimeout(this.pendingSyncTimer);
      this.pendingSyncTimer = null;
      this.el.shakeCount.textContent = '0';
    }

    // Update UI states
    this.el.stateWaiting.classList.toggle('hidden', snapshot.status !== ROOM_STATUS.WAITING);
    this.el.stateCountdown.classList.toggle('hidden', snapshot.status !== ROOM_STATUS.COUNTDOWN);
    this.el.stateRacing.classList.toggle('hidden', snapshot.status !== ROOM_STATUS.RACING);
    this.el.stateFinished.classList.toggle('hidden', snapshot.status !== ROOM_STATUS.FINISHED);

    // Hide QA sim button when finished
    if (this._isQaSimulatorAllowed()) {
      this.el.qaSimBar.classList.toggle('hidden', snapshot.status === ROOM_STATUS.FINISHED);
    }

    if (snapshot.status === ROOM_STATUS.FINISHED && snapshot.result) {
      clearTimeout(this.pendingSyncTimer);
      this.pendingSyncTimer = null;
      this._renderResult(snapshot.result);
    }

    this._onUiTick();
  }

  _onUiTick() {
    this.motion.decayEnergy(0.08);
    if (!this.room) return;

    const nowMs = this.store.getServerNow();
    if (this.room.status === ROOM_STATUS.COUNTDOWN) {
      const rem = (this.room.raceStartedAt || nowMs) - nowMs;
      this.el.countdownNumber.textContent = rem <= 0 ? 'GO!' : String(Math.max(1, Math.ceil(rem / 1000)));
    } else if (this.room.status === ROOM_STATUS.RACING) {
      const rem = Math.max(0, (this.room.raceEndsAt || nowMs) - nowMs);
      this.el.raceTimer.textContent = formatTimerMs(rem);
    }
  }

  _handleShakeDetected() {
    // Visual bounce feedback during WAITING (practice) or RACING
    if (this.room && this.room.status === ROOM_STATUS.RACING) {
      this.localShakePoints += 1;
      this.el.shakeCount.textContent = String(this.localShakePoints);

      // Tactile + natural duck quack & footstep splash feedback on shakes
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(14);
      }
      if (this.localShakePoints % 4 === 1) {
        soundEngine.playDuckQuack(0.94 + Math.random() * 0.22, 0.2);
      } else {
        soundEngine.playSplash(0.6);
      }

      // Trigger quick duck bounce + water splash burst!
      this.el.racingDuck.classList.remove('player-hero-duck--shaking');
      void this.el.racingDuck.offsetWidth;
      this.el.racingDuck.classList.add('player-hero-duck--shaking');

      if (this.el.splashBurst) {
        this.el.splashBurst.classList.remove('splash-burst--pop');
        void this.el.splashBurst.offsetWidth;
        this.el.splashBurst.classList.add('splash-burst--pop');
      }

      this._scheduleShakeSync();
    } else if (this.room && this.room.status === ROOM_STATUS.WAITING) {
      this.el.waitingDuck.classList.remove('player-hero-duck--shaking');
      void this.el.waitingDuck.offsetWidth;
      this.el.waitingDuck.classList.add('player-hero-duck--shaking');
    }
  }

  _scheduleShakeSync() {
    if (!this.roomId || !this.playerId || !this.room || this.room.status !== ROOM_STATUS.RACING) {
      return;
    }

    const now = Date.now();
    const elapsed = now - this.lastSyncTs;

    if (elapsed >= SHAKE_CONFIG.syncIntervalMs) {
      this._flushShakeSync();
    } else if (!this.pendingSyncTimer) {
      this.pendingSyncTimer = setTimeout(() => {
        this.pendingSyncTimer = null;
        this._flushShakeSync();
      }, SHAKE_CONFIG.syncIntervalMs - elapsed);
    }
  }

  _flushShakeSync() {
    if (!this.room || this.room.status !== ROOM_STATUS.RACING) return;
    if (this.localShakePoints <= this.lastSyncedShakePoints) return;

    const pointsToSend = this.localShakePoints;
    this.lastSyncedShakePoints = pointsToSend;
    this.lastSyncTs = Date.now();

    this.store
      .updatePlayer(this.roomId, this.playerId, { shakePoints: pointsToSend })
      .catch(() => {});
  }

  _renderEnergy(energy) {
    if (!this.el.speedBadge) return;
    const val = Math.max(0, Math.min(100, energy));
    this.el.speedBadge.className = 'speed-badge';
    if (val >= 75) {
      this.el.speedBadge.textContent = 'TURBO QUACK! ⚡';
      this.el.speedBadge.classList.add('speed-badge--turbo');
    } else if (val >= 42) {
      this.el.speedBadge.textContent = 'SPLASHING! 🔥';
      this.el.speedBadge.classList.add('speed-badge--fast');
    } else if (val >= 12) {
      this.el.speedBadge.textContent = 'Paddling! 💦';
      this.el.speedBadge.classList.add('speed-badge--paddle');
    } else {
      this.el.speedBadge.textContent = 'Ready!';
      this.el.speedBadge.classList.add('speed-badge--idle');
    }
  }

  _renderMotionCard(status, message) {
    this.el.motionMessage.textContent = message;
    this.el.motionCard.classList.remove('motion-card--ready', 'motion-card--error');
    this.el.motionDot.classList.remove('status-dot--idle', 'status-dot--ready', 'status-dot--error');

    if (status === MOTION_STATUS.ACTIVE) {
      this.el.motionCard.classList.add('motion-card--ready');
      this.el.motionDot.classList.add('status-dot--ready');
      this.el.motionTitle.textContent = 'Motion Ready!';
      this.el.enableMotionBtn.classList.add('hidden');
      if (this.roomId && this.playerId) {
        this.store.updatePlayer(this.roomId, this.playerId, { motionReady: true }).catch(() => {});
      }
    } else if (
      status === MOTION_STATUS.UNSUPPORTED ||
      status === MOTION_STATUS.PERMISSION_DENIED ||
      status === MOTION_STATUS.INSECURE_CONTEXT
    ) {
      this.el.motionCard.classList.add('motion-card--error');
      this.el.motionDot.classList.add('status-dot--error');
      this.el.motionTitle.textContent =
        status === MOTION_STATUS.PERMISSION_DENIED
          ? 'Motion Permission Denied'
          : status === MOTION_STATUS.INSECURE_CONTEXT
            ? 'HTTPS Required for Motion'
            : 'Motion Sensor Unavailable';
      this.el.enableMotionBtn.textContent = 'Retry Motion Permission';
      this.el.enableMotionBtn.classList.remove('hidden');
      if (this.roomId && this.playerId) {
        this.store.updatePlayer(this.roomId, this.playerId, { motionReady: false }).catch(() => {});
      }
    } else {
      this.el.motionDot.classList.add('status-dot--idle');
      this.el.motionTitle.textContent = 'Enable Phone Motion';
      this.el.enableMotionBtn.textContent =
        status === MOTION_STATUS.REQUESTING ? 'Requesting Permission...' : 'Enable Motion / Start Shaking';
      this.el.enableMotionBtn.classList.remove('hidden');
    }
  }

  _renderResult(result) {
    const iWon = result.winnerId === this.playerId;
    this.el.resultDuck.innerHTML = createDuckSvg(result.duckColor, 118);

    this.el.resultBadge.classList.toggle('result-badge--won', iWon);
    this.el.resultBadge.textContent = iWon ? '🎉 YOU WON THE RACE! 🎉' : '🏆 RACE COMPLETE';

    this.el.resultTitle.textContent = iWon ? `Way to go, ${result.winnerName}!` : `${result.winnerName} Wins!`;
    this.el.resultSubtitle.textContent =
      result.reason === WIN_REASON.FINISH_LINE
        ? 'Crossed the finish line first!'
        : 'Had the furthest duck when time expired!';
  }

  async leaveRoom(closedByHost = false, notice = '') {
    const rid = this.roomId;
    const pid = this.playerId;
    this.destroyRoomSession();

    if (!closedByHost && rid && pid) {
      try {
        await this.store.removePlayer(rid, pid);
      } catch {
        // Ignore if room already deleted
      }
    }

    if (closedByHost) {
      this.openJoinForm('');
      if (notice) {
        this.el.joinError.textContent = notice;
        this.el.joinError.classList.remove('hidden');
      }
    } else if (this.onExit) {
      this.onExit();
    }
  }

  destroyRoomSession() {
    clearInterval(this.uiTickTimer);
    this.uiTickTimer = null;
    clearTimeout(this.pendingSyncTimer);
    this.pendingSyncTimer = null;
    this.motion.stop();

    if (this.roomUnsub) {
      this.roomUnsub();
      this.roomUnsub = null;
    }
    this.roomId = null;
    this.playerId = null;
    this.room = null;
  }

  destroy() {
    this.destroyRoomSession();
    if (this.previewUnsub) {
      this.previewUnsub();
      this.previewUnsub = null;
    }
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
  }
}

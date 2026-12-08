/**
 * Race Engine, Validation, Winner Logic, and HTML5 Canvas Renderer
 *
 * Pure logic functions are exported without DOM dependencies so they can be
 * thoroughly unit-tested in Node.
 */

import {
  FINISH_LINE_PROGRESS,
  MAX_DURATION_SECONDS,
  RACE_PHYSICS,
  WIN_REASON,
} from './config.js';
import { drawDuckCanvas } from './duck-art.js';

const PROGRESS_TIE_EPSILON = 1e-6;

/**
 * Validates race duration input in either seconds or minutes.
 * Confirmed rule: > 0 and <= 300 seconds (5 minutes).
 */
export function validateDurationInput(rawValue, unit = 'seconds') {
  if (rawValue === null || rawValue === undefined || String(rawValue).trim() === '') {
    return { valid: false, durationSeconds: null, error: 'Enter a race duration (1 to 300 seconds).' };
  }

  const numeric = Number(rawValue);
  if (!Number.isFinite(numeric)) {
    return { valid: false, durationSeconds: null, error: 'Duration must be a valid number.' };
  }

  const seconds = unit === 'minutes' ? numeric * 60 : numeric;
  return validateDurationSeconds(seconds);
}

/**
 * Validates race duration directly in seconds (used in both UI and game logic).
 */
export function validateDurationSeconds(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) {
    return { valid: false, durationSeconds: null, error: 'Duration must be a valid number.' };
  }
  if (seconds <= 0) {
    return { valid: false, durationSeconds: null, error: 'Duration must be greater than 0 seconds.' };
  }
  if (seconds > MAX_DURATION_SECONDS) {
    return {
      valid: false,
      durationSeconds: null,
      error: `Maximum race duration is ${MAX_DURATION_SECONDS} seconds (5 minutes).`,
    };
  }
  // Round to 1 decimal place to avoid floating point artifacts like 0.3 * 60 = 17.999999999999996
  const cleanSeconds = Math.round(seconds * 10) / 10;
  return { valid: true, durationSeconds: cleanSeconds, error: null };
}

/**
 * Formats milliseconds into crisp countdown display (e.g., 01:24 or 00:08.4).
 */
export function formatTimerMs(ms) {
  const clamped = Math.max(0, Number(ms) || 0);
  if (clamped < 10000) {
    const secs = (clamped / 1000).toFixed(1);
    return `00:0${secs}`;
  }
  const totalSec = Math.ceil(clamped / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Selects a single winner according to confirmed rules:
 * 1. Highest progress wins.
 * 2. If tied on progress (within epsilon), highest valid shakePoints wins.
 * 3. If still tied, pick randomly among the tied players.
 */
export function determineWinner(racers, reason, rng = Math.random) {
  if (!Array.isArray(racers) || racers.length === 0) {
    return null;
  }

  let bestProgress = -Infinity;
  for (const r of racers) {
    if (r.progress > bestProgress) bestProgress = r.progress;
  }

  const topByProgress = racers.filter(
    (r) => Math.abs(r.progress - bestProgress) <= PROGRESS_TIE_EPSILON
  );

  let bestShakes = -Infinity;
  for (const r of topByProgress) {
    if (r.shakePoints > bestShakes) bestShakes = r.shakePoints;
  }

  const tiedLeaders = topByProgress.filter((r) => r.shakePoints === bestShakes);
  const chosenIndex =
    tiedLeaders.length === 1
      ? 0
      : Math.min(tiedLeaders.length - 1, Math.floor(rng() * tiedLeaders.length));
  const winner = tiedLeaders[chosenIndex];

  return {
    winnerId: winner.id,
    winnerName: winner.nickname,
    duckColor: winner.duckColor,
    reason,
  };
}

/**
 * Returns true once the race has reached the finish-line reveal threshold (default 80%).
 */
export function shouldShowFinishLine(elapsedRatio, threshold = RACE_PHYSICS.finishRevealRatio) {
  return typeof elapsedRatio === 'number' && elapsedRatio >= threshold;
}

/**
 * Computes duration-paced physics so the race runs cleanly for the Host's
 * configured duration (1..300s) with natural automatic swimming + probabilistic
 * shake speed boosts!
 */
export function computeRacePhysics(durationSeconds, overrides = {}) {
  const base = { ...RACE_PHYSICS };
  if (typeof durationSeconds === 'number' && Number.isFinite(durationSeconds) && durationSeconds > 0) {
    // Cap top progress speed so even nonstop shaking spans the full configured duration
    const pacedMaxSpeed = 98 / durationSeconds;
    base.maxSpeed = pacedMaxSpeed;
    // Ducks swim forward naturally at ~66% of maxSpeed; shaking gives probabilistic surges up to 100%
    base.baseCruiseSpeed = pacedMaxSpeed * 0.66;
    base.impulsePerShake = pacedMaxSpeed * 0.24;
    base.dragPerSecond = pacedMaxSpeed * 0.48;
  }
  return { ...base, ...overrides };
}

/**
 * Initializes the Host's authoritative race simulation state.
 */
export function createRaceSimulation(playersList, options = {}) {
  const { durationSeconds, ...physicsOverrides } = options || {};
  const physics = computeRacePhysics(durationSeconds, physicsOverrides);
  const racers = playersList.map((p, index) => ({
    id: p.id,
    nickname: p.nickname,
    duckColor: p.duckColor,
    laneIndex: index,
    progress: 0,
    speed: physics.baseCruiseSpeed,
    speedRatio: physics.maxSpeed > 0 ? Math.min(1, physics.baseCruiseSpeed / physics.maxSpeed) : 0,
    shakePoints: 0,
    lastProcessedShakes: 0,
    bobPhase: index * 1.15,
    wingPhase: index * 0.7,
    kickPhase: index * 1.4,
    waveSeed: index * 2.13 + 0.7,
    splashIntensity: 0,
    boostPulse: 0,
  }));

  return {
    physics,
    racers,
    racerById: new Map(racers.map((r) => [r.id, r])),
    elapsedSec: 0,
    finished: false,
    result: null,
  };
}

/**
 * Feeds updated player shakePoints from Firebase into the simulation.
 * Ignored once the race is finished.
 * When ducks auto-swim (baseCruiseSpeed > 0), each shake gives a small ripple
 * plus a probabilistic chance to catch a faster surge!
 */
export function ingestPlayerShakes(sim, playersMap, rng = Math.random) {
  if (!sim || sim.finished || !playersMap) return;

  for (const racer of sim.racers) {
    const remote = playersMap[racer.id];
    if (!remote) continue;
    const remoteShakes = Math.max(0, Math.floor(Number(remote.shakePoints) || 0));
    if (remoteShakes > racer.lastProcessedShakes) {
      const rawDelta = remoteShakes - racer.lastProcessedShakes;
      const cappedDelta = Math.min(rawDelta, sim.physics.maxShakeDeltaPerTick);
      racer.lastProcessedShakes = remoteShakes;
      racer.shakePoints = remoteShakes;

      let speedGain = 0;
      let procLuckyBoost = false;

      if (sim.physics.baseCruiseSpeed > 0) {
        for (let i = 0; i < cappedDelta; i++) {
          // Small guaranteed nudge so every shake feels alive
          speedGain += sim.physics.impulsePerShake * 0.18;
          // Probabilistic chance for a noticeably faster surge!
          if (rng() < sim.physics.shakeBoostChance) {
            speedGain += sim.physics.impulsePerShake * (0.75 + rng() * 0.65);
            procLuckyBoost = true;
          }
        }
      } else {
        speedGain = cappedDelta * sim.physics.impulsePerShake;
        procLuckyBoost = true;
      }

      racer.speed = Math.min(sim.physics.maxSpeed, racer.speed + speedGain);
      racer.speedRatio =
        sim.physics.maxSpeed > 0 ? Math.min(1, racer.speed / sim.physics.maxSpeed) : 0;
      racer.splashIntensity = Math.min(
        1,
        racer.splashIntensity + (procLuckyBoost ? 0.65 : 0.25)
      );
      if (procLuckyBoost) {
        racer.boostPulse = 1;
      }
    }
  }
}

/**
 * Advances the race simulation by dtSeconds.
 * Ducks swim forward naturally at baseCruiseSpeed (with gentle organic wave variation),
 * while shake boosts decay smoothly back toward cruise speed.
 */
export function stepRaceSimulation(sim, dtSeconds, nowMs, raceEndsAtMs, rng = Math.random) {
  if (!sim || sim.finished) {
    return { finished: true, result: sim ? sim.result : null };
  }

  const dt = Math.max(0, Math.min(0.25, Number(dtSeconds) || 0));
  sim.elapsedSec = (sim.elapsedSec || 0) + dt;
  const finishers = [];

  for (const racer of sim.racers) {
    // Subtle organic river-current variation around baseCruiseSpeed so ducks look natural
    const waveMod =
      sim.physics.baseCruiseSpeed > 0
        ? 1 + Math.sin(sim.elapsedSec * 1.7 + racer.waveSeed) * 0.06
        : 1;
    const targetCruise = sim.physics.baseCruiseSpeed * waveMod;

    let nextSpeed;
    if (racer.speed > targetCruise) {
      nextSpeed = Math.max(targetCruise, racer.speed - sim.physics.dragPerSecond * dt);
    } else {
      // Smoothly accelerate up to natural cruise speed at race start
      nextSpeed = Math.min(targetCruise, racer.speed + Math.max(0.5, sim.physics.dragPerSecond) * dt * 2);
    }

    const avgSpeed = (racer.speed + nextSpeed) * 0.5;
    racer.progress = Math.min(FINISH_LINE_PROGRESS + 5, racer.progress + avgSpeed * dt);
    racer.speed = nextSpeed;

    // Normalize visual animation intensity:
    // cruising gives a lively ~0.35 paddle feel; shake surges push straight up to 1.0 (FEVER!)
    let visualRatio = 0;
    if (sim.physics.maxSpeed > 0) {
      if (sim.physics.baseCruiseSpeed > 0) {
        const boostSpan = Math.max(0.001, sim.physics.maxSpeed - sim.physics.baseCruiseSpeed);
        const boostNorm = Math.max(0, (racer.speed - sim.physics.baseCruiseSpeed) / boostSpan);
        visualRatio = Math.min(1, 0.32 + boostNorm * 0.68);
      } else {
        visualRatio = Math.min(1, racer.speed / sim.physics.maxSpeed);
      }
    }
    racer.speedRatio = visualRatio;

    // Visual animation state driven by visualRatio
    racer.bobPhase += dt * (3.6 + visualRatio * 9.5);
    racer.wingPhase += dt * (4.5 + visualRatio * 28.0);
    racer.kickPhase += dt * (5.0 + visualRatio * 38.0);
    racer.splashIntensity = Math.max(0, racer.splashIntensity - dt * 1.5);
    racer.boostPulse = Math.max(0, (racer.boostPulse || 0) - dt * 2.2);

    if (racer.progress >= FINISH_LINE_PROGRESS) {
      finishers.push(racer);
    }
  }

  // Rule 3: First duck to cross the finish line wins immediately
  if (finishers.length > 0) {
    const winner = determineWinner(finishers, WIN_REASON.FINISH_LINE, rng);
    // Clamp displayed progress cleanly at 100
    for (const r of sim.racers) {
      r.progress = Math.min(FINISH_LINE_PROGRESS, Math.round(r.progress * 100) / 100);
    }
    sim.finished = true;
    sim.result = winner;
    return { finished: true, result: winner };
  }

  // Rule 4: Timer expires -> duck with greatest progress wins
  if (typeof raceEndsAtMs === 'number' && nowMs >= raceEndsAtMs) {
    for (const r of sim.racers) {
      r.progress = Math.min(FINISH_LINE_PROGRESS, Math.round(r.progress * 100) / 100);
    }
    const winner = determineWinner(sim.racers, WIN_REASON.TIME_LIMIT, rng);
    sim.finished = true;
    sim.result = winner;
    return { finished: true, result: winner };
  }

  return { finished: false, result: null };
}

/**
 * Creates a compact { [playerId]: roundedProgress } map for Firebase sync.
 */
export function extractProgressSnapshot(sim) {
  const out = {};
  if (!sim) return out;
  for (const r of sim.racers) {
    out[r.id] = Math.round(r.progress * 10) / 10;
  }
  return out;
}

/**
 * Responsive High-DPI HTML5 Canvas Track & Confetti Renderer for Host Screen.
 */
export class RaceCanvasRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 960;
    this.height = 460;
    this._sized = false;
    this._lastPlayerCount = 0;
    this.waveTime = 0;
    this.confetti = [];
    this.confettiActive = false;
  }

  resize(playerCount = 1) {
    const parent = this.canvas.parentElement;
    const measuredWidth = parent ? Math.floor(parent.clientWidth) : 960;
    // Skip sizing while container is hidden (clientWidth === 0) so we retry once visible
    if (parent && measuredWidth <= 0) {
      this._sized = false;
      return false;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(320, measuredWidth);
    // Ensure enough height so 1..20 lanes remain clearly legible on projector/TV
    const targetHeight = Math.max(460, Math.min(760, 96 + Math.max(playerCount, 4) * 38));

    this.width = width;
    this.height = targetHeight;
    this._sized = true;
    this._lastPlayerCount = playerCount;

    this.canvas.width = Math.floor(width * dpr);
    this.canvas.height = Math.floor(targetHeight * dpr);
    this.canvas.style.width = '100%';
    this.canvas.style.height = `${targetHeight}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return true;
  }

  triggerConfetti() {
    this.confettiActive = true;
    this.confetti = [];
    const colors = ['#FFD43B', '#FF6B6B', '#4DABF7', '#51CF66', '#B197FC', '#FF922B', '#F783AC'];
    for (let i = 0; i < 110; i++) {
      this.confetti.push({
        x: Math.random() * this.width,
        y: -20 - Math.random() * this.height * 0.6,
        vx: (Math.random() - 0.5) * 90,
        vy: 90 + Math.random() * 140,
        size: 6 + Math.random() * 7,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 8,
        color: colors[i % colors.length],
      });
    }
  }

  clearConfetti() {
    this.confettiActive = false;
    this.confetti = [];
  }

  render(racers, dtSeconds = 0.016, options = {}) {
    const parent = this.canvas.parentElement;
    const parentW = parent ? Math.floor(parent.clientWidth) : this.width;
    if (
      parentW > 0 &&
      (!this._sized ||
        Math.abs(parentW - this.width) > 2 ||
        this._lastPlayerCount !== racers.length)
    ) {
      this.resize(racers.length);
    }

    const { isRacing = false, winnerId = null, elapsedRatio = 0 } = options;
    const showFinish = Boolean(winnerId) || shouldShowFinishLine(elapsedRatio);
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    this.waveTime += dtSeconds;

    // 1. Scenic Outdoor Sky + Distant Hills + Shimmering Lake Water (no flat progress header!)
    const bankH = Math.max(46, Math.min(72, Math.floor(H * 0.13)));
    const skyGrad = ctx.createLinearGradient(0, 0, 0, bankH);
    skyGrad.addColorStop(0, '#38BDF8');
    skyGrad.addColorStop(1, '#BAE6FD');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, W, bankH);

    // Distant rolling green hills along top shoreline
    ctx.fillStyle = '#40916C';
    ctx.beginPath();
    ctx.moveTo(0, bankH);
    for (let x = 0; x <= W + 60; x += 60) {
      const hillY = bankH - 14 - Math.abs(Math.sin(x * 0.012)) * 22;
      ctx.quadraticCurveTo(x - 30, hillY - 8, x, hillY);
    }
    ctx.lineTo(W, bankH);
    ctx.closePath();
    ctx.fill();

    // Sandy shoreline strip
    ctx.fillStyle = '#E9D8A6';
    ctx.fillRect(0, bankH - 6, W, 8);

    // Deep sunlit lake water gradient
    const bgGrad = ctx.createLinearGradient(0, bankH, 0, H);
    bgGrad.addColorStop(0, '#1491B5');
    bgGrad.addColorStop(0.5, '#0D7FA5');
    bgGrad.addColorStop(1, '#085E80');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, bankH, W, H - bankH);

    const headerH = bankH;

    // Track horizontal geometry
    const leftNamePad = Math.min(165, Math.max(108, W * 0.16));
    const startX = leftNamePad + 28;
    const finishX = W - 56;
    const trackWidth = Math.max(120, finishX - startX);

    // Animated subtle water ripples across the lake
    ctx.strokeStyle = 'rgba(224, 247, 255, 0.18)';
    ctx.lineWidth = 2;
    for (let y = headerH + 18; y < H; y += 30) {
      ctx.beginPath();
      for (let x = leftNamePad; x < W; x += 26) {
        const wave = Math.sin(x * 0.032 + this.waveTime * 3.4 + y * 0.12) * 3;
        if (x === leftNamePad) ctx.moveTo(x, y + wave);
        else ctx.lineTo(x, y + wave);
      }
      ctx.stroke();
    }

    // 3. Lanes
    const count = Math.max(1, racers.length);
    const trackTop = headerH + 6;
    const trackBottom = H - 8;
    const laneHeight = (trackBottom - trackTop) / count;

    // Left lane-name dock background
    ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
    ctx.fillRect(0, headerH, leftNamePad, H - headerH);

    // Determine current leader during race
    let leaderId = winnerId;
    if (!leaderId && isRacing && racers.length > 1) {
      let topProg = 0.5;
      for (const r of racers) {
        if (r.progress > topProg) {
          topProg = r.progress;
          leaderId = r.id;
        }
      }
    }

    for (let i = 0; i < racers.length; i++) {
      const laneY = trackTop + i * laneHeight;
      const centerY = laneY + laneHeight * 0.5;

      // Alternating lane tint
      if (i % 2 === 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
        ctx.fillRect(leftNamePad, laneY, W - leftNamePad, laneHeight);
      }

      // Highlight winner lane
      if (winnerId && racers[i].id === winnerId) {
        ctx.fillStyle = 'rgba(255, 212, 59, 0.24)';
        ctx.fillRect(0, laneY, W, laneHeight);
      }

      // Floating buoy lane rope divider
      if (i > 0) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(leftNamePad, laneY);
        ctx.lineTo(W, laneY);
        ctx.stroke();

        // Small decorative buoys along rope
        const buoySpacing = 54;
        for (let bx = startX + 18; bx < finishX - 10; bx += buoySpacing) {
          ctx.fillStyle = Math.floor(bx / buoySpacing) % 2 === 0 ? '#FFFFFF' : '#FF922B';
          ctx.beginPath();
          ctx.arc(bx, laneY, Math.min(3.5, Math.max(2, laneHeight * 0.06)), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Left Lane Label (lane number + nickname)
      const fontSize = Math.max(11, Math.min(16, Math.floor(laneHeight * 0.38)));
      ctx.font = `800 ${fontSize}px "Nunito", system-ui, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';

      const laneNum = `${i + 1}`;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.fillText(laneNum, 10, centerY);

      ctx.fillStyle = winnerId === racers[i].id ? '#FFD43B' : '#FFFFFF';
      const maxNameWidth = leftNamePad - 36;
      const displayName = truncateText(ctx, racers[i].nickname, maxNameWidth);
      ctx.fillText(displayName, 30, centerY);
    }

    // 4. Start Line
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(startX, headerH);
    ctx.lineTo(startX, H);
    ctx.stroke();

    // 5. Checkered Finish Line (only revealed once 80% of race duration has elapsed!)
    if (showFinish) {
      const checkSize = 10;
      const finishColW = checkSize * 2;
      const finishDrawX = finishX - checkSize;
      for (let y = headerH; y < H; y += checkSize) {
        const row = Math.floor((y - headerH) / checkSize);
        for (let col = 0; col < 2; col++) {
          ctx.fillStyle = (row + col) % 2 === 0 ? '#FFFFFF' : '#0F172A';
          ctx.fillRect(
            finishDrawX + col * checkSize,
            y,
            checkSize,
            Math.min(checkSize, H - y)
          );
        }
      }
      // Gold trim along finish line
      ctx.strokeStyle = '#FFD43B';
      ctx.lineWidth = 2;
      ctx.strokeRect(finishDrawX, headerH, finishColW, H - headerH);
    }

    // 6. Draw Ducks + Wakes + Splashes
    const duckRadius = Math.max(10, Math.min(24, laneHeight * 0.36));

    for (let i = 0; i < racers.length; i++) {
      const r = racers[i];
      const laneY = trackTop + i * laneHeight;
      const centerY = laneY + laneHeight * 0.5;
      const progressFrac = Math.max(0, Math.min(1, r.progress / FINISH_LINE_PROGRESS));
      const duckX = startX + progressFrac * trackWidth;
      const speedRatio =
        typeof r.speedRatio === 'number'
          ? r.speedRatio
          : Math.min(1, r.speed / RACE_PHYSICS.maxSpeed);

      // Wake trail behind moving duck
      if (speedRatio > 0.05) {
        const wakeLen = duckRadius * (1.2 + speedRatio * 2.6);
        const grad = ctx.createLinearGradient(duckX - wakeLen, centerY, duckX, centerY);
        grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
        grad.addColorStop(1, `rgba(255, 255, 255, ${0.35 + speedRatio * 0.35})`);
        ctx.strokeStyle = grad;
        ctx.lineWidth = Math.max(2, duckRadius * 0.22);
        ctx.beginPath();
        ctx.moveTo(duckX - duckRadius * 0.7, centerY + duckRadius * 0.25);
        ctx.lineTo(duckX - wakeLen, centerY - duckRadius * 0.3);
        ctx.moveTo(duckX - duckRadius * 0.7, centerY + duckRadius * 0.35);
        ctx.lineTo(duckX - wakeLen, centerY + duckRadius * 0.65);
        ctx.stroke();

        // Splash droplets when shaking hard
        if (r.splashIntensity > 0.15) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
          for (let d = 0; d < 3; d++) {
            const ang = Math.sin(this.waveTime * 12 + i + d * 2) * 0.7;
            const dx = duckX - duckRadius * (0.9 + d * 0.35);
            const dy = centerY + Math.cos(this.waveTime * 14 + d) * duckRadius * 0.45 + ang * 4;
            ctx.beginPath();
            ctx.arc(dx, dy, Math.max(1.8, duckRadius * 0.12), 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Draw duck with kicking feet & splash burst
      const bobOffset = Math.sin(r.bobPhase) * Math.min(4.2, duckRadius * 0.18);
      const tilt = Math.sin(r.bobPhase * 0.9) * 0.06 - speedRatio * 0.15;
      drawDuckCanvas(ctx, duckX, centerY, duckRadius, r.duckColor, {
        bobOffset,
        tilt,
        wingFlap: r.wingPhase,
        kickPhase: r.kickPhase || r.wingPhase,
        speedRatio,
        isLeader: leaderId === r.id,
      });
    }

    // Helpful prompt when race is live and nobody has shaken yet
    if (isRacing && racers.length > 0 && racers.every((r) => r.progress < 0.1)) {
      const hint = 'Waiting for players to shake! (On Player tab: shake phone or tap Simulate Shake / Space)';
      ctx.save();
      ctx.font = '700 13px "Nunito", system-ui, sans-serif';
      const textW = ctx.measureText(hint).width;
      const boxW = Math.min(W - 32, textW + 28);
      const boxH = 32;
      const boxX = (W - boxW) / 2;
      const boxY = H - boxH - 14;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.beginPath();
      ctx.rect(boxX, boxY, boxW, boxH);
      ctx.fill();
      ctx.fillStyle = '#FFD43B';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(truncateText(ctx, hint, boxW - 16), W / 2, boxY + boxH / 2);
      ctx.restore();
    }

    // Empty state hint if 0 racers on canvas
    if (racers.length === 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.font = '700 20px "Nunito", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Waiting for ducks to enter the pool...', W / 2, H / 2);
    }

    // 7. Confetti celebration layer
    if (this.confettiActive && this.confetti.length > 0) {
      for (const p of this.confetti) {
        p.x += p.vx * dtSeconds;
        p.y += p.vy * dtSeconds;
        p.rot += p.vRot * dtSeconds;
        if (p.y > H + 20) {
          p.y = -15;
          p.x = Math.random() * W;
        }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
        ctx.restore();
      }
    }
  }
}

function truncateText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let truncated = text;
  while (truncated.length > 1 && ctx.measureText(`${truncated}…`).width > maxWidth) {
    truncated = truncated.slice(0, -1);
  }
  return `${truncated}…`;
}

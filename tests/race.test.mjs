import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DUCK_CATALOG,
  MAX_PLAYERS,
  RACE_PHYSICS,
  ROOM_STATUS,
  WIN_REASON,
} from '../js/config.js';
import { ShakeDetector } from '../js/motion.js';
import {
  createRaceSimulation,
  determineWinner,
  ingestPlayerShakes,
  shouldShowFinishLine,
  stepRaceSimulation,
  validateDurationInput,
  validateDurationSeconds,
} from '../js/race.js';
import { computeFormatBits, computeVersionBits, generateQRCode } from '../js/qr.js';
import {
  buildJoinUrl,
  createHostRoom,
  generateRoomCode,
  getFirstAvailableDuckId,
  getSortedPlayers,
  getTakenDuckIds,
  joinRoomAsPlayer,
  startCountdownAndRace,
  startNewRace,
  transitionToRacing,
} from '../js/room.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Lightweight in-memory store mirroring LocalRealtimeStore/FirebaseRealtimeStore API
 * for deterministic multi-player room lifecycle tests.
 */
function createInMemoryStore() {
  const rooms = new Map();
  let currentUid = 'host_uid';
  let now = 1_700_000_000_000;

  return {
    setUid(uid) {
      currentUid = uid;
    },
    setNow(ts) {
      now = ts;
    },
    getUid: () => currentUid,
    getServerNow: () => now,
    async getRoom(roomId) {
      const r = rooms.get(roomId);
      return r ? JSON.parse(JSON.stringify(r)) : null;
    },
    async createRoom(roomId, roomData) {
      rooms.set(roomId, JSON.parse(JSON.stringify(roomData)));
      return roomData;
    },
    async updateRoom(roomId, patch) {
      const r = rooms.get(roomId);
      if (!r) throw new Error('ROOM_NOT_FOUND');
      rooms.set(roomId, { ...r, ...JSON.parse(JSON.stringify(patch)) });
    },
    async joinRoomTransaction(roomId, playerId, playerData, maxPlayers = MAX_PLAYERS) {
      const room = rooms.get(roomId);
      if (!room) return { ok: false, code: 'ROOM_NOT_FOUND', message: 'Not found' };
      const players = room.players || {};
      const alreadyIn = Boolean(players[playerId]);
      if (room.status !== ROOM_STATUS.WAITING && !alreadyIn) {
        return { ok: false, code: 'RACE_IN_PROGRESS', message: 'In progress' };
      }
      if (!alreadyIn && Object.keys(players).length >= maxPlayers) {
        return { ok: false, code: 'ROOM_FULL', message: 'Full' };
      }
      const duckTaken = Object.entries(players).some(
        ([pid, p]) => pid !== playerId && p.duckColor === playerData.duckColor
      );
      if (duckTaken) {
        return { ok: false, code: 'DUCK_TAKEN', message: 'Duck taken' };
      }
      room.players[playerId] = JSON.parse(JSON.stringify(playerData));
      return { ok: true, room: JSON.parse(JSON.stringify(room)) };
    },
    async resetForNewRace(roomId, newRaceId) {
      const room = rooms.get(roomId);
      room.status = ROOM_STATUS.WAITING;
      room.currentRaceId = newRaceId;
      room.raceStartedAt = null;
      room.raceEndsAt = null;
      room.result = null;
      for (const pid of Object.keys(room.players || {})) {
        room.players[pid].shakePoints = 0;
        room.players[pid].progress = 0;
      }
    },
  };
}

test('Duration validation enforces > 0 and <= 300 seconds', () => {
  assert.equal(validateDurationInput('30', 'seconds').valid, true);
  assert.equal(validateDurationInput('300', 'seconds').valid, true);
  assert.equal(validateDurationInput('1', 'seconds').valid, true);
  assert.equal(validateDurationInput('5', 'minutes').valid, true);
  assert.equal(validateDurationInput('0.5', 'minutes').durationSeconds, 30);

  // Invalid cases
  assert.equal(validateDurationInput('', 'seconds').valid, false);
  assert.equal(validateDurationInput('0', 'seconds').valid, false);
  assert.equal(validateDurationInput('-5', 'seconds').valid, false);
  assert.equal(validateDurationInput('301', 'seconds').valid, false);
  assert.equal(validateDurationInput('5.1', 'minutes').valid, false);
  assert.equal(validateDurationInput('abc', 'seconds').valid, false);
  assert.equal(validateDurationSeconds(NaN).valid, false);
});

test('ShakeDetector detects valid shakes, applies cooldown, and filters steady gravity', () => {
  const detector = new ShakeDetector({
    thresholdLinear: 12,
    thresholdGravityDelta: 13,
    cooldownMs: 150,
    maxShakesPerSecond: 6,
  });

  // Below threshold -> not a shake
  let r = detector.processSample({ acceleration: { x: 2, y: 1, z: 0 }, timestamp: 1000 });
  assert.equal(r.isShake, false);

  // Above threshold -> valid shake
  r = detector.processSample({ acceleration: { x: 15, y: 0, z: 0 }, timestamp: 1100 });
  assert.equal(r.isShake, true);

  // Within cooldown (50ms later) -> ignored
  r = detector.processSample({ acceleration: { x: 18, y: 0, z: 0 }, timestamp: 1150 });
  assert.equal(r.isShake, false);

  // After cooldown -> valid shake
  r = detector.processSample({ acceleration: { x: 16, y: 0, z: 0 }, timestamp: 1260 });
  assert.equal(r.isShake, true);

  // Test gravity-included fallback: steady 9.81 m/s^2 should never trigger shakes
  const gravDetector = new ShakeDetector({ thresholdGravityDelta: 12, cooldownMs: 140 });
  for (let i = 0; i < 10; i++) {
    const res = gravDetector.processSample({
      acceleration: null,
      accelerationIncludingGravity: { x: 0, y: 9.81, z: 0 },
      timestamp: 2000 + i * 20,
    });
    assert.equal(res.isShake, false);
  }
  // Sudden strong spike on top of gravity -> valid shake
  const spike = gravDetector.processSample({
    acceleration: null,
    accelerationIncludingGravity: { x: 22, y: 9.81, z: 0 },
    timestamp: 2300,
  });
  assert.equal(spike.isShake, true);
});

test('Race simulation caps speed, stops immediately on finish line, and locks result', () => {
  const players = [
    { id: 'p1', nickname: 'Alice', duckColor: 'sunny' },
    { id: 'p2', nickname: 'Bob', duckColor: 'coral' },
  ];
  const sim = createRaceSimulation(players);

  // Massive burst should still cap speed at maxSpeed
  ingestPlayerShakes(sim, { p1: { shakePoints: 20 }, p2: { shakePoints: 1 } });
  assert.equal(sim.racerById.get('p1').speed, RACE_PHYSICS.maxSpeed);

  // Advance simulation until Alice crosses finish line well before timer ends
  let now = 1000;
  const raceEndsAt = 60_000;
  let shakesP1 = 20;
  let stepResult = { finished: false, result: null };

  for (let i = 0; i < 400 && !stepResult.finished; i++) {
    if (i % 5 === 0) {
      shakesP1 += 2;
      ingestPlayerShakes(sim, { p1: { shakePoints: shakesP1 }, p2: { shakePoints: 1 } });
    }
    now += 50;
    stepResult = stepRaceSimulation(sim, 0.05, now, raceEndsAt);
  }

  assert.equal(stepResult.finished, true);
  assert.equal(stepResult.result.winnerId, 'p1');
  assert.equal(stepResult.result.winnerName, 'Alice');
  assert.equal(stepResult.result.reason, WIN_REASON.FINISH_LINE);

  // Further shakes after finish must be ignored and result stays locked
  ingestPlayerShakes(sim, { p1: { shakePoints: shakesP1 }, p2: { shakePoints: 999 } });
  const afterStep = stepRaceSimulation(sim, 0.1, now + 100, raceEndsAt);
  assert.equal(afterStep.result.winnerId, 'p1');
});

test('Duration-paced race spans the full configured duration even under nonstop shaking', () => {
  const players = [
    { id: 'p1', nickname: 'TurboDuck', duckColor: 'sunny' },
    { id: 'p2', nickname: 'ChillDuck', duckColor: 'coral' },
  ];
  const durationSec = 30;
  const sim = createRaceSimulation(players, { durationSeconds: durationSec });
  const startMs = 10_000;
  const endMs = startMs + durationSec * 1000;

  let now = startMs;
  let shakes = 0;
  let res = { finished: false, result: null };

  // Simulate nonstop rapid shaking (5 shakes/sec) for 29 seconds: must NOT finish early
  for (let i = 0; i < 290; i++) {
    if (i % 2 === 0) {
      shakes += 1;
      ingestPlayerShakes(
        sim,
        { p1: { shakePoints: shakes }, p2: { shakePoints: 10 } },
        () => 0.2
      );
    }
    now += 100;
    res = stepRaceSimulation(sim, 0.1, now, endMs);
    assert.equal(res.finished, false, `Should still be racing at ${(now - startMs) / 1000}s`);
  }

  // Visual speedRatio is at full throttle during nonstop sprint
  assert.ok(sim.racerById.get('p1').speedRatio > 0.8);

  // At 30s timer expiry, race finishes and TurboDuck wins
  now = endMs;
  res = stepRaceSimulation(sim, 0.1, now, endMs);
  assert.equal(res.finished, true);
  assert.equal(res.result.winnerId, 'p1');
  assert.equal(res.result.reason, WIN_REASON.TIME_LIMIT);
});

test('Auto-swim advances ducks with 0 shakes, shaking gives probabilistic boost, and finish line reveals at 80%', () => {
  // Finish line reveal threshold
  assert.equal(shouldShowFinishLine(0), false);
  assert.equal(shouldShowFinishLine(0.5), false);
  assert.equal(shouldShowFinishLine(0.79), false);
  assert.equal(shouldShowFinishLine(0.8), true);
  assert.equal(shouldShowFinishLine(1.0), true);

  const players = [
    { id: 'auto', nickname: 'AutoDuck', duckColor: 'sunny' },
    { id: 'lucky', nickname: 'LuckyShake', duckColor: 'coral' },
    { id: 'unlucky', nickname: 'NormalShake', duckColor: 'sky' },
  ];
  const sim = createRaceSimulation(players, { durationSeconds: 30 });

  // Lucky rng (< 0.45) procs extra speed burst vs unlucky rng (>= 0.45)
  ingestPlayerShakes(sim, { lucky: { shakePoints: 2 } }, () => 0.1);
  ingestPlayerShakes(sim, { unlucky: { shakePoints: 2 } }, () => 0.9);

  const speedAuto = sim.racerById.get('auto').speed;
  const speedUnlucky = sim.racerById.get('unlucky').speed;
  const speedLucky = sim.racerById.get('lucky').speed;

  assert.ok(speedAuto > 0, 'Cruising duck should auto-swim even with 0 shakes');
  assert.ok(speedUnlucky > speedAuto, 'Shake gives small nudge even without lucky proc');
  assert.ok(speedLucky > speedUnlucky, 'Lucky shake proc gives noticeably faster burst');

  // Step 5 seconds: even 0-shake duck advances smoothly down the track
  let now = 1000;
  for (let i = 0; i < 50; i++) {
    now += 100;
    stepRaceSimulation(sim, 0.1, now, 31_000);
  }
  assert.ok(sim.racerById.get('auto').progress > 8, 'Auto-swim duck should make steady progress');
  assert.ok(sim.racerById.get('lucky').progress > sim.racerById.get('auto').progress);
});

test('Winner rules on time limit: greatest progress, then shakePoints, then random tie-break', () => {
  // Greatest progress wins
  const w1 = determineWinner(
    [
      { id: 'p1', nickname: 'A', duckColor: 'sunny', progress: 42.5, shakePoints: 10 },
      { id: 'p2', nickname: 'B', duckColor: 'coral', progress: 68.2, shakePoints: 8 },
    ],
    WIN_REASON.TIME_LIMIT
  );
  assert.equal(w1.winnerId, 'p2');
  assert.equal(w1.reason, WIN_REASON.TIME_LIMIT);

  // Tied progress -> higher shakePoints wins
  const w2 = determineWinner(
    [
      { id: 'p1', nickname: 'A', duckColor: 'sunny', progress: 50, shakePoints: 12 },
      { id: 'p2', nickname: 'B', duckColor: 'coral', progress: 50, shakePoints: 19 },
    ],
    WIN_REASON.TIME_LIMIT
  );
  assert.equal(w2.winnerId, 'p2');

  // Tied progress AND shakePoints -> deterministic rng chooses among tied leaders
  const tied = [
    { id: 'p1', nickname: 'A', duckColor: 'sunny', progress: 50, shakePoints: 15 },
    { id: 'p2', nickname: 'B', duckColor: 'coral', progress: 50, shakePoints: 15 },
  ];
  assert.equal(determineWinner(tied, WIN_REASON.TIME_LIMIT, () => 0.1).winnerId, 'p1');
  assert.equal(determineWinner(tied, WIN_REASON.TIME_LIMIT, () => 0.9).winnerId, 'p2');
});

test('Room flow enforces 20-player limit, unique duck selection, and New Race reset', async () => {
  const store = createInMemoryStore();
  const { roomId } = await createHostRoom(store);
  assert.equal(roomId.length, 6);
  assert.ok(buildJoinUrl(roomId, 'https://example.github.io/duck-race/').includes(`room=${roomId}`));

  // Add 20 distinct players with 20 distinct ducks
  for (let i = 0; i < MAX_PLAYERS; i++) {
    store.setUid(`player_${i}`);
    store.setNow(1_700_000_000_000 + i * 10);
    const join = await joinRoomAsPlayer(store, roomId, `Duck ${i + 1}`, DUCK_CATALOG[i].id);
    assert.equal(join.ok, true, `Player ${i + 1} should join`);
  }

  const fullRoom = await store.getRoom(roomId);
  assert.equal(getSortedPlayers(fullRoom).length, 20);
  assert.equal(getTakenDuckIds(fullRoom).size, 20);
  assert.equal(getFirstAvailableDuckId(fullRoom), null);

  // 21st player must be rejected
  store.setUid('player_21');
  const rejected = await joinRoomAsPlayer(store, roomId, 'Extra Duck', DUCK_CATALOG[0].id);
  assert.equal(rejected.ok, false);
  assert.equal(rejected.code, 'ROOM_FULL');

  // Host starts countdown & race with valid duration
  store.setUid('host_uid');
  await assert.rejects(() => startCountdownAndRace(store, roomId, 301));
  await assert.rejects(() => startCountdownAndRace(store, roomId, 0));
  await startCountdownAndRace(store, roomId, 45);
  await transitionToRacing(store, roomId);

  const racingRoom = await store.getRoom(roomId);
  assert.equal(racingRoom.status, ROOM_STATUS.RACING);

  // New Race keeps all 20 players and resets scores/status
  const nextRaceId = await startNewRace(store, roomId, racingRoom.currentRaceId);
  assert.equal(nextRaceId, 2);
  const resetRoom = await store.getRoom(roomId);
  assert.equal(resetRoom.status, ROOM_STATUS.WAITING);
  assert.equal(resetRoom.result, null);
  assert.equal(Object.keys(resetRoom.players).length, 20);
  assert.equal(resetRoom.players.player_0.shakePoints, 0);
  assert.equal(resetRoom.players.player_0.progress, 0);
});

test('QR code generator produces valid ISO/IEC 18004 matrix structure', () => {
  assert.equal(computeFormatBits(0), 0x5412);
  assert.equal(computeVersionBits(7), 0x07c94);

  const url = 'https://example.github.io/duck-race/?room=DUCK7A';
  const qr = generateQRCode(url);
  assert.ok(qr.version >= 2 && qr.version <= 10);
  assert.equal(qr.size, qr.version * 4 + 17);
  assert.equal(qr.modules.length, qr.size);

  // Top-left finder pattern border check (7x7 outer ring is dark)
  for (let i = 0; i < 7; i++) {
    assert.equal(qr.modules[0][i], 1);
    assert.equal(qr.modules[6][i], 1);
    assert.equal(qr.modules[i][0], 1);
    assert.equal(qr.modules[i][6], 1);
  }
  // Dark module at (size - 8, 8)
  assert.equal(qr.modules[qr.size - 8][8], 1);
  // Timing pattern alternation along row 6
  assert.equal(qr.modules[6][8], 1);
  assert.equal(qr.modules[6][9], 0);
  assert.equal(qr.modules[6][10], 1);
});

test('Firebase database.rules.json is valid JSON and denies unrestricted public writes', () => {
  const rulesPath = path.resolve(__dirname, '../database.rules.json');
  const raw = fs.readFileSync(rulesPath, 'utf8');
  const parsed = JSON.parse(raw);
  assert.equal(parsed.rules['.read'], false);
  assert.equal(parsed.rules['.write'], false);
  assert.equal(parsed.rules.rooms['.read'], false);
  assert.equal(parsed.rules.rooms['.write'], false);
  assert.ok(parsed.rules.rooms.$roomId['.write'].includes('auth != null'));
  assert.ok(parsed.rules.rooms.$roomId.durationSeconds['.validate'].includes('<= 300'));
  assert.ok(generateRoomCode().length === 6);
});

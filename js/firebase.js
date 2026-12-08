/**
 * Realtime Data Layer for Duck Race – Shake to Win
 *
 * Supports two seamless modes:
 * 1. Firebase Realtime Database + Anonymous Auth (production, multi-device over internet)
 *    when FIREBASE_CONFIG in js/config.js has valid credentials.
 * 2. Local Demo Backend (BroadcastChannel + localStorage) when Firebase is not configured,
 *    allowing instant multi-tab Host + Player testing in a single browser.
 */

import {
  FIREBASE_CONFIG,
  MAX_PLAYERS,
  ROOM_STATUS,
  isFirebaseConfigured,
} from './config.js';

const LOCAL_STORAGE_KEY = 'duck_race_rooms_v1';
const LOCAL_SHAKES_PREFIX = 'duck_race_shakes_v1:';
const LOCAL_CHANNEL_NAME = 'duck_race_sync_v1';
const LOCAL_UID_KEY = 'duck_race_tab_uid';

function generateLocalUid() {
  if (typeof sessionStorage !== 'undefined') {
    const existing = sessionStorage.getItem(LOCAL_UID_KEY);
    if (existing) return existing;
  }
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const uid = `local_${randomPart}`;
  if (typeof sessionStorage !== 'undefined') {
    sessionStorage.setItem(LOCAL_UID_KEY, uid);
  }
  return uid;
}

function deepClone(obj) {
  if (obj === undefined || obj === null) return null;
  return JSON.parse(JSON.stringify(obj));
}

/**
 * Local multi-tab backend using localStorage + BroadcastChannel.
 */
class LocalRealtimeStore {
  constructor() {
    this.mode = 'local';
    this.uid = generateLocalUid();
    this.listeners = new Map(); // roomId -> Set<callback>
    this.channel =
      typeof BroadcastChannel !== 'undefined'
        ? new BroadcastChannel(LOCAL_CHANNEL_NAME)
        : null;

    if (this.channel) {
      this.channel.onmessage = (event) => {
        const roomId = event?.data?.roomId;
        if (roomId) this._notifyRoom(roomId);
      };
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (event) => {
        if (
          event.key === LOCAL_STORAGE_KEY ||
          (event.key && event.key.startsWith(LOCAL_SHAKES_PREFIX))
        ) {
          for (const roomId of this.listeners.keys()) {
            this._notifyRoom(roomId);
          }
        }
      });
    }
  }

  _shakeKey(roomId, playerId) {
    return `${LOCAL_SHAKES_PREFIX}${roomId}:${playerId}`;
  }

  _readPlayerShakes(roomId, playerId, raceId) {
    try {
      const raw = localStorage.getItem(this._shakeKey(roomId, playerId));
      if (!raw) return 0;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.raceId === raceId) {
        return Math.max(0, Number(parsed.shakePoints) || 0);
      }
      return 0;
    } catch {
      return 0;
    }
  }

  _writePlayerShakes(roomId, playerId, raceId, shakePoints) {
    localStorage.setItem(
      this._shakeKey(roomId, playerId),
      JSON.stringify({ raceId, shakePoints, ts: Date.now() })
    );
  }

  _clearRoomShakes(roomId, players) {
    for (const pid of Object.keys(players || {})) {
      try {
        localStorage.removeItem(this._shakeKey(roomId, pid));
      } catch {
        // Ignore storage errors
      }
    }
  }

  _mergeLiveShakes(roomId, room) {
    if (!room || !room.players) return room;
    const raceId = room.currentRaceId || 1;
    for (const [pid, player] of Object.entries(room.players)) {
      if (!player) continue;
      const dedicatedShakes = this._readPlayerShakes(roomId, pid, raceId);
      player.shakePoints = Math.max(Number(player.shakePoints) || 0, dedicatedShakes);
    }
    return room;
  }

  async init() {
    return this;
  }

  getMode() {
    return this.mode;
  }

  getUid() {
    return this.uid;
  }

  getServerNow() {
    return Date.now();
  }

  _readAll() {
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  _writeAll(allRooms, changedRoomId) {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(allRooms));
    if (changedRoomId) {
      this._notifyRoom(changedRoomId);
      if (this.channel) {
        this.channel.postMessage({ roomId: changedRoomId, ts: Date.now() });
      }
    }
  }

  _notifyRoom(roomId) {
    const callbacks = this.listeners.get(roomId);
    if (!callbacks || callbacks.size === 0) return;
    const rooms = this._readAll();
    const rawRoom = rooms[roomId] ? deepClone(rooms[roomId]) : null;
    const snapshot = rawRoom ? this._mergeLiveShakes(roomId, rawRoom) : null;
    for (const cb of callbacks) {
      try {
        cb(snapshot);
      } catch (err) {
        console.error('Room listener error:', err);
      }
    }
  }

  async getRoom(roomId) {
    const rooms = this._readAll();
    const rawRoom = rooms[roomId] ? deepClone(rooms[roomId]) : null;
    return rawRoom ? this._mergeLiveShakes(roomId, rawRoom) : null;
  }

  getRoomSync(roomId) {
    const rooms = this._readAll();
    const rawRoom = rooms[roomId] ? deepClone(rooms[roomId]) : null;
    return rawRoom ? this._mergeLiveShakes(roomId, rawRoom) : null;
  }

  async createRoom(roomId, roomData) {
    const rooms = this._readAll();
    if (rooms[roomId]) {
      throw new Error('ROOM_EXISTS');
    }
    rooms[roomId] = deepClone(roomData);
    this._writeAll(rooms, roomId);
    return deepClone(rooms[roomId]);
  }

  async updateRoom(roomId, patch) {
    const rooms = this._readAll();
    if (!rooms[roomId]) throw new Error('ROOM_NOT_FOUND');
    rooms[roomId] = { ...rooms[roomId], ...deepClone(patch), updatedAt: this.getServerNow() };
    this._writeAll(rooms, roomId);
  }

  async deleteRoom(roomId) {
    const rooms = this._readAll();
    if (rooms[roomId]) {
      this._clearRoomShakes(roomId, rooms[roomId].players);
    }
    delete rooms[roomId];
    this._writeAll(rooms, roomId);
  }

  subscribeRoom(roomId, callback) {
    if (!this.listeners.has(roomId)) {
      this.listeners.set(roomId, new Set());
    }
    this.listeners.get(roomId).add(callback);
    // Emit initial snapshot asynchronously to match Firebase behavior
    Promise.resolve().then(() => this._notifyRoom(roomId));

    return () => {
      const set = this.listeners.get(roomId);
      if (set) {
        set.delete(callback);
        if (set.size === 0) this.listeners.delete(roomId);
      }
    };
  }

  async joinRoomTransaction(roomId, playerId, playerData, maxPlayers = MAX_PLAYERS) {
    const rooms = this._readAll();
    const room = rooms[roomId];
    if (!room) {
      return { ok: false, code: 'ROOM_NOT_FOUND', message: 'Room not found. Please check the Room ID.' };
    }
    // If user duplicated the Host tab, assign this tab a fresh player UID
    let effectivePlayerId = playerId;
    if (room.hostId === effectivePlayerId) {
      effectivePlayerId = `local_p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      this.uid = effectivePlayerId;
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(LOCAL_UID_KEY, effectivePlayerId);
      }
    }
    const players = room.players || {};
    const alreadyInRoom = Boolean(players[effectivePlayerId]);

    if (room.status !== ROOM_STATUS.WAITING && !alreadyInRoom) {
      return { ok: false, code: 'RACE_IN_PROGRESS', message: 'A race is already underway. Wait for the next round!' };
    }

    const currentCount = Object.keys(players).length;
    if (!alreadyInRoom && currentCount >= maxPlayers) {
      return { ok: false, code: 'ROOM_FULL', message: `This room is full (${maxPlayers}/${maxPlayers} players).` };
    }

    const duckTakenByOther = Object.entries(players).some(
      ([pid, p]) => pid !== effectivePlayerId && p && p.duckColor === playerData.duckColor
    );
    if (duckTakenByOther) {
      return { ok: false, code: 'DUCK_TAKEN', message: 'That duck was just picked by another player. Choose another!' };
    }

    room.players = {
      ...players,
      [effectivePlayerId]: deepClone(playerData),
    };
    room.updatedAt = this.getServerNow();
    rooms[roomId] = room;
    this._writeAll(rooms, roomId);
    return { ok: true, playerId: effectivePlayerId, room: deepClone(room) };
  }

  async updatePlayer(roomId, playerId, patch) {
    const rooms = this._readAll();
    const room = rooms[roomId];
    if (!room || !room.players || !room.players[playerId]) return;

    // Write shakePoints to its own dedicated key so Host progress writes
    // can never clobber player shakes across browser tabs/processes.
    if (typeof patch.shakePoints === 'number') {
      this._writePlayerShakes(roomId, playerId, room.currentRaceId || 1, patch.shakePoints);
      const otherKeys = Object.keys(patch).filter((k) => k !== 'shakePoints');
      if (otherKeys.length === 0) {
        this._notifyRoom(roomId);
        if (this.channel) {
          this.channel.postMessage({ roomId, ts: Date.now() });
        }
        return;
      }
    }

    room.players[playerId] = { ...room.players[playerId], ...deepClone(patch) };
    room.updatedAt = this.getServerNow();
    this._writeAll(rooms, roomId);
  }

  async updatePlayersProgress(roomId, progressMap) {
    const rooms = this._readAll();
    const room = rooms[roomId];
    if (!room || !room.players) return;
    for (const [playerId, progress] of Object.entries(progressMap)) {
      if (room.players[playerId]) {
        room.players[playerId].progress = progress;
      }
    }
    this._writeAll(rooms, roomId);
  }

  async publishResult(roomId, resultData, progressMap = null) {
    const rooms = this._readAll();
    const room = rooms[roomId];
    if (!room) return false;
    // Lock result: never overwrite once finished
    if (room.status === ROOM_STATUS.FINISHED && room.result) {
      return false;
    }
    if (progressMap && room.players) {
      for (const [playerId, progress] of Object.entries(progressMap)) {
        if (room.players[playerId]) {
          room.players[playerId].progress = progress;
        }
      }
    }
    room.status = ROOM_STATUS.FINISHED;
    room.result = deepClone(resultData);
    room.updatedAt = this.getServerNow();
    this._writeAll(rooms, roomId);
    return true;
  }

  async resetForNewRace(roomId, newRaceId) {
    const rooms = this._readAll();
    const room = rooms[roomId];
    if (!room) throw new Error('ROOM_NOT_FOUND');
    this._clearRoomShakes(roomId, room.players);
    room.status = ROOM_STATUS.WAITING;
    room.currentRaceId = newRaceId;
    room.raceStartedAt = null;
    room.raceEndsAt = null;
    room.result = null;
    if (room.players) {
      for (const pid of Object.keys(room.players)) {
        room.players[pid].shakePoints = 0;
        room.players[pid].progress = 0;
      }
    }
    room.updatedAt = this.getServerNow();
    this._writeAll(rooms, roomId);
  }

  async removePlayer(roomId, playerId) {
    const rooms = this._readAll();
    const room = rooms[roomId];
    if (!room || !room.players || !room.players[playerId]) return;
    delete room.players[playerId];
    room.updatedAt = this.getServerNow();
    this._writeAll(rooms, roomId);
  }
}

/**
 * Production Firebase Realtime Database + Anonymous Auth store.
 */
class FirebaseRealtimeStore {
  constructor(firebaseConfig) {
    this.mode = 'firebase';
    this.config = firebaseConfig;
    this.uid = null;
    this.serverOffsetMs = 0;
    this.db = null;
    this.auth = null;
    this.sdk = null;
  }

  async init() {
    const FIREBASE_VERSION = '10.14.1';
    const [appMod, authMod, dbMod] = await Promise.all([
      import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-app.js`),
      import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-auth.js`),
      import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-database.js`),
    ]);

    this.sdk = { ...appMod, ...authMod, ...dbMod };
    const app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(this.config);
    this.auth = authMod.getAuth(app);
    this.db = dbMod.getDatabase(app);

    const cred = await authMod.signInAnonymously(this.auth);
    this.uid = cred.user.uid;

    // Synchronize local clock with Firebase server time
    const offsetRef = dbMod.ref(this.db, '.info/serverTimeOffset');
    dbMod.onValue(offsetRef, (snap) => {
      const val = snap.val();
      if (typeof val === 'number' && Number.isFinite(val)) {
        this.serverOffsetMs = val;
      }
    });

    return this;
  }

  getMode() {
    return this.mode;
  }

  getUid() {
    return this.uid;
  }

  getServerNow() {
    return Date.now() + this.serverOffsetMs;
  }

  _roomRef(roomId, subpath = '') {
    const path = subpath ? `rooms/${roomId}/${subpath}` : `rooms/${roomId}`;
    return this.sdk.ref(this.db, path);
  }

  async getRoom(roomId) {
    const snap = await this.sdk.get(this._roomRef(roomId));
    return snap.exists() ? snap.val() : null;
  }

  async createRoom(roomId, roomData) {
    const payload = {
      ...roomData,
      createdAt: this.sdk.serverTimestamp(),
      updatedAt: this.sdk.serverTimestamp(),
    };
    await this.sdk.set(this._roomRef(roomId), payload);
    return roomData;
  }

  async updateRoom(roomId, patch) {
    await this.sdk.update(this._roomRef(roomId), {
      ...patch,
      updatedAt: this.sdk.serverTimestamp(),
    });
  }

  async deleteRoom(roomId) {
    await this.sdk.remove(this._roomRef(roomId));
  }

  subscribeRoom(roomId, callback) {
    const r = this._roomRef(roomId);
    return this.sdk.onValue(r, (snap) => {
      callback(snap.exists() ? snap.val() : null);
    });
  }

  async joinRoomTransaction(roomId, playerId, playerData, maxPlayers = MAX_PLAYERS) {
    // First verify room exists and status is WAITING
    const room = await this.getRoom(roomId);
    if (!room) {
      return { ok: false, code: 'ROOM_NOT_FOUND', message: 'Room not found. Please check the Room ID.' };
    }
    const existingPlayers = room.players || {};
    const alreadyIn = Boolean(existingPlayers[playerId]);

    if (room.status !== ROOM_STATUS.WAITING && !alreadyIn) {
      return { ok: false, code: 'RACE_IN_PROGRESS', message: 'A race is already underway. Wait for the next round!' };
    }
    if (!alreadyIn && Object.keys(existingPlayers).length >= maxPlayers) {
      return { ok: false, code: 'ROOM_FULL', message: `This room is full (${maxPlayers}/${maxPlayers} players).` };
    }
    const taken = Object.entries(existingPlayers).some(
      ([pid, p]) => pid !== playerId && p && p.duckColor === playerData.duckColor
    );
    if (taken) {
      return { ok: false, code: 'DUCK_TAKEN', message: 'That duck was just picked by another player. Choose another!' };
    }

    // Write under players/{playerId} so per-player Firebase Security Rules stay strict
    const playerRef = this._roomRef(roomId, `players/${playerId}`);
    await this.sdk.set(playerRef, {
      ...playerData,
      joinedAt: this.sdk.serverTimestamp(),
    });

    // Post-write conflict verification (handles simultaneous duck picks or 21st player race)
    const after = await this.getRoom(roomId);
    const playersAfter = (after && after.players) || {};
    const sorted = Object.entries(playersAfter).sort(
      (a, b) => (a[1]?.joinedAt || 0) - (b[1]?.joinedAt || 0)
    );
    const myIndex = sorted.findIndex(([pid]) => pid === playerId);
    if (myIndex >= maxPlayers) {
      await this.sdk.remove(playerRef);
      return { ok: false, code: 'ROOM_FULL', message: `This room is full (${maxPlayers}/${maxPlayers} players).` };
    }
    const earlierSameDuck = sorted
      .slice(0, myIndex)
      .some(([, p]) => p && p.duckColor === playerData.duckColor);
    if (earlierSameDuck) {
      await this.sdk.remove(playerRef);
      return { ok: false, code: 'DUCK_TAKEN', message: 'That duck was just claimed. Please pick another duck!' };
    }

    return { ok: true, room: after };
  }

  async updatePlayer(roomId, playerId, patch) {
    await this.sdk.update(this._roomRef(roomId, `players/${playerId}`), patch);
  }

  async updatePlayersProgress(roomId, progressMap) {
    const updates = {};
    for (const [playerId, progress] of Object.entries(progressMap)) {
      updates[`players/${playerId}/progress`] = progress;
    }
    if (Object.keys(updates).length > 0) {
      await this.sdk.update(this._roomRef(roomId), updates);
    }
  }

  async publishResult(roomId, resultData, progressMap = null) {
    // Only write result if not already finished
    const current = await this.getRoom(roomId);
    if (!current || (current.status === ROOM_STATUS.FINISHED && current.result)) {
      return false;
    }
    const updates = {
      status: ROOM_STATUS.FINISHED,
      result: resultData,
      updatedAt: this.sdk.serverTimestamp(),
    };
    if (progressMap && current.players) {
      for (const [playerId, progress] of Object.entries(progressMap)) {
        if (current.players[playerId]) {
          updates[`players/${playerId}/progress`] = progress;
        }
      }
    }
    await this.sdk.update(this._roomRef(roomId), updates);
    return true;
  }

  async resetForNewRace(roomId, newRaceId) {
    const room = await this.getRoom(roomId);
    if (!room) throw new Error('ROOM_NOT_FOUND');
    const updates = {
      status: ROOM_STATUS.WAITING,
      currentRaceId: newRaceId,
      raceStartedAt: null,
      raceEndsAt: null,
      result: null,
      updatedAt: this.sdk.serverTimestamp(),
    };
    if (room.players) {
      for (const pid of Object.keys(room.players)) {
        updates[`players/${pid}/shakePoints`] = 0;
        updates[`players/${pid}/progress`] = 0;
      }
    }
    await this.sdk.update(this._roomRef(roomId), updates);
  }

  async removePlayer(roomId, playerId) {
    await this.sdk.remove(this._roomRef(roomId, `players/${playerId}`));
  }
}

let activeStorePromise = null;

export async function getRealtimeStore(options = {}) {
  if (activeStorePromise) return activeStorePromise;

  const forceLocal =
    options.forceLocal ||
    (typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('mode') === 'local');

  activeStorePromise = (async () => {
    if (!forceLocal && isFirebaseConfigured(FIREBASE_CONFIG)) {
      try {
        const fbStore = new FirebaseRealtimeStore(FIREBASE_CONFIG);
        await fbStore.init();
        return fbStore;
      } catch (err) {
        console.warn('Firebase initialization failed, falling back to Local Demo Mode:', err);
      }
    }
    const localStore = new LocalRealtimeStore();
    await localStore.init();
    return localStore;
  })();

  return activeStorePromise;
}

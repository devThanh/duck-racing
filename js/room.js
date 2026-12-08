/**
 * Room Management Helpers & Actions
 * Handles Room ID creation, join URL building, duck availability,
 * 20-player cap enforcement, and Host race lifecycle transitions.
 */

import {
  COUNTDOWN_SECONDS,
  DEFAULT_DURATION_SECONDS,
  DUCK_CATALOG,
  MAX_NICKNAME_LENGTH,
  MAX_PLAYERS,
  ROOM_CODE_LENGTH,
  ROOM_STATUS,
} from './config.js';
import { validateDurationSeconds } from './race.js';

// Avoid ambiguous characters (0/O, 1/I/L) for easy typing from a projector
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function generateRoomCode(length = ROOM_CODE_LENGTH, rng = Math.random) {
  let code = '';
  for (let i = 0; i < length; i++) {
    const idx = Math.floor(rng() * ROOM_CODE_ALPHABET.length);
    code += ROOM_CODE_ALPHABET[idx];
  }
  return code;
}

export function normalizeRoomCode(raw) {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, ROOM_CODE_LENGTH);
}

export function sanitizeNickname(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_NICKNAME_LENGTH);
}

export function buildJoinUrl(roomId, currentHref) {
  const base =
    currentHref ||
    (typeof window !== 'undefined' ? window.location.href : 'https://example.com/');
  const url = new URL(base);
  url.searchParams.set('room', roomId);
  url.hash = '';
  return url.toString();
}

export function getSortedPlayers(room) {
  if (!room || !room.players) return [];
  return Object.entries(room.players)
    .filter(([, p]) => Boolean(p))
    .map(([id, p]) => ({
      id,
      nickname: p.nickname || 'Duck',
      duckColor: p.duckColor || DUCK_CATALOG[0].id,
      shakePoints: Number(p.shakePoints) || 0,
      progress: Number(p.progress) || 0,
      joinedAt: Number(p.joinedAt) || 0,
      motionReady: Boolean(p.motionReady),
    }))
    .sort((a, b) => a.joinedAt - b.joinedAt || a.id.localeCompare(b.id));
}

export function getTakenDuckIds(room, excludePlayerId = null) {
  const taken = new Set();
  if (!room || !room.players) return taken;
  for (const [pid, player] of Object.entries(room.players)) {
    if (pid !== excludePlayerId && player && player.duckColor) {
      taken.add(player.duckColor);
    }
  }
  return taken;
}

export function getFirstAvailableDuckId(room, excludePlayerId = null) {
  const taken = getTakenDuckIds(room, excludePlayerId);
  const available = DUCK_CATALOG.find((d) => !taken.has(d.id));
  return available ? available.id : null;
}

export async function createHostRoom(store) {
  const hostId = store.getUid();
  for (let attempt = 0; attempt < 8; attempt++) {
    const roomId = generateRoomCode();
    const existing = await store.getRoom(roomId);
    if (existing) continue;

    const now = store.getServerNow();
    const roomData = {
      hostId,
      status: ROOM_STATUS.WAITING,
      maxPlayers: MAX_PLAYERS,
      durationSeconds: DEFAULT_DURATION_SECONDS,
      raceStartedAt: null,
      raceEndsAt: null,
      currentRaceId: 1,
      players: {},
      result: null,
      createdAt: now,
      updatedAt: now,
    };

    await store.createRoom(roomId, roomData);
    return { roomId, room: roomData };
  }
  throw new Error('Could not generate a unique room code. Please try again.');
}

export async function startCountdownAndRace(store, roomId, durationSeconds) {
  const validation = validateDurationSeconds(durationSeconds);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const now = store.getServerNow();
  const raceStartedAt = now + COUNTDOWN_SECONDS * 1000;
  const raceEndsAt = raceStartedAt + Math.round(validation.durationSeconds * 1000);

  await store.updateRoom(roomId, {
    status: ROOM_STATUS.COUNTDOWN,
    durationSeconds: validation.durationSeconds,
    raceStartedAt,
    raceEndsAt,
    result: null,
  });

  return {
    durationSeconds: validation.durationSeconds,
    raceStartedAt,
    raceEndsAt,
  };
}

export async function transitionToRacing(store, roomId) {
  await store.updateRoom(roomId, {
    status: ROOM_STATUS.RACING,
  });
}

export async function startNewRace(store, roomId, currentRaceId = 1) {
  const nextRaceId = (Number(currentRaceId) || 1) + 1;
  await store.resetForNewRace(roomId, nextRaceId);
  return nextRaceId;
}

export async function joinRoomAsPlayer(store, rawRoomId, rawNickname, duckColor) {
  const roomId = normalizeRoomCode(rawRoomId);
  if (roomId.length < 4) {
    return { ok: false, code: 'INVALID_ROOM_ID', message: 'Please enter a valid Room ID.' };
  }

  const nickname = sanitizeNickname(rawNickname);
  if (!nickname) {
    return { ok: false, code: 'INVALID_NICKNAME', message: 'Please enter a nickname.' };
  }

  const validDuck = DUCK_CATALOG.some((d) => d.id === duckColor);
  if (!validDuck) {
    return { ok: false, code: 'INVALID_DUCK', message: 'Please select an available duck.' };
  }

  const playerId = store.getUid();
  const playerData = {
    nickname,
    duckColor,
    shakePoints: 0,
    progress: 0,
    joinedAt: store.getServerNow(),
    motionReady: false,
  };

  const res = await store.joinRoomTransaction(roomId, playerId, playerData, MAX_PLAYERS);
  if (!res.ok) return res;

  return {
    ok: true,
    roomId,
    playerId: res.playerId || playerId,
    player: playerData,
    room: res.room,
  };
}

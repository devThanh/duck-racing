/**
 * Duck Race – Shake to Win
 * Central configuration, gameplay constants, duck catalog, and Firebase setup.
 */

export const MAX_PLAYERS = 20;
export const MIN_DURATION_SECONDS = 1;
export const MAX_DURATION_SECONDS = 300;
export const DEFAULT_DURATION_SECONDS = 30;
export const COUNTDOWN_SECONDS = 3;
export const ROOM_CODE_LENGTH = 6;
export const FINISH_LINE_PROGRESS = 100;
export const MAX_NICKNAME_LENGTH = 16;

export const ROOM_STATUS = Object.freeze({
  WAITING: 'WAITING',
  COUNTDOWN: 'COUNTDOWN',
  RACING: 'RACING',
  FINISHED: 'FINISHED',
});

export const WIN_REASON = Object.freeze({
  FINISH_LINE: 'FINISH_LINE',
  TIME_LIMIT: 'TIME_LIMIT',
});

export const SHAKE_CONFIG = Object.freeze({
  thresholdLinear: 10.5,        // m/s^2 when DeviceMotion.acceleration is available
  thresholdGravityDelta: 12.5,  // m/s^2 after high-pass filter on accelerationIncludingGravity
  gravityFilterAlpha: 0.8,      // Low-pass coefficient for gravity estimation
  cooldownMs: 100,              // Snappy cooldown so rapid shaking feels responsive
  syncIntervalMs: 90,           // Fast compact updates to Firebase / local store
  maxShakesPerSecond: 10,       // Generous ceiling for energetic human shaking
  sensorProbeTimeoutMs: 1600,   // Detect desktop/unsupported devices emitting no motion samples
});

export const RACE_PHYSICS = Object.freeze({
  impulsePerShake: 7.8,         // Surge per valid shake (when not duration-scaled)
  maxSpeed: 19.5,               // Max top sprint speed (prevents runaway speed)
  dragPerSecond: 4.2,           // Smooth deceleration back toward cruise speed
  baseCruiseSpeed: 0,           // Overridden dynamically when durationSeconds is configured
  shakeBoostChance: 0.45,       // 45% chance per shake to trigger an extra lucky speed burst
  finishRevealRatio: 0.8,       // Reveal finish line only after 80% of race duration has elapsed
  progressSyncIntervalMs: 250,  // Host writes compact progress snapshots
  maxShakeDeltaPerTick: 12,     // Safety cap on burst delta per simulation step
});

/**
 * 20 distinct, high-contrast rubber ducks for up to 20 players.
 * All vector artwork is rendered procedurally in Canvas/SVG (original assets, MIT license).
 */
export const DUCK_CATALOG = Object.freeze([
  { id: 'sunny',     name: 'Sunny',     body: '#FFD43B', wing: '#F59F00', beak: '#FF6B00', accent: '#FFF3BF', hat: 'none' },
  { id: 'coral',     name: 'Coral',     body: '#FF6B6B', wing: '#E03131', beak: '#FFB703', accent: '#FFE3E3', hat: 'bow' },
  { id: 'sky',       name: 'Sky',       body: '#4DABF7', wing: '#1C7ED6', beak: '#FF922B', accent: '#D0EBFF', hat: 'cap' },
  { id: 'mint',      name: 'Mint',      body: '#51CF66', wing: '#2F9E44', beak: '#FF922B', accent: '#D3F9D8', hat: 'shades' },
  { id: 'lavender',  name: 'Lavender',  body: '#B197FC', wing: '#7950F2', beak: '#FFA94D', accent: '#EDE9FE', hat: 'crown' },
  { id: 'tangerine', name: 'Tangerine', body: '#FF922B', wing: '#D9480F', beak: '#FFD43B', accent: '#FFE8CC', hat: 'bandana' },
  { id: 'bubblegum', name: 'Bubblegum', body: '#F783AC', wing: '#D6336C', beak: '#FFC078', accent: '#FFDEEB', hat: 'flower' },
  { id: 'aqua',      name: 'Aqua',      body: '#22B8CF', wing: '#0B7285', beak: '#FF922B', accent: '#C5F6FA', hat: 'snorkel' },
  { id: 'lime',      name: 'Lime',      body: '#A9E34B', wing: '#66A80F', beak: '#FF6B00', accent: '#E9FAC8', hat: 'headphones' },
  { id: 'ruby',      name: 'Ruby',      body: '#F03E3E', wing: '#A61E4D', beak: '#FFD43B', accent: '#FFC9C9', hat: 'pirate' },
  { id: 'royal',     name: 'Royal',     body: '#5C7CFA', wing: '#364FC7', beak: '#FFB703', accent: '#DBE4FF', hat: 'wizard' },
  { id: 'peach',     name: 'Peach',     body: '#FFA8A8', wing: '#F06595', beak: '#FF922B', accent: '#FFF0F6', hat: 'tiara' },
  { id: 'teal',      name: 'Teal',      body: '#20C997', wing: '#099268', beak: '#FFA94D', accent: '#C3FAE8', hat: 'beanie' },
  { id: 'gold',      name: 'Goldie',    body: '#FCC419', wing: '#E67700', beak: '#E8590C', accent: '#FFF9DB', hat: 'star' },
  { id: 'plum',      name: 'Plum',      body: '#CC5DE8', wing: '#9C36B5', beak: '#FFC078', accent: '#F3D9FA', hat: 'beret' },
  { id: 'snow',      name: 'Snowy',     body: '#F8F9FA', wing: '#CED4DA', beak: '#FF7A00', accent: '#E9ECEF', hat: 'chef' },
  { id: 'cocoa',     name: 'Cocoa',     body: '#C68B59', wing: '#8D5524', beak: '#FFB703', accent: '#F3E5D8', hat: 'cowboy' },
  { id: 'midnight',  name: 'Midnight',  body: '#495057', wing: '#212529', beak: '#FFD43B', accent: '#DEE2E6', hat: 'halo' },
  { id: 'lemon',     name: 'Lemon',     body: '#FFE066', wing: '#FAB005', beak: '#FD7E14', accent: '#FFF9DB', hat: 'party' },
  { id: 'berry',     name: 'Berry',     body: '#845EF7', wing: '#5F3DC4', beak: '#FFA94D', accent: '#E5DBFF', hat: 'viking' },
]);

export function getDuckStyle(duckId) {
  return DUCK_CATALOG.find((duck) => duck.id === duckId) || DUCK_CATALOG[0];
}

/**
 * Firebase Web App Configuration
 * ------------------------------------------------------------
 * To play across real phones & devices over the internet:
 * 1. Create a free Firebase project (Spark plan) at https://console.firebase.google.com/
 * 2. Enable Authentication -> Sign-in method -> Anonymous
 * 3. Enable Realtime Database and deploy database.rules.json
 * 4. Register a Web App and paste your firebaseConfig values below.
 *
 * When left blank (default), the app automatically runs in Local Demo Mode
 * using BroadcastChannel + localStorage so you can test Host + Players
 * across multiple tabs on the same browser with zero setup.
 */
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDebwrc-ZNmg59zUvrBFinFWRvZeVUwCNs',
  authDomain: 'duckracing-9e066.firebaseapp.com',
  databaseURL: 'https://duckracing-9e066-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'duckracing-9e066',
  storageBucket: 'duckracing-9e066.firebasestorage.app',
  messagingSenderId: '239546835654',
  appId: '1:239546835654:web:8b937f150e481c2ec9adc7',
  measurementId: 'G-JWWYSZ5C8M',
};

export function isFirebaseConfigured(config = FIREBASE_CONFIG) {
  if (!config || typeof config !== 'object') return false;
  const required = ['apiKey', 'databaseURL', 'projectId', 'appId'];
  return required.every((key) => {
    const val = config[key];
    return typeof val === 'string' && val.trim().length > 0 && !val.includes('YOUR_');
  });
}

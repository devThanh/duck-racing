/**
 * Motion Sensor & Shake Detection Module
 * Reads DeviceMotionEvent locally on the Player's phone, detects valid shakes
 * using acceleration magnitude, configurable threshold, gravity high-pass filter,
 * and cooldown, and produces compact shake counts + energy indicators.
 */

import { SHAKE_CONFIG } from './config.js';

export const MOTION_STATUS = Object.freeze({
  IDLE: 'IDLE',
  REQUESTING: 'REQUESTING',
  ACTIVE: 'ACTIVE',
  INSECURE_CONTEXT: 'INSECURE_CONTEXT',
  UNSUPPORTED: 'UNSUPPORTED',
  PERMISSION_DENIED: 'PERMISSION_DENIED',
});

/**
 * Pure, DOM-free shake detector suitable for unit testing and browser use.
 */
export class ShakeDetector {
  constructor(config = {}) {
    this.config = { ...SHAKE_CONFIG, ...config };
    this.reset();
  }

  reset() {
    this.gravity = null;
    this.lastShakeTime = -Infinity;
    this.recentShakeTimestamps = [];
    this.energy = 0; // 0..100 visual energy meter
    this.lastSampleTime = null;
  }

  /**
   * Process a single DeviceMotion sample.
   * @param {{ acceleration?: {x?: number|null, y?: number|null, z?: number|null}|null, accelerationIncludingGravity?: {x?: number|null, y?: number|null, z?: number|null}|null, timestamp?: number }} sample
   * @returns {{ isShake: boolean, magnitude: number, energy: number, hasSensorData: boolean }}
   */
  processSample(sample) {
    const now = typeof sample.timestamp === 'number' ? sample.timestamp : Date.now();
    const dtSec =
      this.lastSampleTime !== null ? Math.max(0, Math.min(0.5, (now - this.lastSampleTime) / 1000)) : 0;
    this.lastSampleTime = now;

    // Smooth energy decay over time
    if (dtSec > 0 && this.energy > 0) {
      this.energy = Math.max(0, this.energy - dtSec * 48);
    }

    const lin = sample.acceleration;
    const grav = sample.accelerationIncludingGravity;

    let magnitude = 0;
    let threshold = this.config.thresholdLinear;
    let hasSensorData = false;

    const hasValidLinear =
      lin &&
      (typeof lin.x === 'number' || typeof lin.y === 'number' || typeof lin.z === 'number') &&
      (lin.x !== null || lin.y !== null || lin.z !== null);

    const hasValidGravity =
      grav &&
      (typeof grav.x === 'number' || typeof grav.y === 'number' || typeof grav.z === 'number') &&
      (grav.x !== null || grav.y !== null || grav.z !== null);

    if (hasValidLinear) {
      const x = Number(lin.x) || 0;
      const y = Number(lin.y) || 0;
      const z = Number(lin.z) || 0;
      magnitude = Math.hypot(x, y, z);
      threshold = this.config.thresholdLinear;
      hasSensorData = true;
    } else if (hasValidGravity) {
      const x = Number(grav.x) || 0;
      const y = Number(grav.y) || 0;
      const z = Number(grav.z) || 0;
      hasSensorData = true;
      threshold = this.config.thresholdGravityDelta;

      if (!this.gravity) {
        // Initialize gravity estimate with first reading so initial gravity doesn't spike
        this.gravity = { x, y, z };
        magnitude = 0;
      } else {
        const a = this.config.gravityFilterAlpha;
        this.gravity.x = a * this.gravity.x + (1 - a) * x;
        this.gravity.y = a * this.gravity.y + (1 - a) * y;
        this.gravity.z = a * this.gravity.z + (1 - a) * z;
        const lx = x - this.gravity.x;
        const ly = y - this.gravity.y;
        const lz = z - this.gravity.z;
        magnitude = Math.hypot(lx, ly, lz);
      }
    }

    if (!hasSensorData) {
      return { isShake: false, magnitude: 0, energy: this.energy, hasSensorData: false };
    }

    // Add gentle visual energy from motion even below shake threshold
    const normalized = Math.min(1, magnitude / (threshold * 1.3));
    this.energy = Math.max(this.energy, Math.min(100, normalized * 60));

    // Prune rolling 1-second shake window
    const windowCutoff = now - 1000;
    while (this.recentShakeTimestamps.length > 0 && this.recentShakeTimestamps[0] < windowCutoff) {
      this.recentShakeTimestamps.shift();
    }

    const cooldownElapsed = now - this.lastShakeTime >= this.config.cooldownMs;
    const underRateLimit = this.recentShakeTimestamps.length < this.config.maxShakesPerSecond;

    if (magnitude >= threshold && cooldownElapsed && underRateLimit) {
      this.lastShakeTime = now;
      this.recentShakeTimestamps.push(now);
      this.energy = Math.min(100, this.energy + 34);
      return { isShake: true, magnitude, energy: this.energy, hasSensorData: true };
    }

    return { isShake: false, magnitude, energy: this.energy, hasSensorData: true };
  }

  /**
   * Used only for local demo / desktop QA simulation.
   */
  registerManualShake(now = Date.now()) {
    const windowCutoff = now - 1000;
    while (this.recentShakeTimestamps.length > 0 && this.recentShakeTimestamps[0] < windowCutoff) {
      this.recentShakeTimestamps.shift();
    }
    if (now - this.lastShakeTime < this.config.cooldownMs) {
      return { isShake: false, energy: this.energy };
    }
    if (this.recentShakeTimestamps.length >= this.config.maxShakesPerSecond) {
      return { isShake: false, energy: this.energy };
    }
    this.lastShakeTime = now;
    this.recentShakeTimestamps.push(now);
    this.energy = Math.min(100, this.energy + 36);
    return { isShake: true, energy: this.energy };
  }

  decayEnergy(dtSec) {
    if (dtSec > 0 && this.energy > 0) {
      this.energy = Math.max(0, this.energy - dtSec * 45);
    }
    return this.energy;
  }
}

/**
 * Browser DeviceMotionEvent controller handling permissions, capability probing,
 * and clean error/fallback messaging.
 */
export class MotionController {
  constructor(options = {}) {
    this.detector = new ShakeDetector(options.config);
    this.status = MOTION_STATUS.IDLE;
    this.statusMessage = 'Tap "Enable Motion" so your phone can detect shakes.';
    this.onShake = options.onShake || (() => {});
    this.onStatusChange = options.onStatusChange || (() => {});
    this.onEnergyChange = options.onEnergyChange || (() => {});

    this._listening = false;
    this._receivedRealSample = false;
    this._probeTimer = null;
    this._handleMotion = this._handleMotion.bind(this);
  }

  _setStatus(status, message) {
    this.status = status;
    this.statusMessage = message;
    this.onStatusChange(status, message);
  }

  getStatus() {
    return { status: this.status, message: this.statusMessage };
  }

  getEnergy() {
    return this.detector.energy;
  }

  decayEnergy(dtSec) {
    const energy = this.detector.decayEnergy(dtSec);
    this.onEnergyChange(energy);
    return energy;
  }

  /**
   * Must be invoked directly from a user tap/click handler for iOS Safari compatibility.
   */
  async requestEnable() {
    // Secure context check (HTTPS or localhost)
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      this._setStatus(
        MOTION_STATUS.INSECURE_CONTEXT,
        'Motion sensors require HTTPS. Please open this game over an HTTPS link (such as GitHub Pages).'
      );
      return false;
    }

    if (typeof window === 'undefined' || typeof window.DeviceMotionEvent === 'undefined') {
      this._setStatus(
        MOTION_STATUS.UNSUPPORTED,
        'This browser or device does not support motion sensors. Join from a smartphone browser to shake!'
      );
      return false;
    }

    this._setStatus(MOTION_STATUS.REQUESTING, 'Requesting motion sensor permission...');

    try {
      if (typeof window.DeviceMotionEvent.requestPermission === 'function') {
        const response = await window.DeviceMotionEvent.requestPermission();
        if (response !== 'granted') {
          this._setStatus(
            MOTION_STATUS.PERMISSION_DENIED,
            'Motion permission was denied. Please allow Motion & Orientation access in your browser settings and reload.'
          );
          return false;
        }
      }
    } catch (err) {
      console.warn('DeviceMotion permission error:', err);
      this._setStatus(
        MOTION_STATUS.PERMISSION_DENIED,
        'Could not enable motion permission. Tap the button again or allow motion sensors in your phone browser settings.'
      );
      return false;
    }

    this._startListening();
    return true;
  }

  _startListening() {
    if (this._listening) return;
    this._listening = true;
    this._receivedRealSample = false;
    this.detector.reset();
    window.addEventListener('devicemotion', this._handleMotion, { passive: true });

    // Optimistically mark active, then verify sensor actually emits readings
    this._setStatus(MOTION_STATUS.ACTIVE, 'Motion sensor enabled! Shake your phone when the race begins!');

    clearTimeout(this._probeTimer);
    this._probeTimer = setTimeout(() => {
      if (this._listening && !this._receivedRealSample) {
        this._setStatus(
          MOTION_STATUS.UNSUPPORTED,
          'No motion sensor readings detected on this device (common on desktops/laptops). Open on a phone over HTTPS to shake!'
        );
      }
    }, SHAKE_CONFIG.sensorProbeTimeoutMs);
  }

  _handleMotion(event) {
    const result = this.detector.processSample({
      acceleration: event.acceleration,
      accelerationIncludingGravity: event.accelerationIncludingGravity,
      timestamp: Date.now(),
    });

    if (result.hasSensorData && !this._receivedRealSample) {
      this._receivedRealSample = true;
      clearTimeout(this._probeTimer);
      if (this.status !== MOTION_STATUS.ACTIVE) {
        this._setStatus(MOTION_STATUS.ACTIVE, 'Motion sensor active! Shake your phone to race!');
      }
    }

    this.onEnergyChange(result.energy);

    if (result.isShake) {
      this.onShake(result);
    }
  }

  /**
   * Simulates a valid shake for Local Demo Mode / desktop QA testing.
   */
  triggerSimulatedShake() {
    const res = this.detector.registerManualShake(Date.now());
    this.onEnergyChange(res.energy);
    if (res.isShake) {
      this.onShake({ isShake: true, magnitude: 18, energy: res.energy, simulated: true });
    }
    return res.isShake;
  }

  stop() {
    clearTimeout(this._probeTimer);
    if (this._listening && typeof window !== 'undefined') {
      window.removeEventListener('devicemotion', this._handleMotion);
    }
    this._listening = false;
  }
}

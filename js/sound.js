/**
 * Natural Environmental & Acoustic Web Audio Engine for Duck Race – Shake to Win
 *
 * Theme-matched living soundscapes:
 * - 'tropical' (Beach): Rolling ocean surf waves + gentle breeze + distant seagull calls.
 * - 'lily'     (Forest): Babbling forest stream + organic frog ribbits + delicate birdsong.
 * - 'sunset'   (Desert): Swirling desert sandstorm wind gusts + dry whistling canyon air.
 *
 * Warm acoustic marimba/bell cues for countdown, join, boost, finish approach, and victory
 * (replacing harsh synth buzzes with clean, natural audio).
 */

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.noiseBuffer = null;

    this._ambienceNodes = [];
    this._ambienceActive = false;
    this._activeTheme = null;

    this._lastSplashMs = 0;
    this._lastBoostMs = 0;
    this._lastSignatureMs = 0;
    this._lastQuackMs = 0;
    this._quackBuffers = null;
    this._realQuackBuffer = null;
    this._quackLoadPromise = null;
  }

  _preloadRealQuack(ctx) {
    if (this._realQuackBuffer || this._quackLoadPromise || typeof fetch !== 'function') {
      return this._quackLoadPromise;
    }
    this._quackLoadPromise = fetch('./assets/sounds/quack.mp3')
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((arr) => (arr ? ctx.decodeAudioData(arr) : null))
      .then((decoded) => {
        if (decoded) this._realQuackBuffer = decoded;
        return decoded;
      })
      .catch(() => null);
    return this._quackLoadPromise;
  }

  _ensureContext() {
    if (this.muted || typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _getNoiseBuffer(ctx) {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Warm pink noise (natural water, ocean surf, wind & sandstorm base)
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      b3 = 0.88 * b3 + white * 0.06;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + b3 + white * 0.08) * 1.15));
    }
    this.noiseBuffer = buf;
    return buf;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.muted) {
      this.stopRaceAmbience();
    }
  }

  isMuted() {
    return this.muted;
  }

  unlock() {
    const ctx = this._ensureContext();
    if (ctx) {
      this._preloadRealQuack(ctx);
    }
  }

  /**
   * Warm marimba-like acoustic note helper (clean, pleasant, never harsh).
   */
  _playMarimbaNote(freq, volume = 0.16, duration = 0.24, delaySec = 0) {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + delaySec;

    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();
    const overGain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);

    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 4, t); // Classic marimba 4th harmonic click
    overGain.gain.setValueAtTime(volume * 0.14, t);
    overGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.045);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + duration);

    osc.connect(gain).connect(ctx.destination);
    overtone.connect(overGain).connect(ctx.destination);
    osc.start(t);
    overtone.start(t);
    osc.stop(t + duration + 0.02);
    overtone.stop(t + 0.06);
  }

  /**
   * Starts continuous theme-matched ambient soundscape during RACING.
   * @param {'tropical'|'lily'|'sunset'} themeId
   */
  startRaceAmbience(themeId = 'tropical') {
    if (this.muted) return;
    if (this._ambienceActive && this._activeTheme === themeId) return;
    this.stopRaceAmbience();

    const ctx = this._ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this._getNoiseBuffer(ctx);
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const masterGain = ctx.createGain();

    if (themeId === 'sunset') {
      // Desert Sandstorm: sweeping resonant wind gusts + dry gritty air
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(480, now);
      filter.Q.setValueAtTime(2.6, now);

      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.28, now);
      lfoGain.gain.setValueAtTime(280, now);
      lfo.connect(lfoGain).connect(filter.frequency);

      masterGain.gain.setValueAtTime(0.001, now);
      masterGain.gain.exponentialRampToValueAtTime(0.11, now + 0.7);
    } else if (themeId === 'lily') {
      // Forest River: soothing babbling stream + gentle leaf breeze
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(640, now);
      filter.Q.setValueAtTime(0.9, now);

      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.35, now);
      lfoGain.gain.setValueAtTime(140, now);
      lfo.connect(lfoGain).connect(filter.frequency);

      masterGain.gain.setValueAtTime(0.001, now);
      masterGain.gain.exponentialRampToValueAtTime(0.07, now + 0.6);
    } else {
      // Tropical Beach: slow rhythmic ocean surf waves swelling in and out
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(520, now);
      filter.Q.setValueAtTime(0.8, now);

      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.22, now); // ~4.5s ocean wave swell
      lfoGain.gain.setValueAtTime(260, now);
      lfo.connect(lfoGain).connect(filter.frequency);

      masterGain.gain.setValueAtTime(0.001, now);
      masterGain.gain.exponentialRampToValueAtTime(0.085, now + 0.7);
    }

    noise.connect(filter).connect(masterGain).connect(ctx.destination);
    noise.start(now);
    lfo.start(now);

    this._ambienceNodes = [noise, lfo, masterGain];
    this._ambienceActive = true;
    this._activeTheme = themeId;
  }

  stopRaceAmbience() {
    if (!this._ambienceActive) return;
    this._ambienceActive = false;
    this._activeTheme = null;
    const nodes = this._ambienceNodes;
    this._ambienceNodes = [];
    try {
      const [noise, lfo, masterGain] = nodes;
      if (masterGain && this.ctx) {
        masterGain.gain.exponentialRampToValueAtTime(0.0008, this.ctx.currentTime + 0.2);
      }
      const stopAt = this.ctx ? this.ctx.currentTime + 0.24 : 0;
      if (noise) noise.stop(stopAt);
      if (lfo) lfo.stop(stopAt);
    } catch {
      // Ignore already stopped audio nodes
    }
  }

  /**
   * Periodic signature environmental wildlife/weather sound matching the active 3D world!
   */
  playThemeSignature(themeId = 'tropical') {
    const nowMs = Date.now();
    if (nowMs - this._lastSignatureMs < 1400) return;
    this._lastSignatureMs = nowMs;

    if (themeId === 'lily') {
      if (Math.random() < 0.65) {
        this.playFrogRibbit();
      } else {
        this.playForestBird();
      }
    } else if (themeId === 'sunset') {
      this.playSandstormGust();
    } else {
      this.playSeagullCall();
    }
  }

  /**
   * Organic forest frog "rib-bit / ộp-ộp" croak (warm resonant low woody pulse).
   */
  playFrogRibbit() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const basePitch = 0.85 + Math.random() * 0.35;

    [0, 0.16].forEach((offset, idx) => {
      const t = ctx.currentTime + offset;
      const osc = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      // Low woody resonant croak with subtle FM throat trill
      osc.type = 'triangle';
      const fStart = (idx === 0 ? 125 : 145) * basePitch;
      const fEnd = (idx === 0 ? 205 : 240) * basePitch;
      osc.frequency.setValueAtTime(fStart, t);
      osc.frequency.exponentialRampToValueAtTime(fEnd, t + 0.085);

      mod.type = 'sine';
      mod.frequency.setValueAtTime(34, t);
      modGain.gain.setValueAtTime(26, t);
      mod.connect(modGain).connect(osc.frequency);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(420 * basePitch, t);
      filter.Q.setValueAtTime(2.8, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.14, t + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);

      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(t);
      mod.start(t);
      osc.stop(t + 0.12);
      mod.stop(t + 0.12);
    });
  }

  /**
   * Delicate distant forest birdsong chirp.
   */
  playForestBird() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const pitch = 0.9 + Math.random() * 0.25;
    [0, 0.11, 0.22].forEach((offset, i) => {
      const t = ctx.currentTime + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const f0 = (2200 + i * 260) * pitch;
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f0 * 1.24, t + 0.04);
      osc.frequency.exponentialRampToValueAtTime(f0 * 0.92, t + 0.085);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.045, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.09);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.1);
    });
  }

  /**
   * Soft distant tropical seagull cry over ocean breeze.
   */
  playSeagullCall() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sine';
    const base = 1350 + Math.random() * 220;
    osc.frequency.setValueAtTime(base * 0.86, t);
    osc.frequency.exponentialRampToValueAtTime(base * 1.16, t + 0.09);
    osc.frequency.exponentialRampToValueAtTime(base * 0.72, t + 0.34);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(base, t);
    filter.Q.setValueAtTime(2.0, t);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.exponentialRampToValueAtTime(0.042, t + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.36);

    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.38);
  }

  /**
   * Dramatic sweeping desert sandstorm wind gust!
   */
  playSandstormGust() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this._getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(320, t);
    filter.frequency.exponentialRampToValueAtTime(1150, t + 0.45);
    filter.frequency.exponentialRampToValueAtTime(380, t + 1.15);
    filter.Q.setValueAtTime(3.2, t);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.exponentialRampToValueAtTime(0.11, t + 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + 1.2);

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(t, Math.random() * 1.2, 1.25);
  }

  /**
   * Natural running footstep patter / light water splash when shaking!
   */
  playSplash(intensity = 0.65) {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const nowMs = Date.now();
    if (nowMs - this._lastSplashMs < 130) return;
    this._lastSplashMs = nowMs;

    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this._getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1250 + intensity * 700, t);
    filter.frequency.exponentialRampToValueAtTime(380, t + 0.16);
    filter.Q.setValueAtTime(1.1, t);

    const gain = ctx.createGain();
    const vol = Math.min(0.16, 0.05 + intensity * 0.09);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.18);

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(t, Math.random() * 1.0, 0.2);
  }

  /**
   * Builds 3 realistic, organic duck-quack AudioBuffers using a raspy syrinx glottal-pulse
   * model (asymmetric rounded pulses with natural pitch jitter, amplitude shimmer, and
   * breathy air noise) instead of a robotic sawtooth oscillator.
   */
  _getQuackBuffers(ctx) {
    if (this._quackBuffers && this._quackBuffers[0].sampleRate === ctx.sampleRate) {
      return this._quackBuffers;
    }
    const sr = ctx.sampleRate;
    const profiles = [
      { dur: 0.21, fBase: 165, grit: 0.28 }, // Classic raspy mallard
      { dur: 0.18, fBase: 192, grit: 0.24 }, // Lively medium duck
      { dur: 0.16, fBase: 225, grit: 0.22 }, // Cheeky high duck
    ];

    this._quackBuffers = profiles.map(({ dur, fBase, grit }) => {
      const len = Math.floor(sr * dur);
      const buf = ctx.createBuffer(1, len, sr);
      const ch = buf.getChannelData(0);

      let phase = 0;
      let cycleJitter = 1;
      let cycleAmp = 1;
      let prevNoise = 0;

      for (let i = 0; i < len; i++) {
        const u = i / len; // 0..1 normalized time across quack
        // Natural duck pitch contour: quick upward scoop then relaxed downward drop
        const contour = u < 0.22 ? 0.92 + (u / 0.22) * 0.2 : 1.12 - ((u - 0.22) / 0.78) * 0.34;
        const freq = fBase * contour * cycleJitter;

        phase += (freq / sr) * Math.PI * 2;
        if (phase >= Math.PI * 2) {
          phase -= Math.PI * 2;
          // Organic cycle-to-cycle syrinx jitter & shimmer removes electronic stiffness
          cycleJitter = 0.97 + Math.random() * 0.06;
          cycleAmp = 0.88 + Math.random() * 0.24;
        }

        // Asymmetric glottal pulse (rich warm harmonics without metallic buzz)
        const s = Math.sin(phase);
        const glottal = (s > 0 ? Math.pow(s, 0.55) : -Math.pow(-s, 1.8)) * cycleAmp;

        // Breathy raspy air turbulence modulated by glottal opening
        const white = Math.random() * 2 - 1;
        prevNoise = 0.55 * prevNoise + 0.45 * white;
        const breath = prevNoise * grit * (0.45 + 0.55 * Math.max(0, s));

        // Natural mouth-opening amplitude envelope ("QUAAA-ck")
        const attack = Math.min(1, u / 0.08);
        const release = u < 0.55 ? 1 : Math.pow(Math.max(0, 1 - (u - 0.55) / 0.45), 1.45);
        const env = attack * release;

        ch[i] = Math.max(-1, Math.min(1, (glottal * 0.78 + breath) * env));
      }
      return buf;
    });

    return this._quackBuffers;
  }

  /**
   * Plays the real classic Duck Racing quack sample (assets/sounds/quack.mp3, CC0)
   * with slight pitch variation so each duck sounds lively; falls back to procedural quack if needed.
   */
  playDuckQuack(pitchScale = 1, volume = 0.45, delaySec = 0) {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const nowMs = Date.now();
    if (delaySec === 0 && nowMs - this._lastQuackMs < 140) return;
    if (delaySec === 0) this._lastQuackMs = nowMs;

    this._preloadRealQuack(ctx);
    const t = ctx.currentTime + delaySec;

    if (this._realQuackBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this._realQuackBuffer;
      src.playbackRate.setValueAtTime(Math.max(0.82, Math.min(1.28, pitchScale)), t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(Math.min(0.85, volume * 1.45), t);

      src.connect(gain).connect(ctx.destination);
      src.start(t);
      return;
    }

    const buffers = this._getQuackBuffers(ctx);
    const chosen = buffers[Math.floor(Math.random() * buffers.length)];

    const src = ctx.createBufferSource();
    src.buffer = chosen;
    src.playbackRate.setValueAtTime(Math.max(0.75, Math.min(1.4, pitchScale)), t);

    // 3 parallel nasal duck-bill vocal-tract formants fallback
    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(940 * pitchScale, t);
    f1.frequency.exponentialRampToValueAtTime(660 * pitchScale, t + chosen.duration);
    f1.Q.setValueAtTime(2.6, t);

    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.setValueAtTime(1720 * pitchScale, t);
    f2.frequency.exponentialRampToValueAtTime(1280 * pitchScale, t + chosen.duration);
    f2.Q.setValueAtTime(3.2, t);

    const f3 = ctx.createBiquadFilter();
    f3.type = 'bandpass';
    f3.frequency.setValueAtTime(2650 * pitchScale, t);
    f3.Q.setValueAtTime(2.2, t);

    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(1.15, t);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.85, t);
    const g3 = ctx.createGain();
    g3.gain.setValueAtTime(0.32, t);

    const master = ctx.createGain();
    master.gain.setValueAtTime(volume, t);

    src.connect(f1).connect(g1).connect(master);
    src.connect(f2).connect(g2).connect(master);
    src.connect(f3).connect(g3).connect(master);
    master.connect(ctx.destination);

    src.start(t);
  }

  playDoubleQuack(pitchScale = 1, volume = 0.25, delaySec = 0) {
    this.playDuckQuack(pitchScale * 0.96, volume * 0.92, delaySec);
    this.playDuckQuack(pitchScale * 1.07, volume, delaySec + 0.19);
  }

  /**
   * Soft, cute marimba pop + natural duck quack when a new player joins the lobby.
   */
  playPlayerJoin() {
    this._playMarimbaNote(523.25, 0.12, 0.14, 0);
    this.playDuckQuack(0.92 + Math.random() * 0.22, 0.22, 0.05);
  }

  /**
   * Sparkling wind whoosh + bright chime + excited duck quack on Lucky Surge / Fever boost!
   */
  playBoostWhoosh() {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const nowMs = Date.now();
    if (nowMs - this._lastBoostMs < 320) return;
    this._lastBoostMs = nowMs;

    this.playSplash(0.85);
    this._playMarimbaNote(659.25, 0.08, 0.14, 0.0);
    this._playMarimbaNote(880.0, 0.08, 0.16, 0.05);
    this._playMarimbaNote(1046.5, 0.09, 0.2, 0.1);
    if (Math.random() < 0.75) {
      this.playDuckQuack(1.04 + Math.random() * 0.18, 0.24, 0.03);
    }
  }

  /**
   * Acoustic alert + excited double quack when entering the final 20% sprint!
   */
  playFinishReveal() {
    this._playMarimbaNote(587.33, 0.14, 0.16, 0.0);
    this._playMarimbaNote(783.99, 0.15, 0.18, 0.1);
    this._playMarimbaNote(1046.5, 0.17, 0.34, 0.2);
    this.playDoubleQuack(1.08, 0.24, 0.22);
  }

  playCountdownTick(number) {
    this._playMarimbaNote(number === 1 ? 659.25 : 493.88, 0.17, 0.18, 0);
  }

  playStartHorn() {
    this._playMarimbaNote(523.25, 0.15, 0.22, 0.0);
    this._playMarimbaNote(659.25, 0.15, 0.24, 0.06);
    this._playMarimbaNote(783.99, 0.17, 0.3, 0.12);
    this._playMarimbaNote(1046.5, 0.19, 0.42, 0.18);
    this.playDoubleQuack(1.04, 0.26, 0.1);
  }

  playWinnerFanfare() {
    this.stopRaceAmbience();
    this._playMarimbaNote(523.25, 0.17, 0.18, 0.0);
    this._playMarimbaNote(659.25, 0.17, 0.18, 0.11);
    this._playMarimbaNote(783.99, 0.18, 0.22, 0.22);
    this._playMarimbaNote(1046.5, 0.22, 0.55, 0.35);
    this._playMarimbaNote(1318.5, 0.15, 0.55, 0.42);
    this.playDoubleQuack(1.02, 0.26, 0.36);
    this.playDuckQuack(1.16, 0.24, 0.72);
  }
}

export const soundEngine = new SoundEngine();

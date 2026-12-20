import * as THREE from 'three';

const AUDIO_FILES = {
  music_mystery: './assets/audio/music_mystery.mp3',
  ambience_lab: './assets/audio/ambience_lab.wav',
  ambience_machinery: './assets/audio/ambience_machinery.wav',
  step_walk_1: './assets/audio/step_walk_1.wav',
  step_walk_2: './assets/audio/step_walk_2.wav',
  step_walk_3: './assets/audio/step_walk_3.wav',
  step_walk_4: './assets/audio/step_walk_4.wav',
  step_run_1: './assets/audio/step_run_1.wav',
  step_run_2: './assets/audio/step_run_2.wav',
  step_run_3: './assets/audio/step_run_3.wav',
  step_run_4: './assets/audio/step_run_4.wav',
  door_open: './assets/audio/door_open.wav',
  door_close: './assets/audio/door_close.wav',
  drawer_slide: './assets/audio/drawer_slide.wav',
  paper_rustle: './assets/audio/paper_rustle.wav',
  keycard_plastic: './assets/audio/keycard_plastic.wav',
  keyboard_click: './assets/audio/keyboard_click.wav',
  flashlight_click: './assets/audio/flashlight_click.wav',
  breaker_switch: './assets/audio/breaker_switch.wav',
  power_startup: './assets/audio/power_startup.wav',
  puzzle_success: './assets/audio/puzzle_success.wav',
  puzzle_fail: './assets/audio/puzzle_fail.wav',
};

// Category mix levels calibrated to prioritize realistic SFX & ambience over background music
const MIX = {
  walkStep: 0.85,
  runStep: 0.95,
  interaction: 0.80,
  doorDrawer: 0.90,
  puzzleFeedback: 0.70,
};

/**
 * ProceduralAudio manages all music, environmental ambience, room reverberation,
 * 3D spatialized sound effects, and volume mixing via the Web Audio API.
 *
 * Audio Graph:
 *   [music_mystery.mp3]     -> musicFadeGain  -> musicBus   \
 *   [ambience_lab + 3D hum] -> ambienceFade   -> ambienceBus -> masterGain -> Limiter -> destination
 *   [SFX / Spatial Panners] -> sfxBus (+ Room Convolvers)    /
 *
 * Design guarantees:
 * - Autoplay-safe: AudioContext is created strictly after user interaction.
 * - Zero duplicate loops: Loops start at most once via guarded flags.
 * - Anti-clipping: Master DynamicsCompressorNode limiter prevents peaks > 0 dBFS.
 * - Room acoustics: Real-time ConvolverNode crossfades between Lab, Hallway, and Control Room IRs.
 */
export class ProceduralAudio {
  constructor() {
    this.ctx = null;
    this.initialized = false;
    this._loadingPromise = null;
    this._musicLoopStarted = false;
    this._ambienceLabStarted = false;
    this._machineryStarted = false;

    this.limiter = null;
    this.masterGain = null;
    this.musicBus = null;
    this.musicFadeGain = null;
    this.ambienceBus = null;
    this.ambienceFadeGain = null;
    this.sfxBus = null;
    this.sfxDryGain = null;

    // Room-specific reverb sends
    this.reverbGains = {
      lab: null,
      hallway: null,
      control: null,
    };
    this.currentRoom = 'lab';

    // Decoded AudioBuffers keyed by asset name
    this.buffers = new Map();
    this._rawBuffers = new Map();
    this._prefetchPromise = null;
    this._lastStepIdx = -1;

    // Spatial machinery loop gains (boosted slightly when power is restored)
    this._machineryEmitters = [];
    this._envFoleyStarted = false;
    this._envFoleyTimer = null;

    // Default volumes per specification
    this.masterVolume = 1.0;
    this.musicVolume = 0.15;
    this.sfxVolume = 1.0;
    this.ambienceVolume = 0.25;
    this.muted = false;

    this.mode = 'menu'; // 'menu' | 'playing' | 'paused' | 'ending' | 'victory'
    this.powerRestored = false;
    this._alarmTimer = null;
    this._alarmGain = null;

    // Victory celebration & ending title audio tracking (for one-shot guard & full cleanup on restart)
    this._endingTitlePlayed = false;
    this._endingBus = null;
    this._endingNodes = [];
    this._victoryPlayed = false;
    this._victoryBus = null;
    this._victoryReverb = null;
    this._victoryNodes = [];
    this._victoryTimers = [];

    // Scratch vectors for updating AudioListener orientation
    this._listenerForward = new THREE.Vector3();
    this._listenerUp = new THREE.Vector3();
  }

  /**
   * Initializes Web Audio context and begins loading local WAV assets on first user gesture.
   */
  init() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.initialized = true;

    // Master Limiter prevents clipping when multiple spatial sounds overlap
    this.limiter = this.ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -6;
    this.limiter.knee.value = 6;
    this.limiter.ratio.value = 12;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.16;
    this.limiter.connect(this.ctx.destination);

    // Master Volume & Mute Bus
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
    this.masterGain.connect(this.limiter);

    // Category Buses
    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = this.musicVolume;
    this.musicBus.connect(this.masterGain);

    this.musicFadeGain = this.ctx.createGain();
    this.musicFadeGain.gain.value = 0;
    this.musicFadeGain.connect(this.musicBus);

    this.ambienceBus = this.ctx.createGain();
    this.ambienceBus.gain.value = this.ambienceVolume;
    this.ambienceBus.connect(this.masterGain);

    this.ambienceFadeGain = this.ctx.createGain();
    this.ambienceFadeGain.gain.value = 0;
    this.ambienceFadeGain.connect(this.ambienceBus);

    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = this.sfxVolume;
    this.sfxBus.connect(this.masterGain);

    // Dry + Room-Specific Convolver Reverb Routing for SFX
    this.sfxDryGain = this.ctx.createGain();
    this.sfxDryGain.gain.value = 0.85;
    this.sfxDryGain.connect(this.sfxBus);

    this._setupRoomReverbs();

    // Load & decode local WAV assets, then start seamless background loops once
    this._loadAssetsAndStartLoops();
    this.setMode(this.mode);
  }

  _setupRoomReverbs() {
    const profiles = [
      { key: 'lab', duration: 0.78, decay: 3.4, cutoff: 3200, targetGain: 0.24 },
      { key: 'hallway', duration: 1.25, decay: 2.6, cutoff: 4500, targetGain: 0.42 },
      { key: 'control', duration: 0.40, decay: 5.0, cutoff: 2100, targetGain: 0.14 },
    ];

    for (const p of profiles) {
      const convolver = this.ctx.createConvolver();
      convolver.buffer = this._createImpulseResponse(p.duration, p.decay, p.cutoff);

      const wetGain = this.ctx.createGain();
      wetGain.gain.value = p.key === this.currentRoom ? p.targetGain : 0;

      convolver.connect(wetGain);
      wetGain.connect(this.sfxBus);

      this.reverbGains[p.key] = { convolver, wetGain, targetGain: p.targetGain };
    }
  }

  /**
   * Generates a stereo acoustic Impulse Response buffer for ConvolverNode room simulation.
   */
  _createImpulseResponse(durationSec, decayRate, lowpassHz) {
    const sr = this.ctx.sampleRate;
    const length = Math.floor(sr * durationSec);
    const ir = this.ctx.createBuffer(2, length, sr);

    const rc = 1 / (2 * Math.PI * lowpassHz);
    const dt = 1 / sr;
    const alpha = dt / (rc + dt);

    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const t = i / sr;
        const env = Math.exp(-t * decayRate);
        const raw = (Math.random() * 2 - 1) * env;
        lp += alpha * (raw - lp);
        data[i] = lp * 0.6;
      }
    }
    return ir;
  }

  /**
   * Prefetches raw audio ArrayBuffers before user gesture (autoplay-safe: does not touch AudioContext).
   */
  preload() {
    if (this._prefetchPromise) return this._prefetchPromise;
    this._prefetchPromise = Promise.all(
      Object.entries(AUDIO_FILES).map(([key, url]) => this._fetchRawAsset(key, url))
    );
    return this._prefetchPromise;
  }

  async _fetchRawAsset(key, url) {
    if (this._rawBuffers.has(key)) return this._rawBuffers.get(key);
    try {
      const resp = await fetch(url);
      if (!resp.ok) return null;
      const arr = await resp.arrayBuffer();
      this._rawBuffers.set(key, arr);
      return arr;
    } catch {
      return null;
    }
  }

  async _loadAssetsAndStartLoops() {
    if (this._loadingPromise) return this._loadingPromise;

    this._loadingPromise = Promise.all(
      Object.entries(AUDIO_FILES).map(async ([key, url]) => {
        try {
          const arr = (await this._fetchRawAsset(key, url));
          if (!arr || !this.ctx) return;
          // Slice a copy in case decodeAudioData detaches the buffer
          const decoded = await this.ctx.decodeAudioData(arr.slice(0));
          this.buffers.set(key, decoded);
          this._rawBuffers.delete(key);

          if (key === 'music_mystery') {
            this._startMusicLoop();
          } else if (key === 'ambience_lab') {
            this._startLabAmbienceLoop();
          } else if (key === 'ambience_machinery') {
            this._startMachineryLoops();
            this._startEnvironmentalFoleyLoop();
          }
        } catch {
          // Skip failed asset gracefully without throwing
        }
      })
    );

    return this._loadingPromise;
  }

  _startMusicLoop() {
    if (this._musicLoopStarted || !this.ctx) return;
    const musicBuf = this.buffers.get('music_mystery');
    if (!musicBuf) return;

    this._musicLoopStarted = true;
    const now = this.ctx.currentTime;
    this.musicFadeGain.gain.setValueAtTime(0, now);
    this.setMode(this.mode);

    const musicSrc = this.ctx.createBufferSource();
    musicSrc.buffer = musicBuf;
    musicSrc.loop = true;
    musicSrc.connect(this.musicFadeGain);
    musicSrc.start(0);
  }

  _startLabAmbienceLoop() {
    if (this._ambienceLabStarted || !this.ctx) return;
    const ambBuf = this.buffers.get('ambience_lab');
    if (!ambBuf) return;

    this._ambienceLabStarted = true;
    const ambSrc = this.ctx.createBufferSource();
    ambSrc.buffer = ambBuf;
    ambSrc.loop = true;
    ambSrc.connect(this.ambienceFadeGain);
    ambSrc.start(0);
  }

  _startMachineryLoops() {
    if (this._machineryStarted || !this.ctx) return;
    const machBuf = this.buffers.get('ambience_machinery');
    if (!machBuf) return;

    this._machineryStarted = true;
    const anchors = [
      { x: 0, y: 1.4, z: -0.5, baseGain: 0.28, poweredGain: 0.55 },      // Signal Chamber
      { x: 9.5, y: 1.4, z: -10.8, baseGain: 0.2, poweredGain: 0.48 },    // Control Room Servers
    ];
    for (const a of anchors) {
      const src = this.ctx.createBufferSource();
      src.buffer = machBuf;
      src.loop = true;

      const g = this.ctx.createGain();
      g.gain.value = this.powerRestored ? a.poweredGain : a.baseGain;

      const panner = this._createPanner(a, 1.8, 16, 1.3);
      src.connect(g);
      g.connect(panner);
      panner.connect(this.ambienceFadeGain);
      src.start(0);

      this._machineryEmitters.push({ gainNode: g, ...a });
    }
  }

  _createPanner(pos, refDistance = 1.5, maxDistance = 26, rolloff = 1.15) {
    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = refDistance;
    panner.maxDistance = maxDistance;
    panner.rolloffFactor = rolloff;
    if (panner.positionX) {
      panner.positionX.value = pos.x;
      panner.positionY.value = pos.y;
      panner.positionZ.value = pos.z;
    } else if (panner.setPosition) {
      panner.setPosition(pos.x, pos.y, pos.z);
    }
    return panner;
  }

  /**
   * Synchronizes the Web Audio 3D listener position & orientation with the player's camera.
   * @param {THREE.Camera} camera
   */
  updateListener(camera) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const l = this.ctx.listener;
    const p = camera.position;

    camera.getWorldDirection(this._listenerForward);
    this._listenerUp.copy(camera.up).applyQuaternion(camera.quaternion).normalize();

    if (l.positionX) {
      l.positionX.value = p.x;
      l.positionY.value = p.y;
      l.positionZ.value = p.z;
      l.forwardX.value = this._listenerForward.x;
      l.forwardY.value = this._listenerForward.y;
      l.forwardZ.value = this._listenerForward.z;
      l.upX.value = this._listenerUp.x;
      l.upY.value = this._listenerUp.y;
      l.upZ.value = this._listenerUp.z;
    } else if (l.setPosition) {
      l.setPosition(p.x, p.y, p.z);
      l.setOrientation(
        this._listenerForward.x,
        this._listenerForward.y,
        this._listenerForward.z,
        this._listenerUp.x,
        this._listenerUp.y,
        this._listenerUp.z
      );
    }
  }

  /**
   * Crossfades room reverberation profiles as the player moves between sectors.
   * @param {string} zoneName
   */
  setRoomAcoustic(zoneName) {
    let targetRoom = 'lab';
    if (zoneName.includes('HALLWAY') || zoneName.includes('AIRLOCK')) {
      targetRoom = 'hallway';
    } else if (zoneName.includes('CONTROL') || zoneName.includes('SUBSTATION')) {
      targetRoom = 'control';
    }

    if (targetRoom === this.currentRoom) return;
    this.currentRoom = targetRoom;

    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const [key, entry] of Object.entries(this.reverbGains)) {
      if (!entry) continue;
      entry.wetGain.gain.setTargetAtTime(
        key === targetRoom ? entry.targetGain : 0,
        now,
        0.3
      );
    }
  }

  /**
   * Smoothly transitions music and ambience levels between 'menu', 'playing', 'paused', 'ending', and 'victory'.
   * @param {'menu' | 'playing' | 'paused' | 'ending' | 'victory'} mode
   */
  setMode(mode) {
    this.mode = mode;
    if (!this.ctx || !this.musicFadeGain || !this.ambienceFadeGain) return;

    const now = this.ctx.currentTime;
    this.musicFadeGain.gain.cancelScheduledValues(now);
    this.ambienceFadeGain.gain.cancelScheduledValues(now);

    if (mode === 'menu') {
      this.musicFadeGain.gain.setTargetAtTime(1.0, now, 0.55);
      this.ambienceFadeGain.gain.setTargetAtTime(0.12, now, 0.45);
    } else if (mode === 'playing') {
      this.musicFadeGain.gain.setTargetAtTime(0.9, now, 0.6);
      this.ambienceFadeGain.gain.setTargetAtTime(1.0, now, 0.5);
    } else if (mode === 'paused') {
      this.musicFadeGain.gain.setTargetAtTime(0.45, now, 0.25);
      this.ambienceFadeGain.gain.setTargetAtTime(0.25, now, 0.25);
    } else if (mode === 'ending') {
      // Fade background music, ambience, and emergency alarm cleanly as the ending soundtrack begins
      this.ambienceFadeGain.gain.setTargetAtTime(0.0, now, 0.25);
      this.musicFadeGain.gain.setTargetAtTime(0.0, now, 0.18);
      this.fadeOutEmergencyAlarm(0.6);
    } else if (mode === 'victory') {
      this.stopEmergencyAlarm();
      this.ambienceFadeGain.gain.setTargetAtTime(0.0, now, 0.08);
      this.musicFadeGain.gain.setTargetAtTime(0.0, now, 0.08);
    }
  }

  setPowerRestored(restored) {
    this.powerRestored = Boolean(restored);
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const em of this._machineryEmitters) {
      em.gainNode.gain.setTargetAtTime(
        this.powerRestored ? em.poweredGain : em.baseGain,
        now,
        0.8
      );
    }
  }

  setPaused(paused) {
    this.setMode(paused ? 'paused' : 'playing');
  }

  // ==========================================
  // VOLUME & MUTE CONTROLS
  // ==========================================
  setMasterVolume(value) {
    this.masterVolume = Math.max(0, Math.min(1, value));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.masterVolume,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  setMusicVolume(value) {
    this.musicVolume = Math.max(0, Math.min(1, value));
    if (this.musicBus && this.ctx) {
      this.musicBus.gain.setTargetAtTime(this.musicVolume, this.ctx.currentTime, 0.05);
    }
    if (this._victoryBus && this.ctx) {
      this._victoryBus.gain.setTargetAtTime(this._getVictoryBusLevel(), this.ctx.currentTime, 0.05);
    }
    if (this._endingBus && this.ctx) {
      this._endingBus.gain.setTargetAtTime(
        this._getVictoryBusLevel() * 0.86,
        this.ctx.currentTime,
        0.05
      );
    }
  }

  setSfxVolume(value) {
    this.sfxVolume = Math.max(0, Math.min(1, value));
    if (this.sfxBus && this.ctx) {
      this.sfxBus.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.05);
    }
  }

  setAmbienceVolume(value) {
    this.ambienceVolume = Math.max(0, Math.min(1, value));
    if (this.ambienceBus && this.ctx) {
      this.ambienceBus.gain.setTargetAtTime(this.ambienceVolume, this.ctx.currentTime, 0.06);
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.masterVolume,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  // ==========================================
  // BUFFER PLAYBACK & SPATIAL ROUTING
  // ==========================================
  _playBuffer(key, { gain = 0.8, position = null, rate = 1.0, reverb = true } = {}) {
    if (!this.ctx || !this.sfxDryGain || this.ctx.state !== 'running') return false;
    const buffer = this.buffers.get(key);
    if (!buffer) return false;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;

    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(g);

    if (position && typeof position.x === 'number') {
      const panner = this._createPanner(position);
      g.connect(panner);
      panner.connect(this.sfxDryGain);
      if (reverb) {
        for (const entry of Object.values(this.reverbGains)) {
          if (entry) panner.connect(entry.convolver);
        }
      }
    } else {
      g.connect(this.sfxDryGain);
      if (reverb) {
        for (const entry of Object.values(this.reverbGains)) {
          if (entry) g.connect(entry.convolver);
        }
      }
    }

    src.start(0);
    return true;
  }

  // ==========================================
  // SOUND EFFECTS
  // ==========================================

  /**
   * Plays randomized walking (85%) or heavier running (95%) footsteps with room reverb.
   */
  playFootstep(isRunning = false) {
    let idx = Math.floor(Math.random() * 4);
    if (idx === this._lastStepIdx) idx = (idx + 1) % 4;
    this._lastStepIdx = idx;

    const prefix = isRunning ? 'step_run_' : 'step_walk_';
    const gain = isRunning ? MIX.runStep : MIX.walkStep;
    const rate = 0.95 + Math.random() * 0.1;
    this._playBuffer(`${prefix}${idx + 1}`, { gain, rate, reverb: true });
  }

  /**
   * Tactile flashlight tail-switch click.
   */
  playFlashlightClick(on) {
    this._playBuffer('flashlight_click', {
      gain: MIX.interaction,
      rate: on ? 1.05 : 0.92,
      reverb: false,
    });
  }

  /**
   * Physical UI / terminal button click.
   */
  playButtonClick(position = null) {
    this._playBuffer('keyboard_click', {
      gain: MIX.interaction * 0.85,
      position,
      rate: 0.97 + Math.random() * 0.06,
      reverb: Boolean(position),
    });
  }

  /**
   * Paper rustling when inspecting research notes.
   */
  playInteractNote(position = null) {
    this._playBuffer('paper_rustle', {
      gain: MIX.interaction,
      position,
      rate: 0.96 + Math.random() * 0.08,
      reverb: true,
    });
  }

  /**
   * Physical keyboard / terminal interaction click.
   */
  playTerminalBeep(position = null) {
    this._playBuffer('keyboard_click', {
      gain: MIX.interaction,
      position,
      rate: 0.96 + Math.random() * 0.08,
      reverb: Boolean(position),
    });
  }

  /**
   * Metallic desk drawer slide sound.
   */
  playDrawerSlide(position = null) {
    this._playBuffer('drawer_slide', {
      gain: MIX.doorDrawer,
      position,
      rate: 0.97 + Math.random() * 0.06,
      reverb: true,
    });
  }

  /**
   * Rigid plastic keycard pickup sound.
   */
  playItemPickup(position = null) {
    this._playBuffer('keycard_plastic', {
      gain: MIX.interaction,
      position,
      reverb: true,
    });
    this._playBuffer('puzzle_success', {
      gain: MIX.puzzleFeedback * 0.55,
      reverb: false,
    });
  }

  /**
   * Metallic door opening & closing foley.
   */
  playDoorOpen(position = null) {
    this._playBuffer('door_open', {
      gain: MIX.doorDrawer,
      position,
      reverb: true,
    });
  }

  playDoorClose(position = null) {
    this._playBuffer('door_close', {
      gain: MIX.doorDrawer,
      position,
      reverb: true,
    });
  }

  /**
   * Landmark inspection or locked door feedback.
   */
  playAlertBeep(isLocked = false, position = null) {
    if (isLocked) {
      this.playAccessDenied(position);
    } else {
      this.playTerminalBeep(position);
    }
  }

  /**
   * Locked door / unsuccessful puzzle attempt sound.
   */
  playAccessDenied(position = null) {
    this._playBuffer('puzzle_fail', {
      gain: MIX.puzzleFeedback,
      position,
      reverb: true,
    });
  }

  /**
   * Subtle positional environmental soundscape:
   * - Distant patrolling guard footsteps in Sector B Hallway
   * - Quiet Control Room keyboard typing (active after power restoration) & telemetry relays
   * - Subtle radio static chirps, muffled background scientist voices, & occasional chair swivels
   * Routed through existing sfxDryGain / ambienceFadeGain so volume sliders & Mute govern it seamlessly.
   */
  _startEnvironmentalFoleyLoop() {
    if (this._envFoleyStarted || !this.ctx) return;
    this._envFoleyStarted = true;

    const scheduleNext = () => {
      const delayMs = 2100 + Math.random() * 2600;
      this._envFoleyTimer = window.setTimeout(() => {
        if (!this.ctx || !this._envFoleyStarted) return;
        if (this.mode === 'playing' && this.ctx.state === 'running') {
          this._emitSubtleEnvironmentalEvent();
        }
        scheduleNext();
      }, delayMs);
    };
    scheduleNext();
  }

  _emitSubtleEnvironmentalEvent() {
    const roll = Math.random();

    if (roll < 0.28) {
      // Distant hallway guard footsteps (2–3 soft steps)
      const zPos = -10.0 - Math.random() * 9.0;
      const pos = { x: -0.6, y: 0.1, z: zPos };
      for (let i = 0; i < 3; i++) {
        window.setTimeout(() => {
          if (this.mode !== 'playing') return;
          const stepKey = `step_walk_${1 + ((i + Math.floor(Math.random() * 4)) % 4)}`;
          this._playBuffer(stepKey, { gain: 0.1, rate: 0.94, position: pos, reverb: true });
        }, i * 520);
      }
    } else if (roll < 0.5 && this.powerRestored) {
      // Quiet Control Room keyboard typing burst once facility power is restored
      const pos = { x: 5.1, y: 0.95, z: -8.6 };
      const clicks = 4 + Math.floor(Math.random() * 4);
      for (let i = 0; i < clicks; i++) {
        window.setTimeout(() => {
          if (this.mode !== 'playing') return;
          this._playBuffer('keyboard_click', {
            gain: 0.075,
            rate: 1.05 + Math.random() * 0.2,
            position: pos,
            reverb: true,
          });
        }, i * 115);
      }
    } else if (roll < 0.7) {
      // Subtle patrolling security radio squelch chirp
      this._playSpatialTonePulse({
        pos: { x: 0, y: 1.5, z: -13.5 },
        freq: 1480,
        dur: 0.08,
        gain: 0.025,
        isNoise: true,
      });
    } else if (roll < 0.86) {
      // Soft chair swivel creak in Control Room / Lab wing
      const pos = Math.random() > 0.5 ? { x: 5.1, y: 0.45, z: -9.4 } : { x: -4.2, y: 0.45, z: 1.8 };
      this._playSpatialTonePulse({ pos, freq: 195, dur: 0.18, gain: 0.032, isNoise: false });
    } else {
      // Quiet muffled distant Control Room voice murmur / telemetry relay click
      this._playSpatialTonePulse({
        pos: { x: 6.4, y: 1.45, z: -12.8 },
        freq: 260,
        dur: 0.34,
        gain: 0.024,
        isNoise: true,
      });
    }
  }

  _playSpatialTonePulse({ pos, freq = 320, dur = 0.15, gain = 0.03, isNoise = false }) {
    if (!this.ctx || !this.sfxDryGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const panner = this._createPanner(pos, 1.8, 20, 1.3);
    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.0001, now);
    out.gain.linearRampToValueAtTime(gain, now + 0.025);
    out.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    out.connect(panner);
    panner.connect(this.sfxDryGain);

    if (isNoise) {
      const len = Math.max(128, Math.floor(this.ctx.sampleRate * dur));
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * 0.7;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = freq;
      bp.Q.value = 3.2;
      src.connect(bp);
      bp.connect(out);
      src.start(now);
      src.stop(now + dur + 0.02);
    } else {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.72, now + dur);
      osc.connect(out);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }
  }

  /**
   * Level-5 Master Keycard swipe confirmation & final security clearance harmonic chime.
   */
  playFinalClearanceGranted(position = null) {
    this._playBuffer('keycard_plastic', { gain: MIX.interaction, position, reverb: true });
    if (!this.ctx || !this.sfxDryGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((hz, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = hz;
      const t0 = now + idx * 0.075;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.08, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.36);
      osc.connect(g);
      g.connect(this.sfxDryGain);
      osc.start(t0);
      osc.stop(t0 + 0.38);
    });
  }

  /**
   * Successful badge authorization + metallic door opening.
   */
  playAccessGranted(position = null) {
    this._playBuffer('puzzle_success', {
      gain: MIX.puzzleFeedback,
      position,
      reverb: true,
    });
    this.playDoorOpen(position);
  }

  /**
   * Subtle confirmation sound for solving a terminal/cipher puzzle.
   */
  playPuzzleSuccess(position = null) {
    this._playBuffer('puzzle_success', {
      gain: MIX.puzzleFeedback,
      position,
      reverb: true,
    });
  }

  /**
   * Heavy electrical breaker switch clunk.
   */
  playSwitchClick(on, position = null) {
    this._playBuffer('breaker_switch', {
      gain: MIX.interaction,
      position,
      rate: on ? 1.06 : 0.9,
      reverb: true,
    });
  }

  /**
   * Fault thud for invalid breaker configuration.
   */
  playPowerWarning(position = null) {
    this._playBuffer('puzzle_fail', {
      gain: MIX.puzzleFeedback,
      position,
      reverb: true,
    });
  }

  /**
   * Subtle mechanical click/hum when opening electrical breaker panel.
   */
  playElectricalHum(position = null) {
    this._playBuffer('breaker_switch', {
      gain: MIX.interaction * 0.65,
      position,
      rate: 0.85,
      reverb: true,
    });
  }

  /**
   * Heavy machinery startup + subtle success confirmation when facility power is restored.
   */
  playPowerRestore(position = null) {
    this._playBuffer('power_startup', {
      gain: MIX.doorDrawer,
      position,
      reverb: true,
    });
    window.setTimeout(() => {
      this._playBuffer('puzzle_success', {
        gain: MIX.puzzleFeedback,
        reverb: false,
      });
    }, 550);
  }

  /**
   * Heavy pneumatic/metallic blast door opening + mechanical lock release.
   */
  playBlastDoorOpen(position = null) {
    this._playBuffer('power_startup', {
      gain: 0.42,
      position,
      rate: 0.78,
      reverb: true,
    });
    this._playBuffer('door_open', {
      gain: MIX.doorDrawer,
      position,
      rate: 0.84,
      reverb: true,
    });
  }

  /**
   * Subtle, non-jarring atmospheric emergency klaxon pulse during the escape sequence.
   */
  startEmergencyAlarm() {
    if (!this.ctx || !this.sfxBus || this._alarmTimer) return;
    const now = this.ctx.currentTime;
    this._alarmGain = this.ctx.createGain();
    this._alarmGain.gain.setValueAtTime(1.0, now);
    this._alarmGain.connect(this.sfxBus);

    const pulseTone = () => {
      if (!this.ctx || !this._alarmGain || this.ctx.state !== 'running') return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(490, t);
      osc.frequency.exponentialRampToValueAtTime(360, t + 0.62);

      filter.type = 'lowpass';
      filter.frequency.value = 1100;

      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.085, t + 0.08);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);

      osc.connect(filter);
      filter.connect(env);
      env.connect(this._alarmGain);
      osc.start(t);
      osc.stop(t + 0.8);
    };

    pulseTone();
    this._alarmTimer = window.setInterval(pulseTone, 2400);
  }

  fadeOutEmergencyAlarm(durationSec = 3.0) {
    if (this._alarmTimer) {
      window.clearInterval(this._alarmTimer);
      this._alarmTimer = null;
    }
    if (this._alarmGain && this.ctx) {
      const now = this.ctx.currentTime;
      this._alarmGain.gain.setTargetAtTime(0.0, now, Math.max(0.2, durationSec / 3));
    }
  }

  stopEmergencyAlarm() {
    if (this._alarmTimer) {
      window.clearInterval(this._alarmTimer);
      this._alarmTimer = null;
    }
    if (this._alarmGain) {
      try {
        this._alarmGain.disconnect();
      } catch {
        // Ignore already disconnected node
      }
      this._alarmGain = null;
    }
  }

  _getVictoryBusLevel() {
    if (this.musicVolume <= 0.001) return 0;
    return Math.min(0.92, 0.56 + this.musicVolume * 0.36);
  }

  /**
   * Plays an original ~20.6s cinematic sci-fi victory soundtrack starting immediately upon
   * crossing the exit door, escalating across the story captions, peaking cleanly at 11.4s
   * on THE LAST SIGNAL — TRANSMISSION TERMINATED, and tapering into playVictoryCelebration().
   */
  playEndingCinematicSoundtrack() {
    if (this._endingTitlePlayed || !this.ctx || !this.masterGain) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    this._endingTitlePlayed = true;
    this.stopEmergencyAlarm();

    const now = this.ctx.currentTime;
    if (this.musicFadeGain) {
      this.musicFadeGain.gain.cancelScheduledValues(now);
      this.musicFadeGain.gain.setValueAtTime(this.musicFadeGain.gain.value, now);
      this.musicFadeGain.gain.linearRampToValueAtTime(0.0, now + 0.08);
    }
    if (this.ambienceFadeGain) {
      this.ambienceFadeGain.gain.cancelScheduledValues(now);
      this.ambienceFadeGain.gain.setValueAtTime(this.ambienceFadeGain.gain.value, now);
      this.ambienceFadeGain.gain.linearRampToValueAtTime(0.0, now + 0.08);
    }

    const endingBus = this.ctx.createGain();
    endingBus.gain.setValueAtTime(0.0001, now);
    endingBus.gain.linearRampToValueAtTime(this._getVictoryBusLevel() * 0.88, now + 0.06);
    endingBus.connect(this.masterGain);
    this._endingBus = endingBus;

    const hall = this.ctx.createConvolver();
    hall.buffer = this._createImpulseResponse(2.7, 2.0, 4600);
    const hallWet = this.ctx.createGain();
    hallWet.gain.value = 0.42;
    hall.connect(hallWet);
    hallWet.connect(endingBus);

    // Subtle stereo slap/echo delay for spacious sci-fi synth leads & arps
    const delay = this.ctx.createDelay(1.0);
    delay.delayTime.value = 0.388; // Dotted 8th feel at 116 BPM
    const delayFb = this.ctx.createGain();
    delayFb.gain.value = 0.34;
    const delayTone = this.ctx.createBiquadFilter();
    delayTone.type = 'lowpass';
    delayTone.frequency.value = 2400;
    const delayOut = this.ctx.createGain();
    delayOut.gain.value = 0.32;
    delay.connect(delayTone);
    delayTone.connect(delayFb);
    delayFb.connect(delay);
    delayTone.connect(delayOut);
    delayOut.connect(endingBus);

    const dry = this.ctx.createGain();
    dry.gain.value = 0.82;
    dry.connect(endingBus);
    this._endingNodes.push(hall, hallWet, delay, delayFb, delayTone, delayOut, dry);

    // --- SCI-FI CINEMATIC INSTRUMENTS ---
    const playSubImpact = (when, peak = 0.52, dur = 1.65) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(118, when);
      osc.frequency.exponentialRampToValueAtTime(34, when + 0.32);

      const drive = this.ctx.createOscillator();
      drive.type = 'triangle';
      drive.frequency.setValueAtTime(118, when);
      drive.frequency.exponentialRampToValueAtTime(34, when + 0.32);
      const dGain = this.ctx.createGain();
      dGain.gain.value = 0.35;

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(peak, when + 0.015);
      env.gain.exponentialRampToValueAtTime(0.0001, when + dur);

      osc.connect(env);
      drive.connect(dGain);
      dGain.connect(env);
      env.connect(dry);
      env.connect(hall);
      osc.start(when);
      drive.start(when);
      osc.stop(when + dur + 0.05);
      drive.stop(when + dur + 0.05);
      this._endingNodes.push(osc, drive, dGain, env);

      // Filtered atmospheric impact tail
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * 1.1);
      const buf = this.ctx.createBuffer(2, len, sr);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = buf;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1600, when);
      lp.frequency.exponentialRampToValueAtTime(180, when + 1.0);
      const nEnv = this.ctx.createGain();
      nEnv.gain.setValueAtTime(0.22, when);
      nEnv.gain.exponentialRampToValueAtTime(0.0001, when + 1.05);
      nSrc.connect(lp);
      lp.connect(nEnv);
      nEnv.connect(hall);
      nSrc.start(when);
      nSrc.stop(when + 1.12);
      this._endingNodes.push(nSrc, lp, nEnv);
    };

    const playWarmPad = (freqs, when, dur, cutoffStart = 550, cutoffEnd = 1600, level = 0.072) => {
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(level, when + Math.min(0.9, dur * 0.28));
      env.gain.setValueAtTime(level * 0.92, when + Math.max(1.0, dur - 0.7));
      env.gain.exponentialRampToValueAtTime(0.0001, when + dur);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 1.2;
      filter.frequency.setValueAtTime(cutoffStart, when);
      filter.frequency.exponentialRampToValueAtTime(cutoffEnd, when + dur * 0.85);

      filter.connect(env);
      env.connect(dry);
      env.connect(hall);
      this._endingNodes.push(filter, env);

      freqs.forEach((f, idx) => {
        [-8, 8].forEach((det) => {
          const osc = this.ctx.createOscillator();
          osc.type = idx === 0 ? 'sawtooth' : 'triangle';
          osc.frequency.setValueAtTime(f, when);
          osc.detune.value = det + idx * 1.5;
          osc.connect(filter);
          osc.start(when);
          osc.stop(when + dur + 0.08);
          this._endingNodes.push(osc);
        });
      });
    };

    const playPulseBass = (freq, when, dur, cutoff = 750, level = 0.145) => {
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(level, when + 0.012);
      env.gain.exponentialRampToValueAtTime(level * 0.25, when + dur * 0.75);
      env.gain.exponentialRampToValueAtTime(0.0001, when + dur);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 2.6;
      filter.frequency.setValueAtTime(cutoff * 1.6, when);
      filter.frequency.exponentialRampToValueAtTime(Math.max(180, cutoff * 0.45), when + dur);

      const o1 = this.ctx.createOscillator();
      o1.type = 'sawtooth';
      o1.frequency.setValueAtTime(freq, when);
      const o2 = this.ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.setValueAtTime(freq, when);

      o1.connect(filter);
      o2.connect(filter);
      filter.connect(env);
      env.connect(dry);
      o1.start(when);
      o2.start(when);
      o1.stop(when + dur + 0.04);
      o2.stop(when + dur + 0.04);
      this._endingNodes.push(o1, o2, filter, env);
    };

    const playSynthLead = (freq, when, dur, cutoff = 3200, level = 0.115, useDelay = true) => {
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(level, when + 0.035);
      env.gain.setValueAtTime(level * 0.82, when + Math.max(0.06, dur - 0.14));
      env.gain.exponentialRampToValueAtTime(0.0001, when + dur);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 1.9;
      filter.frequency.setValueAtTime(cutoff * 0.45, when);
      filter.frequency.exponentialRampToValueAtTime(cutoff, when + 0.08);
      filter.frequency.exponentialRampToValueAtTime(Math.max(600, cutoff * 0.55), when + dur);

      const o1 = this.ctx.createOscillator();
      o1.type = 'sawtooth';
      o1.frequency.setValueAtTime(freq * 0.992, when);
      o1.frequency.exponentialRampToValueAtTime(freq, when + 0.035);
      o1.detune.value = -9;

      const o2 = this.ctx.createOscillator();
      o2.type = 'sawtooth';
      o2.frequency.setValueAtTime(freq, when);
      o2.detune.value = 9;

      const o3 = this.ctx.createOscillator();
      o3.type = 'triangle';
      o3.frequency.setValueAtTime(freq * 0.5, when);
      const o3g = this.ctx.createGain();
      o3g.gain.value = 0.35;

      if (dur > 0.35) {
        const lfo = this.ctx.createOscillator();
        const lfoG = this.ctx.createGain();
        lfo.frequency.value = 5.4;
        lfoG.gain.value = 6.0;
        lfo.connect(lfoG);
        lfoG.connect(o1.detune);
        lfoG.connect(o2.detune);
        lfo.start(when + 0.12);
        lfo.stop(when + dur + 0.05);
        this._endingNodes.push(lfo, lfoG);
      }

      o1.connect(filter);
      o2.connect(filter);
      o3.connect(o3g);
      o3g.connect(filter);
      filter.connect(env);
      env.connect(dry);
      env.connect(hall);
      if (useDelay) env.connect(delay);

      [o1, o2, o3].forEach((o) => {
        o.start(when);
        o.stop(when + dur + 0.05);
      });
      this._endingNodes.push(o1, o2, o3, o3g, filter, env);
    };

    const playArp = (freq, when, dur = 0.22, cutoff = 2200, level = 0.068) => {
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(level, when + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, when + dur);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 2.4;
      filter.frequency.setValueAtTime(cutoff, when);
      filter.frequency.exponentialRampToValueAtTime(Math.max(450, cutoff * 0.32), when + dur);

      const o1 = this.ctx.createOscillator();
      o1.type = 'sawtooth';
      o1.frequency.setValueAtTime(freq, when);
      const o2 = this.ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.setValueAtTime(freq * 2, when);
      const o2g = this.ctx.createGain();
      o2g.gain.value = 0.28;

      o1.connect(filter);
      o2.connect(o2g);
      o2g.connect(filter);
      filter.connect(env);
      env.connect(dry);
      env.connect(delay);
      env.connect(hall);
      o1.start(when);
      o2.start(when);
      o1.stop(when + dur + 0.04);
      o2.stop(when + dur + 0.04);
      this._endingNodes.push(o1, o2, o2g, filter, env);
    };

    const playCinemaKick = (when, level = 0.38) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, when);
      osc.frequency.exponentialRampToValueAtTime(42, when + 0.07);

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(level, when + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, when + 0.36);

      osc.connect(env);
      env.connect(dry);
      env.connect(hall);
      osc.start(when);
      osc.stop(when + 0.4);
      this._endingNodes.push(osc, env);
    };

    const playCinemaSnare = (when, level = 0.16, deep = false) => {
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * (deep ? 0.32 : 0.2));
      const buf = this.ctx.createBuffer(1, len, sr);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * (deep ? 0.09 : 0.05)));
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = deep ? 1200 : 2100;
      bp.Q.value = 0.8;

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(level, when);
      env.gain.exponentialRampToValueAtTime(0.0001, when + (deep ? 0.31 : 0.19));

      const body = this.ctx.createOscillator();
      body.type = 'triangle';
      body.frequency.setValueAtTime(deep ? 175 : 220, when);
      body.frequency.exponentialRampToValueAtTime(92, when + 0.09);
      const bEnv = this.ctx.createGain();
      bEnv.gain.setValueAtTime(level * 0.85, when);
      bEnv.gain.exponentialRampToValueAtTime(0.0001, when + 0.14);

      src.connect(bp);
      bp.connect(env);
      env.connect(dry);
      env.connect(hall);
      body.connect(bEnv);
      bEnv.connect(dry);
      src.start(when);
      body.start(when);
      src.stop(when + (deep ? 0.34 : 0.22));
      body.stop(when + 0.16);
      this._endingNodes.push(src, bp, env, body, bEnv);
    };

    const playNoiseRiser = (when, dur, peak = 0.15) => {
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * dur);
      const buf = this.ctx.createBuffer(2, len, sr);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.6;
      bp.frequency.setValueAtTime(260, when);
      bp.frequency.exponentialRampToValueAtTime(4200, when + dur);

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.exponentialRampToValueAtTime(peak, when + dur * 0.94);
      env.gain.exponentialRampToValueAtTime(0.0001, when + dur);

      src.connect(bp);
      bp.connect(env);
      env.connect(hall);
      src.start(when);
      src.stop(when + dur + 0.04);
      this._endingNodes.push(src, bp, env);
    };

    const playCrash = (when, dur = 2.4, peak = 0.18) => {
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * dur);
      const buf = this.ctx.createBuffer(2, len, sr);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 3200;
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(peak, when + 0.018);
      env.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      src.connect(hp);
      hp.connect(env);
      env.connect(dry);
      env.connect(hall);
      src.start(when);
      src.stop(when + dur + 0.05);
      this._endingNodes.push(src, hp, env);
    };

    const playRadioSignal = (when, dur = 1.6, baseHz = 865.6) => {
      // Subtle atmospheric radio transmission shimmer + filtered air carrier breath
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * dur);
      const buf = this.ctx.createBuffer(2, len, sr);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = buf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 6.5;
      bp.frequency.setValueAtTime(1200, when);
      bp.frequency.exponentialRampToValueAtTime(2400, when + dur * 0.6);
      const nEnv = this.ctx.createGain();
      nEnv.gain.setValueAtTime(0.0001, when);
      nEnv.gain.linearRampToValueAtTime(0.032, when + 0.25);
      nEnv.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      nSrc.connect(bp);
      bp.connect(nEnv);
      nEnv.connect(hall);
      nSrc.start(when);
      nSrc.stop(when + dur + 0.04);

      const carrier = this.ctx.createOscillator();
      carrier.type = 'sine';
      carrier.frequency.setValueAtTime(baseHz * 0.995, when);
      carrier.frequency.exponentialRampToValueAtTime(baseHz * 1.002, when + dur * 0.5);
      const cEnv = this.ctx.createGain();
      cEnv.gain.setValueAtTime(0.0001, when);
      cEnv.gain.linearRampToValueAtTime(0.028, when + 0.3);
      cEnv.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      carrier.connect(cEnv);
      cEnv.connect(delay);
      cEnv.connect(hall);
      carrier.start(when);
      carrier.stop(when + dur + 0.05);
      this._endingNodes.push(nSrc, bp, nEnv, carrier, cEnv);
    };

    const playBellSparkle = (freq, when, dur = 1.5, level = 0.085) => {
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(level, when + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, when);
      o.connect(env);
      env.connect(delay);
      env.connect(hall);
      o.start(when);
      o.stop(when + dur + 0.04);
      this._endingNodes.push(o, env);
    };

    const playTitleApplauseWash = (when, dur = 7.4, peak = 0.13) => {
      if (!this.sfxBus) return;
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * dur);
      const buf = this.ctx.createBuffer(2, len, sr);
      for (let ch = 0; ch < 2; ch++) {
        const data = buf.getChannelData(ch);
        for (let c = 0; c < 720; c++) {
          const offset = Math.floor(Math.random() * (len - 2600));
          const clapLen = 850 + Math.floor(Math.random() * 1150);
          const amp = 0.07 + Math.random() * 0.12;
          for (let j = 0; j < clapLen && offset + j < len; j++) {
            data[offset + j] += (Math.random() * 2 - 1) * amp * Math.exp((-j / clapLen) * 4.8);
          }
        }
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1520;
      bp.Q.value = 0.65;
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(peak, when + 0.35);
      env.gain.setValueAtTime(peak * 0.85, when + dur - 2.2);
      env.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      src.connect(bp);
      bp.connect(env);
      env.connect(this.sfxBus);
      env.connect(hall);
      src.start(when);
      src.stop(when + dur + 0.05);
      this._endingNodes.push(src, bp, env);
    };

    // --- 20.6s SCI-FI CINEMATIC ESCAPE -> CLIMAX SCORE ---
    // Exact beat grid so Beat 22 lands precisely at t = 11.40s (THE LAST SIGNAL title & fireworks!)
    const t0 = now + 0.02;
    const beat = 11.4 / 22; // 0.51818s per beat (~115.8 BPM)

    const G1 = 49.00, A1 = 55.00, B1 = 61.74, D2 = 73.42, E2 = 82.41, G2 = 98.00, A2 = 110.00, B2 = 123.47, Cs3 = 138.59;
    const D3 = 146.83, E3 = 164.81, Fs3 = 185.00, G3 = 196.00, A3 = 220.00, B3 = 246.94, Cs4 = 277.18;
    const D4 = 293.66, E4 = 329.63, Fs4 = 369.99, G4 = 392.00, A4 = 440.00, B4 = 493.88, Cs5 = 554.37;
    const D5 = 587.33, E5 = 659.25, Fs5 = 739.99, G5 = 783.99, A5 = 880.00, B5 = 987.77, Cs6 = 1108.73, D6 = 1174.66;
    const Fs6 = 1479.98, A6 = 1760.00;

    // PHASE 1 (Beats 0..10, 0.0s..5.2s): Immediate Impact, Mysterious Escape & Rising Synth Theme
    playSubImpact(t0, 0.54, 1.85);
    playRadioSignal(t0 + 0.12, 1.8, 865.6);
    playWarmPad([B2, Fs3, A3, Cs4, D4], t0, beat * 6.2, 420, 1200, 0.075);
    playWarmPad([G2, D3, Fs3, A3, B3], t0 + beat * 6, beat * 6.2, 580, 1550, 0.078);

    // Pulsing synth bass (8th notes) + subtle heartbeat kick
    for (let step = 0; step < 24; step++) {
      const st = t0 + step * beat * 0.5;
      const bassNote = step < 12 ? B1 : G1;
      const cutoff = 420 + step * 28;
      playPulseBass(bassNote, st, beat * 0.44, cutoff, step === 0 ? 0.08 : 0.13);
      if (step % 4 === 0 && step > 0) playCinemaKick(st, 0.25);
    }

    // Uplifting futuristic melody motif (enters cleanly at Beat 2 after initial impact breath)
    playSynthLead(Fs4, t0 + beat * 2.0, beat * 1.4, 2100, 0.105);
    playSynthLead(A4, t0 + beat * 3.5, beat * 0.5, 2200, 0.1);
    playSynthLead(B4, t0 + beat * 4.0, beat * 1.8, 2400, 0.115);
    playSynthLead(D5, t0 + beat * 6.0, beat * 1.4, 2600, 0.12);
    playSynthLead(Cs5, t0 + beat * 7.5, beat * 0.5, 2500, 0.11);
    playSynthLead(A4, t0 + beat * 8.0, beat * 1.8, 2400, 0.11);
    playSynthLead(Fs4, t0 + beat * 10.0, beat * 1.8, 2200, 0.105);

    // PHASE 2 (Beats 12..22, 6.2s..11.4s): Escalating Energy, Arps, Radio Echo & Riser into Title Drop
    playWarmPad([E2, B2, E3, G3, B3, D4], t0 + beat * 12, beat * 4.2, 850, 2100, 0.082);
    playWarmPad([A2, E3, A3, D4, E4, Cs5], t0 + beat * 16, beat * 5.6, 1100, 3200, 0.092);

    // Radio shimmer synced with "Another signal was received." (~8.9s = Beat 17.2)
    playRadioSignal(t0 + beat * 17.1, 1.85, 880.0);

    // Accelerating arpeggios & driving bass through Beats 12..21.5
    const arpPattern = [B3, D4, Fs4, A4, D5, A4, Fs4, D4];
    for (let step = 24; step < 43; step++) {
      const st = t0 + step * beat * 0.5;
      const bassNote = step < 32 ? E2 : A1;
      const progress = (step - 24) / 19;
      playPulseBass(bassNote, st, beat * 0.45, 950 + progress * 1200, 0.145);
      playArp(arpPattern[step % arpPattern.length], st, beat * 0.34, 1500 + progress * 2200, 0.055 + progress * 0.03);
      if (step % 2 === 0) playCinemaKick(st, 0.28 + progress * 0.08);
      if (step % 4 === 2) playCinemaSnare(st, 0.11 + progress * 0.07, true);
    }

    // Rising synth melody climbing toward Beat 22 vacuum
    playSynthLead(G4, t0 + beat * 12.0, beat * 1.4, 2700, 0.12);
    playSynthLead(A4, t0 + beat * 13.5, beat * 0.5, 2800, 0.12);
    playSynthLead(B4, t0 + beat * 14.0, beat * 1.8, 3000, 0.125);
    playSynthLead(Cs5, t0 + beat * 16.0, beat * 1.4, 3300, 0.13);
    playSynthLead(D5, t0 + beat * 17.5, beat * 0.5, 3500, 0.135);
    playSynthLead(E5, t0 + beat * 18.0, beat * 1.5, 3800, 0.14);
    playSynthLead(A5, t0 + beat * 19.5, beat * 1.9, 4100, 0.145);

    // Noise riser & rapid cinematic build hits on Beats 18..21.5 -> dramatic half-beat breath!
    playNoiseRiser(t0 + beat * 17.5, beat * 4.0, 0.17);
    [18, 19, 20, 20.5, 21, 21.25, 21.5].forEach((bPos, i) => {
      playCinemaSnare(t0 + beat * bPos, 0.12 + i * 0.018, false);
    });

    // PHASE 3 (Beat 22 EXACT = 11.40s -> 20.5s): SPECTACULAR SCI-FI CLIMAX ON TITLE & FIREWORKS!
    const cl = t0 + beat * 22;
    playSubImpact(cl, 0.58, 2.0);
    playCrash(cl, 2.6, 0.2);
    playCinemaKick(cl, 0.44);
    playCinemaSnare(cl, 0.22, true);
    playTitleApplauseWash(cl + 0.06, 7.6, 0.135);
    [D5, Fs5, A5, D6, Fs6, A6].forEach((cf, i) => playBellSparkle(cf, cl + i * 0.055, 1.5, 0.095));

    // Expansive triumphant D-Major synth pad progression (D -> A/C# -> Bm7 -> Gmaj7 -> A -> Dmaj9)
    playWarmPad([D3, A3, D4, Fs4, A4, E5], cl, beat * 4.1, 2400, 3600, 0.098);
    playWarmPad([Cs3, A3, E4, A4, Cs5], cl + beat * 4, beat * 2.1, 2400, 3600, 0.092);
    playWarmPad([B2, Fs3, B3, D4, A4], cl + beat * 6, beat * 2.1, 2400, 3800, 0.092);
    playWarmPad([G2, D3, G3, B3, D4, Fs4], cl + beat * 8, beat * 4.1, 2500, 4000, 0.095);
    playWarmPad([A2, E3, A3, D4, E4, Cs5], cl + beat * 12, beat * 2.1, 2600, 4200, 0.095);
    playWarmPad([D3, A3, D4, Fs4, A4, E5], cl + beat * 14, beat * 4.0, 2200, 1400, 0.088);

    // Driving anthem rhythm & soaring high synth arps across Beats 22..38 (11.4s..19.7s)
    const climaxArp = [D5, Fs5, A5, D6, A5, Fs5, D5, A5];
    for (let step = 0; step < 32; step++) {
      const st = cl + step * beat * 0.5;
      let bFreq = D2;
      if (step >= 8 && step < 12) bFreq = Cs3 * 0.5;
      else if (step >= 12 && step < 16) bFreq = B1;
      else if (step >= 16 && step < 24) bFreq = G1;
      else if (step >= 24 && step < 28) bFreq = A1;

      const fadeVel = step > 27 ? 0.55 : 1.0;
      playPulseBass(bFreq, st, beat * 0.45, 2200, 0.16 * fadeVel);
      playArp(climaxArp[step % climaxArp.length], st, beat * 0.36, 3600, 0.075 * fadeVel);

      if (step % 2 === 0 && step < 29) playCinemaKick(st, 0.36 * fadeVel);
      if (step % 4 === 2 && step < 29) playCinemaSnare(st, 0.17 * fadeVel, true);
      if (step === 16) {
        // Second firework cannon volley hit at Beat 30 (~15.55s)
        playCrash(st, 2.2, 0.17);
        playSubImpact(st, 0.44, 1.4);
        [D5, A5, D6, Fs6].forEach((cf, i) => playBellSparkle(cf, st + i * 0.06, 1.35, 0.09));
      }
    }

    // Soaring memorable D-Major sci-fi anthem lead melody
    playSynthLead(D5, cl, beat * 1.45, 4200, 0.145);
    playSynthLead(Fs5, cl + beat * 1.5, beat * 0.5, 4200, 0.14);
    playSynthLead(A5, cl + beat * 2.0, beat * 1.45, 4400, 0.155);
    playSynthLead(D6, cl + beat * 3.5, beat * 1.9, 4600, 0.165);
    playSynthLead(Cs6, cl + beat * 5.5, beat * 0.5, 4400, 0.15);
    playSynthLead(A5, cl + beat * 6.0, beat * 1.8, 4300, 0.15);

    playSynthLead(B5, cl + beat * 8.0, beat * 1.45, 4400, 0.155);
    playSynthLead(G5, cl + beat * 9.5, beat * 0.5, 4200, 0.145);
    playSynthLead(A5, cl + beat * 10.0, beat * 1.45, 4300, 0.15);
    playSynthLead(Fs5, cl + beat * 11.5, beat * 0.5, 4200, 0.145);
    playSynthLead(E5, cl + beat * 12.0, beat * 1.8, 4200, 0.15);
    playSynthLead(D5, cl + beat * 14.0, beat * 3.2, 3600, 0.14);

    // Gentle luminous chime shimmer + smooth fade-out before playVictoryCelebration() at 20.6s
    [D6, Fs6, A6].forEach((cf, i) => playBellSparkle(cf, cl + beat * 14 + i * 0.25, 1.6, 0.08));
    endingBus.gain.setTargetAtTime(0.0, t0 + 20.05, 0.16);
  }

  /**
   * Plays an energetic ~13.5s orchestral victory fanfare synced with "ESCAPE SUCCESSFUL",
   * followed by a softer uplifting celebration loop while statistics remain visible.
   */
  playVictoryCelebration() {
    if (this._victoryPlayed || !this.ctx || !this.masterGain) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    this._victoryPlayed = true;
    this.stopEmergencyAlarm();

    const now = this.ctx.currentTime;
    if (this.musicFadeGain) {
      this.musicFadeGain.gain.cancelScheduledValues(now);
      this.musicFadeGain.gain.setValueAtTime(this.musicFadeGain.gain.value, now);
      this.musicFadeGain.gain.linearRampToValueAtTime(0.0, now + 0.03);
    }
    if (this.ambienceFadeGain) {
      this.ambienceFadeGain.gain.cancelScheduledValues(now);
      this.ambienceFadeGain.gain.setValueAtTime(this.ambienceFadeGain.gain.value, now);
      this.ambienceFadeGain.gain.linearRampToValueAtTime(0.0, now + 0.03);
    }

    // Dedicated Victory Music Bus (honors Master Volume & Mute via masterGain, plus Music slider)
    const victoryBus = this.ctx.createGain();
    victoryBus.gain.setValueAtTime(this._getVictoryBusLevel(), now);
    victoryBus.connect(this.masterGain);
    this._victoryBus = victoryBus;

    // Rich Concert-Hall Convolver Reverb
    const hall = this.ctx.createConvolver();
    hall.buffer = this._createImpulseResponse(2.3, 2.2, 4600);
    const hallWet = this.ctx.createGain();
    hallWet.gain.value = 0.44;
    hall.connect(hallWet);
    hallWet.connect(victoryBus);
    this._victoryReverb = hall;

    const dry = this.ctx.createGain();
    dry.gain.value = 0.84;
    dry.connect(victoryBus);

    // Sync exact downbeat directly with ESCAPE SUCCESSFUL + confetti burst
    const start = now + 0.035;
    const beat = 60 / 126; // Energetic 126 BPM (~0.4762s per beat)

    // --- ORCHESTRAL SYNTHESIS INSTRUMENTS ---
    const playBrass = (freq, when, dur, gainLevel = 0.145, bright = true) => {
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(gainLevel, when + 0.045);
      env.gain.setValueAtTime(gainLevel * 0.9, when + Math.max(0.08, dur - 0.14));
      env.gain.exponentialRampToValueAtTime(0.0001, when + dur);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 1.8;
      filter.frequency.setValueAtTime(360, when);
      filter.frequency.exponentialRampToValueAtTime(
        Math.min(4400, freq * (bright ? 6.2 : 4.2)),
        when + 0.075
      );
      filter.frequency.exponentialRampToValueAtTime(Math.max(600, freq * 2.4), when + dur);

      const osc1 = this.ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.setValueAtTime(freq * 0.988, when);
      osc1.frequency.exponentialRampToValueAtTime(freq, when + 0.04);
      osc1.detune.value = -7;

      const osc2 = this.ctx.createOscillator();
      osc2.type = 'sawtooth';
      osc2.frequency.setValueAtTime(freq, when);
      osc2.detune.value = 6;

      const osc3 = this.ctx.createOscillator();
      osc3.type = 'sawtooth';
      osc3.frequency.setValueAtTime(freq, when);
      osc3.detune.value = 13;

      const sub = this.ctx.createOscillator();
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(freq * 0.5, when);
      const subGain = this.ctx.createGain();
      subGain.gain.value = 0.42;

      if (dur > 0.45) {
        const lfo = this.ctx.createOscillator();
        const lfoGain = this.ctx.createGain();
        lfo.frequency.value = 5.6;
        lfoGain.gain.value = 5.0;
        lfo.connect(lfoGain);
        lfoGain.connect(osc1.detune);
        lfoGain.connect(osc2.detune);
        lfo.start(when + 0.14);
        lfo.stop(when + dur + 0.05);
        this._victoryNodes.push(lfo, lfoGain);
      }

      osc1.connect(filter);
      osc2.connect(filter);
      osc3.connect(filter);
      sub.connect(subGain);
      subGain.connect(filter);
      filter.connect(env);
      env.connect(dry);
      env.connect(hall);

      [osc1, osc2, osc3, sub].forEach((o) => {
        o.start(when);
        o.stop(when + dur + 0.06);
      });
      this._victoryNodes.push(osc1, osc2, osc3, sub, subGain, filter, env);
    };

    const playStrings = (freqs, when, dur, gainLevel = 0.078) => {
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(gainLevel, when + Math.min(0.22, dur * 0.2));
      env.gain.setValueAtTime(gainLevel * 0.9, when + Math.max(0.25, dur - 0.35));
      env.gain.exponentialRampToValueAtTime(0.0001, when + dur);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 2600;
      filter.connect(env);
      env.connect(dry);
      env.connect(hall);
      this._victoryNodes.push(filter, env);

      freqs.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(f, when);
        osc.detune.value = (idx - 2) * 5;
        osc.connect(filter);
        osc.start(when);
        osc.stop(when + dur + 0.08);
        this._victoryNodes.push(osc);
      });
    };

    const playChime = (freq, when, dur = 1.4, gainLevel = 0.11) => {
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(gainLevel, when + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, when + dur);

      const osc1 = this.ctx.createOscillator();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(freq, when);

      const osc2 = this.ctx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq * 2.0, when);
      const o2Gain = this.ctx.createGain();
      o2Gain.gain.value = 0.32;

      osc1.connect(env);
      osc2.connect(o2Gain);
      o2Gain.connect(env);
      env.connect(dry);
      env.connect(hall);

      osc1.start(when);
      osc2.start(when);
      osc1.stop(when + dur + 0.05);
      osc2.stop(when + dur + 0.05);
      this._victoryNodes.push(osc1, osc2, o2Gain, env);
    };

    const playTimpani = (freq, when, gainLevel = 0.38) => {
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(gainLevel, when + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, when + 0.85);

      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * 1.55, when);
      osc.frequency.exponentialRampToValueAtTime(freq, when + 0.075);

      osc.connect(env);
      env.connect(dry);
      env.connect(hall);
      osc.start(when);
      osc.stop(when + 0.9);
      this._victoryNodes.push(osc, env);
    };

    const playSnare = (when, gainLevel = 0.16) => {
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * 0.18);
      const buf = this.ctx.createBuffer(1, len, sr);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.045));
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buf;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2100;
      bp.Q.value = 0.85;

      const nEnv = this.ctx.createGain();
      nEnv.gain.setValueAtTime(gainLevel, when);
      nEnv.gain.exponentialRampToValueAtTime(0.0001, when + 0.17);

      const body = this.ctx.createOscillator();
      body.type = 'triangle';
      body.frequency.setValueAtTime(210, when);
      body.frequency.exponentialRampToValueAtTime(125, when + 0.06);
      const bEnv = this.ctx.createGain();
      bEnv.gain.setValueAtTime(gainLevel * 0.7, when);
      bEnv.gain.exponentialRampToValueAtTime(0.0001, when + 0.09);

      noise.connect(bp);
      bp.connect(nEnv);
      nEnv.connect(dry);
      nEnv.connect(hall);
      body.connect(bEnv);
      bEnv.connect(dry);

      noise.start(when);
      body.start(when);
      noise.stop(when + 0.2);
      body.stop(when + 0.12);
      this._victoryNodes.push(noise, bp, nEnv, body, bEnv);
    };

    const playCrashCymbal = (when, dur = 2.0, peak = 0.17) => {
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * dur);
      const buf = this.ctx.createBuffer(2, len, sr);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        for (let i = 0; i < len; i++) {
          d[i] = Math.random() * 2 - 1;
        }
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;

      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 3400;

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(peak, when + 0.018);
      env.gain.exponentialRampToValueAtTime(0.0001, when + dur);

      src.connect(hp);
      hp.connect(env);
      env.connect(dry);
      env.connect(hall);
      src.start(when);
      src.stop(when + dur + 0.05);
      this._victoryNodes.push(src, hp, env);
    };

    const playAchievementChime = (when) => {
      if (!this.sfxBus) return;
      const achOut = this.ctx.createGain();
      achOut.gain.value = 0.6;
      achOut.connect(this.sfxBus);
      this._victoryNodes.push(achOut);

      [587.33, 880.0, 1174.66, 1760.0].forEach((f, idx) => {
        const t = when + idx * 0.06;
        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.0001, t);
        env.gain.linearRampToValueAtTime(0.16, t + 0.012);
        env.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);

        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, t);
        osc.connect(env);
        env.connect(achOut);
        env.connect(hall);
        osc.start(t);
        osc.stop(t + 1.2);
        this._victoryNodes.push(osc, env);
      });
    };

    const playCelebrationCrowd = (when, dur = 6.2, peak = 0.16) => {
      if (!this.sfxBus) return;
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * dur);
      const buf = this.ctx.createBuffer(2, len, sr);
      for (let ch = 0; ch < 2; ch++) {
        const data = buf.getChannelData(ch);
        for (let c = 0; c < 650; c++) {
          const offset = Math.floor(Math.random() * (len - 2600));
          const clapLen = 850 + Math.floor(Math.random() * 1150);
          const amp = 0.075 + Math.random() * 0.13;
          for (let j = 0; j < clapLen && offset + j < len; j++) {
            const e = Math.exp((-j / clapLen) * 5.0);
            data[offset + j] += (Math.random() * 2 - 1) * amp * e;
          }
        }
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1550;
      bp.Q.value = 0.65;

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(peak, when + 0.25);
      env.gain.setValueAtTime(peak * 0.88, when + dur - 1.9);
      env.gain.exponentialRampToValueAtTime(0.0001, when + dur);

      src.connect(bp);
      bp.connect(env);
      env.connect(this.sfxBus);
      env.connect(hall);
      src.start(when);
      src.stop(when + dur + 0.05);
      this._victoryNodes.push(src, bp, env);

      // Warm distant crowd cheering harmonic swell ("ahh/yay" formant wash)
      [293.66, 369.99, 440.0, 587.33].forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f * 0.97, when + 0.08);
        osc.frequency.exponentialRampToValueAtTime(f * 1.03, when + 0.75);
        osc.frequency.exponentialRampToValueAtTime(f, when + 2.4);

        const formant = this.ctx.createBiquadFilter();
        formant.type = 'bandpass';
        formant.frequency.value = 700 + idx * 340;
        formant.Q.value = 2.4;

        const cEnv = this.ctx.createGain();
        cEnv.gain.setValueAtTime(0.0001, when + 0.05);
        cEnv.gain.linearRampToValueAtTime(0.028, when + 0.45);
        cEnv.gain.exponentialRampToValueAtTime(0.0001, when + 3.2);

        osc.connect(formant);
        formant.connect(cEnv);
        cEnv.connect(this.sfxBus);
        cEnv.connect(hall);
        osc.start(when + 0.04);
        osc.stop(when + 3.3);
        this._victoryNodes.push(osc, formant, cEnv);
      });
    };

    // --- D MAJOR ENERGETIC VICTORY ANTHEM (0.0s - 13.5s) ---
    const D2 = 73.42, G2 = 98.00, A2 = 110.00, B2 = 123.47;
    const D3 = 146.83, E3 = 164.81, Fs3 = 185.00, G3 = 196.00, A3 = 220.00, B3 = 246.94, Cs4 = 277.18;
    const D4 = 293.66, E4 = 329.63, Fs4 = 369.99, G4 = 392.00, A4 = 440.00, B4 = 493.88, Cs5 = 554.37;
    const D5 = 587.33, E5 = 659.25, Fs5 = 739.99, G5 = 783.99, A5 = 880.00, B5 = 987.77, Cs6 = 1108.73, D6 = 1174.66;
    const Fs6 = 1479.98, A6 = 1760.00, D7 = 2349.32;

    // 1) EXPLOSIVE DOWNBEAT SYNCED WITH "ESCAPE SUCCESSFUL" & CONFETTI BURST (Beats 0..4)
    playCrashCymbal(start, 2.3, 0.19);
    playTimpani(D2, start, 0.45);
    playSnare(start, 0.2);
    playStrings([D3, A3, D4, Fs4, A4, D5], start, beat * 4.2, 0.095);
    playBrass(D4, start, beat * 1.4, 0.15, true);
    playBrass(Fs4, start, beat * 1.4, 0.13, true);
    playBrass(A4, start, beat * 1.4, 0.14, true);
    playBrass(D5, start, beat * 1.5, 0.17, true);
    // Joyful upward chime burst
    [D5, Fs5, A5, D6, Fs6, A6].forEach((cf, i) => playChime(cf, start + i * 0.055, 1.3, 0.11));

    // Cheer & applause immediately celebrate the escape + achievement chime at 0.55s
    playCelebrationCrowd(start + 0.04, 5.8, 0.16);
    playAchievementChime(start + 0.55);

    // Pickup fanfare triplets on Beats 2..4 leading into Main Theme A
    playSnare(start + beat * 2.0, 0.14);
    playSnare(start + beat * 2.5, 0.12);
    playSnare(start + beat * 3.0, 0.15);
    playSnare(start + beat * 3.5, 0.17);
    playSnare(start + beat * 3.75, 0.14);
    playBrass(A4, start + beat * 2.0, beat * 0.45, 0.14, true);
    playBrass(D5, start + beat * 2.5, beat * 0.45, 0.15, true);
    playBrass(E5, start + beat * 3.0, beat * 0.45, 0.155, true);
    playBrass(Fs5, start + beat * 3.5, beat * 0.52, 0.17, true);

    // 2) MAIN HEROIC THEME A (Beats 4..12, ~1.9s..5.7s)
    const bar2 = start + beat * 4;
    playCrashCymbal(bar2, 1.8, 0.15);
    playTimpani(D2, bar2, 0.36);
    playStrings([D3, Fs3, A3, D4, Fs4], bar2, beat * 2.1, 0.085);
    playBrass(G5, bar2, beat * 1.4, 0.175, true);
    playBrass(Fs5, bar2 + beat * 1.5, beat * 0.5, 0.155, true);
    playSnare(bar2 + beat * 1.0, 0.15);

    playTimpani(A2, bar2 + beat * 2.0, 0.3);
    playStrings([Cs4 * 0.5, A3, E4, A4, Cs5], bar2 + beat * 2.0, beat * 2.1, 0.085);
    playBrass(E5, bar2 + beat * 2.0, beat * 0.9, 0.165, true);
    playBrass(Fs5, bar2 + beat * 3.0, beat * 0.5, 0.16, true);
    playBrass(G5, bar2 + beat * 3.5, beat * 0.5, 0.165, true);
    playSnare(bar2 + beat * 2.5, 0.12);
    playSnare(bar2 + beat * 3.0, 0.16);
    playSnare(bar2 + beat * 3.5, 0.14);

    // Beats 8..12 (Bm7 -> Gmaj7)
    const bar3 = start + beat * 8;
    playTimpani(B2, bar3, 0.36);
    playStrings([B2, Fs3, B3, D4, Fs4, A4], bar3, beat * 2.1, 0.088);
    playBrass(A5, bar3, beat * 1.45, 0.18, true);
    playBrass(B5, bar3 + beat * 1.5, beat * 0.5, 0.175, true);
    playChime(D6, bar3, 1.1, 0.1);
    playChime(Fs6, bar3 + beat * 0.5, 1.1, 0.1);
    playSnare(bar3 + beat * 1.0, 0.15);

    playTimpani(G2, bar3 + beat * 2.0, 0.34);
    playStrings([G2, D3, G3, B3, D4, Fs4], bar3 + beat * 2.0, beat * 2.1, 0.088);
    playBrass(G5, bar3 + beat * 2.0, beat * 0.95, 0.165, true);
    playBrass(A5, bar3 + beat * 3.0, beat * 0.95, 0.175, true);
    playSnare(bar3 + beat * 2.5, 0.12);
    playSnare(bar3 + beat * 3.0, 0.16);
    playSnare(bar3 + beat * 3.5, 0.15);

    // 3) SOARING CLIMAX BUILD (Beats 12..20, ~5.7s..9.5s)
    const bar4 = start + beat * 12;
    playCrashCymbal(bar4, 1.6, 0.14);
    playTimpani(G2, bar4, 0.36);
    playStrings([G3, B3, D4, G4, B4], bar4, beat * 2.1, 0.09);
    playBrass(B5, bar4, beat * 1.35, 0.18, true);
    playBrass(A5, bar4 + beat * 1.5, beat * 0.5, 0.17, true);
    playSnare(bar4 + beat * 1.0, 0.15);

    playTimpani(A2, bar4 + beat * 2.0, 0.34);
    playStrings([A3, E4, A4, Cs5], bar4 + beat * 2.0, beat * 2.1, 0.09);
    playBrass(A5, bar4 + beat * 2.0, beat * 0.9, 0.175, true);
    playBrass(B5, bar4 + beat * 3.0, beat * 0.48, 0.175, true);
    playBrass(Cs6, bar4 + beat * 3.5, beat * 0.5, 0.185, true);
    playSnare(bar4 + beat * 2.5, 0.13);
    playSnare(bar4 + beat * 3.0, 0.16);
    playSnare(bar4 + beat * 3.5, 0.18);
    playSnare(bar4 + beat * 3.75, 0.15);

    // Heroic suspension & final turnaround (Em7 -> A7sus4 -> A7)
    const bar5 = start + beat * 16;
    playTimpani(E3 * 0.5, bar5, 0.36);
    playStrings([E3, B3, E4, G4, B4, D5], bar5, beat * 2.1, 0.09);
    playBrass(B5, bar5, beat * 0.95, 0.175, true);
    playBrass(A5, bar5 + beat * 1.0, beat * 0.95, 0.17, true);
    playSnare(bar5 + beat * 1.0, 0.16);

    playTimpani(A2, bar5 + beat * 2.0, 0.38);
    playStrings([A2, E3, A3, D4, E4, Cs5], bar5 + beat * 2.0, beat * 2.1, 0.095);
    playBrass(G5, bar5 + beat * 2.0, beat * 0.45, 0.165, true);
    playBrass(A5, bar5 + beat * 2.5, beat * 0.45, 0.175, true);
    playBrass(B5, bar5 + beat * 3.0, beat * 0.45, 0.185, true);
    playBrass(Cs6, bar5 + beat * 3.5, beat * 0.5, 0.195, true);
    [0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.33, 3.66].forEach((b) =>
      playSnare(bar5 + beat * b, 0.12 + b * 0.025)
    );

    // 4) GRAND FINAL FANFARE RESOLUTION (Beats 20..28, ~9.5s..13.5s)
    const fin = start + beat * 20;
    playCrashCymbal(fin, 2.8, 0.21);
    playTimpani(D2, fin, 0.46);
    playTimpani(D3, fin + beat * 0.5, 0.26);
    playTimpani(D2, fin + beat * 1.0, 0.34);
    playSnare(fin, 0.2);
    playCelebrationCrowd(fin + 0.08, 4.2, 0.13);

    playStrings([D3, A3, D4, Fs4, A4, E5, D6], fin, beat * 7.8, 0.1);
    playBrass(D5, fin, beat * 7.0, 0.135, true);
    playBrass(Fs5, fin, beat * 7.0, 0.125, true);
    playBrass(A5, fin, beat * 7.0, 0.12, true);
    playBrass(D6, fin, beat * 7.2, 0.185, true);

    // Sparkling cascading high chimes over final chord
    [A5, D6, Fs6, A6, D7].forEach((cf, i) => playChime(cf, fin + i * 0.24, 2.4, 0.115));

    // Schedule softer, uplifting post-fanfare celebration loop while stats remain visible
    const underscoreStartMs = Math.round((beat * 28.2) * 1000);
    const loopDurSec = 12.19; // 24 beats at ~118 BPM
    const playGentleCelebrationLoop = () => {
      if (!this._victoryPlayed || !this.ctx || !this._victoryBus) return;
      // Prune completed references so memory never accumulates across loops
      this._victoryNodes = this._victoryNodes.slice(-40);

      const t0 = this.ctx.currentTime + 0.05;
      const b = 60 / 118;
      const chords = [
        [D3, A3, D4, Fs4, E5],
        [G3, B3, D4, G4, Fs5],
        [B2, Fs3, B3, D4, A4],
        [A2, E3, A3, Cs4, E4],
      ];
      const bells = [
        [D5, Fs5, A5, D6, A5, Fs5],
        [G5, B5, D6, Fs5, D6, B5],
        [D5, Fs5, B5, A5, Fs5, D5],
        [E5, A5, Cs6, A5, E5, Cs5],
      ];

      chords.forEach((chord, barIdx) => {
        const bt = t0 + barIdx * b * 6;
        playStrings(chord, bt, b * 5.9, 0.048);
        playTimpani(chord[0] * 0.5, bt, 0.14);
        bells[barIdx].forEach((note, nIdx) => {
          playChime(note, bt + nIdx * b, 1.15, 0.055);
        });
      });

      const nextId = window.setTimeout(playGentleCelebrationLoop, Math.round(loopDurSec * 1000));
      this._victoryTimers.push(nextId);
    };

    const startLoopId = window.setTimeout(playGentleCelebrationLoop, underscoreStartMs);
    this._victoryTimers.push(startLoopId);
  }

  /**
   * Immediately stops and cleans up all Victory celebration audio nodes & timers on restart/quit.
   */
  stopVictoryCelebration() {
    this._endingTitlePlayed = false;
    this._victoryPlayed = false;

    for (const node of this._endingNodes) {
      try {
        if (typeof node.stop === 'function') node.stop(0);
      } catch {
        // Ignore already stopped source
      }
      try {
        node.disconnect();
      } catch {
        // Ignore already disconnected node
      }
    }
    this._endingNodes = [];

    if (this._endingBus) {
      try {
        this._endingBus.disconnect();
      } catch {
        // Ignore
      }
      this._endingBus = null;
    }

    for (const id of this._victoryTimers) {
      window.clearTimeout(id);
    }
    this._victoryTimers = [];

    for (const node of this._victoryNodes) {
      try {
        if (typeof node.stop === 'function') node.stop(0);
      } catch {
        // Ignore already stopped source
      }
      try {
        node.disconnect();
      } catch {
        // Ignore already disconnected node
      }
    }
    this._victoryNodes = [];

    if (this._victoryReverb) {
      try {
        this._victoryReverb.disconnect();
      } catch {
        // Ignore
      }
      this._victoryReverb = null;
    }

    if (this._victoryBus) {
      try {
        this._victoryBus.disconnect();
      } catch {
        // Ignore
      }
      this._victoryBus = null;
    }
  }

  dispose() {
    this._envFoleyStarted = false;
    if (this._envFoleyTimer !== null) {
      window.clearTimeout(this._envFoleyTimer);
      this._envFoleyTimer = null;
    }
    this.stopEmergencyAlarm();
    this.stopVictoryCelebration();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
    this._musicLoopStarted = false;
    this._ambienceLabStarted = false;
    this._machineryStarted = false;
  }
}

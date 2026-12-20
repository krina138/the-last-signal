import { CelebrationManager } from './CelebrationManager.js';

/**
 * HUDManager controls all DOM overlays:
 * - Start Screen ("THE LAST SIGNAL")
 * - In-Game HUD (Crosshair, Zone & Objective, Inventory, Journal badge, Clue/Hint toast, Status)
 * - Pause Menu (Sensitivity, Master/Music/SFX/Ambience Volume, Mute, Resume, Reset, Title)
 * - Electrical Breaker Panel Modal (Puzzle 2)
 * - Signal Decoder Terminal Modal (Puzzle 3)
 * - Field Journal Modal (Revisit collected documents)
 */
export class HUDManager {
  constructor() {
    this.celebration = new CelebrationManager();
    this.startScreen = document.getElementById('start-screen');
    this.pauseScreen = document.getElementById('pause-screen');
    this.powerPanelModal = document.getElementById('power-panel-modal');
    this.decoderModal = document.getElementById('decoder-terminal-modal');
    this.journalModal = document.getElementById('journal-modal');
    this.escapeOverrideModal = document.getElementById('escape-override-modal');
    this.endingCinematic = document.getElementById('ending-cinematic');
    this.victoryScreen = document.getElementById('victory-screen');
    this.hud = document.getElementById('hud');

    // Power Panel UI
    this.voltageNeedle = document.getElementById('voltage-needle');
    this.voltageReadout = document.getElementById('voltage-readout');
    this.panelMasterLed = document.getElementById('panel-master-led');
    this.panelFeedback = document.getElementById('panel-feedback');
    this.breakerButtons = Array.from(document.querySelectorAll('#breaker-switches .breaker-card'));
    this.powerActivateBtn = document.getElementById('power-activate-btn');
    this.powerCloseBtn = document.getElementById('power-close-btn');
    this.powerCloseXBtn = document.getElementById('power-close-x');

    // Decoder Terminal UI
    this.decoderWaveform = document.getElementById('decoder-waveform');
    this.decoderCarrierStatus = document.getElementById('decoder-carrier-status');
    this.decoderFreqReadout = document.getElementById('decoder-freq-readout');
    this.decoderFreqButtons = Array.from(document.querySelectorAll('#decoder-freq-buttons .freq-btn'));
    this.decoderCiphertext = document.getElementById('decoder-ciphertext');
    this.shiftDecBtn = document.getElementById('shift-dec-btn');
    this.shiftIncBtn = document.getElementById('shift-inc-btn');
    this.shiftValue = document.getElementById('shift-value');
    this.decoderPreview = document.getElementById('decoder-preview');
    this.decoderInput = document.getElementById('decoder-input');
    this.decoderFeedback = document.getElementById('decoder-feedback');
    this.decoderSubmitBtn = document.getElementById('decoder-submit-btn');
    this.decoderOpenJournalBtn = document.getElementById('decoder-open-journal-btn');
    this.decoderCloseBtn = document.getElementById('decoder-close-btn');
    this.decoderCloseXBtn = document.getElementById('decoder-close-x');

    // Journal UI
    this.journalCountBadge = document.getElementById('journal-count-badge');
    this.journalList = document.getElementById('journal-list');
    this.journalDocSector = document.getElementById('journal-doc-sector');
    this.journalDocTitle = document.getElementById('journal-doc-title');
    this.journalDocBody = document.getElementById('journal-doc-body');
    this.journalPrevBtn = document.getElementById('journal-prev-btn');
    this.journalNextBtn = document.getElementById('journal-next-btn');
    this.journalNavStatus = document.getElementById('journal-nav-status');
    this.journalCloseBtn = document.getElementById('journal-close-btn');
    this.journalCloseXBtn = document.getElementById('journal-close-x');

    // Escape Override Modal (Puzzle 4)
    this.escapeSectorButtons = Array.from(document.querySelectorAll('#escape-sector-buttons .sector-btn'));
    this.escapeBandButtons = Array.from(document.querySelectorAll('#escape-band-buttons .band-btn'));
    this.escapePinInput = document.getElementById('escape-pin-input');
    this.escapePhraseInput = document.getElementById('escape-phrase-input');
    this.escapeFeedback = document.getElementById('escape-feedback');
    this.escapeSubmitBtn = document.getElementById('escape-submit-btn');
    this.escapeOpenJournalBtn = document.getElementById('escape-open-journal-btn');
    this.escapeCloseBtn = document.getElementById('escape-close-btn');
    this.escapeCloseXBtn = document.getElementById('escape-close-x');

    // Cinematic Ending & Victory Screen
    this.endingFadeCurtain = document.getElementById('ending-fade-curtain');
    this.endingTitleCanvas = document.getElementById('ending-title-canvas');
    this.endingCaption = document.getElementById('ending-caption');
    this.endingTitleBlock = document.getElementById('ending-title-block');
    this.victoryConfettiCanvas = document.getElementById('victory-confetti-canvas');
    this.victoryAchievement = document.getElementById('victory-achievement');
    this.victoryTime = document.getElementById('victory-time');
    this.victoryPuzzles = document.getElementById('victory-puzzles');
    this.victoryHints = document.getElementById('victory-hints');
    this.victoryAttempts = document.getElementById('victory-attempts');
    this.victoryRestartBtn = document.getElementById('victory-restart-btn');
    this.victoryMenuBtn = document.getElementById('victory-menu-btn');

    // HUD
    this.zoneLabel = document.getElementById('zone-label');
    this.objectiveText = document.getElementById('objective-text');
    this.flashlightStatus = document.getElementById('flashlight-status');
    this.powerStatus = document.getElementById('power-status');
    this.doorStatus = document.getElementById('door-status');
    this.cameraModeStatus = document.getElementById('camera-mode-status');
    this.inventoryList = document.getElementById('inventory-list');
    this.crosshair = document.getElementById('crosshair');

    this.clueToast = document.getElementById('clue-toast');
    this.clueBadge = document.getElementById('clue-badge');
    this.clueTitle = document.getElementById('clue-title');
    this.clueBody = document.getElementById('clue-body');

    this.interactionPrompt = document.getElementById('interaction-prompt');
    this.interactionBadge = document.getElementById('interaction-badge');
    this.interactionText = document.getElementById('interaction-text');
    this.lockBanner = document.getElementById('click-to-lock-banner');

    // Menu Controls
    this.startBtn = document.getElementById('start-btn');
    this.characterLoadStatus = document.getElementById('character-load-status');
    this.resumeBtn = document.getElementById('resume-btn');
    this.resetPosBtn = document.getElementById('reset-pos-btn');
    this.quitBtn = document.getElementById('quit-btn');

    this.sensitivitySlider = document.getElementById('sensitivity-slider');
    this.sensitivityValue = document.getElementById('sensitivity-value');
    this.masterVolumeSlider = document.getElementById('master-volume-slider');
    this.masterVolumeValue = document.getElementById('master-volume-value');
    this.musicVolumeSlider = document.getElementById('music-volume-slider');
    this.musicVolumeValue = document.getElementById('music-volume-value');
    this.sfxVolumeSlider = document.getElementById('sfx-volume-slider');
    this.sfxVolumeValue = document.getElementById('sfx-volume-value');
    this.ambienceVolumeSlider = document.getElementById('ambience-volume-slider');
    this.ambienceVolumeValue = document.getElementById('ambience-volume-value');
    this.muteBtn = document.getElementById('mute-btn');

    this._toastTimer = null;
    this._currentZone = '';
    this._selectedJournalId = null;
    this._journalEntries = [];
    this._confettiRaf = null;
    this._statsRaf = null;
    this._celebrationActive = false;
    this._endingTitleRaf = null;
    this._endingTitleActive = false;
    this._endingTitleTimers = [];
  }

  /**
   * Wires UI button & slider callbacks to game state transitions.
   */
  bindActions({
    onStart,
    onResume,
    onResetPosition,
    onQuit,
    onSensitivityChange,
    onMasterVolumeChange,
    onMusicVolumeChange,
    onSfxVolumeChange,
    onAmbienceVolumeChange,
    onMuteToggle,
  }) {
    this.startBtn.addEventListener('click', onStart);
    this.resumeBtn.addEventListener('click', onResume);
    this.resetPosBtn.addEventListener('click', onResetPosition);
    this.quitBtn.addEventListener('click', onQuit);

    this.sensitivitySlider.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      this.sensitivityValue.textContent = `${val.toFixed(1)}×`;
      onSensitivityChange(val);
    });

    const bindPctSlider = (slider, labelEl, cb) => {
      slider.addEventListener('input', (e) => {
        const pct = parseInt(e.target.value, 10);
        labelEl.textContent = `${pct}%`;
        if (cb) cb(pct / 100);
      });
    };

    bindPctSlider(this.masterVolumeSlider, this.masterVolumeValue, onMasterVolumeChange);
    bindPctSlider(this.musicVolumeSlider, this.musicVolumeValue, onMusicVolumeChange);
    bindPctSlider(this.sfxVolumeSlider, this.sfxVolumeValue, onSfxVolumeChange);
    bindPctSlider(this.ambienceVolumeSlider, this.ambienceVolumeValue, onAmbienceVolumeChange);

    this.muteBtn.addEventListener('click', () => {
      if (onMuteToggle) onMuteToggle();
    });
  }

  setMutedState(muted) {
    this.muteBtn.textContent = muted ? 'UNMUTE AUDIO' : 'MUTE AUDIO';
    this.muteBtn.classList.toggle('muted', muted);
    this.muteBtn.setAttribute('aria-pressed', String(muted));
  }

  /**
   * Updates the non-blocking Mixamo character loading status indicator on the Start Screen.
   */
  setCharacterStatus({ state, message }) {
    if (!this.characterLoadStatus) return;
    this.characterLoadStatus.textContent = message || '';
    this.characterLoadStatus.classList.toggle('ready', state === 'ready');
    this.characterLoadStatus.classList.toggle('fallback', state === 'failed');
  }

  /**
   * Transitions visible overlays between all game states.
   * @param {'start' | 'playing' | 'paused' | 'panel' | 'terminal' | 'override' | 'journal' | 'ending' | 'victory'} state
   */
  setGameState(state) {
    this.startScreen.classList.toggle('hidden', state !== 'start');
    this.pauseScreen.classList.toggle('hidden', state !== 'paused');
    this.powerPanelModal.classList.toggle('hidden', state !== 'panel');
    this.decoderModal.classList.toggle('hidden', state !== 'terminal');
    this.escapeOverrideModal.classList.toggle('hidden', state !== 'override');
    this.journalModal.classList.toggle('hidden', state !== 'journal');
    this.endingCinematic.classList.toggle('hidden', state !== 'ending');
    this.victoryScreen.classList.toggle('hidden', state !== 'victory');
    this.hud.classList.toggle('hidden', state !== 'playing');
    if (state !== 'playing') {
      this.lockBanner.classList.add('hidden');
      this.hideClueToast();
    }
    if (state !== 'ending') {
      this.stopEndingTitleCelebration();
    }
    if (state !== 'victory') {
      this.stopVictoryCelebration();
    }
  }

  /**
   * Binds interactive Electrical Breaker Panel callbacks (Puzzle 2).
   */
  bindPowerPanelActions({ onToggleBus, onActivate, onClose }) {
    this.breakerButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.bus, 10);
        if (onToggleBus) onToggleBus(idx);
      });
    });

    this.powerActivateBtn.addEventListener('click', () => {
      if (onActivate) onActivate();
    });

    this.powerCloseBtn.addEventListener('click', () => {
      if (onClose) onClose();
    });
    this.powerCloseXBtn.addEventListener('click', () => {
      if (onClose) onClose();
    });
  }

  /**
   * Binds interactive Signal Decoder Terminal callbacks (Puzzle 3).
   */
  bindDecoderActions({ onSelectFreq, onShiftDelta, onSubmit, onOpenJournal, onClose }) {
    this.decoderFreqButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (onSelectFreq) onSelectFreq(btn.dataset.freq);
      });
    });

    this.shiftDecBtn.addEventListener('click', () => {
      if (onShiftDelta) onShiftDelta(-1);
    });
    this.shiftIncBtn.addEventListener('click', () => {
      if (onShiftDelta) onShiftDelta(1);
    });

    this.decoderSubmitBtn.addEventListener('click', () => {
      if (onSubmit) onSubmit(this.decoderInput.value);
    });

    this.decoderInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (onSubmit) onSubmit(this.decoderInput.value);
      }
    });

    this.decoderOpenJournalBtn.addEventListener('click', () => {
      if (onOpenJournal) onOpenJournal();
    });

    this.decoderCloseBtn.addEventListener('click', () => {
      if (onClose) onClose();
    });
    this.decoderCloseXBtn.addEventListener('click', () => {
      if (onClose) onClose();
    });
  }

  bindJournalActions({ onClose, onNavigate }) {
    this.journalPrevBtn.addEventListener('click', () => {
      if (this._stepJournal(-1) && onNavigate) onNavigate();
    });
    this.journalNextBtn.addEventListener('click', () => {
      if (this._stepJournal(1) && onNavigate) onNavigate();
    });
    this.journalCloseBtn.addEventListener('click', () => {
      if (onClose) onClose();
    });
    this.journalCloseXBtn.addEventListener('click', () => {
      if (onClose) onClose();
    });
  }

  /**
   * Binds interactive Emergency Escape Override callbacks (Puzzle 4).
   */
  bindEscapeOverrideActions({ onSelectSector, onSelectBand, onSubmit, onOpenJournal, onClose }) {
    this.escapeSectorButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (onSelectSector) onSelectSector(btn.dataset.sector);
      });
    });

    this.escapeBandButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (onSelectBand) onSelectBand(btn.dataset.band);
      });
    });

    const doSubmit = () => {
      if (onSubmit) onSubmit(this.escapePinInput.value, this.escapePhraseInput.value);
    };

    this.escapeSubmitBtn.addEventListener('click', doSubmit);

    [this.escapePinInput, this.escapePhraseInput].forEach((input) => {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          doSubmit();
        }
      });
    });

    this.escapeOpenJournalBtn.addEventListener('click', () => {
      if (onOpenJournal) onOpenJournal();
    });
    this.escapeCloseBtn.addEventListener('click', () => {
      if (onClose) onClose();
    });
    this.escapeCloseXBtn.addEventListener('click', () => {
      if (onClose) onClose();
    });
  }

  /**
   * Binds Victory Screen buttons.
   */
  bindVictoryActions({ onRestart, onReturnToMenu }) {
    this.victoryRestartBtn.addEventListener('click', () => {
      if (onRestart) onRestart();
    });
    this.victoryMenuBtn.addEventListener('click', () => {
      if (onReturnToMenu) onReturnToMenu();
    });
  }

  /**
   * Updates Emergency Escape Override modal controls and feedback.
   */
  updateEscapeOverride({ sector, band, authorized, feedback, isError = false }) {
    this.escapeSectorButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.sector === sector);
    });
    this.escapeBandButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.band === band);
    });
    if (feedback) {
      this.escapeFeedback.textContent = feedback;
      this.escapeFeedback.style.color = isError ? '#ff9ea7' : authorized ? '#9fe8c4' : '#dfd3d7';
    }
    this.escapeSubmitBtn.disabled = authorized;
    this.escapeSubmitBtn.textContent = authorized
      ? 'AIRLOCK AUTHORIZED'
      : 'AUTHORIZE AIRLOCK OVERRIDE';
    this.escapePinInput.disabled = authorized;
    this.escapePhraseInput.disabled = authorized;
  }

  /**
   * Updates cinematic ending caption, fade curtain opacity, and final title reveal.
   */
  updateCinematicEnding({ caption = '', curtainOpacity = 0, showTitle = false }) {
    this.endingFadeCurtain.style.opacity = String(curtainOpacity);
    this.endingCaption.textContent = caption;
    this.endingCaption.style.opacity = caption ? '1' : '0';
    this.endingCaption.classList.toggle('hidden', showTitle);
    this.endingTitleBlock.classList.toggle('hidden', !showTitle);
  }

  /**
   * Populates and animates completion statistics on the Victory Screen.
   */
  updateVictoryStats({
    elapsedSeconds,
    puzzlesCompleted,
    totalPuzzles = 5,
    hintsUsed,
    wrongAttempts = 0,
  }) {
    if (this._statsRaf !== null) {
      cancelAnimationFrame(this._statsRaf);
      this._statsRaf = null;
    }

    const targetWhole = Math.max(0, Math.floor(elapsedSeconds));
    const targetPuzzles = Math.max(0, Math.round(puzzlesCompleted));
    const targetHints = Math.max(0, Math.round(hintsUsed));
    const targetAttempts = Math.max(0, Math.round(wrongAttempts));

    const formatClock = (sec) => {
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    };

    const startMs = performance.now();
    const durationMs = 1250;

    const tick = (now) => {
      const p = Math.min(1, (now - startMs) / durationMs);
      const ease = 1 - Math.pow(1 - p, 3);

      this.victoryTime.textContent = formatClock(Math.round(targetWhole * ease));
      this.victoryPuzzles.textContent = `${Math.round(targetPuzzles * ease)} / ${totalPuzzles}`;
      this.victoryHints.textContent = String(Math.round(targetHints * ease));
      this.victoryAttempts.textContent = String(Math.round(targetAttempts * ease));

      if (p < 1) {
        this._statsRaf = requestAnimationFrame(tick);
      } else {
        this._statsRaf = null;
      }
    };

    this._statsRaf = requestAnimationFrame(tick);
  }

  /**
   * Starts tasteful burgundy & antique-gold confetti and golden sparkle particles once on Victory.
   */
  startVictoryCelebration() {
    if (this._celebrationActive || !this.victoryConfettiCanvas) return;
    this._celebrationActive = true;

    const canvas = this.victoryConfettiCanvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();

    const palette = ['#A18449', '#d8c08d', '#806333', '#641C35', '#91284b', '#e8dcc8'];
    const particles = [];

    // Initial celebratory burst erupting behind "ESCAPE SUCCESSFUL" synced with downbeat
    const originX = canvas.width * 0.5;
    const originY = canvas.height * 0.34;
    for (let i = 0; i < 65; i++) {
      const angle = -Math.PI + Math.random() * Math.PI * 1.35 - 0.175;
      const speed = 190 + Math.random() * 380;
      particles.push({
        type: 'confetti',
        isBurst: true,
        x: originX + (Math.random() - 0.5) * 80,
        y: originY + (Math.random() - 0.5) * 28,
        w: 7 + Math.random() * 6,
        h: 4 + Math.random() * 4,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 90,
        swayAmp: 12 + Math.random() * 14,
        swayFreq: 1.4 + Math.random() * 1.4,
        phase: Math.random() * Math.PI * 2,
        flip: Math.random() * Math.PI * 2,
        flipSpeed: 3.5 + Math.random() * 3.5,
        rot: Math.random() * Math.PI * 2,
        color: i % 3 === 0 ? '#d8c08d' : palette[i % palette.length],
        alpha: 0.92,
      });
    }

    // Gentle sustained confetti shower
    for (let i = 0; i < 95; i++) {
      particles.push({
        type: 'confetti',
        isBurst: false,
        x: Math.random() * canvas.width,
        y: -Math.random() * canvas.height * 0.9,
        w: 6 + Math.random() * 6,
        h: 3.5 + Math.random() * 4,
        vy: 56 + Math.random() * 72,
        vx: (Math.random() - 0.5) * 26,
        swayAmp: 14 + Math.random() * 18,
        swayFreq: 1.2 + Math.random() * 1.4,
        phase: Math.random() * Math.PI * 2,
        flip: Math.random() * Math.PI * 2,
        flipSpeed: 2.2 + Math.random() * 3.0,
        rot: Math.random() * Math.PI * 2,
        color: palette[i % palette.length],
        alpha: 0.65 + Math.random() * 0.3,
      });
    }

    for (let i = 0; i < 48; i++) {
      particles.push({
        type: 'sparkle',
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        r: 1.4 + Math.random() * 2.3,
        vy: -(12 + Math.random() * 22),
        vx: (Math.random() - 0.5) * 14,
        phase: Math.random() * Math.PI * 2,
        twinkleSpeed: 2.0 + Math.random() * 2.5,
      });
    }

    let lastMs = performance.now();
    const render = (now) => {
      if (!this._celebrationActive) return;
      if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
        resize();
      }

      const dt = Math.min(0.05, (now - lastMs) / 1000);
      lastMs = now;
      const t = now / 1000;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (const p of particles) {
        if (p.type === 'confetti') {
          if (p.isBurst) {
            p.vx *= Math.pow(0.28, dt);
            p.vy += 260 * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
          } else {
            p.y += p.vy * dt;
            p.x += (p.vx + Math.sin(t * p.swayFreq + p.phase) * p.swayAmp) * dt;
          }
          p.flip += p.flipSpeed * dt;
          p.rot += 0.9 * dt;

          if (p.y > canvas.height + 24) {
            p.isBurst = false;
            p.vy = 56 + Math.random() * 72;
            p.vx = (Math.random() - 0.5) * 26;
            p.alpha = 0.72;
            p.y = -18;
            p.x = Math.random() * canvas.width;
          }

          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.scale(1, Math.max(0.22, Math.abs(Math.cos(p.flip))));
          ctx.globalAlpha = p.alpha;
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.w * 0.5, -p.h * 0.5, p.w, p.h);
          ctx.restore();
        } else {
          p.y += p.vy * dt;
          p.x += p.vx * dt;
          if (p.y < -12) {
            p.y = canvas.height + 10;
            p.x = Math.random() * canvas.width;
          }
          const glow = 0.25 + 0.65 * (0.5 + 0.5 * Math.sin(t * p.twinkleSpeed + p.phase));
          ctx.save();
          ctx.globalAlpha = glow;
          ctx.fillStyle = '#e8d29c';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      this._confettiRaf = requestAnimationFrame(render);
    };

    this._confettiRaf = requestAnimationFrame(render);
  }

  /**
   * Triggers a reusable visual-only celebration for Puzzles 1–4.
   */
  triggerPuzzleCelebration(opts) {
    this.celebration.trigger(opts);
  }

  /**
   * Stops all individual puzzle, cinematic title, & Victory celebration animations cleanly on restart/quit.
   */
  stopAllCelebrations() {
    this.celebration.reset();
    this.stopEndingTitleCelebration();
    this.stopVictoryCelebration();
  }

  /**
   * Launches the championship title-screen celebration on THE LAST SIGNAL — TRANSMISSION TERMINATED:
   * dual bottom-corner confetti cannons, continuous falling confetti, animated golden fireworks,
   * and sparkling champagne glitter.
   */
  startEndingTitleCelebration() {
    if (this._endingTitleActive || !this.endingTitleCanvas) return;
    this._endingTitleActive = true;

    const canvas = this.endingTitleCanvas;
    canvas.classList.remove('hidden');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();

    const confettiColors = ['#A18449', '#d8c08d', '#fff1cc', '#806333', '#641C35', '#8c2649', '#f2ebe3'];
    const cannonParticles = [];
    const fallingConfetti = [];
    const glitterMotes = [];
    const rockets = [];
    const fireworkSparks = [];
    const shockwaves = [];

    const fireCornerCannons = (perSide = 70) => {
      if (!this._endingTitleActive) return;
      const w = canvas.width;
      const h = canvas.height;
      const corners = [
        { x: 16, y: h - 14, minA: -1.34, maxA: -0.36 }, // Bottom-left firing up-right
        { x: w - 16, y: h - 14, minA: -Math.PI + 0.36, maxA: -Math.PI + 1.34 }, // Bottom-right firing up-left
      ];

      corners.forEach((c) => {
        for (let i = 0; i < perSide; i++) {
          const angle = c.minA + Math.random() * (c.maxA - c.minA);
          const speed = 540 + Math.random() * 520;
          cannonParticles.push({
            x: c.x,
            y: c.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            w: 7 + Math.random() * 7,
            h: 4 + Math.random() * 4.5,
            flip: Math.random() * Math.PI * 2,
            flipSpeed: 4 + Math.random() * 5,
            rot: Math.random() * Math.PI * 2,
            color: i % 3 === 0 ? '#fff1cc' : confettiColors[i % confettiColors.length],
            alpha: 0.96,
            life: 0,
            maxLife: 4.5 + Math.random() * 1.8,
          });
        }
        // Champagne glitter puff from muzzle
        for (let g = 0; g < 26; g++) {
          const angle = c.minA + Math.random() * (c.maxA - c.minA);
          const speed = 320 + Math.random() * 440;
          fireworkSparks.push({
            x: c.x,
            y: c.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            r: 1.5 + Math.random() * 2.2,
            color: g % 2 === 0 ? '#fff4d2' : '#d8c08d',
            life: 0,
            maxLife: 1.1 + Math.random() * 0.7,
            gravity: 220,
          });
        }
      });
    };

    const launchFirework = (nx, ny) => {
      if (!this._endingTitleActive) return;
      const startX = nx < 0.5 ? canvas.width * (0.08 + Math.random() * 0.14) : canvas.width * (0.78 + Math.random() * 0.14);
      rockets.push({
        x: startX,
        y: canvas.height - 10,
        tx: canvas.width * nx,
        ty: canvas.height * ny,
        prog: 0,
        sx: startX,
        sy: canvas.height - 10,
        dur: 0.42 + Math.random() * 0.16,
      });
    };

    const explodeFirework = (x, y) => {
      const ringColors = ['#fff4d2', '#d8c08d', '#A18449', '#e8b66c', '#9c2d52'];
      shockwaves.push({ x, y, r: 4, maxR: 115 + Math.random() * 45, alpha: 0.65 });

      const count = 62;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.12;
        const speed = (i % 2 === 0 ? 185 : 105) + Math.random() * 145;
        fireworkSparks.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          r: i % 2 === 0 ? 2.6 : 1.7,
          color: ringColors[i % ringColors.length],
          life: 0,
          maxLife: 1.25 + Math.random() * 0.75,
          gravity: 135,
        });
      }
    };

    // Continuous falling confetti & twinkling champagne glitter across entire viewport
    for (let i = 0; i < 120; i++) {
      fallingConfetti.push({
        x: Math.random() * canvas.width,
        y: -Math.random() * canvas.height,
        w: 6.5 + Math.random() * 6,
        h: 3.5 + Math.random() * 4,
        vy: 82 + Math.random() * 92,
        vx: (Math.random() - 0.5) * 34,
        swayAmp: 18 + Math.random() * 20,
        swayFreq: 1.4 + Math.random() * 1.4,
        phase: Math.random() * Math.PI * 2,
        flip: Math.random() * Math.PI * 2,
        flipSpeed: 2.6 + Math.random() * 3.4,
        rot: Math.random() * Math.PI * 2,
        color: confettiColors[i % confettiColors.length],
        alpha: 0.78 + Math.random() * 0.2,
      });
    }

    for (let i = 0; i < 75; i++) {
      glitterMotes.push({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        r: 1.2 + Math.random() * 2.2,
        vy: -(16 + Math.random() * 28),
        vx: (Math.random() - 0.5) * 20,
        phase: Math.random() * Math.PI * 2,
        speed: 2.4 + Math.random() * 3.2,
        color: i % 2 === 0 ? '#fff4d2' : '#d8c08d',
      });
    }

    // Exact sync with opening cannon fanfare + staggered firework showcase around title
    fireCornerCannons(75);
    const schedule = [
      [20, () => launchFirework(0.22, 0.27)],
      [120, () => launchFirework(0.78, 0.25)],
      [950, () => launchFirework(0.16, 0.44)],
      [1650, () => launchFirework(0.84, 0.42)],
      [2600, () => launchFirework(0.32, 0.21)],
      [3450, () => launchFirework(0.68, 0.21)],
      [4450, () => {
        fireCornerCannons(60);
        launchFirework(0.2, 0.28);
        launchFirework(0.8, 0.28);
      }],
      [5600, () => launchFirework(0.15, 0.4)],
      [6450, () => launchFirework(0.85, 0.38)],
      [7350, () => {
        launchFirework(0.34, 0.23);
        launchFirework(0.66, 0.23);
      }],
    ];
    for (const [delayMs, fn] of schedule) {
      this._endingTitleTimers.push(window.setTimeout(fn, delayMs));
    }

    const startMs = performance.now();
    let lastMs = startMs;
    const render = (now) => {
      if (!this._endingTitleActive) return;
      if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
        resize();
      }
      const dt = Math.min(0.05, (now - lastMs) / 1000);
      lastMs = now;
      const t = now / 1000;
      const age = (now - startMs) / 1000;
      // Softly fade trailing edge right before transitioning to Victory Screen (~8.4..9.2s)
      const globalAlpha = age > 8.4 ? Math.max(0, 1 - (age - 8.4) / 0.8) : 1;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // 1. Rising Firework Rockets
      for (let i = rockets.length - 1; i >= 0; i--) {
        const rk = rockets[i];
        rk.prog = Math.min(1, rk.prog + dt / rk.dur);
        const ease = 1 - Math.pow(1 - rk.prog, 2);
        rk.x = rk.sx + (rk.tx - rk.sx) * ease;
        rk.y = rk.sy + (rk.ty - rk.sy) * ease;

        ctx.save();
        ctx.globalAlpha = 0.9 * globalAlpha;
        ctx.fillStyle = '#fff4d2';
        ctx.beginPath();
        ctx.arc(rk.x, rk.y, 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (rk.prog >= 1) {
          explodeFirework(rk.tx, rk.ty);
          rockets.splice(i, 1);
        }
      }

      // 2. Firework Shockwave Halos
      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.r += (sw.maxR - sw.r) * Math.min(1, dt * 5.2);
        sw.alpha -= dt * 0.95;
        if (sw.alpha <= 0.01) {
          shockwaves.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = sw.alpha * globalAlpha;
        ctx.strokeStyle = '#d8c08d';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 3. Firework & Glitter Explosion Sparks
      for (let i = fireworkSparks.length - 1; i >= 0; i--) {
        const sp = fireworkSparks[i];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          fireworkSparks.splice(i, 1);
          continue;
        }
        sp.vx *= Math.pow(0.24, dt);
        sp.vy = sp.vy * Math.pow(0.24, dt) + sp.gravity * dt;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;

        const fade = Math.max(0, 1 - sp.life / sp.maxLife);
        ctx.save();
        ctx.globalAlpha = fade * globalAlpha;
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 4. Dual Corner Cannon Confetti Ribbons
      for (let i = cannonParticles.length - 1; i >= 0; i--) {
        const p = cannonParticles[i];
        p.life += dt;
        if (p.life >= p.maxLife || p.y > canvas.height + 40) {
          cannonParticles.splice(i, 1);
          continue;
        }
        p.vx *= Math.pow(0.32, dt);
        p.vy = p.vy * Math.pow(0.45, dt) + 330 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.flip += p.flipSpeed * dt;
        p.rot += 1.8 * dt;

        const fade = p.life > p.maxLife - 1.0 ? Math.max(0, p.maxLife - p.life) : 1;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, Math.max(0.22, Math.abs(Math.cos(p.flip))));
        ctx.globalAlpha = p.alpha * fade * globalAlpha;
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w * 0.5, -p.h * 0.5, p.w, p.h);
        ctx.restore();
      }

      // 5. Continuous Falling Confetti Across Screen
      for (const p of fallingConfetti) {
        p.y += p.vy * dt;
        p.x += (p.vx + Math.sin(t * p.swayFreq + p.phase) * p.swayAmp) * dt;
        p.flip += p.flipSpeed * dt;
        p.rot += 1.0 * dt;

        if (p.y > canvas.height + 24) {
          p.y = -18;
          p.x = Math.random() * canvas.width;
        }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, Math.max(0.22, Math.abs(Math.cos(p.flip))));
        ctx.globalAlpha = p.alpha * globalAlpha;
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w * 0.5, -p.h * 0.5, p.w, p.h);
        ctx.restore();
      }

      // 6. Twinkling Champagne Glitter
      for (const gm of glitterMotes) {
        gm.y += gm.vy * dt;
        gm.x += gm.vx * dt;
        if (gm.y < -12) {
          gm.y = canvas.height + 10;
          gm.x = Math.random() * canvas.width;
        }
        const twinkle = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * gm.speed + gm.phase));
        ctx.save();
        ctx.globalAlpha = twinkle * globalAlpha;
        ctx.fillStyle = gm.color;
        ctx.beginPath();
        ctx.arc(gm.x, gm.y, gm.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      this._endingTitleRaf = requestAnimationFrame(render);
    };

    this._endingTitleRaf = requestAnimationFrame(render);
  }

  /**
   * Stops the cinematic ending title celebration and cleans up timers, rAF loop, and canvas.
   */
  stopEndingTitleCelebration() {
    this._endingTitleActive = false;
    for (const id of this._endingTitleTimers) {
      window.clearTimeout(id);
    }
    this._endingTitleTimers = [];

    if (this._endingTitleRaf !== null) {
      cancelAnimationFrame(this._endingTitleRaf);
      this._endingTitleRaf = null;
    }
    if (this.endingTitleCanvas) {
      this.endingTitleCanvas.classList.add('hidden');
      const ctx = this.endingTitleCanvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, this.endingTitleCanvas.width, this.endingTitleCanvas.height);
      }
    }
  }

  /**
   * Stops confetti, stat count-up animations, and clears the celebration canvas cleanly.
   */
  stopVictoryCelebration() {
    this._celebrationActive = false;
    if (this._confettiRaf !== null) {
      cancelAnimationFrame(this._confettiRaf);
      this._confettiRaf = null;
    }
    if (this._statsRaf !== null) {
      cancelAnimationFrame(this._statsRaf);
      this._statsRaf = null;
    }
    if (this.victoryConfettiCanvas) {
      const ctx = this.victoryConfettiCanvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, this.victoryConfettiCanvas.width, this.victoryConfettiCanvas.height);
      }
    }
  }

  _stepJournal(delta) {
    if (!this._journalEntries || this._journalEntries.length <= 1) return false;
    const idx = Math.max(
      0,
      this._journalEntries.findIndex((e) => e.id === this._selectedJournalId)
    );
    const nextIdx = Math.max(0, Math.min(this._journalEntries.length - 1, idx + delta));
    if (nextIdx === idx) return false;
    this._selectedJournalId = this._journalEntries[nextIdx].id;
    this.updateJournal(this._journalEntries);
    return true;
  }

  /**
   * Updates the Electrical Panel modal switches, voltage gauge needle, and status LED.
   */
  updatePowerPanel({ switches, totalVoltage, restored, feedback, isError = false }) {
    this.breakerButtons.forEach((btn, idx) => {
      const isOn = Boolean(switches[idx]);
      btn.classList.toggle('on', isOn);
      btn.setAttribute('aria-pressed', String(isOn));
      const stateEl = btn.querySelector('.breaker-state');
      if (stateEl) stateEl.textContent = isOn ? 'ON' : 'OFF';
    });

    // Map [0V..760V] -> [-90deg .. +90deg]
    const clamped = Math.max(0, Math.min(760, totalVoltage));
    const angle = -90 + (clamped / 760) * 180;
    this.voltageNeedle.setAttribute('transform', `rotate(${angle.toFixed(1)} 90 90)`);
    this.voltageReadout.textContent = `${totalVoltage}V`;
    this.voltageReadout.style.color =
      totalVoltage > 640 ? '#ff4757' : totalVoltage === 640 ? '#4bf59b' : '#A18449';

    this.panelMasterLed.classList.toggle('online', restored);
    this.panelMasterLed.classList.toggle('offline', !restored);
    this.panelMasterLed.textContent = restored ? 'ONLINE // 640V' : isError ? 'FAULT TRIP' : 'OFFLINE';

    if (feedback) {
      this.panelFeedback.textContent = feedback;
      this.panelFeedback.style.color = isError ? '#ff9ea7' : restored ? '#9fe8c4' : '#dfd3d7';
    }

    this.powerActivateBtn.disabled = restored;
    this.powerActivateBtn.textContent = restored ? 'POWER ONLINE' : 'ACTIVATE POWER';
  }

  /**
   * Updates the Signal Decoder Terminal interface.
   */
  updateDecoderTerminal({
    frequency,
    shift,
    ciphertext,
    preview,
    carrierStatus,
    solved,
    feedback,
    isError = false,
  }) {
    this.decoderFreqReadout.textContent = `${frequency} MHz`;
    this.decoderFreqButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.freq === frequency);
    });

    this.decoderCiphertext.textContent = ciphertext;
    this.shiftValue.textContent = String(shift);
    this.decoderPreview.textContent = preview;
    this.decoderPreview.classList.toggle('unlocked', solved);
    this.decoderCarrierStatus.textContent = carrierStatus;
    this.decoderCarrierStatus.style.color = solved ? '#4bf59b' : '#A18449';

    if (feedback) {
      this.decoderFeedback.textContent = feedback;
      this.decoderFeedback.style.color = isError ? '#ff9ea7' : solved ? '#9fe8c4' : '#dfd3d7';
    }

    this.decoderSubmitBtn.disabled = solved;
    this.decoderSubmitBtn.textContent = solved ? 'TRANSMISSION DECODED' : 'SUBMIT TRANSMISSION';
    this.decoderInput.disabled = solved;
    if (solved) {
      this.decoderInput.value = 'EXPERIMENT FAILED';
    }
  }

  /**
   * Renders the Field Journal entries list and active document detail view.
   */
  updateJournal(entries, { selectNewest = false } = {}) {
    const list = Array.isArray(entries) ? entries : [];
    this._journalEntries = list;
    this.journalCountBadge.textContent = `[J] JOURNAL (${list.length})`;
    this.journalList.innerHTML = '';

    if (list.length === 0) {
      this._selectedJournalId = null;
      const empty = document.createElement('div');
      empty.className = 'inventory-empty';
      empty.textContent = 'No documents recorded yet.';
      this.journalList.appendChild(empty);
      this.journalDocSector.textContent = 'SELECT A DOCUMENT';
      this.journalDocTitle.textContent = 'No Entry Selected';
      this.journalDocBody.textContent =
        'Inspect research notes, reference charts, and transmission logs in the facility to record them here.';
      this.journalNavStatus.textContent = '0 / 0';
      this.journalPrevBtn.disabled = true;
      this.journalNextBtn.disabled = true;
      return;
    }

    if (selectNewest || !this._selectedJournalId || !list.some((e) => e.id === this._selectedJournalId)) {
      this._selectedJournalId = list[list.length - 1].id;
    }

    list.forEach((entry, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'journal-entry-btn';
      btn.classList.toggle('active', entry.id === this._selectedJournalId);
      btn.textContent = `${index + 1}. ${entry.title}`;
      btn.addEventListener('click', () => {
        this._selectedJournalId = entry.id;
        this.updateJournal(list);
      });
      this.journalList.appendChild(btn);
    });

    const activeIdx = Math.max(0, list.findIndex((e) => e.id === this._selectedJournalId));
    const active = list[activeIdx];
    this.journalDocSector.textContent = active.sector;
    this.journalDocTitle.textContent = active.title;
    this.journalDocBody.textContent = active.body;
    this.journalNavStatus.textContent = `${activeIdx + 1} / ${list.length}`;
    this.journalPrevBtn.disabled = activeIdx <= 0;
    this.journalNextBtn.disabled = activeIdx >= list.length - 1;
  }

  setPowerRestored(restored) {
    this.powerStatus.textContent = restored ? 'ONLINE' : 'OFFLINE';
    this.powerStatus.classList.toggle('status-ok', restored);
    this.powerStatus.classList.toggle('status-warn', !restored);
  }

  setLockBannerVisible(visible) {
    this.lockBanner.classList.toggle('hidden', !visible);
  }

  setFlashlightState(isOn) {
    this.flashlightStatus.textContent = isOn ? 'ON' : 'OFF';
    this.flashlightStatus.classList.toggle('status-on', isOn);
    this.flashlightStatus.classList.toggle('status-off', !isOn);
  }

  setDoorUnlocked(unlocked) {
    this.doorStatus.textContent = unlocked ? 'UNLOCKED' : 'LOCKED';
    this.doorStatus.classList.toggle('status-ok', unlocked);
    this.doorStatus.classList.toggle('status-warn', !unlocked);
  }

  setCameraModeStatus(mode) {
    if (!this.cameraModeStatus) return;
    const isThird = mode !== 'firstPerson';
    this.cameraModeStatus.textContent = isThird ? '3RD PERSON' : '1ST PERSON';
    this.cameraModeStatus.classList.toggle('status-on', isThird);
    this.cameraModeStatus.classList.toggle('status-ok', !isThird);
  }

  setObjective(text) {
    this.objectiveText.textContent = text;
  }

  setInventory(items) {
    this.inventoryList.innerHTML = '';
    if (!items || items.length === 0) {
      const empty = document.createElement('span');
      empty.className = 'inventory-empty';
      empty.textContent = 'No items collected';
      this.inventoryList.appendChild(empty);
      return;
    }

    for (const item of items) {
      const pill = document.createElement('div');
      pill.className = 'inventory-item';

      const chip = document.createElement('span');
      chip.className = 'inventory-chip';

      const label = document.createElement('span');
      label.textContent = item.name;

      pill.append(chip, label);
      this.inventoryList.appendChild(pill);
    }
  }

  setZone(zoneName) {
    if (zoneName !== this._currentZone) {
      this._currentZone = zoneName;
      this.zoneLabel.textContent = zoneName;
    }
  }

  /**
   * Updates crosshair highlight and prompt when raycasting hits an interactive object or landmark.
   */
  setFocusedTarget(target) {
    if (!target) {
      this.crosshair.classList.remove('active');
      this.interactionPrompt.classList.add('hidden');
      return;
    }

    const promptStr = typeof target.prompt === 'function' ? target.prompt() : target.prompt;
    const isLocked = typeof target.locked === 'function' ? target.locked() : Boolean(target.locked);

    this.crosshair.classList.add('active');
    this.interactionBadge.textContent = target.badge;
    this.interactionBadge.classList.toggle('locked', isLocked);
    this.interactionText.textContent = `[E] ${promptStr}`;
    this.interactionPrompt.classList.remove('hidden');
  }

  /**
   * Displays a readable clue, hint, or access feedback toast without breaking Pointer Lock.
   */
  showClueToast({ badge = 'CLUE', title = '', message = '', locked = false, duration = 6000 }) {
    clearTimeout(this._toastTimer);
    this.clueBadge.textContent = badge;
    this.clueBadge.classList.toggle('locked', locked);
    this.clueTitle.textContent = title;
    this.clueBody.textContent = message;
    this.clueToast.classList.remove('hidden');

    this._toastTimer = setTimeout(() => {
      this.clueToast.classList.add('hidden');
      this._toastTimer = null;
    }, duration);
  }

  hideClueToast() {
    clearTimeout(this._toastTimer);
    this._toastTimer = null;
    this.clueToast.classList.add('hidden');
  }
}

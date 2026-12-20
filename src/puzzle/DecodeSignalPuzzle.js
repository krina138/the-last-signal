import * as THREE from 'three';

const CIPHERTEXT = 'NGYNARVNWC OJRUNM';
const PLAINTEXT = 'EXPERIMENT FAILED';
const TARGET_FREQ = '432.8';
const TARGET_SHIFT = 9; // Base Index (5 on 432.8 MHz) + Calibration Offset (+4)

/**
 * DecodeSignalPuzzle implements Puzzle 3 ("Decode the Last Signal").
 *
 * Progression:
 * 1. Remains locked until Puzzle 2 restores facility power.
 * 2. Upon power restoration, the Main Command Terminal animates with a corrupted incoming
 *    transmission and updates the objective to "Investigate the corrupted transmission."
 * 3. Player gathers three clues across Sector A (Main Lab note), Sector B (Hallway
 *    frequency chart), and Sector C (Control Room transmission log), all archived in
 *    the accessible Field Journal [J].
 * 4. Player tunes frequency (432.8 MHz), adjusts the Caesar shift (9), confirms the decoded
 *    message ("EXPERIMENT FAILED"), and uncovers the mystery revelation.
 *
 * Computer Graphics Concepts Demonstrated:
 * - Dynamic CanvasTexture Animation: Redraws an offscreen HTML5 Canvas waveform onto the
 *   3D Main Command Terminal mesh in real time with `texture.needsUpdate = true`.
 * - Real-Time 2D Oscilloscope Rendering: Renders animated multi-harmonic carrier waves and
 *   interference noise inside the interactive decoder modal.
 */
export class DecodeSignalPuzzle {
  /**
   * @param {Object} deps
   * @param {THREE.Scene} deps.scene
   * @param {import('../engine/InteractionSystem.js').InteractionSystem} deps.interaction
   * @param {import('../textures/ProceduralTextures.js').ProceduralTextures} deps.textures
   * @param {import('../audio/ProceduralAudio.js').ProceduralAudio} deps.audio
   * @param {import('../ui/HUDManager.js').HUDManager} deps.hud
   * @param {import('./RestorePowerPuzzle.js').RestorePowerPuzzle} deps.powerPuzzle
   * @param {Object} deps.objects
   * @param {() => void} deps.onOpenTerminal
   */
  constructor({
    scene,
    interaction,
    textures,
    audio,
    hud,
    powerPuzzle,
    objects,
    onOpenTerminal,
    onWrongAttempt = null,
  }) {
    this.scene = scene;
    this.interaction = interaction;
    this.textures = textures;
    this.audio = audio;
    this.hud = hud;
    this.powerPuzzle = powerPuzzle;
    this.objects = objects;
    this.onOpenTerminal = onOpenTerminal;
    this.onWrongAttempt = onWrongAttempt;

    this.cluesFound = {
      noteThorne: false,
      freqChart: false,
      transLog: false,
    };
    this.journalEntries = [];

    this.selectedFreq = '108.4';
    this.shift = 0;
    this.solved = false;

    this._audioPos = new THREE.Vector3();
    this._displayTimer = 0;
    this._animatedDisplay = this.textures.createAnimatedSignalDisplay();
    this._screenActivated = false;

    // Subtle console illumination light when Command Terminal receives signal
    this._consoleLight = new THREE.PointLight(0xa18449, 0, 7, 1.6);
    this._consoleLight.position.set(5.4, 1.55, -8.35);
    this.scene.add(this._consoleLight);

    this._registerInteractables();
    this.reset();
  }

  _worldPos(obj) {
    obj.getWorldPosition(this._audioPos);
    return this._audioPos;
  }

  _addJournalEntry(entry) {
    if (!this.journalEntries.some((e) => e.id === entry.id)) {
      this.journalEntries.push(entry);
      this.hud.updateJournal(this.journalEntries, { selectNewest: true });
    }
  }

  addExternalJournalEntry(entry) {
    this._addJournalEntry(entry);
  }

  _registerInteractables() {
    const { noteThorne, freqChart, transLog, commandTerminal } = this.objects;

    // Clue 1: Scientist's Handwritten Research Note (Sector A - Main Laboratory)
    this.interaction.register({
      id: 'note_thorne',
      object3D: noteThorne,
      badge: 'RESEARCH NOTE',
      prompt: "Read Dr. Thorne's Handwritten Note",
      maxDistance: 3.1,
      glowDistance: 4.2,
      onInteract: () => {
        this.audio.playInteractNote(this._worldPos(noteThorne));
        this.cluesFound.noteThorne = true;
        const body =
          'The Director locked Sub-Level 4 before we could purge the logs. I routed an emergency transmission on 432.8 MHz.\n\nDecoding Protocol: Take the Band Base Index from the Hallway Frequency Chart and ADD the Calibration Offset from the Control Room Transmission Log.';
        this._addJournalEntry({
          id: 'note_thorne',
          sector: 'SECTOR A // MAIN LABORATORY',
          title: "Dr. Thorne's Handwritten Note",
          body,
        });
        this.hud.showClueToast({
          badge: 'JOURNAL UPDATED',
          title: "DR. THORNE'S HANDWRITTEN NOTE",
          message:
            'Emergency signal routed on 432.8 MHz. Shift = Hallway Chart Base Index + Control Room Log Offset. Saved to Journal [J].',
          duration: 7000,
        });
      },
    });

    // Clue 2: Signal Frequency Reference Chart (Sector B - Connecting Hallway)
    this.interaction.register({
      id: 'freq_chart',
      object3D: freqChart,
      badge: 'FREQUENCY CHART',
      prompt: 'Inspect Signal Frequency Reference Chart',
      maxDistance: 3.3,
      glowDistance: 4.4,
      onInteract: () => {
        this.audio.playInteractNote(this._worldPos(freqChart));
        this.cluesFound.freqChart = true;
        const body =
          'SIGNAL FREQUENCY REFERENCE CHART:\n• Band 1 (108.4 MHz) → Base Index: 2\n• Band 2 (216.0 MHz) → Base Index: 4\n• Band 3 (432.8 MHz) → Base Index: 5\n• Band 4 (865.6 MHz) → Base Index: 9\n\nRule: Final Caesar Shift = Base Index + Log Calibration Offset.';
        this._addJournalEntry({
          id: 'freq_chart',
          sector: 'SECTOR B // CONNECTING HALLWAY',
          title: 'Signal Frequency Reference Chart',
          body,
        });
        this.hud.showClueToast({
          badge: 'JOURNAL UPDATED',
          title: 'SIGNAL FREQUENCY REFERENCE CHART',
          message:
            '108.4 MHz (Base 2) | 216.0 MHz (Base 4) | 432.8 MHz (Base 5) | 865.6 MHz (Base 9). Saved to Journal [J].',
          duration: 7000,
        });
      },
    });

    // Clue 3: Confidential Transmission Log (Sector C - Control Room)
    this.interaction.register({
      id: 'trans_log',
      object3D: transLog,
      badge: 'CONFIDENTIAL LOG',
      prompt: 'Read Confidential Transmission Log',
      maxDistance: 3.1,
      glowDistance: 4.2,
      onInteract: () => {
        this.audio.playInteractNote(this._worldPos(transLog));
        this.cluesFound.transLog = true;
        const body =
          'CONFIDENTIAL TRANSMISSION LOG // DR. ARIS THORNE\n\nActive Carrier Band: 432.8 MHz\nCalibration Offset: +4\n\nReminder: Combine the Base Index for the active band with this +4 offset to resolve the Caesar cipher on the Main Command Terminal.';
        this._addJournalEntry({
          id: 'trans_log',
          sector: 'SECTOR C // CONTROL ROOM',
          title: 'Confidential Transmission Log',
          body,
        });
        this.hud.showClueToast({
          badge: 'JOURNAL UPDATED',
          title: 'CONFIDENTIAL TRANSMISSION LOG',
          message:
            'Active Carrier: 432.8 MHz | Calibration Offset: +4 (add to Band Base Index). Saved to Journal [J].',
          duration: 7000,
        });
      },
    });

    // Main Command Terminal (Locked until Puzzle 2 completes; hands off to Puzzle 4 after solve)
    const cmdFrameMeshes = commandTerminal.children.filter((_, i) => i !== 1);
    this.interaction.register({
      id: 'command_terminal',
      object3D: commandTerminal,
      highlightMeshes: cmdFrameMeshes,
      badge: 'COMMAND TERMINAL',
      enabled: () => !this.solved,
      locked: () => !this.powerPuzzle.powerRestored,
      prompt: () => {
        if (!this.powerPuzzle.powerRestored) {
          return 'Main Command Terminal Offline (Restore Power First)';
        }
        return 'Open Signal Decoder Terminal';
      },
      maxDistance: 3.2,
      glowDistance: 4.6,
      onInteract: () => {
        const pos = this._worldPos(commandTerminal);
        if (!this.powerPuzzle.powerRestored) {
          this.audio.playAccessDenied(pos);
          this.hud.showClueToast({
            badge: 'OFFLINE',
            title: 'MAIN COMMAND TERMINAL',
            message: 'Insufficient bus voltage. Complete Puzzle 2 at the Sector C Breaker Panel first.',
            locked: true,
            duration: 4500,
          });
          return;
        }

        this.audio.playTerminalBeep(pos);
        this._syncTerminalUI(
          this.solved
            ? 'DECODED: Facility sealed to conceal failed Experiment Aether. Escape system vector active.'
            : 'Follow the decoding steps above. You can open Journal [J] anytime without losing your inputs.',
          false
        );
        if (this.onOpenTerminal) this.onOpenTerminal();
      },
    });
  }

  /**
   * Applies backward Caesar shift to uppercase A-Z letters.
   */
  caesarDecode(text, shift) {
    const s = ((shift % 26) + 26) % 26;
    let out = '';
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      if (code >= 65 && code <= 90) {
        out += String.fromCharCode(((code - 65 - s + 26) % 26) + 65);
      } else {
        out += text[i];
      }
    }
    return out;
  }

  selectFrequency(freq) {
    if (this.solved) return;
    this.selectedFreq = freq;
    this.audio.playButtonClick(this._worldPos(this.objects.commandTerminal));
    this._syncTerminalUI(
      freq === TARGET_FREQ
        ? 'Carrier locked on 432.8 MHz. Adjust the Caesar shift to decode the packet.'
        : `Static interference on ${freq} MHz. Verify the carrier frequency from your clues.`,
      false
    );
  }

  adjustShift(delta) {
    if (this.solved) return;
    this.shift = (this.shift + delta + 26) % 26;
    this.audio.playButtonClick(this._worldPos(this.objects.commandTerminal));
    this._syncTerminalUI(
      this.selectedFreq === TARGET_FREQ
        ? `Cipher shift set to ${this.shift}. Inspect the decoded preview.`
        : 'Carrier not locked — tune the correct frequency first.',
      false
    );
  }

  /**
   * Validates frequency, shift, and user-entered decoded transmission.
   */
  submit(rawInput) {
    if (this.solved) return true;
    const pos = this._worldPos(this.objects.commandTerminal);

    if (!this.powerPuzzle.powerRestored) {
      this.audio.playAccessDenied(pos);
      this._syncTerminalUI('Terminal offline: facility power must be restored first.', true);
      return false;
    }

    const normalized = String(rawInput || '')
      .trim()
      .toUpperCase()
      .replace(/\s+/g, ' ');

    if (this.selectedFreq !== TARGET_FREQ) {
      this.audio.playAccessDenied(pos);
      if (this.onWrongAttempt) this.onWrongAttempt();
      this._syncTerminalUI(
        `Carrier error: No valid transmission on ${this.selectedFreq} MHz.`,
        true
      );
      return false;
    }

    if (this.shift !== TARGET_SHIFT) {
      this.audio.playAccessDenied(pos);
      if (this.onWrongAttempt) this.onWrongAttempt();
      this._syncTerminalUI(
        `Checksum mismatch at Shift ${this.shift}. Derive Base Index + Offset from your clues.`,
        true
      );
      return false;
    }

    if (normalized !== PLAINTEXT) {
      this.audio.playAccessDenied(pos);
      if (this.onWrongAttempt) this.onWrongAttempt();
      this._syncTerminalUI(
        'Decoded message confirmation does not match the terminal preview. Check your spelling.',
        true
      );
      return false;
    }

    // Success -> Mystery Reveal!
    this.solved = true;
    this.audio.playPuzzleSuccess(pos);

    this._addJournalEntry({
      id: 'final_reveal',
      sector: 'DECODED TRANSMISSION // 432.8 MHz',
      title: 'Dr. Thorne — Final Transmission',
      body:
        'DECODED PACKET: "EXPERIMENT FAILED"\n\n' +
        'FULL LOG MESSAGE:\n' +
        '"If anyone is reading this, the facility was not abandoned by accident. Sub-Level 4 was intentionally sealed by the Directorate to conceal the catastrophic failure of Experiment Aether. I routed the emergency escape authorization sequence to the Sector E Airlock system before losing contact. Activate the emergency escape system and get out."',
    });

    this._syncTerminalUI(
      'MYSTERY REVEALED: Sub-Level 4 was intentionally sealed to conceal a failed experiment! Emergency escape override instructions logged to Journal [J].',
      false
    );
    this.hud.triggerPuzzleCelebration({
      key: 'puzzle3',
      title: 'SIGNAL DECODED',
      subtitle: 'PUZZLE 3/5 COMPLETED',
    });
    this.syncObjective();
    return true;
  }

  _syncTerminalUI(feedback, isError) {
    const onTargetFreq = this.selectedFreq === TARGET_FREQ;
    const preview = this.solved
      ? `${PLAINTEXT} — FACILITY SEALED TO CONCEAL PROJECT AETHER`
      : onTargetFreq
        ? this.caesarDecode(CIPHERTEXT, this.shift)
        : '~~~ CARRIER NOISE / NO DATA LOCK ~~~';

    const carrierStatus = this.solved
      ? 'DECODED // OVERRIDE VECTOR LOGGED'
      : onTargetFreq
        ? 'LOCKED // 432.8 MHz'
        : 'UNSTABLE // STATIC';

    this.hud.updateDecoderTerminal({
      frequency: this.selectedFreq,
      shift: this.shift,
      ciphertext: CIPHERTEXT,
      preview,
      carrierStatus,
      solved: this.solved,
      feedback,
      isError,
    });
  }

  syncObjective() {
    if (!this.powerPuzzle.powerRestored) return;
    if (this.solved) {
      this.hud.setObjective('Locate and activate the emergency escape system.');
    } else {
      this.hud.setObjective('Investigate the corrupted transmission.');
    }
  }

  /**
   * Renders the real-time animated waveform inside the Terminal UI modal.
   */
  drawModalWaveform(elapsedTime) {
    const canvas = this.hud.decoderWaveform;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;

    ctx.fillStyle = '#100D11';
    ctx.fillRect(0, 0, w, h);

    // Grid
    ctx.strokeStyle = 'rgba(161, 132, 73, 0.14)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(0, h * 0.5);
    ctx.lineTo(w, h * 0.5);
    ctx.stroke();

    const onFreq = this.selectedFreq === TARGET_FREQ;
    const locked = this.solved || (onFreq && this.shift === TARGET_SHIFT);

    ctx.strokeStyle = locked ? '#4bf59b' : onFreq ? '#A18449' : '#ff5a67';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let x = 0; x < w; x += 3) {
      const t = x / w;
      const env = Math.sin(t * Math.PI);
      let y = h * 0.5;
      if (locked) {
        y += Math.sin(t * 22 - elapsedTime * 5.0) * 24 * env;
      } else if (onFreq) {
        y +=
          (Math.sin(t * 22 - elapsedTime * 4.2) * 18 +
            Math.sin(t * 67 + elapsedTime * 11.0) * 9) *
          env;
      } else {
        y +=
          (Math.sin(t * 95 + elapsedTime * 18.0) * 14 +
            Math.cos(t * 43 - elapsedTime * 13.0) * 11) *
          env;
      }
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  /**
   * Stage-aware Puzzle 3 progressive hints without spoiling the final answer.
   */
  showHint() {
    this.audio.playTerminalBeep();

    let message = '';
    if (this.solved) {
      message =
        'Transmission decoded! Review the Mystery Reveal in your Journal [J] and prepare to activate the Sector E Exit Airlock (coming in the final phase).';
    } else if (!this.cluesFound.noteThorne) {
      message =
        "Search the West Oscilloscope Workbench in Sector A (Main Laboratory) for Dr. Thorne's handwritten note.";
    } else if (!this.cluesFound.freqChart) {
      message =
        'Look on the West wall of Sector B (Connecting Hallway) for the framed Signal Frequency Reference Chart.';
    } else if (!this.cluesFound.transLog) {
      message =
        'Check the Observation Console desk inside Sector C (Control Room) for the Confidential Transmission Log.';
    } else {
      message =
        'Open the Main Command Terminal [E] and your Journal [J]. Lock onto the frequency from Dr. Thorne\'s note, add its Chart Base Index to the Control Log\'s Calibration Offset for the Caesar Shift, and type the decoded phrase.';
    }

    this.hud.showClueToast({
      badge: 'HINT',
      title: 'PUZZLE 3 ASSISTANCE',
      message,
      duration: 7500,
    });
  }

  /**
   * Animates the 3D Command Terminal screen and console point light once power is online.
   */
  update(dt, elapsedTime) {
    const powered = this.powerPuzzle.powerRestored;
    const cmdMat = this.objects.commandTerminal.userData.screenMat;

    if (powered && cmdMat) {
      if (!this._screenActivated) {
        this._screenActivated = true;
        cmdMat.map = this._animatedDisplay.texture;
        cmdMat.emissiveMap = this._animatedDisplay.texture;
        cmdMat.needsUpdate = true;
      }

      this._displayTimer += dt;
      if (this._displayTimer >= 0.066) {
        this._displayTimer = 0;
        this._animatedDisplay.draw(elapsedTime, this.solved);
      }

      const targetIntensity = this.solved ? 6.0 : 4.5 + Math.sin(elapsedTime * 3.0) * 0.8;
      this._consoleLight.intensity += (targetIntensity - this._consoleLight.intensity) * Math.min(1, dt * 4);
      this._consoleLight.color.setHex(this.solved ? 0x4bf59b : 0xa18449);
    } else {
      this._consoleLight.intensity = 0;
    }
  }

  /**
   * Resets all Puzzle 3 clues, journal entries, terminal inputs, and 3D monitor state.
   */
  reset() {
    this.cluesFound.noteThorne = false;
    this.cluesFound.freqChart = false;
    this.cluesFound.transLog = false;
    this.journalEntries = [];

    this.selectedFreq = '108.4';
    this.shift = 0;
    this.solved = false;
    this._screenActivated = false;
    this._displayTimer = 0;
    this._consoleLight.intensity = 0;

    if (this.hud.decoderInput) {
      this.hud.decoderInput.value = '';
      this.hud.decoderInput.disabled = false;
    }

    this.hud.updateJournal(this.journalEntries);
    this._syncTerminalUI(
      'Tune the carrier frequency, set the Caesar shift derived from your clues, and submit the decoded transmission.',
      false
    );
  }
}

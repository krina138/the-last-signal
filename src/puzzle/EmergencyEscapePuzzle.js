import * as THREE from 'three';

const TARGET_SECTOR = 'SECTOR E';
const TARGET_BAND = '432.8';
const TARGET_PIN = '459'; // Sub-Level (4) + Band 3 Base Index (5) + Combined Shift (9)
const TARGET_PHRASE = 'EXPERIMENT FAILED';

/**
 * EmergencyEscapePuzzle implements Puzzle 4 ("Emergency Escape") and manages the
 * Sector E Airlock unsealing sequence, illuminated directional signs, dust particles,
 * collision boundary updates, and exit-threshold ending trigger.
 *
 * Computer Graphics Concepts Demonstrated:
 * - Animated Bi-Parting Door Geometry: Cubic ease-in-out interpolation of heavy steel
 *   blast door leaves and dynamic AABB portal collider deactivation.
 * - Procedural Dust Particle Systems (THREE.Points): Soft drifting unsealing dust bursts
 *   and atmospheric extraction-tunnel dust motes illuminated by distant lighting.
 * - Slowly Pulsing Dynamic Lighting & Emissive Signage: Smooth sinusoidal warning lights
 *   and emissive directional plaques revealed dynamically on override authorization.
 */
export class EmergencyEscapePuzzle {
  /**
   * @param {Object} deps
   * @param {THREE.Scene} deps.scene
   * @param {import('../engine/InteractionSystem.js').InteractionSystem} deps.interaction
   * @param {import('../engine/ColliderSystem.js').ColliderSystem} deps.colliders
   * @param {import('../world/LabEnvironment.js').LabEnvironment} deps.environment
   * @param {import('../textures/ProceduralTextures.js').ProceduralTextures} deps.textures
   * @param {import('../audio/ProceduralAudio.js').ProceduralAudio} deps.audio
   * @param {import('../ui/HUDManager.js').HUDManager} deps.hud
   * @param {import('./MissingKeycardPuzzle.js').MissingKeycardPuzzle} deps.keycardPuzzle
   * @param {import('./RestorePowerPuzzle.js').RestorePowerPuzzle} deps.powerPuzzle
   * @param {import('./DecodeSignalPuzzle.js').DecodeSignalPuzzle} deps.decodePuzzle
   * @param {Object} deps.objects
   * @param {() => void} deps.onOpenOverride
   * @param {() => void} deps.onAuthorized
   * @param {() => void} deps.onTriggerEnding
   */
  constructor({
    scene,
    interaction,
    colliders,
    environment,
    textures,
    audio,
    hud,
    keycardPuzzle,
    powerPuzzle,
    decodePuzzle,
    objects,
    onOpenOverride,
    onAuthorized,
    onTriggerEnding,
    onWrongAttempt = null,
  }) {
    this.scene = scene;
    this.interaction = interaction;
    this.colliders = colliders;
    this.environment = environment;
    this.textures = textures;
    this.audio = audio;
    this.hud = hud;
    this.keycardPuzzle = keycardPuzzle;
    this.powerPuzzle = powerPuzzle;
    this.decodePuzzle = decodePuzzle;
    this.objects = objects;

    this.onOpenOverride = onOpenOverride;
    this.onAuthorized = onAuthorized;
    this.onTriggerEnding = onTriggerEnding;
    this.onWrongAttempt = onWrongAttempt;

    this.selectedSector = 'SECTOR A';
    this.selectedBand = '108.4';
    this.escapeAuthorized = false;
    this.doorOpening = false;
    this.clearanceGranted = false;
    this.doorOpenProgress = 0;
    this._doorColliderCleared = false;
    this.endingTriggered = false;
    this.onEscapeAuthorized = null;
    this.onReaderInteract = null;

    this._audioPos = new THREE.Vector3();
    this._dustBurst = null;
    this._dustBurstVel = [];
    this._dustBurstAge = 0;
    this._dustBurstActive = false;

    this._tunnelMotes = null;
    this._tunnelMoteSeeds = [];

    this._initParticles();
    this._registerInteractables();
    this.reset();
  }

  _worldPos(obj) {
    obj.getWorldPosition(this._audioPos);
    return this._audioPos;
  }

  _initParticles() {
    // 1. Blast door unsealing dust burst
    const burstCount = 65;
    const burstPos = new Float32Array(burstCount * 3);
    for (let i = 0; i < burstCount; i++) {
      this._dustBurstVel.push(new THREE.Vector3());
    }
    const burstGeo = new THREE.BufferGeometry();
    burstGeo.setAttribute('position', new THREE.BufferAttribute(burstPos, 3));
    const burstMat = new THREE.PointsMaterial({
      color: 0xd8c8b6,
      map: this.textures.getParticleSpriteTexture(),
      size: 0.14,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this._dustBurst = new THREE.Points(burstGeo, burstMat);
    this._dustBurst.visible = false;
    this.scene.add(this._dustBurst);

    // 2. Ambient floating dust motes inside the exit passage
    const moteCount = 90;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      const bx = (Math.random() - 0.5) * 3.1;
      const by = 0.25 + Math.random() * 2.55;
      const bz = -24.5 - Math.random() * 9.2;
      motePos[i * 3] = bx;
      motePos[i * 3 + 1] = by;
      motePos[i * 3 + 2] = bz;
      this._tunnelMoteSeeds.push({
        bx,
        by,
        bz,
        phase: Math.random() * Math.PI * 2,
        speed: 0.4 + Math.random() * 0.65,
      });
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const moteMat = new THREE.PointsMaterial({
      color: 0xf4e4c4,
      map: this.textures.getParticleSpriteTexture(),
      size: 0.08,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this._tunnelMotes = new THREE.Points(moteGeo, moteMat);
    this._tunnelMotes.visible = false;
    this.scene.add(this._tunnelMotes);
  }

  _triggerDoorDust() {
    const posAttr = this._dustBurst.geometry.getAttribute('position');
    for (let i = 0; i < posAttr.count; i++) {
      posAttr.setXYZ(
        i,
        (Math.random() - 0.5) * 2.4,
        0.15 + Math.random() * 2.5,
        -24.45 + (Math.random() - 0.5) * 0.35
      );
      this._dustBurstVel[i].set(
        (Math.random() - 0.5) * 0.65,
        -0.12 - Math.random() * 0.28,
        (Math.random() - 0.3) * 0.7
      );
    }
    posAttr.needsUpdate = true;
    this._dustBurst.material.opacity = 0.55;
    this._dustBurst.visible = true;
    this._dustBurstAge = 0;
    this._dustBurstActive = true;
  }

  _registerInteractables() {
    const { commandTerminal, blastDoor } = this.objects;

    // 1. Main Command Terminal hands off from Puzzle 3 once the signal is decoded
    const cmdFrameMeshes = commandTerminal.children.filter((_, i) => i !== 1);
    this.interaction.register({
      id: 'command_escape_override',
      object3D: commandTerminal,
      highlightMeshes: cmdFrameMeshes,
      badge: 'ESCAPE OVERRIDE',
      enabled: () => this.decodePuzzle.solved,
      prompt: () =>
        this.escapeAuthorized
          ? 'Escape Override Authorized — Proceed to Sector E Airlock'
          : 'Open Emergency Escape Override Terminal',
      maxDistance: 3.2,
      glowDistance: 4.8,
      highlightColor: 0x4bf59b,
      onInteract: () => {
        const pos = this._worldPos(commandTerminal);
        if (!this.keycardPuzzle.doorUnlocked || !this.powerPuzzle.powerRestored || !this.decodePuzzle.solved) {
          this.audio.playAccessDenied(pos);
          this.hud.showClueToast({
            badge: 'LOCKED',
            title: 'OVERRIDE LOCKED',
            message: 'Complete Puzzles 1–3 before accessing the Emergency Escape Override.',
            locked: true,
          });
          return;
        }

        if (this.escapeAuthorized) {
          this.audio.playTerminalBeep(pos);
          this.hud.showClueToast({
            badge: 'AIRLOCK UNSEALED',
            title: 'SECTOR E ESCAPE ROUTE CLEAR',
            message:
              'Emergency escape override is already active. Follow the green directional signs to the Sector E Exit Airlock!',
            duration: 5000,
          });
          return;
        }

        this.audio.playTerminalBeep(pos);
        this._syncOverrideUI(
          'Verify the emergency instructions from Dr. Thorne\'s Final Transmission (Journal [J]) to unseal Sector E.',
          false
        );
        if (this.onOpenOverride) this.onOpenOverride();
      },
    });

    // 2. Sector E Exit Airlock Keypad Panel / Final Access Reader beside the blast door
    this.interaction.register({
      id: 'exit_airlock_kiosk',
      object3D: blastDoor.kiosk,
      highlightMeshes: [blastDoor.kiosk, blastDoor.lockScreen],
      badge: 'FINAL READER',
      locked: () => !this.escapeAuthorized || !this.clearanceGranted,
      prompt: () => {
        if (!this.escapeAuthorized) return 'Inspect Sector E Final Airlock Reader';
        if (this.clearanceGranted) return 'Final Clearance Granted — Walk Through Blast Door';
        return 'Tap Level-5 Master Keycard on Final Access Reader';
      },
      maxDistance: 3.3,
      glowDistance: 4.5,
      highlightColor: 0xff5a67,
      onInteract: () => {
        const pos = this._worldPos(blastDoor.kiosk);
        if (!this.powerPuzzle.powerRestored || !this.decodePuzzle.solved) {
          this.audio.playAccessDenied(pos);
          this.hud.showClueToast({
            badge: 'AIRLOCK SEALED',
            title: 'SECTOR E // EXIT AIRLOCK',
            message:
              'Exit blast door is locked. Restore Sector C facility power and decode the incoming transmission first.',
            locked: true,
            duration: 5200,
          });
          return;
        }

        if (!this.escapeAuthorized) {
          this.audio.playAccessDenied(pos);
          this.hud.showClueToast({
            badge: 'OVERRIDE REQUIRED',
            title: 'SECTOR E // AUTHORIZATION PENDING',
            message:
              'Airlock awaiting command authorization. Use the Sector C Main Command Terminal [E] and follow Dr. Thorne\'s Final Transmission in your Journal [J].',
            locked: true,
            duration: 6000,
          });
          return;
        }

        if (this.onReaderInteract) {
          this.onReaderInteract(pos);
          return;
        }

        this.audio.playTerminalBeep(pos);
      },
    });
  }

  selectSector(sector) {
    if (this.escapeAuthorized) return;
    this.selectedSector = sector;
    this.audio.playButtonClick(this._worldPos(this.objects.commandTerminal));
    this._syncOverrideUI(`Routing target staged: ${sector}.`, false);
  }

  selectBand(band) {
    if (this.escapeAuthorized) return;
    this.selectedBand = band;
    this.audio.playButtonClick(this._worldPos(this.objects.commandTerminal));
    this._syncOverrideUI(`Emergency carrier synced: ${band} MHz.`, false);
  }

  /**
   * Validates the Emergency Escape Override parameters derived from Puzzle 3 Journal entries.
   */
  submitOverride(rawPin, rawPhrase) {
    if (this.escapeAuthorized) return true;
    const pos = this._worldPos(this.objects.commandTerminal);

    if (!this.keycardPuzzle.doorUnlocked || !this.powerPuzzle.powerRestored || !this.decodePuzzle.solved) {
      this.audio.playAccessDenied(pos);
      this._syncOverrideUI('Prerequisites incomplete. Complete Puzzles 1–3 first.', true);
      return false;
    }

    const pin = String(rawPin || '').trim();
    const phrase = String(rawPhrase || '')
      .trim()
      .toUpperCase()
      .replace(/\s+/g, ' ');

    if (this.selectedSector !== TARGET_SECTOR) {
      this.audio.playAccessDenied(pos);
      if (this.onWrongAttempt) this.onWrongAttempt();
      this._syncOverrideUI(
        'Routing error: Check Dr. Thorne\'s Final Transmission (Journal [J]) for where the escape sequence was routed.',
        true
      );
      return false;
    }

    if (this.selectedBand !== TARGET_BAND) {
      this.audio.playAccessDenied(pos);
      if (this.onWrongAttempt) this.onWrongAttempt();
      this._syncOverrideUI(
        `Carrier error: ${this.selectedBand} MHz has no emergency vector. Verify the active band in your Journal [J].`,
        true
      );
      return false;
    }

    if (pin !== TARGET_PIN) {
      this.audio.playAccessDenied(pos);
      if (this.onWrongAttempt) this.onWrongAttempt();
      this._syncOverrideUI(
        'Fail-Safe PIN rejected. Combine [Sub-Level #] + [Band Base Index] + [Combined Shift] from your Journal [J].',
        true
      );
      return false;
    }

    if (phrase !== TARGET_PHRASE) {
      this.audio.playAccessDenied(pos);
      if (this.onWrongAttempt) this.onWrongAttempt();
      this._syncOverrideUI(
        'Authorization phrase mismatch. Enter the exact decoded transmission from Dr. Thorne\'s Final Transmission.',
        true
      );
      return false;
    }

    // Success -> Begin Emergency Escape Sequence!
    this.authorizeEscape();
    return true;
  }

  authorizeEscape() {
    if (this.escapeAuthorized) return;
    this.escapeAuthorized = true;

    const { blastDoor, escapeSigns, commandTerminal } = this.objects;
    const cmdPos = this._worldPos(commandTerminal);

    this.audio.playPuzzleSuccess(cmdPos);
    this.audio.startEmergencyAlarm();

    // Update Airlock monitor to pending Level-5 Master Keycard tap (keeps door & red indicator sealed until Puzzle 5!)
    const pendingTex = this.textures.getMonitorTexture('airlock_pending');
    blastDoor.lockScreenMat.map = pendingTex;
    blastDoor.lockScreenMat.emissiveMap = pendingTex;
    blastDoor.lockScreenMat.needsUpdate = true;

    this.colliders.updateLandmark('locked_exit', {
      badge: 'CLEARANCE LVL-5',
      locked: true,
      message: 'Override Active — Tap Level-5 Master Keycard on final reader to open blast door.',
    });

    // Reveal illuminated directional signs & turn on emergency escape warning lights
    for (const sign of escapeSigns) {
      sign.group.visible = true;
    }
    this.environment.setEscapeMode(true);

    this.hud.setObjective('Retrieve the Level-5 Master Security Keycard from the Secondary Security Control Station.');
    this._syncOverrideUI('OVERRIDE AUTHORIZED — Retrieve Level-5 Master Keycard from Secondary Security Station!', false);
    this.hud.triggerPuzzleCelebration({
      key: 'puzzle4',
      title: 'OVERRIDE AUTHORIZED',
      subtitle: 'PUZZLE 4/5 COMPLETED',
      grand: false,
    });

    if (this.onEscapeAuthorized) this.onEscapeAuthorized();
    if (this.onAuthorized) this.onAuthorized();
  }

  /**
   * Unseals and mechanically opens the heavy Sector E blast door after Puzzle 5 Final Security Clearance.
   */
  openBlastDoor() {
    if (this.doorOpening) return;
    this.clearanceGranted = true;
    this.doorOpening = true;

    const { blastDoor } = this.objects;
    const doorPos = this._worldPos(blastDoor.group);
    this.audio.playBlastDoorOpen(doorPos);

    // Transition final access bar & screen from red to emerald green
    const green = new THREE.Color(0x2eff88);
    blastDoor.lockBarMat.color.copy(green);
    blastDoor.lockBarMat.emissive.copy(green);

    const unlockedTex = this.textures.getMonitorTexture('airlock_unlocked');
    blastDoor.lockScreenMat.map = unlockedTex;
    blastDoor.lockScreenMat.emissiveMap = unlockedTex;
    blastDoor.lockScreenMat.needsUpdate = true;

    this.colliders.updateLandmark('locked_exit', {
      badge: 'ESCAPE ROUTE',
      locked: false,
      message: 'Final Clearance Granted — Walk through the open blast door to escape!',
    });

    this._tunnelMotes.visible = true;
    this._triggerDoorDust();
    this.hud.setDoorUnlocked(true);
  }

  _syncOverrideUI(feedback, isError) {
    this.hud.updateEscapeOverride({
      sector: this.selectedSector,
      band: this.selectedBand,
      authorized: this.escapeAuthorized,
      feedback,
      isError,
    });
  }

  showHint() {
    this.audio.playTerminalBeep();

    let message = '';
    if (this.escapeAuthorized) {
      message =
        'The Sector E blast door is open! Exit the Control Room, follow the illuminated green directional signs down Sector B Hallway, and walk straight through the open blast door.';
    } else {
      message =
        'Open the Main Command Terminal [E] and your Journal [J]. Set Routing to the Airlock Sector named in Dr. Thorne\'s Final Transmission, lock the Emergency Band (432.8 MHz), build the 3-digit PIN from [Sub-Level #] + [Band Base Index] + [Combined Shift], and enter the decoded packet phrase.';
    }

    this.hud.showClueToast({
      badge: 'HINT',
      title: 'PUZZLE 4 ASSISTANCE',
      message,
      duration: 8000,
    });
  }

  /**
   * Animates the bi-parting heavy blast door, dust particles, and detects exit threshold crossing.
   */
  update(dt, elapsedTime, playerPos) {
    const { blastDoor } = this.objects;

    // 1. Smoothly slide bi-parting blast door leaves apart ONLY after Puzzle 5 Final Clearance
    if (this.doorOpening && this.doorOpenProgress < 1) {
      this.doorOpenProgress = Math.min(1, this.doorOpenProgress + dt * 0.45);
      const t = this.doorOpenProgress;
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      blastDoor.leftLeaf.position.x = -0.68 - ease * 1.34;
      blastDoor.rightLeaf.position.x = 0.68 + ease * 1.34;

      // Remove door portal collider ONLY once the physical gap is sufficiently clear
      if (this.doorOpenProgress >= 0.72 && !this._doorColliderCleared) {
        this._doorColliderCleared = true;
        this.colliders.setBoxEnabled('exit_blast_door', false);
      }
    }

    // 2. Unsealing dust burst around blast door frame
    if (this._dustBurstActive) {
      this._dustBurstAge += dt;
      const posAttr = this._dustBurst.geometry.getAttribute('position');
      for (let i = 0; i < posAttr.count; i++) {
        const v = this._dustBurstVel[i];
        posAttr.setXYZ(
          i,
          posAttr.getX(i) + v.x * dt,
          Math.max(0.05, posAttr.getY(i) + v.y * dt),
          posAttr.getZ(i) + v.z * dt
        );
      }
      posAttr.needsUpdate = true;
      this._dustBurst.material.opacity = Math.max(0, 0.55 * (1 - this._dustBurstAge / 3.2));
      if (this._dustBurstAge >= 3.2) {
        this._dustBurstActive = false;
        this._dustBurst.visible = false;
      }
    }

    // 3. Gently drifting atmospheric motes inside the exit passage
    if (this._tunnelMotes.visible) {
      const posAttr = this._tunnelMotes.geometry.getAttribute('position');
      for (let i = 0; i < posAttr.count; i++) {
        const s = this._tunnelMoteSeeds[i];
        posAttr.setXYZ(
          i,
          s.bx + Math.sin(elapsedTime * s.speed + s.phase) * 0.14,
          s.by + Math.cos(elapsedTime * s.speed * 0.8 + s.phase) * 0.1,
          s.bz + Math.sin(elapsedTime * 0.4 + s.phase) * 0.12
        );
      }
      posAttr.needsUpdate = true;
    }

    // 4. Trigger cinematic ending strictly when all 5 puzzles are solved & player crosses the open blast door
    if (
      this.escapeAuthorized &&
      this.clearanceGranted &&
      !this.endingTriggered &&
      this.doorOpenProgress >= 0.72 &&
      playerPos &&
      playerPos.z <= -25.65 &&
      Math.abs(playerPos.x) < 1.45
    ) {
      this.endingTriggered = true;
      if (this.onTriggerEnding) this.onTriggerEnding();
    }
  }

  /**
   * Resets all Puzzle 4 state, blast door position/textures, colliders, signs, and particles.
   */
  reset() {
    const { blastDoor, escapeSigns } = this.objects;

    this.selectedSector = 'SECTOR A';
    this.selectedBand = '108.4';
    this.escapeAuthorized = false;
    this.doorOpening = false;
    this.clearanceGranted = false;
    this.doorOpenProgress = 0;
    this._doorColliderCleared = false;
    this.endingTriggered = false;

    this._dustBurstActive = false;
    this._dustBurst.visible = false;
    this._tunnelMotes.visible = false;

    blastDoor.leftLeaf.position.x = -0.68;
    blastDoor.rightLeaf.position.x = 0.68;

    const red = new THREE.Color(0xff3b4e);
    const redEmissive = new THREE.Color(0xff1e38);
    blastDoor.lockBarMat.color.copy(red);
    blastDoor.lockBarMat.emissive.copy(redEmissive);

    const lockedTex = this.textures.getMonitorTexture('lockdown');
    blastDoor.lockScreenMat.map = lockedTex;
    blastDoor.lockScreenMat.emissiveMap = lockedTex;
    blastDoor.lockScreenMat.needsUpdate = true;

    for (const sign of escapeSigns) {
      sign.group.visible = false;
    }

    this.colliders.setBoxEnabled('exit_blast_door', true);
    this.colliders.updateLandmark('locked_exit', {
      badge: 'LOCKED EXIT',
      locked: true,
      message: 'Exit Airlock Sealed — Restore facility power and override security to escape.',
    });
    this.environment.setEscapeMode(false, true);
    this.audio.stopEmergencyAlarm();

    if (this.hud.escapePinInput) {
      this.hud.escapePinInput.value = '';
      this.hud.escapePinInput.disabled = false;
    }
    if (this.hud.escapePhraseInput) {
      this.hud.escapePhraseInput.value = '';
      this.hud.escapePhraseInput.disabled = false;
    }

    this._syncOverrideUI(
      'Verify the emergency instructions from Dr. Thorne\'s Final Transmission (Journal [J]) to unseal Sector E.',
      false
    );
  }
}

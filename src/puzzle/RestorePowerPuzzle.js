import * as THREE from 'three';

const BUS_VOLTAGES = [240, 120, 180, 220];
const TARGET_VOLTAGE = 640;
// Unique valid configuration: BUS 1 (240V) + BUS 3 (180V) + BUS 4 (220V) = 640V, BUS 2 OFF
const SOLUTION = [true, false, true, true];

/**
 * RestorePowerPuzzle implements Phase 3 — Puzzle 2 ("Restore the Power").
 *
 * Progression:
 * 1. Enter unlocked Sector C Control Room and read the Maintenance SOP note and North
 *    Telemetry Terminal to deduce the 640V safe startup circuit configuration.
 * 2. Interact [E] with the Control Room High-Voltage Electrical Panel to open the
 *    interactive circuit interface.
 * 3. Toggle the 4 circuit switches (animating both UI needle/LEDs and 3D wall levers/needle),
 *    then engage ACTIVATE POWER.
 * 4. Upon valid configuration, restores facility lighting, boosts emissive computer screens,
 *    emits a 3D electrical spark burst, transitions music, and activates the Main Command Terminal.
 *
 * Computer Graphics Concepts Demonstrated:
 * - Animated Emissive & Lighting Interpolation: Smoothly ramps facility PointLights/SpotLights
 *   and monitor screen emissiveIntensity across frames upon restoration.
 * - Procedural Particle System (THREE.Points): Emits radial electrical spark particles with
 *   velocity integration, gravity damping, and additive blending on power activation.
 */
export class RestorePowerPuzzle {
  /**
   * @param {Object} deps
   * @param {THREE.Scene} deps.scene
   * @param {import('../engine/InteractionSystem.js').InteractionSystem} deps.interaction
   * @param {import('../world/LabEnvironment.js').LabEnvironment} deps.environment
   * @param {import('../world/LabProps.js').LabProps} deps.props
   * @param {import('../textures/ProceduralTextures.js').ProceduralTextures} deps.textures
   * @param {import('../audio/ProceduralAudio.js').ProceduralAudio} deps.audio
   * @param {import('../ui/HUDManager.js').HUDManager} deps.hud
   * @param {import('./MissingKeycardPuzzle.js').MissingKeycardPuzzle} deps.keycardPuzzle
   * @param {Object} deps.objects
   * @param {() => void} deps.onOpenPanel
   */
  constructor({
    scene,
    interaction,
    environment,
    props,
    textures,
    audio,
    hud,
    keycardPuzzle,
    objects,
    onOpenPanel,
    onWrongAttempt = null,
  }) {
    this.scene = scene;
    this.interaction = interaction;
    this.environment = environment;
    this.props = props;
    this.textures = textures;
    this.audio = audio;
    this.hud = hud;
    this.keycardPuzzle = keycardPuzzle;
    this.objects = objects;
    this.onOpenPanel = onOpenPanel;
    this.onWrongAttempt = onWrongAttempt;

    this.switches = [false, false, false, false];
    this.cluesFound = {
      noteControl: false,
      ctrlTerminal: false,
    };
    this.powerRestored = false;
    this.commandInspected = false;
    this.screenEmissive = 0.55;

    // 3D electrical surge flash & spark particle burst
    this._surgeLight = new THREE.PointLight(0xe6c88a, 0, 10, 1.4);
    this._surgeLight.position.set(3.6, 1.5, -14.8);
    this.scene.add(this._surgeLight);
    this._surgeIntensity = 0;

    this._sparks = null;
    this._sparkAge = 0;
    this._sparkActive = false;
    this._audioPos = new THREE.Vector3();
    this._initSparkParticles();

    this._registerInteractables();
    this.reset();
  }

  _worldPos(obj) {
    obj.getWorldPosition(this._audioPos);
    return this._audioPos;
  }

  _initSparkParticles() {
    const count = 42;
    const positions = new Float32Array(count * 3);
    this._sparkVelocities = [];
    for (let i = 0; i < count; i++) {
      this._sparkVelocities.push(new THREE.Vector3());
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.PointsMaterial({
      color: 0xe8c984,
      map: this.textures.getParticleSpriteTexture(),
      size: 0.095,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this._sparks = new THREE.Points(geo, mat);
    this._sparks.visible = false;
    this.scene.add(this._sparks);
  }

  _triggerSparks(origin = new THREE.Vector3(3.6, 1.45, -15.18), intensity = 16) {
    this._surgeLight.position.copy(origin);
    this._surgeIntensity = intensity;

    const posAttr = this._sparks.geometry.getAttribute('position');
    for (let i = 0; i < posAttr.count; i++) {
      posAttr.setXYZ(i, origin.x, origin.y, origin.z);
      this._sparkVelocities[i].set(
        (Math.random() - 0.5) * 3.4,
        Math.random() * 2.4 + 0.3,
        Math.random() * 2.2 + 0.5
      );
    }
    posAttr.needsUpdate = true;
    this._sparks.material.opacity = 1.0;
    this._sparks.visible = true;
    this._sparkAge = 0;
    this._sparkActive = true;
  }

  _registerInteractables() {
    const { noteControl, ctrlTerminal, ctrlElectricalPanel } = this.objects;

    // 1. Control Room Maintenance SOP Note
    this.interaction.register({
      id: 'note_control',
      object3D: noteControl,
      badge: 'MAINTENANCE NOTE',
      prompt: 'Read Power Restoration SOP',
      maxDistance: 3.1,
      glowDistance: 4.2,
      onInteract: () => {
        this.audio.playInteractNote(this._worldPos(noteControl));
        this.cluesFound.noteControl = true;
        this.hud.showClueToast({
          badge: 'SOP REV.4',
          title: 'POWER RESTORATION PROCEDURE',
          message:
            '1) Total startup load must equal exactly 640V. 2) BUS 1 (Reactor, 240V) and BUS 4 (Command, 220V) are mandatory. 3) Never pair BUS 2 (Aux Shunt, 120V) with BUS 3 (Coolant, 180V).',
          duration: 7500,
        });
        this.syncObjective();
      },
    });

    // 2. Control Room North Telemetry Terminal
    this.interaction.register({
      id: 'ctrl_terminal',
      object3D: ctrlTerminal,
      badge: 'TELEMETRY',
      prompt: 'Read Thermal Diagnostics',
      maxDistance: 3.2,
      glowDistance: 4.4,
      onInteract: () => {
        this.audio.playTerminalBeep(this._worldPos(ctrlTerminal));
        this.cluesFound.ctrlTerminal = true;
        this.hud.showClueToast({
          badge: 'DIAGNOSTICS',
          title: 'SECTOR C // THERMAL & BUS RATINGS',
          message:
            'Core coolant critical: BUS 3 (Coolant Pump) MUST be ONLINE before startup. Ratings -> BUS 1: 240V | BUS 2: 120V | BUS 3: 180V | BUS 4: 220V.',
          duration: 7500,
        });
        this.syncObjective();
      },
    });

    // 3. Control Room High-Voltage Electrical Panel
    this.interaction.register({
      id: 'ctrl_electrical_panel',
      object3D: ctrlElectricalPanel.group,
      highlightMeshes: [ctrlElectricalPanel.group.children[0], ctrlElectricalPanel.group.children[1]],
      badge: 'BREAKER PANEL',
      locked: () => !this.keycardPuzzle.doorUnlocked,
      prompt: () =>
        this.powerRestored
          ? 'Inspect Electrical Panel (640V ONLINE)'
          : 'Configure High-Voltage Breakers',
      maxDistance: 3.2,
      glowDistance: 4.4,
      onInteract: () => {
        const panelPos = this._worldPos(ctrlElectricalPanel.group);
        if (!this.keycardPuzzle.doorUnlocked) {
          this.audio.playAccessDenied(panelPos);
          this.hud.showClueToast({
            badge: 'LOCKED',
            title: 'CONTROL ROOM ACCESS REQUIRED',
            message: 'Unlock the Control Room security door first.',
            locked: true,
          });
          return;
        }

        this.audio.playElectricalHum(panelPos);
        this._syncPanelUI(
          this.powerRestored
            ? 'Facility distribution bus nominal at 640V.'
            : 'Configure the four bus breakers and engage main startup relay.',
          false
        );
        if (this.onOpenPanel) this.onOpenPanel();
      },
    });
  }

  getTotalVoltage() {
    let sum = 0;
    for (let i = 0; i < 4; i++) {
      if (this.switches[i]) sum += BUS_VOLTAGES[i];
    }
    return sum;
  }

  toggleBus(index) {
    if (this.powerRestored || index < 0 || index > 3) return;
    this.switches[index] = !this.switches[index];
    this.audio.playSwitchClick(this.switches[index], this._worldPos(this.objects.ctrlElectricalPanel.group));
    this._sync3DBreakers();
    this._syncPanelUI(
      `Bus ${index + 1} switched ${this.switches[index] ? 'ON' : 'OFF'}. Current load: ${this.getTotalVoltage()}V.`,
      false
    );
  }

  /**
   * Validates the 4-switch configuration when ACTIVATE POWER is pressed.
   */
  activatePower() {
    if (this.powerRestored) return true;

    const panelPos = this._worldPos(this.objects.ctrlElectricalPanel.group);

    if (!this.keycardPuzzle.doorUnlocked) {
      this.audio.playPowerWarning(panelPos);
      this._syncPanelUI('Error: Control Room authorization required.', true);
      return false;
    }

    const total = this.getTotalVoltage();
    const isCorrect = this.switches.every((val, i) => val === SOLUTION[i]);

    if (!isCorrect) {
      this.audio.playPowerWarning(panelPos);
      if (this.onWrongAttempt) this.onWrongAttempt();
      this._triggerSparks(new THREE.Vector3(3.6, 1.45, -15.16), 8);

      let reason = 'Invalid circuit configuration.';
      if (total > TARGET_VOLTAGE) {
        reason = `OVERLOAD TRIP (${total}V): Exceeds ${TARGET_VOLTAGE}V startup limit.`;
      } else if (this.switches[1] && this.switches[2]) {
        reason = 'BUS CONFLICT: Aux Shunt (BUS 2) cannot run alongside Coolant (BUS 3).';
      } else if (!this.switches[0] || !this.switches[3]) {
        reason = 'BOOT FAULT: Mandatory Reactor (BUS 1) or Command (BUS 4) is offline.';
      } else if (!this.switches[2]) {
        reason = 'THERMAL FAULT: Coolant Pump (BUS 3) must remain online.';
      } else {
        reason = `UNDER-VOLTAGE (${total}V): Startup requires ${TARGET_VOLTAGE}V.`;
      }

      this._syncPanelUI(reason, true);
      return false;
    }

    // Valid configuration -> Restore facility power!
    this.powerRestored = true;
    this.audio.playPowerRestore(panelPos);
    this.audio.setPowerRestored(true);
    this.environment.setPowerRestored(true);
    this._triggerSparks(new THREE.Vector3(3.6, 1.45, -15.16), 22);

    this._sync3DBreakers();
    this.hud.setPowerRestored(true);
    this._syncPanelUI('POWER RESTORED — 640V NOMINAL. Main Command Terminal receiving incoming signal!', false);
    this.hud.triggerPuzzleCelebration({
      key: 'puzzle2',
      title: 'POWER RESTORED',
      subtitle: 'PUZZLE 2/5 COMPLETED',
    });
    this.syncObjective();
    return true;
  }

  _syncPanelUI(feedback, isError) {
    this.hud.updatePowerPanel({
      switches: this.switches,
      totalVoltage: this.getTotalVoltage(),
      restored: this.powerRestored,
      feedback,
      isError,
    });
  }

  _sync3DBreakers() {
    const panel = this.objects.ctrlElectricalPanel;
    const green = new THREE.Color(0x2eff88);
    const gold = new THREE.Color(0xa18449);
    const red = new THREE.Color(0xff3b4e);

    if (this.powerRestored) {
      panel.statusLedMat.color.copy(green);
      panel.statusLedMat.emissive.copy(green);
    } else {
      panel.statusLedMat.color.copy(red);
      panel.statusLedMat.emissive.copy(red);
    }

    for (let i = 0; i < 4; i++) {
      const isOn = this.switches[i];
      const c = this.powerRestored && isOn ? green : isOn ? gold : red;
      panel.switchLedMats[i].color.copy(c);
      panel.switchLedMats[i].emissive.copy(c);
    }
  }

  syncObjective() {
    if (!this.keycardPuzzle.doorUnlocked) return;

    if (this.powerRestored) {
      this.hud.setObjective('Investigate the corrupted transmission.');
    } else if (this.cluesFound.noteControl || this.cluesFound.ctrlTerminal) {
      this.hud.setObjective(
        'Clue found: Configure the Sector C High-Voltage Breaker Panel to exactly 640V.'
      );
    } else {
      this.hud.setObjective(
        'Control Room unlocked! Search Sector C for power clues and restore facility electricity.'
      );
    }
  }

  /**
   * Returns a stage-aware Puzzle 2 hint once the Control Room is unlocked.
   */
  showHint() {
    this.audio.playTerminalBeep();

    let message = '';
    if (this.powerRestored) {
      message =
        'Facility power is ONLINE! Approach the dual-monitor Observation Console overlooking the Main Lab and press [E] on the Main Command Terminal.';
    } else if (!this.cluesFound.noteControl || !this.cluesFound.ctrlTerminal) {
      message =
        'Inspect both the Maintenance SOP note and the glowing Telemetry Terminal on the North desk inside the Control Room (Sector C).';
    } else {
      message =
        'At the Control Room Breaker Panel [E], enable BUS 1 (240V), BUS 3 (180V), and BUS 4 (220V) for 640V total — keep BUS 2 (Aux Shunt) OFF.';
    }

    this.hud.showClueToast({
      badge: 'HINT',
      title: 'PUZZLE 2 ASSISTANCE',
      message,
      duration: 7000,
    });
  }

  /**
   * Smoothly animates 3D breaker levers, analog gauge needle, screen emissive ramp, and sparks.
   */
  update(dt) {
    const panel = this.objects.ctrlElectricalPanel;

    // 1. Animate 3D breaker levers & voltage needle
    for (let i = 0; i < 4; i++) {
      const targetRot = this.switches[i] ? -0.45 : 0.45;
      panel.switchPivots[i].rotation.x += (targetRot - panel.switchPivots[i].rotation.x) * Math.min(1, dt * 12);
    }

    const totalV = this.getTotalVoltage();
    const targetNeedleZ = 1.1 - (Math.min(760, totalV) / 760) * 2.2;
    panel.needlePivot.rotation.z += (targetNeedleZ - panel.needlePivot.rotation.z) * Math.min(1, dt * 8);

    // 2. Smoothly boost monitor emissive brightness when power restores
    const targetEmissive = this.powerRestored ? 1.3 : 0.55;
    if (Math.abs(this.screenEmissive - targetEmissive) > 0.005) {
      this.screenEmissive += (targetEmissive - this.screenEmissive) * Math.min(1, dt * 2.5);
      for (const mat of this.props.screenMaterials) {
        mat.emissiveIntensity = this.screenEmissive;
      }
    }

    // 3. Surge light & electrical spark burst particle update
    if (this._surgeIntensity > 0.05) {
      this._surgeIntensity *= Math.exp(-7 * dt);
      this._surgeLight.intensity = this._surgeIntensity;
    } else {
      this._surgeLight.intensity = 0;
    }

    if (this._sparkActive) {
      this._sparkAge += dt;
      const posAttr = this._sparks.geometry.getAttribute('position');
      for (let i = 0; i < posAttr.count; i++) {
        const v = this._sparkVelocities[i];
        v.y -= 6.5 * dt; // gravity
        posAttr.setXYZ(
          i,
          posAttr.getX(i) + v.x * dt,
          posAttr.getY(i) + v.y * dt,
          posAttr.getZ(i) + v.z * dt
        );
      }
      posAttr.needsUpdate = true;
      this._sparks.material.opacity = Math.max(0, 1 - this._sparkAge / 0.75);
      if (this._sparkAge >= 0.75) {
        this._sparkActive = false;
        this._sparks.visible = false;
      }
    }
  }

  /**
   * Resets all Puzzle 2 state, 3D breakers, monitor textures, and facility power for New Game.
   */
  reset() {
    this.switches = [false, false, false, false];
    this.cluesFound.noteControl = false;
    this.cluesFound.ctrlTerminal = false;
    this.powerRestored = false;
    this.commandInspected = false;
    this.screenEmissive = 0.55;

    this._surgeIntensity = 0;
    this._surgeLight.intensity = 0;
    this._sparkActive = false;
    this._sparks.visible = false;

    this.environment.setPowerRestored(false, true);
    this.audio.setPowerRestored(false);

    // Restore original offline diagnostics screen on Main Command Terminal
    const offlineTex = this.textures.getMonitorTexture('diagnostics');
    const cmdMat = this.objects.commandTerminal.userData.screenMat;
    if (cmdMat) {
      cmdMat.map = offlineTex;
      cmdMat.emissiveMap = offlineTex;
      cmdMat.needsUpdate = true;
    }

    for (const mat of this.props.screenMaterials) {
      mat.emissiveIntensity = 0.55;
    }

    const panel = this.objects.ctrlElectricalPanel;
    for (let i = 0; i < 4; i++) {
      panel.switchPivots[i].rotation.x = 0.45;
    }
    panel.needlePivot.rotation.z = 1.1;

    this._sync3DBreakers();
    this.hud.setPowerRestored(false);
    this._syncPanelUI('Configure the four bus breakers and engage main startup relay.', false);
  }
}

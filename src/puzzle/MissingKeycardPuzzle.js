import * as THREE from 'three';

/**
 * MissingKeycardPuzzle implements Phase 2 — Puzzle 1 ("The Missing Keycard").
 *
 * Progression:
 * 1. Explore Main Lab clues: Research Notes & East Diagnostics Terminal point toward the
 *    West Oscilloscope Workbench drawer.
 * 2. Open the West Oscilloscope Workbench drawer (smooth 3D slide animation) to reveal the
 *    hidden Level-2 Security Keycard.
 * 3. Collect the Keycard into the player's Inventory.
 * 4. Approach the locked Control Room Security Door in Sector B Hallway and authorize via
 *    the Keycard Reader to trigger the smooth bi-parting door animation and unlock passage.
 *
 * Computer Graphics Concepts Demonstrated:
 * - Parameterized Easing Animations: Cubic ease-in-out / ease-out curves interpolate
 *   local-space translations for drawers and sliding armored door leaves smoothly across frames.
 * - Dynamic Bounding Volume Toggling: Disables the Control Room door AABB collider upon
 *   authorization without rebuilding static scene collision geometry.
 */
export class MissingKeycardPuzzle {
  /**
   * @param {Object} deps
   * @param {import('../engine/InteractionSystem.js').InteractionSystem} deps.interaction
   * @param {import('../engine/ColliderSystem.js').ColliderSystem} deps.colliders
   * @param {import('../audio/ProceduralAudio.js').ProceduralAudio} deps.audio
   * @param {import('../ui/HUDManager.js').HUDManager} deps.hud
   * @param {Object} deps.objects - Scene references created by LabLayout
   */
  constructor({ interaction, colliders, audio, hud, objects, onWrongAttempt = null }) {
    this.interaction = interaction;
    this.colliders = colliders;
    this.audio = audio;
    this.hud = hud;
    this.objects = objects;
    this.onWrongAttempt = onWrongAttempt;

    this.inventory = [];
    this.cluesFound = {
      noteEast: false,
      terminalEast: false,
      noteWest: false,
    };

    this.chemDrawerOpen = false;
    this.chemDrawerProgress = 0;

    this.oscDrawerOpen = false;
    this.oscDrawerProgress = 0;

    this.keycardCollected = false;
    this.doorUnlocked = false;
    this.doorOpenProgress = 0;

    this._audioPos = new THREE.Vector3();
    this._registerInteractables();
    this.reset();
  }

  _worldPos(obj) {
    obj.getWorldPosition(this._audioPos);
    return this._audioPos;
  }

  _registerInteractables() {
    const {
      noteEast,
      terminalEast,
      noteWest,
      chemDrawer,
      oscDrawer,
      keycard,
      securityDoor,
    } = this.objects;

    // 1. East Computer Desk Research Note
    this.interaction.register({
      id: 'note_east',
      object3D: noteEast,
      badge: 'NOTE',
      prompt: 'Read Shift Handover Note',
      maxDistance: 3.1,
      glowDistance: 4.2,
      onInteract: () => {
        this.audio.playInteractNote(this._worldPos(noteEast));
        this.cluesFound.noteEast = true;
        this.hud.showClueToast({
          badge: 'CLUE',
          title: 'SHIFT HANDOVER NOTE — DR. VANCE',
          message:
            'I misplaced my Level-2 Control Room Keycard during calibration. Check the East Diagnostics Terminal for my last badge swipe before I walked to the West Wing.',
        });
        this._syncObjective();
      },
    });

    // 2. East Diagnostics Terminal
    this.interaction.register({
      id: 'terminal_east',
      object3D: terminalEast,
      badge: 'TERMINAL',
      prompt: 'Check Security Access Log',
      maxDistance: 3.2,
      glowDistance: 4.5,
      onInteract: () => {
        this.audio.playTerminalBeep(this._worldPos(terminalEast));
        this.cluesFound.terminalEast = true;
        this.hud.showClueToast({
          badge: 'TERMINAL LOG',
          title: 'BADGE #402-VANCE // LAST LOGGED ACTIVITY',
          message:
            'Last badge scan: Main Lab East -> West Wing (02:58). Lab Tech note attached: "Found Dr. Vance\'s stray keycard and secured it inside the West Oscilloscope Workbench drawer."',
        });
        this._syncObjective();
      },
    });

    // 3. West Chemistry Desk Research Note
    this.interaction.register({
      id: 'note_west',
      object3D: noteWest,
      badge: 'NOTE',
      prompt: 'Read Bench Log #14',
      maxDistance: 3.1,
      glowDistance: 4.2,
      onInteract: () => {
        this.audio.playInteractNote(this._worldPos(noteWest));
        this.cluesFound.noteWest = true;
        this.hud.showClueToast({
          badge: 'CLUE',
          title: 'BENCH LOG #14 — WEST CHEMISTRY WING',
          message:
            'Moved the stray Level-2 Keycard away from the chemical flasks and locked it in the top drawer of the adjacent West Oscilloscope Workbench.',
        });
        this._syncObjective();
      },
    });

    // 4. West Chemistry Desk Drawer (empty decoy)
    this.interaction.register({
      id: 'drawer_chem',
      object3D: chemDrawer,
      badge: 'DRAWER',
      prompt: () => (this.chemDrawerOpen ? 'Close Chemistry Drawer' : 'Open Chemistry Drawer'),
      maxDistance: 2.8,
      glowDistance: 3.6,
      onInteract: () => {
        this.chemDrawerOpen = !this.chemDrawerOpen;
        this.audio.playDrawerSlide(this._worldPos(chemDrawer));
        if (this.chemDrawerOpen) {
          this.hud.showClueToast({
            badge: 'DRAWER',
            title: 'WEST CHEMISTRY DRAWER',
            message: 'Empty — only spare glass pipettes and reagent labels inside.',
            duration: 3800,
          });
        }
      },
    });

    // 5. West Oscilloscope Bench Drawer (hides the Keycard!)
    this.interaction.register({
      id: 'drawer_osc',
      object3D: oscDrawer,
      badge: 'DRAWER',
      prompt: () => (this.oscDrawerOpen ? 'Close Oscilloscope Drawer' : 'Open Oscilloscope Drawer'),
      enabled: () => !this.oscDrawerOpen || this.keycardCollected,
      maxDistance: 2.8,
      glowDistance: 3.8,
      onInteract: () => {
        this.oscDrawerOpen = !this.oscDrawerOpen;
        this.audio.playDrawerSlide(this._worldPos(oscDrawer));
        if (this.oscDrawerOpen && !this.keycardCollected) {
          keycard.visible = true;
          this.hud.showClueToast({
            badge: 'DISCOVERY',
            title: 'OSCILLOSCOPE WORKBENCH DRAWER',
            message: 'A glowing Level-2 Security Keycard is resting inside the drawer!',
            duration: 4500,
          });
        }
        this._syncObjective();
      },
    });

    // 6. Hidden Security Keycard inside Oscilloscope Drawer
    this.interaction.register({
      id: 'security_keycard',
      object3D: keycard,
      badge: 'ITEM',
      prompt: 'Collect Level-2 Security Keycard',
      maxDistance: 2.8,
      glowDistance: 3.6,
      highlightColor: 0xc2a25d,
      enabled: () => this.oscDrawerOpen && !this.keycardCollected,
      onInteract: () => {
        this.keycardCollected = true;
        const pos = this._worldPos(keycard);
        keycard.visible = false;
        this.inventory.push({ id: 'keycard_lvl2', name: 'LVL-2 KEYCARD' });
        this.audio.playItemPickup(pos);
        this.hud.setInventory(this.inventory);
        this.hud.showClueToast({
          badge: 'COLLECTED',
          title: 'LEVEL-2 SECURITY KEYCARD',
          message: 'Added to inventory. Use this badge on the Control Room door in Sector B Hallway.',
          duration: 5000,
        });
        this._syncObjective();
      },
    });

    // 7. Control Room Security Door & Keycard Reader
    this.interaction.register({
      id: 'control_door_reader',
      object3D: securityDoor.group,
      highlightMeshes: [
        securityDoor.leftLeaf.children[0],
        securityDoor.rightLeaf.children[0],
        securityDoor.readerBody,
      ],
      badge: 'SECURITY DOOR',
      locked: () => !this.doorUnlocked,
      prompt: () =>
        this.keycardCollected
          ? 'Swipe Level-2 Keycard to Unlock Control Room'
          : 'Control Room Door Locked (Requires Level-2 Keycard)',
      maxDistance: 3.2,
      glowDistance: 4.4,
      highlightColor: 0xff5a67,
      enabled: () => !this.doorUnlocked,
      onInteract: () => {
        const doorPos = this._worldPos(securityDoor.group);
        if (!this.keycardCollected) {
          this.audio.playAccessDenied(doorPos);
          if (this.onWrongAttempt) this.onWrongAttempt();
          this.hud.showClueToast({
            badge: 'ACCESS DENIED',
            title: 'CONTROL ROOM SECURITY DOOR',
            message: 'Level-2 Security Keycard required. Search the Main Laboratory for clues.',
            locked: true,
            duration: 4500,
          });
          return;
        }

        this.doorUnlocked = true;
        this.audio.playAccessGranted(doorPos);
        this.colliders.setBoxEnabled('control_room_door', false);
        this.hud.setDoorUnlocked(true);

        // Switch status light bar & reader LED to emerald green
        const green = new THREE.Color(0x2eff88);
        securityDoor.statusMat.color.copy(green);
        securityDoor.statusMat.emissive.copy(green);
        securityDoor.readerLedMat.color.copy(green);
        securityDoor.readerLedMat.emissive.copy(green);

        this.hud.showClueToast({
          badge: 'ACCESS GRANTED',
          title: 'AUTHORIZATION ACCEPTED — DR. E. VANCE',
          message: 'Control Room security door unlocked. Proceed inside Sector C.',
          duration: 5000,
        });
        this.hud.triggerPuzzleCelebration({
          key: 'puzzle1',
          title: 'ACCESS GRANTED',
          subtitle: 'PUZZLE 1/5 COMPLETED',
        });
        this._syncObjective();
      },
    });
  }

  hasItem(itemId) {
    return this.inventory.some((it) => it.id === itemId);
  }

  _syncObjective() {
    if (this.doorUnlocked) {
      this.hud.setObjective(
        'Control Room unlocked! Search Sector C for power clues and restore facility electricity.'
      );
    } else if (this.keycardCollected) {
      this.hud.setObjective(
        'Level-2 Keycard acquired. Unlock the Control Room security door in Sector B Hallway.'
      );
    } else if (this.oscDrawerOpen) {
      this.hud.setObjective(
        'Keycard located! Collect the Level-2 Security Keycard from the open West Oscilloscope drawer.'
      );
    } else if (this.cluesFound.terminalEast || this.cluesFound.noteWest) {
      this.hud.setObjective(
        'Clue found: Search the drawers on the West Oscilloscope Workbench for the hidden Keycard.'
      );
    } else if (this.cluesFound.noteEast) {
      this.hud.setObjective(
        'Check the East Diagnostics Terminal or West Wing notes to locate Dr. Vance\'s Keycard.'
      );
    } else {
      this.hud.setObjective(
        'The Control Room is locked. Explore the Main Laboratory for clues and find the Level-2 Security Keycard.'
      );
    }
  }

  /**
   * Displays a progressive hint based on the player's current progress in Puzzle 1.
   */
  showHint() {
    this.audio.playTerminalBeep();

    let message = '';
    if (this.doorUnlocked) {
      message = 'The Control Room door is open! Walk through Sector B Hallway into Sector C.';
    } else if (this.keycardCollected) {
      message =
        'Walk North through the hallway into Sector B and press [E] at the red Keycard Reader beside the Control Room door on your right.';
    } else if (this.oscDrawerOpen) {
      message =
        'Look inside the open top drawer on the West Oscilloscope Workbench and press [E] on the glowing keycard.';
    } else if (this.cluesFound.terminalEast || this.cluesFound.noteWest) {
      message =
        'Go to the West Oscilloscope Workbench (left side of the Main Lab, closer to the entrance) and press [E] on its under-desk drawer.';
    } else {
      message =
        'Inspect the research note and glowing computer terminal on the East side of the Main Laboratory (right side when facing the Signal Chamber).';
    }

    this.hud.showClueToast({
      badge: 'HINT',
      title: 'PUZZLE 1 ASSISTANCE',
      message,
      duration: 6500,
    });
  }

  /**
   * Advances smooth drawer-sliding and bi-parting door-opening animations.
   */
  update(dt) {
    const { chemDrawer, oscDrawer, securityDoor } = this.objects;

    // 1. Chemistry Drawer slide animation
    const chemTarget = this.chemDrawerOpen ? 1 : 0;
    if (this.chemDrawerProgress !== chemTarget) {
      const dir = chemTarget > this.chemDrawerProgress ? 1 : -1;
      this.chemDrawerProgress = THREE.MathUtils.clamp(
        this.chemDrawerProgress + dir * dt * 3.2,
        0,
        1
      );
      const ease = 1 - Math.pow(1 - this.chemDrawerProgress, 3);
      chemDrawer.position.z = ease * 0.34;
    }

    // 2. Oscilloscope Drawer slide animation
    const oscTarget = this.oscDrawerOpen ? 1 : 0;
    if (this.oscDrawerProgress !== oscTarget) {
      const dir = oscTarget > this.oscDrawerProgress ? 1 : -1;
      this.oscDrawerProgress = THREE.MathUtils.clamp(
        this.oscDrawerProgress + dir * dt * 3.2,
        0,
        1
      );
      const ease = 1 - Math.pow(1 - this.oscDrawerProgress, 3);
      oscDrawer.position.z = ease * 0.42;
    }

    // 3. Control Room Security Door smooth bi-parting slide animation
    if (this.doorUnlocked && this.doorOpenProgress < 1) {
      this.doorOpenProgress = Math.min(1, this.doorOpenProgress + dt * 0.9);
      const t = this.doorOpenProgress;
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      securityDoor.leftLeaf.position.x = -0.54 - ease * 0.98;
      securityDoor.rightLeaf.position.x = 0.54 + ease * 0.98;
    }
  }

  /**
   * Resets all Puzzle 1 state, props, door colliders, inventory, and objectives for a New Game.
   */
  reset() {
    const { chemDrawer, oscDrawer, keycard, securityDoor } = this.objects;

    this.inventory = [];
    this.cluesFound.noteEast = false;
    this.cluesFound.terminalEast = false;
    this.cluesFound.noteWest = false;

    this.chemDrawerOpen = false;
    this.chemDrawerProgress = 0;
    chemDrawer.position.z = 0;

    this.oscDrawerOpen = false;
    this.oscDrawerProgress = 0;
    oscDrawer.position.z = 0;

    this.keycardCollected = false;
    keycard.visible = false;

    this.doorUnlocked = false;
    this.doorOpenProgress = 0;
    securityDoor.leftLeaf.position.x = -0.54;
    securityDoor.rightLeaf.position.x = 0.54;

    const red = new THREE.Color(0xff3b4e);
    const redEmissive = new THREE.Color(0xff1e38);
    securityDoor.statusMat.color.copy(red);
    securityDoor.statusMat.emissive.copy(redEmissive);
    securityDoor.readerLedMat.color.copy(red);
    securityDoor.readerLedMat.emissive.copy(redEmissive);

    this.colliders.setBoxEnabled('control_room_door', true);
    this.hud.setDoorUnlocked(false);
    this.hud.setInventory(this.inventory);
    this._syncObjective();
  }
}

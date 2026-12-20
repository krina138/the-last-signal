import * as THREE from 'three';

/**
 * FinalClearancePuzzle implements Puzzle 5 ("Final Security Clearance"):
 * 1. Unlocks the Secondary Security Control Station in Sector C once Puzzle 4 authorizes the escape override.
 * 2. Enables Louise to physically collect the Level-5 Master Security Keycard into her Inventory.
 * 3. Guards the final Sector E Airlock reader until Louise taps the Level-5 Master Keycard.
 * 4. Grants final clearance (red -> emerald green), opens the heavy blast door, triggers the 5/5 celebration,
 *    and ensures the door collider clears only once the doorway opening is sufficiently wide.
 */
export class FinalClearancePuzzle {
  constructor({
    interaction,
    audio,
    hud,
    textures,
    keycardPuzzle,
    decodePuzzle,
    escapePuzzle,
    objects,
    onClearanceGranted = null,
  }) {
    this.interaction = interaction;
    this.audio = audio;
    this.hud = hud;
    this.textures = textures;
    this.keycardPuzzle = keycardPuzzle;
    this.decodePuzzle = decodePuzzle;
    this.escapePuzzle = escapePuzzle;
    this.objects = objects;
    this.onClearanceGranted = onClearanceGranted;

    this.masterKeycardCollected = false;
    this.clearanceGranted = false;
    this._audioPos = new THREE.Vector3();

    this._vaultGlassClosedPos = this.objects.securityStation.vaultGlass.position.clone();
    this._registerInteractables();
    this.reset();
  }

  _worldPos(obj) {
    obj.getWorldPosition(this._audioPos);
    return this._audioPos;
  }

  _registerInteractables() {
    const { securityStation, masterKeycard } = this.objects;

    // 1. Secondary Security Control Station before Puzzle 4 unlocks the vault
    this.interaction.register({
      id: 'security_station_console',
      object3D: securityStation.group,
      badge: 'SECURITY STATION',
      locked: () => !this.escapePuzzle.escapeAuthorized,
      enabled: () => !this.escapePuzzle.escapeAuthorized,
      prompt: () => 'Inspect Secondary Security Control Station',
      maxDistance: 3.1,
      glowDistance: 4.2,
      highlightColor: 0xa18449,
      onInteract: () => {
        const pos = this._worldPos(securityStation.group);
        this.audio.playAccessDenied(pos);
        this.hud.showClueToast({
          badge: 'VAULT LOCKED',
          title: 'SECONDARY SECURITY CONTROL STATION',
          message:
            'Level-5 Master Keycard vault is sealed. Authorize Emergency Escape Override on the Main Command Terminal first (Puzzle 4).',
          locked: true,
          duration: 5500,
        });
      },
    });

    // 2. Collectible Level-5 Master Keycard inside Secondary Security Control Station bay
    this.interaction.register({
      id: 'master_keycard_item',
      object3D: securityStation.group,
      highlightMeshes: [masterKeycard, securityStation.vaultGlass],
      badge: 'MASTER KEYCARD',
      enabled: () => this.escapePuzzle.escapeAuthorized && !this.masterKeycardCollected,
      prompt: () => 'Collect Level-5 Master Security Keycard',
      maxDistance: 3.2,
      glowDistance: 4.8,
      highlightColor: 0xd4b36a,
      onInteract: () => {
        if (!this.escapePuzzle.escapeAuthorized || this.masterKeycardCollected) return;
        this.collectMasterKeycard();
      },
    });

    // Hook Puzzle 4 completion & Puzzle 5 final access reader
    this.escapePuzzle.onEscapeAuthorized = () => this.activateSecurityVault();
    this.escapePuzzle.onReaderInteract = (pos) => this.handleFinalReaderInteract(pos);
  }

  /**
   * Called automatically when Puzzle 4 authorizes the emergency escape system.
   * Unseals the Secondary Security Control Station bay so Louise can retrieve LVL-5 Master Keycard.
   */
  activateSecurityVault() {
    const { securityStation, masterKeycard } = this.objects;

    const unlockedTex = this.textures.getMonitorTexture('security_unlocked');
    securityStation.screenMat.map = unlockedTex;
    securityStation.screenMat.emissiveMap = unlockedTex;
    securityStation.screenMat.needsUpdate = true;

    const green = new THREE.Color(0x2eff88);
    securityStation.vaultLedMat.color.copy(green);
    securityStation.vaultLedMat.emissive.copy(green);

    // Lift transparent vault cover cleanly and reveal glowing LVL-5 Master Keycard
    securityStation.vaultGlass.position.y = this._vaultGlassClosedPos.y + 0.085;
    securityStation.vaultGlass.rotation.x = -0.58;
    masterKeycard.visible = true;

    this.decodePuzzle.addExternalJournalEntry?.({
      id: 'final_clearance_directive',
      sector: 'SECTOR C // SECONDARY SECURITY',
      title: 'Level-5 Master Clearance Protocol',
      body:
        'FINAL SECURITY PROTOCOL:\n\n1. Retrieve the Level-5 Master Security Keycard from the Secondary Security Control Station in Sector C.\n2. Proceed down Sector B Hallway to the Sector E Exit Airlock.\n3. Tap the Level-5 Master Keycard against the final access reader beside the blast door.',
    });

    this.hud.showClueToast({
      badge: 'OVERRIDE AUTHORIZED',
      title: 'SECONDARY SECURITY VAULT UNSEALED',
      message:
        'Retrieve the Level-5 Master Security Keycard from the Secondary Security Control Station in Sector C!',
      duration: 7200,
    });
  }

  /**
   * Collects the Level-5 Master Security Keycard into Louise's Inventory.
   */
  collectMasterKeycard() {
    const { masterKeycard } = this.objects;
    const pos = this._worldPos(masterKeycard);

    this.masterKeycardCollected = true;
    masterKeycard.visible = false;

    if (!this.keycardPuzzle.hasItem('keycard_lvl5')) {
      this.keycardPuzzle.inventory.push({ id: 'keycard_lvl5', name: 'LVL-5 MASTER KEYCARD' });
      this.hud.setInventory(this.keycardPuzzle.inventory);
    }

    this.audio.playItemPickup(pos);
    this.hud.setObjective(
      'Proceed to Sector E Exit Airlock and tap Level-5 Master Keycard on the final access reader.'
    );
    this.hud.showClueToast({
      badge: 'MASTER KEYCARD',
      title: 'LEVEL-5 MASTER SECURITY KEYCARD COLLECTED',
      message:
        'Follow the green directional signs to the Sector E Exit Airlock and tap the card against the final access reader [E].',
      duration: 6500,
    });
  }

  /**
   * Handles [E] interaction with the Sector E Final Airlock Access Reader after Puzzle 4.
   */
  handleFinalReaderInteract(pos) {
    if (this.clearanceGranted) {
      this.audio.playTerminalBeep(pos);
      this.hud.showClueToast({
        badge: 'CLEARANCE GRANTED',
        title: 'FINAL SECURITY CLEARANCE GRANTED',
        message: 'Blast door is opening — run through the Sector E exit tunnel to escape!',
        duration: 4500,
      });
      return;
    }

    if (!this.masterKeycardCollected) {
      this.audio.playAccessDenied(pos);
      this.hud.showClueToast({
        badge: 'CLEARANCE REQUIRED',
        title: 'LEVEL-5 MASTER KEYCARD MISSING',
        message:
          'Final blast door remains sealed. Retrieve the Level-5 Master Security Keycard from the Secondary Security Control Station in Sector C first.',
        locked: true,
        duration: 6200,
      });
      return;
    }

    this.grantClearance(pos);
  }

  /**
   * Grants Final Security Clearance, opens the Sector E blast door, and triggers the 5/5 celebration.
   */
  grantClearance(pos) {
    if (this.clearanceGranted) return;
    this.clearanceGranted = true;

    const readerPos = pos || this._worldPos(this.objects.blastDoor.kiosk);
    this.audio.playFinalClearanceGranted(readerPos);
    this.audio.playPuzzleSuccess(readerPos);

    this.escapePuzzle.openBlastDoor();
    this.hud.setObjective('Walk through the open Sector E blast door to escape Sub-Level 4!');
    this.hud.showClueToast({
      badge: 'CLEARANCE GRANTED',
      title: 'FINAL SECURITY CLEARANCE GRANTED',
      message: 'Sector E blast door unsealing! Proceed down the extraction passage to escape!',
      duration: 6800,
    });

    this.hud.triggerPuzzleCelebration({
      key: 'puzzle5',
      title: 'FINAL SECURITY CLEARANCE GRANTED',
      subtitle: 'PUZZLE 5/5 COMPLETED',
      grand: true,
    });

    if (this.onClearanceGranted) this.onClearanceGranted();
  }

  showHint() {
    this.audio.playTerminalBeep();

    let message = '';
    if (!this.masterKeycardCollected) {
      message =
        'Walk to the Secondary Security Control Station beside the North Telemetry Desk inside Sector C Control Room and press [E] to collect the Level-5 Master Security Keycard.';
    } else if (!this.clearanceGranted) {
      message =
        'Follow the green directional signs down Sector B Hallway to the Sector E Exit Airlock and press [E] on the final access reader to tap your Level-5 Master Keycard.';
    } else {
      message =
        'Final Security Clearance is active and the blast door is opening! Walk straight through the open doorway into the extraction passage.';
    }

    this.hud.showClueToast({
      badge: 'HINT',
      title: 'PUZZLE 5 ASSISTANCE',
      message,
      duration: 8000,
    });
  }

  update(dt, elapsedTime) {
    const { masterKeycard } = this.objects;
    if (masterKeycard && masterKeycard.visible) {
      masterKeycard.rotation.y += dt * 1.1;
      masterKeycard.position.y =
        this.objects.securityStation.cardLocalPos.y + Math.sin(elapsedTime * 2.8) * 0.008;
    }
  }

  reset() {
    const { securityStation, masterKeycard } = this.objects;

    this.masterKeycardCollected = false;
    this.clearanceGranted = false;

    const lockedTex = this.textures.getMonitorTexture('security_locked');
    securityStation.screenMat.map = lockedTex;
    securityStation.screenMat.emissiveMap = lockedTex;
    securityStation.screenMat.needsUpdate = true;

    const red = new THREE.Color(0xff3b4e);
    const redEm = new THREE.Color(0xff1e38);
    securityStation.vaultLedMat.color.copy(red);
    securityStation.vaultLedMat.emissive.copy(redEm);

    securityStation.vaultGlass.position.copy(this._vaultGlassClosedPos);
    securityStation.vaultGlass.rotation.x = 0;

    masterKeycard.visible = false;
    masterKeycard.position.copy(securityStation.cardLocalPos);
    masterKeycard.rotation.y = -0.18;

    // Remove LVL-5 Master Keycard from inventory cleanly on restart
    if (this.keycardPuzzle && Array.isArray(this.keycardPuzzle.inventory)) {
      this.keycardPuzzle.inventory = this.keycardPuzzle.inventory.filter(
        (item) => item.id !== 'keycard_lvl5'
      );
      this.hud.setInventory(this.keycardPuzzle.inventory);
    }
  }
}

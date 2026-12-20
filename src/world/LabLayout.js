import * as THREE from 'three';

/**
 * LabLayout populates all sectors of the research facility with detailed procedural props,
 * pipes, cables, furniture, equipment, collision boxes, spatial zones, and Phase 1 landmarks.
 */
export class LabLayout {
  /**
   * @param {THREE.Scene} scene
   * @param {import('./LabProps.js').LabProps} props
   * @param {import('../engine/ColliderSystem.js').ColliderSystem} colliders
   */
  constructor(scene, props, colliders) {
    this.scene = scene;
    this.props = props;
    this.colliders = colliders;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    // References to Puzzle 1 interactive objects
    this.puzzleObjects = {};
  }

  /**
   * Helper to place a prop in the scene and optionally register its world AABB collider.
   */
  _place(obj, x, y, z, rotY = 0, addCollider = true, colliderPadding = 0.04) {
    obj.position.set(x, y, z);
    obj.rotation.y = rotY;
    this.group.add(obj);
    if (addCollider) {
      this.colliders.addObjectCollider(obj, colliderPadding, 'furniture');
    }
    return obj;
  }

  build() {
    this._registerZones();
    this._populateMainLab();
    this._populateHallway();
    this._populateControlRoom();
    this._populateSubstation();
    this._populateExitAirlock();
    this._registerLandmarks();
  }

  _registerZones() {
    this.colliders.addZone('SECTOR A // MAIN LABORATORY', -8.2, 8.2, -7.1, 7.2);
    this.colliders.addZone('SECTOR B // CONNECTING HALLWAY', -2.3, 2.3, -21.0, -7.1);
    this.colliders.addZone('SECTOR C // CONTROL ROOM', 2.3, 10.6, -15.6, -7.1);
    this.colliders.addZone('SECTOR D // ELECTRICAL SUBSTATION', -6.4, -2.3, -17.7, -13.1);
    this.colliders.addZone('SECTOR E // EXIT AIRLOCK', -3.0, 3.0, -24.8, -21.0);
    this.colliders.addZone('SECTOR E // ESCAPE PASSAGE', -2.1, 2.1, -34.5, -24.8);
  }

  _populateMainLab() {
    // 1. Centerpiece: Signal Resonance Chamber
    const apparatus = this.props.createSignalApparatus();
    this._place(apparatus, 0, 0, -0.5, 0, true, 0.05);

    // Heavy floor power cables snaking from the central chamber to West Substation & North Hallway
    this.group.add(
      this.props.createCableBundle([
        [-1.3, 0.04, -0.5],
        [-2.8, 0.03, -2.2],
        [-3.2, 0.03, -5.0],
        [-1.1, 0.03, -6.8],
        [-1.2, 0.03, -11.5],
      ], 0.04)
    );
    this.group.add(
      this.props.createCableBundle([
        [1.3, 0.04, -0.5],
        [3.1, 0.03, -2.5],
        [5.1, 0.03, -4.6],
        [5.1, 0.03, -6.5],
      ], 0.035)
    );

    // 2. West Research & Chemistry Wing
    const chemDesk1 = this.props.createLabDesk({ width: 2.3, depth: 0.9, preset: 'chemistry' });
    this._place(chemDesk1, -5.5, 0, -1.8, Math.PI / 2);

    const oscDesk = this.props.createLabDesk({ width: 2.2, depth: 0.9, preset: 'oscilloscope' });
    this._place(oscDesk, -5.5, 0, 1.8, Math.PI / 2);

    this._place(this.props.createLabChair(), -4.25, 0, 1.8, -Math.PI / 2.2);

    // Research Note #2 on West Chemistry Desk
    const noteWest = this.props.createResearchNote('BENCH LOG #14', [
      'Found Dr. Vance\'s stray',
      'LVL-2 Keycard near flasks.',
      'Locked it inside the top',
      'drawer of the adjacent',
      'West Oscilloscope Bench.',
    ]);
    this._place(noteWest, -5.22, 0.812, -0.95, Math.PI / 2 - 0.1, false);

    // Hidden Keycard nestled inside West Oscilloscope Desk's slideable drawer tray
    const keycard = this.props.createKeycard();
    keycard.position.set(0, -0.036, 0.02);
    keycard.rotation.y = 0.15;
    keycard.visible = false;
    oscDesk.userData.drawerGroup.add(keycard);

    this.puzzleObjects.chemDrawer = chemDesk1.userData.drawerGroup;
    this.puzzleObjects.oscDrawer = oscDesk.userData.drawerGroup;
    this.puzzleObjects.keycard = keycard;
    this.puzzleObjects.noteWest = noteWest;

    // Puzzle 3 Clue #1: Scientist's Handwritten Research Note on West Oscilloscope Bench
    const noteThorne = this.props.createResearchNote("DR. THORNE'S NOTE", [
      'Director locked Sub-Level 4',
      'before we could purge logs.',
      'Signal routed on 432.8 MHz.',
      'Shift = Band Base Index',
      '+ Control Log Offset.',
    ]);
    this._place(noteThorne, -5.22, 0.812, 2.52, Math.PI / 2 + 0.12, false);
    this.puzzleObjects.noteThorne = noteThorne;

    // West wall tall shelves & cabinets
    this._place(this.props.createStorageShelf(1.8, 2.25, 0.55), -7.55, 0, -4.2, Math.PI / 2);
    this._place(this.props.createStorageShelf(1.8, 2.25, 0.55), -7.55, 0, 0.0, Math.PI / 2);
    this._place(this.props.createCabinet(), -7.6, 0, 3.6, Math.PI / 2);
    this._place(this.props.createCabinet(), -7.6, 0, 4.9, Math.PI / 2);

    // North-West Breaker Panel & Cryo Tanks
    this._place(this.props.createElectricalPanel(), -6.2, 1.45, -6.88, 0, false);
    this.colliders.addCenteredBox(-6.2, -6.82, 1.0, 0.35, 'panel');

    this._place(this.props.createCryoCylinder(), -3.9, 0, -6.5, 0);
    this._place(this.props.createCryoCylinder(), -3.35, 0, -6.5, 0);

    // Subtle environmental storytelling clutter (mugs, stray papers, binders, reagents, wall conduits)
    this._place(this.props.createDeskClutter(), -5.45, 0.806, -2.55, 0.3, false);
    this._place(this.props.createDeskClutter(), 5.38, 0.806, -2.18, -0.5, false);
    this._place(this.props.createBinderStack(), -5.7, 0.806, 1.12, 0.25, false);
    this._place(this.props.createBinderStack(), 5.65, 0.806, 2.72, -0.4, false);
    this._place(this.props.createChemicalBottle('H2SO4', 'ACID', '#822341'), -5.75, 0.806, -1.25, 0.5, false);
    this._place(this.props.createBeaker(0xa18449), -5.65, 0.806, -2.35, 0, false);
    this._place(this.props.createSpecimenCase(), -7.15, 0, -6.25, 0.4);
    this._place(this.props.createSpecimenCase(), 6.85, 0, 5.7, -0.35);

    // Wall electrical outlet conduits rising to ceiling trays
    this._place(this.props.createWallOutletConduit(2.65), -7.96, 0, -3.2, Math.PI / 2, false);
    this._place(this.props.createWallOutletConduit(2.65), -7.96, 0, 1.6, Math.PI / 2, false);
    this._place(this.props.createWallOutletConduit(2.65), 7.96, 0, -2.8, -Math.PI / 2, false);
    this._place(this.props.createWallOutletConduit(2.65), 7.96, 0, 2.4, -Math.PI / 2, false);

    // 3. East Computer & Analysis Wing
    const compDesk1 = this.props.createLabDesk({ width: 2.3, depth: 0.9, preset: 'computer' });
    this._place(compDesk1, 5.4, 0, -1.5, -Math.PI / 2);
    this._place(this.props.createLabChair(), 4.2, 0, -1.5, Math.PI / 2.4);

    // Research Note #1 on East Computer Desk
    const noteEast = this.props.createResearchNote('SHIFT HANDOVER', [
      'Dr. Vance:',
      'Misplaced my LVL-2',
      'Control Room badge.',
      'Check East Diagnostics',
      'Terminal for swipe log.',
    ]);
    this._place(noteEast, 5.14, 0.812, -0.78, -Math.PI / 2 + 0.12, false);

    const compDesk2 = this.props.createLabDesk({ width: 2.2, depth: 0.9, preset: 'oscilloscope' });
    this._place(compDesk2, 5.4, 0, 2.1, -Math.PI / 2);
    this._place(this.props.createLabChair(), 4.2, 0, 2.2, Math.PI / 1.9);

    this.puzzleObjects.noteEast = noteEast;
    this.puzzleObjects.terminalEast = compDesk2.userData.terminalMonitor;

    // Whiteboard on East Wall with project notes & facility schematic
    this._place(this.props.createWhiteboard(), 7.95, 1.65, 0.2, -Math.PI / 2, false);

    // Server rack & shelving on East/South-East perimeter
    this._place(this.props.createServerRack(), 7.35, 0, -4.2, -Math.PI / 2);
    this._place(this.props.createStorageShelf(1.8, 2.25, 0.55), 7.55, 0, 4.2, -Math.PI / 2);

    // South wall storage & low 0.476m bench crate for exhausted survivor (Main Lab SW)
    this._place(this.props.createCabinet(), -3.8, 0, 6.62, Math.PI);
    this._place(this.props.createCabinet(), -2.6, 0, 6.62, Math.PI);
    const labBench = this.props.createSpecimenCase();
    labBench.scale.set(1.25, 1.38, 1.15);
    this._place(labBench, -5.45, 0, 6.84, 0);
    this._place(this.props.createStorageShelf(2.0, 2.25, 0.55), 3.6, 0, 6.62, Math.PI);

    // Overhead pipes & wall warning placards spanning Main Lab
    this.group.add(this.props.createPipeRun([-7.8, 3.45, -5.6], [7.8, 3.45, -5.6], 0.075, true));
    this.group.add(this.props.createPipeRun([-7.8, 3.3, -5.2], [7.8, 3.3, -5.2], 0.055, false));

    this._place(
      this.props.createWallPlacard('PROJECT AETHER', 'SUB-LEVEL 4 // SIGNAL RESEARCH'),
      -2.85,
      2.35,
      -6.97,
      0,
      false
    );
    this._place(
      this.props.createWallPlacard('BIO-CONTAINMENT', 'SEALED BY DIRECTORATE ORDER'),
      2.4,
      2.35,
      -6.97,
      0,
      false
    );
    // Knocked-over chair near west storage corner for subtle abandoned storytelling
    const fallenChair = this.props.createLabChair();
    fallenChair.position.set(-6.75, 0.36, 5.75);
    fallenChair.rotation.set(Math.PI * 0.46, 0.5, 0.2);
    this.group.add(fallenChair);
  }

  _populateHallway() {
    // Overhead industrial pipe bundles running the entire length of the Hallway
    this.group.add(this.props.createPipeRun([-1.75, 3.05, -7.3], [-1.75, 3.05, -20.8], 0.07, true));
    this.group.add(this.props.createPipeRun([-1.52, 2.95, -7.3], [-1.52, 2.95, -20.8], 0.045, false));
    this.group.add(this.props.createPipeRun([1.75, 3.05, -7.3], [1.75, 3.05, -20.8], 0.065, false));

    // Hanging overhead cable tray / bundle along East ceiling corner
    this.group.add(
      this.props.createCableBundle([
        [1.95, 2.8, -7.5],
        [1.95, 2.72, -11.0],
        [1.95, 2.8, -15.5],
        [1.95, 2.75, -20.5],
      ], 0.038)
    );

    // Wall-mounted hallway junction panel & cryo tank near corner
    this._place(this.props.createElectricalPanel(), -2.08, 1.45, -10.0, Math.PI / 2, false);
    this.colliders.addCenteredBox(-2.0, -10.0, 0.3, 1.0, 'panel');

    this._place(this.props.createCryoCylinder(), 1.85, 0, -18.6, 0);
    this._place(this.props.createCryoCylinder(), 1.85, 0, -19.1, 0);

    // Locked Control Room Security Door (blocks Sector B -> Sector C doorway until unlocked)
    const securityDoor = this.props.createSecurityDoor();
    securityDoor.group.position.set(2.32, 0, -11.5);
    securityDoor.group.rotation.y = Math.PI / 2;
    this.group.add(securityDoor.group);
    this.colliders.addBox(2.2, 2.44, -12.6, -10.4, 'security_door', 'control_room_door');
    this.puzzleObjects.securityDoor = securityDoor;

    // Puzzle 3 Clue #2: Signal Frequency Reference Chart on Hallway West wall & 0.476m bench crate for seated survivor
    const freqChart = this.props.createFrequencyChart();
    this._place(freqChart, -2.17, 1.55, -12.5, Math.PI / 2, false);
    this.puzzleObjects.freqChart = freqChart;
    const hallBench = this.props.createSpecimenCase();
    hallBench.scale.set(1.25, 1.38, 1.15);
    this._place(hallBench, -1.96, 0, -14.0, Math.PI / 2);
  }

  _populateControlRoom() {
    // Main observation console facing South toward the glass window overlooking Main Lab!
    const windowConsole = this.props.createLabDesk({ width: 2.8, depth: 0.9, preset: 'computer' });
    this._place(windowConsole, 5.1, 0, -8.35, 0);
    this._place(this.props.createLabChair(), 5.1, 0, -9.45, 0.25);

    // Secondary telemetry desk on North side (chair aligned straight in front of Ctrl Terminal at x = 5.78)
    const northDesk = this.props.createLabDesk({ width: 2.4, depth: 0.9, preset: 'oscilloscope' });
    this._place(northDesk, 6.2, 0, -14.7, 0);
    this._place(this.props.createLabChair(), 5.78, 0, -13.52, Math.PI);

    // Maintenance Note for Puzzle 2 placed on the North Telemetry Desk
    const noteControl = this.props.createResearchNote('POWER SOP (REV.4)', [
      'Target Bus Load: 640V.',
      'BUS1 (240V) + BUS4 (220V)',
      'are mandatory for boot.',
      'Never pair BUS2 (120V)',
      'with BUS3 Coolant (180V)!',
    ]);
    this._place(noteControl, 6.02, 0.812, -14.48, 0.08, false);

    // Puzzle 3 Clue #3: Confidential Transmission Log on Control Room Observation Console
    const transLog = this.props.createResearchNote('TRANSMISSION LOG', [
      'CONFIDENTIAL // THORNE',
      'Active Carrier: 432.8 MHz',
      'Calibration Offset: +4',
      'Add offset to Band Base',
      'Index to decode packet.',
    ]);
    this._place(transLog, 4.22, 0.812, -8.12, -0.15, false);
    this.puzzleObjects.transLog = transLog;

    // Bank of 4 Server Racks along East wall
    this._place(this.props.createServerRack(), 9.85, 0, -9.0, -Math.PI / 2);
    this._place(this.props.createServerRack(), 9.85, 0, -10.15, -Math.PI / 2);
    this._place(this.props.createServerRack(), 9.85, 0, -11.3, -Math.PI / 2);
    this._place(this.props.createServerRack(), 9.85, 0, -12.45, -Math.PI / 2);

    // Floor cables connecting server racks to consoles
    this.group.add(
      this.props.createCableBundle([
        [9.4, 0.03, -9.5],
        [7.8, 0.03, -9.5],
        [6.4, 0.03, -8.6],
      ], 0.036)
    );

    // Interactive High-Voltage Electrical Panel on Control Room North wall
    const ctrlElectricalPanel = this.props.createInteractiveBreakerPanel();
    ctrlElectricalPanel.group.position.set(3.6, 1.45, -15.38);
    this.group.add(ctrlElectricalPanel.group);
    this.colliders.addCenteredBox(3.6, -15.3, 1.15, 0.35, 'panel');

    this._place(this.props.createCabinet(), 9.85, 0, -14.4, -Math.PI / 2);

    // Subtle floor cables near Control Room racks & lived-in desk storytelling
    this._place(this.props.createDeskClutter(), 6.95, 0.806, -14.85, 0.7, false);
    this._place(this.props.createBinderStack(), 4.55, 0.806, -8.55, 0.32, false);
    this._place(this.props.createChemicalBottle('ETHANOL', 'FLAMMABLE', '#a18449'), 5.8, 0.806, -8.52, -0.2, false);
    this._place(this.props.createWallOutletConduit(2.65), 10.4, 0, -13.6, -Math.PI / 2, false);
    this._place(this.props.createSpecimenCase(), 9.35, 0, -15.05, 0.12);

    // Secondary Security Control Station (Puzzle 5 Master Keycard Vault) beside North Telemetry Desk
    const securityStation = this.props.createSecondarySecurityStation();
    this._place(securityStation.group, 8.35, 0, -14.82, 0);

    const masterKeycard = this.props.createKeycard(5);
    masterKeycard.position.copy(securityStation.cardLocalPos);
    masterKeycard.rotation.y = -0.18;
    masterKeycard.visible = false;
    securityStation.group.add(masterKeycard);

    // Expose Puzzle 2-5 Control Room references
    this.puzzleObjects.securityStation = securityStation;
    this.puzzleObjects.masterKeycard = masterKeycard;
    this.puzzleObjects.noteControl = noteControl;
    this.puzzleObjects.ctrlTerminal = northDesk.userData.terminalMonitor;
    this.puzzleObjects.commandTerminal = windowConsole.userData.commandMonitor;
    this.puzzleObjects.ctrlElectricalPanel = ctrlElectricalPanel;
  }

  _populateSubstation() {
    // Main High-Voltage Electrical Breaker Bank along West wall
    this._place(this.props.createElectricalPanel(), -6.08, 1.45, -14.5, Math.PI / 2, false);
    this._place(this.props.createElectricalPanel(), -6.08, 1.45, -16.1, Math.PI / 2, false);
    this.colliders.addCenteredBox(-5.95, -15.3, 0.45, 2.9, 'breaker_bank');

    // Heavy industrial multi-part transformer assembly in North-West corner
    const transformer = new THREE.Group();
    const txBase = new THREE.Mesh(
      new THREE.BoxGeometry(1.36, 0.14, 1.16),
      this.props.materials.industrialPipe
    );
    txBase.position.y = 0.07;
    transformer.add(txBase);

    const txTank = new THREE.Mesh(
      new THREE.BoxGeometry(1.22, 1.56, 1.02),
      this.props.materials.darkSteel
    );
    txTank.position.y = 0.92;
    transformer.add(txTank);

    // Side cooling radiator fins
    for (let f = -2; f <= 2; f++) {
      const fin = new THREE.Mesh(
        new THREE.BoxGeometry(1.34, 1.25, 0.045),
        this.props.materials.industrialPipe
      );
      fin.position.set(0, 0.92, f * 0.18);
      transformer.add(fin);
    }

    // High-voltage ceramic bushings on transformer top
    [-0.35, 0, 0.35].forEach((bx) => {
      const bush = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.08, 0.28, 12),
        this.props.materials.copperPipe
      );
      bush.position.set(bx, 1.84, 0);
      transformer.add(bush);
    });

    transformer.position.set(-4.5, 0, -16.75);
    transformer.traverse((c) => {
      if (c.isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });
    this.group.add(transformer);
    this.colliders.addObjectCollider(transformer, 0.05, 'transformer');

    this._place(
      this.props.createWallPlacard('HIGH VOLTAGE', '640V DISTRIBUTION BUS'),
      -6.17,
      2.38,
      -15.3,
      Math.PI / 2,
      false
    );

    //Thick curved conduit cables from transformer to breaker panels
    this.group.add(
      this.props.createCableBundle([
        [-4.5, 1.85, -16.7],
        [-5.2, 2.35, -16.3],
        [-6.0, 2.1, -16.1],
      ], 0.045)
    );
    this.group.add(
      this.props.createCableBundle([
        [-4.5, 1.85, -16.7],
        [-5.3, 2.55, -15.2],
        [-6.0, 2.1, -14.5],
      ], 0.045)
    );

    // Coolant pipes & cryo cylinders
    this._place(this.props.createCryoCylinder(), -3.3, 0, -13.7, 0);
    this._place(this.props.createCryoCylinder(), -3.8, 0, -13.7, 0);
  }

  _populateExitAirlock() {
    const blastDoor = this.props.createLockedBlastDoor();
    blastDoor.group.position.set(0, 0, -24.45);
    this.group.add(blastDoor.group);

    // Static outer frame & kiosk colliders + toggleable blast-door portal collider
    this.colliders.addBox(-1.85, -1.32, -24.7, -24.2, 'door_frame');
    this.colliders.addBox(1.32, 2.2, -24.7, -24.12, 'door_frame');
    this.colliders.addBox(-1.35, 1.35, -24.62, -24.22, 'blast_door', 'exit_blast_door');
    this.puzzleObjects.blastDoor = blastDoor;

    // Illuminated directional signs (hidden until Puzzle 4 Emergency Escape activates)
    const signControl = this.props.createDirectionalEscapeSign(
      'EMERGENCY EXIT',
      '← PROCEED TO HALLWAY'
    );
    signControl.group.position.set(2.48, 2.32, -10.55);
    signControl.group.rotation.y = Math.PI / 2;
    this.group.add(signControl.group);

    const signHall = this.props.createDirectionalEscapeSign(
      'AIRLOCK UNSEALED',
      '↑ EMERGENCY EXIT AHEAD'
    );
    signHall.group.position.set(0, 2.95, -12.8);
    this.group.add(signHall.group);

    const signAirlock = this.props.createDirectionalEscapeSign(
      'SECTOR E // ESCAPE',
      '↑ PROCEED THROUGH BLAST DOOR'
    );
    signAirlock.group.position.set(0, 2.95, -20.8);
    this.group.add(signAirlock.group);

    this.puzzleObjects.escapeSigns = [signControl, signHall, signAirlock];

    // Side pipe runs leading into the hydraulic blast door frame
    this.group.add(this.props.createPipeRun([-2.55, 2.4, -21.3], [-2.55, 2.4, -24.4], 0.06, true));
    this.group.add(this.props.createPipeRun([2.55, 2.4, -21.3], [2.55, 2.4, -24.4], 0.06, false));
  }

  _registerLandmarks() {
    this.colliders.addLandmark({
      id: 'signal_chamber',
      badge: 'APPARATUS',
      locked: false,
      message: 'Aether Signal Chamber — Carrier frequency lost. Auxiliary power required.',
      x: 0,
      y: 1.45,
      z: -0.5,
      radius: 3.1,
    });

    this.colliders.addLandmark({
      id: 'substation_breakers',
      badge: 'SUBSTATION',
      locked: true,
      message: 'Substation Auxiliary Relay — Primary breaker controls are inside the Sector C Control Room.',
      x: -5.8,
      y: 1.45,
      z: -15.3,
      radius: 2.6,
    });

    this.colliders.addLandmark({
      id: 'locked_exit',
      badge: 'LOCKED EXIT',
      locked: true,
      message: 'Exit Airlock Sealed — Restore facility power and override security to escape.',
      x: 0,
      y: 1.45,
      z: -24.2,
      radius: 3.2,
    });
  }
}

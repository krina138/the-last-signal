import * as THREE from 'three';

/**
 * LabProps provides factory methods that construct detailed, multi-part 3D laboratory
 * equipment, furniture, pipes, cables, and architectural fixtures using procedural geometry
 * (Extrude/Lathe/TubeGeometry along CatmullRomCurve3, Torus, Cylinder, Box primitives).
 *
 * Computer Graphics Concepts Demonstrated:
 * - Hierarchical Scene Graphs: Composite props use THREE.Group with local transforms
 *   so an entire desk + monitors + glassware transforms as a single rigid object.
 * - Procedural Curves & Surfaces: CatmullRomCurve3 + TubeGeometry generates smooth
 *   3D power cables; LatheGeometry revolves 2D profiles into curved lab glassware.
 * - Material Variety: Combines brushed steel (high metalness, low-mid roughness),
 *   matte epoxy benchtops, transparent glass (MeshPhysicalMaterial), and emissive LEDs.
 */
export class LabProps {
  /**
   * @param {import('../textures/ProceduralTextures.js').ProceduralTextures} textures
   */
  constructor(textures) {
    this.textures = textures;

    const darkMetalMaps = textures.getBrushedMetalMaps('#22252c', 1, 1);
    const steelMaps = textures.getBrushedMetalMaps('#8d959e', 1, 1);
    const burgundyMaps = textures.getBrushedMetalMaps('#3a1522', 1, 1);
    const doorMaps = textures.getMetalDoorMaps(1, 2);

    // Shared reusable PBR materials (neutral stainless/charcoal/concrete + tasteful burgundy/gold accents)
    this.materials = {
      darkSteel: new THREE.MeshStandardMaterial({
        map: darkMetalMaps.map,
        bumpMap: darkMetalMaps.bumpMap,
        bumpScale: 0.014,
        roughnessMap: darkMetalMaps.roughnessMap,
        metalness: 0.72,
        roughness: 0.46,
      }),
      lightSteel: new THREE.MeshStandardMaterial({
        map: steelMaps.map,
        bumpMap: steelMaps.bumpMap,
        bumpScale: 0.012,
        roughnessMap: steelMaps.roughnessMap,
        metalness: 0.88,
        roughness: 0.28,
      }),
      epoxyTop: new THREE.MeshStandardMaterial({
        color: 0x191b20,
        metalness: 0.14,
        roughness: 0.44,
      }),
      labPlastic: new THREE.MeshStandardMaterial({
        color: 0xc9c4b8,
        metalness: 0.06,
        roughness: 0.48,
      }),
      cabinetPaint: new THREE.MeshStandardMaterial({
        map: burgundyMaps.map,
        bumpMap: burgundyMaps.bumpMap,
        bumpScale: 0.012,
        roughnessMap: burgundyMaps.roughnessMap,
        metalness: 0.42,
        roughness: 0.54,
      }),
      doorArmor: new THREE.MeshStandardMaterial({
        map: doorMaps.map,
        bumpMap: doorMaps.bumpMap,
        bumpScale: 0.022,
        roughnessMap: doorMaps.roughnessMap,
        metalness: 0.78,
        roughness: 0.44,
      }),
      rubberCable: new THREE.MeshStandardMaterial({
        color: 0x131417,
        metalness: 0.08,
        roughness: 0.78,
      }),
      copperPipe: new THREE.MeshStandardMaterial({
        color: 0x94753d,
        metalness: 0.86,
        roughness: 0.34,
      }),
      industrialPipe: new THREE.MeshStandardMaterial({
        color: 0x3f444d,
        metalness: 0.74,
        roughness: 0.4,
      }),
      valveRed: new THREE.MeshStandardMaterial({
        color: 0x7d1e32,
        metalness: 0.38,
        roughness: 0.44,
      }),
      glass: new THREE.MeshPhysicalMaterial({
        color: 0xdce4e8,
        metalness: 0.05,
        roughness: 0.07,
        transparent: true,
        opacity: 0.3,
        reflectivity: 0.94,
        depthWrite: false,
      }),
      amberGlass: new THREE.MeshPhysicalMaterial({
        color: 0x8d4a18,
        metalness: 0.04,
        roughness: 0.12,
        transparent: true,
        opacity: 0.64,
        reflectivity: 0.9,
      }),
      hazardStripe: new THREE.MeshStandardMaterial({
        map: this.textures.getHazardTexture(4, 1),
        metalness: 0.28,
        roughness: 0.52,
      }),
    };

    // Animated prop references updated each frame by the main loop
    this.animatedObjects = [];
    // Tracked monitor screen materials so power restoration boosts screen emission
    this.screenMaterials = [];
  }

  /**
   * Enables shadow casting/receiving across all meshes in a composite group.
   */
  _enableShadows(group, cast = true, receive = true) {
    group.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = cast;
        child.receiveShadow = receive;
      }
    });
    return group;
  }

  /**
   * Builds the centerpiece "Project Aether — Signal Resonance Chamber" in the Main Lab.
   * Features a stepped hazard platform, glass containment cylinder, 4 structural pylons,
   * glowing core, and counter-rotating harmonic gimbal rings.
   */
  createSignalApparatus() {
    const group = new THREE.Group();

    // Base stepped platform
    const outerPad = new THREE.Mesh(
      new THREE.CylinderGeometry(1.75, 1.88, 0.14, 16),
      this.materials.hazardStripe
    );
    outerPad.position.y = 0.07;
    group.add(outerPad);

    const innerDeck = new THREE.Mesh(
      new THREE.CylinderGeometry(1.42, 1.5, 0.12, 24),
      this.materials.darkSteel
    );
    innerDeck.position.y = 0.2;
    group.add(innerDeck);

    // Upper emitter cap
    const upperCap = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.35, 0.24, 24),
      this.materials.darkSteel
    );
    upperCap.position.y = 2.65;
    group.add(upperCap);

    const crownCoil = new THREE.Mesh(
      new THREE.TorusGeometry(0.85, 0.06, 12, 32),
      this.materials.copperPipe
    );
    crownCoil.rotation.x = Math.PI / 2;
    crownCoil.position.y = 2.8;
    group.add(crownCoil);

    // 4 angled structural support stanchions
    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2 + Math.PI / 4;
      const strut = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 2.55, 0.22),
        this.materials.lightSteel
      );
      strut.position.set(Math.cos(angle) * 1.18, 1.44, Math.sin(angle) * 1.18);
      strut.rotation.y = -angle;
      group.add(strut);

      // Glowing muted-gold accent strip on each strut
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.03, 1.8, 0.04),
        new THREE.MeshStandardMaterial({
          color: 0xa18449,
          emissive: 0x806333,
          emissiveIntensity: 1.25,
        })
      );
      strip.position.set(Math.cos(angle) * 1.1, 1.44, Math.sin(angle) * 1.1);
      strip.rotation.y = -angle;
      group.add(strip);
    }

    // Translucent glass containment chamber
    const glassCylinder = new THREE.Mesh(
      new THREE.CylinderGeometry(0.88, 0.88, 2.25, 32, 1, true),
      this.materials.glass
    );
    glassCylinder.position.y = 1.42;
    group.add(glassCylinder);

    // Inner glowing antique-gold & wine energy core + plasma beam
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xc29e5b,
      emissive: 0x9c4055,
      emissiveIntensity: 2.1,
      roughness: 0.22,
      metalness: 0.25,
    });
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 1), coreMat);
    core.position.y = 1.45;
    group.add(core);

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 2.2, 16),
      new THREE.MeshBasicMaterial({
        color: 0x9c3550,
        transparent: true,
        opacity: 0.42,
      })
    );
    beam.position.y = 1.42;
    group.add(beam);

    // Rotating harmonic rings
    const ring1 = new THREE.Mesh(
      new THREE.TorusGeometry(0.56, 0.028, 12, 36),
      this.materials.lightSteel
    );
    ring1.position.y = 1.45;
    group.add(ring1);

    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(0.7, 0.024, 12, 36),
      this.materials.copperPipe
    );
    ring2.position.y = 1.45;
    group.add(ring2);

    this._enableShadows(group, true, true);
    // Do not cast shadow from translucent glass cylinder so inner core light passes cleanly
    glassCylinder.castShadow = false;
    beam.castShadow = false;

    this.animatedObjects.push({
      type: 'apparatus',
      core,
      ring1,
      ring2,
      coreMat,
    });

    return group;
  }

  /**
   * Creates a realistic computer monitor with bezel, stand, and procedural screen texture.
   * @param {'signal' | 'diagnostics' | 'terminal' | 'lockdown'} screenVariant
   */
  createMonitor(screenVariant = 'signal', scale = 1) {
    const group = new THREE.Group();

    // Chamfered outer bezel & recessed rear housing with ventilation spine
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.39, 0.028),
      this.materials.darkSteel
    );
    frame.position.y = 0.28;
    group.add(frame);

    const rearPod = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.26, 0.032),
      this.materials.industrialPipe
    );
    rearPod.position.set(0, 0.27, -0.024);
    group.add(rearPod);

    const tex = this.textures.getMonitorTexture(screenVariant);
    const screenMat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: 0xffffff,
      emissiveIntensity: 0.55,
      roughness: 0.18,
      metalness: 0.06,
    });
    if (screenVariant !== 'lockdown') {
      this.screenMaterials.push(screenMat);
    }
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.57, 0.34),
      screenMat
    );
    screen.position.set(0, 0.28, 0.016);
    group.add(screen);
    group.userData.screenMat = screenMat;

    // Articulated VESA swivel bracket, angled stand arm & weighted brushed-steel base
    const vesaPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.11, 0.018),
      this.materials.lightSteel
    );
    vesaPlate.position.set(0, 0.26, -0.042);
    group.add(vesaPlate);

    const neck = new THREE.Mesh(
      new THREE.BoxGeometry(0.052, 0.25, 0.032),
      this.materials.lightSteel
    );
    neck.position.set(0, 0.13, -0.055);
    neck.rotation.x = 0.12;
    group.add(neck);

    const base = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.014, 0.18),
      this.materials.darkSteel
    );
    base.position.set(0, 0.007, -0.02);
    group.add(base);

    // Draped rear display/power cord
    const cordCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.04, 0.22, -0.04),
      new THREE.Vector3(-0.08, 0.1, -0.09),
      new THREE.Vector3(-0.14, 0.01, -0.14),
    ]);
    const cord = new THREE.Mesh(
      new THREE.TubeGeometry(cordCurve, 8, 0.0055, 6, false),
      this.materials.rubberCable
    );
    group.add(cord);

    // Tiny recessed power LED
    const powerLed = new THREE.Mesh(
      new THREE.BoxGeometry(0.022, 0.008, 0.006),
      new THREE.MeshBasicMaterial({ color: 0xa18449 })
    );
    powerLed.position.set(0.24, 0.1, 0.016);
    group.add(powerLed);

    group.scale.setScalar(scale);
    return this._enableShadows(group, true, true);
  }

  /**
   * Creates a laboratory workbench or computer workstation desk.
   * @param {Object} opts
   * @param {number} [opts.width=2.1]
   * @param {number} [opts.depth=0.85]
   * @param {'computer' | 'chemistry' | 'oscilloscope'} [opts.preset='computer']
   */
  createLabDesk({ width = 2.1, depth = 0.85, preset = 'computer' } = {}) {
    const group = new THREE.Group();
    const height = 0.78;

    // Dark epoxy tabletop with subtle brushed antique-gold front trim & under-frame crossbar
    const top = new THREE.Mesh(
      new THREE.BoxGeometry(width, 0.05, depth),
      this.materials.epoxyTop
    );
    top.position.y = height;
    group.add(top);

    const lx = width * 0.5 - 0.06;
    const lz = depth * 0.5 - 0.06;

    const frontTrim = new THREE.Mesh(
      new THREE.BoxGeometry(width, 0.018, 0.016),
      this.materials.lightSteel
    );
    frontTrim.position.set(0, height - 0.018, depth * 0.5 + 0.006);
    group.add(frontTrim);

    const backTrim = new THREE.Mesh(
      new THREE.BoxGeometry(width, 0.014, 0.014),
      this.materials.copperPipe
    );
    backTrim.position.set(0, height - 0.018, -depth * 0.5 - 0.005);
    group.add(backTrim);

    // Under-desk steel cable tray & modesty crossbar
    const crossBar = new THREE.Mesh(
      new THREE.BoxGeometry(width - 0.16, 0.045, 0.08),
      this.materials.darkSteel
    );
    crossBar.position.set(0, 0.58, -lz + 0.04);
    group.add(crossBar);

    const lowerBar = new THREE.Mesh(
      new THREE.BoxGeometry(width - 0.16, 0.03, 0.03),
      this.materials.darkSteel
    );
    lowerBar.position.set(0, 0.18, -lz + 0.02);
    group.add(lowerBar);

    // Hanging braided power cord beneath desk
    const deskCordCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-width * 0.22, 0.62, -lz + 0.04),
      new THREE.Vector3(-width * 0.28, 0.34, -lz - 0.04),
      new THREE.Vector3(-width * 0.34, 0.02, -lz - 0.02),
    ]);
    const deskCord = new THREE.Mesh(
      new THREE.TubeGeometry(deskCordCurve, 10, 0.008, 6, false),
      this.materials.rubberCable
    );
    group.add(deskCord);

    // 4 tubular stainless steel legs with rubberized leveling feet
    const legGeo = new THREE.CylinderGeometry(0.026, 0.024, height - 0.03, 10);
    const footGeo = new THREE.CylinderGeometry(0.034, 0.036, 0.022, 10);
    [
      [-lx, -lz],
      [lx, -lz],
      [-lx, lz],
      [lx, lz],
    ].forEach(([x, z]) => {
      const leg = new THREE.Mesh(legGeo, this.materials.lightSteel);
      leg.position.set(x, (height - 0.02) * 0.5, z);
      group.add(leg);

      const foot = new THREE.Mesh(footGeo, this.materials.rubberCable);
      foot.position.set(x, 0.011, z);
      group.add(foot);
    });

    // Subtle soft contact shadow beneath desk legs
    group.add(this.createContactShadow(width * 1.12, depth * 1.32, 0.42));

    // Under-desk drawer cabinet on the right side (lower body + top slideable drawer bay)
    const cabW = 0.46;
    const cabD = depth - 0.12;
    const lowerCab = new THREE.Mesh(
      new THREE.BoxGeometry(cabW, 0.36, cabD),
      this.materials.cabinetPaint
    );
    lowerCab.position.set(width * 0.5 - 0.32, 0.4, 0);
    group.add(lowerCab);

    for (let i = 0; i < 2; i++) {
      const handle = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.015, 0.02),
        this.materials.lightSteel
      );
      handle.position.set(width * 0.5 - 0.32, 0.32 + i * 0.14, cabD * 0.5 + 0.01);
      group.add(handle);
    }

    // Slideable top drawer group (hollow open-top tray so hidden items sit cleanly inside)
    const drawerGroup = new THREE.Group();
    drawerGroup.position.set(width * 0.5 - 0.32, 0.65, 0);

    const trayBottom = new THREE.Mesh(
      new THREE.BoxGeometry(cabW - 0.03, 0.02, cabD - 0.02),
      this.materials.darkSteel
    );
    trayBottom.position.y = -0.055;
    drawerGroup.add(trayBottom);

    const trayFront = new THREE.Mesh(
      new THREE.BoxGeometry(cabW - 0.01, 0.14, 0.028),
      this.materials.cabinetPaint
    );
    trayFront.position.set(0, 0.005, cabD * 0.5 - 0.01);
    drawerGroup.add(trayFront);

    const topHandle = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.018, 0.024),
      this.materials.lightSteel
    );
    topHandle.position.set(0, 0.01, cabD * 0.5 + 0.014);
    drawerGroup.add(topHandle);

    [-1, 1].forEach((side) => {
      const sideWall = new THREE.Mesh(
        new THREE.BoxGeometry(0.02, 0.11, cabD - 0.04),
        this.materials.darkSteel
      );
      sideWall.position.set(side * (cabW * 0.5 - 0.025), -0.005, 0);
      drawerGroup.add(sideWall);
    });

    const backWall = new THREE.Mesh(
      new THREE.BoxGeometry(cabW - 0.03, 0.11, 0.02),
      this.materials.darkSteel
    );
    backWall.position.set(0, -0.005, -cabD * 0.5 + 0.02);
    drawerGroup.add(backWall);

    group.add(drawerGroup);
    group.userData.drawerGroup = drawerGroup;
    group.userData.drawerBaseZ = 0;

    const surfaceY = height + 0.025;

    if (preset === 'computer') {
      const m1 = this.createMonitor('signal');
      m1.position.set(-0.34, surfaceY, -0.15);
      m1.rotation.y = 0.16;
      group.add(m1);

      const m2 = this.createMonitor('diagnostics');
      m2.position.set(0.32, surfaceY, -0.15);
      m2.rotation.y = -0.16;
      group.add(m2);
      group.userData.commandMonitor = m2;

      // Desk pad + textured mechanical keyboard + sculpted mouse
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(0.76, 0.004, 0.3),
        this.materials.rubberCable
      );
      pad.position.set(0.08, surfaceY + 0.002, 0.17);
      group.add(pad);

      const kbBase = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.016, 0.145),
        this.materials.darkSteel
      );
      kbBase.position.set(-0.02, surfaceY + 0.011, 0.165);
      kbBase.rotation.x = 0.06;
      group.add(kbBase);

      const kbKeys = new THREE.Mesh(
        new THREE.PlaneGeometry(0.39, 0.125),
        new THREE.MeshStandardMaterial({
          map: this.textures.getKeyboardTexture(),
          roughness: 0.55,
          metalness: 0.15,
        })
      );
      kbKeys.position.set(-0.02, surfaceY + 0.02, 0.165);
      kbKeys.rotation.x = -Math.PI * 0.5 + 0.06;
      group.add(kbKeys);

      const mouseBody = new THREE.Mesh(
        new THREE.SphereGeometry(0.036, 12, 8),
        this.materials.darkSteel
      );
      mouseBody.scale.set(0.78, 0.52, 1.35);
      mouseBody.position.set(0.31, surfaceY + 0.014, 0.17);
      group.add(mouseBody);

      // Ventilated tower PC under left side of desk
      const tower = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.46, 0.44),
        this.materials.darkSteel
      );
      tower.position.set(-width * 0.5 + 0.24, 0.23, 0);
      group.add(tower);

      const frontGrill = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.24, 0.015),
        this.materials.industrialPipe
      );
      frontGrill.position.set(-width * 0.5 + 0.24, 0.21, 0.22);
      group.add(frontGrill);

      const led = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 0.012, 0.01),
        new THREE.MeshBasicMaterial({ color: 0xa18449 })
      );
      led.position.set(-width * 0.5 + 0.24, 0.4, 0.225);
      group.add(led);
    } else if (preset === 'chemistry') {
      // Upgraded binocular microscope + glassware + amber chemical bottles + petri dishes
      const scope = this.createMicroscope();
      scope.position.set(-0.48, surfaceY, 0.02);
      scope.rotation.y = 0.4;
      group.add(scope);

      const flask1 = this.createFlask(0xa18449);
      flask1.position.set(0.1, surfaceY, -0.08);
      group.add(flask1);

      const beaker = this.createBeaker(0x56a89c);
      beaker.position.set(0.28, surfaceY, 0.08);
      group.add(beaker);

      const bottle1 = this.createChemicalBottle('AETHER-X', 'TOXIC', '#a18449');
      bottle1.position.set(0.46, surfaceY, -0.16);
      bottle1.rotation.y = -0.3;
      group.add(bottle1);

      const tray = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.022, 0.24),
        this.materials.lightSteel
      );
      tray.position.set(0.66, surfaceY + 0.011, 0.05);
      group.add(tray);

      // Petri dish pair on stainless tray
      [-0.07, 0.07].forEach((px, idx) => {
        const dish = new THREE.Mesh(
          new THREE.CylinderGeometry(0.048, 0.048, 0.014, 16),
          this.materials.glass
        );
        dish.position.set(0.66 + px, surfaceY + 0.028, 0.04 - idx * 0.03);
        group.add(dish);
      });

      const rack = this.createTestTubeRack();
      rack.position.set(-0.1, surfaceY, 0.14);
      rack.rotation.y = -0.22;
      group.add(rack);
    } else if (preset === 'oscilloscope') {
      const m = this.createMonitor('terminal');
      m.position.set(-0.42, surfaceY, -0.14);
      m.rotation.y = 0.12;
      group.add(m);
      group.userData.terminalMonitor = m;

      // Benchtop digital storage oscilloscope unit with shroud & BNC probe leads
      const osc = new THREE.Mesh(
        new THREE.BoxGeometry(0.44, 0.25, 0.32),
        this.materials.labPlastic
      );
      osc.position.set(0.35, surfaceY + 0.125, -0.08);
      group.add(osc);

      const oscFace = new THREE.Mesh(
        new THREE.BoxGeometry(0.41, 0.22, 0.018),
        this.materials.darkSteel
      );
      oscFace.position.set(0.35, surfaceY + 0.125, 0.082);
      group.add(oscFace);

      [0.47, 0.52, 0.47].forEach((dx, i) => {
        const knob = new THREE.Mesh(
          new THREE.CylinderGeometry(0.016, 0.016, 0.02, 12),
          this.materials.copperPipe
        );
        knob.rotation.x = Math.PI / 2;
        knob.position.set(dx, surfaceY + 0.07 + i * 0.055, 0.095);
        group.add(knob);
      });

      const oscScreen = new THREE.Mesh(
        new THREE.PlaneGeometry(0.22, 0.16),
        new THREE.MeshStandardMaterial({
          map: this.textures.getMonitorTexture('signal'),
          emissiveMap: this.textures.getMonitorTexture('signal'),
          emissive: 0xffffff,
          emissiveIntensity: 0.85,
        })
      );
      oscScreen.position.set(0.27, surfaceY + 0.13, 0.093);
      group.add(oscScreen);

      const probeCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.48, surfaceY + 0.04, 0.092),
        new THREE.Vector3(0.56, surfaceY + 0.015, 0.22),
        new THREE.Vector3(0.34, surfaceY + 0.01, 0.27),
      ]);
      const probeCord = new THREE.Mesh(
        new THREE.TubeGeometry(probeCurve, 10, 0.006, 6, false),
        this.materials.rubberCable
      );
      group.add(probeCord);
    }

    return this._enableShadows(group, true, true);
  }

  /**
   * Procedural LatheGeometry Erlenmeyer flask with glowing liquid inside.
   */
  createFlask(liquidColor = 0xa18449, scale = 1) {
    const group = new THREE.Group();

    const profile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.065, 0.0),
      new THREE.Vector2(0.072, 0.025),
      new THREE.Vector2(0.024, 0.14),
      new THREE.Vector2(0.024, 0.2),
      new THREE.Vector2(0.03, 0.21),
    ];
    const glassMesh = new THREE.Mesh(
      new THREE.LatheGeometry(profile, 18),
      this.materials.glass
    );
    group.add(glassMesh);

    const liquid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.058, 0.07, 16),
      new THREE.MeshStandardMaterial({
        color: liquidColor,
        emissive: liquidColor,
        emissiveIntensity: 0.55,
        roughness: 0.2,
      })
    );
    liquid.position.y = 0.04;
    group.add(liquid);

    group.scale.setScalar(scale);
    return group;
  }

  /**
   * Procedural reagent test-tube rack with 5 glass tubes and glowing chemical samples.
   */
  createTestTubeRack() {
    const group = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.016, 0.07),
      this.materials.darkSteel
    );
    base.position.y = 0.008;
    group.add(base);

    const topRail = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.012, 0.06),
      this.materials.copperPipe
    );
    topRail.position.y = 0.105;
    group.add(topRail);

    [-0.1, 0.1].forEach((px) => {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.007, 0.007, 0.1, 8),
        this.materials.lightSteel
      );
      post.position.set(px, 0.055, 0);
      group.add(post);
    });

    const colors = [0xa18449, 0x822341, 0x4bf59b, 0xa18449, 0x641c35];
    for (let i = 0; i < 5; i++) {
      const tx = -0.072 + i * 0.036;
      const tube = new THREE.Mesh(
        new THREE.CylinderGeometry(0.01, 0.01, 0.13, 12),
        this.materials.glass
      );
      tube.position.set(tx, 0.08, 0);
      group.add(tube);

      const liq = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0075, 0.0075, 0.055 + (i % 3) * 0.012, 10),
        new THREE.MeshStandardMaterial({
          color: colors[i],
          emissive: colors[i],
          emissiveIntensity: 0.45,
          roughness: 0.2,
        })
      );
      liq.position.set(tx, 0.048, 0);
      group.add(liq);
    }

    return this._enableShadows(group, true, true);
  }

  /**
   * Procedural compound laboratory microscope with dual eyepieces, objective turret & condenser.
   */
  createMicroscope() {
    const group = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(0.19, 0.032, 0.25),
      this.materials.darkSteel
    );
    base.position.y = 0.016;
    group.add(base);

    // Lower condenser lamp housing
    const lamp = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.034, 0.035, 14),
      this.materials.lightSteel
    );
    lamp.position.set(0, 0.045, 0.02);
    group.add(lamp);

    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.046, 0.25, 0.055),
      this.materials.labPlastic
    );
    arm.position.set(0, 0.14, -0.072);
    arm.rotation.x = 0.18;
    group.add(arm);

    const stage = new THREE.Mesh(
      new THREE.BoxGeometry(0.145, 0.014, 0.145),
      this.materials.epoxyTop
    );
    stage.position.set(0, 0.12, 0.015);
    group.add(stage);

    // XY mechanical stage micrometer knobs
    const xyKnob = new THREE.Mesh(
      new THREE.CylinderGeometry(0.01, 0.01, 0.045, 10),
      this.materials.lightSteel
    );
    xyKnob.position.set(0.075, 0.095, 0.02);
    group.add(xyKnob);

    // Illuminated glass specimen slide
    const slideLight = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, 0.005, 0.024),
      new THREE.MeshBasicMaterial({ color: 0xe4cc92 })
    );
    slideLight.position.set(0, 0.13, 0.02);
    group.add(slideLight);

    // Coaxial focus wheels
    const focusDial = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.024, 0.078, 12),
      this.materials.copperPipe
    );
    focusDial.rotation.z = Math.PI / 2;
    focusDial.position.set(0, 0.095, -0.068);
    group.add(focusDial);

    const fineDial = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 0.096, 12),
      this.materials.lightSteel
    );
    fineDial.rotation.z = Math.PI / 2;
    fineDial.position.set(0, 0.095, -0.068);
    group.add(fineDial);

    // Revolving turret & 3 angled objective lenses
    const turret = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.028, 0.025, 14),
      this.materials.darkSteel
    );
    turret.position.set(0, 0.195, 0.015);
    group.add(turret);

    [-0.018, 0, 0.018].forEach((ox, idx) => {
      const objLens = new THREE.Mesh(
        new THREE.CylinderGeometry(0.007, 0.006, 0.036, 10),
        idx === 1 ? this.materials.copperPipe : this.materials.lightSteel
      );
      objLens.position.set(ox, 0.168, 0.015 + (idx === 1 ? 0.01 : -0.006));
      objLens.rotation.z = ox * 6.5;
      group.add(objLens);
    });

    // Dual binocular head & eyepieces
    const headPod = new THREE.Mesh(
      new THREE.BoxGeometry(0.072, 0.055, 0.085),
      this.materials.labPlastic
    );
    headPod.position.set(0, 0.235, -0.01);
    headPod.rotation.x = -0.2;
    group.add(headPod);

    [-0.018, 0.018].forEach((ex) => {
      const eye = new THREE.Mesh(
        new THREE.CylinderGeometry(0.011, 0.014, 0.14, 12),
        this.materials.darkSteel
      );
      eye.position.set(ex, 0.285, 0.018);
      eye.rotation.x = -0.45;
      group.add(eye);
    });

    return this._enableShadows(group, true, true);
  }

  /**
   * Industrial multi-tier shelving rack stocked with specimen jars and crates.
   */
  createStorageShelf(width = 1.7, height = 2.25, depth = 0.55) {
    const group = new THREE.Group();

    const postGeo = new THREE.BoxGeometry(0.045, height, 0.045);
    const px = width * 0.5 - 0.03;
    const pz = depth * 0.5 - 0.03;
    [
      [-px, -pz],
      [px, -pz],
      [-px, pz],
      [px, pz],
    ].forEach(([x, z]) => {
      const post = new THREE.Mesh(postGeo, this.materials.lightSteel);
      post.position.set(x, height * 0.5, z);
      group.add(post);
    });

    const shelfHeights = [0.15, 0.78, 1.42, 2.06];
    const jarColors = [0xa18449, 0x641c35, 0x806333, 0x4bf59b];

    shelfHeights.forEach((sy, idx) => {
      const plank = new THREE.Mesh(
        new THREE.BoxGeometry(width, 0.035, depth),
        this.materials.darkSteel
      );
      plank.position.y = sy;
      group.add(plank);

      if (idx < 3) {
        // Storage crate
        const crate = new THREE.Mesh(
          new THREE.BoxGeometry(0.42, 0.24, 0.34),
          this.materials.cabinetPaint
        );
        crate.position.set(-width * 0.28 + idx * 0.12, sy + 0.135, 0);
        group.add(crate);

        // Specimen jars
        for (let j = 0; j < 2; j++) {
          const jarGroup = new THREE.Group();
          const jarGlass = new THREE.Mesh(
            new THREE.CylinderGeometry(0.065, 0.065, 0.22, 14),
            this.materials.glass
          );
          jarGlass.position.y = 0.11;
          jarGroup.add(jarGlass);

          const sample = new THREE.Mesh(
            new THREE.CylinderGeometry(0.052, 0.052, 0.14, 12),
            new THREE.MeshStandardMaterial({
              color: jarColors[(idx + j) % jarColors.length],
              emissive: jarColors[(idx + j) % jarColors.length],
              emissiveIntensity: 0.45,
            })
          );
          sample.position.y = 0.08;
          jarGroup.add(sample);

          const lid = new THREE.Mesh(
            new THREE.CylinderGeometry(0.068, 0.068, 0.03, 14),
            this.materials.darkSteel
          );
          lid.position.y = 0.23;
          jarGroup.add(lid);

          jarGroup.position.set(0.22 + j * 0.24, sy + 0.018, (j % 2 === 0 ? -0.06 : 0.06));
          group.add(jarGroup);
        }
      }
    });

    return this._enableShadows(group, true, true);
  }

  /**
   * Tall enclosed metallic laboratory storage cabinet.
   */
  createCabinet() {
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.05, 2.1, 0.56),
      this.materials.cabinetPaint
    );
    body.position.y = 1.05;
    group.add(body);

    // Double doors seam & handles
    const seam = new THREE.Mesh(
      new THREE.BoxGeometry(0.015, 1.92, 0.02),
      this.materials.epoxyTop
    );
    seam.position.set(0, 1.05, 0.28);
    group.add(seam);

    [-0.08, 0.08].forEach((hx) => {
      const handle = new THREE.Mesh(
        new THREE.BoxGeometry(0.02, 0.22, 0.03),
        this.materials.lightSteel
      );
      handle.position.set(hx, 1.08, 0.295);
      group.add(handle);
    });

    return this._enableShadows(group, true, true);
  }

  /**
   * Tall 42U server rack with animated blinking telemetry LEDs.
   */
  createServerRack() {
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.85, 2.25, 0.9),
      this.materials.darkSteel
    );
    body.position.y = 1.125;
    group.add(body);

    // Brushed stainless front rack rails & top fan shroud
    [-0.39, 0.39].forEach((rx) => {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(0.035, 2.16, 0.04),
        this.materials.lightSteel
      );
      rail.position.set(rx, 1.12, 0.445);
      group.add(rail);
    });

    const fanShroud = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.06, 0.68),
      this.materials.industrialPipe
    );
    fanShroud.position.set(0, 2.28, 0);
    group.add(fanShroud);

    // Side patch cable harness running down rack U-slots
    const patchCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.35, 1.92, 0.46),
      new THREE.Vector3(0.39, 1.45, 0.48),
      new THREE.Vector3(0.39, 0.92, 0.48),
      new THREE.Vector3(0.34, 0.42, 0.46),
    ]);
    const patchCable = new THREE.Mesh(
      new THREE.TubeGeometry(patchCurve, 12, 0.014, 6, false),
      this.materials.copperPipe
    );
    group.add(patchCable);

    const leds = [];
    // Blade server faceplates, pull handles & status LEDs
    for (let i = 0; i < 9; i++) {
      const y = 0.32 + i * 0.2;
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.74, 0.14, 0.03),
        this.materials.epoxyTop
      );
      blade.position.set(0, y, 0.455);
      group.add(blade);

      const handle = new THREE.Mesh(
        new THREE.BoxGeometry(0.018, 0.08, 0.018),
        this.materials.lightSteel
      );
      handle.position.set(-0.33, y, 0.472);
      group.add(handle);

      const ledColor = i % 4 === 0 ? 0xff4757 : i % 3 === 0 ? 0x4bf59b : 0xa18449;
      const ledMat = new THREE.MeshBasicMaterial({ color: ledColor });
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.018, 0.01), ledMat);
      led.position.set(-0.24 + (i % 3) * 0.07, y, 0.475);
      group.add(led);
      leds.push({ mesh: led, phase: i * 1.15, speed: 1.5 + (i % 4) * 0.9 });
    }

    group.add(this.createContactShadow(1.0, 1.05, 0.44));
    this.animatedObjects.push({ type: 'serverLeds', leds });
    return this._enableShadows(group, true, true);
  }

  /**
   * Wall-mounted electrical breaker panel with procedural high-voltage faceplate & conduits.
   */
  createElectricalPanel() {
    const group = new THREE.Group();

    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 1.35, 0.2),
      this.materials.cabinetPaint
    );
    group.add(box);

    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(0.84, 1.25),
      new THREE.MeshStandardMaterial({
        map: this.textures.getElectricalPanelTexture(),
        roughness: 0.45,
        metalness: 0.35,
      })
    );
    face.position.z = 0.102;
    group.add(face);

    // Side disconnect lever
    const lever = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.24, 0.06),
      this.materials.valveRed
    );
    lever.position.set(0.49, 0.15, 0.04);
    lever.rotation.x = 0.35;
    group.add(lever);

    // Vertical conduit pipes rising out of top of breaker box
    [-0.25, 0, 0.25].forEach((cx) => {
      const conduit = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.032, 1.25, 10),
        this.materials.industrialPipe
      );
      conduit.position.set(cx, 1.28, -0.02);
      group.add(conduit);
    });

    return this._enableShadows(group, true, true);
  }

  /**
   * Interactive high-voltage Control Room electrical panel with 4 physical 3D breaker
   * switches, an animated 3D analog voltage gauge needle, and status LEDs.
   */
  createInteractiveBreakerPanel() {
    const group = new THREE.Group();

    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(1.06, 1.48, 0.22),
      this.materials.cabinetPaint
    );
    group.add(housing);

    // Brushed antique-gold trim bezel around panel face
    const bezel = new THREE.Mesh(
      new THREE.BoxGeometry(0.96, 1.38, 0.02),
      this.materials.copperPipe
    );
    bezel.position.z = 0.105;
    group.add(bezel);

    const backing = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 1.32, 0.02),
      this.materials.epoxyTop
    );
    backing.position.z = 0.112;
    group.add(backing);

    // Analog Gauge Dial at top-left with rotating 3D needle
    const dialFace = new THREE.Mesh(
      new THREE.CircleGeometry(0.16, 24),
      new THREE.MeshStandardMaterial({ color: 0x1a1216, roughness: 0.4, metalness: 0.2 })
    );
    dialFace.position.set(-0.2, 0.38, 0.125);
    group.add(dialFace);

    const dialRing = new THREE.Mesh(
      new THREE.RingGeometry(0.15, 0.175, 24),
      this.materials.copperPipe
    );
    dialRing.position.set(-0.2, 0.38, 0.127);
    group.add(dialRing);

    const needlePivot = new THREE.Group();
    needlePivot.position.set(-0.2, 0.38, 0.13);
    const needleMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.014, 0.13, 0.01),
      new THREE.MeshBasicMaterial({ color: 0xd4b878 })
    );
    needleMesh.position.y = 0.05;
    needlePivot.add(needleMesh);
    needlePivot.rotation.z = 1.1; // resting at 0V (far left)
    group.add(needlePivot);

    // Master Status LED at top-right (Red -> Green when power restored)
    const statusLedMat = new THREE.MeshStandardMaterial({
      color: 0xff3b4e,
      emissive: 0xff1e38,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });
    const statusLed = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.03), statusLedMat);
    statusLed.position.set(0.2, 0.38, 0.125);
    group.add(statusLed);

    // 4 Physical 3D Circuit Breaker Switches
    const switchPivots = [];
    const switchLedMats = [];
    for (let i = 0; i < 4; i++) {
      const sx = -0.3 + i * 0.2;
      const sy = -0.18;

      const slot = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.34, 0.03),
        this.materials.darkSteel
      );
      slot.position.set(sx, sy, 0.125);
      group.add(slot);

      const pivot = new THREE.Group();
      pivot.position.set(sx, sy, 0.14);
      const lever = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.05, 0.12),
        this.materials.copperPipe
      );
      lever.position.z = 0.04;
      pivot.add(lever);
      pivot.rotation.x = 0.45; // OFF = tilted down
      group.add(pivot);
      switchPivots.push(pivot);

      const ledMat = new THREE.MeshStandardMaterial({
        color: 0xff3b4e,
        emissive: 0xff1e38,
        emissiveIntensity: 1.6,
      });
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.02), ledMat);
      led.position.set(sx, sy + 0.22, 0.126);
      group.add(led);
      switchLedMats.push(ledMat);
    }

    // Conduit pipes rising out of top into ceiling
    [-0.3, 0, 0.3].forEach((cx) => {
      const conduit = new THREE.Mesh(
        new THREE.CylinderGeometry(0.034, 0.034, 1.35, 10),
        this.materials.industrialPipe
      );
      conduit.position.set(cx, 1.38, -0.02);
      group.add(conduit);
    });

    this._enableShadows(group, true, true);
    return {
      group,
      needlePivot,
      statusLedMat,
      switchPivots,
      switchLedMats,
    };
  }

  /**
   * Pressurized cryo/gas storage cylinder with dome cap & brass regulator.
   */
  createCryoCylinder() {
    const group = new THREE.Group();

    const tank = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 1.25, 18),
      this.materials.industrialPipe
    );
    tank.position.y = 0.625;
    group.add(tank);

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      this.materials.industrialPipe
    );
    dome.position.y = 1.25;
    group.add(dome);

    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.06, 0.12, 12),
      this.materials.copperPipe
    );
    collar.position.y = 1.46;
    group.add(collar);

    const wheel = new THREE.Mesh(
      new THREE.TorusGeometry(0.06, 0.012, 8, 16),
      this.materials.valveRed
    );
    wheel.rotation.x = Math.PI / 2;
    wheel.position.y = 1.54;
    group.add(wheel);

    // Side pressure gauge & brass protective band
    const gaugeBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.042, 0.024, 14),
      this.materials.copperPipe
    );
    gaugeBody.rotation.x = Math.PI / 2;
    gaugeBody.position.set(0.11, 1.38, 0.12);
    group.add(gaugeBody);

    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.184, 0.012, 8, 20),
      this.materials.darkSteel
    );
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.72;
    group.add(band);

    return this._enableShadows(group, true, true);
  }

  /**
   * Ergonomic rolling laboratory chair.
   */
  createLabChair() {
    const group = new THREE.Group();

    // 5-star angled stainless wheelbase + twin rolling casters
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      const leg = new THREE.Mesh(
        new THREE.BoxGeometry(0.036, 0.026, 0.26),
        this.materials.lightSteel
      );
      leg.position.set(Math.sin(a) * 0.13, 0.055, Math.cos(a) * 0.13);
      leg.rotation.set(0.08, a, 0);
      group.add(leg);

      const wheel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.024, 0.024, 0.022, 10),
        this.materials.rubberCable
      );
      wheel.rotation.z = Math.PI / 2;
      wheel.rotation.y = a;
      wheel.position.set(Math.sin(a) * 0.24, 0.024, Math.cos(a) * 0.24);
      group.add(wheel);
    }

    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.032, 0.4, 12),
      this.materials.lightSteel
    );
    stem.position.y = 0.26;
    group.add(stem);

    // Sculpted seat pan & cushion
    const seatFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.024, 0.43),
      this.materials.darkSteel
    );
    seatFrame.position.y = 0.455;
    group.add(seatFrame);

    const seat = new THREE.Mesh(
      new THREE.BoxGeometry(0.44, 0.055, 0.42),
      this.materials.cabinetPaint
    );
    seat.position.y = 0.485;
    group.add(seat);

    // Spine bar + contoured ergonomic lumbar backrest
    const spineBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, 0.34, 0.026),
      this.materials.darkSteel
    );
    spineBar.position.set(0, 0.56, -0.22);
    spineBar.rotation.x = -0.14;
    group.add(spineBar);

    const back = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.38, 0.048),
      this.materials.cabinetPaint
    );
    back.position.set(0, 0.74, -0.21);
    back.rotation.x = -0.09;
    group.add(back);

    // T-shaped padded armrests
    [-0.245, 0.245].forEach((ax) => {
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.026, 0.17, 0.03),
        this.materials.darkSteel
      );
      post.position.set(ax, 0.55, 0.0);
      group.add(post);

      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.024, 0.24),
        this.materials.rubberCable
      );
      pad.position.set(ax, 0.64, 0.03);
      group.add(pad);
    });

    group.add(this.createContactShadow(0.62, 0.62, 0.36));
    return this._enableShadows(group, true, true);
  }

  /**
   * Wall-mounted laboratory whiteboard with research schematic texture.
   */
  createWhiteboard() {
    const group = new THREE.Group();
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 1.35, 0.05),
      this.materials.lightSteel
    );
    group.add(frame);

    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(2.48, 1.24),
      new THREE.MeshStandardMaterial({
        map: this.textures.getWhiteboardTexture(),
        roughness: 0.3,
        metalness: 0.05,
      })
    );
    board.position.z = 0.028;
    group.add(board);

    const tray = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.03, 0.08),
      this.materials.lightSteel
    );
    tray.position.set(0, -0.66, 0.05);
    group.add(tray);

    return this._enableShadows(group, true, true);
  }

  /**
   * Framed wall-mounted Signal Frequency Reference Chart for Sector B Hallway.
   */
  createFrequencyChart() {
    const group = new THREE.Group();
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(1.36, 0.94, 0.05),
      this.materials.copperPipe
    );
    group.add(frame);

    const chartTex = this.textures.getFrequencyChartTexture();
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(1.26, 0.86),
      new THREE.MeshStandardMaterial({
        map: chartTex,
        emissiveMap: chartTex,
        emissive: 0xffffff,
        emissiveIntensity: 0.55,
        roughness: 0.35,
        metalness: 0.1,
      })
    );
    face.position.z = 0.028;
    group.add(face);

    return this._enableShadows(group, true, true);
  }

  /**
   * Smooth procedural 3D cable bundle generated via TubeGeometry along CatmullRomCurve3.
   * @param {Array<[number, number, number]>} points
   * @param {number} [radius=0.032]
   */
  createCableBundle(points, radius = 0.032) {
    const curve = new THREE.CatmullRomCurve3(
      points.map(([x, y, z]) => new THREE.Vector3(x, y, z))
    );
    const geo = new THREE.TubeGeometry(curve, Math.max(16, points.length * 8), radius, 8, false);
    const mesh = new THREE.Mesh(geo, this.materials.rubberCable);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  /**
   * Straight industrial overhead/wall pipe run with flanged collars and optional shutoff valve.
   */
  createPipeRun(start, end, radius = 0.065, addValve = false) {
    const group = new THREE.Group();
    const p1 = new THREE.Vector3(...start);
    const p2 = new THREE.Vector3(...end);
    const dir = new THREE.Vector3().subVectors(p2, p1);
    const len = dir.length();

    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, len, 14),
      this.materials.industrialPipe
    );
    const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
    pipe.position.copy(mid);
    pipe.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    group.add(pipe);

    // Flanged joints at 25%, 50%, and 75% + brass clamp detail
    [0.2, 0.5, 0.8].forEach((t) => {
      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 1.38, radius * 1.38, 0.075, 14),
        this.materials.copperPipe
      );
      collar.position.lerpVectors(p1, p2, t);
      collar.quaternion.copy(pipe.quaternion);
      group.add(collar);
    });

    if (addValve) {
      const wheel = new THREE.Mesh(
        new THREE.TorusGeometry(radius * 1.9, radius * 0.25, 8, 18),
        this.materials.valveRed
      );
      wheel.position.copy(mid).add(new THREE.Vector3(0, 0, radius * 1.8));
      group.add(wheel);
    }

    return this._enableShadows(group, true, true);
  }

  /**
   * Illuminated directional sign revealed when the Emergency Escape Sequence begins.
   * @param {string} title
   * @param {string} subtitle
   */
  createDirectionalEscapeSign(title, subtitle) {
    const tex = this.textures.getSignTexture(title, subtitle, '#4bf59b');
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: 0xffffff,
      emissiveIntensity: 1.4,
      roughness: 0.25,
    });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 0.42), mat);
    sign.visible = false;
    return { group: sign, mat };
  }

  /**
   * Subtle abandoned researcher clutter: mug & scattered loose report sheets.
   */
  createDeskClutter() {
    const group = new THREE.Group();

    const mug = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.033, 0.088, 14),
      new THREE.MeshStandardMaterial({ color: 0x641c35, roughness: 0.35, metalness: 0.1 })
    );
    mug.position.set(0, 0.044, 0);
    group.add(mug);

    const paperMat = new THREE.MeshStandardMaterial({
      color: 0xd8cfc2,
      roughness: 0.85,
      metalness: 0.02,
    });
    for (let i = 0; i < 2; i++) {
      const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.004, 0.24), paperMat);
      sheet.position.set(0.14 + i * 0.03, 0.003 + i * 0.005, 0.04 - i * 0.02);
      sheet.rotation.y = (i === 0 ? 0.25 : -0.4);
      group.add(sheet);
    }

    return this._enableShadows(group, true, true);
  }

  /**
   * Sealed Project Aether equipment crate for hallway/corner storytelling.
   */
  createSpecimenCase() {
    const group = new THREE.Group();
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.32, 0.38),
      this.materials.cabinetPaint
    );
    box.position.y = 0.16;
    group.add(box);

    const lid = new THREE.Mesh(
      new THREE.BoxGeometry(0.58, 0.05, 0.4),
      this.materials.darkSteel
    );
    lid.position.y = 0.32;
    group.add(lid);

    [-0.18, 0.18].forEach((lx) => {
      const latch = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.07, 0.02),
        this.materials.copperPipe
      );
      latch.position.set(lx, 0.28, 0.2);
      group.add(latch);
    });

    return this._enableShadows(group, true, true);
  }

  /**
   * Wall-mounted weathered warning or sector stencil placard for storytelling.
   */
  createWallPlacard(headline, sub) {
    const tex = this.textures.getWallCautionTexture(headline, sub);
    const group = new THREE.Group();
    const backing = new THREE.Mesh(
      new THREE.BoxGeometry(1.18, 0.44, 0.028),
      this.materials.darkSteel
    );
    group.add(backing);

    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(1.12, 0.4),
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.48,
        metalness: 0.25,
      })
    );
    face.position.z = 0.016;
    group.add(face);
    return this._enableShadows(group, false, true);
  }

  /**
   * Massive sealed bi-parting security blast door & keypad terminal for the Locked Exit.
   * Includes twin hydraulic pistons, locking clamp bolts, and armored gussets.
   */
  createLockedBlastDoor() {
    const group = new THREE.Group();

    // Heavy armored outer frame
    const leftPost = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 3.1, 0.45),
      this.materials.hazardStripe
    );
    leftPost.position.set(-1.55, 1.55, 0);
    group.add(leftPost);

    const rightPost = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 3.1, 0.45),
      this.materials.hazardStripe
    );
    rightPost.position.set(1.55, 1.55, 0);
    group.add(rightPost);

    const lintel = new THREE.Mesh(
      new THREE.BoxGeometry(3.55, 0.42, 0.48),
      this.materials.darkSteel
    );
    lintel.position.set(0, 3.0, 0);
    group.add(lintel);

    // Bi-parting steel blast leaves wrapped in slideable groups
    const buildBlastLeaf = (xOffset) => {
      const leafGroup = new THREE.Group();
      leafGroup.position.set(xOffset, 0, -0.02);

      const leaf = new THREE.Mesh(
        new THREE.BoxGeometry(1.33, 2.8, 0.24),
        this.materials.doorArmor
      );
      leaf.position.set(0, 1.4, 0);
      leafGroup.add(leaf);

      // Horizontal reinforcement ribs
      [0.7, 1.4, 2.1].forEach((ry) => {
        const rib = new THREE.Mesh(
          new THREE.BoxGeometry(1.18, 0.12, 0.29),
          this.materials.lightSteel
        );
        rib.position.set(0, ry, 0);
        leafGroup.add(rib);
      });

      group.add(leafGroup);
      return leafGroup;
    };

    const leftLeaf = buildBlastLeaf(-0.68);
    const rightLeaf = buildBlastLeaf(0.68);

    // Twin hydraulic piston actuators, braided hoses, overhead slide rail & heavy locking wheel
    [-1.72, 1.72].forEach((px, idx) => {
      const sign = idx === 0 ? 1 : -1;
      const housing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085, 0.095, 1.45, 14),
        this.materials.cabinetPaint
      );
      housing.position.set(px, 1.55, 0.16);
      group.add(housing);

      const pistonRod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.042, 0.042, 0.85, 12),
        this.materials.lightSteel
      );
      pistonRod.rotation.z = Math.PI / 2;
      pistonRod.position.set(px + sign * 0.28, 2.05, 0.16);
      group.add(pistonRod);

      const clamp = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.22, 0.28),
        this.materials.copperPipe
      );
      clamp.position.set(px, 2.5, 0.14);
      group.add(clamp);

      const hoseCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(px, 2.26, 0.18),
        new THREE.Vector3(px - sign * 0.16, 2.68, 0.22),
        new THREE.Vector3(px - sign * 0.45, 2.84, 0.22),
      ]);
      const hose = new THREE.Mesh(
        new THREE.TubeGeometry(hoseCurve, 10, 0.018, 8, false),
        this.materials.rubberCable
      );
      group.add(hose);
    });

    // Overhead steel slide track beam & center pressure wheel on blast leaf
    const trackBeam = new THREE.Mesh(
      new THREE.BoxGeometry(3.5, 0.14, 0.18),
      this.materials.lightSteel
    );
    trackBeam.position.set(0, 2.86, 0.16);
    group.add(trackBeam);

    const vaultWheel = new THREE.Mesh(
      new THREE.TorusGeometry(0.18, 0.025, 10, 20),
      this.materials.copperPipe
    );
    vaultWheel.position.set(-0.22, 1.38, 0.15);
    leftLeaf.add(vaultWheel);

    // Heavy steel locking hinge bolsters flanking outer leaves
    [leftLeaf, rightLeaf].forEach((lf, idx) => {
      const hingeSide = idx === 0 ? -0.58 : 0.58;
      [0.45, 2.35].forEach((hy) => {
        const hinge = new THREE.Mesh(
          new THREE.CylinderGeometry(0.045, 0.045, 0.22, 10),
          this.materials.lightSteel
        );
        hinge.position.set(hingeSide, hy, 0.14);
        lf.add(hinge);
      });
    });

    // Armored steel floor lock sill
    const floorSill = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.035, 0.42),
      this.materials.darkSteel
    );
    floorSill.position.set(0, 0.018, 0);
    group.add(floorSill);

    // Lockdown status light bar above door (transitions red -> emerald green)
    const lockBarMat = new THREE.MeshStandardMaterial({
      color: 0xff3b4e,
      emissive: 0xff1e38,
      emissiveIntensity: 2.2,
    });
    const lockBar = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.12, 0.12), lockBarMat);
    lockBar.position.set(0, 2.98, 0.26);
    group.add(lockBar);

    // Wall-mounted Lockdown Monitor / Keypad beside the door
    const kiosk = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.44, 0.16),
      this.materials.darkSteel
    );
    kiosk.position.set(1.88, 1.45, 0.22);
    group.add(kiosk);

    const lockTex = this.textures.getMonitorTexture('lockdown');
    const lockScreenMat = new THREE.MeshStandardMaterial({
      map: lockTex,
      emissiveMap: lockTex,
      emissive: 0xffffff,
      emissiveIntensity: 1.0,
    });
    const lockScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.32), lockScreenMat);
    lockScreen.position.set(1.88, 1.47, 0.305);
    group.add(lockScreen);

    this._enableShadows(group, true, true);
    return {
      group,
      leftLeaf,
      rightLeaf,
      lockBarMat,
      kiosk,
      lockScreen,
      lockScreenMat,
    };
  }

  /**
   * Interactive laboratory clipboard / research note placed on workbenches.
   * @param {string} title
   * @param {string[]} lines
   */
  createResearchNote(title, lines) {
    const group = new THREE.Group();

    const board = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.012, 0.32),
      this.materials.darkSteel
    );
    group.add(board);

    const paperTex = this.textures.getNoteTexture(title, lines);
    const paper = new THREE.Mesh(
      new THREE.PlaneGeometry(0.21, 0.28),
      new THREE.MeshStandardMaterial({
        map: paperTex,
        emissiveMap: paperTex,
        emissive: 0x5a4a33,
        emissiveIntensity: 0.3,
        roughness: 0.7,
        metalness: 0.02,
      })
    );
    paper.rotation.x = -Math.PI / 2;
    paper.position.y = 0.008;
    group.add(paper);

    const clip = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.018, 0.024),
      this.materials.lightSteel
    );
    clip.position.set(0, 0.012, -0.14);
    group.add(clip);

    return this._enableShadows(group, true, true);
  }

  /**
   * Collectible Level-2 or Level-5 Master Security Keycard mesh with procedural badge texture.
   */
  createKeycard(level = 2) {
    const group = new THREE.Group();
    const isMaster = level === 5;

    const cardMat = new THREE.MeshStandardMaterial({
      map: this.textures.getKeycardTexture(level),
      emissive: isMaster ? 0xb88b3a : 0x806333,
      emissiveIntensity: isMaster ? 0.72 : 0.45,
      roughness: 0.28,
      metalness: 0.45,
    });
    const card = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.01, 0.095), cardMat);
    group.add(card);

    // Subtle muted-gold edge trim so the keycard stands out
    const rim = new THREE.Mesh(
      new THREE.BoxGeometry(0.158, 0.006, 0.104),
      new THREE.MeshStandardMaterial({
        color: isMaster ? 0xe3c27a : 0xa18449,
        emissive: isMaster ? 0xb88b3a : 0x806333,
        emissiveIntensity: isMaster ? 1.45 : 1.15,
      })
    );
    rim.position.y = -0.003;
    group.add(rim);

    // Slightly larger transparent hit volume so picking up the thin card feels effortless
    const hitPad = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.07, 0.2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hitPad.position.y = 0.018;
    group.add(hitPad);

    return this._enableShadows(group, true, true);
  }

  /**
   * Secondary Security Control Station in Sector C Control Room holding the Level-5 Master Keycard vault.
   */
  createSecondarySecurityStation() {
    const group = new THREE.Group();

    // Brushed steel console pedestal & burgundy front accent panel
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(1.04, 0.92, 0.62),
      this.materials.darkSteel
    );
    base.position.y = 0.46;
    group.add(base);

    const accentFront = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.68, 0.03),
      this.materials.cabinetPaint
    );
    accentFront.position.set(0, 0.46, 0.305);
    group.add(accentFront);

    const topPlate = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.045, 0.68),
      this.materials.lightSteel
    );
    topPlate.position.y = 0.94;
    group.add(topPlate);

    // Dual-screen security console angled toward player
    const screenMat = new THREE.MeshStandardMaterial({
      map: this.textures.getMonitorTexture('security_locked'),
      emissiveMap: this.textures.getMonitorTexture('security_locked'),
      emissive: 0xffffff,
      emissiveIntensity: 0.95,
      roughness: 0.22,
    });
    const screenFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.44, 0.04),
      this.materials.darkSteel
    );
    screenFrame.position.set(-0.14, 1.24, -0.14);
    screenFrame.rotation.x = -0.12;
    group.add(screenFrame);

    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.61, 0.37), screenMat);
    screen.position.set(-0.14, 1.24, -0.118);
    screen.rotation.x = -0.12;
    group.add(screen);

    // Mechanical keyboard pad on left half of console desk
    const kb = new THREE.Mesh(
      new THREE.PlaneGeometry(0.36, 0.12),
      new THREE.MeshStandardMaterial({
        map: this.textures.getKeyboardTexture(),
        roughness: 0.52,
      })
    );
    kb.position.set(-0.16, 0.966, 0.14);
    kb.rotation.x = -Math.PI / 2;
    group.add(kb);

    // Master Keycard security cradle bay on right half with status LED bar & liftable glass cover
    const bayBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.035, 0.24),
      this.materials.epoxyTop
    );
    bayBase.position.set(0.31, 0.98, 0.06);
    group.add(bayBase);

    const vaultLedMat = new THREE.MeshStandardMaterial({
      color: 0xff3b4e,
      emissive: 0xff1e38,
      emissiveIntensity: 1.8,
      roughness: 0.25,
    });
    const vaultLed = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.016, 0.016), vaultLedMat);
    vaultLed.position.set(0.31, 1.005, 0.17);
    group.add(vaultLed);

    const vaultGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.09, 0.22),
      this.materials.glass
    );
    vaultGlass.position.set(0.31, 1.04, 0.06);
    group.add(vaultGlass);

    group.add(this.createContactShadow(1.22, 0.85, 0.44));
    this._enableShadows(group, true, true);
    vaultGlass.castShadow = false;

    return {
      group,
      screenMat,
      vaultLedMat,
      vaultGlass,
      cardLocalPos: new THREE.Vector3(0.31, 1.005, 0.06),
    };
  }

  /**
   * Sliding armored Control Room security door + Hallway keycard reader.
   * Built in local XY plane (width 2.16m, height 2.72m); leaves slide along local +-X.
   */
  createSecurityDoor() {
    const group = new THREE.Group();

    const leafMat = this.materials.doorArmor;
    const trimMat = this.materials.lightSteel;

    const createLeaf = (xOffset) => {
      const leaf = new THREE.Group();
      leaf.position.set(xOffset, 1.36, 0);

      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.7, 0.12), leafMat);
      leaf.add(panel);

      // Armored horizontal ribs
      [-0.75, 0.0, 0.75].forEach((ry) => {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.08, 0.14), trimMat);
        rib.position.y = ry;
        leaf.add(rib);
      });

      // Narrow tinted armored slit window & recessed mechanical pull handle
      const win = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.52, 0.15),
        this.materials.glass
      );
      win.position.set(xOffset > 0 ? -0.22 : 0.22, 0.35, 0);
      leaf.add(win);

      const handleBar = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 0.28, 0.19),
        this.materials.copperPipe
      );
      handleBar.position.set(xOffset > 0 ? -0.44 : 0.44, -0.18, 0);
      leaf.add(handleBar);

      return leaf;
    };

    const leftLeaf = createLeaf(-0.54);
    const rightLeaf = createLeaf(0.54);
    group.add(leftLeaf, rightLeaf);

    // Overhead stainless-steel pneumatic slide rail
    const doorRail = new THREE.Mesh(
      new THREE.BoxGeometry(2.35, 0.12, 0.22),
      this.materials.lightSteel
    );
    doorRail.position.set(0, 2.74, 0);
    group.add(doorRail);

    // Overhead status light bars (Hallway side & Control Room side)
    const statusMat = new THREE.MeshStandardMaterial({
      color: 0xff3b4e,
      emissive: 0xff1e38,
      emissiveIntensity: 2.0,
      roughness: 0.25,
    });
    [-0.18, 0.18].forEach((sz) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.05), statusMat);
      bar.position.set(0, 2.75, sz);
      group.add(bar);
    });

    // Wall-mounted Keycard Reader on the Hallway side (-Z in local space -> -X in world when rotY = PI/2)
    const readerGroup = new THREE.Group();
    readerGroup.position.set(-1.35, 1.32, -0.16);

    const readerBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.28, 0.08),
      this.materials.darkSteel
    );
    readerGroup.add(readerBody);

    const slot = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.025, 0.09),
      this.materials.epoxyTop
    );
    slot.position.set(0, -0.05, -0.005);
    readerGroup.add(slot);

    const readerLedMat = new THREE.MeshStandardMaterial({
      color: 0xff3b4e,
      emissive: 0xff1e38,
      emissiveIntensity: 2.4,
      roughness: 0.2,
    });
    const readerLed = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.02), readerLedMat);
    readerLed.position.set(0, 0.06, -0.042);
    readerGroup.add(readerLed);

    // Conduit cable feeding keycard reader down from ceiling bulkhead
    const readerConduit = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, 1.45, 8),
      this.materials.industrialPipe
    );
    readerConduit.position.set(0, 0.85, 0);
    readerGroup.add(readerConduit);

    group.add(readerGroup);

    this._enableShadows(group, true, true);
    return {
      group,
      leftLeaf,
      rightLeaf,
      readerGroup,
      readerBody,
      statusMat,
      readerLedMat,
    };
  }

  /**
   * Amber glass chemical reagent bottle with labeled wrap and screw cap.
   */
  createChemicalBottle(formula = 'AETHER-04', hazard = 'TOXIC', accent = '#a18449') {
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.044, 0.12, 14),
      this.materials.amberGlass
    );
    body.position.y = 0.06;
    group.add(body);

    const shoulder = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.042, 0.032, 14),
      this.materials.amberGlass
    );
    shoulder.position.y = 0.136;
    group.add(shoulder);

    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 0.024, 12),
      this.materials.darkSteel
    );
    cap.position.y = 0.162;
    group.add(cap);

    const label = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0445, 0.0445, 0.065, 16, 1, true),
      new THREE.MeshStandardMaterial({
        map: this.textures.getBottleLabelTexture(formula, hazard, accent),
        roughness: 0.72,
        metalness: 0.05,
      })
    );
    label.position.y = 0.065;
    group.add(label);

    return this._enableShadows(group, true, true);
  }

  /**
   * Graduated Pyrex glass laboratory beaker with colored reagent fluid inside.
   */
  createBeaker(liquidColor = 0x56a89c) {
    const group = new THREE.Group();
    const profile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.044, 0.0),
      new THREE.Vector2(0.045, 0.125),
      new THREE.Vector2(0.05, 0.132),
    ];
    const glassBody = new THREE.Mesh(
      new THREE.LatheGeometry(profile, 18),
      this.materials.glass
    );
    group.add(glassBody);

    const liq = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.072, 14),
      new THREE.MeshStandardMaterial({
        color: liquidColor,
        roughness: 0.15,
        metalness: 0.08,
        transparent: true,
        opacity: 0.85,
      })
    );
    liq.position.y = 0.038;
    group.add(liq);
    return group;
  }

  /**
   * Stacked laboratory research binders & specimen clipboard for lived-in desk storytelling.
   */
  createBinderStack() {
    const group = new THREE.Group();
    const colors = [0x3c1423, 0x262930, 0x735b30];
    for (let i = 0; i < 3; i++) {
      const binder = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.045, 0.3),
        new THREE.MeshStandardMaterial({ color: colors[i], roughness: 0.72, metalness: 0.06 })
      );
      binder.position.set(i * 0.012, 0.022 + i * 0.046, i * -0.008);
      binder.rotation.y = (i - 1) * 0.14;
      group.add(binder);
    }
    return this._enableShadows(group, true, true);
  }

  /**
   * Wall-mounted stainless steel junction box + vertical electrical conduit pipe.
   */
  createWallOutletConduit(conduitHeight = 2.6) {
    const group = new THREE.Group();
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.22, 0.06),
      this.materials.lightSteel
    );
    box.position.set(0, 1.1, 0.03);
    group.add(box);

    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.16, 0.015),
      this.materials.darkSteel
    );
    plate.position.set(0, 1.1, 0.062);
    group.add(plate);

    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, conduitHeight, 8),
      this.materials.industrialPipe
    );
    pipe.position.set(0, 1.1 + conduitHeight * 0.5, 0.024);
    group.add(pipe);

    group.traverse((c) => {
      if (c.isMesh) {
        c.userData.ignoreRaycast = true;
        c.raycast = () => {};
      }
    });
    return this._enableShadows(group, true, true);
  }

  /**
   * Soft non-raycasted floor contact shadow decal beneath grounded laboratory furniture.
   */
  createContactShadow(w = 1.0, d = 1.0, opacity = 0.42) {
    const mat = new THREE.MeshBasicMaterial({
      map: this.textures.getContactShadowTexture(),
      transparent: true,
      opacity,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.006;
    mesh.userData.ignoreRaycast = true;
    mesh.raycast = () => {};
    return mesh;
  }
}

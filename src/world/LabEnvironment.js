import * as THREE from 'three';

/**
 * LabEnvironment builds the architectural shell of the Sub-Level 4 Research Facility:
 * - Non-overlapping floor, ceiling, and metallic bulkhead wall segments
 * - Framed doorways and the armored Control Room observation window
 * - Ceiling fluorescent light fixtures (working, flickering, dead) and red emergency beacons
 * - Calibrated shadow-casting spotlights + atmospheric colored fill lights
 *
 * Computer Graphics Concepts Demonstrated:
 * - Shadow Mapping Budget: Only key spotlights cast shadow maps (PCFSoftShadowMap) with
 *   tuned shadow.bias and shadow.normalBias to prevent shadow acne and peter-panning.
 * - Normal/Bump & Roughness Mapping: Architectural walls and floors sample procedural
 *   bump and roughness maps so grazing light reveals panel seams and epoxy sheen.
 */
export class LabEnvironment {
  /**
   * @param {THREE.Scene} scene
   * @param {import('../textures/ProceduralTextures.js').ProceduralTextures} textures
   * @param {import('../engine/ColliderSystem.js').ColliderSystem} colliders
   */
  constructor(scene, textures, colliders) {
    this.scene = scene;
    this.textures = textures;
    this.colliders = colliders;

    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.flickerLights = [];
    this.deadFixtures = [];
    this.facilityLights = [];
    this.emergencyBeacons = [];
    this.escapeWarningLights = [];
    this.passageGuideMats = [];
    this.passagePortalMat = null;
    this.passageLight = null;
    this.passageSpot = null;
    this.exitSpot = null;
    this.hemiLight = null;
    this._ambientDust = null;
    this._dustSeeds = [];
    this._fireflies = null;
    this._fireflySeeds = [];
    this._moonLight = null;
    this._windUniform = { value: 0 };
    this._cloudLayers = [];
    this._mistLayers = [];
    this._shaftMats = [];

    this.powerRestored = false;
    this.powerTransition = 0;
    this.escapeMode = false;
    this.escapeTransition = 0;
  }

  /**
   * Builds all room shells, windows, doorframes, exit passage, lights, and atmospheric dust/shafts.
   */
  build() {
    this._buildFloorsAndCeilings();
    this._buildWalls();
    this._buildCeilingStructures();
    this._buildEscapePassage();
    this._buildMoonlitForest();
    this._buildObservationWindow();
    this._buildDoorFrames();
    this._buildLighting();
    this._buildVolumetricShafts();
    this._buildAmbientDust();
  }

  /**
   * Builds structural ceiling I-beam trusses, overhead HVAC ductwork, and cable trays
   * to give every interior ceiling strong architectural 3D depth.
   */
  _buildCeilingStructures() {
    const beamMat = new THREE.MeshStandardMaterial({
      color: 0x24161c,
      metalness: 0.78,
      roughness: 0.42,
    });
    const ductMat = new THREE.MeshStandardMaterial({
      color: 0x2a2f36,
      metalness: 0.72,
      roughness: 0.46,
    });
    const trayMat = new THREE.MeshStandardMaterial({
      color: 0x1c171b,
      metalness: 0.65,
      roughness: 0.5,
    });

    // Helper: East-West I-beam spanning x1..x2 at z, ceiling y
    const addBeamX = (x1, x2, z, yCeil) => {
      const len = x2 - x1;
      const cx = (x1 + x2) * 0.5;
      const flange = new THREE.Mesh(new THREE.BoxGeometry(len, 0.04, 0.22), beamMat);
      flange.position.set(cx, yCeil - 0.14, z);
      flange.castShadow = true;
      const web = new THREE.Mesh(new THREE.BoxGeometry(len, 0.12, 0.08), beamMat);
      web.position.set(cx, yCeil - 0.07, z);
      this.group.add(flange, web);
    };

    // Main Lab East-West steel trusses (aligned cleanly between ceiling light fixtures)
    [-5.6, -3.6, 1.2, 5.2].forEach((bz) => addBeamX(-7.95, 7.95, bz, 3.8));

    // Hallway transverse beams aligned with structural wall pilasters
    [-9.2, -13.4, -17.6, -20.6].forEach((bz) => addBeamX(-2.15, 2.15, bz, 3.4));

    // Control Room & Substation ceiling trusses
    addBeamX(2.45, 10.35, -9.2, 3.8);
    addBeamX(2.45, 10.35, -13.8, 3.8);
    addBeamX(-6.15, -2.45, -15.3, 3.4);

    // Overhead HVAC Duct along Main Lab North wall
    const mainDuct = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.28, 0.44), ductMat);
    mainDuct.position.set(0, 3.48, -6.15);
    mainDuct.castShadow = true;
    this.group.add(mainDuct);

    // HVAC vent collars along main duct
    [-5.2, -1.8, 1.8, 5.2].forEach((vx) => {
      const collar = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.5), beamMat);
      collar.position.set(vx, 3.33, -6.15);
      this.group.add(collar);
    });

    // Hallway overhead HVAC duct (east ceiling edge) + cable tray (west ceiling edge)
    const hallDuct = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.24, 12.6), ductMat);
    hallDuct.position.set(1.62, 3.18, -14.2);
    this.group.add(hallDuct);

    const hallTray = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 12.6), trayMat);
    hallTray.position.set(-1.62, 3.22, -14.2);
    this.group.add(hallTray);

    // Conduit cable tray running north-south through Main Lab East wing
    const labTray = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.05, 13.4), trayMat);
    labTray.position.set(2.55, 3.55, 0);
    this.group.add(labTray);
  }

  _createFloorMesh(x1, x2, z1, z2) {
    const w = x2 - x1;
    const d = z2 - z1;
    const maps = this.textures.getFloorMaps(Math.max(1, w / 3.2), Math.max(1, d / 3.2));
    const mat = new THREE.MeshStandardMaterial({
      map: maps.map,
      bumpMap: maps.bumpMap,
      bumpScale: 0.015,
      roughnessMap: maps.roughnessMap,
      roughness: 0.72,
      metalness: 0.18,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set((x1 + x2) * 0.5, 0, (z1 + z2) * 0.5);
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  _createCeilingMesh(x1, x2, z1, z2, y) {
    const w = x2 - x1;
    const d = z2 - z1;
    const maps = this.textures.getCeilingMaps(Math.max(1, w / 2.5), Math.max(1, d / 2.5));
    const mat = new THREE.MeshStandardMaterial({
      map: maps.map,
      bumpMap: maps.bumpMap,
      bumpScale: 0.015,
      roughnessMap: maps.roughnessMap,
      roughness: 0.82,
      metalness: 0.28,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set((x1 + x2) * 0.5, y, (z1 + z2) * 0.5);
    this.group.add(mesh);
  }

  /**
   * Creates a solid metallic bulkhead wall segment and optionally registers its XZ collider.
   */
  _addWallBox(x1, x2, y1, y2, z1, z2, addCollider = true) {
    const w = Math.abs(x2 - x1);
    const h = Math.abs(y2 - y1);
    const d = Math.abs(z2 - z1);

    const horizontalSpan = Math.max(w, d);
    const maps = this.textures.getWallMaps(
      Math.max(1, Math.round((horizontalSpan / 3.6) * 10) / 10),
      Math.max(0.4, Math.round((h / 3.6) * 10) / 10)
    );

    const mat = new THREE.MeshStandardMaterial({
      map: maps.map,
      bumpMap: maps.bumpMap,
      bumpScale: 0.025,
      roughnessMap: maps.roughnessMap,
      metalness: 0.62,
      roughness: 0.58,
    });

    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set((x1 + x2) * 0.5, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.isWall = true;
    this.group.add(mesh);

    if (addCollider) {
      this.colliders.addBox(Math.min(x1, x2), Math.max(x1, x2), Math.min(z1, z2), Math.max(z1, z2), 'wall');
    }
    return mesh;
  }

  _buildFloorsAndCeilings() {
    // Non-overlapping room floor slabs
    // 1. Main Lab
    this._createFloorMesh(-8.24, 8.24, -7.12, 7.24);
    this._createCeilingMesh(-8.24, 8.24, -7.12, 7.24, 3.8);

    // 2. Connecting Hallway
    this._createFloorMesh(-2.32, 2.32, -21.0, -7.12);
    this._createCeilingMesh(-2.32, 2.32, -21.0, -7.12, 3.4);

    // 3. Control Room
    this._createFloorMesh(2.32, 10.68, -15.74, -7.12);
    this._createCeilingMesh(2.32, 10.68, -15.74, -7.12, 3.8);

    // 4. Electrical Substation Alcove
    this._createFloorMesh(-6.44, -2.32, -17.74, -13.06);
    this._createCeilingMesh(-6.44, -2.32, -17.74, -13.06, 3.4);

    // 5. Exit Airlock Vestibule
    this._createFloorMesh(-3.04, 3.04, -24.84, -21.0);
    this._createCeilingMesh(-3.04, 3.04, -24.84, -21.0, 3.4);

    // Hazard stripe threshold near the Exit Airlock
    const hazardMat = new THREE.MeshStandardMaterial({
      map: this.textures.getHazardTexture(4, 1),
      roughness: 0.6,
      metalness: 0.2,
    });
    const exitPad = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 1.0), hazardMat);
    exitPad.rotation.x = -Math.PI / 2;
    exitPad.position.set(0, 0.005, -23.75);
    exitPad.receiveShadow = true;
    this.group.add(exitPad);
  }

  _buildWalls() {
    // --- MAIN LABORATORY ---
    // South wall (Z in [7.0, 7.24])
    this._addWallBox(-8.24, 8.24, 0, 3.8, 7.0, 7.24);
    // West wall (X in [-8.24, -8.0])
    this._addWallBox(-8.24, -8.0, 0, 3.8, -7.24, 7.0);
    // East wall (X in [8.0, 8.24])
    this._addWallBox(8.0, 8.24, 0, 3.8, -7.0, 7.0);

    // North wall of Main Lab & South wall of Control Room (Z in [-7.24, -7.0])
    this._addWallBox(-8.24, -1.5, 0, 3.8, -7.24, -7.0);
    // Lintel over Hallway doorway
    this._addWallBox(-1.5, 1.5, 2.85, 3.8, -7.24, -7.0, false);
    this._addWallBox(1.5, 3.3, 0, 3.8, -7.24, -7.0);
    // Observation Window section (X in [3.3, 6.9])
    this._addWallBox(3.3, 6.9, 0, 1.05, -7.24, -7.0, true);
    this._addWallBox(3.3, 6.9, 2.65, 3.8, -7.24, -7.0, false);
    // Continues past X=8 to enclose South wall of Control Room up to X=10.68
    this._addWallBox(6.9, 10.68, 0, 3.8, -7.24, -7.0);

    // --- CONNECTING HALLWAY & SHARED ROOM WALLS ---
    // East wall of Hallway / West wall of Control Room (X in [2.2, 2.44])
    this._addWallBox(2.2, 2.44, 0, 3.8, -10.4, -7.24);
    this._addWallBox(2.2, 2.44, 2.75, 3.8, -12.6, -10.4, false); // Control room doorway lintel
    this._addWallBox(2.2, 2.44, 0, 3.8, -15.74, -12.6);
    this._addWallBox(2.2, 2.44, 0, 3.4, -21.0, -15.74);

    // West wall of Hallway / East wall of Substation (X in [-2.44, -2.2])
    this._addWallBox(-2.44, -2.2, 0, 3.4, -14.2, -7.24);
    this._addWallBox(-2.44, -2.2, 2.75, 3.4, -16.4, -14.2, false); // Substation doorway lintel
    this._addWallBox(-2.44, -2.2, 0, 3.4, -21.0, -16.4);

    // --- CONTROL ROOM OUTER WALLS ---
    this._addWallBox(10.44, 10.68, 0, 3.8, -15.74, -7.24); // East wall
    this._addWallBox(2.44, 10.44, 0, 3.8, -15.74, -15.5); // North wall

    // --- ELECTRICAL SUBSTATION OUTER WALLS ---
    this._addWallBox(-6.44, -6.2, 0, 3.4, -17.74, -13.06); // West wall
    this._addWallBox(-6.2, -2.44, 0, 3.4, -17.74, -17.5);  // North wall
    this._addWallBox(-6.2, -2.44, 0, 3.4, -13.3, -13.06);  // South wall

    // --- EXIT AIRLOCK VESTIBULE ---
    // Step-out wing walls at Z = -21.0
    this._addWallBox(-3.04, -2.2, 0, 3.4, -21.24, -21.0);
    this._addWallBox(2.2, 3.04, 0, 3.4, -21.24, -21.0);
    // Side walls
    this._addWallBox(-3.04, -2.8, 0, 3.4, -24.84, -21.24);
    this._addWallBox(2.8, 3.04, 0, 3.4, -24.84, -21.24);
    // North end wall framing the bi-parting Exit Blast Door portal (opening X in [-1.35, 1.35])
    this._addWallBox(-2.8, -1.35, 0, 3.4, -24.84, -24.6);
    this._addWallBox(1.35, 2.8, 0, 3.4, -24.84, -24.6);
    this._addWallBox(-1.35, 1.35, 2.8, 3.4, -24.84, -24.6, false);

    // Structural vertical wall ribs/pilasters + brushed steel wainscoting dado rails
    const pilasterMat = new THREE.MeshStandardMaterial({
      color: 0x2c3038,
      metalness: 0.72,
      roughness: 0.42,
    });
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x8d703b,
      metalness: 0.82,
      roughness: 0.36,
    });
    const addPilaster = (x, z, h = 3.8) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.24, h, 0.24), pilasterMat);
      m.position.set(x, h * 0.5, z);
      m.castShadow = true;
      m.receiveShadow = true;
      m.userData.ignoreRaycast = true;
      m.raycast = () => {};
      this.group.add(m);
    };
    const addDadoRail = (x1, x2, z1, z2, y = 1.12) => {
      const w = Math.max(0.03, Math.abs(x2 - x1));
      const d = Math.max(0.03, Math.abs(z2 - z1));
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.045, d), railMat);
      rail.position.set((x1 + x2) * 0.5, y, (z1 + z2) * 0.5);
      rail.userData.ignoreRaycast = true;
      rail.raycast = () => {};
      this.group.add(rail);
    };

    [-7.88, 7.88].forEach((x) => {
      [-3.5, 0, 3.5].forEach((z) => addPilaster(x, z, 3.8));
    });
    [-2.08, 2.08].forEach((x) => {
      [-9.2, -13.4, -17.6, -20.6].forEach((z) => addPilaster(x, z, 3.4));
    });

    // Metallic dado wainscoting rails along Main Lab & Hallway perimeters
    addDadoRail(-7.98, -7.95, -6.95, 6.95);
    addDadoRail(7.95, 7.98, -6.95, 6.95);
    addDadoRail(-7.95, 7.95, 6.95, 6.98);
    addDadoRail(-2.18, -2.15, -20.9, -7.3);
    addDadoRail(2.15, 2.18, -20.9, -12.7);
  }

  /**
   * Constructs the short atmospheric extraction passage beyond the Sector E blast door.
   */
  _buildEscapePassage() {
    this._createFloorMesh(-1.9, 1.9, -34.2, -24.84);
    this._createCeilingMesh(-1.9, 1.9, -34.2, -24.84, 3.1);

    this._addWallBox(-2.14, -1.8, 0, 3.1, -34.2, -24.84);
    this._addWallBox(1.8, 2.14, 0, 3.1, -34.2, -24.84);

    // Framed open bunker exit at Z = -34.2 looking out onto the moonlit forest
    this._addWallBox(-2.14, -1.35, 0, 3.1, -34.44, -34.2);
    this._addWallBox(1.35, 2.14, 0, 3.1, -34.44, -34.2);
    this._addWallBox(-1.35, 1.35, 2.55, 3.1, -34.44, -34.2, false);

    // Concrete bunker retaining wing walls flanking the outdoor exit
    const bunkerMat = new THREE.MeshStandardMaterial({
      color: 0x2a272b,
      roughness: 0.86,
      metalness: 0.14,
    });
    [-3.7, 3.7].forEach((wx) => {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.3, 0.65), bunkerMat);
      wing.position.set(wx, 1.65, -34.42);
      wing.castShadow = true;
      wing.receiveShadow = true;
      this.group.add(wing);
    });
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.55, 0.72), bunkerMat);
    lintel.position.set(0, 2.86, -34.42);
    lintel.castShadow = true;
    this.group.add(lintel);

    // Recessed luminous floor guide strips along the exit tunnel
    [-0.92, 0.92].forEach((gx) => {
      const stripMat = new THREE.MeshStandardMaterial({
        color: 0x26201a,
        emissive: 0xa18449,
        emissiveIntensity: 0,
        roughness: 0.3,
      });
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.014, 8.6), stripMat);
      strip.position.set(gx, 0.007, -29.4);
      this.group.add(strip);
      this.passageGuideMats.push(stripMat);
    });

    // Overhead conduit pipes running toward the surface extraction gate
    const pipeMat = new THREE.MeshStandardMaterial({
      color: 0x2a1a22,
      metalness: 0.78,
      roughness: 0.35,
    });
    [-1.45, 1.45].forEach((px) => {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 9.2, 10), pipeMat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(px, 2.82, -29.5);
      this.group.add(pipe);
    });

    // Soft moonlight spill into the tunnel mouth without blinding corridor glare
    this.passagePortalMat = null;

    this.passageLight = new THREE.PointLight(0x88aee0, 0, 14, 1.4);
    this.passageLight.position.set(0, 1.85, -33.2);
    this.scene.add(this.passageLight);

    this.passageSpot = new THREE.SpotLight(0x98bde8, 0, 18, Math.PI / 3.2, 0.75, 1.35);
    this.passageSpot.position.set(0, 2.5, -34.6);
    this.passageSpot.target.position.set(0, 0.7, -26.0);
    this.scene.add(this.passageSpot, this.passageSpot.target);
  }

  /**
   * Computes center X of the winding woodland dirt path at any Z north of -34.2.
   */
  getForestPathX(z) {
    return this._getForestPathX(z);
  }

  /**
   * Returns world Y terrain height at (x, z) north of the bunker exit threshold.
   */
  getForestGroundHeight(x, z) {
    return this._forestGroundHeight(x, z);
  }

  _getForestPathX(z) {
    const d = Math.max(0, -35.8 - z);
    return Math.sin(d * 0.145) * Math.min(1, d / 5.5) * 2.35 + Math.sin(d * 0.055) * 0.75;
  }

  /**
   * Deterministic organic woodland terrain heightfield (seamlessly flat at bunker exit).
   */
  _forestGroundHeight(x, z) {
    const dNorth = Math.max(0, -35.4 - z);
    const apronBlend = THREE.MathUtils.clamp(dNorth / 3.8, 0, 1);

    const pathX = this._getForestPathX(z);
    const distFromPath = Math.abs(x - pathX);

    // Gently rolling side hills + organic woodland knolls
    const flankSlope = Math.max(0, Math.abs(x) - 4.4) * 0.14;
    const knolls =
      Math.sin(x * 0.18 + z * 0.14) * 0.42 +
      Math.cos(x * 0.34 - z * 0.25) * 0.2 +
      Math.sin(x * 0.62 + z * 0.51) * 0.07;

    // Slight depressed footpath rut bordered by soft mossy shoulders
    const pathBed = -0.11 * Math.exp(-(distFromPath * distFromPath) / 1.35);
    const shoulder = 0.14 * Math.exp(-Math.pow(distFromPath - 2.35, 2) / 1.1);

    return -0.02 + apronBlend * (flankSlope + knolls + pathBed + shoulder);
  }

  /**
   * Attaches GPU vertex wind sway anchored smoothly at local stem/root origin (y = 0).
   */
  _attachWindShader(mat, ampX = 0.055, ampZ = 0.036, speed = 1.45) {
    const windUniform = this._windUniform;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = windUniform;
      shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float windH = clamp(position.y * 0.78, 0.0, 1.0);
        #ifdef USE_INSTANCING
          float wPhase = instanceMatrix[3][0] * 0.53 + instanceMatrix[3][2] * 0.67;
        #else
          float wPhase = position.x * 0.55 + position.z * 0.71;
        #endif
        transformed.x += sin(uTime * ${speed.toFixed(2)} + wPhase) * ${ampX.toFixed(3)} * windH * windH;
        transformed.z += cos(uTime * ${(speed * 0.76).toFixed(2)} + wPhase * 1.31) * ${ampZ.toFixed(3)} * windH * windH;`
      );
    };
  }

  /**
   * Builds the upgraded Moonlit Forest outdoor clearing beyond the Sector E bunker exit:
   * - Uneven displaced woodland heightfield with blended winding dirt footpath
   * - Organic curved-trunk pines with structural woody limbs & alpha-cutout needle boughs
   * - Wild grass clusters, arching woodland fern rosettes, leafy shrubs, moss cushions, & fallen logs
   * - Detailed lunar mare & craters, twilight stars, drifting high clouds, ground mist, & GPU wind sway
   */
  _buildMoonlitForest() {
    const forestGroup = new THREE.Group();
    this.group.add(forestGroup);

    // 1. Displaced Woodland Terrain + Blended Winding Dirt Path
    const groundMaps = this.textures.getForestGroundMaps(24, 20);
    const terrainGeo = new THREE.PlaneGeometry(92, 76, 108, 90);
    terrainGeo.rotateX(-Math.PI / 2);
    const tPos = terrainGeo.getAttribute('position');
    const tCol = new Float32Array(tPos.count * 3);

    const colDuff = new THREE.Color(0x3a372f);
    const colMossFloor = new THREE.Color(0x2c422c);
    const colPath = new THREE.Color(0x7c7264);
    const colTmp = new THREE.Color();

    for (let i = 0; i < tPos.count; i++) {
      const vx = tPos.getX(i);
      const vz = tPos.getZ(i) - 72.0;
      const vy = this._forestGroundHeight(vx, vz);
      tPos.setXYZ(i, vx, vy, vz);

      const pathX = this._getForestPathX(vz);
      const pathDist = Math.abs(vx - pathX);
      const edgeNoise = Math.sin(vz * 0.85 + vx * 1.7) * 0.22;
      const pathMask = 1 - THREE.MathUtils.smoothstep(pathDist + edgeNoise, 0.75, 1.85);
      const mossPatch = THREE.MathUtils.clamp(0.5 + 0.5 * Math.sin(vx * 0.45 - vz * 0.35), 0, 1);

      colTmp.copy(colDuff).lerp(colMossFloor, mossPatch * 0.65);
      colTmp.lerp(colPath, pathMask);
      tCol[i * 3] = colTmp.r;
      tCol[i * 3 + 1] = colTmp.g;
      tCol[i * 3 + 2] = colTmp.b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(tCol, 3));
    terrainGeo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      map: groundMaps.map,
      bumpMap: groundMaps.bumpMap,
      bumpScale: 0.055,
      roughnessMap: groundMaps.roughnessMap,
      roughness: 0.93,
      metalness: 0.03,
      vertexColors: true,
    });
    const terrain = new THREE.Mesh(terrainGeo, terrainMat);
    terrain.receiveShadow = true;
    forestGroup.add(terrain);

    // 2. Night Sky Dome, Multi-Tint Stars, Drifting Clouds & Detailed Moon
    const skyMat = new THREE.MeshBasicMaterial({
      color: 0x0b1526,
      side: THREE.BackSide,
      fog: false,
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(130, 28, 18), skyMat);
    skyDome.position.set(0, 0, -54);
    skyDome.raycast = () => {};
    forestGroup.add(skyDome);

    const starCount = 460;
    const starPos = new Float32Array(starCount * 3);
    const starCol = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const s1 = Math.sin(i * 12.9898) * 43758.5453;
      const r1 = s1 - Math.floor(s1);
      const s2 = Math.sin(i * 78.233 + 1.7) * 43758.5453;
      const r2 = s2 - Math.floor(s2);
      const theta = r1 * Math.PI * 2;
      const phi = (0.04 + r2 * 0.94) * Math.PI * 0.44;
      const rad = 116;
      starPos[i * 3] = Math.cos(theta) * Math.cos(phi) * rad;
      starPos[i * 3 + 1] = Math.max(5.5, Math.sin(phi) * rad);
      starPos[i * 3 + 2] = -54 + Math.sin(theta) * Math.cos(phi) * rad;

      const tint = 0.72 + (i % 6) * 0.046;
      starCol[i * 3] = tint * (i % 5 === 0 ? 1.0 : 0.88);
      starCol[i * 3 + 1] = tint * 0.93;
      starCol[i * 3 + 2] = tint;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
    const stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({
        size: 0.44,
        vertexColors: true,
        transparent: true,
        opacity: 0.92,
        fog: false,
        depthWrite: false,
      })
    );
    stars.raycast = () => {};
    forestGroup.add(stars);

    // Textured Full Moon with Maria Basalt Seas & Impact Craters
    const moonTex = this.textures.getMoonSurfaceTexture();
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(3.85, 32, 24),
      new THREE.MeshStandardMaterial({
        map: moonTex,
        emissiveMap: moonTex,
        emissive: 0xc2d4ee,
        emissiveIntensity: 0.82,
        roughness: 0.92,
        metalness: 0.02,
        fog: false,
      })
    );
    moon.position.set(-10.5, 22.0, -88);
    moon.rotation.y = -Math.PI * 0.5;
    moon.raycast = () => {};
    forestGroup.add(moon);

    const haloSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.textures.getParticleSpriteTexture(),
        color: 0x9ec0ee,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      })
    );
    haloSprite.position.copy(moon.position);
    haloSprite.scale.set(24, 24, 1);
    haloSprite.raycast = () => {};
    forestGroup.add(haloSprite);

    // Subtle Drifting High-Altitude Cloud Wisps
    const cloudTex = this.textures.getCloudLayerTexture();
    this._cloudLayers = [];
    const cloudSpecs = [
      [-18, 25, -80, 48, 22, 0.34, 0.28],
      [14, 27, -84, 52, 24, 0.28, 0.22],
      [-4, 22, -74, 42, 18, 0.26, 0.36],
      [26, 24, -76, 44, 20, 0.24, 0.19],
    ];
    for (const [cx, cy, cz, cw, ch, op, spd] of cloudSpecs) {
      const cMat = new THREE.MeshBasicMaterial({
        map: cloudTex,
        transparent: true,
        opacity: op,
        depthWrite: false,
        fog: false,
        side: THREE.DoubleSide,
      });
      const cMesh = new THREE.Mesh(new THREE.PlaneGeometry(cw, ch), cMat);
      cMesh.position.set(cx, cy, cz);
      cMesh.rotation.x = Math.PI * 0.28;
      cMesh.raycast = () => {};
      forestGroup.add(cMesh);
      this._cloudLayers.push({ mesh: cMesh, baseX: cx, speed: spd });
    }

    // 3. Moonlight Directional Shadow Caster & Clearing Illumination
    this._moonLight = new THREE.DirectionalLight(0xc2dafe, 2.55);
    this._moonLight.position.set(-12, 22, -78);
    this._moonLight.target.position.set(0, 0, -48);
    this._moonLight.castShadow = true;
    this._moonLight.shadow.mapSize.set(1024, 1024);
    this._moonLight.shadow.radius = 2.6;
    this._moonLight.shadow.camera.near = 6;
    this._moonLight.shadow.camera.far = 85;
    this._moonLight.shadow.camera.left = -30;
    this._moonLight.shadow.camera.right = 30;
    this._moonLight.shadow.camera.top = 28;
    this._moonLight.shadow.camera.bottom = -22;
    this._moonLight.shadow.bias = -0.0007;
    this.scene.add(this._moonLight, this._moonLight.target);

    const clearingFill = new THREE.PointLight(0xa2c6f4, 40, 74, 1.05);
    clearingFill.position.set(0, 10.5, -49);
    this.scene.add(clearingFill);

    const forestRim = new THREE.PointLight(0x88b4ea, 26, 58, 1.1);
    forestRim.position.set(-4.5, 6.2, -62);
    this.scene.add(forestRim);

    // 4. Organic Multi-Branch Pine Trees (ZERO Stacked Cones!)
    const barkMaps = this.textures.getBarkMaps(1, 3);
    const trunkMat = new THREE.MeshStandardMaterial({
      map: barkMaps.map,
      bumpMap: barkMaps.bumpMap,
      bumpScale: 0.055,
      roughness: 0.92,
      metalness: 0.04,
      color: 0xc2b2a4,
    });

    // Organic bent, root-flared curved trunk geometry
    const trunkGeo = new THREE.CylinderGeometry(0.085, 0.34, 8.8, 9, 10);
    trunkGeo.translate(0, 4.4, 0);
    const tAttr = trunkGeo.getAttribute('position');
    for (let i = 0; i < tAttr.count; i++) {
      const vx = tAttr.getX(i);
      const vy = tAttr.getY(i);
      const vz = tAttr.getZ(i);
      const hRatio = vy / 8.8;
      const rootFlare = vy < 0.85 ? 1 + (1 - vy / 0.85) * 0.45 : 1.0;
      const bendX = Math.sin(hRatio * Math.PI * 1.1) * 0.22;
      const bendZ = Math.cos(hRatio * Math.PI * 0.9) * 0.14 - 0.14;
      tAttr.setXYZ(i, vx * rootFlare + bendX, vy, vz * rootFlare + bendZ);
    }
    trunkGeo.computeVertexNormals();

    const treeCoords = [
      [-5.4, -37.2, 1.05], [5.2, -37.8, 0.96],
      [-7.9, -40.8, 1.16], [7.3, -40.6, 1.12],
      [-4.9, -44.2, 0.94], [5.4, -44.6, 1.08],
      [-9.8, -46.8, 1.24], [9.9, -46.0, 1.16],
      [-6.5, -49.5, 1.14], [6.8, -50.2, 1.2],
      [-12.6, -41.5, 1.28], [13.2, -42.0, 1.22],
      [-14.0, -51.0, 1.34], [12.9, -52.5, 1.28],
      [-4.8, -54.0, 1.08], [6.2, -55.0, 1.15],
      [-8.8, -56.5, 1.35], [9.1, -57.2, 1.3],
      [-3.1, -60.2, 1.24], [5.8, -60.8, 1.18],
      [-6.8, -62.5, 1.38], [8.2, -63.0, 1.4],
      [-11.8, -62.0, 1.3], [11.6, -61.5, 1.36],
      [-16.8, -57.0, 1.44], [16.8, -58.0, 1.4],
      [-15.5, -66.0, 1.46], [15.9, -66.5, 1.44],
      [-4.6, -67.5, 1.36], [5.1, -68.0, 1.34],
      [-0.4, -70.5, 1.48], [-9.2, -71.5, 1.5],
      [9.6, -71.0, 1.46], [-13.4, -75.0, 1.54],
      [13.6, -74.5, 1.48], [-2.8, -75.8, 1.42],
      [-19.0, -47.0, 1.38], [19.0, -48.5, 1.36],
    ];

    // Structural woody branch limbs (InstancedMesh)
    const limbGeo = new THREE.CylinderGeometry(0.018, 0.065, 1.85, 6);
    limbGeo.translate(0, 0.925, 0);
    limbGeo.rotateX(Math.PI * 0.42); // Angled outward & slightly drooping
    const maxLimbs = treeCoords.length * 10;
    const limbInst = new THREE.InstancedMesh(limbGeo, trunkMat, maxLimbs);
    limbInst.castShadow = true;
    limbInst.receiveShadow = true;

    // Alpha-tested feathery pine needle bough cards (InstancedMesh + GPU Wind Sway)
    const pineTex = this.textures.getPineBranchTexture();
    const boughGeo = new THREE.PlaneGeometry(2.55, 2.35);
    boughGeo.translate(0, 1.175, 0);
    const boughMat = new THREE.MeshStandardMaterial({
      map: pineTex,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.85,
      metalness: 0.02,
    });
    this._attachWindShader(boughMat, 0.065, 0.042, 1.3);

    const boughEntries = [];
    const limbDummy = new THREE.Object3D();
    let limbIdx = 0;

    treeCoords.forEach(([tx, tz, sc], idx) => {
      const ty = this._forestGroundHeight(tx, tz) - 0.14;
      const yaw = (idx * 1.618) % (Math.PI * 2);

      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.set(tx, ty, tz);
      trunk.scale.set(sc * (0.94 + (idx % 3) * 0.06), sc, sc);
      trunk.rotation.set(((idx % 5) - 2) * 0.018, yaw, (((idx * 3) % 5) - 2) * 0.018);
      trunk.castShadow = true;
      trunk.receiveShadow = true;
      forestGroup.add(trunk);

      // Irregular structural limbs & lower deadwood stubs along trunk
      for (let l = 0; l < 10; l++) {
        const heightFrac = 0.25 + (l / 9) * 0.65;
        const limbAngle = yaw + l * 2.399 + (idx % 4) * 0.35;
        const limbScale = sc * (1.15 - heightFrac * 0.72);
        limbDummy.position.set(
          tx + Math.sin(heightFrac * Math.PI) * 0.14 * sc,
          ty + heightFrac * 8.6 * sc,
          tz
        );
        limbDummy.rotation.set(0.18 + (l % 3) * 0.09, limbAngle, 0);
        limbDummy.scale.set(limbScale, limbScale, limbScale);
        limbDummy.updateMatrix();
        limbInst.setMatrixAt(limbIdx++, limbDummy.matrix);
      }

      // Layered irregular radiating pine needle bough clusters (natural lower droop -> upper crown taper)
      const tiers = 6;
      for (let tier = 0; tier < tiers; tier++) {
        const tf = tier / (tiers - 1);
        const tierH = ty + (2.5 + tf * 5.6) * sc;
        const sprayCount = tier === tiers - 1 ? 3 : 4 + ((tier + idx) % 2);
        const radiusScale = (1.22 - tf * 0.78) * sc;

        for (let b = 0; b < sprayCount; b++) {
          const bAngle = yaw + tier * 0.95 + (b / sprayCount) * Math.PI * 2 + Math.sin(idx + b) * 0.28;
          // Lower limbs droop naturally past horizontal (~104 deg), crown tips reach upward (~44 deg)
          const droopPitch = (1.82 - tf * 1.05) + (b % 3) * 0.08;
          const cardScale = radiusScale * (0.9 + ((b + tier) % 3) * 0.14);
          const bx = tx + Math.sin(bAngle) * 0.18 * sc;
          const by = tierH + ((b % 2) - 0.5) * 0.24 * sc;
          const bz = tz + Math.cos(bAngle) * 0.18 * sc;

          boughEntries.push({
            x: bx,
            y: by,
            z: bz,
            pitch: droopPitch,
            yaw: bAngle,
            roll: ((b % 3) - 1) * 0.24,
            scale: cardScale,
            tint: idx + tier + b,
          });
          // Crossed side-angled companion bough for true 3D conifer foliage depth from all camera angles
          if (tier < tiers - 1) {
            boughEntries.push({
              x: bx,
              y: by + 0.06 * sc,
              z: bz,
              pitch: droopPitch - 0.12,
              yaw: bAngle + 0.22,
              roll: 0.78 + ((b % 2) * 0.25),
              scale: cardScale * 0.88,
              tint: idx + tier + b + 1,
            });
          }
        }
      }
    });

    limbInst.count = limbIdx;
    limbInst.instanceMatrix.needsUpdate = true;
    forestGroup.add(limbInst);

    const boughInst = new THREE.InstancedMesh(boughGeo, boughMat, boughEntries.length);
    boughInst.castShadow = true;
    boughInst.receiveShadow = true;
    boughInst.raycast = () => {};
    const bDummy = new THREE.Object3D();
    const pineTints = [new THREE.Color(0x9ec4a8), new THREE.Color(0x88b496), new THREE.Color(0xb2d2b8)];

    boughEntries.forEach((be, i) => {
      bDummy.position.set(be.x, be.y, be.z);
      bDummy.rotation.set(0, be.yaw, 0);
      bDummy.rotateX(be.pitch);
      bDummy.rotateZ(be.roll);
      bDummy.scale.setScalar(be.scale);
      bDummy.updateMatrix();
      boughInst.setMatrixAt(i, bDummy.matrix);
      boughInst.setColorAt(i, pineTints[be.tint % pineTints.length]);
    });
    boughInst.instanceMatrix.needsUpdate = true;
    if (boughInst.instanceColor) boughInst.instanceColor.needsUpdate = true;
    forestGroup.add(boughInst);

    // 5. Wild Grass Clusters (Crossed Alpha-Cutout Clumps — Zero Spikes!)
    const grassClusterCount = 540;
    const grassTex = this.textures.getGrassClusterTexture();
    const grassGeo = new THREE.PlaneGeometry(0.68, 0.58);
    grassGeo.translate(0, 0.29, 0);
    const grassMat = new THREE.MeshStandardMaterial({
      map: grassTex,
      alphaTest: 0.34,
      side: THREE.DoubleSide,
      roughness: 0.88,
      metalness: 0.02,
    });
    this._attachWindShader(grassMat, 0.055, 0.04, 1.85);

    const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, grassClusterCount * 2);
    grassMesh.raycast = () => {};
    const gDummy = new THREE.Object3D();
    const grassTints = [new THREE.Color(0xaac89c), new THREE.Color(0x8db286), new THREE.Color(0xc2cf98)];
    let gIdx = 0;

    for (let i = 0; i < grassClusterCount; i++) {
      const s1 = Math.sin(i * 19.37 + 0.5) * 43758.5453;
      const r1 = s1 - Math.floor(s1);
      const s2 = Math.sin(i * 47.91 + 2.1) * 43758.5453;
      const r2 = s2 - Math.floor(s2);
      const rawX = (r1 - 0.5) * 34;
      const gz = -35.6 - r2 * 32;
      const pathX = this._getForestPathX(gz);
      // Keep dirt trail bed clear while clustering naturally along both trail banks
      const distP = rawX - pathX;
      const gx = Math.abs(distP) < 1.25 ? pathX + (distP >= 0 ? 1.35 : -1.35) + (r1 - 0.5) * 0.45 : rawX;
      const gy = this._forestGroundHeight(gx, gz) - 0.03;
      const sc = 0.72 + (i % 6) * 0.14;
      const yaw = r2 * Math.PI * 2;
      const col = grassTints[i % grassTints.length];

      for (let cross = 0; cross < 2; cross++) {
        gDummy.position.set(gx, gy, gz);
        gDummy.rotation.set((r1 - 0.5) * 0.14, yaw + cross * (Math.PI * 0.5), (r2 - 0.5) * 0.12);
        gDummy.scale.set(sc, sc * (0.9 + cross * 0.12), sc);
        gDummy.updateMatrix();
        grassMesh.setMatrixAt(gIdx, gDummy.matrix);
        grassMesh.setColorAt(gIdx, col);
        gIdx++;
      }
    }
    grassMesh.instanceMatrix.needsUpdate = true;
    if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
    forestGroup.add(grassMesh);

    // 6. Woodland Fern Rosettes (5 arching serrated fronds per cluster)
    const fernTex = this.textures.getFernFrondTexture();
    const fernGeo = new THREE.PlaneGeometry(0.58, 0.92);
    fernGeo.translate(0, 0.46, 0);
    const fernMat = new THREE.MeshStandardMaterial({
      map: fernTex,
      alphaTest: 0.34,
      side: THREE.DoubleSide,
      roughness: 0.84,
      metalness: 0.02,
    });
    this._attachWindShader(fernMat, 0.06, 0.045, 1.6);

    const fernClusters = 44;
    const frondsPerFern = 5;
    const fernMesh = new THREE.InstancedMesh(fernGeo, fernMat, fernClusters * frondsPerFern);
    fernMesh.castShadow = true;
    fernMesh.raycast = () => {};
    let fIdx = 0;

    for (let c = 0; c < fernClusters; c++) {
      const s1 = Math.sin(c * 29.17 + 0.7) * 43758.5453;
      const r1 = s1 - Math.floor(s1);
      const s2 = Math.sin(c * 59.83 + 1.3) * 43758.5453;
      const r2 = s2 - Math.floor(s2);
      const gz = -36.5 - r2 * 28;
      const pathX = this._getForestPathX(gz);
      const side = c % 2 === 0 ? 1 : -1;
      const gx = pathX + side * (1.8 + r1 * 8.5);
      const gy = this._forestGroundHeight(gx, gz) - 0.04;
      const fScale = 0.85 + (c % 4) * 0.16;

      for (let f = 0; f < frondsPerFern; f++) {
        const ang = (f / frondsPerFern) * Math.PI * 2 + r1 * 1.4;
        gDummy.position.set(gx, gy, gz);
        gDummy.rotation.set(0, ang, 0);
        gDummy.rotateX(0.62 + (f % 2) * 0.18);
        gDummy.scale.setScalar(fScale);
        gDummy.updateMatrix();
        fernMesh.setMatrixAt(fIdx++, gDummy.matrix);
      }
    }
    fernMesh.instanceMatrix.needsUpdate = true;
    forestGroup.add(fernMesh);

    // 7. Woodland Bushes / Leafy Undergrowth Thickets
    const shrubTex = this.textures.getShrubBranchTexture();
    const shrubGeo = new THREE.PlaneGeometry(1.35, 1.15);
    shrubGeo.translate(0, 0.56, 0);
    const shrubMat = new THREE.MeshStandardMaterial({
      map: shrubTex,
      alphaTest: 0.34,
      side: THREE.DoubleSide,
      roughness: 0.88,
      metalness: 0.02,
    });
    this._attachWindShader(shrubMat, 0.045, 0.032, 1.4);

    const shrubCount = 34;
    const shrubMesh = new THREE.InstancedMesh(shrubGeo, shrubMat, shrubCount * 3);
    shrubMesh.castShadow = true;
    shrubMesh.receiveShadow = true;
    shrubMesh.raycast = () => {};
    let sIdx = 0;
    for (let i = 0; i < shrubCount; i++) {
      const s1 = Math.sin(i * 41.29 + 0.9) * 43758.5453;
      const r1 = s1 - Math.floor(s1);
      const s2 = Math.sin(i * 73.11 + 2.5) * 43758.5453;
      const r2 = s2 - Math.floor(s2);
      const gz = -36.8 - r2 * 28;
      const pathX = this._getForestPathX(gz);
      const side = i % 2 === 0 ? -1 : 1;
      const gx = pathX + side * (2.4 + r1 * 9.5);
      const gy = this._forestGroundHeight(gx, gz) - 0.05;
      const sc = 0.78 + (i % 5) * 0.14;
      for (let p = 0; p < 3; p++) {
        gDummy.position.set(gx, gy, gz);
        gDummy.rotation.set(0.14, r1 * Math.PI + p * (Math.PI / 3), 0);
        gDummy.scale.setScalar(sc);
        gDummy.updateMatrix();
        shrubMesh.setMatrixAt(sIdx++, gDummy.matrix);
      }
    }
    shrubMesh.instanceMatrix.needsUpdate = true;
    forestGroup.add(shrubMesh);

    // 8. Granite Boulders, Path Edge Stones, Moss Cushions & Fallen Mossy Branches
    const rockMaps = this.textures.getRockMaps(2, 2);
    const boulderMat = new THREE.MeshStandardMaterial({
      map: rockMaps.map,
      bumpMap: rockMaps.bumpMap,
      bumpScale: 0.06,
      roughness: 0.88,
      metalness: 0.06,
      color: 0x9aa4b2,
    });
    const boulderGeo = new THREE.IcosahedronGeometry(0.78, 2);
    const bAttr = boulderGeo.getAttribute('position');
    for (let i = 0; i < bAttr.count; i++) {
      const vx = bAttr.getX(i);
      const vy = bAttr.getY(i);
      const vz = bAttr.getZ(i);
      const disp = 0.84 + 0.24 * Math.sin(vx * 4.8 + vy * 3.9 + vz * 4.2);
      bAttr.setXYZ(i, vx * disp, vy * disp * 0.72, vz * disp);
    }
    boulderGeo.computeVertexNormals();

    const boulderPlacements = [
      [-3.3, -36.5, 1.1], [3.4, -37.0, 0.95],
      [-2.9, -41.9, 0.85], [3.6, -43.2, 1.25],
      [-5.6, -45.6, 1.38], [5.8, -47.4, 1.08],
      [-4.1, -51.6, 1.2], [4.2, -52.4, 0.92],
      [-7.4, -39.2, 1.48], [7.8, -39.6, 1.32],
      [-1.1, -55.8, 0.76], [2.9, -58.4, 1.15],
    ];
    boulderPlacements.forEach(([bx, bz, bs], idx) => {
      const rock = new THREE.Mesh(boulderGeo, boulderMat);
      const gy = this._forestGroundHeight(bx, bz);
      rock.position.set(bx, gy + 0.16 * bs, bz);
      rock.scale.set(bs, bs * 0.78, bs * 1.12);
      rock.rotation.set(0.1 * idx, idx * 0.9, 0.08);
      rock.castShadow = true;
      rock.receiveShadow = true;
      forestGroup.add(rock);
    });

    // Trailside cobblestones framing the winding dirt path
    const cobbleCount = 68;
    const cobbleMesh = new THREE.InstancedMesh(boulderGeo, boulderMat, cobbleCount);
    cobbleMesh.receiveShadow = true;
    cobbleMesh.castShadow = true;
    cobbleMesh.raycast = () => {};
    for (let i = 0; i < cobbleCount; i++) {
      const gz = -36.0 - (i / cobbleCount) * 28.0;
      const side = i % 2 === 0 ? -1 : 1;
      const gx = this._getForestPathX(gz) + side * (1.28 + ((i * 7) % 5) * 0.16);
      const gy = this._forestGroundHeight(gx, gz);
      const cs = 0.14 + (i % 4) * 0.055;
      gDummy.position.set(gx, gy + cs * 0.15, gz);
      gDummy.rotation.set(i * 0.4, i * 1.1, i * 0.3);
      gDummy.scale.set(cs * 1.25, cs * 0.65, cs);
      gDummy.updateMatrix();
      cobbleMesh.setMatrixAt(i, gDummy.matrix);
    }
    cobbleMesh.instanceMatrix.needsUpdate = true;
    forestGroup.add(cobbleMesh);

    // Velvety Moss Cushions around stones & damp tree roots
    const mossMaps = this.textures.getMossMaps(2, 2);
    const mossMat = new THREE.MeshStandardMaterial({
      map: mossMaps.map,
      bumpMap: mossMaps.bumpMap,
      bumpScale: 0.045,
      roughness: 0.96,
      metalness: 0.01,
      color: 0xa4c89a,
    });
    const mossGeo = new THREE.SphereGeometry(0.55, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.48);
    const mossCount = 30;
    const mossMesh = new THREE.InstancedMesh(mossGeo, mossMat, mossCount);
    mossMesh.receiveShadow = true;
    mossMesh.raycast = () => {};
    for (let i = 0; i < mossCount; i++) {
      const gz = -36.4 - (i / mossCount) * 27.0;
      const side = i % 2 === 0 ? 1 : -1;
      const gx = this._getForestPathX(gz) + side * (1.7 + (i % 5) * 1.1);
      const gy = this._forestGroundHeight(gx, gz);
      const ms = 0.65 + (i % 4) * 0.28;
      gDummy.position.set(gx, gy - 0.04, gz);
      gDummy.rotation.set(0, i * 0.85, 0);
      gDummy.scale.set(ms * 1.3, ms * 0.34, ms);
      gDummy.updateMatrix();
      mossMesh.setMatrixAt(i, gDummy.matrix);
    }
    mossMesh.instanceMatrix.needsUpdate = true;
    forestGroup.add(mossMesh);

    // Fallen Branches & Mossy Logs resting naturally on the terrain
    const logSpecs = [
      [-3.6, -39.8, 0.55, 3.2, 0.14],
      [4.2, -45.2, -0.7, 3.6, 0.16],
      [-4.9, -49.2, 0.35, 2.9, 0.13],
      [3.9, -53.8, 0.92, 3.4, 0.15],
      [-6.2, -43.5, -0.45, 2.5, 0.11],
      [5.5, -40.8, 0.85, 2.4, 0.1],
      [-2.8, -58.0, -0.35, 3.5, 0.15],
    ];
    for (const [lx, lz, lRot, lLen, lRad] of logSpecs) {
      const logGroup = new THREE.Group();
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-lLen * 0.5, 0, 0),
        new THREE.Vector3(-lLen * 0.15, 0.06, 0.12),
        new THREE.Vector3(lLen * 0.25, 0.02, -0.09),
        new THREE.Vector3(lLen * 0.5, 0.04, 0.06),
      ]);
      const logMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, lRad, 8, false), trunkMat);
      logMesh.castShadow = true;
      logMesh.receiveShadow = true;
      logGroup.add(logMesh);

      // Broken side branch stub + moss cap on top of fallen log
      const stub = new THREE.Mesh(
        new THREE.CylinderGeometry(lRad * 0.28, lRad * 0.5, lLen * 0.32, 6),
        trunkMat
      );
      stub.position.set(lLen * 0.12, lRad * 0.9, 0.18);
      stub.rotation.set(0.75, 0.3, -0.45);
      stub.castShadow = true;
      logGroup.add(stub);

      const mossCap = new THREE.Mesh(
        new THREE.BoxGeometry(lLen * 0.45, lRad * 0.45, lRad * 1.15),
        mossMat
      );
      mossCap.position.set(-lLen * 0.06, lRad * 0.92, 0.04);
      logGroup.add(mossCap);

      const gy = this._forestGroundHeight(lx, lz);
      logGroup.position.set(lx, gy + lRad * 0.72, lz);
      logGroup.rotation.y = lRot;
      forestGroup.add(logGroup);
    }

    // 9. Ground-Level Drifting Moonlit Mist & Glowing Fireflies
    const mistTex = this.textures.getParticleSpriteTexture();
    this._mistLayers = [];
    for (let i = 0; i < 12; i++) {
      const mx = ((i % 4) - 1.5) * 6.5 + Math.sin(i * 2.1) * 1.5;
      const mz = -37.5 - Math.floor(i / 4) * 9.5 - (i % 2) * 3.0;
      const my = this._forestGroundHeight(mx, mz) + 0.45 + (i % 3) * 0.2;
      const mMat = new THREE.MeshBasicMaterial({
        map: mistTex,
        color: 0xa4c4ea,
        transparent: true,
        opacity: 0.085,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mist = new THREE.Mesh(new THREE.PlaneGeometry(13.5, 13.5), mMat);
      mist.position.set(mx, my, mz);
      mist.rotation.x = -Math.PI * 0.46;
      mist.raycast = () => {};
      forestGroup.add(mist);
      this._mistLayers.push({ mesh: mist, baseX: mx, baseZ: mz, phase: i * 1.1 });
    }

    const fireflyCount = 85;
    const ffPos = new Float32Array(fireflyCount * 3);
    this._fireflySeeds = [];
    for (let i = 0; i < fireflyCount; i++) {
      const s1 = Math.sin(i * 31.13 + 0.3) * 43758.5453;
      const r1 = s1 - Math.floor(s1);
      const s2 = Math.sin(i * 63.71 + 1.9) * 43758.5453;
      const r2 = s2 - Math.floor(s2);
      const bx = (r1 - 0.5) * 26;
      const bz = -35.8 - r2 * 29;
      const by = this._forestGroundHeight(bx, bz) + 0.55 + ((i * 0.37) % 2.8);
      ffPos[i * 3] = bx;
      ffPos[i * 3 + 1] = by;
      ffPos[i * 3 + 2] = bz;
      this._fireflySeeds.push({ bx, by, bz, phase: i * 0.85, speed: 0.45 + (i % 4) * 0.12 });
    }
    const ffGeo = new THREE.BufferGeometry();
    ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
    const ffMat = new THREE.PointsMaterial({
      color: 0xd8f08a,
      map: mistTex,
      size: 0.15,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this._fireflies = new THREE.Points(ffGeo, ffMat);
    this._fireflies.raycast = () => {};
    forestGroup.add(this._fireflies);
  }

  /**
   * Builds the armored glass observation window between Main Lab and Control Room.
   */
  _buildObservationWindow() {
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x192029,
      metalness: 0.8,
      roughness: 0.35,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xd9cec6,
      metalness: 0.05,
      roughness: 0.08,
      transparent: true,
      opacity: 0.22,
      reflectivity: 0.9,
      depthWrite: false,
    });

    const glass = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.56, 0.04), glassMat);
    glass.position.set(5.1, 1.85, -7.12);
    this.group.add(glass);

    // Steel window sill & vertical mullions
    const sill = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.08, 0.32), frameMat);
    sill.position.set(5.1, 1.07, -7.12);
    this.group.add(sill);

    [3.35, 4.5, 5.7, 6.85].forEach((mx) => {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.62, 0.28), frameMat);
      mullion.position.set(mx, 1.85, -7.12);
      mullion.castShadow = true;
      this.group.add(mullion);
    });
  }

  /**
   * Adds heavy metallic bulkhead doorframes and illuminated sector signs over doorways.
   */
  _buildDoorFrames() {
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x24161c,
      metalness: 0.76,
      roughness: 0.4,
    });

    const addFrame = (cx, cz, width, height, rotY = 0) => {
      const fg = new THREE.Group();
      const postL = new THREE.Mesh(new THREE.BoxGeometry(0.16, height, 0.34), frameMat);
      postL.position.set(-width * 0.5, height * 0.5, 0);
      const postR = new THREE.Mesh(new THREE.BoxGeometry(0.16, height, 0.34), frameMat);
      postR.position.set(width * 0.5, height * 0.5, 0);
      const top = new THREE.Mesh(new THREE.BoxGeometry(width + 0.16, 0.16, 0.34), frameMat);
      top.position.set(0, height, 0);
      fg.add(postL, postR, top);
      fg.position.set(cx, 0, cz);
      fg.rotation.y = rotY;
      this.group.add(fg);
    };

    // Main Lab -> Hallway frame
    addFrame(0, -7.12, 3.0, 2.85, 0);
    // Hallway -> Control Room frame
    addFrame(2.32, -11.5, 2.2, 2.75, Math.PI / 2);
    // Hallway -> Substation frame
    addFrame(-2.32, -15.3, 2.2, 2.75, Math.PI / 2);

    // Illuminated Sector Signage Plaques
    const addSign = (x, y, z, rotY, title, sub, color) => {
      const tex = this.textures.getSignTexture(title, sub, color);
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(1.5, 0.46),
        new THREE.MeshStandardMaterial({
          map: tex,
          emissiveMap: tex,
          emissive: 0xffffff,
          emissiveIntensity: 0.75,
          roughness: 0.3,
        })
      );
      sign.position.set(x, y, z);
      sign.rotation.y = rotY;
      this.group.add(sign);
    };

    addSign(0, 3.22, -6.97, 0, 'SECTOR B // CORRIDOR', 'MAIN HALLWAY & EXIT', '#A18449');
    addSign(2.17, 3.05, -11.5, -Math.PI / 2, 'CONTROL ROOM', 'TELEMETRY & OVERRIDE', '#A18449');
    addSign(-2.17, 3.05, -15.3, Math.PI / 2, 'SUBSTATION 04', 'HIGH VOLTAGE // OFFLINE', '#ff5766');
  }

  /**
   * Constructs recessed ceiling light fixtures, emergency red beacons, and WebGL lights.
   */
  _buildLighting() {
    // Balanced warm-burgundy hemisphere light so dark surfaces & PBR micro-detail read crisply
    this.hemiLight = new THREE.HemisphereLight(0xd4beaa, 0x26121b, 1.05);
    this.scene.add(this.hemiLight);

    // --- 1. Main Lab Hero SpotLight (Shadow-casting) ---
    const labSpot = new THREE.SpotLight(0xf8efe0, 74, 24, Math.PI / 2.3, 0.58, 1.3);
    labSpot.position.set(0, 3.65, -0.5);
    labSpot.target.position.set(0, 0, -0.5);
    labSpot.castShadow = true;
    labSpot.shadow.mapSize.set(1024, 1024);
    labSpot.shadow.camera.near = 0.5;
    labSpot.shadow.camera.far = 16;
    labSpot.shadow.bias = -0.0005;
    labSpot.shadow.normalBias = 0.02;
    this.scene.add(labSpot, labSpot.target);
    this.facilityLights.push({ light: labSpot, base: 74, restored: 102 });

    // Signal Chamber warm wine-gold core glow (non-shadow)
    const coreLight = new THREE.PointLight(0xc87850, 18, 14, 1.35);
    coreLight.position.set(0, 1.55, -0.5);
    this.scene.add(coreLight);
    this.facilityLights.push({ light: coreLight, base: 18, restored: 28 });

    // Main Lab wing fill lights (non-shadow, warm-neutral so clues & textures remain crisp)
    const westBenchLight = new THREE.PointLight(0xf5eadc, 22, 15, 1.35);
    westBenchLight.position.set(-4.8, 3.2, 0.2);
    this.scene.add(westBenchLight);
    this.facilityLights.push({ light: westBenchLight, base: 22, restored: 32 });

    const eastDeskLight = new THREE.PointLight(0xf5eadc, 22, 15, 1.35);
    eastDeskLight.position.set(4.8, 3.2, 0.2);
    this.scene.add(eastDeskLight);
    this.facilityLights.push({ light: eastDeskLight, base: 22, restored: 32 });

    // --- 2. Control Room Overhead SpotLight (Shadow-casting) ---
    const ctrlSpot = new THREE.SpotLight(0xf4e8d8, 66, 18, Math.PI / 2.3, 0.6, 1.3);
    ctrlSpot.position.set(6.2, 3.65, -11.2);
    ctrlSpot.target.position.set(6.2, 0, -11.2);
    ctrlSpot.castShadow = true;
    ctrlSpot.shadow.mapSize.set(1024, 1024);
    ctrlSpot.shadow.bias = -0.0005;
    ctrlSpot.shadow.normalBias = 0.02;
    this.scene.add(ctrlSpot, ctrlSpot.target);
    this.facilityLights.push({ light: ctrlSpot, base: 66, restored: 94 });

    // Warm/red server console glow in Control Room (visible through Main Lab window!)
    const ctrlAccent = new THREE.PointLight(0xff4e45, 11, 12, 1.45);
    ctrlAccent.position.set(8.6, 2.2, -12.6);
    this.scene.add(ctrlAccent);

    // Subtle Hallway & Substation architectural bounce fill lights (brighten cleanly on power restoration)
    const hallNorthFill = new THREE.PointLight(0xe4eaf2, 14, 15, 1.45);
    hallNorthFill.position.set(0, 3.05, -18.5);
    this.scene.add(hallNorthFill);
    this.facilityLights.push({ light: hallNorthFill, base: 14, restored: 25 });

    const subFill = new THREE.PointLight(0xdce5f0, 12, 12, 1.45);
    subFill.position.set(-4.3, 3.05, -15.3);
    this.scene.add(subFill);
    this.facilityLights.push({ light: subFill, base: 12, restored: 24 });

    // --- 3. Exit Vestibule SpotLight (Shadow-casting) ---
    const exitSpot = new THREE.SpotLight(0xff5260, 42, 15, Math.PI / 2.6, 0.65, 1.4);
    exitSpot.position.set(0, 3.2, -21.8);
    exitSpot.target.position.set(0, 1.0, -24.5);
    exitSpot.castShadow = true;
    exitSpot.shadow.mapSize.set(512, 512);
    exitSpot.shadow.bias = -0.0006;
    this.scene.add(exitSpot, exitSpot.target);
    this.exitSpot = exitSpot;

    // --- Recessed Ceiling Fluorescent Fixtures ---
    this._addCeilingFixture(-4.8, 3.74, -2.0, true, false);
    this._addCeilingFixture(-4.8, 3.74, 3.0, false, false); // broken/offline fixture (restores on power!)
    this._addCeilingFixture(4.8, 3.74, -2.0, true, false);
    this._addCeilingFixture(4.8, 3.74, 3.0, true, true);     // flickering until power restored
    this._addCeilingFixture(6.4, 3.74, -11.4, true, false);
    this._addCeilingFixture(0, 3.34, -11.0, true, true);     // hallway flickering light
    this._addCeilingFixture(0, 3.34, -17.0, false, false);   // offline hallway fixture (restores on power!)

    // --- Emergency Red Beacons ---
    this._addEmergencyBeacon(0, 3.28, -16.8, 12, 12, false);
    this._addEmergencyBeacon(-4.2, 3.28, -15.3, 12, 10, false); // Substation
    this._addEmergencyBeacon(0, 3.28, -23.6, 15, 12, true);     // Locked Exit Airlock stays active red

    // --- Slowly Pulsing Escape Warning Lights (active only during Puzzle 4 Escape Sequence) ---
    this._addEscapeWarningLight(6.2, 3.45, -11.5, 0.0);
    this._addEscapeWarningLight(0, 3.22, -13.2, 1.3);
    this._addEscapeWarningLight(0, 3.22, -19.2, 2.6);
    this._addEscapeWarningLight(0, 2.95, -28.0, 3.9);
  }

  _addEscapeWarningLight(x, y, z, phase = 0) {
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xff3b4d,
      emissive: 0xff1e35,
      emissiveIntensity: 0,
      roughness: 0.25,
    });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), bulbMat);
    bulb.position.set(x, y, z);
    bulb.visible = false;
    this.group.add(bulb);

    const light = new THREE.PointLight(0xff2c40, 0, 11, 1.6);
    light.position.set(x, y - 0.15, z);
    this.scene.add(light);

    this.escapeWarningLights.push({
      bulb,
      bulbMat,
      light,
      phase,
    });
  }

  _addCeilingFixture(x, y, z, isLit = true, flickers = false) {
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e161a, metalness: 0.78, roughness: 0.36 });
    const housing = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.08, 0.44), frameMat);
    housing.position.set(x, y, z);
    this.group.add(housing);

    const diffuserMat = new THREE.MeshStandardMaterial({
      color: isLit ? 0xf3ece2 : 0x261d22,
      emissive: 0xdfd0ba,
      emissiveIntensity: isLit ? 1.35 : 0,
      roughness: 0.28,
    });
    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.028, 0.3), diffuserMat);
    diffuser.position.set(x, y - 0.036, z);
    this.group.add(diffuser);

    // Industrial louver cross-slats so fixtures read as detailed architectural troughs, not plain squares
    [-0.38, 0, 0.38].forEach((lx) => {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.025, 0.32), frameMat);
      slat.position.set(x + lx, y - 0.046, z);
      this.group.add(slat);
    });

    // Soft radial halo plane underneath fixture to break up hard rectangular edges
    const haloMat = new THREE.MeshBasicMaterial({
      map: this.textures.getParticleSpriteTexture(),
      color: 0xf4e3ca,
      transparent: true,
      opacity: isLit ? 0.26 : 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.0), haloMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.set(x, y - 0.06, z);
    halo.userData.ignoreRaycast = true;
    halo.raycast = () => {};
    this.group.add(halo);

    if (isLit && flickers) {
      const light = new THREE.PointLight(0xf3e7d6, 9.5, 11, 1.5);
      light.position.set(x, y - 0.25, z);
      this.scene.add(light);
      this.flickerLights.push({
        light,
        diffuserMat,
        haloMat,
        baseIntensity: 9.5,
        seed: x * 3.1 + z * 1.7,
      });
    } else if (!isLit) {
      const light = new THREE.PointLight(0xf3e7d6, 0, 13, 1.45);
      light.position.set(x, y - 0.25, z);
      this.scene.add(light);
      this.deadFixtures.push({
        light,
        diffuserMat,
        haloMat,
        restoredIntensity: 15,
      });
    }
  }

  /**
   * Adds subtle open-ended volumetric scattering cones beneath hero overhead spotlights.
   */
  _buildVolumetricShafts() {
    const shaftTex = this.textures.getLightShaftTexture();
    const specs = [
      { x: 0, y: 2.05, z: -0.5, topR: 0.26, botR: 1.85, h: 3.15, color: 0xf6e6cc, baseOp: 0.065, mode: 'power' },
      { x: 6.2, y: 2.05, z: -11.2, topR: 0.22, botR: 1.5, h: 3.15, color: 0xf0e0c6, baseOp: 0.055, mode: 'power' },
      { x: 0, y: 1.75, z: -22.8, topR: 0.2, botR: 1.35, h: 2.85, color: 0xff5a68, baseOp: 0.06, mode: 'exit' },
    ];

    for (const s of specs) {
      const mat = new THREE.MeshBasicMaterial({
        map: shaftTex,
        color: s.color,
        transparent: true,
        opacity: s.baseOp,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const cone = new THREE.Mesh(
        new THREE.CylinderGeometry(s.topR, s.botR, s.h, 24, 1, true),
        mat
      );
      cone.position.set(s.x, s.y, s.z);
      cone.userData.ignoreRaycast = true;
      cone.raycast = () => {};
      this.group.add(cone);
      this._shaftMats.push({ mat, baseOp: s.baseOp, mode: s.mode });
    }
  }

  /**
   * Adds gentle floating laboratory dust motes using circular radial sprite textures.
   */
  _buildAmbientDust() {
    const count = 135;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const inHall = i >= 95;
      const bx = inHall ? (Math.random() - 0.5) * 3.8 : (Math.random() - 0.5) * 14.2;
      const by = 0.35 + Math.random() * 2.85;
      const bz = inHall ? -7.5 - Math.random() * 15.5 : -6.2 + Math.random() * 12.2;
      pos[i * 3] = bx;
      pos[i * 3 + 1] = by;
      pos[i * 3 + 2] = bz;
      this._dustSeeds.push({
        bx,
        by,
        bz,
        phase: Math.random() * Math.PI * 2,
        speed: 0.25 + Math.random() * 0.4,
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xe6d4b8,
      map: this.textures.getParticleSpriteTexture(),
      size: 0.055,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this._ambientDust = new THREE.Points(geo, mat);
    this._ambientDust.userData.ignoreRaycast = true;
    this._ambientDust.raycast = () => {};
    this.scene.add(this._ambientDust);
  }

  _addEmergencyBeacon(x, y, z, intensity = 3.2, distance = 10, keepRedWhenPowered = false) {
    const cage = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.14, 0.12, 12),
      new THREE.MeshStandardMaterial({ color: 0x1a1e24, metalness: 0.8, roughness: 0.35 })
    );
    cage.position.set(x, y, z);
    this.group.add(cage);

    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xff3b4d,
      emissive: 0xff1a30,
      emissiveIntensity: 2.4,
      roughness: 0.2,
    });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), bulbMat);
    bulb.position.set(x, y - 0.07, z);
    this.group.add(bulb);

    const light = new THREE.PointLight(0xff2336, intensity, distance, 1.8);
    light.position.set(x, y - 0.22, z);
    this.scene.add(light);

    this.emergencyBeacons.push({
      light,
      bulbMat,
      baseIntensity: intensity,
      phase: Math.abs(x + z) * 0.4,
      keepRedWhenPowered,
    });
  }

  /**
   * Triggers or resets the facility-wide lighting transition when Puzzle 2 is solved.
   */
  setPowerRestored(restored, immediate = false) {
    this.powerRestored = Boolean(restored);
    if (immediate) {
      this.powerTransition = this.powerRestored ? 1 : 0;
      this._applyPowerLighting();
    }
  }

  /**
   * Activates or resets Emergency Escape lighting, slowly pulsing warning lights, and exit tunnel glow.
   */
  setEscapeMode(active, immediate = false) {
    this.escapeMode = Boolean(active);
    for (const wl of this.escapeWarningLights) {
      wl.bulb.visible = this.escapeMode;
    }
    if (immediate) {
      this.escapeTransition = this.escapeMode ? 1 : 0;
      this._applyEscapeLighting(0);
    }
  }

  _applyEscapeLighting(elapsedTime) {
    const t = this.escapeTransition;
    for (const gm of this.passageGuideMats) {
      gm.emissiveIntensity = t * 0.68;
    }
    if (this.passageLight) {
      this.passageLight.intensity = t * 5.5;
    }
    if (this.passageSpot) {
      this.passageSpot.intensity = t * 12;
    }
    if (this.exitSpot) {
      this.exitSpot.color.setHex(t > 0.35 ? 0xd9f2d8 : 0xff5260);
      this.exitSpot.intensity = 34 + t * 5;
    }

    for (const wl of this.escapeWarningLights) {
      // Gentle slow pulse (~5.2s period, no rapid strobe)
      const slowPulse = 0.32 + 0.68 * (0.5 + 0.5 * Math.sin(elapsedTime * 1.2 + wl.phase));
      wl.light.intensity = t * 8.5 * slowPulse;
      wl.bulbMat.emissiveIntensity = t * (0.7 + 1.5 * slowPulse);
    }
  }

  _applyPowerLighting() {
    const t = this.powerTransition;
    const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

    if (this.hemiLight) {
      this.hemiLight.intensity = 1.05 + ease * 0.36;
    }

    for (const fl of this.facilityLights) {
      fl.light.intensity = fl.base + (fl.restored - fl.base) * ease;
    }

    for (const df of this.deadFixtures) {
      df.light.intensity = df.restoredIntensity * ease;
      df.diffuserMat.emissiveIntensity = 1.45 * ease;
      if (df.haloMat) df.haloMat.opacity = 0.26 * ease;
    }

    for (const sm of this._shaftMats) {
      if (sm.mode === 'power') {
        sm.mat.opacity = sm.baseOp * (1 + ease * 0.45);
      }
    }
  }

  /**
   * Animates flickering fluorescent tubes, emergency beacons, and power restoration ramp.
   */
  update(elapsedTime, dt = 0.016) {
    this._windUniform.value = elapsedTime;
    const targetT = this.powerRestored ? 1 : 0;
    if (this.powerTransition !== targetT) {
      const dir = targetT > this.powerTransition ? 1 : -1;
      this.powerTransition = THREE.MathUtils.clamp(
        this.powerTransition + dir * dt * 0.55,
        0,
        1
      );
      this._applyPowerLighting();
    }

    const stability = this.powerTransition;

    const escapeTarget = this.escapeMode ? 1 : 0;
    if (this.escapeTransition !== escapeTarget) {
      const edir = escapeTarget > this.escapeTransition ? 1 : -1;
      this.escapeTransition = THREE.MathUtils.clamp(
        this.escapeTransition + edir * dt * 0.85,
        0,
        1
      );
    }
    if (this.escapeTransition > 0 || this.escapeMode) {
      this._applyEscapeLighting(elapsedTime);
    }

    for (const fl of this.flickerLights) {
      // Flicker fades out smoothly into steady bright illumination as power restores
      const n =
        Math.sin(elapsedTime * 19.0 + fl.seed) *
        Math.sin(elapsedTime * 7.3 + fl.seed * 2.1) *
        Math.cos(elapsedTime * 31.0);
      const rawDrop = n > 0.58 ? 0.15 : n > 0.35 ? 0.65 : 1.0;
      const drop = rawDrop + (1.0 - rawDrop) * stability;
      fl.light.intensity = (fl.baseIntensity + 4.5 * stability) * drop;
      fl.diffuserMat.emissiveIntensity = 1.5 * drop;
      if (fl.haloMat) fl.haloMat.opacity = 0.26 * drop;
    }

    for (const sm of this._shaftMats) {
      if (sm.mode === 'exit') {
        sm.mat.color.setHex(this.escapeTransition > 0.35 ? 0xd8f2d8 : 0xff5a68);
        sm.mat.opacity = sm.baseOp * (1 + this.escapeTransition * 0.45);
      }
    }

    if (this._ambientDust) {
      const posAttr = this._ambientDust.geometry.getAttribute('position');
      for (let i = 0; i < posAttr.count; i++) {
        const s = this._dustSeeds[i];
        posAttr.setXYZ(
          i,
          s.bx + Math.sin(elapsedTime * s.speed + s.phase) * 0.16,
          s.by + Math.cos(elapsedTime * s.speed * 0.7 + s.phase) * 0.1,
          s.bz + Math.sin(elapsedTime * 0.3 + s.phase) * 0.14
        );
      }
      posAttr.needsUpdate = true;
    }

    if (this._fireflies) {
      const ffAttr = this._fireflies.geometry.getAttribute('position');
      for (let i = 0; i < ffAttr.count; i++) {
        const s = this._fireflySeeds[i];
        ffAttr.setXYZ(
          i,
          s.bx + Math.sin(elapsedTime * s.speed + s.phase) * 0.55,
          s.by + Math.cos(elapsedTime * s.speed * 0.8 + s.phase) * 0.35,
          s.bz + Math.sin(elapsedTime * s.speed * 0.6 + s.phase * 1.4) * 0.55
        );
      }
      ffAttr.needsUpdate = true;
    }

    for (const cl of this._cloudLayers) {
      cl.mesh.position.x = cl.baseX + Math.sin(elapsedTime * 0.03 * cl.speed) * 4.5;
    }

    for (const ml of this._mistLayers) {
      ml.mesh.position.x = ml.baseX + Math.sin(elapsedTime * 0.14 + ml.phase) * 1.25;
      ml.mesh.position.z = ml.baseZ + Math.cos(elapsedTime * 0.11 + ml.phase) * 0.9;
    }

    for (const eb of this.emergencyBeacons) {
      const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(elapsedTime * 3.4 + eb.phase));
      const dimFactor = eb.keepRedWhenPowered ? 1.0 : 1.0 - stability * 0.88;
      eb.light.intensity = eb.baseIntensity * pulse * dimFactor;
      eb.bulbMat.emissiveIntensity = (0.9 + 1.8 * pulse) * (eb.keepRedWhenPowered ? 1.0 : 1.0 - stability * 0.72);
    }
  }
}

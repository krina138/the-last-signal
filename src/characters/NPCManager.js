import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * NPCManager orchestrates all 8 non-playable laboratory characters:
 * - 1 Hallway Patrol Security Guard (patrols, checks radio/looks around, reacts calmly to Louise, [E] dialogue)
 * - 4 Failed-Escape Survivors (Main Lab seated & unconscious, Hallway discouraged seated, Exit worried)
 * - 3 Control Room Scientists (seated operator typing after power restores, instrument observer, security operator)
 *
 * Key architecture & animation guarantees:
 * - Normalizes all Mixamo skeleton prefixes (`mixamorig:`, `mixamorig4:`, `mixamorig6:`, `mixamorig7:`,
 *   `mixamorig8:`, `mixamorig12:`, etc.) cleanly onto skeletal Bone nodes (never non-bone meshes)
 * - Scales Hips vertical animation tracks proportionally to each target skeleton's bind leg length
 * - Logs structured per-NPC diagnostics (model, animations, matched bone tracks, active clip, mixer state)
 * - Grounds posed seated/lying bounding boxes cleanly without furniture or floor clipping
 */
export class NPCManager {
  constructor({ scene, interaction, hud, audio }) {
    this.scene = scene;
    this.interaction = interaction;
    this.hud = hud;
    this.audio = audio;

    this.fbxLoader = new FBXLoader();
    this.gltfLoader = new GLTFLoader();
    this.group = new THREE.Group();
    this.group.name = 'NPCLayer';
    this.scene.add(this.group);

    /** @type {Map<string, object>} */
    this.npcs = new Map();
    this._clipCache = new Map();
    this._loadPromise = null;
    this.powerRestored = false;
    this.escapeAuthorized = false;
    this._elapsed = 0;

    // Hallway Guard patrol waypoints (stays safely inside corridor without clipping walls or seated NPCs)
    this._guardWaypoints = [
      new THREE.Vector3(-0.55, 0, -9.0),
      new THREE.Vector3(-0.55, 0, -13.6),
      new THREE.Vector3(-0.55, 0, -19.2),
      new THREE.Vector3(0.65, 0, -13.6),
    ];
    this._guardWpIdx = 1;
    this._guardWaitTimer = 0;
    this._guardRadioTimer = 0;

    this._tmpPos = new THREE.Vector3();
    this._tmpDir = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
    this._contactTex = this._buildContactShadowTexture();
  }

  /**
   * Sequentially loads all enabled Mixamo NPCs from `assets/characters/npc_manifest.json`,
   * yielding briefly between heavy parses to keep gameplay responsive.
   */
  async loadConfiguredNPCs() {
    if (this._loadPromise) return this._loadPromise;

    this._loadPromise = (async () => {
      try {
        const resp = await fetch('assets/characters/npc_manifest.json');
        if (!resp.ok) {
          console.warn('[NPCManager] Could not fetch assets/characters/npc_manifest.json:', resp.status);
          return [];
        }
        const manifest = await resp.json();
        if (!manifest || !manifest.enabled || !manifest.characters) {
          console.info('[NPCManager] NPC manifest disabled or missing characters.');
          return [];
        }

        const defs = this._getNPCDefinitions();
        const loaded = [];

        for (const def of defs) {
          const cfg = manifest.characters[def.id];
          if (!cfg || !cfg.model) continue;
          try {
            const rec = await this._spawnNPC(def, cfg);
            if (rec) loaded.push(rec);
          } catch (err) {
            console.error(`[NPCManager] Failed spawning NPC "${def.id}" (${cfg.model}):`, err);
          }
          // Yield to browser render loop between large FBX parses
          await new Promise((resolve) => window.setTimeout(resolve, 65));
        }

        // Sync current puzzle states in case player progressed while NPCs streamed in
        if (this.powerRestored) this.setPowerRestored(true);
        if (this.escapeAuthorized) this.setEscapeAuthorized(true);
        console.info(`[NPCManager] All configured NPCs initialized (${loaded.length}/${defs.length}).`);
        return loaded;
      } catch (err) {
        console.error('[NPCManager] loadConfiguredNPCs error:', err);
        return [];
      }
    })();

    return this._loadPromise;
  }

  _getNPCDefinitions() {
    return [
      {
        id: 'security_guard',
        role: 'guard',
        badge: 'SECURITY OFFICER',
        prompt: 'Speak with Sector B Security Officer',
        targetHeight: 1.78,
        position: [-0.55, 0, -9.0],
        yaw: Math.PI,
        initialSlot: 'walk',
        dialogue: () => {
          if (this.escapeAuthorized) {
            return {
              title: 'OFFICER MARCUS REED // SECTOR B',
              message:
                'Escape override detected! Retrieve the Level-5 Master Keycard from the Secondary Security Station in Sector C before heading to the Exit Airlock.',
            };
          }
          if (this.powerRestored) {
            return {
              title: 'OFFICER MARCUS REED // SECTOR B',
              message:
                'Facility power is online. Head to Sector C Main Command Terminal to decode the incoming transmission.',
            };
          }
          return {
            title: 'OFFICER MARCUS REED // SECTOR B',
            message:
              'I am keeping the hallway clear, ma\'am. Control Room is locked — check the Main Lab workbench drawers for Dr. Vance\'s Level-2 Keycard.',
          };
        },
      },
      {
        id: 'survivor_sitting_lab',
        role: 'survivor',
        badge: 'RESEARCHER',
        prompt: 'Speak with Exhausted Researcher',
        targetHeight: 1.66,
        position: [-5.45, 0, 6.72], // Seated on 0.476m Main Lab SW bench crate leaning toward South wall
        yaw: Math.PI,
        headPitch: 0.22,
        snapFloorAfterPose: true,
        snapFloorTargetY: 0.005,
        dialogue: () => ({
          title: 'DR. CLARA CHEN // SURVIVOR',
          message:
            'We tried reaching the Sector E exit earlier, but the blast door would not budge without Command Override and Level-5 Master Security Clearance.',
        }),
      },
      {
        id: 'survivor_exit',
        role: 'survivor',
        badge: 'SURVIVOR',
        prompt: 'Speak with Stranded Engineer',
        targetHeight: 1.7,
        position: [-2.02, 0, -22.35], // Clear of airlock pipe (-2.55) and frame (-1.85..-1.32)
        yaw: Math.PI * 0.65,
        snapFloorAfterPose: true,
        snapFloorTargetY: 0.005,
        dialogue: () => ({
          title: 'ELENA ROSTOVA // SYSTEMS ENGINEER',
          message:
            'I got all the way to the Sector E Airlock, but the terminal rejected us. You need Command Override plus the Level-5 Master Keycard from Sector C.',
        }),
      },
      {
        id: 'scientist_typing',
        role: 'scientist_computer',
        badge: 'CONTROL SCIENTIST',
        prompt: 'Speak with Control Room Operator',
        targetHeight: 1.7,
        position: [5.78, 0, -13.62], // Seated on North Telemetry chair facing straight North (-Z) at computer terminal
        yaw: Math.PI,
        snapFloorAfterPose: true,
        snapFloorTargetY: 0.015,
        dialogue: () => ({
          title: 'DR. HENRIK LINDQVIST // TELEMETRY',
          message: this.powerRestored
            ? '640V bus power is stabilized! Check the Main Command Terminal by the observation window to decode Dr. Thorne\'s signal.'
            : 'These consoles are dead without 640V bus power. Inspect the Maintenance SOP note here on the desk and configure the Control Room Breaker Panel.',
        }),
      },
      {
        id: 'scientist_instruments',
        role: 'scientist_instruments',
        badge: 'CONTROL SCIENTIST',
        prompt: 'Speak with Diagnostics Specialist',
        targetHeight: 1.72,
        position: [8.85, 0, -11.4], // Standing facing East (+X) monitoring server racks (x = 9.85)
        yaw: Math.PI * 0.5,
        snapFloorAfterPose: true,
        snapFloorTargetY: 0.005,
        dialogue: () => ({
          title: 'DR. NADIA PATEL // DIAGNOSTICS',
          message: this.escapeAuthorized
            ? 'Emergency override is active! Grab the Level-5 Master Keycard from Dr. Vega\'s Secondary Security station right behind me.'
            : 'Telemetry buffers show Sector E locked behind a 3-digit Fail-Safe PIN and decoded transmission phrase.',
        }),
      },
      {
        id: 'scientist_security',
        role: 'scientist_security',
        badge: 'SECURITY LEAD',
        prompt: 'Speak with Secondary Security Officer',
        targetHeight: 1.72,
        position: [8.14, 0, -13.88], // Standing directly in front of Secondary Security Station (8.35, -14.82) facing -Z
        yaw: Math.PI,
        initialSlot: 'operate',
        snapFloorAfterPose: true,
        snapFloorTargetY: 0.005,
        dialogue: () => ({
          title: 'DR. TOMAS VEGA // SECURITY LEAD',
          message: this.escapeAuthorized
            ? 'The Level-5 Master Keycard vault just unsealed! Pick up the card from the cradle and tap it on the Sector E final reader.'
            : 'I monitor the Level-5 Master Keycard vault here. It stays sealed until Emergency Escape Override is authorized on the Main Command Terminal.',
        }),
      },
      {
        id: 'survivor_unconscious_lab',
        role: 'unconscious',
        badge: 'SURVIVOR',
        prompt: 'Check Unconscious Technician',
        targetHeight: 1.72,
        position: [-1.55, 0, -3.45], // Lying cleanly on open floor tiles away from cables & cryo tanks
        yaw: 0.45,
        snapFloorAfterPose: true,
        snapFloorTargetY: 0.012,
        shadowScale: [1.55, 0.85],
        dialogue: () => ({
          title: 'LAB TECHNICIAN // UNCONSCIOUS',
          message:
            'He is breathing steadily after collapsing from exhaustion during the failed Sector B evacuation attempt.',
        }),
      },
      {
        id: 'survivor_hallway',
        role: 'survivor',
        badge: 'SURVIVOR',
        prompt: 'Speak with Stranded Analyst',
        targetHeight: 1.68,
        position: [-1.84, 0, -14.0], // Seated on 0.476m Hallway West bench crate facing East (+X), clear of patrol
        yaw: Math.PI * 0.5,
        headPitch: 0.36,
        snapFloorAfterPose: true,
        snapFloorTargetY: 0.005,
        dialogue: () => ({
          title: 'SAMUEL PARK // DATA ANALYST',
          message:
            'We tried getting past the lockdown doors twice and ran out of options. Check the Signal Frequency Chart mounted on the wall just north of here.',
        }),
      },
    ];
  }

  async _spawnNPC(def, cfg) {
    const isGlb = /\.(glb|gltf)$/i.test(cfg.model);
    let root;
    let embeddedClips = [];

    if (isGlb) {
      const gltf = await this.gltfLoader.loadAsync(cfg.model);
      root = gltf.scene;
      embeddedClips = gltf.animations || [];
    } else {
      const fbx = await this.fbxLoader.loadAsync(cfg.model);
      root = fbx;
      embeddedClips = fbx.animations || [];
    }

    root.name = `NPC_${def.id}`;
    root.updateMatrixWorld(true);
    const rawBox = new THREE.Box3().setFromObject(root);
    const rawHeight = Math.max(0.01, rawBox.max.y - rawBox.min.y);
    root.scale.multiplyScalar((def.targetHeight || 1.7) / rawHeight);
    root.updateMatrixWorld(true);

    const scaledBox = new THREE.Box3().setFromObject(root);
    const feetYOffset = Number.isFinite(scaledBox.min.y) ? -scaledBox.min.y : 0;

    // Optimize oversized embedded Mixamo textures (downscale > 512px) & preserve materials cleanly
    this._optimizeCharacterMeshes(root, 512);

    root.position.set(def.position[0], feetYOffset, def.position[2]);
    root.rotation.set(0, def.yaw, 0);
    this.group.add(root);

    // Lightweight invisible dialogue hit capsule ONLY for [E] optional talk (never blocks walking/camera)
    const hitPod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.26, def.role === 'unconscious' ? 0.65 : 1.5, 8),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hitPod.position.set(0, def.role === 'unconscious' ? 0.35 : 0.85, 0);
    root.add(hitPod);

    // Contact shadow beneath character
    const [sw, sd] = def.shadowScale || [0.76, 0.76];
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(sw, sd),
      new THREE.MeshBasicMaterial({
        map: this._contactTex,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
      })
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.set(def.position[0], 0.012, def.position[2]);
    contactShadow.rotation.z = def.yaw;
    contactShadow.userData.ignoreRaycast = true;
    contactShadow.raycast = () => {};
    this.group.add(contactShadow);

    const boneMap = this._buildBoneMap(root);
    const mixer = new THREE.AnimationMixer(root);
    const actions = new Map();
    const trackNamesBySlot = new Map();
    const diagClips = {};

    if (cfg.animations) {
      for (const [slot, url] of Object.entries(cfg.animations)) {
        if (!url) continue;
        try {
          let cached = this._clipCache.get(url);
          if (!cached) {
            const animFbx = await this.fbxLoader.loadAsync(url);
            const rawClip = animFbx.animations && animFbx.animations[0];
            const srcHips = this._findBone(animFbx, /^(mixamorig\d*:?)?hips$/i);
            const sourceHipsBindY = srcHips ? srcHips.position.y : 0;
            cached = rawClip ? { rawClip, sourceHipsBindY } : null;
            if (cached) this._clipCache.set(url, cached);
          }

          if (cached && cached.rawClip) {
            const { clip: prepared, rawTrackCount, matchedTrackCount, boundNodes } =
              this._prepareMixamoClip(cached.rawClip, boneMap, slot, cached.sourceHipsBindY);

            diagClips[slot] = {
              url,
              rawTracks: rawTrackCount,
              matchedTracks: matchedTrackCount,
              duration: Number(prepared.duration.toFixed(2)),
            };

            if (matchedTrackCount > 0) {
              const action = mixer.clipAction(prepared);
              actions.set(slot, action);
              trackNamesBySlot.set(slot, boundNodes);
            } else {
              console.error(
                `[NPCManager] "${def.id}" animation "${slot}" (${url}) matched 0/${rawTrackCount} tracks!`
              );
            }
          } else {
            console.warn(`[NPCManager] "${def.id}" animation "${slot}" (${url}) contained no clips.`);
          }
        } catch (err) {
          console.error(`[NPCManager] "${def.id}" failed loading clip "${slot}" (${url}):`, err);
        }
      }
    }

    // Emergency fallback ONLY if zero external clips loaded successfully (never override failed clips silently with Mixamo T-pose)
    if (actions.size === 0 && embeddedClips.length > 0) {
      const { clip: cleanFallback, matchedTrackCount, boundNodes } = this._prepareMixamoClip(
        embeddedClips[0],
        boneMap,
        'idle',
        boneMap.hipsBindY
      );
      if (matchedTrackCount > 0) {
        actions.set('idle', mixer.clipAction(cleanFallback));
        trackNamesBySlot.set('idle', boundNodes);
      }
    }

    const headBone =
      this._findBone(root, /^(mixamorig\d*:?)?head$/i) || this._findBone(root, /head/i);
    const spineBone =
      this._findBone(root, /^(mixamorig\d*:?)?spine1$/i) || this._findBone(root, /spine/i);
    const leftArmBone =
      this._findBone(root, /^(mixamorig\d*:?)?leftarm$/i) || this._findBone(root, /leftarm/i);
    const bindLeftArmQ = leftArmBone ? leftArmBone.quaternion.clone() : null;

    const rec = {
      id: def.id,
      def,
      root,
      hitPod,
      contactShadow,
      mixer,
      actions,
      trackNamesBySlot,
      activeAction: null,
      activeClip: null,
      baseY: feetYOffset,
      headBone,
      headBaseQ: headBone ? headBone.quaternion.clone() : null,
      spineBone,
      spineBaseQ: spineBone ? spineBone.quaternion.clone() : null,
      frameCounter: 0,
    };

    this.npcs.set(def.id, rec);

    const startSlot =
      def.initialSlot && actions.has(def.initialSlot)
        ? def.initialSlot
        : actions.has('idle')
          ? 'idle'
          : actions.keys().next().value;

    let posedBoxMinY = null;
    if (startSlot) {
      this._playNPCClip(rec, startSlot, 0);
      mixer.update(0.08);
      root.updateMatrixWorld(true);

      const posedBounds = this._computePosedWorldBox(root, def.role);
      if (posedBounds && Number.isFinite(posedBounds.min.y)) {
        if (def.snapFloorAfterPose) {
          const targetY = typeof def.snapFloorTargetY === 'number' ? def.snapFloorTargetY : 0.012;
          const dy = targetY - posedBounds.min.y;
          root.position.y += dy;
          rec.baseY = root.position.y;
          root.updateMatrixWorld(true);
        }
        const finalBounds = this._computePosedWorldBox(root, def.role) || posedBounds;
        posedBoxMinY = Number(finalBounds.min.y.toFixed(3));

        if (def.role === 'unconscious') {
          const bodyCenter = finalBounds.getCenter(this._tmpPos);
          const sx = Math.max(0.001, root.scale.x);
          const sy = Math.max(0.001, root.scale.y);
          const sz = Math.max(0.001, root.scale.z);
          // Map world center into root local space (respecting root yaw)
          const invQuat = this._tmpQuat.copy(root.quaternion).invert();
          const localDelta = bodyCenter.clone().sub(root.position).applyQuaternion(invQuat);
          hitPod.position.set(
            localDelta.x / sx,
            Math.max(0.32 - root.position.y, 0.05) / sy,
            localDelta.z / sz
          );
          contactShadow.position.set(bodyCenter.x, 0.012, bodyCenter.z);
        }
      }
    }

    const leftArmMoved =
      leftArmBone && bindLeftArmQ ? leftArmBone.quaternion.angleTo(bindLeftArmQ) > 0.04 : null;

    console.info(`[NPCManager] Diagnostic // ${def.id}:`, {
      model: cfg.model,
      bonesMapped: boneMap.exactBones.size,
      hipsBindY: Number(boneMap.hipsBindY.toFixed(2)),
      clips: diagClips,
      activeClip: rec.activeClip || 'NONE',
      mixerTime: Number(mixer.time.toFixed(3)),
      leftArmMovedFromBind: leftArmMoved,
      posedMinY: posedBoxMinY,
      worldPos: root.position.toArray().map((n) => Number(n.toFixed(2))),
    });

    if (this.interaction) {
      this.interaction.register({
        id: `npc_${def.id}`,
        object3D: hitPod,
        badge: def.badge,
        prompt: def.prompt,
        maxDistance: 2.8,
        glowDistance: 0,
        onInteract: () => {
          const d = def.dialogue();
          this.audio.playButtonClick(this._getWorldPos(root));
          this.hud.showClueToast({
            badge: def.badge,
            title: d.title,
            message: d.message,
            duration: 6200,
          });
        },
      });
    }

    return rec;
  }

  _optimizeCharacterMeshes(root, maxTexSize = 512) {
    const downsampledTextures = new Set();
    root.traverse((child) => {
      if (!child.isMesh) return;
      child.castShadow = true;
      child.receiveShadow = true;
      child.frustumCulled = false;
      child.userData.ignoreRaycast = true;
      child.raycast = () => {};

      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const mat of mats) {
        if (!mat) continue;
        if ('envMapIntensity' in mat) mat.envMapIntensity = 0.72;
        if (mat.transparent && (mat.map || mat.alphaMap)) {
          mat.alphaTest = Math.max(mat.alphaTest || 0, 0.35);
          mat.depthWrite = true;
        }
        for (const prop of ['map', 'normalMap', 'roughnessMap', 'specularMap', 'bumpMap']) {
          const tex = mat[prop];
          if (!tex || downsampledTextures.has(tex)) continue;
          downsampledTextures.add(tex);
          if (prop === 'map' && tex.colorSpace !== THREE.SRGBColorSpace) {
            tex.colorSpace = THREE.SRGBColorSpace;
          }
          const img = tex.image;
          const w = img?.naturalWidth || img?.videoWidth || img?.width || 0;
          const h = img?.naturalHeight || img?.videoHeight || img?.height || 0;
          if (img && Math.max(w, h) > maxTexSize && typeof document !== 'undefined') {
            const scale = maxTexSize / Math.max(w, h);
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(64, Math.round(w * scale));
            canvas.height = Math.max(64, Math.round(h * scale));
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
              tex.image = canvas;
            }
          }
          tex.anisotropy = 4;
          tex.needsUpdate = true;
        }
      }
    });
  }

  setPowerRestored(restored) {
    this.powerRestored = Boolean(restored);
    const typingSci = this.npcs.get('scientist_typing');
    if (typingSci) {
      const target = this.powerRestored && typingSci.actions.has('typing') ? 'typing' : 'idle';
      this._playNPCClip(typingSci, target, 0.35);
    }
  }

  setEscapeAuthorized(authorized) {
    this.escapeAuthorized = Boolean(authorized);
    const secSci = this.npcs.get('scientist_security');
    if (secSci && this.escapeAuthorized && secSci.actions.has('operate')) {
      this._playNPCClip(secSci, 'operate', 0.25);
    }
  }

  update(dt, playerPos) {
    if (this.npcs.size === 0 || !Number.isFinite(dt) || dt <= 0) return;
    this._elapsed += dt;

    for (const rec of this.npcs.values()) {
      const dist = playerPos
        ? Math.hypot(rec.root.position.x - playerPos.x, rec.root.position.z - playerPos.z)
        : 0;

      // Keep all nearby/corridor NPCs updating at full framerate; lightly halve > 22m off-sector updates
      rec.frameCounter = (rec.frameCounter + 1) % 2;
      const farThrottled = dist > 22;
      if (farThrottled && rec.frameCounter !== 0) {
        continue;
      }

      const stepDt = farThrottled ? dt * 2 : dt;
      if (rec.id === 'security_guard') {
        this._updateGuardPatrol(rec, stepDt, playerPos, dist);
      }

      rec.mixer.update(stepDt);

      const tracked = rec.trackNamesBySlot.get(rec.activeClip);
      // Subtle living breathing & head movement (safe against drift when clip lacks tracks)
      if (rec.spineBone && rec.def.role !== 'guard') {
        const hasSpineTrack = tracked && tracked.has(rec.spineBone.name);
        if (!hasSpineTrack && rec.spineBaseQ) {
          rec.spineBone.quaternion.copy(rec.spineBaseQ);
        }
        const breathAmt = rec.def.role === 'unconscious' ? 0.025 : 0.018;
        rec.spineBone.rotation.x += Math.sin(this._elapsed * 1.6 + rec.root.position.z) * breathAmt;
      }

      if (rec.headBone && rec.def.role !== 'unconscious') {
        const hasHeadTrack = tracked && tracked.has(rec.headBone.name);
        if (!hasHeadTrack && rec.headBaseQ) {
          rec.headBone.quaternion.copy(rec.headBaseQ);
        }
        if (rec.def.headPitch) {
          rec.headBone.rotation.x += rec.def.headPitch;
        }
        if (this.escapeAuthorized && rec.def.role.startsWith('scientist')) {
          rec.headBone.rotation.y += Math.sin(this._elapsed * 2.1) * 0.16;
        } else {
          rec.headBone.rotation.y += Math.sin(this._elapsed * 0.75 + rec.root.position.x) * 0.08;
        }
      }
    }
  }

  _updateGuardPatrol(rec, dt, playerPos, playerDist) {
    // Pause respectfully and turn toward Louise when she approaches
    if (playerPos && playerDist < 2.25) {
      const talkClip =
        rec.actions.has('radio') && this._guardRadioTimer > 0
          ? 'radio'
          : rec.actions.has('idle')
            ? 'idle'
            : rec.activeClip;
      if (talkClip) this._playNPCClip(rec, talkClip, 0.22);
      const dx = playerPos.x - rec.root.position.x;
      const dz = playerPos.z - rec.root.position.z;
      const targetYaw = Math.atan2(dx, dz);
      const diff = Math.atan2(Math.sin(targetYaw - rec.root.rotation.y), Math.cos(targetYaw - rec.root.rotation.y));
      rec.root.rotation.y += diff * (1 - Math.exp(-6 * dt));
      return;
    }

    if (this._guardWaitTimer > 0) {
      this._guardWaitTimer -= dt;
      const clip = this._guardRadioTimer > 0 && rec.actions.has('radio') ? 'radio' : 'idle';
      this._playNPCClip(rec, clip, 0.25);
      return;
    }

    const wp = this._guardWaypoints[this._guardWpIdx];
    this._tmpDir.subVectors(wp, rec.root.position);
    this._tmpDir.y = 0;
    const dist = this._tmpDir.length();

    if (dist < 0.25) {
      this._guardWpIdx = (this._guardWpIdx + 1) % this._guardWaypoints.length;
      this._guardWaitTimer = 2.8;
      this._guardRadioTimer = this._guardWpIdx % 2 === 0 ? 2.4 : 0;
      return;
    }

    this._tmpDir.normalize();
    const walkSpeed = 1.35;
    rec.root.position.x += this._tmpDir.x * walkSpeed * dt;
    rec.root.position.z += this._tmpDir.z * walkSpeed * dt;
    if (rec.contactShadow) {
      rec.contactShadow.position.set(rec.root.position.x, 0.012, rec.root.position.z);
    }

    const moveYaw = Math.atan2(this._tmpDir.x, this._tmpDir.z);
    const diff = Math.atan2(Math.sin(moveYaw - rec.root.rotation.y), Math.cos(moveYaw - rec.root.rotation.y));
    rec.root.rotation.y += diff * (1 - Math.exp(-8 * dt));
    this._playNPCClip(rec, rec.actions.has('walk') ? 'walk' : 'idle', 0.22);
  }

  _playNPCClip(rec, slot, fade = 0.2) {
    if (!rec.actions.has(slot) || rec.activeClip === slot) return;
    const nextAction = rec.actions.get(slot);
    nextAction.reset();
    nextAction.enabled = true;
    nextAction.setEffectiveWeight(1);
    nextAction.play();
    if (rec.activeAction) {
      rec.activeAction.crossFadeTo(nextAction, fade, true);
    }
    rec.activeAction = nextAction;
    rec.activeClip = slot;
  }

  _findBone(root, regex) {
    let found = null;
    root.traverse((o) => {
      if (!found && o.isBone && regex.test(o.name)) found = o;
    });
    return found;
  }

  _buildBoneMap(root) {
    const exactBones = new Set();
    const exact = new Set();
    const normalized = new Map();
    let hipsBindY = 95.0;

    // Pass 1: Strictly register skeletal Bones first so non-bone mesh names can never shadow bones
    root.traverse((obj) => {
      if (!obj.name || !obj.isBone) return;
      const san = THREE.PropertyBinding.sanitizeNodeName(obj.name);
      exactBones.add(obj.name);
      exactBones.add(san);
      exact.add(obj.name);
      exact.add(san);
      const norm = this._normalizeBoneKey(obj.name);
      if (norm && !normalized.has(norm)) {
        normalized.set(norm, san || obj.name);
      }
      if (norm === 'hips' && Number.isFinite(obj.position.y) && obj.position.y > 0.1) {
        hipsBindY = obj.position.y;
      }
    });

    // Pass 2: Register non-bone nodes only if not already bound to a Bone
    root.traverse((obj) => {
      if (!obj.name || obj.isBone) return;
      const san = THREE.PropertyBinding.sanitizeNodeName(obj.name);
      exact.add(obj.name);
      exact.add(san);
      const norm = this._normalizeBoneKey(obj.name);
      if (norm && !normalized.has(norm)) {
        normalized.set(norm, san || obj.name);
      }
    });

    return { exactBones, exact, normalized, hipsBindY };
  }

  _normalizeBoneKey(name) {
    return String(name)
      .replace(/^mixamorig\d*[:._-]*/i, '')
      .replace(/[\s_.:-]+/g, '')
      .toLowerCase();
  }

  _prepareMixamoClip(rawClip, boneMap, slotName, sourceHipsBindY = 0) {
    const validTracks = [];
    const boundNodes = new Set();

    const hipsRatio =
      sourceHipsBindY > 1 && boneMap.hipsBindY > 1
        ? THREE.MathUtils.clamp(boneMap.hipsBindY / sourceHipsBindY, 0.8, 1.25)
        : 1;

    for (const track of rawClip.tracks) {
      const dotIdx = track.name.lastIndexOf('.');
      if (dotIdx <= 0) continue;

      const rawNode = track.name.slice(0, dotIdx);
      const prop = track.name.slice(dotIdx + 1);
      const sanNode = THREE.PropertyBinding.sanitizeNodeName(rawNode);

      let mappedNode = null;
      if (boneMap.exactBones.has(sanNode)) {
        mappedNode = sanNode;
      } else if (boneMap.exactBones.has(rawNode)) {
        mappedNode = rawNode;
      } else {
        const normKey = this._normalizeBoneKey(rawNode);
        mappedNode = boneMap.normalized.get(normKey) || (boneMap.exact.has(sanNode) ? sanNode : null);
      }

      if (!mappedNode) continue;

      const cloned = track.clone();
      cloned.name = `${mappedNode}.${prop}`;
      boundNodes.add(mappedNode);

      if (prop === 'position' && /hips$/i.test(this._normalizeBoneKey(mappedNode))) {
        const vals = cloned.values;
        if (vals.length >= 3) {
          const baseX = vals[0];
          const baseZ = vals[2];
          for (let i = 0; i < vals.length; i += 3) {
            vals[i] = baseX;
            vals[i + 1] = vals[i + 1] * hipsRatio;
            vals[i + 2] = baseZ;
          }
        }
      }

      validTracks.push(cloned);
    }

    const cleanClip = new THREE.AnimationClip(slotName, rawClip.duration, validTracks);
    cleanClip.optimize();
    return {
      clip: cleanClip,
      rawTrackCount: rawClip.tracks.length,
      matchedTrackCount: validTracks.length,
      boundNodes,
    };
  }

  _buildContactShadowTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0, 'rgba(6, 5, 8, 0.72)');
    g.addColorStop(0.55, 'rgba(6, 5, 8, 0.34)');
    g.addColorStop(1, 'rgba(6, 5, 8, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /**
   * Computes true world-space posed bounds from SkinnedMesh geometry + skeletal Bones,
   * since THREE.Box3.setFromObject reads un-skinned bind-pose geometry bounds.
   */
  _computePosedWorldBox(root, role) {
    const box = new THREE.Box3();
    const bonePt = new THREE.Vector3();
    let hasPoint = false;

    root.traverse((obj) => {
      if (obj.isSkinnedMesh && typeof obj.computeBoundingBox === 'function') {
        obj.computeBoundingBox();
        if (obj.boundingBox && !obj.boundingBox.isEmpty()) {
          const wb = obj.boundingBox.clone().applyMatrix4(obj.matrixWorld);
          box.union(wb);
          hasPoint = true;
        }
      }
    });

    // Cross-check skeletal bones directly (for Sleeping Idle etc. if SkinnedMesh bounds lag bind pose)
    const boneBox = new THREE.Box3();
    let hasBones = false;
    root.traverse((obj) => {
      if (obj.isBone) {
        obj.getWorldPosition(bonePt);
        boneBox.expandByPoint(bonePt);
        hasBones = true;
      }
    });

    if (hasBones) {
      const pad = role === 'unconscious' ? 0.1 : 0.035;
      boneBox.min.y -= pad;
      boneBox.max.y += pad;
      if (!hasPoint || Math.abs(box.min.y - boneBox.min.y) > 0.25) {
        return boneBox;
      }
      box.min.y = Math.max(box.min.y, boneBox.min.y - 0.04);
    }

    return hasPoint ? box : null;
  }

  _getWorldPos(obj) {
    obj.getWorldPosition(this._tmpPos);
    return this._tmpPos;
  }

  reset() {
    this.powerRestored = false;
    this.escapeAuthorized = false;
    this._guardWpIdx = 1;
    this._guardWaitTimer = 0;
    this._guardRadioTimer = 0;
    for (const rec of this.npcs.values()) {
      rec.root.position.set(rec.def.position[0], rec.baseY, rec.def.position[2]);
      rec.root.rotation.set(0, rec.def.yaw, 0);
      if (rec.contactShadow && rec.def.role !== 'unconscious') {
        rec.contactShadow.position.set(rec.def.position[0], 0.012, rec.def.position[2]);
      }
      const startSlot =
        rec.def.initialSlot && rec.actions.has(rec.def.initialSlot)
          ? rec.def.initialSlot
          : rec.actions.has('idle')
            ? 'idle'
            : rec.actions.keys().next().value;
      if (startSlot) {
        this._playNPCClip(rec, startSlot, 0);
      }
    }
  }
}

import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * CharacterManager handles loading and skeletal AnimationMixer orchestration for
 * Mixamo FBX characters (Louise + Standing Idle / Walking / Running) as well as
 * optional glTF/GLB assets.
 *
 * Designed for:
 * - Zero T-pose / foot-sliding artifacts via normalized root-motion locking and stride-scaled timeScale
 * - First-person body shadow preservation with zero camera obstruction (head bone collapse + rear offset)
 * - Full third-person cinematic silhouette & shadows during the escape ending sequence
 * - Non-blocking async loading and graceful fallback if assets fail or are unavailable
 */
export class CharacterManager {
  /**
   * @param {THREE.Scene} scene
   */
  constructor(scene) {
    this.scene = scene;
    this.fbxLoader = new FBXLoader();
    this.gltfLoader = new GLTFLoader();

    /** @type {Map<string, object>} */
    this.characters = new Map();
    /** @type {THREE.Group} */
    this.group = new THREE.Group();
    this.group.name = 'CharacterLayer';
    this.scene.add(this.group);

    this.louiseAssets = {
      model: 'assets/characters/louise.fbx',
      clips: {
        idle: 'assets/characters/Standing Idle.fbx',
        walk: 'assets/characters/Walking.fbx',
        run: 'assets/characters/Running.fbx',
      },
    };

    this.loadState = 'idle'; // 'idle' | 'loading' | 'ready' | 'failed'
    this.loadError = null;
    this._louisePromise = null;
    this._bodyMode = 'thirdPerson'; // 'thirdPerson' default | 'firstPerson'
    this._flashlightHeld = false;
    this._flashlightBlend = 0;

    // Procedural skeletal upper-body interaction solver state (layered cleanly over Mixamo clips)
    this._interactionPose = {
      active: false,
      type: 'pickup',
      elapsed: 0,
      duration: 0.78,
      sustained: false,
      releasing: false,
      releaseElapsed: 0,
      targetPos: new THREE.Vector3(),
    };

    // Scratch math objects for zero-GC world-space limb aiming
    this._ikPosA = new THREE.Vector3();
    this._ikPosB = new THREE.Vector3();
    this._ikCurDir = new THREE.Vector3();
    this._ikDesDir = new THREE.Vector3();
    this._ikDeltaQ = new THREE.Quaternion();
    this._ikParentQ = new THREE.Quaternion();
    this._ikWorldQ = new THREE.Quaternion();
    this._ikTargetQ = new THREE.Quaternion();
    this._ikGoalLeft = new THREE.Vector3();
    this._ikGoalRight = new THREE.Vector3();
    this._flashAimTarget = new THREE.Vector3();
    this._heldBadge = this._createHeldKeycardMesh();
    this._heldBadge.visible = false;
    this.scene.add(this._heldBadge);
  }

  _createHeldKeycardMesh() {
    const badge = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.008, 0.065),
      new THREE.MeshStandardMaterial({
        color: 0xd4b36a,
        emissive: 0x806333,
        emissiveIntensity: 0.75,
        roughness: 0.3,
        metalness: 0.55,
      })
    );
    badge.userData.ignoreRaycast = true;
    badge.raycast = () => {};
    return badge;
  }

  /**
   * Returns true once Louise and at least her skeleton are mounted and ready.
   */
  isLouiseReady() {
    return this.characters.has('louise');
  }

  /**
   * Asynchronously loads Louise (assets/characters/louise.fbx) and her three Mixamo
   * animation FBX files without blocking UI/startup. Safe to await repeatedly.
   *
   * @param {(progressInfo: { state: string, percent: number, message: string }) => void} [onStatus]
   * @returns {Promise<object | null>}
   */
  async loadLouise(onStatus = null) {
    if (this.characters.has('louise')) {
      if (onStatus) onStatus({ state: 'ready', percent: 100, message: 'Character Ready' });
      return this.characters.get('louise');
    }
    if (this._louisePromise) {
      return this._louisePromise;
    }

    this.loadState = 'loading';
    this.loadError = null;
    if (onStatus) {
      onStatus({ state: 'loading', percent: 0, message: 'Loading character model (0%)...' });
    }

    this._louisePromise = (async () => {
      try {
        const modelFbx = await this._loadFbxWithProgress(this.louiseAssets.model, (pct) => {
          if (onStatus) {
            onStatus({
              state: 'loading',
              percent: Math.round(pct * 0.85),
              message: `Loading Louise model (${Math.round(pct * 0.85)}%)...`,
            });
          }
        });

        // Measure raw Mixamo model bounds and normalize cleanly to ~1.66m real-world stature
        modelFbx.updateMatrixWorld(true);
        const rawBox = new THREE.Box3().setFromObject(modelFbx);
        const rawHeight = Math.max(0.01, rawBox.max.y - rawBox.min.y);
        const scaleFactor = 1.66 / rawHeight;
        modelFbx.scale.multiplyScalar(scaleFactor);
        modelFbx.updateMatrixWorld(true);

        const scaledBox = new THREE.Box3().setFromObject(modelFbx);
        const feetYOffset = Number.isFinite(scaledBox.min.y) ? -scaledBox.min.y : 0;

        // Preserve original Mixamo textures/materials while downsampling oversized textures for GPU headroom
        modelFbx.name = 'Character_louise';
        const downsampledTextures = new Set();
        const texProps = ['map', 'normalMap', 'roughnessMap', 'specularMap', 'bumpMap'];
        modelFbx.traverse((child) => {
          if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
            child.frustumCulled = false; // Prevent premature SkinnedMesh culling during animation
            child.userData.ignoreRaycast = true;
            child.raycast = () => {};

            const mats = Array.isArray(child.material) ? child.material : [child.material];
            for (const mat of mats) {
              if (!mat) continue;
              if ('envMapIntensity' in mat) {
                mat.envMapIntensity = 0.72;
              }
              for (const prop of texProps) {
                const tex = mat[prop];
                if (!tex || downsampledTextures.has(tex)) continue;
                downsampledTextures.add(tex);

                if (prop === 'map' && tex.colorSpace !== THREE.SRGBColorSpace) {
                  tex.colorSpace = THREE.SRGBColorSpace;
                }

                const img = tex.image;
                const w = img?.naturalWidth || img?.videoWidth || img?.width || 0;
                const h = img?.naturalHeight || img?.videoHeight || img?.height || 0;
                const maxTexSize = 1024;
                if (img && Math.max(w, h) > maxTexSize && typeof document !== 'undefined') {
                  const scale = maxTexSize / Math.max(w, h);
                  const nw = Math.max(64, Math.round(w * scale));
                  const nh = Math.max(64, Math.round(h * scale));
                  const canvas = document.createElement('canvas');
                  canvas.width = nw;
                  canvas.height = nh;
                  const ctx = canvas.getContext('2d');
                  if (ctx) {
                    ctx.drawImage(img, 0, 0, nw, nh);
                    tex.image = canvas;
                  }
                }
                tex.anisotropy = 4;
                tex.needsUpdate = true;
              }
              if (mat.transparent && (mat.map || mat.alphaMap)) {
                mat.alphaTest = Math.max(mat.alphaTest || 0, 0.35);
                mat.depthWrite = true;
              }
            }
          }
        });

        const boneMap = this._buildBoneMap(modelFbx);
        const mixer = new THREE.AnimationMixer(modelFbx);
        const actions = new Map();

        // Preserve any embedded clips if present on base FBX
        for (const embeddedClip of modelFbx.animations || []) {
          const clean = this._prepareMixamoClip(embeddedClip, boneMap, 'base_clip');
          if (clean && clean.tracks.length > 0) {
            actions.set(clean.name.toLowerCase(), mixer.clipAction(clean));
          }
        }

        if (onStatus) {
          onStatus({ state: 'loading', percent: 88, message: 'Loading Mixamo animations...' });
        }

        // Load Standing Idle, Walking, and Running FBX animations in parallel
        const clipEntries = Object.entries(this.louiseAssets.clips);
        const clipResults = await Promise.allSettled(
          clipEntries.map(async ([slot, url]) => {
            const animFbx = await this.fbxLoader.loadAsync(url);
            const rawClip = animFbx.animations && animFbx.animations[0];
            if (!rawClip) return null;
            const prepared = this._prepareMixamoClip(rawClip, boneMap, slot);
            return { slot, clip: prepared };
          })
        );

        for (const res of clipResults) {
          if (res.status === 'fulfilled' && res.value && res.value.clip.tracks.length > 0) {
            const { slot, clip } = res.value;
            const action = mixer.clipAction(clip);
            actions.set(slot, action);
          }
        }

        const headBone =
          this._findBoneByPattern(modelFbx, /^(mixamorig\d*:?)?head$/i) ||
          this._findBoneByPattern(modelFbx, /head/i);
        const bones = {
          spine:
            this._findBoneByPattern(modelFbx, /^(mixamorig\d*:?)?spine1$/i) ||
            this._findBoneByPattern(modelFbx, /spine/i),
          spine2: this._findBoneByPattern(modelFbx, /^(mixamorig\d*:?)?spine2$/i),
          rightShoulder: this._findBoneByPattern(modelFbx, /^(mixamorig\d*:?)?rightshoulder$/i),
          rightArm: this._findBoneByPattern(modelFbx, /^(mixamorig\d*:?)?rightarm$/i),
          rightForeArm: this._findBoneByPattern(modelFbx, /^(mixamorig\d*:?)?rightforearm$/i),
          rightHand: this._findBoneByPattern(modelFbx, /^(mixamorig\d*:?)?righthand$/i),
          leftShoulder: this._findBoneByPattern(modelFbx, /^(mixamorig\d*:?)?leftshoulder$/i),
          leftArm: this._findBoneByPattern(modelFbx, /^(mixamorig\d*:?)?leftarm$/i),
          leftForeArm: this._findBoneByPattern(modelFbx, /^(mixamorig\d*:?)?leftforearm$/i),
          leftHand: this._findBoneByPattern(modelFbx, /^(mixamorig\d*:?)?lefthand$/i),
        };

        modelFbx.visible = false;
        this.unloadCharacter('louise');
        this.group.add(modelFbx);

        // Soft non-raycasted floor contact shadow under Louise for crisp grounding
        const contactShadow = this._createCharacterContactShadow();
        contactShadow.visible = false;
        this.group.add(contactShadow);

        const record = {
          id: 'louise',
          root: modelFbx,
          contactShadow,
          mixer,
          actions,
          activeAction: null,
          activeClipName: null,
          feetYOffset,
          headBone,
          bones,
          headBaseScale: headBone ? headBone.scale.clone() : new THREE.Vector3(1, 1, 1),
          initialState: {
            position: new THREE.Vector3(0, feetYOffset, 5.1),
            rotation: new THREE.Euler(0, Math.PI, 0),
            visible: false,
            initialClip: 'idle',
          },
        };

        this.characters.set('louise', record);
        this.loadState = 'ready';

        // Start cleanly in Standing Idle (never left in bind T-pose)
        if (actions.has('idle')) {
          this.playClip('louise', 'idle', 0);
        } else if (actions.size > 0) {
          const firstKey = actions.keys().next().value;
          this.playClip('louise', firstKey, 0);
        }
        mixer.update(0.016);

        if (onStatus) {
          onStatus({ state: 'ready', percent: 100, message: 'Character Ready' });
        }
        return record;
      } catch (err) {
        this.loadState = 'failed';
        this.loadError = err;
        console.warn('[CharacterManager] Fallback active — failed to load Louise FBX:', err);
        if (onStatus) {
          onStatus({
            state: 'failed',
            percent: 0,
            message: 'Character optional fallback active (mesh unavailable)',
          });
        }
        return null;
      }
    })();

    return this._louisePromise;
  }

  /**
   * Optional glTF/GLB character loader kept for future secondary NPCs or converted GLB drops.
   */
  async loadCharacterGLB(id, url, options = {}) {
    const gltf = await this.gltfLoader.loadAsync(url);
    const root = gltf.scene;
    root.name = `Character_${id}`;

    if (options.position) {
      root.position.set(options.position[0], options.position[1], options.position[2]);
    }
    if (typeof options.scale === 'number') {
      root.scale.setScalar(options.scale);
    }

    root.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        child.frustumCulled = false;
        child.userData.ignoreRaycast = true;
        child.raycast = () => {};
      }
    });

    const mixer = new THREE.AnimationMixer(root);
    const actions = new Map();
    for (const clip of gltf.animations || []) {
      actions.set(clip.name.toLowerCase(), mixer.clipAction(clip));
    }

    this.unloadCharacter(id);
    this.group.add(root);

    const record = {
      id,
      root,
      mixer,
      actions,
      activeAction: null,
      activeClipName: null,
      feetYOffset: 0,
      headBone: this._findBoneByPattern(root, /head/i),
      headBaseScale: new THREE.Vector3(1, 1, 1),
      initialState: {
        position: root.position.clone(),
        rotation: root.rotation.clone(),
        visible: root.visible,
        initialClip: options.initialClip || 'idle',
      },
    };
    this.characters.set(id, record);
    if (actions.size > 0) this.playClip(id, record.initialState.initialClip, 0);
    return record;
  }

  /**
   * Switches Louise between first-person body shadow mode (head hidden, shifted slightly behind eye)
   * and full visible third-person mode for the escape cinematic.
   *
   * @param {'firstPerson' | 'thirdPerson'} mode
   */
  setLouiseBodyMode(mode) {
    this._bodyMode = mode === 'thirdPerson' ? 'thirdPerson' : 'firstPerson';
    const rec = this.characters.get('louise');
    if (!rec) return;

    if (rec.headBone) {
      if (this._bodyMode === 'firstPerson') {
        rec.headBone.scale.setScalar(0.0001);
      } else {
        rec.headBone.scale.copy(rec.headBaseScale);
      }
    }
  }

  setLouiseVisible(visible) {
    const rec = this.characters.get('louise');
    if (rec) {
      rec.root.visible = Boolean(visible);
      if (rec.contactShadow) rec.contactShadow.visible = Boolean(visible);
    }
  }

  /**
   * Synchronizes Louise's world transform and Idle / Walking / Running animation
   * directly from player motion during both third-person (default) and first-person gameplay.
   *
   * @param {{ speed: number, isSprinting: boolean, playerPos: THREE.Vector3, yaw: number, characterYaw?: number, cameraMode?: string, flashlightOn?: boolean, visible?: boolean }} state
   */
  syncLouiseGameplay(state) {
    const rec = this.characters.get('louise');
    if (!rec) return;

    const targetMode = state.cameraMode === 'firstPerson' ? 'firstPerson' : 'thirdPerson';
    if (this._bodyMode !== targetMode) {
      this.setLouiseBodyMode(targetMode);
    }

    rec.root.visible = state.visible !== false;
    this._flashlightHeld = Boolean(state.flashlightOn && targetMode === 'thirdPerson');

    if (targetMode === 'firstPerson') {
      const fwdX = -Math.sin(state.yaw);
      const fwdZ = -Math.cos(state.yaw);
      const rearPullback = 0.28;
      rec.root.position.set(
        state.playerPos.x - fwdX * rearPullback,
        rec.feetYOffset,
        state.playerPos.z - fwdZ * rearPullback
      );
      rec.root.rotation.set(0, state.yaw + Math.PI, 0);
    } else {
      rec.root.position.set(state.playerPos.x, rec.feetYOffset, state.playerPos.z);
      rec.root.rotation.set(0, state.characterYaw ?? (state.yaw + Math.PI), 0);
    }

    if (rec.contactShadow) {
      rec.contactShadow.visible = rec.root.visible;
      rec.contactShadow.position.set(rec.root.position.x, 0.012, rec.root.position.z);
    }

    let targetClip = 'idle';
    let targetScale = 1.0;

    if (state.speed > 0.35) {
      if (state.isSprinting || state.speed > 5.0) {
        targetClip = 'run';
        targetScale = THREE.MathUtils.clamp(state.speed / 5.4, 0.85, 1.25);
      } else {
        targetClip = 'walk';
        targetScale = THREE.MathUtils.clamp(state.speed / 3.4, 0.78, 1.22);
      }
    }

    if (rec.activeClipName !== targetClip) {
      this.playClip('louise', targetClip, 0.2);
    }
    if (rec.activeAction) {
      rec.activeAction.setEffectiveTimeScale(targetScale);
    }
  }

  /**
   * Triggers a procedural skeletal interaction animation layered over the active Mixamo pose.
   *
   * @param {'drawer' | 'pickup' | 'computer' | 'panel' | 'reader' | 'note'} type
   * @param {THREE.Vector3} targetPos
   * @param {{ sustained?: boolean, duration?: number }} [options]
   */
  triggerInteractionPose(type, targetPos, options = {}) {
    if (!targetPos) return;
    const p = this._interactionPose;
    p.active = true;
    p.type = type || 'pickup';
    p.elapsed = 0;
    p.duration = options.duration || (type === 'computer' ? 1.15 : 1.05);
    p.sustained = Boolean(options.sustained);
    p.releasing = false;
    p.releaseElapsed = 0;
    p.targetPos.copy(targetPos);
  }

  /**
   * Releases a sustained computer/breaker panel operating pose cleanly back to idle.
   */
  clearSustainedInteraction() {
    const p = this._interactionPose;
    if (p.active && p.sustained && !p.releasing) {
      p.sustained = false;
      p.releasing = true;
      p.releaseElapsed = 0;
    }
  }

  /**
   * Writes Louise's right hand bone world position into `out` for accurate flashlight attachment.
   * @returns {boolean} True if Louise's right hand bone is active and visible.
   */
  getLouiseRightHandWorldPos(out = new THREE.Vector3()) {
    const rec = this.characters.get('louise');
    if (!rec || !rec.root.visible || !rec.bones?.rightHand) return false;
    rec.bones.rightHand.getWorldPosition(out);
    return true;
  }

  /**
   * Positions and animates Louise in full visible third-person during the ending escape sequence.
   *
   * @param {{ x: number, y: number, z: number, yaw: number, clip?: string, timeScale?: number }} pose
   */
  syncLouiseCinematic(pose) {
    const rec = this.characters.get('louise');
    if (!rec) return;

    if (this._bodyMode !== 'thirdPerson') {
      this.setLouiseBodyMode('thirdPerson');
    }

    rec.root.visible = true;
    rec.root.position.set(pose.x, pose.y + rec.feetYOffset, pose.z);
    rec.root.rotation.set(0, pose.yaw, 0);
    if (rec.contactShadow) {
      rec.contactShadow.visible = true;
      rec.contactShadow.position.set(pose.x, pose.y + 0.014, pose.z);
    }

    const clip = pose.clip || 'run';
    if (rec.activeClipName !== clip) {
      this.playClip('louise', clip, 0.22);
    }
    if (rec.activeAction) {
      rec.activeAction.setEffectiveTimeScale(pose.timeScale ?? 1.0);
    }
  }

  /**
   * Smoothly cross-fades to the requested animation slot ('idle', 'walk', 'run').
   */
  playClip(id, clipName, fadeSeconds = 0.2, loopMode = THREE.LoopRepeat) {
    const rec = this.characters.get(id);
    if (!rec || rec.actions.size === 0) return false;

    const targetAction = this._resolveAction(rec.actions, clipName);
    if (!targetAction || targetAction === rec.activeAction) {
      return Boolean(targetAction);
    }

    targetAction.reset();
    targetAction.setLoop(loopMode, loopMode === THREE.LoopOnce ? 1 : Infinity);
    targetAction.clampWhenFinished = loopMode === THREE.LoopOnce;
    targetAction.enabled = true;
    targetAction.setEffectiveWeight(1);
    targetAction.play();

    if (rec.activeAction) {
      rec.activeAction.crossFadeTo(targetAction, fadeSeconds, true);
    } else if (fadeSeconds > 0) {
      targetAction.fadeIn(fadeSeconds);
    }

    rec.activeAction = targetAction;
    rec.activeClipName = clipName.toLowerCase();
    return true;
  }

  /**
   * Advances all mounted skeletal AnimationMixers and layers procedural upper-body poses.
   *
   * @param {number} dt
   */
  update(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    for (const rec of this.characters.values()) {
      rec.mixer.update(dt);
    }

    const louise = this.characters.get('louise');
    if (louise && louise.root.visible) {
      this._applyProceduralUpperBody(louise, dt);
    }
  }

  _applyProceduralUpperBody(rec, dt) {
    const bones = rec.bones;
    if (!bones || !bones.rightArm || !bones.rightForeArm || !bones.rightHand) return;

    rec.root.updateMatrixWorld(true);

    // 1. Evaluate procedural interaction blend factor
    const p = this._interactionPose;
    let interactWeight = 0;

    if (p.active) {
      p.elapsed += dt;
      if (p.releasing) {
        p.releaseElapsed += dt;
        interactWeight = Math.max(0, 1 - p.releaseElapsed / 0.24);
        if (p.releaseElapsed >= 0.24) {
          p.active = false;
          interactWeight = 0;
        }
      } else if (p.sustained) {
        interactWeight = Math.min(1, p.elapsed / 0.18);
      } else {
        const fadeIn = Math.min(1, p.elapsed / 0.16);
        const fadeOut = p.elapsed > p.duration - 0.24 ? Math.max(0, (p.duration - p.elapsed) / 0.24) : 1;
        interactWeight = Math.min(fadeIn, fadeOut);
        if (p.elapsed >= p.duration) {
          p.active = false;
          interactWeight = 0;
        }
      }
    }

    // 2. Smoothly blend flashlight hold pose when no physical interaction is overriding the right arm
    const targetFlashBlend = this._flashlightHeld && interactWeight < 0.25 ? 1 : 0;
    this._flashlightBlend += (targetFlashBlend - this._flashlightBlend) * (1 - Math.exp(-10 * dt));

    if (interactWeight > 0.01) {
      this._ikGoalRight.copy(p.targetPos);
      const yaw = rec.root.rotation.y;
      const fwdX = Math.sin(yaw);
      const fwdZ = Math.cos(yaw);
      const rightX = -Math.cos(yaw);
      const rightZ = Math.sin(yaw);

      // Distinct, clearly visible upper-body choreography per interaction type
      if (p.type === 'drawer') {
        // Lean forward, grip drawer handle, then pull smoothly back toward hip
        const phase = Math.min(1, p.elapsed / p.duration);
        const pull = phase < 0.35 ? 0 : Math.sin(((phase - 0.35) / 0.65) * Math.PI);
        this._ikGoalRight.x -= fwdX * pull * 0.28;
        this._ikGoalRight.z -= fwdZ * pull * 0.28;
        if (bones.spine) bones.spine.rotation.x += 0.24 * interactWeight;
        if (bones.spine2) bones.spine2.rotation.x += 0.14 * interactWeight;
      } else if (p.type === 'pickup' || p.type === 'note') {
        // Lean forward clearly and reach hand directly toward keycard / note, then draw back
        const phase = Math.min(1, p.elapsed / p.duration);
        const tuck = phase > 0.62 ? (phase - 0.62) / 0.38 : 0;
        this._ikGoalRight.x -= fwdX * tuck * 0.25;
        this._ikGoalRight.z -= fwdZ * tuck * 0.25;
        this._ikGoalRight.y += tuck * 0.18;
        if (bones.spine) bones.spine.rotation.x += 0.3 * interactWeight;
        if (bones.spine2) bones.spine2.rotation.x += 0.16 * interactWeight;
      } else if (p.type === 'reader') {
        // Raise arm up to access reader height and tap/swipe held keycard badge against reader
        const phase = Math.min(1, p.elapsed / p.duration);
        const tapArc = Math.sin(phase * Math.PI * 2.0) * 0.14;
        this._ikGoalRight.y = Math.max(1.22, p.targetPos.y);
        this._ikGoalRight.x += rightX * tapArc;
        this._ikGoalRight.z += rightZ * tapArc;
        if (bones.spine) bones.spine.rotation.x += 0.1 * interactWeight;
      } else if (p.type === 'panel') {
        // Reach forward & upward, pressing/flipping switch positions
        const tap = Math.sin(p.elapsed * 10.5) * 0.08;
        this._ikGoalRight.y = Math.max(1.18, p.targetPos.y) + tap;
        if (bones.spine) bones.spine.rotation.x += 0.12 * interactWeight;
      } else if (p.type === 'computer') {
        // Two-handed keyboard / console typing motion in front of chest/screen
        const typeTapR = Math.sin(p.elapsed * 18.0) * 0.055;
        const typeTapL = Math.cos(p.elapsed * 18.0) * 0.055;
        this._ikGoalRight.y = Math.min(p.targetPos.y, 1.08) + typeTapR;
        this._ikGoalRight.x -= rightX * 0.14;
        this._ikGoalRight.z -= rightZ * 0.14;

        this._ikGoalLeft.copy(p.targetPos);
        this._ikGoalLeft.y = Math.min(p.targetPos.y, 1.08) + typeTapL;
        this._ikGoalLeft.x += rightX * 0.16;
        this._ikGoalLeft.z += rightZ * 0.16;

        if (bones.spine) bones.spine.rotation.x += 0.14 * interactWeight;
        if (bones.leftArm && bones.leftForeArm && bones.leftHand) {
          this._aimLimbTowardTarget(bones.leftArm, bones.leftForeArm, this._ikGoalLeft, interactWeight * 0.9);
          this._aimLimbTowardTarget(bones.leftForeArm, bones.leftHand, this._ikGoalLeft, interactWeight * 0.96);
        }
      }

      if (bones.rightShoulder) {
        this._aimLimbTowardTarget(bones.rightShoulder, bones.rightArm, this._ikGoalRight, interactWeight * 0.35);
      }
      this._aimLimbTowardTarget(bones.rightArm, bones.rightForeArm, this._ikGoalRight, interactWeight * 0.92);
      this._aimLimbTowardTarget(bones.rightForeArm, bones.rightHand, this._ikGoalRight, interactWeight * 0.98);
    } else if (this._flashlightBlend > 0.01 && this._bodyMode === 'thirdPerson') {
      const yaw = rec.root.rotation.y;
      this._flashAimTarget.set(
        rec.root.position.x + Math.sin(yaw) * 1.15 - Math.cos(yaw) * 0.22,
        1.22,
        rec.root.position.z + Math.cos(yaw) * 1.15 + Math.sin(yaw) * 0.22
      );
      this._aimLimbTowardTarget(
        bones.rightArm,
        bones.rightForeArm,
        this._flashAimTarget,
        this._flashlightBlend * 0.42
      );
      this._aimLimbTowardTarget(
        bones.rightForeArm,
        bones.rightHand,
        this._flashAimTarget,
        this._flashlightBlend * 0.68
      );
    }

    rec.root.updateMatrixWorld(true);

    // Show visible security badge held in Louise's right hand during card-tap animations
    if (this._heldBadge) {
      const showCard = p.active && p.type === 'reader' && interactWeight > 0.25 && this._bodyMode === 'thirdPerson';
      this._heldBadge.visible = showCard;
      if (showCard && bones.rightHand) {
        bones.rightHand.getWorldPosition(this._heldBadge.position);
        this._heldBadge.rotation.set(0.25, rec.root.rotation.y, 0.15);
      }
    }
  }

  /**
   * World-space bone aiming helper: rotates `bone` so the vector (bone -> childBone)
   * aligns smoothly toward `targetPos`, independent of FBX local bone axis conventions.
   */
  _aimLimbTowardTarget(bone, childBone, targetPos, weight) {
    if (!bone || !childBone || !bone.parent || weight <= 0.001) return;

    bone.getWorldPosition(this._ikPosA);
    childBone.getWorldPosition(this._ikPosB);

    this._ikCurDir.subVectors(this._ikPosB, this._ikPosA);
    if (this._ikCurDir.lengthSq() < 1e-6) return;
    this._ikCurDir.normalize();

    this._ikDesDir.subVectors(targetPos, this._ikPosA);
    if (this._ikDesDir.lengthSq() < 1e-6) return;
    this._ikDesDir.normalize();

    this._ikDeltaQ.setFromUnitVectors(this._ikCurDir, this._ikDesDir);
    bone.getWorldQuaternion(this._ikWorldQ);
    bone.parent.getWorldQuaternion(this._ikParentQ);

    this._ikTargetQ.copy(this._ikParentQ).invert().multiply(this._ikDeltaQ).multiply(this._ikWorldQ);
    bone.quaternion.slerp(this._ikTargetQ, THREE.MathUtils.clamp(weight, 0, 1));
    bone.updateMatrixWorld(true);
  }

  /**
   * Resets Louise cleanly to spawn state without reloading the 47 MB FBX assets.
   */
  reset() {
    this._interactionPose.active = false;
    this._interactionPose.sustained = false;
    this._flashlightHeld = false;
    this._flashlightBlend = 0;
    if (this._heldBadge) this._heldBadge.visible = false;
    this.setLouiseBodyMode('thirdPerson');
    for (const rec of this.characters.values()) {
      rec.root.position.copy(rec.initialState.position);
      rec.root.rotation.copy(rec.initialState.rotation);
      rec.root.visible = rec.initialState.visible;
      if (rec.contactShadow) rec.contactShadow.visible = rec.initialState.visible;
      if (rec.actions.size > 0) {
        this.playClip(rec.id, rec.initialState.initialClip, 0);
        if (rec.activeAction) {
          rec.activeAction.setEffectiveTimeScale(1);
        }
        rec.mixer.update(0.016);
      }
    }
  }

  unloadCharacter(id) {
    const existing = this.characters.get(id);
    if (!existing) return;
    existing.mixer.stopAllAction();
    this.group.remove(existing.root);
    if (existing.contactShadow) {
      this.group.remove(existing.contactShadow);
    }
    this.characters.delete(id);
  }

  _createCharacterContactShadow() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    g.addColorStop(0.0, 'rgba(5, 4, 8, 0.72)');
    g.addColorStop(0.5, 'rgba(5, 4, 8, 0.34)');
    g.addColorStop(1.0, 'rgba(5, 4, 8, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.76, 0.76),
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.userData.ignoreRaycast = true;
    mesh.raycast = () => {};
    return mesh;
  }

  _loadFbxWithProgress(url, onPct) {
    return new Promise((resolve, reject) => {
      this.fbxLoader.load(
        url,
        (fbx) => resolve(fbx),
        (xhr) => {
          if (onPct && xhr && xhr.lengthComputable && xhr.total > 0) {
            onPct((xhr.loaded / xhr.total) * 100);
          }
        },
        (err) => reject(err)
      );
    });
  }

  _buildBoneMap(root) {
    const exact = new Set();
    const normalized = new Map();
    // Always prioritize skeletal Bones before non-bone meshes/groups
    root.traverse((obj) => {
      if (!obj.name || !obj.isBone) return;
      const san = THREE.PropertyBinding.sanitizeNodeName(obj.name);
      exact.add(obj.name);
      exact.add(san);
      const norm = this._normalizeBoneKey(obj.name);
      if (norm && !normalized.has(norm)) {
        normalized.set(norm, san || obj.name);
      }
    });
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
    return { exact, normalized };
  }

  _normalizeBoneKey(name) {
    return String(name)
      .replace(/^mixamorig\d*[:._-]*/i, '')
      .replace(/[\s_.:-]+/g, '')
      .toLowerCase();
  }

  /**
   * Aligns Mixamo animation tracks to Louise's skeleton and locks Hips XZ translation
   * (while preserving vertical Y hip bounce) so root motion never slides or snaps back.
   */
  _prepareMixamoClip(rawClip, boneMap, slotName) {
    const validTracks = [];

    for (const track of rawClip.tracks) {
      const dotIdx = track.name.lastIndexOf('.');
      if (dotIdx <= 0) continue;

      const rawNode = track.name.slice(0, dotIdx);
      const prop = track.name.slice(dotIdx + 1);

      let mappedNode = rawNode;
      if (!boneMap.exact.has(rawNode)) {
        const alt = boneMap.normalized.get(this._normalizeBoneKey(rawNode));
        if (!alt) continue;
        mappedNode = alt;
      }

      const cloned = track.clone();
      cloned.name = `${mappedNode}.${prop}`;

      // Keep vertical pelvis bounce while locking horizontal XZ root translation in place
      if (prop === 'position' && /hips$/i.test(this._normalizeBoneKey(mappedNode))) {
        const vals = cloned.values;
        if (vals.length >= 3) {
          const baseX = vals[0];
          const baseZ = vals[2];
          for (let i = 0; i < vals.length; i += 3) {
            vals[i] = baseX;
            vals[i + 2] = baseZ;
          }
        }
      }

      validTracks.push(cloned);
    }

    const cleanClip = new THREE.AnimationClip(slotName, rawClip.duration, validTracks);
    cleanClip.optimize();
    return cleanClip;
  }

  _resolveAction(actions, name) {
    const query = (name || '').toLowerCase();
    if (actions.has(query)) return actions.get(query);
    for (const [key, action] of actions.entries()) {
      if (key.includes(query)) return action;
    }
    return actions.values().next().value || null;
  }

  _findBoneByPattern(root, regex) {
    let found = null;
    root.traverse((obj) => {
      if (!found && obj.isBone && regex.test(obj.name)) {
        found = obj;
      }
    });
    return found;
  }
}

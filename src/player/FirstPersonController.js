import * as THREE from 'three';

/**
 * FirstPersonController manages:
 * - Pointer Lock mouse look using YXZ Euler order (prevents gimbal lock & horizon roll)
 * - Camera-relative XZ WASD + Arrow movement with Shift sprint and smooth inertia
 * - Collision resolution via ColliderSystem (circle-vs-AABB wall sliding)
 * - Handheld tactical SpotLight flashlight toggled via [F] with real-time shadow casting
 *
 * Computer Graphics Concepts Demonstrated:
 * - Euler Order ('YXZ'): Applying yaw around world Y before local pitch around X guarantees
 *   the camera up-vector stays upright without quaternion roll drift.
 * - Basis Vector Projection: Camera forward/right vectors are projected onto Y=0 and
 *   renormalized so looking vertically does not alter horizontal ground speed.
 */
export class FirstPersonController {
  /**
   * @param {THREE.PerspectiveCamera} camera
   * @param {THREE.Scene} scene
   * @param {HTMLElement} domElement
   * @param {import('../engine/ColliderSystem.js').ColliderSystem} colliders
   */
  constructor(camera, scene, domElement, colliders) {
    this.camera = camera;
    this.scene = scene;
    this.domElement = domElement;
    this.colliders = colliders;

    // Eye height and collision cylinder radius (meters)
    this.eyeHeight = 1.68;
    this.playerRadius = 0.36;
    this.walkSpeed = 4.2;
    this.sprintSpeed = 6.5;

    // Player world position (XZ = center on floor, Y = eye height)
    this.spawnPosition = new THREE.Vector3(0, this.eyeHeight, 5.1);
    this.position = this.spawnPosition.clone();

    // Orientation & camera perspective mode ('thirdPerson' default, [V] toggles 'firstPerson')
    this.cameraMode = 'thirdPerson';
    this.yaw = 0;   // camera look yaw (0 faces -Z)
    this.pitch = -0.14;
    this.characterYaw = Math.PI; // Mixamo +Z forward -> Math.PI faces -Z
    this.sensitivity = 1.0;
    this.camera.rotation.order = 'YXZ';

    // Third-person spring-arm orbit state
    this._thirdPersonMaxDist = 2.45;
    this._camDistance = 2.45;
    this._camRaycaster = new THREE.Raycaster();
    this._camPivot = new THREE.Vector3();
    this._camIdealDir = new THREE.Vector3();
    this._shoulderStart = new THREE.Vector3();
    this._shoulderTarget = new THREE.Vector3();
    this._handForward = new THREE.Vector3();
    this._interactionTurnTargetYaw = null;
    this._interactionTurnTimer = 0;

    // Movement & head-bob state
    this.keys = new Set();
    this.velocity = new THREE.Vector3();
    this.bobPhase = 0;
    this.stepAccumulator = 0;
    this.enabled = false;
    this.isLocked = false;

    // Reusable scratch vectors to avoid per-frame GC allocations
    this._forward = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._moveDir = new THREE.Vector3();
    this._lookDir = new THREE.Vector3();
    this._flashOffset = new THREE.Vector3();
    this._flashTargetPos = new THREE.Vector3();
    this._handPosCache = null;

    // Visible handheld tactical flashlight mesh for third-person character view
    this._flashlightMesh = this._createFlashlightMesh();
    this._flashlightMesh.visible = false;
    this.scene.add(this._flashlightMesh);

    // Flashlight SpotLight (toggled with 'F') — neutral white optical beam with realistic falloff
    this.flashlightOn = false;
    this.flashlight = new THREE.SpotLight(0xf8f6f0, 0, 34, Math.PI / 4.3, 0.72, 1.25);
    this.flashlight.castShadow = true;
    this.flashlight.shadow.mapSize.set(1024, 1024);
    this.flashlight.shadow.camera.near = 0.25;
    this.flashlight.shadow.camera.far = 28;
    this.flashlight.shadow.bias = -0.0004;
    this.flashlight.shadow.normalBias = 0.02;
    this.scene.add(this.flashlight, this.flashlight.target);

    // Subtle additive volumetric beam cone (strictly non-raycasted)
    this._beamMat = new THREE.MeshBasicMaterial({
      color: 0xf4ead8,
      transparent: true,
      opacity: 0.042,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beamGeo = new THREE.CylinderGeometry(0.04, 0.78, 2.7, 18, 1, true);
    beamGeo.translate(0, -1.35, 0);
    beamGeo.rotateX(Math.PI / 2);
    this._flashlightCone = new THREE.Mesh(beamGeo, this._beamMat);
    this._flashlightCone.visible = false;
    this._flashlightCone.userData.ignoreRaycast = true;
    this._flashlightCone.raycast = () => {};
    this.scene.add(this._flashlightCone);

    // Callbacks hooked by main orchestration
    this.onFlashlightToggle = null;
    this.onCameraModeChange = null;
    this.onPointerLockLost = null;
    this.onPauseRequested = null;
    this.onStep = null;
    this.onInteract = null;
    this.onHintRequested = null;
    this.onJournalRequested = null;

    this._bindEvents();
    this.syncCameraImmediate();
  }

  _createFlashlightMesh() {
    const grp = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.02, 0.2, 10),
      new THREE.MeshStandardMaterial({ color: 0x181519, metalness: 0.85, roughness: 0.3 })
    );
    body.rotation.x = Math.PI / 2;
    const head = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.024, 0.055, 12),
      new THREE.MeshStandardMaterial({ color: 0x8d723e, metalness: 0.82, roughness: 0.28 })
    );
    head.rotation.x = Math.PI / 2;
    head.position.z = 0.11;
    const lens = new THREE.Mesh(
      new THREE.CircleGeometry(0.026, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff3d8 })
    );
    lens.position.z = 0.139;
    grp.add(body, head, lens);
    grp.traverse((c) => {
      if (c.isMesh) {
        c.userData.ignoreRaycast = true;
        c.raycast = () => {};
      }
    });
    return grp;
  }

  _bindEvents() {
    this._onKeyDown = (e) => {
      // Never intercept keyboard shortcuts while user is typing in a terminal text input
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.code === 'KeyP' && !e.repeat) {
        if (this.onPauseRequested) this.onPauseRequested();
        return;
      }

      if (e.code === 'KeyJ' && !e.repeat) {
        if (this.onJournalRequested) {
          e.preventDefault();
          this.onJournalRequested();
        }
        return;
      }

      if (!this.enabled) return;

      if (e.code === 'KeyF' && !e.repeat) {
        this.toggleFlashlight();
        return;
      }
      if (e.code === 'KeyV' && !e.repeat) {
        this.toggleCameraMode();
        return;
      }
      if (e.code === 'KeyE' && !e.repeat) {
        if (this.onInteract) this.onInteract();
        return;
      }
      if (e.code === 'KeyH' && !e.repeat) {
        if (this.onHintRequested) this.onHintRequested();
        return;
      }

      this.keys.add(e.code);
    };

    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
    };

    this._onMouseMove = (e) => {
      if (!this.enabled || !this.isLocked) return;
      const baseScale = 0.0021 * this.sensitivity;
      this.yaw -= e.movementX * baseScale;
      this.pitch -= e.movementY * baseScale;

      const minPitch = this.cameraMode === 'thirdPerson' ? -0.62 : (-84 * Math.PI) / 180;
      const maxPitch = this.cameraMode === 'thirdPerson' ? 0.88 : (84 * Math.PI) / 180;
      this.pitch = Math.max(minPitch, Math.min(maxPitch, this.pitch));
    };

    this._onPointerLockChange = () => {
      const locked = document.pointerLockElement === this.domElement;
      this.isLocked = locked;
      if (!locked && this.enabled && this.onPointerLockLost) {
        this.onPointerLockLost();
      }
    };

    this._onWindowBlur = () => {
      this.keys.clear();
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    document.addEventListener('mousemove', this._onMouseMove);
    document.addEventListener('pointerlockchange', this._onPointerLockChange);
    window.addEventListener('blur', this._onWindowBlur);
  }

  /**
   * Requests Pointer Lock on the WebGL canvas safely.
   */
  requestLock() {
    try {
      const promise = this.domElement.requestPointerLock();
      if (promise && typeof promise.catch === 'function') {
        promise.catch(() => {
          // Pointer lock may be blocked in automated/non-gesture contexts; handled gracefully
        });
      }
    } catch {
      // Ignore unsupported environment error
    }
  }

  exitLock() {
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
    this.isLocked = false;
  }

  setEnabled(active) {
    this.enabled = active;
    if (!active) {
      this.keys.clear();
      this.velocity.set(0, 0, 0);
    }
  }

  setSensitivity(val) {
    this.sensitivity = Math.max(0.2, Math.min(3.0, val));
  }

  resetToSpawn() {
    this.position.copy(this.spawnPosition);
    this.yaw = 0;
    this.pitch = this.cameraMode === 'thirdPerson' ? -0.14 : -0.04;
    this.characterYaw = Math.PI;
    this._camDistance = this._thirdPersonMaxDist;
    this._interactionTurnTargetYaw = null;
    this._interactionTurnTimer = 0;
    this.velocity.set(0, 0, 0);
    this.syncCameraImmediate();
  }

  /**
   * Switches between Third-Person (default) and First-Person camera perspectives via [V].
   * @param {'thirdPerson' | 'firstPerson'} [forceMode]
   */
  toggleCameraMode(forceMode) {
    const next =
      forceMode === 'firstPerson' || forceMode === 'thirdPerson'
        ? forceMode
        : this.cameraMode === 'thirdPerson'
          ? 'firstPerson'
          : 'thirdPerson';
    if (next === this.cameraMode) return;

    this.cameraMode = next;
    if (next === 'thirdPerson') {
      this.pitch = THREE.MathUtils.clamp(this.pitch, -0.62, 0.88);
      this._camDistance = this._thirdPersonMaxDist;
    } else {
      this.characterYaw = this.yaw + Math.PI;
    }
    this.syncCameraImmediate();
    if (this.onCameraModeChange) {
      this.onCameraModeChange(this.cameraMode);
    }
  }

  /**
   * Smoothly rotates Louise to face an interactive world object (e.g., terminal, drawer, reader).
   */
  faceWorldPoint(targetPos) {
    if (!targetPos) return;
    const dx = targetPos.x - this.position.x;
    const dz = targetPos.z - this.position.z;
    if (dx * dx + dz * dz > 1e-4) {
      this._interactionTurnTargetYaw = Math.atan2(dx, dz);
      this._interactionTurnTimer = 0.9;
    }
  }

  setHandWorldPosition(pos) {
    if (!pos) {
      this._handPosCache = null;
      return;
    }
    if (!this._handPosCache) this._handPosCache = new THREE.Vector3();
    this._handPosCache.copy(pos);
    this._updateFlashlightTransform();
  }

  /**
   * Attaches circular optical gobo and vertical gradient haze maps to the player's flashlight.
   */
  setFlashlightTextures(beamTex, shaftTex) {
    if (beamTex) this.flashlight.map = beamTex;
    if (shaftTex && this._beamMat) {
      this._beamMat.map = shaftTex;
      this._beamMat.needsUpdate = true;
    }
  }

  toggleFlashlight(forceState) {
    this.flashlightOn = typeof forceState === 'boolean' ? forceState : !this.flashlightOn;
    this.flashlight.intensity = this.flashlightOn ? 82 : 0;
    if (this._flashlightCone) {
      this._flashlightCone.visible = this.flashlightOn;
    }
    if (this._flashlightMesh) {
      this._flashlightMesh.visible = this.flashlightOn && this.cameraMode === 'thirdPerson';
    }
    if (this.onFlashlightToggle) {
      this.onFlashlightToggle(this.flashlightOn);
    }
  }

  /**
   * Returns normalized camera forward direction vector.
   */
  getLookDirection(out = this._lookDir) {
    this.camera.getWorldDirection(out);
    return out;
  }

  /**
   * Returns normalized horizontal forward direction Louise is currently facing.
   */
  getCharacterForward(out = new THREE.Vector3()) {
    out.set(Math.sin(this.characterYaw), 0, Math.cos(this.characterYaw)).normalize();
    return out;
  }

  /**
   * Returns current player world motion snapshot for rigged character synchronization.
   */
  getMotionState() {
    return {
      speed: Math.hypot(this.velocity.x, this.velocity.z),
      isSprinting: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      playerPos: this.position,
      yaw: this.yaw,
      characterYaw: this.characterYaw,
      cameraMode: this.cameraMode,
      flashlightOn: this.flashlightOn,
    };
  }

  syncCameraImmediate() {
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    if (this.cameraMode === 'thirdPerson') {
      this._applyThirdPersonCamera(0.016, 0, true);
    } else {
      this.camera.position.copy(this.position);
    }
    this.camera.updateMatrixWorld();
    this._updateFlashlightTransform();
  }

  _applyThirdPersonCamera(dt, bobOffset = 0, immediate = false) {
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    const cosP = Math.cos(this.pitch);
    const sinP = Math.sin(this.pitch);

    // Over-the-right-shoulder pivot at chest/collar height (keeps center crosshair clear of Louise)
    this._shoulderStart.set(this.position.x, 1.44 + bobOffset * 0.5, this.position.z);
    const desiredShoulder = 0.34;
    this._shoulderTarget.set(
      this._shoulderStart.x + cosY * desiredShoulder,
      this._shoulderStart.y,
      this._shoulderStart.z - sinY * desiredShoulder
    );

    // Clamp shoulder pivot away from immediate side wall occlusion
    this._camIdealDir.subVectors(this._shoulderTarget, this._shoulderStart).normalize();
    this._camRaycaster.set(this._shoulderStart, this._camIdealDir);
    this._camRaycaster.near = 0.05;
    this._camRaycaster.far = desiredShoulder + 0.16;
    const sHits = this._camRaycaster.intersectObjects(this.scene.children, true);
    let safeShoulderDist = desiredShoulder;
    for (const h of sHits) {
      if (!h.object.visible || h.object.userData.ignoreRaycast || h.object.material?.transparent) continue;
      safeShoulderDist = Math.max(0.06, h.distance - 0.14);
      break;
    }

    this._camPivot.set(
      this._shoulderStart.x + cosY * safeShoulderDist,
      this._shoulderStart.y,
      this._shoulderStart.z - sinY * safeShoulderDist
    );

    // Backward orbit vector from look direction (YXZ Euler: forward is (-sinY*cosP, sinP, -cosY*cosP))
    this._camIdealDir.set(sinY * cosP, -sinP, cosY * cosP).normalize();

    this._camRaycaster.set(this._camPivot, this._camIdealDir);
    this._camRaycaster.near = 0.12;
    this._camRaycaster.far = this._thirdPersonMaxDist + 0.25;
    const hits = this._camRaycaster.intersectObjects(this.scene.children, true);

    let maxSafeDist = this._thirdPersonMaxDist;
    for (const h of hits) {
      if (!h.object.visible || h.object.userData.ignoreRaycast || h.object.material?.transparent) continue;
      maxSafeDist = Math.max(0.42, h.distance - 0.2);
      break;
    }

    if (immediate) {
      this._camDistance = maxSafeDist;
    } else {
      const rate = maxSafeDist < this._camDistance ? 20 : 7;
      this._camDistance = THREE.MathUtils.lerp(this._camDistance, maxSafeDist, 1 - Math.exp(-rate * dt));
    }

    const desiredX = this._camPivot.x + this._camIdealDir.x * this._camDistance;
    const desiredY = this._camPivot.y + this._camIdealDir.y * this._camDistance + 0.24 * (this._camDistance / this._thirdPersonMaxDist);
    const desiredZ = this._camPivot.z + this._camIdealDir.z * this._camDistance;

    // Keep camera safely inside room floor/ceiling bounds
    const maxCeilY = desiredZ > -34.2 ? 3.22 : 6.0;
    this.camera.position.set(
      desiredX,
      THREE.MathUtils.clamp(desiredY, 0.36, maxCeilY),
      desiredZ
    );
  }

  _updateFlashlightTransform() {
    if (this._flashlightMesh) {
      this._flashlightMesh.visible = this.flashlightOn && this.cameraMode === 'thirdPerson';
    }

    if (this.cameraMode === 'thirdPerson') {
      // Anchor flashlight to Louise's right hand bone world pos and align with movement/facing
      if (this._handPosCache) {
        this._flashOffset.copy(this._handPosCache);
      } else {
        const rx = Math.cos(this.characterYaw);
        const rz = -Math.sin(this.characterYaw);
        this._flashOffset.set(
          this.position.x - rx * 0.24 + Math.sin(this.characterYaw) * 0.28,
          1.12,
          this.position.z - rz * 0.24 + Math.cos(this.characterYaw) * 0.28
        );
      }

      const aimPitch = THREE.MathUtils.clamp(this.pitch * 0.45, -0.35, 0.28);
      this._handForward.set(
        Math.sin(this.characterYaw) * Math.cos(aimPitch),
        aimPitch - 0.05,
        Math.cos(this.characterYaw) * Math.cos(aimPitch)
      ).normalize();

      this.flashlight.position.copy(this._flashOffset);
      this._flashTargetPos.copy(this._flashOffset).addScaledVector(this._handForward, 6.0);
      this.flashlight.target.position.copy(this._flashTargetPos);
      this.flashlight.target.updateMatrixWorld();

      if (this._flashlightMesh) {
        this._flashlightMesh.position.copy(this._flashOffset);
        this._flashlightMesh.lookAt(this._flashTargetPos);
      }
      if (this._flashlightCone) {
        this._flashlightCone.position.copy(this._flashOffset);
        this._flashlightCone.lookAt(this._flashTargetPos);
      }
      return;
    }

    this.camera.getWorldDirection(this._lookDir);
    this._right.crossVectors(this._lookDir, this.camera.up).normalize();

    // Offset flashlight slightly down and right in first-person mode
    this._flashOffset
      .copy(this.camera.position)
      .addScaledVector(this._right, 0.16)
      .add(new THREE.Vector3(0, -0.15, 0));

    this.flashlight.position.copy(this._flashOffset);
    this._flashTargetPos.copy(this.camera.position).addScaledVector(this._lookDir, 6.0);
    this.flashlight.target.position.copy(this._flashTargetPos);
    this.flashlight.target.updateMatrixWorld();

    if (this._flashlightCone) {
      this._flashlightCone.position.copy(this._flashOffset);
      this._flashlightCone.lookAt(this._flashTargetPos);
    }
  }

  /**
   * Advances movement, collision resolution, character facing, spring-arm camera, and flashlight tracking.
   * @param {number} dt - Frame delta time in seconds.
   */
  update(dt) {
    if (!this.enabled) return;

    // Apply orientation
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');

    // Compute camera-relative horizontal basis vectors
    this.camera.getWorldDirection(this._forward);
    this._forward.y = 0;
    if (this._forward.lengthSq() > 1e-6) this._forward.normalize();

    this._right.crossVectors(this._forward, THREE.Object3D.DEFAULT_UP).normalize();

    // Sample WASD + Arrow keys
    this._moveDir.set(0, 0, 0);
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) this._moveDir.add(this._forward);
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) this._moveDir.sub(this._forward);
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) this._moveDir.add(this._right);
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) this._moveDir.sub(this._right);

    const isMoving = this._moveDir.lengthSq() > 1e-6;
    const isSprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const targetSpeed = isSprinting ? this.sprintSpeed : this.walkSpeed;

    if (isMoving) {
      this._moveDir.normalize().multiplyScalar(targetSpeed);
    }

    // Smooth exponential velocity damping
    const accel = 1 - Math.exp(-14 * dt);
    this.velocity.lerp(this._moveDir, accel);

    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;

    // Resolve XZ collisions against walls and lab furniture
    this.colliders.resolveCollisions(this.position, this.playerRadius);

    // Natural directional turning toward movement vector (or interaction target when stationary)
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (this.cameraMode === 'firstPerson') {
      this.characterYaw = this.yaw + Math.PI;
    } else if (isMoving && horizSpeed > 0.2) {
      this._interactionTurnTimer = 0;
      const desiredCharYaw = Math.atan2(this.velocity.x, this.velocity.z);
      const diff = Math.atan2(
        Math.sin(desiredCharYaw - this.characterYaw),
        Math.cos(desiredCharYaw - this.characterYaw)
      );
      this.characterYaw += diff * (1 - Math.exp(-12 * dt));
    } else if (this._interactionTurnTimer > 0 && this._interactionTurnTargetYaw !== null) {
      this._interactionTurnTimer = Math.max(0, this._interactionTurnTimer - dt);
      const diff = Math.atan2(
        Math.sin(this._interactionTurnTargetYaw - this.characterYaw),
        Math.cos(this._interactionTurnTargetYaw - this.characterYaw)
      );
      this.characterYaw += diff * (1 - Math.exp(-14 * dt));
    }

    // Subtle stride phase & footstep audio triggers synchronized with walk/sprint stride
    if (horizSpeed > 0.35) {
      const bobFreq = isSprinting ? 12.5 : 8.5;
      const strideLength = isSprinting ? 1.95 : 1.72;
      this.bobPhase += dt * bobFreq;
      this.stepAccumulator += horizSpeed * dt;
      if (this.stepAccumulator >= strideLength) {
        this.stepAccumulator = 0;
        if (this.onStep) this.onStep(isSprinting);
      }
    } else {
      this.bobPhase = 0;
      this.stepAccumulator = 0;
    }

    const bobOffset = horizSpeed > 0.35 ? Math.sin(this.bobPhase) * 0.032 : 0;
    if (this.cameraMode === 'thirdPerson') {
      this._applyThirdPersonCamera(dt, bobOffset, false);
    } else {
      this.camera.position.set(this.position.x, this.eyeHeight + bobOffset, this.position.z);
    }

    this._updateFlashlightTransform();
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    document.removeEventListener('mousemove', this._onMouseMove);
    document.removeEventListener('pointerlockchange', this._onPointerLockChange);
    window.removeEventListener('blur', this._onWindowBlur);
  }
}

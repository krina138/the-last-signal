import * as THREE from 'three';

/**
 * InteractionSystem implements raycast-based 3D object picking and proximity/hover
 * visual feedback for interactive puzzle objects.
 *
 * Computer Graphics Concepts Demonstrated:
 * - Screen-Space to World-Space Raycasting: Casts a ray from NDC (0, 0) through the
 *   camera's inverse projection-view matrix via THREE.Raycaster to test triangle
 *   intersections with interactive meshes.
 * - Occlusion Testing: Intersects the same ray against solid scene geometry (walls,
 *   closed doors, furniture) so nearer occluders prevent interacting through walls.
 * - Proximity & Hover Highlighting: Modulates material emissive color/intensity and
 *   optional indicator meshes in real time based on distance and ray-hit state.
 */
export class InteractionSystem {
  /**
   * @param {THREE.Camera} camera
   * @param {THREE.Scene} scene
   */
  constructor(camera, scene) {
    this.camera = camera;
    this.scene = scene;
    this.raycaster = new THREE.Raycaster();
    this.ndcCenter = new THREE.Vector2(0, 0);

    /** @type {Array<Object>} */
    this.items = [];
    this.activeTarget = null;
    this.activeHitPoint = new THREE.Vector3();
    this._hasActiveHitPoint = false;
    this._tempPos = new THREE.Vector3();
    this._tempBox = new THREE.Box3();
    this._camFwdXZ = new THREE.Vector3();
    this._chestPos = new THREE.Vector3();
    this._toItemXZ = new THREE.Vector3();
    this._losDir = new THREE.Vector3();
    this._losRaycaster = new THREE.Raycaster();
  }

  /**
   * Registers an interactive 3D object.
   * @param {Object} config
   * @param {string} config.id
   * @param {THREE.Object3D} config.object3D - Root object whose descendants are raycasted.
   * @param {string} config.badge
   * @param {string | (() => string)} config.prompt
   * @param {number} [config.maxDistance=3.2]
   * @param {number} [config.glowDistance=4.2]
   * @param {Array<THREE.Mesh>} [config.highlightMeshes]
   * @param {THREE.Color | number} [config.highlightColor=0xa18449]
   * @param {() => void} config.onInteract
   */
  register(config) {
    const highlightColor = new THREE.Color(config.highlightColor ?? 0xa18449);
    const entries = [];

    const targets = config.highlightMeshes || this._collectMeshes(config.object3D);
    for (const mesh of targets) {
      if (!mesh.material || Array.isArray(mesh.material)) continue;
      // Clone shared material once so highlighting one prop never affects non-interactive props
      if (!mesh.userData._uniqueHighlightMat) {
        mesh.material = mesh.material.clone();
        mesh.userData._uniqueHighlightMat = true;
      }
      entries.push({
        material: mesh.material,
        baseEmissive: mesh.material.emissive ? mesh.material.emissive.clone() : new THREE.Color(0x000000),
        baseIntensity: mesh.material.emissiveIntensity ?? 0,
      });
    }

    // Tag all descendant meshes so raycast hits resolve back to all registered interactables on this object
    config.object3D.traverse((child) => {
      if (child.isMesh) {
        if (!Array.isArray(child.userData.interactableIds)) {
          child.userData.interactableIds = [];
        }
        if (!child.userData.interactableIds.includes(config.id)) {
          child.userData.interactableIds.push(config.id);
        }
      }
    });

    const item = {
      id: config.id,
      object3D: config.object3D,
      badge: config.badge,
      prompt: config.prompt,
      locked: config.locked ?? (() => false),
      enabled: config.enabled ?? (() => true),
      maxDistance: config.maxDistance ?? 3.2,
      glowDistance: config.glowDistance ?? 4.2,
      highlightColor,
      highlightEntries: entries,
      onInteract: config.onInteract,
    };

    this.items.push(item);
    return item;
  }

  _collectMeshes(root) {
    const list = [];
    root.traverse((c) => {
      if (c.isMesh) list.push(c);
    });
    return list;
  }

  _findById(id) {
    return this.items.find((it) => it.id === id) || null;
  }

  _isHierarchyVisible(obj) {
    let cur = obj;
    while (cur) {
      if (!cur.visible) return false;
      cur = cur.parent;
    }
    return true;
  }

  _isDescendantOf(obj, ancestor) {
    let cur = obj;
    while (cur) {
      if (cur === ancestor) return true;
      cur = cur.parent;
    }
    return false;
  }

  _getObjectCenter(object3D, out) {
    object3D.updateWorldMatrix(true, true);
    this._tempBox.setFromObject(object3D);
    if (!this._tempBox.isEmpty()) {
      return this._tempBox.getCenter(out);
    }
    return object3D.getWorldPosition(out);
  }

  _hasClearLineOfSight(origin, targetCenter, targetRoot) {
    this._losDir.subVectors(targetCenter, origin);
    const dist = this._losDir.length();
    if (dist < 1e-4) return true;
    this._losDir.divideScalar(dist);

    this._losRaycaster.set(origin, this._losDir);
    this._losRaycaster.near = 0.05;
    this._losRaycaster.far = dist;

    const hits = this._losRaycaster.intersectObjects(this.scene.children, true);
    for (const hit of hits) {
      const obj = hit.object;
      if (!this._isHierarchyVisible(obj)) continue;
      if (obj.userData.ignoreRaycast || obj.material?.transparent) continue;
      if (this._isDescendantOf(obj, targetRoot)) return true;

      // Always block through solid walls; block through other room props/doors if further than immediate desk lip
      if (obj.userData.isWall) return false;
      if (hit.point.distanceTo(targetCenter) > 0.48 && hit.distance < dist - 0.15) {
        return false;
      }
    }
    return true;
  }

  /**
   * Performs center-screen raycasting plus third-person character-centric targeting
   * so Louise can interact naturally with drawers, keycards, notes, readers, switches, and terminals
   * in both Third-Person and First-Person modes without picking through walls.
   *
   * @param {number} elapsedTime
   * @param {THREE.Vector3 | null} [playerPos=null]
   * @param {THREE.Vector3 | null} [characterForward=null]
   * @returns {Object | null} Currently targeted interactable within range, or null.
   */
  update(elapsedTime, playerPos = null, characterForward = null) {
    this.raycaster.setFromCamera(this.ndcCenter, this.camera);
    this.raycaster.far = playerPos ? 7.5 : 4.5;

    // Pass A: Crosshair Raycast
    const hits = this.raycaster.intersectObjects(this.scene.children, true);
    let candidate = null;
    this._hasActiveHitPoint = false;

    for (const hit of hits) {
      const obj = hit.object;
      if (!this._isHierarchyVisible(obj)) continue;
      if (obj.userData.ignoreRaycast) continue;

      const ids = obj.userData.interactableIds;
      if (ids && ids.length > 0) {
        const reachDist = playerPos
          ? Math.hypot(hit.point.x - playerPos.x, hit.point.z - playerPos.z)
          : hit.distance;

        for (const id of ids) {
          const item = this._findById(id);
          const allowedDist = playerPos ? item.maxDistance + 0.4 : item.maxDistance;
          if (item && item.enabled() && reachDist <= allowedDist) {
            candidate = item;
            this.activeHitPoint.copy(hit.point);
            this._hasActiveHitPoint = true;
            break;
          }
        }
        break;
      }

      if (!obj.material?.transparent) {
        break;
      }
    }

    // Pass B: Third-Person Character-Centric Targeting fallback when camera parallax hits a desk surface or misses tiny props
    if (!candidate && playerPos) {
      this.camera.getWorldDirection(this._camFwdXZ);
      this._camFwdXZ.y = 0;
      if (this._camFwdXZ.lengthSq() > 1e-6) this._camFwdXZ.normalize();

      this._chestPos.set(playerPos.x, 1.32, playerPos.z);
      let bestScore = -Infinity;
      const candidatePos = new THREE.Vector3();

      for (const item of this.items) {
        if (!item.enabled()) continue;

        this._getObjectCenter(item.object3D, candidatePos);
        const dx = candidatePos.x - playerPos.x;
        const dz = candidatePos.z - playerPos.z;
        const horizDist = Math.hypot(dx, dz);

        if (horizDist > item.maxDistance + 0.25) continue;
        if (Math.abs(candidatePos.y - 1.05) > 1.85) continue;

        if (horizDist > 1e-4) {
          this._toItemXZ.set(dx / horizDist, 0, dz / horizDist);
        } else {
          this._toItemXZ.copy(this._camFwdXZ);
        }

        const camAlign = this._camFwdXZ.dot(this._toItemXZ);
        const charAlign = characterForward ? characterForward.dot(this._toItemXZ) : camAlign;
        const bestAlign = Math.max(camAlign, charAlign * 0.94);

        if (bestAlign < 0.38 || camAlign < 0.12) continue;
        if (!this._hasClearLineOfSight(this._chestPos, candidatePos, item.object3D)) continue;

        let score = bestAlign * 2.4 - horizDist * 0.55;
        if (item.id === 'security_keycard') score += 0.4;

        if (score > bestScore) {
          bestScore = score;
          candidate = item;
          this.activeHitPoint.copy(candidatePos);
          this._hasActiveHitPoint = true;
        }
      }
    }

    this.activeTarget = candidate;

    // Update subtle pulsing proximity glow & hover highlight on all interactables
    const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 3.8);
    const activeMaterials = new Set();
    const refPos = playerPos || this.camera.position;

    // Pass 1: Apply proximity / hover highlight for enabled interactables
    for (const item of this.items) {
      if (!item.enabled()) continue;
      this._getObjectCenter(item.object3D, this._tempPos);
      const dist = refPos.distanceTo(this._tempPos);
      const isHovered = candidate === item;
      const isNearby = dist <= item.glowDistance;

      for (const entry of item.highlightEntries) {
        if (!entry.material.emissive) continue;
        activeMaterials.add(entry.material);

        if (isHovered) {
          entry.material.emissive.copy(entry.baseEmissive).lerp(item.highlightColor, 0.75);
          entry.material.emissiveIntensity = Math.max(entry.baseIntensity, 0.55 + pulse * 0.25);
        } else if (isNearby) {
          entry.material.emissive.copy(entry.baseEmissive).lerp(item.highlightColor, 0.32);
          entry.material.emissiveIntensity = Math.max(entry.baseIntensity, 0.16 + pulse * 0.16);
        } else {
          entry.material.emissive.copy(entry.baseEmissive);
          entry.material.emissiveIntensity = entry.baseIntensity;
        }
      }
    }

    // Pass 2: Restore base emissive only on materials not owned by any enabled interactable
    for (const item of this.items) {
      if (item.enabled()) continue;
      for (const entry of item.highlightEntries) {
        if (!entry.material.emissive || activeMaterials.has(entry.material)) continue;
        entry.material.emissive.copy(entry.baseEmissive);
        entry.material.emissiveIntensity = entry.baseIntensity;
      }
    }

    return candidate;
  }

  /**
   * Triggers interaction on the currently aimed target when player presses [E].
   * @returns {{ target: Object, targetPos: THREE.Vector3 } | null} Interaction payload or null.
   */
  interact() {
    if (this.activeTarget && this.activeTarget.enabled()) {
      const target = this.activeTarget;
      const targetPos = new THREE.Vector3();
      if (this._hasActiveHitPoint) {
        targetPos.copy(this.activeHitPoint);
      } else {
        target.object3D.updateWorldMatrix(true, true);
        this._tempBox.setFromObject(target.object3D);
        if (!this._tempBox.isEmpty()) {
          this._tempBox.getCenter(targetPos);
        } else {
          target.object3D.getWorldPosition(targetPos);
        }
      }
      target.onInteract();
      return { target, targetPos };
    }
    return null;
  }
}

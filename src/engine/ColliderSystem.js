import * as THREE from 'three';

/**
 * ColliderSystem handles 2D horizontal (XZ-plane) collision detection and response,
 * plus spatial zone / landmark proximity queries.
 *
 * Computer Graphics & Simulation Note:
 * Rather than using a heavy full-mesh physics engine, first-person architectural navigation
 * uses bounding volumes: the player is modeled as a vertical cylinder (circle of radius R in XZ)
 * tested against Axis-Aligned Bounding Boxes (AABBs) for walls, desks, racks, and props.
 * Closest-point clamping computes exact penetration depth and pushes the player along the
 * minimum translation vector (MTV), enabling smooth wall-sliding without snagging.
 */
export class ColliderSystem {
  constructor() {
    /** @type {Array<{minX: number, maxX: number, minZ: number, maxZ: number, tag?: string}>} */
    this.boxes = [];

    /** @type {Array<{name: string, minX: number, maxX: number, minZ: number, maxZ: number}>} */
    this.zones = [];

    /** @type {Array<{id: string, badge: string, locked?: boolean, message: string, position: THREE.Vector3, radius: number}>} */
    this.landmarks = [];
  }

  /**
   * Registers a solid Axis-Aligned Bounding Box (AABB) obstacle in world coordinates.
   * @param {number} minX
   * @param {number} maxX
   * @param {number} minZ
   * @param {number} maxZ
   * @param {string} [tag]
   * @param {string | null} [id]
   */
  addBox(minX, maxX, minZ, maxZ, tag = 'obstacle', id = null) {
    this.boxes.push({
      minX: Math.min(minX, maxX),
      maxX: Math.max(minX, maxX),
      minZ: Math.min(minZ, maxZ),
      maxZ: Math.max(minZ, maxZ),
      tag,
      id,
      enabled: true,
    });
  }

  /**
   * Enables or disables a named collider box (e.g., when unlocking a security door).
   * @param {string} id
   * @param {boolean} enabled
   */
  setBoxEnabled(id, enabled) {
    for (const b of this.boxes) {
      if (b.id === id) {
        b.enabled = enabled;
      }
    }
  }

  /**
   * Helper to add an AABB collider centered at (cx, cz) with width (X) and depth (Z).
   */
  addCenteredBox(cx, cz, width, depth, tag = 'obstacle') {
    const hw = width * 0.5;
    const hd = depth * 0.5;
    this.addBox(cx - hw, cx + hw, cz - hd, cz + hd, tag);
  }

  /**
   * Automatically registers an AABB collider from a Three.js Object3D's world bounding box.
   * Useful for composite furniture groups after positioning them in the scene.
   * @param {THREE.Object3D} object3D
   * @param {number} [padding=0.02]
   * @param {string} [tag='prop']
   */
  addObjectCollider(object3D, padding = 0.02, tag = 'prop') {
    object3D.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(object3D);
    if (!box.isEmpty()) {
      this.addBox(
        box.min.x - padding,
        box.max.x + padding,
        box.min.z - padding,
        box.max.z + padding,
        tag
      );
    }
  }

  /**
   * Registers a named room/sector volume for HUD zone tracking.
   */
  addZone(name, minX, maxX, minZ, maxZ) {
    this.zones.push({ name, minX, maxX, minZ, maxZ });
  }

  /**
   * Registers an inspectable Phase 1 landmark (e.g., Locked Exit, Breaker Panel, Signal Chamber).
   */
  addLandmark({ id, badge, locked = false, message, x, y = 1.4, z, radius = 2.6 }) {
    this.landmarks.push({
      id,
      badge,
      locked,
      message,
      position: new THREE.Vector3(x, y, z),
      radius,
    });
  }

  /**
   * Resolves circle-vs-AABB collisions in XZ plane using iterative closest-point depenetration.
   * Multiple iterations prevent corner tunneling when wedged between two orthogonal walls.
   *
   * @param {THREE.Vector3} position - Mutable player world position.
   * @param {number} radius - Player collision cylinder radius.
   */
  resolveCollisions(position, radius) {
    const iterations = 3;

    for (let iter = 0; iter < iterations; iter++) {
      for (let i = 0; i < this.boxes.length; i++) {
        const b = this.boxes[i];
        if (!b.enabled) continue;

        // Find closest point on the AABB to the circle center (player XZ)
        const closestX = Math.max(b.minX, Math.min(position.x, b.maxX));
        const closestZ = Math.max(b.minZ, Math.min(position.z, b.maxZ));

        const dx = position.x - closestX;
        const dz = position.z - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq < radius * radius) {
          if (distSq > 1e-8) {
            const dist = Math.sqrt(distSq);
            const overlap = radius - dist;
            position.x += (dx / dist) * overlap;
            position.z += (dz / dist) * overlap;
          } else {
            // Fallback when center is strictly inside the box: push out via nearest face
            const leftPen = position.x - b.minX;
            const rightPen = b.maxX - position.x;
            const topPen = position.z - b.minZ;
            const bottomPen = b.maxZ - position.z;
            const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);

            if (minPen === leftPen) position.x = b.minX - radius;
            else if (minPen === rightPen) position.x = b.maxX + radius;
            else if (minPen === topPen) position.z = b.minZ - radius;
            else position.z = b.maxZ + radius;
          }
        }
      }
    }
  }

  /**
   * Returns the display name of the facility zone containing (x, z).
   */
  getZoneAt(x, z) {
    for (const zDef of this.zones) {
      if (x >= zDef.minX && x <= zDef.maxX && z >= zDef.minZ && z <= zDef.maxZ) {
        return zDef.name;
      }
    }
    return 'FACILITY CORRIDOR';
  }

  /**
   * Updates an existing landmark's badge, lock state, message, or enabled flag in place.
   * @param {string} id
   * @param {Object} updates
   */
  updateLandmark(id, updates) {
    const lm = this.landmarks.find((entry) => entry.id === id);
    if (!lm) return;
    if (updates.badge !== undefined) lm.badge = updates.badge;
    if (updates.locked !== undefined) lm.locked = updates.locked;
    if (updates.message !== undefined) lm.message = updates.message;
    if (updates.enabled !== undefined) lm.enabled = updates.enabled;
  }

  /**
   * Finds the closest landmark within interaction range that the player is reasonably facing.
   * @param {THREE.Vector3} playerPos
   * @param {THREE.Vector3} lookDir - Normalized camera forward vector.
   */
  getFocusedLandmark(playerPos, lookDir) {
    let best = null;
    let bestScore = -Infinity;
    const toTarget = new THREE.Vector3();

    for (const lm of this.landmarks) {
      if (lm.enabled === false) continue;
      toTarget.subVectors(lm.position, playerPos);
      const dist = toTarget.length();
      if (dist > lm.radius) continue;

      toTarget.normalize();
      const alignment = lookDir.dot(toTarget);
      // Require player to be looking generally toward the landmark (~55 deg cone)
      if (alignment > 0.55) {
        const score = alignment * 2.0 - dist * 0.25;
        if (score > bestScore) {
          bestScore = score;
          best = lm;
        }
      }
    }
    return best;
  }
}
